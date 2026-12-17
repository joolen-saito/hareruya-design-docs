/**
 * B08-05 ポイント差分発生通知（ポイント差分の自動調整）のシード（cron の回を待つ形）。正本: cases/B08-05_seed_data.tsv の
 * S-B08-05-DB・MAIL・L-DB・L-MAIL・L-ADM・L-ENV と、会員のシード（001・002・003・005・015・016・017・020・021 の9件）。
 * 019（通知に載る会員が019A の1人だけ）は、ほかのケースの会員と同じ回に置けないので、ここでは作らない（別の回で流す。未着手）。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:customer:adjust-point-variance）は、バッチサーバーの cron が毎日 3:30 に流す。E2E からは流さない。
 *   バッチは、ポイント履歴を1件以上持つ会員全員（ほかの方の会員も）のうち、ポイント残高がポイント履歴の全期間合計と違う会員の残高を合計に直し、
 *   まとめて1通を追加システム設定の送信先へ送る。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 3:30）を先に決め、シード表のとおりに会員を作る。フロント本店の会員登録で登録し
 *   （本登録のURLを開く）、管理画面のポイント履歴追加（キャンペーン、特別対応）で履歴を足し、画面で指定できないポイント残高だけを DB で書く
 *   （E2E の会員の行だけ。db/b08_05_cron.ts）。記録 .runs/b0805_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 0:00 の cron のポイント失効（B08-02）は、残高が有効なポイントより多い会員（001B・002B・005・017・020A・021A）の残高を減らし失効の履歴を足す。
 *   準備と予定の回のあいだに 0:00 が入るときは「試し」として作り、記録は使わない（段階「試し」。確かめの回に使えない）。
 *   本番の準備は 0:00 のあと（見張り .runs/af/at_b0805prep.py が 0:20 に積む）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。予定の回が流れ終えたことを /var/log/cron（読むだけ）で確かめ、
 *   その回のあとの会員の値・その回の前後に届いたメールを見る。
 *
 * 共有の設定・ほかの方のデータは書き換えない:
 * - 正本の「試験DBをインストール機能で作り直し、ほかの会員を0件にする」は行わない（共有の開発環境の DB を消すことになる）。
 *   ほかの方の会員も通知に載りうるので、E2E の会員の行・メールの E2E の会員の行だけを見る。
 * - 追加システム設定の送信先（正本 it_common@hareruyamtg.com）・店舗基本情報の送信元・返信先・送信エラーの戻り先は、全員が使う1件だけの設定なので
 *   書き換えず、今の値で確かめる。送信先を空にする・2つにするケース（006・007・018）は実装しない。
 * - 正本の管理者 b0805l_admin は作らず、E2E の管理者でログインする。スマレジ側会員番号（80502・80503）は書かず、本会員登録のときにスマレジ試験環境が振った値のまま。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { 店舗基本情報 } from "../db/b02_04_batch";
import { B0805のポイント履歴, B0805の会員, B0805の残高を書く, B0805の通知先 } from "../db/b08_05_cron";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { ポイント履歴を追加する } from "../pages/admin/b05_06_point";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { フロントで会員登録する } from "../pages/front/m08_member";
import { defineSeed } from "./current_seed";

export const B0805_COMMAND = "eccube:customer:adjust-point-variance";
export const B0805_件名 = "ポイント差分発生通知メール";
const 置き場 = 記録の場所("b0805_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;

/** ポイント履歴（発行日は null なら作る日＝当日） */
type 履歴の定め = { 呼び名: string; 量: number; 発行日: string | null };
type 会員の定め = { 呼び名: string; メール頭: string; 姓: string; 名: string; パスワード: string; 残高: number; 選手の呼び名: string; 履歴: 履歴の定め[] };
type 定め = { シードID: string; 番号: string; 会員: 会員の定め[] };

const 会員の定め = (呼び名: string, メール頭: string, 残高: number, 履歴: 履歴の定め[], o: Partial<会員の定め> = {}): 会員の定め =>
  ({ 呼び名, メール頭, 姓: "B0805", 名: 呼び名, パスワード: `Passw0rd!b0805${呼び名}`, 残高, 選手の呼び名: `〔プレイヤーID-B0805-${呼び名}〕`, 履歴, ...o });
const 当日 = (呼び名: string, 量: number): 履歴の定め => ({ 呼び名, 量, 発行日: null });

