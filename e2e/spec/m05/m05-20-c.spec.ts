/**
 * M05-20 出荷指示リスト編集（ページング。019）。正本: cases/M05-20_test_cases.tsv
 * シードは、出荷指示リスト12件を1件ずつ注文して生成し、名前に実行の印を付けた受注タイプを DB でマスタへ足して12件に付ける（seeds/m05-20.ts。2026-11-30）。
 * 受注タイプはケースの終わりに基盤が外して消す。12件を作るのに時間がかかるので、このファイルだけ時間切れを長くする。
 * 手順の注記:
 * - 事前準備③「専用ブラウザで受注タイプ・ID降順・表示件数10で検索し1ページ目を表示」は、手順の前に、注文区分を印つきの受注タイプだけにして検索し、
 *   表示件数10の1ページ目を開いて行う（並び順は既定の出荷指示リストID降順）。
 * - 受注タイプ名「M05-20ページング-019」は、実行の印を付けた値として読む。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { StandbyDetailPage, 受注タイプで検索する, 検索結果のページを開く, 検索結果の出荷指示リストID } from "../../pages/admin/m05_20_standby";
import { M0520_ADMIN, ページングの受注タイプ名 } from "../../seeds/m05-20";

test.describe.configure({ timeout: 3_600_000 });
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M05-20-019", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  await loginAdmin(page, M0520_ADMIN);
  const ids = "ABCDEFGHIJKL".split("").map((x) => notes.get(`〔出荷指示リストID-M0520-019${x}〕`));
  const [A, B] = ids;
  const 一ページ目の期待 = [...ids].reverse().slice(0, 10);
  await 受注タイプで検索する(page, ページングの受注タイプ名(), 10);
  const 一 = await 検索結果の出荷指示リストID(page);
  note(`事前準備: 注文区分「${ページングの受注タイプ名()}」・表示件数10で検索した1ページ目の出荷指示リストID: ${一.join("・")}（シードの L〜C: ${一ページ目の期待.join("・")}。${JSON.stringify(一) === JSON.stringify(一ページ目の期待) ? "一致" : "不一致"}）`);
  const d = new StandbyDetailPage(page);
  let 二: string[] = [];
  let 後: string[] = [];
  await step(1, async () => { await 検索結果のページを開く(page, 2); 二 = await 検索結果の出荷指示リストID(page); note(`2ページ目の出荷指示リストID: ${二.join("・")}（シードの B・A: ${B}・${A}）`); });
  await step(2, async () => { await d.open(A); });
  await step(3, async () => { await d.リスト削除を押す(); });
  await step(4, async () => { await d.確認ダイアログでOKを押す(); 後 = await 検索結果の出荷指示リストID(page); note(`削除のあとの画面: ${new URL(page.url()).pathname}・表示された出荷指示リストID: ${後.join("・")}`); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "出荷指示リスト検索結果の2ページ目へ遷移する").toMatch(/\/standby\/page\/2$/);
    expect.soft(後, `2ページ目に、削除後に残る11件のうち11件目（ID ${B}）が表示される`).toEqual([B]);
  });
});
