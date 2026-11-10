/**
 * M15-05 デッキ編集（管理画面）。ケースの正本: integration_test/casegen/cases/M15-05_test_cases.tsv
 *
 * - デッキ名は、検索語に使える前半に実行の印を付けて作っている（seeds/m15-05.ts の 名()）。文字数を確かめるケースは正本の値のまま。
 * - 画面の表示名は正本と少し違うものがある（アプリの翻訳ファイルで確かめた）: 「複製 >」→「複製」、「自動設定(タグ)」→「自動設定」、
 *   代表カードの検索を開くボタン「代表カード検索」→「代表カード選択」（開く画面の題名が「代表カード検索」）、
 *   代表カード検索・イベント検索の画面の「検索する」→「検索」、アーキタイプ管理の「検索する >」→「検索する」。違いは手順の注記に残す。
 */
import { test, Page, Browser } from "@playwright/test";
import { expect, caseTest, CaseBody } from "../../lib/case";
import { adminUrl, loginAdmin, withAdminSession, Account } from "../../lib/session";
import { chooseByLabel } from "../../pages/admin/common";
import { デッキ一覧 } from "../../pages/admin/m15_deck";
import {
  デッキ編集画面, デッキ名で検索する, デッキ情報を開く, デッキ情報のリンク, 新規登録画面を開く, 日時の表記, アーキタイプを検索する,
} from "../../pages/admin/m15_05_deck_edit";
import { デッキカード } from "../../db/m15_05_deck";
import { デッキリスト詳細を開く, 情報欄, 一覧を読む, 採用枚数ランキングを開く } from "../../pages/front/m15_05_deck_show";
import { DeckTopPage, DeckSearchModal } from "../../pages/front/f09_01_deck_top";
import { MetagamePage } from "../../pages/front/f09_03_metagame";
import { UsageRankingPage } from "../../pages/front/f09_04_usage_ranking";
import { OthersListPage } from "../../pages/front/f09_05_others";
import {
  M1505_ADMIN, M1505_U, M1505_RJ, RJ名, M1505_QM, QM名, 名, カード画像, 標準, 単一, 上限, 下限, 統率なし, 型甲, 型乙, 型丙, タグ一, タグ二, ALPHA, BETA,
  代えた店舗, 五日前の10時,
} from "../../seeds/m15-05";
import { rc } from "../../lib/run_marker";

async function login(page: Page, a: Account = M1505_ADMIN): Promise<void> {
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, a);
}
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const パス = (page: Page) => new URL(page.url()).pathname;
const 一覧のパス = new URL(adminUrl("/deck")).pathname;
const 行 = (t: string) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const 規格外の警告 = "現行フォーマットに則さない形で登録されています。";
/** 先頭の文字に、指定の文字を続けて合計 n 文字にする */
const 埋める = (先頭: string, 字: string, n: number) => 先頭 + 字.repeat(n - 先頭.length);

/** 一覧を開いてデッキ名で検索し（手順の前半）、検索結果のデッキ情報を開く（手順の後半） */
async function 検索して開く(page: Page, step: (n: number, b: () => Promise<void>) => Promise<void>, 正本名: string, n1 = 1, n2 = 2): Promise<デッキ編集画面> {
  let e!: デッキ編集画面;
  await step(n1, async () => { await デッキ名で検索する(page, 名(正本名)); });
  await step(n2, async () => { e = await デッキ情報を開く(page, 名(正本名)); });
  return e;
}

/** 一覧を開いて「新規登録」を押す（手順1・2） */
async function 新規を開く(page: Page, step: (n: number, b: () => Promise<void>) => Promise<void>): Promise<デッキ編集画面> {
  let l!: デッキ一覧;
  let e!: デッキ編集画面;
  await step(1, async () => { l = new デッキ一覧(page); await l.開く(); });
  await step(2, async () => { e = await 新規登録画面を開く(page, l); });
  return e;
}

/** 代表カードが、そのカードの画像（名前の欄と画像の参照先）であることを確かめる */
async function 代表カードを確かめる(e: デッキ編集画面, カード: string, 違うカード?: string): Promise<void> {
  const r = await e.代表カード();
  expect.soft(r.名前, `代表カードの名前の欄（${カード}）`).toContain(カード);
  const url = カード画像.get(カード);
  if (url) expect.soft(r.画像, `代表カードの画像の参照先（${カード}の画像）`).toContain(url.replace(/^\//, ""));
  else expect.soft(r.画像, `代表カードの画像が表示されている`).not.toBe("");
  if (違うカード) {
    expect.soft(r.名前.includes(違うカード), `代表カードの名前の欄に ${違うカード} が出ている`).toBe(false);
    const other = カード画像.get(違うカード);
    if (other && other !== url) expect.soft(r.画像.includes(other.replace(/^\//, "")), `代表カードの画像が ${違うカード} の画像になっている`).toBe(false);
  }
}

/** 検索結果の件数（「検索結果：N件が該当しました」。0件の表示なら0） */
async function 件数(page: Page): Promise<number> { return new デッキ一覧(page).件数(); }

// ---------------------------------------------------------------- 画面の表示（新規登録画面）

caseTest("IT-M15-05-001", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  let names: string[] = [];
  await step(3, async () => { names = await e.操作ボタンの名前(); });
  await expected(async () => {
    await expect(e.新規登録ボタン, "「新規登録」ボタン").toBeVisible();
    expect.soft(names, "画面右の操作ボタン").toContain("新規登録");
  });
});

caseTest("IT-M15-05-002", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const 欄: Record<string, string> = {};
  await step(3, async () => {
    for (const [k, l] of [["統率", e.統率], ["メインボード", e.メイン], ["サイドボード", e.サイド]] as const) 欄[k] = await l.evaluate((x) => x.tagName.toLowerCase());
  });
  await expected(async () => {
    const card = page.locator(".card", { has: page.locator(".card-header", { hasText: "カード情報" }) });
    const labels = (await card.locator("label").allInnerTexts()).map((t) => t.replace(/\(.*\)/, "").trim());
    expect.soft(labels, "カード情報の欄の見出し").toEqual(["統率", "メインボード", "サイドボード"]);
    for (const k of ["統率", "メインボード", "サイドボード"]) expect.soft(欄[k], `「${k}」の欄の種類（複数行のテキスト入力欄）`).toBe("textarea");
    expect.soft(await card.locator("textarea:visible").count(), "カード情報のテキスト入力欄の数").toBe(3);
    expect.soft(await card.locator("input:visible, select:visible").count(), "カード情報のテキスト入力欄以外の入力欄の数").toBe(0);
  });
});

caseTest("IT-M15-05-003", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  let names: string[] = [];
  await step(3, async () => { names = await e.操作ボタンの名前(); note(`画面右の操作ボタン: ${names.join("・")}`); });
  await expected(async () => {
    await expect.soft(e.更新ボタン, "「更新」ボタン").toHaveCount(0);
    await expect.soft(e.削除ボタン, "「削除」ボタン").toHaveCount(0);
    await expect.soft(e.複製ボタン, "「複製 >」ボタン（画面の表示名は「複製」）").toHaveCount(0);
    expect.soft(names.filter((n) => ["更新", "削除", "複製", "複製 >"].includes(n)), "表示されている「更新」「削除」「複製」").toEqual([]);
  });
});

caseTest("IT-M15-05-004", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const v: Record<string, string> = {};
  await step(3, async () => {
    for (const [k, l] of [["デッキ名", e.デッキ名], ["プレイヤー名", e.プレイヤー名], ["イベント名(日)", e.イベント名日], ["イベント名(英)", e.イベント名英],
      ["イベント開催日", e.開催日], ["順位", e.順位], ["成績", e.成績], ["引用元URL", e.引用元URL], ["イベント参加人数", e.参加人数],
      ["統率", e.統率], ["メインボード", e.メイン], ["サイドボード", e.サイド]] as const) v[k] = await l.inputValue();
  });
  await expected(async () => {
    expect.soft(パス(page), "デッキ新規登録画面").toBe(new URL(adminUrl("/deck/new")).pathname);
    for (const [k, x] of Object.entries(v)) expect.soft(x, `「${k}」の値（空）`).toBe("");
  });
});

caseTest("IT-M15-05-014", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  let 種別: string[] = [], 公開: string[] = [];
  await step(3, async () => { 種別 = await e.選択肢(e.デッキ種別); 公開 = await e.選択肢(e.公開状態); });
  await expected(async () => {
    expect.soft(種別, "デッキ種別の選択肢").toEqual(["event", "user"]);
    expect.soft(公開, "公開状態の選択肢").toEqual(["公開", "非公開", "限定公開"]);
  });
});

caseTest("IT-M15-05-019", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { note("画面のボタンの表示名は「代表カード選択」（開く画面の題名が「代表カード検索」）"); await e.代表カード選択ボタン.click(); });
  await expected(async () => {
    await expect(e.代表カード検索画面, "代表カード検索のポップアップ").toBeVisible();
    await expect.soft(e.代表カード検索画面.locator(".modal-title"), "ポップアップの題名").toHaveText("代表カード検索");
  });
});

caseTest("IT-M15-05-020", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.プレイヤー検索ボタン.click(); });
  await expected(async () => {
    await expect(e.プレイヤー検索画面, "プレイヤー検索のポップアップ").toBeVisible();
    await expect.soft(e.プレイヤー検索画面.locator(".modal-title"), "ポップアップの題名").toHaveText("プレイヤー検索");
  });
});

caseTest("IT-M15-05-021", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); });
  await expected(async () => {
    await expect(e.イベント検索画面, "イベント検索のポップアップ").toBeVisible();
    await expect.soft(e.イベント検索画面.locator(".modal-title"), "ポップアップの題名").toHaveText("イベント検索");
  });
});

// ---------------------------------------------------------------- 画面の表示（編集画面）

caseTest("IT-M15-05-005", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-005-デッキ");
  await step(3, async () => { note(`画面右の操作ボタン: ${(await e.操作ボタンの名前()).join("・")}（正本の「複製 >」は画面では「複製」）`); });
  await expected(async () => {
    await expect.soft(e.更新ボタン, "「更新」ボタン").toBeVisible();
    await expect.soft(e.削除ボタン, "「削除」ボタン").toBeVisible();
    await expect.soft(e.複製ボタン, "「複製 >」ボタン（画面の表示名は「複製」）").toBeVisible();
  });
});

caseTest("IT-M15-05-006", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-006-デッキ");
  let names: string[] = [];
  await step(3, async () => { names = await e.操作ボタンの名前(); });
  await expected(async () => {
    await expect.soft(e.新規登録ボタン, "「新規登録」ボタン").toHaveCount(0);
    expect.soft(names.includes("新規登録"), "画面右の操作ボタンに「新規登録」がある").toBe(false);
  });
});

caseTest("IT-M15-05-007", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-007-デッキ");
  let 全体 = "";
  await step(3, async () => { 全体 = (await page.locator(".c-contentsArea__cols").innerText()).replace(/\s+/g, " "); });
  await expected(async () => {
    expect.soft(全体.includes("DCIナンバー"), "「DCIナンバー」の項目が表示されている").toBe(false);
    const ボタン = async (re: RegExp) => page.locator("button:visible, a.btn:visible, input[type=button]:visible").filter({ hasText: re }).count();
    expect.soft(await ボタン(/^\s*枚\s*$/), "「枚(カード情報)」ボタンの数").toBe(0);
    expect.soft(await ボタン(/全角スペースを変換/), "「全角スペースを変換」ボタンの数").toBe(0);
    expect.soft(await ボタン(/^\s*1\s*,\s*2\s*,\s*3\s*,\s*4\s*$/), "「1, 2, 3, 4」ボタンの数").toBe(0);
    expect.soft(await ボタン(/^\s*(統率|メインボード|サイドボード)\s*$/), "「統率」「メインボード」「サイドボード」と書かれたボタンの数").toBe(0);
    const card = page.locator(".card", { has: page.locator(".card-header", { hasText: "カード情報" }) });
    expect.soft(await card.locator("input:visible, select:visible").count(), "カード情報の、カード名・枚数などの入力欄の数").toBe(0);
    expect.soft(await card.locator("textarea:visible").count(), "カード情報のテキスト入力欄（統率・メインボード・サイドボード）の数").toBe(3);
    for (const l of [e.統率, e.メイン, e.サイド]) expect.soft(await l.evaluate((x) => x.tagName.toLowerCase()), "ボードの欄の種類（テキスト入力欄）").toBe("textarea");
  });
});

