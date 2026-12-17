/**
 * E2E が作った行だけを DB で書き換える窓口（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 *
 * テストデータは画面から作るのが決まり。画面で作れない状態（過去の日時・画面の入力チェックを通らない値・画面に無い項目・
 * 履歴の行など）だけ、画面で作った E2E の行に、ここから書き足す・書き換える。ほかの方のデータには触れない。
 *
 * 守り:
 * - E2E_DB_WRITE=1 のときだけ動く（.env.dev で与える）。無ければ投げる。
 * - 書く相手の行は、呼ぶ側が「持ち主の確かめ」（owner: その行が E2E のものだと分かる SELECT。実行の印・控えた番号など）で示す。
 *   書き換えは「指定の番号」かつ「持ち主の確かめに当たる」行だけに絞った1つの命令で行い、件数が指定と違えば取り消す（rollback）。
 * - 行を足すときは、親の番号（会員・商品・受注など）が持ち主の確かめに当たることを先に照会し、外れたら書かない。
 * - 表・列の名前は英小文字・数字・下線だけ。値は psql の変数（:'p1'）で渡す（文字列の連結で SQL を組み立てない）。
 * - 書いたものは .runs/db_writes.log に1件ずつ残す（日時・何のため・命令・値・件数）。
 * - 物理名は SQL の中にだけ書き、呼び出す側には業務の言葉の関数名で見せる（db/<機能>.ts に包む）。
 */
import { execFileSync } from "node:child_process";
import { pgEnvFromUrl, rethrowMasked } from "./pg_conn";
import fs from "node:fs";
import path from "node:path";
import { DB_CONTAINER, DB_MODE, DB_URL, ENV_NAME } from "../config/env";
import { execPsqlRetry } from "./db";

type Val = string | number | boolean | null;
export type Owner = { sql: string; params?: (string | number)[] };

const IDENT = /^[a-z_][a-z0-9_]*$/;
const LOG = path.resolve(__dirname, "..", ".runs", "db_writes.log");

function ident(name: string): string {
  if (!IDENT.test(name)) throw new Error(`DBへの書き込み: 名前「${name}」は使えない（英小文字・数字・下線だけ）`);
  return name;
}

function assertEnabled(what: string): void {
  if (process.env.E2E_DB_WRITE !== "1") throw new Error(`${what}: DBへの書き込みは E2E_DB_WRITE=1 のときだけ（依頼者決定 2026-11-10・E2E が作った行だけ）`);
  if (DB_MODE === "none") throw new Error(`${what}: E2E_ENV=${ENV_NAME} はDBの接続先が無い`);
}

function ownerSelect(owner: Owner, offset: number): { sql: string; vars: string[] } {
  const s = owner.sql.trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(s) || /;/.test(s)) throw new Error("持ち主の確かめは SELECT 1文");
  const sql = s.replace(/\$(\d+)/g, (_, n) => `:'p${Number(n) + offset}'`);
  const vars = (owner.params ?? []).flatMap((p, i) => ["-v", `p${i + 1 + offset}=${String(p)}`]);
  return { sql, vars };
}

/** psql で1つの書き込みのトランザクションを流す。最後の select の ok が真なら commit、偽なら rollback して投げる */
function runTx(what: string, body: string, vars: string[], logLine: string): string {
  const input = `begin;\n${body}\n\\if :ok\ncommit;\n\\echo E2E_WRITE_OK :n\n\\else\nrollback;\n\\echo E2E_WRITE_NG :n\n\\endif\n`;
  const args = ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-At", ...vars, "-f", "-"];
  // 読み取り専用の既定（PGOPTIONS）を、この接続だけ外す
  // 接続先は引数でなく環境変数で渡す（失敗したときのエラーの文に接続URL・パスワードを出さない。lib/pg_conn.ts）
  const env = { ...process.env, ...pgEnvFromUrl(), PGOPTIONS: "-c default_transaction_read_only=off" };
  const opt = { input, encoding: "utf-8" as const, env, maxBuffer: 16 * 1024 * 1024 };
  let out: string;
  try {
    out = DB_MODE === "url"
      ? execPsqlRetry("psql", args, opt)
      : execFileSync("docker", ["exec", "-i", DB_CONTAINER, "sh", "-c",
        'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -U "$POSTGRES_USER" -d "${POSTGRES_DB:-eccubedb}" "$@"', "psql", ...args], opt);
  } catch (e) { rethrowMasked(e); }
  const m = /E2E_WRITE_(OK|NG) (\d+)/.exec(out);
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, [new Date().toISOString(), ENV_NAME, what, m ? m[1] : "?", m ? m[2] : "?", logLine].join("\t") + "\n");
  if (!m || m[1] !== "OK") throw new Error(`${what}: DBへの書き込みを取り消した（E2E のものと確かめられない行が含まれる、または件数が違う）。${out.trim()}`);
  lastOut = out;
  return m[2];
}

