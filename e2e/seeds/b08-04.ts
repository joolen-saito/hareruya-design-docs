/**
 * B08-04 必須項目が空欄の会員発生通知のシード（cron の回を待つ形）。正本: cases/B08-04_seed_data.tsv の
 * S-B08-04-DB・MAIL・FIELD-001・POSTAL-003・FULL-004・WITHDRAW-005・NONE-006・DEST-007・SUBJECT-008・LINE-009・LAYOUT-010・NULLTXT-011・COUNT-012・NOUPDATE-014・SENDER-019。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:customer:check-blank-required-item）は、バッチサーバーの cron が毎日 4:05 に流す。E2E からは流さない。
 *   バッチは、その時点で必須項目が空欄の稼働中の会員を全員、1通のメールに並べる（ほかの方の会員も載る。12/02 の回は約1万4千人）。
 * - 準備の回: シード表のとおりに会員を作る。フロント本店の会員登録で登録し（国は日本）、管理画面の会員編集で住所3を入れ・国を「選択してください」に戻し・
 *   郵便番号を空にする。画面で指定できない都道府県・電話番号・住所1・住所2は、画面の操作を終えたあとに DB で未設定（NULL）にする（E2E の会員の行だけ）。
 *   退会者は管理画面の会員一覧で削除する（E2E の会員だけ）。記録 .runs/b0804_cron/<番号>_<作り始めた時刻>.json。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（作り終えてから4日以内のいちばん新しいもの）を使い回す。予定の回（次の 4:05）が流れ終えたことを /var/log/cron（読むだけ）で確かめ、
 *   その回の前後に届いたメールを見る。
 *
 * 共有の設定・ほかの方のデータは書き換えない:
 * - 正本の「試験DBをインストール機能で作り直し、ほかの会員が0件」は行わない（共有の開発環境の DB を消すことになる）。ほかの方の会員もメールに載るので、
 *   E2E の会員が載るか・載らないかと、その会員の行だけを見る。
 * - 正本の送信先（it_common@hareruyamtg.com）は、追加システム設定の今の値に読み替える（S-B08-04-MAIL）。
 * - 正本の「国マスタの日本」は、国マスタの今の名前（開発環境は「Japan」）に読み替える。
 * - 正本の会員のメールアドレス（b0804-…@example.test）には実行の印を付ける。姓・名・住所・電話番号は正本の値のまま。
 */
import { Browser, Page, test } from "@playwright/test";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { B0804の会員の行, B0804の項目, B0804の項目を空にする, B0804の通知先 } from "../db/b08_04";
import { 店舗基本情報 } from "../db/b02_04_batch";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { adminUrl, hideDebugToolbar, withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { M08CustomerEditPage } from "../pages/admin/m08_customer_edit";
import { M08CustomerListPage } from "../pages/admin/m08_customer_list";
import { registerFrontMember } from "../pages/front/member_entry";
import { defineSeed } from "./current_seed";

export const B0804_COMMAND = "eccube:customer:check-blank-required-item";
export const B0804_件名 = "必須項目が空欄である会員の存在を通知するメール";
const 置き場 = 記録の場所("b0804_cron");
const 使い回す日数 = 4;
const 予定までの最短ms = 10 * 60_000;
const 日ms = 86_400_000;

type 会員の定め = { 呼び名: string; 連番: string; 空にする: B0804の項目[]; 退会: boolean; 載る: boolean };
type 定め = { シードID: string; 番号: string; 会員: 会員の定め[] };
const 会員 = (呼び名: string, 連番: string, 空にする: B0804の項目[], o: Partial<会員の定め> = {}): 会員の定め => ({ 呼び名, 連番, 空にする, 退会: false, 載る: 空にする.length > 0, ...o });

const 定め一覧: 定め[] = [
  { シードID: "S-B08-04-FIELD-001", 番号: "001", 会員: [
    会員("001A", "01", ["国"]), 会員("001B", "02", ["都道府県"]), 会員("001C", "03", ["電話番号1"]), 会員("001D", "04", ["電話番号2"]),
    会員("001E", "05", ["電話番号3"]), 会員("001F", "06", ["住所1"]), 会員("001G", "07", ["住所2"]), 会員("001H", "08", ["住所3"]),
  ] },
  { シードID: "S-B08-04-POSTAL-003", 番号: "003", 会員: [会員("003", "01", ["郵便番号"])] },
  { シードID: "S-B08-04-FULL-004", 番号: "004", 会員: [会員("004A", "01", []), 会員("004B", "02", ["住所3"])] },
  { シードID: "S-B08-04-WITHDRAW-005", 番号: "005", 会員: [会員("005A", "01", ["住所3"]), 会員("005B", "02", ["住所3"], { 退会: true, 載る: false })] },
  { シードID: "S-B08-04-NONE-006", 番号: "006", 会員: [会員("006", "01", [])] },
  { シードID: "S-B08-04-DEST-007", 番号: "007", 会員: [会員("007", "01", ["住所3"])] },
  { シードID: "S-B08-04-SUBJECT-008", 番号: "008", 会員: [会員("008", "01", ["住所3"])] },
  { シードID: "S-B08-04-LINE-009", 番号: "009", 会員: [会員("009", "01", ["住所3"])] },
  { シードID: "S-B08-04-LAYOUT-010", 番号: "010", 会員: [会員("010", "01", ["住所3"])] },
  { シードID: "S-B08-04-NULLTXT-011", 番号: "011", 会員: [会員("011", "01", ["国", "都道府県", "住所1"])] },
  { シードID: "S-B08-04-COUNT-012", 番号: "012", 会員: [会員("012A", "01", ["住所3"]), 会員("012B", "02", ["電話番号1"]), 会員("012C", "03", ["住所1"])] },
  { シードID: "S-B08-04-NOUPDATE-014", 番号: "014", 会員: [会員("014", "01", ["住所3"])] },
  { シードID: "S-B08-04-SENDER-019", 番号: "019", 会員: [会員("019", "01", ["住所3"])] },
];

export type 作った会員 = { 呼び名: string; 会員ID: string; メール: string; 姓: string; 空にした: B0804の項目[]; 退会: boolean; 載る: boolean };
export type 予定の回 = { 予定ms: number; 予定: string };
export type B0804の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 会員: 作った会員[]; 回?: 予定の回;
  /** 014: 準備の終わりに読んだ住所3と姓 */
  実行前?: { 読んだ: string; 住所3: string; 姓: string };
};
export type B0804の状態 = { 今回作った: boolean; 記録: B0804の記録 & { 作成完了ms: number; 回: 予定の回 }; ファイル: string };
const 状態 = new Map<string, B0804の状態>();

