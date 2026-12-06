/**
 * B02-03 期間別入庫数集計（cron の回を待つ形）。正本: cases/B02-03_test_cases.tsv
 * 実装したのは 005（対象となる在庫変動履歴が無い商品の前回の入庫数が残るか。seeds/b02-0103-cron.ts）と、在庫変動履歴を作る 001・002・003・004・010・015・016・
 * 017・018・019・020・023・024（seeds/b02-03-history-cron.ts）。
 * - 準備の回: シードが商品を作り、前回の入庫数の行（各77）を DB で足して、次の cron の回（毎日 0:00）を記録に残し、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   手順2で DB の専用の集計データ（読むだけ）を見る。
 * - 正本の「期間別入庫数集計バッチを手動実行する」は、cron の回（bin/console eccube:aggregate-stock-up）を待つことに読み替える。
 * 書いていないもの: 013・014・021・022（閉店の店舗が要る。店舗は作らない 2026-11-13）、ほかの番号（実行コンソールの出力・引数・同時実行など）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める } from "../../lib/cron_wait";
import { B0203の在庫履歴, B0203の入庫数の行, B0203の行 } from "../../db/b02_0103_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0203_COMMAND, B0201_03の準備 } from "../../seeds/b02-0103-cron";
import "../../seeds/b02-0103-cron";
import { B0203履歴の準備 } from "../../seeds/b02-03-history-cron";
import "../../seeds/b02-03-history-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
// 列の並び（新しいアプリ DtbStockUpQuantity の列の説明）: 01 当日・02 前日・03 3日間・04 1週間・05 1ヶ月・06 90日間・07 180日間・08 365日間・09 2週間・10 3週間。
// 12/04 の確かめの回まで 2週間・3週間を5・6列目と取り違えていた（001・010 が値のずれで落ちた。ハーネスの誤り）
const 期間 = ["当日", "前日", "3日間", "1週間", "1ヶ月間", "90日間", "180日間", "365日間", "2週間", "3週間"];

type 準備 = { 今回作った: boolean; ファイル: string; 記録: { 作成完了?: string; 作成完了ms: number; 回: { 予定ms: number; 予定: string } } };

async function 起動を確かめる(ctx: CaseCtx, s: 準備, 番号: string): Promise<cronの回> {
  supplement("正本の「期間別入庫数集計バッチを手動実行する」は、バッチサーバーの cron（毎日 0:00。bin/console eccube:aggregate-stock-up）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B02-03-${番号} の商品・在庫変動履歴・前回の入庫数の行を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（期間別入庫数集計）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0203_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron の期間別入庫数集計の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}）`);
  return r;
}

caseTest("IT-B02-03-005", async (ctx) => {
  const S = "S-B02-03-UNCHANGED-005";
  let rows: B0203の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201_03の準備(S), "005"); });
  await ctx.step(2, async () => {
    const s = B0201_03の準備(S).記録;
    const a = s.商品[0];
    rows = B0203の入庫数の行(a.規格ID);
    await 読み取った内容を出す(ctx.page, "DB の専用の集計データ（期間別入庫数）", `商品コード ${a.商品コード}（正本の B0203-006-005。商品規格ID ${a.規格ID}）の行（読むだけ）。準備の回で足した行は行ID ${s.前回の行?.行ID}（${s.前回の行?.更新日時}・各 ${s.前回の行?.値.join("・")}）`, [
      { 見出し: ["行ID", "支店ID", "在庫場所ID", ...期間, "更新日時"], 行: rows.map((r) => [r.行ID, r.支店ID, r.在庫場所ID, ...r.値, r.更新日時]) },
    ]);
    supplement(`正本の店舗「TOKYO-005」は試験支店（1574）、在庫場所「A-03-005」は試験支店の商品在庫の在庫場所（${s.在庫場所ID}）、在庫区分 NM は EC-CUBE 在庫に読み替えた（店舗・在庫場所は作らない）`);
  });
  await ctx.expected(async () => {
    const s = B0201_03の準備(S).記録;
    const row = rows.find((r) => r.支店ID === s.支店ID && r.在庫場所ID === s.在庫場所ID);
    note(`商品コード ${s.商品[0].商品コード}・支店ID ${s.支店ID}・在庫場所ID ${s.在庫場所ID} の行: ${row ? `${期間.map((k, i) => `${k} ${row.値[i]}`).join("・")}（更新日時 ${row.更新日時}）` : "無い"}`);
    expect.soft(row ? 1 : 0, `商品コード B0203-006-005（${s.商品[0].商品コード}）・店舗 TOKYO-005（試験支店）・在庫場所 A-03-005 の集計データの行が残っている`).toBe(1);
    expect.soft(row ? row.値 : [], "対象となる在庫変動履歴がない B0203-006-005 の当日から365日間までの集計値が、実行前の77のまま残る").toEqual([77, 77, 77, 77, 77, 77, 77, 77, 77, 77]);
  });
});

// ---------------------------------------------------------------- 在庫変動履歴を作るケース（seeds/b02-03-history-cron.ts）

/** 当日〜365日間の10個から、正本の8つ（当日・前日・3日間・1週間・1ヶ月間・90日間・180日間・365日間）を取り出す */
/** 当日・前日・3日間・1週間・1ヶ月間・90日間・180日間・365日間（列 01〜08） */
const 八つ = (r: B0203の行 | undefined): number[] => (r ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => r.値[i]) : []);
const 全部 = (n: number): number[] => Array(8).fill(n);

