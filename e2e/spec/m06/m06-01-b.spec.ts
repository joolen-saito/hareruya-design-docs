/**
 * M06-01 買取一覧（-b: 015 ステータスごとの検索）。正本: cases/M06-01_test_cases.tsv。シード: seeds/m06-01-b.ts
 * 読み替え（条件付き）: 共有の開発環境のほかの方の買取は消さず、各ステータスの検索に申込者名「買取試験015」＋実行の印の絞り込みを足す。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { OtcListPage } from "../../pages/admin/m06_otc_list";
import { M0601_ADMIN_ALL } from "../../seeds/m06-01";
import { ステータス015, 申込者名015 } from "../../seeds/m06-01-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M06-01-015", async ({ page, notes, step, expected, capture }) => {
  await loginAdmin(page, M0601_ADMIN_ALL);
  const list = new OtcListPage(page);
  const 期待 = new Map(ステータス015.map(([枝, st]) => [st, notes.get(`〔査定ID-M0601-015${枝}〕`)]));
  const 結果 = new Map<string, string[]>();
  note(`ほかの方の買取は削除せず、各ステータスの検索に申込者名「${申込者名015()}」の絞り込みを足した（シード表の「ほかの買取を0件にする」の代わり。条件付き）`);
  await step(1, async () => { await list.open(); });
  await step(2, async () => { await list.日時を空にする(); });
  await step(3, async () => {
    for (const [, st] of ステータス015) {
      await list.日時を空にする();
      await list.申込者名を入れる(申込者名015());
      await list.ステータスを選ぶ(st);
      await list.検索する();
      結果.set(st, (await list.行()).map((r) => r.査定ID));
      await capture(`ステータス「${st}」の検索結果`);
    }
  });
  await expected(async () => {
    for (const [, st] of ステータス015) {
      expect.soft(結果.get(st) ?? [], `ステータス「${st}」で検索した一覧の査定ID（そのステータスのシードの買取 ${期待.get(st)} だけ）`).toEqual([期待.get(st)]);
    }
  });
});