caseTest("IT-M15-05-008", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-008-デッキ");
  const v: Record<string, string> = {};
  await step(3, async () => {
    v.デッキ名 = await e.デッキ名.inputValue();
    v.デッキリスト非公開 = (await e.デッキリスト非公開.isChecked()) ? "チェックあり" : "チェックなし";
    v.デッキ種別 = (await e.選択中(e.デッキ種別)).join("、");
    v.フォーマット = (await e.選択中(e.フォーマット)).join("、");
    v.アーキタイプ = (await e.選択中(e.アーキタイプ)).join("、");
    v.タグ = (await e.選択中(e.タグ)).join("、");
    v.公開状態 = (await e.選択中(e.公開状態)).join("、");
    v.プレイヤー名 = await e.プレイヤー名.inputValue();
    v.イベント名日 = await e.イベント名日.inputValue();
    v.イベント名英 = await e.イベント名英.inputValue();
    v.開催日 = 日時の表記(await e.開催日.inputValue());
    v.順位 = await e.順位.inputValue();
    v.成績 = await e.成績.inputValue();
    v.引用元URL = await e.引用元URL.inputValue();
    v.参加人数 = await e.参加人数.inputValue();
  });
  await expected(async () => {
    const want: Record<string, string> = {
      デッキ名: 名("M1505-008-デッキ"), デッキリスト非公開: "チェックあり", デッキ種別: "event", フォーマット: 標準, アーキタイプ: 型甲, タグ: タグ一, 公開状態: "公開",
      プレイヤー名: "M1505-008-プレイヤー", イベント名日: "M1505-008-大会", イベント名英: "M1505-008-Event", 開催日: "2026/05/10 13:30", 順位: "3",
      成績: "M1505-008-成績", 引用元URL: "https://example.com/M1505-008", 参加人数: "64",
    };
    for (const k of Object.keys(want)) expect.soft(v[k], `「${k}」の値`).toBe(want[k]);
    await 代表カードを確かめる(e, ALPHA);
  });
});

caseTest("IT-M15-05-009", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-009-デッキ");
  let m: string[] = [], s: string[] = [], c: string[] = [];
  await step(3, async () => { m = 行(await e.メイン.inputValue()); s = 行(await e.サイド.inputValue()); c = 行(await e.統率.inputValue()); });
  await expected(async () => {
    expect.soft(m, "メインボードの行").toEqual([`4 ${ALPHA}`, `2 ${BETA}`]);
    expect.soft(s, "サイドボードの行").toEqual([`3 ${BETA}`]);
    expect.soft(c, "統率の行").toEqual([`1 ${ALPHA}`]);
  });
});

caseTest("IT-M15-05-011", async ({ page, step, expected, notes }) => {
  await login(page);
  await 検索して開く(page, step, "M1505-011-元");
  let status = 0;
  await step(3, async () => {
    const url = page.url().replace(/\/deck\/\d+\/edit/, `/deck/${notes.get("〔デッキID-M1505-011A〕")}/edit`);
    const res = await page.goto(url);
    status = res?.status() ?? 0;
  });
  await expected(async () => {
    expect(status, "書き換えたアドレスを開いた応答（HTTPステータス）").toBe(404);
    await expect.soft(page.locator("#admin_deck"), "デッキ編集画面の入力欄").toHaveCount(0);
  });
});

caseTest("IT-M15-05-012", async ({ page, step, expected }) => {
  await login(page);
  let e!: デッキ編集画面;
  await step(1, async () => { await デッキ名で検索する(page, 名("M1505-012")); });
  await step(2, async () => { e = await デッキ情報を開く(page, 名("M1505-012-乙")); });
  await expected(async () => {
    expect.soft(パス(page), "デッキ編集画面のアドレス").toMatch(/\/deck\/\d+\/edit$/);
    await expect(e.デッキ名, "デッキ名").toHaveValue(名("M1505-012-乙"));
  });
});

caseTest("IT-M15-05-013", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-013-デッキ");
  await step(3, async () => { await Promise.all([page.waitForNavigation({ waitUntil: "load" }), e.戻るボタン.click()]); });
  await expected(async () => {
    expect.soft(パス(page), "戻った画面（デッキ一覧）").toMatch(/\/deck(\/search\/\d+)?$/);
    await expect(page.getByText(/検索結果：\d+件が該当しました/).first(), "デッキ一覧の検索結果").toBeVisible();
    await expect.soft(デッキ情報のリンク(page, 名("M1505-013-デッキ")), "検索結果の「M1505-013-デッキ」").toHaveCount(1);
  });
});

caseTest("IT-M15-05-022", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-022-デッキ");
  await step(3, async () => { note("正本の「複製 >」は画面では「複製」"); await e.複製の画面を開く(); });
  await expected(async () => {
    await expect(e.複製画面, "デッキ情報複製のポップアップ").toBeVisible();
    await expect.soft(e.複製画面.locator(".modal-title"), "ポップアップの題名").toHaveText("デッキ情報複製");
    await expect.soft(e.複製回数, "「指定回数」の入力欄").toBeVisible();
    await expect.soft(e.複製保存ボタン, "「複製保存」").toBeVisible();
    await expect.soft(e.複製新規ボタン, "「複製新規」").toBeVisible();
  });
});

caseTest("IT-M15-05-118", async ({ page, step, expected }) => {
  await login(page);
  await 検索して開く(page, step, "M1505-118-デッキ");
  let 全体 = "";
  await step(3, async () => { 全体 = (await page.locator(".c-contentsArea__cols").innerText()).replace(/\s+/g, " "); });
  await expected(async () => {
    expect.soft(全体.includes("旧デッキID"), "「旧デッキID」の見出しが表示されている").toBe(false);
    expect.soft(await page.locator('[name*="oldDeck"], [name*="old_deck"], [id*="old_deck"], [id*="oldDeck"]').count(), "旧デッキIDの入力欄の数").toBe(0);
  });
});

// ---------------------------------------------------------------- 代表カード・タグ・候補

caseTest("IT-M15-05-015", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  let 甲の時 = { 名前: "", 画像: "" }, 乙の時 = { 名前: "", 画像: "" };
  await step(3, async () => { await e.フォーマットを選ぶ(標準); });
  await step(4, async () => {
    await e.アーキタイプを選ぶ(型甲);
    await expect(e.代表カード画像, "アーキタイプを選ぶと代表カードが表示される").toBeVisible();
    甲の時 = await e.代表カード();
  });
  await step(5, async () => {
    await e.アーキタイプを選ぶ(型乙);
    await page.waitForTimeout(2000); // アーキタイプの代表カードを読みに行く要求が返るのを待つ（変わらないことも結果）
    乙の時 = await e.代表カード();
  });
  await expected(async () => {
    expect.soft(甲の時.名前, `「${型甲}」を選んだ時点の代表カードの名前の欄`).toContain(ALPHA);
    if (カード画像.get(ALPHA)) expect.soft(甲の時.画像, `「${型甲}」を選んだ時点の代表カードの画像（${ALPHA}の画像）`).toContain(カード画像.get(ALPHA)!.replace(/^\//, ""));
    expect.soft(乙の時.名前, `「${型乙}」に変えた時点の代表カードの名前の欄`).toContain(BETA);
    if (カード画像.get(BETA)) expect.soft(乙の時.画像, `「${型乙}」に変えた時点の代表カードの画像（${BETA}の画像）`).toContain(カード画像.get(BETA)!.replace(/^\//, ""));
  });
});

caseTest("IT-M15-05-016", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.フォーマットを選ぶ(標準); });
  await step(4, async () => { await e.アーキタイプを選ぶ(型甲); });
  await step(5, async () => {
    note("画面のボタンの表示名は「自動設定」");
    await e.自動設定ボタン.click();
    await expect.poll(async () => (await e.選択中(e.タグ)).length, "自動設定のあとのタグの数").toBeGreaterThan(0);
  });
  await expected(async () => {
    expect((await e.選択中(e.タグ)).sort(), "「タグ」に入った値").toEqual([タグ一, タグ二].sort());
  });
});

caseTest("IT-M15-05-018", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.フォーマットを選ぶ(標準); });
  await step(4, async () => { await e.アーキタイプを選ぶ(型乙); });
  let 文 = "";
  await step(5, async () => {
    page.once("dialog", (d) => { 文 = d.message(); void d.accept(); });
    await e.自動設定ボタン.click();
    await expect.poll(() => 文, "ダイアログが出る").not.toBe("");
  });
  await expected(async () => {
    expect.soft(文, "ダイアログの文").toBe("選択されたアーキタイプにデッキタグが設定されていません。");
    expect.soft(パス(page), "とどまっている画面（デッキ新規登録画面）").toBe(new URL(adminUrl("/deck/new")).pathname);
  });
});

caseTest("IT-M15-05-120", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  let 候補: string[] = [];
  await step(3, async () => {
    const box = e.フォーマット.locator("xpath=following-sibling::span[contains(@class,'select2-container')][1]");
    await box.locator(".select2-selection").click();
    await page.locator(".select2-container--open .select2-search__field").last().fill(標準);
    await expect(page.locator(".select2-container--open .select2-results__option").first(), "候補").toBeVisible();
    候補 = (await page.locator(".select2-container--open .select2-results__option").allInnerTexts()).map((t) => t.trim());
  });
  await step(4, async () => { await page.locator(".select2-container--open .select2-results__option").filter({ hasText: new RegExp(`^\\s*${標準}\\s*$`) }).first().click(); });
  await expected(async () => {
    expect.soft(候補, "入力に対する候補").toContain(標準);
    expect((await e.選択中(e.フォーマット)).join("、"), "「フォーマット」の値").toBe(標準);
  });
});

caseTest("IT-M15-05-121", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.フォーマットを選ぶ(標準); });
  let 候補: string[] = [];
  await step(4, async () => {
    const box = e.アーキタイプ.locator("xpath=following-sibling::span[contains(@class,'select2-container')][1]");
    await box.locator(".select2-selection").click();
    await page.locator(".select2-container--open .select2-search__field").last().fill(型甲);
    await expect(page.locator(".select2-container--open .select2-results__option").first(), "候補").toBeVisible();
    候補 = (await page.locator(".select2-container--open .select2-results__option").allInnerTexts()).map((t) => t.trim());
  });
  await step(5, async () => { await page.locator(".select2-container--open .select2-results__option").filter({ hasText: new RegExp(`^\\s*${型甲}\\s*$`) }).first().click(); });
  await expected(async () => {
    expect.soft(候補, "入力に対する候補").toContain(型甲);
    expect((await e.選択中(e.アーキタイプ)).join("、"), "「アーキタイプ」の値").toBe(型甲);
  });
});

caseTest("IT-M15-05-122", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.フォーマットを選ぶ(標準); });
  await step(4, async () => { await e.アーキタイプを選ぶ(型甲); });
  let 候補: string[] = [];
  await step(5, async () => {
    const box = e.タグ.locator("xpath=following-sibling::span[contains(@class,'select2-container')][1]");
    await box.locator(".select2-selection").click();
    await box.locator(".select2-search__field").fill(タグ一);
    await expect(page.locator(".select2-container--open .select2-results__option").first(), "候補").toBeVisible();
    候補 = (await page.locator(".select2-container--open .select2-results__option").allInnerTexts()).map((t) => t.trim());
  });
  await step(6, async () => { await page.locator(".select2-container--open .select2-results__option").filter({ hasText: new RegExp(`^\\s*${タグ一}\\s*$`) }).first().click(); });
  await expected(async () => {
    expect.soft(候補, "入力に対する候補").toContain(タグ一);
    expect(await e.選択中(e.タグ), "「タグ」の値").toEqual([タグ一]);
  });
});

caseTest("IT-M15-05-144", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-144-デッキ");
  await step(3, async () => { note("「代表カード検索」は画面では「代表カード選択」。検索の画面のボタンは「検索」"); await e.代表カードを選ぶ(BETA); });
  await step(4, async () => { await e.送信する(e.更新ボタン); });
  await step(5, async () => { await e.読み込みを待つ(); });
  await expected(async () => {
    expect.soft(パス(page), "更新後の画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    await 代表カードを確かめる(e, ALPHA, BETA);
  });
});

// ---------------------------------------------------------------- 新規登録

caseTest("IT-M15-05-039", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const デッキ名 = 名("M1505-039-デッキ");
  await step(3, async () => {
    await e.入力する({ デッキ名, デッキリスト非公開: true, デッキ種別: "event", フォーマット: 標準, アーキタイプ: 型甲, タグ: [タグ一], 公開状態: "公開" });
  });
  await step(4, async () => {
    await e.入力する({ プレイヤー名: "M1505-039-プレイヤー", イベント名日: "M1505-039-大会", イベント名英: "M1505-039-Event", 開催日: "2026/05/10 13:30",
      順位: "3", 成績: "M1505-039-成績", 引用元URL: "https://example.com/M1505-039", 参加人数: "64" });
  });
  await step(5, async () => { await e.入力する({ メイン: `4 ${ALPHA}`, サイド: `3 ${BETA}`, 統率: `1 ${ALPHA}` }); await e.送信する(e.新規登録ボタン); });
  await expected(async () => {
    expect.soft((await e.成功の帯()).join(" / "), "表示されたメッセージ").toContain("保存しました");
    expect(パス(page), "移った画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    const got: Record<string, string> = {
      デッキ名: await e.デッキ名.inputValue(), デッキリスト公開状態: (await e.デッキリスト非公開.isChecked()) ? "チェックあり" : "チェックなし",
      デッキ種別: (await e.選択中(e.デッキ種別)).join("、"), フォーマット: (await e.選択中(e.フォーマット)).join("、"), アーキタイプ: (await e.選択中(e.アーキタイプ)).join("、"),
      タグ: (await e.選択中(e.タグ)).join("、"), 公開状態: (await e.選択中(e.公開状態)).join("、"), プレイヤー名: await e.プレイヤー名.inputValue(),
      イベント名日: await e.イベント名日.inputValue(), イベント名英: await e.イベント名英.inputValue(), 開催日: 日時の表記(await e.開催日.inputValue()),
      順位: await e.順位.inputValue(), 成績: await e.成績.inputValue(), 引用元URL: await e.引用元URL.inputValue(), 参加人数: await e.参加人数.inputValue(),
      メインボード: 行(await e.メイン.inputValue()).join(" / "), サイドボード: 行(await e.サイド.inputValue()).join(" / "), 統率: 行(await e.統率.inputValue()).join(" / "),
    };
    const want: Record<string, string> = {
      デッキ名, デッキリスト公開状態: "チェックあり", デッキ種別: "event", フォーマット: 標準, アーキタイプ: 型甲, タグ: タグ一, 公開状態: "公開",
      プレイヤー名: "M1505-039-プレイヤー", イベント名日: "M1505-039-大会", イベント名英: "M1505-039-Event", 開催日: "2026/05/10 13:30", 順位: "3",
      成績: "M1505-039-成績", 引用元URL: "https://example.com/M1505-039", 参加人数: "64", メインボード: `4 ${ALPHA}`, サイドボード: `3 ${BETA}`, 統率: `1 ${ALPHA}`,
    };
    for (const k of Object.keys(want)) expect.soft(got[k], `「${k}」の値`).toBe(want[k]);
  });
});

