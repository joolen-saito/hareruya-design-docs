/**
 * A01-01 スマレジ連携処理のうち、店頭受取の受注をスマレジで決済・全キャンセルしたときの在庫のケース（043・044・045・068）。
 * 正本: cases/A01-01_test_cases.tsv。シード: seeds/a01-01-pickup.ts（店頭受取の受注・cron でスマレジへ載せる・API で決済）。
 *
 * 読み替え（エビデンスの注記・記録 review/smaregi_rows_2026-12-07.md）:
 * - 「スマレジで取引を全キャンセルする」「レジで決済する」は、スマレジ試験環境の API の取引の取消・登録で行う（レジの操作は E2E からできない）。
 * - 「Webhook が受信済みになり、非同期処理のジョブの待機中・実行中が0件になるまで待つ」は、共有の開発環境ではほかの方の処理があるので、
 *   このケースの取引の処理（取消・決済のあとにできたもの）と、取引で発番されたスマレジの在庫変動の処理が終わるまで待つ（最長5分）。
 * - 「在庫変動履歴一覧で件数を確認する」は、DB で店舗ID 1 の在庫場所EC-CUBE・スマレジの在庫変動履歴の件数を読み、参考に在庫変動履歴の画面を開く。
 */
import { test } from "@playwright/test";
import * as sm from "../../db/a01_01_smaregi";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import * as api from "../../lib/smaregi_api";
import { A0101試験管理者 } from "../../seeds/a01-01";
import { 受取の作ったものの, 受取の商品 } from "../../seeds/a01-01-pickup";
import { 本店の端末ID, 取引のメモ, 販売価格 } from "../../seeds/a01-01-smaregi";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 待ち上限ms = 300_000;

const 取消の読み替え = "「スマレジで取引を全キャンセルする」は、スマレジ試験環境の API の取引の取消（全キャンセル）で行った（レジの操作は E2E からできない）";
const 決済の読み替え = "「スマレジ試験環境のレジで店頭受取分の商品を1点だけ入れて決済する」は、スマレジ試験環境の API で取引（通常の取引・店舗ID 1 に対応するスマレジの店舗・"
  + `端末ID ${本店の端末ID}・受注の商品1点・単価は受注の商品の合計）を登録して行った（レジの操作は E2E からできない）`;
const 待ちの読み替え = "「Webhook が受信済みになり、非同期処理のジョブの待機中・実行中が0件になるまで待つ」は、共有の開発環境ではほかの方の処理があるので、"
  + "このケースの取引の処理（手順の操作のあとにできたもの）と、取引で発番されたスマレジの在庫変動の処理が終わるまで待った（最長5分）";

type 変動の前 = { 商品ID: string; 最大: number };

async function 変動の最大(スマレジ店舗ID: string, 商品ID: string): Promise<変動の前> {
  const v = await api.在庫変動の一覧(商品ID, スマレジ店舗ID, 5);
  return { 商品ID, 最大: Math.max(0, ...v.map((x) => Number(x.番号))) };
}

/**
 * 手順の操作のあとにできた取引の処理と、スマレジの在庫変動の処理が終わるまで待つ。
 * 在庫変動は、商品ごとに新しい変動が出たものだけを待つ（受注の商品はスマレジで在庫管理されないことがあるので、60秒出なければ無いとみなす）。
 */
async function 処理を待つ(取引ID: string, 処理の前: number, スマレジ店舗ID: string, 変動: (変動の前 & { 必ず: boolean })[]): Promise<void> {
  const start = Date.now();
  for (;;) {
    const tx = sm.取引の処理(取引ID);
    const 新しい処理 = tx.slice(処理の前);
    const 新しい変動 = await Promise.all(変動.map(async (b) => ({ b, v: (await api.在庫変動の一覧(b.商品ID, スマレジ店舗ID, 10)).filter((x) => Number(x.番号) > b.最大) })));
    const 在庫の処理 = 新しい変動.flatMap(({ v }) => v.map((x) => ({ 変動: x.番号, 処理: sm.在庫変動の処理(x.番号) })));
    const 終わった = (js: sm.処理[]) => js.length > 0 && js.every((j) => j.状態 === "completed" || j.状態 === "failed");
    const 変動がそろった = 新しい変動.every(({ b, v }) => v.length > 0 || (!b.必ず && Date.now() - start > 60_000));
    if (終わった(新しい処理) && 変動がそろった && 在庫の処理.every((x) => 終わった(x.処理))) {
      note(`取引 ${取引ID} の、手順の操作のあとの処理 ${JSON.stringify(新しい処理)}・スマレジの在庫変動とその処理 ${JSON.stringify(在庫の処理)}`
        + `（変動の出なかった商品: ${新しい変動.filter(({ v }) => v.length === 0).map(({ b }) => b.商品ID).join("、") || "なし"}）。`
        + `待った時間 ${Math.round((Date.now() - start) / 1000)} 秒。環境全体の待機中・実行中 ${sm.待機中と実行中の件数()} 件（ほかの方の処理を含む。参考）`);
      return;
    }
    if (Date.now() - start > 待ち上限ms) {
      throw new Error(`取引 ${取引ID} の処理が ${待ち上限ms / 1000} 秒たっても終わらない: 手順の操作のあとの処理 ${JSON.stringify(新しい処理)}・在庫変動の処理 ${JSON.stringify(在庫の処理)}`);
    }
    await sleep(5000);
  }
}

