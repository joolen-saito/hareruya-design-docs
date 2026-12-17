/** F03-02 商品詳細のうち、週間販売数の集計が要るケース（043）。正本: cases/F03-02_test_cases.tsv。シード: seeds/f03-02-weekly.ts */
import { caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { FrontDetail, 店 } from "../../pages/front/f03_02_detail";
import "../../seeds/f03-02";
import "../../seeds/f03-02-weekly";

caseTest("IT-F03-02-043", async ({ page, notes, step, expected }) => {
  const d = new FrontDetail(page);
  const 商品ID = notes.get("〔商品ID-F0302-043〕");
  await step(1, async () => {
    const res = await d.open(店.本店, 商品ID);
    expect(res?.status() ?? 0, "商品詳細画面の応答").toBe(200);
    expect(await d.商品名の文(), "商品詳細画面が表示された（商品名の見出し）").toBe(rc("週間販売カード-043"));
  });
  await expected(async () => {
    await expect.soft(d.週間販売数, "週間販売数の表示").toHaveCount(1);
    expect.soft(((await d.週間販売数.first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " "), "週間販売数の表示の文（過去1週間に注文された商品数7）").toContain("7");
    await expect.soft(d.週間販売数.locator(".p-hareruya-product-detail__sales-count-num"), "週間販売数の数").toHaveText("7");
  });
});
