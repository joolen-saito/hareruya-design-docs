/**
 * M05-21 ピッキングリスト印刷の「受注一覧しきい値」（金額1・金額2）を、ケースの間だけ書き換えて、必ず元の値に戻す。
 * 依頼者 2026-12-10「おすすめで」（しきい値2行を書き換えて戻す）。
 *
 * なぜ DB で書くか: 受注一覧しきい値は画面に入力欄が無い（追加システム設定の入力欄に無い。アプリの AdditionalSystemFormType・
 * additional_system.twig で確かめた）。正本のシード S-M05-21-SETTINGS の投入方法も「DBシードで…指定値へ更新する」。
 *
 * 守り（全員が使う設定なので、lib/db_write.ts の「E2E が作った行だけ」の確かめの外になる。ここで別に守る）:
 * - 書いてよいのは、受注一覧しきい値の金額1・金額2 の2行の「値」の列だけ。キーはこのファイルに固定し、引数でキーを受けない。
 *   更新者・更新日時の列は触らない。ほかの行・ほかの設定は書かない。
 * - E2E_DB_WRITE=1 のときだけ動く。
 * - 書き換える直前に2行の全部の列を控え、値が開発環境の値（980・4800）でなければ書き換えずに止める。
 * - 書き換えは「値が控えた値のまま」の行だけに絞った1つの命令で行い、2行そろって変わらなければ取り消す（rollback）。
 *   戻すときも「値が自分の書いた値のまま」の行だけを戻す（その間にほかの方が変えていたら戻さずに大きく失敗させる）。
 * - 戻したあと、2行の全部の列（値・更新者・更新日時）が控えと同じことを DB で確かめる。違えば大きく失敗させる。
 * - 書いた・戻した記録を .runs/m05_21_threshold.log と .runs/db_writes.log に残す。書いている間は .runs/m05_21_threshold.pending.json を置く。
 *   ワーカーが落ちて戻せずに終わったときは、次に書く前に、この控えを見て（値が控えの「書いた値」のままなら）元へ戻す。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DB_CONTAINER, DB_MODE, ENV_NAME } from "../config/env";
import { query, Row } from "../lib/db";
import { pgEnvFromUrl, rethrowMasked } from "../lib/pg_conn";

export type しきい値 = { 金額1: string; 金額2: string };
/** 開発環境の値（これ以外のときは書き換えない） */
export const 開発環境のしきい値: しきい値 = { 金額1: "980", 金額2: "4800" };

const RUNS = path.resolve(__dirname, "..", ".runs");
const LOG = path.join(RUNS, "m05_21_threshold.log");
const DB_LOG = path.join(RUNS, "db_writes.log");
const PENDING = path.join(RUNS, "m05_21_threshold.pending.json");
type 控え = { what: string; 書いた時刻: string; 元: しきい値; 書いた値: しきい値; 行: Row[] };

const 時刻 = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" });
function 記録(行: string): void {
  fs.mkdirSync(RUNS, { recursive: true });
  fs.appendFileSync(LOG, `${new Date().toISOString()}\t${ENV_NAME}\t${行}\n`);
}

/** 2行の全部の列（読むだけ） */
function 二行を読む(): Row[] {
  const rows = query(`select id, option_key, option_value, member_id, update_date from mtb_option where option_key in ('order_list_threshold_price_1', 'order_list_threshold_price_2') order by option_key`);
  if (rows.length !== 2) throw new Error(`受注一覧しきい値の行が ${rows.length} 行（2行のはず）。書き換えない`);
  return rows;
}
const 値の = (rows: Row[]): しきい値 => ({
  金額1: String(rows.find((r) => r.option_key === "order_list_threshold_price_1")?.option_value ?? ""),
  金額2: String(rows.find((r) => r.option_key === "order_list_threshold_price_2")?.option_value ?? ""),
});
const 同じ = (a: しきい値, b: しきい値) => a.金額1 === b.金額1 && a.金額2 === b.金額2;
const 文 = (t: しきい値) => `金額1=${t.金額1}・金額2=${t.金額2}`;

