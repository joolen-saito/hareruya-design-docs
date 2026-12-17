/**
 * B08-03 ポイント有効期限通知のシード（cron の回を待つ形）。正本: cases/B08-03_seed_data.tsv の
 * S-B08-03-DB・ENV・MAILBOX・MAILBOX-021・CBMAILBOX-022〜026・L-DB・L-ENV・L-MAILBOX・L-ADM と、会員のシード（001〜010・014・021〜026 の17件）。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:customer:point-expire-notification）は、バッチサーバーの cron が毎日 0:05 に流す。E2E からは流さない。
 *   バッチは、その日の「183日前＋30日・7日」に発行されたポイントの残る会員全員に送る（ほかの方の会員にも送る。12/03 の回は178通）。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 0:05）を先に決め、その日を「実行日」として、シード表のとおりに会員を作る。
 *   フロント本店の会員登録で登録し（仮会員の会員だけ本登録のURLを開かない）、管理画面のポイント履歴追加（キャンペーン、特別対応）で
 *   ポイント発行日に「実行日の○日前」の日付を入れて保存する。画面で指定できない発行日時の時刻・ポイント残高・スマレジ会員IDだけを DB で直す
 *   （E2E の会員の行だけ。db/b08_03_cron.ts）。記録 .runs/b0803_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しいもの）を使い回す。予定の回が流れ終えたことを /var/log/cron（読むだけ）で確かめ、
 *   その回の前後に会員あてに届いたメールを見る。
 *
 * 共有の設定・ほかの方のデータは書き換えない:
 * - 正本の「試験DBをフィクスチャで作り直し、ほかの通知対象の会員が0件」は行わない（共有の開発環境の DB を消すことになる）。E2E の会員あてのメールだけを見る。
 * - 正本の送信元（info@hareruyamtg.com）・件名・本文（自動送信メールの設定）は書き換えず、今の値で確かめる（S-B08-03-ENV）。
 * - 正本の会員のメールアドレスには実行の印を付ける。
 * - 退会済みの会員（005B）: 開発環境の会員ステータスのマスタに「退会」の行が無く（仮会員・本会員の2行だけ）、会員ステータスを退会にできない
 *   （外部キーで止まる。フロントの退会もステータスは空になり、メールアドレスが書き換わり、退会者フラグが立つ）。管理画面の会員一覧で削除して
 *   退会者フラグを立てた（メールアドレスは保てる）。バッチは削除済みの会員を読まない（会員の削除済みの絞り込み）。
 * - 021 の「仮会員はポイント付与の画面操作の対象にできない」は、新しいアプリでは仮会員にもポイント履歴追加の画面を使える（選手の行があれば開ける。
 *   CustomerPointController）。005 と同じく画面で足した。
 * - スマレジ会員ID: 本会員登録のときにスマレジ試験環境が振った値をそのまま使う（正本の SM-B0803-… の値は書かない。スマレジ試験環境の会員と食い違う）。
 *   仮会員はスマレジ会員IDが振られないので、正本の値（SM-B0803-005-001・SM-B0803-021-B）を DB で入れる。正本で未設定の会員（006A・021C）は DB で空にする。
 */
