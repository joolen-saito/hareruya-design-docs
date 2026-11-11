/**
 * M07-04 手動メール通知(入力画面)。正本: cases/M07-04_test_cases.tsv
 *
 * メールテンプレート（TEMPLATES）・店舗のメール設定（SHOP、共有の設定）・通知送信履歴のDB確認・受信箱の確認を要さない
 * 001・002・006・007・008・012 を実装した。ほかのケースは実装していない。
 * 手順の注記: 画面の買取番号は7桁表示なので、控えた買取番号を7桁に直して比べる。「買取編集画面へ戻る」は画面では「買取編集画面に戻る」。
 */
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { ManualMailPage } from "../../pages/admin/m07_04_mail";
import { M0704_ADMIN } from "../../seeds/m07-04";

caseTest("IT-M07-04-001", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-001〕");
  let 表示 = "";
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { 表示 = await m.買取番号を読む(); });
  await expected(async () => {
    expect.soft(表示, "買取番号").toBe(m.期待の買取番号(番号));
  });
});

caseTest("IT-M07-04-002", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let t = { 値: "", 表示: "" };
  let f = { 件名: "", 本文: "" };
  await step(1, async () => { await m.開く(notes.get("〔買取番号-M0704-002〕")); });
  await step(2, async () => { t = await m.テンプレートの選択状態(); f = await m.件名と本文を読む(); });
  await expected(async () => {
    expect.soft(t.値, "テンプレ選択の値（未選択は空）").toBe("");
    expect.soft(f.件名, "件名").toBe("");
    expect.soft(f.本文, "メール本文").toBe("");
  });
});

caseTest("IT-M07-04-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.URLを開く("/purchase/mail"); });
  await step(2, async () => { status = m.直近のステータス; });
  await expected(async () => {
    expect.soft(status, "買取番号を指定しない要求のHTTPステータス").toBe(404);
  });
});

caseTest("IT-M07-04-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.開く("9999999"); });
  await step(2, async () => { status = m.直近のステータス; });
  await expected(async () => {
    expect.soft(status, "存在しない買取番号9999999を指定した要求のHTTPステータス").toBe(404);
  });
});

caseTest("IT-M07-04-008", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-008〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.買取編集画面へ戻る(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "遷移先のパス").toMatch(new RegExp(`/purchase/${Number(番号)}/edit$`));
  });
});

caseTest("IT-M07-04-012", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-012〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.件名と本文を入れる("テンプレ未選択件名", "テンプレ未選択本文"); });
  await step(3, async () => { await m.テンプレのrequiredを外す(); });
  await step(4, async () => { await m.確認を押す(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "開き直された画面のパス").toMatch(new RegExp(`/purchase/${Number(番号)}/mail$`));
    expect.soft(await m.項目のエラー(), "項目ごとのエラー表示").toEqual([]);
    const f = await m.件名と本文を読む();
    expect.soft(f.件名, "件名（残らない）").toBe("");
    expect.soft(f.本文, "メール本文（残らない）").toBe("");
  });
});