/** 2行の値を from から to へ書き換える（値が from のままの2行がそろうときだけ確定する） */
function 値を書く(what: string, from: しきい値, to: しきい値): void {
  if (process.env.E2E_DB_WRITE !== "1") throw new Error(`${what}: DBへの書き込みは E2E_DB_WRITE=1 のときだけ`);
  if (DB_MODE === "none") throw new Error(`${what}: E2E_ENV=${ENV_NAME} はDBの接続先が無い`);
  for (const v of [from.金額1, from.金額2, to.金額1, to.金額2]) if (!/^\d{1,9}$/.test(v)) throw new Error(`${what}: しきい値「${v}」は数字でない`);
  const body = "with u as (update mtb_option set option_value = case option_key when 'order_list_threshold_price_1' then :'to1' else :'to2' end\n" +
    "  where (option_key = 'order_list_threshold_price_1' and option_value = :'from1') or (option_key = 'order_list_threshold_price_2' and option_value = :'from2') returning 1)\n" +
    "select count(*) as n, count(*) = 2 as ok from u \\gset";
  const input = `begin;\n${body}\n\\if :ok\ncommit;\n\\echo E2E_WRITE_OK :n\n\\else\nrollback;\n\\echo E2E_WRITE_NG :n\n\\endif\n`;
  const vars = ["-v", `from1=${from.金額1}`, "-v", `from2=${from.金額2}`, "-v", `to1=${to.金額1}`, "-v", `to2=${to.金額2}`];
  const args = ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-At", ...vars, "-f", "-"];
  // 読み取り専用の既定（PGOPTIONS）を、この接続だけ外す。接続先は環境変数で渡す（エラーの文に接続URLを出さない）
  const env = { ...process.env, ...pgEnvFromUrl(), PGOPTIONS: "-c default_transaction_read_only=off" };
  const opt = { input, encoding: "utf-8" as const, env, maxBuffer: 16 * 1024 * 1024 };
  let out: string;
  try {
    out = DB_MODE === "url"
      ? execFileSync("psql", args, opt)
      : execFileSync("docker", ["exec", "-i", DB_CONTAINER, "sh", "-c",
        'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -U "$POSTGRES_USER" -d "${POSTGRES_DB:-eccubedb}" "$@"', "psql", ...args], opt);
  } catch (e) { rethrowMasked(e); }
  const m = /E2E_WRITE_(OK|NG) (\d+)/.exec(out);
  fs.mkdirSync(RUNS, { recursive: true });
  fs.appendFileSync(DB_LOG, [new Date().toISOString(), ENV_NAME, what, m ? m[1] : "?", m ? m[2] : "?",
    JSON.stringify({ table: "mtb_option", keys: ["order_list_threshold_price_1", "order_list_threshold_price_2"], from, to, 決定: "依頼者 2026-12-10「おすすめで」（しきい値2行を書き換えて戻す）" })].join("\t") + "\n");
  if (!m || m[1] !== "OK") throw new Error(`${what}: 受注一覧しきい値の書き換え（${文(from)} → ${文(to)}）を取り消した（値が ${文(from)} の2行がそろわない）`);
}