/** 手順2: 作った商品ごとに、DB の専用の集計データ（期間別入庫数）と在庫変動履歴を読んで出す（読むだけ） */
async function 集計を読む(ctx: CaseCtx, シードID: string): Promise<Map<string, B0203の行[]>> {
  const s = B0203履歴の準備(シードID).記録;
  const out = new Map<string, B0203の行[]>();
  const 店名 = (id: string) => (id === s.支店ID ? "試験支店" : id === s.本店ID ? "本店" : id === "0" ? "（支店ID 0）" : id);
  const 場所名 = (id: string) => (id === s.在庫場所.NM ? "EC-CUBE 在庫（NM）" : id === s.在庫場所.SP ? "スマレジ在庫（SP）" : id);
  for (const p of s.商品) {
    const rows = B0203の入庫数の行(p.規格ID);
    out.set(p.呼び名, rows);
    const hs = B0203の在庫履歴(p.規格ID);
    await 読み取った内容を出す(ctx.page, `DB の専用の集計データ（期間別入庫数）: ${p.呼び名}`,
      `商品コード ${p.商品コード}（商品規格ID ${p.規格ID}）の行と在庫変動履歴（読むだけ）。${p.前回の行 ? `準備の回で足した前回の行は行ID ${p.前回の行.行ID}（${p.前回の行.更新日時}・各 ${p.前回の行.値[0]}）` : "準備の回で前回の行は足していない"}`, [
        { 見出し: ["行ID", "支店ID", "店舗", "在庫場所", ...期間, "更新日時"], 行: rows.map((r) => [r.行ID, r.支店ID, 店名(r.支店ID), 場所名(r.在庫場所ID), ...r.値, r.更新日時]) },
        { 見出し: ["在庫履歴ID", "店舗", "在庫場所", "親区分", "前の在庫数", "在庫数", "日時"], 行: hs.map((h) => [h.履歴ID, 店名(h.支店ID), 場所名(h.在庫場所ID), h.親区分, h.前の在庫数, h.在庫数, h.日時]) },
      ]);
  }
  supplement("正本の店舗（TOKYO・OSAKA-002・TOKYO-NNN・B0203-CBNNN-TOKYO）は試験支店（1574）、003 の OSAKA-003 は本店（1）、在庫場所は作った商品在庫の在庫場所、"
    + "在庫区分 NM は EC-CUBE 在庫・SP はスマレジ在庫に読み替えた（店舗・在庫場所は作らない）。在庫変動履歴は DB で足した（シード表「画面で指定できないためDBへ直接設定する」）");
  return out;
}

/** 店舗・在庫場所で集計の行を選ぶ */
function 行(rows: B0203の行[] | undefined, 支店ID: string, 在庫場所ID: string): B0203の行[] {
  return (rows ?? []).filter((r) => r.支店ID === 支店ID && r.在庫場所ID === 在庫場所ID);
}
const 値の文 = (r: B0203の行 | undefined) => (r ? `${期間.map((k, i) => `${k} ${r.値[i]}`).join("・")}（行ID ${r.行ID}・支店ID ${r.支店ID}・在庫場所 ${r.在庫場所ID}・更新日時 ${r.更新日時}）` : "無い");

caseTest("IT-B02-03-001", async (ctx) => {
  const S = "S-B02-03-NEW-PERIODS-001";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "001"); });
  await ctx.step(2, async () => {
    m = await 集計を読む(ctx, S);
    supplement("正本の「商品規格サブテーブル（期間別入庫数が全項目88）」は、新しいアプリの DB に期間別入庫数を持つ表が専用の集計データのほかに無い（列を探した範囲）ので、足さず・確かめない");
  });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("001"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-001-001・店舗 TOKYO（試験支店）・在庫区分 NM の集計データが1件新規登録される").toBe(1);
    expect.soft(八つ(t[0]), "当日=2、前日=3、3日間=9、1週間=14、1ヶ月間=20、90日間=27、180日間=35、365日間=44").toEqual([2, 3, 9, 14, 20, 27, 35, 44]);
  });
});

