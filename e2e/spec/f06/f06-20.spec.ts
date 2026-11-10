/**
 * F06-20 配送先新規登録・変更（お届け先）。正本: cases/F06-20_test_cases.tsv
 * テストデータの読み替え（依頼者の方針 2026-11-10）は seeds/f06-20.ts の先頭と、各シードの注記（シード作成時の問題）に残す。
 * 記録 review/F06-20_progress_2026-11-04.md（029）。ほかのケースは 2026-11-10 に実装。
 */
import { Browser, Page, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { 会員の配送先の件数, 配送先の状態 } from "../../db/f06_20";
import { caseTest, CaseBody, CaseCtx, expect } from "../../lib/case";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { openEditFromResult, searchCustomer } from "../../pages/admin/f06_customer";
import { お届け先の行, 住所リンクを押す, 配送先編集の値 } from "../../pages/admin/f06_20_delivery";
import { DeliveryPage, 一覧のパス, 新規のパス, 編集のパス } from "../../pages/front/f06_20_delivery";
import { 会員としてログインする } from "../../pages/front/f06_18_change";
import { LoginPage } from "../../pages/front/f06_03_login";
import { PC_ADMIN, 会員 } from "../../seeds/f06-20";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 数字だけ = (s: string) => s.replace(/\D/g, "");
const 空白をそろえる = (s: string) => s.replace(/[\s　]+/g, " ").trim();

/** 事前準備の「新規ブラウザセッションで本店の日本語ページを開き、…でログインする」 */
async function ログインする(page: Page, key: string): Promise<DeliveryPage> {
  const m = 会員(key);
  await page.goto(`${BASE_URL}/ja/`, { timeout: 60_000 });
  await page.waitForLoadState("load");
  await 会員としてログインする(page, m.メール, m.パスワード);
  return new DeliveryPage(page);
}
const 配送先ID = (ctx: CaseCtx, 呼び名: string) => ctx.notes.get(呼び名);

// ---------------------------------------------------------------------------
// 一覧の表示・パンくず・上限・ボタン
// ---------------------------------------------------------------------------
caseTest("IT-F06-20-001", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-001");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => {
    await expect(d.会員情報住所の枠, "会員情報住所の枠").toBeVisible({ timeout: 30_000 });
    await expect(d.カード("勤務先-001"), "登録配送先の枠").toBeVisible({ timeout: 30_000 });
  });
  await ctx.expected(async () => {
    const 会員枠 = d.会員情報住所の枠;
    const 名前 = 空白をそろえる(await 会員枠.locator(".p-hareruya-shipping-address__name").innerText());
    note("ユーザー名は、画面では会員情報住所の枠の氏名（姓と名の間に空白、末尾に「様」）として表示される。姓と名がそろって表示されているかで比べた");
    expect.soft(名前, "ユーザー名（会員情報住所の枠の氏名）").toContain("配送 太郎");
    const 住所 = 空白をそろえる(await 会員枠.locator(".p-hareruya-shipping-address__street").innerText());
    expect.soft(住所, "会員情報の住所").toContain("東京都千代田区丸の内1-1");
    expect.soft(数字だけ(await 会員枠.locator(".p-hareruya-shipping-address__tel").innerText()), "会員情報の電話番号（数字）").toBe("0311112222");
    expect.soft(await 会員枠.locator(".p-hareruya-shipping-address__company").innerText(), "会員情報の会社名").toContain("晴屋本社");

    const c = d.カード("勤務先-001");
    expect.soft(await d.番号(c), "登録配送先の配送先ID").toBe(配送先ID(ctx, "〔配送先ID-F0620-001〕"));
    expect.soft(空白をそろえる(await c.locator(".p-hareruya-shipping-address__name").innerText()), "登録配送先の氏名").toContain("山田 花子");
    expect.soft(空白をそろえる(await c.locator(".p-hareruya-shipping-address__street").innerText()), "登録配送先の住所").toContain("東京都千代田区外神田1-1");
    expect.soft(数字だけ(await c.locator(".p-hareruya-shipping-address__tel").innerText()), "登録配送先の電話番号（数字）").toBe("0312345678");
    expect.soft(await c.locator(".p-hareruya-shipping-address__company").innerText(), "登録配送先の会社名").toContain("晴屋商事");
  });
});

