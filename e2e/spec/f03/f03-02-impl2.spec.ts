/**
 * F03-02 商品詳細（フロント）の続き（2026-11-26。一度見送ったケースの見直しで実装した分）。正本: cases/F03-02_test_cases.tsv
 * 代表価格・総在庫（050〜052）、旧商品コードからの転送（070〜072）、商品画像の拡大（084・085）。
 * 状態EXは手元の環境に無いので、正本の「EX」は2番目の状態「SP」に読み替えている（シードの注記）。
 */
import { test } from "@playwright/test";
import { CaseBody, caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { FrontDetail, 店 } from "../../pages/front/f03_02_detail";
import { 旧コード } from "../../seeds/f03-02";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 数字 = (s: string) => Number(s.replace(/[^\d]/g, ""));

// ---- 代表価格・総在庫 ----
// 商品詳細に「代表価格」「総在庫」と名前の付いた表示項目は無い。初期表示の言語の価格・在庫の表を読み、
// 良品（NM）の最高価格＝代表価格、表示された全規格の在庫の合計＝総在庫として確かめる。

function 代表価格(a: { 商品ID: string; 商品名: string; 価格: number; 在庫: number; 言語: string; 手順: string }): CaseBody {
  return async ({ page, notes, step, expected }) => {
    const d = new FrontDetail(page);
    let 応答 = 0;
    let rows: { 状態: string; 価格: string; 在庫: string }[] = [];
    await step(1, async () => {
      const res = await d.open(店.本店, notes.get(a.商品ID));
      応答 = res?.status() ?? 0;
      rows = await d.行の文();
      note(`${a.手順}。初期表示の価格・在庫の表: ${JSON.stringify(rows)}（正本の「EX」は2番目の状態「SP」に読み替え、SP の価格は200円にしてある）。代表価格・総在庫は専用の表示が無いので、表の良品（NM）の価格と全行の在庫の合計で読んだ`);
    });
    await expected(async () => {
      expect.soft(応答, "商品詳細画面の応答").toBe(200);
      expect.soft(await d.商品名の文(), "商品名の見出し").toBe(rc(a.商品名));
      const nm = rows.filter((r) => r.状態.split(" ")[0] === "NM").map((r) => 数字(r.価格));
      expect.soft(nm.length ? Math.max(...nm) : -1, `代表価格（初期表示の${a.言語}の良品の最高価格）`).toBe(a.価格);
      expect.soft(rows.reduce((s, r) => s + 数字(r.在庫), 0), `総在庫（初期表示の${a.言語}の全規格の在庫の合計）`).toBe(a.在庫);
      await expect.soft(d.カード言語.first(), `初期表示の言語（${a.言語}）`).toContainText(a.言語 === "日本語" ? "JP" : "EN");
    });
  };
}
caseTest("IT-F03-02-050", 代表価格({ 商品ID: "〔商品ID-F0302-共有-BASE-CARD〕", 商品名: "結合試験カード", 価格: 1500, 在庫: 5, 言語: "日本語", 手順: "「結合試験カード」の商品詳細画面を開いた" }));
caseTest("IT-F03-02-051", 代表価格({ 商品ID: "〔商品ID-F0302-共有-PRICE-NOJP〕", 商品名: "英語価格採用カード", 価格: 1200, 在庫: 5, 言語: "英語", 手順: "日本語の良品がない「英語価格採用カード」の商品詳細画面を開いた" }));
caseTest("IT-F03-02-052", 代表価格({ 商品ID: "〔商品ID-F0302-共有-PRICE-JPZERO〕", 商品名: "日本語価格ゼロカード", 価格: 1200, 在庫: 5, 言語: "英語", 手順: "日本語の良品価格が0円の「日本語価格ゼロカード」の商品詳細画面を開いた" }));

// ---- 旧商品コードからの転送 ----
// 旧商品コードの入口は、移行前の実装の転送の入口（/forward/旧商品コード）で開く。


caseTest("IT-F03-02-070", async ({ page, notes, step, expected }) => {
  const d = new FrontDetail(page);
  let 応答 = 0;
  await step(1, async () => {
    const res = await d.旧商品コードで開く(店.本店, 旧コード.転送あり());
    応答 = res?.status() ?? 0;
    const u = new URL(page.url());
    note(`旧商品コード ${旧コード.転送あり()}（実行の印つき）を、旧システムからの転送の入口（/forward/旧商品コード）で開いた: 応答 ${応答}・開いた先 ${u.pathname}${u.search}`);
  });
  await expected(async () => {
    const id = notes.get("〔商品ID-F0302-共有-OLD-CODE〕");
    const u = new URL(page.url());
    expect.soft(応答, "開いた先の画面の応答").toBe(200);
    expect.soft(u.pathname, "転送先は商品IDを指定した商品詳細画面").toMatch(new RegExp(`/products/detail/${id}$`));
    expect.soft(u.searchParams.get("lang"), "転送先の言語の指定（JP）").toBe("JP");
    expect.soft(await d.商品名の文(), "転送先の商品名の見出し（旧コード転送先カード）").toBe(rc("旧コード転送先カード"));
  });
});

function トップへ(a: { コード: () => string; 入口の注記: string }): CaseBody {
  return async ({ page, step, expected }) => {
    const d = new FrontDetail(page);
    let 応答 = 0;
    await step(1, async () => {
      const res = await d.旧商品コードで開く(店.本店, a.コード());
      応答 = res?.status() ?? 0;
      const u = new URL(page.url());
      note(`旧商品コード ${a.コード()}（実行の印つき）を、旧システムからの転送の入口（/forward/旧商品コード）で開いた: 応答 ${応答}・開いた先 ${u.pathname}${u.search}。${a.入口の注記}`);
    });
    await expected(async () => {
      const path = new URL(page.url()).pathname.replace(/\/+$/, "");
      expect.soft(応答, "開いた先の画面の応答").toBe(200);
      expect.soft(path, "開いた先はトップ画面（本店）").toBe(店.本店);
    });
  };
}
caseTest("IT-F03-02-071", トップへ({ コード: 旧コード.対応なし, 入口の注記: "対応の登録は足していない" }));
caseTest("IT-F03-02-072", トップへ({ コード: 旧コード.転送先なし, 入口の注記: "対応先の商品コードの商品は作っていない（削除済みと同じ）" }));

// ---- 商品画像の拡大 ----
// 商品画像のファイルそのものは置けないので、拡大画像の宛先（ファイル名）で確かめる。

function 画像の拡大(a: { 商品ID: string; 商品名: string; ファイル: string; 押す: "商品画像" | "拡大ボタン" }): CaseBody {
  return async ({ page, notes, step, expected }) => {
    const d = new FrontDetail(page);
    let 応答 = 0;
    await step(1, async () => {
      const res = await d.open(店.本店, notes.get(a.商品ID));
      応答 = res?.status() ?? 0;
      note(`商品詳細画面の応答 ${応答}・商品名の見出し「${await d.商品名の文()}」`);
    });
    await step(2, async () => {
      if (a.押す === "商品画像") await d.商品画像.click();
      else await d.商品画像拡大ボタン.click();
      await d.拡大の画面.waitFor({ state: "attached", timeout: 15_000 }).catch(() => undefined);
    });
    await expected(async () => {
      expect.soft(応答, "商品詳細画面の応答").toBe(200);
      expect.soft(await d.商品名の文(), "商品名の見出し").toBe(rc(a.商品名));
      await expect.soft(d.拡大の画面, "商品画像の拡大画像の画面が開いている").toHaveClass(/is-active/);
      const src = (await d.拡大画像.count()) ? (await d.拡大画像.first().getAttribute("src")) ?? "" : "";
      expect.soft(decodeURIComponent(src.split("?")[0]).split("/").pop() ?? "", `拡大画像のファイル名（${a.ファイル}）`).toBe(a.ファイル);
    });
  };
}
caseTest("IT-F03-02-084", 画像の拡大({ 商品ID: "〔商品ID-F0302-084〕", 商品名: "画像カード F0302-084-A", ファイル: "F0302-084-IMG.png", 押す: "商品画像" }));
caseTest("IT-F03-02-085", 画像の拡大({ 商品ID: "〔商品ID-F0302-085〕", 商品名: "拡大ボタンカード F0302-085-A", ファイル: "F0302-085-IMG.png", 押す: "拡大ボタン" }));
