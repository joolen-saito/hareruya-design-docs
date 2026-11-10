/** M14-08 カードセット詳細(登録・編集・削除) の続き（編集・削除・収録カード・画像・一覧への戻り・連携）。正本: cases/M14-08_test_cases.tsv */
import { test, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { loginAdmin } from "../../lib/session";
import { カードセットの値, 名称のカードセット件数 } from "../../db/m14_08_cardset";
import { カードセットの件数 } from "../../db/m14_06_cardset";
import { CardsetDetailPage } from "../../pages/admin/m14_08_cardset_detail";
import { CardsetListPage } from "../../pages/admin/m14_06_cardset_list";
import { MainNavPage } from "../../pages/front/f02_01_nav";
import { M1408_ADMIN, M1408L_ADMIN, 画像 } from "../../seeds/m14-08";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 長い = (c: string, n: number) => c.repeat(n);
const idOf = (url: string) => /\/cardset\/(\d+)\/edit/.exec(url)?.[1] ?? "";
const 保存された = async (page: Page) => page.locator(".alert-success").first().isVisible();

// ---------------------------------------------------------------------------
// 編集画面の表示・登録
// ---------------------------------------------------------------------------

caseTest("IT-M14-08-003", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  let 更新 = -1;
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-003〕")); });
  await step(2, async () => { 更新 = await d.操作部.locator("button, a, input[type=submit]").filter({ hasText: /更新/ }).count(); });
  await expected(async () => {
    expect.soft(更新, "「更新」ボタンの数").toBe(0);
    await expect.soft(d.登録ボタン, "保存操作部には「登録」ボタンがある").toBeVisible();
  });
});

caseTest("IT-M14-08-006", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const ブロックID = notes.get("〔カードセットブロックID-M1408-共有〕");
  const 名 = rc("新規カードセットA");
  let ブロック = "";
  let r = { sent: false, url: "", status: null as number | null };
  let id = "";
  let 値: ReturnType<typeof カードセットの値> = null;
  let 件数 = -1;
  await step(1, async () => { await d.登録画面を開く(); });
  await step(2, async () => {
    ブロック = (await d.ブロック名(ブロックID)) ?? "";
    note(`ブロック選択の「試験ブロック」は共有のマスタに足さない方針のため、既存のブロック「${ブロック}」を選んだ`);
    await d.入力する({ 名日: 名, 名英: "New Card Set A", 略称: "NCSA", ブロック, リリース日: "2026-09-02", 特殊セット: true });
  });
  await step(3, async () => { r = await d.登録を押す(); id = idOf(r.url); });
  await step(4, async () => { 値 = id ? カードセットの値(id) : null; 件数 = 名称のカードセット件数(名); });
  await expected(async () => {
    expect.soft(id, "登録後のカードセットID（編集画面のアドレス）").not.toBe("");
    expect.soft(件数, "入力した名称のカードセットの件数").toBe(1);
    expect.soft([値?.名日, 値?.名英, 値?.略称, 値?.ブロック, 値?.リリース日, 値?.特殊セット], "名称・英語名・略称・ブロック・リリース日・特殊セットフラグ")
      .toEqual([名, "New Card Set A", "NCSA", ブロック, "2026-09-02", true]);
  });
});

caseTest("IT-M14-08-013", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-013〕");
  const ブロックID = notes.get("〔カードセットブロックID-M1408-共有〕");
  const 名 = rc("更新後カードセット");
  let ブロック = "";
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => {
    ブロック = (await d.ブロック名(ブロックID)) ?? "";
    note(`ブロック選択の「試験ブロック」は共有のマスタに足さない方針のため、既存のブロック「${ブロック}」を選んだ`);
    await d.入力する({ 名日: 名, 名英: "Updated Card Set", 略称: "UPDATED", ブロック, リリース日: "2026-10-01", 特殊セット: true });
  });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft([値?.名日, 値?.名英, 値?.略称, 値?.ブロック, 値?.リリース日, 値?.特殊セット], "名称・英語名・略称・ブロック・リリース日・特殊セットフラグ")
      .toEqual([名, "Updated Card Set", "UPDATED", ブロック, "2026-10-01", true]);
    expect.soft(値?.シンボル画像 ?? null, "シンボル画像（送らないので変わらない）").toBeNull();
  });
});

