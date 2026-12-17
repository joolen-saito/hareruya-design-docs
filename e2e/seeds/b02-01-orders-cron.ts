/**
 * B02-01 期間別販売数集計のシードのうち、受注を作るもの（cron の回を待つ形）。正本: cases/B02-01_seed_data.tsv の
 * S-B02-01-PERIOD-001・STATUS-002・MAIN-STORE・STORES-003・TODAY-008・PENDING-016・CBECOUT-021・CBECOUT-022・CBCANCEL-030・CBCANCEL-031。
 * 005（受注の無い商品）は seeds/b02-0103-cron.ts。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:aggregate-sales）は、バッチサーバーの cron が毎日 0:00 に流す。E2E からは流さない。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 0:00）を先に決め、その日を「実行日」として、グッズ商品CSV登録で商品を作り（商品コード・
 *   商品名に実行の印）、シード表の受注（注文日・ステータス・数量・配送先店舗）と前回の販売数の行を DB で足す（E2E の商品の行だけ。db/b02_0103_cron.ts）。
 *   記録 .runs/b0201_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。
 *
 * 読み替え（正本の外の補い）:
 * - 受注は、フロントの支店サイトでの注文の代わりに、印つきの商品の受注・配送・商品明細を DB で足す（E2E の商品は在庫0で作られ、001 は数量32,768 まで要る。
 *   seeds/b05-06 と同じ形）。注文日・ステータス・数量・配送先店舗はシード表の値。配送方法・会員は付けない。注文時の販売数の加算は起きないので、
 *   シード表の「注文時に加算されて出来た行を削除して0件にする」は要らない（何も消さない）。
 * - 支店「B02-01集計店-NNN」「B02-01支店A」「B0201-CB0NN-集計店」は作らず、試験支店（1574）に読み替える（2026-11-13 店舗は作らない）。ケースごとに商品が違うので、
 *   同じ試験支店でも集計の単位（商品規格・店舗）は重ならない。本店は店舗ID 1。
 * - ステータス「決済処理中」は、新しいアプリのマスタの名前「決済処理中」の番号を使う（バッチが除く「購入処理中」とは別の番号。判定のときに設計書と合わせて見る）。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { B0201の前回の販売数を足す, B0201の受注, B0201の受注を足す, B0201の販売数の行, B0201の店舗, B0201の状態ID } from "../db/b02_0103_cron";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文, 日をずらす } from "../lib/cron_wait";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { 試験支店ID } from "../pages/admin/test_store";
import { defineSeed } from "./current_seed";
import { createProducts } from "./f03-07";

const 置き場 = 記録の場所("b0201_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;
const 本店ID = "1";

type 受注の定め = { 呼び名: string; 店舗: "支店" | "本店"; 状態: "対応中" | "キャンセル" | "決済処理中"; 数量: number; 日: number; 時刻?: string };
type 定め = { シードID: string; 番号: string; 前回: number | null; 受注: 受注の定め[]; 受注を控える: boolean };
const 対応中 = (呼び名: string, 数量: number, 日: number, 時刻?: string, 店舗: "支店" | "本店" = "支店"): 受注の定め => ({ 呼び名, 店舗, 状態: "対応中", 数量, 日, 時刻 });

/** シード表の「状態・属性」の受注（日は実行日からの日数。時刻を書いていないものは 12:00） */
const 定め一覧: 定め[] = [
  {
    シードID: "S-B02-01-PERIOD-001", 番号: "001", 前回: null, 受注を控える: false,
    受注: [
      対応中("001-01", 1, 0, "12:00:00"), 対応中("001-02", 2, -1, "00:00:00"), 対応中("001-03", 4, -1, "23:59:59"), 対応中("001-04", 8, -2), 対応中("001-05", 16, -3),
      対応中("001-06", 32, -4), 対応中("001-07", 64, -7), 対応中("001-08", 128, -8), 対応中("001-09", 256, -28), 対応中("001-10", 512, -29), 対応中("001-11", 1024, -90),
      対応中("001-12", 2048, -91), 対応中("001-13", 4096, -180), 対応中("001-14", 8192, -181), 対応中("001-15", 16384, -365), 対応中("001-16", 32768, -366),
    ],
  },
  { シードID: "S-B02-01-STATUS-002", 番号: "002", 前回: null, 受注を控える: false, 受注: [対応中("002-01", 5, -1), { 呼び名: "002-02", 店舗: "支店", 状態: "キャンセル", 数量: 7, 日: -1 }] },
  { シードID: "S-B02-01-STORES-003", 番号: "003", 前回: null, 受注を控える: false, 受注: [対応中("003-01", 2, -1, undefined, "本店"), 対応中("003-02", 3, -1)] },
  { シードID: "S-B02-01-TODAY-008", 番号: "008", 前回: 9, 受注を控える: false, 受注: [対応中("008-01", 2, -1)] },
  { シードID: "S-B02-01-PENDING-016", 番号: "016", 前回: null, 受注を控える: true, 受注: [対応中("016A", 5, -1), { 呼び名: "016B", 店舗: "支店", 状態: "決済処理中", 数量: 7, 日: -1 }] },
  { シードID: "S-B02-01-CBECOUT-021", 番号: "021", 前回: 9, 受注を控える: false, 受注: [対応中("021-01", 3, -400)] },
  { シードID: "S-B02-01-CBECOUT-022", 番号: "022", 前回: null, 受注を控える: false, 受注: [対応中("022-01", 3, -400)] },
  { シードID: "S-B02-01-CBCANCEL-030", 番号: "030", 前回: 9, 受注を控える: true, 受注: [{ 呼び名: "030A", 店舗: "支店", 状態: "キャンセル", 数量: 7, 日: -1 }, { 呼び名: "030B", 店舗: "支店", 状態: "決済処理中", 数量: 5, 日: -1 }] },
  { シードID: "S-B02-01-CBCANCEL-031", 番号: "031", 前回: null, 受注を控える: true, 受注: [{ 呼び名: "031A", 店舗: "支店", 状態: "キャンセル", 数量: 7, 日: -1 }, { 呼び名: "031B", 店舗: "支店", 状態: "決済処理中", 数量: 5, 日: -1 }] },
];

