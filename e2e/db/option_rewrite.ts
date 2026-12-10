/**
 * 追加システム設定（全員が使う1件だけの設定）の決まった行の「値」を、バッチを手で流す間だけ DB で書き換えて、必ず元の値へ戻す。
 * 依頼者 2026-12-10「DB直接操作する方式だとしても実行可能とします。」（共有の設定を DB で書き換えてケースの直後に戻すものは流す）・
 * 2026-12-11「すべておすすめで」（手で流すバッチを広げる: B06-02 013・014、B05-06 006、B05-07 005・006）。
 *
 * なぜ画面でなく DB で書くか: 追加システム設定の画面の「登録」は、画面の全部の項目（約30行）を保存し直し、更新者・更新日時も変わる。
 * 1行の値だけを書き、戻したあと全部の列が元と同じことを確かめられるよう、DB で1行の値の列だけを書く。
 * また、買取集計通知先は画面の入力欄がメールアドレス1件の形しか受け付けない（ee AdditionalSystemFormType の Email の制約）ので、
 * 正本の「カンマ区切りの2件」は画面では入れられない。
 *
 * 守り（全員が使う設定なので、lib/db_write.ts の「E2E が作った行だけ」の確かめの外になる。ここで別に守る）:
 * - 書いてよい行は下の「書いてよい設定」のキーだけ。引数で任意のキーを受けない。書くのは値（option_value）の列だけで、更新者・更新日時は触らない。
 * - E2E_DB_WRITE=1 のときだけ動く。
 * - 書き換える直前に行の全部の列を控える（.runs/option_rewrite/<キー>.pending.json。落ちても元の値が分かる）。
 * - 書き換えは「値が控えた値のまま」の1行だけに絞った1つの命令で行い、1行でなければ取り消す（rollback）。戻すときも「値が自分の書いた値のまま」の行だけ戻す。
 * - 流し終えたらすぐ戻し（finally）、戻したあと全部の列（値・更新者・更新日時）が控えと同じことを DB で確かめる。
 * - lib/shared_restore.ts の registerRestore にも登録する（ケースの終わりにもう一度確かめ、戻せていなければ3回まで戻し、だめなら STOP を作って流しを止める）。
 * - 前に戻せずに残った控えがあれば、次に書く前に、値が控えの「書いた値」のままのときだけ元へ戻す（ほかの値なら止める）。
 * - 元の値（人のメールアドレス）は、エビデンス・記録に出さない（控えのファイルは .runs の中だけ）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DB_CONTAINER, DB_MODE, ENV_NAME } from "../config/env";
import { query, Row } from "../lib/db";
import { pgEnvFromUrl, rethrowMasked } from "../lib/pg_conn";
import { registerRestore } from "../lib/shared_restore";

/** 書いてよい設定（呼び名 → キー）。ここに無い設定は書けない */
const 書いてよい設定 = {
  /** B06-02 013・014（買取集計バッチの部門未設定商品通知メールの宛先） */
  買取集計通知先: "otc_summary_mail_address",
  /** B05-06 006（ポイント重複登録通知メールの宛先） */
  スマレジ通信エラー送信メールアドレス: "smaregi_error_mail_address",
  /** B05-07 005・006（ポイント利用が反映されない決済を通知するメールの宛先） */
  ポイント利用が反映されない決済の送信先メールアドレス: "check_nrpu_mail_address",
} as const;
export type 書いてよい設定の名前 = keyof typeof 書いてよい設定;

const RUNS = path.resolve(__dirname, "..", ".runs");
const DIR = path.join(RUNS, "option_rewrite");
const LOG = path.join(DIR, "option_rewrite.log");
const DB_LOG = path.join(RUNS, "db_writes.log");
type 控え = { 名前: 書いてよい設定の名前; キー: string; what: string; 書いた時刻: string; 元: string | null; 書いた値: string; 行: Row };

const 時刻 = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" });
const 控えのファイル = (キー: string) => path.join(DIR, `${キー}.pending.json`);
function 記録(行: string): void {
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(LOG, `${new Date().toISOString()}\t${ENV_NAME}\t${行}\n`);
}

