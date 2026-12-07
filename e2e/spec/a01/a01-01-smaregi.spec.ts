/**
 * A01-01 スマレジ連携処理のうち、スマレジの取引（販売・全キャンセル）から EC-CUBE のスマレジ在庫・在庫変動履歴への反映。
 * 正本: cases/A01-01_test_cases.tsv の 003・037〜041・047〜049・054・057・063〜066。依頼者決定 2026-12-07「スマレジの行はおすすめで進める」。
 *
 * - 「スマレジで販売して取引を完了する」「取引を全キャンセルする」は、スマレジ試験環境の API で取引を登録する・取り消す（レジの操作は E2E からできない）。
 *   スマレジは API の取引でも Webhook（取引・在庫）を開発環境へ送り、アプリが在庫変動を取り込む（2026-12-07 に確かめた）。
 * - 「Webhook が受信済みになり、非同期処理のジョブの待機中・実行中が0件になるまで待つ（最長5分）」は、共有の開発環境ではほかの方の処理があり
 *   環境全体を0件にできないので、このケースの取引の処理と、取引で発番されたスマレジの在庫変動の処理が終わるまで待つ（最長5分。超えたら失敗）。
 *   DB確認のない 063〜066 は、画面（在庫変動履歴・在庫検索一覧・在庫編集）に結果が出るまで開き直して待つ（最長5分）。
 * - 商品コード（正本の「SMA-…」「90100001」など）は実行の印を付けた値で作り、文の値も同じく読む（案A）。
 */
import { Page, test } from "@playwright/test";
import * as sm from "../../db/a01_01_smaregi";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import * as api from "../../lib/smaregi_api";
import { StockListX } from "../../pages/admin/m04_01_stock_list_x";
import { StockHistoryPage } from "../../pages/admin/m04_17_stock_history";
import { A0101試験管理者 } from "../../seeds/a01-01";
import { 作ったものの, 作った商品, 本店の端末ID, 取引のメモ, 販売価格, 群AA試験管理者 } from "../../seeds/a01-01-smaregi";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 待ち上限ms = 300_000;

const 販売の読み替え = "「スマレジで販売して取引を完了する」は、スマレジ試験環境の API で取引（通常の取引・店舗ID 1 に対応するスマレジの店舗・端末ID "
  + `${本店の端末ID}・単価 ${販売価格}）を登録して行った（レジの操作は E2E からできない）`;
const 取消の読み替え = "「スマレジで取引を全キャンセルする」は、スマレジ試験環境の API の取引の取消（全キャンセル）で行った（レジの操作は E2E からできない）";
const 待ちの読み替え = "「Webhook が受信済みになり、非同期処理のジョブの待機中・実行中が0件になるまで待つ」は、共有の開発環境ではほかの方の処理があるので、"
  + "このケースの取引の処理と、取引で発番されたスマレジの在庫変動の処理が終わるまで待った（最長5分）";

// ---------------------------------------------------------------- スマレジの操作と待ち

type 前 = { 変動の最大: number; 履歴の最大: number };

/** 取引の前の、スマレジの在庫変動の番号の最大と、EC-CUBE の在庫変動履歴の番号の最大 */
async function 前を控える(s: { スマレジ店舗ID: string }, p: 作った商品): Promise<前> {
  const 変動 = await api.在庫変動の一覧(p.スマレジ商品ID, s.スマレジ店舗ID, 5);
  const 履歴 = sm.在庫変動履歴(p.スマレジ在庫番号);
  return { 変動の最大: Math.max(0, ...変動.map((v) => Number(v.番号))), 履歴の最大: Math.max(0, ...履歴.map((h) => Number(h.番号))) };
}

async function 売る(号: string, 明細: { p: 作った商品; 数: number }[]): Promise<string> {
  const s = 作ったものの(号);
  const id = await api.取引を登録する({
    店舗ID: s.スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: 明細.map((m) => ({ 商品ID: m.p.スマレジ商品ID, 単価: 販売価格, 数: m.数 })), メモ: 取引のメモ(`IT-A01-01-${号}`),
  });
  note(`スマレジの取引を登録した: 取引ID ${id}（${明細.map((m) => `${m.p.スマレジ商品コード}×${m.数}`).join("、")}）`);
  return id;
}

