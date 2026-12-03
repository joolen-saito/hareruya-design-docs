/**
 * B02-03 期間別入庫数集計のシードのうち、在庫変動履歴を作るもの（cron の回を待つ形）。正本: cases/B02-03_seed_data.tsv の
 * S-B02-03-NEW-PERIODS-001・UPDATE-002・GROUPS-003・CHANGE-TYPES-004・D366-010・MAIN-015・DECONLY-016・CBMOVE-017・CBMOVE-018・CBDECMAIN-019・
 * CBSAMENEW-020・CBOLD-023・CBOLD-024。005（在庫変動履歴の無い商品）は seeds/b02-0103-cron.ts。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:aggregate-stock-up）は、バッチサーバーの cron が毎日 0:00 に流す。E2E からは流さない。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 0:00）を先に決め、その日を「実行日」として、グッズ商品CSV登録で商品を作り（商品コード・
 *   商品名に実行の印）、シード表の在庫変動履歴（日時・親区分・在庫数・店舗・在庫区分）と前回の入庫数の行を DB で足す（E2E の商品の行だけ。db/b02_0103_cron.ts）。
 *   記録 .runs/b0203_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。
 *
 * 読み替え（正本の外の補い）:
 * - 店舗「TOKYO」「OSAKA-002」「TOKYO-NNN」「B0203-CBNNN-TOKYO」は作らず、試験支店（1574）に読み替える。003 の2つ目の店舗「OSAKA-003」は本店（店舗ID 1）に
 *   読み替える（2026-11-13 店舗は作らない。使えるのは試験支店と本店だけ）。ケースごとに商品が違うので、同じ試験支店でも集計の単位は重ならない。
 * - 在庫区分 NM は EC-CUBE 在庫、SP はスマレジ在庫。在庫場所（「A-01-001」「B0203-CBNNN-LOC」など）は作らず、グッズ商品CSV登録が作った商品在庫の在庫場所に読み替える。
 *   在庫場所ID・商品在庫ID・在庫履歴ID・専用集計データID の番号は決め打ちにせず、DB が振る番号を使う。
 * - 在庫変動履歴は、画面の入庫の代わりに DB で足す（シード表「画面で指定できないためDBへ直接設定する」）。親区分は 入庫＝入庫／その他、買取＝買取／店頭買取、
 *   移動＝在庫移動／在庫移動(加算)、分割＝分割／分割(加算)。時刻を書いていないものは 00:00:00、「前日23:59」は 23:59:00。
 * - 本店の前回の入庫数の行（019）は、シード表の「集計データの支店IDは0」の店舗の番号では足せない（店舗の番号0は無く、集計データは店舗の番号を参照する）ので、
 *   本店の店舗の番号（1）で足す。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import {
  B0201の店舗, B0203の区分詳細ID, B0203の在庫場所, B0203の在庫履歴, B0203の在庫履歴を足す, B0203の商品在庫ID, B0203の入庫数の行, B0203の前回の入庫数を足す,
} from "../db/b02_0103_cron";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文, 日をずらす } from "../lib/cron_wait";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { 試験支店ID } from "../pages/admin/test_store";
import { defineSeed } from "./current_seed";
import { createProducts } from "./f03-07";

const 置き場 = 記録の場所("b0203_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;
const 本店ID = "1";

type 店 = "支店" | "本店";
type 区分 = "NM" | "SP";
type 種類 = "入庫" | "買取" | "移動" | "分割";
const 区分の名: Record<種類, [string, string]> = { 入庫: ["入庫", "その他"], 買取: ["買取", "店頭買取"], 移動: ["在庫移動", "在庫移動(加算)"], 分割: ["分割", "分割(加算)"] };
type 履歴の定め = { 店: 店; 区分: 区分; 種類: 種類; 前: number; 後: number; 日: number; 時刻?: string };
type 商品の定め = { 呼び名: string; コード: string; 履歴: 履歴の定め[]; 前回?: { 店: 店; 区分: 区分; 値: number } };
type 定め = { シードID: string; 番号: string; 商品: 商品の定め[]; 店舗の呼び名: Partial<Record<店, string>> };

const 支店NM = (種: 種類, 前: number, 後: number, 日: number, 時刻?: string): 履歴の定め => ({ 店: "支店", 区分: "NM", 種類: 種, 前, 後, 日, 時刻 });
const 本店NM = (種: 種類, 前: number, 後: number, 日: number): 履歴の定め => ({ 店: "本店", 区分: "NM", 種類: 種, 前, 後, 日 });

/** シード表の「状態・属性」（日は実行日からの日数） */
const 定め一覧: 定め[] = [
  {
    シードID: "S-B02-03-NEW-PERIODS-001", 番号: "001", 店舗の呼び名: { 支店: "〔店舗ID-B0203-001〕" },
    商品: [{ 呼び名: "001", コード: "B0203-001-001", 履歴: [
      支店NM("入庫", 0, 9, -365), 支店NM("入庫", 9, 17, -180), 支店NM("入庫", 17, 24, -90), 支店NM("入庫", 24, 30, -28), 支店NM("入庫", 30, 35, -7),
      支店NM("入庫", 35, 39, -3), 支店NM("入庫", 39, 42, -1, "23:59:00"), 支店NM("入庫", 42, 44, 0),
    ] }],
  },
  {
    シードID: "S-B02-03-UPDATE-002", 番号: "002", 店舗の呼び名: { 支店: "〔店舗ID-B0203-002〕" },
    商品: [{ 呼び名: "002", コード: "B0203-002-002", 履歴: [{ 店: "支店", 区分: "SP", 種類: "入庫", 前: 0, 後: 4, 日: 0 }], 前回: { 店: "支店", 区分: "SP", 値: 99 } }],
  },
  {
    シードID: "S-B02-03-GROUPS-003", 番号: "003", 店舗の呼び名: { 支店: "〔店舗ID-B0203-003A〕", 本店: "〔店舗ID-B0203-003B〕" },
    商品: [
      { 呼び名: "003A", コード: "B0203-003-003", 履歴: [支店NM("入庫", 0, 2, 0), 本店NM("入庫", 0, 5, 0)] },
      { 呼び名: "003B", コード: "B0203-004-003", 履歴: [支店NM("入庫", 0, 3, 0)] },
    ],
  },
  {
    シードID: "S-B02-03-CHANGE-TYPES-004", 番号: "004", 店舗の呼び名: { 支店: "〔店舗ID-B0203-004〕" },
    商品: [{ 呼び名: "004", コード: "B0203-005-004", 履歴: [支店NM("入庫", 0, 2, 0), 支店NM("買取", 2, 5, 0), 支店NM("移動", 5, 10, 0), 支店NM("分割", 10, 17, 0)] }],
  },
  {
    シードID: "S-B02-03-D366-010", 番号: "010", 店舗の呼び名: { 支店: "〔店舗ID-B0203-010〕" },
    商品: [{ 呼び名: "010", コード: "B0203-010-010", 履歴: [支店NM("入庫", 0, 5, -366), 支店NM("入庫", 5, 8, -365)] }],
  },
  {
    シードID: "S-B02-03-MAIN-015", 番号: "015", 店舗の呼び名: {},
    商品: [{ 呼び名: "015", コード: "B0203-015-001", 履歴: [本店NM("入庫", 0, 7, 0)] }],
  },
  {
    シードID: "S-B02-03-DECONLY-016", 番号: "016", 店舗の呼び名: { 支店: "〔店舗ID-B0203-016〕" },
    商品: [{ 呼び名: "016", コード: "B0203-017-016", 履歴: [支店NM("入庫", 5, 2, 0)], 前回: { 店: "支店", 区分: "NM", 値: 77 } }],
  },
  {
    シードID: "S-B02-03-CBMOVE-017", 番号: "017", 店舗の呼び名: { 支店: "〔店舗ID-B0203-017〕" },
    商品: [{ 呼び名: "017", コード: "B0203-CB017-P", 履歴: [支店NM("移動", 0, 5, 0), 支店NM("分割", 0, 3, 0)], 前回: { 店: "支店", 区分: "NM", 値: 77 } }],
  },
  {
    シードID: "S-B02-03-CBMOVE-018", 番号: "018", 店舗の呼び名: { 支店: "〔店舗ID-B0203-018〕" },
    商品: [{ 呼び名: "018", コード: "B0203-CB018-P", 履歴: [支店NM("移動", 0, 5, 0), 支店NM("分割", 0, 3, 0)] }],
  },
  {
    シードID: "S-B02-03-CBDECMAIN-019", 番号: "019", 店舗の呼び名: {},
    商品: [{ 呼び名: "019", コード: "B0203-CB019-P", 履歴: [本店NM("入庫", 5, 2, 0)], 前回: { 店: "本店", 区分: "NM", 値: 77 } }],
  },
  {
    シードID: "S-B02-03-CBSAMENEW-020", 番号: "020", 店舗の呼び名: { 支店: "〔店舗ID-B0203-020〕" },
    商品: [{ 呼び名: "020", コード: "B0203-CB020-P", 履歴: [支店NM("入庫", 4, 4, 0)] }],
  },
  {
    シードID: "S-B02-03-CBOLD-023", 番号: "023", 店舗の呼び名: { 支店: "〔店舗ID-B0203-023〕" },
    商品: [{ 呼び名: "023", コード: "B0203-CB023-P", 履歴: [支店NM("入庫", 0, 5, -400)], 前回: { 店: "支店", 区分: "NM", 値: 77 } }],
  },
  {
    シードID: "S-B02-03-CBOLD-024", 番号: "024", 店舗の呼び名: {},
    商品: [{ 呼び名: "024", コード: "B0203-CB024-P", 履歴: [本店NM("入庫", 0, 5, -400)] }],
  },
];

