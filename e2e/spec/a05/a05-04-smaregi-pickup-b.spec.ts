/**
 * A05-04 スマレジ受信処理のうち、非会員の複数受注（069）と、注文への反映にともなうポイント（081・082・085）。正本: cases/A05-04_test_cases.tsv。
 * 読み替えは spec/a05/a05-04-smaregi.spec.ts と同じ（取引は API で登録・待ちはこのケースの取引の処理）。
 * 店頭受取・スムーズ店頭受取の受注は、フロントで注文し、アプリ（10分ごとの cron）がスマレジへ商品として載せたものを使う（seeds/a05-04-smaregi.ts）。
 * テストコードの指紋はファイルごとなので、群ごとにファイルを分けている（流し済みのエビデンスを古くしないため）。
 */
import { test } from "@playwright/test";
import * as sm from "../../db/a01_01_smaregi";
import * as a5 from "../../db/a05_04_smaregi";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import * as api from "../../lib/smaregi_api";
import { 作ったものの, 本店の端末ID, 取引のメモ, 販売価格 } from "../../seeds/a05-04-smaregi";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 待ち上限ms = 300_000;

const 送信の読み替え = "手順2の「開発者ツールの Console から Webhook を送信する」は、スマレジ試験環境の API で取引（通常の取引・店舗ID 1 に対応するスマレジの店舗・"
  + `端末ID ${本店の端末ID}・単価 ${販売価格}）を登録して行った。スマレジが開発環境へ取引の Webhook を送る（偽の Webhook は送らない。アプリはスマレジの取引情報取得 API で取引を読むため）`;
const 待ちの読み替え = "手順3の「受信したスマレジ Webhook と非同期処理のジョブの待機中・実行中がいずれも0件になるまで待つ」は、共有の開発環境ではほかの方の処理があるので、"
  + "このケースの取引の処理（非同期処理）が終わるまで待った（最長5分。超えたら失敗）";
const 取引IDの読み替え = (号: string, 取引ID: string) => `正本の取引ID「TX-A0504-CB${号}-A」は、スマレジが振った取引ID ${取引ID} で読む`;

async function トップを開く(ctx: CaseCtx): Promise<void> {
  await ctx.page.goto("/");
  await ctx.page.waitForLoadState("load");
}

/** このケースの取引の処理が終わるまで待つ（最長5分。超えたら投げる） */
async function 処理を待つ(取引ID: string): Promise<sm.処理[]> {
  const start = Date.now();
  for (;;) {
    const tx = sm.取引の処理(取引ID);
    if (tx.length > 0 && tx.every((j) => j.状態 === "completed" || j.状態 === "failed")) {
      note(`取引 ${取引ID} の処理 ${JSON.stringify(tx)}・元の Webhook の受信 ${JSON.stringify(sm.処理の元の受信(tx.map((j) => j.番号)))}。`
        + `待った時間 ${Math.round((Date.now() - start) / 1000)} 秒。環境全体の待機中・実行中 ${sm.待機中と実行中の件数()} 件（ほかの方の処理を含む。参考）`);
      return tx;
    }
    if (Date.now() - start > 待ち上限ms) throw new Error(`取引 ${取引ID} の処理が ${待ち上限ms / 1000} 秒たっても終わらない: ${JSON.stringify(tx)}`);
    await sleep(5000);
  }
}

const 受注の文 = (o: a5.受注) => `受注ID ${o.受注ID}・注文番号 ${o.注文番号 || "空"}・ステータス ${o.状態}・会員ID ${o.会員ID || "なし（非会員）"}・取引ID ${o.取引ID || "なし"}`
  + `・注文日 ${o.注文日}・配送情報 ${o.配送情報の件数} 件（${o.配送方法.join("、") || "なし"}）・移行先受注データID ${o.移行先受注ID || "未設定"}・スマレジコード ${o.スマレジコード || "なし"}`;

// ---------------------------------------------------------------- 069 非会員の複数受注・081・082・085 注文への反映にともなうポイント

const 受取の読み替え = "正本のスマレジコード（「2905040810011」など）は DB に書かず、アプリ（10分ごとの cron）が店頭受取・スムーズ店頭受取の受注をスマレジへ商品として載せたときに振った値で読む。"
  + "取引の明細の「商品ID・商品コードとも2905040…」は、その商品（スマレジの商品ID）で読む（シードの注記）";
const 呼出の読み替え = "「スマレジ試験環境で会員あてに送られた付与ポイント」「スマレジ試験環境の会員の保有ポイント」は、スマレジの API が会員の保有ポイントを返さないので、"
  + "アプリがスマレジへ送った呼出の記録（アプリの API 呼出の記録。取引の登録より後のこの会員あてのもの）で読む";

type 受取の結果 = { 取引ID: string; 元: a5.受注[]; 新規: a5.受注[]; 新規の明細: a5.明細[]; 呼出: a5.呼出[]; 前の保有ポイント: number; 後の保有ポイント: number };

