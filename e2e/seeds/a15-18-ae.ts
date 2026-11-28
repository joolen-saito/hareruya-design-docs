/**
 * A15-18 デッキ更新インポートの結果が画面へ届くこと（039: 大会デッキ登録編集のマイデッキ取得・040: 管理画面のデッキ編集）のシード。正本: cases/A15-18_seed_data.tsv
 *  - S-A15-18-AE-ENV: 環境。管理画面にログインでき、デッキ更新インポートAPIへ試験ブラウザから要求できる（設定は書き換えない）
 *  - S-A15-18-AE-REF: マスタ。フォーマット「A15-18連携形式」・アーキタイプ「A15-18連携型甲」「A15-18連携型乙」・カード「A15-18連携カード旧」「A15-18連携カードA」「A15-18連携カードB」
 *  - S-A15-18-AE-CASE-039: 専用の会員・イベント（フォーマットは A15-18連携形式だけ・デッキ登録あり・締切 2099-12-19 23:59）・更新前デッキ（乙・非公開・メイン「1 A15-18連携カード旧」）
 *  - S-A15-18-AE-CASE-040: 専用の会員・更新前デッキ（乙・非公開・メイン「1 A15-18連携カード旧」）
 *  - S-A15-18-AE-REQ-039・040: 入力値の取り決め（投入するデータは無い。要求の中身はケースの中で作る）
 *
 * シードでの解釈（正本の外の補い。記録 review/A15-18_progress_2026-11-28_k.md にも書く）:
 * - マスタ（フォーマット・アーキタイプ・カード）は、正本の名前に決まった印（-E2E）を付けて、管理画面で「あれば使い、無ければ作る」（依頼者決定 2026-11-14「マスタは作ってよい」）。
 *   カードは、カード登録画面の代わりにカード登録CSV（点数で見たマナ・コスト0。A15-17 と同じ部品）で作る。
 * - 店舗「A15-18連携店舗」は作らない（店舗は作らない決まり）。イベントの店舗は大会デッキ登録（F06-16）の共有の店舗で読み替える（A15-10 033 と同じ）。
 * - 管理画面のログインID「ae1518admin」は作らず、共有の初期の管理者（システム管理者）で読み替える。
 * - 会員は、管理画面の会員登録の代わりに、フロントの新規会員登録で作る（メールは実行の印つき。MTG Companion登録名を入れて選手を作る。A15-10 033・034 と同じ部品）。
 *   アクセストークンは、シード表の「テスト用認証データ作成機構で発行」の代わりに、ログインの API から受け取る（署名鍵は使わない）。
 * - 更新前デッキは、シード表のとおり管理画面のデッキ新規登録（デッキ種別 user・プレイヤー検索で会員の選手を選ぶ）で作る。
 * - シード表の中で、〔カードID-A1518-共有A〕〔カードID-A1518-共有B〕は S-A15-18-CARDS（結合試験カードA・B）と同じ呼び名を別のカードに使っている。
 *   1回の起動で両方のシードを作ると、控えの取り違えの検出で止まる（039・040 は S-A15-18-CARDS を使わないので、同じ起動で流さない）。
 */
import { Page } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 会員を読む } from "../db/a15_01";
import { アーキタイプの番号, カードの番号, デッキを読む, フォーマットを探す } from "../db/a15_18";
import { query } from "../lib/db";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { adminUrl, withAdminSession } from "../lib/session";
import { アーキタイプを新規登録する, カードをCSVで登録する } from "../pages/admin/a15_17_setup";
import { expectSaved, setChecked } from "../pages/admin/common";
import { 大会を登録する } from "../pages/admin/f06_16_setup";
import { デッキを登録する } from "../pages/admin/m15_05_deck_edit";
import { A1501のメール, 会員を作る } from "./a15-01";
import { 管理者 } from "./f06-16";

const 注 = (s: SeedCtx, m: string) => reportSeedIssue(s.seed.シードID, m);

/** 正本の名前（決まった印を付けて使う） */
export const 名 = {
  形式: rcFixed("A15-18連携形式"),
  型甲: rcFixed("A15-18連携型甲"),
  型乙: rcFixed("A15-18連携型乙"),
  カード旧: rcFixed("A15-18連携カード旧"),
  カードA: rcFixed("A15-18連携カードA"),
  カードB: rcFixed("A15-18連携カードB"),
};
export const 大会名の正本 = "A15-18連携大会-001";
export const 大会名 = () => rc(大会名の正本);

/** ケースで使う会員（呼び名 AE001・AE002）のメールアドレス（実行の印つき）とパスワード */
export const AE会員の定め: Record<string, { メール: string; パスワード: string }> = {};

defineSeed("S-A15-18-AE-ENV", async (ctx) => {
  注(ctx, "管理画面のログインID「ae1518admin」は作らず、共有の初期の管理者（システム管理者）で読み替えた。署名設定・API の疎通は共有の環境の設定で、書き換えない（アクセストークンはログインの API で受け取る）");
});