caseTest("IT-F06-20-002", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-002");
  const 結果: { 場所: string; path: string; リンクか: boolean; 見出し: boolean }[] = [];
  const 記録 = async (場所: string) => {
    結果.push({ 場所, path: d.path, リンクか: await d.現在地がリンクか(), 見出し: await d.page.locator("h1", { hasText: "配送先の新規登録・変更" }).isVisible() });
  };
  await ctx.step(1, async () => { await d.一覧を開く(); await d.現在地を押す(); await 記録("一覧"); });
  await ctx.step(2, async () => { await d.入力画面を開く(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-002〕"))); await d.現在地を押す(); await 記録("編集"); });
  await ctx.expected(async () => {
    expect.soft(結果.length, "操作の数").toBe(2);
    expect.soft(結果[0]?.path, "一覧画面でパンくずの現在地を押したあとの画面").toBe(一覧のパス);
    expect.soft(結果[1]?.path, "編集画面でパンくずの現在地を押したあとの画面").toBe(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-002〕")));
    for (const r of 結果) {
      expect.soft(r.リンクか, `${r.場所}画面のパンくずの現在地がリンクになっていない`).toBe(false);
      expect.soft(r.見出し, `${r.場所}画面は配送先新規登録・変更画面のまま`).toBe(true);
    }
  });
});

caseTest("IT-F06-20-003", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-003");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { await d.押して遷移する(d.パンくずホーム); });
  await ctx.expected(async () => {
    expect.soft(d.path.replace(/\/$/, ""), "遷移した画面のアドレス（本店ECTOP）").toBe("/ja");
  });
});

caseTest("IT-F06-20-004", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-CAP19-004");
  await ctx.step(1, async () => {
    await d.一覧を開く();
    note(`一覧の登録配送先の枠は ${await d.登録配送先の数()} 件（会員情報住所の枠を除く。会員登録で作られる既定の配送先を含めた配送先の合計が19件）`);
  });
  await ctx.step(2, async () => { await d.押して遷移する(d.新しい住所を追加); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（配送先の新規登録・変更画面）").toBe(新規のパス);
    expect.soft(await d.入力画面である, "配送先新規登録・変更画面の入力フォームが表示されている").toBe(true);
  });
});

caseTest("IT-F06-20-005", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-CAP20-005");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => {
    await expect(d.上限のエラー.first(), "登録上限のエラー領域").toBeVisible({ timeout: 30_000 });
  });
  await ctx.expected(async () => {
    expect.soft(await d.上限のエラー.count(), "登録上限のエラー領域が表示されている").toBeGreaterThan(0);
    note(`エラー領域の文: ${await d.上限のエラー.first().innerText()}`);
    expect.soft(await d.新しい住所を追加.count(), "「新しい住所を追加」を選べない（リンクが無い）").toBe(0);
    expect.soft(d.path, "配送先一覧画面に留まる").toBe(一覧のパス);
  });
});

caseTest("IT-F06-20-007", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-CAP20-007");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { await d.編集ボタンを押す(d.カード("上限確認住所01-007")); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（「上限確認住所01-007」の編集画面）").toBe(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-007-01〕")));
    expect.soft(await d.入力画面である, "配送先新規登録・変更画面の入力フォームが表示されている").toBe(true);
    expect.soft(await d.値("address_name"), "配送先名称に「上限確認住所01-007」の情報が設定されている").toBe("上限確認住所01-007");
  });
});

caseTest("IT-F06-20-008", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-008");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { await d.編集ボタンを押す(d.カード("勤務先-008")); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（編集画面）").toBe(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-008〕")));
    const v = await d.入力値を読む();
    expect.soft(v.配送先名称, "配送先名称").toBe("勤務先-008");
    expect.soft(v.姓, "氏名（姓）").toBe("山田");
    expect.soft(v.名, "氏名（名）").toBe("花子");
    expect.soft(v.セイ, "氏名フリガナ（セイ）").toBe("ヤマダ");
    expect.soft(v.メイ, "氏名フリガナ（メイ）").toBe("ハナコ");
    expect.soft(v.国, "国").toBe("Japan");
    expect.soft(v.郵便番号, "郵便番号（3桁-4桁）").toBe("101-0021");
    expect.soft(v.都道府県, "都道府県").toBe("東京都");
    expect.soft(v.住所1, "住所1").toBe("千代田区外神田");
    expect.soft(v.住所2, "住所2").toBe("1-1");
    expect.soft(v.電話番号, "電話番号（3つの欄をハイフンでつないだ）").toBe("03-1234-5678");
    expect.soft(v.会社名, "会社名").toBe("晴屋商事");
  });
});

caseTest("IT-F06-20-009", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-009");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { await d.押して遷移する(d.マイページボタン); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（マイページ）").toBe("/ja/mypage");
  });
});

