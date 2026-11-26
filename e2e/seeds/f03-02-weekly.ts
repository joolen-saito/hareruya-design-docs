/**
 * F03-02 商品詳細（フロント）の、週間販売数の集計が要るシード S-F03-02-WEEKLY-043。正本: cases/F03-02_seed_data.tsv
 *
 * - カード商品は seeds/f03-02.ts の作り方（カード登録 → カード商品CSV登録 → 入庫と承認）で画面から作る。
 * - シード表は「試験開始日時の1日前に確定した注文の商品数7、8日前に確定した注文の商品数4」を注文として DB に設定すると定めるが、
 *   商品詳細の週間販売数は注文そのものでなく「商品の販売数」の集計行（過去1週間の数量の列）から出る。
 *   そこで、画面で作った実行の印つきの商品の規格に、過去1週間の数量7（8日前の4は1週間に入らないので足さない）の集計行を1つだけ DB で足した
 *   （db/f05_04_x.ts と同じ。ケースの終わりに基盤が消して確かめる）。
 * - 決め打ちの商品名には実行の印を付ける（rc）。
 */
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { 本店ECの1週間販売数, 本店ECの1週間販売数を足す } from "../db/f05_04_x";
import { 行が当たる } from "../pages/admin/f03_02_seed_ops";
import { カード商品を作る } from "./f03-02";

defineSeed("S-F03-02-WEEKLY-043", { needs: ["S-F03-02-ENV"] }, async ({ browser, notes, seed }) => {
  const p = await カード商品を作る(browser, seed.シードID, {
    name: "週間販売カード-043",
    csv: { 言語: "JP", 価格: "200", 買取: "0" },
    規格: { NM: { 基準価格: "200", 販売価格: "200" } }, 残す: ["NM"], 入庫: [{ 状態: "NM", 数: 2 }],
  });
  const 規格 = p.classes.filter((c) => 行が当たる({ ...c, 公開状態: "" }, "JP", "NM"));
  if (規格.length !== 1) throw new Error(`${seed.シードID}: 言語JP・状態NMの規格が ${規格.length} 件`);
  本店ECの1週間販売数を足す(`${seed.シードID} の販売数`, 規格[0].商品規格ID, 7);
  const 値 = 本店ECの1週間販売数(規格[0].商品規格ID);
  if (値 !== 7) throw new Error(`${seed.シードID}: 足した販売数が読めない（${値}）`);
  notes.set("〔商品ID-F0302-043〕", p.productId);
  reportSeedIssue(seed.シードID, "DBで、この商品のJP・NMの規格に、本店ECの過去1週間の販売数量7の集計行を足した（注文の確定日時は画面で指定できないため。8日前の注文4点は1週間の外なので足していない）。ケースの終わりに消す");
});
