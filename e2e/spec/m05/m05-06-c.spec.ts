/**
 * M05-06 メール一括送信 IT-M05-06-014（本店・支店・スマレジの3受注へ一括送信）。正本: integration_test/casegen/cases/M05-06_test_cases.tsv
 * 2026-12-08 依頼者「おすすめで」（判断待ち10番）で流す。シードは seeds/m05-06.ts（本店・支店）と seeds/m05-06-smaregi.ts（スマレジ受注）。
 * 共通の読み替え（テンプレート・基本情報・メールの受け口・支店受注）は spec/m05/m05-06.spec.ts と同じ。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { テンプレート } from "../../db/m05_06";
import { MailAllPage, 一覧で受注を選ぶ } from "../../pages/admin/m05_06_mail_all";
import { 受け口を控える, 届いたメール } from "../../pages/admin/m05_06_mailbox";
import { M0506_ADMIN, テンプレの読み替え, 作った受注の, 作った受注 } from "../../seeds/m05-06";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 受注一覧で受注を選び、「その他」→「メール一括送信」でメール一括送信画面を開く（spec/m05/m05-06.spec.ts と同じ） */
async function 選んで開く(page: Page, seedId: string, 番号: string): Promise<{ s: MailAllPage; 受注: 作った受注[] }> {
  const 受注 = 作った受注の(seedId);
  const list = await 一覧で受注を選ぶ(page, `m0506-${番号}`, 受注.map((o) => o.注文番号));
  const r = await MailAllPage.一覧から開く(list);
  if (r.警告の文.length) note(`メール一括送信を押したときの確認の窓: ${r.警告の文.join("／")}`);
  const s = new MailAllPage(page);
  expect(await s.入力画面か(), "メール一括送信画面が開いた").toBe(true);
  return { s, 受注 };
}

caseTest("IT-M05-06-014", async ({ page, step, expected }) => {
  await loginAdmin(page, M0506_ADMIN);
  const t = テンプレート(テンプレの読み替え.テンプレA);
  if (!t) throw new Error(`テンプレート ${テンプレの読み替え.テンプレA} が無い`);
  supplement(`テンプレート「M0506テンプレA」は、開発環境に既にある「${t.名前}」で読み替えた（メール管理のテンプレートは全員が使うので足さない）`);
  supplement("支店受注〔注文番号-M0506-014B〕は、本店の受注（注文者「支店 花子」の別の会員）として作った（支店の受注は画面で作れない）");
  supplement("スマレジ受注 05060013-014 は、スマレジ試験環境の API で会員「スマレジ 次郎」の店頭購入の取引を登録してアプリに作らせた受注で読み替えた（注文番号はアプリが振った値。シードの注記）");
  let s!: MailAllPage; let 受注!: 作った受注[]; let 控え!: Set<number>;
  await step(1, async () => {
    ({ s, 受注 } = await 選んで開く(page, "S-M05-06-ORDERS-014", "014"));
    note(`選んだ受注: ${受注.map((o) => `${o.氏名}（注文番号 ${o.注文番号}・受注ID ${o.受注ID}）`).join("・")}`);
    expect(受注, "選んだ受注は3件（本店・支店・スマレジ）").toHaveLength(3);
  });
  await step(2, async () => {
    await s.テンプレを選ぶ(テンプレの読み替え.テンプレA);
    await s.確認を押す();
    expect(await s.確認画面か(), "手動メール通知(確認画面)へ移った").toBe(true);
    note(`確認画面の送信対象: ${JSON.stringify(await s.送信対象())}`);
  });
  await step(3, async () => { 控え = await 受け口を控える(); const r = await s.送信を押す(true); note(`確認の窓: ${r.確認の文.join("／")}`); });
  const 届いた: Record<string, number> = {};
  await step(4, async () => {
    for (const o of 受注) 届いた[o.メール] = (await 届いたメール(o.メール, 控え, 1)).length;
    note(`メールの受け口に届いた数（送信の前に控えた番号より後・宛先ごと）: ${受注.map((o) => `${o.氏名} ${届いた[o.メール]}通`).join("・")}`);
  });
  await expected(async () => {
    for (const o of 受注) expect.soft(届いた[o.メール], `${o.氏名}（${o.メール}）へのメールの数`).toBe(1);
    expect.soft(受注.reduce((n, o) => n + (届いた[o.メール] ?? 0), 0), "合計の通数").toBe(3);
  });
});