const 在庫の文 = (p: 受取の商品) => {
  const e = sm.本店の在庫(p.商品規格ID, "EC-CUBE");
  const s = sm.本店の在庫(p.商品規格ID, "スマレジ");
  return `${p.商品コード}: 在庫場所EC-CUBE ${e.在庫}・在庫場所スマレジ ${s.在庫}`;
};

const 履歴の件数 = (p: 受取の商品) => sm.在庫変動履歴(p.EC在庫番号).length + sm.在庫変動履歴(p.スマレジ在庫番号).length;

/** 参考の画面: 在庫変動履歴の画面（DB の確かめのエビデンスの補い。開けなくても合否は変えない） */
async function 参考に履歴の画面を開く(ctx: CaseCtx, p: 受取の商品, 場所: "EC-CUBE" | "スマレジ"): Promise<void> {
  try {
    await loginAdmin(ctx.page, A0101試験管理者.account);
    const 番号 = 場所 === "EC-CUBE" ? p.EC在庫番号 : p.スマレジ在庫番号;
    await ctx.page.goto(adminUrl(`/product/stock/history?product_code=${encodeURIComponent(p.商品コード)}&stock_location_id=${場所 === "EC-CUBE" ? 1 : 2}&base_info_id=1&product_stock_id=${番号}`));
    await ctx.page.waitForLoadState("load");
    await ctx.capture(`参考: ${p.商品コード} の店舗ID 1・在庫場所${場所}の在庫変動履歴の画面`);
  } catch (e) {
    note(`参考の在庫変動履歴の画面を開けなかった（合否には使わない）: ${(e as Error).message.slice(0, 200)}`);
  }
}

type 取消の結果 = { A_EC: { 前: number; 後: number }; B_S?: { 前: number; 後: number } };

/** 043〜045: 事前準備で決済した取引を全キャンセルし（手順1）、待ち（手順2）、DB で在庫を読む（手順3） */
async function 取消を流す(ctx: CaseCtx, 号: string): Promise<取消の結果> {
  const { step } = ctx;
  const s = 受取の作ったものの(号);
  supplement(取消の読み替え);
  supplement(待ちの読み替え);
  supplement(`事前準備③の決済は、シードがスマレジの API で登録した取引ID ${s.取引ID}（受注 ${s.注文番号} の商品 ${s.受注のスマレジコード} を1点${s.ついで ? `・ついで買いの ${s.ついで.スマレジ商品コード} を ${s.ついでの数} 点` : ""}。シードの注記）`);
  const A_EC前 = sm.本店の在庫(s.受取.商品規格ID, "EC-CUBE").在庫;
  const B_S前 = s.ついで ? sm.本店の在庫(s.ついで.商品規格ID, "スマレジ").在庫 : undefined;
  if (A_EC前 !== 7 || (B_S前 !== undefined && B_S前 !== 8)) note(`前提の在庫が正本と違う（A の在庫場所EC-CUBE ${A_EC前}・B の在庫場所スマレジ ${B_S前 ?? "なし"}）`);
  note(`取消の前: ${在庫の文(s.受取)}${s.ついで ? `／${在庫の文(s.ついで)}` : ""}`);
  const 処理の前 = sm.取引の処理(s.取引ID).length;
  const 変動 = [
    { ...(await 変動の最大(s.スマレジ店舗ID, s.受注のスマレジ商品ID)), 必ず: false },
    ...(s.ついで ? [{ ...(await 変動の最大(s.スマレジ店舗ID, s.ついで.スマレジ商品ID)), 必ず: true }] : []),
  ];
  await step(1, async () => {
    const r = await api.取引を取り消す(s.取引ID);
    note(`スマレジの取引 ${s.取引ID} を取り消した（応答の取消区分 ${r}）`);
  });
  await step(2, async () => { await 処理を待つ(s.取引ID, 処理の前, s.スマレジ店舗ID, 変動); });
  let r!: 取消の結果;
  await step(3, async () => {
    r = {
      A_EC: { 前: A_EC前, 後: sm.本店の在庫(s.受取.商品規格ID, "EC-CUBE").在庫 },
      ...(s.ついで && B_S前 !== undefined ? { B_S: { 前: B_S前, 後: sm.本店の在庫(s.ついで.商品規格ID, "スマレジ").在庫 } } : {}),
    };
    note(`DB: 取消のあとの ${在庫の文(s.受取)}${s.ついで ? `／${在庫の文(s.ついで)}` : ""}`);
    await 参考に履歴の画面を開く(ctx, 号 === "045" && s.ついで ? s.ついで : s.受取, 号 === "045" ? "スマレジ" : "EC-CUBE");
  });
  return r;
}