caseTest("IT-M15-05-040", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.入力する({ デッキ名: 名("M1505-040-デッキ"), フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); });
  await step(4, async () => { await e.送信する(e.新規登録ボタン); });
  await expected(async () => {
    expect(パス(page), "移った画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    expect.soft(await e.デッキ名.inputValue(), "デッキ名").toBe(名("M1505-040-デッキ"));
    expect.soft((await e.選択中(e.フォーマット)).join("、"), "フォーマット").toBe(標準);
    expect.soft((await e.選択中(e.アーキタイプ)).join("、"), "アーキタイプ").toBe(型丙);
    expect.soft((await e.選択中(e.公開状態)).join("、"), "公開状態").toBe("非公開");
    expect.soft(await e.選択中(e.タグ), "タグ（空）").toEqual([]);
    for (const [k, l] of [["プレイヤー名", e.プレイヤー名], ["イベント名(日)", e.イベント名日], ["イベント名(英)", e.イベント名英], ["イベント開催日", e.開催日],
      ["順位", e.順位], ["成績", e.成績], ["引用元URL", e.引用元URL], ["イベント参加人数", e.参加人数], ["統率", e.統率], ["メインボード", e.メイン], ["サイドボード", e.サイド]] as const) {
      expect.soft(await l.inputValue(), `「${k}」の値（空）`).toBe("");
    }
  });
});

caseTest("IT-M15-05-041", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.入力する({ デッキ名: 名("M1505-041-デッキ"), フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "限定公開" }); });
  await step(4, async () => { await e.送信する(e.新規登録ボタン); });
  await expected(async () => {
    expect(パス(page), "移った画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    expect.soft((await e.選択中(e.公開状態)).join("、"), "公開状態").toBe("限定公開");
  });
});

caseTest("IT-M15-05-042", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => {
    await e.デッキ名.fill(名("M1505-042-デッキ"));
    if (await e.アーキタイプ.isDisabled()) note("フォーマットを選ばないと「アーキタイプ」の選択欄は無効（選べない）");
    await e.アーキタイプを選ぶ(型丙);
  });
  await step(4, async () => { await e.送信する(e.新規登録ボタン); });
  await step(5, async () => { await デッキ名で検索する(page, 名("M1505-042-デッキ")); });
  await expected(async () => { expect(await 件数(page), "デッキ一覧の検索結果の件数").toBe(0); });
});

caseTest("IT-M15-05-043", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.デッキ名.fill(名("M1505-043-デッキ")); await e.フォーマットを選ぶ(標準); });
  await step(4, async () => { await e.送信する(e.新規登録ボタン); });
  await step(5, async () => { await デッキ名で検索する(page, 名("M1505-043-デッキ")); });
  await expected(async () => { expect(await 件数(page), "デッキ一覧の検索結果の件数").toBe(0); });
});

function 公開でイベント欠け(no: string, 欠け: { イベント名日?: string; イベント名英?: string; 開催日?: string }): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const e = await 新規を開く(page, step);
    const デッキ名 = 名(`M1505-${no}-デッキ`);
    await step(3, async () => { await e.入力する({ デッキ名, フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "公開" }); });
    await step(4, async () => { await e.入力する(欠け); });
    await step(5, async () => { await e.送信する(e.新規登録ボタン); });
    await step(6, async () => { await デッキ名で検索する(page, デッキ名); });
    await expected(async () => { expect(await 件数(page), "デッキ一覧の検索結果の件数").toBe(0); });
  };
}
caseTest("IT-M15-05-044", 公開でイベント欠け("044", { イベント名英: "M1505-044-Event", 開催日: "2026/05/10 13:30" }));
caseTest("IT-M15-05-045", 公開でイベント欠け("045", { イベント名日: "M1505-045-大会", 開催日: "2026/05/10 13:30" }));
caseTest("IT-M15-05-046", 公開でイベント欠け("046", { イベント名日: "M1505-046-大会", イベント名英: "M1505-046-Event" }));

caseTest("IT-M15-05-047", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const want = {
    デッキ名: 埋める("M1505-047-デッキ", "あ", 255), プレイヤー名: 埋める("M1505-047-", "あ", 64), イベント名日: 埋める("M1505-047-", "あ", 255),
    イベント名英: 埋める("M1505-047-", "a", 255), 成績: 埋める("M1505-047-", "あ", 32), 引用元URL: 埋める("https://example.com/M1505-047-", "a", 2048),
  };
  await step(3, async () => { await e.入力する(want); });
  await step(4, async () => {
    await e.入力する({ フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "公開", 開催日: "2026/05/10 13:30" });
    await e.送信する(e.新規登録ボタン);
  });
  const got: Record<string, string> = {};
  await step(5, async () => {
    got.デッキ名 = await e.デッキ名.inputValue(); got.プレイヤー名 = await e.プレイヤー名.inputValue(); got.イベント名日 = await e.イベント名日.inputValue();
    got.イベント名英 = await e.イベント名英.inputValue(); got.成績 = await e.成績.inputValue(); got.引用元URL = await e.引用元URL.inputValue();
  });
  await expected(async () => {
    expect(パス(page), "登録後の画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    for (const [k, v] of Object.entries(want)) {
      expect.soft(got[k]?.length, `「${k}」の文字数`).toBe(v.length);
      expect.soft(got[k] === v, `「${k}」が入力したとおり（${v.length}文字）`).toBe(true);
    }
  });
});

/** 最大文字数を超える値（最大文字数の属性を外して入れる）。デッキ名は正本の値のまま */
function 最大超え(no: string, 欄: (e: デッキ編集画面) => import("@playwright/test").Locator, 値: string, イベント?: "日" | "英"): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const e = await 新規を開く(page, step);
    const 語 = `M1505-${no}`;
    let n = 3;
    if (no === "048") {
      await step(n++, async () => { await e.最大文字数を外す(e.デッキ名); await e.デッキ名.fill(値); });
      await step(n++, async () => { await e.入力する({ フォーマット: 標準, アーキタイプ: 型丙 }); });
    } else {
      await step(n++, async () => { await e.入力する({ デッキ名: `M1505-${no}-デッキ`, フォーマット: 標準, アーキタイプ: 型丙 }); });
      await step(n++, async () => { await e.最大文字数を外す(欄(e)); await 欄(e).fill(値); });
      if (イベント) {
        await step(n++, async () => {
          await e.入力する({ 公開状態: "公開", 開催日: "2026/05/10 13:30" });
          await (イベント === "日" ? e.イベント名英 : e.イベント名日).fill(`M1505-${no}-対`);
        });
      }
    }
    await step(n++, async () => { await e.送信する(e.新規登録ボタン); });
    await step(n++, async () => { await デッキ名で検索する(page, 語); });
    await expected(async () => { expect(await 件数(page), `デッキ名「${語}」の検索結果の件数`).toBe(0); });
  };
}
caseTest("IT-M15-05-048", 最大超え("048", (e) => e.デッキ名, 埋める("M1505-048-", "あ", 256)));
caseTest("IT-M15-05-049", 最大超え("049", (e) => e.プレイヤー名, 埋める("M1505-049-", "あ", 65)));
caseTest("IT-M15-05-050", 最大超え("050", (e) => e.イベント名日, 埋める("M1505-050-", "あ", 256), "日"));
caseTest("IT-M15-05-051", 最大超え("051", (e) => e.イベント名英, 埋める("M1505-051-", "a", 256), "英"));
caseTest("IT-M15-05-052", 最大超え("052", (e) => e.成績, 埋める("M1505-052-", "あ", 33)));
caseTest("IT-M15-05-053", 最大超え("053", (e) => e.引用元URL, 埋める("https://example.com/M1505-053-", "a", 2049)));

function 数字欄に文字(no: string, 欄: (e: デッキ編集画面) => import("@playwright/test").Locator, 種類を変える: boolean): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const e = await 新規を開く(page, step);
    const デッキ名 = 名(`M1505-${no}-デッキ`);
    await step(3, async () => { await e.入力する({ デッキ名, フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); });
    await step(4, async () => {
      if (種類を変える) { await e.文字入力に変える(欄(e)); await 欄(e).fill("あいう"); }
      else {
        // 日時の入力欄は文字を受け付けない。キーボードで「あいう」を打ち、入った値を注記に残す
        await 欄(e).click();
        await page.keyboard.type("あいう");
        note(`「イベント開催日」は日時の入力欄で、「あいう」を打ったあとの値は「${await 欄(e).inputValue()}」`);
      }
      await e.送信する(e.新規登録ボタン);
    });
    await step(5, async () => { await デッキ名で検索する(page, デッキ名); });
    await expected(async () => { expect(await 件数(page), "デッキ一覧の検索結果の件数").toBe(0); });
  };
}
caseTest("IT-M15-05-054", 数字欄に文字("054", (e) => e.順位, true));
caseTest("IT-M15-05-055", 数字欄に文字("055", (e) => e.参加人数, true));
caseTest("IT-M15-05-056", 数字欄に文字("056", (e) => e.開催日, false));

caseTest("IT-M15-05-060", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const デッキ名 = 名("M1505-060-デッキ");
  await step(3, async () => { await e.入力する({ デッキ名, フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); });
  await step(4, async () => { await e.メイン.fill(`2 ${ALPHA}\n${BETA}`); await e.送信する(e.新規登録ボタン); });
  await step(5, async () => { await デッキ名で検索する(page, デッキ名); });
  await expected(async () => { expect(await 件数(page), "デッキ一覧の検索結果の件数").toBe(0); });
});

caseTest("IT-M15-05-061", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const デッキ名 = 名("M1505-061-デッキ");
  await step(3, async () => { await e.入力する({ デッキ名, フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); });
  await step(4, async () => { await e.メイン.fill(`2 ${ALPHA}\n${BETA}`); await e.送信する(e.新規登録ボタン); });
  await expected(async () => {
    expect.soft(パス(page), "再表示された画面（デッキ新規登録画面）").toBe(new URL(adminUrl("/deck/new")).pathname);
    expect.soft(await e.デッキ名.inputValue(), "「デッキ名」").toBe(デッキ名);
    expect.soft(行(await e.メイン.inputValue()), "「メインボード」の行").toEqual([`2 ${ALPHA}`, BETA]);
  });
});

caseTest("IT-M15-05-112", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.入力する({ デッキ名: 名("M1505-112-デッキ"), フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); });
  await step(4, async () => { await e.メイン.fill("   "); });
  await step(5, async () => { await e.送信する(e.新規登録ボタン); });
  await expected(async () => {
    expect(パス(page), "移った画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    expect.soft(await e.エラーの帯(), "エラーの表示").toEqual([]);
    expect.soft((await e.メイン.inputValue()).trim(), "「メインボード」（空）").toBe("");
  });
});

caseTest("IT-M15-05-135", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.入力する({ デッキ名: 名("M1505-135-デッキ"), フォーマット: 標準, アーキタイプ: 型甲, 公開状態: "非公開" }); });
  await step(4, async () => { await e.メイン.fill("1 M1505-135-Nothing"); });
  await step(5, async () => { await e.送信する(e.新規登録ボタン); });
  let main = "";
  await step(6, async () => { main = await e.メイン.inputValue(); note(`登録後の画面: ${パス(page)}`); });
  await expected(async () => {
    expect(main.includes("M1505-135-Nothing"), "「メインボード」に「M1505-135-Nothing」の行がある").toBe(false);
  });
});

// ---------------------------------------------------------------- 最終更新者