let lastOut = "";
/** runTx と同じ。psql の出力全体を返す */
function runTxOut(what: string, body: string, vars: string[], logLine: string): string {
  runTx(what, body, vars, logLine);
  return lastOut;
}

/**
 * E2E が作った行の列を書き換える。ids（主キーの値）のうち、owner の SELECT が返す行だけを書き換え、件数が ids と同じなら確定する。
 * @param what 何のためか（シードID など。記録に残す）
 */
export function updateOwnRows(what: string, a: { table: string; key: string; ids: (string | number)[]; set: Record<string, Val>; owner: Owner }): void {
  assertEnabled(what);
  if (a.ids.length === 0) throw new Error(`${what}: 書き換える行が無い`);
  const cols = Object.keys(a.set).map(ident);
  const vars: string[] = ["-v", `ids=${a.ids.map(String).join(",")}`];
  const sets = cols.map((c, i) => {
    const v = a.set[c];
    if (v === null) return `${c} = null`;
    vars.push("-v", `s${i}=${String(v)}`);
    return `${c} = :'s${i}'`;
  });
  const o = ownerSelect(a.owner, 0);
  vars.push(...o.vars);
  const t = ident(a.table), k = ident(a.key);
  const body = `with u as (update ${t} set ${sets.join(", ")} where ${k}::text = any(string_to_array(:'ids', ',')) and ${k}::text in (select o.k::text from (${o.sql}) o(k)) returning 1)\n` +
    `select count(*) as n, count(*) = ${a.ids.length} as ok from u \\gset`;
  runTx(what, body, vars, JSON.stringify({ table: t, key: k, ids: a.ids, set: a.set, owner: a.owner }));
}

/**
 * E2E が作った親（会員・商品・受注など）にぶら下がる行を足す。rows の各行の parentColumn の値が、owner の SELECT が返す親に当たるときだけ足す。
 */
export function insertOwnRows(what: string, a: { table: string; parentColumn: string; rows: Record<string, Val>[]; owner: Owner }): void {
  assertEnabled(what);
  if (a.rows.length === 0) throw new Error(`${what}: 足す行が無い`);
  const t = ident(a.table), pc = ident(a.parentColumn);
  const cols = Object.keys(a.rows[0]).map(ident);
  if (!cols.includes(pc)) throw new Error(`${what}: 足す行に親の列 ${pc} が無い`);
  for (const r of a.rows) if (Object.keys(r).length !== cols.length || cols.some((c) => !(c in r))) throw new Error(`${what}: 行ごとに列がそろっていない`);
  // 値は表の列の型で読む（json_populate_recordset）。values の一覧で渡すと文字の列になり、数の列へ入れられない（2026-11-11）
  const json = JSON.stringify(a.rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] === null ? null : String(r[c])]))));
  const vars: string[] = ["-v", `rows=${json}`];
  const o = ownerSelect(a.owner, 0);
  vars.push(...o.vars);
  const body = `with v as (select ${cols.join(", ")} from json_populate_recordset(null::${t}, :'rows'::json)),\n` +
    `ok_rows as (select v.* from v where v.${pc}::text in (select o.k::text from (${o.sql}) o(k))),\n` +
    `ins as (insert into ${t} (${cols.join(", ")}) select * from ok_rows where (select count(*) from ok_rows) = ${a.rows.length} returning 1)\n` +
    `select count(*) as n, count(*) = ${a.rows.length} as ok from ins \\gset`;
  runTx(what, body, vars, JSON.stringify({ table: t, parentColumn: pc, rows: a.rows, owner: a.owner }));
}

/** E2E が作った行を消す。updateOwnRows と同じく、owner に当たる行だけ・件数が合うときだけ確定する */
export function deleteOwnRows(what: string, a: { table: string; key: string; ids: (string | number)[]; owner: Owner }): void {
  assertEnabled(what);
  if (a.ids.length === 0) throw new Error(`${what}: 消す行が無い`);
  const t = ident(a.table), k = ident(a.key);
  const o = ownerSelect(a.owner, 0);
  const vars = ["-v", `ids=${a.ids.map(String).join(",")}`, ...o.vars];
  const body = `with d as (delete from ${t} where ${k}::text = any(string_to_array(:'ids', ',')) and ${k}::text in (select o.k::text from (${o.sql}) o(k)) returning 1)\n` +
    `select count(*) as n, count(*) = ${a.ids.length} as ok from d \\gset`;
  runTx(what, body, vars, JSON.stringify({ table: t, key: k, ids: a.ids, owner: a.owner }));
}

