/**
 * B02-05 お気に入り商品セール通知のシード（cron の回を待つ形）。正本: cases/B02-05_seed_data.tsv
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:favorite-sale-notification）は、バッチサーバーの cron が毎週水曜 17:30 に流す。E2E からは流さない。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の水曜 17:30）を先に決め、印つきの商品（言語・セールの規格）と試験会員を作り、
 *   会員がフロントの商品詳細の言語タブでお気に入りに追加する。記録 .runs/b0205_cron/<番号>_<作り始めた時刻>.json に残し、spec の手順で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。
 *
 * 読み替え（正本の外の補い）:
 * - 「専用試験DBの試験データを退避し、本シード以外の通知対象会員を0件にする」は行わない（共有の開発環境。ほかの方の会員・お気に入りは消さない）。
 *   メールの受け口（mailcatcher）は全員の共有なので消さず、確かめは会員ごと（このシードの会員あてに cron の回の前後に届いたメール）に見る。
 * - メールアドレスは正本の値の @ の前に実行の印を付け、@example.test にする（受け口で会員ごとに読み分ける）。
 * - 商品名は正本の値のまま（メール本文の「【JP】セール商品JP」などをそのまま比べる。メールは会員ごとなので、ほかの流しの同名の商品とは混ざらない）。
 *   020 だけは送信履歴を本文の商品名で引くので、正本に名前の指定の無い商品名に実行の印を付ける。
 *   商品コードは正本の値に実行の印を付ける。英語名の指定が無いものは「ItemB0205<番号>」の形にする。
 * - 部門・公開ステータスは、既存の部品（規格のセールを設定する・規格を追加する）が選ぶ先頭の部門・公開にする。
 * - 退会済みの会員（002B）は、管理画面の削除の代わりに、E2E の会員の行だけ退会者フラグを DB で立てる（管理画面の削除はスマレジの会員削除ジョブも登録する。B08-04・A15-01 と同じ）。
 * - 店内注文専用・支店店内注文専用の会員（003）は、初めからある顧客グループ（店内注文専用・支店店内注文専用のフラグを DB で読んで選ぶ。グループは書き換えない）にする。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { B0205のお気に入り, B0205の会員, B0205の規格, B0205の基本情報, B0205の退会者フラグを立てる, B0205のテンプレート, B0205の店内グループ, B0205の商品名 } from "../db/b02_05_cron";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import { 規格のセールを設定する, 規格を追加する } from "../pages/admin/f01_02_setup";
import { 会員の顧客グループを選ぶ } from "../pages/admin/f06_26_setup";
import { customerIdByEmail, savePublishedClass } from "../pages/admin/f03_07_restock";
import { downloadGoodsCsvTemplate } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { classRowsFromProductEdit, openProductEditByCode, readGoodsRootCategoryId, readLanguageIds } from "../pages/admin/m03_23_seed_products";
import { M08CustomerEditPage } from "../pages/admin/m08_customer_edit";
import { FrontFavorite } from "../pages/front/f03_08_favorite";
import { フロントにログインする } from "../pages/front/login_without_top";
import { フロントで会員登録する } from "../pages/front/m08_member";
import { defineSeed } from "./current_seed";

export const B0205_COMMAND = "eccube:favorite-sale-notification";
const 置き場 = 記録の場所("b0205_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;

type 言語 = "JP" | "EN";
type 商品の定め = { 控え: string; 日本語名: string; 英語名: string; 言語: 言語; セール: boolean; 英語の規格?: { セール: boolean } };
type 会員の定め = {
  控え: string; 姓: string; 名: string; メール頭: string; 国外?: boolean; 状態?: "仮会員" | "退会"; グループ?: "店内" | "支店店内";
  お気に入り: { 商品: string; 言語: 言語 }[];
};
type 定め = { シードID: string; 番号: string; 商品: 商品の定め[]; 会員: 会員の定め[] };

const 商品 = (控え: string, 日本語名: string, 英語名: string, 言語: 言語, セール: boolean, 英語の規格?: { セール: boolean }): 商品の定め => ({ 控え, 日本語名, 英語名, 言語, セール, ...(英語の規格 ? { 英語の規格 } : {}) });
/** 国内会員抽出条件データ（JP のセール・EN のセール・JP のセールでない商品の3つを、それぞれの言語でお気に入り） */
const 三つ = (n: string, 名: [string, string, string] = ["セール商品JP", "セール商品EN", "通常商品"], 英: [string, string, string] = ["Sale Product JP", "Sale Product EN", "Regular Product"]) => ({
  商品: [商品(`${n}A`, 名[0], 英[0], "JP", true), 商品(`${n}B`, 名[1], 英[1], "EN", true), 商品(`${n}C`, 名[2], 英[2], "JP", false)],
  お気に入り: [{ 商品: `${n}A`, 言語: "JP" as const }, { 商品: `${n}B`, 言語: "EN" as const }, { 商品: `${n}C`, 言語: "JP" as const }],
});
const 通知太郎 = (n: string, メール頭: string, お気に入り: 会員の定め["お気に入り"]): 会員の定め => ({ 控え: n, 姓: "通知", 名: "太郎", メール頭, お気に入り });