caseTest("IT-F06-20-010", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-010");
  await ctx.step(1, async () => { await d.入力画面を開く(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-010〕"))); });
  await ctx.step(2, async () => { await d.f("address_name").fill("戻る確認住所"); });
  await ctx.step(3, async () => { await d.押して遷移する(d.戻るボタン); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（配送先一覧画面）").toBe(一覧のパス);
    expect.soft(await d.一覧画面である, "配送先一覧画面が表示されている").toBe(true);
  });
});

caseTest("IT-F06-20-011", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-011");
  await ctx.step(1, async () => { await d.入力画面を開く(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-011〕"))); });
  await ctx.step(2, async () => { await d.押して遷移する(d.パンくずホーム); });
  await ctx.expected(async () => {
    expect.soft(d.path.replace(/\/$/, ""), "遷移した画面のアドレス（本店ECTOP）").toBe("/ja");
  });
});

// ---------------------------------------------------------------------------
// 新規登録画面の入力項目
// ---------------------------------------------------------------------------
caseTest("IT-F06-20-012", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-012");
  let 見出し: string[] = [];
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => { 見出し = await d.見出し一覧(); });
  await ctx.expected(async () => {
    expect.soft(見出し, "入力項目の見出しに「名前」が無い").not.toContain("名前");
    expect.soft(見出し, "入力項目の見出しに「配送先名称」がある").toContain("配送先名称");
    expect.soft(見出し, "入力項目の見出しに「配送先氏名」がある").toContain("配送先氏名");
    expect.soft(await d.表示中("address_name"), "配送先名称の入力欄が表示されている").toBe(true);
    expect.soft(await d.表示中("name01"), "配送先氏名（姓）の入力欄が表示されている").toBe(true);
    expect.soft(await d.表示中("name02"), "配送先氏名（名）の入力欄が表示されている").toBe(true);
  });
});

caseTest("IT-F06-20-013", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-013");
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.expected(async () => {
    expect.soft(await d.選択中の表示("country"), "国の初期値").toBe("Japan");
  });
});

const 日本の入力欄 = async (d: DeliveryPage) => ({
  郵便番号: await d.表示中("postalCode01") && await d.表示中("postalCode02"),
  都道府県: await d.表示中("pref"), 住所3: await d.表示中("addr03"), 海外郵便番号: await d.表示中("abroadPostalCode"),
});

caseTest("IT-F06-20-014", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-014");
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => { await d.国を選ぶ("Japan"); });
  await ctx.expected(async () => {
    const v = await 日本の入力欄(d);
    expect.soft(v.郵便番号, "日本の郵便番号形式の入力欄（3桁と4桁）が表示されている").toBe(true);
    expect.soft(v.都道府県, "住所（都道府県）が表示されている").toBe(true);
    expect.soft(v.住所3, "住所3が表示されていない").toBe(false);
  });
});

caseTest("IT-F06-20-015", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-015");
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => { await d.国を選ぶ("United States"); });
  await ctx.expected(async () => {
    const v = await 日本の入力欄(d);
    expect.soft(v.海外郵便番号, "汎用の郵便番号入力欄が表示されている").toBe(true);
    expect.soft(v.郵便番号, "日本の郵便番号形式の入力欄が表示されていない").toBe(false);
    expect.soft(v.住所3, "住所3が表示されている").toBe(true);
    expect.soft(v.都道府県, "住所（都道府県）が表示されていない").toBe(false);
  });
});

caseTest("IT-F06-20-016", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-016");
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => { await d.国を選ぶ("United States"); });
  await ctx.step(3, async () => { await d.国を選ぶ("Japan"); });
  await ctx.expected(async () => {
    const v = await 日本の入力欄(d);
    expect.soft(v.郵便番号, "日本の郵便番号形式の入力欄が表示されている").toBe(true);
    expect.soft(v.都道府県, "住所（都道府県）が表示されている").toBe(true);
    expect.soft(v.住所3, "住所3が表示されていない").toBe(false);
    expect.soft(v.海外郵便番号, "汎用の郵便番号入力欄が表示されていない").toBe(false);
  });
});

caseTest("IT-F06-20-017", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-017");
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => { await d.国を選ぶ("Japan"); });
  await ctx.step(3, async () => {
    await d.郵便番号を打つ("postalCode01", "100");
    await d.郵便番号を打つ("postalCode02", "0001");
    await d.f("postalCode02").blur();
    await d.補完を待つ();
  });
  await ctx.expected(async () => {
    expect.soft(await d.選択中の表示("pref"), "住所（都道府県）が自動補完された").toBe("東京都");
    expect.soft(await d.値("addr01"), "住所1が自動補完された（空でない）").not.toBe("");
  });
});

caseTest("IT-F06-20-018", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-018");
  let 数 = -1;
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => {
    const p = d.page;
    数 = (await p.getByRole("button", { name: /郵便番号から自動入力/ }).count()) + (await p.getByRole("link", { name: /郵便番号から自動入力/ }).count())
      + (await p.locator('input[type=button][value*="自動入力"], input[type=submit][value*="自動入力"]').count());
  });
  await ctx.expected(async () => {
    expect.soft(数, "「郵便番号から自動入力」の名前のボタン・リンクの数").toBe(0);
  });
});

caseTest("IT-F06-20-019", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-019");
  const 結果: { 日本語: boolean; 日本語メイ: boolean; 英語: boolean; 英語メイ: boolean; 英語の入力画面: boolean } = { 日本語: false, 日本語メイ: false, 英語: false, 英語メイ: false, 英語の入力画面: false };
  await ctx.step(1, async () => {
    await d.入力画面を開く(新規のパス);
    結果.日本語 = await d.表示中("kana01"); 結果.日本語メイ = await d.表示中("kana02");
  });
  await ctx.step(2, async () => {
    await d.開く("/en/mypage/delivery/new/edit");
    結果.英語の入力画面 = await d.入力画面である;
    結果.英語 = await d.表示中("kana01"); 結果.英語メイ = await d.表示中("kana02");
  });
  await ctx.expected(async () => {
    expect.soft(結果.日本語, "日本語ページに配送先氏名フリガナ（姓）の入力欄が表示されている").toBe(true);
    expect.soft(結果.日本語メイ, "日本語ページに配送先氏名フリガナ（名）の入力欄が表示されている").toBe(true);
    expect.soft(結果.英語の入力画面, "英語ページも配送先の入力画面が表示されている").toBe(true);
    expect.soft(結果.英語, "英語ページに配送先氏名フリガナ（姓）の入力欄が表示されない").toBe(false);
    expect.soft(結果.英語メイ, "英語ページに配送先氏名フリガナ（名）の入力欄が表示されない").toBe(false);
  });
});