caseTest("IT-B02-03-002", async (ctx) => {
  const S = "S-B02-03-UPDATE-002";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "002"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const p = s.商品[0];
    const t = 行(m.get("002"), s.支店ID, s.在庫場所.SP);
    note(`商品コード ${p.商品コード}・試験支店・スマレジ在庫の行: ${t.length} 行。${値の文(t[0])}。準備の回で足した前回の行は行ID ${p.前回の行?.行ID}`);
    expect.soft(t.length, "商品コード B0203-002-002・店舗 OSAKA-002（試験支店）・在庫区分 SP の集計データは1件").toBe(1);
    expect.soft(t[0]?.行ID ?? "", `既存の集計データ（準備の回で足した行ID ${p.前回の行?.行ID}）が新規登録されずに更新される`).toBe(p.前回の行?.行ID ?? "（準備の回の行が無い）");
    expect.soft(八つ(t[0]), "当日=4、前日=0、3日間=4、1週間=4、1ヶ月間=4、90日間=4、180日間=4、365日間=4").toEqual([4, 0, 4, 4, 4, 4, 4, 4]);
  });
});

caseTest("IT-B02-03-003", async (ctx) => {
  const S = "S-B02-03-GROUPS-003";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "003"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const A = m.get("003A") ?? [], B = m.get("003B") ?? [];
    const A支店 = 行(A, s.支店ID, s.在庫場所.NM), B支店 = 行(B, s.支店ID, s.在庫場所.NM);
    const Aほか = A.filter((r) => r.支店ID !== s.支店ID && r.在庫場所ID === s.在庫場所.NM);
    note(`B0203-003-003・TOKYO-003（試験支店）: ${値の文(A支店[0])}／B0203-004-003・TOKYO-003（試験支店）: ${値の文(B支店[0])}／B0203-003-003・OSAKA-003（本店）: ${値の文(Aほか[0])}`
      + `。本店の行の支店IDは ${Aほか.map((r) => r.支店ID).join("・") || "（行なし）"}（本店の支店IDの決まりは 015・019 で見る）`);
    expect.soft([A.length, B.length], "集計データは B0203-003-003 が2件（TOKYO-003・OSAKA-003）、B0203-004-003 が1件（TOKYO-003）に分かれている").toEqual([2, 1]);
    expect.soft(A支店.map((r) => r.値[0]), "B0203-003-003・TOKYO-003（試験支店）の当日入庫数は2").toEqual([2]);
    expect.soft(B支店.map((r) => r.値[0]), "B0203-004-003・TOKYO-003（試験支店）の当日入庫数は3").toEqual([3]);
    expect.soft(Aほか.map((r) => r.値[0]), "B0203-003-003・OSAKA-003（本店）の当日入庫数は5").toEqual([5]);
  });
});

caseTest("IT-B02-03-004", async (ctx) => {
  const S = "S-B02-03-CHANGE-TYPES-004";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "004"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("004"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-005-004・店舗 TOKYO-004（試験支店）・在庫区分 NM の集計データは1件").toBe(1);
    expect.soft(t.map((r) => r.値[0]), "親区分「入庫」の増加数2と「買取」の増加数3だけが集計され、移動の5・分割の7を含まない当日入庫数5").toEqual([5]);
  });
});

caseTest("IT-B02-03-010", async (ctx) => {
  const S = "S-B02-03-D366-010";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "010"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("010"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-010-010・店舗 TOKYO-010（試験支店）・在庫区分 NM の集計データは1件").toBe(1);
    expect.soft(八つ(t[0]), "365日間の入庫数が D-365日の増加数3で、D-366日の増加数5は当日から365日間までのどの期間にも含まれない（当日〜180日間は0）").toEqual([0, 0, 0, 0, 0, 0, 0, 3]);
  });
});

