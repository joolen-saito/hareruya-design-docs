/**
 * M03-30 基準価格変更CSV登録の群QC（取込が公開側へ届くこと）。正本: cases/M03-30_test_cases.tsv の 073〜076
 *
 * - ブラウザA＝管理画面（ケースの page。操作者 m0330qc-admin）、ブラウザB＝公開側（ケースの中で開く新しいブラウザ。日本語・PC・ログアウト）。
 * - シード（seeds/m03-30-qc-price.ts・seeds/m03-30-qc.ts）が、商品（実行の印つきの商品コード・商品名）と取込ファイル（印つきのファイル名・タブ区切り・5列）を作る。
 *   公開側の検索語は、印つきの商品名（正本の「QC連携M0330004」などに印を付けた値）。
 * - 手順5の「管理画面上部に「登録が完了しました。」が表示されることを確かめる」は、落ちても手順6を続けるため expect.soft。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { 別のブラウザの画面を撮る, scene } from "../../lib/evidence_other";
import { loginAdmin } from "../../lib/session";
import { PriceCsvUploadPage, 画面上部のメッセージ } from "../../pages/admin/m03_30_price_csv";
import { ネット買取一覧でこの商品を読む, ネット買取詳細の買取価格, 一覧でこの商品を読む, 一覧のこの商品, 公開側のブラウザ, 商品詳細の価格, 買取一覧のこの商品, 買取詳細の価格, 詳細の価格 } from "../../pages/front/m03_qc_front";
import { QC操作者 } from "../../seeds/m03-30-qc";
import { m0330QC } from "../../seeds/m03-30-qc-price";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 手順2〜5: 操作者でログインし、基準価格変更CSVアップロード画面で取込ファイルを選んで「CSVファイルのアップロード」を押し、画面上部の「登録が完了しました。」を確かめる */
async function 管理画面で取り込む(page: Page, step: CaseCtx["step"], ファイル: string, ファイル名: string): Promise<void> {
  let upload!: PriceCsvUploadPage;
  await step(2, async () => { await loginAdmin(page, QC操作者.account); });
  await step(3, async () => { upload = new PriceCsvUploadPage(page, "基準価格変更"); await upload.open(); });
  await step(4, async () => {
    await upload.choose(ファイル);
    const r = await upload.submit();
    expect(r.sent, "「CSVファイルのアップロード」で取込の要求が送られた（送られないと手順を実行できない）").toBe(true);
    note(`手順4: 取込の要求の応答 ${r.sent ? r.status : "送られない"}（ファイル ${ファイル名}）`);
  });
  await step(5, async () => {
    const m = await 画面上部のメッセージ(page);
    note(`手順5: 画面上部の表示 成功「${m.成功.join("」「") || "なし"}」・エラー「${m.エラー.join("」「") || "なし"}」・警告「${m.警告.join("」「") || "なし"}」`);
    expect.soft(m.成功.some((t) => t.includes("登録が完了しました。")), "手順5: 管理画面上部に「登録が完了しました。」が表示される").toBe(true);
  });
}

// ---- 073: 商品詳細の価格 ----
caseTest("IT-M03-30-073", async ({ page, browser, step, expected }) => {
  const d = m0330QC("073");
  const b = await 公開側のブラウザ(browser);
  let 前: 詳細の価格 = { 応答: 0, 行: [], 価格: null };
  let 後: 詳細の価格 = { 応答: 0, 行: [], 価格: null };
  try {
    await step(1, async () => {
      前 = await 商品詳細の価格(b.page, d.商品ID);
      note(`手順1: ブラウザBの本店（/ja/）の商品詳細（商品ID ${d.商品ID}）の応答 ${前.応答}・価格・在庫の表の行「${前.行.join(" / ") || "なし"}」`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(1, "ブラウザB（公開側）の商品詳細"));
    });
    await 管理画面で取り込む(page, step, d.ファイル, d.ファイル名);
    await step(6, async () => {
      後 = await 商品詳細の価格(b.page, d.商品ID);
      note(`手順6: ブラウザBの商品詳細（開き直し）の応答 ${後.応答}・価格・在庫の表の行「${後.行.join(" / ") || "なし"}」`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(6, "ブラウザB（公開側）の商品詳細・開き直し"));
    });
    await expected(async () => {
      expect.soft(前.価格, "手順1の商品詳細画面の価格が1,000円").toBe(1000);
      expect.soft(後.価格, "手順6の商品詳細画面の価格が1,200円").toBe(1200);
    });
  } finally { await b.context.close(); }
});

