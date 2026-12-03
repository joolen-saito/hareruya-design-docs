/**
 * B08-02 ポイント失効のシード（cron の回を待つ形）。正本: cases/B08-02_seed_data.tsv の
 * S-B08-02-CONFIG・RUN・L-ENV・L-API・L-ADM と、会員のシード（NO-SMAREGI-006・L-MEM-014〜016・CBBALANCE-021）。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:customer:lost-points）は、バッチサーバーの cron が毎日 0:00 に流す（12/01〜12/03 の回は10秒ほど）。E2E からは流さない。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 0:00）を先に決め、その日を「実行日」として会員を作る。
 *   フロント本店の会員登録で登録して本会員にし、管理画面のポイント履歴追加（キャンペーン、特別対応）でポイント発行日に「実行日の○日前」の日付を入れて保存する。
 *   画面で指定できない発行日時の時刻（12:00）と、006 のスマレジ会員IDの未登録だけを DB で直す（E2E の会員の行だけ。db/b08_02_cron.ts）。
 *   記録 .runs/b0802_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しいもの）を使い回す。予定の回が流れ終えたことを /var/log/cron（読むだけ）で確かめてから、残高・履歴を見る。
 *
 * 共有の設定・ほかの方のデータは書き換えない:
 * - ≪共有の設定≫ポイント有効期間・業務タイムゾーン・バッチ設定（CONFIG・RUN・L-ENV）は書き換えず、今の設定のまま（バッチサーバーの cron の行を読むだけ）。
 * - 正本の「スマレジAPI試験サーバー」は用意しない。本会員登録のときにスマレジ試験環境が振ったスマレジ会員IDをそのまま使い（正本の SM-B0802L-… は書かない）、
 *   ポイント履歴追加とバッチの失効がスマレジ試験環境へ送られる（依頼者 2026-11-10「スマレジ試験環境も可」）。
 * - 正本の「ほかの B08-02 試験会員とポイント履歴を DB から消す」は行わない。会員のメールアドレスに実行の印を付けて毎回新しく作り、自分の会員だけを見る。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { B0802のスマレジ会員IDを空にする, B0802のポイント履歴, B0802の会員, B0802の発行日時を書く } from "../db/b08_02_cron";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文, 日をずらす } from "../lib/cron_wait";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { ポイント履歴を追加する } from "../pages/admin/b05_06_point";
import { PointPage } from "../pages/admin/m08_05_07";
import { フロントで会員登録する } from "../pages/front/m08_member";
import { defineSeed } from "./current_seed";

export const B0802_COMMAND = "eccube:customer:lost-points";
export const B0802_失効の備考 = "有効期限切れによる失効";
const 置き場 = 記録の場所("b0802_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;

type 履歴の定め = { 呼び名: string; 日前: number; 量: number };
type 定め = { シードID: string; 番号: string; メール頭: string; パスワード: string; スマレジ: boolean; 残高: number; 履歴: 履歴の定め[] };

/** シード表の「状態・属性」の会員（ポイント履歴は足す順。時刻はどれも 12:00） */
const 定め一覧: 定め[] = [
  { シードID: "S-B08-02-NO-SMAREGI-006", 番号: "006", メール頭: "b0802-006", パスワード: "Passw0rd!b0802006", スマレジ: false, 残高: 100, 履歴: [{ 呼び名: "006A", 日前: 184, 量: 100 }] },
  { シードID: "S-B08-02-L-MEM-014", 番号: "014", メール頭: "b0802l-001", パスワード: "Passw0rd!b0802014", スマレジ: true, 残高: 450, 履歴: [{ 呼び名: "014A", 日前: 100, 量: 300 }, { 呼び名: "014B", 日前: 184, 量: 200 }, { 呼び名: "014C", 日前: 50, 量: -50 }] },
  { シードID: "S-B08-02-L-MEM-015", 番号: "015", メール頭: "b0802l-002", パスワード: "Passw0rd!b0802015", スマレジ: true, 残高: 450, 履歴: [{ 呼び名: "015A", 日前: 100, 量: 300 }, { 呼び名: "015B", 日前: 184, 量: 200 }, { 呼び名: "015C", 日前: 50, 量: -50 }] },
  // 016 はケースの手順でこのパスワードでログインする（シード表の値）
  { シードID: "S-B08-02-L-MEM-016", 番号: "016", メール頭: "b0802l-003", パスワード: "PwB0802L003!", スマレジ: true, 残高: 450, 履歴: [{ 呼び名: "016A", 日前: 100, 量: 300 }, { 呼び名: "016B", 日前: 184, 量: 200 }, { 呼び名: "016C", 日前: 50, 量: -50 }] },
  { シードID: "S-B08-02-CBBALANCE-021", 番号: "021", メール頭: "cbb0802-021", パスワード: "Passw0rd!b0802021", スマレジ: true, 残高: 300, 履歴: [{ 呼び名: "021A", 日前: 100, 量: 300 }, { 呼び名: "021B", 日前: 184, 量: 200 }, { 呼び名: "021C", 日前: 50, 量: -200 }] },
];