async function 取り消す(取引ID: string): Promise<void> {
  const r = await api.取引を取り消す(取引ID);
  note(`スマレジの取引 ${取引ID} を取り消した（応答の取消区分 ${r}）`);
}

/** 取引の前より新しい、スマレジの在庫変動（古い順） */
async function 新しい変動(s: { スマレジ店舗ID: string }, p: 作った商品, b: 前): Promise<api.在庫変動[]> {
  return (await api.在庫変動の一覧(p.スマレジ商品ID, s.スマレジ店舗ID, 10)).filter((v) => Number(v.番号) > b.変動の最大).reverse();
}

/** このケースの取引の処理と、取引で発番されたスマレジの在庫変動の処理が終わるまで待つ（最長5分。超えたら投げる） */
async function 処理を待つ(号: string, 取引ID: string, 商品: { p: 作った商品; b: 前 }[]): Promise<void> {
  const s = 作ったものの(号);
  const start = Date.now();
  for (;;) {
    const tx = sm.取引の処理(取引ID);
    const 変動 = await Promise.all(商品.map(async ({ p, b }) => ({ p, v: await 新しい変動(s, p, b) })));
    const 在庫の処理 = 変動.flatMap(({ v }) => v.map((x) => ({ 変動: x.番号, 処理: sm.在庫変動の処理(x.番号) })));
    const 終わった = (js: sm.処理[]) => js.length > 0 && js.every((j) => j.状態 === "completed" || j.状態 === "failed");
    if (終わった(tx) && 変動.every(({ v }) => v.length > 0) && 在庫の処理.every((x) => 終わった(x.処理))) {
      const 処理番号 = [...tx, ...在庫の処理.flatMap((x) => x.処理)].map((j) => j.番号);
      note(`取引 ${取引ID} の処理 ${JSON.stringify(tx)}・在庫変動の処理 ${JSON.stringify(在庫の処理)}・元の Webhook の受信 ${JSON.stringify(sm.処理の元の受信(処理番号))}。`
        + `待った時間 ${Math.round((Date.now() - start) / 1000)} 秒。環境全体の待機中・実行中 ${sm.待機中と実行中の件数()} 件（ほかの方の処理を含む。参考）`);
      return;
    }
    if (Date.now() - start > 待ち上限ms) {
      throw new Error(`取引 ${取引ID} の処理が ${待ち上限ms / 1000} 秒たっても終わらない: 取引の処理 ${JSON.stringify(tx)}・`
        + `スマレジの在庫変動 ${JSON.stringify(変動.map(({ p, v }) => ({ 商品: p.スマレジ商品コード, 変動: v.map((x) => x.番号) })))}・在庫変動の処理 ${JSON.stringify(在庫の処理)}`);
    }
    await sleep(5000);
  }
}

function 新しい履歴(p: 作った商品, b: 前): sm.履歴[] {
  return sm.在庫変動履歴(p.スマレジ在庫番号).filter((h) => Number(h.番号) > b.履歴の最大);
}

const 履歴の文 = (h: sm.履歴[]) => h.map((x) => `番号${x.番号}・${x.在庫変動区分}・増減${x.増減数}・在庫${x.変更前在庫}→${x.変更後在庫}・総原価${x.変更前総原価}→${x.変更後総原価}`
  + `・仕入単価${x.仕入単価 || "なし"}・理由「${x.在庫変動理由}」・登録元 ${x.履歴登録元} ${x.履歴登録元ID}`).join(" / ") || "なし";

/** 参考の画面: A01-01試験管理者で、在庫検索一覧の3点メニューの「在庫変動履歴」と同じアドレスを開く（DB の確かめのエビデンスの補い。開けなくても合否は変えない） */
async function 参考に履歴の画面を開く(ctx: CaseCtx, p: 作った商品): Promise<void> {
  try {
    await loginAdmin(ctx.page, A0101試験管理者.account);
    await ctx.page.goto(adminUrl(`/product/stock/history?product_code=${encodeURIComponent(p.商品コード)}&stock_location_id=2&base_info_id=1&product_stock_id=${p.スマレジ在庫番号}`));
    await ctx.page.waitForLoadState("load");
    await ctx.capture(`参考: ${p.商品コード} の店舗ID 1・在庫場所スマレジの在庫変動履歴の画面`);
  } catch (e) {
    note(`参考の在庫変動履歴の画面を開けなかった（合否には使わない）: ${(e as Error).message.slice(0, 200)}`);
  }
}