caseTest("IT-M15-05-064", async ({ page, step, expected }) => {
  const u = M1505_U("064");
  page.setDefaultTimeout(60_000);
  let l!: デッキ一覧, e!: デッキ編集画面;
  const デッキ名 = 名("M1505-064-デッキ");
  await step(1, async () => { await login(page, u); l = new デッキ一覧(page); await l.開く(); });
  await step(2, async () => { e = await 新規登録画面を開く(page, l); });
  await step(3, async () => { await e.入力する({ デッキ名, フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); await e.送信する(e.新規登録ボタン); });
  await step(4, async () => {
    l = new デッキ一覧(page); await l.開く();
    await chooseByLabel(l.f("member"), u.loginId);
    await l.日付クリア.click(); await l.検索する();
  });
  await expected(async () => {
    await expect.soft(デッキ情報のリンク(page, デッキ名), `検索結果の「${デッキ名}」`).toHaveCount(1);
    expect(await 件数(page), "最終更新者が m1505_u064 のデッキの件数").toBe(1);
  });
});

caseTest("IT-M15-05-065", async ({ page, step, expected }) => {
  const u = M1505_U("065");
  page.setDefaultTimeout(60_000);
  const デッキ名 = 名("M1505-065-デッキ");
  let e!: デッキ編集画面;
  await step(1, async () => { await login(page, u); await デッキ名で検索する(page, デッキ名); });
  await step(2, async () => { e = await デッキ情報を開く(page, デッキ名); });
  await step(3, async () => { await e.成績.fill("M1505-065-更新"); await e.送信する(e.更新ボタン); });
  await step(4, async () => {
    const l = new デッキ一覧(page); await l.開く();
    await chooseByLabel(l.f("member"), u.loginId);
    await l.日付クリア.click(); await l.検索する();
  });
  await expected(async () => {
    await expect.soft(デッキ情報のリンク(page, デッキ名), `検索結果の「${デッキ名}」`).toHaveCount(1);
    expect(await 件数(page), "最終更新者が m1505_u065 のデッキの件数").toBe(1);
  });
});

caseTest("IT-M15-05-098", async ({ page, step, expected }) => {
  const u = M1505_U("098");
  page.setDefaultTimeout(60_000);
  const デッキ名 = 名("M1505-098-デッキ");
  let e!: デッキ編集画面;
  await step(1, async () => { await login(page, u); await デッキ名で検索する(page, デッキ名); });
  await step(2, async () => { e = await デッキ情報を開く(page, デッキ名); });
  await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("1"); await e.送信する(e.複製保存ボタン); });
  await step(4, async () => {
    const l = new デッキ一覧(page); await l.開く();
    await chooseByLabel(l.f("member"), u.loginId);
    await l.日付クリア.click(); await l.検索する();
  });
  await expected(async () => {
    await expect.soft(デッキ情報のリンク(page, デッキ名), `検索結果の「${デッキ名}」`).toHaveCount(1);
    expect(await 件数(page), "最終更新者が m1505_u098 のデッキの件数（複製された1件）").toBe(1);
  });
});

// ---------------------------------------------------------------- 更新

caseTest("IT-M15-05-077", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-077-デッキ");
  const 新名 = 名("M1505-077-更新後");
  await step(3, async () => { await e.入力する({ デッキ名: 新名, 成績: "M1505-077-成績", 順位: "5", 参加人数: "32", メイン: `2 ${ALPHA}` }); });
  await step(4, async () => { await e.送信する(e.更新ボタン); });
  await expected(async () => {
    expect.soft((await e.成功の帯()).join(" / "), "表示されたメッセージ").toContain("保存しました");
    expect(パス(page), "表示された画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    expect.soft(await e.デッキ名.inputValue(), "デッキ名").toBe(新名);
    expect.soft(await e.成績.inputValue(), "成績").toBe("M1505-077-成績");
    expect.soft(await e.順位.inputValue(), "順位").toBe("5");
    expect.soft(await e.参加人数.inputValue(), "イベント参加人数").toBe("32");
    expect.soft(行(await e.メイン.inputValue()), "メインボード").toEqual([`2 ${ALPHA}`]);
  });
});

caseTest("IT-M15-05-078", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-078-デッキ");
  await step(3, async () => { await e.メイン.fill(`2 ${BETA}`); await e.サイド.fill(""); await e.送信する(e.更新ボタン); });
  let m = "", s = "";
  await step(4, async () => { m = await e.メイン.inputValue(); s = await e.サイド.inputValue(); });
  await expected(async () => {
    expect.soft(行(m), "「メインボード」の行").toEqual([`2 ${BETA}`]);
    expect.soft(s.trim(), "「サイドボード」（空）").toBe("");
  });
});

caseTest("IT-M15-05-079", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-079-デッキ");
  await step(3, async () => { await e.入力する({ 成績: "", 順位: "", 参加人数: "", 引用元URL: "" }); await e.送信する(e.更新ボタン); });
  await expected(async () => {
    expect.soft((await e.成功の帯()).join(" / "), "表示されたメッセージ（更新された）").toContain("保存しました");
    for (const [k, l] of [["成績", e.成績], ["順位", e.順位], ["イベント参加人数", e.参加人数], ["引用元URL", e.引用元URL]] as const) expect.soft(await l.inputValue(), `「${k}」（空）`).toBe("");
    expect.soft((await e.選択中(e.フォーマット)).join("、"), "フォーマット（変わらない）").toBe(標準);
    expect.soft((await e.選択中(e.アーキタイプ)).join("、"), "アーキタイプ（変わらない）").toBe(型甲);
  });
});

function 必須を空にして更新(no: string, 空にする: "フォーマット" | "アーキタイプ", 元: string): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const e = await 検索して開く(page, step, `M1505-${no}-デッキ`);
    await step(3, async () => {
      const sel = 空にする === "フォーマット" ? e.フォーマット : e.アーキタイプ;
      await expect(sel, `「${空にする}」の選択欄が操作できる`).toBeEnabled();
      await sel.selectOption("");
      await e.成績.fill(`M1505-${no}-空`);
      await e.送信する(e.更新ボタン);
      const エラー = [...await e.エラーの帯(), ...(await page.locator(".invalid-feedback:visible, .form-error-message:visible").allInnerTexts())];
      note(`更新を押したあとのエラー表示: ${エラー.map((t) => t.replace(/\s+/g, " ").trim()).join(" / ") || "なし"}`);
    });
    await step(4, async () => { await デッキ名で検索する(page, 名(`M1505-${no}-デッキ`)); });
    let e2!: デッキ編集画面;
    await step(5, async () => { e2 = await デッキ情報を開く(page, 名(`M1505-${no}-デッキ`)); });
    await expected(async () => {
      expect.soft((await e2.選択中(空にする === "フォーマット" ? e2.フォーマット : e2.アーキタイプ)).join("、"), `「${空にする}」（元の値のまま）`).toBe(元);
      expect.soft(await e2.成績.inputValue(), "「成績」（空のまま）").toBe("");
    });
  };
}
caseTest("IT-M15-05-080", 必須を空にして更新("080", "フォーマット", 標準));
caseTest("IT-M15-05-081", 必須を空にして更新("081", "アーキタイプ", 型甲));

caseTest("IT-M15-05-082", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-082-デッキ");
  await step(3, async () => {
    await e.入力する({ 公開状態: "公開", イベント名英: "M1505-082-Event", 開催日: "2026/05/10 13:30", イベント名日: "" });
    await e.送信する(e.更新ボタン);
  });
  await step(4, async () => { await デッキ名で検索する(page, 名("M1505-082-デッキ")); });
  let e2!: デッキ編集画面;
  await step(5, async () => { e2 = await デッキ情報を開く(page, 名("M1505-082-デッキ")); });
  await expected(async () => { expect((await e2.選択中(e2.公開状態)).join("、"), "公開状態（非公開のまま）").toBe("非公開"); });
});

caseTest("IT-M15-05-083", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-083-デッキ");
  const want = {
    デッキ名: 埋める("M1505-083-更", "あ", 255), プレイヤー名: 埋める("M1505-083-", "あ", 64), 成績: 埋める("M1505-083-", "あ", 32),
    引用元URL: 埋める("https://example.com/M1505-083-", "a", 2048),
  };
  await step(3, async () => { await e.入力する(want); });
  let url = "";
  await step(4, async () => { url = page.url(); await e.送信する(e.更新ボタン); await page.goto(url); await e.読み込みを待つ(); });
  await expected(async () => {
    const got: Record<string, string> = { デッキ名: await e.デッキ名.inputValue(), プレイヤー名: await e.プレイヤー名.inputValue(), 成績: await e.成績.inputValue(), 引用元URL: await e.引用元URL.inputValue() };
    for (const [k, v] of Object.entries(want)) {
      expect.soft(got[k].length, `「${k}」の文字数`).toBe(v.length);
      expect.soft(got[k] === v, `「${k}」が入力したとおり（${v.length}文字）`).toBe(true);
    }
  });
});

caseTest("IT-M15-05-084", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-084-デッキ");
  await step(3, async () => { await e.最大文字数を外す(e.デッキ名); await e.デッキ名.fill(埋める("M1505-084-更", "あ", 256)); });
  await step(4, async () => { await e.送信する(e.更新ボタン); });
  await step(5, async () => { await デッキ名で検索する(page, 名("M1505-084-デッキ")); });
  let e2!: デッキ編集画面;
  await step(6, async () => { e2 = await デッキ情報を開く(page, 名("M1505-084-デッキ")); });
  await expected(async () => { expect(await e2.デッキ名.inputValue(), "デッキ名（元のまま）").toBe(名("M1505-084-デッキ")); });
});

caseTest("IT-M15-05-076", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-076-デッキ");
  let 警告: string[] = [];
  await step(3, async () => { await e.メイン.fill("1 DeckTestBanned"); await e.送信する(e.更新ボタン); 警告 = await e.警告(); note(`更新後の表示: ${[...await e.成功の帯(), ...警告].join(" / ")}`); });
  await expected(async () => {
    expect.soft(パス(page), "更新後の画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    expect(警告.some((t) => t.includes(規格外の警告)), `「${規格外の警告}」の警告が表示されている`).toBe(false);
  });
});

caseTest("IT-M15-05-150", async ({ page, step, expected, notes, db }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-150-デッキ");
  await step(3, async () => { await e.送信する(e.更新ボタン); });
  await step(4, async () => { await e.読み込みを待つ(); await e.送信する(e.更新ボタン); });
  let rows: { カード名英: string; 枚数: number }[] = [];
  await step(5, async () => { void db; rows = デッキカード(notes.get("〔デッキID-M1505-150〕")); });
  await expected(async () => {
    expect.soft(rows.length, "デッキカードの件数").toBe(2);
    expect(rows.map((r) => `${r.カード名英}:${r.枚数}`).sort(), "カードごとの枚数").toEqual([`${ALPHA}:4`, `${BETA}:3`].sort());
  });
});

// ---------------------------------------------------------------- 複製

function 複製して数える(no: string, 回数: string, 期待: number, 数字以外 = false): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const デッキ名 = 名(`M1505-${no}-デッキ`);
    const e = await 検索して開く(page, step, `M1505-${no}-デッキ`);
    await step(3, async () => {
      await e.複製の画面を開く();
      if (数字以外) {
        // 指定回数は数値の入力欄。キーボードで打ち、入った値を注記に残す
        await e.複製回数.click();
        await page.keyboard.type(回数);
        note(`「指定回数」は数値の入力欄で、「${回数}」を打ったあとの値は「${await e.複製回数.inputValue()}」`);
      } else await e.複製回数.fill(回数);
      await e.送信する(e.複製保存ボタン);
    });
    await step(4, async () => { await デッキ名で検索する(page, デッキ名); });
    await expected(async () => { expect(await 件数(page), "検索結果の該当件数").toBe(期待); });
  };
}
caseTest("IT-M15-05-085", 複製して数える("085", "1", 2));
caseTest("IT-M15-05-087", 複製して数える("087", "310", 311));
caseTest("IT-M15-05-093", 複製して数える("093", "", 1));
caseTest("IT-M15-05-094", 複製して数える("094", "0", 1));
caseTest("IT-M15-05-095", 複製して数える("095", "311", 1));
caseTest("IT-M15-05-096", 複製して数える("096", "abc", 1, true));

caseTest("IT-M15-05-088", async ({ page, step, expected, notes }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-088-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("1"); await e.送信する(e.複製保存ボタン); });
  await expected(async () => {
    expect.soft(パス(page), "表示された画面（元のデッキのデッキ編集画面）").toBe(new URL(adminUrl(`/deck/${notes.get("〔デッキID-M1505-088〕")}/edit`)).pathname);
    await expect(e.デッキ名, "デッキ名").toHaveValue(名("M1505-088-デッキ"));
  });
});

caseTest("IT-M15-05-089", async ({ page, step, expected, notes }) => {
  await login(page);
  const デッキ名 = 名("M1505-089-デッキ");
  const e = await 検索して開く(page, step, "M1505-089-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("1"); await e.送信する(e.複製保存ボタン); });
  await step(4, async () => { await デッキ名で検索する(page, デッキ名); });
  await step(5, async () => {
    const 元 = notes.get("〔デッキID-M1505-089〕");
    const ids = await new デッキ一覧(page).表示されたID();
    const 複製 = ids.filter((i) => i !== 元);
    if (複製.length !== 1) throw new Error(`検索結果に、元のデッキ以外のデッキが1件に決まらない（${ids.join("、")}）`);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), new デッキ一覧(page).行(複製[0]).locator("td").nth(1).locator("a").first().click()]);
    await e.読み込みを待つ();
  });
  await expected(async () => {
    expect.soft(パス(page), "開いた画面（複製されたデッキ）").not.toContain(`/deck/${notes.get("〔デッキID-M1505-089〕")}/`);
    expect.soft(await e.デッキ名.inputValue(), "デッキ名").toBe(デッキ名);
    expect.soft(await e.成績.inputValue(), "成績").toBe("M1505-089-成績");
    expect.soft(await e.順位.inputValue(), "順位").toBe("3");
    expect.soft(行(await e.メイン.inputValue()), "メインボード").toEqual([`4 ${ALPHA}`]);
    expect.soft(行(await e.サイド.inputValue()), "サイドボード").toEqual([`3 ${BETA}`]);
    expect.soft(行(await e.統率.inputValue()), "統率").toEqual([`1 ${ALPHA}`]);
  });
});

