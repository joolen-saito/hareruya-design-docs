/**
 * M05-05 受注詳細カスタムCSV出力 の 024（種別の合わない列・存在しない項目名の列が空欄になる）。正本: cases/M05-05_test_cases.tsv
 *
 * 依頼者の方針 2026-12-01（E2E のコードからの DB 直接書き込みは実装してよい。実行の印つきの行だけ）で実装した。
 * 項目のマスタの2件（印つきの表示名）と、それを持つ定義は seeds/m05-05-mismatch024.ts が作り、2件はケースの終わりに消す。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { OrderCsvPage, ダウンロード結果 } from "../../pages/admin/m05_05_custom_csv";
import { 注文番号の読み替え } from "../../seeds/m05-01";
import { M0505_ADMIN } from "../../seeds/m05-05";
import { 定義名024 } from "../../seeds/m05-05-mismatch024";
import { 不一致の表示名 } from "../../db/m05_05_csv_master";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M05-05-024", async ({ page, step, expected }) => {
  await loginAdmin(page, M0505_ADMIN);
  const csv = new OrderCsvPage(page);
  const 表示 = 不一致の表示名();
  const 番号 = 注文番号の読み替え("05050063-024");
  let r: ダウンロード結果 | undefined;
  await step(1, async () => {
    note(`注文番号「05050063-024」は、シードが作った受注の注文番号「${番号}」に読み替えた（注文番号は11文字までの列）`);
    await csv.openSearch();
    await csv.注文番号で検索する(番号);
  });
  await step(2, async () => { r = await csv.受注詳細カスタムCSVをダウンロードする(定義名024()); });
  await step(3, async () => {
    expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0);
    note(`受注・配送先のどちらとも一致しない種別の列は「${表示.種別違い}」（参照する表が会員）、受注・配送先のどちらにも存在しない項目名の列は「${表示.未登録}」。`
      + "「注文番号」の列は、データ行を見分けるための補い（定義の先頭の項目）");
  });
  await expected(async () => {
    const 見出し = r?.行[0] ?? [];
    const データ = (r?.行.slice(1) ?? []).filter((row) => row.some((v) => v !== ""));
    const 種 = 見出し.indexOf(表示.種別違い);
    const 未 = 見出し.indexOf(表示.未登録);
    expect.soft(見出し, "見出し行（注文番号・種別の合わない列・存在しない項目名の列）").toEqual(["注文番号", 表示.種別違い, 表示.未登録]);
    expect.soft(データ.map((row) => row[0]), "データ行の注文番号（検索した受注）").toEqual([番号]);
    expect.soft(データ.map((row) => (種 >= 0 ? row[種] ?? "" : "（列が無い）")), `種別が受注・配送先のどちらとも一致しない列「${表示.種別違い}」が空欄`).toEqual([""]);
    expect.soft(データ.map((row) => (未 >= 0 ? row[未] ?? "" : "（列が無い）")), `項目名が受注・配送先のどちらにも存在しない列「${表示.未登録}」が空欄`).toEqual([""]);
  });
});