// ---------------------------------------------------------------- DB で確かめるケース（販売・全キャンセル）

type 結果 = { 履歴: sm.履歴[]; 前の在庫: number; 後の在庫: number; 控えた変動: string };

/** 販売（手順数3: 販売・待つ・DB確認。手順数4: 販売・スマレジの在庫変動履歴IDを控える・待つ・DB確認） */
async function 販売を流す(ctx: CaseCtx, 号: string, 数: number, 手順数: 3 | 4): Promise<結果> {
  const { step } = ctx;
  const s = 作ったものの(号);
  const p = s.商品[0];
  supplement(販売の読み替え);
  supplement(待ちの読み替え);
  const b = await 前を控える(s, p);
  const 前の在庫 = sm.本店の在庫(p.商品規格ID, "スマレジ").在庫;
  note(`取引の前: EC-CUBE の店舗ID 1・在庫場所スマレジの在庫 ${前の在庫}・在庫変動履歴 ${sm.在庫変動履歴(p.スマレジ在庫番号).length} 件。スマレジの在庫変動の番号の最大 ${b.変動の最大}`);
  let 取引ID = "";
  let 控えた変動 = "";
  await step(1, async () => { 取引ID = await 売る(号, [{ p, 数 }]); });
  const 待ち = 手順数 === 4 ? 3 : 2;
  if (手順数 === 4) {
    await step(2, async () => {
      const start = Date.now();
      for (;;) {
        const v = await 新しい変動(s, p, b);
        if (v.length > 0) {
          控えた変動 = v[0].番号;
          note(`スマレジ試験環境の在庫変動（API）で、手順1の販売で発番された在庫変動履歴ID ${控えた変動} を控えた（${v.map((x) => `${x.番号}: 区分${x.区分}・${x.数}・変動後の在庫${x.変動後の在庫}`).join("、")}）`);
          return;
        }
        if (Date.now() - start > 120_000) throw new Error("スマレジ試験環境の在庫変動に、手順1の販売の変動が120秒たっても出ない");
        await sleep(5000);
      }
    });
  }
  await step(待ち, async () => { await 処理を待つ(号, 取引ID, [{ p, b }]); });
  let r!: 結果;
  await step(待ち + 1, async () => {
    r = { 履歴: 新しい履歴(p, b), 前の在庫, 後の在庫: sm.本店の在庫(p.商品規格ID, "スマレジ").在庫, 控えた変動 };
    note(`DB: 取引のあとの店舗ID 1・在庫場所スマレジの在庫 ${r.後の在庫}。この取引で追加された在庫変動履歴: ${履歴の文(r.履歴)}`);
    await 参考に履歴の画面を開く(ctx, p);
  });
  return r;
}

/** 全キャンセル（手順: 取消・待つ・DB確認） */
async function 取消を流す(ctx: CaseCtx, 号: string): Promise<結果> {
  const { step } = ctx;
  const s = 作ったものの(号);
  const p = s.商品[0];
  supplement(取消の読み替え);
  supplement(待ちの読み替え);
  supplement(`事前準備の販売の取引（${s.先の販売数} 個）は、シードがスマレジの API で登録した取引ID ${s.先の取引ID}（シードの注記）`);
  const b = await 前を控える(s, p);
  const 前 = sm.本店の在庫(p.商品規格ID, "スマレジ");
  note(`取消の前: EC-CUBE の店舗ID 1・在庫場所スマレジの在庫 ${前.在庫}・総原価 ${前.総原価}。在庫変動履歴: ${履歴の文(sm.在庫変動履歴(p.スマレジ在庫番号))}`);
  await step(1, async () => { await 取り消す(s.先の取引ID); });
  await step(2, async () => { await 処理を待つ(号, s.先の取引ID, [{ p, b }]); });
  let r!: 結果;
  await step(3, async () => {
    const 後 = sm.本店の在庫(p.商品規格ID, "スマレジ");
    r = { 履歴: 新しい履歴(p, b), 前の在庫: 前.在庫, 後の在庫: 後.在庫, 控えた変動: "" };
    note(`DB: 取消のあとの店舗ID 1・在庫場所スマレジの在庫 ${後.在庫}・総原価 ${後.総原価}。この取消で追加された在庫変動履歴: ${履歴の文(r.履歴)}`);
    await 参考に履歴の画面を開く(ctx, p);
  });
  return r;
}

