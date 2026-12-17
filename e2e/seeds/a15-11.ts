/**
 * A15-11 デッキ情報削除API のシード（003・004・008・009。2026-12-02）。正本: cases/A15-11_seed_data.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 *
 * 正本の外の補い（読み替え。エビデンスの注記にも出す）:
 * - S-A15-11-ENV: 署名方式・署名値は共有の環境の設定で書き換えない。トークンはログインの API で受け取る（署名鍵は使わない）。
 * - S-A15-11-MASTERS: DB に登録せず、開発環境の既存の参照データを使う。フォーマット・アーキタイプは A15-18 のシードが作ったもの（S-A15-18-FORMATS・RELATED）を使う。
 * - 会員・プレイヤーは、フロントの会員登録（MTG の登録名つき）で作る（A15-01 の 会員を作る。メールアドレスに実行の印）。
 * - デッキは、管理画面のデッキ管理の新規登録でなく、所有者の会員のトークンでデッキ登録の API（POST /api/deck）を呼んで作る（A15-18 と同じ作り方）。
 *   採用カード0件・公開。作成日時・更新日時（2026-09-30 09:00）は書いていない（ケースの期待結果に関わらない）。
 */
import { Browser } from "@playwright/test";
import { BASE_URL } from "../config/env";
import { hideDebugToolbar } from "../lib/session";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { ログインする } from "../pages/api/a15_17_deck_import";
import { 対象デッキを作る } from "../pages/api/a15_18_deck_update_import";
import { A1501のメール, 会員を作る } from "./a15-01";
import "./a15-18";

export const A1511のパスワード = "ItA1511-Pass-A1!";
export const A1511のメール = (前: string): string => A1501のメール(`${前}@example.test`);

defineSeed("S-A15-11-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "署名方式・署名値・API の疎通は共有の環境の設定で、書き換えない。トークンはログインの API で受け取る（署名鍵は使わない）。DB は参照だけ");
});

defineSeed("S-A15-11-MASTERS", { needs: ["S-A15-18-FORMATS", "S-A15-18-CARDS", "S-A15-18-SCOPES", "S-A15-18-RELATED"] }, async ({ notes, seed }) => {
  notes.setExtra("〔フォーマットID-A1511-共有〕", notes.get("〔フォーマットID-A1518-共有B〕"));
  notes.setExtra("〔アーキタイプID-A1511-共有〕", notes.get("〔アーキタイプID-A1518-共有〕"));
  reportSeedIssue(seed.シードID, "通常会員・本人確認 未確認・デッキの公開・ユーザーデッキの参照データは、DB に登録せず開発環境の既存のものを使った。デッキのフォーマット・アーキタイプは A15-18 のシードが作ったものを使った");
});

/** 会員（プレイヤーつき）を作る。呼び名の末尾は "003"・"008A" など */
async function 所有者(ctx: SeedCtx, 前: string, 呼び名: string): Promise<void> {
  await 会員を作る(ctx, { メール: `${前}@example.test`, パスワード: A1511のパスワード, 名: `A1511${呼び名}`, 選手: true, 呼び名, 機能: "A1511", 会員IDの名: "顧客ID", デッキユーザーIDを控える: false });
}
defineSeed("S-A15-11-PLAYERS-003", async (ctx) => { await 所有者(ctx, "owner.a1511-003", "003"); reportSeedIssue(ctx.seed.シードID, "会員はフロントの会員登録で作った（メールアドレスに実行の印）"); });
defineSeed("S-A15-11-PLAYERS-004", async (ctx) => { await 所有者(ctx, "owner.a1511-004", "004"); reportSeedIssue(ctx.seed.シードID, "会員はフロントの会員登録で作った（メールアドレスに実行の印）。トークンはケースの中でログインの API で受け取る"); });
for (const n of ["008", "009"]) {
  defineSeed(`S-A15-11-PLAYERS-${n}`, async (ctx) => {
    await 所有者(ctx, `owner.a1511-${n}`, `${n}A`);
    await 所有者(ctx, `other.a1511-${n}`, `${n}B`);
    reportSeedIssue(ctx.seed.シードID, "所有者A・Bの会員はフロントの会員登録で作った（メールアドレスに実行の印）。所有者Aのトークンはケースの中でログインの API で受け取る");
  });
}

/** 所有者の会員でログインし、デッキ登録の API で採用カード0件・公開のデッキを作る */
async function デッキを作る(browser: Browser, メール: string, デッキ名: string, フォーマット: string, アーキタイプ: string): Promise<string> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    const page = await context.newPage();
    const { token, 応答 } = await ログインする(page, メール, A1511のパスワード);
    if (!token) throw new Error(`デッキの所有者 ${メール} でログインできない（HTTP ${応答.ステータス}）`);
    return await 対象デッキを作る(page, token, { デッキ名, フォーマット, 公開区分: "1", アーキタイプ, デッキカード: [] });
  } finally { await context.close(); }
}
const デッキ = (seedId: string, n: string, 所有の前: string, 名: string, needs: string) =>
  defineSeed(seedId, { needs: ["S-A15-11-MASTERS", needs] }, async ({ browser, notes, seed }) => {
    const id = await デッキを作る(browser, A1511のメール(所有の前), 名, notes.get("〔フォーマットID-A1511-共有〕"), notes.get("〔アーキタイプID-A1511-共有〕"));
    notes.set(`〔デッキID-A1511-${n}〕`, id);
    reportSeedIssue(seed.シードID, `デッキ ${id}（「${名}」・採用カード0件・公開）を、管理画面のデッキ管理でなく、所有者の会員のトークンでデッキ登録の API を呼んで作った（作成日時・更新日時は書いていない）`);
  });
デッキ("S-A15-11-OWNED-003", "003", "owner.a1511-003", "A15-11認証欠落対象-003", "S-A15-11-PLAYERS-003");
デッキ("S-A15-11-OWNED-004", "004", "owner.a1511-004", "A15-11署名確認対象-004", "S-A15-11-PLAYERS-004");
デッキ("S-A15-11-OTHER-008", "008", "other.a1511-008", "A15-11他者デッキ-008", "S-A15-11-PLAYERS-008");
デッキ("S-A15-11-OTHER-009", "009", "other.a1511-009", "A15-11他者デッキ-009", "S-A15-11-PLAYERS-009");
