/**
 * A16-01 トップバナー情報取得の 001・002・004 のシード（2026-12-04 足した）。正本: cases/A16-01_seed_data.tsv。記録: review/A16-01_progress_2026-12-04.md
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 *
 * トップバナーと言語は、全員が見るトップページに出る共有の設定なので書き換えない（依頼者の指示 2026-11-21。A16-02 と同じ）。
 * 新しいアプリのトップバナーは決まった行を画面で書き換える作りで、画面から行を足せない（M16-01 の記録）。
 * シードでの解釈（正本の外の補い。条件付き）:
 * - LANG: 言語ID 1・2 の値を DB で読んで確かめるだけ。シード表の「記載値へ更新・無ければ登録」は行わない（共有マスタ）。
 * - BASE-001・BASE-002: 決まったID（116011001・116012001）のバナーを作らず、開発環境にある「表示タイプ 1・画像URLあり・言語ID 1 だけに紐づく」
 *   トップバナーを読むだけで使う（001 は番号の小さい方、002 は次の行）。画像URL・リンク先・画像代替テキスト・表示順はシード表の値でなく、その行の値。
 * - NONE-004: トップバナーID 116014999 が無いことを DB で確かめるだけ（あれば止める。共有の行なので消さない）。
 * - SPECIAL-003（表示タイプ 0・画像URLが空・言語ID 1・2 に紐づく）は、開発環境に合う行が無く、行を足すと共有の設定を変えるので作らない（003 は流さない）。
 */
import * as db from "../db/a16_01";
import { defineSeed, reportSeedIssue } from "../lib/seeds";

const シード表の言語 = [
  { ID: 1, 名日: "日本語", 名英: "Japanease", コード: "JP" },
  { ID: 2, 名日: "英語", 名英: "English", コード: "EN" },
];

defineSeed("S-A16-01-LANG", async ({ seed }) => {
  const 違い: string[] = [];
  for (const w of シード表の言語) {
    const got = db.言語を読む(w.ID);
    if (!got) throw new Error(`${seed.シードID}: 言語ID ${w.ID} の言語が無い（共有マスタなので登録せずに止める）`);
    if (got.名日 !== w.名日 || got.名英 !== w.名英 || got.コード !== w.コード) 違い.push(`言語ID ${w.ID} は ${got.名日}/${got.名英}/${got.コード}（シード表は ${w.名日}/${w.名英}/${w.コード}）`);
  }
  reportSeedIssue(seed.シードID, `言語ID 1・2 は共有マスタなので書き換えず、DB で読んで確かめた。${違い.length ? `シード表と違う: ${違い.join("・")}` : "シード表の値と同じ"}`);
});

/** BASE-001・BASE-002 で使う既存のバナー（表示タイプ 1・画像URLあり・言語ID 1 だけ）。何番目を使うか */
function 既存のバナーを使う(seedId: string, 何番目: number, 呼び名: string, notes: { setExtra: (l: string, v: string | number) => void }): number {
  const ids = db.合うバナーのID(1, [1]);
  const id = ids[何番目];
  if (id === undefined) throw new Error(`${seedId}: 表示タイプ 1・画像URLあり・言語ID 1 だけに紐づくトップバナーが ${ids.length} 件しかない（${何番目 + 1} 件目を使う）`);
  notes.setExtra(呼び名, id);
  const b = db.バナーを読む(id);
  reportSeedIssue(seedId, `決まったID のトップバナーは作らず（共有の設定。依頼者の指示 2026-11-21）、開発環境にある「表示タイプ 1・画像URLあり・言語ID 1 だけに紐づく」トップバナー ${ids.length} 件のうち ${何番目 + 1} 件目（ID ${id}・リンク先 ${b?.リンク先 ?? "なし"}）を読むだけで使った。画像URL・リンク先・画像代替テキスト・表示順はシード表の値でなく、その行の値`);
  return id;
}

defineSeed("S-A16-01-BASE-001", { needs: ["S-A16-01-LANG"] }, async ({ seed, notes }) => {
  既存のバナーを使う(seed.シードID, 0, "〔トップバナーID-A1601-001〕", notes);
});

defineSeed("S-A16-01-BASE-002", { needs: ["S-A16-01-LANG"] }, async ({ seed, notes }) => {
  既存のバナーを使う(seed.シードID, 1, "〔トップバナーID-A1601-002〕", notes);
});

defineSeed("S-A16-01-NONE-004", async ({ seed }) => {
  if (db.バナーを読む(116014999)) throw new Error(`${seed.シードID}: トップバナーID 116014999 がある（前提は0件。共有の行なので消さずに止める）`);
  reportSeedIssue(seed.シードID, "トップバナーID 116014999 が無いことを DB で確かめた（共有の行なので消す操作はしない。無いので消すものも無い）");
});
