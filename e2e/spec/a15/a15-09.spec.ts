/**
 * A15-09 デッキ情報登録（デッキビルダーの API の POST /api/deck）。正本: cases/A15-09_test_cases.tsv
 * 実装したケースと解釈は記録 review/A15-09_progress_2026-11-25_dev.md。
 *
 * 「ブラウザの開発者ツールで要求を送り、Network で応答を見る」の代わりに、試験ブラウザ（ケースのブラウザのコンテキスト）から
 * API へ要求を送り、HTTP ステータスと応答本文（JSON）を読む（A15-17・A15-18 と同じ）。アクセストークンは、シードの会員でログインの API から
 * 受け取る（署名鍵は使わない）。保存結果の確かめは、実行区分が「ブラウザ+DB確認」のケースの DB の参照（db/a15_09.ts）。
 * デッキの件数は、共有の環境でほかの方のデッキが増えても崩れないように、デッキ名に実行の印を付けて、その名前のデッキの数で数える（正本の外の補い）。
 * 書かないケース: 016（商品・ポイント・在庫の準備が要る）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { RUN_MARK } from "../../lib/run_marker";
import { 選手を削除済みにする, 会員を読む } from "../../db/a15_01";
import {
  アーキタイプ画像のカード名, カード番号の数, デッキのキャンペーンタグ, デッキの採用カード, デッキの詳細を読む, デッキを読む, デッキ画像のカード名, 配置ボード別の採用カード,
  名前のデッキの採用カード行数, 名前のデッキの番号,
} from "../../db/a15_09";
import { デッキを登録する, 署名を1文字変える, ログインする, 応答, 登録要求 } from "../../pages/api/a15_09_deck_register";
import { 会員の定め } from "../../seeds/a15-09";
import { 組合せの要求表 } from "../../seeds/a15-09_data";
import "../../seeds/a15-09";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 開発者ツールの代わり = "開発者ツールの代わりに、試験ブラウザからデッキ情報登録 API（POST /api/deck）へ要求を送り、応答の HTTP ステータスと本文（JSON）を読む";
const トークンの補い = "アクセストークンは、シード表の「テスト用認証データ作成機構で発行」の代わりに、シードの会員でログインの API を呼んで受け取った（値は記録しない）";
const 件数の補い = "デッキの件数は、ほかの方のデッキが増えても崩れないよう、要求のデッキ名に実行の印を付けて、その名前のデッキの数（採用カードは、その名前のデッキに紐づく行数）で数えた";

const 番号 = (ctx: CaseCtx, 呼び名: string): string => ctx.notes.get(呼び名);
const 数 = (ctx: CaseCtx, 呼び名: string): number => Number(番号(ctx, 呼び名));
const 共有型 = "〔フォーマットID-A1509-共有〕";
const 共有種 = "〔アーキタイプID-A1509-共有〕";
const 共有カード = (k: string) => `〔カードID-A1509-共有${k}〕`;
const カード名 = (k: string) => `結合試験カードA1509-共有${k}`;
const 共有タグ = (k: string) => `〔キャンペーンタグID-A1509-共有${k}〕`;
const 選手 = (ctx: CaseCtx) => 番号(ctx, "〔プレイヤーID-A1509-共有〕");
const デッキ番号 = (r: 応答): string => String(r.json?.deck_id ?? "");
/** デッキ名に実行の印を付ける（件数をほかの方のデッキと混ぜない） */
const 名 = (k: string) => `A1509-${k}-${RUN_MARK}`;

/** シードの会員でログインしてアクセストークンを受け取る */
async function トークンを受け取る(ctx: CaseCtx, 会員 = "共有"): Promise<string> {
  const 定め = 会員の定め[会員];
  if (!定め) throw new Error(`会員 ${会員} の定めが無い`);
  const { token, 応答 } = await ログインする(ctx.page, 定め.メール, 定め.パスワード);
  supplement(トークンの補い);
  note(`ログイン: POST /api/user/login・応答 HTTP ${応答.ステータス}`);
  if (!token) throw new Error(`ログインの API がアクセストークンを返さない（HTTP ${応答.ステータス} ${応答.本文}）`);
  return token;
}

/** 要求を送って、応答の要点を注記に残す */
async function 送る(ctx: CaseCtx, token: string | undefined, 要求: 登録要求, 何: string): Promise<応答> {
  const r = await デッキを登録する(ctx.page, token, 要求);
  note(`${何}: POST /api/deck${token !== undefined ? "（jwt-token 付き）" : "（jwt-token なし）"}・応答 HTTP ${r.ステータス}・本文 ${r.本文.slice(0, 600)}`);
  return r;
}

const 応答の要点 = (r: 応答): string => `応答 HTTP ${r.ステータス}・結果コード ${JSON.stringify(r.json?.code)}・結果メッセージ ${JSON.stringify(r.json?.message)}・デッキの識別子 ${JSON.stringify(r.json?.deck_id)}`;

/** 共有のマスタを使う、ふつうの登録内容（001・002 の「正常な登録内容」） */
const 正常な内容 = (ctx: CaseCtx): 登録要求 => ({
  デッキ名: "結合試験デッキ", フォーマット: 数(ctx, 共有型), アーキタイプ: 数(ctx, 共有種), 公開範囲: 1, 画像用カード: 数(ctx, 共有カード("A")),
  キャンペーンタグ: [数(ctx, 共有タグ("A")), 数(ctx, 共有タグ("B"))], カード: [{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 1 }],
});

