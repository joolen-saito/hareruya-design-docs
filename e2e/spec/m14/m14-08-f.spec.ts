/**
 * M14-08 カードセット詳細(登録・編集・削除) のうち、デッキリスト詳細の画像の選択とのつながりのケース（2026-11-28 追加。054）。正本: cases/M14-08_test_cases.tsv
 * シードは seeds/m14-08-f.ts（F09-06 と同じ作りの、画像の候補が2件のカードとデッキ）。
 * 手順6の「11分待つ」は、手順1で画面を開き終えた時点から660秒（画像の選択結果の保持時間600秒を超える）待つ。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { BASE_URL } from "../../config/env";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { DeckShowPage } from "../../pages/front/f09_06_deck_show";
import { 画像のファイル名 } from "../../pages/admin/f09_06_setup";
import { 入力する, 登録を押す, 編集画面を開く } from "../../pages/admin/m14_08_cardset";
import { expectSaved } from "../../pages/admin/common";
import { M1408QL_ADMIN, QL名 } from "../../seeds/m14-08-f";
import "../../seeds/m14-08-f";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M14-08-054", async ({ page, browser, notes, step, expected }) => {
  test.setTimeout(40 * 60_000);
  const v = new DeckShowPage(page);
  const デッキID = notes.get("〔デッキID-M1408-001〕");
  const 名 = [QL名.カード(), QL名.カード英()];
  let 前 = ""; let 起点 = 0; let 後 = { 数: 0, 取得元: "", 入口: "" };
  const actx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(actx);
    const ap = await actx.newPage();
    ap.setDefaultTimeout(60_000);
    await step(1, async () => { await v.開く(デッキID); 起点 = Date.now(); });
    await step(2, async () => {
      前 = 画像のファイル名((await v.画像の状態(名)).取得元);
      note(`手順2で確かめた画像のファイル名: ${前}`);
      expect(前, `カード『${QL名.カード()}』の画像のファイル名（前提: リリース日の新しい候補X）`).toBe("f1408ql001-x");
    });
    await step(3, async () => { await loginAdmin(ap, M1408QL_ADMIN); });
    await step(4, async () => { await 編集画面を開く(ap, notes.get("〔カードセットID-M1408-001W〕")); });
    await step(5, async () => {
      await 入力する(ap, { リリース日: "2027-01-01" });
      const r = await 登録を押す(ap);
      expect(r.sent, "カードセットWの登録が送信された").toBe(true);
      await expectSaved(ap, "カードセットWのリリース日の変更");
    });
    await step(6, async () => {
      const 残り = 起点 + 660_000 - Date.now();
      if (残り > 0) await page.waitForTimeout(残り);
      note(`手順1で画面を開き終えてから ${Math.round((Date.now() - 起点) / 1000)} 秒待った（保持時間600秒を超える660秒）`);
    });
    await step(7, async () => { await v.開く(デッキID); });
    await step(8, async () => { 後 = await v.画像の状態(名); });
    await expected(async () => {
      const ファイル名 = 画像のファイル名(後.取得元);
      expect.soft(後.数, `開き直した画面のカード『${QL名.カード()}』の画像の数`).toBeGreaterThan(0);
      expect.soft(ファイル名, `開き直した画面のカード『${QL名.カード()}』の画像の取得元のファイル名（${後.取得元}）`).toBe("f1408ql001-w");
      expect.soft(ファイル名, "f1408ql001-x の画像は使われない").not.toBe("f1408ql001-x");
    });
  } finally { await actx.close(); }
});
