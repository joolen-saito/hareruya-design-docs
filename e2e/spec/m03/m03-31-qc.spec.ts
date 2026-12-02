/**
 * M03-31 セール用価格変更CSV登録の群QC（取込が公開側へ届くこと）。正本: cases/M03-31_test_cases.tsv の 071〜076
 *
 * - ブラウザA＝管理画面（ケースの page。操作者 m0330qc-admin）、ブラウザB＝公開側（ケースの中で開く新しいブラウザ。日本語・PC・ログアウト）。
 * - シード（seeds/m03-31-qc.ts・seeds/m03-30-qc.ts）が、商品（実行の印つきの商品コード・商品名）と取込ファイル（印つきのファイル名・タブ区切り）を作る。
 *   公開側の検索語は、印つきの商品名（正本の「QC連携M0331002」などに印を付けた値）。
 * - 072・076 の手順7〜8（5分待って検索し直すことを最大30分まで）は、正本のとおり5分おきに検索し直す。
 * - 手順5の「取込履歴に…の行が加わったことを確かめる」は、取込履歴の一覧にこの回のファイル名の行があるかを確かめる（落ちても手順6以降を続けるため expect.soft）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { 別のブラウザの画面を撮る, scene } from "../../lib/evidence_other";
import { loginAdmin } from "../../lib/session";
import { PriceCsvUploadPage, 画面上部のメッセージ } from "../../pages/admin/m03_30_price_csv";
import { フィードファイルを更新する, ネット買取一覧でこの商品を読む, ネット買取詳細の買取価格, 一覧でこの商品を読む, 一覧のこの商品, 公開側のブラウザ, 商品詳細の価格, 買取詳細の価格, 詳細の価格 } from "../../pages/front/m03_qc_front";
import { QC操作者 } from "../../seeds/m03-30-qc";
import { m0331QC } from "../../seeds/m03-31-qc";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 手順2〜5: 操作者でログインし、セール用価格変更CSVアップロード画面で取込ファイルを選んで「CSVファイルのアップロード」を押し、取込履歴にこの回のファイル名の行が加わったことを確かめる */
async function 管理画面で取り込む(page: Page, step: CaseCtx["step"], ファイル: string, ファイル名: string): Promise<void> {
  let upload!: PriceCsvUploadPage;
  let 前の行 = 0;
  await step(2, async () => { await loginAdmin(page, QC操作者.account); });
  await step(3, async () => {
    upload = new PriceCsvUploadPage(page, "セール用価格変更");
    await upload.open();
    前の行 = (await upload.historyRows()).filter((r) => r.ファイル名 === ファイル名).length;
    note(`手順3: 取込の前の取込履歴の一覧に、ファイル名 ${ファイル名} の行 ${前の行} 件`);
  });
  await step(4, async () => {
    await upload.choose(ファイル);
    const r = await upload.submit();
    expect(r.sent, "「CSVファイルのアップロード」で取込の要求が送られた（送られないと手順を実行できない）").toBe(true);
    const m = await 画面上部のメッセージ(page);
    note(`手順4: 取込の要求の応答 ${r.sent ? r.status : "送られない"}・成功「${m.成功.join("」「") || "なし"}」・エラー「${m.エラー.join("」「") || "なし"}」・警告「${m.警告.join("」「") || "なし"}」`);
  });
  await step(5, async () => {
    await upload.open();
    const rows = (await upload.historyRows()).filter((r) => r.ファイル名 === ファイル名);
    note(`手順5: 取込履歴の一覧のファイル名 ${ファイル名} の行 ${rows.length} 件（${rows.map((r) => `${r.アップロード日時}・${r.作業者}`).join("、") || "なし"}）`);
    expect.soft(rows.length, `手順5: 取込履歴に ${ファイル名} の行が加わった`).toBe(前の行 + 1);
  });
}

// ---- 071・073: 商品詳細の価格 ----
function 詳細で見る(ケース: string, 前の期待: number, 後の期待: number) {
  return async ({ page, browser, step, expected }: CaseCtx): Promise<void> => {
    const d = m0331QC(ケース);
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
        expect.soft(前.価格, `手順1の商品詳細画面の価格が${前の期待.toLocaleString("ja-JP")}円`).toBe(前の期待);
        expect.soft(後.価格, `手順6の商品詳細画面の価格が${後の期待.toLocaleString("ja-JP")}円`).toBe(後の期待);
      });
    } finally { await b.context.close(); }
  };
}
caseTest("IT-M03-31-071", 詳細で見る("071", 1000, 800));
caseTest("IT-M03-31-073", 詳細で見る("073", 800, 1000));