/** 件数が増えない失敗（400・401）の確かめ。名前のデッキが 0 件で、採用カードの行も 0 */
function 追加なし(名前: string, 何: string): void {
  expect.soft(名前のデッキの番号(名前).length, `${何}: デッキ本体が追加されない（要求のデッキ名のデッキの数）`).toBe(0);
  expect.soft(名前のデッキの採用カード行数(名前), `${何}: 採用カードが追加されない（要求のデッキ名のデッキに紐づく行数）`).toBe(0);
}

// ---------------------------------------------------------------------------
// 001 正常登録
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-001", async (ctx) => {
  let token = ""; let r!: 応答;
  await ctx.step(1, async () => { note(開発者ツールの代わり); token = await トークンを受け取る(ctx); });
  await ctx.step(2, async () => { r = await 送る(ctx, token, 正常な内容(ctx), "正常な登録"); });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    expect.soft(r.json?.code, "処理結果コード").toBe(200);
    expect.soft(r.json?.message, "処理結果メッセージ").toBe("Deck register success");
    expect.soft(デッキ番号(r) !== "", "応答に発番したデッキIDが含まれる").toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 002 保存内容（デッキ本体・採用カード・所有者）
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-002", async (ctx) => {
  let token = ""; let r!: 応答; let id = "";
  await ctx.step(1, async () => { note(開発者ツールの代わり); token = await トークンを受け取る(ctx); });
  await ctx.step(2, async () => { r = await 送る(ctx, token, 正常な内容(ctx), "シード表の登録内容"); });
  await ctx.step(3, async () => { id = デッキ番号(r); note(`${応答の要点(r)}（記録したデッキID ${id}）`); });
  await ctx.step(4, async () => { note(`DB で、デッキ ${id} のデッキ本体・採用カード・所有者を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(id !== "", "応答に発番したデッキIDが含まれる").toBe(true);
    const d = デッキの詳細を読む(id);
    expect.soft(d?.名前, "デッキ名").toBe("結合試験デッキ");
    expect.soft(d?.プレイヤー, "所有者（認証したプレイヤー）").toBe(選手(ctx));
    expect.soft(d?.公開区分, "公開範囲").toBe("1");
    const 本体 = デッキを読む(id);
    expect.soft(本体?.フォーマット, "フォーマット").toBe(番号(ctx, 共有型));
    expect.soft(本体?.アーキタイプ, "アーキタイプ").toBe(番号(ctx, 共有種));
    expect.soft(デッキ画像のカード名(id), "代表カード画像（画像用カードの画像）").toBe(カード名("A"));
    expect.soft(デッキのキャンペーンタグ(id), "キャンペーンタグ").toEqual(["結合試験タグA1509-A", "結合試験タグA1509-B"]);
    expect.soft(デッキの採用カード(id).map((c) => `${c.カード名}｜${c.領域}｜${c.枚数}`), "採用カード").toEqual([`${カード名("B")}｜メインボード｜1`]);
  });
});

// ---------------------------------------------------------------------------
// 003 配置ボード 1〜6
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-003", async (ctx) => {
  let token = ""; let r!: 応答; let id = "";
  await ctx.step(1, async () => { note(開発者ツールの代わり); token = await トークンを受け取る(ctx); });
  await ctx.step(2, async () => {
    r = await 送る(ctx, token, {
      デッキ名: "配置ボード確認デッキ", フォーマット: 数(ctx, 共有型), 公開範囲: 1,
      カード: ["B", "C", "D", "E", "F", "G"].map((k, i) => ({ card_id: 数(ctx, 共有カード(k)), board_id: i + 1, count: 1 })),
    }, "配置ボード1〜6の6件");
  });
  await ctx.step(3, async () => { id = デッキ番号(r); note(`${応答の要点(r)}（記録したデッキID ${id}）`); });
  await ctx.step(4, async () => { note(`DB で、デッキ ${id} の採用カードを配置ボードごとに読んだ（1〜3 はデッキカード、4・5・6 はメイビー・アトラクション・ステッカー）`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    const b = 配置ボード別の採用カード(id);
    const 期待: [number, string][] = [[1, "B"], [2, "C"], [3, "D"], [4, "E"], [5, "F"], [6, "G"]];
    for (const [n, k] of 期待) {
      if (n === 6) expect.soft(b[n], "配置ボード6（ステッカー）の採用カード（ステッカーの表にはカードの列が無く、枚数だけ読める）").toEqual(["（カード列なし）×1"]);
      else expect.soft(b[n], `配置ボード${n}の採用カード`).toEqual([`${カード名(k)}×1`]);
    }
  });
});

// ---------------------------------------------------------------------------
// 004 キャンペーンタグ（整数・配列）
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-004", async (ctx) => {
  let token = ""; let r1!: 応答; let r2!: 応答;
  await ctx.step(1, async () => { token = await トークンを受け取る(ctx); r1 = await 送る(ctx, token, { 公開範囲: 1, キャンペーンタグ: 数(ctx, 共有タグ("A")) }, "campaign_tag_ids に整数"); });
  await ctx.step(2, async () => { r2 = await 送る(ctx, token, { 公開範囲: 1, キャンペーンタグ: [数(ctx, 共有タグ("A")), 数(ctx, 共有タグ("B"))] }, "campaign_tag_ids に配列"); });
  await ctx.step(3, async () => { note(`1回目: ${応答の要点(r1)}／2回目: ${応答の要点(r2)}。DB で各デッキのキャンペーンタグを読んだ`); });
  await ctx.expected(async () => {
    expect.soft(デッキのキャンペーンタグ(デッキ番号(r1)), "整数を指定したデッキのキャンペーンタグ").toEqual(["結合試験タグA1509-A"]);
    expect.soft(デッキのキャンペーンタグ(デッキ番号(r2)), "配列を指定したデッキのキャンペーンタグ").toEqual(["結合試験タグA1509-A", "結合試験タグA1509-B"]);
  });
});

// ---------------------------------------------------------------------------
// 005 任意項目をすべて省略
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-005", async (ctx) => {
  let token = ""; let r!: 応答; let id = "";
  await ctx.step(1, async () => { note(開発者ツールの代わり); token = await トークンを受け取る(ctx); });
  await ctx.step(2, async () => { r = await 送る(ctx, token, {}, "jwt-token 以外の任意項目をすべて省略"); });
  await ctx.step(3, async () => { id = デッキ番号(r); note(`${応答の要点(r)}（記録したデッキID ${id}）`); });
  await ctx.step(4, async () => { note(`DB で、デッキ ${id} を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    const d = デッキの詳細を読む(id);
    expect.soft(d !== null, "デッキ本体が追加された").toBe(true);
    expect.soft(d?.名前, "デッキ名が値なしで保存された").toBe("");
    expect.soft(配置ボード別の採用カード(id), "採用カードが追加されない").toEqual({ 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] });
  });
});

