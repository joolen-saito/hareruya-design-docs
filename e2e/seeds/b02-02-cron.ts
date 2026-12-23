/**
 * B02-02 入荷通知キャンセルのシード（cron の回を待つ形）。正本: cases/B02-02_seed_data.tsv の S-B02-02-BATCH-ENV・
 * S-B02-02-PRODUCT-UNIT-001・S-B02-02-CLASS-UNIT-002・S-B02-02-PUBLIC-003・S-B02-02-RERUN-004。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:cancel-product-request）は、バッチサーバーの cron が毎日 3:00 に流す。E2E からは流さない。
 * - 準備の回: ケースのシードが会員・商品・入荷通知依頼を画面で作り、公開ステータスを変え、作ったものを
 *   .runs/b0202_cron/<シードID>_<作り始めた時刻>.json に残す。spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（作り終えてから14日以内の、いちばん新しいもの）を使い回す（作り直さない）。spec の手順1で、準備のあとに
 *   cron が流れたことをバッチサーバーの /var/log/cron（読むだけ）で確かめる。
 * - 作り直すときは、記録のファイルを別の名前へ移す（手で。ファイルは消さない）。
 *
 * 作り方（シード表の投入方法の順。読み替えは注記に残す）:
 * 1. 会員: フロント本店の会員登録で登録して本会員にし、管理画面の会員一覧で会員IDを控える（メールアドレスに実行の印）。
 * 2. 商品: グッズ商品CSV登録で作り、商品規格を公開にする（seeds/f03-07.ts の createProducts。商品名・商品コードに実行の印）。
 *    シード表の「商品登録画面で登録」「商品規格登録画面で登録」は、グッズ商品CSV登録で商品と商品規格（在庫0・高額商品コード空）を作ることに読み替える。
 *    商品単位の依頼を作る商品は、既存のカードを指定する（「まとめて入荷通知」はカードを指定した商品の詳細にだけ出る）。
 * 3. 入荷通知依頼: 会員でフロント本店にログインし、商品詳細の「まとめて入荷通知」（商品単位）か、商品規格の通知ボタン（商品規格単位）を押す
 *    （seeds/f03-07.ts の requestAs）。依頼IDは画面に出ないので、DB を読んで控える。
 * 4. 公開ステータス: 管理画面の商品登録編集・商品規格登録編集で変えて登録する（pages/admin/b02_02_status.ts）。
 * 5. DB で（読むだけ）、商品・商品規格の公開ステータスと、依頼の商品・商品規格・言語・削除日時がシード表のとおりであることを確かめる。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { 依頼の行, 公開ステータス, 日本語の言語ID } from "../db/b02_02_cron";
import { 規格の依頼ID, 商品単位の依頼ID } from "../db/f03_07";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { 商品の公開ステータスを変える, 商品規格の公開ステータスを変える, 公開ステータス as 公開の状態 } from "../pages/admin/b02_02_status";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail } from "../pages/admin/f03_07_restock";
import { registerFrontMember } from "../pages/front/member_entry";
import { defineSeed } from "./current_seed";
import { createProducts, requestAs, 依頼の定義 } from "./f03-07";

export const B0202_COMMAND = "eccube:cancel-product-request";
const 置き場 = 記録の場所("b0202_cron");
/** 記録を使い回す日数（cron の記録 /var/log/cron は週ごとに回り、直近2つまで読む） */
const 使い回す日数 = 14;

type 商品の定め = { 呼び名: string; 正本の商品名: string; カード: boolean; 商品の公開: 公開の状態; 規格の公開: 公開の状態 };
type 依頼の定め = { 呼び名: string; 商品: string; 単位: "商品" | "商品規格" };
type 定め = { シードID: string; 番号: string; 商品: 商品の定め[]; 依頼: 依頼の定め[] };