caseTest("IT-M14-08-014", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-014〕");
  const 名 = rc("任意項目空更新");
  let 更新前 = "";
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); 更新前 = (await d.f("Cardsetblock").locator("option:checked").innerText()).trim(); });
  await step(2, async () => { await d.入力する({ 名日: 名, 名英: "Optional Empty Update", 略称: "OEU", ブロック: "未指定", リリース日: "2026-10-02", 特殊セット: false }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(更新前, "更新前に選ばれていたブロック（未指定でない）").not.toBe("未指定");
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft([値?.名日, 値?.名英, 値?.略称, 値?.リリース日], "名称・英語名・略称・リリース日").toEqual([名, "Optional Empty Update", "OEU", "2026-10-02"]);
    expect.soft(値?.ブロック ?? null, "ブロック選択（未指定）").toBeNull();
    expect.soft(値?.特殊セット, "特殊セットフラグ（未選択）").toBe(false);
  });
});

caseTest("IT-M14-08-016", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const A = notes.get("〔カードセットID-M1408-016A〕");
  let r = { sent: false, url: "", status: null as number | null };
  let カード: string[] = [];
  await step(1, async () => { await d.編集画面を開く(A); });
  await step(2, async () => { await d.f("nameJp").fill(""); });
  await step(3, async () => { r = await d.登録を押す(); if (!r.sent) note("ブラウザの入力チェック（必須の欄）が送信を止めた"); });
  await step(4, async () => { カード = await d.収録カードの名前(); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(カード.some((t) => t.includes(rc("収録カードA"))), "収録カードリストに「収録カードA」が表示される").toBe(true);
  });
});

caseTest("IT-M14-08-017", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-017〕");
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 名日: 長い("あ", 64), 名英: 長い("A", 64), 略称: 長い("B", 50) }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft([値?.名日.length, 値?.名英.length, 値?.略称.length], "名称・英語名・略称の文字数").toEqual([64, 64, 50]);
    expect.soft([値?.名日, 値?.名英, 値?.略称], "名称・英語名・略称").toEqual([長い("あ", 64), 長い("A", 64), 長い("B", 50)]);
  });
});

caseTest("IT-M14-08-019", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-019〕");
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 名日: "カードSet１", 名英: "Cardセット1" }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft([値?.名日, 値?.名英], "名称・英語名（半角・全角を含む）").toEqual(["カードSet１", "Cardセット1"]);
  });
});

caseTest("IT-M14-08-020", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-020〕");
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 略称: "SET-01_#" }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(値?.略称, "略称").toBe("SET-01_#");
  });
});

caseTest("IT-M14-08-024", async ({ page, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  let 形式 = "";
  await step(1, async () => { await d.登録画面を開く(); });
  await step(2, async () => {
    形式 = (await d.f("releaseDate").getAttribute("type")) ?? "";
    await d.f("releaseDate").click();
    note(`リリース日はブラウザ標準の日付入力（種類: ${形式}）。カレンダーの部品は自動操作できないので、日付欄を押して開いたうえで日付を直接入れて選んだことにした`);
  });
  await step(3, async () => { await d.f("releaseDate").fill("2026-09-02"); });
  await expected(async () => { await expect.soft(d.f("releaseDate"), "リリース日（2026/09/02）").toHaveValue("2026-09-02"); });
});

caseTest("IT-M14-08-026", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-026〕");
  const 名 = rc("編集遷移確認セット");
  let r = { sent: false, url: "", status: null as number | null };
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 名日: 名 }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(new URL(r.url).pathname.endsWith(`/cardset/${id}/edit`), "遷移先が保存したカードセットの詳細（編集・削除）画面").toBe(true);
    expect.soft(await 保存された(page), "保存の完了メッセージが表示される").toBe(true);
    await expect.soft(d.f("nameJp"), "表示されたカードセット名日本語").toHaveValue(名);
  });
});

caseTest("IT-M14-08-027", async ({ page, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const list = new CardsetListPage(page);
  const d = new CardsetDetailPage(page);
  let 開いたID = "";
  let status: number | null = null;
  await step(1, async () => { await list.open(); });
  await step(2, async () => {
    const row = list.行すべて.first();
    await list.操作を開く(row);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), list.編集(row).click()]);
    開いたID = idOf(page.url());
    expect(開いたID, "編集リンクで開いたカードセットID").not.toBe("");
    note("「登録済みカードセットの編集リンク」は、一覧の先頭の行のものを開いた");
  });
  await step(3, async () => { status = await d.編集画面のアドレスを開く("999999"); });
  await expected(async () => {
    expect.soft(status, "HTTP の状態").toBe(404);
    expect.soft(await d.f("nameJp").count(), "カードセット詳細（編集・削除）画面の入力欄の数").toBe(0);
  });
});