/** フォーマット登録（デッキビルダーで利用・ランキング表示にチェック、統率でカードを使用しない、ハイランダーなし、上限下限は空）。番号を返す */
async function フォーマットを登録する(page: Page, issue: (m: string) => void): Promise<string> {
  await page.goto(adminUrl("/format/new"));
  await page.waitForLoadState("load");
  const f = (n: string) => page.locator(`[name="admin_format[${n}]"]`);
  await f("nameJp").fill(名.形式);
  await f("nameEn").fill(rcFixed("AE Format Eighteen"));
  await f("code").fill("ae1518f1");
  await f("rank").fill("9401");
  if ((await f("MetaRange").inputValue()) === "") await f("MetaRange").fill("30");
  await setChecked(f("DeckbuilderFlg"), true);
  await setChecked(f("rankingFlg"), true);
  await setChecked(f("useCommandFlg"), false);
  await setChecked(f("HighlanderFlg"), false);
  await page.locator('button[type="submit"]').filter({ hasText: /^\s*登録\s*$/ }).first().click();
  for (const w of await expectSaved(page, `フォーマット「${名.形式}」の登録`)) issue(`フォーマット「${名.形式}」の警告「${w}」`);
  const m = /\/format\/(\d+)\/edit/.exec(page.url());
  if (!m) throw new Error(`フォーマット「${名.形式}」を登録したが、編集画面へ移らない（${page.url()}）`);
  return m[1];
}

defineSeed("S-A15-18-AE-REF", async (ctx) => {
  const { browser, notes } = ctx;
  const issue = (m: string) => 注(ctx, m);
  const カード = [名.カード旧, 名.カードA, 名.カードB];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const 既存 = フォーマットを探す(名.形式);
    if (既存 && (既存.統率を使う || !既存.デッキビルダーで利用)) throw new Error(`フォーマット「${名.形式}」が既にあるが、内容がシード表と違う（統率でカードを使用する=${既存.統率を使う}・デッキビルダーで利用=${既存.デッキビルダーで利用}）。書き換えずに止める`);
    const 形式 = 既存?.番号 ?? await フォーマットを登録する(page, issue);
    issue(既存 ? `フォーマット「${名.形式}」は登録済み（統率でカードを使用しない・デッキビルダーで利用）なので使った` : `フォーマット「${名.形式}」（英名「${rcFixed("AE Format Eighteen")}」・コード ae1518f1・並び順9401・ランキング表示あり・統率でカードを使用しない・ハイランダーなし・上限下限は空）を登録した`);
    for (const 型 of [名.型甲, 名.型乙]) {
      if (アーキタイプの番号(型, 形式) === null) await アーキタイプを新規登録する(page, { 名日: 型, 名英: 型, フォーマット番号: 形式 }, issue);
    }
    const 無い = カード.filter((c) => カードの番号(c) === null);
    if (無い.length) await カードをCSVで登録する(page, 無い.map((c) => ({ 日: c, 英: c })), "a1518_ae_cards.csv", `${ctx.seed.シードID}: カード登録CSV`, issue);
    notes.set("〔フォーマットID-A1518-共有〕", 形式);
  });
  const 甲 = アーキタイプの番号(名.型甲, notes.get("〔フォーマットID-A1518-共有〕"));
  const 乙 = アーキタイプの番号(名.型乙, notes.get("〔フォーマットID-A1518-共有〕"));
  if (!甲 || !乙) throw new Error(`アーキタイプが登録後に見つからない（甲 ${甲}・乙 ${乙}）`);
  notes.set("〔アーキタイプID-A1518-共有A〕", 甲);
  notes.set("〔アーキタイプID-A1518-共有B〕", 乙);
  const [旧, A, B] = カード.map((c) => { const id = カードの番号(c); if (!id) throw new Error(`カード「${c}」が登録後に見つからない`); return id; });
  notes.set("〔カードID-A1518-共有旧〕", 旧);
  notes.set("〔カードID-A1518-共有A〕", A);
  notes.set("〔カードID-A1518-共有B〕", B);
  issue(`マスタは正本の名前に決まった印（-E2E）を付けて「あれば使い、無ければ作る」で用意した（アーキタイプ「${名.型甲}」「${名.型乙}」は公開・代表カードなし、カード「${カード.join("」「")}」はカード名(日)と(英)が同じ・点数で見たマナ・コスト0）。カードはカード登録画面の代わりにカード登録CSVで登録した。番号は一覧の代わりに DB を名前で引いて控えた（読むだけ）`);
  issue("店舗「A15-18連携店舗」は作らない（店舗は作らない決まり）。イベントの店舗は大会デッキ登録（F06-16）の共有の店舗で読み替えた（S-A15-18-AE-CASE-039）");
});

