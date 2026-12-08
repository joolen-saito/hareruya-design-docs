/**
 * A05-04 スマレジ受信処理（スマレジの取引から EC-CUBE の受注・ポイントへの反映）。正本: cases/A05-04_test_cases.tsv。
 * 依頼者決定 2026-11-24「スマレジ試験環境を使う」、2026-12-07「スマレジの行はおすすめで進める」。
 *
 * - 手順2「開発者ツールの Console から取引ID リストの Webhook を送信する」は、スマレジ試験環境の API で取引を登録して行う。
 *   スマレジは取引を登録すると開発環境へ取引の Webhook（pos:transactions:created）を送る（2026-12-07 に確かめた）。開発者ツールから偽の Webhook は送らない
 *   （アプリは Webhook を受けるとスマレジの取引情報取得 API で取引を読むので、スマレジに無い取引ID は処理できない）。
 * - 手順3「受信したスマレジ Webhook と非同期処理のジョブの待機中・実行中がいずれも0件になるまで待つ（最長5分）」は、共有の開発環境ではほかの方の処理が
 *   あり環境全体を0件にできないので、このケースの取引の処理（非同期処理）が終わるまで待つ（最長5分。超えたら失敗）。
 * - 取引ID（正本の「TX-A0504-CB061-A」など）は、スマレジが振った取引ID で読む。会員ID・商品はシードの注記のとおり（seeds/a05-04-smaregi.ts）。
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

/** このケースの取引の処理が終わるまで待つ（最長5分。超えたら投げる）。より後: これより番号の大きい処理だけを見る（取消は元の取引と同じ取引ID で届くため） */
async function 処理を待つ(取引ID: string, より後 = 0): Promise<sm.処理[]> {
  const start = Date.now();
  for (;;) {
    const tx = sm.取引の処理(取引ID).filter((j) => Number(j.番号) > より後);
    if (tx.length > 0 && tx.every((j) => j.状態 === "completed" || j.状態 === "failed")) {
      note(`取引 ${取引ID} の処理 ${JSON.stringify(tx)}・元の Webhook の受信 ${JSON.stringify(sm.処理の元の受信(tx.map((j) => j.番号)))}。`
        + `待った時間 ${Math.round((Date.now() - start) / 1000)} 秒。環境全体の待機中・実行中 ${sm.待機中と実行中の件数()} 件（ほかの方の処理を含む。参考）`);
      return tx;
    }
    if (Date.now() - start > 待ち上限ms) throw new Error(`取引 ${取引ID} の処理が ${待ち上限ms / 1000} 秒たっても終わらない: ${JSON.stringify(tx)}`);
    await sleep(5000);
  }
}

const 受注の文 = (o: a5.受注) => `受注ID ${o.受注ID}・注文番号 ${o.注文番号 || "空"}・ステータス ${o.状態}・会員ID ${o.会員ID || "なし（非会員）"}・取引ID ${o.取引ID}`
  + `・配送情報 ${o.配送情報の件数} 件（${o.配送方法.join("、") || "なし"}）・移行先受注データID ${o.移行先受注ID || "未設定"}・付与ポイント ${o.付与ポイント}`;
const 履歴の文 = (h: a5.ポイント履歴[]) => h.map((x) => `番号${x.番号}・${x.種類}・増減${x.増減}・備考「${x.備考}」・受注ID ${x.受注ID || "なし"}・取引ID ${x.取引ID || "なし"}`).join(" / ") || "なし";

// ---------------------------------------------------------------- 061 店頭購入×ついで買いなし×会員

caseTest("IT-A05-04-061", async (ctx) => {
  const { step } = ctx;
  const s = 作ったものの("061");
  const p = s.商品[0];
  supplement(送信の読み替え);
  supplement(待ちの読み替え);
  let 取引ID = "";
  let 受注: a5.受注[] = [];
  await step(1, async () => { await トップを開く(ctx); });
  await step(2, async () => {
    取引ID = await api.取引を登録する({
      店舗ID: s.スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: [{ 商品ID: p.スマレジ商品ID, 単価: 販売価格, 数: 1 }], メモ: 取引のメモ("IT-A05-04-061"), 会員ID: s.会員.スマレジ会員ID,
    });
    supplement(取引IDの読み替え("061", 取引ID));
    note(`スマレジ試験環境に取引 ${取引ID} を登録した（会員ID ${s.会員.スマレジ会員ID}・明細は ${p.商品コード}（スマレジの商品ID ${p.スマレジ商品ID}）の1件・数量1）`);
  });
  await step(3, async () => { await 処理を待つ(取引ID); });
  await step(4, async () => {
    受注 = a5.取引の受注(取引ID);
    note(`DB: 取引ID ${取引ID} の受注 ${受注.length} 件: ${受注.map(受注の文).join(" / ") || "なし"}`);
  });
  await ctx.expected(async () => {
    expect.soft(受注.length, `取引ID ${取引ID} の受注が1件`).toBe(1);
    expect.soft(受注.map((o) => o.状態), "ステータスが「出荷完了」").toEqual(["出荷完了"]);
    expect.soft(受注.map((o) => o.配送情報の件数), "配送情報が未登録（0件）").toEqual([0]);
    expect.soft(受注.map((o) => o.会員ID), `会員状態が「会員」（会員ID ${s.会員.会員ID}）`).toEqual([s.会員.会員ID]);
  });
});

