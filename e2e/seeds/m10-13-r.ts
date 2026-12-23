/**
 * M10-13 の追加シード（004・031。課題 ECCUBE_HARERUYA-5023・5025 の確かめ）。正本: cases/M10-13_seed_data.tsv
 * 読み替え: 正本の「商品CSV・受注CSVの既存の定義を全部削除する」は、ほかの方の定義を消すので行わない。定義は実行の印つきで足すだけにする。
 *   課題 5023 は「削除済みの定義も選択肢に並ぶ」ことなので、この場で作って削除した定義を1件ずつ用意する（消すのはこのシードが作った定義だけ）。
 */
import { SETUP_ADMIN } from "../config/env";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { rc } from "../lib/run_marker";
import { withAdminSession } from "../lib/session";
import { CustomCsvPage } from "../pages/admin/m10_13_custom_csv";
import "./m10-13";
import "./m10-13-c";

export const 定義004 = {
  商品A: () => rc("既存商品CSV-004"), 商品B: () => rc("商品CSV予備-004"), 受注: () => rc("既存受注CSV-004"),
  削除済み商品: () => rc("削除済み商品CSV-004"), 削除済み受注: () => rc("削除済み受注CSV-004"),
};

defineSeed("S-M10-13-BASE-004", { needs: ["S-M10-13-ADM", "S-M10-13-MASTER"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = new CustomCsvPage(page);
    notes.set("〔カスタム定義ID-M1013-004A〕", await p.新規作成して設定する("1", 定義004.商品A(), [], `${seed.シードID} の既存商品CSV-004`));
    notes.set("〔カスタム定義ID-M1013-004B〕", await p.新規作成して設定する("1", 定義004.商品B(), [], `${seed.シードID} の商品CSV予備-004`));
    notes.set("〔カスタム定義ID-M1013-004C〕", await p.新規作成して設定する("3", 定義004.受注(), [], `${seed.シードID} の既存受注CSV-004`));
    for (const [種別, 名] of [["1", 定義004.削除済み商品()], ["3", 定義004.削除済み受注()]] as const) {
      const id = await p.新規作成して設定する(種別, 名, [], `${seed.シードID} の ${名}`);
      await p.open(種別, id); // いま作った定義だけを開いて消す
      await p.削除する();
    }
  });
  reportSeedIssue(seed.シードID, "ほかの方の定義を消さないため、商品CSV・受注CSVの既存の定義は残した（正本は全部削除する）。定義の名前は実行の印つき。課題 5023 を確かめるため、このシードで作って削除した定義を商品CSV・受注CSVに1件ずつ用意した");
});