// ---- 074: 商品一覧の価格 ----
caseTest("IT-M03-30-074", async ({ page, browser, step, expected }) => {
  const d = m0330QC("074");
  const b = await 公開側のブラウザ(browser);
  let 前: 一覧のこの商品 = { 件数: -1, 価格: null, セール: null, 出た商品: "" };
  let 後: 一覧のこの商品 = { 件数: -1, 価格: null, セール: null, 出た商品: "" };
  const 読む = async (when: string, n: number) => {
    const r = await 一覧でこの商品を読む(b.page, d.商品名, d.商品ID);
    note(`${when}: ブラウザBの本店（/ja/）のキーワード検索「${d.商品名}」の結果のうち商品ID ${d.商品ID} のカード ${r.件数} 件・価格 ${r.価格 ?? "なし"}（出た商品: ${r.出た商品}）`);
    await 別のブラウザの画面を撮る(b.page, scene.stepLabel(n, `ブラウザB（公開側）の商品一覧・${when}`));
    return r;
  };
  try {
    await step(1, async () => { 前 = await 読む("手順1", 1); });
    await 管理画面で取り込む(page, step, d.ファイル, d.ファイル名);
    await step(6, async () => { 後 = await 読む("手順6", 6); });
    await expected(async () => {
      expect.soft(前.件数, "手順1の商品一覧画面にこの商品が出る（件数）").toBe(1);
      expect.soft(前.価格, "手順1の商品一覧画面のこの商品の価格が1,000円").toBe(1000);
      expect.soft(後.件数, "手順6の商品一覧画面にこの商品が出る（件数）").toBe(1);
      expect.soft(後.価格, "手順6の商品一覧画面のこの商品の価格が1,200円").toBe(1200);
    });
  } finally { await b.context.close(); }
});

// ---- 075: ネット買取商品詳細の価格 ----
caseTest("IT-M03-30-075", async ({ page, browser, step, expected }) => {
  const d = m0330QC("075");
  const b = await 公開側のブラウザ(browser);
  let 前: 買取詳細の価格 = { 応答: 0, 行: [], 買取価格: null };
  let 後: 買取詳細の価格 = { 応答: 0, 行: [], 買取価格: null };
  try {
    await step(1, async () => {
      前 = await ネット買取詳細の買取価格(b.page, d.商品ID);
      note(`手順1: ブラウザBのネット買取商品詳細（/ja/purchase/detail/${d.商品ID}）の応答 ${前.応答}・価格の表の行「${前.行.join(" / ") || "なし"}」`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(1, "ブラウザB（公開側）のネット買取商品詳細"));
    });
    await 管理画面で取り込む(page, step, d.ファイル, d.ファイル名);
    await step(6, async () => {
      後 = await ネット買取詳細の買取価格(b.page, d.商品ID);
      note(`手順6: ブラウザBのネット買取商品詳細（開き直し）の応答 ${後.応答}・価格の表の行「${後.行.join(" / ") || "なし"}」`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(6, "ブラウザB（公開側）のネット買取商品詳細・開き直し"));
    });
    await expected(async () => {
      expect.soft(前.買取価格, "手順1のネット買取商品詳細画面の価格が600円").toBe(600);
      expect.soft(後.買取価格, "手順6のネット買取商品詳細画面の価格が800円").toBe(800);
    });
  } finally { await b.context.close(); }
});

// ---- 076: ネット買取商品一覧の買取価格 ----
caseTest("IT-M03-30-076", async ({ page, browser, step, expected }) => {
  const d = m0330QC("076");
  const b = await 公開側のブラウザ(browser);
  supplement("「ネット買取のサイトのキーワード検索」は、買取トップ（/ja/purchase）のヘッダの検索欄に印つきの商品名を入れて検索し、移った先のネット買取商品一覧を読んだ（開発環境のネット買取商品一覧の画面は、ページのレイアウトが未設定でヘッダが出ないため。2026-11-28 に確かめた）");
  let 前: 買取一覧のこの商品 = { 件数: -1, 買取価格: null, 出た商品: "" };
  let 後: 買取一覧のこの商品 = { 件数: -1, 買取価格: null, 出た商品: "" };
  const 読む = async (when: string, n: number) => {
    const r = await ネット買取一覧でこの商品を読む(b.page, d.商品名, d.商品ID);
    note(`${when}: ブラウザBのネット買取商品一覧で「${d.商品名}」の結果のうち商品ID ${d.商品ID} の行 ${r.件数} 件・買取価格 ${r.買取価格 ?? "なし"}（出た行: ${r.出た商品}）`);
    await 別のブラウザの画面を撮る(b.page, scene.stepLabel(n, `ブラウザB（公開側）のネット買取商品一覧・${when}`));
    return r;
  };
  try {
    await step(1, async () => { 前 = await 読む("手順1", 1); });
    await 管理画面で取り込む(page, step, d.ファイル, d.ファイル名);
    await step(6, async () => { 後 = await 読む("手順6", 6); });
    await expected(async () => {
      expect.soft(前.件数, "手順1のネット買取商品一覧画面にこの商品が出る（件数）").toBe(1);
      expect.soft(前.買取価格, "手順1のネット買取商品一覧画面のこの商品の買取価格が600円").toBe(600);
      expect.soft(後.件数, "手順6のネット買取商品一覧画面にこの商品が出る（件数）").toBe(1);
      expect.soft(後.買取価格, "手順6のネット買取商品一覧画面のこの商品の買取価格が800円").toBe(800);
    });
  } finally { await b.context.close(); }
});
