/**
 * M04-32 在庫編集承認一覧の廃棄の却下が、支店ECTOPの「SALE中の商品」へ届くこと（103）。正本: cases/M04-32_test_cases.tsv
 *
 * - ブラウザA＝管理画面（ケースの page）、ブラウザB＝公開側（ケースの中で開く新しいブラウザ。日本語・PC・ログアウト）。M04-21 052 と同じ作り（spec/m04/m04-21-q.spec.ts）。
 * - 事前準備の支店・所属は、作らず既存で読み替える（シード S-M04-32-QE-SALE-103 の注記と、ケースの「正本の外の補い」）。
 * - 手順3の「承認ステータスの「未承認」にチェック」は、「承認可能な在庫のみ表示」が初期でチェックされていてチェック欄が選べないとき、
 *   チェックを付けずに検索する（spec/m04/m04-32.spec.ts の 104〜109 と同じ扱い。条件付き）。
 * - 申請者は正本のログインIDで使い回すので、前の回の未承認の在庫編集が残っていることがある。手順4で選ぶ行は、確認モーダルの明細に
 *   この回の商品コード（実行の印つき）がある「在庫編集」の未承認の行にする（行を選ぶための確かめ。注記に残す）。
 */
import { Browser, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { expect, caseTest } from "../../lib/case";
import { 別のブラウザの画面を撮る, scene } from "../../lib/evidence_other";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import {
  checkRow, closeModal, confirmReject, LineItem, ListRow, listRows, modalLineItems, openBulk, openModalFromRow, searchApprovalList,
} from "../../pages/admin/m04_32_approval_list";
import { BranchTopPage } from "../../pages/front/f01_02_branch";
import { m0432QE103, 試験所属 } from "../../seeds/m04-32-q";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const lineOf = (items: LineItem[], code: string) => items.filter((i) => (i["商品名/商品コード"] ?? "").endsWith(` / ${code}`));

/** 公開側のブラウザ（日本語・PC・ログアウト状態）を新しく開く */
async function 公開側のブラウザ(browser: Browser) {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  await hideDebugToolbar(context);
  return { context, page: await context.newPage() };
}

// ---- 103: 廃棄の申請の却下が在庫を戻し、支店ECTOPの「SALE中の商品」に在庫5で出る ----
caseTest("IT-M04-32-103", async ({ page, browser, step, expected }) => {
  const d = m0432QE103();
  const b = await 公開側のブラウザ(browser);
  const top = new BranchTopPage(b.page);
  supplement(`事前準備②の支店「QE0432-001支店」（支店URL qe0432s001）は、店舗を作らない決まりのため、使い回しの試験支店「${d.支店名}」（支店URL ${d.支店URL}）で読んだ。所属は所属のマスタの既存の「${試験所属}」にした`);
  supplement("「この支店で在庫を持つ商品はこの1件だけ」は共有の試験支店では保てないので、「SALE中の商品」のうち商品名「QE0432-001-NAME」（実行の印つき）のカードだけを確かめた");
  const 読む = async (when: string, 番号: number): Promise<{ 件数: number; 在庫の文: string }> => {
    await top.開いている();
    // 前提の確かめ（正本の期待ではない）: アプリは「SALE中の商品」が0件だと区画ごと出さないため、区画の有無は失敗にしない。
    // 0件が描画の失敗でないことを、0件でも必ず出る支店のヘッダで確かめる（M04-21 052 と同じ）。
    const ヘッダ = b.page.locator("header.p-hareruya-header--branch");
    await expect(ヘッダ.locator(".p-hareruya-header__branch-name").first(), `${when}: 支店ECTOPのヘッダの支店名（前提の確かめ・ページが読み込めている）`).toBeVisible({ timeout: 30_000 });
    const 区画 = await top.SALE中.count();
    note(`${when}: 前提の確かめ: 支店ECTOPのヘッダ（支店名）が表示されている。「SALE中の商品」の区画 ${区画} 件（商品0件のときアプリは区画ごと出さない）`);
    const cards = top.SALE中の商品(d.商品名);
    const 件数 = await cards.count();
    const 在庫の文 = 件数 > 0 ? ((await cards.first().locator(".p-hareruya-product-card__stock").first().textContent({ timeout: 10_000 }).catch(() => "")) ?? "").replace(/\s+/g, " ").trim() : "";
    note(`${when}: 「SALE中の商品」の商品名「${d.商品名}」のカード ${件数} 件・在庫の表示「${在庫の文}」`);
    await 別のブラウザの画面を撮る(b.page, scene.stepLabel(番号, `ブラウザB（公開側）の支店ECTOP・${when}`));
    return { 件数, 在庫の文 };
  };
  let 前 = { 件数: -1, 在庫の文: "" };
  let 後 = { 件数: -1, 在庫の文: "" };
  let rows: ListRow[] = [];
  let target: ListRow | null = null;
  try {
    await step(1, async () => {
      const st = await top.open(d.支店URL);
      expect(st, "ブラウザBの支店ECTOPの応答").toBeLessThan(400);
      前 = await 読む("手順1", 1);
    });
    await step(2, async () => { await loginAdmin(page, d.承認者.account); });
    await step(3, async () => {
      const r = await searchApprovalList(page, { 店舗: d.支店名, 承認ステータス: ["未承認"], 登録者所属: 試験所属, 登録者: [d.申請者.名前] });
      if (r.承認ステータス === "選べない") {
        supplement("手順3の「承認ステータスの「未承認」にチェック」は、「承認可能な在庫のみ表示」が初期でチェックされていて承認ステータスのチェック欄が選べないため、チェックを付けずに検索した（画面の仕様。設計書 0202 在庫編集承認一覧(検索入力) L0048）");
      }
      rows = await listRows(page);
      note(`検索結果 ${rows.length} 行: ${rows.map((x) => `${x.承認対象}/${x.承認状態}/${x.在庫変動区分}/${x.合計在庫増減数}`).join("、") || "（なし）"}`);
    });
    await step(4, async () => {
      // 前の回の未承認の在庫編集が残っていることがあるので、確認モーダルの明細にこの回の商品コードがある行を選ぶ（新しい行から見る）
      const cands = rows.filter((x) => x.承認対象 === "在庫編集" && x.承認状態 === "未承認").sort((x, y) => Number(y.id ?? 0) - Number(x.id ?? 0));
      for (const c of cands) {
        await openModalFromRow(page, c);
        const hit = lineOf(await modalLineItems(page), d.商品コード);
        await closeModal(page);
        if (hit.length > 0) { target = c; break; }
      }
      if (!target) throw new Error(`承認対象「在庫編集」・未承認の行のうち、明細に商品コード ${d.商品コード} がある行が無い（候補 ${cands.length} 行）`);
      note(`承認対象「在庫編集」・未承認の行 ${cands.length} 行のうち、確認モーダルの明細に商品コード ${d.商品コード} がある行（ID ${target.id}・在庫変動区分 ${target.在庫変動区分}・合計在庫増減数 ${target.合計在庫増減数}）を選んだ（行を選ぶための確かめ）`);
      await checkRow(page, target, "手順4");
      await openBulk(page, "一括却下");
    });
    await step(5, async () => {
      const r = await confirmReject(page, "QE0432-001-CODE却下");
      note(`却下の確認の文「${r.確認の文}」・却下のあとのメッセージ ${JSON.stringify(r.メッセージ)}`);
    });
    await step(6, async () => {
      const st = await top.open(d.支店URL);
      expect(st, "ブラウザBの支店ECTOPの応答（開き直し）").toBeLessThan(400);
      後 = await 読む("手順6", 6);
    });
    await expected(async () => {
      expect.soft(前.件数, "手順1（廃棄の申請が未承認の間）の「SALE中の商品」に商品名「QE0432-001-NAME」が表示されない（件数）").toBe(0);
      expect.soft(後.件数, "手順6（廃棄の申請の却下後）の「SALE中の商品」に商品名「QE0432-001-NAME」が表示される（件数）").toBe(1);
      expect.soft(後.在庫の文.replace(/[^0-9]/g, ""), "手順6の商品の在庫の項目（数字）が5").toBe("5");
    });
  } finally { await b.context.close(); }
});
