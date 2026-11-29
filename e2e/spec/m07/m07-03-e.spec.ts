/**
 * M07-03 買取情報編集 のうち、あとから足したケース（023）。正本: cases/M07-03_test_cases.tsv
 * 既存の spec は変えず、同じ部品で書き足した（シードは seeds/m07-06-e.ts）。
 * 実装していないケース（018）: 理由は記録 review/M07_unwritten_2026-11-24_dev.md。
 *
 * 143（買取自動入庫バッチ（B06-01）が流れたあとのDB確認）は、栗野分（2026-11 の取り込みで同じファイルに合わせた）。
 * 2回に分けて流す（B06-01 と同じ。seeds/m07-03-batch.ts の冒頭）。準備の回は手順1で止める（未判定・バッチ未実行）。
 * 手順1「買取自動入庫バッチを実行する」は、開発環境のバッチの環境が毎日 15:00（日本時間）に自動で流すのを待つことに読み替える（正本の外の補い）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの内容を画面の枠に出す, CSVの枠のセル } from "../../lib/evidence_other";
import { CSVを読む } from "../../pages/admin/m07_buy";
import { 一覧から編集を開く } from "../../pages/admin/m07_03_edit";
import { 編集画面からCSVを出す } from "../../pages/admin/m07_06";
import { M0703B_ADMIN } from "../../seeds/m07-03-b";
import { コード023, 名前023, 読んだ前提E } from "../../seeds/m07-06-e";
import { 買取状況の名前 } from "../../db/m07";
import { 本店の在庫 } from "../../db/m07_03";
import { バッチの実行を確かめる143 } from "../../seeds/m07-03-batch";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 見出し9 = ["商品コード", "在庫増減数", "商品名", "販売価格", "買取価格", "言語ID", "略称タグ", "レアリティ", "状態"];
void (null as unknown as Page);

caseTest("IT-M07-03-023", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0703B_ADMIN);
  const 番号 = notes.get("〔買取番号-M0703-023〕");
  let file: import("@playwright/test").Download | null = null;
  let csv: Awaited<ReturnType<typeof CSVを読む>> | null = null;
  let ファイル名 = "";
  await step(1, async () => { await 一覧から編集を開く(page, 番号); });
  await step(2, async () => { file = await 編集画面からCSVを出す(page); });
  await step(3, async () => {
    expect(file, "買取商品一覧CSVのダウンロード").not.toBeNull();
    csv = await CSVを読む(file!);
    ファイル名 = file!.suggestedFilename();
    await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${ファイル名}`, 行: [csv.見出し, ...csv.行.map((r) => csv!.見出し.map((k) => r[k] ?? ""))] }]);
  });
  const p = 読んだ前提E();
  await expected(async () => {
    const 行 = csv!.行.findIndex((r) => r["商品コード"] === コード023());
    expect.soft(csv!.見出し, "見出し行の9項目（買取商品一覧CSV出力項目の順）").toEqual(見出し9);
    expect.soft(csv!.行.length, "データ行の数（売却する明細1件）").toBe(1);
    await expect.soft(CSVの枠のセル(page, 0, 行, "商品コード"), "商品コード").toHaveText(コード023());
    await expect.soft(CSVの枠のセル(page, 0, 行, "在庫増減数"), "在庫増減数（2）").toHaveText(/^2(\.0+)?$/);
    await expect.soft(CSVの枠のセル(page, 0, 行, "商品名"), "商品名").toHaveText(名前023());
    await expect.soft(CSVの枠のセル(page, 0, 行, "販売価格"), "販売価格（1500）").toHaveText(/^1500(\.0+)?$/);
    await expect.soft(CSVの枠のセル(page, 0, 行, "買取価格"), "買取価格（700）").toHaveText(/^700(\.0+)?$/);
    await expect.soft(CSVの枠のセル(page, 0, 行, "言語ID"), "言語ID（日本語）").toHaveText(p.言語ID.JP);
    await expect.soft(CSVの枠のセル(page, 0, 行, "略称タグ"), "略称タグ（CSV23）").toHaveText(p.略称タグ[0]);
    await expect.soft(CSVの枠のセル(page, 0, 行, "レアリティ"), "レアリティ（R）").toHaveText("R");
    await expect.soft(CSVの枠のセル(page, 0, 行, "状態"), "状態（NM）").toHaveText("NM");
  });
  note(`略称タグ「CSV23」は新しく作らず、略称タグの一覧の先頭の既存「${p.略称タグ[0]}」で代えた。商品はグッズ商品CSV登録（開発環境のカテゴリIDの不具合 ECCUBE_HARERUYA-3966）の代わりにカード商品CSV登録で作った。商品コード・商品名は実行の印つき`);
});

caseTest("IT-M07-03-143", async ({ notes, step, expected }) => {
  const A = notes.get("〔買取番号-M0703-143-A〕"), B = notes.get("〔買取番号-M0703-143-B〕");
  let 準備!: ReturnType<typeof バッチの実行を確かめる143>["準備"];
  let 状況A: string | null = null, 状況B: string | null = null;
  let 在庫A: number | null = null, 在庫B: number | null = null;
  await step(1, async () => {
    supplement("買取自動入庫バッチは E2E から起動する入口が無い。開発環境のバッチの環境が毎日 15:00（日本時間）に自動で流すのを待つ形に読み替えた（依頼者決定 2026-11-20）");
    const r = バッチの実行を確かめる143();
    準備 = r.準備;
    note(`準備（${r.準備.作った日時}）のあとの買取自動入庫バッチの実行: ${r.実行.join("・")}`);
  });
  await step(2, async () => { 状況A = 買取状況の名前(A); 状況B = 買取状況の名前(B); });
  await step(3, async () => {
    在庫A = 本店の在庫(準備.商品コードA)?.在庫 ?? null;
    在庫B = 本店の在庫(準備.商品コードB)?.在庫 ?? null;
    note(`商品コードは、準備の回で作った実行の印つきの値（A: ${準備.商品コードA}・B: ${準備.商品コードB}）`);
  });
  await expected(async () => {
    expect.soft(状況A, `買取番号 ${A} の買取状況`).toBe("入庫済み");
    expect.soft(在庫A, "M0703-143-A の本店の在庫").toBe(12);
    expect.soft(状況B, `買取番号 ${B} の買取状況`).toBe("未登録在庫あり");
    expect.soft(在庫B, "M0703-143-B の本店の在庫").toBe(10);
  });
});
