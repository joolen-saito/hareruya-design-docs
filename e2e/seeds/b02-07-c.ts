/**
 * B02-07 ヘッダの商品検索（キーワード）の続き（015。ルールテキスト(英)）のシード。正本: cases/B02-07_seed_data.tsv の S-B02-07-KW-015
 * 既存の seeds/b02-07.ts・seeds/b02-07-b.ts は変えず、同じ作り方（seeds/f03_index_common.ts の索引のまとめ）で 015 の組を別に作る
 * （商品をグッズ商品CSV登録で作り、公開・在庫1にし、フィードを送って公開側の検索に出るまで待つ）。
 *
 * - カードは、014（ルールテキスト(日)）と同じ共通の部品（pages/admin/f03_02_seed_ops.ts のカードを登録する）で、カード詳細(登録)画面に
 *   カード名・詳細情報1件を入れて登録する。共通の部品はルールテキスト(英)を入れないので、登録の直後に同じカードの編集画面を開き、
 *   詳細情報のルールテキスト(英)を入れて「登録」を押す（正本の外の補い。入る値は正本どおり。フィードはカード詳細のルールテキスト(英)を送る:
 *   ec-cube-enterprise src/Eccube/Repository/ProductClassRepository.php:598）。
 * - 商品の「カード指定 >」で紐づける。決め打ちの識別の値（商品コード・商品名・カード名・キーワード）には実行ごとの印（rc）を付ける。
 */
import { expect, Page } from "@playwright/test";
import { Notes } from "../lib/notes";
import { RUN_MARK, rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { adminUrl } from "../lib/session";
import { expectSaved } from "../pages/admin/common";
import { Issue, 索引の商品 } from "../pages/admin/f03_index_seed";
import { カードを登録する } from "../pages/admin/f03_02_seed_ops";
import { defineSeed } from "./current_seed";
import { 索引のまとめ } from "./f03_index_common";
import "./b02-07";

let 連番 = 0;
const コレクターNo = (): string => `${RUN_MARK}z${String(++連番).padStart(2, "0")}`.slice(-16);

/** カードの編集画面で、詳細情報（1件）のルールテキスト(英)を入れて「登録」を押し、保存された値を読み直して確かめる */
async function ルールテキスト英を入れる(page: Page, カードID: string, 値: string, what: string, issue: Issue): Promise<void> {
  await page.goto(adminUrl(`/card/${カードID}/edit`));
  await page.waitForLoadState("load");
  const form = page.locator("form#form1");
  const details = page.locator("#card-details-container .detail-card");
  await expect(details, `${what}: 編集画面の詳細情報は1件`).toHaveCount(1);
  const field = details.first().locator('[name$="[textEn]"]:not(select)').first();
  await field.fill(値);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }),
    form.locator('button[type="submit"]').filter({ hasText: /^\s*登録\s*$/ }).click({ noWaitAfter: true }),
  ]);
  for (const w of await expectSaved(page, `${what}: ルールテキスト(英)の登録`)) issue(`${what}: 警告「${w}」`);
  await page.goto(adminUrl(`/card/${カードID}/edit`));
  expect(await page.locator("#card-details-container .detail-card").first().locator('[name$="[textEn]"]:not(select)').first().inputValue(),
    `${what}: 詳細情報のルールテキスト(英)が保存された`).toBe(値);
}

async function カードを作る(page: Page, 名前: string, ルール英: string, what: string, issue: Issue): Promise<{ カードID: string; カード詳細ID: string }> {
  const c = await カードを登録する(page, { カード名: 名前, コレクターNo: コレクターNo() }, what, issue);
  await ルールテキスト英を入れる(page, c.カードID, ルール英, what, issue);
  issue(`${what}: カード詳細(登録)画面でカード（カードID ${c.カードID}・カード詳細ID ${c.カード詳細ID}）を登録し、同じカードの編集画面で詳細情報のルールテキスト(英)に「${ルール英}」を入れて登録した（共通の部品がルールテキスト(英)を入れないための補い）。共通の部品はカード名(日)にもカード名(英)と同じ値を入れ、点数で見たマナ・コストに1を入れる（正本は0。検索の語に関わらない。014 と同じ）`);
  return c;
}

export const B0207c索引 = new 索引のまとめ("B02-07-c", [
  {
    名前: "S-B02-07-KW-015",
    前の準備: async (page: Page, issue: Issue) => {
      const a = await カードを作る(page, rc("B0207-015-CARD-A"), rc("B0207-015-RULEENKW"), "S-B02-07-KW-015: カードA", issue);
      const b = await カードを作る(page, rc("B0207-015-CARD-B"), rc("B0207-015-OTHER"), "S-B02-07-KW-015: カードB", issue);
      return { カードA: a.カードID, 詳細A: a.カード詳細ID, カードB: b.カードID, 詳細B: b.カード詳細ID };
    },
    商品: (前: Record<string, string>): 索引の商品[] => [
      { 商品コード: rc("B0207-015-A"), 商品名: rc("B0207-015-NAME-A"), 価格: "100", 在庫: { 本店: 1 }, 既存のカード: { カード名: rc("B0207-015-CARD-A"), カード詳細ID: 前.詳細A, カードID: 前.カードA } },
      { 商品コード: rc("B0207-015-B"), 商品名: rc("B0207-015-NAME-B"), 価格: "100", 在庫: { 本店: 1 }, 既存のカード: { カード名: rc("B0207-015-CARD-B"), カード詳細ID: 前.詳細B, カードID: 前.カードB } },
    ],
  },
]);

/** 組の商品の商品ID（正本の商品コードで引く） */
export function B0207cの商品ID(seedId: string, 正本の商品コード: string): string {
  return B0207c索引.作った(seedId, rc(正本の商品コード)).商品ID;
}

function 控える(seedId: string, notes: Notes, n: string, コード: string[]): void {
  コード.forEach((c, k) => {
    const p = B0207c索引.作った(seedId, rc(c));
    const l = String.fromCharCode(65 + k);
    notes.set(`〔商品ID-B0207-${n}${l}〕`, p.商品ID);
    notes.set(`〔商品規格ID-B0207-${n}${l}〕`, p.商品規格ID);
  });
}

defineSeed("S-B02-07-KW-015", { needs: ["S-B02-07-SEARCH-ENV"] }, async ({ browser, seed, notes }) => {
  await B0207c索引.用意する(browser, seed.シードID);
  控える(seed.シードID, notes, "015", ["B0207-015-A", "B0207-015-B"]);
  reportSeedIssue(seed.シードID, "シード作成時の問題（読み替え）: 検索サービスの試験環境への反映は、商品管理「ユニサーチフィード作成」の「フィードファイルを更新する」で送り、公開側の検索に出るまで待つことにした。ルールテキスト(英)はカード詳細の詳細情報に入れ、商品に紐づけた。商品コード・商品名・カード名・キーワードには実行の印を付けた");
});