import { Browser, Page, test } from "@playwright/test";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { B0803のスマレジ会員IDを入れる, B0803のスマレジ会員IDを空にする, B0803のポイント履歴, B0803のメールテンプレート, B0803のメール送信履歴, B0803の会員, B0803の残高を書く, B0803の発行日時を書く } from "../db/b08_03_cron";
import { 店舗基本情報 } from "../db/b02_04_batch";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文, 日をずらす } from "../lib/cron_wait";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { adminUrl, withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { ポイント履歴を追加する } from "../pages/admin/b05_06_point";
import { M08CustomerListPage } from "../pages/admin/m08_customer_list";
import { フロントで会員登録する } from "../pages/front/m08_member";
import { defineSeed } from "./current_seed";

export const B0803_COMMAND = "eccube:customer:point-expire-notification";
export const B0803_件名_日本語 = "※重要【晴れる屋】ポイント有効期限のお知らせ";
export const B0803_件名_英語 = "【Hareruya】 Your points are about to expire";
const 置き場 = 記録の場所("b0803_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;

type 履歴の定め = { 呼び名: string | null; 日前: number; 時: number; 量: number };
type 会員の定め = { 呼び名: string; メール頭: string; 都道府県: "東京都" | "日本国外"; 状態: "本会員" | "仮会員" | "退会"; スマレジ: boolean; 残高: number; 選手を控える: boolean; 履歴: 履歴の定め[] };
type 定め = { シードID: string; 番号: string; 会員: 会員の定め[] };

/** シード表の「状態・属性」から抜き出した会員の定め（ポイント履歴は足す順。呼び名の無い履歴は控えない） */
const 定め一覧: 定め[] = [
  { シードID: "S-B08-03-L-MEMBER-014", 番号: "014", 会員: [
    { 呼び名: "014", メール頭: "jp-link-b0803-l001", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 120, 選手を控える: true, 履歴: [{ 呼び名: "014A", 日前: 154, 時: 12, 量: 50 }, { 呼び名: "014B", 日前: 153, 時: 12, 量: 150 }] },
  ] },
  { シードID: "S-B08-03-30-JP-001", 番号: "001", 会員: [
    { 呼び名: "001", メール頭: "jp30-b0803-001", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 120, 選手を控える: true, 履歴: [{ 呼び名: "001A", 日前: 154, 時: 12, 量: 50 }, { 呼び名: "001B", 日前: 153, 時: 12, 量: 150 }] },
  ] },
  { シードID: "S-B08-03-7-JP-002", 番号: "002", 会員: [
    { 呼び名: "002", メール頭: "jp7-b0803-002", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 70, 選手を控える: true, 履歴: [{ 呼び名: "002A", 日前: 176, 時: 12, 量: 100 }, { 呼び名: "002B", 日前: 176, 時: 13, 量: -20 }] },
  ] },
  { シードID: "S-B08-03-NONTARGET-DATE-003", 番号: "003", 会員: [
    { 呼び名: "003A", メール頭: "before-date-b0803-003", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "003A", 日前: 154, 時: 12, 量: 100 }] },
    { 呼び名: "003B", メール頭: "after-date-b0803-003", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "003B", 日前: 152, 時: 12, 量: 100 }] },
  ] },
  { シードID: "S-B08-03-ZERO-RESIDUAL-004", 番号: "004", 会員: [
    { 呼び名: "004", メール頭: "zero-residual-b0803-004", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 50, 選手を控える: true, 履歴: [{ 呼び名: "004A", 日前: 153, 時: 12, 量: 100 }, { 呼び名: "004B", 日前: 153, 時: 13, 量: -100 }, { 呼び名: "004C", 日前: 10, 時: 12, 量: 50 }] },
  ] },
  { シードID: "S-B08-03-STATUS-005", 番号: "005", 会員: [
    { 呼び名: "005A", メール頭: "provisional-b0803-005", 都道府県: "東京都", 状態: "仮会員", スマレジ: true, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "005A", 日前: 153, 時: 12, 量: 100 }] },
    { 呼び名: "005B", メール頭: "withdrawn-b0803-005", 都道府県: "東京都", 状態: "退会", スマレジ: true, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "005B", 日前: 153, 時: 12, 量: 100 }] },
  ] },
  { シードID: "S-B08-03-CURRENT-FILTER-006", 番号: "006", 会員: [
    { 呼び名: "006A", メール頭: "no-smaregi-b0803-006", 都道府県: "東京都", 状態: "本会員", スマレジ: false, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "006A", 日前: 153, 時: 12, 量: 100 }] },
    { 呼び名: "006B", メール頭: "zero-balance-b0803-006", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 0, 選手を控える: true, 履歴: [{ 呼び名: "006B", 日前: 153, 時: 12, 量: 100 }] },
  ] },
  { シードID: "S-B08-03-LANGUAGE-007", 番号: "007", 会員: [
    { 呼び名: "007A", メール頭: "jp-language-b0803-007", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 120, 選手を控える: true, 履歴: [{ 呼び名: "007A", 日前: 154, 時: 12, 量: 50 }, { 呼び名: "007B", 日前: 153, 時: 12, 量: 150 }] },
    { 呼び名: "007B", メール頭: "en-language-b0803-007", 都道府県: "日本国外", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "007C", 日前: 154, 時: 12, 量: 30 }, { 呼び名: "007D", 日前: 153, 時: 12, 量: 90 }] },
  ] },
  { シードID: "S-B08-03-LANGUAGE-008", 番号: "008", 会員: [
    { 呼び名: "008A", メール頭: "jp-language-b0803-008", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 120, 選手を控える: true, 履歴: [{ 呼び名: "008A", 日前: 154, 時: 12, 量: 50 }, { 呼び名: "008B", 日前: 153, 時: 12, 量: 150 }] },
    { 呼び名: "008B", メール頭: "en-language-b0803-008", 都道府県: "日本国外", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "008C", 日前: 154, 時: 12, 量: 30 }, { 呼び名: "008D", 日前: 153, 時: 12, 量: 90 }] },
  ] },
  { シードID: "S-B08-03-MINIMUM-009", 番号: "009", 会員: [
    { 呼び名: "009A", メール頭: "min-player-b0803-009", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 40, 選手を控える: true, 履歴: [{ 呼び名: "009A", 日前: 153, 時: 12, 量: 100 }, { 呼び名: "009B", 日前: 153, 時: 13, 量: -20 }] },
    { 呼び名: "009B", メール頭: "min-residual-b0803-009", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "009C", 日前: 153, 時: 12, 量: 80 }, { 呼び名: "009D", 日前: 153, 時: 13, 量: -30 }] },
    { 呼び名: "009C", メール頭: "min-acquired-b0803-009", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 100, 選手を控える: true, 履歴: [{ 呼び名: "009E", 日前: 154, 時: 12, 量: 20 }, { 呼び名: "009F", 日前: 153, 時: 12, 量: 60 }] },
  ] },
  { シードID: "S-B08-03-LANGUAGE-010", 番号: "010", 会員: [
    { 呼び名: "010A", メール頭: "jp-language-b0803-010", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 120, 選手を控える: true, 履歴: [{ 呼び名: "010A", 日前: 154, 時: 12, 量: 50 }, { 呼び名: "010B", 日前: 153, 時: 12, 量: 150 }] },
    { 呼び名: "010B", メール頭: "en-language-b0803-010", 都道府県: "日本国外", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "010C", 日前: 154, 時: 12, 量: 30 }, { 呼び名: "010D", 日前: 153, 時: 12, 量: 90 }] },
  ] },
  { シードID: "S-B08-03-MIXED-021", 番号: "021", 会員: [
    { 呼び名: "021A", メール頭: "jp-tgt-b0803-021", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: false, 履歴: [{ 呼び名: null, 日前: 153, 時: 12, 量: 150 }] },
    { 呼び名: "021B", メール頭: "prov-b0803-021", 都道府県: "東京都", 状態: "仮会員", スマレジ: true, 残高: 150, 選手を控える: false, 履歴: [{ 呼び名: null, 日前: 153, 時: 12, 量: 150 }] },
    { 呼び名: "021C", メール頭: "nosm-b0803-021", 都道府県: "東京都", 状態: "本会員", スマレジ: false, 残高: 150, 選手を控える: false, 履歴: [{ 呼び名: null, 日前: 153, 時: 12, 量: 150 }] },
  ] },
  { シードID: "S-B08-03-CBMEMBER-022", 番号: "022", 会員: [
    { 呼び名: "022", メール頭: "en30a-cbb0803-022", 都道府県: "日本国外", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "022A", 日前: 154, 時: 12, 量: 60 }, { 呼び名: "022B", 日前: 153, 時: 12, 量: 60 }] },
  ] },
  { シードID: "S-B08-03-CBMEMBER-023", 番号: "023", 会員: [
    { 呼び名: "023", メール頭: "jp30r-cbb0803-023", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "023A", 日前: 154, 時: 12, 量: 100 }, { 呼び名: "023B", 日前: 153, 時: 12, 量: 100 }, { 呼び名: "023C", 日前: 154, 時: 12, 量: -130 }] },
  ] },
  { シードID: "S-B08-03-CBMEMBER-024", 番号: "024", 会員: [
    { 呼び名: "024", メール頭: "en7r-cbb0803-024", 都道府県: "日本国外", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "024A", 日前: 177, 時: 12, 量: 100 }, { 呼び名: "024B", 日前: 176, 時: 12, 量: 100 }, { 呼び名: "024C", 日前: 177, 時: 12, 量: -130 }] },
  ] },
  { シードID: "S-B08-03-CBMEMBER-025", 番号: "025", 会員: [
    { 呼び名: "025", メール頭: "jp7a-cbb0803-025", 都道府県: "東京都", 状態: "本会員", スマレジ: true, 残高: 150, 選手を控える: true, 履歴: [{ 呼び名: "025A", 日前: 177, 時: 12, 量: 60 }, { 呼び名: "025B", 日前: 176, 時: 12, 量: 60 }] },
  ] },
  { シードID: "S-B08-03-CBMEMBER-026", 番号: "026", 会員: [
    { 呼び名: "026", メール頭: "en30b-cbb0803-026", 都道府県: "日本国外", 状態: "本会員", スマレジ: true, 残高: 40, 選手を控える: true, 履歴: [{ 呼び名: "026A", 日前: 154, 時: 12, 量: 100 }, { 呼び名: "026B", 日前: 153, 時: 12, 量: 100 }] },
  ] },
];

