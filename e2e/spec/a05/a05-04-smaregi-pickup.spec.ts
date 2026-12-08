/**
 * A05-04 スマレジ受信処理のうち、店頭受取・スムーズ店頭受取の受注の取引（063〜065・068）。正本: cases/A05-04_test_cases.tsv。
 * 読み替えは spec/a05/a05-04-smaregi.spec.ts と同じ（取引は API で登録・待ちはこのケースの取引の処理）。
 * 店頭受取の受注は、正本どおりフロントで注文し、アプリ（10分ごとの cron）がスマレジへ商品として載せたものを使う（seeds/a05-04-smaregi.ts）。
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

// ---------------------------------------------------------------- 063〜065・068 店頭受取・スムーズ店頭受取の受注の取引

const 受取の読み替え = "正本のスマレジコード（「2905040640011」など）は DB に書かず、アプリ（10分ごとの cron）が店頭受取の受注をスマレジへ商品として載せたときに振った値で読む。"
  + "取引の明細の「商品ID・商品コードとも2905040…」は、その商品（スマレジの商品ID）で読む（シードの注記）";

type 受取の結果 = { 取引ID: string; 元: a5.受注[]; 新規: a5.受注[]; 新規の明細: a5.明細[] };

async function 受取の取引を流す(ctx: CaseCtx, 号: string): Promise<受取の結果> {
  const { step } = ctx;
  const s = 作ったものの(号);
  supplement(送信の読み替え);
  supplement(待ちの読み替え);
  supplement(受取の読み替え);
  const 元ID = s.受取.map((x) => x.受注ID);
  note(`取引の前: ${元ID.map((id) => 受注の文(a5.受注の(id))).join(" / ")}`);
  let 取引ID = "";
  await step(1, async () => { await トップを開く(ctx); });
  await step(2, async () => {
    const 明細 = [
      ...s.受取.map((x) => ({ 商品ID: x.スマレジ商品ID, 単価: 販売価格, 数: 1 })),
      ...s.商品.map((p) => ({ 商品ID: p.スマレジ商品ID, 単価: 販売価格, 数: 1 })),
    ];
    取引ID = await api.取引を登録する({
      店舗ID: s.スマレジ店舗ID, 端末ID: 本店の端末ID, 明細, メモ: 取引のメモ(`IT-A05-04-${号}`), 会員ID: s.会員.スマレジ会員ID,
    });
    supplement(取引IDの読み替え(号, 取引ID));
    note(`スマレジ試験環境に取引 ${取引ID} を登録した（会員ID ${s.会員.スマレジ会員ID}・明細: `
      + `${[...s.受取.map((x) => `受注ID ${x.受注ID} の商品（スマレジコード ${x.スマレジコード}・スマレジの商品ID ${x.スマレジ商品ID}）1個`), ...s.商品.map((p) => `ついで買い ${p.商品コード}（スマレジの商品ID ${p.スマレジ商品ID}）1個`)].join("、")}）`);
  });
  await step(3, async () => { await 処理を待つ(取引ID); });
  let r!: 受取の結果;
  await step(4, async () => {
    const 元 = 元ID.map((id) => a5.受注の(id));
    const 新規 = a5.取引の受注(取引ID).filter((o) => !元ID.includes(o.受注ID));
    r = { 取引ID, 元, 新規, 新規の明細: 新規.length === 1 ? a5.受注の明細(新規[0].受注ID) : [] };
    note(`DB: 元の受注: ${元.map(受注の文).join(" / ")}。取引ID ${取引ID} の新規受注 ${新規.length} 件: ${新規.map(受注の文).join(" / ") || "なし"}。`
      + `新規受注の明細: ${r.新規の明細.map((m) => `${m.商品コード}×${m.数}`).join("、") || "なし"}。取引ID ${取引ID} が入った受注（元を含む）: ${a5.取引の受注(取引ID).map((o) => o.受注ID).join("、") || "なし"}`);
  });
  return r;
}

caseTest("IT-A05-04-063", async (ctx) => {
  const r = await 受取の取引を流す(ctx, "063");
  await ctx.expected(async () => {
    expect.soft(r.元.map((o) => o.状態), "受注〔受注番号-A0504-063〕のステータスが「出荷完了」").toEqual(["出荷完了"]);
    expect.soft(r.元.map((o) => o.移行先受注ID), "移行先受注データIDは未設定のまま").toEqual([""]);
    expect.soft(r.新規.length, `取引ID ${r.取引ID} の新規受注は登録されない`).toBe(0);
  });
});

caseTest("IT-A05-04-064", async (ctx) => {
  const s = 作ったものの("064");
  const r = await 受取の取引を流す(ctx, "064");
  await ctx.expected(async () => {
    expect.soft(r.元.map((o) => o.状態), "受注〔受注番号-A0504-064〕が「引き渡し済み」").toEqual(["引渡し済み"]);
    expect.soft(r.新規.length, `取引ID ${r.取引ID} の新規受注が1件`).toBe(1);
    expect.soft(r.新規.map((o) => o.状態), "新規受注のステータスが「出荷完了」").toEqual(["出荷完了"]);
    expect.soft(r.新規.map((o) => o.配送情報の件数), "新規受注の配送情報が未登録（0件）").toEqual([0]);
    expect.soft(r.新規.map((o) => o.会員ID), `新規受注の会員状態が「会員」（会員ID ${s.会員.会員ID}）`).toEqual([s.会員.会員ID]);
    expect.soft(r.元.map((o) => o.移行先受注ID), "受注〔受注番号-A0504-064〕の移行先受注データIDに新規受注のデータID").toEqual([r.新規[0]?.受注ID ?? "（新規受注なし）"]);
  });
});

caseTest("IT-A05-04-065", async (ctx) => {
  const s = 作ったものの("065");
  const r = await 受取の取引を流す(ctx, "065");
  await ctx.expected(async () => {
    expect.soft(r.元.map((o) => o.状態), "受注〔受注番号-A0504-065〕が「引き渡し済み」").toEqual(["引渡し済み"]);
    expect.soft(r.新規.length, `取引ID ${r.取引ID} の新規受注が1件`).toBe(1);
    expect.soft(r.新規の明細.map((m) => m.商品コード).sort(), "新規受注が、受注〔受注番号-A0504-065〕の分と商品A0504-CB065-Qのついで買い分の明細を持つ")
      .toEqual([s.受取[0].商品コード, s.商品[0].商品コード].sort());
    expect.soft(r.新規.map((o) => o.会員ID), `新規受注の会員状態が「会員」（会員ID ${s.会員.会員ID}）`).toEqual([s.会員.会員ID]);
    expect.soft(r.元.map((o) => o.移行先受注ID), "受注〔受注番号-A0504-065〕の移行先受注データIDに新規受注のデータID").toEqual([r.新規[0]?.受注ID ?? "（新規受注なし）"]);
  });
});

caseTest("IT-A05-04-068", async (ctx) => {
  const s = 作ったものの("068");
  const r = await 受取の取引を流す(ctx, "068");
  await ctx.expected(async () => {
    expect.soft(r.元.map((o) => o.状態), "受注〔受注番号-A0504-068A〕と〔受注番号-A0504-068B〕がともに「引き渡し済み」").toEqual(["引渡し済み", "引渡し済み"]);
    expect.soft(r.新規.length, `両受注を統合した取引ID ${r.取引ID} の新規受注が1件`).toBe(1);
    expect.soft(r.新規.map((o) => o.配送方法.join("、")), "新規受注の配送方法が「店頭受取」").toEqual(["店頭受取"]);
    expect.soft(r.新規.map((o) => o.注文日), `新規受注の注文日が〔受注番号-A0504-068A〕の注文日（${r.元[0].注文日}）`).toEqual([r.元[0].注文日]);
    expect.soft(r.新規.map((o) => o.会員ID), `新規受注の会員状態が「会員」（会員ID ${s.会員.会員ID}）`).toEqual([s.会員.会員ID]);
    expect.soft(r.元.map((o) => o.移行先受注ID), "両受注の移行先受注データIDに新規受注のデータID").toEqual(r.元.map(() => r.新規[0]?.受注ID ?? "（新規受注なし）"));
  });
});
