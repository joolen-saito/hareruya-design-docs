/**
 * M05-11 受注情報編集のスマレジ取引の受注（006・007・032・140。2026-12-01）。正本: cases/M05-11_test_cases.tsv
 * シードは、画面で作った印つきの受注へ、スマレジ取引ID・移行先受注ID・スマレジ受信の履歴を DB で書き足して作る（seeds/m05-11-smaregi.ts）。
 * 受注番号（SMG-1001 など）は画面が振った注文番号に読み替える（エビデンスの「シード作成時の問題」と手順の注記に残す）。
 */
import { Browser, Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 受注ID } from "../../db/m05_01_order_write";
import { 受注の更新履歴 } from "../../db/m05_11_smaregi";
import { OrderEditPage } from "../../pages/admin/m05_11_order_edit";
import { 受注情報の欄の文, 更新履歴の欄, 更新履歴の表, 注文番号の欄のリンク, 注文番号の欄のリンクの要素 } from "../../pages/admin/m05_11_smaregi";
import { M0511_ADMIN_A, 店舗Aの店名 } from "../../seeds/m05-11";
import { スマレジの受注 } from "../../seeds/m05-11-smaregi";

const note = (m: string) => test.info().annotations.push({ type: "手順の注記", description: m });
async function 開く(browser: Browser, page: Page, no: string): Promise<OrderEditPage> {
  const p = new OrderEditPage(page);
  await p.openByOrderNo(no, await 店舗Aの店名(browser));
  return p;
}
const 読み替えの注記 = (r: ReturnType<typeof スマレジの受注>, 正本: { 統合: string; EC: string; 店頭受取: string[] }) =>
  note(`受注番号は画面が振った番号に読み替えた: ${正本.統合}→${r.統合}・${正本.EC}→${r.EC}${r.店頭受取.map((x, i) => `・${正本.店頭受取[i]}→${x}`).join("")}。スマレジ取引IDは実行の印つきの ${r.取引ID}`);

caseTest("IT-M05-11-006", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const r = スマレジの受注("S-M05-11-SMAREGI-READ");
  読み替えの注記(r, { 統合: "SMG-1001", EC: "EC-1001", 店頭受取: ["PICK-1001", "PICK-1002"] });
  let 欄 = "", 取引 = "", 店舗 = "";
  await step(1, async () => { await 開く(browser, page, r.統合); });
  await step(2, async () => {
    const p = new OrderEditPage(page);
    欄 = await p.注文番号の欄();
    取引 = await 受注情報の欄の文(page, "スマレジ取引ID");
    店舗 = await 受注情報の欄の文(page, "店舗");
    note(`注文番号の欄: 「${欄}」／スマレジ取引ID: 「${取引}」／店舗: 「${店舗}」`);
  });
  await expected(async () => {
    const 括弧内 = /\(([^)]*)\)/.exec(欄)?.[1] ?? "";
    expect.soft(欄.startsWith(r.統合), `注文番号の欄の先頭が注文番号 ${r.統合}（正本の SMG-1001）`).toBe(true);
    expect.soft(括弧内.split(/\s*,\s*/).includes(r.EC), `括弧内に EC受注時注文番号 ${r.EC}（正本の EC-1001）（括弧内「${括弧内}」）`).toBe(true);
    expect.soft(new RegExp(`${r.店頭受取[0]}\\s*,\\s*${r.店頭受取[1]}`).test(欄), `店頭受取注文番号が「${r.店頭受取[0]},${r.店頭受取[1]}」のカンマ区切り（正本の PICK-1001,PICK-1002）`).toBe(true);
    expect.soft(取引, "スマレジ取引ID（正本の TRX-M0511-01）").toBe(r.取引ID);
    expect.soft(店舗, "店舗（店舗A）").toBe(await 店舗Aの店名(browser));
  });
});

