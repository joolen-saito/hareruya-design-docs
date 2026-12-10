/**
 * B05-07 ポイント利用未反映チェックバッチのシード（cron の回を待つ形）。正本: cases/B05-07_seed_data.tsv の
 * S-B05-07-ENV・CONFIG・SHOP・BASE-001・MATRIX-002・BASE-004・ZERO-011・BASE-015・BASE-016・MAILBOX-001〜016。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:check-not-reflected-point-usage）は、バッチサーバーの cron が毎時10分に流す。E2E からは流さない。
 *   抽出は「支払日時が実行の1時間前から実行まで」の受注なので、どの cron の回で載るかは支払日時で決まる。
 * - 準備の回: 会員をフロント本店の会員登録で作り、受注・決済状態・欠品履歴を DB で足す（db/b05_07_cron.ts）。
 *   支払日時は、正本の「DB現在日時の30分前・61分前」を、次の cron の回（毎時10分。作り終えてから4分以上あと）の時刻から数える
 *   （準備の回で決めた「予定の回」を記録に残す）。記録 .runs/b0507_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める。
 * - 確かめの回: 記録（作り終えてから2日以内のいちばん新しいもの）を使い回す（作り直さない）。予定の回が流れ終えたことを
 *   バッチサーバーの /var/log/cron（読むだけ）で確かめ、その回の前後に届いたメールを見る。
 * - 載る受注（001・002 の 507200・004・015・016）は同じ回に載せてよい（1通のメールに並ぶ）。載らないことを見る 011 は、
 *   ほかのケースの受注が載らない回を予定にする（同じ回に重なるときは準備しないで止める）。
 * - 「61分前」の受注は、その1つ前の回（予定の1時間前）が流れ終えたあとに足す（前の回に載らないように）。毎時6〜13分は14分まで待ってから足す。
 * - 作り直すときは、記録のファイルを別の名前へ移す（手で。ファイルは消さない）。
 *
 * 共有の設定は書き換えない:
 * - 正本の送信先メールアドレス（admin-b0507-…@example.test）は、追加システム設定の今の値（宛先1件）に読み替える（S-B05-07-CONFIG）。
 * - 正本の店舗基本情報（B05-07試験店・from-b0507@example.test など）は、今の店舗基本情報（1番）に読み替える（S-B05-07-SHOP）。
 * - メールの受け口（mailcatcher）は全員の共有なので消さず、cron の回の前後に届いたメールだけを見る（S-B05-07-MAILBOX-*）。
 * - 正本の「本シード外で抽出条件を満たす受注は支払日時を61分より前にする」は、ほかの方の受注を書き換えることになるので行わない。
 *   ほかの方の受注が同じ回に載ったときは、spec が分けて扱う（載らないことを見る 011 は未判定で止める）。
 * - 正本の決め打ちの注文ID（507001001 など）は使わず、足した受注に振られた受注IDを控えて使う。注文番号には実行の印を付ける。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { B0507の受注の行, B0507の受注を足す, B0507の抽出の条件を満たす受注, B0507の通知先 } from "../db/b05_07_cron";
import { 店舗基本情報 } from "../db/b02_04_batch";
import { cronの予定, cronの実行 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { registerFrontMember } from "../pages/front/member_entry";
import { defineSeed } from "./current_seed";

export const B0507_COMMAND = "eccube:check-not-reflected-point-usage";
export const B0507_件名 = "ポイント利用が反映されない決済を通知するメール";
/** バッチサーバーで手で流すケース（依頼者 2026-12-11「すべておすすめで」。spec/b05/b05-07-hand.spec.ts・seeds/b05-07-hand.ts） */
export const B0507_手で流す番号 = ["005", "006"] as const;
/** いま流しているケースが手で流すケースか（共有のシード S-B05-07-ENV・CONFIG の作り方を分ける） */
export function B0507を手で流す実行か(): boolean {
  const t = test.info().title;
  return B0507_手で流す番号.some((n) => t.includes(`IT-B05-07-${n}`));
}
const 置き場 = 記録の場所("b0507_cron");
/** 記録を使い回す日数 */
const 使い回す日数 = 2;
/** 作り終えてから予定の回までに空ける時間 */
const 予定までの最短ms = 4 * 60_000;