caseTest("IT-M15-05-091", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-091-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await Promise.all([page.waitForNavigation({ waitUntil: "load" }), e.複製新規ボタン.click()]); await e.読み込みを待つ(); });
  await expected(async () => {
    await expect(e.新規登録ボタン, "「新規登録」ボタン").toBeVisible();
    await expect.soft(e.更新ボタン, "「更新」ボタン").toHaveCount(0);
    expect.soft(await e.デッキ名.inputValue(), "デッキ名").toBe(名("M1505-091-デッキ"));
    expect.soft(await e.成績.inputValue(), "成績").toBe("M1505-091-成績");
    expect.soft(await e.順位.inputValue(), "順位").toBe("3");
    expect.soft(行(await e.メイン.inputValue()), "メインボード").toEqual([`4 ${ALPHA}`]);
  });
});

caseTest("IT-M15-05-092", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-092-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await Promise.all([page.waitForNavigation({ waitUntil: "load" }), e.複製新規ボタン.click()]); await e.読み込みを待つ(); });
  await step(4, async () => { await e.送信する(e.新規登録ボタン); });
  await step(5, async () => { await デッキ名で検索する(page, 名("M1505-092-デッキ")); });
  await expected(async () => { expect(await 件数(page), "検索結果の該当件数").toBe(2); });
});

caseTest("IT-M15-05-097", async ({ page, step, expected, notes }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-097-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("0"); await e.送信する(e.複製保存ボタン); });
  await expected(async () => {
    await expect.soft(page.getByText("保存に失敗しました").first(), "「保存に失敗しました」の表示").toBeVisible();
    expect.soft(パス(page), "表示された画面（元のデッキのデッキ編集画面）").toBe(new URL(adminUrl(`/deck/${notes.get("〔デッキID-M1505-097〕")}/edit`)).pathname);
    expect.soft(await e.デッキ名.inputValue(), "デッキ名").toBe(名("M1505-097-デッキ"));
  });
});

caseTest("IT-M15-05-151", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-151-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("1"); await e.送信する(e.複製保存ボタン); });
  await step(4, async () => { await e.読み込みを待つ(); await e.複製の画面を開く(); await e.複製回数.fill("1"); await e.送信する(e.複製保存ボタン); });
  await step(5, async () => { await デッキ名で検索する(page, 名("M1505-151-デッキ")); });
  await expected(async () => { expect(await 件数(page), "検索結果の該当件数").toBe(3); });
});

/** もう一つのブラウザ（ブラウザB）で同じ管理者でログインし、デッキ編集画面を開いて削除する */
async function ブラウザBで削除する(browser: Browser, デッキID: string): Promise<void> {
  await withAdminSession(browser, M1505_ADMIN, async (b) => {
    b.setDefaultTimeout(60_000);
    await b.goto(adminUrl(`/deck/${デッキID}/edit`));
    const e = new デッキ編集画面(b);
    await e.読み込みを待つ();
    await e.削除する(true);
    const 帯 = await e.成功の帯();
    if (!帯.some((t) => t.includes("削除しました"))) throw new Error(`ブラウザBでデッキ（ID ${デッキID}）を削除できない: ${(await e.エラーの帯()).join(" / ")}`);
  });
}

caseTest("IT-M15-05-114", async ({ page, browser, step, expected, notes }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-114-デッキ");
  await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("1"); });
  await step(4, async () => { await ブラウザBで削除する(browser, notes.get("〔デッキID-M1505-114〕")); });
  let status = 0;
  await step(5, async () => {
    const [res] = await Promise.all([page.waitForNavigation({ waitUntil: "load" }), e.複製保存ボタン.click()]);
    status = res?.status() ?? 0;
    note(`「複製保存」を押した応答: HTTPステータス ${status}（${パス(page)}）`);
  });
  await expected(async () => { await expect(page.getByText("保存に失敗しました").first(), "「保存に失敗しました」の表示").toBeVisible(); });
});

// ---------------------------------------------------------------- 削除

caseTest("IT-M15-05-099", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-099-対象");
  await step(3, async () => { await e.削除する(true); });
  await step(4, async () => { await デッキ名で検索する(page, 名("M1505-099")); });
  await expected(async () => {
    const names = await new デッキ一覧(page).表示されたデッキ名();
    expect(names, "検索結果のデッキ名").toEqual([名("M1505-099-残す")]);
  });
});

caseTest("IT-M15-05-100", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-100-デッキ");
  await step(3, async () => { await e.削除する(true); });
  await expected(async () => {
    expect.soft((await e.成功の帯()).join(" / "), "表示されたメッセージ").toContain("削除しました");
    expect(パス(page), "遷移した画面（デッキ検索・一覧画面）").toBe(一覧のパス);
  });
});

caseTest("IT-M15-05-101", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-101-デッキ");
  let 文 = "", 押した後 = "";
  await step(3, async () => { 文 = await e.削除する(false); await page.waitForTimeout(1000); 押した後 = パス(page); note(`確認ダイアログの文: ${文}`); });
  await step(4, async () => { await デッキ名で検索する(page, 名("M1505-101-デッキ")); });
  await expected(async () => {
    expect.soft(文, "確認ダイアログの文").toBe("このデッキを削除しますか？");
    expect.soft(押した後, "「キャンセル」を押したあとの画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    expect.soft(await 件数(page), "検索結果の件数").toBe(1);
    await expect(デッキ情報のリンク(page, 名("M1505-101-デッキ")), "検索結果の「M1505-101-デッキ」").toHaveCount(1);
  });
});

caseTest("IT-M15-05-102", async ({ page, step, expected, notes }) => {
  await login(page);
  const デッキ名 = 名("M1505-102-デッキ");
  await step(1, async () => { await デッキ名で検索する(page, デッキ名); });
  await step(2, async () => {
    const l = new デッキ一覧(page);
    const id = notes.get("〔デッキID-M1505-102〕");
    await l.メニュー(id).click();
    const del = l.行(id).locator(".deck-delete-button");
    await expect(del, "「…」のメニューの「削除」").toBeVisible();
    page.once("dialog", (d) => { void d.accept(); });
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), del.click()]);
  });
  await step(3, async () => { await デッキ名で検索する(page, デッキ名); });
  await expected(async () => { expect(await 件数(page), "検索結果の件数").toBe(0); });
});

caseTest("IT-M15-05-103", async ({ page, step, expected, notes, db }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-103-デッキ");
  await step(3, async () => { await e.削除する(true); note(`削除後の表示: ${(await e.成功の帯()).join(" / ")}`); });
  let rows: { カード名英: string; 枚数: number }[] = [];
  await step(4, async () => { void db; rows = デッキカード(notes.get("〔デッキID-M1505-103〕")); });
  await expected(async () => { expect(rows.length, "デッキに紐づくデッキカードの件数").toBe(0); });
});

caseTest("IT-M15-05-106", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-106-デッキ");
  await step(3, async () => { await e.削除のトークンを書き換える("m1505-tampered-token"); });
  await step(4, async () => { await e.削除する(true); note(`削除を押したあとの表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}`); });
  await step(5, async () => { await デッキ名で検索する(page, 名("M1505-106-デッキ")); });
  await expected(async () => {
    expect.soft(await 件数(page), "検索結果の件数").toBe(1);
    await expect(デッキ情報のリンク(page, 名("M1505-106-デッキ")), "検索結果の「M1505-106-デッキ」（削除されていない）").toHaveCount(1);
  });
});

caseTest("IT-M15-05-115", async ({ page, browser, step, expected, notes }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-115-デッキ");
  await step(3, async () => { await ブラウザBで削除する(browser, notes.get("〔デッキID-M1505-115〕")); });
  let status = 0;
  await step(4, async () => {
    page.once("dialog", (d) => { void d.accept(); });
    const [res] = await Promise.all([page.waitForNavigation({ waitUntil: "load" }), e.削除ボタン.click()]);
    status = res?.status() ?? 0;
  });
  await expected(async () => { expect(status, "削除を押した応答（HTTPステータス）").toBe(404); });
});

/** 12件のうち2ページ目の「…-01」を削除して、2ページ目に戻るかを見る（108・195） */
function ページ復帰(stem: string, 並べ替え: boolean, 削除のメッセージ: boolean): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const l = new デッキ一覧(page);
    const 一 = 名(`${stem}-01`), 二 = 名(`${stem}-02`);
    let n = 1;
    await step(n++, async () => { await デッキ名で検索する(page, 名(stem)); });
    await step(n++, async () => {
      if (並べ替え) {
        await Promise.all([page.waitForNavigation({ waitUntil: "load" }), l.並べ替え項目.selectOption({ label: "デッキID" })]);
        await Promise.all([page.waitForNavigation({ waitUntil: "load" }), l.並び順.selectOption({ label: "降順" })]);
        await l.結果を待つ();
      }
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), l.件数選択.selectOption({ label: "10件" })]);
      await l.結果を待つ();
    });
    await step(n++, async () => {
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.locator(".pagination a.page-link").filter({ hasText: /^\s*2\s*$/ }).first().click()]);
      await l.結果を待つ();
      note(`2ページ目のデッキ: ${(await l.表示されたデッキ名()).join("、")}`);
    });
    await step(n++, async () => {
      const e = await デッキ情報を開く(page, 一);
      await e.削除する(true);
    });
    if (削除のメッセージ) await step(n++, async () => { await page.waitForLoadState("load"); });
    await expected(async () => {
      if (削除のメッセージ) expect.soft((await new デッキ編集画面(page).成功の帯()).join(" / "), "表示されたメッセージ").toContain("削除しました");
      expect.soft(パス(page), "表示された画面（デッキ検索の2ページ目）").toMatch(/\/deck\/search\/2$/);
      const names = await l.表示されたデッキ名();
      expect.soft(names.includes(二), `「${stem}-02」が表示されている`).toBe(true);
      expect(names.includes(一), `「${stem}-01」が表示されている`).toBe(false);
    });
  };
}
caseTest("IT-M15-05-108", ページ復帰("M1505-108", false, false));
caseTest("IT-M15-05-195", ページ復帰("M1505-CB195", true, true));

caseTest("IT-M15-05-196", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.入力する({ デッキ名: 名("M1505-CB196-デッキ"), フォーマット: 標準, アーキタイプ: 型丙, 公開状態: "非公開" }); await e.送信する(e.新規登録ボタン); await e.読み込みを待つ(); });
  await step(4, async () => { await e.削除する(true); });
  await step(5, async () => { await page.waitForLoadState("load"); });
  await expected(async () => {
    expect.soft((await e.成功の帯()).join(" / "), "表示されたメッセージ").toContain("削除しました");
    expect(パス(page), "表示された画面（デッキ一覧(検索入力)画面）").toBe(一覧のパス);
  });
});

// ---------------------------------------------------------------- イベント検索・代表カード検索のポップアップ
// イベントの開催店舗は、試験管理者が選べる店舗の先頭で代えている（シード作成時の問題に残る）。これらのケースは店舗を確かめない。

caseTest("IT-M15-05-010", async ({ page, step, expected }) => {
  await login(page);
  const e = await 検索して開く(page, step, "M1505-010-デッキ");
  const v = { 日: "", 英: "", 日時: "" };
  await step(3, async () => { v.日 = await e.イベント名日.inputValue(); v.英 = await e.イベント名英.inputValue(); v.日時 = 日時の表記(await e.開催日.inputValue()); });
  await expected(async () => {
    expect.soft(v.日, "イベント名(日)").toBe(名("M1505-010-大会"));
    expect.soft(v.英, "イベント名(英)").toBe(名("M1505-010-Event"));
    expect.soft(v.日時, "イベント開催日").toBe("2026/07/20 18:00");
  });
});

caseTest("IT-M15-05-027", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); await expect(e.イベント検索画面, "イベント検索の画面").toBeVisible(); });
  await step(4, async () => { note("ポップアップの検索ボタンの表示名は「検索」"); await e.イベントを検索する({ イベント名: 名("M1505-027-甲大会") }); });
  await expected(async () => {
    const rows = await e.イベント検索の結果();
    const A = rows.filter((r) => r.名日 === 名("M1505-027-甲大会"));
    expect.soft(A.map((r) => r.開催日), "イベントAの開催日").toEqual(["2026/03/10 10:00"]);
    expect(rows.some((r) => r.名日 === 名("M1505-027-乙大会")), "イベントBが表示されている").toBe(false);
  });
});

caseTest("IT-M15-05-028", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); await expect(e.イベント検索画面, "イベント検索の画面").toBeVisible(); });
  await step(4, async () => { await e.イベントを検索する({ イベント名: 名("M1505-028"), 開催日From: "2026/06/01", 開催日To: "2026/06/30" }); });
  await expected(async () => {
    const rows = await e.イベント検索の結果();
    expect(rows.map((r) => r.名日), "検索結果のイベント").toEqual([名("M1505-028-乙大会")]);
  });
});

