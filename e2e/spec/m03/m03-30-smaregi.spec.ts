/**
 * M03-30 基準価格変更CSV登録のうち、スマレジ連携のケース。正本: cases/M03-30_test_cases.tsv
 * 依頼者決定 2026-11-24「スマレジの試験環境を使って流す」。対象: 043・044・054・056〜058・060〜072・091・105〜109。
 * シード（seeds/m03-30-smaregi.ts）は画面で商品・規格を作る（連携する規格は保存のときにアプリがスマレジの試験環境へ登録する）。
 * 結果は、アプリの連携の結果（規格のスマレジ連携フラグ・連携の非同期処理・スマレジ連携のAPI呼出履歴）で確かめる。スマレジの管理画面・API は直接は使わない。
 *
 * 「非同期処理の待機中・実行中が0件になるまで待つ」（手順4）は、共有の開発環境では全体を0件にできないので、自分の規格の連携処理が
 * 終わる（完了または失敗）まで待つ。処理が無いとき（連携しない規格）は、取込のなかで処理を登録する作りなので、取込の直後に処理が無いことが確かめられる。
 * 正本の「基準価格変更CSVアップロード画面」「CSVファイルのアップロードボタン」の読み替えは spec/m03/m03-30.spec.ts と同じ。
 */
import { Page, test } from "@playwright/test";
import { expect, CaseCtx, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import * as sm from "../../db/m03_30_smaregi";
import { PriceCsvUploadPage, 画面上部のメッセージ } from "../../pages/admin/m03_30_price_csv";
import { M0330_ADMIN } from "../../seeds/m03-30";
import { 作ったものの, 閾値の確かめ } from "../../seeds/m03-30-smaregi";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function 開く(page: Page): Promise<PriceCsvUploadPage> {
  await loginAdmin(page, M0330_ADMIN);
  return new PriceCsvUploadPage(page, "基準価格変更");
}

let 取込のエラー: string[] = [];

async function アップロードする(page: Page, upload: PriceCsvUploadPage): Promise<void> {
  const r = await upload.submit();
  expect(r.sent, "「CSVファイルをアップロード」で取込の要求が送られた（送られないと手順を実行できない）").toBe(true);
  const m = await 画面上部のメッセージ(page);
  取込のエラー = m.エラー;
  note(`取込の要求の応答: ${r.sent ? r.status : "送られない"}・成功「${m.成功.join("」「") || "なし"}」・エラー「${m.エラー.join("」「") || "なし"}」・警告「${m.警告.join("」「") || "なし"}」`);
}

const 待ち上限ms = 300_000;
const 処理が無いと見るまでms = 20_000;

/**
 * 自分の規格のスマレジ連携の処理が終わるまで待つ。処理が1件もできないときは、取込の直後から一定時間（処理が登録されるのは取込の要求の中なので、
 * 本来は取込の応答の時点で決まっている）見て、できなければ「処理が無い」と確かめたことにする。終わらない処理があれば落とす（環境の問題として報告する）。
 */
async function 連携の処理が終わるまで待つ(規格ID: string): Promise<sm.連携ジョブ[]> {
  const start = Date.now();
  for (;;) {
    const jobs = sm.連携ジョブ(規格ID);
    const open = jobs.filter((j) => j.状態 !== "completed" && j.状態 !== "failed");
    if (jobs.length > 0 && open.length === 0) return jobs;
    if (jobs.length === 0 && Date.now() - start >= 処理が無いと見るまでms) return jobs;
    if (Date.now() - start >= 待ち上限ms) throw new Error(`規格 ${規格ID} の連携の処理が ${待ち上限ms / 1000} 秒たっても終わらない: ${JSON.stringify(jobs)}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

function 取込(seedId: string, o: { 呼出を待つ: boolean; 基準価格: string; 連携フラグ: boolean; 呼出の件数?: number; 閾値: boolean }) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const s = 作ったものの(seedId);
    if (o.閾値) note(`スマレジ連携を自動で有効にする基準価格の閾値（アプリの設定ファイルの値）: ${閾値の確かめ.値}円（設定の確認。書き換えていない）`);
    note(`準備した規格（取込の前）: 商品ID ${s.商品ID}・商品規格ID ${s.商品規格ID}・${JSON.stringify(s.連携前)}・取込ファイル ${s.ファイル名}`);
    const 前のジョブ = sm.連携ジョブ(s.商品規格ID);
    const 前の呼出 = sm.呼出履歴(s.商品規格ID);
    note(`取込の前の、この規格の連携の処理 ${前のジョブ.length} 件・呼出履歴 ${前の呼出.length} 件`);
    if (o.呼出を待つ) expect(前の呼出.length, "事前準備: この規格のスマレジ連携のAPI呼出履歴が0件").toBe(0);
    const upload = await 開く(page);
    取込のエラー = [];
    let after!: sm.連携の状態;
    let jobs: sm.連携ジョブ[] = [];
    let calls: sm.呼出[] = [];
    await step(1, async () => { await upload.open(); });
    await step(2, async () => { await upload.choose(s.ファイル); note(`取込ファイル: ${s.ファイル名}`); });
    await step(3, async () => { await アップロードする(page, upload); });
    if (o.呼出を待つ) {
      await step(4, async () => {
        jobs = await 連携の処理が終わるまで待つ(s.商品規格ID);
        note(`この規格の連携の処理: ${JSON.stringify(jobs)}。環境全体の待機中・実行中は ${sm.待機中と実行中の件数()} 件（ほかの方の処理を含む。参考）`);
        expect(jobs.filter((j) => j.状態 !== "completed" && j.状態 !== "failed"), "この規格の連携の処理に、終わっていないものが無い").toEqual([]);
      });
      await step(5, async () => {
        after = sm.連携の状態(s.商品規格ID);
        calls = sm.呼出履歴(s.商品規格ID);
        note(`取込のあとの規格: ${JSON.stringify(after)}。この規格のスマレジ連携のAPI呼出履歴 ${calls.length} 件: ${JSON.stringify(calls)}`);
      });
    } else {
      await step(4, async () => {
        after = sm.連携の状態(s.商品規格ID);
        jobs = sm.連携ジョブ(s.商品規格ID);
        note(`取込のあとの規格: ${JSON.stringify(after)}。この規格の連携の処理 ${jobs.length} 件`);
      });
    }
    await expected(async () => {
      // 取込が受け付けられなかったときに、「変わらない」「呼出が無い」を合格にしないため、取込のエラーが無いことを先に確かめる
      expect.soft(取込のエラー, "取込のエラーメッセージ（取込が受け付けられた）").toEqual([]);
      expect.soft(after.基準価格, `基準価格が ${s.連携前.基準価格} から更新された`).toBe(o.基準価格);
      expect.soft(after.スマレジ連携フラグ, `スマレジ連携フラグが${o.連携フラグ ? "有効" : "無効"}`).toBe(o.連携フラグ);
      if (o.呼出の件数 !== undefined) {
        expect.soft(calls.length, `この規格のスマレジ連携のAPI呼出履歴の件数（${o.呼出の件数 === 0 ? "呼出が記録されない" : `呼出が${o.呼出の件数}件記録される`}）`).toBe(o.呼出の件数);
      }
    });
  };
}

// ---- 連携フラグの切り替わり（DB確認だけ。4手順） ----
caseTest("IT-M03-30-043", 取込("S-M03-30-DATA-043", { 呼出を待つ: false, 基準価格: "300", 連携フラグ: true, 閾値: false }));
caseTest("IT-M03-30-044", 取込("S-M03-30-DATA-044", { 呼出を待つ: false, 基準価格: "299", 連携フラグ: true, 閾値: false }));
caseTest("IT-M03-30-054", 取込("S-M03-30-DATA-054", { 呼出を待つ: false, 基準価格: "299", 連携フラグ: false, 閾値: true }));
caseTest("IT-M03-30-056", 取込("S-M03-30-DATA-056", { 呼出を待つ: false, 基準価格: "300", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-057", 取込("S-M03-30-DATA-057", { 呼出を待つ: false, 基準価格: "300", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-058", 取込("S-M03-30-DATA-058", { 呼出を待つ: false, 基準価格: "300", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-060", 取込("S-M03-30-DATA-060", { 呼出を待つ: false, 基準価格: "250", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-061", 取込("S-M03-30-DATA-061", { 呼出を待つ: false, 基準価格: "300", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-062", 取込("S-M03-30-DATA-062", { 呼出を待つ: false, 基準価格: "600", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-063", 取込("S-M03-30-DATA-063", { 呼出を待つ: false, 基準価格: "600", 連携フラグ: true, 閾値: true }));
caseTest("IT-M03-30-064", 取込("S-M03-30-DATA-064", { 呼出を待つ: false, 基準価格: "299", 連携フラグ: false, 閾値: true }));

// ---- 呼出履歴（5手順） ----
caseTest("IT-M03-30-065", 取込("S-M03-30-DATA-065", { 呼出を待つ: true, 基準価格: "250", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-066", 取込("S-M03-30-DATA-066", { 呼出を待つ: true, 基準価格: "300", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-067", 取込("S-M03-30-DATA-067", { 呼出を待つ: true, 基準価格: "600", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-068", 取込("S-M03-30-DATA-068", { 呼出を待つ: true, 基準価格: "299", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-069", 取込("S-M03-30-DATA-069", { 呼出を待つ: true, 基準価格: "300", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-070", 取込("S-M03-30-DATA-070", { 呼出を待つ: true, 基準価格: "600", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-071", 取込("S-M03-30-DATA-071", { 呼出を待つ: true, 基準価格: "299", 連携フラグ: false, 呼出の件数: 0, 閾値: true }));
caseTest("IT-M03-30-072", 取込("S-M03-30-DATA-072", { 呼出を待つ: true, 基準価格: "250", 連携フラグ: false, 呼出の件数: 0, 閾値: true }));
caseTest("IT-M03-30-091", 取込("S-M03-30-SMAREGI-091", { 呼出を待つ: true, 基準価格: "200", 連携フラグ: true, 呼出の件数: 0, 閾値: true }));
caseTest("IT-M03-30-105", 取込("S-M03-30-CBSMAREGI-105", { 呼出を待つ: true, 基準価格: "250", 連携フラグ: true, 呼出の件数: 1, 閾値: true }));
caseTest("IT-M03-30-106", 取込("S-M03-30-CBSMAREGI-106", { 呼出を待つ: true, 基準価格: "400", 連携フラグ: false, 呼出の件数: 0, 閾値: true }));
caseTest("IT-M03-30-107", 取込("S-M03-30-CBSMAREGI-107", { 呼出を待つ: true, 基準価格: "200", 連携フラグ: true, 呼出の件数: 0, 閾値: true }));
caseTest("IT-M03-30-108", 取込("S-M03-30-CBSMAREGI-108", { 呼出を待つ: true, 基準価格: "500", 連携フラグ: false, 呼出の件数: 0, 閾値: true }));
caseTest("IT-M03-30-109", 取込("S-M03-30-CBSMAREGI-109", { 呼出を待つ: true, 基準価格: "400", 連携フラグ: false, 呼出の件数: 0, 閾値: true }));
