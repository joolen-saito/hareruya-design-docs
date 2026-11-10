/**
 * DB への書き込み（シードの準備に限る）。依頼者の承認 2026-11-10「印つきデータは何でも」:
 * E2E が画面で作った「実行の印つき」のテストデータに対してだけ、行の追加・カラムの書き換え・削除をしてよい。
 * 既存の共有データ（ほかの人・ほかの機能のデータ、マスタ、設定）には触れない。
 *
 * 守ること（この関数が強制する）:
 *  - 環境変数 E2E_DB_WRITE=1 のときだけ動く（tools/dev_env.sh が立てる。手元の環境は docker の DB）。
 *  - 1回に1文。insert / update / delete だけ（DDL・権限・copy は拒む）。
 *  - 先に「対象の確かめ」の SELECT を流し、返った行のどれもが「印」（実行の印などの文字列）を含むことを確かめる。
 *    0行、または印を含まない行があれば書かない。
 *  - 書き込みは1つのトランザクションで行い、変わった行数が「最大行数」を超えたら取り消す。
 *  - SQL・値・理由・行数を .runs/db_write.log に残す（資格情報は残さない）。
 * シードの注記には reportCurrentSeedIssue などで「DBで〜を設定した（理由）」を残すこと（項目表の備考に出る）。
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { query, runPsql } from "./db";

const LOG = join(__dirname, "..", ".runs", "db_write.log");

export type 書き込み = {
  理由: string;
  sql: string;
  params?: (string | number)[];
  /** 書き換える行（insert なら紐づく親の行）を返す SELECT。どの行も「印」を含むこと */
  対象の確かめ: string;
  確かめのparams?: (string | number)[];
  /** 対象の確かめの行がすべて含むべき文字列（実行の印・印つきの名前・メールなど） */
  印: string;
  最大行数: number;
};

export function writeTestData(w: 書き込み): number {
  if (process.env.E2E_DB_WRITE !== "1") throw new Error("DB への書き込みは E2E_DB_WRITE=1 のときだけ（依頼者の承認のある環境）");
  const s = w.sql.trim().replace(/;\s*$/, "");
  if (!/^(insert|update|delete)\b/i.test(s) || /;/.test(s) || /\b(truncate|alter|drop|create|grant|revoke|copy)\b/i.test(s)) {
    throw new Error("DB への書き込みは insert / update / delete の1文だけ");
  }
  if (!w.印 || w.印.length < 4) throw new Error("印（4文字以上）が要る");
  if (!(w.最大行数 >= 1 && w.最大行数 <= 500)) throw new Error("最大行数は1〜500");
  const rows = query(w.対象の確かめ, w.確かめのparams ?? []);
  if (rows.length === 0) throw new Error(`書き込みの対象の確かめが0行（${w.理由}）`);
  const bad = rows.filter((r) => !JSON.stringify(r).includes(w.印));
  if (bad.length) throw new Error(`印「${w.印}」を含まない行が対象にある（${bad.length}行）。共有のデータには書かない（${w.理由}）`);

  const params = w.params ?? [];
  const bound = s.replace(/\$(\d+)/g, (_, n) => `:'p${n}'`);
  const vars = params.flatMap((p, i) => ["-v", `p${i + 1}=${String(p)}`]);
  const input = [
    "begin transaction read write;",
    `with t as (${bound} returning 1) select count(*) as n from t \\gset`,
    `select (:n <= ${Math.floor(w.最大行数)}) as ok \\gset`,
    "\\if :ok",
    "commit;",
    "\\else",
    "rollback;",
    "\\endif",
    "select :n as n, :'ok' as ok;",
  ].join("\n") + "\n";
  const out = runPsql(input, vars);
  const last = out.split("\n").filter((l) => /^\d+,/.test(l)).pop() || "";
  const [n, ok] = last.split(",");
  mkdirSync(dirname(LOG), { recursive: true });
  appendFileSync(LOG, `${new Date().toISOString()}\t${ok === "t" ? "書いた" : "取り消した"}\t${n}行\t${w.理由}\t${s.replace(/\s+/g, " ")}\t${JSON.stringify(params)}\n`);
  if (ok !== "t") throw new Error(`変わる行が ${n} 行で最大 ${w.最大行数} 行を超えたので取り消した（${w.理由}）`);
  return Number(n);
}