/** 値の見せ方（メールアドレスは出さず、件数だけ。E2E が書いた example.test のアドレスはそのまま） */
export function 値の見せ方(v: string | null): string {
  if (v === null) return "（NULL）";
  const a = v.split(",").map((x) => x.trim()).filter(Boolean);
  if (a.length === 0) return "（空）";
  if (a.every((x) => /@example\.test$/i.test(x))) return a.join(",");
  return `（宛先 ${a.length} 件。アドレスは出さない）`;
}

/** 1行の全部の列（読むだけ） */
function 行を読む(キー: string): Row {
  const rows = query(`select id, option_key, option_value, member_id, update_date from mtb_option where option_key = $1`, [キー]);
  if (rows.length !== 1) throw new Error(`追加システム設定 ${キー} の行が ${rows.length} 行（1行のはず）。書き換えない`);
  return rows[0];
}
const 値の = (r: Row): string | null => (r.option_value === null || r.option_value === undefined ? null : String(r.option_value));
const 同じ行 = (a: Row, b: Row) => JSON.stringify(a) === JSON.stringify(b);

/** 値を from から to へ書く（値が from のままの1行だけ。1行でなければ取り消す） */
function 値を書く(what: string, キー: string, from: string | null, to: string): void {
  if (process.env.E2E_DB_WRITE !== "1") throw new Error(`${what}: DBへの書き込みは E2E_DB_WRITE=1 のときだけ`);
  if (DB_MODE === "none") throw new Error(`${what}: E2E_ENV=${ENV_NAME} はDBの接続先が無い`);
  if (!Object.values(書いてよい設定).includes(キー as never)) throw new Error(`${what}: ${キー} は書いてよい設定に無い`);
  if (to.length > 1000 || /[\r\n]/.test(to)) throw new Error(`${what}: 書く値の形が違う`);
  const 条件 = from === null ? "option_value is null" : "option_value = :'from'";
  const body = `with u as (update mtb_option set option_value = :'to' where option_key = :'key' and ${条件} returning 1)\n` +
    "select count(*) as n, count(*) = 1 as ok from u \\gset";
  const input = `begin;\n${body}\n\\if :ok\ncommit;\n\\echo E2E_WRITE_OK :n\n\\else\nrollback;\n\\echo E2E_WRITE_NG :n\n\\endif\n`;
  const vars = ["-v", `key=${キー}`, "-v", `to=${to}`, ...(from === null ? [] : ["-v", `from=${from}`])];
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
    JSON.stringify({ table: "mtb_option", key: キー, from: 値の見せ方(from), to: 値の見せ方(to), 決定: "依頼者 2026-12-10「DB直接操作…実行可能」・2026-12-11「すべておすすめで」（共有の設定を書き換えて直後に戻す）" })].join("\t") + "\n");
  if (!m || m[1] !== "OK") throw new Error(`${what}: ${キー} の書き換え（${値の見せ方(from)} → ${値の見せ方(to)}）を取り消した（値が ${値の見せ方(from)} の1行がそろわない）`);
}

/** 前に戻せずに残った書き換え（控え）があれば、値が「書いた値」のままのときだけ元へ戻す。戻したら文を返す */
function 残った書き換えを戻す(キー: string): string | null {
  const f = 控えのファイル(キー);
  if (!fs.existsSync(f)) return null;
  const p = JSON.parse(fs.readFileSync(f, "utf-8")) as 控え;
  const now = 値の(行を読む(キー));
  if (now === p.元) { fs.unlinkSync(f); 記録(`残りの控えを消した（値はもう元の値）\t${キー}\t${p.what}`); return null; }
  if (now !== p.書いた値) throw new Error(`【${p.名前}】前の書き換え（${p.what}・${p.書いた時刻}）の控えが残り、今の値 ${値の見せ方(now)} が元の値とも書いた値とも違う。書き換えずに止める（控え ${f}）`);
  値を書く(`${p.what} の戻し（前に戻せずに残った分）`, キー, p.書いた値, p.元 ?? "");
  const after = 行を読む(キー);
  if (!同じ行(after, p.行)) throw new Error(`【${p.名前}】前に残った書き換えを戻したが、行が控えと違う`);
  fs.unlinkSync(f);
  const m = `${時刻()} に、前に戻せずに残っていた ${p.名前} の書き換え（${p.what}・${p.書いた時刻}）を元の値へ戻した`;
  記録(`残りを戻した\t${キー}\t${m}`);
  return m;
}