type 受注の定め = {
  呼び名: string; 正本の注文ID: string; 正本の注文番号: string | null;
  合計: number; 支払: number; 備考: string | null; 割引: number; 支払の分前: 30 | 61; 欠品: boolean; 削除: boolean; 決済金額: number;
  /** 正本の期待結果で、通知メールに載るか */
  載る: boolean;
};
type 定め = { シードID: string; 番号: string; 種類: "載る" | "載らない"; 受注: 受注の定め[] };

const 基本 = (呼び名: string, 注文ID: string, 注文番号: string | null, o: Partial<受注の定め> = {}): 受注の定め => ({
  呼び名, 正本の注文ID: 注文ID, 正本の注文番号: 注文番号, 合計: 10000, 支払: 9000, 備考: null, 割引: 500, 支払の分前: 30, 欠品: false, 削除: false, 決済金額: 10000, 載る: true, ...o,
});

const 定め一覧: 定め[] = [
  { シードID: "S-B05-07-BASE-001", 番号: "001", 種類: "載る", 受注: [基本("001", "507001001", "B0507-ORDER-001-001")] },
  { シードID: "S-B05-07-MATRIX-002", 番号: "002", 種類: "載る", 受注: [
    基本("507200", "507200", "B0507-ORDER-200-002"),
    基本("507201", "507201", "B0507-ORDER-201-002", { 支払の分前: 61, 載る: false }),
    基本("507202", "507202", "B0507-ORDER-202-002", { 合計: 9000, 支払: 9000, 決済金額: 9000, 載る: false }),
    基本("507203", "507203", null, { 載る: false }),
    基本("507204", "507204", "B0507-ORDER-204-002", { 備考: "確認用備考", 載る: false }),
    基本("507205", "507205", "B0507-ORDER-205-002", { 割引: 0, 載る: false }),
    基本("507206", "507206", "B0507-ORDER-206-002", { 欠品: true, 載る: false }),
    基本("507207", "507207", "B0507-ORDER-207-002", { 割引: 1000, 載る: false }),
    基本("507208", "507208", "B0507-ORDER-208-002", { 削除: true, 載る: false }),
  ] },
  { シードID: "S-B05-07-BASE-004", 番号: "004", 種類: "載る", 受注: [基本("004", "507001004", "B0507-ORDER-001-004")] },
  { シードID: "S-B05-07-ZERO-011", 番号: "011", 種類: "載らない", 受注: [基本("011", "507501011", "B0507-ORDER-501-011", { 支払の分前: 61, 載る: false })] },
  { シードID: "S-B05-07-BASE-015", 番号: "015", 種類: "載る", 受注: [基本("015", "507015001", "B0507-ORDER-015-001", { 合計: 9000, 支払: 10000 })] },
  { シードID: "S-B05-07-BASE-016", 番号: "016", 種類: "載る", 受注: [基本("016", "507016001", "B0507-ORDER-016-001")] },
];

export type 足した受注 = { 呼び名: string; 正本の注文ID: string; 受注ID: string; 注文番号: string | null; 載る: boolean; 支払日時: string };
export type 予定の回 = { 予定ms: number; 予定: string };
export type B0507の記録 = {
  シードID: string; 番号: string; 種類: "載る" | "載らない"; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number;
  会員?: { メール: string; 会員ID: string };
  受注: 足した受注[];
  回?: 予定の回;
  /** 016 の2回目: 1回目の回のあとに支払日時を書き直して決めた、2回目の予定の回 */
  二回目?: 予定の回 & { 支払日時: string; 書いた: string; 書いたms: number };
};
export type B0507の状態 = { 今回作った: boolean; 記録: B0507の記録 & { 作成完了ms: number; 回: 予定の回 }; ファイル: string };

const 状態 = new Map<string, B0507の状態>();

/** ケースから: そのケースの記録（シードを作っていなければ投げる） */
export function B0507の準備(番号: string): B0507の状態 {
  const s = 状態.get(番号);
  if (!s) throw new Error(`B05-07 ${番号} のシードをまだ作っていない`);
  return s;
}

/** 置き場の、作り終えた記録（ほかのケースのものも。予定の回が重ならないかを見る） */
export function B0507の記録一覧(): B0507の記録[] {
  return 記録のファイル一覧(置き場).map((f) => 記録を読む<B0507の記録>(f)).filter((r): r is B0507の記録 => r !== null && r.段階 === "作成済み");
}

