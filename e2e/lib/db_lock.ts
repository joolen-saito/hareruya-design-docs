/**
 * E2E が作った行に、別のDB接続（正本の「DBセッションB」）で更新ロックをかけ、トランザクションを未確定のまま持つ（2026-12-01 追加）。
 * 依頼者の方針（2026-12-01「E2E のコードからの DB 直接書き込みは実装してよい」・実行の印つきの行だけ）の範囲で、
 * 正本が「別のセッションで行をロックしたまま画面の処理を流し、終わったら取り消す」と定めるケース（M04-22-024）のために使う。
 *
 * 守り（lib/db_write.ts と同じ）:
 * - E2E_DB_WRITE=1 のときだけ動く。
 * - ロックする行は「指定の番号」かつ「持ち主の確かめ（owner の SELECT）に当たる」行だけ。当たった行の数が ids の数と違えば、ロックせずに取り消して投げる。
 * - 値は書き換えない（select … for update だけ）。取り消し（release）は rollback。
 * - 取り消し忘れの保険に、接続の idle_in_transaction_session_timeout を与える（既定 300 秒で DB 側が接続を切り、ロックが外れる）。
 * - したことは .runs/db_writes.log に残す。
 */
import { spawn, ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DB_CONTAINER, DB_MODE, ENV_NAME } from "../config/env";
import type { Owner } from "./db_write";
import { maskSecrets, pgEnvFromUrl } from "./pg_conn";
import { query } from "./db";

const IDENT = /^[a-z_][a-z0-9_]*$/;
const LOG = path.resolve(__dirname, "..", ".runs", "db_writes.log");
const ident = (n: string) => { if (!IDENT.test(n)) throw new Error(`DBのロック: 名前「${n}」は使えない`); return n; };
const log = (what: string, state: string, detail: string) => {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, [new Date().toISOString(), ENV_NAME, what, state, "-", detail].join("\t") + "\n");
};

export type 持っているロック = {
  /** トランザクションを取り消して（rollback）接続を閉じる。何度呼んでもよい */
  release: () => Promise<void>;
  /** まだロックを持っているか */
  readonly 持っている: boolean;
};

/**
 * table の key が ids の行（owner に当たる行だけ）を select … for update でロックし、トランザクションを開いたまま返す。
 * ロックを取れたこと（当たった行の数が ids の数と同じ）を確かめてから返す。
 */
export async function E2Eの行をロックしたまま持つ(what: string, a: { table: string; key: string; ids: (string | number)[]; owner: Owner; timeoutSec?: number }): Promise<持っているロック> {
  if (process.env.E2E_DB_WRITE !== "1") throw new Error(`${what}: DBのロックは E2E_DB_WRITE=1 のときだけ（E2E が作った行だけ）`);
  if (DB_MODE === "none") throw new Error(`${what}: E2E_ENV=${ENV_NAME} はDBの接続先が無い`);
  if (a.ids.length === 0) throw new Error(`${what}: ロックする行が無い`);
  const t = ident(a.table), k = ident(a.key);
  const o = a.owner.sql.trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(o) || /;/.test(o)) throw new Error("持ち主の確かめは SELECT 1文");
  const ownerSql = o.replace(/\$(\d+)/g, (_, n) => `:'p${n}'`);
  const vars = ["-v", `ids=${a.ids.map(String).join(",")}`, ...(a.owner.params ?? []).flatMap((p, i) => ["-v", `p${i + 1}=${String(p)}`])];
  const timeout = Math.max(30, Math.min(900, a.timeoutSec ?? 300));
  const args = ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-At", ...vars, "-f", "-"];
  // 接続の名前（ロックを取れたかを、別の参照の接続から pg_stat_activity で確かめる。psql の出力はパイプでは溜められて届かないことがある）
  const appName = `e2e_lock_${process.pid}_${Date.now()}`;
  const env = { ...process.env, ...pgEnvFromUrl(), PGAPPNAME: appName, PGOPTIONS: "-c default_transaction_read_only=off" };
  const child: ChildProcessWithoutNullStreams = DB_MODE === "url"
    ? spawn("psql", args, { env })
    : spawn("docker", ["exec", "-i", "-e", `PGAPPNAME=${appName}`, DB_CONTAINER, "sh", "-c", 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -U "$POSTGRES_USER" -d "${POSTGRES_DB:-eccubedb}" "$@"', "psql", ...args], { env });
  let err = "", closed = false;
  child.stdout.on("data", () => undefined);
  child.stderr.on("data", (d) => { err += String(d); });
  const ended = new Promise<void>((res) => child.on("close", () => { closed = true; res(); }));
  const script = `set idle_in_transaction_session_timeout = '${timeout}s';\nbegin;\n` +
    // 当たった行の数が指定と違えば 0 で割って誤りにする（ON_ERROR_STOP で psql が終わり、トランザクションは取り消される）
    `select 1 / (case when count(*) = ${a.ids.length} then 1 else 0 end) from (select 1 from ${t} where ${k}::text = any(string_to_array(:'ids', ',')) and ${k}::text in (select q.k::text from (${ownerSql}) q(k)) for update) x;\n`;
  child.stdin.write(script);
  const release = async () => {
    if (closed) return;
    try { child.stdin.write("rollback;\n"); child.stdin.end(); } catch { /* 閉じていれば何もしない */ }
    await Promise.race([ended, new Promise((r) => setTimeout(r, 10_000))]);
    if (!closed) child.kill("SIGTERM");
    log(what, "ロックを外した", JSON.stringify({ table: t, key: k, ids: a.ids }));
  };
  // ロックを取れたかを待つ: その接続が、ロックの文を終えて「トランザクションの中で待機」になれば、ロックの文が通った（ほかの接続がロックしていれば待たされる。60秒で諦める）
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (closed) {
      await release();
      throw new Error(`${what}: ロックを取れなかった（指定の行と、E2E のものと確かめられた行の数が違う、または接続の誤り）。${maskSecrets(err.trim()).slice(0, 300)}`);
    }
    const r = query(`select count(*) as n from pg_stat_activity where application_name = $1 and state = 'idle in transaction' and position('for update' in query) > 0`, [appName]);
    if (Number(r[0]?.n ?? 0) === 1) break;
    if (Date.now() > deadline) { await release(); throw new Error(`${what}: 60秒待ってもロックを取れなかった`); }
    await new Promise((res) => setTimeout(res, 500));
  }
  log(what, "ロックした", JSON.stringify({ table: t, key: k, ids: a.ids, owner: a.owner, timeoutSec: timeout }));
  return { release, get 持っている() { return !closed; } };
}