/** 正本のスマレジ会員ID（仮会員でスマレジが振らない会員だけ DB で入れる） */
const 正本のスマレジ会員ID: Record<string, string> = { "005A": "SM-B0803-005-001", "021B": "SM-B0803-021-B" };

export type 作った履歴 = { 呼び名: string | null; 履歴ID: string; 量: number; 発行日時: string };
export type 作った会員 = {
  呼び名: string; 会員ID: string; 選手ID: string; メール: string; 都道府県: string; 状態: string; 退会: boolean;
  スマレジ: "スマレジが振った値" | "正本の値をDBで入れた" | "DBで空にした"; 残高: number; 履歴: 作った履歴[];
};
export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type B0803の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 会員: 作った会員[]; 回: 予定の回;
  /** 010: 準備の終わりに数えた、会員ごとのメール送信履歴の件数 */
  実行前のメール送信履歴?: { 読んだ: string; 件数: Record<string, number> };
};
export type B0803の状態 = { 今回作った: boolean; 記録: B0803の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0803の状態>();

export function B0803の準備(番号: string): B0803の状態 {
  const s = 状態.get(番号);
  if (!s) throw new Error(`B08-03 ${番号} のシードをまだ作っていない`);
  return s;
}

/** 毎日 0:05（日本時間）の回のうち、ms から60分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 15 * 3_600_000 + 5 * 60_000; // 日本時間の 0:05 は UTC の前日 15:05
  if (c < t) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c), 実行日: 日本時間の文(c).slice(0, 10) };
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0803の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0803の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0803の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B08-03 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員は E2E の印つきのまま残る）`);
  // 発行日は予定の回の日から数えるので、記録は予定の回のためだけに使える。予定の回から2日を過ぎた記録は使わない
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

const パスワード = (呼び名: string) => `Passw0rd!b0803${呼び名}`;

/** 管理画面の会員一覧で、会員をメールアドレスで検索して「削除」する（E2E が作った会員だけ。退会者フラグが立つ） */
async function 会員一覧で削除する(page: Page, 会員ID: string, mail: string): Promise<void> {
  const l = new M08CustomerListPage(page);
  await page.goto(adminUrl("/customer"), { timeout: 60_000 });
  await page.waitForLoadState("load");
  await l.検索語を入れる(mail);
  await l.検索する();
  await l.削除リンクを押す(会員ID);
  await l.確認モーダルで削除する(会員ID);
  const msg = ((await l.flashes.allInnerTexts()).join(" ")).replace(/\s+/g, " ");
  if (!/削除しました/.test(msg)) throw new Error(`会員ID ${会員ID} を会員一覧で削除したが「削除しました」と出ない（${msg || "表示なし"}）`);
}

/** フロント本店の会員登録で会員を作る（国は日本、日本国外の会員は United States。仮会員は本登録のURLを開かない） */
async function フロントで登録する(browser: Browser, m: 会員の定め): Promise<string> {
  const mail = `${rc(m.メール頭)}@example.test`;
  const 国外 = m.都道府県 === "日本国外";
  await フロントで会員登録する(browser, {
    姓: "B0803", 名: m.呼び名, セイ: "シケン", メイ: "カイイン", メール: mail, パスワード: パスワード(m.呼び名),
    ...(国外 ? { 国: "United States" as const, 郵便番号: "10001", 住所1: "B0803 Test Ave", 住所2: "New York" } : { 国: "Japan" as const, 都道府県: "東京都" }),
  }, m.状態 === "仮会員");
  return mail;
}

/** ポイント発行日（実行日の n 日前）の日付と、DB に書く日時（日本時間） */
const 発行日 = (実行日: string, n: number) => 日をずらす(実行日, -n);
const 発行日時 = (実行日: string, h: 履歴の定め) => `${発行日(実行日, h.日前)} ${String(h.時).padStart(2, "0")}:00:00+09`;

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0803の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0803の記録 = { シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 会員: [], 回 };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決め、実行日を ${回.実行日} として、ポイント発行日を数えた`);
  const 作った: { m: 会員の定め; mail: string }[] = [];
  for (const m of d.会員) 作った.push({ m, mail: await フロントで登録する(browser, m) });
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const { m, mail } of 作った) {
      const st = await customerStateByEmail(page, mail);
      const 期待 = m.状態 === "仮会員" ? "仮会員" : "本会員";
      if (st !== 期待) throw new Error(`会員 ${mail} を登録したが、会員一覧で ${st ?? "見つからない"}（${期待}のはず）`);
      const id = await customerIdByEmail(page, mail);
      const x: 作った会員 = { 呼び名: m.呼び名, 会員ID: id, 選手ID: "", メール: mail, 都道府県: "", 状態: st, 退会: false, スマレジ: "スマレジが振った値", 残高: 0, 履歴: [] };
      r.会員.push(x);
      記録を書く(ファイル, r);
      issue(`会員 ${m.呼び名}: ${mail} をフロント本店の会員登録で登録した（会員ID ${id}・会員一覧で ${st}${m.状態 === "仮会員" ? "。本登録のURLは開かない" : ""}）`);
      for (const h of m.履歴) {
        const 前 = new Set(B0803のポイント履歴(id).map((y) => y.履歴ID));
        const a = await ポイント履歴を追加する(page, id, { 注文番号: "", 増減量: h.量, 備考: "特別対応", 発行日: 発行日(回.実行日, h.日前) });
        const 新 = B0803のポイント履歴(id).filter((y) => !前.has(y.履歴ID));
        if (新.length !== 1 || 新[0].増減 !== h.量) throw new Error(`会員 ${m.呼び名}（会員ID ${id}）: ポイント履歴追加で ${h.量} を保存したが、増えた履歴が ${新.map((y) => `${y.履歴ID}(${y.増減})`).join("・") || "無い"}`);
        x.履歴.push({ 呼び名: h.呼び名, 履歴ID: 新[0].履歴ID, 量: h.量, 発行日時: "" });
        記録を書く(ファイル, r);
        issue(`会員 ${m.呼び名}: ポイント履歴追加（キャンペーン、特別対応）で増減量 ${h.量}・発行日 ${発行日(回.実行日, h.日前)}（実行日の${h.日前}日前）・備考「${a.選んだ備考}」を保存した（ポイント履歴ID ${新[0].履歴ID}）`);
      }
      if (m.状態 === "退会") { await 会員一覧で削除する(page, id, mail); x.退会 = true; issue(`会員 ${m.呼び名}（会員ID ${id}）: 管理画面の会員一覧で削除し、「削除しました」を見た（退会者フラグが立つ。会員ステータスの「退会」はこの環境のマスタに無い）`); }
    }
  });
  // 画面での登録・ポイント履歴追加をすべて終えたあとに、画面で指定できない値を DB で直す（E2E の会員の行だけ）
  for (const { m } of 作った) {
    const x = r.会員.find((y) => y.呼び名 === m.呼び名)!;
    m.履歴.forEach((h, i) => { const t = 発行日時(回.実行日, h); B0803の発行日時を書く(x.会員ID, RUN_MARK, x.履歴[i].履歴ID, t); });
    const 今 = B0803の会員(x.会員ID);
    if (!今) throw new Error(`会員 ${m.呼び名}（会員ID ${x.会員ID}）が DB に無い`);
    if (!m.スマレジ) { B0803のスマレジ会員IDを空にする(x.会員ID, RUN_MARK); x.スマレジ = "DBで空にした"; }
    else if (!今.スマレジ会員ID) {
      const v = 正本のスマレジ会員ID[m.呼び名];
      if (!v) throw new Error(`会員 ${m.呼び名}（会員ID ${x.会員ID}）にスマレジ会員IDが振られていない（本会員登録のときにスマレジ試験環境が振るはず）`);
      B0803のスマレジ会員IDを入れる(x.会員ID, RUN_MARK, v); x.スマレジ = "正本の値をDBで入れた";
    }
    if (今.残高 !== m.残高) { B0803の残高を書く(x.会員ID, RUN_MARK, m.残高); issue(`会員 ${m.呼び名}（会員ID ${x.会員ID}）: ポイント残高を ${今.残高} から ${m.残高} に DB で直した（シード表の値。画面の操作では ${今.残高}）`); }
    issue(`会員 ${m.呼び名}（会員ID ${x.会員ID}）: ポイント発行日時の時刻を DB で ${m.履歴.map((h) => `${String(h.時).padStart(2, "0")}:00`).join("・")} にした（画面は日付だけ）。スマレジ会員IDは ${x.スマレジ}`);
  }
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  for (const { m } of 作った) {
    const x = r.会員.find((y) => y.呼び名 === m.呼び名)!;
    const c = B0803の会員(x.会員ID);
    if (!c) { 違い.push(`会員 ${m.呼び名} が無い`); continue; }
    x.選手ID = c.選手ID; x.都道府県 = c.都道府県; x.状態 = c.会員ステータス; x.残高 = c.残高;
    if (!c.選手ID) 違い.push(`会員 ${m.呼び名} の選手の行が無い`);
    if (c.都道府県 !== m.都道府県) 違い.push(`会員 ${m.呼び名} の都道府県が「${c.都道府県}」（${m.都道府県}のはず）`);
    if (c.残高 !== m.残高) 違い.push(`会員 ${m.呼び名} のポイント残高が ${c.残高}（${m.残高} のはず）`);
    if (Boolean(c.スマレジ会員ID) !== m.スマレジ) 違い.push(`会員 ${m.呼び名} のスマレジ会員IDが${c.スマレジ会員ID ? "あり" : "未設定"}（${m.スマレジ ? "あり" : "未設定"}のはず）`);
    const 期待状態 = m.状態 === "仮会員" ? "仮会員" : "本会員";
    if (c.会員ステータス !== 期待状態) 違い.push(`会員 ${m.呼び名} の会員ステータスが「${c.会員ステータス}」（${期待状態}のはず）`);
    if ((c.退会者フラグ === "1") !== (m.状態 === "退会")) 違い.push(`会員 ${m.呼び名} の退会者フラグが ${c.退会者フラグ}`);
    const hs = B0803のポイント履歴(x.会員ID);
    if (hs.length !== m.履歴.length) 違い.push(`会員 ${m.呼び名} のポイント履歴が ${hs.length} 件（${m.履歴.length} 件のはず）`);
    m.履歴.forEach((h, i) => {
      const y = hs.find((z) => z.履歴ID === x.履歴[i].履歴ID);
      const t = 発行日時(回.実行日, h).replace("+09", "");
      if (!y || y.増減 !== h.量 || y.発行日時 !== t) 違い.push(`会員 ${m.呼び名} のポイント履歴 ${x.履歴[i].履歴ID} が ${y ? `${y.増減}・${y.発行日時}` : "無い"}（${h.量}・${t} のはず）`);
      else x.履歴[i].発行日時 = y.発行日時;
    });
  }
  // シード表の「メール送信履歴=0件」は、会員登録のときの2通（仮会員登録・会員登録の完了）が送信履歴に残るので、ポイント有効期限通知メールが0件であることに読み替える
  const 送信履歴 = B0803のメール送信履歴(r.会員.map((x) => x.会員ID));
  const 通知の履歴 = 送信履歴.filter((h) => h.件名 === B0803_件名_日本語 || h.件名 === B0803_件名_英語);
  if (通知の履歴.length) 違い.push(`会員のポイント有効期限通知メールの送信履歴が ${通知の履歴.length} 件ある（0件のはず。${通知の履歴.map((h) => `${h.会員ID}:${h.件名}`).join("・")}）`);
  issue(`メール送信履歴: ポイント有効期限通知メールは0件。会員登録のときのメール（${[...new Set(送信履歴.map((h) => h.件名))].join("・") || "なし"}）が計 ${送信履歴.length} 件ある（シード表の「0件」は、ポイント有効期限通知メールが0件に読み替えた）`);
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  if (d.番号 === "010") r.実行前のメール送信履歴 = { 読んだ: 日本時間の文(Date.now()), 件数: Object.fromEntries(r.会員.map((x) => [x.会員ID, 送信履歴.filter((h) => h.会員ID === x.会員ID).length])) };
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0803の状態["記録"];
}

/** シード表の状態・属性に出てくる呼び名（会員ID・プレイヤーID・ポイント履歴ID）を控える */
function 控える(d: 定め, r: B0803の記録, notes: Notes): void {
  for (const m of d.会員) {
    const x = r.会員.find((y) => y.呼び名 === m.呼び名);
    if (!x) throw new Error(`B08-03 ${d.番号} の記録に会員 ${m.呼び名} が無い`);
    notes.set(`〔会員ID-B0803-${m.呼び名}〕`, x.会員ID);
    if (m.選手を控える) notes.set(`〔プレイヤーID-B0803-${m.呼び名}〕`, x.選手ID);
    m.履歴.forEach((h, i) => { if (h.呼び名) notes.set(`〔ポイント履歴ID-B0803-${h.呼び名}〕`, x.履歴[i].履歴ID); });
  }
}

function defineB0803Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B08-03 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: [d.番号 === "014" ? "S-B08-03-L-DB" : "S-B08-03-DB"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 50 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(d.番号, { 今回作った: false, 記録: 前.記録 as B0803の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った会員を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(d.番号, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 会員を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(d.番号)!.記録;
    issue(`会員: ${r.会員.map((x) => `${x.呼び名}（会員ID ${x.会員ID}・${x.都道府県}・${x.状態}${x.退会 ? "・削除済み" : ""}・残高 ${x.残高}・スマレジ会員ID ${x.スマレジ}・履歴 ${x.履歴.map((h) => `${h.量}@${h.発行日時}`).join("／")}）`).join("／")}`);
    issue(`会員のメールアドレスは、正本の値に実行の印（${r.実行の印}）を付けた（例 ${r.会員[0]?.メール}）。姓は「B0803」、名は呼び名`);
    控える(d, r, notes);
  });
}

function 前提を確かめる(シードID: string, 補い: string): void {
  const issue = (m: string) => reportSeedIssue(シードID, m);
  const 予定 = cronの予定(B0803_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab にポイント有効期限通知（${B0803_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  issue(`正本の「試験DBへ基準データを再投入し、ほかの通知対象の会員を0件にする」は行わない（共有の開発環境の DB を消すことになる）。ほかの方の会員にも送られるので、E2E の会員あてのメールだけを見る。${補い}`
    + `バッチは手で起動せず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）。`
    + "0:00 の cron のポイント失効バッチ（B08-02）が先に流れ、残高が有効なポイントより多い会員（007B・008B・010B・022・025）の残高を減らし失効の履歴を足す。"
    + "有効期限間近ポイントは指定日獲得ポイント・残ポイントの小さい方になり、期待結果の値は変わらない");
}

function 設定を確かめる(シードID: string): void {
  const issue = (m: string) => reportSeedIssue(シードID, m);
  const t = B0803のメールテンプレート();
  const 日 = t.find((x) => x.ファイル名.endsWith("/point_expire_notification.twig"));
  const 英 = t.find((x) => x.ファイル名.endsWith("/point_expire_notification.en.twig"));
  if (!日 || !英) throw new Error(`自動送信メールの設定にポイント有効期限通知メール（日本語・英語）が無い（${t.map((x) => x.ファイル名).join("・") || "0件"}）`);
  issue(`≪共有の設定≫ 自動送信メールの設定（ポイント有効期限通知メールの日本語・英語の件名・ヘッダー・フッター）と店舗基本情報の送信元は書き換えず、今の値で確かめる`
    + `（今の件名: 日本語「${日.件名}」・英語「${英.件名}」）。ポイント有効期間（183日）・事前通知日数（30日・7日）はアプリの設定値・コードの値のまま`);
  const b = 店舗基本情報();
  issue(`送信元は店舗基本情報を書き換えず、今の店舗基本情報（1番）の店名「${b.店名}」・送信元で確かめる（正本の info@hareruyamtg.com と違えば、期待結果で読み替えを書く）`);
}

function 受け口(シードID: string): void {
  reportSeedIssue(シードID, "メールの受け口（mailcatcher）は全員の共有なので受信履歴を消さない。会員のメールアドレスに実行の印を付け、予定の cron の回の前後に届いたメールだけを見る");
}

defineSeed("S-B08-03-DB", async ({ seed }) => { 前提を確かめる(seed.シードID, ""); });
defineSeed("S-B08-03-L-DB", async ({ seed }) => { 前提を確かめる(seed.シードID, ""); });
defineSeed("S-B08-03-ENV", async ({ seed }) => { 設定を確かめる(seed.シードID); });
defineSeed("S-B08-03-L-ENV", async ({ seed }) => { 設定を確かめる(seed.シードID); });
defineSeed("S-B08-03-MAILBOX", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-MAILBOX-021", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-CBMAILBOX-022", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-CBMAILBOX-023", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-CBMAILBOX-024", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-CBMAILBOX-025", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-CBMAILBOX-026", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-L-MAILBOX", async ({ seed }) => { 受け口(seed.シードID); });
defineSeed("S-B08-03-L-ADM", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "正本の管理者 b0803l_admin は作らず、E2E の管理者（システム管理者。会員管理を操作できる）で管理画面にログインする（メール配信履歴を見るだけ）");
});

defineB0803Seed("S-B08-03-L-MEMBER-014");
defineB0803Seed("S-B08-03-30-JP-001");
defineB0803Seed("S-B08-03-7-JP-002");
defineB0803Seed("S-B08-03-NONTARGET-DATE-003");
defineB0803Seed("S-B08-03-ZERO-RESIDUAL-004");
defineB0803Seed("S-B08-03-STATUS-005");
defineB0803Seed("S-B08-03-CURRENT-FILTER-006");
defineB0803Seed("S-B08-03-LANGUAGE-007");
defineB0803Seed("S-B08-03-LANGUAGE-008");
defineB0803Seed("S-B08-03-MINIMUM-009");
defineB0803Seed("S-B08-03-LANGUAGE-010");
defineB0803Seed("S-B08-03-MIXED-021");
defineB0803Seed("S-B08-03-CBMEMBER-022");
defineB0803Seed("S-B08-03-CBMEMBER-023");
defineB0803Seed("S-B08-03-CBMEMBER-024");
defineB0803Seed("S-B08-03-CBMEMBER-025");
defineB0803Seed("S-B08-03-CBMEMBER-026");