caseTest("IT-F06-20-049", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-NEW-049");
  await ctx.step(1, async () => { await d.入力画面を開く(新規のパス); });
  await ctx.step(2, async () => { await d.国を選ぶ("United States"); });
  await ctx.step(3, async () => {
    await d.郵便番号を打つ("abroadPostalCode", "1000001");
    await d.f("abroadPostalCode").blur();
    await d.補完を待つ();
  });
  let 住所1 = "x"; let 住所3 = "x";
  await ctx.step(4, async () => { 住所1 = await d.値("addr01"); 住所3 = await d.値("addr03"); });
  await ctx.expected(async () => {
    expect.soft(住所1, "住所1の入力欄が空のまま（郵便番号に基づく住所の自動補完が行われない）").toBe("");
    expect.soft(住所3, "住所3の入力欄が空のまま").toBe("");
  });
});

// ---------------------------------------------------------------------------
// 他会員の配送先・未ログイン
// ---------------------------------------------------------------------------
caseTest("IT-F06-20-027", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-OWNERSHIP-027");
  let status = 0;
  await ctx.step(1, async () => { await d.入力画面を開く(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-027A〕"))); });
  await ctx.step(2, async () => { status = await d.開く(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-027B〕"))); });
  await ctx.expected(async () => {
    expect.soft(status, "他会員所有の配送先の編集画面を開いたときの応答").toBe(404);
  });
});

caseTest("IT-F06-20-028", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-OWNERSHIP-028");
  let status = 0;
  await ctx.step(1, async () => {
    // 自分の配送先の編集画面のフォームの内容を、送り先の配送先IDだけ他会員のものに変えて送る（確認画面を開くリクエスト）
    await d.入力画面を開く(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-028A〕")));
    const form = await d.フォームの送信内容();
    note("確認画面を開く送信は、自分の配送先の編集画面の入力内容（なりすまし対策トークンを含む）を、送り先の配送先IDだけ他会員のものに変えて、ログイン中のセッションのまま送った");
    status = await d.編集リクエストを送る(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-028B〕")), form);
  });
  await ctx.expected(async () => {
    expect.soft(status, "他会員の配送先IDを指定して送ったときの応答").toBe(404);
  });
});

caseTest("IT-F06-20-029", async ({ page, step, expected }) => {
  const l = new LoginPage(page);
  const 結果: string[] = [];
  const 開く = async (p: string): Promise<void> => { await l.URLを開く(p); 結果.push(`${p} → ${l.path()}（ログイン画面 ${await l.ログイン画面である()}）`); };
  await step(1, async () => { await 開く("/ja/mypage/delivery"); });
  await step(2, async () => { await 開く("/ja/mypage/delivery/new/edit"); });
  await step(3, async () => { await 開く("/ja/mypage/delivery/new/edit"); });
  await expected(async () => {
    expect.soft(結果.length, "開いた画面の数").toBe(3);
    for (const r of 結果) expect.soft(r.endsWith("（ログイン画面 true）") && r.includes("→ /ja/mypage/login"), `会員ログイン画面へ誘導される: ${r}`).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 削除
// ---------------------------------------------------------------------------
const 削除の注記 = "確認のダイアログ（OK／キャンセル）は、削除ボタンを押すと開き、応えるまで画面が止まる。手順の「削除ボタンを押す」で開いたままにし、「削除確認で…を押す」の手順で応えた";

caseTest("IT-F06-20-030", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-030");
  const id = 配送先ID(ctx, "〔配送先ID-F0620-030〕");
  let h: Awaited<ReturnType<DeliveryPage["削除ボタンを押す"]>> | undefined;
  let 状態: ReturnType<typeof 配送先の状態>;
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { note(削除の注記); h = await d.削除ボタンを押す(d.カード("勤務先-030")); });
  await ctx.step(3, async () => { await h!.応える("キャンセル"); });
  await ctx.step(4, async () => { 状態 = 配送先の状態(id); });
  await ctx.expected(async () => {
    expect.soft(h?.文, "削除確認のダイアログの文（氏名を使った確認）").toContain("山田");
    expect.soft(状態 !== undefined && !状態.削除済み, "配送先が削除済みに変わっていない").toBe(true);
    expect.soft(状態?.配送先名称, "登録内容（配送先名称）が保持されている").toBe("勤務先-030");
    expect.soft(await d.カード("勤務先-030").count(), "一覧に配送先の枠が残っている").toBe(1);
  });
});

caseTest("IT-F06-20-031", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-031");
  const id = 配送先ID(ctx, "〔配送先ID-F0620-031〕");
  let h: Awaited<ReturnType<DeliveryPage["削除ボタンを押す"]>> | undefined;
  let 状態: ReturnType<typeof 配送先の状態>;
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { note(削除の注記); h = await d.削除ボタンを押す(d.カード("勤務先-031")); });
  await ctx.step(3, async () => { await h!.応える("OK"); });
  await ctx.step(4, async () => { 状態 = 配送先の状態(id); });
  await ctx.expected(async () => {
    expect.soft(状態 !== undefined, "配送先の記録が物理削除されず残っている").toBe(true);
    expect.soft(状態?.削除済み, "配送先の記録が削除済みになっている").toBe(true);
  });
});

caseTest("IT-F06-20-032", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-BASE-032");
  let h: Awaited<ReturnType<DeliveryPage["削除ボタンを押す"]>> | undefined;
  await ctx.step(1, async () => {
    await d.一覧を開く();
    // 画面が読み込み直されたことを見分ける印（読み込み直されると消える）
    await d.page.evaluate(() => { (window as unknown as { __f0620?: number }).__f0620 = 1; });
  });
  await ctx.step(2, async () => { note(削除の注記); h = await d.削除ボタンを押す(d.カード("勤務先-032")); });
  await ctx.step(3, async () => { await h!.応える("OK"); });
  await ctx.expected(async () => {
    expect.soft(d.path, "削除後の画面のアドレス（配送先一覧画面）").toBe(一覧のパス);
    expect.soft(await d.page.evaluate(() => (window as unknown as { __f0620?: number }).__f0620 === undefined), "配送先一覧画面が再読み込みされた（読み込み前の印が消えている）").toBe(true);
    expect.soft(await d.カード("勤務先-032").count(), "削除した配送先の枠が一覧に無い").toBe(0);
  });
});

function トークン書き換えのケース(n: "033" | "034", 方法: "消す" | "invalid-token", 文: string): CaseBody {
  return async (ctx) => {
    const d = await ログインする(ctx.page, `S-F06-20-BASE-${n}`);
    const id = 配送先ID(ctx, `〔配送先ID-F0620-${n}〕`);
    let h: Awaited<ReturnType<DeliveryPage["削除ボタンを押す"]>> | undefined;
    let 状態: ReturnType<typeof 配送先の状態>;
    let 書き換える: (m: "消す" | string) => void = () => undefined;
    await ctx.step(1, async () => { await d.一覧を開く(); 書き換える = await d.削除リクエストの書き換えを用意する(); });
    await ctx.step(2, async () => { note(削除の注記); h = await d.削除ボタンを押す(d.カード(`勤務先-${n}`)); });
    await ctx.step(3, async () => {
      note(`${文}: 確認のダイアログが開いている間は画面の中の処理が止まるので、開発者ツールの代わりに、ブラウザから出る削除リクエストを送信直前に書き換える仕掛けを手順1で置き、ここで${方法 === "消す" ? "トークンを消す" : `トークンを「${方法}」にする`}指定をした`);
      書き換える(方法);
    });
    await ctx.step(4, async () => { await h!.応える("OK"); });
    await ctx.step(5, async () => { 状態 = 配送先の状態(id); });
    await ctx.expected(async () => {
      expect.soft(状態 !== undefined && !状態.削除済み, "配送先が削除済みに変わっていない").toBe(true);
    });
  };
}
caseTest("IT-F06-20-033", トークン書き換えのケース("033", "消す", "削除リクエストのなりすまし対策トークンを削除"));
caseTest("IT-F06-20-034", トークン書き換えのケース("034", "invalid-token", "削除リクエストのなりすまし対策トークンを「invalid-token」に変更"));

// ---------------------------------------------------------------------------
// 削除リクエストの宛先（開発者ツールでの書き換えと同じ）
// ---------------------------------------------------------------------------
function 削除リクエストのケース(n: "035" | "036" | "037", seed: string, 宛先: (ctx: CaseCtx, 元: string) => string): CaseBody {
  return async (ctx) => {
    const d = await ログインする(ctx.page, seed);
    const A = n === "035" || n === "036" ? `〔配送先ID-F0620-${n}〕` : `〔配送先ID-F0620-${n}A〕`;
    const 名称 = n === "037" ? "操作会員の配送先-037" : "勤務先-" + n;
    let status = 0;
    await ctx.step(1, async () => {
      await d.一覧を開く();
      const card = d.カード(名称);
      const 元 = await d.削除のアドレス(card);
      expect(元, "削除ボタンの送り先に配送先の番号が含まれる").toContain(`/mypage/delivery/${配送先ID(ctx, A)}/delete`);
      const url = 宛先(ctx, 元);
      note(`削除リクエストは、一覧の削除ボタンと同じ送り先・メソッド（削除）・有効ななりすまし対策トークンのまま、配送先の識別子の部分だけを書き換えて、ログイン中のセッションで送った（送り先 ${url.replace(BASE_URL, "")}）`);
      status = await d.削除リクエストを送る(url, await d.トークンを読む(card));
    });
    await ctx.expected(async () => {
      expect.soft(status, "削除リクエストへの応答").toBe(404);
    });
  };
}

caseTest("IT-F06-20-035", 削除リクエストのケース("035", "S-F06-20-BASE-035", (_c, 元) => 元.replace(/\/delivery\/\d+\/delete/, "/delivery//delete")));
caseTest("IT-F06-20-036", 削除リクエストのケース("036", "S-F06-20-MISSING-036", (_c, 元) => 元.replace(/\/delivery\/\d+\/delete/, "/delivery/999999/delete")));
caseTest("IT-F06-20-037", 削除リクエストのケース("037", "S-F06-20-OWNERSHIP-037", (c, 元) => 元.replace(/\/delivery\/\d+\/delete/, `/delivery/${配送先ID(c, "〔配送先ID-F0620-037B〕")}/delete`)));

function 二件のうち一件を消すケース(n: "055" | "056"): CaseBody {
  return async (ctx) => {
    const d = await ログインする(ctx.page, `S-F06-20-BASE-${n}`);
    let h: Awaited<ReturnType<DeliveryPage["削除ボタンを押す"]>> | undefined;
    const 状態: Record<string, ReturnType<typeof 配送先の状態>> = {};
    await ctx.step(1, async () => { await d.一覧を開く(); });
    await ctx.step(2, async () => { note(削除の注記); h = await d.削除ボタンを押す(d.カード(`勤務先-F0620-${n}-A`)); });
    await ctx.step(3, async () => { await h!.応える("OK"); });
    if (n === "055") {
      await ctx.step(4, async () => {
        状態.A = 配送先の状態(配送先ID(ctx, "〔配送先ID-F0620-055-A〕"));
        状態.B = 配送先の状態(配送先ID(ctx, "〔配送先ID-F0620-055-B〕"));
      });
      await ctx.expected(async () => {
        expect.soft(状態.A?.削除済み, "配送先Aの記録が削除済みで残っている").toBe(true);
        expect.soft(状態.B !== undefined && !状態.B.削除済み, "配送先Bの記録が削除済みではない状態で残っている").toBe(true);
      });
    } else {
      await ctx.step(4, async () => { await d.page.waitForLoadState("load"); await expect(d.page.locator(".p-hareruya-delivery-list__container"), "再読み込みされた配送先一覧画面").toBeVisible({ timeout: 30_000 }); });
      await ctx.expected(async () => {
        expect.soft(await d.カード("勤務先-F0620-056-B").count(), "配送先名称「勤務先-F0620-056-B」の枠が一覧に表示される").toBe(1);
        expect.soft(await d.カード("勤務先-F0620-056-A").count(), "「勤務先-F0620-056-A」の枠は表示されない").toBe(0);
      });
    }
  };
}
caseTest("IT-F06-20-055", 二件のうち一件を消すケース("055"));
caseTest("IT-F06-20-056", 二件のうち一件を消すケース("056"));

// ---------------------------------------------------------------------------
// 上限・ブラックリスト
// ---------------------------------------------------------------------------
caseTest("IT-F06-20-057", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-CBEDIT-057");
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { await d.編集ボタンを押す(d.カード("住所01-F0620-CB057")); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（「住所01-F0620-CB057」の編集画面）").toBe(編集のパス(配送先ID(ctx, "〔配送先ID-F0620-CB057-01〕")));
    expect.soft(await d.入力画面である, "配送先新規登録・変更画面の入力フォームが表示されている").toBe(true);
    expect.soft(await d.値("address_name"), "配送先名称に「住所01-F0620-CB057」の情報が設定されている").toBe("住所01-F0620-CB057");
  });
});

caseTest("IT-F06-20-058", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-CBLIMIT-058");
  const 会員ID = 配送先ID(ctx, "〔会員ID-F0620-CB058〕");
  let 件数 = -1;
  await ctx.step(1, async () => { await d.開く(新規のパス); });
  await ctx.step(2, async () => { await expect(d.page.locator(".p-hareruya-delivery-list__container"), "配送先一覧画面").toBeVisible({ timeout: 30_000 }); });
  await ctx.step(3, async () => { 件数 = 会員の配送先の件数(会員ID); });
  await ctx.expected(async () => {
    expect.soft(await d.入力画面である, "入力画面が表示されない").toBe(false);
    expect.soft(d.path, "表示された画面のアドレス（配送先一覧画面）").toBe(一覧のパス);
    const 文 = await d.上部のエラー文();
    note(`配送先一覧画面で表示されていたエラーの文: ${文}`);
    expect.soft(文, "配送先一覧画面の上部のエラー枠の文").toContain("お届け先登録数の上限を超えています。");
    expect.soft(件数, "DBの削除済みではない配送先の件数（既定の配送先を含む）").toBe(20);
  });
});

function 禁止のケース(n: "059" | "060", 追加か編集か: "編集" | "新規"): CaseBody {
  return async (ctx) => {
    const d = await ログインする(ctx.page, `S-F06-20-${n === "059" ? "CBBLEDIT-059" : "CBBLNEW-060"}`);
    await ctx.step(1, async () => { await d.一覧を開く(); });
    await ctx.step(2, async () => {
      if (追加か編集か === "編集") await d.編集ボタンを押す(d.カード("住所01-F0620-CB059"));
      else await d.押して遷移する(d.新しい住所を追加);
      await expect(d.フォーム, "配送先新規登録・変更画面").toBeVisible({ timeout: 30_000 });
    });
    if (n === "059") {
      await ctx.step(3, async () => { await d.f("name01").fill("禁止"); await d.f("name02").fill("配送F0620CB059"); });
    } else {
      await ctx.step(3, async () => {
        await d.入力する({
          配送先名称: "新規住所-F0620-CB060", 姓: "禁止", 名: "配送F0620CB060", セイ: "キンシ", メイ: "ハイソウ", 国: "Japan", 郵便番号: "101-0021", 都道府県: "東京都",
          住所1: "千代田区外神田", 住所2: "1-1", 電話: "03-1234-5678", 会社名: "晴屋商事",
        });
        note("そのほかの必須項目（郵便番号・住所1・住所2・電話番号）には、入力チェックを通る値（101-0021・千代田区外神田・1-1・03-1234-5678）を入れた");
      });
    }
    await ctx.step(4, async () => {
      const r = await d.確認画面へ();
      if (!r.sent) note("「確認画面へ」を押したが、ブラウザ側の入力チェックが送信を止めた");
      expect(await d.確認画面である(), `配送先確認画面が表示された（入力エラー: ${(await d.エラー文()).join(" / ")}）`).toBe(true);
    });
    await ctx.step(5, async () => { await d.登録する(); });
    await ctx.expected(async () => {
      expect.soft(d.登録エラー画面である, `会員情報登録エラー画面へ遷移した（画面のアドレス ${d.path}）`).toBe(true);
    });
  };
}
caseTest("IT-F06-20-059", 禁止のケース("059", "編集"));
caseTest("IT-F06-20-060", 禁止のケース("060", "新規"));

caseTest("IT-F06-20-061", async (ctx) => {
  const d = await ログインする(ctx.page, "S-F06-20-CBUPD-061");
  const 会員ID = 配送先ID(ctx, "〔会員ID-F0620-CB061〕");
  const id = 配送先ID(ctx, "〔配送先ID-F0620-CB061-01〕");
  let 状態: ReturnType<typeof 配送先の状態>;
  let 件数 = -1;
  await ctx.step(1, async () => { await d.一覧を開く(); });
  await ctx.step(2, async () => { await d.編集ボタンを押す(d.カード("住所01-F0620-CB061")); });
  await ctx.step(3, async () => { await d.f("address_name").fill("更新住所-F0620-CB061"); });
  await ctx.step(4, async () => {
    const r = await d.確認画面へ();
    if (!r.sent) note("「確認画面へ」を押したが、ブラウザ側の入力チェックが送信を止めた");
    expect(await d.確認画面である(), `配送先確認画面が表示された（入力エラー: ${(await d.エラー文()).join(" / ")}）`).toBe(true);
  });
  await ctx.step(5, async () => { await d.登録する(); });
  await ctx.step(6, async () => { 状態 = 配送先の状態(id); 件数 = 会員の配送先の件数(会員ID); });
  await ctx.expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（配送先一覧画面）").toBe(一覧のパス);
    expect.soft(状態?.配送先名称, "DBの配送先名称が更新されている").toBe("更新住所-F0620-CB061");
    expect.soft(件数, "DBの削除済みではない配送先の件数（既定の配送先を含む）が変わらない").toBe(20);
  });
});