export type 作った履歴 = { 呼び名: string; 履歴ID: string; 量: number; 発行日時: string };
export type 作った会員 = { 会員ID: string; 選手ID: string; メール: string; パスワード: string; スマレジ: "スマレジが振った値" | "DBで空にした"; 残高: number; 履歴: 作った履歴[] };
export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type B0802の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 会員?: 作った会員; 回: 予定の回;
};
export type B0802の状態 = { 今回作った: boolean; 記録: B0802の記録 & { 作成完了ms: number; 会員: 作った会員 }; ファイル: string };
const 状態 = new Map<string, B0802の状態>();

export function B0802の準備(番号: string): B0802の状態 {
  const s = 状態.get(番号);
  if (!s) throw new Error(`B08-02 ${番号} のシードをまだ作っていない`);
  return s;
}

/** 毎日 0:00（日本時間）の回のうち、ms から60分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 15 * 3_600_000; // 日本時間の 0:00 は UTC の前日 15:00
  if (c < t) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c), 実行日: 日本時間の文(c).slice(0, 10) };
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0802の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0802の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0802の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B08-02 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

const 発行日 = (実行日: string, n: number) => 日をずらす(実行日, -n);

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0802の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0802の記録 = { シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 回 };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決め、実行日を ${回.実行日} として、ポイント発行日を数えた`);
  const mail = `${rc(d.メール頭)}@example.test`;
  await フロントで会員登録する(browser, { 姓: "B0802", 名: d.番号, セイ: "シケン", メイ: "カイイン", メール: mail, パスワード: d.パスワード, 国: "Japan", 都道府県: "東京都" });
  const x: 作った会員 = { 会員ID: "", 選手ID: "", メール: mail, パスワード: d.パスワード, スマレジ: "スマレジが振った値", 残高: 0, 履歴: [] };
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`会員 ${mail} を登録したが、会員一覧で ${st ?? "見つからない"}（本会員のはず）`);
    x.会員ID = await customerIdByEmail(page, mail);
    r.会員 = x;
    記録を書く(ファイル, r);
    issue(`会員 ${mail} をフロント本店の会員登録で登録し、本登録のメールの URL を開いて本会員にした（会員ID ${x.会員ID}）`);
    for (const h of d.履歴) {
      const 前 = new Set(B0802のポイント履歴(x.会員ID).map((y) => y.履歴ID));
      const a = await ポイント履歴を追加する(page, x.会員ID, { 注文番号: "", 増減量: h.量, 備考: "キャンペーン", 発行日: 発行日(回.実行日, h.日前) });
      const 新 = B0802のポイント履歴(x.会員ID).filter((y) => !前.has(y.履歴ID));
      if (新.length !== 1 || 新[0].増減 !== h.量) throw new Error(`会員ID ${x.会員ID}: ポイント履歴追加で ${h.量} を保存したが、増えた履歴が ${新.map((y) => `${y.履歴ID}(${y.増減})`).join("・") || "無い"}`);
      x.履歴.push({ 呼び名: h.呼び名, 履歴ID: 新[0].履歴ID, 量: h.量, 発行日時: "" });
      記録を書く(ファイル, r);
      issue(`ポイント履歴追加（キャンペーン、特別対応）で増減量 ${h.量}・発行日 ${発行日(回.実行日, h.日前)}（実行日の${h.日前}日前）・備考「${a.選んだ備考}」を保存した（ポイント履歴ID ${新[0].履歴ID}）`);
    }
    const p = new PointPage(page);
    await p.開く(x.会員ID, "history");
    const 画面の残高 = await p.ポイント残高();
    issue(`ポイント履歴確認画面のポイント残高: ${画面の残高 ?? "読めない"}（シード表 ${d.残高}）`);
    if (画面の残高 !== d.残高) throw new Error(`会員ID ${x.会員ID} のポイント履歴確認画面のポイント残高が ${画面の残高 ?? "読めない"}（${d.残高} のはず）`);
  });
  // 画面での操作をすべて終えたあとに、画面で指定できない値を DB で直す（E2E の会員の行だけ）
  d.履歴.forEach((h, i) => B0802の発行日時を書く(x.会員ID, RUN_MARK, x.履歴[i].履歴ID, `${発行日(回.実行日, h.日前)} 12:00:00+09`));
  if (!d.スマレジ) { B0802のスマレジ会員IDを空にする(x.会員ID, RUN_MARK); x.スマレジ = "DBで空にした"; }
  issue(`ポイント発行日時の時刻を DB で 12:00 にした（画面は日付だけ）。スマレジ会員IDは ${x.スマレジ}`);
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  const c = B0802の会員(x.会員ID);
  if (!c) throw new Error(`会員ID ${x.会員ID} が DB に無い`);
  x.選手ID = c.選手ID; x.残高 = c.残高;
  if (!c.選手ID) 違い.push("選手の行が無い");
  if (c.残高 !== d.残高) 違い.push(`ポイント残高が ${c.残高}（${d.残高} のはず）`);
  if (Boolean(c.スマレジ会員ID) !== d.スマレジ) 違い.push(`スマレジ会員IDが${c.スマレジ会員ID ? "あり" : "未登録"}（${d.スマレジ ? "あり" : "未登録"}のはず）`);
  if (c.会員ステータス !== "本会員") 違い.push(`会員ステータスが「${c.会員ステータス}」`);
  if (c.顧客グループ !== "通常会員") 違い.push(`顧客グループが「${c.顧客グループ || "なし"}」（通常会員のはず）`);
  const hs = B0802のポイント履歴(x.会員ID);
  if (hs.length !== d.履歴.length) 違い.push(`ポイント履歴が ${hs.length} 件（${d.履歴.length} 件のはず）`);
  if (hs.some((h) => h.備考 === B0802_失効の備考)) 違い.push(`備考「${B0802_失効の備考}」の履歴がある`);
  d.履歴.forEach((h, i) => {
    const y = hs.find((z) => z.履歴ID === x.履歴[i].履歴ID);
    const t = `${発行日(回.実行日, h.日前)} 12:00:00`;
    if (!y || y.増減 !== h.量 || y.発行日時 !== t) 違い.push(`ポイント履歴 ${x.履歴[i].履歴ID} が ${y ? `${y.増減}・${y.発行日時}` : "無い"}（${h.量}・${t} のはず）`);
    else x.履歴[i].発行日時 = y.発行日時;
  });
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0802の状態["記録"];
}

/** シード表の状態・属性に出てくる呼び名（会員ID・プレイヤーデータID・ポイント履歴ID）を控える */
function 控える(d: 定め, r: B0802の状態["記録"], notes: Notes): void {
  notes.set(`〔会員ID-B0802-${d.番号}〕`, r.会員.会員ID);
  notes.set(`〔プレイヤーデータID-B0802-${d.番号}〕`, r.会員.選手ID);
  d.履歴.forEach((h, i) => notes.set(`〔ポイント履歴ID-B0802-${h.呼び名}〕`, r.会員.履歴[i].履歴ID));
}

