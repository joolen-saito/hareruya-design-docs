/**
 * B02-02 入荷通知キャンセル。正本: cases/B02-02_test_cases.tsv
 * 実装したのは 001・002・003・004。
 * 実装しないもの:
 *  - 005（実行結果の表示）: cron の回の出力は残らない（crontab の行に出力先が無く、メールも残っていない）。確かめる手段が無い。
 *  - 009〜015: データを消すシード（S-B02-02-L-DATA-009・CLASSDEL-010・NOPROD-011・NOCLASS-012・CBPRODDEL-013・CBALLCOND-014・
 *    CBNOCLASSPROD-015）を使う。共有の開発環境では流さない（lib/case.ts が飛ばす。判断待ち1番）。009 は共有の設定（入荷通知の上限）も書き換える。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b02-02-cron.ts）:
 * - 準備の回: シードがデータを作って記録に残し、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 次の 3:00 の cron のあとに流す。手順1で、準備のあとに cron が流れ終えたことを、バッチサーバーの /var/log/cron
 *   （CMD・CMDEND の行。読むだけ）で確かめ、その回の開始・終了の日時を「実行の開始日時・終了日時」とする。004 は cron の2回分を待つ。
 * - 正本の「バッチを入力引数なしで起動する」は、cron の回（引数なし）を待つことに読み替える（E2E からは流さない）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回 } from "../../lib/batch_server";
import { 準備のあとのcronの回, 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { 依頼の行 } from "../../db/b02_02_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0202_COMMAND, B0202の準備, B0202の観測を残す, B0202の前の観測 } from "../../seeds/b02-02-cron";
import "../../seeds/b02-02-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 手順「バッチB02-02を起動する」: 準備のあとに cron が流れ終えた回を確かめる（必要な回数に足りなければ止める）。n 回目の回を返す */
async function cronの回を確かめる(ctx: CaseCtx, シードID: string, n: number, 何回目: string): Promise<cronの回> {
  const s = B0202の準備(シードID);
  supplement("正本の「バッチB02-02『入荷通知キャンセル』を入力引数を指定せず起動する」は、バッチサーバーの cron（毎日 3:00・引数なし）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了の日時は、cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。参照先は共有の開発環境の DB（専用試験DBは無い）");
  if (s.今回作った) 準備の回で止める(`${シードID} を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, "次の 3:00 の cron（入荷通知キャンセル）");
  const 回 = 準備のあとのcronの回(B0202_COMMAND, "入荷通知キャンセル", s.記録.作成完了ms, n);
  await 読み取った内容を出す(ctx.page, "cron の入荷通知キャンセルの実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。この手順は${何回目}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? ""]) },
  ]);
  const r = 回[n - 1];
  note(`${何回目}: cron の回 ${r.開始}〜${r.終了}（準備を終えた ${s.記録.作成完了} のあと ${n} 回目）`);
  return r;
}

/** DB で入荷通知依頼を読んで画面に出す */
async function 依頼を読む(ctx: CaseCtx, シードID: string, 呼び名: string[]) {
  const s = B0202の準備(シードID);
  const 依頼 = 呼び名.map((n) => { const q = s.記録.依頼.find((x) => x.呼び名 === n); if (!q) throw new Error(`${シードID} の記録に依頼 ${n} が無い`); return q; });
  const rows = 依頼の行(依頼.map((q) => q.依頼ID));
  await 読み取った内容を出す(ctx.page, "DB の入荷通知依頼", `${シードID} の依頼（読むだけ）`, [
    { 見出し: ["呼び名", "入荷通知リクエストID", "単位", "商品ID", "商品規格ID", "言語ID", "削除日時（日本時間）"], 行: 依頼.map((q) => {
      const r = rows.find((x) => x.依頼ID === q.依頼ID);
      return [q.呼び名, q.依頼ID, q.単位, r?.商品ID ?? "", r?.商品規格ID ?? "", r?.言語ID ?? "", r ? (r.削除日時 || "（未設定）") : "（行なし）"];
    }) },
  ]);
  note(`入荷通知依頼の削除日時: ${依頼.map((q) => `${q.呼び名}（ID ${q.依頼ID}）=${rows.find((x) => x.依頼ID === q.依頼ID)?.削除日時 || "未設定"}`).join("・")}`);
  return 依頼.map((q) => ({ q, r: rows.find((x) => x.依頼ID === q.依頼ID) }));
}

/** 削除日時が cron の回の開始から終了まで（記録は秒まで。終了は秒の終わりまで含める）か */
function 区間の中か(ms: number | null | undefined, r: cronの回): string {
  if (ms === null || ms === undefined) return "未設定";
  if (r.終了ms === null) return "回が終わっていない";
  return ms >= r.開始ms && ms < r.終了ms + 1000 ? "区間内" : `区間外（${日本時間の文(ms)}）`;
}

caseTest("IT-B02-02-001", async (ctx) => {
  const id = "S-B02-02-PRODUCT-UNIT-001";
  let 回: cronの回 | null = null;
  let rows: Awaited<ReturnType<typeof 依頼を読む>> = [];
  await ctx.step(1, async () => { 回 = await cronの回を確かめる(ctx, id, 1, "手順1の実行"); });
  await ctx.step(2, async () => { rows = await 依頼を読む(ctx, id, ["001A", "001B"]); });
  await ctx.expected(async () => {
    for (const { q, r } of rows) {
      expect.soft(区間の中か(r?.削除日時ms, 回!), `入荷通知リクエストID ${q.依頼ID}（${q.呼び名}・商品単位）の削除日時が、実行の開始 ${回!.開始} から終了 ${回!.終了} までの日時`).toBe("区間内");
    }
  });
});

caseTest("IT-B02-02-002", async (ctx) => {
  const id = "S-B02-02-CLASS-UNIT-002";
  let 回: cronの回 | null = null;
  let rows: Awaited<ReturnType<typeof 依頼を読む>> = [];
  await ctx.step(1, async () => { 回 = await cronの回を確かめる(ctx, id, 1, "手順1の実行"); });
  await ctx.step(2, async () => { rows = await 依頼を読む(ctx, id, ["002A", "002B", "002C", "002D"]); });
  await ctx.expected(async () => {
    for (const { q, r } of rows) {
      expect.soft(区間の中か(r?.削除日時ms, 回!), `入荷通知リクエストID ${q.依頼ID}（${q.呼び名}・商品規格単位）の削除日時が、実行の開始 ${回!.開始} から終了 ${回!.終了} までの日時`).toBe("区間内");
    }
  });
});

caseTest("IT-B02-02-003", async (ctx) => {
  const id = "S-B02-02-PUBLIC-003";
  let rows: Awaited<ReturnType<typeof 依頼を読む>> = [];
  await ctx.step(1, async () => { await cronの回を確かめる(ctx, id, 1, "手順1の実行"); });
  await ctx.step(2, async () => { rows = await 依頼を読む(ctx, id, ["003A", "003B"]); });
  await ctx.expected(async () => {
    for (const { q, r } of rows) {
      expect.soft(r ? (r.削除日時 || "未設定") : "行なし", `入荷通知リクエストID ${q.依頼ID}（${q.呼び名}・${q.単位}単位・公開）の削除日時が未設定のまま`).toBe("未設定");
    }
  });
});

caseTest("IT-B02-02-004", async (ctx) => {
  const id = "S-B02-02-RERUN-004";
  const s = () => B0202の準備(id);
  let 一回目: cronの回 | null = null;
  let 二回目: cronの回 | null = null;
  let 手順2: { 削除日時: string; 削除日時ms: number | null; 読んだ: string; 読んだms: number; 記録から: boolean } | null = null;
  let 手順4: { 削除日時: string; 削除日時ms: number | null } | null = null;
  const 依頼ID = () => s().記録.依頼[0].依頼ID;
  // いまの記録がまだ1回しか cron を通っていないとき: 1回目の削除日時はいまの記録で、「再実行で変わらない」は前に作って1回目のあとの値を控えてある依頼で確かめる
  let 前: ReturnType<typeof B0202の前の観測> = null;
  await ctx.step(1, async () => { 一回目 = await cronの回を確かめる(ctx, id, 1, "1回目の実行"); });
  await ctx.step(2, async () => {
    const 観測 = s().記録.観測?.[依頼ID()];
    const 後 = 準備のあとのcronの回(B0202_COMMAND, "入荷通知キャンセル", s().記録.作成完了ms, 1);
    if (観測) {
      手順2 = { ...観測, 記録から: true };
      note(`手順2の削除日時は、1回目の実行のあと・2回目の前（${観測.読んだ}）に DB で読んで記録に残した値を使う: ${観測.削除日時 || "未設定"}`);
    } else if (後.length === 1) {
      const r = 依頼の行([依頼ID()])[0];
      const v = { 読んだms: Date.now(), 読んだ: 日本時間の文(Date.now()), 削除日時: r?.削除日時 ?? "", 削除日時ms: r?.削除日時ms ?? null };
      B0202の観測を残す(id, 依頼ID(), v);
      手順2 = { ...v, 記録から: false };
      note(`手順2: 1回目の実行のあと（2回目の前）に DB で削除日時を読み、記録に残した: ${v.削除日時 || "未設定"}`);
    } else {
      手順2 = null;
      note("手順2: 1回目と2回目の実行のあいだに流していないので、そのあいだに読んだ削除日時の記録が無い。手順2の値は「1回目の実行の開始から終了までの日時」（1回目の実行が設定した値）として確かめる");
    }
    await 依頼を読む(ctx, id, ["004"]);
  });
  await ctx.step(3, async () => {
    if (準備のあとのcronの回(B0202_COMMAND, "入荷通知キャンセル", s().記録.作成完了ms, 1).length === 1) 前 = B0202の前の観測(id);
    if (前) {
      const 回 = 準備のあとのcronの回(B0202_COMMAND, "入荷通知キャンセル", 前.観測.読んだms, 1);
      二回目 = 回[回.length - 1];
      await 読み取った内容を出す(ctx.page, "cron の入荷通知キャンセルの再実行", `前に作った依頼（ID ${前.依頼.依頼ID}・${前.作成完了} に準備）の削除日時を ${前.観測.読んだ} に控えたあと、cron が流した回（/var/log/cron に残る分。読むだけ）`, [
        { 見出し: ["回", "開始（CMD）", "終了（CMDEND）"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? ""]) },
      ]);
      note(`手順3: いまの依頼はまだ2回目の cron を迎えていないので、再実行は、前に作った依頼（ID ${前.依頼.依頼ID}）で確かめる。1回目のあと（${前.観測.読んだ}）に控えた削除日時は ${前.観測.削除日時}。`
        + `そのあと cron の記録に残るだけで ${回.length} 回流れている（最後は ${二回目.開始}〜${二回目.終了}）`);
      return;
    }
    二回目 = await cronの回を確かめる(ctx, id, 2, "手順3の2回目の実行");
    if (手順2?.記録から === false) throw new Error("手順2で読んだ直後に2回目の実行が終わっていることになる（読んだ時刻と cron の記録が合わない）");
  });
  await ctx.step(4, async () => {
    if (前) {
      const q = 前.依頼;
      const r = 依頼の行([q.依頼ID])[0];
      手順4 = { 削除日時: r?.削除日時 ?? "", 削除日時ms: r?.削除日時ms ?? null };
      await 読み取った内容を出す(ctx.page, "DB の入荷通知依頼（再実行のあと）", `前に作った依頼（読むだけ）`, [
        { 見出し: ["入荷通知リクエストID", "1回目のあとに控えた削除日時", "再実行のあとの削除日時"], 行: [[q.依頼ID, 前.観測.削除日時, 手順4.削除日時 || "（未設定）"]] },
      ]);
      return;
    }
    const r = (await 依頼を読む(ctx, id, ["004"]))[0]?.r;
    手順4 = { 削除日時: r?.削除日時 ?? "", 削除日時ms: r?.削除日時ms ?? null };
  });
  await ctx.expected(async () => {
    if (前) {
      expect.soft(区間の中か(手順2?.削除日時ms, 一回目!), `いまの依頼の削除日時が、1回目の実行（${一回目!.開始}〜${一回目!.終了}）の日時で設定された`).toBe("区間内");
      expect.soft(前.観測.読んだms < 二回目!.開始ms ? "再実行の前" : "再実行の開始より後", `前の依頼の削除日時は、再実行の開始 ${二回目!.開始} より前に読んだもの`).toBe("再実行の前");
      expect.soft(手順4!.削除日時, `再実行（最後は ${二回目!.開始}〜${二回目!.終了}）の後も、削除日時が1回目のあと（${前.観測.読んだ}）に記録した日時から変わらない`).toBe(前.観測.削除日時);
      return;
    }
    if (手順2) {
      expect.soft(手順2.読んだms < 二回目!.開始ms ? "2回目の前" : `2回目の開始より後（${手順2.読んだ}）`, `手順2の削除日時は、2回目の実行の開始 ${二回目!.開始} より前に読んだもの`).toBe("2回目の前");
      expect.soft(手順4!.削除日時, `2回目の実行後の削除日時が、手順2（${手順2.読んだ}）で記録した日時から変わらない`).toBe(手順2.削除日時);
    }
    expect.soft(区間の中か(手順4!.削除日時ms, 一回目!), `2回目の実行（${二回目!.開始}〜${二回目!.終了}）の後も、削除日時が1回目の実行（${一回目!.開始}〜${一回目!.終了}）で設定された日時のまま`).toBe("区間内");
  });
});