const 定め一覧: 定め[] = [
  (() => { const t = 三つ("001"); return { シードID: "S-B02-05-JP-MATRIX-001", 番号: "001", 商品: t.商品, 会員: [通知太郎("001", "jp-target-b0205-001", t.お気に入り)] }; })(),
  {
    シードID: "S-B02-05-STATUS-002", 番号: "002", 商品: [商品("002", "B0205-002商品", "ItemB0205002", "JP", true)],
    会員: [
      { 控え: "002A", 姓: "試験", 名: "仮会員", メール頭: "provisional-b0205-002", 状態: "仮会員", お気に入り: [{ 商品: "002", 言語: "JP" }] },
      { 控え: "002B", 姓: "試験", 名: "退会", メール頭: "withdrawn-b0205-002", 状態: "退会", お気に入り: [{ 商品: "002", 言語: "JP" }] },
    ],
  },
  {
    シードID: "S-B02-05-CUSTOMER-GROUP-003", 番号: "003", 商品: [商品("003", "B0205-003商品", "ItemB0205003", "JP", true)],
    会員: [
      { 控え: "003A", 姓: "試験", 名: "店内", メール頭: "shop-only-b0205-003", グループ: "店内", お気に入り: [{ 商品: "003", 言語: "JP" }] },
      { 控え: "003B", 姓: "試験", 名: "支店店内", メール頭: "branch-shop-only-b0205-003", グループ: "支店店内", お気に入り: [{ 商品: "003", 言語: "JP" }] },
    ],
  },
  {
    シードID: "S-B02-05-GROUPING-004", 番号: "004",
    商品: [商品("004A", "集約商品A1", "ItemB0205004A", "JP", true), 商品("004B", "集約商品A2", "ItemB0205004B", "JP", true), 商品("004C", "集約商品B1", "ItemB0205004C", "JP", true)],
    会員: [
      { 控え: "004A", 姓: "試験", 名: "集約A", メール頭: "grouping-a-b0205-004", お気に入り: [{ 商品: "004A", 言語: "JP" }, { 商品: "004B", 言語: "JP" }] },
      { 控え: "004B", 姓: "試験", 名: "集約B", メール頭: "grouping-b-b0205-004", お気に入り: [{ 商品: "004C", 言語: "JP" }] },
    ],
  },
  (() => { const t = 三つ("005"); return { シードID: "S-B02-05-JP-MATRIX-005", 番号: "005", 商品: t.商品, 会員: [通知太郎("005", "jp-target-b0205-005", t.お気に入り)] }; })(),
  {
    シードID: "S-B02-05-EN-006", 番号: "006", 商品: [商品("006A", "国外商品JP", "Sale Product JP", "JP", true), 商品("006B", "国外商品EN", "Sale Product EN", "EN", true)],
    会員: [{ 控え: "006", 姓: "Doe", 名: "Jane", メール頭: "en-target-b0205-006", 国外: true, お気に入り: [{ 商品: "006A", 言語: "JP" }, { 商品: "006B", 言語: "EN" }] }],
  },
  {
    シードID: "S-B02-05-LANGUAGE-007", 番号: "007",
    商品: [
      商品("007A", "言語一致JP", "ItemB0205007A", "JP", true, { セール: false }),
      商品("007B", "言語一致EN", "ItemB0205007B", "JP", false, { セール: true }),
      商品("007C", "言語不一致EN", "ItemB0205007C", "JP", true, { セール: false }),
    ],
    会員: [{ 控え: "007", 姓: "試験", 名: "言語", メール頭: "language-b0205-007", お気に入り: [{ 商品: "007A", 言語: "JP" }, { 商品: "007B", 言語: "EN" }, { 商品: "007C", 言語: "EN" }] }],
  },
  {
    シードID: "S-B02-05-NO-TARGET-008", 番号: "008", 商品: [商品("008", "B0205-008商品", "ItemB0205008", "JP", false)],
    会員: [{ 控え: "008", 姓: "試験", 名: "対象外", メール頭: "no-target-b0205-008", お気に入り: [{ 商品: "008", 言語: "JP" }] }],
  },
  (() => { const t = 三つ("010"); return { シードID: "S-B02-05-JP-MATRIX-010", 番号: "010", 商品: t.商品, 会員: [通知太郎("010", "jp-target-b0205-010", t.お気に入り)] }; })(),
  {
    シードID: "S-B02-05-EN-011", 番号: "011", 商品: [商品("011A", "国外商品JP", "Sale Product JP", "JP", true), 商品("011B", "国外商品EN", "Sale Product EN", "EN", true)],
    会員: [{ 控え: "011", 姓: "Doe", 名: "Jane", メール頭: "en-target-b0205-011", 国外: true, お気に入り: [{ 商品: "011A", 言語: "JP" }, { 商品: "011B", 言語: "EN" }] }],
  },
  (() => { const t = 三つ("012"); return { シードID: "S-B02-05-JP-MATRIX-012", 番号: "012", 商品: t.商品, 会員: [通知太郎("012", "jp-target-b0205-012", t.お気に入り)] }; })(),
  (() => {
    const t = 三つ("013");
    return {
      シードID: "S-B02-05-BILINGUAL-013", 番号: "013",
      商品: [...t.商品, 商品("013D", "国外商品JP", "Sale Product JP", "JP", true), 商品("013E", "国外商品EN", "Sale Product EN", "EN", true)],
      会員: [
        { 控え: "013A", 姓: "試験", 名: "国内", メール頭: "jp-target-b0205-013", お気に入り: t.お気に入り },
        { 控え: "013B", 姓: "Doe", 名: "Jane", メール頭: "en-target-b0205-013", 国外: true, お気に入り: [{ 商品: "013D", 言語: "JP" }, { 商品: "013E", 言語: "EN" }] },
      ],
    };
  })(),
  (() => { const t = 三つ("014"); return { シードID: "S-B02-05-JP-MATRIX-014", 番号: "014", 商品: t.商品, 会員: [{ 控え: "014", 姓: "試験", 名: "履歴", メール頭: "jp-target-b0205-014", お気に入り: t.お気に入り }] }; })(),
  {
    シードID: "S-B02-05-HIST-NOMEMBER-020", 番号: "020", // 020 は送信履歴を本文の商品名で引く（会員の指定が空の履歴も拾うため）。前の流しの同じ名前と混ざらないよう、商品名に実行の印を付ける
    商品: [商品("020A", rc("B0205-020A商品"), "ItemB0205020A", "JP", true), 商品("020B", rc("B0205-020B商品"), "ItemB0205020B", "JP", true)],
    会員: [{ 控え: "020", 姓: "試験", 名: "履歴会員", メール頭: "b0205-020-target", お気に入り: [{ 商品: "020A", 言語: "JP" }, { 商品: "020B", 言語: "JP" }] }],
  },
];