caseTest("IT-M14-08-028", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-028〕");
  let 消した = 0;
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 名日: "トークン欠落更新" }); });
  await step(3, async () => { 消した = await d.トークンを削除する(); });
  await step(4, async () => { r = await d.登録を押す(); });
  await step(5, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(消した, "削除したなりすまし対策トークンの入力要素の数").toBeGreaterThan(0);
    expect.soft(値?.名日, "カードセット名日本語（更新されない）").toBe(rc("編集前カードセット-028"));
  });
});

caseTest("IT-M14-08-029", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-029〕");
  let 変えた = 0;
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 名日: "トークン改ざん更新" }); });
  await step(3, async () => { 変えた = await d.トークンを書き換える("invalid-token"); });
  await step(4, async () => { r = await d.登録を押す(); });
  await step(5, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(変えた, "書き換えたなりすまし対策トークンの入力要素の数").toBeGreaterThan(0);
    expect.soft(値?.名日, "カードセット名日本語（更新されない）").toBe(rc("編集前カードセット-029"));
  });
});

caseTest("IT-M14-08-030", async ({ page, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const 名 = rc("画像登録セット");
  let r = { sent: false, url: "", status: null as number | null };
  let id = "";
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.登録画面を開く(); });
  await step(2, async () => { await d.入力する({ 名日: 名, 名英: "Image Set", 略称: "IMAGE", リリース日: "2026-09-02" }); });
  await step(3, async () => { await d.入力する({ シンボル画像: 画像.緑 }); });
  await step(4, async () => { r = await d.登録を押す(); id = idOf(r.url); });
  await step(5, async () => { 値 = id ? カードセットの値(id) : null; });
  await expected(async () => {
    expect.soft(id, "登録後のカードセットID").not.toBe("");
    expect.soft(値?.シンボル画像 ?? "", "シンボル画像の値に、アップロードした画像のファイル名「new-symbol.png」がある").toContain("new-symbol.png");
  });
});

caseTest("IT-M14-08-031", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-031〕");
  const 名 = rc("画像維持セット");
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.入力する({ 名日: 名 }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(値?.名日, "カードセット名日本語（更新された）").toBe(名);
    expect.soft(値?.シンボル画像, "シンボル画像の値（変わらない）").toBe("symbol.png-031");
  });
});

caseTest("IT-M14-08-032", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-032〕");
  let 前: Buffer | null = null;
  let 後: Buffer | null = null;
  let r = { sent: false, url: "", status: null as number | null };
  await step(1, async () => { await d.編集画面を開く(id); 前 = await d.シンボル画像の中身(); });
  await step(2, async () => { await d.入力する({ シンボル画像: 画像.赤 }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { await d.編集画面を開く(id); 後 = await d.シンボル画像の中身(); });
  await expected(async () => {
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(前 !== null && 前.equals(readFileSync(画像.青)), "更新前に表示されていた画像は青色の画像").toBe(true);
    expect.soft(後 !== null && 後.equals(readFileSync(画像.赤)), "更新後に表示される画像は赤色の画像").toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 収録カード
// ---------------------------------------------------------------------------

caseTest("IT-M14-08-033", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  let カード: string[] = [];
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-033A〕")); });
  await step(2, async () => { カード = await d.収録カードの名前(); });
  await expected(async () => {
    expect.soft(カード.some((t) => t.includes(rc("収録カードA-033"))), "「収録カードA-033」が表示される").toBe(true);
    expect.soft(カード.some((t) => t.includes(rc("他セットカードB-033"))), "他カードセットの「他セットカードB-033」が表示される").toBe(false);
  });
});

caseTest("IT-M14-08-034", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const カードID = notes.get("〔カードID-M1408-034A〕");
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-034A〕")); });
  await step(2, async () => {
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), d.収録カードを探す(rc("収録カードA")).first().click()]);
  });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname.endsWith(`/card/${カードID}/edit`), "遷移先が「収録カードA」のカード詳細（編集・削除）画面").toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 削除
// ---------------------------------------------------------------------------

function 一覧のアドレスか(url: string): boolean { return /\/cardset(\/page\/\d+)?$/.test(new URL(url).pathname); }

caseTest("IT-M14-08-035", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-035〕");
  let 件数 = -1;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { await d.実行を押す(); });
  await step(4, async () => { 件数 = カードセットの件数(id); });
  await expected(async () => { expect.soft(件数, "カードセットのレコードの件数").toBe(0); });
});