/** その回（予定ms）に載るはずの E2E の受注（どのケースのものも。016 は2回目の予定も見る） */
export function その回に載るはずの受注(予定ms: number): { 番号: string; 受注: 足した受注 }[] {
  const out: { 番号: string; 受注: 足した受注 }[] = [];
  for (const r of B0507の記録一覧()) {
    const 回の予定 = [r.回?.予定ms, r.二回目?.予定ms].filter((x): x is number => typeof x === "number");
    if (!回の予定.includes(予定ms)) continue;
    for (const o of r.受注) if (o.載る) out.push({ 番号: r.番号, 受注: o });
  }
  return out;
}

/**
 * 注文番号（受注の注文番号の欄は11文字まで）: 「7」＋ケースの番号の末尾2桁（002 は「72」＋受注の並び）＋実行の印。
 * 正本の注文番号（B0507-ORDER-001-001 など）は11文字を超えるので、この形に読み替える。
 */
function 注文番号を作る(番号: string, i: number): string {
  const 頭 = 番号 === "002" ? `72${i}` : `7${番号.slice(-2)}`;
  return `${頭}${RUN_MARK}`.slice(0, 11);
}

/** 毎時10分の回のうち、ms から4分以上あとのいちばん近い回 */
function 次の回(ms: number): number {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 3_600_000) * 3_600_000 + 10 * 60_000;
  if (c < t) c += 3_600_000;
  return c;
}

/** 毎時6〜13分は、14分まで待つ（その時間の10分の回が流れ終えてから足す）。待ったミリ秒を返す */
async function 回のそばなら待つ(issue: (m: string) => void, 何を: string): Promise<number> {
  const 分 = new Date().getUTCMinutes();
  if (分 < 6 || 分 >= 14) return 0;
  const まで = Math.floor(Date.now() / 3_600_000) * 3_600_000 + 14 * 60_000;
  const ms = まで - Date.now();
  issue(`${何を}の前に、毎時10分の cron の回が流れ終えるのを待った（${日本時間の文(まで)} まで）`);
  await new Promise((r) => setTimeout(r, ms));
  return ms;
}

/** その回のひとつ前の回（予定の1時間前）が流れ終えていることを確かめる（61分前の受注を足す前） */
function 前の回が済んだか(予定ms: number): void {
  const 前 = 予定ms - 3_600_000;
  if (前 > Date.now()) throw new Error(`予定の回 ${日本時間の文(予定ms)} のひとつ前の回 ${日本時間の文(前)} がまだ来ていない`);
  const 回 = cronの実行(B0507_COMMAND, 前 - 60_000).filter((r) => Math.abs(r.開始ms - 前) < 120_000);
  if (回.length === 0) throw new Error(`ひとつ前の回 ${日本時間の文(前)} が cron の記録に無い（61分前の受注を足すと、その回に載るかが分からない）`);
  if (回.some((r) => r.終了ms === null)) throw new Error(`ひとつ前の回 ${日本時間の文(前)} がまだ流れている途中`);
}

/** 予定の回が、ほかのケースの記録と重ならないか（載らないことを見る回に、載る受注のある回を重ねない） */
function 回が重ならないか(d: { 番号: string; 種類: "載る" | "載らない" }, 予定ms: number): string | null {
  for (const r of B0507の記録一覧()) {
    if (r.番号 === d.番号) continue;
    const 予定 = [r.回?.予定ms, r.二回目?.予定ms].filter((x): x is number => typeof x === "number");
    if (!予定.includes(予定ms)) continue;
    if (d.種類 === "載らない" && r.受注.some((o) => o.載る)) return `${r.番号}（載る受注あり）`;
    if (d.種類 === "載る" && r.種類 === "載らない") return `${r.番号}（載らないことを見る回）`;
  }
  return null;
}

/** そのケースの記録のうち、作り終えてから2日以内のいちばん新しいもの。同じ起動で作る途中の記録があれば投げる */
function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0507の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0507の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0507の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B05-07 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員・受注は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && x.記録.回 && Date.now() - x.記録.作成完了ms < 使い回す日数 * 86_400_000)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