// ---------------------------------------------------------------------------
// 006 公開 1・非公開 2: 応答に閲覧用トークンが無く、DB には保存される
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-006", async (ctx) => {
  let token = ""; let r1!: 応答; let r2!: 応答;
  await ctx.step(1, async () => { token = await トークンを受け取る(ctx); r1 = await 送る(ctx, token, { 公開範囲: 1 }, "scope_id 1"); });
  await ctx.step(2, async () => { r2 = await 送る(ctx, token, { 公開範囲: 2 }, "scope_id 2"); });
  await ctx.step(3, async () => { note(`1回目: ${応答の要点(r1)}／2回目: ${応答の要点(r2)}`); });
  await ctx.step(4, async () => { note("DB で、返された各デッキの閲覧用トークンを読んだ"); });
  await ctx.expected(async () => {
    for (const [r, 何] of [[r1, "公開1"], [r2, "非公開2"]] as const) {
      expect.soft(r.json !== null && !("display_token" in (r.json ?? {})), `${何}の応答に閲覧用トークンが含まれない`).toBe(true);
      const id = デッキ番号(r);
      const t = デッキの詳細を読む(id)?.閲覧用トークン ?? "";
      expect.soft(id !== "" && t.startsWith(`${Number(id).toString(16)}.`) && t.length > id.length, `${何}のデッキ ${id} の閲覧用トークンが、デッキIDから作られて保存される`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 007 限定公開 3: 応答の閲覧用トークンが DB と一致
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-007", async (ctx) => {
  let token = ""; let r!: 応答;
  await ctx.step(1, async () => { token = await トークンを受け取る(ctx); r = await 送る(ctx, token, { 公開範囲: 3 }, "scope_id 3"); });
  await ctx.step(2, async () => { note(応答の要点(r)); });
  await ctx.step(3, async () => { note(`DB で、デッキ ${デッキ番号(r)} の閲覧用トークンを読んだ`); });
  await ctx.expected(async () => {
    const t = String(r.json?.display_token ?? "");
    expect.soft(t !== "", "応答に閲覧用トークンが含まれる").toBe(true);
    expect.soft(デッキの詳細を読む(デッキ番号(r))?.閲覧用トークン, "応答の閲覧用トークンが DB に保存された当該デッキの値と一致する").toBe(t);
  });
});

// ---------------------------------------------------------------------------
// 008 jwt-token なし / 009 署名を変えたトークン / 010 プレイヤーが存在しない顧客
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-008", async (ctx) => {
  const 名前 = 名("008"); let r!: 応答;
  await ctx.step(1, async () => { note(開発者ツールの代わり); supplement(件数の補い); });
  await ctx.step(2, async () => { r = await 送る(ctx, undefined, { ...正常な内容(ctx), デッキ名: 名前 }, "jwt-token ヘッダなし"); });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.step(4, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(401);
    expect.soft(typeof r.json?.code === "number" && typeof r.json?.message === "string" && String(r.json?.message) !== "", "応答に処理結果コードとメッセージが含まれる").toBe(true);
    追加なし(名前, "ヘッダなし");
  });
});

caseTest("IT-A15-09-009", async (ctx) => {
  const 名前 = 名("009"); let token = ""; let r!: 応答;
  await ctx.step(1, async () => { token = 署名を1文字変える(await トークンを受け取る(ctx)); note("有効なアクセストークンの署名の末尾1文字を変えた"); supplement(件数の補い); });
  await ctx.step(2, async () => { r = await 送る(ctx, token, { 公開範囲: 1, デッキ名: 名前 }, "署名を変えたトークン"); });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.step(4, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(401);
    expect.soft(typeof r.json?.code === "number" && typeof r.json?.message === "string" && String(r.json?.message) !== "", "応答に処理結果コードとメッセージが含まれる").toBe(true);
    追加なし(名前, "署名を変えたトークン");
  });
});

