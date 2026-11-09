/**
 * F06-16 大会デッキ登録編集（フロント・マイページ）。正本: cases/F06-16_test_cases.tsv
 * 振り分けと解釈は review/F06-16_progress_2026-11-09.md。
 *
 * - フォーマット名（Standard など）とカード名（Island など）は、シードが実行の印を付けて作る（seeds/f06-16.ts）。
 *   手順・期待結果の同じ名前は、印つきの名前として入力し・確かめる（形式()・札()）。大会名も印つき（大会名()）。
 * - 実装しないケース: 大会デッキのカード情報・マイデッキの作成日・選手情報の削除をDBへ直接設定するシードを使うもの
 *   （001・009・015・018・026・027・030・032・034・035・037・050・051・065〜068・071）、試験環境のメール受信サービスを止めるもの（048・049）、
 *   共有のレイアウトのブロック配置を変えるもの（054）、連携試験（063）。
 */
import { test, Page } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { 大会デッキ一覧, デッキのカード一覧 } from "../../db/f06_16";
import { DeckEntryEditPage, 完了画面の見出し } from "../../pages/front/f06_16_deck_entry";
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