export function B0804の準備(番号: string): B0804の状態 {
  const s = 状態.get(番号);
  if (!s) throw new Error(`B08-04 ${番号} のシードをまだ作っていない`);
  return s;
}

/** 毎日 4:05（日本時間）の回のうち、ms から10分以上あとのいちばん近い回 */
function 次の回(ms: number): number {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 19 * 3_600_000 + 5 * 60_000; // 日本時間の 4:05 は UTC の 19:05
  if (c < t) c += 日ms;
  return c;
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0804の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0804の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0804の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B08-04 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && x.記録.回 && Date.now() - x.記録.作成完了ms < 使い回す日数 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

const パスワード = (番号: string, 連番: string) => `Passw0rd!b0804${番号}${連番}`;
/** 画面（管理画面の会員編集）で未設定にする項目。シード表のとおり、国は「選択してください」に戻し、郵便番号は2つの欄を両方とも空にする */
const 画面で空にする: B0804の項目[] = ["国", "郵便番号"];
/** DB で未設定にする項目（シード表「画面で指定できないためDBへ直接設定する」。画面での登録・編集をすべて終えたあとに行う） */
const DBで空にする: B0804の項目[] = ["都道府県", "電話番号1", "電話番号2", "電話番号3", "住所1", "住所2"];

/** フロント本店の会員登録で会員を作る（国は日本。姓・名・住所・電話番号は正本の値。何人目かは連番） */
async function フロントで登録する(browser: Browser, d: 定め, m: 会員の定め): Promise<{ mail: string; 姓: string }> {
  const n = d.番号;
  const mail = `${rc(`b0804-${n}-${m.連番}`)}@example.test`;
  const k = Number(m.連番); // 何人目（正本の S1・N1・A11・A12・電話 080-40nn-0001 の「1」）
  const 姓 = `B0804-${n}-S${k}`;
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), {
      姓, 名: `B0804-${n}-N${k}`, セイ: "シケン", メイ: "カイイン", メール: mail, パスワード: パスワード(n, m.連番),
      // 011 は、都道府県・住所1が必須で空にできないので仮の値（住所1は「仮住所1」）を入れる（シード表）
      詳細: { 郵便番号1: "160", 郵便番号2: "0022", 都道府県: "東京都", 住所1: n === "011" ? "仮住所1" : `B0804-${n}-A${k}1`, 住所2: `B0804-${n}-A${k}2`, 電話: ["080", `40${n.slice(-2)}`, String(k).padStart(4, "0")] },
    });
  } finally {
    await context.close();
  }
  return { mail, 姓 };
}