const 区分と数 = (h: sm.履歴[]) => h.map((x) => `${x.在庫変動区分}:${x.増減数}`);

caseTest("IT-A01-01-003", async (ctx) => {
  const r = await 販売を流す(ctx, "003", 2, 4);
  await ctx.expected(async () => {
    expect.soft(r.履歴.map((h) => h.履歴登録元ID), `手順2で控えたスマレジ在庫変動履歴ID ${r.控えた変動} が、EC-CUBE の在庫変動履歴の履歴登録元IDに保存される`).toEqual([r.控えた変動]);
    expect.soft(r.履歴.map((h) => h.履歴登録元), "その在庫変動履歴の履歴登録元がスマレジの在庫連携").toEqual(["スマレジ在庫連携API"]);
  });
});

caseTest("IT-A01-01-037", async (ctx) => {
  const r = await 販売を流す(ctx, "037", 3, 3);
  await ctx.expected(async () => {
    expect.soft(r.履歴.length, "手順1の販売で追加された在庫変動履歴が1件").toBe(1);
    expect.soft(r.履歴.map((h) => h.在庫変動区分), "在庫変動区分がスマレジ売上").toEqual(["スマレジ売上"]);
    expect.soft(r.履歴.map((h) => h.在庫変動理由), "在庫変動理由が「スマレジ連携（売上）による減算」").toEqual(["スマレジ連携（売上）による減算"]);
  });
});

caseTest("IT-A01-01-038", async (ctx) => {
  const r = await 販売を流す(ctx, "038", 3, 3);
  await ctx.expected(async () => {
    expect.soft(r.履歴.length, "手順1の販売で追加された在庫変動履歴が1件").toBe(1);
    expect.soft(r.履歴.map((h) => h.増減数), "増減数 -3").toEqual([-3]);
    expect.soft(r.履歴.map((h) => h.変更前総原価), "変更前総原価 10000").toEqual([10000]);
    expect.soft(r.履歴.map((h) => h.変更後総原価), "変更後総原価 7000").toEqual([7000]);
  });
});

caseTest("IT-A01-01-047", async (ctx) => {
  const r = await 販売を流す(ctx, "047", 1, 3);
  await ctx.expected(async () => {
    expect.soft(区分と数(r.履歴), "在庫区分02:売上の数量 -1 が反映される（スマレジ売上・増減数 -1 の履歴）").toEqual(["スマレジ売上:-1"]);
    expect.soft(`${r.前の在庫}→${r.後の在庫}`, "EC-CUBE のスマレジ在庫が 10 から 9 になる").toBe("10→9");
  });
});

caseTest("IT-A01-01-054", async (ctx) => {
  const r = await 販売を流す(ctx, "054", 10, 3);
  await ctx.expected(async () => {
    expect.soft(区分と数(r.履歴), "在庫区分02:売上の数量 -10 が反映される（スマレジ売上・増減数 -10 の履歴）").toEqual(["スマレジ売上:-10"]);
    expect.soft(`${r.前の在庫}→${r.後の在庫}`, "EC-CUBE のスマレジ在庫が 10 から 0 になる").toBe("10→0");
  });
});

caseTest("IT-A01-01-039", async (ctx) => {
  const r = await 取消を流す(ctx, "039");
  await ctx.expected(async () => {
    expect.soft(r.履歴.length, "手順1の全キャンセルで追加された在庫変動履歴が1件").toBe(1);
    expect.soft(r.履歴.map((h) => h.在庫変動区分), "在庫変動区分がスマレジ返品").toEqual(["スマレジ返品"]);
    expect.soft(r.履歴.map((h) => h.在庫変動理由), "在庫変動理由が「スマレジ連携（返品）による加算」").toEqual(["スマレジ連携（返品）による加算"]);
  });
});