/** setNull を与えた段は、行を消さずにその列を空（null）にする（消せないメンバーの権限の欄など。tools/e2e_cleanup.ts の権限の計画） */
export type DeleteStep = { table: string; column: string; ids: (string | number)[]; owner: Owner; expected: number; setNull?: string[] };

/**
 * 親子の行を、子から先に1つのトランザクションで消す（tools/e2e_cleanup.ts。依頼者の承認 2026-11-30「E2E が溜めた実行の印つきのデータを片付ける」）。
 * steps は消す順（子から先）。各段は「column の値が ids のどれか」かつ「column の値が owner の SELECT が返す値に当たる」行だけを消し、
 * 消した件数が expected と同じでなければ、すべての段を取り消す（rollback）。各段の消した件数を返す。
 */
export function deleteOwnRowsSteps(what: string, steps: DeleteStep[]): number[] {
  assertEnabled(what);
  if (steps.length === 0) throw new Error(`${what}: 消す段が無い`);
  const vars: string[] = [];
  const parts: string[] = [];
  let off = 0;
  steps.forEach((s, i) => {
    if (s.ids.length === 0 || !(s.expected >= 1 && s.expected <= 100_000)) throw new Error(`${what}: ${s.table} の消す行の指定が無い（または件数が1〜100000でない）`);
    const t = ident(s.table), c = ident(s.column);
    const o = ownerSelect(s.owner, off);
    off += (s.owner.params ?? []).length;
    vars.push("-v", `ids${i}=${s.ids.map(String).join(",")}`, ...o.vars);
    const verb = s.setNull && s.setNull.length ? `update ${t} set ${s.setNull.map((x) => `${ident(x)} = null`).join(", ")}` : `delete from ${t}`;
    parts.push(`with d as (${verb} where ${c}::text = any(string_to_array(:'ids${i}', ',')) and ${c}::text in (select o.k::text from (${o.sql}) o(k)) returning 1)\n` +
      `select count(*) as n${i}, count(*) = ${s.expected} as ok${i} from d \\gset`);
  });
  const body = parts.join("\n") + "\n" +
    `select (${steps.map((_, i) => `:'ok${i}'::boolean`).join(" and ")}) as ok, (${steps.map((_, i) => `:n${i}`).join(" + ")}) as n, ` +
    `concat_ws(',', ${steps.map((_, i) => `:'n${i}'`).join(", ")}) as ns \\gset\n\\echo E2E_STEP_COUNTS :ns`;
  const out = runTxOut(what, body, vars, JSON.stringify({ steps: steps.map((s) => ({ table: s.table, column: s.column, expected: s.expected, ids: s.ids, ...(s.setNull ? { setNull: s.setNull } : {}) })), owner: steps[steps.length - 1].owner.sql }));
  const m = /E2E_STEP_COUNTS (\S+)/.exec(out);
  return m ? m[1].split(",").map(Number) : [];
}

/**
 * 大量の行（1万件を超えるものなど）を、DB の中の1つの SELECT で一度に足す（依頼者の指示 2026-11-28「大量データは DB の連番登録で作れるなら作る。
 * 印つきの行だけ・ケースの終わりに印つきで消す」）。値を1行ずつ渡すと命令の引数が大きくなりすぎるため、行は DB の中で作る（generate_series など）。
 * select は足す行を返す SELECT 1文（$1… は params）。足した行の markColumn がすべてこの実行の印（RUN_MARK）を含み、件数が expected と同じときだけ確定する。
 * 足した件数を返す。
 */
