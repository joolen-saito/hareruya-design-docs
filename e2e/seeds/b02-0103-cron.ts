/**
 * B02-01 期間別販売数集計・B02-03 期間別入庫数集計のシード（cron の回を待つ形）。正本: cases/B02-01_seed_data.tsv の S-B02-01-BATCH-ENV・STALE-005、
 * cases/B02-03_seed_data.tsv の S-B02-03-ENV・UNCHANGED-005。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:aggregate-sales・eccube:aggregate-stock-up）は、バッチサーバーの cron が毎日 0:00 に流す。E2E からは流さない。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 0:00）を先に決め、グッズ商品CSV登録で商品を2つ作り（商品コード・商品名に実行の印）、
 *   1つ目の商品規格に前回の集計値の行（B02-01 は各販売数9・B02-03 は各入庫数77）を DB で足す（E2E の商品の行だけ。db/b02_0103_cron.ts）。
 *   記録 .runs/b0201_cron・.runs/b0203_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。予定の回が流れ終えたことを /var/log/cron（読むだけ）で確かめ、
 *   その回のあとの集計の行を見る。
 *
 * 共有の設定・ほかの方のデータは書き換えない:
 * - 店舗「B02-01集計店-005」「TOKYO-005」は作らず（2026-11-13 店舗は作らない）、試験支店（1574）に読み替える。
 * - 在庫場所「A-03-005」は作らず、試験支店の商品在庫の在庫場所（グッズ商品CSV登録が作る行）に読み替える。
 * - 2つ目の商品（B02-01 の 005B・B02-03 の 005B）は、バッチの集計結果が1件以上あるための別の単位。共有の開発環境には、ほかの方の受注・在庫履歴の
 *   集計結果がいつもある（12/03 時点で販売数の行 3,921・入庫数の行 42,683）ので、005B の受注（実行日前日・数量1）・在庫履歴（実行日 0:00・0→1）は作らない。
 *   商品は作って番号を控える。
 * - 集計の行の番号（販売数集計ID=201145005・専用集計データID=203600501・商品在庫ID・在庫場所ID）は決め打ちにせず、DB が振る番号を使う。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { B0201の前回の販売数を足す, B0201の受注明細の数, B0201の販売数の行, B0201の店舗, B0203の前回の入庫数を足す, B0203の入庫数の行, B0203の在庫場所, B0203の在庫履歴の数 } from "../db/b02_0103_cron";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { 試験支店ID } from "../pages/admin/test_store";
import { defineSeed } from "./current_seed";
import { createProducts } from "./f03-07";

export const B0201_COMMAND = "eccube:aggregate-sales";
export const B0203_COMMAND = "eccube:aggregate-stock-up";
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;

type 定め = {
  機能: "B02-01" | "B02-03"; シードID: string; 番号: string; 置き場: string; 値: number;
  商品: { 呼び名: string; コード: string; 名前: string }[]; 店舗の呼び名: string;
};
const 定め一覧: 定め[] = [
  {
    機能: "B02-01", シードID: "S-B02-01-STALE-005", 番号: "005", 置き場: 記録の場所("b0201_cron"), 値: 9, 店舗の呼び名: "〔支店ID-B0201-005〕",
    商品: [{ 呼び名: "B0201-005A", コード: "B0201-005A", 名前: "B02-01集計商品-005A" }, { 呼び名: "B0201-005B", コード: "B0201-005B", 名前: "B02-01集計商品-005B" }],
  },
  {
    機能: "B02-03", シードID: "S-B02-03-UNCHANGED-005", 番号: "005", 置き場: 記録の場所("b0203_cron"), 値: 77, 店舗の呼び名: "〔店舗ID-B0203-005〕",
    商品: [{ 呼び名: "B0203-005A", コード: "B0203-006-005", 名前: "B02-03集計商品-006-005" }, { 呼び名: "B0203-005B", コード: "B0203-007-005", 名前: "B02-03集計商品-007-005" }],
  },
];

export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type 作った商品 = { 呼び名: string; 商品ID: string; 規格ID: string; 商品コード: string };
export type B0201_03の記録 = {
  機能: string; シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 回: 予定の回; 支店ID: string; 在庫場所ID?: string; 商品: 作った商品[];
  前回の行?: { 行ID: string; 値: number[]; 更新日時: string };
};
export type B0201_03の状態 = { 今回作った: boolean; 記録: B0201_03の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0201_03の状態>();

export function B0201_03の準備(シードID: string): B0201_03の状態 {
  const s = 状態.get(シードID);
  if (!s) throw new Error(`${シードID} のシードをまだ作っていない`);
  return s;
}

/** 毎日 0:00（日本時間）の回のうち、ms から60分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 15 * 3_600_000; // 日本時間の 0:00 は UTC の前日 15:00
  if (c < t) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c), 実行日: 日本時間の文(c).slice(0, 10) };
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0201_03の記録 } | null {
  const all = 記録のファイル一覧(d.置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0201_03の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0201_03の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`${d.機能} ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの商品は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0201_03の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0201_03の記録 = {
    機能: d.機能, シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK,
    作成開始: new Date().toISOString(), 回, 支店ID: 試験支店ID, 商品: [],
  };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決めた`);
  const 店 = B0201の店舗(試験支店ID);
  if (!店 || !店.開店) throw new Error(`試験支店（${試験支店ID}）が${店 ? "開店でない" : "無い"}（閉店でない店舗のはず）`);
  issue(`店舗「${d.機能 === "B02-01" ? "B02-01集計店-005" : "TOKYO-005"}」は作らず、試験支店（店舗ID ${試験支店ID}・店名「${店.店名}」・開店）に読み替えた（2026-11-13 店舗は作らない）`);
  const tag = `${d.機能}-${d.番号}`;
  const 作った = await createProducts(browser, tag, d.商品.map((p) => ({ name: p.名前, classes: [{ code: p.コード }] })), issue);
  d.商品.forEach((p, i) => r.商品.push({ 呼び名: p.呼び名, 商品ID: 作った[i].productId, 規格ID: 作った[i].classIds[0], 商品コード: rc(p.コード) }));
  記録を書く(ファイル, r);
  issue(`グッズ商品CSV登録で商品を作った: ${r.商品.map((p) => `${p.呼び名}（商品ID ${p.商品ID}・商品規格ID ${p.規格ID}・商品コード ${p.商品コード}）`).join("／")}`);
  const a = r.商品[0];
  // 前回の集計値の行を DB で足す（E2E の商品の行だけ）
  if (d.機能 === "B02-01") {
    const n = B0201の受注明細の数(a.規格ID);
    if (n !== 0) throw new Error(`${d.シードID}: 商品規格 ${a.規格ID} の受注明細が ${n} 件（0件のはず）`);
    if (B0201の販売数の行(a.規格ID).length !== 0) throw new Error(`${d.シードID}: 商品規格 ${a.規格ID} の販売数の行が、足す前にもうある`);
    B0201の前回の販売数を足す(a.規格ID, 試験支店ID, RUN_MARK, d.値);
    const rows = B0201の販売数の行(a.規格ID);
    if (rows.length !== 1 || rows[0].支店ID !== 試験支店ID || rows[0].販売場所 !== "ECCUBE" || rows[0].値.some((v) => v !== d.値)) throw new Error(`${d.シードID}: 足した販売数の行が ${JSON.stringify(rows)}`);
    r.前回の行 = { 行ID: rows[0].行ID, 値: rows[0].値, 更新日時: rows[0].更新日時 };
    issue(`商品規格 ${a.規格ID}（${a.呼び名}）・試験支店・ECCUBE 計上の期間別販売数の行（当日〜365日間の8つ＝${d.値}）を DB で足した（行ID ${rows[0].行ID}。画面では作れない）。受注明細は0件`);
  } else {
    const n = B0203の在庫履歴の数(a.規格ID);
    if (n !== 0) throw new Error(`${d.シードID}: 商品規格 ${a.規格ID} の在庫履歴が ${n} 件（0件のはず）`);
    const 場所 = B0203の在庫場所(a.規格ID, 試験支店ID);
    if (場所.length < 1) throw new Error(`${d.シードID}: 商品規格 ${a.規格ID} の試験支店の商品在庫が無い`);
    r.在庫場所ID = 場所[0];
    if (B0203の入庫数の行(a.規格ID).length !== 0) throw new Error(`${d.シードID}: 商品規格 ${a.規格ID} の入庫数の行が、足す前にもうある`);
    B0203の前回の入庫数を足す(a.規格ID, 試験支店ID, r.在庫場所ID, RUN_MARK, d.値);
    const rows = B0203の入庫数の行(a.規格ID);
    if (rows.length !== 1 || rows[0].支店ID !== 試験支店ID || rows[0].在庫場所ID !== r.在庫場所ID || rows[0].値.some((v) => v !== d.値)) throw new Error(`${d.シードID}: 足した入庫数の行が ${JSON.stringify(rows)}`);
    r.前回の行 = { 行ID: rows[0].行ID, 値: rows[0].値, 更新日時: rows[0].更新日時 };
    issue(`商品規格 ${a.規格ID}（${a.呼び名}）・試験支店・在庫場所 ${r.在庫場所ID}（A-03-005 の読み替え。グッズ商品CSV登録が作った商品在庫の在庫場所）の期間別入庫数の行（当日〜365日間の10個＝${d.値}）を DB で足した（行ID ${rows[0].行ID}。画面では作れない）。在庫履歴は0件`);
  }
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0201_03の状態["記録"];
}

function defineB0201_03Seed(シードID: string, needs: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`${シードID} の定めが無い`);
  defineSeed(シードID, { needs: [needs] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 20 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録 as B0201_03の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った商品と前回の行を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(d.置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(シードID)!.記録;
    issue(`2つ目の商品（${d.商品[1].呼び名}）は、バッチの集計結果が1件以上あるための別の単位。共有の開発環境には、ほかの方の${d.機能 === "B02-01" ? "受注" : "在庫履歴"}の集計結果がいつもあるので、`
      + `${d.機能 === "B02-01" ? "実行日前日の受注（数量1）" : "実行日 0:00 の在庫履歴（入庫 0→1）"}は作らなかった（商品は作って番号を控えた）`);
    const p = (n: number) => r.商品[n];
    const 頭 = d.機能 === "B02-01" ? "B0201" : "B0203";
    notes.set(`〔商品ID-${頭}-005A〕`, p(0).商品ID);
    notes.set(`〔商品規格ID-${頭}-005A〕`, p(0).規格ID);
    notes.set(`〔商品ID-${頭}-005B〕`, p(1).商品ID);
    notes.set(`〔商品規格ID-${頭}-005B〕`, p(1).規格ID);
    notes.set(d.店舗の呼び名, r.支店ID);
  });
}

function 前提を確かめる(シードID: string, コマンド: string, 名前: string): void {
  const 予定 = cronの予定(コマンド);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab に${名前}（${コマンド}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  reportSeedIssue(シードID, `≪共有の設定≫ バッチ設定・実行コンソール設定・業務タイムゾーンは書き換えない。バッチは手で起動せず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）。`
    + "正本の「試験DBの専用の参照先」「実行中の件数0」は、共有の開発環境の DB と cron の回に読み替えた");
}
defineSeed("S-B02-01-BATCH-ENV", async ({ seed }) => { 前提を確かめる(seed.シードID, B0201_COMMAND, "期間別販売数集計"); });
defineSeed("S-B02-03-ENV", async ({ seed }) => { 前提を確かめる(seed.シードID, B0203_COMMAND, "期間別入庫数集計"); });

defineB0201_03Seed("S-B02-01-STALE-005", "S-B02-01-BATCH-ENV");
defineB0201_03Seed("S-B02-03-UNCHANGED-005", "S-B02-03-ENV");