for (const n of ["039", "040"]) defineSeed(`S-A15-18-AE-REQ-${n}`, async (ctx) => { 注(ctx, "入力値の取り決めで、投入するデータは無い。要求の中身は、ケースの中で（番号は控えた番号で）作る"); });

/** 専用の会員（フロントの新規会員登録）と、更新前デッキ（管理画面のデッキ新規登録）を作る */
async function 会員とデッキを作る(ctx: SeedCtx, n: string, 姓英: string, 正本の名英: string, デッキ名: string): Promise<void> {
  const { browser, notes } = ctx;
  // プレイヤー検索で今回の選手だけが当たるよう、MTG Companion登録名(名)に実行の印（英数字）を続ける
  const 名英 = `${正本の名英}${RUN_MARK}`;
  const 呼び名 = `AE${n}`;
  const メール = `ae1518-${n}@example.test`;
  const パスワード = `ItA1518-Pass-AE${n}!`;
  await 会員を作る(ctx, { メール, パスワード, 名: 名英, 選手: true, 呼び名, 機能: "A1518", 会員IDの名: "顧客ID", デッキユーザーIDを控える: false, 選手の呼び名: false });
  const 選手ID = 会員を読む(A1501のメール(メール))?.選手ID;
  if (!選手ID) throw new Error(`${ctx.seed.シードID}: 登録した会員の選手IDが DB に無い`);
  notes.set(`〔選手ID-A1518-${呼び名}〕`, 選手ID);
  AE会員の定め[呼び名] = { メール: A1501のメール(メール), パスワード };
  const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => デッキを登録する(page, {
    デッキ名, デッキ種別: "user", フォーマット: 名.形式, アーキタイプ: 名.型乙, 公開状態: "非公開", プレイヤー検索: 名英, メイン: `1 ${名.カード旧}`,
  }, (m) => 注(ctx, m)));
  const d = デッキを読む(id);
  const 種別 = query("select deck_type_id::text as deck_type from dtb_deck where id = $1::int", [id])[0]?.deck_type;
  if (!d || d.プレイヤー !== 選手ID || String(種別) !== "2") throw new Error(`${ctx.seed.シードID}: 管理画面で登録したデッキ ${id} の持ち主・種別がシード表と違う（選手 ${d?.プレイヤー}・会員の選手 ${選手ID}・デッキ種別 ${種別}）`);
  notes.set(`〔デッキID-A1518-${呼び名}〕`, id);
  注(ctx, `会員はフロントの新規会員登録で作った（メールは実行の印つき・パスワードは試験用の値）。MTG Companion登録名は姓「Shiken」・名「${名英}」（正本は姓「${姓英}」・名「${正本の名英}」。共通の部品は姓を「Shiken」で入れ、名にはプレイヤー検索で今回の選手だけが当たるよう実行の印を続けた）。選手IDは、デッキ登録画面のプレイヤー検索の代わりに DB を会員のメールで引いて控えた（読むだけ）`);
  注(ctx, `更新前デッキ「${デッキ名}」は、管理画面のデッキ新規登録で、デッキ種別 user・フォーマット「${名.形式}」・アーキタイプ「${名.型乙}」・公開状態「非公開」・プレイヤー検索で「${名英}」の行のうち ID が最大の行（DB で会員の選手 ${選手ID} と一致することを確かめた）・メインボード「1 ${名.カード旧}」で登録した。トークンはケースの中でログインの API から受け取る（記録しない）`);
}

defineSeed("S-A15-18-AE-CASE-039", { needs: ["S-A15-18-AE-ENV", "S-A15-18-AE-REF", "S-F06-16-REF"] }, async (ctx) => {
  await 会員とデッキを作る(ctx, "001", "AEOWNER", "ITEIGHTA", "A15-18旧デッキ-001");
  const 大 = await withAdminSession(ctx.browser, 管理者, async (page) => {
    page.setDefaultTimeout(120_000);
    page.setDefaultNavigationTimeout(180_000);
    return 大会を登録する(page, { 名: 大会名(), フォーマット: [名.形式], 日程: { 開始: "2099-12-20 10:00", デッキ登録: true, 締切: "2099-12-19 23:59", 終了する: false } });
  });
  ctx.notes.set("〔イベント詳細ID-A1518-AE001〕", 大.日程ID);
  注(ctx, `イベント「${大会名の正本}」は「${大会名()}」（実行の印つき）。店舗は大会デッキ登録（F06-16）の共有の店舗、フォーマットは「${名.形式}」だけ・開催 2099-12-20 10:00・デッキ登録あり・締切 2099-12-19 23:59・受付なし`);
});

defineSeed("S-A15-18-AE-CASE-040", { needs: ["S-A15-18-AE-ENV", "S-A15-18-AE-REF"] }, async (ctx) => {
  await 会員とデッキを作る(ctx, "002", "AEOWNER", "ITEIGHTB", "A15-18旧デッキ-002");
});

