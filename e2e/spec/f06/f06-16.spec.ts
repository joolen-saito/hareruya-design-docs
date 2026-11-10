/**
 * F06-16 大会デッキ登録編集（フロント・マイページ）。正本: cases/F06-16_test_cases.tsv
 * 振り分けと解釈は review/F06-16_progress_2026-11-09.md。
 *
 * - フォーマット名（Standard など）とカード名（Island など）は、シードが実行の印を付けて作る（seeds/f06-16.ts）。
 *   手順・期待結果の同じ名前は、印つきの名前として入力し・確かめる（形式()・札()）。大会名も印つき（大会名()）。
 * - 2026-11-10 の依頼者方針で、大会デッキのカード情報・マイデッキの作成日・選手情報の紐づけは、実行の印つきのデータに限りDBで設定して実装した
 *   （001・009・015・018・026・027・030・032・034・035・037・048・049・050・051・065〜068・071。seeds/f06-16.ts 末尾・db/f06_16_write.ts）。
 * - 実装しないケース: 共有のレイアウトのブロック配置を変えるもの（054）、連携試験（063）。
 */
import { test, Page } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { カード情報の控え, デッキのプレイヤー名, 大会デッキ一覧, デッキのカード一覧 } from "../../db/f06_16";
import { available } from "../../lib/db";
import { EventHistoryPage } from "../../pages/front/f06_14_event_history";
import { DeckEntryEditPage, マイデッキの行, 完了画面の見出し } from "../../pages/front/f06_16_deck_entry";
import { 会員, 大会, 大会名, 形式, 札, 店名 } from "../../seeds/f06-16";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** ケースの会員でフロントにログインする（事前準備の「〜でログインし」） */
async function ログイン(page: Page, key: string): Promise<DeckEntryEditPage> {
  const d = new DeckEntryEditPage(page);
  const m = 会員(key);
  await d.ログインする(m.メール, m.パスワード);
  return d;
}

/** 大会の大会デッキ登録編集画面を開き、表示されたことを確かめる（手順「〜の大会デッキ登録編集画面を開く」） */
async function 編集画面を開く(d: DeckEntryEditPage, key: string): Promise<void> {
  const status = await d.開く(大会(key).イベント詳細ID);
  expect(status, "大会デッキ登録編集画面の応答").toBe(200);
  expect(await d.編集画面である(), "大会デッキ登録編集画面が表示される").toBe(true);
}

/** 手順「Standardを選択する」など。フォーマット選択エリアが無いとき（選べるフォーマットが1つ以下）は選べないので注記に残す */
async function フォーマットを選ぶ(d: DeckEntryEditPage, k: Parameters<typeof 形式>[0]): Promise<void> {
  if (await d.フォーマット選択エリア.isVisible()) { await d.フォーマットを選ぶ(形式(k)); return; }
  note(`フォーマット選択エリアが表示されていないため、「${k}」を選ぶ操作ができなかった（画面はイベントのフォーマットのうち選べるものが1つ以下のとき選択エリアを出さない）`);
}

