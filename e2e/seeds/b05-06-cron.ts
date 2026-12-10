/**
 * B05-06 ポイント重複登録チェックバッチのシード（cron の回を待つ形）。正本: cases/B05-06_seed_data.tsv の
 * S-B05-06-MAIL-ENV・CONFIG・SHOP・DUP-001・MULTI-COMBINATION-003・DUP-005・DUP-008・DUP-015・CBDUP-016・MAILBOX-*・CBMAILBOX-016。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:check-duplicate-point）は、バッチサーバーの cron が毎日 4:00 に流す。E2E からは流さない。
 *   抽出は「ポイント発行日時が実行の1日前から実行まで」のポイント履歴なので、どの回で載るかは発行日時で決まる。
 * - 準備の回: 会員をフロント本店の会員登録で作り、受注を DB で足し、管理画面のポイント履歴追加でキャンペーンの付与と注文番号つきの減算を足し、
 *   減算の発行日時を「予定の cron の回（次の 4:00。作り終えてから10分以上あと）の12時間前」に DB で書き直す（シード表の (6)）。
 *   記録 .runs/b0506_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（作り終えてから4日以内のいちばん新しいもの）を使い回す。予定の回が流れ終えたことを /var/log/cron（読むだけ）で確かめ、
 *   その回の前後に届いたメールを見る。
 * - 載る受注（001・003・005・008・015）は同じ回に載せてよい（1通のメールに並ぶ）。載らないことを見る 016 は、ほかのケースの受注が載らない回を予定にする
 *   （同じ回に重なるときは準備しないで止める）。015 の2回目も 016 の回と重ねない。
 * - 毎日 3:50〜4:10 は 4:10 まで待ってから予定を決める（その日の 4:00 の回が流れ終えてから）。
 *
 * 共有の設定は書き換えない:
 * - 正本の送信先（admin-b0506-…@example.test）は、追加システム設定の今のスマレジ通信エラー送信メールアドレスに読み替える（S-B05-06-CONFIG）。
 * - 正本の店舗基本情報（B05-06試験店など）は、今の店舗基本情報（1番）に読み替える（S-B05-06-SHOP）。
 * - メールの受け口（mailcatcher）は全員の共有なので消さず、cron の回の前後に届いたメールだけを見る（S-B05-06-MAILBOX-*）。
 * - 正本の「フロントで販売中の商品を注文する」は、共有の商品の在庫を減らすので、印つきの会員の受注を DB で足すことに読み替える。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { B0506のポイント履歴, B0506の受注の行, B0506の受注を足す, B0506の残高, B0506の重複の条件を満たす受注, B0506の通知先, B0506の発行日時を書き直す } from "../db/b05_06_cron";
import { 店舗基本情報 } from "../db/b02_04_batch";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { ポイント履歴を追加する } from "../pages/admin/b05_06_point";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { registerFrontMember } from "../pages/front/member_entry";
import { defineSeed } from "./current_seed";

export const B0506_COMMAND = "eccube:check-duplicate-point";
export const B0506_件名 = "ポイント重複登録通知メール";
/** バッチサーバーで手で流すケース（依頼者 2026-12-11「すべておすすめで」。spec/b05/b05-06-hand.spec.ts・seeds/b05-06-hand.ts） */
export const B0506_手で流す番号 = ["006"] as const;
/** いま流しているケースが手で流すケースか（共有のシード S-B05-06-CONFIG の作り方を分ける） */
export function B0506を手で流す実行か(): boolean {
  const t = test.info().title;
  return B0506_手で流す番号.some((n) => t.includes(`IT-B05-06-${n}`));
}
const 置き場 = 記録の場所("b0506_cron");
const 使い回す日数 = 4;
const 予定までの最短ms = 10 * 60_000;
const 日ms = 86_400_000;

type 定め = { シードID: string; 番号: string; 種類: "載る" | "載らない"; 減算: number[] };
const 定め一覧: 定め[] = [
  { シードID: "S-B05-06-DUP-001", 番号: "001", 種類: "載る", 減算: [-100, -100] },
  { シードID: "S-B05-06-MULTI-COMBINATION-003", 番号: "003", 種類: "載る", 減算: [-100, -100, -200, -200] },
  { シードID: "S-B05-06-DUP-005", 番号: "005", 種類: "載る", 減算: [-100, -100] },
  { シードID: "S-B05-06-DUP-008", 番号: "008", 種類: "載る", 減算: [-100, -100] },
  { シードID: "S-B05-06-DUP-015", 番号: "015", 種類: "載る", 減算: [-100, -100] },
  { シードID: "S-B05-06-CBDUP-016", 番号: "016", 種類: "載らない", 減算: [-100] },
];
/** 正本のポイント残高 */
const 残高 = 900;

