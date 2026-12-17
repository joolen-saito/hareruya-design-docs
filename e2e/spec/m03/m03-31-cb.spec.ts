/**
 * M03-31 セール用価格変更CSV登録の 090〜094（カードの状態ごとの買取価格。2026-12-04 足した）。正本: cases/M03-31_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/m03-31-cb.ts（カードを作る。依頼者決定 2026-11-14）。
 * 既に判定した 084〜088・095〜098 の spec（m03-31-x.spec.ts）の指紋を変えないよう、別のファイルにした。流れは m03-31-x.spec.ts の 088・095 と同じ。
 */
import { test } from "@playwright/test";
import { expect, CaseCtx, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { PriceCsvUploadPage, 画面上部のメッセージ } from "../../pages/admin/m03_30_price_csv";
import { 規格の表示, 規格の表示を読む } from "../../pages/admin/m03_31_x";
import { openClassEdit } from "../../pages/admin/m03_30_products";
import { classRowsFromProductEdit, openProductEditByCode } from "../../pages/admin/m03_23_seed_products";
import { CB_ADMIN, CBの } from "../../seeds/m03-31-cb";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** 取り込んで、状態（MP/SP/HP）の規格の商品規格登録編集画面で買取価格を見る */
function 状態の規格の買取価格を見る(seedId: string, 期待の買取価格: string) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const s = CBの(seedId);
    await loginAdmin(page, CB_ADMIN);
    const upload = new PriceCsvUploadPage(page, "セール用価格変更");
    let got!: 規格の表示;
    let 商品ID = "";
    await step(1, async () => { await upload.open(); });
    await step(2, async () => { await upload.choose(s.ファイル); const r = await upload.submit(); expect(r.sent, "取込の要求が送られた").toBe(true); note(`取込ファイル: ${s.ファイル名}`); });
    await step(3, async () => {
      const m = await 画面上部のメッセージ(page);
      note(`画面上部のメッセージ: 成功「${m.成功.join("」「") || "なし"}」・エラー「${m.エラー.join("」「") || "なし"}」・警告「${m.警告.join("」「") || "なし"}」`);
      expect.soft(m.成功.some((t) => t.includes("登録が完了しました")), "完了のメッセージ「登録が完了しました。」が表示される").toBe(true);
    });
    await step(4, async () => { 商品ID = await openProductEditByCode(page, s.商品コード); });
    await step(5, async () => {
      const rows = await classRowsFromProductEdit(page, 商品ID);
      note(`商品規格一覧: ${rows.map((r) => `${r.商品規格ID}（${r.言語}・${r.状態}）`).join("、")}`);
      const hit = rows.filter((r) => r.言語 === "日本語" && r.状態 === s.状態);
      expect(hit, `商品規格一覧の言語日本語・状態${s.状態}の行は1件`).toHaveLength(1);
      await openClassEdit(page, 商品ID, hit[0].商品規格ID);
      got = await 規格の表示を読む(page);
      note(`商品規格登録編集画面（状態${s.状態}・商品規格ID ${hit[0].商品規格ID}）の表示: ${JSON.stringify(got)}`);
    });
    await expected(async () => {
      expect.soft(got.買取価格, `商品規格登録編集画面の、状態${s.状態}の規格の買取価格`).toBe(期待の買取価格);
    });
  };
}

caseTest("IT-M03-31-090", 状態の規格の買取価格を見る("S-M03-31-CBPRC-090", "3000"));
caseTest("IT-M03-31-091", 状態の規格の買取価格を見る("S-M03-31-CBPRC-091", "12345"));
caseTest("IT-M03-31-092", 状態の規格の買取価格を見る("S-M03-31-CBPRC-092", "2345"));
caseTest("IT-M03-31-093", 状態の規格の買取価格を見る("S-M03-31-CBPRC-093", "3000"));
caseTest("IT-M03-31-094", 状態の規格の買取価格を見る("S-M03-31-CBPRC-094", "12345"));