/** シード表の「状態・属性」の会員（メールアドレス・ポイント残高・ポイント履歴の増減量・発行日） */
const 定め一覧: 定め[] = [
  { シードID: "S-B08-05-DIFF-001", 番号: "001", 会員: [会員の定め("001A", "b0805-11111-001", 5310, [当日("001A", 5340)]), 会員の定め("001B", "b0805-22222-001", 1562, [当日("001B", 1362)])] },
  { シードID: "S-B08-05-DIFF-002", 番号: "002", 会員: [会員の定め("002A", "b0805-11111-002", 5310, [当日("002A", 5340)]), 会員の定め("002B", "b0805-22222-002", 1562, [当日("002B", 1362)])] },
  { シードID: "S-B08-05-EQUAL-003", 番号: "003", 会員: [会員の定め("003", "b0805-805003-003", 500, [当日("003", 500)])] },
  { シードID: "S-B08-05-NOHISTORY-005", 番号: "005", 会員: [会員の定め("005", "b0805-805005-005", 100, [])] },
  { シードID: "S-B08-05-L-DIFF-015", 番号: "015", 会員: [会員の定め("015", "b0805l-001", 310, [{ 呼び名: "015", 量: 340, 発行日: "2026-01-04" }], { 姓: "結合", 名: "試験", 選手の呼び名: "〔選手情報ID-B0805-015〕" })] },
  // 016・017 はケースの手順でこのパスワードでログインする（シード表の値）
  { シードID: "S-B08-05-L-DIFF-016", 番号: "016", 会員: [会員の定め("016", "b0805l-002", 310, [{ 呼び名: "016", 量: 340, 発行日: "2026-10-01" }], { 姓: "結合試験", 名: "B0805", パスワード: "Passw0rdB0805n016!B0805L2", 選手の呼び名: "〔選手情報ID-B0805-016〕" })] },
  { シードID: "S-B08-05-L-DIFF-017", 番号: "017", 会員: [会員の定め("017", "b0805l-003", 562, [{ 呼び名: "017", 量: 362, 発行日: "2026-10-01" }], { 姓: "結合試験", 名: "B0805", パスワード: "Passw0rdB0805n017!B0805L3", 選手の呼び名: "〔選手情報ID-B0805-017〕" })] },
  { シードID: "S-B08-05-MIXED-020", 番号: "020", 会員: [会員の定め("020A", "b0805-020-a", 700, [当日("020A", 600)]), 会員の定め("020B", "b0805-020-b", 400, [当日("020B", 400)])] },
  { シードID: "S-B08-05-ZERO-021", 番号: "021", 会員: [会員の定め("021A", "b0805-021-a", 100, [当日("021A", 100), 当日("021B", -100)])] },
];