// ---------------------------------------------------------------- 076〜080 通常取引のポイント

async function ポイントの取引を流す(ctx: CaseCtx, 号: string, 付与: number, 使用: number): Promise<{ 前: number; 後: number; 履歴: a5.ポイント履歴[]; 取引ID: string }> {
  const { step } = ctx;
  const s = 作ったものの(号);
  const p = s.商品[0];
  supplement(送信の読み替え);
  supplement(待ちの読み替え);
  const 前 = a5.保有ポイント(s.会員.会員ID);
  note(`取引の前: 会員ID ${s.会員.会員ID} の保有ポイント ${前}。ポイント履歴: ${履歴の文(a5.会員のポイント履歴(s.会員.会員ID))}`);
  let 取引ID = "";
  let 後 = 0;
  let 履歴: a5.ポイント履歴[] = [];
  await step(1, async () => { await トップを開く(ctx); });
  await step(2, async () => {
    取引ID = await api.取引を登録する({
      店舗ID: s.スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: [{ 商品ID: p.スマレジ商品ID, 単価: 販売価格, 数: 1 }], メモ: 取引のメモ(`IT-A05-04-${号}`),
      会員ID: s.会員.スマレジ会員ID, 付与, 使用,
    });
    supplement(取引IDの読み替え(号, 取引ID));
    const t = await api.取引(取引ID);
    note(`スマレジ試験環境に取引 ${取引ID} を登録した（会員ID ${s.会員.スマレジ会員ID}${s.会員.外した ? "（EC-CUBE のどの選手にも結び付かない会員）" : ""}・付与ポイント ${付与}・使用ポイント ${使用}・`
      + `明細は ${p.商品コード} の1件）。スマレジの取引の値: 取消区分 ${t.cancelDivision}・打消区分 ${t.disposeDivision}・付与 ${t.newPoint}・使用 ${t.spendPoint}・会員ID ${t.customerId}`);
  });
  await step(3, async () => { await 処理を待つ(取引ID); });
  await step(4, async () => {
    後 = a5.保有ポイント(s.会員.会員ID);
    履歴 = a5.取引のポイント履歴(取引ID);
    note(`DB: 会員ID ${s.会員.会員ID} の保有ポイント ${前} → ${後}。取引ID ${取引ID} のポイント履歴: ${履歴の文(履歴)}。`
      + `取引ID ${取引ID} の受注: ${a5.取引の受注(取引ID).map(受注の文).join(" / ") || "なし"}`);
  });
  return { 前, 後, 履歴, 取引ID };
}

const 付与と使用 = (h: a5.ポイント履歴[]) => h.map((x) => `${x.増減 > 0 ? "付与" : "使用"}${Math.abs(x.増減)}:${x.備考}`).sort();

caseTest("IT-A05-04-076", async (ctx) => {
  const r = await ポイントの取引を流す(ctx, "076", 100, 40);
  await ctx.expected(async () => {
    expect.soft(r.前, "取引の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが1060").toBe(1060);
    expect.soft(付与と使用(r.履歴), "取引の購入によるポイント履歴が付与100（備考「店舗付与」）と使用40（備考「店舗使用」）の2件だけ").toEqual(["付与100:店舗付与", "使用40:店舗使用"].sort());
    expect.soft(r.履歴.map((h) => h.種類), "ポイント履歴が購入によるもの").toEqual(r.履歴.map(() => "購入型"));
  });
});

caseTest("IT-A05-04-077", async (ctx) => {
  const r = await ポイントの取引を流す(ctx, "077", 0, 0);
  await ctx.expected(async () => {
    expect.soft(r.前, "取引の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが1000のまま").toBe(1000);
    expect.soft(r.履歴.length, "取引の購入によるポイント履歴が登録されない").toBe(0);
  });
});

caseTest("IT-A05-04-078", async (ctx) => {
  const r = await ポイントの取引を流す(ctx, "078", 100, 0);
  await ctx.expected(async () => {
    expect.soft(r.前, "取引の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが1100").toBe(1100);
    expect.soft(付与と使用(r.履歴), "取引の購入によるポイント履歴が付与100（備考「店舗付与」）の1件だけ").toEqual(["付与100:店舗付与"]);
    expect.soft(r.履歴.map((h) => h.種類), "ポイント履歴が購入によるもの").toEqual(r.履歴.map(() => "購入型"));
  });
});