// ---- 072・076: 商品一覧の価格と「Sale」（フィードを送って索引への反映を待つ） ----
function 一覧で見る(ケース: string, 前の期待: { 価格: number; セール: boolean }, 後の期待: { 価格: number; セール: boolean }) {
  return async ({ page, browser, step, expected }: CaseCtx): Promise<void> => {
    const d = m0331QC(ケース);
    const b = await 公開側のブラウザ(browser);
    let 前: 一覧のこの商品 = { 件数: -1, 価格: null, セール: null, 出た商品: "" };
    let 後: 一覧のこの商品 = { 件数: -1, 価格: null, セール: null, 出た商品: "" };
    const 読む = async (when: string, n: number) => {
      const r = await 一覧でこの商品を読む(b.page, d.商品名, d.商品ID);
      note(`${when}: ブラウザBの本店（/ja/）のキーワード検索「${d.商品名}」の結果のうち商品ID ${d.商品ID} のカード ${r.件数} 件・価格 ${r.価格 ?? "なし"}・「Sale」${r.セール === null ? "（カードなし）" : r.セール ? "あり" : "なし"}（出た商品: ${r.出た商品}）`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(n, `ブラウザB（公開側）の商品一覧・${when}`));
      return r;
    };
    try {
      await step(1, async () => { 前 = await 読む("手順1", 1); });
      await 管理画面で取り込む(page, step, d.ファイル, d.ファイル名);
      await step(6, async () => {
        const 案内 = await フィードファイルを更新する(page);
        note(`手順6: ユニサーチフィード作成で「フィードファイルを更新する」を押した（案内: ${案内.join(" → ")}${案内.length > 1 ? "。ほかの送信が実行中の間は1分おきに押し直した" : ""}）`);
      });
      await step(7, async () => { await page.waitForTimeout(5 * 60_000); note("手順7: 5分待った"); });
      await step(8, async () => {
        const t0 = Date.now();
        for (let i = 1; ; i++) {
          後 = await 読む(`手順8（${i}回目・手順7のあと約${Math.round((Date.now() - t0) / 60_000) + 5}分）`, 8);
          if (後.セール !== null && 後.セール !== 前.セール) break;
          if (Date.now() - t0 >= 25 * 60_000) { note("手順8: 「Sale」の有無が手順1から変わらないまま、手順7からあわせて30分たった"); break; }
          await b.page.waitForTimeout(5 * 60_000);
        }
      });
      await expected(async () => {
        expect.soft(前.件数, "手順1の商品一覧画面にこの商品が出る（件数）").toBe(1);
        expect.soft(前.価格, `手順1の商品一覧画面のこの商品の価格が${前の期待.価格.toLocaleString("ja-JP")}円`).toBe(前の期待.価格);
        expect.soft(前.セール, `手順1の商品一覧画面のこの商品に「Sale」が${前の期待.セール ? "表示される" : "表示されない"}`).toBe(前の期待.セール);
        expect.soft(後.件数, "手順8の商品一覧画面にこの商品が出る（件数）").toBe(1);
        expect.soft(後.価格, `手順8の商品一覧画面のこの商品の価格が${後の期待.価格.toLocaleString("ja-JP")}円`).toBe(後の期待.価格);
        expect.soft(後.セール, `手順8の商品一覧画面のこの商品に「Sale」が${後の期待.セール ? "表示される" : "表示されない"}`).toBe(後の期待.セール);
      });
    } finally { await b.context.close(); }
  };
}
caseTest("IT-M03-31-072", 一覧で見る("072", { 価格: 1000, セール: false }, { 価格: 800, セール: true }));
caseTest("IT-M03-31-076", 一覧で見る("076", { 価格: 800, セール: true }, { 価格: 1000, セール: false }));

// ---- 074: ネット買取商品詳細の価格 ----
caseTest("IT-M03-31-074", async ({ page, browser, step, expected }) => {
  const d = m0331QC("074");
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

// ---- 075: ネット買取商品一覧の買取価格 ----
caseTest("IT-M03-31-075", async ({ page, browser, step, expected }) => {
  const d = m0331QC("075");
  const b = await 公開側のブラウザ(browser);
  supplement("「ネット買取のサイトのキーワード検索」は、買取トップ（/ja/purchase）のヘッダの検索欄に印つきの商品名を入れて検索し、移った先のネット買取商品一覧を読んだ（開発環境のネット買取商品一覧の画面は、ページのレイアウトが未設定でヘッダが出ないため。2026-11-28 に確かめた）");
  let 前 = { 件数: -1, 買取価格: null as number | null, 出た商品: "" };
  let 後 = { 件数: -1, 買取価格: null as number | null, 出た商品: "" };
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