caseTest("IT-A01-01-040", async (ctx) => {
  const r = await 取消を流す(ctx, "040");
  await ctx.expected(async () => {
    expect.soft(r.履歴.length, "手順1の全キャンセルで追加された在庫変動履歴が1件").toBe(1);
    expect.soft(r.履歴.map((h) => h.増減数), "増減数 +3").toEqual([3]);
    expect.soft(r.履歴.map((h) => h.変更前総原価), "変更前総原価 7000").toEqual([7000]);
    expect.soft(r.履歴.map((h) => h.変更後総原価), "変更後総原価 10000").toEqual([10000]);
  });
});

caseTest("IT-A01-01-041", async (ctx) => {
  supplement("「仕入総価格」は、設計書（0202 別添資料_在庫変動時の履歴作成について）の履歴の表の列で、アプリの在庫変動履歴に同じ名前の項目が無い。"
    + "設計書の例（返品の行は総原価 7000→10000・仕入総価格 3000）から、総原価の増分（変更後総原価−変更前総原価。在庫変動履歴の画面の「総原価増減数」）で読んだ。仕入単価の項目の値も注記に残す");
  const r = await 取消を流す(ctx, "041");
  await ctx.expected(async () => {
    expect.soft(r.履歴.length, "手順1の全キャンセルで追加された在庫変動履歴が1件").toBe(1);
    expect.soft(r.履歴.map((h) => h.変更後総原価 - h.変更前総原価), "その在庫変動履歴の仕入総価格（総原価の増分）が 3000").toEqual([3000]);
  });
});

caseTest("IT-A01-01-048", async (ctx) => {
  const r = await 取消を流す(ctx, "048");
  await ctx.expected(async () => {
    expect.soft(区分と数(r.履歴), "在庫区分12:返品の数量 +1 が反映される（スマレジ返品・増減数 +1 の履歴）").toEqual(["スマレジ返品:1"]);
    expect.soft(`${r.前の在庫}→${r.後の在庫}`, "EC-CUBE のスマレジ在庫が 9 から 10 に戻る").toBe("9→10");
  });
});

// ---------------------------------------------------------------- 049（1回の取引で2商品）・057（2回の販売）

caseTest("IT-A01-01-049", async ({ step, expected }) => {
  const s = 作ったものの("049");
  const [A, B] = s.商品;
  supplement(販売の読み替え);
  supplement(待ちの読み替え);
  const bA = await 前を控える(s, A);
  const bB = await 前を控える(s, B);
  const 前A = sm.本店の在庫(A.商品規格ID, "スマレジ").在庫;
  const 前B = sm.本店の在庫(B.商品規格ID, "スマレジ").在庫;
  let 取引ID = "";
  await step(1, async () => { 取引ID = await 売る("049", [{ p: A, 数: 2 }, { p: B, 数: 3 }]); });
  await step(2, async () => { await 処理を待つ("049", 取引ID, [{ p: A, b: bA }, { p: B, b: bB }]); });
  let hA: sm.履歴[] = [];
  let hB: sm.履歴[] = [];
  let 後A = 0;
  let 後B = 0;
  await step(3, async () => {
    hA = 新しい履歴(A, bA);
    hB = 新しい履歴(B, bB);
    後A = sm.本店の在庫(A.商品規格ID, "スマレジ").在庫;
    後B = sm.本店の在庫(B.商品規格ID, "スマレジ").在庫;
    note(`DB: ${A.商品コード} の在庫 ${前A}→${後A}・追加の履歴 ${履歴の文(hA)}。${B.商品コード} の在庫 ${前B}→${後B}・追加の履歴 ${履歴の文(hB)}`);
  });
  await expected(async () => {
    expect.soft(区分と数(hA), `在庫区分02:売上の数量が商品ごとに反映される（${A.商品コード} はスマレジ売上・増減数 -2）`).toEqual(["スマレジ売上:-2"]);
    expect.soft(区分と数(hB), `在庫区分02:売上の数量が商品ごとに反映される（${B.商品コード} はスマレジ売上・増減数 -3）`).toEqual(["スマレジ売上:-3"]);
    expect.soft(`${前A}→${後A}`, `${A.商品コード} の EC-CUBE のスマレジ在庫が 10 から 8 になる`).toBe("10→8");
    expect.soft(`${前B}→${後B}`, `${B.商品コード} の EC-CUBE のスマレジ在庫が 10 から 7 になる`).toBe("10→7");
  });
});