caseTest("IT-M15-05-029", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); await expect(e.イベント検索画面, "イベント検索の画面").toBeVisible(); });
  await step(4, async () => { await e.イベントを検索する({ イベント名: 名("M1505-029-複数大会") }); });
  await expected(async () => {
    const groups = await e.イベント検索のまとまり();
    const 該当 = groups.filter((g) => g.名.includes(名("M1505-029-複数大会")));
    expect(該当.length, "「M1505-029-複数大会」のまとまりの数（1つのイベントにまとめて表示）").toBe(1);
    expect.soft(該当[0]?.開催日.map((d) => d.replace(/\s+/g, " ")).sort(), "そのイベントの中の開催日").toEqual(["2026/04/01 10:00", "2026/04/02 10:00"]);
  });
});

caseTest("IT-M15-05-030", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベントを検索する({ イベント名: 名("M1505-030-甲大会") }); });
  await step(4, async () => {
    const A = (await e.イベント検索の結果()).filter((r) => r.名日 === 名("M1505-030-甲大会"));
    if (A.length !== 1) throw new Error(`検索結果のイベントAの行が1つに決まらない（${A.length}行）`);
    await e.イベントを決定する(A[0].日程ID);
  });
  await expected(async () => {
    await expect.soft(e.イベント検索画面, "ポップアップが閉じる").toBeHidden();
    expect.soft(await e.イベント名日.inputValue(), "イベント名(日)").toBe(名("M1505-030-甲大会"));
    expect.soft(await e.イベント名英.inputValue(), "イベント名(英)").toBe(名("M1505-030-AlphaCup"));
    expect.soft(日時の表記(await e.開催日.inputValue()), "イベント開催日").toBe("2026/03/10 10:00");
  });
});

caseTest("IT-M15-05-031", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => {
    await e.イベントを検索する({ イベント名: 名("M1505-031-甲大会") });
    const A = (await e.イベント検索の結果()).filter((r) => r.名日 === 名("M1505-031-甲大会"));
    if (A.length !== 1) throw new Error(`検索結果のイベントAの行が1つに決まらない（${A.length}行）`);
    await e.イベントを決定する(A[0].日程ID);
    await expect(e.イベント検索画面, "ポップアップが閉じる").toBeHidden();
    note(`決定後: イベント名(日)「${await e.イベント名日.inputValue()}」・開催日「${await e.開催日.inputValue()}」`);
  });
  await step(4, async () => { await e.イベントクリアボタン.click(); });
  await expected(async () => {
    expect.soft(await e.イベント名日.inputValue(), "イベント名(日)（空）").toBe("");
    expect.soft(await e.イベント名英.inputValue(), "イベント名(英)（空）").toBe("");
    expect.soft(await e.開催日.inputValue(), "イベント開催日（空）").toBe("");
  });
});

caseTest("IT-M15-05-126", async ({ page, step, expected, notes }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); await expect(e.イベント検索画面, "イベント検索の画面").toBeVisible(); });
  await step(4, async () => { await e.イベントを検索する({ イベント名: 名("M1505-126-甲大会") }); });
  await expected(async () => {
    const rows = (await e.イベント検索の結果()).filter((r) => r.名日 === 名("M1505-126-甲大会"));
    expect(rows.length, "「M1505-126-甲大会」の行の数").toBe(1);
    expect.soft(rows[0]?.イベントID, "イベントの情報のイベントID").toBe(notes.get("〔イベントID-M1505-126〕"));
    expect.soft(rows[0]?.開催日, "開催日").toBe("2026/03/10 10:00");
    const groups = await e.イベント検索のまとまり();
    expect.soft(groups.find((g) => g.イベントID === notes.get("〔イベントID-M1505-126〕"))?.名, "イベントの情報に表示されたイベント名").toContain(名("M1505-126-甲大会"));
  });
});

caseTest("IT-M15-05-037", async ({ page, step, expected }) => {
  await login(page);
  const e = await 新規を開く(page, step);
  const X日 = 名("M1505-037-稲妻"), X英 = 名("M1505-037-Bolt");
  await step(3, async () => { note("「代表カード検索」は画面では「代表カード選択」"); await e.代表カード選択ボタン.click(); await expect(e.代表カード検索画面, "代表カード検索の画面").toBeVisible(); });
  await step(4, async () => {
    note("検索の画面のボタンの表示名は「検索」");
    await e.代表カード検索画面.locator("#card_image_search_word").fill(X英);
    await e.代表カード検索画面.locator("#btn_search_card_image").click();
    await expect(e.代表カード検索画面.locator("#card_image_search_results table, #card_image_search_results p").first(), "代表カード検索の結果").toBeVisible();
  });
  await step(5, async () => {
    const X = e.代表カード検索画面.locator(`button.select-card-image[data-name="${X日}"]`);
    await expect(X, "検索結果のカードXの行").toHaveCount(1);
    await X.click();
  });
  await expected(async () => {
    await expect.soft(e.代表カード検索画面, "ポップアップが閉じる").toBeHidden();
    const r = await e.代表カード();
    expect.soft(r.名前, "代表カードの名前の欄（カードX）").toContain(X日);
    const url = カード画像.get(X英);
    expect(r.画像, "代表カードの画像（カードXの画像）").toContain((url ?? "（カードXの画像URLを読めていない）").replace(/^\//, ""));
  });
});

// ---------------------------------------------------------------- 連鎖: アーキタイプ管理の登録デッキ数（152〜155）
// 正本の「検索する >」は、アーキタイプ管理の画面では「検索する」。フォーマット・アーキタイプ・デッキの名前は前半「RJ1505-00n」に実行の印を付けている。

/** アーキタイプ管理（検索入力）でアーキタイプ名を検索し、名前が一致する行の登録デッキ数を返す（無ければ null） */
async function 登録デッキ数(page: Page, 語: string, 型s: string[]): Promise<Record<string, string | null>> {
  const rows = await アーキタイプを検索する(page, 語);
  const out: Record<string, string | null> = {};
  for (const t of 型s) out[t] = rows.find((r) => r.名日 === t)?.登録デッキ数 ?? null;
  return out;
}

caseTest("IT-M15-05-152", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  const 型 = RJ名("RJ1505-001-型");
  await step(1, async () => { await login(page, M1505_RJ); });
  let 前: Record<string, string | null> = {};
  await step(2, async () => { note("「検索する >」は画面では「検索する」"); 前 = await 登録デッキ数(page, 型, [型]); });
  await step(3, async () => { note(`登録前の登録デッキ数: ${前[型]}`); expect.soft(前[型], `登録前の「${型}」の登録デッキ数`).toBe("0"); });
  let e!: デッキ編集画面;
  await step(4, async () => {
    const l = new デッキ一覧(page); await l.開く();
    e = await 新規登録画面を開く(page, l);
    await e.入力する({ デッキ名: RJ名("RJ1505-001-デッキ"), デッキ種別: "event", フォーマット: RJ名("RJ1505-001-フォーマット"), アーキタイプ: 型, 公開状態: "非公開" });
  });
  await step(5, async () => { await e.送信する(e.新規登録ボタン); note(`登録後の表示: ${(await e.成功の帯()).join(" / ")}`); });
  let 後: Record<string, string | null> = {};
  await step(6, async () => { 後 = await 登録デッキ数(page, 型, [型]); });
  await expected(async () => { expect(後[型], `「${型}」の登録デッキ数`).toBe("1"); });
});

function 連鎖の更新(no: string, label: string, 型s: string[], 前の数: string[], 操作: (e: デッキ編集画面) => Promise<void>, 後の数: string[]): CaseBody {
  return async ({ page, step, expected, notes }) => {
    page.setDefaultTimeout(60_000);
    const 語 = RJ名(`RJ1505-${no}-型`);
    const 名s = 型s.map(RJ名);
    await step(1, async () => { await login(page, M1505_RJ); });
    let 前: Record<string, string | null> = {};
    await step(2, async () => { note("「検索する >」は画面では「検索する」"); 前 = await 登録デッキ数(page, 語, 名s); });
    await step(3, async () => {
      note(`操作前の登録デッキ数: ${名s.map((n) => `${n}=${前[n]}`).join("、")}`);
      名s.forEach((n, i) => expect.soft(前[n], `操作前の「${n}」の登録デッキ数`).toBe(前の数[i]));
    });
    await step(4, async () => {
      const l = new デッキ一覧(page); await l.開く();
      await l.日付クリア.click();
      await l.f("deck_id").fill(notes.get(label));
      await l.検索する();
    });
    let e!: デッキ編集画面;
    await step(5, async () => {
      const link = new デッキ一覧(page).行(notes.get(label)).locator("td").nth(1).locator("a").first();
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), link.click()]);
      e = new デッキ編集画面(page); await e.読み込みを待つ();
    });
    await step(6, async () => { await 操作(e); note(`操作後の表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}`); });
    let 後: Record<string, string | null> = {};
    await step(7, async () => { 後 = await 登録デッキ数(page, 語, 名s); });
    await expected(async () => {
      名s.forEach((n, i) => expect.soft(後[n], `「${n}」の登録デッキ数`).toBe(後の数[i]));
      expect(名s.map((n) => 後[n]), "登録デッキ数（まとめ）").toEqual(後の数);
    });
  };
}
caseTest("IT-M15-05-153", 連鎖の更新("002", "〔デッキID-M1505-RJ002〕", ["RJ1505-002-型"], ["0"], async (e) => { await chooseByLabel(e.デッキ種別, "event"); await e.送信する(e.更新ボタン); }, ["1"]));
caseTest("IT-M15-05-154", 連鎖の更新("003", "〔デッキID-M1505-RJ003〕", ["RJ1505-003-型"], ["1"], async (e) => { await e.削除する(true); }, ["0"]));
caseTest("IT-M15-05-155", 連鎖の更新("004", "〔デッキID-M1505-RJ004〕", ["RJ1505-004-型甲", "RJ1505-004-型乙"], ["1", "0"], async (e) => { await e.アーキタイプを選ぶ(RJ名("RJ1505-004-型乙")); await e.送信する(e.更新ボタン); }, ["0", "1"]));

// ---------------------------------------------------------------- 連携: 店頭のデッキリスト詳細（137・139）
// 名前は前半（「QM1505-00n」）に実行の印を付けている。

/** デッキ一覧で「日付クリア」を押し、デッキIDで検索して、検索結果のデッキ情報を押す（手順の2つ分） */
async function デッキIDで開く(page: Page, step: (n: number, b: () => Promise<void>) => Promise<void>, デッキID: string, n1: number): Promise<デッキ編集画面> {
  await step(n1, async () => {
    const l = new デッキ一覧(page); await l.開く();
    await l.日付クリア.click();
    await l.f("deck_id").fill(デッキID);
    await l.検索する();
  });
  let e!: デッキ編集画面;
  await step(n1 + 1, async () => {
    const link = new デッキ一覧(page).行(デッキID).locator("td").nth(1).locator("a").first();
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), link.click()]);
    e = new デッキ編集画面(page); await e.読み込みを待つ();
  });
  return e;
}

caseTest("IT-M15-05-137", async ({ page, step, expected, notes }) => {
  page.setDefaultTimeout(60_000);
  const id = notes.get("〔デッキID-M1505-002〕");
  await step(1, async () => {
    const st = await デッキリスト詳細を開く(page, id);
    const info = await 情報欄(page);
    note(`更新前のデッキリスト詳細（HTTP ${st}）: デッキ名「${info["デッキ名"]}」・大会名「${info["大会名"]}」・成績「${info["成績"]}」`);
    expect.soft(info["デッキ名"], "更新前の情報欄のデッキ名").toBe(QM名("QM1505-002-デッキ旧"));
  });
  await step(2, async () => { await login(page, M1505_QM); });
  const e = await デッキIDで開く(page, step, id, 3);
  await step(5, async () => {
    await e.入力する({ デッキ名: QM名("QM1505-002-デッキ新"), イベント名日: QM名("QM1505-002-大会新"), 成績: QM名("QM1505-002-成績新"), 引用元URL: "https://example.com/qm1505-002-new" });
    await e.送信する(e.更新ボタン);
    note(`更新後の表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}`);
  });
  let info: Record<string, string> = {};
  await step(6, async () => { await デッキリスト詳細を開く(page, id); info = await 情報欄(page); });
  await expected(async () => {
    expect.soft(info["デッキ名"], "情報欄のデッキ名").toBe(QM名("QM1505-002-デッキ新"));
    expect.soft(info["大会名"], "情報欄の大会名").toBe(QM名("QM1505-002-大会新"));
    expect.soft(info["成績"], "情報欄の成績").toContain(QM名("QM1505-002-成績新"));
    expect(info["引用元URL"], "情報欄の引用元URL").toBe("https://example.com/qm1505-002-new");
  });
});