caseTest("IT-M14-08-036", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  let r = { status: null as number | null, url: "" };
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-036〕")); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { r = await d.実行を押す(); });
  await expected(async () => {
    expect.soft(一覧のアドレスか(r.url), "遷移先がカードセット一覧画面のアドレス").toBe(true);
    await expect.soft(page.locator("#admin_cardset_download_by_set"), "カードセット一覧画面").toBeVisible();
  });
});

caseTest("IT-M14-08-037", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const list = new CardsetListPage(page);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-037〕");
  let 対象のページ: number | null = null;
  let r = { status: null as number | null, url: "" };
  await step(1, async () => { await list.open(); await list.件数を選ぶ(10); await list.並び順を選ぶ("リリース日（降順）"); });
  await step(2, async () => {
    対象のページ = await list.行を探す(() => list.行(id), "最後から");
    expect(対象のページ, "印つきのカードセットが出る一覧のページ番号").not.toBeNull();
    expect(対象のページ ?? 0, "2ページ目以降であること").toBeGreaterThanOrEqual(2);
    note(`正本は2ページ目を開くが、共有の一覧では件数が決まらないので、リリース日が最も古い印つきのセットが出る最後のページ（${対象のページ}ページ目）を開いた`);
  });
  await step(3, async () => {
    const row = list.行(id);
    await list.操作を開く(row);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), list.編集(row).click()]);
  });
  await step(4, async () => { await d.削除を押す(); });
  await step(5, async () => { r = await d.実行を押す(); });
  await expected(async () => {
    expect.soft(new URL(r.url).pathname.endsWith(`/cardset/page/${対象のページ}`), `遷移先が一覧の${対象のページ}ページ目のアドレス`).toBe(true);
    await expect.soft(page.locator("#admin_cardset_download_by_set"), "カードセット一覧画面").toBeVisible();
  });
});

caseTest("IT-M14-08-038", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-038〕");
  let 件数 = -1;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { await d.実行を押す(); });
  await step(4, async () => { 件数 = カードセットの件数(id); });
  await expected(async () => { expect.soft(件数, "収録カードのあるカードセットのレコードの件数（削除されない）").toBe(1); });
});

caseTest("IT-M14-08-039", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  let r = { status: null as number | null, url: "" };
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-039〕")); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { r = await d.実行を押す(); });
  await expected(async () => {
    expect.soft(一覧のアドレスか(r.url), "遷移先がカードセット一覧画面のアドレス").toBe(true);
    await expect.soft(page.locator("#admin_cardset_download_by_set"), "カードセット一覧画面").toBeVisible();
  });
});

caseTest("IT-M14-08-040", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-040〕");
  let 元 = "";
  let r = { status: null as number | null, url: "" };
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { 元 = await d.実行の送信先(); await d.実行の送信先を書き換える(元.replace(`/cardset/${id}/delete`, "/cardset//delete")); });
  await step(4, async () => { r = await d.実行を押す(); });
  await expected(async () => {
    expect.soft(元.includes(`/cardset/${id}/delete`), "書き換える前の送信先にカードセットIDがある").toBe(true);
    expect.soft(r.status, "HTTP の状態").toBe(404);
  });
});

caseTest("IT-M14-08-041", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-041〕");
  let 元 = "";
  let r = { status: null as number | null, url: "" };
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { 元 = await d.実行の送信先(); await d.実行の送信先を書き換える(元.replace(`/cardset/${id}/delete`, "/cardset/999999/delete")); });
  await step(4, async () => { r = await d.実行を押す(); });
  await expected(async () => {
    expect.soft(元.includes(`/cardset/${id}/delete`), "書き換える前の送信先にカードセットIDがある").toBe(true);
    expect.soft(r.status, "HTTP の状態").toBe(404);
  });
});

