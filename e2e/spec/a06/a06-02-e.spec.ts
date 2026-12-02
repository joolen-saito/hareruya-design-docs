/**
 * A06-02 未完了店頭買取一覧取得 の 003・004（-e。2026-12-01）。正本: cases/A06-02_test_cases.tsv
 * 要求の送り方は a06-02-d.spec.ts と同じ（パスは /api/v1 に読み替え。課題 4239。有効なトークンは管理者のログイン API で受け取る）。
 * 管理者・店舗・店頭買取は、新規登録せず試験支店・決まった印つきの試験管理者・E2E の共有Aに読み替える（seeds/a06-02-e.ts）。
 * 003 の「文字列として含まれ」は正本のとおり、各項目の型が string かを確かめる（アプリの実際の型と違えば不合格として記録する）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { 店頭買取を読む } from "../../db/a06_02_e";
import { 送る, トークンを受け取る, 応答 } from "../../pages/admin/a06_mtgbuyer_api";
import { A0605_ADM } from "../../seeds/a06-05";
import "../../seeds/a06-02";
import "../../seeds/a06-02-d";
import "../../seeds/a06-02-e";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
type 要素 = Record<string, unknown> & { otcBuyOrderId?: unknown; customerInfo?: Record<string, unknown> };
const 配列 = (r: 応答): 要素[] => (Array.isArray(r.json) ? (r.json as 要素[]) : []);

async function 取る(ctx: CaseCtx): Promise<応答> {
  let r!: 応答;
  await ctx.step(1, async () => {
    supplement("ケースの文のパスは API サーバーの入口 /api/v1 に読み替えた（課題 4239）。管理者・店舗・店頭買取は、新規登録せず試験支店・決まった印つきの試験管理者・E2E の共有Aに読み替えた（シードの注記）。有効なトークンは管理者のログイン API で受け取った（値は記録しない）");
    const token = await トークンを受け取る(ctx.page, A0605_ADM.loginId, A0605_ADM.password);
    r = await 送る(ctx.page, "未完了店頭買取一覧取得", { 方式: "GET", パス: "/api/admin/otcBuyOrders.json", トークン: token });
  });
  return r;
}

const 項目 = ["otcBuyOrderId", "assessmentId", "applyDate", "freeComment", "memberName", "otcOrderStatusId", "returnSupply", "callFlg", "adultFlg", "playingFlg", "orderStatusName", "identificationId", "qualifiedInvoiceIssuerFlg", "qualifiedInvoiceIssuerConfirmationFlg", "qualifiedInvoiceIssuerCode"] as const;
const 顧客項目 = ["firstName", "lastName", "birth", "telNo", "zipcode", "jobName", "address"] as const;

caseTest("IT-A06-02-003", async (ctx) => {
  const id = ctx.notes.get("〔店頭買取ID-A0602-共有A〕");
  const r = await 取る(ctx);
  const e = 配列(r).find((x) => String(x.otcBuyOrderId) === id);
  await ctx.step(2, async () => {
    note(`応答 HTTP ${r.ステータス}・配列 ${配列(r).length} 件・店頭買取ID ${id} ${e ? "あり" : "なし"}`);
    note(`各項目の型: ${e ? 項目.map((k) => `${k}=${e[k] === null ? "null" : typeof e[k]}`).join("・") + "・customerInfo=" + (e?.customerInfo ? Object.keys(e.customerInfo).map((k) => `${k}=${e.customerInfo![k] === null ? "null" : typeof e.customerInfo![k]}`).join("・") : "なし") : "（要素なし）"}`);
  });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    expect.soft(e, `店頭買取ID ${id}（共有A）が応答配列に含まれる`).toBeDefined();
    for (const k of 項目) {
      expect.soft(e !== undefined && k in e, `${k} が含まれる`).toBe(true);
      expect.soft(typeof e?.[k], `${k} が文字列`).toBe("string");
    }
    const c = e?.customerInfo;
    expect.soft(c !== null && typeof c === "object" && !Array.isArray(c), "customerInfo がオブジェクトとして含まれる").toBe(true);
    for (const k of 顧客項目) {
      expect.soft(c !== undefined && k in c, `customerInfo.${k} が含まれる`).toBe(true);
      expect.soft(typeof c?.[k], `customerInfo.${k} が文字列`).toBe("string");
    }
  });
});

caseTest("IT-A06-02-004", async (ctx) => {
  const id = ctx.notes.get("〔店頭買取ID-A0602-共有A〕");
  const r = await 取る(ctx);
  const e = 配列(r).find((x) => String(x.otcBuyOrderId) === id);
  await ctx.step(2, async () => { note(`応答 HTTP ${r.ステータス}・店頭買取ID ${id} の JSON: ${JSON.stringify(e)?.slice(0, 700)}`); });
  let d!: ReturnType<typeof 店頭買取を読む>;
  await ctx.step(3, async () => { d = 店頭買取を読む(id); note(`DB: ${JSON.stringify(d)}`); });
  await ctx.expected(async () => {
    const c = e?.customerInfo ?? {};
    expect.soft(e, `店頭買取ID ${id}（共有A）が応答配列に含まれる`).toBeDefined();
    expect.soft(String(e?.otcBuyOrderId), "otcBuyOrderId（DB の店頭買取）").toBe(d.id);
    expect.soft(e?.assessmentId, "assessmentId（DB の査定）").toBe(d.査定ID);
    expect.soft(Date.parse(String(e?.applyDate)), "applyDate（DB の査定申込日と同じ時刻）").toBe(Date.parse(d.申込日時));
    expect.soft(e?.freeComment, "freeComment（DB のフリーコメント）").toBe(d.フリーコメント);
    expect.soft(e?.memberName, "memberName（DB の査定担当者の名前）").toBe(d.査定担当者名);
    expect.soft(String(e?.otcOrderStatusId), "otcOrderStatusId（DB のステータス）").toBe(d.ステータスID);
    expect.soft(e?.orderStatusName, "orderStatusName（DB のステータス名）").toBe(d.ステータス名);
    expect.soft(e?.returnSupply, "returnSupply（DB の返却サプライ）").toBe(d.返却サプライ);
    expect.soft(e?.callFlg, "callFlg（DB の電話通知）").toBe(d.電話通知);
    expect.soft(e?.adultFlg, "adultFlg（DB の成人）").toBe(d.成人);
    expect.soft(e?.playingFlg, "playingFlg（DB の大会参加中）").toBe(d.大会参加中);
    expect.soft(String(e?.identificationId), "identificationId（DB の本人確認）").toBe(String(d.本人確認ID ?? 0));
    expect.soft(e?.qualifiedInvoiceIssuerFlg, "qualifiedInvoiceIssuerFlg（DB の適格請求書発行事業者）").toBe(d.適格請求書);
    expect.soft(e?.qualifiedInvoiceIssuerConfirmationFlg, "qualifiedInvoiceIssuerConfirmationFlg（DB の確認済み）").toBe(d.適格請求書の確認済み);
    expect.soft(e?.qualifiedInvoiceIssuerCode, "qualifiedInvoiceIssuerCode（DB の口座の登録番号）").toBe(d.適格請求書のコード);
    expect.soft(c.firstName, "customerInfo.firstName（DB の氏名の名）").toBe(d.名);
    expect.soft(c.lastName, "customerInfo.lastName（DB の氏名の姓）").toBe(d.姓);
    expect.soft(c.birth, "customerInfo.birth（DB の生年月日）").toBe(d.生年月日);
    expect.soft(c.telNo, "customerInfo.telNo（DB の電話番号）").toBe(d.電話番号);
    expect.soft(c.zipcode, "customerInfo.zipcode（DB の郵便番号）").toBe(d.郵便番号);
    expect.soft(c.jobName, "customerInfo.jobName（DB の職業）").toBe(d.職業名);
  });
});