export function insertMarkedRowsBySelect(what: string, a: {
  table: string; columns: string[]; select: string; params?: (string | number)[]; markColumn: string; expected: number;
}): number {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!(a.expected >= 1 && a.expected <= 100_000)) throw new Error(`${what}: 足す件数は1〜100000`);
  const t = ident(a.table), mc = ident(a.markColumn);
  const cols = a.columns.map(ident);
  const s = a.select.trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(s) || /;/.test(s)) throw new Error(`${what}: 足す行は SELECT 1文`);
  if (/\b(insert|update|delete|truncate|alter|drop|create|grant|revoke|copy)\b/i.test(s)) throw new Error(`${what}: 足す行の SELECT に書き込みの命令は書けない`);
  const sql = s.replace(/\$(\d+)/g, (_, n) => `:'p${Number(n)}'`);
  const vars: string[] = ["-v", `mark=${RUN_MARK}`, ...(a.params ?? []).flatMap((p, i) => ["-v", `p${i + 1}=${String(p)}`])];
  const body = `with ins as (insert into ${t} (${cols.join(", ")}) ${sql} returning ${mc}::text as m)\n` +
    `select count(*) as n, (count(*) = ${a.expected} and coalesce(bool_and(position(:'mark' in m) > 0), false)) as ok from ins \\gset`;
  return Number(runTx(what, body, vars, JSON.stringify({ table: t, columns: cols, select: s, params: a.params ?? [], markColumn: mc, expected: a.expected })));
}

/**
 * 大量の子の行（印の列を持たない表。申込のプレイヤーなど）を、DB の中の1つの SELECT で一度に足す。
 * 足した行の parentColumn が指す親の行（parent.table の parent.key）が、すべて parent.markColumn にこの実行の印を含み、件数が expected と同じときだけ確定する。
 */
export function insertChildRowsBySelect(what: string, a: {
  table: string; columns: string[]; select: string; params?: (string | number)[]; parentColumn: string;
  parent: { table: string; key: string; markColumn: string }; expected: number;
}): number {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!(a.expected >= 1 && a.expected <= 100_000)) throw new Error(`${what}: 足す件数は1〜100000`);
  const t = ident(a.table), pc = ident(a.parentColumn), pt = ident(a.parent.table), pk = ident(a.parent.key), pm = ident(a.parent.markColumn);
  const cols = a.columns.map(ident);
  if (!cols.includes(pc)) throw new Error(`${what}: 足す列に親の列 ${pc} が無い`);
  const s = a.select.trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(s) || /;/.test(s)) throw new Error(`${what}: 足す行は SELECT 1文`);
  if (/\b(insert|update|delete|truncate|alter|drop|create|grant|revoke|copy)\b/i.test(s)) throw new Error(`${what}: 足す行の SELECT に書き込みの命令は書けない`);
  const sql = s.replace(/\$(\d+)/g, (_, n) => `:'p${Number(n)}'`);
  const vars: string[] = ["-v", `mark=${RUN_MARK}`, ...(a.params ?? []).flatMap((p, i) => ["-v", `p${i + 1}=${String(p)}`])];
  const body = `with ins as (insert into ${t} (${cols.join(", ")}) ${sql} returning ${pc} as k)\n` +
    `select count(*) as n, (count(*) = ${a.expected} and coalesce(bool_and(exists(select 1 from ${pt} p where p.${pk} = ins.k and position(:'mark' in p.${pm}::text) > 0)), false)) as ok from ins \\gset`;
  return Number(runTx(what, body, vars, JSON.stringify({ table: t, columns: cols, select: s, params: a.params ?? [], parentColumn: pc, parent: a.parent, expected: a.expected })));
}

/** 親の行の印の列が value（この実行の印を含む）を含む、子の行を消す（insertChildRowsBySelect の後片付け）。消した件数を返す（max を超えれば取り消す） */
export function deleteChildRowsOfMarked(what: string, a: { table: string; parentColumn: string; parent: { table: string; key: string; markColumn: string }; value: string; max: number }): number {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!a.value.includes(RUN_MARK)) throw new Error(`${what}: 親の行の値「${a.value}」に実行の印 ${RUN_MARK} が無い（E2E の行と分からないので消さない）`);
  if (!(a.max >= 1 && a.max <= 100_000)) throw new Error(`${what}: 消す件数の上限は1〜100000`);
  const t = ident(a.table), pc = ident(a.parentColumn), pt = ident(a.parent.table), pk = ident(a.parent.key), pm = ident(a.parent.markColumn);
  const body = `with d as (delete from ${t} where ${pc} in (select p.${pk} from ${pt} p where position(:'v' in p.${pm}::text) > 0) returning 1)\n` +
    `select count(*) as n, count(*) <= ${a.max} as ok from d \\gset`;
  return Number(runTx(what, body, ["-v", `v=${a.value}`], JSON.stringify({ table: t, parentColumn: pc, parent: a.parent, value: a.value, max: a.max })));
}