caseTest("IT-A05-04-079", async (ctx) => {
  const r = await ポイントの取引を流す(ctx, "079", 0, 40);
  await ctx.expected(async () => {
    expect.soft(r.前, "取引の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが960").toBe(960);
    expect.soft(付与と使用(r.履歴), "取引の購入によるポイント履歴が使用40（備考「店舗使用」）の1件だけ").toEqual(["使用40:店舗使用"]);
    expect.soft(r.履歴.map((h) => h.種類), "ポイント履歴が購入によるもの").toEqual(r.履歴.map(() => "購入型"));
  });
});

caseTest("IT-A05-04-080", async (ctx) => {
  const r = await ポイントの取引を流す(ctx, "080", 100, 40);
  await ctx.expected(async () => {
    expect.soft(r.前, "取引の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが1000のまま").toBe(1000);
    expect.soft(r.履歴.length, "取引の購入によるポイント履歴が登録されない").toBe(0);
  });
});

// ---------------------------------------------------------------- 070〜075 取消・打消のポイントの差し戻し

const 取消の読み替え = "手順2の「Webhook を送信する」は、スマレジ試験環境の API で事前の店頭購入の取引を取り消して行った（取消区分1。スマレジが開発環境へ取引の Webhook を送る）";
const 打消の読み替え = "手順2の「Webhook を送信する」は、スマレジ試験環境の API で事前の店頭購入の取引を打ち消して行った（打消取引ができ、打消元は事前の取引。スマレジが開発環境へ取引の Webhook を送る）";

type 返品の結果 = { 前: number; 後: number; 前の履歴: a5.ポイント履歴[]; 履歴: a5.ポイント履歴[]; 受注: a5.受注 };

async function 返品を流す(ctx: CaseCtx, 号: string, 区分: "取消" | "打消"): Promise<返品の結果> {
  const { step } = ctx;
  const s = 作ったものの(号);
  const t = s.先の取引;
  if (!t) throw new Error(`${号} のシードに事前の店頭購入の取引が無い`);
  supplement(区分 === "取消" ? 取消の読み替え : 打消の読み替え);
  supplement(待ちの読み替え);
  supplement(区分 === "取消"
    ? `正本の取引ID「TX-A0504-CB${号}-A」は、シードが登録した事前の店頭購入の取引ID ${t.取引ID}（取り消すと同じ取引ID の取引が取消区分1になる）で読む`
    : `正本の打消元の取引ID「TX-A0504-CB${号}-O」は、シードが登録した事前の店頭購入の取引ID ${t.取引ID} で読む。打消取引「TX-A0504-CB${号}-A」はスマレジが振った取引ID`);
  const 前 = a5.保有ポイント(s.会員.会員ID);
  const 前の履歴 = a5.取引のポイント履歴(t.取引ID);
  note(`${区分}の前: 受注 ${受注の文(a5.受注の(t.受注ID))}。会員ID ${s.会員.会員ID} の保有ポイント ${前}・選手情報のスマレジ会員番号 ${a5.選手の(s.会員.メール).スマレジ会員番号 || "未設定"}。`
    + `取引ID ${t.取引ID} のポイント履歴: ${履歴の文(前の履歴)}`);
  let 待つ取引 = t.取引ID;
  let より後 = 0;
  await step(1, async () => { await トップを開く(ctx); });
  await step(2, async () => {
    より後 = Math.max(0, ...sm.取引の処理(t.取引ID).map((j) => Number(j.番号)));
    if (区分 === "取消") {
      const c = await api.取引を取り消す(t.取引ID);
      note(`スマレジ試験環境の取引 ${t.取引ID} を取り消した（応答の取消区分 ${c}）`);
    } else {
      待つ取引 = await api.取引を打ち消す(t.取引ID);
      より後 = 0;
      const x = await api.取引(待つ取引);
      supplement(`打消取引の取引ID は ${待つ取引}`);
      note(`スマレジ試験環境の取引 ${t.取引ID} を打ち消した。打消取引 ${待つ取引}: 打消区分 ${x.disposeDivision}・打消元 ${x.disposeServerTransactionHeadId}・会員ID ${x.customerId}・付与 ${x.newPoint}・使用 ${x.spendPoint}`);
    }
  });
  await step(3, async () => { await 処理を待つ(待つ取引, より後); });
  let r!: 返品の結果;
  await step(4, async () => {
    const 受注 = a5.受注の(t.受注ID);
    r = { 前, 後: a5.保有ポイント(s.会員.会員ID), 前の履歴, 履歴: a5.取引のポイント履歴(t.取引ID), 受注 };
    note(`DB: 受注 ${受注の文(受注)}。会員ID ${s.会員.会員ID} の保有ポイント ${前} → ${r.後}。取引ID ${t.取引ID} のポイント履歴: ${履歴の文(r.履歴)}`);
  });
  return r;
}