// ---------------------------------------------------------------------------
// 管理画面との連携（ブラウザA＝フロント、ブラウザB＝管理画面）
// ---------------------------------------------------------------------------
async function ブラウザB(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  await hideDebugToolbar(context);
  return { page: await context.newPage(), close: () => context.close() };
}
const マイページからの注記 = "配送先一覧画面は、マイページのメニューからの移動ではなく、配送先一覧のアドレスを開いて表示した";
async function 管理画面で会員を開く(ctx: CaseCtx, b: Page, メール: string): Promise<void> {
  await ctx.step(5, async () => { await loginAdmin(b, PC_ADMIN); });
  await ctx.step(6, async () => { await searchCustomer(b, メール); });
  await ctx.step(7, async () => { await openEditFromResult(b, メール); });
}

caseTest("IT-F06-20-052", async (ctx) => {
  const seed = "S-F06-20-PC-MEMBER-052";
  const m = 会員(seed);
  const d = new DeliveryPage(ctx.page);
  const b = await ブラウザB(ctx.browser);
  try {
    let 行数 = -1; let 名称 = "";
    await ctx.step(1, async () => { await ログインする(ctx.page, seed); });
    await ctx.step(2, async () => { note(マイページからの注記); await d.一覧を開く(); await d.押して遷移する(d.新しい住所を追加); });
    await ctx.step(3, async () => {
      await d.入力する({
        配送先名称: "実家F0620PC001", 姓: "配送", 名: "花子", セイ: "ハイソウ", メイ: "ハナコ", 国: "Japan", 郵便番号: "5300001", 都道府県: "大阪府",
        住所1: "大阪市北区梅田", 住所2: "1丁目1番", 電話: "0663334444", 会社名: "配送実家商事F0620PC001",
      });
      expect((await d.確認画面へ()).sent, "「確認画面へ」で確認画面へ進んだ").toBe(true);
    });
    await ctx.step(4, async () => { await d.登録する(); expect(d.path, "配送先新規登録・変更(一覧)画面が表示された").toBe(一覧のパス); });
    await 管理画面で会員を開く(ctx, b.page, m.メール);
    await ctx.step(8, async () => {
      行数 = await お届け先の行(b.page, "大阪市北区梅田").count();
      await 住所リンクを押す(b.page, "大阪市北区梅田");
      名称 = (await 配送先編集の値(b.page)).配送先名称;
    });
    await ctx.expected(async () => {
      expect.soft(行数, "お届け先住所欄に、住所「大阪市北区梅田」を含む行が表示される").toBe(1);
      expect.soft(名称, "住所リンクから開いた配送先編集画面の配送先名称").toBe("実家F0620PC001");
    });
  } finally { await b.close(); }
});