caseTest("IT-M14-08-053", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const list = new CardsetListPage(page);
  let r = { status: null as number | null, url: "" };
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-053〕")); });
  await step(2, async () => { await d.削除を押す(); });
  await step(3, async () => { r = await d.実行を押す(); });
  await expected(async () => {
    expect.soft(new URL(r.url).pathname.endsWith("/cardset"), "遷移先が一覧の1ページ目のアドレス（ページ番号が付かない）").toBe(true);
    await expect.soft(page.locator("#admin_cardset_download_by_set"), "カードセット一覧画面").toBeVisible();
    expect.soft(await list.現在のページ番号(), "表示されているページ番号").toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 一覧の表示条件の保持
// ---------------------------------------------------------------------------

caseTest("IT-M14-08-043", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const list = new CardsetListPage(page);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-043〕");
  await step(1, async () => { await list.open(); await list.件数を選ぶ(50); await list.並び順を選ぶ("セット英名（昇順）"); });
  await step(2, async () => {
    const row = list.行(id);
    await expect(row, "印つきのカードセットの行（セット英名の昇順の1ページ目）").toHaveCount(1);
    await list.操作を開く(row);
    await Promise.all([page.waitForNavigation({ waitUntil: "load" }), list.編集(row).click()]);
  });
  await step(3, async () => { await d.カードセット管理を押す(); });
  await expected(async () => {
    await expect.soft(page.locator("#admin_cardset_download_by_set"), "カードセット一覧画面").toBeVisible();
    expect.soft((await list.表示件数欄.locator("option:checked").innerText()).replace(/\s+/g, ""), "表示件数").toBe("50件");
    expect.soft((await list.並び順欄.locator("option:checked").innerText()).replace(/\s+/g, ""), "並び順").toBe("セット英名（昇順）");
  });
});

// ---------------------------------------------------------------------------
// シンボル画像の欄
// ---------------------------------------------------------------------------

caseTest("IT-M14-08-050", async ({ page, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  let 本文 = "";
  await step(1, async () => { await d.登録画面を開く(); });
  await step(2, async () => { 本文 = (await d.フォーム.innerText()).replace(/\s+/g, " "); });
  await expected(async () => { expect.soft(本文.includes("画像未登録"), "「画像未登録」のラベルが表示される").toBe(false); });
});

caseTest("IT-M14-08-051", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-051〕")); });
  await step(2, async () => { await d.フォーム.scrollIntoViewIfNeeded(); });
  await expected(async () => { await expect.soft(d.画像未登録の表示, "「画像未登録」のラベル").toBeVisible(); });
});

caseTest("IT-M14-08-052", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  await step(1, async () => { await d.編集画面を開く(notes.get("〔カードセットID-M1408-052〕")); });
  await step(2, async () => { await d.フォーム.scrollIntoViewIfNeeded(); });
  await expected(async () => {
    expect.soft(await d.シンボル画像.count(), "シンボル画像の表示の数").toBe(0);
    await expect.soft(d.フォーム, "カードセット詳細（編集・削除）画面が表示されている").toBeVisible();
  });
});

caseTest("IT-M14-08-055", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-055〕");
  let 前: ReturnType<typeof カードセットの値> = null;
  let 後: ReturnType<typeof カードセットの値> = null;
  let r = { sent: false, url: "", status: null as number | null };
  await step(1, async () => { await d.編集画面を開く(id); 前 = カードセットの値(id); });
  await step(2, async () => { await d.入力する({ シンボル画像: 画像.追加用 }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { 後 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(前?.シンボル画像 ?? null, "更新前のシンボル画像の値（画像なし）").toBeNull();
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(後?.シンボル画像 ?? null, "更新後のシンボル画像の値（設定された）").not.toBeNull();
  });
});

caseTest("IT-M14-08-056", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const id = notes.get("〔カードセットID-M1408-056〕");
  let 消した = 0;
  let r = { sent: false, url: "", status: null as number | null };
  let 値: ReturnType<typeof カードセットの値> = null;
  let 再表示 = false;
  await step(1, async () => { await d.編集画面を開く(id); });
  await step(2, async () => { await d.f("nameJp").fill(""); });
  await step(3, async () => {
    消した = await d.トークンを削除する();
    await d.入力チェックを外す();
    note("名称が空のままだとブラウザの入力チェックが送信を止めるので、なりすまし対策トークンの確かめを見るため、開発者ツールでの操作の代わりに入力チェックを外してから送った");
  });
  await step(4, async () => {
    r = await d.登録を押す();
    再表示 = (await d.f("nameJp").count()) > 0;
  });
  await step(5, async () => { 値 = カードセットの値(id); });
  await expected(async () => {
    expect.soft(消した, "削除したなりすまし対策トークンの入力要素の数").toBeGreaterThan(0);
    expect.soft(r.sent, "更新の要求が送信された").toBe(true);
    expect.soft(r.status, "HTTP の状態（アクセス拒否）").toBe(403);
    expect.soft(再表示, "保存に失敗した旨の入力画面の再表示").toBe(false);
    expect.soft(値?.名日, "カードセット名日本語（変わらない）").toBe(rc("M1408-056-A"));
  });
});

caseTest("IT-M14-08-057", async ({ page, step, expected }) => {
  await loginAdmin(page, M1408_ADMIN);
  const d = new CardsetDetailPage(page);
  const 名 = rc("新規画像なし-M1408CB057");
  let r = { sent: false, url: "", status: null as number | null };
  await step(1, async () => { await d.登録画面を開く(); });
  await step(2, async () => { await d.入力する({ 名日: 名, 名英: "New NoImage M1408CB057", 略称: "M1408-CB057", リリース日: "2026-09-03" }); });
  await step(3, async () => { r = await d.登録を押す(); });
  await step(4, async () => { await d.フォーム.scrollIntoViewIfNeeded(); });
  await expected(async () => {
    expect.soft(idOf(r.url), "登録後に開いた編集画面のカードセットID").not.toBe("");
    expect.soft(await d.シンボル画像.count(), "シンボル画像の表示の数").toBe(0);
    await expect.soft(d.画像未登録の表示, "「画像未登録」のラベル").toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// 連携（本店ECTOPのカードセット選択メニュー）
// ---------------------------------------------------------------------------

caseTest("IT-M14-08-046", async ({ page, step, expected }) => {
  await loginAdmin(page, M1408L_ADMIN);
  const d = new CardsetDetailPage(page);
  const nav = new MainNavPage(page);
  const 名 = rc("LinkSet001");
  let id = "";
  let 件数 = -1;
  let 表示 = "";
  let 値 = "";
  await step(1, async () => { await loginAdmin(page, M1408L_ADMIN); });
  await step(2, async () => { await d.登録画面を開く(); });
  await step(3, async () => { await d.入力する({ 名日: 名, 名英: rc("LinkSet001"), 略称: rc("LNK001"), リリース日: "2026-10-01" }); });
  await step(4, async () => { const r = await d.登録を押す(); id = idOf(r.url); });
  await step(5, async () => { await nav.ECTOPを開く("ja"); });
  await step(6, async () => {
    await nav.カードセット選択メニュー().click();
    件数 = await nav.カードセットの選択肢の名前(名).count();
    if (件数 > 0) { await nav.カードセットの選択肢の名前(名).first().click(); 表示 = ((await nav.カードセットの表示().innerText()) ?? "").trim(); 値 = await nav.選ばれたカードセット().inputValue(); }
  });
  await expected(async () => {
    expect.soft(id, "登録したカードセットID").not.toBe("");
    expect.soft(件数, "選択肢に登録したカードセット（LinkSet001）がある数").toBe(1);
    expect.soft(表示, "選んだあとの表示").toBe(名);
    expect.soft(値, "選ばれたカードセットの値（登録したカードセットID）").toBe(id);
  });
});

caseTest("IT-M14-08-047", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1408L_ADMIN);
  const d = new CardsetDetailPage(page);
  const nav = new MainNavPage(page);
  const id = notes.get("〔カードセットID-M1408-047〕");
  const 名 = rc("LinkDelSet002");
  let 前 = -1;
  let 後 = -1;
  await step(1, async () => { await loginAdmin(page, M1408L_ADMIN); });
  await step(2, async () => { await nav.ECTOPを開く("ja"); });
  await step(3, async () => { await nav.カードセット選択メニュー().click(); 前 = await nav.カードセットの選択肢の名前(名).count(); expect(前, "削除前の選択肢にある数").toBe(1); });
  await step(4, async () => { await d.編集画面を開く(id); });
  await step(5, async () => { await d.削除を押す(); });
  await step(6, async () => { await d.実行を押す(); });
  await step(7, async () => { await nav.ECTOPを開く("ja"); });
  await step(8, async () => { await nav.カードセット選択メニュー().click(); 後 = await nav.カードセットの選択肢の名前(名).count(); });
  await expected(async () => {
    expect.soft(前, "削除前の選択肢にある数").toBe(1);
    expect.soft(後, "削除後の選択肢にある数").toBe(0);
    expect.soft(カードセットの件数(id), "カードセットのレコードの件数").toBe(0);
  });
});