caseTest("IT-A15-09-010", async (ctx) => {
  const 名前 = 名("010"); let token = ""; let r!: 応答;
  const 定め = 会員の定め["010"];
  await ctx.step(1, async () => { note(開発者ツールの代わり); supplement(件数の補い); });
  await ctx.step(2, async () => {
    token = await トークンを受け取る(ctx, "010");
    const m = 会員を読む(定め.メール);
    if (!m?.選手ID) throw new Error(`試験会員 ${定め.メール} の選手が見つからない`);
    選手を削除済みにする("A15-09 010: プレイヤーが存在しない顧客", m.選手ID, 定め.メール);
    supplement("「プレイヤーが存在しない顧客IDを持つ正規署名済みトークン」は、E2E が作った試験会員でログインしてトークンを受け取ったあと、その会員の選手だけを削除済みにして作った（lib/db_write.ts・E2E の試験会員の選手だけ）");
    r = await 送る(ctx, token, { 公開範囲: 1, デッキ名: 名前 }, "プレイヤーが存在しない顧客のトークン");
  });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.step(4, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(401);
    expect.soft(typeof r.json?.code === "number" && typeof r.json?.message === "string" && String(r.json?.message) !== "", "応答に処理結果コードとメッセージが含まれる").toBe(true);
    追加なし(名前, "プレイヤー不在");
  });
});

// ---------------------------------------------------------------------------
// 013 scope_id 4 / 014 board_id 7 / 018 未登録・範囲外 / 039 一部が未登録 / 041 認証が先
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-013", async (ctx) => {
  const 名前 = 名("013"); let token = ""; let r!: 応答;
  await ctx.step(1, async () => { token = await トークンを受け取る(ctx); supplement(件数の補い); r = await 送る(ctx, token, { 公開範囲: 4, デッキ名: 名前 }, "scope_id 4"); });
  await ctx.step(2, async () => { note(応答の要点(r)); });
  await ctx.step(3, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(400);
    expect.soft(typeof r.json?.code === "number" && typeof r.json?.message === "string" && String(r.json?.message) !== "", "応答に処理結果コードとメッセージが含まれる").toBe(true);
    追加なし(名前, "scope_id 4");
  });
});

caseTest("IT-A15-09-014", async (ctx) => {
  const 名前 = 名("014"); let token = ""; let r!: 応答;
  await ctx.step(1, async () => { note("cards に card_id（共有B）・board_id 7・count 1 を指定する（配置ボード 7 は未登録）"); token = await トークンを受け取る(ctx); supplement(件数の補い); });
  await ctx.step(2, async () => { r = await 送る(ctx, token, { 公開範囲: 1, デッキ名: 名前, カード: [{ card_id: 数(ctx, 共有カード("B")), board_id: 7, count: 1 }] }, "board_id 7"); });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.step(4, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(400);
    expect.soft(typeof r.json?.code === "number" && typeof r.json?.message === "string" && String(r.json?.message) !== "", "応答に処理結果コードとメッセージが含まれる").toBe(true);
    追加なし(名前, "board_id 7");
  });
});

caseTest("IT-A15-09-018", async (ctx) => {
  const 名前 = 名("018"); let token = ""; const rs: 応答[] = [];
  const 型 = () => 数(ctx, 共有型);
  const 送る4 = async (カード: { card_id: number; board_id: number; count: number }[], 何: string) => { rs.push(await 送る(ctx, token, { フォーマット: 型(), 公開範囲: 1, デッキ名: 名前, カード }, 何)); };
  await ctx.step(1, async () => { supplement(件数の補い); note(`DB で、デッキ名「${名前}」のデッキの数を記録した（${名前のデッキの番号(名前).length}件）`); });
  await ctx.step(2, async () => {
    token = await トークンを受け取る(ctx);
    if (カード番号の数(15999018) !== 0) throw new Error("カードID 15999018 が登録されている（シード表は未登録。止める）");
    await 送る4([{ card_id: 15999018, board_id: 1, count: 1 }], "未登録のカードID（board 1）");
  });
  await ctx.step(3, async () => { await 送る4([{ card_id: 15999018, board_id: 4, count: 1 }], "未登録のカードID（board 4）"); });
  await ctx.step(4, async () => { await 送る4([{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 0 }], "count 0"); });
  await ctx.step(5, async () => { await 送る4([{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 2147483648 }], "count 2147483648"); });
  await ctx.step(6, async () => { note(rs.map((r, i) => `${i + 1}回目: ${応答の要点(r)}`).join("／")); });
  await ctx.step(7, async () => { note(`DB で、デッキ名「${名前}」のデッキの数を読んだ`); });
  await ctx.expected(async () => {
    rs.forEach((r, i) => expect.soft(r.ステータス, `${i + 1}回目の HTTP ステータス`).toBe(400));
    expect.soft(rs.length, "要求を送った回数").toBe(4);
    expect.soft(名前のデッキの番号(名前).length, "デッキの件数が手順1の記録（0件）から増えない").toBe(0);
  });
});