caseTest("IT-M15-05-139", async ({ page, step, expected, notes }) => {
  page.setDefaultTimeout(60_000);
  const id = notes.get("〔デッキID-M1505-004〕");
  await step(1, async () => {
    await デッキリスト詳細を開く(page, id);
    const info = await 情報欄(page);
    expect.soft(info["デッキ名"], "削除前の情報欄のデッキ名").toBe(QM名("QM1505-004-デッキ"));
  });
  await step(2, async () => { await login(page, M1505_QM); });
  const e = await デッキIDで開く(page, step, id, 3);
  await step(5, async () => { await e.削除する(true); note(`削除後の表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}`); });
  let status = 0, info: Record<string, string> = {};
  await step(6, async () => { status = await デッキリスト詳細を開く(page, id); info = await 情報欄(page); });
  await expected(async () => {
    expect.soft(status, "開き直したデッキリスト詳細の応答（HTTPステータス）").toBe(404);
    expect(info["デッキ名"] === QM名("QM1505-004-デッキ"), "デッキ名「QM1505-004-デッキ」の情報欄が表示されている").toBe(false);
  });
});

// ---------------------------------------------------------------- 代表カードと現行フォーマットの警告（新規登録）

type 新規の代表カード = { no: string; フォーマット: string; アーキタイプ: string; 代表カード?: string; ボード: { メイン?: string; 統率?: string; サイド?: string };
  期待の代表カード: string; 違うカード?: string; 期待のボード: { メイン?: string[]; 統率?: string[]; サイド?: string[] } };

function 新規で代表カード(v: 新規の代表カード): CaseBody {
  return async ({ page, step, expected }) => {
    await login(page);
    const e = await 新規を開く(page, step);
    await step(3, async () => { await e.入力する({ デッキ名: 名(`M1505-CB${v.no}-デッキ`), フォーマット: v.フォーマット, アーキタイプ: v.アーキタイプ, 公開状態: "非公開" }); });
    await step(4, async () => {
      if (v.代表カード) { note("「代表カード検索」は画面では「代表カード選択」。検索の画面のボタンは「検索」、行のボタンは「決定」"); await e.代表カードを選ぶ(v.代表カード); }
      else note("代表カードは選ばない");
    });
    await step(5, async () => { await e.入力する({ メイン: v.ボード.メイン ?? "", 統率: v.ボード.統率 ?? "", サイド: v.ボード.サイド ?? "" }); });
    await step(6, async () => { await e.送信する(e.新規登録ボタン); });
    let 警告: string[] = [];
    await step(7, async () => { await e.読み込みを待つ(); 警告 = await e.警告(); });
    await expected(async () => {
      expect.soft(パス(page), "登録後の画面（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
      await 代表カードを確かめる(e, v.期待の代表カード, v.違うカード);
      for (const [k, l] of [["メイン", e.メイン], ["統率", e.統率], ["サイド", e.サイド]] as const) {
        const want = v.期待のボード[k] ?? [];
        expect.soft(行(await l.inputValue()), `「${k === "メイン" ? "メインボード" : k === "サイド" ? "サイドボード" : "統率"}」の行`).toEqual(want);
      }
      expect(警告.some((t) => t.includes(規格外の警告)), `「${規格外の警告}」の警告が表示されている`).toBe(false);
    });
  };
}
caseTest("IT-M15-05-156", 新規で代表カード({ no: "156", フォーマット: 標準, アーキタイプ: 型甲, 代表カード: BETA, ボード: { メイン: `2 ${ALPHA}\n2 ${BETA}` }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { メイン: [`2 ${ALPHA}`, `2 ${BETA}`] } }));
caseTest("IT-M15-05-157", 新規で代表カード({ no: "157", フォーマット: 標準, アーキタイプ: 型甲, 代表カード: BETA, ボード: { メイン: "1 DeckTestOut" }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { メイン: ["1 DeckTestOut"] } }));
caseTest("IT-M15-05-158", 新規で代表カード({ no: "158", フォーマット: 標準, アーキタイプ: 型甲, 代表カード: BETA, ボード: { メイン: `5 ${ALPHA}` }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { メイン: [`5 ${ALPHA}`] } }));
caseTest("IT-M15-05-159", 新規で代表カード({ no: "159", フォーマット: 単一, アーキタイプ: 名("M1505-CB159-型"), 代表カード: BETA, ボード: { メイン: `2 ${ALPHA}` }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { メイン: [`2 ${ALPHA}`] } }));
caseTest("IT-M15-05-160", 新規で代表カード({ no: "160", フォーマット: 統率なし, アーキタイプ: 名("M1505-CB160-型"), 代表カード: BETA, ボード: { 統率: `1 ${ALPHA}` }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { 統率: [`1 ${ALPHA}`] } }));
caseTest("IT-M15-05-161", 新規で代表カード({ no: "161", フォーマット: 上限, アーキタイプ: 名("M1505-CB161-型"), 代表カード: BETA, ボード: { メイン: `3 ${ALPHA}\n3 ${BETA}` }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { メイン: [`3 ${ALPHA}`, `3 ${BETA}`] } }));
caseTest("IT-M15-05-162", 新規で代表カード({ no: "162", フォーマット: 下限, アーキタイプ: 名("M1505-CB162-型"), 代表カード: BETA, ボード: { メイン: `2 ${ALPHA}\n2 ${BETA}` }, 期待の代表カード: BETA, 違うカード: ALPHA, 期待のボード: { メイン: [`2 ${ALPHA}`, `2 ${BETA}`] } }));
caseTest("IT-M15-05-166", 新規で代表カード({ no: "166", フォーマット: 標準, アーキタイプ: 名("M1505-CB166-型"), 代表カード: BETA, ボード: { メイン: `2 ${ALPHA}\n1 M1505-CB166-Nothing` }, 期待の代表カード: BETA, 期待のボード: { メイン: [`2 ${ALPHA}`] } }));
caseTest("IT-M15-05-167", 新規で代表カード({ no: "167", フォーマット: 標準, アーキタイプ: 型乙, ボード: {}, 期待の代表カード: BETA, 期待のボード: {} }));
caseTest("IT-M15-05-168", 新規で代表カード({ no: "168", フォーマット: 標準, アーキタイプ: 型乙, ボード: { メイン: `2 ${ALPHA}\n3 ${BETA}\n2 ${ALPHA}` }, 期待の代表カード: BETA, 期待のボード: { メイン: [`4 ${ALPHA}`, `3 ${BETA}`] } }));

// ---------------------------------------------------------------- 2026-11-10 に足したケース

// 複製（公開状態=公開でイベント名・開催日が空のデッキ。公開状態は一括編集で公開にした。シード作成時の問題に残る）
caseTest("IT-M15-05-113", 複製して数える("113", "1", 2));

// イベント検索のポップアップの「店舗」（店舗は既存の店舗に読み替えた。シード作成時の問題に残る）
caseTest("IT-M15-05-107", async ({ page, step, expected }) => {
  await login(page);
  const 店舗 = 代えた店舗.get("S-M15-05-EVT-107");
  if (!店舗) throw new Error("店舗甲・乙を読み替えた店舗が控えられていない");
  const [甲] = 店舗;
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); await expect(e.イベント検索画面, "イベント検索の画面").toBeVisible(); });
  await step(4, async () => {
    note(`店舗甲は既存の店舗「${甲}」で代えた。ポップアップの検索ボタンの表示名は「検索」`);
    await e.イベントを検索する({ イベント名: "", 店舗: 甲 });
  });
  await expected(async () => {
    const rows = await e.イベント検索の結果();
    note(`検索結果の1ページ目のイベント: ${rows.map((r) => r.名日).join("、")}`);
    expect.soft(rows.filter((r) => r.名日 === 名("M1505-107-甲大会")).length, "イベントA「M1505-107-甲大会」の行の数").toBe(1);
    expect(rows.some((r) => r.名日 === 名("M1505-107-乙大会")), "イベントB「M1505-107-乙大会」が表示されている").toBe(false);
  });
});

caseTest("IT-M15-05-123", async ({ page, step, expected }) => {
  await login(page);
  const 店舗 = 代えた店舗.get("S-M15-05-STORE-123")?.[0];
  if (!店舗) throw new Error("店舗「M1505-123-店舗」を読み替えた店舗が控えられていない");
  const e = await 新規を開く(page, step);
  await step(3, async () => { await e.イベント検索ボタン.click(); await expect(e.イベント検索画面, "イベント検索の画面").toBeVisible(); });
  let 打った: { 入力補助: boolean; 候補: string[] } = { 入力補助: false, 候補: [] };
  await step(4, async () => {
    note(`店舗「M1505-123-店舗」は既存の店舗「${店舗}」で代えた`);
    打った = await e.店舗に打つ(店舗);
    if (!打った.入力補助) note("「店舗」の欄は入力補助（候補の一覧）の無い、ふつうの選択欄だった。欄に手を置いてキーボードで店舗名を打った");
    else note(`打ったあとの候補: ${打った.候補.join("、")}`);
  });
  await step(5, async () => {
    const 押せた = 打った.入力補助 ? await e.店舗の候補を押す(店舗) : false;
    if (!押せた) {
      note("表示された候補から選べなかった（候補の一覧が無い・一致する候補が無い）ため、選択欄の選択肢から店舗名を選んだ");
      await chooseByLabel(e.イベント検索の店舗, 店舗);
    }
  });
  await expected(async () => {
    expect.soft(打った.候補, "入力に対する候補（入力補助の一覧）").toContain(店舗);
    expect(await e.選ばれた店舗(), "ポップアップの「店舗」で選ばれている店舗").toBe(店舗);
  });
});

// ---------------------------------------------------------------- セッションの有効期限切れ（127〜130）
// 管理画面のセッションの有効期間は、設定を変えていなければ1440秒（シード表）。それを超える1500秒、画面を開いたまま何も操作せずに待つ。

const セッションが切れるまで待つ秒 = 1500;
async function セッションが切れるまで待つ(page: Page): Promise<void> {
  note(`管理画面のセッションの有効期間（設定を変えていなければ1440秒）を超える${セッションが切れるまで待つ秒}秒、画面を開いたまま、ほかのタブでも管理画面を操作せずに待った`);
  await page.waitForTimeout(セッションが切れるまで待つ秒 * 1000);
}

function 期限切れで削除(no: string, 見るもの: "メッセージ" | "遷移"): CaseBody {
  return async ({ page, step, expected }) => {
    test.setTimeout(50 * 60_000);
    await login(page);
    const e = await 検索して開く(page, step, `M1505-${no}-デッキ`);
    await step(3, async () => { await セッションが切れるまで待つ(page); });
    await step(4, async () => { await e.削除する(true); note(`削除を押したあとの表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}（${パス(page)}）`); });
    await expected(async () => {
      if (見るもの === "メッセージ") await expect(page.getByText("セッションがタイムアウトしました。もう一度やり直してください。").first(), "「セッションがタイムアウトしました。もう一度やり直してください。」の表示").toBeVisible();
      else expect(パス(page), "遷移した画面（デッキ検索・一覧画面）").toBe(一覧のパス);
    });
  };
}
caseTest("IT-M15-05-127", 期限切れで削除("127", "メッセージ"));
caseTest("IT-M15-05-128", 期限切れで削除("128", "遷移"));

function 期限切れで複製(no: string, 見るもの: "メッセージ" | "遷移"): CaseBody {
  return async ({ page, step, expected, notes }) => {
    test.setTimeout(50 * 60_000);
    await login(page);
    const e = await 検索して開く(page, step, `M1505-${no}-デッキ`);
    await step(3, async () => { await e.複製の画面を開く(); await e.複製回数.fill("1"); });
    await step(4, async () => { await セッションが切れるまで待つ(page); });
    await step(5, async () => { await e.送信する(e.複製保存ボタン); note(`「複製保存」を押したあとの表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}（${パス(page)}）`); });
    await expected(async () => {
      if (見るもの === "メッセージ") await expect(page.getByText("セッションがタイムアウトしました。もう一度やり直してください。").first(), "「セッションがタイムアウトしました。もう一度やり直してください。」の表示").toBeVisible();
      else {
        expect.soft(パス(page), "遷移した画面（このデッキのデッキ編集画面）").toBe(new URL(adminUrl(`/deck/${notes.get(`〔デッキID-M1505-${no}〕`)}/edit`)).pathname);
        await e.読み込みを待つ();
        expect(await e.デッキ名.inputValue(), "デッキ編集画面のデッキ名").toBe(名(`M1505-${no}-デッキ`));
      }
    });
  };
}
caseTest("IT-M15-05-129", 期限切れで複製("129", "メッセージ"));
caseTest("IT-M15-05-130", 期限切れで複製("130", "遷移"));

// ---------------------------------------------------------------- 連携: 店頭のデッキ検索（136・138・140〜143）
// 名前は前半（「QM1505-00n」「M15-05」）に実行の印を付けている（140 だけは正本の名前のまま。シード作成時の問題に残る）。

const 該当なしの文 = "ご指定の条件に一致するデッキが見つかりませんでした。";

/** デッキ検索TOPを開き、「詳細検索」のモーダルで「クリア」を押してプレイヤー名を入れ、「検索」を押す */
async function 店頭でプレイヤー名を検索する(page: Page, プレイヤー名: string): Promise<void> {
  note("「クリア」「検索」は、デッキ検索TOPの「詳細検索」で開くデッキ詳細検索のモーダルにある。モーダルを開いて操作した");
  await new DeckTopPage(page).開く();
  const m = new DeckSearchModal(page);
  await m.開く();
  await m.クリアする();
  await m.入れる("player", プレイヤー名);
  await m.検索する();
}

