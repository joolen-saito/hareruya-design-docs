/**
 * F01-01 本店ECTOP（2026-11-16 に書いた、見送っていたケース: 各商品の欄の週間販売数・商品画像の拡大・左右のスライド・表示の前後のDB・
 * PC版の拡大ボタン・SP版のスライドボタン）。正本: cases/F01-01_test_cases.tsv
 * 前提は seeds/f01-01-tag.ts（固定タグの欄）・seeds/f01-01-x.ts（デッキ採用枚数ランキング・売れ筋・本店用ブロック）・seeds/f01-01-y.ts（会員・お気に入り）が作る。
 * 共有の設定（固定タグの対象と優先表示商品・フォーマットのランキング表示・本店TOPのレイアウト・印つき商品の週間販売数）を書き換え、
 * ケースの終わりに必ず元に戻す（lib/shared_restore.ts）。これらのケースは1本だけで流す（config/solo_cases.tsv）。
 */
import { Locator, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { F0101の関係データ, 関係データの控え } from "../../db/f01_01_y";
import { F0101TopPage } from "../../pages/front/f01_01_top";
import { FrontFavorite } from "../../pages/front/f03_08_favorite";
import { 会員の資格 } from "../../seeds/f01-01";
import { 作った商品ID, 固定タグのID } from "../../seeds/f01-01-tag";
import { 書いた週間販売数 } from "../../seeds/f01-01-x";
import "../../seeds/f01-01-y";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 名 = (コード: string): string => rc(コード);
const PC = { width: 1280, height: 900 };
const SP = { width: 390, height: 844 };
const 待つ = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ログインする(top: F0101TopPage, n: string): Promise<void> {
  const { メール, パスワード } = 会員の資格(n);
  await new FrontFavorite(top.page).login(メール, パスワード);
}

/** 欄の中の、商品名がちょうど 名前 の本物のカード */
function ちょうどのカード(top: F0101TopPage, 塊: Locator, 名前: string): Locator {
  return top.本物のカード(塊).filter({ has: top.page.locator(".p-hareruya-product-card__name-text", { hasText: new RegExp(`^\\s*${名前.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }) }).first();
}

// ===========================================================================
// 029 各商品の欄の週間販売数（5は表示・0は出ない）
// ===========================================================================

caseTest("IT-F01-01-029", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  await page.setViewportSize(PC);
  const 書いた = 書いた週間販売数.get("S-F01-01-SALES");
  const 売れ筋5 = "SALES-27"; // 正本の週間販売数 31〜1 のうち 5 の商品
  const 組: { 欄: string; 五: string; 零?: string; 五の期待: string }[] = [
    { 欄: "最新入荷アイテム", 五: "NEW-JA-01", 零: "NEW-JA-02", 五の期待: "5" },
    { 欄: "SALE開催中", 五: "SALE-01", 零: "SALE-02", 五の期待: "5" },
    { 欄: "あなたのお気に入り", 五: "FAV-01-029", 零: "FAV-02-029", 五の期待: "5" },
    { 欄: "値下げしました！", 五: "DOWN-01", 零: "DOWN-02", 五の期待: "5" },
    { 欄: "補充しました！", 五: "RESTOCK-01", 零: "RESTOCK-02", 五の期待: "5" },
    { 欄: "デッキ採用枚数ランキング", 五: "DECK-01", 零: "DECK-02", 五の期待: "5" },
    { 欄: "売れ筋アイテムランキング", 五: 売れ筋5, 五の期待: String(書いた?.get(売れ筋5) ?? "（シードが書いた値が無い）") },
  ];
  const 読んだ: { 欄: string; 五: { 数: number; 表示: string[] }; 零?: { 数: number; 表示: string[] } }[] = [];
  await step(1, async () => { await ログインする(top, "029"); });
  await step(2, async () => { await top.本店TOPを開く("ja"); });
  await step(3, async () => {
    const 欄 = new Map(top.日本語版の商品の欄().map((x) => [x.名前, x.塊]));
    for (const x of 組) {
      const 塊 = 欄.get(x.欄)!;
      await 塊.first().scrollIntoViewIfNeeded().catch(() => undefined);
      const 読む = async (コード: string) => {
        const card = ちょうどのカード(top, 塊, 名(コード));
        const 数 = await card.count();
        return { 数, 表示: 数 ? (await top.カードの週間販売数(card).allInnerTexts()).map((t) => t.trim()) : [] };
      };
      読んだ.push({ 欄: x.欄, 五: await 読む(x.五), 零: x.零 ? await 読む(x.零) : undefined });
    }
  });
  note("あなたのお気に入り欄は登録日時の新しい順に30件を出すので、FAV-01-029・FAV-02-029 が欄に入るよう、お気に入りは FAV-31-029 から FAV-01-029 の順に登録した（シード表は登録の順を定めない）");
  note(`デッキ採用枚数ランキングは、先頭のタブ（スタンダードの読み替えの試験フォーマット）の中身を読んだ。売れ筋アイテムランキングは、共有の開発環境にほかの商品の週間販売数があるので、週間販売数をほかの商品の最大に正本の値を足した値で書いた（シードの読み替え）。正本の週間販売数5の ${売れ筋5} は ${書いた?.get(売れ筋5) ?? "不明"} を書いた。売れ筋アイテムランキングは週間販売数の多い順に出す欄なので、週間販売数0の商品は欄に入らない（確かめる組が作れない）`);
  note(`読んだ値: ${読んだ.map((r) => `${r.欄}: 5の商品 ${r.五.数 ? r.五.表示.join("") || "表示なし" : "欄に無い"}${r.零 ? ` / 0の商品 ${r.零.数 ? r.零.表示.join("") || "表示なし" : "欄に無い"}` : ""}`).join("、")}`);
  await expected(async () => {
    for (const [i, x] of 組.entries()) {
      const r = 読んだ[i];
      expect.soft(r?.五.数 ?? 0, `${x.欄}欄に週間販売数5の商品 ${x.五} がある`).toBeGreaterThan(0);
      expect.soft(r?.五.表示 ?? [], `${x.欄}欄の ${x.五} の週間販売数の表示`).toEqual([x.五の期待]);
      if (x.零) {
        expect.soft(r?.零?.数 ?? 0, `${x.欄}欄に週間販売数0の商品 ${x.零} がある`).toBeGreaterThan(0);
        expect.soft(r?.零?.表示 ?? ["?"], `${x.欄}欄の ${x.零} に週間販売数が表示されない`).toEqual([]);
      }
    }
  });
});

// ===========================================================================
// 038・039 商品画像の拡大（PC版は商品画像を押す・SP版は商品画像拡大ボタンを押す）
// ===========================================================================

function 画像の拡大(n: "038" | "039", 幅: "PC" | "SP") {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const top = new F0101TopPage(page);
    await page.setViewportSize(幅 === "PC" ? PC : SP);
    const 結果: { 欄: string; 商品: string; 開いた: boolean; カードの画像: string; 拡大の画像: string }[] = [];
    await ログインする(top, n); // 事前準備②（ログイン済みのブラウザ）
    await step(1, async () => { await top.本店TOPを開く("ja"); });
    await step(2, async () => {
      for (const x of top.日本語版の商品の欄()) {
        await x.塊.first().scrollIntoViewIfNeeded().catch(() => undefined);
        const 見える = await top.欄に見えている商品(x.塊);
        const 商品 = 見える[0]?.名前 ?? "";
        const card = 商品 ? ちょうどのカード(top, x.塊, 商品) : top.本物のカード(x.塊).first();
        const カードの画像 = (await card.locator("img.p-hareruya-product-card__img").first().getAttribute("src").catch(() => "")) ?? "";
        const 押す = 幅 === "PC" ? top.カードの商品画像(card) : top.カードの商品画像拡大ボタン(card);
        let 開いた = false;
        try {
          await 押す.click({ timeout: 20_000 });
          await expect(top.画像の拡大(), `${x.名前}欄の商品画像の拡大の表示`).toHaveClass(/is-active/, { timeout: 15_000 });
          開いた = true;
        } catch (e) { note(`${x.名前}欄: 商品画像の拡大が開かなかった（${String((e as Error).message).split("\n")[0]}）`); }
        const 拡大の画像 = (await top.拡大した画像().getAttribute("src").catch(() => "")) ?? "";
        if (開いた) {
          await top.page.locator("#product-image-zoomer .p-imageZoomer__close").first().click({ timeout: 10_000 }).catch(() => top.page.keyboard.press("Escape"));
          await expect(top.画像の拡大()).not.toHaveClass(/is-active/, { timeout: 10_000 }).catch(() => undefined);
        }
        結果.push({ 欄: x.名前, 商品, 開いた, カードの画像, 拡大の画像 });
      }
    });
    note(`${幅 === "PC" ? "各欄の表示領域の左端の商品の商品画像" : "各欄の表示領域の左端の商品の商品画像拡大ボタン（画像の右下の拡大の印）"}を押し、拡大の表示が開いたことを見てから閉じて、次の欄へ移った。デッキ採用枚数ランキングは先頭のタブの中身`);
    note("商品画像はこの環境で付けられない（シード作成時の問題）。商品画像の無い商品は代わりの画像（画像なし）で出るので、拡大の表示が開くことと、拡大の画像が押した商品のカードの画像と同じことを見る");
    note(`押した商品: ${結果.map((r) => `${r.欄}「${r.商品 || "見えている商品なし"}」`).join("・")}`);
    await expected(async () => {
      const path = (u: string) => (u ? new URL(u, page.url()).pathname : "");
      for (const r of 結果) {
        expect.soft(r.商品 !== "", `${r.欄}欄に押す商品が見えている`).toBe(true);
        expect.soft(r.開いた, `${r.欄}欄で押した商品の商品画像の拡大が表示される`).toBe(true);
        expect.soft(path(r.拡大の画像), `${r.欄}欄で拡大した画像（押した商品のカードの画像と同じ）`).toBe(path(r.カードの画像) || "(カードの画像が無い)");
      }
    });
  };
}
caseTest("IT-F01-01-038", 画像の拡大("038", "PC"));
caseTest("IT-F01-01-039", 画像の拡大("039", "SP"));

// ===========================================================================
// 040・041 左右のスライドボタン（PC版）
// ===========================================================================

function スライド(n: "040" | "041", 向き: "左" | "右") {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const top = new F0101TopPage(page);
    await page.setViewportSize(PC);
    const 結果: { 欄: string; 商品: string; 動いた: number; 押せた: boolean }[] = [];
    await ログインする(top, n); // 事前準備②（ログイン済みのブラウザ）
    await step(1, async () => { await top.本店TOPを開く("ja"); });
    await step(2, async () => {
      for (const x of top.日本語版の商品の欄()) {
        await x.塊.first().scrollIntoViewIfNeeded().catch(() => undefined);
        await 待つ(500);
        const 見える = await top.欄に見えている商品(x.塊);
        const 基準 = 見える[0];
        const 一つ = 見える.length >= 2 ? 見える[1].x - 見える[0].x : 0;
        const ボタン = top.欄のスライドボタン(x.塊, 向き);
        let 押せた = false; let 動いた = NaN;
        if (基準 && 一つ > 0 && (await ボタン.isVisible())) {
          await ボタン.click({ timeout: 20_000 });
          押せた = true;
          await 待つ(1_500); // スライドが動き終わるまで
          const 後 = await top.欄の商品の位置(x.塊, 基準.名前);
          動いた = 後 === null ? NaN : Math.round(((後 - 基準.x) / 一つ) * 100) / 100;
        }
        結果.push({ 欄: x.名前, 商品: 基準?.名前 ?? "", 動いた, 押せた });
      }
    });
    if (n === "040") note("事前準備②の「各商品スライドを先頭以外の位置にする」: 本店TOPは開くたびにスライドの初期位置から始まる。手順にない操作は足さず、開いた位置のまま左スライドボタンを押した");
    note(`「表示中の商品が${向き}へ1つ移動」は、押す前に表示領域の左端にあった商品そのものが、画面の上で${向き}へ商品1つぶん動くことと読んだ（スライドバナー欄の 012・013 と同じ読み方）。動いた量は、押す前の左端と2番目の商品の間隔を1つとして測った（負は左、正は右）`);
    note(`測った値: ${結果.map((r) => `${r.欄}「${r.商品}」${r.押せた ? `${r.動いた}` : "押せなかった"}`).join("・")}`);
    await expected(async () => {
      for (const r of 結果) {
        expect.soft(r.押せた, `${r.欄}欄の${向き}スライドボタンを押せた（ボタンが見えていて、商品が2つ以上見えている）`).toBe(true);
        expect.soft(r.動いた, `${r.欄}欄で、押す前に左端にあった商品が${向き}へ動いた量（商品の数。負は左・正は右）`).toBeCloseTo(向き === "左" ? -1 : 1, 1);
      }
    });
  };
}
caseTest("IT-F01-01-040", スライド("040", "左"));
caseTest("IT-F01-01-041", スライド("041", "右"));

// ===========================================================================
// 074 本店TOPの表示の前後でDBが変わらない
// ===========================================================================

caseTest("IT-F01-01-074", async ({ page, browser, notes, step, expected, db }) => {
  const top = new F0101TopPage(page); // F0101-BROWSER-074-U（未ログイン）
  const { メール } = 会員の資格("074");
  const 条件 = () => ({
    商品ID: [...作った商品ID.values()],
    タグID: Object.values(固定タグのID),
    ブロックID: [notes.get("〔ブロックID-F0101-共有A〕"), notes.get("〔ブロックID-F0101-共有G〕")],
    会員のメール: メール,
  });
  // F0101-BROWSER-074-L（ログイン済み）: 事前準備③のとおり、試験会員でログインしたブラウザを別に用意する
  const ctxL = await browser.newContext({ locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    const topL = new F0101TopPage(await ctxL.newPage());
    await ログインする(topL, "074");
    let 前: 関係データの控え = {}; let 後: 関係データの控え = {};
    let 開いた: string[] = [];
    await step(1, async () => { 前 = F0101の関係データ(db.query, 条件()); });
    await step(2, async () => {
      await top.本店TOPを開く("ja"); 開いた.push(top.path());
      await top.本店TOPを開く("en"); 開いた.push(top.path());
    });
    await step(3, async () => { await topL.本店TOPを開く("ja"); 開いた.push(topL.path()); });
    await step(4, async () => { 後 = F0101の関係データ(db.query, 条件()); });
    note(`F01-01関連データは、事前準備のシードが作った・書き換えたもの（タグ商品 ${条件().商品ID.length} 件の商品・商品規格・在庫・週間販売数・商品タグ、固定タグ（優先表示商品を含む）、本店用のブロックとそれを置いたレイアウトの配置、試験会員とそのお気に入り）と読み、表ごとに行の数と全部の列の指紋を比べた`);
    note(`開いた画面: ${開いた.join(" → ")}。記録した状態: ${Object.entries(前).map(([k, v]) => `${k} ${v.行数}行`).join("・")}`);
    await expected(async () => {
      expect.soft(Object.values(前).reduce((s, v) => s + v.行数, 0), "表示の前に記録したF01-01関連データの行がある").toBeGreaterThan(0);
      for (const k of Object.keys(前)) {
        expect.soft(後[k], `本店TOPの表示の前後で「${k}」のデータ（行の数と中身）が更新されていない`).toEqual(前[k]);
      }
    });
  } finally { await ctxL.close(); }
});

// ===========================================================================
// 084 PC版の商品画像拡大ボタン・085 SP版のスライドボタン（表示されない）
// ===========================================================================

caseTest("IT-F01-01-084", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  await page.setViewportSize(PC);
  const 結果: { 欄: string; カード: number; 見える拡大ボタン: number }[] = [];
  await ログインする(top, "084"); // 事前準備②（ログイン済みのブラウザ）
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => {
    for (const x of top.日本語版の商品の欄()) {
      await x.塊.first().scrollIntoViewIfNeeded().catch(() => undefined);
      const cards = top.本物のカード(x.塊);
      const カード = await cards.count();
      let 見える = 0;
      for (let i = 0; i < カード; i++) if (await top.カードの商品画像拡大ボタン(cards.nth(i)).isVisible()) 見える++;
      結果.push({ 欄: x.名前, カード, 見える拡大ボタン: 見える });
    }
  });
  note(`商品画像拡大ボタンは、商品のカードの画像の右下の拡大の印と読み、見えている（大きさがあり隠されていない）ものを数えた: ${結果.map((r) => `${r.欄} カード${r.カード}件中${r.見える拡大ボタン}`).join("・")}`);
  await expected(async () => {
    for (const r of 結果) {
      expect.soft(r.カード, `${r.欄}欄に商品のカードがある（確かめる対象があること）`).toBeGreaterThan(0);
      expect.soft(r.見える拡大ボタン, `PC版の${r.欄}欄に見えている商品画像拡大ボタンの数`).toBe(0);
    }
  });
});

caseTest("IT-F01-01-085", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  await page.setViewportSize(SP);
  const 結果: { 欄: string; カード: number; 左: boolean; 右: boolean }[] = [];
  await ログインする(top, "085"); // 事前準備②（ログイン済みのブラウザ）
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => {
    for (const x of top.日本語版の商品の欄()) {
      await x.塊.first().scrollIntoViewIfNeeded().catch(() => undefined);
      const カード = await top.本物のカード(x.塊).count();
      結果.push({ 欄: x.名前, カード, 左: await top.欄のスライドボタン(x.塊, "左").isVisible(), 右: await top.欄のスライドボタン(x.塊, "右").isVisible() });
    }
  });
  note(`見えている（大きさがあり隠されていない）スライドボタン: ${結果.map((r) => `${r.欄} 左${r.左 ? "あり" : "なし"}・右${r.右 ? "あり" : "なし"}`).join("・")}`);
  await expected(async () => {
    for (const r of 結果) {
      expect.soft(r.カード, `${r.欄}欄に商品のカードがある（確かめる対象があること）`).toBeGreaterThan(0);
      expect.soft(r.左, `SP版の${r.欄}欄の左スライドボタンが表示される`).toBe(false);
      expect.soft(r.右, `SP版の${r.欄}欄の右スライドボタンが表示される`).toBe(false);
    }
  });
});