/** 管理画面の会員編集で、住所3を入れ、国・郵便番号をシード表のとおり空にして「登録」する（シード表「会員一覧のその行のお名前を押して会員の編集画面を開き…」） */
async function 会員編集で直す(page: Page, 会員ID: string, 住所3: string | null, 空にする: B0804の項目[]): Promise<string[]> {
  const e = new M08CustomerEditPage(page);
  const st = await e.open(会員ID);
  if (st !== 200) throw new Error(`会員ID ${会員ID} の会員編集画面の応答が ${st}`);
  const した: string[] = [];
  if (住所3 !== null) { await e.set("address][addr03", 住所3); した.push(`住所3に ${住所3}`); }
  if (空にする.includes("国")) { await e.値で選ぶ("country", ""); した.push("国を「選択してください」"); }
  if (空にする.includes("郵便番号")) { await e.set("postalCode][postalCode01", ""); await e.set("postalCode][postalCode02", ""); した.push("郵便番号の2つの欄を空"); }
  await e.登録する();
  const ok = await e.成功メッセージ();
  if (!ok || !/保存しました/.test(ok)) throw new Error(`会員ID ${会員ID} の会員編集で「登録」を押したが「保存しました」と出ない（${した.join("・")}。出た文: ${ok ?? "なし"}／エラー: ${(await e.エラー文()).join(" / ") || "なし"}）`);
  return した;
}

/** 管理画面の会員一覧で、会員をメールアドレスで検索して「削除」する（シード表「会員一覧のその行のメニューから『削除』を選び…」。E2E が作った会員だけ） */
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

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0804の状態["記録"]> {
  const r: B0804の記録 = { シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 会員: [] };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const m of d.会員) {
      const c = await フロントで登録する(browser, d, m);
      const st = await customerStateByEmail(page, c.mail);
      if (st !== "本会員" && st !== "仮会員") throw new Error(`会員 ${c.mail} を登録したが、会員一覧に出ない（${st ?? "見つからない"}）`);
      const id = await customerIdByEmail(page, c.mail);
      r.会員.push({ 呼び名: m.呼び名, 会員ID: id, メール: c.mail, 姓: c.姓, 空にした: m.空にする, 退会: m.退会, 載る: m.載る });
      記録を書く(ファイル, r);
      issue(`会員 ${m.呼び名}: ${c.mail} をフロント本店の会員登録で登録した（会員ID ${id}・姓 ${c.姓}・会員一覧で ${st}）`);
      // 住所3は会員登録の画面に欄が出ない（国が日本のとき）。住所3が設定済みの会員と、国・郵便番号を空にする会員は、管理画面の会員編集で直す
      const 住所3 = m.空にする.includes("住所3") ? null : `B0804-${d.番号}-A${Number(m.連番)}3`;
      const 画面で = m.空にする.filter((k) => 画面で空にする.includes(k));
      if (住所3 !== null || 画面で.length) issue(`会員 ${m.呼び名}（会員ID ${id}）: 管理画面の会員編集で ${(await 会員編集で直す(page, id, 住所3, 画面で)).join("・")} にして「登録」し、「保存しました」を見た`);
      if (m.退会) { await 会員一覧で削除する(page, id, c.mail); issue(`会員 ${m.呼び名}（会員ID ${id}）: 管理画面の会員一覧で削除し、「削除しました」を見た（退会者フラグが有効になる）`); }
    }
  });
  // 画面での登録・編集をすべて終えたあとに、画面で空にできない項目を DB で未設定（NULL）にする
  for (const x of r.会員) {
    const DBで = x.空にした.filter((k) => DBで空にする.includes(k));
    if (!DBで.length) continue;
    B0804の項目を空にする(x.会員ID, RUN_MARK, DBで);
    issue(`会員 ${x.呼び名}（会員ID ${x.会員ID}）: ${DBで.join("・")} を DB で未設定（NULL）にした（画面で指定できない。シード表のとおり）`);
  }
  // DB で確かめる（読むだけ）
  const rows = B0804の会員の行(r.会員.map((x) => x.会員ID));
  const 違い: string[] = [];
  const 項目の値 = (row: (typeof rows)[number], k: B0804の項目): string => ({
    国: row.国, 都道府県: row.都道府県, 電話番号1: row.電話番号1, 電話番号2: row.電話番号2, 電話番号3: row.電話番号3, 住所1: row.住所1, 住所2: row.住所2, 住所3: row.住所3, 郵便番号: row.郵便番号,
  })[k];
  const 全部: B0804の項目[] = ["国", "都道府県", "電話番号1", "電話番号2", "電話番号3", "住所1", "住所2", "住所3", "郵便番号"];
  for (const x of r.会員) {
    const row = rows.find((y) => y.会員ID === x.会員ID);
    if (!row) { 違い.push(`会員 ${x.会員ID}（${x.呼び名}）が無い`); continue; }
    for (const k of 全部) {
      const 空 = 項目の値(row, k) === "（NULL）" || 項目の値(row, k) === "";
      if (x.空にした.includes(k) !== 空) 違い.push(`会員 ${x.会員ID}（${x.呼び名}）の${k}が「${項目の値(row, k)}」（${x.空にした.includes(k) ? "未設定" : "設定済み"}のはず）`);
    }
    if ((row.削除フラグ === "1") !== x.退会) 違い.push(`会員 ${x.会員ID}（${x.呼び名}）の退会者フラグ（削除フラグ）が ${row.削除フラグ}（${x.退会 ? "1" : "0"} のはず）`);
  }
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  const 予定ms = 次の回(Date.now());
  r.回 = { 予定ms, 予定: 日本時間の文(予定ms) };
  if (d.番号 === "014") { const row = rows[0]; r.実行前 = { 読んだ: 日本時間の文(Date.now()), 住所3: row.住所3, 姓: row.姓 }; }
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0804の状態["記録"];
}