export type 予定の回 = { 予定ms: number; 予定: string };
/** 008 の手順1（実行前の記録） */
export type 実行前の記録 = { 読んだ: string; 読んだms: number; 受注: Record<string, string> | null; 残高: { プレイヤー: string; 会員: string }; 履歴: ReturnType<typeof B0506のポイント履歴> };
export type B0506の記録 = {
  シードID: string; 番号: string; 種類: "載る" | "載らない"; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number;
  会員?: { メール: string; 会員ID: string };
  受注?: { 受注ID: string; 注文番号: string };
  /** 注文番号つきの減算の履歴（ID の順） */
  減算の履歴: string[];
  発行日時?: string;
  回?: 予定の回;
  実行前?: 実行前の記録;
  二回目?: 予定の回 & { 発行日時: string; 書いた: string; 書いたms: number };
};
export type B0506の状態 = { 今回作った: boolean; 記録: B0506の記録 & { 作成完了ms: number; 回: 予定の回; 受注: { 受注ID: string; 注文番号: string }; 会員: { メール: string; 会員ID: string } }; ファイル: string };

const 状態 = new Map<string, B0506の状態>();

export function B0506の準備(番号: string): B0506の状態 {
  const s = 状態.get(番号);
  if (!s) throw new Error(`B05-06 ${番号} のシードをまだ作っていない`);
  return s;
}

export function B0506の記録一覧(): B0506の記録[] {
  return 記録のファイル一覧(置き場).map((f) => 記録を読む<B0506の記録>(f)).filter((r): r is B0506の記録 => r !== null && r.段階 === "作成済み");
}

/** その回（予定ms）に載るはずの E2E の受注（どのケースのものも。015 は2回目の予定も見る） */
export function その回に載るはずの受注(予定ms: number): { 番号: string; 受注ID: string; 注文番号: string }[] {
  const out: { 番号: string; 受注ID: string; 注文番号: string }[] = [];
  for (const r of B0506の記録一覧()) {
    if (r.種類 !== "載る" || !r.受注) continue;
    const 予定 = [r.回?.予定ms, r.二回目?.予定ms].filter((x): x is number => typeof x === "number");
    if (予定.includes(予定ms)) out.push({ 番号: r.番号, 受注ID: r.受注.受注ID, 注文番号: r.受注.注文番号 });
  }
  return out;
}

/** 毎日 4:00（日本時間）の回のうち、ms から10分以上あとのいちばん近い回 */
function 次の回(ms: number): number {
  const t = ms + 予定までの最短ms;
  // 日本時間の 4:00 は UTC の 19:00
  let c = Math.floor(t / 日ms) * 日ms + 19 * 3_600_000;
  if (c < t) c += 日ms;
  return c;
}

/** 毎日 3:50〜4:10（日本時間）は 4:10 まで待つ（その日の 4:00 の回が流れ終えてから予定を決める） */
async function 回のそばなら待つ(issue: (m: string) => void, 何を: string): Promise<void> {
  const 今 = Date.now();
  const 回 = Math.floor(今 / 日ms) * 日ms + 19 * 3_600_000;
  if (今 < 回 - 10 * 60_000 || 今 >= 回 + 10 * 60_000) return;
  const まで = 回 + 10 * 60_000;
  issue(`${何を}の前に、4:00 の cron の回が流れ終えるのを待った（${日本時間の文(まで)} まで）`);
  await new Promise((r) => setTimeout(r, まで - 今));
}

/** 予定の回が、ほかのケースの記録と重ならないか（載らないことを見る回に、載る受注のある回を重ねない） */
function 回が重ならないか(d: { 番号: string; 種類: "載る" | "載らない" }, 予定ms: number): string | null {
  for (const r of B0506の記録一覧()) {
    if (r.番号 === d.番号) continue;
    const 予定 = [r.回?.予定ms, r.二回目?.予定ms].filter((x): x is number => typeof x === "number");
    if (!予定.includes(予定ms)) continue;
    if (d.種類 === "載らない" && r.種類 === "載る") return `${r.番号}（載る受注あり）`;
    if (d.種類 === "載る" && r.種類 === "載らない") return `${r.番号}（載らないことを見る回）`;
  }
  return null;
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0506の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0506の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0506の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B05-06 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員・受注・ポイント履歴は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && x.記録.回 && Date.now() - x.記録.作成完了ms < 使い回す日数 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

export async function 会員を作る(browser: Browser, 前半: string, issue: (m: string) => void): Promise<{ mail: string; id: string }> {
  const mail = `${rc(前半)}@example.test`;
  const password = `Passw0rd!${前半}`;
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), { 姓: "B0506", 名: "会員", セイ: "ビーゼロゴゼロロク", メイ: "カイイン", メール: mail, パスワード: password });
  } finally {
    await context.close();
  }
  const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`会員 ${mail} を登録したが、会員一覧で本会員にならない（${st ?? "見つからない"}）`);
    return customerIdByEmail(page, mail);
  });
  issue(`会員 ${mail} をフロント本店の会員登録で登録し、本会員にした（会員ID ${id}。正本の member-b0506-…@example.test の代わり）`);
  return { mail, id };
}

