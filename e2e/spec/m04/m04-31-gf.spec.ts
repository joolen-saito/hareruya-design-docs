/**
 * M04-31 棚卸計画の在庫反映で入荷通知メールを送るケース IT-M04-31-135（本会員でない会員には送らない）。正本: cases/M04-31_test_cases.tsv。シード: seeds/m04-31-gf.ts
 * 2026-12-08 依頼者「おすすめで」: 店舗TC東京2F は本店（店舗ID 1）に読み替える（12/07 の M04-09 と同じ読み替え）。読み替えの中身は seeds/m04-31-gf.ts の頭に書いた。
 * - 管理者 m0431-gf-tc は、同じ条件の試験管理者B（本店）（m0431_noedit_t）で読み替えた。
 * - 「受信メールを0件にする」は、試験用メール受信環境（共有の受け口）のメールを消さず、在庫反映の操作の前に控えたメールの番号より後に届いたメールだけを数える。
 *   「入荷通知メールが届く」は、その宛先へ件名に「入荷」を含むメールが届くこと（60秒まで待つ）。届かないはずの宛先は30秒待ってから数える（M04-09 と同じ）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { mailIds, mailsTo, mailText } from "../../lib/mail";
import { loginAdmin } from "../../lib/session";
import { InventoryPlanEditPage, InventoryPlanListPage, pressReflectExecute } from "../../pages/admin/m04_31_inventory_plan";
import { NOEDIT_NAME, 棚卸名, 表示名 } from "../../seeds/m04-31";
import { GF依頼者のメール, GF計画ID, TC店, TC管理者, 正本のTC店 } from "../../seeds/m04-31-gf";

test.use({ actionTimeout: 90_000, navigationTimeout: 180_000 });
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

type 届いたメール = { id: number; subject: string; text: string };
/** 控えた番号より後に宛先へ届いたメール。届くはずなら60秒まで待ち、届かないはずなら30秒待ってから数える */
async function 届いたメールを読む(page: Page, address: string, before: Set<number>, 届くはず: boolean): Promise<届いたメール[]> {
  for (let i = 0; i < (届くはず ? 12 : 6); i++) {
    await page.waitForTimeout(5_000);
    if (届くはず && (await mailsTo(address, before)).length > 0) break;
  }
  const out: 届いたメール[] = [];
  for (const m of await mailsTo(address, before)) out.push({ ...m, text: await mailText(m.id) });
  note(`試験用メール受信環境の ${address} 宛の受信メール（在庫反映のあと）: ${JSON.stringify(out.map((m) => m.subject))}`);
  return out;
}

caseTest("IT-M04-31-135", async ({ page, step, expected }) => {
  supplement(`${正本のTC店} は本店（${表示名(TC店)}・店舗ID 1。入荷通知メールを送る店舗）で読み替えた（2026-12-08 依頼者「おすすめで」・12/07 の M04-09 と同じ）。`
    + `管理者 m0431-gf-tc は同じ条件（編集可能店舗とデフォルト検索表示店舗が本店だけ）の ${NOEDIT_NAME} で読み替えた`);
  supplement("試験用メール受信環境のメールは消さず、在庫反映の操作の前に控えたメールの番号より後に届いたメールだけを数えた（「受信メールを0件にする」の代わり）");
  supplement("棚卸名・商品コード・会員のメールアドレスは、前の実行の残りに当たらないよう実行の印つきで作り、ケースの文の値も同じく読んだ");
  const 仮 = GF依頼者のメール("135", "a");
  const 本 = GF依頼者のメール("135", "b");
  const name = 棚卸名("135", "A");
  const id = GF計画ID("135");
  await loginAdmin(page, TC管理者);
  const list = new InventoryPlanListPage(page);
  const edit = new InventoryPlanEditPage(page);
  await step(1, () => list.open());
  await step(2, async () => {
    await list.search({ 店舗: TC店, 在庫区分: ["EC-CUBE"] });
    note(`店舗選択に「${表示名(TC店)}」（${正本のTC店} の読み替え）を選び、在庫区分 EC-CUBE にチェックを付けて検索した: ${norm((await list.resultCount().allInnerTexts()).join(""))}`);
  });
  await step(3, async () => {
    const hit = (await list.rows()).filter((r) => r.棚卸名 === name);
    expect(hit, `棚卸計画一覧に「${name}」の行が1件`).toHaveLength(1);
    await Promise.all([
      page.waitForURL(new RegExp(`/product/stock/inventory_plan/${id}(\\?.*)?$`), { waitUntil: "load", timeout: 60_000 }),
      page.locator(`#inventory_plan_list_main__item--${id} a`).first().click(),
    ]);
    note(`棚卸名「${name}」（棚卸計画ID ${id}）のリンクを押して棚卸計画編集画面を開いた`);
  });
  let before!: Set<number>;
  await step(4, async () => {
    before = await mailIds();
    note(`在庫反映の操作の前に、試験用メール受信環境のメールの番号を控えた（${before.size} 件。${仮} 宛・${本} 宛は、これより後に届いたものだけを数える）`);
    await edit.pressReflect();
  });
  await step(5, async () => {
    const m = await pressReflectExecute(page);
    note(`「実行」を押したあとの画面上部: 成功「${m.成功.join(" / ")}」・エラー「${m.エラー.join(" / ")}」`);
  });
  let 仮のメール: 届いたメール[] = [];
  let 本のメール: 届いたメール[] = [];
  await step(6, async () => {
    本のメール = await 届いたメールを読む(page, 本, before, true);
    仮のメール = await 届いたメールを読む(page, 仮, before, false);
  });
  await expected(async () => {
    expect.soft(本のメール.filter((m) => m.subject.includes("入荷")).length, `本会員 ${本} 宛に入荷通知メールが届く`).toBeGreaterThanOrEqual(1);
    expect.soft(仮のメール.length, `仮会員 ${仮} 宛の受信メールは0件のまま`).toBe(0);
  });
});