const 定め一覧: 定め[] = [
  { シードID: "S-B02-02-PRODUCT-UNIT-001", 番号: "001",
    商品: [
      { 呼び名: "001A", 正本の商品名: "B0202-001商品A", カード: true, 商品の公開: "非公開", 規格の公開: "公開" },
      { 呼び名: "001B", 正本の商品名: "B0202-001商品B", カード: true, 商品の公開: "廃止", 規格の公開: "公開" },
    ],
    依頼: [{ 呼び名: "001A", 商品: "001A", 単位: "商品" }, { 呼び名: "001B", 商品: "001B", 単位: "商品" }] },
  { シードID: "S-B02-02-CLASS-UNIT-002", 番号: "002",
    商品: [
      { 呼び名: "002A", 正本の商品名: "B0202-002商品A", カード: false, 商品の公開: "公開", 規格の公開: "非公開" },
      { 呼び名: "002B", 正本の商品名: "B0202-002商品B", カード: false, 商品の公開: "公開", 規格の公開: "廃止" },
      { 呼び名: "002C", 正本の商品名: "B0202-002商品C", カード: false, 商品の公開: "非公開", 規格の公開: "公開" },
      { 呼び名: "002D", 正本の商品名: "B0202-002商品D", カード: false, 商品の公開: "廃止", 規格の公開: "公開" },
    ],
    依頼: ["A", "B", "C", "D"].map((x) => ({ 呼び名: `002${x}`, 商品: `002${x}`, 単位: "商品規格" as const })) },
  { シードID: "S-B02-02-PUBLIC-003", 番号: "003",
    商品: [
      { 呼び名: "003A", 正本の商品名: "B0202-003商品A", カード: true, 商品の公開: "公開", 規格の公開: "公開" },
      { 呼び名: "003B", 正本の商品名: "B0202-003商品B", カード: false, 商品の公開: "公開", 規格の公開: "公開" },
    ],
    依頼: [{ 呼び名: "003A", 商品: "003A", 単位: "商品" }, { 呼び名: "003B", 商品: "003B", 単位: "商品規格" }] },
  { シードID: "S-B02-02-RERUN-004", 番号: "004",
    商品: [{ 呼び名: "004", 正本の商品名: "B0202-004商品", カード: true, 商品の公開: "非公開", 規格の公開: "公開" }],
    依頼: [{ 呼び名: "004", 商品: "004", 単位: "商品" }] },
];

export type 作った商品 = { 呼び名: string; 商品ID: string; 商品規格ID: string; 商品名: string; 商品コード: string; 商品の公開: 公開の状態; 規格の公開: 公開の状態 };
export type 作った依頼 = { 呼び名: string; 依頼ID: string; 単位: "商品" | "商品規格"; 商品ID: string; 商品規格ID: string };
/** 004 の手順2（1回目の cron のあと・2回目の前に読んだ削除日時） */
export type 観測 = { 読んだms: number; 読んだ: string; 削除日時: string; 削除日時ms: number | null };
export type B0202の記録 = {
  シードID: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number;
  会員?: { メール: string; 会員ID: string };
  商品: 作った商品[]; 依頼: 作った依頼[];
  観測?: Record<string, 観測>;
};
export type B0202の状態 = { 今回作った: boolean; 記録: B0202の記録 & { 作成完了ms: number }; ファイル: string };

const 状態 = new Map<string, B0202の状態>();

/** ケースから: そのシードの記録（シードを作っていなければ投げる） */
export function B0202の準備(シードID: string): B0202の状態 {
  const s = 状態.get(シードID);
  if (!s) throw new Error(`${シードID} のシードをまだ作っていない`);
  return s;
}

/** 004 の手順2で読んだ削除日時を記録に残す（1回目の cron のあと・2回目の前だけ） */
export function B0202の観測を残す(シードID: string, 依頼ID: string, v: 観測): void {
  const s = B0202の準備(シードID);
  const r = 記録を読む<B0202の記録>(s.ファイル);
  if (!r || r.段階 !== "作成済み") throw new Error(`${s.ファイル} の記録が読めない`);
  r.観測 = { ...(r.観測 ?? {}), [依頼ID]: v };
  記録を書く(s.ファイル, r);
  s.記録.観測 = r.観測;
}

/**
 * いま使う記録より前に同じシードで作り、1回目の cron のあとに削除日時を読んで残してある依頼（いちばん新しい1件。無ければ null）。
 * 004 の「再実行しても変わらない」を、2回目の cron を翌日まで待たずに確かめるために使う（依頼者 2026-12-23「今実行して」）
 */
export function B0202の前の観測(シードID: string): { ファイル: string; 依頼: 作った依頼; 観測: 観測; 作成完了: string } | null {
  const 今 = B0202の準備(シードID);
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${シードID}_`) && path.basename(f) !== path.basename(今.ファイル))
    .map((f) => ({ f, r: 記録を読む<B0202の記録>(f) }))
    .filter((x) => x.r?.段階 === "作成済み" && (x.r.作成完了ms ?? Infinity) < 今.記録.作成完了ms && x.r.依頼.length === 1 && !!x.r.観測?.[x.r.依頼[0].依頼ID]?.削除日時)
    .sort((a, b) => (b.r!.作成完了ms ?? 0) - (a.r!.作成完了ms ?? 0));
  const x = all[0];
  return x ? { ファイル: x.f, 依頼: x.r!.依頼[0], 観測: x.r!.観測![x.r!.依頼[0].依頼ID], 作成完了: x.r!.作成完了 ?? "" } : null;
}

/** そのシードの記録のうち、作り終えてから14日以内のいちばん新しいもの。同じ起動で作る途中の記録があれば投げる */
function 使える記録(シードID: string, issue: (m: string) => void): { ファイル: string; 記録: B0202の記録 & { 作成完了ms: number } } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${シードID}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0202の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0202の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`${シードID}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの商品・依頼は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() - x.記録.作成完了ms < 使い回す日数 * 86_400_000)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  const top = 済み[0];
  return top ? { ファイル: top.ファイル, 記録: top.記録 as B0202の記録 & { 作成完了ms: number } } : null;
}