export type 作った履歴 = { 呼び名: string; 履歴ID: string; 量: number; 発行日: string };
export type 作った会員 = { 呼び名: string; 会員ID: string; 選手ID: string; メール: string; パスワード: string; 残高: number; 履歴の合計: number; 履歴: 作った履歴[] };
export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type B0805の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み" | "試し"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 会員: 作った会員[]; 回: 予定の回;
};
export type B0805の状態 = { 今回作った: boolean; 試し: boolean; 記録: B0805の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0805の状態>();

export function B0805の準備(番号: string): B0805の状態 {
  const s = 状態.get(番号);
  if (!s) throw new Error(`B08-05 ${番号} のシードをまだ作っていない`);
  return s;
}

/** 毎日 3:30（日本時間）の回のうち、ms から60分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 18 * 3_600_000 + 30 * 60_000; // 日本時間の 3:30 は UTC の前日 18:30
  if (c < t) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c), 実行日: 日本時間の文(c).slice(0, 10) };
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0805の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0805の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0805の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B08-05 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0805の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const 今日 = 日本時間の文(Date.now()).slice(0, 10);
  const 試し = 今日 !== 回.実行日;
  const r: B0805の記録 = { シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 会員: [], 回 };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決めた（作り始めた日 ${今日}）${試し ? "。予定の回までに 0:00 のポイント失効（B08-02）が入るので「試し」として作る（記録は確かめの回に使わない）" : ""}`);
  const 作った: { m: 会員の定め; mail: string }[] = [];
  for (const m of d.会員) {
    const mail = `${rc(m.メール頭)}@example.test`;
    await フロントで会員登録する(browser, { 姓: m.姓, 名: m.名, セイ: "シケン", メイ: "カイイン", メール: mail, パスワード: m.パスワード, 国: "Japan", 都道府県: "東京都" });
    作った.push({ m, mail });
  }
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const { m, mail } of 作った) {
      const st = await customerStateByEmail(page, mail);
      if (st !== "本会員") throw new Error(`会員 ${mail} を登録したが、会員一覧で ${st ?? "見つからない"}（本会員のはず）`);
      const id = await customerIdByEmail(page, mail);
      const x: 作った会員 = { 呼び名: m.呼び名, 会員ID: id, 選手ID: "", メール: mail, パスワード: m.パスワード, 残高: 0, 履歴の合計: 0, 履歴: [] };
      r.会員.push(x);
      記録を書く(ファイル, r);
      issue(`会員 ${m.呼び名}: ${mail} をフロント本店の会員登録で登録し、本登録のメールの URL を開いて本会員にした（会員ID ${id}）`);
      for (const h of m.履歴) {
        const 前 = new Set(B0805のポイント履歴(id).map((y) => y.履歴ID));
        const 日 = h.発行日 ?? 今日;
        const a = await ポイント履歴を追加する(page, id, { 注文番号: "", 増減量: h.量, 備考: "キャンペーン", 発行日: 日 });
        const 新 = B0805のポイント履歴(id).filter((y) => !前.has(y.履歴ID));
        if (新.length !== 1 || 新[0].増減 !== h.量) throw new Error(`会員 ${m.呼び名}（会員ID ${id}）: ポイント履歴追加で ${h.量} を保存したが、増えた履歴が ${新.map((y) => `${y.履歴ID}(${y.増減})`).join("・") || "無い"}`);
        x.履歴.push({ 呼び名: h.呼び名, 履歴ID: 新[0].履歴ID, 量: h.量, 発行日: 新[0].発行日 });
        記録を書く(ファイル, r);
        issue(`会員 ${m.呼び名}: ポイント履歴追加（キャンペーン、特別対応）で増減量 ${h.量}・発行日 ${日}${h.発行日 ? "" : "（当日）"}・備考「${a.選んだ備考}」を保存した（ポイント履歴ID ${新[0].履歴ID}）`);
      }
    }
  });
  // 画面での登録・ポイント履歴追加をすべて終えたあとに、画面で指定できないポイント残高を DB で書く（E2E の会員の行だけ）
  for (const { m } of 作った) {
    const x = r.会員.find((y) => y.呼び名 === m.呼び名)!;
    const 今 = B0805の会員(x.会員ID);
    if (!今) throw new Error(`会員 ${m.呼び名}（会員ID ${x.会員ID}）が DB に無い`);
    if (今.残高 !== m.残高) { B0805の残高を書く(x.会員ID, RUN_MARK, m.残高); issue(`会員 ${m.呼び名}（会員ID ${x.会員ID}）: ポイント残高を ${今.残高}（画面の操作のあと）から ${m.残高} に DB で書いた（シード表の値。画面では指定できない）`); }
  }
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  for (const { m } of 作った) {
    const x = r.会員.find((y) => y.呼び名 === m.呼び名)!;
    const c = B0805の会員(x.会員ID);
    if (!c) { 違い.push(`会員 ${m.呼び名} が無い`); continue; }
    x.選手ID = c.選手ID; x.残高 = c.残高;
    if (!c.選手ID) 違い.push(`会員 ${m.呼び名} の選手の行が無い`);
    if (c.残高 !== m.残高) 違い.push(`会員 ${m.呼び名} のポイント残高が ${c.残高}（${m.残高} のはず）`);
    if (c.会員ステータス !== "本会員") 違い.push(`会員 ${m.呼び名} の会員ステータスが「${c.会員ステータス}」（本会員のはず）`);
    if (c.姓 !== m.姓) 違い.push(`会員 ${m.呼び名} の姓が「${c.姓}」（${m.姓} のはず）`);
    const hs = B0805のポイント履歴(x.会員ID);
    x.履歴の合計 = hs.reduce((s, h) => s + h.増減, 0);
    if (hs.length !== m.履歴.length) 違い.push(`会員 ${m.呼び名} のポイント履歴が ${hs.length} 件（${m.履歴.length} 件のはず）`);
    m.履歴.forEach((h, i) => {
      const y = hs.find((z) => z.履歴ID === x.履歴[i]?.履歴ID);
      const 日 = h.発行日 ?? 今日;
      if (!y || y.増減 !== h.量 || y.発行日 !== 日) 違い.push(`会員 ${m.呼び名} のポイント履歴 ${x.履歴[i]?.履歴ID ?? "?"} が ${y ? `${y.増減}・${y.発行日}` : "無い"}（${h.量}・${日} のはず）`);
    });
  }
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = 試し ? "試し" : "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0805の状態["記録"];
}

function defineB0805Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B08-05 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: [Number(d.番号) >= 15 && Number(d.番号) <= 17 ? "S-B08-05-L-DB" : "S-B08-05-DB"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 30 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(d.番号, { 今回作った: false, 試し: false, 記録: 前.記録 as B0805の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った会員を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(d.番号, { 今回作った: true, 試し: r.段階 === "試し", 記録: r, ファイル });
      issue(`準備の回: 会員を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた。段階「${r.段階}」）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(d.番号)!.記録;
    issue(`会員: ${r.会員.map((x) => `${x.呼び名}（会員ID ${x.会員ID}・ポイント残高 ${x.残高}・履歴の合計 ${x.履歴の合計}・履歴 ${x.履歴.map((h) => `${h.量}@${h.発行日}`).join("／") || "なし"}）`).join("／")}`);
    issue(`会員のメールアドレスは、正本の値に実行の印（${r.実行の印}）を付けた（例 ${r.会員[0]?.メール}）。姓・名はシード表に無い会員は「B0805」と呼び名`);
    for (const m of d.会員) {
      const x = r.会員.find((y) => y.呼び名 === m.呼び名);
      if (!x) throw new Error(`B08-05 ${d.番号} の記録に会員 ${m.呼び名} が無い`);
      notes.set(`〔会員ID-B0805-${m.呼び名}〕`, x.会員ID);
      notes.set(m.選手の呼び名, x.選手ID);
      m.履歴.forEach((h, i) => notes.set(`〔ポイント履歴ID-B0805-${h.呼び名}〕`, x.履歴[i].履歴ID));
    }
  });
}

function 前提を確かめる(シードID: string): void {
  const 予定 = cronの予定(B0805_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab にポイント差分発生通知（${B0805_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  reportSeedIssue(シードID, "正本の「EC-CUBEのインストール機能で試験DBを作り直し、ほかの会員・ポイント履歴を0件にする」は行わない（共有の開発環境の DB を消すことになる）。"
    + "ほかの方の会員も通知に載りうるので、E2E の会員の値・メールの E2E の会員の行だけを見る。"
    + `バッチは手で起動せず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）`);
}
function 送信先を確かめる(シードID: string): void {
  const 先 = B0805の通知先();
  if (先.length !== 1) throw new Error(`追加システム設定の「ポイント差分発生通知メールアドレス」が ${先.length} 件（1件のはず。書き換えないので、今の値が1件でないと読み替えられない）`);
  const b = 店舗基本情報();
  reportSeedIssue(シードID, "≪共有の設定≫ 追加システム設定の「ポイント差分発生通知メールアドレス」（今の値1件。アドレスは記録に出さない）を正本の it_common@hareruyamtg.com に、"
    + `店舗基本情報（1番）の今の送信元・返信先・送信エラーの戻り先（${b.返信先 ? "返信先あり" : "返信先なし"}・${b.エラー返送先 ? "戻り先あり" : "戻り先なし"}）を正本の値に読み替えた（全員が使う設定は書き換えない）。`
    + "メールの受け口（mailcatcher）は全員の共有なので受信履歴を消さず、予定の cron の回の前後に届いたメールだけを見る");
}

defineSeed("S-B08-05-DB", async ({ seed }) => { 前提を確かめる(seed.シードID); });
defineSeed("S-B08-05-L-DB", async ({ seed }) => { 前提を確かめる(seed.シードID); });
defineSeed("S-B08-05-MAIL", async ({ seed }) => { 送信先を確かめる(seed.シードID); });
defineSeed("S-B08-05-L-MAIL", async ({ seed }) => { 送信先を確かめる(seed.シードID); });
defineSeed("S-B08-05-L-ADM", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "正本の管理者 b0805l_admin は作らず、E2E の管理者（システム管理者。会員管理を操作できる）で管理画面にログインする（ポイント履歴確認画面を見るだけ）");
});
defineSeed("S-B08-05-L-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "≪共有の設定≫ 本店EC日本語版・バーコードの接頭番号・桁数は書き換えず、今の設定のまま使う（このケースはマイページ・共通ヘッダーのポイントの数字だけを見る）");
});

defineB0805Seed("S-B08-05-DIFF-001");
defineB0805Seed("S-B08-05-DIFF-002");
defineB0805Seed("S-B08-05-EQUAL-003");
defineB0805Seed("S-B08-05-NOHISTORY-005");
defineB0805Seed("S-B08-05-L-DIFF-015");
defineB0805Seed("S-B08-05-L-DIFF-016");
defineB0805Seed("S-B08-05-L-DIFF-017");
defineB0805Seed("S-B08-05-MIXED-020");
defineB0805Seed("S-B08-05-ZERO-021");