caseTest("IT-M05-11-007", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const r = スマレジの受注("S-M05-11-SMAREGI-READ");
  読み替えの注記(r, { 統合: "SMG-1001", EC: "EC-1001", 店頭受取: ["PICK-1001", "PICK-1002"] });
  const PICK = r.店頭受取[0];
  let リンク: { 文字: string; href: string }[] = [];
  let 押せた = false;
  await step(1, async () => {
    await 開く(browser, page, r.統合);
    リンク = await 注文番号の欄のリンク(page);
    note(`注文番号の欄のリンク: ${リンク.map((l) => `「${l.文字}」→${l.href}`).join("、") || "（なし）"}`);
  });
  await step(2, async () => {
    const link = 注文番号の欄のリンクの要素(page, PICK);
    押せた = (await link.count()) > 0;
    if (!押せた) { note(`注文番号の欄に、文字が ${PICK} のリンクが無いので押せなかった`); return; }
    await Promise.all([page.waitForURL(/\/order\/\d+\/edit/, { timeout: 60_000 }), link.click({ timeout: 20_000 })]);
    await page.waitForLoadState("load");
  });
  await expected(async () => {
    expect.soft(押せた, `注文番号の欄に ${PICK}（正本の PICK-1001）のリンクがある`).toBe(true);
    expect.soft(/\/order\/(\d+)\/edit/.exec(page.url())?.[1] ?? "", `遷移先が ${PICK} の受注詳細（受注情報編集画面）`).toBe(受注ID(PICK));
  });
});

caseTest("IT-M05-11-032", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const r = スマレジの受注("S-M05-11-SMAREGI-READ");
  読み替えの注記(r, { 統合: "SMG-1001", EC: "EC-1001", 店頭受取: ["PICK-1001", "PICK-1002"] });
  let 表: { 変更日時: string; 変更: string; 更新者: string }[] = [];
  let 記録: ReturnType<typeof 受注の更新履歴> = [];
  await step(1, async () => { await 開く(browser, page, r.統合); });
  await step(2, async () => {
    const 欄 = 更新履歴の欄(page);
    await 欄.scrollIntoViewIfNeeded().catch(() => undefined);
    await expect(欄, "受注データ更新履歴の欄").toBeVisible({ timeout: 20_000 });
    表 = await 更新履歴の表(page);
    記録 = 受注の更新履歴(受注ID(r.統合));
    note(`受注データ更新履歴の表: ${表.map((x) => `${x.変更日時}／${x.変更}／${x.更新者}`).join("、") || "（行なし）"}。DBの更新履歴: ${記録.map((x) => `${x.変更日時}・${x.経路}`).join("、")}`);
  });
  await expected(async () => {
    const スマレジ = 記録.filter((x) => x.経路 === "smaregi");
    expect.soft(スマレジ.length, "スマレジ受信処理で登録された履歴（DB）の件数").toBe(1);
    const 数字 = (t: string) => t.replace(/\D/g, "");
    const 行 = 表.find((x) => スマレジ[0] !== undefined && 数字(x.変更日時) === 数字(スマレジ[0].変更日時));
    expect.soft(行 ? 数字(行.変更日時) : "", `スマレジ受信処理の履歴の変更日時（${スマレジ[0]?.変更日時 ?? "DBに無い"}）が表示される（数字で比べる）`).toBe(スマレジ[0] ? 数字(スマレジ[0].変更日時) : "（DBに無い）");
    expect.soft(行?.更新者 ?? "", "その履歴の更新者（スマレジ）").toBe("スマレジ");
  });
});

caseTest("IT-M05-11-140", async ({ page, browser, step, expected, 撮る画面を替える }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const r = スマレジの受注("S-M05-11-HISTSM-140");
  読み替えの注記(r, { 統合: "M0511-140-SMG", EC: "M0511-140-EC", 店頭受取: [] });
  note("受注データ更新履歴のリンクの文言は「画面操作変更」。これを正本の「変更」として押した（別タブで履歴画面が開く）");
  let h!: OrderEditPage;
  let 欄 = "", 取引 = "";
  await step(1, async () => { await 開く(browser, page, r.統合); });
  await step(2, async () => {
    h = await new OrderEditPage(page).履歴を開く(0);
    撮る画面を替える(h.page);
    await h.status.waitFor({ state: "attached", timeout: 30_000 });
    欄 = await h.注文番号の欄();
    取引 = await 受注情報の欄の文(h.page, "スマレジ取引ID");
    note(`履歴画面の注文番号の欄: 「${欄}」／スマレジ取引ID: 「${取引}」`);
  });
  await expected(async () => {
    const 括弧内 = /\(([^)]*)\)/.exec(欄)?.[1] ?? "";
    expect.soft(欄.startsWith(r.統合), `注文番号 ${r.統合}（正本の M0511-140-SMG）`).toBe(true);
    expect.soft(括弧内.trim(), `括弧内の EC受注時注文番号 ${r.EC}（正本の M0511-140-EC）`).toBe(r.EC);
    expect.soft(取引, "スマレジ取引ID（正本の TRX-M0511-140）").toBe(r.取引ID);
  });
});
