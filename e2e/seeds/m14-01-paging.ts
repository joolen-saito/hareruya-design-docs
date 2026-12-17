/**
 * M14-01 の S-M14-01-PAGING（カード名に M1401PAGE を含む12001件のカード）。正本: cases/M14-01_seed_data.tsv
 * シード表は「DBシードで12001件のカードとカード詳細を登録する」。ここでは、管理画面のカード登録CSVアップロードで12001件を取り込む
 * （1ファイル4000〜4001行ずつ3ファイル。カード詳細IDは画面が振る）。カード名(英)に、実行の印とシード表の語（M1401PAGE）を含める。
 * 正本のカードID 150001〜162001は画面で決められないので、画面が振った番号のままにする（ケースはカードIDを使わない）。
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { buildCardCsv, downloadCardCsvTemplate, uploadCardCsv } from "../pages/admin/card_csv";
import { CardSearchPage } from "../pages/admin/m14_card";

export const 件数 = 12001;
export const PAGE語 = (): string => rc("M1401PAGE");

defineSeed("S-M14-01-PAGING", { needs: ["S-M14-01-MASTER"] }, async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  // 4000行の取り込み3回は1回で数分〜十数分かかる（2026-11-29）。取り込みを待つ分だけ、ケースの時間を45分足す
  try { test.info().setTimeout(test.info().timeout + 2_700_000); } catch { /* テストの外では変えない */ }
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const headers = await downloadCardCsvTemplate(page);
    const 語 = PAGE語();
    const 一回 = [4000, 4000, 4001];
    let 通し = 0;
    for (const [k, n] of 一回.entries()) {
      const rows = Array.from({ length: n }, (_, i) => {
        const no = 通し + i + 1;
        return {
          name_jp: `${語}-${no}`, name_en: `${語}-${no}`, cmc: "2", rarity: "Rare", layout: "Normal", promotion_type: "M1401 Test Promo", foil: "0", frame: "Normal",
          image_en: `img/m1401/page-${RUN_MARK}-${no}.jpg`,
        };
      });
      通し += n;
      console.log(`[${seed.シードID}] カードCSV ${k + 1}/${一回.length}（${通し}件まで）`);
      await uploadCardCsv(page, buildCardCsv(headers, rows), `m1401-page-${RUN_MARK}-${k + 1}.csv`, `${seed.シードID} のカードCSV登録 ${k + 1}/${一回.length}`, issue, 900_000);
    }
    const list = new CardSearchPage(page);
    await list.open();
    await list.キーワードで検索する(語);
    const 実際 = await list.検索結果件数();
    if (実際 !== 件数) throw new Error(`${seed.シードID}: 検索語「${語}」で ${実際} 件出た（${件数} 件のはず）`);
  });
  issue(`シード作成時の問題（読み替え）: 12001件のカードは、DBシードでなくカード登録CSVアップロード（1ファイル4000〜4001行を3回）で作った。カード名(日)・(英)は「${PAGE語()}-1」〜「-${件数}」（実行の印つき）。正本のカードID 150001〜162001は画面で決められないので画面が振った番号のまま。レアリティ・レイアウト・プロモ種別は試験マスター（レア・通常・試験プロモ種別）`);
});
