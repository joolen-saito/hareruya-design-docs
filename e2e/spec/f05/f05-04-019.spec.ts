/**
 * F05-04 ネット買取商品詳細（カード説明の全項目）。正本: cases/F05-04_test_cases.tsv
 * 実装: 019（色・ブロック・イラストレーター・カードセットなどのマスタを画面で登録したカードを、ネット買取商品詳細のカード説明で確かめる）。
 * セット名は、共有のカードセットを書き換えないため、実行の印つきの名前で確かめる（seeds/f05-04-019.ts）。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { NetBuyDetailPage } from "../../pages/front/f05_04_net_detail";
import { F0504_019, f0504_019のセット名 } from "../../seeds/f05-04-019";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function 詳細を開く(page: Page, 商品ID: string): Promise<NetBuyDetailPage> {
  const d = new NetBuyDetailPage(page);
  const status = await d.開く(商品ID);
  expect(status, `商品ID ${商品ID} のネット買取商品詳細の応答`).toBeLessThan(400);
  await expect(d.商品名, "ネット買取商品詳細の商品名の見出し").toBeVisible();
  return d;
}

caseTest("IT-F05-04-019", async ({ page, notes, step, expected }) => {
  const v = F0504_019;
  let d!: NetBuyDetailPage;
  let 値: Record<string, string> = {};
  note(`セット名は、共有のカードセットを書き換えないため、シードが実行の印を付けて登録した名前（${f0504_019のセット名()}）で確かめる。パワー・タフネスは画面が「3 / 4」と出すので、空白を除いて「3/4」と比べた`);
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-019〕"));
    await expect(d.カード説明, "カード説明の領域（読み込みの済んだ画面）").toBeVisible();
    値 = await d.カード説明の値();
  });
  await expected(async () => {
    const 空白なし = (s: string | undefined): string => (s ?? "").replace(/\s+/g, "");
    expect.soft(値["カード名"], "カード説明のカード名").toBe(v.カード名);
    expect.soft(値["色"], "カード説明の色").toBe(v.色);
    expect.soft(値["コスト"], "カード説明のコスト").toBe(v.コスト);
    expect.soft(値["カードタイプ"], "カード説明のカードタイプ").toBe(v.カードタイプ);
    expect.soft(値["サブタイプ"], "カード説明のサブタイプ").toBe(v.サブタイプ);
    expect.soft(値["レアリティ"], "カード説明のレアリティ").toBe(v.レアリティ);
    expect.soft(値["カードテキスト"], "カード説明のカードテキスト").toBe(v.カードテキスト);
    expect.soft(値["フレーバーテキスト"], "カード説明のフレーバーテキスト").toBe(v.フレーバーテキスト);
    expect.soft(空白なし(値["パワー・タフネス"]), "カード説明のパワー・タフネス").toBe(`${v.パワー}/${v.タフネス}`);
    expect.soft(値["忠誠度"], "カード説明の忠誠度").toBe(v.忠誠度);
    expect.soft(値["セット名"], "カード説明のセット名").toBe(f0504_019のセット名());
    expect.soft(値["ブロック"], "カード説明のブロック").toBe(v.ブロック);
    expect.soft(値["イラストレーター"], "カード説明のイラストレーター").toBe(v.イラストレーター);
    expect.soft(値["使用可能フォーマット"], "カード説明の使用可能フォーマット").toBe(v.フォーマット);
  });
});