/**
 * この実行の印を含む値を持つ行を消す（insertMarkedRowsBySelect で足した大量の行の後片付け）。
 * markColumn の値が value を含む行だけを消す。value はこの実行の印（RUN_MARK）を含むこと（ほかの回・ほかの方の行には当たらない）。消した件数を返す（max を超えれば取り消す）。
 */
export function deleteMarkedRows(what: string, a: { table: string; markColumn: string; value: string; max: number }): number {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!a.value.includes(RUN_MARK)) throw new Error(`${what}: 消す行の値「${a.value}」に実行の印 ${RUN_MARK} が無い（E2E の行と分からないので消さない）`);
  if (!(a.max >= 1 && a.max <= 100_000)) throw new Error(`${what}: 消す件数の上限は1〜100000`);
  const t = ident(a.table), mc = ident(a.markColumn);
  const body = `with d as (delete from ${t} where position(:'v' in ${mc}::text) > 0 returning 1)\n` +
    `select count(*) as n, count(*) <= ${a.max} as ok from d \\gset`;
  return Number(runTx(what, body, ["-v", `v=${a.value}`], JSON.stringify({ table: t, markColumn: mc, value: a.value, max: a.max })));
}

/**
 * 親になる行（受注・マスタなど）を新しく足す（依頼者決定 2026-11-10「足してよい。できれば、画面から登録してもらったほうが良い」）。
 * 画面から登録できるものは画面で作る。画面に登録の手段が無いものだけ、ここで足す。
 * 足す行の markColumn の値には、必ずこの実行の印（lib/run_marker.ts の RUN_MARK）を含める。含まない行が1つでもあれば書かない。
 * 足した行の主キーを返す（以後は updateOwnRows・deleteOwnRows の持ち主の確かめに「markColumn に印を含む」を使う）。
 */
export function insertMarkedRows(what: string, a: { table: string; key: string; markColumn: string; rows: Record<string, Val>[] }): string[] {
  assertEnabled(what);
  if (a.rows.length === 0) throw new Error(`${what}: 足す行が無い`);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  const t = ident(a.table), k = ident(a.key), mc = ident(a.markColumn);
  const cols = Object.keys(a.rows[0]).map(ident);
  if (!cols.includes(mc)) throw new Error(`${what}: 足す行に印の列 ${mc} が無い`);
  for (const r of a.rows) {
    if (Object.keys(r).length !== cols.length || cols.some((c) => !(c in r))) throw new Error(`${what}: 行ごとに列がそろっていない`);
    if (!String(r[mc] ?? "").includes(RUN_MARK)) throw new Error(`${what}: 印の列 ${mc} に実行の印 ${RUN_MARK} が無い行がある（E2E の行と分からないので足さない）`);
  }
  const vars: string[] = [];
  const values = a.rows.map((r, ri) => "(" + cols.map((c, ci) => {
    const v = r[c];
    if (v === null) return "null";
    vars.push("-v", `r${ri}_${ci}=${String(v)}`);
    return `:'r${ri}_${ci}'`;
  }).join(", ") + ")");
  const body = `with ins as (insert into ${t} (${cols.join(", ")}) values ${values.join(", ")} returning ${k}::text as k)\n` +
    `select count(*) as n, count(*) = ${a.rows.length} as ok, string_agg(k, ',') as keys from ins \\gset\n\\echo E2E_KEYS :keys`;
  const out = runTxOut(what, body, vars, JSON.stringify({ table: t, key: k, markColumn: mc, rows: a.rows }));
  const m = /E2E_KEYS (\S+)/.exec(out);
  return m ? m[1].split(",") : [];
}

/**
 * 実行の印つきの行を、連番の1文でまとめて足す（12001件のような大量データ用。足した行は deleteSeriesRows で消す）。
 * - mark は、この実行の印（RUN_MARK）を含む文字列。columns の式の中では :'mark' で参照でき、markColumn の式には必ず :'mark' を含める。
 * - 式の中では g.n（1 から count までの連番）を使える。count は 1〜20000。
 * - 足した件数が count と違えば取り消す。
 */
