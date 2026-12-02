/**
 * M10-13 カスタムCSV出力設定の 004（CSV選択に連動して、追加されたCSV選択にその種別の定義だけが出る）。正本: cases/M10-13_test_cases.tsv
 *
 * 2026-12-02 に足した（seeds/m10-13-s004.ts）。共有の開発環境にはほかの方の定義があり、正本の「この3件だけ」は作らない。
 * 期待結果の「商品CSVでは新規作成・既存商品CSV-004・商品CSV予備-004、受注CSVでは新規作成・既存受注CSV-004 だけ」は、
 * 「追加されたCSV選択が、新規作成と、その種別の削除されていない定義（DB）とちょうど同じで、この実行の3件はそれぞれの種別にだけ出る」と読み替えて確かめる
 * （印つきの行だけを数える読み替え。条件付き）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CustomCsvPage } from "../../pages/admin/m10_13_custom_csv";
import { 種別のカスタム定義の名称 } from "../../db/m10_13_s004";
import { M1013_ADMIN } from "../../seeds/m10-13";
import { 定義名004 } from "../../seeds/m10-13-s004";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 並べる = (a: string[]) => [...a].sort();

caseTest("IT-M10-13-004", async ({ page, step, expected }) => {
  await loginAdmin(page, M1013_ADMIN);
  const p = new CustomCsvPage(page);
  const A = 定義名004.A(), B = 定義名004.B(), C = 定義名004.C();
  let 商品: string[] = [], 受注: string[] = [], DB商品: string[] = [], DB受注: string[] = [];
  await step(1, async () => { await p.open(); });
  await step(2, async () => { await p.種別を選ぶ("商品CSV"); 商品 = await p.定義名の一覧(); DB商品 = 種別のカスタム定義の名称("1"); });
  await step(3, async () => { await p.種別を選ぶ("受注CSV"); 受注 = await p.定義名の一覧(); DB受注 = 種別のカスタム定義の名称("3"); });
  note(`共有の開発環境にはほかの方の定義（商品CSV ${DB商品.length - 2}件・受注CSV ${DB受注.length - 1}件）があるので、「この3件だけ」は作らず、` +
    `追加されたCSV選択が新規作成とその種別の定義（DB）とちょうど同じで、この実行の「${A}」「${B}」は商品CSVにだけ、「${C}」は受注CSVにだけ出ることで確かめた（読み替え）`);
  await expected(async () => {
    expect.soft(商品[0], "商品CSVの追加されたCSV選択の先頭（新規作成）").toBe("新規作成");
    expect.soft(受注[0], "受注CSVの追加されたCSV選択の先頭（新規作成）").toBe("新規作成");
    expect.soft([A, B, C].map((n) => 商品.filter((x) => x === n).length), `商品CSVの選択肢の「${A}」「${B}」「${C}」の数（1・1・0）`).toEqual([1, 1, 0]);
    expect.soft([A, B, C].map((n) => 受注.filter((x) => x === n).length), `受注CSVの選択肢の「${A}」「${B}」「${C}」の数（0・0・1）`).toEqual([0, 0, 1]);
    expect.soft(並べる(商品.slice(1)), "商品CSVの選択肢（新規作成を除く）が商品CSVの定義（DB）とちょうど同じ").toEqual(並べる(DB商品));
    expect.soft(並べる(受注.slice(1)), "受注CSVの選択肢（新規作成を除く）が受注CSVの定義（DB）とちょうど同じ").toEqual(並べる(DB受注));
  });
});
