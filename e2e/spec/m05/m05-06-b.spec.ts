/**
 * M05-06 メール一括送信機能 の 009（2026-12-04 足した）。正本: cases/M05-06_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。記録: review/M05-06_progress_2026-11-11_dev.md の 12/04 の節。
 * 判定済みのケースの spec（m05-06.spec.ts）の指紋を変えないよう、別のファイルにした。流れは m05-06.spec.ts の 010 と同じ。
 * テンプレートは開発環境に既にある手動送信用のもので読み替え、基本情報は本店のいまの値で確かめる（seeds/m05-06.ts）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { テンプレート } from "../../db/m05_06";
import { MailAllPage, 一覧で受注を選ぶ } from "../../pages/admin/m05_06_mail_all";
import { M0506_ADMIN, テンプレの読み替え, 作った受注の } from "../../seeds/m05-06";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 氏名の形 = (氏名: string) => new RegExp(`^${氏名.split(" ").join("[\\s　]*")}$`);

caseTest("IT-M05-06-009", async ({ page, step, expected }) => {
  await loginAdmin(page, M0506_ADMIN);
  const t = テンプレート(テンプレの読み替え.テンプレA);
  if (!t) throw new Error(`テンプレート ${テンプレの読み替え.テンプレA} が無い`);
  supplement(`テンプレート「M0506テンプレA」は、開発環境に既にある「${t.名前}」で読み替えた（メール管理のテンプレートは全員が使うマスタなので足さない）`);
  const [a, b] = 作った受注の("S-M05-06-ORDERS-009");
  supplement(`本店受注 05060011-009（本店 太郎）・支店受注 05060012-009（支店 花子）は、試験会員がフロントで注文して画面が振った注文番号 ${a.注文番号}・${b.注文番号} に読み替えた` +
    "（本店の受注を先に作り、番号の大小をシード表と同じにした）。支店の受注は画面で作れないので、B も本店の受注（注文者「支店 花子」の別の会員）。" +
    "事前準備⑥の「m0506-009@example.test を含む受注を専用2件だけにする」は、試験会員のメールに実行の印を付けて代え、選ぶのは控えた注文番号の2件だけにした");
  let s!: MailAllPage;
  let 項目: Record<string, string> = {};
  let 対象: { 注文番号: string; 注文者: string }[] = [];
  await step(1, async () => {
    const list = await 一覧で受注を選ぶ(page, "m0506-009", [a.注文番号, b.注文番号]);
    const 並び = await page.locator("table#search_result tbody tr").evaluateAll((trs, ns) => trs.map((tr) => (tr.textContent ?? "")).map((txt) => (ns as string[]).find((n) => txt.includes(n)) ?? "").filter(Boolean), [a.注文番号, b.注文番号]);
    note(`受注情報検索 一覧(検索結果)で、メールアドレスの一部「m0506-009」で検索し、${a.注文番号}（本店 太郎）・${b.注文番号}（支店 花子）の順にチェックを入れた（一覧の上からの並び: ${並び.join("・")}。一覧は注文番号の大きい順）`);
    const r = await MailAllPage.一覧から開く(list);
    if (r.警告の文.length) note(`メール一括送信を押したときの確認の窓: ${r.警告の文.join("／")}`);
    s = new MailAllPage(page);
    expect(await s.入力画面か(), "メール一括送信画面が開いた").toBe(true);
  });
  await step(2, async () => { await s.テンプレを選ぶ(テンプレの読み替え.テンプレA); });
  await step(3, async () => {
    await s.件名を入れる("プレビュー件名");
    await s.ヘッダーを入れる("プレビューヘッダー");
    await s.フッターを入れる("プレビューフッター");
  });
  await step(4, async () => {
    await s.確認を押す();
    項目 = await s.確認画面の項目();
    対象 = await s.送信対象();
    note(`手動メール通知(確認画面)の項目: ${JSON.stringify(項目).slice(0, 800)}`);
    note(`メール送信先情報一覧（上から）: ${対象.map((o) => `${o.注文番号}（${o.注文者}）`).join("・")}`);
  });
  await expected(async () => {
    expect.soft(await s.確認画面か(), "手動メール通知(確認画面)へ遷移する").toBe(true);
    expect.soft(項目["テンプレ選択"], `テンプレ選択が「M0506テンプレA」（読み替えた「${t.名前}」）`).toBe(t.名前);
    expect.soft(項目["件名"], "件名").toBe("プレビュー件名");
    const 本文 = 項目["メッセージ本文"] ?? "";
    expect.soft(本文.includes("プレビューヘッダー"), "メッセージ本文に入力したヘッダー「プレビューヘッダー」").toBe(true);
    expect.soft(本文.includes("プレビューフッター"), "メッセージ本文に入力したフッター「プレビューフッター」").toBe(true);
    expect.soft(対象[0]?.注文番号, `先頭の受注の注文番号（${a.注文番号}）`).toBe(a.注文番号);
    expect.soft(対象[0]?.注文者 ?? "", "先頭の受注の注文者氏名「本店 太郎」").toMatch(氏名の形("本店 太郎"));
  });
});