caseTest("IT-F06-20-053", async (ctx) => {
  const seed = "S-F06-20-PC-MEMBER-053";
  const m = 会員(seed);
  const d = new DeliveryPage(ctx.page);
  const b = await ブラウザB(ctx.browser);
  try {
    let v: Record<string, string> = {};
    await ctx.step(1, async () => { await ログインする(ctx.page, seed); });
    await ctx.step(2, async () => { await d.一覧を開く(); await d.押して遷移する(d.新しい住所を追加); });
    await ctx.step(3, async () => {
      await d.入力する({
        配送先名称: "勤務先F0620PC002", 姓: "配送", 名: "次郎", セイ: "ハイソウ", メイ: "ジロウ", 国: "Japan", 郵便番号: "4600008", 都道府県: "愛知県",
        住所1: "名古屋市中区栄", 住所2: "3丁目3番", 電話: "0522223333", 会社名: "配送勤務商事F0620PC002",
      });
      expect((await d.確認画面へ()).sent, "「確認画面へ」で確認画面へ進んだ").toBe(true);
    });
    await ctx.step(4, async () => { await d.登録する(); expect(d.path, "配送先新規登録・変更(一覧)画面が表示された").toBe(一覧のパス); });
    await 管理画面で会員を開く(ctx, b.page, m.メール);
    await ctx.step(8, async () => { await 住所リンクを押す(b.page, "名古屋市中区栄"); v = await 配送先編集の値(b.page); });
    await ctx.expected(async () => {
      expect.soft(v.配送先名称, "配送先名称").toBe("勤務先F0620PC002");
      expect.soft(v.姓, "配送先氏名(姓)").toBe("配送");
      expect.soft(v.名, "配送先氏名(名)").toBe("次郎");
      expect.soft(v.セイ, "配送先氏名カナ(姓)").toBe("ハイソウ");
      expect.soft(v.メイ, "配送先氏名カナ(名)").toBe("ジロウ");
      expect.soft(v.国, "国").toBe("Japan");
      expect.soft(v.都道府県, "配送先都道府県").toBe("愛知県");
      expect.soft(v.住所1, "配送先住所1").toBe("名古屋市中区栄");
      expect.soft(v.住所2, "配送先住所2").toBe("3丁目3番");
      expect.soft(v.会社名, "配送先会社名").toBe("配送勤務商事F0620PC002");
    });
  } finally { await b.close(); }
});

