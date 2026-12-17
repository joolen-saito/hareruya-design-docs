/**
 * M16-07 買取価格対応表（編集）の更新を伴うケース（2026-11-16 追加）。正本: cases/M16-07_test_cases.tsv
 * 試験用の行は足せないので、共有の既存の行（NM価格1000）を使い、買取価格をシード表の値にしてから始める（seeds/m16-07-b.ts）。
 * ケースの終わりに、基盤が画面で元の買取価格へ戻して確かめる。一人で流す（config/solo_cases.tsv）。
 * 開発環境に無い行（NM価格1000・カード状態NM。001・002・017）は、シードが DB に試験の行として足す（依頼者了承 2026-12-02）。ケースの終わりに消す。
 * 識別IDは、正本の 1607xxxxx ではなく、読み替えた既存の行のID。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { BuyPriceEditPage } from "../../pages/admin/m16_07_buy_price";
import { 買取価格の行の値, 買取価格の行, 足した試験の行か } from "../../db/m16_07_buy_price";
import { M1607_ADMIN } from "../../seeds/m16-07";
import { 行のID, 行の指定, 行_001, 行_002, 行_SP } from "../../seeds/m16-07-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 読み替えの注記 = (ids: number[]) => {
  const 足した = ids.filter(足した試験の行か);
  const 既存 = ids.filter((id) => !足した.includes(id));
  return `正本の識別ID（1607xxxxx）は、NM価格1000・カード状態・Foil or Promotion Card? が同じ行（識別ID ${ids.join("・")}）に読み替えた。` +
    (既存.length ? `識別ID ${既存.join("・")} は既存の行で、買取価格はシードでシード表の値にした（ケースの終わりに元へ戻す）。` : "") +
    (足した.length ? `識別ID ${足した.join("・")} は開発環境に無く画面に登録の手段も無いため、シードで DB に足した試験の行（買取価格はシード表の値。ケースの終わりに消す）。` : "");
};
const 数字 = (s: string) => s.replace(/[^\d]/g, "");

function 四行を確かめる(行: 行の指定[], foil: string): Parameters<typeof caseTest>[1] {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, M1607_ADMIN);
    const p = new BuyPriceEditPage(page);
    const ids = 行.map(行のID);
    const 見た: { NM価格: string; 状態: string; Foil: string; 買取価格: string }[] = [];
    await step(1, async () => {
      note(読み替えの注記(ids));
      for (const id of ids) {
        expect(await p.開く(id), `識別ID ${id} の編集画面の応答`).toBe(200);
        const [nm, 状態, f] = (await p.表示項目のセル.allInnerTexts()).map((t) => t.trim());
        見た.push({ NM価格: 数字(nm ?? ""), 状態: 状態 ?? "", Foil: f ?? "", 買取価格: await p.買取価格() });
      }
    });
    await step(2, async () => { note("各画面の値は、手順1で順に開いたときに読んだ。NM価格は金額の表示（記号・桁区切り）を除いた数字で比べた"); });
    await expected(async () => {
      expect.soft(見た.map((x) => x.NM価格), "NM価格（すべて1000）").toEqual(["1000", "1000", "1000", "1000"]);
      expect.soft(見た.map((x) => x.状態), "カード状態（順に NM・SP・MP・HP）").toEqual(["NM", "SP", "MP", "HP"]);
      expect.soft(見た.map((x) => x.Foil), `Foil or Promotion Card?（すべて ${foil}）`).toEqual([foil, foil, foil, foil]);
      expect.soft(見た.map((x) => x.買取価格), "買取価格").toEqual(行.map((x) => String(x.買取価格)));
    });
  };
}
caseTest("IT-M16-07-001", 四行を確かめる(行_001, "NO"));
caseTest("IT-M16-07-002", 四行を確かめる(行_002, "YES"));

caseTest("IT-M16-07-005", async ({ page, step, expected }) => {
  await loginAdmin(page, M1607_ADMIN);
  const p = new BuyPriceEditPage(page);
  const id = 行のID(行_SP);
  let 後: 買取価格の行 | null = null;
  await step(1, async () => { note(読み替えの注記([id])); expect(await p.開く(id), "編集画面の応答").toBe(200); });
  await step(2, async () => { await p.入力する("850"); await p.更新を押す(); });
  await step(3, async () => { 後 = 買取価格の行の値(id); });
  await expected(async () => { expect.soft(後?.買取価格, `識別ID ${id} の買取価格`).toBe(850); });
});

caseTest("IT-M16-07-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1607_ADMIN);
  const p = new BuyPriceEditPage(page);
  const id = 行のID(行_SP);
  await step(1, async () => { note(読み替えの注記([id])); expect(await p.開く(id), "編集画面の応答").toBe(200); });
  await step(2, async () => { await p.入力する("850"); await p.更新を押す(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "遷移先の画面（買取価格対応表（一覧））").toMatch(/\/data\/buy_price_list\/?$/);
  });
});

caseTest("IT-M16-07-016", async ({ page, step, expected }) => {
  await loginAdmin(page, M1607_ADMIN);
  const p = new BuyPriceEditPage(page);
  const id = 行のID(行_SP);
  let 後: 買取価格の行 | null = null;
  await step(1, async () => { note(読み替えの注記([id])); expect(await p.開く(id), "編集画面の応答").toBe(200); });
  await step(2, async () => { await p.入力する("850"); await p.更新を押す(); });
  await step(3, async () => { 後 = 買取価格の行の値(id); });
  await expected(async () => {
    expect.soft(後?.NM価格, "NM価格（1000のまま）").toBe(1000);
    expect.soft(後?.状態コード, "カード状態（SPのまま）").toBe("SP");
    expect.soft(後?.Foil, "Foil or Promotion Card?（NOのまま）").toBe(false);
  });
});

caseTest("IT-M16-07-017", async ({ page, step, expected }) => {
  await loginAdmin(page, M1607_ADMIN);
  const p = new BuyPriceEditPage(page);
  const 全 = [...行_001, ...行_002];
  const ids = 全.map(行のID);
  const 対象 = ids[1];
  const ほか = ids.filter((_, i) => i !== 1);
  let 後: (number | undefined)[] = [];
  await step(1, async () => { note(読み替えの注記(ids)); expect(await p.開く(対象), "編集画面の応答").toBe(200); });
  await step(2, async () => { await p.入力する("850"); await p.更新を押す(); });
  await step(3, async () => { 後 = ほか.map((id) => 買取価格の行の値(id)?.買取価格); });
  await expected(async () => {
    expect.soft(後, `識別ID ${ほか.join("・")} の買取価格（更新されない）`).toEqual(全.filter((_, i) => i !== 1).map((x) => x.買取価格));
  });
});

caseTest("IT-M16-07-019", async ({ page, step, expected }) => {
  await loginAdmin(page, M1607_ADMIN);
  const p = new BuyPriceEditPage(page);
  const id = 行のID(行_SP);
  await step(1, async () => { note(読み替えの注記([id])); expect(await p.開く(id), "編集画面の応答").toBe(200); });
  await step(2, async () => { await p.入力する("850"); await p.更新を押す(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "表示されている画面（買取価格対応表（一覧））").toMatch(/\/data\/buy_price_list\/?$/);
    await expect.soft(page.locator(".c-contentsArea .alert-success, .alert-success").filter({ hasText: "登録が完了しました。" }).first(), "管理画面上部の完了メッセージ「登録が完了しました。」").toBeVisible();
  });
});

caseTest("IT-M16-07-021", async ({ page, step, expected }) => {
  await loginAdmin(page, M1607_ADMIN);
  const p = new BuyPriceEditPage(page);
  const id = 行のID(行_SP);
  let 後: 買取価格の行 | null = null;
  await step(1, async () => { note(読み替えの注記([id])); expect(await p.開く(id), "編集画面の応答").toBe(200); });
  await step(2, async () => { await p.入力する("850"); await p.更新を押す(); });
  await step(3, async () => {
    expect(new URL(page.url()).pathname, "更新後の画面（買取価格対応表（一覧））").toMatch(/\/data\/buy_price_list\/?$/);
    expect(await p.開く(id), "編集画面の応答（開き直し）").toBe(200);
  });
  await step(4, async () => { await p.入力する("700"); await p.更新を押す(); });
  await step(5, async () => { 後 = 買取価格の行の値(id); });
  await expected(async () => { expect.soft(後?.買取価格, `識別ID ${id} の買取価格`).toBe(700); });
});