const 日時をそろえる = (s: string) => s.replace(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/, (_, y, m, d) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`).trim();

// ---------------------------------------------------------------------------
// 画面項目・大会情報
// ---------------------------------------------------------------------------

caseTest("IT-F06-16-002", async ({ page, step, expected }) => {
  const d = await ログイン(page, "002");
  let 本文 = "";
  await step(1, async () => { await 編集画面を開く(d, "002"); });
  await step(2, async () => { await expect(d.提出ボタン, "画面の読み込みが済んでいる（提出ボタンが見える）").toBeVisible(); 本文 = await d.本文(); });
  await expected(async () => {
    expect.soft(/DCI/i.test(本文), "DCIナンバーの表示（本文に「DCI」の文字）").toBe(false);
    expect.soft(await page.locator("input[name*='dci' i], input[id*='dci' i]").count(), "DCIナンバーの入力項目の数").toBe(0);
    expect.soft(await page.locator("label, dt, th, .p-hareruya-deckentry-edit__card-select-subtitle").filter({ hasText: /^\s*名前\s*[:：]?\s*$/ }).count(), "「名前」の項目の数").toBe(0);
    expect.soft(await page.getByRole("link", { name: "使い方", exact: true }).count(), "「使い方」リンクの数").toBe(0);
    expect.soft(本文.includes("MTGアリーナからデッキリストをインポートする方法"), "「MTGアリーナからデッキリストをインポートする方法」の表示").toBe(false);
  });
});

caseTest("IT-F06-16-003", async ({ page, step, expected }) => {
  const d = await ログイン(page, "003");
  let 名 = "", 情報: Record<string, string> = {}, 本文 = "";
  await step(1, async () => { await 編集画面を開く(d, "003"); });
  await step(2, async () => { 名 = ((await d.大会名.innerText()) ?? "").trim(); 情報 = await d.大会情報(); 本文 = await d.本文(); });
  await expected(async () => {
    note("開催日時は画面の表記（年/月/日 時:分）を「年-月-日 時:分」にそろえて比べた");
    expect.soft(名, "大会名").toBe(`${大会名("F06-16結合大会-003")}（${形式("Standard")}）`);
    expect.soft(情報["開催店舗"] ?? "", "開催店舗").toBe(店名);
    expect.soft(日時をそろえる(情報["開催日時"] ?? ""), "開催日時").toBe("2099-12-20 10:00");
    expect.soft(本文.includes("YAMADA TARO"), "プレイヤー名「YAMADA TARO」の表示").toBe(true);
  });
});

caseTest("IT-F06-16-004", async ({ page, step, expected }) => {
  const d = await ログイン(page, "004");
  let 前 = "", 移った = false;
  await step(1, async () => { await 編集画面を開く(d, "004"); 前 = d.path; });
  await step(2, async () => {
    await expect(d.パンくず現在地, "パンくずリストの現在表示中ページ").toBeVisible();
    note(`パンくずリストの現在表示中ページの表示は「${((await d.パンくず現在地.innerText()) ?? "").trim()}」（正本は「大会デッキ登録編集」）`);
    移った = await d.押す_移るかもしれない(d.パンくず現在地);
  });
  await expected(async () => {
    expect.soft(移った, "押したあと別の画面へ移ったか").toBe(false);
    expect.soft(d.path, "表示中の画面のアドレス").toBe(前);
    expect.soft(await d.編集画面である(), "大会デッキ登録編集画面に留まる").toBe(true);
  });
});

caseTest("IT-F06-16-005", async ({ page, step, expected }) => {
  const d = await ログイン(page, "005");
  await step(1, async () => { await 編集画面を開く(d, "005"); });
  await step(2, async () => { await d.押して遷移する(d.パンくずホーム); });
  await expected(async () => { expect.soft(d.path, "遷移した画面（本店ECTOP）").toMatch(/^\/(ja\/?)?$/); });
});

caseTest("IT-F06-16-006", async ({ page, step, expected }) => {
  const d = await ログイン(page, "006");
  let ガイド: Page | null = null;
  let url: URL | null = null;
  await step(1, async () => { await 編集画面を開く(d, "006"); });
  await step(2, async () => {
    await expect(d.利用ガイド, "「●大会デッキ登録ご利用ガイド」").toBeVisible();
    note(`押したリンクの表示は「${((await d.利用ガイド.innerText()) ?? "").trim()}」。新しいタブで開くリンク（target=_blank）なので、開いたタブの画面を確かめる`);
    const popup = page.context().waitForEvent("page", { timeout: 30_000 });
    await d.利用ガイド.click();
    ガイド = await popup;
    await ガイド.waitForLoadState("load");
  });
  await step(3, async () => { url = new URL(ガイド!.url()); });
  await expected(async () => {
    expect.soft(url!.pathname, "表示された画面のパス").toBe("/ja/user_data/help_event");
    expect.soft(url!.hash, "表示位置（#block5）").toBe("#block5");
    expect.soft(url!.search, "URLのそのほかの引継ぎ情報（クエリ）").toBe("");
    await expect.soft(ガイド!.locator("#block5"), "#block5 の位置の表示").toBeInViewport();
  });
});

caseTest("IT-F06-16-007", async ({ page, step, expected }) => {
  const d = await ログイン(page, "007");
  await step(1, async () => { await 編集画面を開く(d, "007"); });
  await step(2, async () => { await expect(d.提出ボタン, "画面の読み込みが済んでいる").toBeVisible(); });
  await expected(async () => {
    await expect.soft(d.フォーマット選択エリア, "フォーマット選択エリア").toHaveCount(0);
    expect.soft(await d.フォーマットの選択肢(), "フォーマットの選択肢").toEqual([]);
  });
});

caseTest("IT-F06-16-008", async ({ page, step, expected }) => {
  const d = await ログイン(page, "008");
  let 選択肢: string[] = [];
  await step(1, async () => { await 編集画面を開く(d, "008"); });
  await step(2, async () => { await expect(d.提出ボタン).toBeVisible(); 選択肢 = await d.フォーマットの選択肢(); });
  await expected(async () => {
    await expect.soft(d.フォーマット選択エリア, "フォーマット選択エリア").toBeVisible();
    expect.soft(選択肢, "選択肢に「ランキング表示」オンのStandard").toContain(形式("Standard"));
    expect.soft(選択肢, "選択肢に「メタ分布簡易化」オンのModern").toContain(形式("Modern"));
    expect.soft(選択肢, "両方がオフのLegacyは選択肢に無い").not.toContain(形式("Legacy"));
  });
});

// ---------------------------------------------------------------------------
// サジェスト・インポート
// ---------------------------------------------------------------------------

caseTest("IT-F06-16-010", async ({ page, step, expected }) => {
  const d = await ログイン(page, "010");
  let std: string[] = [], mod: string[] = [];
  await step(1, async () => { await 編集画面を開く(d, "010"); });
  await step(2, async () => { await フォーマットを選ぶ(d, "Standard"); await d.カード名を入れる("Alpha"); });
  await step(3, async () => { std = await d.サジェストの候補(); note(`Standardのサジェスト候補: ${std.join("、") || "（なし）"}`); });
  await step(4, async () => { await フォーマットを選ぶ(d, "Modern"); await d.カード名を入れる("Alpha"); });
  await step(5, async () => { mod = await d.サジェストの候補(); note(`Modernのサジェスト候補: ${mod.join("、") || "（なし）"}`); });
  await expected(async () => {
    expect.soft(std, "Standardのサジェスト候補").toContain(札("Alpha Wolf"));
    expect.soft(mod, "Modernのサジェスト候補").toContain(札("Alpha Strike"));
  });
});

caseTest("IT-F06-16-011", async ({ page, step, expected }) => {
  const d = await ログイン(page, "011");
  await step(1, async () => { await 編集画面を開く(d, "011"); });
  await step(2, async () => { await d.インポートボタン.click(); });
  await expected(async () => {
    await expect.soft(d.インポート画面, "インポート用ポップアップ画面").toBeVisible();
    await expect.soft(d.デッキリスト入力欄, "ポップアップのデッキリスト入力欄").toBeVisible();
  });
});

caseTest("IT-F06-16-012", async ({ page, step, expected }) => {
  const d = await ログイン(page, "012");
  await 編集画面を開く(d, "012"); // 事前準備「大会デッキ登録編集画面を表示する」
  await step(1, async () => { await d.メインボード.fill(`4 ${札("Island")}`); });
  await step(2, async () => { await d.インポート画面を開く(); });
  await step(3, async () => { await d.デッキリスト入力欄.fill(`2 ${札("Negate")}`); });
  await step(4, async () => { await d.ポップアップの閉じるボタン.click(); });
  await expected(async () => {
    await expect.soft(d.インポート画面, "インポート用ポップアップ画面が閉じる").toBeHidden();
    expect.soft(await d.値(d.メインボード), "メインボード").toBe(`4 ${札("Island")}`);
  });
});

caseTest("IT-F06-16-013", async ({ page, step, expected }) => {
  const d = await ログイン(page, "013");
  await 編集画面を開く(d, "013");
  await step(1, async () => { await d.インポート画面を開く(); });
  await step(2, async () => { await d.ポップアップの外を押す(d.インポート画面); });
  await expected(async () => { await expect.soft(d.インポート画面, "インポート用ポップアップ画面が閉じる").toBeHidden(); });
});

caseTest("IT-F06-16-014", async ({ page, step, expected }) => {
  const d = await ログイン(page, "014");
  await step(1, async () => { await 編集画面を開く(d, "014"); await d.メインボード.fill(`1 ${札("Island")}`); });
  await step(2, async () => { await d.インポート画面を開く(); });
  await step(3, async () => {
    await d.デッキリスト入力欄.fill(["Deck", "4 Lightning Bolt (LEA) 161", "2 Counterspell", "不正な行", "Sideboard", "3 Duress (M20) 96"].join("\n"));
  });
  await step(4, async () => { await d.ポップアップ内のインポートボタン.click(); });
  await expected(async () => {
    const main = await d.行(d.メインボード), side = await d.行(d.サイドボード);
    expect.soft(main, "メインボード").toEqual(["4 Lightning Bolt", "2 Counterspell"]);
    expect.soft(side, "サイドボード").toEqual(["3 Duress"]);
    expect.soft([...main, ...side].some((l) => l.includes("不正な行")), "「不正な行」が取り込まれているか").toBe(false);
    expect.soft(await d.入力形式の誤りの表示(), "エラーメッセージ（入力形式の誤り）").toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// マイデッキ取得
// ---------------------------------------------------------------------------

caseTest("IT-F06-16-016", async ({ page, step, expected }) => {
  const d = await ログイン(page, "016");
  let 行数 = -1;
  await step(1, async () => { await 編集画面を開く(d, "016"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { 行数 = await d.マイデッキの行.count(); note(`マイデッキが無いときの表示: 「${((await d.マイデッキが無い表示.innerText().catch(() => "")) ?? "").trim()}」`); });
  await expected(async () => {
    await expect.soft(d.マイデッキ画面, "マイデッキ取得ポップアップ画面に留まる").toBeVisible();
    expect.soft(行数, "選択できるデッキの数").toBe(0);
  });
});

caseTest("IT-F06-16-017", async ({ page, step, expected }) => {
  const d = await ログイン(page, "017");
  let p1: string[] = [], p2: string[] = [];
  await step(1, async () => { await 編集画面を開く(d, "017"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { p1 = (await d.見えているマイデッキ()).map((r) => r.デッキ名); note(`1ページ目: ${p1.join("、")}`); });
  await step(4, async () => { await d.マイデッキのページを開く(2); });
  await step(5, async () => { p2 = (await d.見えているマイデッキ()).map((r) => r.デッキ名); note(`2ページ目: ${p2.join("、")}`); });
  await expected(async () => {
    const all = Array.from({ length: 21 }, (_, i) => `PageDeck${String(i + 1).padStart(2, "0")}`);
    expect.soft(p1.length, "1ページ目の件数").toBe(20);
    expect.soft(p2.length, "2ページ目の件数").toBe(1);
    expect.soft(new Set([...p1, ...p2]).size, "2ページ合わせて重複の無い件数").toBe(21);
    expect.soft([...p1, ...p2].sort(), "21件が欠落なく1回ずつ表示される").toEqual(all);
  });
});

caseTest("IT-F06-16-019", async ({ page, step, expected, notes }) => {
  const d = await ログイン(page, "019A");
  await 編集画面を開く(d, "019");
  await step(1, async () => { await d.メインボード.fill(`4 ${札("Island")}`); await d.サイドボード.fill(`1 ${札("Negate")}`); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { await d.マイデッキの対象デッキIDを書き換える("Own New", notes.get("〔マイデッキID-F0616-019B〕")); });
  await step(4, async () => { await d.マイデッキを選ぶ("Own New"); });
  await expected(async () => {
    expect.soft(await d.値(d.メインボード), "メインボード").toBe(`4 ${札("Island")}`);
    expect.soft(await d.値(d.サイドボード), "サイドボード").toBe(`1 ${札("Negate")}`);
  });
});

caseTest("IT-F06-16-020", async ({ page, step, expected }) => {
  const d = await ログイン(page, "020");
  let main: string[] = [];
  await step(1, async () => { await 編集画面を開く(d, "020"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { await d.マイデッキを選ぶ("Commander Import"); });
  await step(4, async () => { main = await d.行(d.メインボード); note(`メインボード: ${main.join(" / ") || "（空）"}`); });
  await expected(async () => {
    expect.soft(main[0] ?? "", "メインボードの先頭").toBe(`1 ${札("統率者")}`);
    expect.soft(main, "日本語名を持つ「4 島」").toContain(`4 ${札("島")}`);
    expect.soft(main, "日本語名を持たない「2 Opt」").toContain(`2 ${札("Opt")}`);
  });
});

caseTest("IT-F06-16-060", async ({ page, step, expected }) => {
  const d = await ログイン(page, "060");
  await step(1, async () => { await 編集画面を開く(d, "060"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { await expect(d.マイデッキ("F0616-060-Deck"), "マイデッキ取得用ポップアップ画面にF0616-060-Deck").toBeVisible(); });
  await step(4, async () => { await d.ポップアップの外を押す(d.マイデッキ画面); });
  await expected(async () => { await expect.soft(d.マイデッキ画面, "マイデッキ取得用ポップアップ画面が閉じる").toBeHidden(); });
});

caseTest("IT-F06-16-061", async ({ page, step, expected }) => {
  const d = await ログイン(page, "061");
  let 件数 = "", 名: string[] = [];
  await step(1, async () => { await 編集画面を開く(d, "061"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { 件数 = ((await d.マイデッキの件数.innerText()) ?? "").trim(); 名 = (await d.見えているマイデッキ()).map((r) => r.デッキ名); });
  await expected(async () => {
    expect.soft(件数, "検索結果総数").toBe("3");
    expect.soft([...名].sort(), "表示されたデッキ名").toEqual(["F0616-061-A", "F0616-061-B", "F0616-061-C"]);
  });
});

caseTest("IT-F06-16-062", async ({ page, step, expected }) => {
  const d = await ログイン(page, "062");
  let 選択中: string | null = null;
  await step(1, async () => { await 編集画面を開く(d, "062"); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { await d.ポップアップでフォーマットを選ぶ(形式("Legacy")); await d.マイデッキを選ぶ("F0616-062-Legacy"); });
  await step(4, async () => { 選択中 = await d.選択中のフォーマット(); });
  await expected(async () => {
    expect.soft(選択中, "選択フォーマット").toBe(形式("Standard"));
    expect.soft(await d.値(d.メインボード), "Standardのメインボード").toBe(`3 ${札("Island")}`);
    expect.soft(await d.値(d.サイドボード), "Standardのサイドボード").toBe(`2 ${札("Negate")}`);
  });
});

async function マイデッキをポップアップのフォーマットで取り込む(ctx: CaseCtx, key: string, ポップアップの形式: Parameters<typeof 形式>[0], デッキ名: string): Promise<{ d: DeckEntryEditPage; 選択中: () => Promise<string | null> }> {
  const { page, step } = ctx;
  const d = await ログイン(page, key);
  await step(1, async () => { await 編集画面を開く(d, key); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { await d.ポップアップでフォーマットを選ぶ(形式(ポップアップの形式)); await d.マイデッキを選ぶ(デッキ名); });
  return { d, 選択中: () => d.選択中のフォーマット() };
}

caseTest("IT-F06-16-073", async (ctx) => {
  const { d, 選択中 } = await マイデッキをポップアップのフォーマットで取り込む(ctx, "073", "Modern", "F0616-CB073-Modern");
  let 選: string | null = null, main: string[] = [];
  await ctx.step(4, async () => { 選 = await 選択中(); main = await d.行(d.メインボード); });
  await ctx.expected(async () => {
    expect.soft(選, "選択フォーマット").toBe(形式("Modern"));
    expect.soft(main, "Modernのメインボード").toEqual([`3 ${札("Alpha Strike")}`]);
    expect.soft(await d.値(d.サイドボード), "Modernのサイドボード").toBe(`2 ${札("Negate")}`);
    expect.soft(await d.値(d.統率領域), "統率領域（統率領域のカードの行がメインボードに加わらない）").toBe("");
  });
});

caseTest("IT-F06-16-074", async (ctx) => {
  const { d, 選択中 } = await マイデッキをポップアップのフォーマットで取り込む(ctx, "074", "Commander", "F0616-CB074-Commander");
  let 選: string | null = null, main: string[] = [];
  await ctx.step(4, async () => { 選 = await 選択中(); main = await d.行(d.メインボード); note(`メインボード: ${main.join(" / ") || "（空）"}`); });
  await ctx.expected(async () => {
    expect.soft(選, "選択フォーマット").toBe(形式("Commander"));
    expect.soft(main, "Commanderのメインボード（先頭が統率者、続けて島）").toEqual([`1 ${札("統率者-F0616-CB074")}`, `4 ${札("島-F0616-CB074")}`]);
  });
});

caseTest("IT-F06-16-075", async (ctx) => {
  const { d, 選択中 } = await マイデッキをポップアップのフォーマットで取り込む(ctx, "075", "Commander", "F0616-CB075-Commander");
  let 選: string | null = null, main: string[] = [];
  await ctx.step(4, async () => { 選 = await 選択中(); main = await d.行(d.メインボード); note(`メインボード: ${main.join(" / ") || "（空）"}`); });
  await ctx.expected(async () => {
    expect.soft(選, "選択フォーマット").toBe(形式("Standard"));
    expect.soft(main, "Standardのメインボード（先頭が統率者、続けて島）").toEqual([`1 ${札("統率者-F0616-CB075")}`, `4 ${札("島-F0616-CB075")}`]);
  });
});

caseTest("IT-F06-16-064", async ({ page, step, expected }) => {
  const d = await ログイン(page, "064");
  let std = { main: "", side: "" }, mod = { main: "", side: "" };
  await step(1, async () => { await 編集画面を開く(d, "064"); });
  await step(2, async () => { await フォーマットを選ぶ(d, "Standard"); });
  await step(3, async () => { std = { main: await d.値(d.メインボード), side: await d.値(d.サイドボード) }; });
  await step(4, async () => { await フォーマットを選ぶ(d, "Modern"); });
  await step(5, async () => { mod = { main: await d.値(d.メインボード), side: await d.値(d.サイドボード) }; });
  await expected(async () => {
    expect.soft(std.main, "Standardのメインボード").toBe("1 F0616-064-Std-Main");
    expect.soft(std.side, "Standardのサイドボード").toBe("1 F0616-064-Std-Side");
    expect.soft(mod.main, "Modernのメインボード").toBe("");
    expect.soft(mod.side, "Modernのサイドボード").toBe("");
  });
});

// ---------------------------------------------------------------------------
// カード名から登録・ボード選択
// ---------------------------------------------------------------------------

caseTest("IT-F06-16-021", async ({ page, step, expected }) => {
  const d = await ログイン(page, "021");
  await step(1, async () => { await 編集画面を開く(d, "021"); });
  await step(2, async () => { await d.ボード選択ボタン("メインボード").click(); });
  await step(3, async () => { await d.カード名を入れる(札("Island")); });
  await step(4, async () => { await d.枚数ボタン(4).click(); });
  await expected(async () => { expect.soft(await d.行(d.メインボード), "メインボードの行").toEqual([`4 ${札("Island")}`]); });
});

caseTest("IT-F06-16-022", async ({ page, step, expected }) => {
  const d = await ログイン(page, "022");
  await step(1, async () => { await 編集画面を開く(d, "022"); });
  await step(2, async () => { await d.ボード選択ボタン("サイドボード").click(); });
  await step(3, async () => { await d.カード名を入れる(札("Negate")); });
  await step(4, async () => { await d.枚数入力.fill("2"); });
  await step(5, async () => { await d.枚追加ボタン.click(); });
  await expected(async () => { expect.soft(await d.行(d.サイドボード), "サイドボードの行").toEqual([`2 ${札("Negate")}`]); });
});

caseTest("IT-F06-16-055", async ({ page, step, expected }) => {
  const d = await ログイン(page, "055");
  let 値 = "";
  await step(1, async () => { await 編集画面を開く(d, "055"); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.ボード選択ボタン("メインボード").click(); });
  await step(3, async () => { await d.カード名を入れる("Alpha"); });
  await step(4, async () => {
    const 候補 = await d.サジェストの候補();
    note(`サジェスト候補: ${候補.join("、") || "（なし）"}`);
    await d.サジェスト候補.filter({ hasText: new RegExp(`^\\s*${札("Alpha Wolf")}\\s*$`) }).click();
  });
  await step(5, async () => { 値 = await d.カード名入力.inputValue(); });
  await expected(async () => { expect.soft(値, "カード名入力の値").toBe(札("Alpha Wolf")); });
});

caseTest("IT-F06-16-056", async ({ page, step, expected }) => {
  const d = await ログイン(page, "056");
  await step(1, async () => { await 編集画面を開く(d, "056"); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.ボード選択ボタン("メインボード").click(); });
  await step(3, async () => {
    await d.カード名を入れる("F0616-056-Ghost");
    const 候補 = await d.サジェストの候補(5_000);
    expect(候補, "サジェスト候補が表示されない").toEqual([]);
  });
  await step(4, async () => { await d.枚数ボタン(4).click(); });
  await expected(async () => { expect.soft(await d.行(d.メインボード), "メインボードの行").toEqual(["4 F0616-056-Ghost"]); });
});

caseTest("IT-F06-16-057", async ({ page, step, expected }) => {
  const d = await ログイン(page, "057");
  await step(1, async () => { await 編集画面を開く(d, "057"); });
  await step(2, async () => { await d.メインボード.click(); });
  await step(3, async () => { await d.サイドボード.click(); });
  await step(4, async () => { await expect(d.ボード選択ボタン("サイドボード"), "ボード選択ボタン").toBeVisible(); });
  await expected(async () => {
    expect.soft(await d.ボードが選択状態か("サイドボード"), "サイドボード選択ボタンが選択状態").toBe(true);
    expect.soft(await d.ボードが選択状態か("メインボード"), "メインボード選択ボタンが選択状態").toBe(false);
    expect.soft(await d.入力欄が強調表示か(d.サイドボード), "サイドボード入力欄の強調表示").toBe(true);
  });
});

caseTest("IT-F06-16-058", async ({ page, step, expected }) => {
  const d = await ログイン(page, "058");
  await step(1, async () => { await 編集画面を開く(d, "058"); });
  await step(2, async () => { await d.サイドボード.click(); });
  await step(3, async () => { await d.カード名を入れる(札("Negate")); });
  await step(4, async () => { await d.枚数ボタン(4).click(); });
  let main = "", side: string[] = [];
  await step(5, async () => { main = await d.値(d.メインボード); side = await d.行(d.サイドボード); });
  await expected(async () => {
    expect.soft(side, "サイドボードの行").toEqual([`4 ${札("Negate")}`]);
    expect.soft(main, "メインボード").toBe("");
  });
});

caseTest("IT-F06-16-059", async ({ page, step, expected }) => {
  const d = await ログイン(page, "059");
  let main = true, side = false;
  await step(1, async () => { await 編集画面を開く(d, "059"); });
  await step(2, async () => { await d.ボード選択ボタン("メインボード").click(); });
  await step(3, async () => { await d.ボード選択ボタン("サイドボード").click(); });
  await step(4, async () => { main = await d.入力欄が強調表示か(d.メインボード); side = await d.入力欄が強調表示か(d.サイドボード); });
  await expected(async () => {
    expect.soft(side, "サイドボード入力欄の強調表示").toBe(true);
    expect.soft(main, "メインボード入力欄の強調表示").toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 提出
// ---------------------------------------------------------------------------

/** 手順「Standardを選択する／メインボードに〜／（サイドボードに〜）／提出する」の型。手順の番号は1から */
async function 提出の手順(ctx: CaseCtx, key: string, v: { メイン: string; サイド?: string }): Promise<DeckEntryEditPage> {
  const d = await ログイン(ctx.page, key);
  let n = 1;
  await ctx.step(n++, async () => { await 編集画面を開く(d, key); });
  await ctx.step(n++, async () => { await フォーマットを選ぶ(d, "Standard"); });
  await ctx.step(n++, async () => { await d.メインボード.fill(v.メイン); });
  if (v.サイド !== undefined) await ctx.step(n++, async () => { await d.サイドボード.fill(v.サイド!); });
  await ctx.step(n++, async () => {
    const r = await d.提出する();
    if (!r.sent) note("「デッキリストを提出する」を押しても送信されなかった");
    note(`提出のあとの画面: ${d.path}`);
  });
  return d;
}

const 選手 = (key: string) => 会員(key).選手ID;
const 詳細 = (key: string) => 大会(key).イベント詳細ID;

caseTest("IT-F06-16-023", async (ctx) => {
  const main = `4 ${札("Island")}\n1 ${札("Negate")}`, side = `2 ${札("Negate")}`;
  await 提出の手順(ctx, "023", { メイン: main, サイド: side });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(6, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("023"), 選手("023"), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "このイベント・選手・Standardのデッキの件数").toBe(1);
    const x = decks[0];
    expect.soft(x?.プレイヤー名 ?? null, "プレイヤー名").toBe("YAMADA TARO");
    expect.soft(x?.イベント詳細ID ?? null, "大会情報（日程）").toBe(詳細("023"));
    expect.soft(x?.イベント名日 ?? null, "大会情報（大会名）").toBe(大会名("F06-16結合大会-023"));
    expect.soft(x?.開催日時 ?? null, "大会情報（開催日時）").toBe("2099-12-20 10:00");
    expect.soft(x?.内容メイン ?? null, "内容テキスト（メイン）").toBe(main);
    expect.soft(x?.内容サイド ?? null, "内容テキスト（サイド）").toBe(side);
    expect.soft(x?.フォーマット ?? null, "フォーマット").toBe(形式("Standard"));
    expect.soft(x?.公開設定 ?? null, "公開設定").toBe("非公開");
    expect.soft(x?.デッキタイプ ?? null, "デッキタイプ").toBe("event");
    expect.soft(x?.デッキ編集者 ?? null, "デッキ編集者").toBeNull();
    const cards = x ? デッキのカード一覧(x.デッキID).map((c) => `${c.ボード}:${c.カード名英}:${c.枚数}`).sort() : [];
    expect.soft(cards, "デッキを構成するカード情報（ボード:カード名:枚数）").toEqual([`サイドボード:${札("Negate")}:2`, `メインボード:${札("Island")}:4`, `メインボード:${札("Negate")}:1`].sort());
  });
});

caseTest("IT-F06-16-024", async (ctx) => {
  await 提出の手順(ctx, "024", { メイン: `4 ${札("Island")}` });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(5, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("024"), 選手("024"), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "登録されたデッキの件数").toBe(1);
    expect.soft(decks[0]?.旧デッキID ?? null, "旧デッキID").toBeNull();
  });
});

caseTest("IT-F06-16-025", async (ctx) => {
  const d = await 提出の手順(ctx, "025", { メイン: `4 ${札("Island")}` });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（デッキ登録完了画面）").toMatch(/^\/ja\/deckentry\/\d+\/check$/);
    expect.soft(await 完了画面の見出し(ctx.page), "画面の見出し").toBe("デッキ登録完了");
  });
});

caseTest("IT-F06-16-029", async (ctx) => {
  const main = `4 ${札("Island")}\n2 Unknown Card`;
  await 提出の手順(ctx, "029", { メイン: main });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(5, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("029"), 選手("029"), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "登録されたデッキの件数").toBe(1);
    expect.soft(decks[0]?.内容メイン ?? null, "内容テキスト（メイン）").toBe(main);
    const cards = decks[0] ? デッキのカード一覧(decks[0].デッキID).map((c) => `${c.カード名英}:${c.枚数}`) : [];
    expect.soft(cards, "デッキを構成するカード情報（カード名:枚数）").toEqual([`${札("Island")}:4`]);
  });
});

caseTest("IT-F06-16-041", async ({ page, step, expected, db }) => {
  const d = await ログイン(page, "041");
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await step(1, async () => { await 編集画面を開く(d, "041"); });
  await step(2, async () => { await d.メインボード.fill(`4 ${札("Island")}`); });
  await step(3, async () => { const n = await d.選択フォーマットの送信項目を削除する(); note(`選択フォーマットの送信項目を ${n} 個取り除いた`); expect(n, "取り除いた送信項目の数").toBeGreaterThan(0); });
  await step(4, async () => { const r = await d.提出する(); note(`提出のあとの画面: ${d.path}${r.sent ? "" : "（送信されなかった）"}`); });
  await step(5, async () => { void db; decks = 大会デッキ一覧(詳細("041"), 選手("041")); });
  await expected(async () => {
    expect.soft(decks.length, "このイベント・選手のデッキの件数").toBe(1);
    expect.soft(decks[0]?.フォーマット ?? null, "登録されたデッキのフォーマット（選べるフォーマットの先頭）").toBe(形式("Standard"));
  });
});

caseTest("IT-F06-16-042", async ({ page, step, expected }) => {
  const d = await ログイン(page, "042");
  let status = 0;
  await step(1, async () => { await 編集画面を開く(d, "042"); });
  await step(2, async () => { await d.メインボード.fill(`4 ${札("Island")}`); });
  await step(3, async () => { const n = await d.選択フォーマットの値を書き換える("999999"); expect(n, "書き換えた送信項目の数").toBeGreaterThan(0); });
  await step(4, async () => {
    const res = page.waitForResponse((r) => r.request().method() === "POST" && /\/deckentry\/\d+\/update/.test(r.url()), { timeout: 60_000 });
    await d.提出する();
    status = (await res).status();
  });
  await expected(async () => {
    note(`提出の応答: ${status}・画面のアドレス: ${d.path}`);
    expect.soft(await d.編集画面である(), "大会デッキ登録編集画面が表示されるか").toBe(false);
  });
});

function プレイヤー名の確かめ(key: string, 名: string): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    await 提出の手順(ctx, key, { メイン: `4 ${札("Island")}` });
    let decks: ReturnType<typeof 大会デッキ一覧> = [];
    await ctx.step(5, async () => { void ctx.db; decks = 大会デッキ一覧(詳細(key), 選手(key), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
    await ctx.expected(async () => {
      expect.soft(decks.length, "登録されたデッキの件数").toBe(1);
      expect.soft(decks[0]?.プレイヤー名 ?? null, "プレイヤー名").toBe(名);
    });
  };
}
caseTest("IT-F06-16-043", プレイヤー名の確かめ("043", "YAMADA TARO"));
caseTest("IT-F06-16-044", プレイヤー名の確かめ("044", "John Smith"));
caseTest("IT-F06-16-045", プレイヤー名の確かめ("045", "サトウハナコ"));

caseTest("IT-F06-16-052", async (ctx) => {
  await 提出の手順(ctx, "052", { メイン: `5 ${札("Forbidden Card")}` });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(5, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("052"), 選手("052"), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "Standardのデッキの件数").toBe(1);
    expect.soft(decks[0]?.内容メイン ?? null, "内容テキスト（メイン）").toBe(`5 ${札("Forbidden Card")}`);
  });
});

caseTest("IT-F06-16-069", async (ctx) => {
  await 提出の手順(ctx, "069", { メイン: `4 ${札("Island")}`, サイド: `2 ${札("Negate")}` });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(6, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("069"), 選手("069"), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "Standardの大会デッキの件数").toBe(1);
    expect.soft(decks[0]?.プレイヤー名 ?? null, "プレイヤー名（先頭に半角スペース）").toBe(" TARO");
    const cards = decks[0] ? デッキのカード一覧(decks[0].デッキID).map((c) => `${c.カード名英}:${c.枚数}`).sort() : [];
    expect.soft(cards, "デッキを構成するカード情報（カード名:枚数）").toEqual([`${札("Island")}:4`, `${札("Negate")}:2`].sort());
  });
});

caseTest("IT-F06-16-070", async (ctx) => {
  const main = `4 ${札("Island")}\n2 Unknown Card`;
  await 提出の手順(ctx, "070", { メイン: main, サイド: `2 ${札("Negate")}` });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(6, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("070"), 選手("070"), ctx.notes.get("〔フォーマットID-F0616-共有A〕")); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "Standardの大会デッキの件数").toBe(1);
    expect.soft(decks[0]?.プレイヤー名 ?? null, "プレイヤー名（末尾に半角スペース）").toBe("YAMADA ");
    expect.soft(decks[0]?.内容メイン ?? null, "内容テキスト（メイン）").toBe(main);
    const cards = decks[0] ? デッキのカード一覧(decks[0].デッキID).map((c) => `${c.カード名英}:${c.枚数}`).sort() : [];
    expect.soft(cards, "デッキを構成するカード情報（カード名:枚数）").toEqual([`${札("Island")}:4`, `${札("Negate")}:2`].sort());
  });
});

// ---------------------------------------------------------------------------
// 表示できない条件・表示できる条件
// ---------------------------------------------------------------------------

caseTest("IT-F06-16-036", async ({ page, step, expected }) => {
  const d = new DeckEntryEditPage(page); // 新しいブラウザの状態（会員のセッションなし）
  await step(1, async () => { await d.開く(大会("036").イベント詳細ID); });
  await expected(async () => {
    expect.soft(d.path, "誘導された画面（会員ログイン画面）").toBe("/ja/mypage/login");
    expect.soft(await d.ログイン画面である(), "会員ログイン画面が表示される").toBe(true);
  });
});

caseTest("IT-F06-16-038", async ({ page, step, expected }) => {
  const d = await ログイン(page, "038");
  let status = 0;
  await step(1, async () => { status = await d.開く("999999"); note(`アドレスのイベント（詳細）の番号に 999999 を入れて開いた。応答 ${status}`); });
  await expected(async () => {
    expect.soft(await d.編集画面である(), "大会デッキ登録編集画面が表示されるか").toBe(false);
  });
});

function 表示されない(key: string): (ctx: CaseCtx) => Promise<void> {
  return async ({ page, step, expected }) => {
    const d = await ログイン(page, key);
    await step(1, async () => { const status = await d.開く(大会(key).イベント詳細ID); note(`応答 ${status}・画面のアドレス ${d.path}`); });
    await expected(async () => { expect.soft(await d.編集画面である(), "大会デッキ登録編集画面が表示されるか").toBe(false); });
  };
}
caseTest("IT-F06-16-039", 表示されない("039"));
caseTest("IT-F06-16-040", 表示されない("040"));

caseTest("IT-F06-16-072", async ({ page, step, expected }) => {
  const d = await ログイン(page, "072");
  let status = 0;
  await step(1, async () => { status = await d.開く(大会("072").イベント詳細ID); });
  await expected(async () => {
    expect.soft(status, "応答").toBe(200);
    expect.soft(await d.編集画面である(), "大会デッキ登録編集画面が表示される").toBe(true);
    await expect.soft(d.提出ボタン, "「デッキリストを提出する」ボタン").toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// 既存の大会デッキがあるケース（カード情報の更新・非更新）・マイデッキの一覧・フォーマットの切替
// ---------------------------------------------------------------------------

caseTest("IT-F06-16-001", async ({ page, step, expected }) => {
  const d = await ログイン(page, "001");
  const h = new EventHistoryPage(page);
  const 名 = 大会("001").名;
  await step(1, async () => { await h.開く(); expect(await h.履歴画面である(), "マイイベント・デッキ登録画面が表示される").toBe(true); });
  await step(2, async () => {
    const b = h.デッキのボタン(名).filter({ hasText: /^\s*デッキ編集\s*$/ });
    await expect(b, `「${名}」の「デッキ編集」ボタン`).toHaveCount(1);
    await h.押して遷移する(b);
  });
  await expected(async () => {
    expect.soft(await d.編集画面である(), "大会デッキ登録編集画面へ遷移する").toBe(true);
    expect.soft(await d.選択中のフォーマット(), "選択中のフォーマット").toBe(形式("Standard"));
    expect.soft(await d.値(d.メインボード), "Standardの登録済みメインボード").toBe("1 Old Standard Main");
    expect.soft(await d.値(d.サイドボード), "Standardの登録済みサイドボード").toBe("1 Old Standard Side");
  });
});

caseTest("IT-F06-16-009", async ({ page, step, expected }) => {
  const d = await ログイン(page, "009");
  let std = ["", ""], mod = ["", ""];
  await step(1, async () => { await 編集画面を開く(d, "009"); });
  await step(2, async () => { await フォーマットを選ぶ(d, "Standard"); });
  await step(3, async () => { std = [await d.値(d.メインボード), await d.値(d.サイドボード)]; note(`Standard: メイン「${std[0]}」・サイド「${std[1]}」`); });
  await step(4, async () => { await フォーマットを選ぶ(d, "Modern"); });
  await step(5, async () => { mod = [await d.値(d.メインボード), await d.値(d.サイドボード)]; note(`Modern: メイン「${mod[0]}」・サイド「${mod[1]}」`); });
  await expected(async () => {
    expect.soft(std, "Standardのメインボード・サイドボード").toEqual(["1 Old Standard Main", "1 Old Standard Side"]);
    expect.soft(mod, "Modernのメインボード・サイドボード（切り替わる）").toEqual(["2 Old Modern Main", "1 Old Modern Side"]);
  });
});

caseTest("IT-F06-16-015", async ({ page, step, expected, notes }) => {
  const d = await ログイン(page, "015A");
  let 行: マイデッキの行[] = [];
  await step(1, async () => { await 編集画面を開く(d, "015"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => {
    行 = await d.見えているマイデッキ();
    note(`見えているマイデッキ: ${行.map((r) => `${r.デッキ名}（${r.フォーマット}・${r.プレイヤー}・作成日 ${r.作成日}・更新日 ${r.更新日}）`).join(" / ") || "（なし）"}`);
  });
  await expected(async () => {
    const ids = ["A", "B", "C"].map((x) => notes.get(`〔マイデッキID-F0616-015${x}〕`));
    expect.soft(行.map((r) => r.デッキ名), "本人の3件だけが作成日の降順で表示される").toEqual(["Own New", "Own Modern", "Own Old"]);
    expect.soft(行.map((r) => r.デッキID), "表示されたデッキのID（本人所有の3件。他会員の Other Deck は出ない）").toEqual(ids);
    expect.soft(行.map((r) => r.フォーマット), "フォーマット").toEqual([形式("Standard"), 形式("Modern"), 形式("Standard")]);
    expect.soft(行.map((r) => r.作成日), "作成日（日本時間）").toEqual(["2026/8/3", "2026/8/2", "2026/8/1"]);
    expect.soft(行.map((r) => r.更新日), "最終更新日（日本時間）").toEqual(["2026/8/3", "2026/8/2", "2026/8/1"]);
    // ユーザー名: シード表に値が無い（登録したデッキに保存されるプレイヤー名）。3件とも同じ持ち主の名前で、空でないこと。DBが読めるときは保存されている値と一致すること
    const 名 = 行.map((r) => r.プレイヤー);
    expect.soft(new Set(名).size, "ユーザー名は3件とも同じ（同じ持ち主）").toBe(1);
    expect.soft(名[0] ?? "", "ユーザー名が空でない").not.toBe("");
    if (available) expect.soft(名, "ユーザー名（デッキに保存されているプレイヤー名）").toEqual(ids.map((id) => デッキのプレイヤー名(id) ?? ""));
  });
});

caseTest("IT-F06-16-018", async ({ page, step, expected }) => {
  const d = await ログイン(page, "018");
  let 選: string | null = null, main: string[] = [], side = "", stdMain = "", stdSide = "";
  await step(1, async () => { await 編集画面を開く(d, "018"); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.マイデッキ画面を開く(); });
  await step(3, async () => { await d.マイデッキを選ぶ("Own Modern"); });
  await step(4, async () => { 選 = await d.選択中のフォーマット(); main = await d.行(d.メインボード); side = await d.値(d.サイドボード); note(`Modern: メイン「${main.join(" / ")}」・サイド「${side}」`); });
  await step(5, async () => { await フォーマットを選ぶ(d, "Standard"); stdMain = await d.値(d.メインボード); stdSide = await d.値(d.サイドボード); note(`Standard: メイン「${stdMain}」・サイド「${stdSide}」`); });
  await expected(async () => {
    expect.soft(選, "選択フォーマット").toBe(形式("Modern"));
    expect.soft(main, "Modernのメインボード（Own Modern の内容に上書き）").toEqual([`3 ${札("Alpha Strike")}`]);
    expect.soft(side, "Modernのサイドボード（Own Modern の内容に上書き）").toBe(`2 ${札("Negate")}`);
    expect.soft(stdMain, "Standardのメインボード（登録済みの値のまま）").toBe("1 Old Standard Main");
    expect.soft(stdSide, "Standardのサイドボード（登録済みの値のまま）").toBe("1 Old Standard Side");
  });
});

/** 大会デッキ（日程・選手・フォーマット）の控え: 内容テキストとカード情報（番号つき） */
type 控え = { id: string; メイン: string; サイド: string; カード: string[] };
function 控えを取る(key: string, デッキID: string, フォーマットの呼び名: string, notes: CaseCtx["notes"]): 控え {
  const x = 大会デッキ一覧(詳細(key), 選手(key), notes.get(フォーマットの呼び名)).find((r) => r.デッキID === デッキID);
  if (!x) throw new Error(`大会デッキ ${デッキID} が、日程 ${詳細(key)}・選手 ${選手(key)} のデッキに無い`);
  return { id: デッキID, メイン: x.内容メイン, サイド: x.内容サイド, カード: カード情報の控え(デッキID) };
}
/** カード情報の控えから、番号を除いた「ボード:カード名:枚数」（並べ替え済み） */
const 番号を除く = (a: string[]) => a.map((x) => x.split(":").slice(1).join(":")).sort();
const 標準の呼び名 = "〔フォーマットID-F0616-共有A〕", 現代の呼び名 = "〔フォーマットID-F0616-共有B〕";

caseTest("IT-F06-16-026", async (ctx) => {
  const { step, expected, notes } = ctx;
  const d = await ログイン(ctx.page, "026");
  void ctx.db;
  const 旧A = 控えを取る("026", notes.get("〔大会デッキID-F0616-026A〕"), 標準の呼び名, notes);
  const 旧B = 控えを取る("026", notes.get("〔大会デッキID-F0616-026B〕"), 現代の呼び名, notes);
  expect(旧A.カード.length, "シードが足した Standard の旧カード情報の件数").toBeGreaterThan(0);
  let 全: ReturnType<typeof 大会デッキ一覧> = [], 新A: 控え | null = null, 新B: 控え | null = null;
  await step(1, async () => { await 編集画面を開く(d, "026"); });
  await step(2, async () => { await フォーマットを選ぶ(d, "Standard"); });
  await step(3, async () => { await d.メインボード.fill(`4 ${札("Island")}`); await d.サイドボード.fill(`2 ${札("Negate")}`); });
  await step(4, async () => { const r = await d.提出する(); if (!r.sent) note("「デッキリストを提出する」を押しても送信されなかった"); note(`提出のあとの画面: ${d.path}`); });
  await step(5, async () => {
    全 = 大会デッキ一覧(詳細("026"), 選手("026"));
    新A = 控えを取る("026", 旧A.id, 標準の呼び名, notes);
    新B = 控えを取る("026", 旧B.id, 現代の呼び名, notes);
  });
  await expected(async () => {
    expect.soft(全.map((x) => x.デッキID).sort(), "同じイベント・選手情報のデッキ（Standard と Modern の2件のまま。新しいデッキは増えない）").toEqual([旧A.id, 旧B.id].sort());
    expect.soft(新A?.メイン ?? null, "Standardの内容テキスト（メイン）が更新される").toBe(`4 ${札("Island")}`);
    expect.soft(新A?.サイド ?? null, "Standardの内容テキスト（サイド）が更新される").toBe(`2 ${札("Negate")}`);
    expect.soft(番号を除く(新A?.カード ?? []), "Standardのカード情報（IslandとNegateが再登録される）").toEqual([`1:${札("Island")}:4`, `2:${札("Negate")}:2`].sort());
    expect.soft((新A?.カード ?? []).filter((c) => 旧A.カード.includes(c)), "Standardの旧カード情報（削除される）").toEqual([]);
    expect.soft(新B, "Modernのデッキ（内容テキスト・カード情報とも更新されない）").toEqual(旧B);
  });
});

caseTest("IT-F06-16-027", async (ctx) => {
  const { step, expected, notes } = ctx;
  const d = await ログイン(ctx.page, "027");
  void ctx.db;
  const 旧A = 控えを取る("027", notes.get("〔大会デッキID-F0616-027〕"), 標準の呼び名, notes);
  expect(大会デッキ一覧(詳細("027"), 選手("027"), notes.get(現代の呼び名)).length, "事前: このイベント・選手の Modern の大会デッキ").toBe(0);
  let 全: ReturnType<typeof 大会デッキ一覧> = [], 新A: 控え | null = null, modern: ReturnType<typeof 大会デッキ一覧> = [], mc: string[] = [];
  await step(1, async () => { await 編集画面を開く(d, "027"); });
  await step(2, async () => { await フォーマットを選ぶ(d, "Modern"); });
  await step(3, async () => { await d.メインボード.fill(`3 ${札("Alpha Strike")}`); });
  await step(4, async () => { const r = await d.提出する(); if (!r.sent) note("「デッキリストを提出する」を押しても送信されなかった"); note(`提出のあとの画面: ${d.path}`); });
  await step(5, async () => {
    全 = 大会デッキ一覧(詳細("027"), 選手("027"));
    新A = 控えを取る("027", 旧A.id, 標準の呼び名, notes);
    modern = 大会デッキ一覧(詳細("027"), 選手("027"), notes.get(現代の呼び名));
    mc = modern[0] ? カード情報の控え(modern[0].デッキID) : [];
  });
  await expected(async () => {
    expect.soft(全.length, "同じイベント・選手情報のデッキの件数（フォーマット別に2件）").toBe(2);
    expect.soft(新A, "Standardの既存デッキ（そのまま残る）").toEqual(旧A);
    expect.soft(modern.length, "Modernのデッキの件数（新規登録）").toBe(1);
    expect.soft(modern[0]?.デッキID ?? null, "Modernのデッキは Standard とは別のデッキ").not.toBe(旧A.id);
    expect.soft(modern[0]?.内容メイン ?? null, "Modernの内容テキスト（メイン）").toBe(`3 ${札("Alpha Strike")}`);
    expect.soft(番号を除く(mc), "Modernのカード情報").toEqual([`1:${札("Alpha Strike")}:3`]);
  });
});

/** 入力の差し戻し: 送信後も入力画面に留まり、入力した値が保持される */
function 差し戻される(key: string, メイン: string, サイド: string): (ctx: CaseCtx) => Promise<void> {
  return async ({ page, step, expected }) => {
    const d = await ログイン(page, key);
    await step(1, async () => { await 編集画面を開く(d, key); await フォーマットを選ぶ(d, "Standard"); });
    await step(2, async () => { await d.メインボード.fill(メイン); });
    await step(3, async () => { await d.サイドボード.fill(サイド); });
    await step(4, async () => { const r = await d.提出する(); note(`提出のあとの画面: ${d.path}${r.sent ? "" : "（送信されなかった）"}`); });
    await expected(async () => {
      expect.soft(d.完了画面のデッキID(), "デッキ登録完了画面へ移っていない（デッキID）").toBeNull();
      expect.soft((await d.入力フォーム.count()) > 0 && (await d.提出ボタン.count()) > 0, "大会デッキ登録編集画面に留まる（入力フォームと提出ボタンがある）").toBe(true);
      expect.soft(await d.値(d.メインボード), "メインボードの入力が保持される").toBe(メイン);
      expect.soft(await d.値(d.サイドボード), "サイドボードの入力が保持される").toBe(サイド);
    });
  };
}
caseTest("IT-F06-16-030", 差し戻される("030", `４ ${札("Island")}`, `1 ${札("Negate")}`));
caseTest("IT-F06-16-032", 差し戻される("032", `4 ${札("Island")}`, `1　${札("Negate")}`));

/** 提出しても既存のデッキが更新されないこと（開発者ツールでの書き換え）。手順は 1 開く＋Standard／2 入力／3 書き換え／4 提出／5 DB確認 */
function 更新されない(key: string, 書き換え: (d: DeckEntryEditPage) => Promise<void>): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    const { step, expected, notes } = ctx;
    const d = await ログイン(ctx.page, key);
    void ctx.db;
    const 旧 = 控えを取る(key, notes.get(`〔大会デッキID-F0616-${key}〕`), 標準の呼び名, notes);
    expect(旧.カード.length, "シードが足した旧カード情報の件数").toBeGreaterThan(0);
    let 新: 控え | null = null, 件数 = 0;
    await step(1, async () => { await 編集画面を開く(d, key); await フォーマットを選ぶ(d, "Standard"); });
    await step(2, async () => { await d.メインボード.fill(`4 ${札("Island")}`); });
    await step(3, async () => { await 書き換え(d); });
    await step(4, async () => { const r = await d.提出する(); note(`提出のあとの画面: ${d.path}${r.sent ? "" : "（送信されなかった）"}`); });
    await step(5, async () => {
      件数 = 大会デッキ一覧(詳細(key), 選手(key), notes.get(標準の呼び名)).length;
      新 = 控えを取る(key, 旧.id, 標準の呼び名, notes);
    });
    await expected(async () => {
      expect.soft(件数, "Standardのデッキの件数").toBe(1);
      expect.soft(新?.メイン ?? null, "Standardの内容テキスト（メイン）が保存前の値のまま").toBe(旧.メイン);
      expect.soft(新?.サイド ?? null, "Standardの内容テキスト（サイド）が保存前の値のまま").toBe(旧.サイド);
      expect.soft(新?.カード ?? null, "Standardのカード情報（番号・枚数とも保存前のまま）").toEqual(旧.カード);
    });
  };
}
caseTest("IT-F06-16-034", 更新されない("034", async (d) => { const n = await d.トークンを削除する(); note(`なりすまし対策トークンの入力要素を ${n} 個取り除いた`); expect(n, "取り除いた入力要素の数").toBeGreaterThan(0); }));
caseTest("IT-F06-16-035", 更新されない("035", async (d) => { await d.トークンを書き換える("invalid-token"); }));

caseTest("IT-F06-16-050", async ({ page, step, expected }) => {
  const d = await ログイン(page, "050");
  await step(1, async () => { await 編集画面を開く(d, "050"); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.メインボード.fill(`4 ${札("Island")}`); });
  await step(3, async () => { await d.押して遷移する(d.キャンセル); });
  await expected(async () => { expect.soft(d.path, "遷移した画面（マイイベント・デッキ登録のイベント一覧）").toMatch(/\/mypage\/event_history$/); });
});

caseTest("IT-F06-16-051", async (ctx) => {
  const { step, expected, notes } = ctx;
  const d = await ログイン(ctx.page, "051");
  void ctx.db;
  const 旧 = 控えを取る("051", notes.get("〔大会デッキID-F0616-051〕"), 標準の呼び名, notes);
  expect(旧.カード.length, "シードが足した旧カード情報の件数").toBeGreaterThan(0);
  let 新: 控え | null = null, 件数 = 0;
  await step(1, async () => { await 編集画面を開く(d, "051"); await フォーマットを選ぶ(d, "Standard"); });
  await step(2, async () => { await d.メインボード.fill(`4 ${札("Island")}`); });
  await step(3, async () => { await d.押して遷移する(d.キャンセル); note(`キャンセルのあとの画面: ${d.path}`); });
  await step(4, async () => {
    件数 = 大会デッキ一覧(詳細("051"), 選手("051"), notes.get(標準の呼び名)).length;
    新 = 控えを取る("051", 旧.id, 標準の呼び名, notes);
  });
  await expected(async () => {
    expect.soft(件数, "Standardのデッキの件数").toBe(1);
    expect.soft(新?.メイン ?? null, "Standardの内容テキスト（メイン）が保存前の値のまま").toBe(旧.メイン);
    expect.soft(新?.サイド ?? null, "Standardの内容テキスト（サイド）が保存前の値のまま").toBe(旧.サイド);
    expect.soft(新?.カード ?? null, "Standardのカード情報が保存前のまま").toEqual(旧.カード);
  });
});

caseTest("IT-F06-16-037", 表示されない("037"));

// ---- メールが送れない状態（開発環境にはメールの受け口が無い） ----

caseTest("IT-F06-16-048", async (ctx) => {
  await 提出の手順(ctx, "048", { メイン: `4 ${札("Island")}` });
  let decks: ReturnType<typeof 大会デッキ一覧> = [];
  await ctx.step(5, async () => { void ctx.db; decks = 大会デッキ一覧(詳細("048"), 選手("048"), ctx.notes.get(標準の呼び名)); });
  await ctx.expected(async () => {
    expect.soft(decks.length, "メールを送信できない状態でも登録されたStandardのデッキの件数").toBe(1);
  });
});

caseTest("IT-F06-16-049", async (ctx) => {
  const d = await 提出の手順(ctx, "049", { メイン: `4 ${札("Island")}` });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（デッキ登録完了画面）").toMatch(/^\/ja\/deckentry\/\d+\/check$/);
    expect.soft(await 完了画面の見出し(ctx.page), "画面の見出し").toBe("デッキ登録完了");
  });
});

// ---- 組合せ: 既存の大会デッキの更新 ----

function 既存デッキを更新する(key: string, メイン: string, サイド: string): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    const { notes } = ctx;
    void ctx.db;
    const id = notes.get(`〔大会デッキID-F0616-${key}〕`);
    const 旧 = 控えを取る(key, id, 標準の呼び名, notes);
    expect(旧.カード.length, "シードが足した旧カード情報の件数").toBeGreaterThan(0);
    await 提出の手順(ctx, key, { メイン, サイド });
    let decks: ReturnType<typeof 大会デッキ一覧> = [], cards: string[] = [];
    await ctx.step(6, async () => { decks = 大会デッキ一覧(詳細(key), 選手(key), notes.get(標準の呼び名)); cards = カード情報の控え(id); });
    await ctx.expected(async () => {
      expect.soft(decks.map((x) => x.デッキID), "同じイベント・選手情報・Standardの既存デッキが1件のまま").toEqual([id]);
      expect.soft(decks[0]?.内容メイン ?? null, "内容テキスト（メイン）が更新される").toBe(メイン);
      expect.soft(番号を除く(cards), "デッキを構成するカード情報（IslandとNegateだけ）").toEqual([`1:${札("Island")}:4`, `2:${札("Negate")}:2`].sort());
      expect.soft(cards.filter((c) => 旧.カード.includes(c)), "旧カード情報（削除される）").toEqual([]);
    });
  };
}
const 不明あり = `4 ${札("Island")}\n2 Unknown Card`;
caseTest("IT-F06-16-065", 既存デッキを更新する("065", 不明あり, `2 ${札("Negate")}`));
caseTest("IT-F06-16-066", 既存デッキを更新する("066", 不明あり, `2 ${札("Negate")}`));
caseTest("IT-F06-16-067", 既存デッキを更新する("067", `4 ${札("Island")}`, `2 ${札("Negate")}`));
caseTest("IT-F06-16-068", 既存デッキを更新する("068", 不明あり, `2 ${札("Negate")}`));
caseTest("IT-F06-16-071", 既存デッキを更新する("071", `4 ${札("Island")}`, `2 ${札("Negate")}`));