function defineB0802Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B08-02 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 30 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(d.番号, { 今回作った: false, 記録: 前.記録 as B0802の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った会員を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(d.番号, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 会員を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(d.番号)!.記録;
    issue(`会員 ${r.会員.メール}（会員ID ${r.会員.会員ID}・残高 ${r.会員.残高}・スマレジ会員ID ${r.会員.スマレジ}・履歴 ${r.会員.履歴.map((h) => `${h.量}@${h.発行日時}`).join("／")}）。メールアドレスは正本の値に実行の印（${r.実行の印}）を付けた`);
    控える(d, r, notes);
  });
}

function 前提(シードID: string, 何を: string): void {
  const 予定 = cronの予定(B0802_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab にポイント失効（${B0802_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  reportSeedIssue(シードID, `≪共有の設定≫${何を}は書き換えず、今の設定のまま。バッチは手で起動せず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）。`
    + "ほかの方の会員も同じ回で失効の処理を受ける。E2E の会員の残高・履歴だけを見る");
}

defineSeed("S-B08-02-CONFIG", async ({ seed }) => { 前提(seed.シードID, "ポイント有効期間（アプリの設定値 183日）・業務タイムゾーン・ポイント属性"); });
defineSeed("S-B08-02-RUN", async ({ seed }) => { 前提(seed.シードID, "バッチ設定・実行コンソール設定・手動起動の権限"); });
defineSeed("S-B08-02-L-ENV", async ({ seed }) => { 前提(seed.シードID, "ポイント有効期間・業務タイムゾーン・ポイント属性・バッチ設定"); });
defineSeed("S-B08-02-L-API", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "正本の「スマレジAPI試験サーバーを正常応答に設定する」は行わない。本会員登録のときにスマレジ試験環境が振ったスマレジ会員IDをそのまま使い、"
    + "ポイントの増減はスマレジ試験環境へ送られる（依頼者 2026-11-10「スマレジ試験環境も可」）");
});
defineSeed("S-B08-02-L-ADM", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "正本の管理者 b0802ladmin は作らず、E2E の管理者（システム管理者。会員管理を操作できる）で管理画面にログインする（ポイント履歴確認画面を見るだけ）");
});

defineB0802Seed("S-B08-02-NO-SMAREGI-006");
defineB0802Seed("S-B08-02-L-MEM-014");
defineB0802Seed("S-B08-02-L-MEM-015");
defineB0802Seed("S-B08-02-L-MEM-016");
defineB0802Seed("S-B08-02-CBBALANCE-021");