/** 日本時間の今日（YYYY-MM-DD） */
const 今日 = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

/** 008 の手順1: 受注・残高・ポイント履歴を読む（読むだけ） */
export function B0506の実行前を読む(会員ID: string, 受注ID: string): 実行前の記録 {
  const ms = Date.now();
  const b = B0506の残高(会員ID);
  return { 読んだ: 日本時間の文(ms), 読んだms: ms, 受注: B0506の受注の行(受注ID), 残高: { プレイヤー: b.プレイヤー, 会員: b.会員 }, 履歴: B0506のポイント履歴(会員ID) };
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0506の状態["記録"]> {
  const r: B0506の記録 = { シードID: d.シードID, 番号: d.番号, 種類: d.種類, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 減算の履歴: [] };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  const m = await 会員を作る(browser, `b0506-${d.番号}`, issue);
  r.会員 = { メール: m.mail, 会員ID: m.id };
  記録を書く(ファイル, r);
  // 受注（注文日時は3時間前。メールの送り直しのバッチの対象＝直近5分に当たらないように）
  // 注文番号は数字8桁（アプリの振り方 sprintf('%08d')。ポイント履歴の画面も「数字8桁」しか受け付けない）。
  // アプリが振る番号（開発環境は 2026-12-03 に 00030725 まで）と重ならないよう、「95」＋ケースの番号の末尾2桁＋作った時刻のミリ秒の下4桁にする
  const 注文番号 = `95${d.番号.slice(-2)}${String(Date.now() % 10_000).padStart(4, "0")}`;
  const 受注ID = B0506の受注を足す(m.id, { 呼び名: `B0506-${d.番号}`, 注文番号, 注文日時: new Date(Date.now() - 3 * 3_600_000).toISOString(), 合計: 1000 });
  r.受注 = { 受注ID, 注文番号 };
  記録を書く(ファイル, r);
  issue(`正本の「フロントで販売中の商品1件を注文する」は、共有の商品の在庫を減らすので、会員の本店の受注（対応状況 注文受領＝正本の「新規受付」）を DB で足すことに読み替えた（受注ID ${受注ID}・注文番号 ${注文番号}）`);
  // ポイント履歴（管理画面のポイント履歴追加）: 残高が「900 − 減算の合計」になるキャンペーンの付与 → 注文番号つきの減算
  const 減算の合計 = d.減算.reduce((a, b) => a + b, 0);
  const 前の残高 = Number(B0506の残高(m.id).プレイヤー || "0");
  const 付与 = 残高 - 減算の合計 - 前の残高;
  const 前の履歴 = new Set(B0506のポイント履歴(m.id).map((h) => h.履歴ID));
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const a = await ポイント履歴を追加する(page, m.id, { 注文番号: "", 増減量: 付与, 備考: "キャンペーン", 発行日: 今日() });
    if (a.選んだ備考 !== "キャンペーン") issue(`備考の選択肢に「キャンペーン」が無く「${a.選んだ備考}」を選んだ`);
    for (const x of d.減算) {
      const b = await ポイント履歴を追加する(page, m.id, { 注文番号, 増減量: x, 備考: "特別対応", 発行日: 今日() });
      if (b.選んだ備考 !== "特別対応") issue(`備考の選択肢に「特別対応」が無く「${b.選んだ備考}」を選んだ`);
    }
  });
  const 足した = B0506のポイント履歴(m.id).filter((h) => !前の履歴.has(h.履歴ID));
  const 減算 = 足した.filter((h) => h.受注ID === 受注ID && Number(h.増減) < 0);
  r.減算の履歴 = 減算.map((h) => h.履歴ID);
  記録を書く(ファイル, r);
  issue(`管理画面のポイント履歴追加で、キャンペーンの付与 ${付与}（注文番号なし）と、注文番号 ${注文番号} つきの ${d.減算.join("・")} を1件ずつ保存した（ポイント発行日は今日 ${今日()}）`);
  // 予定の回を決め、減算の発行日時を予定の12時間前に書き直す（シード表の (6)）
  await 回のそばなら待つ(issue, "発行日時の書き直し");
  const 予定ms = 次の回(Date.now());
  const 重なり = 回が重ならないか(d, 予定ms);
  if (重なり) throw new Error(`${d.シードID}: 予定の回 ${日本時間の文(予定ms)} に、ほかのケース ${重なり} が重なる。次の日に流し直す（記録 ${ファイル} は作成中のまま）`);
  const 発行ms = 予定ms - 12 * 3_600_000;
  B0506の発行日時を書き直す(m.id, RUN_MARK, r.減算の履歴, new Date(発行ms).toISOString());
  r.発行日時 = 日本時間の文(発行ms);
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  const 履歴 = B0506のポイント履歴(m.id);
  const 減算の行 = 履歴.filter((h) => r.減算の履歴.includes(h.履歴ID));
  if (JSON.stringify(減算の行.map((h) => Number(h.増減)).sort()) !== JSON.stringify([...d.減算].sort())) 違い.push(`注文番号つきの減算の履歴が ${減算の行.map((h) => h.増減).join("・") || "なし"}（${d.減算.join("・")} のはず）`);
  for (const h of 減算の行) if (h.発行日時 !== r.発行日時) 違い.push(`履歴 ${h.履歴ID} の発行日時が ${h.発行日時}（${r.発行日時} のはず）`);
  const 合計 = 履歴.reduce((a, h) => a + Number(h.増減 || "0"), 0);
  const 今の残高 = B0506の残高(m.id);
  if (今の残高.プレイヤー !== String(残高)) 違い.push(`ポイント残高（プレイヤー）が ${今の残高.プレイヤー}（${残高} のはず）`);
  if (合計 !== 残高) issue(`ポイント履歴の合計が ${合計}（残高 ${残高} と違う。3:30 のポイント差分調整で残高が書き換わることがある）`);
  const 満たす = B0506の重複の条件を満たす受注([受注ID], 予定ms + 5_000);
  const 載るはず = d.種類 === "載る" ? [受注ID] : [];
  if (JSON.stringify(満たす) !== JSON.stringify(載るはず)) 違い.push(`予定の回 ${日本時間の文(予定ms)} に重複の条件を満たす受注が ${満たす.join("・") || "なし"}（${載るはず.join("・") || "なし"} のはず）`);
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 予定ms - 60_000) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${日本時間の文(予定ms)} の直前・後になった（記録 ${ファイル} は作成中のまま）`);
  r.回 = { 予定ms, 予定: 日本時間の文(予定ms) };
  if (d.番号 === "008") r.実行前 = B0506の実行前を読む(m.id, 受注ID);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0506の状態["記録"];
}

/** 015: 2回目の予定の回を決め、減算の発行日時をその12時間前に書き直して記録に残す（1回目の回のあとに spec から呼ぶ） */
export async function B0506の二回目を用意する(番号: string): Promise<NonNullable<B0506の記録["二回目"]>> {
  const s = B0506の準備(番号);
  const issue = (m: string) => reportSeedIssue(s.記録.シードID, m);
  await 回のそばなら待つ(issue, "2回目のための発行日時の書き直し");
  let 予定ms = 次の回(Date.now());
  for (let i = 0; i < 3 && 回が重ならないか({ 番号, 種類: "載る" }, 予定ms); i++) 予定ms += 日ms;
  const 重なり = 回が重ならないか({ 番号, 種類: "載る" }, 予定ms);
  if (重なり) throw new Error(`2回目の予定の回 ${日本時間の文(予定ms)} に、ほかのケース ${重なり} が重なる`);
  const r = 記録を読む<B0506の記録>(s.ファイル);
  if (!r || r.段階 !== "作成済み" || !r.会員) throw new Error(`${s.ファイル} の記録が読めない`);
  const 発行ms = 予定ms - 12 * 3_600_000;
  B0506の発行日時を書き直す(r.会員.会員ID, r.実行の印, r.減算の履歴, new Date(発行ms).toISOString());
  const 書いたms = Date.now();
  r.二回目 = { 予定ms, 予定: 日本時間の文(予定ms), 発行日時: 日本時間の文(発行ms), 書いた: 日本時間の文(書いたms), 書いたms };
  記録を書く(s.ファイル, r);
  s.記録.二回目 = r.二回目;
  return r.二回目;
}

function 控える(r: B0506の記録, notes: Notes): void {
  if (r.会員) notes.set(`〔会員ID-B0506-${r.番号}〕`, r.会員.会員ID);
  if (r.受注) { notes.set(`〔注文ID-B0506-${r.番号}〕`, r.受注.受注ID); notes.set(`〔注文番号-B0506-${r.番号}〕`, r.受注.注文番号); }
}

function defineB0506Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B05-06 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B05-06-MAIL-ENV"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 40 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(d.番号, { 今回作った: false, 記録: 前.記録 as B0506の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回?.予定}。記録 ${path.basename(前.ファイル)}）で作った会員・受注・ポイント履歴を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(d.番号, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 会員・受注・ポイント履歴を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(d.番号)!.記録;
    issue(`ポイント履歴の「ポイント発行日はバッチ実行時刻の12時間前」は、予定の cron の回（${r.回.予定}）の12時間前（${r.発行日時}）に DB で書き直した（画面は日付だけで時刻を指定できない。シード表の (6)）`);
    控える(r, notes);
  });
}

defineSeed("S-B05-06-MAIL-ENV", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 予定 = cronの予定(B0506_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab にポイント重複登録チェック（${B0506_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  issue(`正本の「実行コンソールで起動する」は、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つことに読み替えた（依頼者 2026-12-03）。`
    + "E2E からはバッチを流さない。メールは開発環境のメールの受け口（mailcatcher）で読む（配送を止めることはしない）");
});

defineSeed("S-B05-06-CONFIG", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  if (B0506を手で流す実行か()) {
    issue("≪共有の設定≫ 正本の「開始時にスマレジ通信エラー送信メールアドレスを空に設定する」は、手順1でバッチを手で流す直前に、追加システム設定のその1行の値だけを DB で空にし、"
      + "流し終えたらすぐ元の値へ戻すことに読み替えた（依頼者 2026-12-10「DB直接操作…実行可能」・12/11「すべておすすめで」。e2e/db/option_rewrite.ts。空にしている間はほかの方のスマレジ通信エラーの通知も送られない）");
    return;
  }
  if (!B0506の通知先()) throw new Error("追加システム設定の「スマレジ通信エラー送信メールアドレス」が空（通知メールが送られない）。共有の設定は書き換えないので流せない");
  issue("≪共有の設定≫ 追加システム設定の「スマレジ通信エラー送信メールアドレス」は書き換えず、今の値（アドレスは出さない）に読み替えた（正本の admin-b0506-…@example.test の代わり）");
});

defineSeed("S-B05-06-SHOP", async ({ seed }) => {
  const b = 店舗基本情報();
  reportSeedIssue(seed.シードID, `≪共有の設定≫ 店舗基本情報は書き換えず（全員が使う1件だけの設定）、正本の店名「B05-06試験店」・from-b0506@example.test・reply-b0506@example.test・return-b0506@example.test を、`
    + `今の店舗基本情報（1番）の店名「${b.店名}」・送信元・返信先・送信エラー通知メールアドレスに読み替えた`);
});

/** 受信箱のシード（名前は coverage.mjs が define…Seed の第1引数の文字列で数えるため、1つずつ書く） */
function defineB0506MailboxSeed(シードID: string): void {
  defineSeed(シードID, async () => {
    reportSeedIssue(シードID, "メールの受け口（mailcatcher）は全員の共有なので消さない。正本の「既存メールを削除し、受信件数0件を確かめる」は、予定の cron の回の前後（開始の5秒前〜終了の60秒後）に届いたメールだけを見ることに読み替えた");
  });
}
defineB0506MailboxSeed("S-B05-06-MAILBOX-001");
defineB0506MailboxSeed("S-B05-06-MAILBOX-003");
defineB0506MailboxSeed("S-B05-06-MAILBOX-005");
defineB0506MailboxSeed("S-B05-06-MAILBOX-008");
defineB0506MailboxSeed("S-B05-06-MAILBOX-015");
defineB0506MailboxSeed("S-B05-06-CBMAILBOX-016");

defineB0506Seed("S-B05-06-DUP-001");
defineB0506Seed("S-B05-06-MULTI-COMBINATION-003");
defineB0506Seed("S-B05-06-DUP-005");
defineB0506Seed("S-B05-06-DUP-008");
defineB0506Seed("S-B05-06-DUP-015");
defineB0506Seed("S-B05-06-CBDUP-016");