export function insertSeriesRows(what: string, a: { table: string; markColumn: string; mark: string; count: number; columns: { name: string; expr: string }[] }): void {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!a.mark.includes(RUN_MARK) || a.mark.length < 8) throw new Error(`${what}: 印に実行の印 ${RUN_MARK} が無い（E2E の行と分からないので足さない）`);
  if (!(a.count >= 1 && a.count <= 20000)) throw new Error(`${what}: 件数は1〜20000`);
  const t = ident(a.table), mc = ident(a.markColumn);
  const colName = (n: string) => (n === '"rank"' ? n : ident(n));
  const cols = a.columns.map((c) => colName(c.name));
  const mcol = a.columns.find((c) => c.name === mc);
  if (!mcol || !mcol.expr.includes(":'mark'")) throw new Error(`${what}: 印の列 ${mc} の式に :'mark' が無い`);
  const body = `with ins as (insert into ${t} (${cols.join(", ")}) select ${a.columns.map((c) => c.expr).join(", ")} from generate_series(1, :'cnt'::int) as g(n) returning 1)\n` +
    `select count(*) as n, count(*) = :'cnt'::int as ok from ins \\gset`;
  runTx(what, body, ["-v", `mark=${a.mark}`, "-v", `cnt=${a.count}`], JSON.stringify({ table: t, markColumn: mc, mark: a.mark, count: a.count }));
}

/** insertSeriesRows で足した行を、印で始まる行として消す。消した件数が count と違えば取り消す */
export function deleteSeriesRows(what: string, a: { table: string; markColumn: string; mark: string; count: number }): void {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!a.mark.includes(RUN_MARK) || a.mark.length < 8) throw new Error(`${what}: 印に実行の印 ${RUN_MARK} が無い（E2E の行と分からないので消さない）`);
  const t = ident(a.table), mc = ident(a.markColumn);
  const body = `with d as (delete from ${t} where position(:'mark' in ${mc}) = 1 returning 1)\n` +
    `select count(*) as n, count(*) = :'cnt'::int as ok from d \\gset`;
  runTx(what, body, ["-v", `mark=${a.mark}`, "-v", `cnt=${a.count}`], JSON.stringify({ table: t, markColumn: mc, mark: a.mark, count: a.count }));
}

/**
 * 印つきの親の行（写した受注など）にぶら下がる子の表。column は親の key を指す列（via を与えたときは、via の表の key を指す列）。
 * - via: 子が親を直接指さず、別の子の表（via.table）の行を指すとき（受注 → 明細 → 明細の集計 など）。via.column が親の key を指す列。
 * - eq: 子の行を、さらに「列 = 値」で絞る（在庫履歴の登録元の種類 など）。値は psql の変数で渡す。
 * - maxPerParent: 親1件あたりの子の行の上限（超えたら、そのまとまりを取り消す）。
 */
export type MarkedTreeChild = {
  table: string; column: string; via?: { table: string; key: string; column: string };
  eq?: Record<string, string | number>; maxPerParent: number;
};
export type MarkedTree = {
  parent: { table: string; key: string; markColumn: string };
  /** 親の印の列の値（この値と完全一致する行だけが親）。この実行の印（RUN_MARK）を含むこと */
  value: string;
  /** 消す順（子から先） */
  children: MarkedTreeChild[];
};

function treeChildWhere(c: MarkedTreeChild, i: number, parentKeys: string): { sql: string; vars: string[] } {
  const t = ident(c.table), col = ident(c.column);
  const vars: string[] = [];
  const eq = Object.entries(c.eq ?? {}).map(([k, v], j) => { vars.push("-v", `e${i}_${j}=${String(v)}`); return ` and x.${ident(k)}::text = :'e${i}_${j}'`; }).join("");
  const target = c.via
    ? `(select y.${ident(c.via.key)} from ${ident(c.via.table)} y where y.${ident(c.via.column)} in (${parentKeys}))`
    : `(${parentKeys})`;
  return { sql: `from ${t} x where x.${col} in ${target}${eq}`, vars };
}

/**
 * 印つきの親の行と、その子の行の件数を数える（参照だけ。deleteMarkedTreeInChunks の予行）。親の件数と、子の表ごとの件数を返す。
 */
export function countMarkedTree(a: MarkedTree): { parents: number; children: number[] } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { query } = require("./db") as typeof import("./db");
  const pt = ident(a.parent.table), pk = ident(a.parent.key), pm = ident(a.parent.markColumn);
  const keys = `select p.${pk} from ${pt} p where p.${pm}::text = $1`;
  const parents = Number(query(`select count(*)::text as n from ${pt} p where p.${pm}::text = $1`, [a.value])[0]?.n ?? 0);
  const children = a.children.map((c, i) => {
    const w = treeChildWhere(c, i, keys);
    const params: (string | number)[] = [a.value, ...Object.values(c.eq ?? {})];
    // 参照の窓口は $n で値を渡すので、eq の値（:'e…'）を $2… に置き換える
    let j = 0;
    const sql = `select count(*)::text as n ${w.sql}`.replace(/:'e\d+_\d+'/g, () => `$${2 + j++}`);
    return Number(query(sql, params)[0]?.n ?? 0);
  });
  return { parents, children };
}