caseTest("IT-A01-01-043", async (ctx) => {
  const r = await 取消を流す(ctx, "043");
  await ctx.expected(async () => {
    expect.soft(`${r.A_EC.前}→${r.A_EC.後}`, "店頭受取分だけの取引の全キャンセル後に、SMA-A01-043-A の在庫場所ECCUBEの在庫が7から10に戻る").toBe("7→10");
  });
});

caseTest("IT-A01-01-044", async (ctx) => {
  const r = await 取消を流す(ctx, "044");
  await ctx.expected(async () => {
    expect.soft(`${r.A_EC.前}→${r.A_EC.後}`, "店頭受取注文とついで買いを含む取引の全キャンセル後に、店頭受取分の SMA-A01-044-A の在庫場所ECCUBEの在庫が7から10に戻る").toBe("7→10");
  });
});

caseTest("IT-A01-01-045", async (ctx) => {
  const r = await 取消を流す(ctx, "045");
  await ctx.expected(async () => {
    expect.soft(r.B_S ? `${r.B_S.前}→${r.B_S.後}` : "なし", "店頭受取注文とついで買いを含む取引の全キャンセル後に、ついで買い分の SMA-A01-045-B の在庫場所スマレジの在庫が8から10に戻る").toBe("8→10");
  });
});

caseTest("IT-A01-01-068", async (ctx) => {
  const { step } = ctx;
  const s = 受取の作ったものの("068");
  const A = s.受取;
  supplement(決済の読み替え);
  supplement(待ちの読み替え);
  supplement("「在庫変動履歴一覧で店舗ID 1 の履歴の件数を確認する」は、DB で店舗ID 1 の在庫場所EC-CUBE・スマレジの在庫変動履歴の件数の合計を読んだ（参考に在庫変動履歴の画面を開く）");
  note(`準備: 受注 ${s.注文番号}（受注ID ${s.受注ID}）はスマレジに商品コード ${s.受注のスマレジコード}（〔スマレジ商品コード-A0101-068〕・スマレジの商品ID ${s.受注のスマレジ商品ID}）で載っている。${在庫の文(A)}`);
  let 控えた件数 = 0;
  let 取引ID = "";
  const EC前 = sm.本店の在庫(A.商品規格ID, "EC-CUBE").在庫;
  const S前 = sm.本店の在庫(A.商品規格ID, "スマレジ").在庫;
  await step(1, async () => {
    控えた件数 = 履歴の件数(A);
    note(`DB: ${A.商品コード} の店舗ID 1 の在庫変動履歴は ${控えた件数} 件（在庫場所EC-CUBE ${sm.在庫変動履歴(A.EC在庫番号).length} 件・在庫場所スマレジ ${sm.在庫変動履歴(A.スマレジ在庫番号).length} 件）。〔履歴件数-A0101-068〕として控えた`);
    await 参考に履歴の画面を開く(ctx, A, "EC-CUBE");
  });
  const 処理の前 = 0;
  const 変動 = [{ ...(await 変動の最大(s.スマレジ店舗ID, s.受注のスマレジ商品ID)), 必ず: false }, { ...(await 変動の最大(s.スマレジ店舗ID, A.スマレジ商品ID)), 必ず: false }];
  await step(2, async () => {
    取引ID = await api.取引を登録する({
      店舗ID: s.スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: [{ 商品ID: s.受注のスマレジ商品ID, 単価: 販売価格 * 3, 数: 1 }], メモ: 取引のメモ("IT-A01-01-068"),
    });
    note(`スマレジの取引を登録した: 取引ID ${取引ID}（受注の商品 ${s.受注のスマレジコード} を1点・単価 ${販売価格 * 3}・在庫区分 02:売上）`);
  });
  await step(3, async () => { await 処理を待つ(取引ID, 処理の前, s.スマレジ店舗ID, 変動); });
  let 後 = { EC: 0, S: 0, 件数: 0 };
  await step(4, async () => {
    後 = { EC: sm.本店の在庫(A.商品規格ID, "EC-CUBE").在庫, S: sm.本店の在庫(A.商品規格ID, "スマレジ").在庫, 件数: 履歴の件数(A) };
    note(`DB: 取引のあとの ${在庫の文(A)}・店舗ID 1 の在庫変動履歴 ${後.件数} 件。取引の前は 在庫場所EC-CUBE ${EC前}・在庫場所スマレジ ${S前}`);
    await 参考に履歴の画面を開く(ctx, A, "スマレジ");
  });
  await ctx.expected(async () => {
    expect.soft(後.EC, "商品ID SMA-A0101-CB068 の在庫場所ECCUBEの在庫が7のまま").toBe(7);
    expect.soft(後.S, "在庫場所スマレジの在庫が5のまま").toBe(5);
    expect.soft(後.件数, `在庫変動履歴にこの取引による履歴が追加されず、件数が〔履歴件数-A0101-068〕=${控えた件数}のまま`).toBe(控えた件数);
  });
});
