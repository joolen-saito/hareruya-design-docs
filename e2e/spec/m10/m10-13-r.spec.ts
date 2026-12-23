/** M10-13 カスタムCSV出力設定 の 004・031（課題 ECCUBE_HARERUYA-5023・5025 の確かめ）。正本: cases/M10-13_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { loginAdmin } from "../../lib/session";
import { scene, 選択肢を広げて撮る } from "../../lib/evidence_other";
import { 削除済みの定義の数, 未削除の定義名, 試験用の受注の注文番号 } from "../../db/m10_13_r";
import { CustomCsvPage, ProductCustomCsvPage } from "../../pages/admin/m10_13_custom_csv";
import { OrderListCustomCsv } from "../../pages/admin/m05_03_order_custom_csv";
import { OrderCsvPage } from "../../pages/admin/m05_05_custom_csv";
import { M1013_ADMIN } from "../../seeds/m10-13";
import { 商品コードP, 商品検索CSV名 } from "../../seeds/m10-13-c";
import { 定義004 } from "../../seeds/m10-13-r";

const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 並べ替え = (a: string[]) => [...a].sort();

caseTest("IT-M10-13-004", async ({ page, step, expected }) => {
  await loginAdmin(page, M1013_ADMIN);
  const p = new CustomCsvPage(page);
  let 商品: string[] = [], 受注: string[] = [], 商品の正: string[] = [], 受注の正: string[] = [];
  supplement("ほかの方の定義を消さないため、商品CSV・受注CSVの既存の定義が残った状態で行った。「だけが表示される」は、「新規作成」と、削除されていないその種別の定義の全部だけが並ぶこと（DBと比べる）で確かめた");
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.種別を選ぶ("商品CSV"); 商品 = await p.定義名の一覧(); 商品の正 = 未削除の定義名("1");
    await 選択肢を広げて撮る(p.追加されたCSV選択, scene.stepLabel(2, "商品CSVの追加されたCSV選択の選択肢（広げて表示）"), 40);
  });
  await step(3, async () => {
    await p.種別を選ぶ("受注CSV"); 受注 = await p.定義名の一覧(); 受注の正 = 未削除の定義名("3");
    await 選択肢を広げて撮る(p.追加されたCSV選択, scene.stepLabel(3, "受注CSVの追加されたCSV選択の選択肢（広げて表示）"), 40);
  });
  await expected(async () => {
    expect.soft(削除済みの定義の数("1") > 0 && 削除済みの定義の数("3") > 0, "商品CSV・受注CSVのどちらにも、削除済みの定義がある（比べる前提）").toBe(true);
    expect.soft([定義004.商品A(), 定義004.商品B()].filter((x) => !商品.includes(x)), "商品CSVの選択肢に無い、このケースの定義").toEqual([]);
    expect.soft(受注.includes(定義004.受注()), "受注CSVの選択肢に「既存受注CSV-004」がある").toBe(true);
    expect.soft(商品.includes(定義004.受注()) || 受注.includes(定義004.商品A()) || 受注.includes(定義004.商品B()), "ほかの種別の定義が並ぶ").toBe(false);
    expect.soft(商品.includes(定義004.削除済み商品()), "商品CSVの選択肢に、削除した定義が並ぶ").toBe(false);
    expect.soft(受注.includes(定義004.削除済み受注()), "受注CSVの選択肢に、削除した定義が並ぶ").toBe(false);
    expect.soft(並べ替え(商品), "商品CSVの選択肢（「新規作成」と、削除されていない商品CSVの定義の全部だけ）").toEqual(並べ替え(["新規作成", ...商品の正]));
    expect.soft(並べ替え(受注), "受注CSVの選択肢（「新規作成」と、削除されていない受注CSVの定義の全部だけ）").toEqual(並べ替え(["新規作成", ...受注の正]));
  });
});

caseTest("IT-M10-13-031", async ({ page, step, expected }) => {
  await loginAdmin(page, M1013_ADMIN);
  const 商品一覧 = new ProductCustomCsvPage(page), 受注一覧 = new OrderCsvPage(page), 受注CSV = new OrderListCustomCsv(page);
  const 注文番号 = 試験用の受注の注文番号();
  supplement(`受注番号 CSV-O-001・配送番号 CSV-S-001 の受注は作れないので、E2E が前に作った受注（注文番号 ${注文番号}）で代えた（出力するだけで変更しない）。確かめるのはファイル名だけなので結果に影響しない。商品コード・定義の名前は実行の印つき`);
  const 名 = { 商品: "", 受注: "", 配送: "" };
  await step(1, async () => { await 商品一覧.open(); await 商品一覧.商品コードで検索する(商品コードP("001")); });
  await step(2, async () => { 名.商品 = (await 商品一覧.ダウンロードする(商品検索CSV名())).ファイル名; });
  await step(3, async () => {
    await 受注一覧.openSearch();
    if (!(await 受注一覧.注文番号で検索する(注文番号, { 対応状況をすべて選ぶ: true }))) throw new Error(`受注一覧に注文番号 ${注文番号} の受注が出ない`);
  });
  await step(4, async () => { 名.受注 = (await 受注CSV.ダウンロードする(rc("受注検索CSV"))).ファイル名; });
  await step(5, async () => { 名.配送 = (await 受注一覧.受注詳細カスタムCSVをダウンロードする(rc("配送検索CSV"))).ファイル名; });
  await expected(async () => {
    expect.soft(名.商品, "商品のカスタムCSVのファイル名").toMatch(/^product_\d{14}\.csv$/);
    expect.soft(名.受注, "受注のカスタムCSVのファイル名").toMatch(/^order_\d{14}\.csv$/);
    expect.soft(名.配送, "配送のカスタムCSVのファイル名").toMatch(/^shipping_\d{14}\.csv$/);
  });
});