type 会員 = { mail: string; password: string; id: string };

/** フロント本店の会員登録で会員を作り、本会員になったことを確かめて会員IDを控える */
async function 会員を作る(browser: Browser, 前半: string, issue: (m: string) => void): Promise<会員> {
  const mail = `${rc(前半)}@example.test`;
  const password = `Passw0rd!${前半}`;
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), { 姓: "試験会員", 名: "入荷通知", セイ: "シケンカイイン", メイ: "ニュウカツウチ", メール: mail, パスワード: password });
  } finally {
    await context.close();
  }
  const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`会員 ${mail} を登録したが、会員一覧で本会員にならない（${st ?? "見つからない"}）`);
    return customerIdByEmail(page, mail);
  });
  issue(`会員 ${mail} をフロント本店の会員登録で登録し、本会員にした（会員ID ${id}）`);
  return { mail, password, id };
}

/** 準備の回: 会員・商品・依頼を作り、公開ステータスを変え、DB で状態を確かめて記録に残す */
async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0202の記録 & { 作成完了ms: number }> {
  const r: B0202の記録 = { シードID: d.シードID, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 商品: [], 依頼: [] };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  const m = await 会員を作る(browser, `b0202-${d.番号}`, issue);
  r.会員 = { メール: m.mail, 会員ID: m.id };
  記録を書く(ファイル, r);
  // 商品（グッズ商品CSV登録で1回。商品単位の依頼を作る商品は既存のカードを指定する）
  const made = await createProducts(browser, `${d.シードID}-${RUN_MARK}`, d.商品.map((p) => ({ name: p.正本の商品名, classes: [{ code: `B0202-${p.呼び名}` }], card: p.カード })), issue);
  d.商品.forEach((p, i) => r.商品.push({
    呼び名: p.呼び名, 商品ID: made[i].productId, 商品規格ID: made[i].classIds[0], 商品名: rc(p.正本の商品名), 商品コード: rc(`B0202-${p.呼び名}`),
    商品の公開: p.商品の公開, 規格の公開: p.規格の公開,
  }));
  記録を書く(ファイル, r);
  // 入荷通知依頼（フロント本店で会員が押す）
  const 商品 = (呼び名: string) => { const i = d.商品.findIndex((p) => p.呼び名 === 呼び名); if (i < 0) throw new Error(`${d.シードID}: 商品 ${呼び名} の定めが無い`); return made[i]; };
  const items: 依頼の定義[] = d.依頼.map((q) => (q.単位 === "商品" ? { product: 商品(q.商品), bulk: true } : { product: 商品(q.商品), classIndex: 0 }));
  await requestAs(browser, m, items, d.シードID, issue);
  for (const q of d.依頼) {
    const p = r.商品.find((x) => x.呼び名 === q.商品)!;
    const id = q.単位 === "商品" ? 商品単位の依頼ID(m.id, p.商品ID) : 規格の依頼ID(m.id, p.商品規格ID);
    if (!id) throw new Error(`${d.シードID}: 会員ID ${m.id} の${q.単位}単位の入荷通知依頼（商品 ${p.商品コード}）が DB に見つからない`);
    r.依頼.push({ 呼び名: q.呼び名, 依頼ID: id, 単位: q.単位, 商品ID: p.商品ID, 商品規格ID: p.商品規格ID });
  }
  記録を書く(ファイル, r);
  // 公開ステータスを変える（商品規格→商品の順。シード表の順と同じ）
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    // 今の値（DB を読むだけ）と違うものだけ変える
    for (const p of r.商品) {
      if (公開ステータス(p.商品ID, p.商品規格ID).商品規格 !== p.規格の公開) await 商品規格の公開ステータスを変える(page, p.商品ID, p.商品規格ID, p.規格の公開, `${d.シードID}: 商品規格 ${p.商品コード}`, issue);
    }
    for (const p of r.商品) {
      if (公開ステータス(p.商品ID, p.商品規格ID).商品 !== p.商品の公開) await 商品の公開ステータスを変える(page, p.商品ID, p.商品の公開, `${d.シードID}: 商品 ${p.商品名}`, issue);
    }
  });
  // DB で確かめる（読むだけ）
  const 日本語 = 日本語の言語ID();
  const 違い: string[] = [];
  for (const p of r.商品) {
    const s = 公開ステータス(p.商品ID, p.商品規格ID);
    if (s.商品 !== p.商品の公開) 違い.push(`商品 ${p.商品コード} の公開ステータスが ${s.商品 ?? "（行なし）"}（${p.商品の公開}のはず）`);
    if (s.商品規格 !== p.規格の公開) 違い.push(`商品規格 ${p.商品コード} の公開ステータスが ${s.商品規格 ?? "（行なし）"}（${p.規格の公開}のはず）`);
    if (s.規格の商品ID !== p.商品ID) 違い.push(`商品規格 ${p.商品規格ID} が商品 ${p.商品ID} に属していない（${s.規格の商品ID}）`);
  }
  const rows = 依頼の行(r.依頼.map((q) => q.依頼ID));
  for (const q of r.依頼) {
    const row = rows.find((x) => x.依頼ID === q.依頼ID);
    if (!row) { 違い.push(`依頼 ${q.依頼ID} が無い`); continue; }
    if (row.会員ID !== m.id) 違い.push(`依頼 ${q.依頼ID} の会員が ${row.会員ID}（${m.id} のはず）`);
    if (row.削除日時) 違い.push(`依頼 ${q.依頼ID} の削除日時が ${row.削除日時}（未設定のはず）`);
    if (q.単位 === "商品") {
      if (row.商品ID !== q.商品ID || row.商品規格ID !== "" || row.言語ID !== 日本語) 違い.push(`依頼 ${q.依頼ID} が商品単位（商品 ${q.商品ID}・商品規格なし・言語 日本語）でない: ${JSON.stringify(row)}`);
    } else {
      if (row.商品規格ID !== q.商品規格ID) 違い.push(`依頼 ${q.依頼ID} の商品規格が ${row.商品規格ID}（${q.商品規格ID} のはず）`);
      if (row.商品ID !== "" || row.言語ID !== "") issue(`依頼 ${q.依頼ID}（商品規格単位）に商品ID ${row.商品ID || "なし"}・言語ID ${row.言語ID || "なし"} が入っている（シード表は「商品IDと言語は直接指定されていない」）。通知ボタンで作ったままにした`);
    }
  }
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0202の記録 & { 作成完了ms: number };
}

