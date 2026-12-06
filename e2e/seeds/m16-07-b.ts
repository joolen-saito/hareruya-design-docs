/**
 * M16-07 買取価格対応表（編集）の、2026-11-16 に足したシード（更新を伴うケース）。
 *
 * 読み替え: シード表の試験用の行（識別ID 1607xxxxx）は、買取価格対応表に登録画面が無く足せない。共有の既存の行のうち、
 * NM価格1000・カード状態・Foil or Promotion Card? がシード表と同じ行（いちばん小さいID）を使い、買取価格だけをシード表の値にする。
 * 書き換える前に画面で行を控え、ケースの終わりに画面で元の買取価格へ戻して確かめる（lib/shared_restore.ts）。一人で流す（config/solo_cases.tsv）。
 * 開発環境に同じ行が無いとき（NM価格1000・カード状態NM の行。IT-M16-07-001・002・017）は、DB に試験の行を足す（依頼者了承 2026-12-02。
 * E2E_DB_WRITE=1 のときだけ・lib/db_write.ts 経由。db/m16_07_buy_price.ts）。足した行はケースの終わりに消す（消せなくても止めない）。
 */
import { Browser } from "@playwright/test";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { BuyPriceEditPage, 行を控える, 行を戻す, 行が元と同じか } from "../pages/admin/m16_07_buy_price";
import { 既存の行, 買取価格の行の値, 試験の行を足す, 試験の行を消す } from "../db/m16_07_buy_price";
import { M1607_ADMIN } from "./m16-07";

export type 行の指定 = { 状態: "NM" | "SP" | "MP" | "HP"; Foil: boolean; 買取価格: number };

/** シード表の行に当たる行のID（NM価格1000。シードで足した行を含む）。無ければ止める */
export function 行のID(x: { 状態: string; Foil: boolean }): number {
  const id = 既存の行(1000, x.状態, x.Foil);
  if (id === null) throw new Error(`買取価格対応表に、NM価格1000・カード状態${x.状態}・Foil or Promotion Card? ${x.Foil ? "YES" : "NO"} の行が無い（シードで足せていない）`);
  return id;
}

async function 行を用意する(browser: Browser, seedId: string, 行: 行の指定[]): Promise<void> {
  await withAdminSession(browser, M1607_ADMIN, async (page) => {
    const p = new BuyPriceEditPage(page);
    for (const x of 行) {
      if (既存の行(1000, x.状態, x.Foil) === null) { 試験の行を用意する(seedId, x); continue; }
      const id = 行のID(x);
      if ((await p.開く(id)) !== 200) throw new Error(`${seedId}: 買取価格対応表（編集）画面（識別ID ${id}）を開けない`);
      const 元 = await 行を控える(p, id);
      registerRestore(`買取価格対応表（識別ID ${id}）の行`, 元,
        async () => { await withAdminSession(browser, M1607_ADMIN, async (pg) => { await 行を戻す(new BuyPriceEditPage(pg), 元); }); },
        async () => withAdminSession(browser, M1607_ADMIN, async (pg) => 行が元と同じか(new BuyPriceEditPage(pg), 元)));
      if (Number(元.買取価格) !== x.買取価格) {
        await p.入力する(String(x.買取価格));
        await p.更新を押す();
      }
      const 今 = 買取価格の行の値(id);
      if (今?.買取価格 !== x.買取価格) throw new Error(`${seedId}: 識別ID ${id} の買取価格を ${x.買取価格} にできなかった（今 ${今?.買取価格}）`);
      reportSeedIssue(seedId, `シード表のカード状態${x.状態}・Foil or Promotion Card? ${x.Foil ? "YES" : "NO"} の行は、既存の識別ID ${id}（NM価格1000）に読み替え、買取価格を ${元.買取価格} から ${x.買取価格} にした（ケースの終わりに戻す）`);
    }
  });
}

/** 開発環境に無い行を DB に足し、ケースの終わりに消す登録をする（足した印つきの行: 消せなくても止めない） */
function 試験の行を用意する(seedId: string, x: 行の指定): void {
  let id: number | null = null;
  const 何 = `${seedId}: 買取価格対応表の試験の行（NM価格1000・カード状態${x.状態}・Foil or Promotion Card? ${x.Foil ? "YES" : "NO"}）`;
  registerRestore(`${何}を消す`, { 足す前: "行なし" },
    async () => { if (id !== null) 試験の行を消す(何, id, 1000, x.状態, x.Foil); },
    async () => id === null || 買取価格の行の値(id) === null,
    { 足した印つきの行: true });
  id = 試験の行を足す(何, 1000, x.状態, x.Foil, x.買取価格);
  const 今 = 買取価格の行の値(id);
  if (今?.NM価格 !== 1000 || 今.状態コード !== x.状態 || 今.Foil !== x.Foil || 今.買取価格 !== x.買取価格) throw new Error(`${何}を足したが、値が合わない（${JSON.stringify(今)}）`);
  reportSeedIssue(seedId, `シード表のカード状態${x.状態}・Foil or Promotion Card? ${x.Foil ? "YES" : "NO"} の行（NM価格1000）は開発環境に無く、画面に登録の手段が無いので、DB に試験の行（識別ID ${id}・買取価格 ${x.買取価格}）を足した（依頼者了承 2026-12-02。ケースの終わりに消す）`);
}

const 四行 = (foil: boolean, 価格: number[]): 行の指定[] => (["NM", "SP", "MP", "HP"] as const).map((状態, i) => ({ 状態, Foil: foil, 買取価格: 価格[i] }));
export const 行_001 = 四行(false, [1000, 900, 800, 700]);
export const 行_002 = 四行(true, [1000, 600, 500, 400]);
export const 行_SP = { 状態: "SP" as const, Foil: false, 買取価格: 900 };

defineSeed("S-M16-07-BASE-001", { needs: ["S-M16-07-ADM"] }, async ({ browser, seed }) => { await 行を用意する(browser, seed.シードID, 行_001); });
defineSeed("S-M16-07-BASE-002", { needs: ["S-M16-07-ADM"] }, async ({ browser, seed }) => { await 行を用意する(browser, seed.シードID, 行_002); });
for (const id of ["S-M16-07-BASE-005", "S-M16-07-BASE-006", "S-M16-07-BASE-016", "S-M16-07-BASE-019", "S-M16-07-REPEAT-021"]) {
  defineSeed(id, { needs: ["S-M16-07-ADM"] }, async ({ browser, seed }) => { await 行を用意する(browser, seed.シードID, [行_SP]); });
}
defineSeed("S-M16-07-BASE-017", { needs: ["S-M16-07-ADM"] }, async ({ browser, seed }) => { await 行を用意する(browser, seed.シードID, [...行_001, ...行_002]); });