/**
 * 印つきの親の行（value と完全一致）を、まとまり（chunk 件）ずつ、子の行ごと消す（大量に写した受注の後片付け。2026-12-02 M05-01 012 で
 * 明細の上限 1〜100000 を超えて止まったため、まとまりごとに分けて消す形を足した。既存の deleteChildRowsOfMarked などは変えない）。
 * - まとまりごとに1つのトランザクション: 親の行を key の順に chunk 件まで選んで行ロックし（ほかの処理がその親に子を足すのを止める）、
 *   子の表を順に消し（各表の件数が「親の件数×maxPerParent」以下）、最後に親を消す（件数がそのまとまりの件数と一致）。外れたら取り消す。
 * - total は消す親の全件数（呼ぶ側が countMarkedTree で数える）。最後のまとまりで件数が合わなければ取り消して投げる。
 * 消した親の件数と、子の表ごとの件数の合計を返す。
 */
export function deleteMarkedTreeInChunks(what: string, a: MarkedTree & { total: number; chunk: number }): { parents: number; children: number[] } {
  assertEnabled(what);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!a.value.includes(RUN_MARK)) throw new Error(`${what}: 親の行の値「${a.value}」に実行の印 ${RUN_MARK} が無い（E2E の行と分からないので消さない）`);
  if (!(a.total >= 1 && a.total <= 200_000)) throw new Error(`${what}: 消す親の件数は1〜200000`);
  if (!(a.chunk >= 1 && a.chunk <= 10_000)) throw new Error(`${what}: まとまりの件数は1〜10000`);
  for (const c of a.children) if (!(c.maxPerParent >= 1 && c.maxPerParent <= 100)) throw new Error(`${what}: ${c.table} の親1件あたりの上限は1〜100`);
  const pt = ident(a.parent.table), pk = ident(a.parent.key), pm = ident(a.parent.markColumn);
  const sums = a.children.map(() => 0);
  let done = 0;
  while (done < a.total) {
    const exp = Math.min(a.chunk, a.total - done);
    const vars: string[] = ["-v", `v=${a.value}`];
    const parts: string[] = [
      "set local lock_timeout = '60s';",
      `create temp table e2e_tree_chunk on commit drop as select p.${pk} as k from ${pt} p limit 0;`,
      `insert into e2e_tree_chunk select p.${pk} from ${pt} p where p.${pm}::text = :'v' order by p.${pk} limit ${exp} for update of p;`,
      `select count(*) as np0 from e2e_tree_chunk \\gset`,
    ];
    a.children.forEach((c, i) => {
      const w = treeChildWhere(c, i, "select k from e2e_tree_chunk");
      vars.push(...w.vars);
      parts.push(`with d as (delete ${w.sql} returning 1)\nselect count(*) as n${i}, count(*) <= :np0 * ${c.maxPerParent} as ok${i} from d \\gset`);
    });
    parts.push(`with d as (delete from ${pt} p where p.${pk} in (select k from e2e_tree_chunk) and p.${pm}::text = :'v' returning 1)\n` +
      `select count(*) as np, (count(*) = :np0 and count(*) = ${exp}) as okp from d \\gset`);
    const oks = [":'okp'::boolean", ...a.children.map((_, i) => `:'ok${i}'::boolean`)].join(" and ");
    const ns = a.children.length ? a.children.map((_, i) => `:'n${i}'`).join(", ") : "''";
    parts.push(`select (${oks}) as ok, :np as n, concat_ws(',', ${ns}) as ns \\gset\n\\echo E2E_STEP_COUNTS :ns`);
    const out = runTxOut(`${what}（${done + 1}〜${done + exp} 件目）`, parts.join("\n"), vars,
      JSON.stringify({ parent: a.parent, value: a.value, chunk: [done + 1, done + exp], children: a.children }));
    const m = /E2E_STEP_COUNTS (\S*)/.exec(out);
    (m && m[1] ? m[1].split(",").map(Number) : []).forEach((n, i) => { sums[i] += n; });
    done += exp;
  }
  return { parents: done, children: sums };
}