/** 記録の呼び名を控える（シード表の状態・属性に出てくる呼び名） */
function 控える(d: 定め, r: B0202の記録, notes: Notes): void {
  if (!r.会員) throw new Error(`${d.シードID}: 記録に会員が無い`);
  notes.set(`〔会員ID-B0202-${d.番号}〕`, r.会員.会員ID);
  for (const p of r.商品) {
    notes.set(`〔商品ID-B0202-${p.呼び名}〕`, p.商品ID);
    notes.set(`〔商品規格ID-B0202-${p.呼び名}〕`, p.商品規格ID);
  }
  for (const q of r.依頼) notes.set(`〔入荷通知リクエストID-B0202-${q.呼び名}〕`, q.依頼ID);
}

/** ケース専用のシード（名前は coverage.mjs が define…Seed の第1引数の文字列で数えるため） */
function defineB0202Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`B02-02 のシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B02-02-BATCH-ENV"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 60 * 60_000));
    const 前 = 使える記録(シードID, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録, ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。記録 ${path.basename(前.ファイル)}）で作った会員・商品・入荷通知依頼を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${シードID}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 会員・商品・入荷通知依頼を作り、公開ステータスを変えて、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。次の 3:00 の cron のあとに流し直す`);
    }
    const r = 状態.get(シードID)!.記録;
    issue("シード表の「商品登録画面で…登録」「商品規格登録画面で…登録」は、グッズ商品CSV登録で商品と商品規格（在庫0・高額商品コード空）を作り、商品規格を公開にすることに読み替えた。"
      + "商品単位の依頼を作る商品は、商品登録編集で既存のカードを指定した（「まとめて入荷通知」はカードを指定した商品の詳細にだけ出る）");
    issue(`会員のメールアドレス・商品名・商品コードは、正本の値に実行の印（${r.実行の印}）を付けた: ${r.会員?.メール}／${r.商品.map((p) => `${p.商品名}（${p.商品コード}）`).join("・")}`);
    控える(d, r, notes);
  });
}

defineSeed("S-B02-02-BATCH-ENV", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 予定 = cronの予定(B0202_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab に入荷通知キャンセル（${B0202_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  issue(`正本の「参照先を専用試験DBに設定・実行中0件・手動起動」は、共有の開発環境（バッチサーバーの DB は開発環境と同じ）で設定を書き換えず、`
    + `バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つことに読み替えた（依頼者 2026-12-03）。E2E からはバッチを流さない`);
});

defineB0202Seed("S-B02-02-PRODUCT-UNIT-001");
defineB0202Seed("S-B02-02-CLASS-UNIT-002");
defineB0202Seed("S-B02-02-PUBLIC-003");
defineB0202Seed("S-B02-02-RERUN-004");