export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type 作った履歴 = { 支店ID: string; 在庫場所ID: string; 種類: 種類; 前: number; 後: number; 日時: string };
export type 作った商品 = {
  呼び名: string; 商品ID: string; 規格ID: string; 商品コード: string; 履歴: 作った履歴[];
  前回の行?: { 行ID: string; 支店ID: string; 在庫場所ID: string; 値: number[]; 更新日時: string };
};
export type B0203履歴の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 回: 予定の回; 支店ID: string; 本店ID: string; 在庫場所: Record<区分, string>; 商品: 作った商品[];
};
export type B0203履歴の状態 = { 今回作った: boolean; 記録: B0203履歴の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0203履歴の状態>();

export function B0203履歴の準備(シードID: string): B0203履歴の状態 {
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

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0203履歴の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0203履歴の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0203履歴の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B02-03 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの商品・履歴は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0203履歴の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0203履歴の記録 = {
    シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 回,
    支店ID: 試験支店ID, 本店ID, 在庫場所: { NM: "1", SP: "2" }, 商品: [],
  };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決め、実行日を ${回.実行日} として在庫変動履歴の日を数えた`);
  const 店ID = (x: 店) => (x === "本店" ? 本店ID : 試験支店ID);
  const 使う店 = new Set<店>(d.商品.flatMap((p) => [...p.履歴.map((h) => h.店), ...(p.前回 ? [p.前回.店] : [])]));
  for (const x of 使う店) {
    const s = B0201の店舗(店ID(x));
    if (!s || !s.開店) throw new Error(`${x}（店舗 ${店ID(x)}）が${s ? "閉店" : "無い"}（閉店でない店舗のはず）`);
  }
  const 作った = await createProducts(browser, `B02-03-${d.番号}`, d.商品.map((p) => ({ name: `B02-03集計商品-${p.呼び名}`, classes: [{ code: p.コード }] })), issue);
  d.商品.forEach((p, i) => r.商品.push({ 呼び名: p.呼び名, 商品ID: 作った[i].productId, 規格ID: 作った[i].classIds[0], 商品コード: rc(p.コード), 履歴: [] }));
  記録を書く(ファイル, r);
  issue(`グッズ商品CSV登録で商品を作った: ${r.商品.map((p) => `${p.呼び名}（商品ID ${p.商品ID}・商品規格ID ${p.規格ID}・商品コード ${p.商品コード}）`).join("／")}`);
  // 在庫場所（在庫区分 NM＝EC-CUBE 在庫・SP＝スマレジ在庫）の番号を、作った商品の商品在庫で確かめる（読むだけ）
  for (const p of r.商品) {
    for (const x of 使う店) {
      const 場所 = B0203の在庫場所(p.規格ID, 店ID(x));
      if (!場所.includes(r.在庫場所.NM) || !場所.includes(r.在庫場所.SP)) throw new Error(`${d.シードID}: 商品規格 ${p.規格ID} の${x}の商品在庫の在庫場所が ${場所.join("・")}（EC-CUBE 在庫 ${r.在庫場所.NM}・スマレジ在庫 ${r.在庫場所.SP} のはず）`);
    }
    if (B0203の在庫履歴(p.規格ID).length !== 0 || B0203の入庫数の行(p.規格ID).length !== 0) throw new Error(`${d.シードID}: 作ったばかりの商品規格 ${p.規格ID} に在庫変動履歴か入庫数の行がもうある`);
  }
  const 区分ID = new Map<種類, string>();
  for (const [i, p] of d.商品.entries()) {
    const a = r.商品[i];
    for (const h of p.履歴) {
      if (!区分ID.has(h.種類)) 区分ID.set(h.種類, B0203の区分詳細ID(...区分の名[h.種類]));
      const 日時 = `${日をずらす(回.実行日, h.日)} ${h.時刻 ?? "00:00:00"}`;
      const 支店ID = 店ID(h.店), 在庫場所ID = r.在庫場所[h.区分];
      B0203の在庫履歴を足す(B0203の商品在庫ID(a.規格ID, 支店ID, 在庫場所ID), RUN_MARK, {
        区分詳細ID: 区分ID.get(h.種類)!, 前の在庫数: h.前, 在庫数: h.後, 日時, 理由: `${d.シードID}試験用（${RUN_MARK}）`,
      });
      a.履歴.push({ 支店ID, 在庫場所ID, 種類: h.種類, 前: h.前, 後: h.後, 日時 });
      記録を書く(ファイル, r);
    }
    issue(`${a.呼び名}（商品規格 ${a.規格ID}）の在庫変動履歴を DB で足した（画面では日時・親区分を指定できない）: ${a.履歴.map((h) => `${h.支店ID === 本店ID ? "本店" : "試験支店"}・${h.在庫場所ID === r.在庫場所.NM ? "EC-CUBE 在庫" : "スマレジ在庫"}・${h.種類}・${h.前}→${h.後}・${h.日時}`).join("／")}`);
    if (p.前回) {
      const 支店ID = 店ID(p.前回.店), 在庫場所ID = r.在庫場所[p.前回.区分];
      B0203の前回の入庫数を足す(a.規格ID, 支店ID, 在庫場所ID, RUN_MARK, p.前回.値);
      const rows = B0203の入庫数の行(a.規格ID);
      if (rows.length !== 1 || rows[0].支店ID !== 支店ID || rows[0].在庫場所ID !== 在庫場所ID || rows[0].値.some((v) => v !== p.前回!.値)) throw new Error(`${d.シードID}: 足した入庫数の行が ${JSON.stringify(rows)}`);
      a.前回の行 = { 行ID: rows[0].行ID, 支店ID, 在庫場所ID, 値: rows[0].値, 更新日時: rows[0].更新日時 };
      記録を書く(ファイル, r);
      issue(`${a.呼び名}（商品規格 ${a.規格ID}）・${p.前回.店 === "本店" ? "本店" : "試験支店"}・${p.前回.区分 === "NM" ? "EC-CUBE 在庫" : "スマレジ在庫"}の前回の入庫数の行（当日〜365日間の10個＝${p.前回.値}）を DB で足した（行ID ${rows[0].行ID}。画面では作れない）`);
    }
  }
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  for (const a of r.商品) {
    const hs = B0203の在庫履歴(a.規格ID);
    if (hs.length !== a.履歴.length) 違い.push(`${a.呼び名} の在庫変動履歴が ${hs.length} 件（${a.履歴.length} 件のはず）`);
    for (const h of a.履歴) {
      const [親] = 区分の名[h.種類];
      if (!hs.some((y) => y.支店ID === h.支店ID && y.在庫場所ID === h.在庫場所ID && y.親区分 === 親 && y.前の在庫数 === h.前 && y.在庫数 === h.後 && y.日時 === h.日時)) {
        違い.push(`${a.呼び名} の履歴（${h.支店ID}・${h.在庫場所ID}・${親}・${h.前}→${h.後}・${h.日時}）が無い（あるのは ${JSON.stringify(hs)}）`);
      }
    }
    const rows = B0203の入庫数の行(a.規格ID);
    if (rows.length !== (a.前回の行 ? 1 : 0)) 違い.push(`${a.呼び名} の入庫数の行が ${rows.length} 行（${a.前回の行 ? 1 : 0} 行のはず）`);
  }
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0203履歴の状態["記録"];
}

function defineB0203HistorySeed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B02-03-ENV"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 20 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録 as B0203履歴の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った商品・在庫変動履歴を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(シードID)!.記録;
    issue("店舗・在庫場所は作らず、試験支店（1574）・本店（1）と、グッズ商品CSV登録が作った商品在庫の在庫場所（EC-CUBE 在庫・スマレジ在庫）に読み替えた（2026-11-13 店舗は作らない）。"
      + "在庫変動履歴は画面の入庫の代わりに DB で足した（シード表「画面で指定できないためDBへ直接設定する」）");
    for (const p of r.商品) {
      const 頭 = d.商品.length > 1 ? p.呼び名 : d.番号;
      notes.set(`〔商品ID-B0203-${頭}〕`, p.商品ID);
      notes.set(`〔商品規格ID-B0203-${頭}〕`, p.規格ID);
    }
    if (d.店舗の呼び名.支店) notes.set(d.店舗の呼び名.支店, r.支店ID);
    if (d.店舗の呼び名.本店) notes.set(d.店舗の呼び名.本店, r.本店ID);
  });
}

// coverage.mjs が define…Seed の第1引数の文字列でシードの作り方を数えるので、1つずつ書く
defineB0203HistorySeed("S-B02-03-NEW-PERIODS-001");
defineB0203HistorySeed("S-B02-03-UPDATE-002");
defineB0203HistorySeed("S-B02-03-GROUPS-003");
defineB0203HistorySeed("S-B02-03-CHANGE-TYPES-004");
defineB0203HistorySeed("S-B02-03-D366-010");
defineB0203HistorySeed("S-B02-03-MAIN-015");
defineB0203HistorySeed("S-B02-03-DECONLY-016");
defineB0203HistorySeed("S-B02-03-CBMOVE-017");
defineB0203HistorySeed("S-B02-03-CBMOVE-018");
defineB0203HistorySeed("S-B02-03-CBDECMAIN-019");
defineB0203HistorySeed("S-B02-03-CBSAMENEW-020");
defineB0203HistorySeed("S-B02-03-CBOLD-023");
defineB0203HistorySeed("S-B02-03-CBOLD-024");