caseTest("IT-B02-03-015", async (ctx) => {
  const S = "S-B02-03-MAIN-015";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "015"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const rows = (m.get("015") ?? []).filter((r) => r.在庫場所ID === s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・EC-CUBE 在庫の行: ${rows.length} 行。${rows.map(値の文).join("／") || "無い"}`);
    expect.soft(rows.length, "商品コード B0203-015-001・在庫区分 NM の集計データが1件新規登録される").toBe(1);
    expect.soft(rows.map((r) => r.支店ID), "支店IDが店舗IDの1ではなく0になる").toEqual(["0"]);
    expect.soft(八つ(rows[0]), "当日=7、前日=0、3日間=7、1週間=7、1ヶ月間=7、90日間=7、180日間=7、365日間=7").toEqual([7, 0, 7, 7, 7, 7, 7, 7]);
  });
});

caseTest("IT-B02-03-016", async (ctx) => {
  const S = "S-B02-03-DECONLY-016";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "016"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("016"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-017-016・店舗 TOKYO-016（試験支店）・在庫区分 NM の集計データは1件").toBe(1);
    expect.soft(八つ(t[0]), "在庫が減っただけの履歴しかない商品の当日から365日間までの集計値が、77のままでも負の値でもなく、すべて0").toEqual(全部(0));
  });
});

caseTest("IT-B02-03-017", async (ctx) => {
  const S = "S-B02-03-CBMOVE-017";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "017"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("017"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-CB017-P・店舗 B0203-CB017-TOKYO（試験支店）・在庫区分 NM の集計データが残っている").toBe(1);
    expect.soft(八つ(t[0]), "親区分が移動・分割の履歴は集計に含まれず、当日から365日間までの集計値が実行前の77のまま残る").toEqual(全部(77));
  });
});

caseTest("IT-B02-03-018", async (ctx) => {
  const S = "S-B02-03-CBMOVE-018";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "018"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const rows = m.get("018") ?? [];
    note(`商品コード ${s.商品[0].商品コード} の集計データ: ${rows.length} 行。${rows.map(値の文).join("／") || "無い"}`);
    expect.soft(rows.length, "親区分が移動・分割の履歴は集計に含まれず、商品コード B0203-CB018-P の集計データが新規登録されず0件のまま").toBe(0);
  });
});

caseTest("IT-B02-03-019", async (ctx) => {
  const S = "S-B02-03-CBDECMAIN-019";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "019"); });
  await ctx.step(2, async () => {
    m = await 集計を読む(ctx, S);
    supplement("前回の入庫数の行は、シード表の「集計データの支店IDは0」では足せない（店舗の番号0は無く、集計データは店舗の番号を参照する）ので、本店の店舗の番号（1）で足した");
  });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const rows = (m.get("019") ?? []).filter((r) => r.在庫場所ID === s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・EC-CUBE 在庫の行: ${rows.length} 行。${rows.map(値の文).join("／") || "無い"}`);
    expect.soft(rows.length, "商品コード B0203-CB019-P・本店・在庫区分 NM の集計データは1件").toBe(1);
    expect.soft(rows.map((r) => r.支店ID), "本店（店舗ID 1）の集計データの支店IDは0").toEqual(["0"]);
    expect.soft(八つ(rows[0]), "在庫が減っただけの履歴しかない本店の商品の当日から365日間までの集計値が、77のままでも負の値でもなく、すべて0").toEqual(全部(0));
  });
});

caseTest("IT-B02-03-020", async (ctx) => {
  const S = "S-B02-03-CBSAMENEW-020";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "020"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("020"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-CB020-P・店舗 B0203-CB020-TOKYO（試験支店）・在庫区分 NM の集計データが1件新規登録される").toBe(1);
    expect.soft(八つ(t[0]), "当日、前日、3日間、1週間、1ヶ月間、90日間、180日間、365日間の入庫数がすべて0").toEqual(全部(0));
  });
});

caseTest("IT-B02-03-023", async (ctx) => {
  const S = "S-B02-03-CBOLD-023";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "023"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const t = 行(m.get("023"), s.支店ID, s.在庫場所.NM);
    note(`商品コード ${s.商品[0].商品コード}・試験支店・EC-CUBE 在庫の行: ${t.length} 行。${値の文(t[0])}`);
    expect.soft(t.length, "商品コード B0203-CB023-P・店舗 B0203-CB023-TOKYO（試験支店）・在庫区分 NM の集計データが残っている").toBe(1);
    expect.soft(八つ(t[0]), "実行日の400日前の履歴は取得されず、当日から365日間までの集計値が実行前の77のまま残る").toEqual(全部(77));
  });
});

caseTest("IT-B02-03-024", async (ctx) => {
  const S = "S-B02-03-CBOLD-024";
  let m = new Map<string, B0203の行[]>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0203履歴の準備(S), "024"); });
  await ctx.step(2, async () => { m = await 集計を読む(ctx, S); });
  await ctx.expected(async () => {
    const s = B0203履歴の準備(S).記録;
    const rows = m.get("024") ?? [];
    note(`商品コード ${s.商品[0].商品コード} の集計データ: ${rows.length} 行。${rows.map(値の文).join("／") || "無い"}`);
    expect.soft(rows.length, "実行日の400日前の履歴は取得されず、商品コード B0203-CB024-P・本店の集計データが新規登録されず0件のまま").toBe(0);
  });
});