export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type 作った商品 = { 控え: string; 商品ID: string; 商品コード: string; 日本語名: string; 英語名: string; 規格: { 規格ID: string; 言語: string; セール: boolean }[] };
export type 作った会員 = {
  控え: string; 会員ID: string; メール: string; 姓: string; 名: string; 国外: boolean; 状態: string; 顧客グループ: string;
  お気に入り: { 商品ID: string; 言語: string; その言語のセール中の規格: number }[];
};
export type B0205の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 回: 予定の回; 商品: 作った商品[]; 会員: 作った会員[];
};
export type B0205の状態 = { 今回作った: boolean; 記録: B0205の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0205の状態>();

export function B0205の準備(シードID: string): B0205の状態 {
  const s = 状態.get(シードID);
  if (!s) throw new Error(`${シードID} のシードをまだ作っていない`);
  return s;
}
export function B0205の定め(番号: string): 定め {
  const d = 定め一覧.find((x) => x.番号 === 番号);
  if (!d) throw new Error(`B02-05 ${番号} の定めが無い`);
  return d;
}

/** 毎週水曜 17:30（日本時間）の回のうち、ms から60分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  const jst = new Date(t + 9 * 3_600_000);
  let c = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate(), 17, 30) - 9 * 3_600_000;
  for (let i = 0; i < 8 && (new Date(c + 9 * 3_600_000).getUTCDay() !== 3 || c < t); i++) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c), 実行日: 日本時間の文(c).slice(0, 10) };
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0205の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0205の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0205の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B02-05 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの商品・会員は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

const パスワード = (メール頭: string) => `Passw0rd!${メール頭.replace(/[^0-9a-z]/gi, "").slice(-12)}`;

/** 商品を作る（グッズ商品CSV登録で1回に。規格のセール・英語の規格は商品規格登録編集で） */
async function 商品を作る(browser: Browser, d: 定め, r: B0205の記録, ファイル: string, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const categoryId = await readGoodsRootCategoryId(page);
    const langs = await readLanguageIds(page);
    const 列 = (await downloadGoodsCsvTemplate(page)).headers;
    const 地域とスマレジ = Object.fromEntries(列.filter((h) => h.includes("地域") || h.includes("スマレジ連携")).map((h) => [h, "0"]));
    const コード = new Map(d.商品.map((p) => [p.控え, rc(`B0205-${p.控え}`)]));
    await registerGoodsCsv(page, {
      what: `${d.シードID} のグッズ商品CSV登録`, fileName: `${d.シードID.toLowerCase()}-${Date.now()}.csv`, categoryId,
      common: { ...地域とスマレジ, "基準価格": "1000", "販売価格": "1000", "買取価格": "0", "原価単価": "0" },
      lines: d.商品.map((p) => ({ code: コード.get(p.控え)!, nameJp: p.日本語名, nameEn: p.英語名, values: { "言語(ID)": p.言語 === "EN" ? langs.英語 : langs.日本語 } })),
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 180_000,
    });
    for (const p of d.商品) {
      const code = コード.get(p.控え)!;
      const 商品ID = await openProductEditByCode(page, code);
      const rows = await classRowsFromProductEdit(page, 商品ID);
      if (rows.length !== 1 || rows[0].商品コード !== code) throw new Error(`${d.シードID}: ${code} の取込直後の商品規格が1件でない: ${JSON.stringify(rows)}`);
      const 規格ID = rows[0].商品規格ID;
      if (rows[0].公開状態 !== "公開") await savePublishedClass(page, { productId: 商品ID, classId: 規格ID }, `${d.シードID}: 商品${p.控え}`, issue);
      if (p.セール) await 規格のセールを設定する(page, 商品ID, 規格ID, { フラグ: true, 販売価格: "800" }, `${d.シードID}: 商品${p.控え}`, issue);
      if (p.英語の規格) {
        await 規格を追加する(page, 商品ID, { 言語: "英語", 状態: "NM", 商品コード: `${code}-EN`, 基準価格: "1000", 販売価格: p.英語の規格.セール ? "800" : "1000", 買取価格: "0", セール: p.英語の規格.セール },
          `${d.シードID}: 商品${p.控え}の英語の規格`, issue);
      }
      r.商品.push({ 控え: p.控え, 商品ID, 商品コード: code, 日本語名: p.日本語名, 英語名: p.英語名, 規格: [] });
      記録を書く(ファイル, r);
    }
  });
  issue(`商品を作った: ${r.商品.map((p) => `${p.控え} 商品ID ${p.商品ID}（${p.商品コード}・「${p.日本語名}」/「${p.英語名}」）`).join("、")}`);
}