/** フロント本店の会員登録で会員を作り、本会員になったことを確かめて会員IDを控える（seeds/b02-02-cron.ts と同じ） */
export async function 会員を作る(browser: Browser, 前半: string, issue: (m: string) => void): Promise<{ mail: string; id: string }> {
  const mail = `${rc(前半)}@example.test`;
  const password = `Passw0rd!${前半}`;
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), { 姓: "試験会員", 名: "ポイント未反映", セイ: "シケンカイイン", メイ: "ポイントミハンエイ", メール: mail, パスワード: password });
  } finally {
    await context.close();
  }
  const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`会員 ${mail} を登録したが、会員一覧で本会員にならない（${st ?? "見つからない"}）`);
    return customerIdByEmail(page, mail);
  });
  issue(`会員 ${mail} をフロント本店の会員登録で登録し、本会員にした（会員ID ${id}）。受注の持ち主にする`);
  return { mail, id };
}

/** 準備の回: 会員と受注を作り、DB で状態を確かめて記録に残す */
async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0507の記録 & { 作成完了ms: number; 回: 予定の回 }> {
  const r: B0507の記録 = { シードID: d.シードID, 番号: d.番号, 種類: d.種類, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 受注: [] };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  const m = await 会員を作る(browser, `b0507-${d.番号}`, issue);
  r.会員 = { メール: m.mail, 会員ID: m.id };
  記録を書く(ファイル, r);
  // 予定の回を決める（毎時6〜13分は14分まで待つ）。足すのはこのあとすぐ
  await 回のそばなら待つ(issue, "受注を足す");
  const 予定ms = 次の回(Date.now());
  const 重なり = 回が重ならないか(d, 予定ms);
  if (重なり) throw new Error(`${d.シードID}: 予定の回 ${日本時間の文(予定ms)} に、ほかのケース ${重なり} が重なる。次の時間に流し直す（記録 ${ファイル} は作成中のまま）`);
  if (d.受注.some((o) => o.支払の分前 === 61)) 前の回が済んだか(予定ms);
  for (const o of d.受注) {
    const 支払ms = 予定ms - o.支払の分前 * 60_000;
    const 注文番号 = o.正本の注文番号 === null ? null : 注文番号を作る(d.番号, d.受注.indexOf(o));
    const 受注ID = B0507の受注を足す(m.id, {
      呼び名: `B0507-${o.呼び名}`, 注文番号, 購入金額合計: o.合計, 支払合計: o.支払, 備考: o.備考, 購入金額割引: o.割引,
      支払日時: new Date(支払ms).toISOString(), 欠品履歴: o.欠品, 論理削除: o.削除, 決済状態金額: o.決済金額,
    });
    r.受注.push({ 呼び名: o.呼び名, 正本の注文ID: o.正本の注文ID, 受注ID, 注文番号, 載る: o.載る, 支払日時: 日本時間の文(支払ms) });
    記録を書く(ファイル, r);
  }
  // DB で確かめる（読むだけ）: 値がシード表のとおりか、予定の回に抽出の条件を満たすのが「載る」受注だけか
  const ids = r.受注.map((o) => o.受注ID);
  const rows = B0507の受注の行(ids);
  const 違い: string[] = [];
  for (const o of d.受注) {
    const a = r.受注.find((x) => x.呼び名 === o.呼び名)!;
    const row = rows.find((x) => x.受注ID === a.受注ID);
    if (!row) { 違い.push(`受注 ${a.受注ID}（${o.呼び名}）が無い`); continue; }
    const want: [string, string, string][] = [
      ["対応状況", row.対応状況, "入金済み"], ["店舗ID", row.店舗ID, "1"], ["注文番号", row.注文番号, a.注文番号 ?? ""],
      ["購入金額合計", String(Number(row.購入金額合計)), String(o.合計)], ["支払合計", String(Number(row.支払合計)), String(o.支払)],
      ["購入金額割引", String(Number(row.購入金額割引)), String(o.割引)], ["備考", row.備考, o.備考 ?? "（NULL）"],
      ["支払日時", row.支払日時, a.支払日時], ["論理削除", row.削除日時 ? "あり" : "なし", o.削除 ? "あり" : "なし"],
      ["決済状態金額", row.決済状態金額, String(o.決済金額)], ["欠品履歴", row.欠品履歴, o.欠品 ? "1" : "0"],
    ];
    for (const [k, v, w] of want) if (v !== w) 違い.push(`受注 ${a.受注ID}（${o.呼び名}）の${k}が「${v}」（「${w}」のはず）`);
  }
  const 満たす = B0507の抽出の条件を満たす受注(ids, 予定ms + 5_000);
  const 載るはず = r.受注.filter((o) => o.載る).map((o) => o.受注ID).sort();
  if (JSON.stringify([...満たす].sort()) !== JSON.stringify(載るはず)) 違い.push(`予定の回 ${日本時間の文(予定ms)} に抽出の条件を満たす受注が ${満たす.join("・") || "なし"}（${載るはず.join("・") || "なし"} のはず）`);
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  if (Date.now() > 予定ms - 60_000) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${日本時間の文(予定ms)} の直前・後になった。次の時間に流し直す（記録 ${ファイル} は作成中のまま）`);
  r.段階 = "作成済み";
  r.回 = { 予定ms, 予定: 日本時間の文(予定ms) };
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0507の記録 & { 作成完了ms: number; 回: 予定の回 };
}

/** 016: 2回目の予定の回を決め、支払日時を書き直して記録に残す（1回目の回のあとに spec から呼ぶ） */
export async function B0507の二回目を用意する(番号: string, 書き直す: (受注ID: string, 印: string, 支払日時: string) => void): Promise<NonNullable<B0507の記録["二回目"]>> {
  const s = B0507の準備(番号);
  const issue = (m: string) => reportSeedIssue(s.記録.シードID, m);
  await 回のそばなら待つ(issue, "2回目のための支払日時の書き直し");
  let 予定ms = 次の回(Date.now());
  for (let i = 0; i < 3 && 回が重ならないか({ 番号, 種類: "載る" }, 予定ms); i++) 予定ms += 3_600_000;
  const 重なり = 回が重ならないか({ 番号, 種類: "載る" }, 予定ms);
  if (重なり) throw new Error(`2回目の予定の回 ${日本時間の文(予定ms)} に、ほかのケース ${重なり} が重なる`);
  const r = 記録を読む<B0507の記録>(s.ファイル);
  if (!r || r.段階 !== "作成済み") throw new Error(`${s.ファイル} の記録が読めない`);
  const 支払ms = 予定ms - 30 * 60_000;
  for (const o of r.受注) 書き直す(o.受注ID, r.実行の印, new Date(支払ms).toISOString());
  const 書いたms = Date.now();
  if (書いたms > 予定ms - 60_000) throw new Error(`2回目のための書き直しが予定の回 ${日本時間の文(予定ms)} の直前になった`);
  r.二回目 = { 予定ms, 予定: 日本時間の文(予定ms), 支払日時: 日本時間の文(支払ms), 書いた: 日本時間の文(書いたms), 書いたms };
  記録を書く(s.ファイル, r);
  s.記録.二回目 = r.二回目;
  return r.二回目;
}

/** ケース専用のシード（名前は coverage.mjs が define…Seed の第1引数の文字列で数えるため） */
function defineB0507Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B05-07 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B05-07-ENV"] }, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 40 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(d.番号, { 今回作った: false, 記録: 前.記録 as B0507の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回?.予定}。記録 ${path.basename(前.ファイル)}）で作った会員・受注を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(d.番号, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 会員・受注を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(d.番号)!.記録;
    issue("シード表の「DBシードで同じ専用IDの受注…を削除してから登録」は、決め打ちの注文IDを使わず、印つきの会員の受注を新しく足すことに読み替えた（何も消さない）。"
      + `受注は本店（店舗ID 1）の入金済みで、決済状態（ソニーペイメント）は状態 1・金額をシード表の値にした。注文番号の欄は11文字までなので、正本の注文番号（B0507-ORDER-…）は「7＋ケースの番号＋実行の印（${r.実行の印}）」に読み替えた: `
      + r.受注.map((o) => `${o.呼び名}=${o.注文番号 ?? "（NULL）"}`).join("・"));
    issue(`支払日時の「シード投入時に取得したDB現在日時の30分前・61分前」は、予定の cron の回（${r.回.予定}）の30分前・61分前に読み替えた（バッチは実行の時点から1時間前までを見るため）: `
      + r.受注.map((o) => `${o.呼び名}（受注ID ${o.受注ID}）=${o.支払日時}`).join("・"));
    issue("シード表の「本シード外で抽出条件を満たす受注は支払日時を61分より前にする」は、ほかの方の受注を書き換えることになるので行わない（その回に届いたメールで、ほかの方の受注が載ったかを見る）");
    // シード表に「控える」呼び名は無い（決め打ちの注文IDを使う正本）。振られた受注ID・会員IDは記録に残し、テストは記録から読む（lib/seeds.ts の検査で、表に無い呼び名は控えない）
  });
}

defineSeed("S-B05-07-ENV", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 予定 = cronの予定(B0507_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab にポイント利用未反映チェック（${B0507_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  if (B0507を手で流す実行か()) {
    issue(`正本の「B05-07の定期起動を停止し、テスト用SMTPサービスを起動する」は、共有の開発環境で定期起動（crontab の行「${予定[0]}」。読むだけ）を止めず、`
      + "cron の回（毎時10分）の前後（毎時5〜15分）を避けて、バッチサーバーで引数なしで1回手で流すことに読み替えた（依頼者 2026-12-11「すべておすすめで」）。メールはバッチサーバーから開発環境のメールの受け口（mailcatcher）に届く");
    return;
  }
  issue(`正本の「定期起動を停止し、テスト用SMTPサービスを起動する」は、共有の開発環境で定期起動を止めず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つことに読み替えた`
    + "（依頼者 2026-12-03）。E2E からはバッチを流さない。メールはバッチサーバーから開発環境のメールの受け口（mailcatcher）に届く");
});

defineSeed("S-B05-07-CONFIG", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  if (B0507を手で流す実行か()) {
    issue("≪共有の設定≫ 正本の「開始時にポイント利用が反映されない決済の送信先メールアドレスを設定する（005 は2件のカンマ区切り・006 は空）」は、手順1でバッチを手で流す直前に、"
      + "追加システム設定のその1行の値だけを DB で書き換え、流し終えたらすぐ元の値へ戻すことに読み替えた（依頼者 2026-12-10「DB直接操作…実行可能」・12/11「すべておすすめで」。e2e/db/option_rewrite.ts）。"
      + "005 の2件の宛先は、正本のアドレスに実行の印を付けた example.test のアドレスにした");
    return;
  }
  const 宛先 = B0507の通知先();
  if (宛先.length === 0) throw new Error("追加システム設定の「ポイント利用が反映されない決済の送信先メールアドレス」が空（通知メールが送られない）。共有の設定は書き換えないので流せない");
  issue(`≪共有の設定≫ 追加システム設定の「ポイント利用が反映されない決済の送信先メールアドレス」は書き換えず、今の値（宛先 ${宛先.length} 件。アドレスは出さない）に読み替えた`
    + "（正本の admin-b0507-…@example.test の代わり）");
});

defineSeed("S-B05-07-SHOP", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const b = 店舗基本情報();
  issue(`≪共有の設定≫ 店舗基本情報は書き換えず（全員が使う1件だけの設定）、正本の店名「B05-07試験店」・from-b0507@example.test・reply-b0507@example.test・return-b0507@example.test を、`
    + `今の店舗基本情報（1番）の店名「${b.店名}」・送信元・返信先・送信エラー通知メールアドレスに読み替えた`);
});

/** 受信箱のシード（名前は coverage.mjs が define…Seed の第1引数の文字列で数えるため、1つずつ書く） */
function defineB0507MailboxSeed(シードID: string): void {
  defineSeed(シードID, async () => {
    reportSeedIssue(シードID, "メールの受け口（mailcatcher）は全員の共有なので消さない。正本の「受信箱を空にする」は、予定の cron の回の前後（開始の5秒前〜終了の60秒後）に届いたメールだけを見ることに読み替えた");
  });
}
defineB0507MailboxSeed("S-B05-07-MAILBOX-001");
defineB0507MailboxSeed("S-B05-07-MAILBOX-002");
defineB0507MailboxSeed("S-B05-07-MAILBOX-004");
defineB0507MailboxSeed("S-B05-07-MAILBOX-011");
defineB0507MailboxSeed("S-B05-07-MAILBOX-015");
defineB0507MailboxSeed("S-B05-07-MAILBOX-016");

defineB0507Seed("S-B05-07-BASE-001");
defineB0507Seed("S-B05-07-MATRIX-002");
defineB0507Seed("S-B05-07-BASE-004");
defineB0507Seed("S-B05-07-ZERO-011");
defineB0507Seed("S-B05-07-BASE-015");
defineB0507Seed("S-B05-07-BASE-016");
