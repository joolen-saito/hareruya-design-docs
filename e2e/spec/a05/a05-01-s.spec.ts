/**
 * A05-01 注文印刷_印刷情報をプリンタへ送信 の 031（-s。2026-12-01）。正本: cases/A05-01_test_cases.tsv
 * 店舗は試験支店に読み替え（依頼者決定 2026-12-01・判断待ち7番）。手順のパス（/api/order/print/direct/{店舗ID}）・送り方は正本のまま
 * （既存の a05-01.spec.ts・a05-02.spec.ts と同じ。ブラウザで開く＝ページで開いた応答を読む、POST は同じブラウザの要求の機能で送り ConnectionType は付けない）。
 * 新アプリの経路は POST だけで ConnectionType=SetResponse のときだけ受注を更新するため、手順どおりでは更新されず、期待結果を満たさない見込み（不合格として記録する）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { 受注の印刷の状態 } from "../../db/a05";
import { 受注の配送方法の名前 } from "../../db/a05_01_s";
import { 印刷結果のXML, 開く, 送る, 応答 } from "../../pages/api/a05_print";
import "../../seeds/a05";
import "../../seeds/a05-01-s";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 見る = (r: 応答) => note(`応答: 状態 ${r.状態}・種類「${r.種類}」・本文 ${r.本文.length > 300 ? `${r.本文.slice(0, 300)}…（${r.本文.length}文字）` : `「${r.本文}」`}`);

caseTest("IT-A05-01-031", async ({ page, notes, step, expected }) => {
  const 店舗 = notes.get("〔店舗ID-A0501-031〕");
  const 受注 = notes.get("〔受注情報ID-A0501-031〕");
  const パス = `/api/order/print/direct/${店舗}`;
  let r1!: 応答, r3!: 応答;
  supplement(`店舗は試験支店（店舗ID ${店舗}）に読み替えた（依頼者決定 2026-12-01）。受注 ${受注} の配送方法は「${受注の配送方法の名前(受注).join("・")}」・対応状況「${受注の印刷の状態(受注).対応状況}」`);
  await step(1, async () => {
    r1 = await 開く(page, パス); 見る(r1);
    expect.soft(r1.本文.includes(受注), `応答XMLに受注情報ID ${受注} が含まれる`).toBe(true);
  });
  await step(2, async () => {
    note("開発者ツールの代わりに、同じブラウザ（同じ Cookie）の要求の機能で POST した。ConnectionType は付けない");
    見る(await 送る(page, パス, { form: { ResponseFile: 印刷結果のXML([{ printjobid: 受注, success: true }]) } }));
  });
  await step(3, async () => { r3 = await 開く(page, パス); 見る(r3); });
  await step(4, async () => { note(`2回目の応答本文: ${r3.本文.length === 0 ? "空文字" : `「${r3.本文.slice(0, 200)}」（${r3.本文.length}文字）`}`); });
  await expected(async () => {
    expect.soft(受注の印刷の状態(受注).対応状況, `受注情報ID ${受注} の対応状況（印刷完了の受信で変わる）`).toBe("ピック中");
    expect.soft(r3.本文, "2回目の要求の応答本文").toBe("");
  });
});