/** 会員をフロントで登録し（本会員）、管理画面で会員IDを読む。お気に入りを追加してから、顧客グループを変え（003）、仮会員・退会にする */
async function 会員を作る(browser: Browser, d: 定め, r: B0205の記録, ファイル: string, issue: (m: string) => void): Promise<void> {
  const グループ = B0205の店内グループ();
  const 店内 = グループ.店内[0], 支店店内 = グループ.支店店内[0];
  for (const m of d.会員) {
    const mail = `${rc(m.メール頭)}@example.test`;
    await フロントで会員登録する(browser, m.国外
      ? { 姓: m.姓, 名: m.名, セイ: "シケン", メイ: "カイイン", メール: mail, パスワード: パスワード(m.メール頭), 国: "United States", 郵便番号: "10001", 住所1: "New York", 住所2: "1 Test St" }
      : { 姓: m.姓, 名: m.名, セイ: "シケン", メイ: "カイイン", メール: mail, パスワード: パスワード(m.メール頭), 国: "Japan", 都道府県: "東京都" });
    const 会員ID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const st = await customerStateByEmail(page, mail);
      if (st !== "本会員") throw new Error(`会員 ${m.控え} を登録したが、会員一覧で ${st ?? "見つからない"}（本会員のはず）`);
      return customerIdByEmail(page, mail);
    });
    const x: 作った会員 = { 控え: m.控え, 会員ID, メール: mail, 姓: m.姓, 名: m.名, 国外: !!m.国外, 状態: "", 顧客グループ: "", お気に入り: [] };
    r.会員.push(x);
    記録を書く(ファイル, r);
    issue(`会員 ${m.控え}: フロント本店の会員登録で登録した（会員ID ${会員ID}・${m.国外 ? "国は United States（都道府県は日本国外）" : "東京都"}・会員一覧で本会員。本登録のURLを開いた）`);
    // お気に入り（商品詳細画面の言語タブで登録言語を選ぶ）
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    await hideDebugToolbar(context);
    try {
      const f = new FrontFavorite(await context.newPage());
      await フロントにログインする(f.page, { メール: mail, パスワード: パスワード(m.メール頭) });
      for (const o of m.お気に入り) {
        const p = r.商品.find((y) => y.控え === o.商品);
        if (!p) throw new Error(`${d.シードID}: 商品 ${o.商品} を作っていない`);
        await f.openDetail(p.商品ID, o.言語);
        const res = await f.押す();
        if (!res.通知が出た || res.ログインモーダルが開いた) throw new Error(`会員 ${m.控え}: 商品 ${o.商品}（${o.言語}）のお気に入りボタンを押しても、登録完了の通知が出ない（${JSON.stringify(res)}）`);
        await f.通知を閉じる();
      }
      await f.logout();
    } finally { await context.close(); }
    issue(`会員 ${m.控え} でフロントにログインし、商品詳細画面の言語タブを選んでお気に入りに追加した（${m.お気に入り.map((o) => `${o.商品} を ${o.言語}`).join("・")}）`);
    if (m.状態 === "仮会員") {
      await withAdminSession(browser, SETUP_ADMIN, async (page) => {
        const ed = new M08CustomerEditPage(page);
        const s = await ed.open(会員ID);
        if (s !== 200) throw new Error(`会員ID ${会員ID} の会員登録/編集画面を開けない（応答 ${s}）`);
        await ed.選ぶ("status", "仮会員");
        const { ダイアログ } = await ed.登録する("続行");
        const ok = await ed.成功メッセージ();
        if (!ok) throw new Error(`会員ID ${会員ID}: 会員種別を仮会員にして登録したが、保存の表示が出ない（${(await ed.エラー文()).join(" / ") || "表示なし"}）`);
        issue(`会員 ${m.控え}（会員ID ${会員ID}）: 管理画面の会員登録画面で会員種別を「仮会員」にして登録した（${ダイアログ ? `確認「${ダイアログ.replace(/\s+/g, " ")}」で続行。` : ""}「${ok}」）`);
      });
    }
    if (m.グループ) {
      // シード表の順: 通常会員のグループのままお気に入りに追加し、そのあと顧客グループを変える
      // （店内注文専用・支店店内注文専用の会員には、商品詳細のお気に入りボタンが出ない。新しいアプリ Product/detail.twig の _can_show_favorite）
      const g = m.グループ === "店内" ? 店内 : 支店店内;
      if (!g) throw new Error(`${m.グループ === "店内" ? "店内注文専用" : "支店店内注文専用"}の顧客グループが無い`);
      await withAdminSession(browser, SETUP_ADMIN, async (page) => { await 会員の顧客グループを選ぶ(page, 会員ID, g.id); });
      issue(`会員 ${m.控え}（会員ID ${会員ID}）: お気に入りに追加したあと、顧客グループを初めからある「${g.名称}」（ID ${g.id}・${m.グループ === "店内" ? "店内注文専用" : "支店店内注文専用"}アカウント）に変えて登録した`);
    }
    if (m.状態 === "退会") {
      B0205の退会者フラグを立てる(`${d.シードID}: 会員 ${m.控え} を退会済みにする（管理画面の削除の代わり。削除はスマレジの会員削除ジョブも登録する）`, 会員ID, mail);
      issue(`会員 ${m.控え}（会員ID ${会員ID}）: 管理画面の削除の代わりに、E2E の会員の行だけ退会者フラグを DB で立てた（削除はスマレジの会員削除ジョブも登録するため。B08-04・A15-01 と同じ）`);
    }
  }
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0205の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0205の記録 = { シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 回, 商品: [], 会員: [] };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定}（水曜 17:30）の cron に決めた`);
  await 商品を作る(browser, d, r, ファイル, issue);
  await 会員を作る(browser, d, r, ファイル, issue);
  // DB で確かめる（読むだけ）
  const 違い: string[] = [];
  for (const p of r.商品) {
    const 定 = d.商品.find((x) => x.控え === p.控え)!;
    const ks = B0205の規格(p.商品ID);
    p.規格 = ks.map((k) => ({ 規格ID: k.規格ID, 言語: k.言語, セール: k.セール }));
    const 名 = B0205の商品名(p.商品ID);
    if (名.日本語 !== 定.日本語名 || 名.英語 !== 定.英語名) 違い.push(`商品 ${p.控え} の名前が「${名.日本語}」/「${名.英語}」`);
    const want = [{ 言語: 定.言語, セール: 定.セール }, ...(定.英語の規格 ? [{ 言語: "EN", セール: 定.英語の規格.セール }] : [])];
    const have = ks.map((k) => ({ 言語: k.言語, セール: k.セール }));
    if (JSON.stringify(have) !== JSON.stringify(want)) 違い.push(`商品 ${p.控え} の規格が ${JSON.stringify(have)}（${JSON.stringify(want)} のはず）`);
  }
  for (const x of r.会員) {
    const 定 = d.会員.find((m) => m.控え === x.控え)!;
    const c = B0205の会員(x.会員ID);
    if (!c) { 違い.push(`会員 ${x.控え} が無い`); continue; }
    x.状態 = c.退会 ? `${c.会員ステータス}・退会` : c.会員ステータス;
    x.顧客グループ = `${c.顧客グループ}（${c.顧客グループID}）`;
    x.お気に入り = B0205のお気に入り(x.会員ID);
    const 状態のはず = 定.状態 === "仮会員" ? "仮会員" : 定.状態 === "退会" ? "本会員・退会" : "本会員";
    if (x.状態 !== 状態のはず) 違い.push(`会員 ${x.控え} が「${x.状態}」（${状態のはず} のはず）`);
    if (c.姓 !== 定.姓 || c.名 !== 定.名) 違い.push(`会員 ${x.控え} の名前が「${c.姓} ${c.名}」`);
    if (c.国外 !== !!定.国外) 違い.push(`会員 ${x.控え} の都道府県が「${c.都道府県}」（${定.国外 ? "日本国外" : "東京都"} のはず）`);
    const 店内のはず = 定.グループ === "店内", 支店のはず = 定.グループ === "支店店内";
    if (c.店内注文専用 !== 店内のはず || c.支店店内注文専用 !== 支店のはず) 違い.push(`会員 ${x.控え} の顧客グループ「${c.顧客グループ}」の店内注文専用 ${c.店内注文専用}・支店店内注文専用 ${c.支店店内注文専用}`);
    const want = 定.お気に入り.map((o) => {
      const p = d.商品.find((y) => y.控え === o.商品)!;
      const セール = o.言語 === p.言語 ? p.セール : (o.言語 === "EN" && p.英語の規格 ? p.英語の規格.セール : false);
      return { 商品ID: r.商品.find((y) => y.控え === o.商品)!.商品ID, 言語: o.言語, その言語のセール中の規格: セール ? 1 : 0 };
    });
    if (JSON.stringify(x.お気に入り) !== JSON.stringify(want)) 違い.push(`会員 ${x.控え} のお気に入りが ${JSON.stringify(x.お気に入り)}（${JSON.stringify(want)} のはず）`);
  }
  記録を書く(ファイル, r);
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  issue(`会員: ${r.会員.map((x) => `${x.控え} 会員ID ${x.会員ID}・${x.状態}・${x.顧客グループ}・お気に入り ${x.お気に入り.map((o) => `${o.商品ID}/${o.言語}/セール${o.その言語のセール中の規格}`).join(" ")}`).join("／")}`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0205の状態["記録"];
}

function defineB0205Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B02-05-BATCH-ENV", "S-B02-05-GROUPS", "S-B02-05-MAILBOX"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 40 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録 as B0205の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った商品・会員を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(シードID)!.記録;
    for (const x of r.会員) notes.set(`〔会員ID-B0205-${x.控え}〕`, x.会員ID);
    for (const p of r.商品) notes.set(`〔商品ID-B0205-${p.控え}〕`, p.商品ID);
  });
}

function 前提を確かめる(シードID: string): void {
  const 有効 = cronの予定(B0205_COMMAND); // コメントの行（#）は除かれる
  if (有効.length !== 1) throw new Error(`バッチサーバーの crontab に有効なお気に入り商品セール通知（${B0205_COMMAND}）の行が ${有効.length} 行（1行のはず）: ${有効.join(" / ")}`);
  reportSeedIssue(シードID, `≪共有の設定≫ バッチ設定・実行コンソール設定・アプリケーション設定は書き換えない。バッチは手で起動せず、バッチサーバーの cron（crontab の行「${有効[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）。`
    + "正本の「専用試験DB」「実行中件数0」は、共有の開発環境の DB と cron の回に読み替えた");
}
defineSeed("S-B02-05-BATCH-ENV", async ({ seed }) => { 前提を確かめる(seed.シードID); });
defineSeed("S-B02-05-GROUPS", async ({ seed }) => {
  const g = B0205の店内グループ();
  if (g.店内.length < 1 || g.支店店内.length < 1) throw new Error(`初めからある店内注文専用（${g.店内.length}）・支店店内注文専用（${g.支店店内.length}）の顧客グループが無い`);
  reportSeedIssue(seed.シードID, `≪共有の設定≫ 顧客グループは書き換えない。初めからある「${g.店内[0].名称}」（ID ${g.店内[0].id}・店内注文専用）と「${g.支店店内[0].名称}」（ID ${g.支店店内[0].id}・支店店内注文専用）を DB で読んで確かめ、`
    + "003 の会員の所属に使う。通常の会員は登録したときの顧客グループ（店内注文専用でも支店店内注文専用でもない）のまま");
});
defineSeed("S-B02-05-SHOP", async ({ seed }) => {
  const b = B0205の基本情報();
  if (!b || !b.店名 || !b.代表) throw new Error("ルートの店舗の基本情報（店名・代表メールアドレス）が読めない");
  reportSeedIssue(seed.シードID, `≪共有の設定≫ 基本設定は書き換えない。正本の「ショップ名=B02-05試験店／代表メールアドレス・返信先・エラー戻し先」は、ルートの店舗の基本情報の今の値（店名「${b.店名}」。`
    + "アドレスは記録に出さない。DB で読むだけ）に読み替えた");
});
function テンプレートを確かめる(シードID: string, 言語: "日本語" | "英語"): void {
  const t = B0205のテンプレート()[言語];
  if (!t) throw new Error(`お気に入り商品セール通知の${言語}のメールテンプレートが1つに定まらない`);
  reportSeedIssue(シードID, `≪共有の設定≫ 自動送信メールのテンプレートは書き換えない。正本の件名・ヘッダー・フッターは、「${t.名称}」（ID ${t.テンプレートID}）の今の値（件名「${t.件名}」。DB で読むだけ）に読み替えた`);
}
defineSeed("S-B02-05-TEMPLATE-JP", async ({ seed }) => { テンプレートを確かめる(seed.シードID, "日本語"); });
defineSeed("S-B02-05-TEMPLATE-EN", async ({ seed }) => { テンプレートを確かめる(seed.シードID, "英語"); });
defineSeed("S-B02-05-MAILBOX", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "メールの受け口（mailcatcher）は全員の共有なので消さない。会員のメールアドレス（実行の印つき）あてに、予定の cron の回の前後に届いたメールだけを見る");
});

// coverage.mjs が define…Seed の第1引数の文字列でシードの作り方を数えるので、1つずつ書く
defineB0205Seed("S-B02-05-JP-MATRIX-001");
defineB0205Seed("S-B02-05-STATUS-002");
defineB0205Seed("S-B02-05-CUSTOMER-GROUP-003");
defineB0205Seed("S-B02-05-GROUPING-004");
defineB0205Seed("S-B02-05-JP-MATRIX-005");
defineB0205Seed("S-B02-05-EN-006");
defineB0205Seed("S-B02-05-LANGUAGE-007");
defineB0205Seed("S-B02-05-NO-TARGET-008");
defineB0205Seed("S-B02-05-JP-MATRIX-010");
defineB0205Seed("S-B02-05-EN-011");
defineB0205Seed("S-B02-05-JP-MATRIX-012");
defineB0205Seed("S-B02-05-BILINGUAL-013");
defineB0205Seed("S-B02-05-JP-MATRIX-014");
defineB0205Seed("S-B02-05-HIST-NOMEMBER-020");