caseTest("IT-A01-01-057", async ({ step, expected }) => {
  const s = 作ったものの("057");
  const p = s.商品[0];
  supplement(販売の読み替え);
  supplement(待ちの読み替え);
  const 最初 = sm.本店の在庫(p.商品規格ID, "スマレジ").在庫;
  const b1 = await 前を控える(s, p);
  let id1 = "";
  let id2 = "";
  let 一回目のあと = 0;
  let 二回目のあと = 0;
  let b2!: 前;
  await step(1, async () => { id1 = await 売る("057", [{ p, 数: 2 }]); });
  await step(2, async () => { await 処理を待つ("057", id1, [{ p, b: b1 }]); });
  await step(3, async () => {
    一回目のあと = sm.本店の在庫(p.商品規格ID, "スマレジ").在庫;
    note(`DB: 1回目のあとの店舗ID 1・在庫場所スマレジの在庫 ${一回目のあと}（8 であることを確かめる手順。期待結果でも確かめる）。追加の履歴 ${履歴の文(新しい履歴(p, b1))}`);
    b2 = await 前を控える(s, p);
  });
  await step(4, async () => { id2 = await 売る("057", [{ p, 数: 2 }]); });
  await step(5, async () => { await 処理を待つ("057", id2, [{ p, b: b2 }]); });
  let h2: sm.履歴[] = [];
  await step(6, async () => {
    二回目のあと = sm.本店の在庫(p.商品規格ID, "スマレジ").在庫;
    h2 = 新しい履歴(p, b2);
    note(`DB: 2回目のあとの在庫 ${二回目のあと}。2回目で追加の履歴 ${履歴の文(h2)}`);
  });
  await expected(async () => {
    expect.soft(`${最初}→${一回目のあと}`, "1回目の後に在庫が 8 になっている（10 から）").toBe("10→8");
    expect.soft(区分と数(h2), "2回目も在庫区分02:売上の数量 -2 が反映される（スマレジ売上・増減数 -2 の履歴）").toEqual(["スマレジ売上:-2"]);
    expect.soft(`${最初}→${二回目のあと}`, "EC-CUBE のスマレジ在庫が 10 から 6 になる").toBe("10→6");
  });
});

// ---------------------------------------------------------------- 画面で確かめるケース（群AA）

const 群AAの補い = "商品コード（正本の 9010000x）は実行の印を付けた値で作ったので、検索のコードもその値を入れた（案A）。"
  + "「Webhook の受信と非同期処理のジョブを待つ」は、このケースは DB確認が無いので、画面（在庫変動履歴・在庫検索一覧）に結果が出るまで開き直して待った（最長5分）";

async function 在庫一覧で検索する(x: StockListX, code: string, 本店名: string): Promise<void> {
  await x.open();
  await x.入れる("product_code", code);
  if ((await x.選ばれている("base_info")).length === 0) await x.選ぶ("base_info", [本店名]);
  await x.検索する();
}

const 区分の詳細 = (v: string) => v.split("/").pop()?.trim() ?? "";
const 行の文 = (r: Record<string, string>) => JSON.stringify(r);

async function 履歴の行(page: Page): Promise<Record<string, string>[]> {
  await page.locator("form#search_form").waitFor({ state: "visible", timeout: 60_000 });
  return new StockHistoryPage(page).rows();
}

