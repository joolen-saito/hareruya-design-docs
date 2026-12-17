/**
 * M10-13 004（CSV選択に連動して、追加されたCSV選択にその種別の定義だけが出る）のシード。正本: cases/M10-13_seed_data.tsv の S-M10-13-BASE-004。
 *
 * 2026-12-02 に足した（依頼者の方針: 共有のデータで対象を絞れないものは、印つきの行だけを数える読み替えで実装してよい）。
 * - シード表の「商品CSV・受注CSVの既存の定義をすべて削除して、この3件だけにする」は、ほかの方の定義を消すので行わない。
 * - 3件の定義（既存商品CSV-004・商品CSV予備-004＝商品CSV、既存受注CSV-004＝受注CSV）を、名称に実行の印を付けて画面で登録する（BASE-005・008 と同じ作り）。
 *   出力項目はシード表が定めないので、商品CSVは「商品コード」、受注CSVは「注文番号」を1つずつ移した。
 * - ケースは「追加されたCSV選択が、新規作成と、その種別の削除されていない定義（DB）とちょうど同じで、この実行の3件はそれぞれの種別にだけ出る」ことで確かめる。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { CustomCsvPage } from "../pages/admin/m10_13_custom_csv";

export const 定義名004 = { A: () => rc("既存商品CSV-004"), B: () => rc("商品CSV予備-004"), C: () => rc("既存受注CSV-004") };

defineSeed("S-M10-13-BASE-004", { needs: ["S-M10-13-ADM", "S-M10-13-MASTER"] }, async ({ browser, notes, seed }) => {
  const defs: [keyof typeof 定義名004, string, string[]][] = [["A", "1", ["商品コード"]], ["B", "1", ["商品コード"]], ["C", "3", ["注文番号"]]];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const [k, 種別, 項目] of defs) {
      const id = await new CustomCsvPage(page).新規作成して設定する(種別, 定義名004[k](), 項目, `${seed.シードID} の定義「${定義名004[k]()}」`);
      notes.set(`〔カスタム定義ID-M1013-004${k}〕`, id);
    }
  });
  reportSeedIssue(seed.シードID, "読み替え: 「商品CSV・受注CSVのカスタム定義はこの3件だけ」は、ほかの方の定義を消すことになるので作らなかった。" +
    "3件は名称に実行の印を付けて画面で登録した（出力項目は、商品CSVは「商品コード」、受注CSVは「注文番号」を1つずつ）");
});