/** 管理画面のデッキ一覧で「新規登録」を押し、入力して「新規登録」を押す */
async function 管理画面で新規登録する(page: Page, v: Parameters<デッキ編集画面["入力する"]>[0]): Promise<void> {
  const l = new デッキ一覧(page);
  await l.開く();
  const e = await 新規登録画面を開く(page, l);
  await e.入力する(v);
  await e.送信する(e.新規登録ボタン);
  note(`登録後の表示: ${[...await e.成功の帯(), ...await e.警告(), ...await e.エラーの帯()].join(" / ")}（${パス(page)}）`);
}

caseTest("IT-M15-05-136", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  const 選手 = QM名("QM1505-001-選手");
  await step(1, async () => { await 店頭でプレイヤー名を検索する(page, 選手); });
  await step(2, async () => {
    const r = await 一覧を読む(page);
    expect.soft(r.該当なし, "登録前の一覧の領域の案内").toBe(該当なしの文);
    expect.soft(r.行.map((x) => x.プレイヤー), "登録前の一覧の行").toEqual([]);
  });
  await step(3, async () => { await login(page, M1505_QM); });
  await step(4, async () => {
    await 管理画面で新規登録する(page, {
      デッキ種別: "event", フォーマット: QM名("M15-05-フォーマット"), アーキタイプ: QM名("M15-05-型"), 公開状態: "公開", プレイヤー名: 選手,
      イベント名日: QM名("QM1505-001-大会"), イベント名英: QM名("QM1505-001-Event"), 開催日: "2025/03/10 10:00", 順位: "1", 成績: QM名("QM1505-001-成績"), 参加人数: "24",
    });
  });
  let r: Awaited<ReturnType<typeof 一覧を読む>> = { 行: [], 該当なし: "" };
  await step(5, async () => { await 店頭でプレイヤー名を検索する(page, 選手); r = await 一覧を読む(page); });
  await expected(async () => {
    const hit = r.行.filter((x) => x.プレイヤー === 選手);
    expect(hit.length, `一覧のプレイヤー「${選手}」の行の数`).toBe(1);
    expect.soft(hit[0]?.アーキタイプ, "アーキタイプ").toBe(`${QM名("M15-05-型")}/${rc("QM1505-Type")}`);
    expect.soft(hit[0]?.大会名, "大会名").toBe(QM名("QM1505-001-大会"));
    expect.soft(hit[0]?.成績, "成績").toBe(QM名("QM1505-001-成績"));
    expect.soft(hit[0]?.参加人数, "参加人数").toBe("24");
    expect.soft(hit[0]?.開催日, "開催日").toBe("2025/03/10");
  });
});

caseTest("IT-M15-05-138", async ({ page, step, expected, notes }) => {
  page.setDefaultTimeout(60_000);
  const 選手 = QM名("QM1505-003-選手");
  const id = notes.get("〔デッキID-M1505-003〕");
  await step(1, async () => { await 店頭でプレイヤー名を検索する(page, 選手); });
  await step(2, async () => {
    const r = await 一覧を読む(page);
    expect.soft(r.行.filter((x) => x.プレイヤー === 選手).length, `変更前の一覧のプレイヤー「${選手}」の行の数`).toBe(1);
  });
  await step(3, async () => { await login(page, M1505_QM); });
  const e = await デッキIDで開く(page, step, id, 4);
  await step(6, async () => {
    await chooseByLabel(e.公開状態, "非公開");
    await e.送信する(e.更新ボタン);
    note(`更新後の表示: ${[...await e.成功の帯(), ...await e.エラーの帯()].join(" / ")}`);
  });
  let r: Awaited<ReturnType<typeof 一覧を読む>> = { 行: [], 該当なし: "" };
  await step(7, async () => { await 店頭でプレイヤー名を検索する(page, 選手); r = await 一覧を読む(page); });
  await expected(async () => {
    expect.soft(r.該当なし, "一覧の領域の案内").toBe(該当なしの文);
    expect(r.行.some((x) => x.プレイヤー === 選手), `一覧にプレイヤー「${選手}」の行が表示されている`).toBe(false);
  });
});

caseTest("IT-M15-05-140", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  const 選手 = "QM1505-005-選手";
  const 開く = async () => {
    const top = new DeckTopPage(page);
    await top.開く();
    const st = await new OthersListPage(page).開く(top);
    note(`その他デッキ一覧の応答: HTTP ${st}`);
  };
  await step(1, async () => { await 開く(); });
  await step(2, async () => {
    const r = await 一覧を読む(page);
    expect.soft(r.該当なし, "登録前の一覧の領域の案内").toBe(該当なしの文);
    expect.soft(r.行.length, "登録前の一覧の行の数").toBe(0);
  });
  await step(3, async () => { await login(page, M1505_QM); });
  await step(4, async () => {
    await 管理画面で新規登録する(page, {
      デッキ種別: "event", フォーマット: "QM1505-005-フォーマット", アーキタイプ: "QM1505-005-型", 公開状態: "公開", プレイヤー名: 選手,
      イベント名日: "QM1505-005-大会", イベント名英: "QM1505-005-Event", 開催日: "2025/03/10 10:00", 順位: "1", 成績: "QM1505-005-成績", 参加人数: "30",
    });
  });
  let r: Awaited<ReturnType<typeof 一覧を読む>> = { 行: [], 該当なし: "" };
  await step(5, async () => { await 開く(); r = await 一覧を読む(page); });
  await expected(async () => {
    const hit = r.行.filter((x) => x.プレイヤー === 選手);
    expect(hit.length, `その他デッキ一覧のプレイヤー「${選手}」の行の数`).toBe(1);
    expect.soft(hit[0]?.アーキタイプ, "アーキタイプ").toBe("QM1505-005-型/QM1505-005-Type");
    expect.soft(hit[0]?.大会名, "大会名").toBe("QM1505-005-大会");
    expect.soft(hit[0]?.成績, "成績").toBe("QM1505-005-成績");
    expect.soft(hit[0]?.参加人数, "参加人数").toBe("30");
    expect.soft(hit[0]?.開催日, "開催日").toBe("2025/03/10");
  });
});

/** 指定の時刻から秒数が過ぎるまで待つ（キャッシュの保持時間が過ぎるのを待つ） */
async function 時刻から待つ(page: Page, 起点: number, 秒: number, 何から: string): Promise<void> {
  const rest = 起点 + 秒 * 1000 - Date.now();
  note(`${何から}（${new Date(起点).toISOString()}）から${秒}秒が過ぎるまで、さらに${Math.max(0, Math.ceil(rest / 1000))}秒待った`);
  if (rest > 0) await page.waitForTimeout(rest);
}

/** メタゲーム一覧の行から、アーキタイプ名ごとのデッキ数・使用率を引く */
const 行の値 = (rows: { 名前: string; デッキ数: string; 使用率: string }[], 名前: string) => rows.find((x) => x.名前 === 名前);

caseTest("IT-M15-05-141", async ({ page, step, expected, notes }) => {
  test.setTimeout(100 * 60_000);
  page.setDefaultTimeout(60_000);
  const fid = notes.get("〔フォーマットID-M1505-006〕");
  const 甲 = QM名("QM1505-006-型甲"), 乙 = QM名("QM1505-006-型乙");
  const m = new MetagamePage(page);
  let 起点 = 0;
  await step(1, async () => { await m.開く(fid); await m.読み込みを待つ(); 起点 = Date.now(); });
  await step(2, async () => {
    const rows = await m.行();
    expect.soft(`${行の値(rows, 甲)?.デッキ数}・${行の値(rows, 甲)?.使用率}`, `登録前の「${甲}」のデッキ数・使用率`).toBe("1・50.00%");
    expect.soft(`${行の値(rows, 乙)?.デッキ数}・${行の値(rows, 乙)?.使用率}`, `登録前の「${乙}」のデッキ数・使用率`).toBe("1・50.00%");
  });
  await step(3, async () => { await login(page, M1505_QM); });
  await step(4, async () => {
    await 管理画面で新規登録する(page, {
      デッキ種別: "event", フォーマット: QM名("QM1505-006-フォーマット"), アーキタイプ: 甲, 公開状態: "公開", プレイヤー名: QM名("QM1505-006-選手丙"),
      イベント名日: QM名("QM1505-006-大会"), イベント名英: QM名("QM1505-006-Event"), 開催日: 五日前の10時(), 順位: "3", 成績: QM名("QM1505-006-成績丙"), 参加人数: "20",
    });
  });
  await step(5, async () => { await 時刻から待つ(page, 起点, 3601, "手順1でメタゲーム一覧を表示した時刻"); });
  let rows: Awaited<ReturnType<MetagamePage["行"]>> = [];
  await step(6, async () => { await m.開く(fid); await m.読み込みを待つ(); rows = await m.行(); });
  await expected(async () => {
    expect.soft(行の値(rows, 甲)?.デッキ数, `「${甲}」のデッキ数`).toBe("2");
    expect.soft(行の値(rows, 甲)?.使用率, `「${甲}」の使用率`).toBe("66.67%");
    expect.soft(行の値(rows, 乙)?.デッキ数, `「${乙}」のデッキ数`).toBe("1");
    expect(行の値(rows, 乙)?.使用率, `「${乙}」の使用率`).toBe("33.33%");
  });
});

caseTest("IT-M15-05-142", async ({ page, step, expected, notes }) => {
  test.setTimeout(100 * 60_000);
  page.setDefaultTimeout(60_000);
  const fid = notes.get("〔フォーマットID-M1505-007〕");
  const カード = QM名("QM1505-007-カード");
  const rk = new UsageRankingPage(page);
  let 起点 = 0;
  await step(1, async () => { await new MetagamePage(page).開く(fid); await rk.入口を押す(); });
  await step(2, async () => {
    await rk.切替を押す("スペル");
    起点 = Date.now();
    const rows = await rk.件を読む("スペル");
    expect.soft(`${rows[0]?.名前}・${rows[0]?.枚数}`, "登録前のスペルのランキングの1位（カード名・枚数）").toBe(`${カード}・4`);
  });
  await step(3, async () => { await login(page, M1505_QM); });
  await step(4, async () => {
    await 管理画面で新規登録する(page, {
      デッキ種別: "event", フォーマット: QM名("QM1505-007-フォーマット"), アーキタイプ: QM名("QM1505-007-型"), 公開状態: "公開", プレイヤー名: QM名("QM1505-007-選手乙"),
      イベント名日: QM名("QM1505-007-大会"), イベント名英: QM名("QM1505-007-Event"), 開催日: 五日前の10時(), 順位: "2", 成績: QM名("QM1505-007-成績乙"), 参加人数: "20",
      メイン: `3 ${カード}`,
    });
  });
  await step(5, async () => { await 時刻から待つ(page, 起点, 3601, "手順2でスペルのランキングを表示した時刻"); });
  let rows: Awaited<ReturnType<UsageRankingPage["件を読む"]>> = [];
  await step(6, async () => {
    await 採用枚数ランキングを開く(page, fid);
    await rk.読み込みを待つ();
    await rk.切替を押す("スペル");
    rows = await rk.件を読む("スペル");
  });
  await expected(async () => {
    expect.soft(rows[0]?.名前, "スペルのランキングの1位のカード").toBe(カード);
    expect(rows[0]?.枚数, `1位（${カード}）の枚数`).toBe(7);
  });
});

caseTest("IT-M15-05-143", async ({ page, step, expected }) => {
  test.setTimeout(100 * 60_000);
  page.setDefaultTimeout(60_000);
  const fmt = QM名("QM1505-008-フォーマット");
  const 甲 = QM名("QM1505-008-型甲"), 乙 = QM名("QM1505-008-型乙");
  const top = new DeckTopPage(page);
  const 数 = (a: { 名前: string; デッキ数: string }[], 名前: string) => a.find((x) => x.名前 === 名前)?.デッキ数;
  let 起点 = 0;
  await step(1, async () => {
    await top.開く();
    起点 = Date.now();
    const a = await top.アーキタイプ(fmt);
    expect.soft(数(a, 甲), `登録前の「${甲}」のデッキ数`).toBe("デッキ数：1");
    expect.soft(数(a, 乙), `登録前の「${乙}」のデッキ数`).toBe("デッキ数：1");
  });
  await step(2, async () => { await login(page, M1505_QM); });
  await step(3, async () => {
    await 管理画面で新規登録する(page, {
      デッキ種別: "event", フォーマット: fmt, アーキタイプ: 甲, 公開状態: "公開", プレイヤー名: QM名("QM1505-008-選手丙"),
      イベント名日: QM名("QM1505-008-大会"), イベント名英: QM名("QM1505-008-Event"), 開催日: 五日前の10時(), 順位: "3", 成績: QM名("QM1505-008-成績丙"), 参加人数: "20",
    });
  });
  await step(4, async () => { await 時刻から待つ(page, 起点, 3601, "手順1でデッキ検索TOPを表示した時刻"); });
  let a: { 名前: string; デッキ数: string }[] = [];
  await step(5, async () => { await top.開く(); a = await top.アーキタイプ(fmt); });
  await expected(async () => {
    expect.soft(数(a, 甲), `「${fmt}」のメタゲームの区画の「${甲}」のデッキ数`).toBe("デッキ数：2");
    expect(数(a, 乙), `「${fmt}」のメタゲームの区画の「${乙}」のデッキ数`).toBe("デッキ数：1");
  });
});

