/**
 * F06-09 お気に入り商品一覧のうち、登録上限（100件）の見送りケース（2026-11-16 に足した）。正本: cases/F06-09_test_cases.tsv
 * 前提は seeds/f06-09.ts（末尾）。百件前後のお気に入りは、E2E が作った会員の選手に E2E が作った商品へのお気に入りを DB で足したもの。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { FrontFavorite, 押した結果 } from "../../pages/front/f03_08_favorite";
import { FavoriteListPage } from "../../pages/front/f06_09_favorite_list";
import { memberOf, productOf, 商品名 } from "../../seeds/f06-09";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 結果の文 = (r: 押した結果): string => [r.通知の文, ...r.警告の文, ...r.開いたモーダルの文].filter(Boolean).join(" / ");
const 補い = () => note("百件前後のお気に入りは、画面で1件ずつ押す代わりに、E2E が作った会員の選手に E2E が作った商品（日本語）へのお気に入りを DB で足して用意した。会員・商品の固定の番号は画面が振った番号に読み替えた。確認の「OK」は画面が出す確認ダイアログを受け入れて押した");

async function ログイン(f: FrontFavorite, 前半: string): Promise<void> { const m = memberOf(前半); await f.login(m.mail, m.password); }

caseTest("IT-F06-09-002", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  await ログイン(f, "f0609-002");
  let n = -1;
  await step(1, async () => { await f.openFavoriteList(); });
  await step(2, async () => { n = await new FavoriteListPage(page).カード.count(); });
  補い();
  await expected(async () => { expect.soft(n, "一覧に表示された商品行の数").toBe(100); });
});

caseTest("IT-F06-09-003", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  await ログイン(f, "f0609-003");
  let r!: 押した結果; let 行 = -1;
  await step(1, async () => { await f.openDetail(productOf("FAV-NEW-001").productId); });
  await step(2, async () => { r = await f.押す(); });
  await step(3, async () => { note(`押したあとの表示: ${結果の文(r) || "なし"}`); });
  await step(4, async () => { await f.openFavoriteList(); 行 = await f.一覧のカードの商品(商品名("FAV-NEW-001")).count(); });
  補い();
  await expected(async () => {
    expect.soft(結果の文(r), "「お気に入りに追加する」付近に通知された文（登録上限のエラー）").toMatch(/100件|上限/);
    expect.soft(行, "お気に入り商品一覧の FAV-NEW-001 の行の数（追加されない）").toBe(0);
  });
});

caseTest("IT-F06-09-034", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  await ログイン(f, "f0609-034");
  let 前 = ""; let 後 = ""; let r!: 押した結果;
  await step(1, async () => { await f.openDetail(productOf("F0609-034-NEW").productId); 前 = await f.ボタンの文言(); });
  await step(2, async () => { r = await f.押す(); });
  await step(3, async () => { note(`押したあとの表示: ${結果の文(r) || "なし"}（「お気に入り登録は100件までです。」の表示を見る）`); });
  await step(4, async () => { 後 = await f.ボタンの文言(); });
  補い();
  await expected(async () => {
    expect.soft(前, "押す前の表示").toBe("お気に入りに追加する");
    expect.soft(後, "押したあとの表示（押す前と同じ「お気に入りに追加する」のまま）").toBe(前);
  });
});

caseTest("IT-F06-09-037", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  await ログイン(f, "f0609-037");
  let r!: 押した結果; let 行 = -1;
  await step(1, async () => { await f.openDetail(productOf("F0609-037-NEW").productId); });
  await step(2, async () => { r = await f.押す(); });
  await step(3, async () => { note(`押したあとの表示: ${結果の文(r) || "なし"}`); });
  await step(4, async () => { await f.openFavoriteList(); });
  await step(5, async () => { 行 = await f.一覧のカードの商品(商品名("F0609-037-NEW")).count(); });
  補い();
  await expected(async () => { expect.soft(行, "お気に入り商品一覧の F0609-037-NEW の行の数（表示される）").toBe(1); });
});