/** 063・064: 在庫検索一覧 → 3点メニューの在庫変動履歴で、手順の前後の行を読む。返すのは手順のあとに増えたスマレジの行 */
async function 履歴の画面を流す(ctx: CaseCtx, 号: "063" | "064", 区分: string): Promise<Record<string, string>[]> {
  const { page, step } = ctx;
  const s = 作ったものの(号);
  const p = s.商品[0];
  supplement(号 === "063" ? 販売の読み替え : 取消の読み替え);
  supplement(群AAの補い);
  if (号 === "064") supplement(`事前準備の販売の取引（2個）は、シードがスマレジの API で登録した取引ID ${s.先の取引ID}（シードの注記）`);
  const x = new StockListX(page);
  let 履歴のアドレス = "";
  const 前の行 = new Set<string>();
  let 増えた: Record<string, string>[] = [];
  await step(1, async () => { await loginAdmin(page, 群AA試験管理者.account); await x.open(); });
  await step(2, async () => { await 在庫一覧で検索する(x, p.商品コード, s.本店名); });
  await step(3, async () => { await x.行のメニューから(x.行の(p.商品コード, s.本店名, "スマレジ"), "在庫変動履歴"); 履歴のアドレス = page.url(); });
  await step(4, async () => {
    const rows = await 履歴の行(page);
    rows.forEach((r) => 前の行.add(行の文(r)));
    note(`手順4: 在庫履歴の一覧 ${rows.length} 行（在庫変動理由区分: ${rows.map((r) => r["在庫変動理由区分"]).join("、") || "なし"}）`);
    if (rows.some((r) => 区分の詳細(r["在庫変動理由区分"] ?? "") === 区分)) throw new Error(`前提不成立: 手順の前から在庫変動理由区分が${区分}の行がある`);
  });
  await step(5, async () => {
    if (号 === "063") await 売る(号, [{ p, 数: 2 }]);
    else await 取り消す(s.先の取引ID);
  });
  await step(6, async () => {
    const start = Date.now();
    for (;;) {
      await page.goto(履歴のアドレス);
      await page.waitForLoadState("load");
      const rows = await 履歴の行(page);
      if (rows.some((r) => !前の行.has(行の文(r)) && /スマレジ/.test(r["在庫変動理由区分"] ?? ""))) {
        note(`手順6: ${Math.round((Date.now() - start) / 1000)} 秒で在庫変動履歴の画面にスマレジの取引による行が増えた`);
        return;
      }
      if (Date.now() - start > 待ち上限ms) throw new Error(`在庫変動履歴の画面に、${待ち上限ms / 1000} 秒たってもスマレジの取引による行が増えない`);
      await sleep(10_000);
    }
  });
  await step(7, async () => { await 在庫一覧で検索する(x, p.商品コード, s.本店名); });
  await step(8, async () => {
    await x.行のメニューから(x.行の(p.商品コード, s.本店名, "スマレジ"), "在庫変動履歴");
    const rows = await 履歴の行(page);
    増えた = rows.filter((r) => !前の行.has(行の文(r)));
    note(`手順8: 在庫履歴の一覧 ${rows.length} 行。手順5のあとに増えた行: ${増えた.map((r) => `${r["在庫変動理由区分"]}・${r["在庫変動数"]}・${r["変更前在庫"]}→${r["変更後在庫"]}・「${r["在庫変動理由"]}」・登録者「${r["登録者"]}」`).join(" / ") || "なし"}`);
  });
  return 増えた;
}

caseTest("IT-A01-01-063", async (ctx) => {
  const rows = await 履歴の画面を流す(ctx, "063", "スマレジ売上");
  await ctx.expected(async () => {
    expect.soft(rows.map((r) => 区分の詳細(r["在庫変動理由区分"] ?? "")), "在庫変動理由区分「スマレジ売上」の行が表示される（画面の表示は「区分/理由区分」の形で、後ろを読む）").toEqual(["スマレジ売上"]);
    expect.soft(rows.map((r) => r["在庫変動数"]), "在庫増減数 -2").toEqual(["-2"]);
    expect.soft(rows.map((r) => `${r["変更前在庫"]}→${r["変更後在庫"]}`), "変更前在庫数 10・変更後在庫数 8").toEqual(["10→8"]);
    expect.soft(rows.map((r) => r["在庫変動理由"]), "在庫変動理由「スマレジ連携（売上）による減算」").toEqual(["スマレジ連携（売上）による減算"]);
    expect.soft(rows.map((r) => r["登録者"]), "登録者「システム」").toEqual(["システム"]);
  });
});

caseTest("IT-A01-01-064", async (ctx) => {
  const rows = await 履歴の画面を流す(ctx, "064", "スマレジ返品");
  await ctx.expected(async () => {
    expect.soft(rows.map((r) => 区分の詳細(r["在庫変動理由区分"] ?? "")), "在庫変動理由区分「スマレジ返品」の行が表示される（画面の表示は「区分/理由区分」の形で、後ろを読む）").toEqual(["スマレジ返品"]);
    expect.soft(rows.map((r) => r["在庫変動数"]), "在庫増減数 2（プラスの値）").toEqual(["2"]);
    expect.soft(rows.map((r) => `${r["変更前在庫"]}→${r["変更後在庫"]}`), "変更前在庫数 8・変更後在庫数 10").toEqual(["8→10"]);
    expect.soft(rows.map((r) => r["在庫変動理由"]), "在庫変動理由「スマレジ連携（返品）による加算」").toEqual(["スマレジ連携（返品）による加算"]);
    expect.soft(rows.map((r) => r["登録者"]), "登録者「システム」").toEqual(["システム"]);
  });
});