caseTest("IT-A05-04-070", async (ctx) => {
  const r = await 返品を流す(ctx, "070", "取消");
  await ctx.expected(async () => {
    expect.soft(r.受注.状態, "受注のステータスが「キャンセル」").toBe("キャンセル");
    expect.soft(r.前, "取消の前の保有ポイント 1060").toBe(1060);
    expect.soft(r.後, "保有ポイントが1000").toBe(1000);
    expect.soft(r.前の履歴.map((h) => h.増減).sort((a, b) => a - b), "取消の前の取引の購入によるポイント履歴が付与100と使用40の2件（備考は 076 で確かめる）").toEqual([-40, 100]);
    expect.soft(r.履歴.length, "取引の購入によるポイント履歴2件が削除される（0件）").toBe(0);
  });
});

caseTest("IT-A05-04-071", async (ctx) => {
  const r = await 返品を流す(ctx, "071", "取消");
  await ctx.expected(async () => {
    expect.soft(r.受注.状態, "受注のステータスが「キャンセル」").toBe("キャンセル");
    expect.soft(r.前, "取消の前の保有ポイント 1060").toBe(1060);
    expect.soft(r.後, "保有ポイントが1060のまま").toBe(1060);
    expect.soft(r.履歴.map((h) => h.番号), "取引の購入によるポイント履歴2件も削除されずに残る").toEqual(r.前の履歴.map((h) => h.番号));
    expect.soft(r.履歴.length, "残るポイント履歴は2件").toBe(2);
  });
});

caseTest("IT-A05-04-072", async (ctx) => {
  const r = await 返品を流す(ctx, "072", "取消");
  await ctx.expected(async () => {
    expect.soft(r.受注.状態, "受注のステータスが「キャンセル」").toBe("キャンセル");
    expect.soft(r.前, "取消の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが1000のまま").toBe(1000);
    expect.soft(r.前の履歴.length, "取消の前の取引の購入によるポイント履歴は0件").toBe(0);
    expect.soft(r.履歴.length, "取引の購入によるポイント履歴が登録も削除もされず0件のまま").toBe(0);
  });
});

caseTest("IT-A05-04-073", async (ctx) => {
  const r = await 返品を流す(ctx, "073", "打消");
  await ctx.expected(async () => {
    expect.soft(r.受注.状態, "受注のステータスが「キャンセル」").toBe("キャンセル");
    expect.soft(r.前, "打消の前の保有ポイント 1060").toBe(1060);
    expect.soft(r.後, "保有ポイントが1000").toBe(1000);
    expect.soft(r.前の履歴.map((h) => h.増減).sort((a, b) => a - b), "打消の前の打消元の取引の購入によるポイント履歴が付与100と使用40の2件（備考は 076 で確かめる）").toEqual([-40, 100]);
    expect.soft(r.履歴.length, "打消元の取引の購入によるポイント履歴2件が削除される（0件）").toBe(0);
  });
});

caseTest("IT-A05-04-074", async (ctx) => {
  const r = await 返品を流す(ctx, "074", "打消");
  await ctx.expected(async () => {
    expect.soft(r.受注.状態, "受注のステータスが「キャンセル」").toBe("キャンセル");
    expect.soft(r.前, "打消の前の保有ポイント 1060").toBe(1060);
    expect.soft(r.後, "保有ポイントが1060のまま").toBe(1060);
    expect.soft(r.履歴.map((h) => h.番号), "打消元の取引の購入によるポイント履歴2件も削除されずに残る").toEqual(r.前の履歴.map((h) => h.番号));
    expect.soft(r.履歴.length, "残るポイント履歴は2件").toBe(2);
  });
});

caseTest("IT-A05-04-075", async (ctx) => {
  const r = await 返品を流す(ctx, "075", "打消");
  await ctx.expected(async () => {
    expect.soft(r.受注.状態, "受注のステータスが「キャンセル」").toBe("キャンセル");
    expect.soft(r.前, "打消の前の保有ポイント 1000").toBe(1000);
    expect.soft(r.後, "保有ポイントが1000のまま").toBe(1000);
    expect.soft(r.前の履歴.length, "打消の前の打消元の取引の購入によるポイント履歴は0件").toBe(0);
    expect.soft(r.履歴.length, "打消元の取引の購入によるポイント履歴が登録も削除もされず0件のまま").toBe(0);
  });
});