caseTest("IT-A15-09-039", async (ctx) => {
  const 名前 = 名("039"); let token = ""; let r!: 応答;
  await ctx.step(1, async () => { supplement(件数の補い); note(`DB で、デッキ名「${名前}」のデッキ本体 ${名前のデッキの番号(名前).length} 件・採用カード ${名前のデッキの採用カード行数(名前)} 行を記録した`); });
  await ctx.step(2, async () => {
    token = await トークンを受け取る(ctx);
    if (カード番号の数(15999039) !== 0) throw new Error("カードID 15999039 が登録されている（シード表は未登録。止める）");
    r = await 送る(ctx, token, {
      フォーマット: 数(ctx, 共有型), 公開範囲: 1, デッキ名: 名前,
      カード: [{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 1 }, { card_id: 15999039, board_id: 1, count: 1 }],
    }, "登録済みのカードと未登録のカードの2件");
  });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.step(4, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(400);
    追加なし(名前, "一部が未登録");
  });
});

caseTest("IT-A15-09-041", async (ctx) => {
  const 名前 = 名("041"); let r!: 応答;
  await ctx.step(1, async () => { supplement(件数の補い); note(`DB で、デッキ名「${名前}」のデッキ本体 ${名前のデッキの番号(名前).length} 件・採用カード ${名前のデッキの採用カード行数(名前)} 行を記録した`); });
  await ctx.step(2, async () => {
    if (カード番号の数(15999041) !== 0) throw new Error("カードID 15999041 が登録されている（シード表は未登録。止める）");
    r = await 送る(ctx, undefined, { フォーマット: 数(ctx, 共有型), 公開範囲: 1, デッキ名: 名前, カード: [{ card_id: 15999041, board_id: 1, count: 1 }] }, "jwt-token ヘッダなし・未登録のカード");
  });
  await ctx.step(3, async () => { note(応答の要点(r)); });
  await ctx.step(4, async () => { note(`DB で、デッキ名「${名前}」のデッキ・採用カードの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス（400 にならず 401）").toBe(401);
    追加なし(名前, "認証が先");
  });
});

// ---------------------------------------------------------------------------
// 040 枚数の上限 / 042 同じ内容を2回
// ---------------------------------------------------------------------------
caseTest("IT-A15-09-040", async (ctx) => {
  let token = ""; let r!: 応答;
  await ctx.step(1, async () => {
    token = await トークンを受け取る(ctx);
    r = await 送る(ctx, token, { フォーマット: 数(ctx, 共有型), 公開範囲: 1, カード: [{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 2147483647 }] }, "count 2147483647");
  });
  await ctx.step(2, async () => { note(応答の要点(r)); });
  await ctx.step(3, async () => { note(`DB で、デッキ ${デッキ番号(r)} のデッキ・採用カード・レギュレーション違反フラグを読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    const id = デッキ番号(r);
    const d = デッキの詳細を読む(id);
    expect.soft(d !== null, "デッキが保存された").toBe(true);
    expect.soft(配置ボード別の採用カード(id)[1], "カード共有Bの採用枚数").toEqual([`${カード名("B")}×2147483647`]);
    expect.soft(d?.違反, "レギュレーション違反フラグが有り").toBe(true);
  });
});

caseTest("IT-A15-09-042", async (ctx) => {
  const 名前 = 名("042"); let token = ""; let r1!: 応答; let r2!: 応答;
  const 内容 = (): 登録要求 => ({ フォーマット: 数(ctx, 共有型), 公開範囲: 3, デッキ名: 名前, カード: [{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 1 }] });
  await ctx.step(1, async () => { supplement(件数の補い); note(`DB で、デッキ名「${名前}」のデッキの数を記録した（${名前のデッキの番号(名前).length}件）`); });
  await ctx.step(2, async () => { token = await トークンを受け取る(ctx); r1 = await 送る(ctx, token, 内容(), "scope_id 3 の登録（1回目）"); });
  await ctx.step(3, async () => { r2 = await 送る(ctx, token, 内容(), "手順2と同じ内容（2回目）"); });
  await ctx.step(4, async () => { note(`1回目: ${応答の要点(r1)}・閲覧用トークン ${r1.json?.display_token ? "あり" : "なし"}／2回目: ${応答の要点(r2)}・閲覧用トークン ${r2.json?.display_token ? "あり" : "なし"}`); });
  await ctx.step(5, async () => { note(`DB で、デッキ名「${名前}」のデッキの数を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r1.ステータス, "1回目の HTTP ステータス").toBe(200);
    expect.soft(r2.ステータス, "2回目の HTTP ステータス").toBe(200);
    expect.soft(デッキ番号(r1) !== "" && デッキ番号(r1) !== デッキ番号(r2), "デッキIDが互いに異なる").toBe(true);
    const t1 = String(r1.json?.display_token ?? ""), t2 = String(r2.json?.display_token ?? "");
    expect.soft(t1 !== "" && t1 !== t2, "閲覧用トークンも互いに異なる").toBe(true);
    expect.soft(名前のデッキの番号(名前).length, "デッキが手順1の記録（0件）から2件増える").toBe(2);
  });
});

// ---------------------------------------------------------------------------
// 022・035・036・037 代表カード画像（画像は、画像を持つカードの名前で確かめる）
// ---------------------------------------------------------------------------
const 画像の補い = "固定のカード画像ID（15931・15932・15933 など）は、カード登録CSVで取り込んだ画像に代えたため、「その画像を持つカードの名前」で確かめた（共有A=結合試験カードA1509-共有A・共有D=結合試験カードA1509-共有D・アーキタイプ共有の代表画像=結合試験カードA1509-022画像用）";

caseTest("IT-A15-09-022", async (ctx) => {
  let token = ""; const rs: 応答[] = [];
  const 基 = (): 登録要求 => ({ フォーマット: 数(ctx, 共有型), 公開範囲: 1, 画像用カード: 数(ctx, 共有カード("A")), アーキタイプ: 数(ctx, 共有種), カード: [{ card_id: 数(ctx, 共有カード("D")), board_id: 3, count: 1 }] });
  await ctx.step(1, async () => { token = await トークンを受け取る(ctx); supplement(画像の補い); rs.push(await 送る(ctx, token, 基(), "image_card_id・archetype_id・統率領域D")); });
  await ctx.step(2, async () => { const { 画像用カード: _, ...x } = 基(); void _; rs.push(await 送る(ctx, token, x, "image_card_id を省く")); });
  await ctx.step(3, async () => { const { 画像用カード: _a, アーキタイプ: _b, ...x } = 基(); void _a; void _b; rs.push(await 送る(ctx, token, x, "image_card_id と archetype_id を省く")); });
  await ctx.step(4, async () => {
    const { 画像用カード: _a, アーキタイプ: _b, ...x } = 基(); void _a; void _b;
    rs.push(await 送る(ctx, token, { ...x, カード: [{ card_id: 数(ctx, 共有カード("B")), board_id: 1, count: 1 }] }, "image_card_id と archetype_id を省き、メインにB"));
  });
  await ctx.step(5, async () => { note(rs.map((r, i) => `${i + 1}回目: ${応答の要点(r)}`).join("／") + "。DB で各デッキの代表カード画像を読んだ"); });
  await ctx.expected(async () => {
    expect.soft(rs.length, "要求を送った回数").toBe(4);
    const 画像 = rs.map((r) => デッキ画像のカード名(デッキ番号(r)));
    expect.soft(画像[0], "手順1の代表カード画像（共有Aの画像＝15932）").toBe(カード名("A"));
    expect.soft(画像[1], "手順2の代表カード画像（アーキタイプ共有の代表画像＝15933）").toBe(アーキタイプ画像のカード名(番号(ctx, 共有種)));
    expect.soft(アーキタイプ画像のカード名(番号(ctx, 共有種)), "アーキタイプ共有の代表画像の持ち主（専用のカード）").toBe("結合試験カードA1509-022画像用");
    expect.soft(画像[2], "手順3の代表カード画像（統率領域のカードDの画像＝15931）").toBe(カード名("D"));
    expect.soft(画像[3], "手順4の代表カード画像（値なし）").toBe("");
  });
});

caseTest("IT-A15-09-035", async (ctx) => {
  let token = ""; let r!: 応答;
  await ctx.step(1, async () => {
    token = await トークンを受け取る(ctx); supplement(画像の補い);
    r = await 送る(ctx, token, { フォーマット: 数(ctx, "〔フォーマットID-A1509-035〕"), 公開範囲: 1, 画像用カード: 数(ctx, "〔カードID-A1509-035A〕"), アーキタイプ: 数(ctx, "〔アーキタイプID-A1509-035〕") }, "画像の無いカードを image_card_id に指定");
  });
  await ctx.step(2, async () => { note(応答の要点(r)); });
  await ctx.step(3, async () => { note(`DB で、デッキ ${デッキ番号(r)} の代表カード画像を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    expect.soft(アーキタイプ画像のカード名(番号(ctx, "〔アーキタイプID-A1509-035〕")), "アーキタイプの代表画像は設定されている（シード表の状態）").toBe("結合試験カードA1509-035B");
    expect.soft(デッキ画像のカード名(デッキ番号(r)), "代表カード画像が値なしで保存され、アーキタイプの代表画像（150903531）にならない").toBe("");
  });
});

caseTest("IT-A15-09-036", async (ctx) => {
  let token = ""; let r!: 応答;
  await ctx.step(1, async () => {
    token = await トークンを受け取る(ctx); supplement(画像の補い);
    r = await 送る(ctx, token, {
      フォーマット: 数(ctx, "〔フォーマットID-A1509-036〕"), 公開範囲: 1, アーキタイプ: 数(ctx, "〔アーキタイプID-A1509-036〕"),
      カード: [{ card_id: 数(ctx, "〔カードID-A1509-036〕"), board_id: 3, count: 1 }],
    }, "代表画像の無いアーキタイプ・統率領域に画像つきのカード");
  });
  await ctx.step(2, async () => { note(応答の要点(r)); });
  await ctx.step(3, async () => { note(`DB で、デッキ ${デッキ番号(r)} の代表カード画像を読んだ`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    expect.soft(アーキタイプ画像のカード名(番号(ctx, "〔アーキタイプID-A1509-036〕")), "アーキタイプに代表画像が無い（シード表の状態）").toBe("");
    expect.soft(デッキ画像のカード名(デッキ番号(r)), "代表カード画像が値なしで保存され、統率領域のカードの画像（150903631）にならない").toBe("");
  });
});

caseTest("IT-A15-09-037", async (ctx) => {
  let token = ""; const rs: 応答[] = [];
  const 内容 = (順: string[]): 登録要求 => ({ フォーマット: 数(ctx, "〔フォーマットID-A1509-037〕"), 公開範囲: 1, カード: 順.map((k) => ({ card_id: 数(ctx, `〔カードID-A1509-037${k}〕`), board_id: 3, count: 1 })) });
  await ctx.step(1, async () => { token = await トークンを受け取る(ctx); supplement(画像の補い); rs.push(await 送る(ctx, token, 内容(["A", "B"]), "統率領域 A→B の順")); });
  await ctx.step(2, async () => { rs.push(await 送る(ctx, token, 内容(["B", "A"]), "統率領域 B→A の順")); });
  await ctx.step(3, async () => { note(rs.map((r, i) => `${i + 1}回目: ${応答の要点(r)}`).join("／")); });
  await ctx.step(4, async () => { note("DB で、各デッキの代表カード画像を読んだ"); });
  await ctx.expected(async () => {
    expect.soft(rs.length, "要求を送った回数").toBe(2);
    expect.soft(デッキ画像のカード名(デッキ番号(rs[0])), "1回目の代表カード画像（最後の統率領域のカード B の画像＝150903722）").toBe("結合試験カードA1509-037B");
    expect.soft(デッキ画像のカード名(デッキ番号(rs[1])), "2回目の代表カード画像（最後の統率領域のカード A の画像＝150903721）").toBe("結合試験カードA1509-037A");
  });
});

// ---------------------------------------------------------------------------
// レギュレーション違反フラグ（020・024〜034・038 と、組合せ 043〜063）
// ---------------------------------------------------------------------------
type 要求の組 = { 型: string; アーキタイプ?: string; カード?: [string, number, number][] };
type 規定の定め = { 送る: number[]; 応答: number; DB: number; 要求: 要求の組[]; 違反: boolean[] };
const F = (k: string) => `〔フォーマットID-A1509-${k}〕`;
const C = (k: string) => `〔カードID-A1509-${k}〕`;
const A = (k: string) => `〔アーキタイプID-A1509-${k}〕`;
const 全部1 = (型: string, 板: number, ...末: string[]): 要求の組 => ({ 型: F(型), カード: 末.map((m) => [C(`${型}${m}`), 板, 1] as [string, number, number]) });
const 規定の定め表: Record<string, 規定の定め> = {
  "IT-A15-09-020": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("020"), カード: [[C("020B"), 1, 1]] }, { 型: F("020"), カード: [[C("020A"), 1, 1]] }] },
  "IT-A15-09-024": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("024A"), アーキタイプ: A("024A") }, { 型: F("024A"), アーキタイプ: A("024B") }] },
  "IT-A15-09-025": { 送る: [1, 2, 3, 4], 応答: 5, DB: 6, 違反: [true, false, false, true], 要求: [{ 型: F("025") }, 全部1("025", 3, "A"), 全部1("025", 3, "A", "B"), 全部1("025", 3, "A", "B", "C")] },
  "IT-A15-09-026": { 送る: [1, 2, 3, 4], 応答: 5, DB: 6, 違反: [true, false, false, true], 要求: [全部1("026", 1, "A"), 全部1("026", 1, "A", "B"), 全部1("026", 1, "A", "B", "C"), 全部1("026", 1, "A", "B", "C", "D")] },
  "IT-A15-09-027": { 送る: [1, 2, 3, 4], 応答: 5, DB: 6, 違反: [true, false, false, true], 要求: [全部1("027", 2, "A"), 全部1("027", 2, "A", "B"), 全部1("027", 2, "A", "B", "C"), 全部1("027", 2, "A", "B", "C", "D")] },
  "IT-A15-09-028": {
    送る: [1, 2, 3, 4], 応答: 5, DB: 6, 違反: [false, true, true, true],
    要求: [["B", "C", "A"], ["D", "C", "A"], ["B", "D", "A"], ["B", "C", "E"]].map(([m, s, t]) => ({ 型: F("028"), カード: [[C(`028${m}`), 1, 1], [C(`028${s}`), 2, 1], [C(`028${t}`), 3, 1]] as [string, number, number][] })),
  },
  "IT-A15-09-029": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("029"), カード: [[C("029A"), 1, 1]] }, { 型: F("029"), カード: [[C("029A"), 1, 2], [C("029B"), 1, 2]] }] },
  "IT-A15-09-030": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("030"), カード: [[C("030"), 1, 4]] }, { 型: F("030"), カード: [[C("030"), 1, 5]] }] },
  "IT-A15-09-031": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("031"), カード: [[C("031"), 1, 1]] }, { 型: F("031"), カード: [[C("031"), 1, 2]] }] },
  "IT-A15-09-032": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("032"), カード: [[C("032"), 1, 3]] }, { 型: F("032"), カード: [[C("032"), 1, 4]] }] },
  "IT-A15-09-033": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("033"), カード: [[C("033A"), 1, 8]] }, { 型: F("033"), カード: [[C("033B"), 1, 5]] }] },
  "IT-A15-09-034": { 送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true], 要求: [{ 型: F("034"), カード: [[C("034A"), 3, 1]] }, { 型: F("034"), カード: [[C("034B"), 3, 1]] }] },
  "IT-A15-09-038": {
    送る: [1, 2], 応答: 3, DB: 4, 違反: [false, true],
    要求: [
      { 型: F("038"), カード: [[C("038A"), 3, 1], [C("038B"), 1, 1]] },
      { 型: F("038"), カード: [[C("038A"), 3, 1], [C("038C"), 3, 1], [C("038B"), 1, 1], [C("038D"), 1, 1]] },
    ],
  },
};
for (const [id, v] of Object.entries(組合せの要求表)) {
  規定の定め表[id] = { 送る: [1], 応答: 2, DB: 3, 違反: [v.違反], 要求: [{ 型: v.フォーマット, アーキタイプ: v.アーキタイプ ?? undefined, カード: v.カード }] };
}

