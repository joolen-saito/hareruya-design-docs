/**
 * M03-02 商品登録編集 連携試験（QA群）の 066・068。ECCUBE_HARERUYA-3941 の再実施（課題 2645 のあと）。正本: cases/M03-02_test_cases.tsv
 * 決め打ちの商品コード・商品名には実行の印を付ける（シードと同じ値）。管理者のログインID・名前は決まった印を付けた読み替え。
 * 手順4（非公開にして「商品を登録」）は、保存できなかったときも止めず、保存の結果（成功の文・エラーの文）を注記に残す。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 非公開にして登録を試みる, 登録の結果 } from "../../pages/admin/m03_02_qa";
import { フィードを送る, 索引への反映を待つ } from "../../pages/admin/unisearch_feed";
import { F0101TopPage } from "../../pages/front/f01_01_top";
import { FrontRecent, 入口 } from "../../pages/front/f03_06_recent";
import { QA商品, QA管理者 } from "../../seeds/m03-02-qa";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 結果の注記 = (r: 登録の結果) =>
  note(`商品公開ステータスを「非公開」にして「商品を登録」を押した結果: ${r.保存できた ? "保存できた" : "保存できなかった"}／成功の文 ${JSON.stringify(r.成功の文)}／エラーの文 ${JSON.stringify(r.エラーの文)}／警告 ${JSON.stringify(r.警告の文)}／押したあとの画面の商品公開ステータス「${r.登録後の公開ステータス}」`);

caseTest("IT-M03-02-066", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔商品ID-M0302-QA003〕");
  const 名 = QA商品["003"].nameJp;
  const r = new FrontRecent(page);
  let 手順3 = false, 手順5 = false, 保存: 登録の結果 | null = null;
  await step(1, async () => { await loginAdmin(page, QA管理者.account); });
  await step(2, async () => { expect(await r.商品詳細を開く(入口.本店, id), "商品詳細画面の応答").toBeLessThan(500); });
  await step(3, async () => {
    expect(await r.open(`${入口.本店}/`), "本店の日本語版TOPの応答").toBeLessThan(400);
    await r.描画を待つ();
    const 並び = await r.商品名の並び();
    手順3 = 並び.includes(名);
    note(`手順3: 最近チェックした商品の欄 ${await r.見出しは表示されている() ? "あり" : "なし"}・${並び.length}件 ${JSON.stringify(並び)}・「${名}」は${手順3 ? "表示された" : "表示されなかった（在庫0の商品は、実装の最近チェックした商品が出さない）"}`);
  });
  await step(4, async () => { 保存 = await 非公開にして登録を試みる(page, id); 結果の注記(保存); });
  await step(5, async () => {
    expect(await r.open(`${入口.本店}/`), "本店の日本語版TOPの応答").toBeLessThan(400);
    await r.描画を待つ();
    const 並び = await r.商品名の並び();
    手順5 = 並び.includes(名);
    note(`手順5: 最近チェックした商品の欄 ${並び.length}件 ${JSON.stringify(並び)}・「${名}」は${手順5 ? "表示された" : "表示されなかった"}`);
  });
  await expected(async () => {
    expect.soft(手順3, `手順3の最近チェックした商品に「${名}」が表示される`).toBe(true);
    expect.soft(手順5, `手順5の最近チェックした商品に「${名}」が表示されない`).toBe(false);
  });
});

caseTest("IT-M03-02-068", async ({ page, browser, notes, step, expected }) => {
  const id = notes.get("〔商品ID-M0302-QA005〕");
  const 名 = QA商品["005"].nameJp;
  const top = new F0101TopPage(page);
  let 手順2 = false, 手順5 = false;
  const 最新入荷 = async (): Promise<string[]> => {
    await top.本店TOPを開く("ja");
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
    return top.商品名の一覧(top.欄("最新入荷アイテム"));
  };
  await step(1, async () => { await loginAdmin(page, QA管理者.account); });
  await step(2, async () => {
    const 並び = await 最新入荷();
    手順2 = 並び.some((n) => n.includes(名));
    note(`手順2: 最新入荷アイテム欄 ${並び.length}件・「${名}」は${手順2 ? "表示された" : "表示されなかった"}`);
  });
  await step(3, async () => { const 保存 = await 非公開にして登録を試みる(page, id); 結果の注記(保存); });
  await step(4, async () => {
    await フィードを送る(browser);
    await 索引への反映を待つ(browser, async (ctx) => {
      const p = await ctx.newPage();
      const t = new F0101TopPage(p);
      await t.本店TOPを開く("ja");
      const n = await t.商品名の一覧(t.欄("最新入荷アイテム"));
      return { ok: !n.some((x) => x.includes(名)), 様子: `最新入荷アイテム欄 ${n.length}件（「${名}」は${n.some((x) => x.includes(名)) ? "あり" : "なし"}）` };
    }, { 上限ミリ秒: 15 * 60_000, 何を: "TOPの最新入荷アイテム欄から消えること" }).catch((e) => note(`手順4: ${String((e as Error).message).slice(0, 300)}`));
  });
  await step(5, async () => {
    const 並び = await 最新入荷();
    手順5 = 並び.some((n) => n.includes(名));
    note(`手順5: 最新入荷アイテム欄 ${並び.length}件・「${名}」は${手順5 ? "表示された" : "表示されなかった"}`);
  });
  await expected(async () => {
    expect.soft(手順2, `手順2の最新入荷アイテム欄に「${名}」が表示される`).toBe(true);
    expect.soft(手順5, `手順5の最新入荷アイテム欄に「${名}」が表示されない`).toBe(false);
  });
});