/**
 * 実行の印を書ける列を持たない表（番号と数だけの共有マスタ。買取価格対応表など）に、画面に登録の手段が無い行を足す（依頼者了承 2026-12-02）。
 * - 表に印の列が無いので、足した行の主キーを、この実行の印（RUN_MARK）とともに .runs/db_kept_keys.tsv に控える。これをその行の印とする。
 * - absent は「足す前に、重なる行が無いこと」を確かめる SELECT 1文（1行でも返せば足さない＝もとからある行と重ねない・変えない）。
 * - 足した件数が rows と違えば取り消す。足した行の主キーを返す。消すのは deleteKeptRows（控えた主キーだけ）。
 */
const KEPT = path.resolve(__dirname, "..", ".runs", "db_kept_keys.tsv");

function keptLog(state: string, what: string, table: string, key: string, ids: string[]): void {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  fs.mkdirSync(path.dirname(KEPT), { recursive: true });
  if (!fs.existsSync(KEPT)) fs.writeFileSync(KEPT, "時刻\t環境\t実行の印\t状態\t表\t主キーの列\t主キー\t何のため\n");
  for (const id of ids) fs.appendFileSync(KEPT, [new Date().toISOString(), ENV_NAME, RUN_MARK, state, table, key, id, what.replace(/[\t\n]/g, " ")].join("\t") + "\n");
}

export function insertKeptRows(what: string, a: { table: string; key: string; rows: Record<string, Val>[]; absent: Owner }): string[] {
  assertEnabled(what);
  if (a.rows.length === 0) throw new Error(`${what}: 足す行が無い`);
  const t = ident(a.table), k = ident(a.key);
  const cols = Object.keys(a.rows[0]).map(ident);
  if (cols.includes(k)) throw new Error(`${what}: 主キー ${k} は DB に採番させる（値を渡さない）`);
  for (const r of a.rows) if (Object.keys(r).length !== cols.length || cols.some((c) => !(c in r))) throw new Error(`${what}: 行ごとに列がそろっていない`);
  const json = JSON.stringify(a.rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] === null ? null : String(r[c])]))));
  const o = ownerSelect(a.absent, 0);
  const vars: string[] = ["-v", `rows=${json}`, ...o.vars];
  const body = `with v as (select ${cols.join(", ")} from json_populate_recordset(null::${t}, :'rows'::json)),\n` +
    `ins as (insert into ${t} (${cols.join(", ")}) select * from v where not exists (select 1 from (${o.sql}) x) returning ${k}::text as k)\n` +
    `select count(*) as n, count(*) = ${a.rows.length} as ok, coalesce(string_agg(k, ','), '') as keys from ins \\gset\n\\echo E2E_KEYS :keys`;
  const out = runTxOut(what, body, vars, JSON.stringify({ table: t, key: k, rows: a.rows, absent: a.absent }));
  const m = /E2E_KEYS (\S+)/.exec(out);
  const keys = m ? m[1].split(",") : [];
  if (keys.length !== a.rows.length) throw new Error(`${what}: 足した行の主キーを読めない（${out.trim()}）`);
  keptLog("足した", what, t, k, keys);
  return keys;
}

/** この実行で insertKeptRows が足した（.runs/db_kept_keys.tsv に、この実行の印で控えた）主キーか */
export function isKeptKey(table: string, key: string, id: string | number): boolean {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RUN_MARK } = require("./run_marker") as { RUN_MARK: string };
  if (!fs.existsSync(KEPT)) return false;
  return fs.readFileSync(KEPT, "utf-8").split("\n").some((l) => {
    const c = l.split("\t");
    return c[2] === RUN_MARK && c[3] === "足した" && c[4] === table && c[5] === key && c[6] === String(id);
  });
}

/**
 * insertKeptRows で足した行を消す。ids がすべて、この実行の印で控えた主キーでなければ消さない（投げる）。
 * さらに owner（足したときの値と同じ行だけを返す SELECT）に当たる行だけ・件数が合うときだけ確定する（deleteOwnRows）。
 */
export function deleteKeptRows(what: string, a: { table: string; key: string; ids: (string | number)[]; owner: Owner }): void {
  assertEnabled(what);
  const t = ident(a.table), k = ident(a.key);
  const ng = a.ids.filter((id) => !isKeptKey(t, k, id));
  if (ng.length) throw new Error(`${what}: 主キー ${ng.join(",")} は、この実行で足した行と控えていない（消さない）`);
  deleteOwnRows(what, { table: t, key: k, ids: a.ids, owner: a.owner });
  keptLog("消した", what, t, k, a.ids.map(String));
}