/** 要求の組から、控えた番号で要求の中身を作る（scope_id 1） */
function 規定の要求(ctx: CaseCtx, q: 要求の組): 登録要求 {
  return {
    フォーマット: 数(ctx, q.型), 公開範囲: 1,
    ...(q.アーキタイプ ? { アーキタイプ: 数(ctx, q.アーキタイプ) } : {}),
    ...(q.カード ? { カード: q.カード.map(([c, b, n]) => ({ card_id: 数(ctx, c), board_id: b, count: n })) } : {}),
  };
}

function 規定のケース(id: string) {
  const o = 規定の定め表[id];
  if (!o) throw new Error(`${id} の定めが無い`);
  return async (ctx: CaseCtx): Promise<void> => {
    let token = ""; const rs: 応答[] = [];
    for (let i = 0; i < o.送る.length; i++) {
      await ctx.step(o.送る[i], async () => {
        if (i === 0) { note(開発者ツールの代わり); token = await トークンを受け取る(ctx); }
        rs.push(await 送る(ctx, token, 規定の要求(ctx, o.要求[i]), `要求${i + 1}回目`));
      });
    }
    await ctx.step(o.応答, async () => { note(rs.map((r, i) => `${i + 1}回目: ${応答の要点(r)}`).join("／")); });
    await ctx.step(o.DB, async () => { note(`DB で、応答の各デッキID（${rs.map(デッキ番号).join("・")}）のデッキとレギュレーション違反フラグを読んだ`); });
    await ctx.expected(async () => {
      expect.soft(rs.length, "要求を送った回数").toBe(o.要求.length);
      rs.forEach((r, i) => {
        expect.soft(r.ステータス, `${i + 1}回目の HTTP ステータス`).toBe(200);
        expect.soft(r.json?.code === 200 && r.json?.message === "Deck register success" && デッキ番号(r) !== "", `${i + 1}回目の応答（処理結果コード・メッセージ・デッキID）`).toBe(true);
        const d = デッキの詳細を読む(デッキ番号(r));
        expect.soft(d !== null, `${i + 1}回目のデッキが保存された`).toBe(true);
        expect.soft(d?.違反, `${i + 1}回目のレギュレーション違反フラグ（${o.違反[i] ? "有り" : "無し"}）`).toBe(o.違反[i]);
      });
    });
  };
}