async function 受取の取引を流す(ctx: CaseCtx, 号: string, 会員つき: boolean, ポイントも: { 付与: number; 使用: number } | undefined): Promise<受取の結果> {
  const { step } = ctx;
  const s = 作ったものの(号);
  supplement(送信の読み替え);
  supplement(待ちの読み替え);
  supplement(受取の読み替え);
  const 元ID = [...new Set(s.受取.map((x) => x.受注ID))];
  const 前の保有ポイント = a5.保有ポイント(s.会員.会員ID);
  note(`取引の前: ${元ID.map((id) => 受注の文(a5.受注の(id))).join(" / ")}。会員 ${s.会員.会員ID} の保有ポイント ${前の保有ポイント}`);
  let 取引ID = "";
  let より後 = 0;
  await step(1, async () => { await トップを開く(ctx); });
  await step(2, async () => {
    const 載った = [...new Map(s.受取.map((x) => [x.スマレジ商品ID, x])).values()];
    const 明細 = [
      ...載った.map((x) => ({ 商品ID: x.スマレジ商品ID, 単価: x.価格, 数: 1 })),
      ...s.商品.map((p) => ({ 商品ID: p.スマレジ商品ID, 単価: 販売価格, 数: 1 })),
    ];
    より後 = a5.呼出の番号の最大();
    取引ID = await api.取引を登録する({
      店舗ID: s.スマレジ店舗ID, 端末ID: 本店の端末ID, 明細, メモ: 取引のメモ(`IT-A05-04-${号}`),
      ...(会員つき ? { 会員ID: s.会員.スマレジ会員ID } : {}), ...(ポイントも ?? {}),
    });
    supplement(取引IDの読み替え(号, 取引ID));
    note(`スマレジ試験環境に取引 ${取引ID} を登録した（${会員つき ? `会員ID ${s.会員.スマレジ会員ID}` : "会員ID 未設定（非会員）"}`
      + `${ポイントも ? `・付与ポイント ${ポイントも.付与}・使用ポイント ${ポイントも.使用}` : ""}・明細: `
      + `${[...載った.map((x) => `スマレジコード ${x.スマレジコード} の商品（スマレジの商品ID ${x.スマレジ商品ID}・単価 ${x.価格}）1個`), ...s.商品.map((p) => `ついで買い ${p.商品コード}（スマレジの商品ID ${p.スマレジ商品ID}）1個`)].join("、")}）`);
  });
  await step(3, async () => { await 処理を待つ(取引ID); });
  let r!: 受取の結果;
  await step(4, async () => {
    // アプリの非同期のポイントの送りを少し待つ（取引の処理のあとに別の処理で送ることがあるため）
    await sleep(30_000);
    const 元 = 元ID.map((id) => a5.受注の(id));
    const 新規 = a5.取引の受注(取引ID).filter((o) => !元ID.includes(o.受注ID));
    const 呼出 = 会員つき ? a5.会員あての呼出(s.会員.スマレジ会員ID, より後) : [];
    r = { 取引ID, 元, 新規, 新規の明細: 新規.length === 1 ? a5.受注の明細(新規[0].受注ID) : [], 呼出, 前の保有ポイント, 後の保有ポイント: a5.保有ポイント(s.会員.会員ID) };
    note(`DB: 元の受注: ${元.map(受注の文).join(" / ")}。取引ID ${取引ID} の新規受注 ${新規.length} 件: ${新規.map(受注の文).join(" / ") || "なし"}。`
      + `新規受注の明細: ${r.新規の明細.map((m) => `${m.商品コード}×${m.数}`).join("、") || "なし"}。`
      + `会員 ${s.会員.会員ID} の保有ポイント ${前の保有ポイント}→${r.後の保有ポイント}。`
      + `元の受注のポイント履歴: ${元.map((o) => `受注ID ${o.受注ID}: ${a5.受注のポイント履歴(o.受注ID).map((h) => `${h.種類}・${h.増減}・備考「${h.備考}」`).join("、") || "なし"}`).join(" / ")}。`
      + `受注のスマレジ連携エラーの印・ポイント連携エラー: ${元.map((o) => `受注ID ${o.受注ID}: ${o.スマレジ連携エラー ? "あり" : "なし"}・「${o.ポイント連携エラー}」`).join(" / ")}`);
    if (会員つき) {
      supplement(呼出の読み替え);
      note(`アプリがスマレジの会員 ${s.会員.スマレジ会員ID} あてに送った呼出（取引の登録より後）: ${呼出.map((c) => `${c.日時} ${c.種類} ${c.送り方} ${c.宛先} ${c.応答} ${c.中身}`).join(" / ") || "なし"}`);
    }
  });
  return r;
}

const ポイントの送り = (r: 受取の結果) => r.呼出.filter((c) => /\/point(\/|$)/.test(c.宛先) && c.送り方 !== "GET").map((c) => `${c.送り方} ${c.宛先.replace(/^\/pos\/customers\/[^/]+/, "")} ${c.中身} ${c.応答}`);
const 購入の履歴 = (受注ID: string) => a5.受注のポイント履歴(受注ID).filter((h) => h.種類 === "購入型").map((h) => `${h.種類}・${h.増減}`);
const エラーの文 = (o: a5.受注) => `スマレジ連携エラーの印 ${o.スマレジ連携エラー ? "あり" : "なし"}・ポイント連携エラー「${o.ポイント連携エラー}」`;