function 控える(r: B0804の記録, notes: Notes): void {
  for (const x of r.会員) notes.set(`〔会員ID-B0804-${x.呼び名}〕`, x.会員ID);
}

function defineB0804Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B08-04 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B08-04-DB"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 40 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(d.番号, { 今回作った: false, 記録: 前.記録 as B0804の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回?.予定}。記録 ${path.basename(前.ファイル)}）で作った会員を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(d.番号, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 会員を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(d.番号)!.記録;
    issue(`未設定（NULL）の項目: ${r.会員.map((x) => `${x.呼び名}（会員ID ${x.会員ID}）=${x.空にした.join("・") || "なし"}${x.退会 ? "・会員一覧で削除（退会者）" : ""}`).join("／")}`);
    issue("シード表の「確認メールのURLを開く本会員への切り替えは行わない」は、会員登録の共通の部品が仮会員を本登録のメールで本会員にするので、そのまま本会員になることがある。"
      + "バッチは会員の状態（仮会員・本会員）を見ない（CustomerRepository::getBlankRequiredItemCustomers の条件は退会者フラグと項目の未設定だけ）ので、結果に関わらない");
    issue(`会員のメールアドレスは、正本の値に実行の印（${r.実行の印}）を付けた（例 ${r.会員[0]?.メール}）。姓・名・住所・電話番号は正本の値のまま`);
    控える(r, notes);
  });
}

defineSeed("S-B08-04-DB", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 予定 = cronの予定(B0804_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab に必須項目が空欄の会員発生通知（${B0804_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  issue(`正本の「試験DBをインストール機能で作り直し、ほかの会員が0件」は行わない（共有の開発環境の DB を消すことになる）。ほかの方の会員もメールに載るので、E2E の会員の行だけを見る。`
    + `バッチは手で起動せず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）`);
});

defineSeed("S-B08-04-MAIL", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  if (!B0804の通知先()) throw new Error("追加システム設定の「必須項目が空欄である会員送信メールアドレス」が空（通知メールが送られない）。共有の設定は書き換えないので流せない");
  issue("≪共有の設定≫ 追加システム設定の「必須項目が空欄である会員送信メールアドレス」は書き換えず、今の値（アドレスは出さない）に読み替えた（正本の it_common@hareruyamtg.com の代わり）。"
    + "メールの受け口（mailcatcher）は消さず、予定の cron の回の前後に届いたメールだけを見る");
  const b = 店舗基本情報();
  issue(`送信元は店舗基本情報を書き換えず、今の店舗基本情報（1番）の店名「${b.店名}」・送信元で確かめる`);
});

defineB0804Seed("S-B08-04-FIELD-001");
defineB0804Seed("S-B08-04-POSTAL-003");
defineB0804Seed("S-B08-04-FULL-004");
defineB0804Seed("S-B08-04-WITHDRAW-005");
defineB0804Seed("S-B08-04-NONE-006");
defineB0804Seed("S-B08-04-DEST-007");
defineB0804Seed("S-B08-04-SUBJECT-008");
defineB0804Seed("S-B08-04-LINE-009");
defineB0804Seed("S-B08-04-LAYOUT-010");
defineB0804Seed("S-B08-04-NULLTXT-011");
defineB0804Seed("S-B08-04-COUNT-012");
defineB0804Seed("S-B08-04-NOUPDATE-014");
defineB0804Seed("S-B08-04-SENDER-019");