async function 行の在庫(x: StockListX, code: string, 本店名: string): Promise<string> {
  const rows = (await x.行()).filter((r) => r.商品コード === code && r.店舗 === 本店名 && r.在庫区分 === "スマレジ");
  if (rows.length !== 1) throw new Error(`在庫検索一覧の ${code}・${本店名}・スマレジの行が ${rows.length} 件`);
  return rows[0].在庫.replace(/[,\s]/g, "");
}

async function 在庫編集の在庫数(page: Page, x: StockListX, code: string, 本店名: string): Promise<string> {
  const row = x.行の(code, 本店名, "スマレジ");
  if ((await row.count()) !== 1) throw new Error(`在庫検索一覧の ${code}・${本店名}・スマレジの行が ${await row.count()} 件`);
  await row.locator("td.col-name a").click();
  await page.locator("form#stock_approval_form").waitFor({ state: "visible", timeout: 90_000 });
  await page.waitForLoadState("load");
  const v = page.locator(".row.mb-3").filter({ has: page.locator("label.form-label", { hasText: /^\s*在庫数\s*$/ }) }).locator(".col-7 > div").first();
  return ((await v.textContent()) ?? "").replace(/[,\s]/g, "");
}

/** 065・066: 在庫検索一覧の行の在庫（065）・在庫編集画面の在庫数（066）を、販売の前後で読む */
async function 在庫の画面を流す(ctx: CaseCtx, 号: "065" | "066"): Promise<{ 前: string; 後: string }> {
  const { page, step } = ctx;
  const s = 作ったものの(号);
  const p = s.商品[0];
  supplement(販売の読み替え);
  supplement(群AAの補い);
  const x = new StockListX(page);
  const 読む = async () => 号 === "065" ? 行の在庫(x, p.商品コード, s.本店名) : 在庫編集の在庫数(page, x, p.商品コード, s.本店名);
  const 名 = 号 === "065" ? "在庫検索一覧の行の在庫" : "在庫編集画面の在庫数";
  let 前 = "";
  let 後 = "";
  await step(1, async () => { await loginAdmin(page, 群AA試験管理者.account); await x.open(); });
  await step(2, async () => { await 在庫一覧で検索する(x, p.商品コード, s.本店名); });
  await step(3, async () => {
    前 = await 読む();
    note(`手順3: ${名} ${前}`);
    if (前 !== "10") throw new Error(`前提不成立: 取引の前の在庫が 10 でない（${前}）`);
  });
  await step(4, async () => { await 売る(号, [{ p, 数: 2 }]); });
  await step(5, async () => {
    const start = Date.now();
    for (;;) {
      await 在庫一覧で検索する(x, p.商品コード, s.本店名);
      const v = await 行の在庫(x, p.商品コード, s.本店名);
      if (v !== "10") { note(`手順5: ${Math.round((Date.now() - start) / 1000)} 秒で在庫検索一覧の在庫が ${v} に変わった`); return; }
      if (Date.now() - start > 待ち上限ms) throw new Error(`在庫検索一覧の在庫が ${待ち上限ms / 1000} 秒たっても 10 のまま`);
      await sleep(10_000);
    }
  });
  await step(6, async () => { await 在庫一覧で検索する(x, p.商品コード, s.本店名); });
  await step(7, async () => { 後 = await 読む(); note(`手順7: ${名} ${後}`); });
  return { 前, 後 };
}

caseTest("IT-A01-01-065", async (ctx) => {
  const r = await 在庫の画面を流す(ctx, "065");
  await ctx.expected(async () => {
    expect.soft(`${r.前}→${r.後}`, "店舗ID 1・在庫区分スマレジの行の在庫が 10 から 8 に変わる").toBe("10→8");
  });
});

caseTest("IT-A01-01-066", async (ctx) => {
  const r = await 在庫の画面を流す(ctx, "066");
  await ctx.expected(async () => {
    expect.soft(`${r.前}→${r.後}`, "在庫編集画面の在庫数が 10 から 8 に変わる").toBe("10→8");
  });
});