caseTest("IT-A05-04-069", async (ctx) => {
  const s = 作ったものの("069");
  const r = await 受取の取引を流す(ctx, "069", false, undefined);
  await ctx.expected(async () => {
    expect.soft(r.元.map((o) => o.状態), "受注〔受注番号-A0504-069A〕と〔受注番号-A0504-069B〕がともに「引き渡し済み」").toEqual(["引渡し済み", "引渡し済み"]);
    expect.soft(r.新規.length, `両受注とついで買い分を統合した取引ID ${r.取引ID} の新規受注が1件`).toBe(1);
    expect.soft(r.新規の明細.map((m) => m.商品コード).sort(), "新規受注が、両受注の分と商品A0504-CB069-Qのついで買い分の明細を持つ")
      .toEqual([...s.受取.map((x) => x.商品コード), s.商品[0].商品コード].sort());
    expect.soft(r.新規.map((o) => o.配送方法.join("、")), "新規受注の配送方法が「店頭受取」").toEqual(["店頭受取"]);
    expect.soft(r.新規.map((o) => o.注文日), `新規受注の注文日が〔受注番号-A0504-069A〕の注文日（${r.元[0].注文日}）`).toEqual([r.元[0].注文日]);
    expect.soft(r.新規.map((o) => o.会員ID), "新規受注の会員状態が「非会員」").toEqual([""]);
    expect.soft(r.元.map((o) => o.移行先受注ID), "両受注の移行先受注データIDに新規受注のデータID").toEqual(r.元.map(() => r.新規[0]?.受注ID ?? "（新規受注なし）"));
  });
});

caseTest("IT-A05-04-081", async (ctx) => {
  const s = 作ったものの("081");
  const r = await 受取の取引を流す(ctx, "081", true, { 付与: 0, 使用: 0 });
  await ctx.expected(async () => {
    expect.soft(r.前の保有ポイント, "取引の前の保有ポイント 500").toBe(500);
    expect.soft(r.後の保有ポイント, `会員〔会員データID-A0504-081〕=${s.会員.会員ID}の保有ポイントが500から550`).toBe(550);
    expect.soft(購入の履歴(r.元[0].受注ID), "受注〔受注番号-A0504-081〕に付与50の購入によるポイント履歴が1件").toEqual(["購入型・50"]);
    expect.soft(ポイントの送り(r), `スマレジ試験環境の会員ID ${s.会員.スマレジ会員ID}あてに付与ポイント50が送られる`).toEqual(["POST /point/add {\"point\":\"50\"} 200"]);
    expect.soft(r.元.map(エラーの文), "受注〔受注番号-A0504-081〕にスマレジ連携のエラー内容も連携エラーの印も記録されない").toEqual(["スマレジ連携エラーの印 なし・ポイント連携エラー「」"]);
  });
});

caseTest("IT-A05-04-082", async (ctx) => {
  const s = 作ったものの("082");
  const r = await 受取の取引を流す(ctx, "082", true, { 付与: 0, 使用: 0 });
  const [A, B] = r.元;
  await ctx.expected(async () => {
    expect.soft(r.前の保有ポイント, "取引の前の保有ポイント 500").toBe(500);
    expect.soft(r.後の保有ポイント, `会員〔会員データID-A0504-082〕=${s.会員.会員ID}の保有ポイントが500から550`).toBe(550);
    expect.soft(購入の履歴(B.受注ID), "受注〔受注番号-A0504-082B〕に付与50の購入によるポイント履歴が1件").toEqual(["購入型・50"]);
    expect.soft(購入の履歴(A.受注ID), "受注〔受注番号-A0504-082A〕にはポイント履歴が登録されない").toEqual([]);
    expect.soft(ポイントの送り(r), `スマレジ試験環境の会員ID ${s.会員.スマレジ会員ID}あてに付与ポイント50が送られる`).toEqual(["POST /point/add {\"point\":\"50\"} 200"]);
    expect.soft(r.元.map(エラーの文), "両受注にスマレジ連携のエラー内容も連携エラーの印も記録されない").toEqual(r.元.map(() => "スマレジ連携エラーの印 なし・ポイント連携エラー「」"));
  });
});

caseTest("IT-A05-04-085", async (ctx) => {
  const s = 作ったものの("085");
  const r = await 受取の取引を流す(ctx, "085", true, { 付与: 0, 使用: 0 });
  await ctx.expected(async () => {
    expect.soft(r.前の保有ポイント, "取引の前の保有ポイント 500").toBe(500);
    expect.soft(r.後の保有ポイント, `会員〔会員データID-A0504-085〕=${s.会員.会員ID}の保有ポイントが500のまま`).toBe(500);
    expect.soft(購入の履歴(r.元[0].受注ID), "受注〔受注番号-A0504-085〕の購入によるポイント履歴が登録されない").toEqual([]);
    expect.soft(ポイントの送り(r), `スマレジ試験環境の会員ID ${s.会員.スマレジ会員ID}の保有ポイントが700のまま（アプリがポイントを送らない）`).toEqual([]);
  });
});