/** 今の値（読むだけ。アドレスを出すときは 値の見せ方 を通す） */
export function 設定の今の値(名前: 書いてよい設定の名前): string | null {
  return 値の(行を読む(書いてよい設定[名前]));
}

/**
 * 設定を 値 に書き換えて fn を流し、終わったら（失敗しても）すぐ元の値に戻す。
 * 書き換えた時刻・戻した時刻・戻したことの確かめを、記す（エビデンスの注記）へ渡す。戻せなければ大きく失敗させる（ケースの終わりにもう一度戻し、だめなら STOP）。
 */
export async function 設定を書き換えて流す<T>(名前: 書いてよい設定の名前, 値: string, what: string, fn: () => Promise<T>, 記す: (m: string) => void): Promise<T> {
  const キー = 書いてよい設定[名前];
  const 残り = 残った書き換えを戻す(キー);
  if (残り) 記す(残り);
  const 前 = 行を読む(キー);
  const 元 = 値の(前);
  if (元 === null) throw new Error(`追加システム設定 ${名前} の値が NULL（元へ戻すときに同じ形に戻せない）。書き換えずに止める`);
  const 控え: 控え = { 名前, キー, what, 書いた時刻: 時刻(), 元, 書いた値: 値, 行: 前 };
  // ケースの終わり（成否によらず）にもう一度確かめて戻す（戻せなければ lib/shared_restore.ts が STOP を作る）
  registerRestore(`追加システム設定 ${名前}`, { キー, 元の値: 値の見せ方(元), 書く値: 値の見せ方(値) }, async () => {
    const now = 値の(行を読む(キー));
    if (now === 元) return;
    if (now !== 値) throw new Error(`今の値 ${値の見せ方(now)} が元の値とも書いた値とも違う（ほかの方が変えた）`);
    値を書く(`${what} の戻し（ケースの終わり）`, キー, 値, 元 ?? "");
  }, async () => 同じ行(行を読む(キー), 前));
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(控えのファイル(キー), JSON.stringify(控え, null, 2));
  try {
    値を書く(what, キー, 元, 値);
  } catch (e) {
    fs.unlinkSync(控えのファイル(キー));
    throw e;
  }
  const 書いた後 = 値の(行を読む(キー));
  記録(`書き換えた\t${キー}\t${what}\t${値の見せ方(元)} → ${値の見せ方(書いた後)}`);
  記す(`${控え.書いた時刻} に、追加システム設定の「${名前}」（全員が使う設定）を DB で ${値の見せ方(元)} から ${値の見せ方(値)} へ書き換えた`
    + "（依頼者 2026-12-10「DB直接操作…実行可能」・12/11「すべておすすめで」。値の列だけを書き、更新者・更新日時は触らない）");
  try {
    if (書いた後 !== 値) throw new Error(`${what}: 書き換えたあとの値が ${値の見せ方(書いた後)}（${値の見せ方(値)} のはず）`);
    return await fn();
  } finally {
    try {
      値を書く(`${what} の戻し`, キー, 値, 元 ?? "");
      const 後 = 行を読む(キー);
      if (!同じ行(後, 前)) throw new Error("戻したあとの行が書き換え前の控えと違う");
      fs.unlinkSync(控えのファイル(キー));
      記録(`戻した\t${キー}\t${what}\t全部の列が控えと同じ`);
      記す(`${時刻()} に、「${名前}」を元の値（${値の見せ方(元)}）へ戻した。戻したあと DB で、行の全部の列（値・更新者・更新日時）が書き換え前の控えと同じことを確かめた`);
    } catch (e) {
      const msg = `【${名前}を戻せなかった】${what}: ${e instanceof Error ? e.message : String(e)}。控えは ${控えのファイル(キー)}`;
      記録(`戻せなかった\t${キー}\t${msg}`);
      console.error(msg);
      throw new Error(msg);
    }
  }
}