caseTest("IT-F06-20-054", async (ctx) => {
  const seed = "S-F06-20-PC-MEMBER-054";
  const m = 会員(seed);
  const d = new DeliveryPage(ctx.page);
  const b = await ブラウザB(ctx.browser);
  try {
    let v: Record<string, string> = {};
    await ctx.step(1, async () => { await ログインする(ctx.page, seed); });
    await ctx.step(2, async () => { await d.一覧を開く(); await d.編集ボタンを押す(d.カード("実家F0620PC003")); });
    await ctx.step(3, async () => {
      await d.f("name02").fill("三郎");
      await d.f("kana02").fill("サブロウ");
      await d.国を選ぶ("Japan");
      await d.f("postalCode01").fill("542");
      await d.f("postalCode02").fill("0076");
      await d.f("pref").selectOption({ label: "大阪府" });
      await d.f("addr01").fill("大阪市中央区難波");
      await d.f("addr02").fill("5丁目5番");
      await d.f("tel01").fill("06"); await d.f("tel02").fill("6666"); await d.f("tel03").fill("7777");
      await d.f("company_name").fill("配送実家商事F0620PC003改");
      expect((await d.確認画面へ()).sent, "「確認画面へ」で確認画面へ進んだ").toBe(true);
    });
    await ctx.step(4, async () => { await d.登録する(); expect(d.path, "配送先新規登録・変更(一覧)画面が表示された").toBe(一覧のパス); });
    await 管理画面で会員を開く(ctx, b.page, m.メール);
    await ctx.step(8, async () => { await 住所リンクを押す(b.page, "大阪市中央区難波"); v = await 配送先編集の値(b.page); });
    await ctx.expected(async () => {
      expect.soft(v.配送先名称, "配送先名称").toBe("実家F0620PC003");
      expect.soft(v.姓, "配送先氏名(姓)").toBe("配送");
      expect.soft(v.名, "配送先氏名(名)").toBe("三郎");
      expect.soft(v.メイ, "配送先氏名カナ(名)").toBe("サブロウ");
      expect.soft(v.都道府県, "配送先都道府県").toBe("大阪府");
      expect.soft(v.住所1, "配送先住所1").toBe("大阪市中央区難波");
      expect.soft(v.住所2, "配送先住所2").toBe("5丁目5番");
      expect.soft(v.会社名, "配送先会社名").toBe("配送実家商事F0620PC003改");
    });
  } finally { await b.close(); }
});