caseTest("IT-A15-09-020", 規定のケース("IT-A15-09-020"));
caseTest("IT-A15-09-024", 規定のケース("IT-A15-09-024"));
caseTest("IT-A15-09-025", 規定のケース("IT-A15-09-025"));
caseTest("IT-A15-09-026", 規定のケース("IT-A15-09-026"));
caseTest("IT-A15-09-027", 規定のケース("IT-A15-09-027"));
caseTest("IT-A15-09-028", 規定のケース("IT-A15-09-028"));
caseTest("IT-A15-09-029", 規定のケース("IT-A15-09-029"));
caseTest("IT-A15-09-030", 規定のケース("IT-A15-09-030"));
caseTest("IT-A15-09-031", 規定のケース("IT-A15-09-031"));
caseTest("IT-A15-09-032", 規定のケース("IT-A15-09-032"));
caseTest("IT-A15-09-033", 規定のケース("IT-A15-09-033"));
caseTest("IT-A15-09-034", 規定のケース("IT-A15-09-034"));
caseTest("IT-A15-09-038", 規定のケース("IT-A15-09-038"));
caseTest("IT-A15-09-043", 規定のケース("IT-A15-09-043"));
caseTest("IT-A15-09-044", 規定のケース("IT-A15-09-044"));
caseTest("IT-A15-09-045", 規定のケース("IT-A15-09-045"));
caseTest("IT-A15-09-046", 規定のケース("IT-A15-09-046"));
caseTest("IT-A15-09-047", 規定のケース("IT-A15-09-047"));
caseTest("IT-A15-09-048", 規定のケース("IT-A15-09-048"));
caseTest("IT-A15-09-049", 規定のケース("IT-A15-09-049"));
caseTest("IT-A15-09-050", 規定のケース("IT-A15-09-050"));
caseTest("IT-A15-09-051", 規定のケース("IT-A15-09-051"));
caseTest("IT-A15-09-052", 規定のケース("IT-A15-09-052"));
caseTest("IT-A15-09-053", 規定のケース("IT-A15-09-053"));
caseTest("IT-A15-09-054", 規定のケース("IT-A15-09-054"));
caseTest("IT-A15-09-055", 規定のケース("IT-A15-09-055"));
caseTest("IT-A15-09-056", 規定のケース("IT-A15-09-056"));
caseTest("IT-A15-09-057", 規定のケース("IT-A15-09-057"));
caseTest("IT-A15-09-058", 規定のケース("IT-A15-09-058"));
caseTest("IT-A15-09-059", 規定のケース("IT-A15-09-059"));
caseTest("IT-A15-09-060", 規定のケース("IT-A15-09-060"));
caseTest("IT-A15-09-061", 規定のケース("IT-A15-09-061"));
caseTest("IT-A15-09-062", 規定のケース("IT-A15-09-062"));
caseTest("IT-A15-09-063", 規定のケース("IT-A15-09-063"));