export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type 作った受注 = { 呼び名: string; 受注ID: string; 明細ID: string; 支店ID: string; 状態: string; 数量: number; 注文日時: string };
export type B0201受注の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 回: 予定の回; 支店ID: string;
  商品: { 商品ID: string; 規格ID: string; 商品コード: string } | null; 受注: 作った受注[];
  前回の行?: { 行ID: string; 値: number[]; 更新日時: string };
};
export type B0201受注の状態 = { 今回作った: boolean; 記録: B0201受注の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0201受注の状態>();

export function B0201受注の準備(シードID: string): B0201受注の状態 {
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

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0201受注の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0201受注の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0201受注の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B02-01 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの商品・受注は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0201受注の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0201受注の記録 = {
    シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 回, 支店ID: 試験支店ID, 商品: null, 受注: [],
  };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決め、実行日を ${回.実行日} として注文日を数えた`);
  for (const id of [試験支店ID, ...(d.受注.some((o) => o.店舗 === "本店") ? [本店ID] : [])]) {
    const 店 = B0201の店舗(id);
    if (!店 || !店.開店) throw new Error(`店舗 ${id} が${店 ? "閉店" : "無い"}（閉店でない店舗のはず）`);
  }
  const 作った = await createProducts(browser, `B02-01-${d.番号}`, [{ name: `B02-01集計商品-${d.番号}`, classes: [{ code: `B0201-${d.番号}` }] }], issue);
  r.商品 = { 商品ID: 作った[0].productId, 規格ID: 作った[0].classIds[0], 商品コード: rc(`B0201-${d.番号}`) };
  記録を書く(ファイル, r);
  issue(`グッズ商品CSV登録で商品を作った（商品ID ${r.商品.商品ID}・商品規格ID ${r.商品.規格ID}・商品コード ${r.商品.商品コード}）`);
  const 規格ID = r.商品.規格ID;
  if (B0201の受注(規格ID).length !== 0 || B0201の販売数の行(規格ID).length !== 0) throw new Error(`${d.シードID}: 作ったばかりの商品規格 ${規格ID} に受注か販売数の行がもうある`);
  for (const o of d.受注) {
    const 注文日時 = `${日をずらす(回.実行日, o.日)} ${o.時刻 ?? "12:00:00"}`;
    const 支店ID = o.店舗 === "本店" ? 本店ID : 試験支店ID;
    const x = B0201の受注を足す(規格ID, RUN_MARK, { 呼び名: rc(`B0201-${o.呼び名}`), 支店ID, 状態ID: B0201の状態ID(o.状態), 数量: o.数量, 注文日時 });
    r.受注.push({ 呼び名: o.呼び名, 受注ID: x.受注ID, 明細ID: x.明細ID, 支店ID, 状態: o.状態, 数量: o.数量, 注文日時 });
    記録を書く(ファイル, r);
  }
  issue(`受注を DB で足した（フロントの注文の代わり。配送先店舗・ステータス・数量・注文日はシード表の値）: ${r.受注.map((o) => `${o.呼び名} 受注ID ${o.受注ID}・${o.支店ID === 本店ID ? "本店" : "試験支店"}・${o.状態}・数量 ${o.数量}・${o.注文日時}`).join("／")}`);
  if (d.前回 !== null) {
    B0201の前回の販売数を足す(規格ID, 試験支店ID, RUN_MARK, d.前回);
    const rows = B0201の販売数の行(規格ID);
    if (rows.length !== 1 || rows[0].値.some((v) => v !== d.前回)) throw new Error(`${d.シードID}: 足した販売数の行が ${JSON.stringify(rows)}`);
    r.前回の行 = { 行ID: rows[0].行ID, 値: rows[0].値, 更新日時: rows[0].更新日時 };
    issue(`商品規格 ${規格ID}・試験支店・ECCUBE 計上の前回の販売数の行（当日〜365日間の8つ＝${d.前回}）を DB で足した（行ID ${rows[0].行ID}。画面では作れない）`);
  }
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  const hs = B0201の受注(規格ID);
  if (hs.length !== d.受注.length) 違い.push(`受注明細が ${hs.length} 件（${d.受注.length} 件のはず）`);
  for (const o of r.受注) {
    const h = hs.find((y) => y.受注ID === o.受注ID);
    if (!h || h.状態 !== o.状態 || h.数量 !== o.数量 || h.注文日時 !== o.注文日時 || h.配送先店舗 !== o.支店ID || h.削除) {
      違い.push(`受注 ${o.受注ID}（${o.呼び名}）が ${h ? `${h.状態}・${h.数量}・${h.注文日時}・配送先 ${h.配送先店舗}${h.削除 ? "・削除" : ""}` : "無い"}（${o.状態}・${o.数量}・${o.注文日時}・配送先 ${o.支店ID} のはず）`);
    }
  }
  const rows = B0201の販売数の行(規格ID);
  if (rows.length !== (d.前回 === null ? 0 : 1)) 違い.push(`販売数の行が ${rows.length} 行（${d.前回 === null ? 0 : 1} 行のはず）`);
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0201受注の状態["記録"];
}

function defineB0201OrderSeed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B02-01-BATCH-ENV"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 20 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録 as B0201受注の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った商品・受注を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(シードID)!.記録;
    issue(`支店（シード表の「B02-01集計店」など）は作らず、試験支店（店舗ID ${r.支店ID}）に読み替えた（2026-11-13 店舗は作らない）。受注はフロントの注文の代わりに DB で足した（E2E の商品は在庫0。001 は数量32,768 まで要る）`);
    notes.set(`〔商品ID-B0201-${d.番号}〕`, r.商品!.商品ID);
    notes.set(`〔商品規格ID-B0201-${d.番号}〕`, r.商品!.規格ID);
    notes.set(`〔支店ID-B0201-${d.番号}〕`, r.支店ID);
    if (d.受注を控える) {
      for (const o of r.受注) {
        notes.set(`〔受注ID-B0201-${o.呼び名}〕`, o.受注ID);
        notes.set(`〔受注明細ID-B0201-${o.呼び名}〕`, o.明細ID);
      }
    }
  });
}

defineSeed("S-B02-01-MAIN-STORE", async ({ seed }) => {
  const 店 = B0201の店舗(本店ID);
  if (!店 || !店.開店) throw new Error(`本店（店舗ID ${本店ID}）が${店 ? "閉店" : "無い"}`);
  reportSeedIssue(seed.シードID, `本店は店舗ID ${本店ID}（「${店.店名}」・開店）。店舗は書き換えない`);
});

defineB0201OrderSeed("S-B02-01-PERIOD-001");
defineB0201OrderSeed("S-B02-01-STATUS-002");
defineB0201OrderSeed("S-B02-01-STORES-003");
defineB0201OrderSeed("S-B02-01-TODAY-008");
defineB0201OrderSeed("S-B02-01-PENDING-016");
defineB0201OrderSeed("S-B02-01-CBECOUT-021");
defineB0201OrderSeed("S-B02-01-CBECOUT-022");
defineB0201OrderSeed("S-B02-01-CBCANCEL-030");
defineB0201OrderSeed("S-B02-01-CBCANCEL-031");