/** 前に戻せずに残った書き換え（.runs の控え）があれば、値が「書いた値」のままのときだけ元へ戻す。戻したら文を返す */
function 残った書き換えを戻す(): string | null {
  if (!fs.existsSync(PENDING)) return null;
  const p = JSON.parse(fs.readFileSync(PENDING, "utf-8")) as 控え;
  const now = 値の(二行を読む());
  if (同じ(now, p.元)) { fs.unlinkSync(PENDING); 記録(`残りの控えを消した（値はもう元の ${文(p.元)}）\t${p.what}`); return null; }
  if (!同じ(now, p.書いた値)) throw new Error(`【受注一覧しきい値】前の書き換え（${p.what}・${p.書いた時刻}）の控えが残り、今の値 ${文(now)} が元の値（${文(p.元)}）とも書いた値（${文(p.書いた値)}）とも違う。触らずに止める`);
  値を書く(`${p.what} の戻し（前に戻せずに残った分）`, p.書いた値, p.元);
  const after = 二行を読む();
  if (JSON.stringify(after) !== JSON.stringify(p.行)) throw new Error(`【受注一覧しきい値】前に残った書き換えを戻したが、2行が控えと違う（${JSON.stringify(after)}）`);
  fs.unlinkSync(PENDING);
  const m = `${時刻()} に、前に戻せずに残っていた書き換え（${p.what}・${p.書いた時刻} に ${文(p.書いた値)}）を元の ${文(p.元)} へ戻した`;
  記録(`残りを戻した\t${m}`);
  return m;
}

/**
 * 受注一覧しきい値を 値 に書き換えて fn を流し、終わったら（失敗しても）必ず元の値に戻す。
 * 書き換えた時刻・戻した時刻・戻したことの確かめを、記す（エビデンスの注記）へ渡す。戻せなければ大きく失敗させる。
 */
export async function しきい値を書き換えて流す<T>(what: string, 値: しきい値, fn: () => Promise<T>, 記す: (m: string) => void): Promise<T> {
  const 残り = 残った書き換えを戻す();
  if (残り) 記す(残り);
  const 前 = 二行を読む();
  const 元 = 値の(前);
  if (!同じ(元, 開発環境のしきい値)) {
    throw new Error(`受注一覧しきい値が ${文(元)}（${文(開発環境のしきい値)} のはず）。全員が使う設定なので書き換えずに止める`);
  }
  const 控え: 控え = { what, 書いた時刻: 時刻(), 元, 書いた値: 値, 行: 前 };
  fs.mkdirSync(RUNS, { recursive: true });
  fs.writeFileSync(PENDING, JSON.stringify(控え, null, 2));
  try {
    値を書く(what, 元, 値);
  } catch (e) {
    fs.unlinkSync(PENDING);
    throw e;
  }
  const 書いた後 = 値の(二行を読む());
  記録(`書き換えた\t${what}\t${文(元)} → ${文(書いた後)}`);
  記す(`${控え.書いた時刻} に、受注一覧しきい値（全員が使う設定）を DB で ${文(元)} から ${文(値)} へ書き換えた（依頼者 2026-12-10「おすすめで」。画面に入力欄が無く、正本のシード S-M05-21-SETTINGS の投入方法も DB）。書き換えたあとの DB の値は ${文(書いた後)}`);
  try {
    if (!同じ(書いた後, 値)) throw new Error(`${what}: 書き換えたあとの値が ${文(書いた後)}（${文(値)} のはず）`);
    return await fn();
  } finally {
    try {
      値を書く(`${what} の戻し`, 値, 元);
      const 後 = 二行を読む();
      if (JSON.stringify(後) !== JSON.stringify(前)) {
        throw new Error(`戻したあとの2行が書き換え前の控えと違う（前 ${JSON.stringify(前)} / 後 ${JSON.stringify(後)}）`);
      }
      fs.unlinkSync(PENDING);
      const t = 時刻();
      記録(`戻した\t${what}\t${文(値)} → ${文(値の(後))}\t2行の全部の列が控えと同じ`);
      記す(`${t} に、受注一覧しきい値を元の ${文(元)} へ戻した。戻したあと DB で、2行の全部の列（値・更新者・更新日時）が書き換え前の控えと同じことを確かめた（書き換えていた間: ${控え.書いた時刻}〜${t}）`);
    } catch (e) {
      const msg = `【受注一覧しきい値を戻せなかった】${what}: ${e instanceof Error ? e.message : String(e)}。控えは ${PENDING}（元の値 ${文(元)}）`;
      記録(`戻せなかった\t${msg}`);
      console.error(msg);
      throw new Error(msg);
    }
  }
}
