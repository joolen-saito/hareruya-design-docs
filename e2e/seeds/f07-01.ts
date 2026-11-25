/**
 * F07-01 イベント大会TOP のシード（画面操作）。正本: cases/F07-01_seed_data.tsv
 * 店舗は店舗登録画面、イベントはイベント登録画面・日程追加で作る。イベント名は実行ごとの印を付ける（rc）。
 * 専用ブラウザのクッキー（イベント店舗）は、ケースの事前準備としてテスト側が設定する（シードの作り方はブラウザの外）。
 *
 * 店舗は使い回す（依頼者の指示 2026-11-12「毎回作らずに1個でいけるやつは使い回す」。以前はケースごと・実行ごとに約30店を作っていた）:
 * - シード表はケースごとに店舗（東京試験店・大阪試験店・F0701-<番号>-店）を作るとするが、決まった名前の2店だけを使う。
 *   試験店A「F0701試験店A-E2E」: 東京試験店・F0701-<番号>-店の役（どのケースも、店舗の違いでなく、選んだ店舗・その店舗のイベントを確かめる）。
 *   試験店B「F0701試験店B-E2E」: 大阪試験店の役（003・006 の「別の店舗」）と、119 の他店。
 *   無ければ1度だけ作り、以後は使い回す。各ケースの〔店舗ID-…〕にはそのどちらかの店舗IDを控える。
 * - イベントはケースの結果を見るので、これまでどおり実行ごとに印つきで作る。ケースは自分の印つきのイベント名で確かめる。
 *   117〜119 のカレンダーの「2日後にイベントが無い」は、試験店Aに2日後の公開の日程を持つイベントが無いことを前提にする
 *   （同じ回の 117・118 の2日後のものは非公開、119 の他店のものは試験店B。前の回の2日後は、今日から見て翌日以前）。
 * - イベントを登録する管理者も、試験店A・Bを編集できる決まった管理者1人（f07a0701e2e）を使い回す。
 */
import { SETUP_ADMIN } from "../config/env";
import { 店舗が登録されている } from "../db/f07_01";
import { rc } from "../lib/run_marker";
import { 店名を読む } from "../lib/store_pick";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { イベントと日程を登録する, 実行日から, 試験店舗の管理者を用意する, 決まった試験店舗の支店URL, 決まった試験店舗を用意する, 日程 } from "../pages/admin/f07_01_setup";
import { Browser } from "@playwright/test";
import { BASE_URL } from "../config/env";
import { ファイル名のブロックID } from "../db/f07_01";
import { RUN_MARK } from "../lib/run_marker";
import { registerRestore } from "../lib/shared_restore";
import { BannerSettingPage, 枠の値 } from "../pages/admin/m13_14_banner_setting";
import { ブロック管理 } from "../pages/admin/m09_07_block";
import { ブロックが届くのを待つ, 公開側に出るまで待つ } from "../pages/admin/f01_02_layout";

/** 店舗は作らない（依頼者 2026-11-15「店舗は作るのもう禁止」）。試験店A=E2E の店舗 5007・試験店B=E2E の店舗 5006（どちらも公開・開店の支店）。店名・支店URLは店舗のいまの値 */
const 試験店A = { id: "5007", get 店名(): string { return 店名を読む("5007"); }, 通番: "0701a" } as const;
const 試験店B = { id: "5006", get 店名(): string { return 店名を読む("5006"); }, 通番: "0701b" } as const;
/** シード表の「東京試験店-<番号>」は試験店A、「大阪試験店-<番号>」は試験店B */
export const 店名 = (_n: string, 種別 = "東京試験店"): string => (種別 === "大阪試験店" ? 試験店B.店名 : 試験店A.店名);
/** シード表の「F0701-<番号>-店」は試験店A */
export const 店名F = (_n: string): string => 試験店A.店名;
/** シード表の「F0701-119-他店」は試験店B */
const 他店 = (): string => 試験店B.店名;
/** 店名の店舗の支店URL（店舗の詳細ページのアドレス） */
export const 店の支店URL = (名: string): string => 決まった試験店舗の支店URL(名 === 試験店B.店名 ? 試験店B.通番 : 試験店A.通番, 名);

/** 店名の決まった試験店舗を用意し、店舗IDを返す（無ければ1度だけ作る） */
async function 試験店を用意する(page: import("@playwright/test").Page, 名: string, issue: (m: string) => void): Promise<string> {
  const s = 名 === 試験店B.店名 ? 試験店B : 試験店A;
  return 決まった試験店舗を用意する(page, s.店名, s.通番, issue);
}

/** 店舗を1つ以上用意し、店舗IDを控える（labels は店舗ごとの呼び名） */
function defineShopsSeed(seedId: string, shops: { 店名: string; label: string }[]): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      for (const s of shops) notes.set(s.label, await 試験店を用意する(page, s.店名, (m) => reportSeedIssue(seed.シードID, m)));
    });
  });
}

defineShopsSeed("S-F07-01-SHOPS-002", [{ 店名: 店名("002"), label: "〔店舗ID-F0701-002〕" }]);
defineShopsSeed("S-F07-01-SHOPS-003", [
  { 店名: 店名("003"), label: "〔店舗ID-F0701-003A〕" },
  { 店名: 店名("003", "大阪試験店"), label: "〔店舗ID-F0701-003B〕" },
]);
defineShopsSeed("S-F07-01-SHOPS-006", [
  { 店名: 店名("006"), label: "〔店舗ID-F0701-006A〕" },
  { 店名: 店名("006", "大阪試験店"), label: "〔店舗ID-F0701-006B〕" },
]);
defineShopsSeed("S-F07-01-SHOPS-007", [{ 店名: 店名("007"), label: "〔店舗ID-F0701-007〕" }]);
defineShopsSeed("S-F07-01-COOKIE-105", [{ 店名: 店名F("105"), label: "〔店舗ID-F0701-105〕" }]);
defineShopsSeed("S-F07-01-CBCOOKIESAME-106", [{ 店名: 店名F("106"), label: "〔店舗ID-F0701-106〕" }]);

// 店舗ID 999999 は未登録のはず。シード表の投入方法は「あれば試験データを削除する」だが、何も作らず、未登録であることだけ確かめる（参照のみ）
defineSeed("S-F07-01-SHOPS-005", async () => {
  if (店舗が登録されている(999999)) throw new Error("店舗ID 999999 の店舗が登録されている（シード表は、あれば削除すると定めるが、E2E は削除しない。判断待ち）");
});

type イベント定義 = { イベント名: string; label?: string; 店舗: string; 公開状態: "公開" | "非公開"; 参加費?: string; 日程: { 開始: string; 公開状態?: "公開" | "非公開" }[] };

/** 店舗を用意し、試験店A・Bを編集できる決まった管理者でイベントと日程を登録する */
function defineEventsSeed(seedId: string, _通番: string, 店舗: { 店名: string; label?: string }[], events: イベント定義[]): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const account = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      for (const s of 店舗) {
        const id = await 試験店を用意する(page, s.店名, issue);
        if (s.label) notes.set(s.label, id);
      }
      // 両方の店舗がそろってから管理者を用意する（編集可能店舗に両方を入れる。管理者は1人を使い回す）
      await 試験店を用意する(page, 試験店A.店名, issue);
      await 試験店を用意する(page, 試験店B.店名, issue);
      return 試験店舗の管理者を用意する(page, "0701", [試験店A.店名, 試験店B.店名]);
    });
    await withAdminSession(browser, account, async (page) => {
      for (const e of events) {
        const r = await イベントと日程を登録する(page, { イベント名日: e.イベント名, 店舗: e.店舗, 公開状態: e.公開状態, ...(e.参加費 ? { 参加費: e.参加費 } : {}) }, e.日程.map((d) => 日程(d.開始, d.公開状態)));
        if (e.label) notes.set(e.label, r.イベントID);
      }
    });
  });
}

const 翌日 = (): string => 実行日から(1, "15:00");
const 二日後 = (): string => 実行日から(2, "15:00");
defineEventsSeed("S-F07-01-CBLIST-117", "117", [{ 店名: 店名F("117"), label: "〔店舗ID-F0701-117〕" }], [
  { イベント名: rc("F0701-117-PUB"), 店舗: 店名F("117"), 公開状態: "公開", 日程: [{ 開始: 翌日() }] },
  { イベント名: rc("F0701-117-PRIV"), 店舗: 店名F("117"), 公開状態: "非公開", 日程: [{ 開始: 二日後() }] },
]);
defineEventsSeed("S-F07-01-CBLIST-118", "118", [{ 店名: 店名F("118"), label: "〔店舗ID-F0701-118〕" }], [
  { イベント名: rc("F0701-118-PUB"), 店舗: 店名F("118"), 公開状態: "公開", 日程: [{ 開始: 翌日() }] },
  { イベント名: rc("F0701-118-PRIV"), 店舗: 店名F("118"), 公開状態: "公開", 日程: [{ 開始: 二日後(), 公開状態: "非公開" }] },
]);
defineEventsSeed("S-F07-01-CBLIST-119", "119", [{ 店名: 店名F("119"), label: "〔店舗ID-F0701-119〕" }, { 店名: 他店() }], [
  { イベント名: rc("F0701-119-PUB"), 店舗: 店名F("119"), 公開状態: "公開", 日程: [{ 開始: 翌日() }] },
  { イベント名: rc("F0701-119-OTHER"), 店舗: 他店(), 公開状態: "公開", 日程: [{ 開始: 二日後() }] },
]);

// ---- 既定店舗・共有マスタ（書き換えない。読むだけ。依頼者の方針 2026-11-10） ----
// シード表の DEFAULT は「店舗ID 1 の店名・公開・店舗詳細ページと既定店舗の環境設定の書き換え」（共有の設定）。書き換えず、店舗ID 1 が登録されていることだけ確かめる。
defineSeed("S-F07-01-DEFAULT", async ({ seed }) => {
  if (!店舗が登録されている(1)) throw new Error("店舗ID 1 の店舗が登録されていない（既定店舗の前提と違う）");
  reportSeedIssue(seed.シードID, "既定店舗（店舗ID 1）の店名・公開・店舗詳細ページと既定店舗の環境設定は、共有の設定なので書き換えず、いまの設定のまま確かめた（店舗ID 1 が登録されていることだけ確認）");
});
// シード表の MASTERS は共有マスタ（フォーマット・ルール適用度・イベント規模）の登録・追加。足さず、既存のフォーマット「スタンダード」で読み替える。
defineSeed("S-F07-01-MASTERS", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "共有のマスタ（フォーマット・ルール適用度・イベント規模）には試験の値を足さず、既存のフォーマット「スタンダード」で「スタンダード試験」を読み替えた。イベント規模の「通常規模」は選択肢に無いので、イベント規模を選ばない（定番イベントに並ぶ）ことで読み替えた");
});
// 専用ブラウザ（クッキーなし）は、ケースの中で新しいブラウザの文脈を作る（Playwright の page は毎回クッキーなしで始まる）
defineSeed("S-F07-01-BROWSER-001", async () => {});

defineShopsSeed("S-F07-01-SHOPS-004", [{ 店名: 店名("004"), label: "〔店舗ID-F0701-004〕" }]);

const 十月十五日 = "2030-10-15 10:00";
defineEventsSeed("S-F07-01-FILTER-040", "040", [{ 店名: 店名F("040"), label: "〔店舗ID-F0701-040〕" }], [
  { イベント名: rc("FILTER-STANDARD-040"), 店舗: 店名F("040"), 公開状態: "公開", 日程: [{ 開始: 十月十五日 }] },
]);
defineEventsSeed("S-F07-01-ICON-099", "099", [{ 店名: 店名F("099"), label: "〔店舗ID-F0701-099〕" }], [
  { イベント名: rc("F0701-099-REG"), 店舗: 店名F("099"), 公開状態: "公開", 参加費: "1000", 日程: [{ 開始: 翌日() }] },
]);

/** 107〜116: 複数日程イベントの日別画面。店舗1つ・イベント1つ（公開）・日程（すべて公開）を作り、店舗ID・イベントIDを控える */
const 日別の店 = (n: string) => [{ 店名: 店名F(n), label: `〔店舗ID-F0701-${n}〕` }];
const 日別のイベント = (n: string, 日程一覧: string[]): イベント定義[] => [
  { イベント名: rc(`F0701-${n}-EVT`), label: `〔イベントID-F0701-${n}〕`, 店舗: 店名F(n), 公開状態: "公開", 日程: 日程一覧.map((開始) => ({ 開始 })) },
];
defineEventsSeed("S-F07-01-CBDAY-107", "107", 日別の店("107"), 日別のイベント("107", ["2025-10-14 10:00", "2025-10-16 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-108", "108", 日別の店("108"), 日別のイベント("108", ["2025-10-14 10:00", "2025-10-15 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-109", "109", 日別の店("109"), 日別のイベント("109", ["2025-10-15 13:00", "2025-10-15 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-110", "110", 日別の店("110"), 日別のイベント("110", ["2030-10-14 10:00", "2030-10-16 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-111", "111", 日別の店("111"), 日別のイベント("111", ["2030-10-15 10:00", "2030-10-16 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-112", "112", 日別の店("112"), 日別のイベント("112", ["2030-10-15 13:00", "2030-10-15 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-113", "113", 日別の店("113"), 日別のイベント("113", ["2025-10-14 10:00", "2025-10-15 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-114", "114", 日別の店("114"), 日別のイベント("114", ["2025-10-15 10:00", "2030-10-15 10:00"]));
defineEventsSeed("S-F07-01-CBDAY-115", "115", 日別の店("115"), 日別のイベント("115", ["2030-10-16 10:00", "2025-10-15 10:00", "2030-10-15 13:00"]));
// 116: 公開のイベントだけを作り、開催日程は1件も登録しない
defineEventsSeed("S-F07-01-CBDAY-116", "116", 日別の店("116"), 日別のイベント("116", []));


// =====================================================================================================
// 2026-11-16 追加: 共有のバナー設定（イベント管理の全15枠）・共有のブロック（event_sponsor2022051802）を書き換えるケースのシード。
// 書き換える前に全部を画面で控え、ケースの終わりに画面で戻して確かめる（lib/shared_restore.ts）。ケースは1本だけで流す（config/solo_cases.tsv）。
// - 店舗は作らない。シード表の「F0701-<番号>-店」「東京試験店」は試験店A、121 の「F0701-121-他店」は試験店B。
// - 画像は、画像のアップロードでなく、アプリにもとからある公開の画像（画像なしの画像）のアドレスに、見分けの問い合わせの文字を付けて入れる
//   （試験用の画像ファイルの中身を正本が定めない。ケースは画像alt属性で見分ける）。イベントのバナーURL(日)にも同じアドレスを入れる。
// - バナー設定は、シード表の枠を識別番号の小さい枠から順に割り当て、ほかの枠は、表示店舗から試験店A・Bを外すだけで、ほかの値は変えない。
// =====================================================================================================

/** イベント自身のバナー用（設定バナーと画像URLで見分けるため別のアドレスにする） */
export const F0701のイベント画像 = (k: string): string => `/html/template/default/assets/img/noimg.png?f0701ev=${k}-${RUN_MARK}`;
export const F0701の画像 = (k: string): string => `/html/template/default/assets/img/noimg.png?f0701=${k}-${RUN_MARK}`;
type 割り当て = { 画像URL: string; リンク先URL?: string; 店舗: string; 表示タイプ: "1" | "2" | "3"; alt: string };
const バナーを読む = (browser: Browser): Promise<枠の値[]> => withAdminSession(browser, SETUP_ADMIN, async (page) => {
  const p = new BannerSettingPage(page);
  await p.開く();
  return p.全枠の値を読む();
});
const バナーを保存する = (browser: Browser, v: 枠の値[]): Promise<void> => withAdminSession(browser, SETUP_ADMIN, async (page) => {
  const p = new BannerSettingPage(page);
  await p.開く();
  await p.全枠の値を入れる(v);
  await p.保存する();
});

/** 共有のバナー設定の全枠を控えて戻すことを登録し、先頭の枠から 割り当て を入れ、ほかの枠の表示店舗から試験店A・Bを外して保存する */
async function バナー設定を書き換える(browser: Browser, seedId: string, 使う: 割り当て[], issue: (m: string) => void): Promise<void> {
  const 前 = await バナーを読む(browser);
  if (前.length < 使う.length) throw new Error(`${seedId}: バナー設定の枠が ${前.length} 件しかない（${使う.length} 件要る）`);
  const 規則 = /^[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=%]*$/;
  for (const x of 前) {
    const 合う = x.画像URL.length <= 255 && x.リンク先URL.length <= 255 && !/admin\.hareruyamtg\.com/.test(x.画像URL) && 規則.test(x.画像URL) && 規則.test(x.リンク先URL);
    if (!合う) throw new Error(`${seedId}: 識別番号${x.識別番号}の元の値が入力規則に合わず、画面から保存し直せない。書き換えない`);
  }
  const 戻せない = 前.filter((x) => x.画像URL.trim() === "" && x.表示タイプ !== "0");
  if (戻せない.length) throw new Error(`${seedId}: 識別番号${戻せない.map((x) => x.識別番号).join("・")}は画像URLが空で表示タイプが非表示でない。保存し直すと値が変わり元に戻せないので書き換えない`);
  registerRestore(`イベント管理のバナー設定（全${前.length}枠・${seedId}）`, 前,
    async () => { await バナーを保存する(browser, 前); },
    async () => JSON.stringify(await バナーを読む(browser)) === JSON.stringify(前));
  const 外す = new Set<string>([試験店A.id, 試験店B.id]);
  const 後: 枠の値[] = 前.map((x, i) => {
    const u = 使う[i];
    if (!u) return { ...x, 表示店舗: x.表示店舗.filter((v) => !外す.has(v)) };
    return { 識別番号: x.識別番号, 画像URL: u.画像URL, リンク先URL: u.リンク先URL ?? "", 表示店舗: [u.店舗], 言語: ["1"], 表示タイプ: u.表示タイプ, 画像alt属性: u.alt, 並び順: x.並び順 };
  });
  await バナーを保存する(browser, 後);
  const 読んだ = await バナーを読む(browser);
  if (JSON.stringify(読んだ) !== JSON.stringify(後)) throw new Error(`${seedId}: バナー設定を書き換えたが、画面の値が入れた値と一致しない（言語「日本語」の値は1と仮定）`);
  issue(`共有のバナー設定（全${前.length}枠）を画面で控えてから、識別番号の小さい枠から ${使う.map((u) => `「${u.alt}」`).join("・")} を入れ（言語は日本語・並び順は元のまま）、ほかの枠は表示店舗から試験店A・Bを外した。ケースの終わりに画面で元の値へ戻して確かめる`);
  issue("画像URLは、画像のアップロードでなく、アプリにもとからある公開の画像（画像なしの画像）のアドレスに見分けの文字を付けたもの（ケースは画像alt属性で見分ける）");
}

type バナーのイベント = { 名: string; 店舗: string; 公開状態: "公開" | "非公開"; バナー: string; 開始: string };

/** 試験店A・Bを編集できる決まった管理者で、イベントと日程を登録する（バナーURL(日)つき） */
async function バナーつきのイベントを登録する(browser: Browser, issue: (m: string) => void, events: バナーのイベント[]): Promise<void> {
  const account = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await 試験店を用意する(page, 試験店A.店名, issue);
    await 試験店を用意する(page, 試験店B.店名, issue);
    return 試験店舗の管理者を用意する(page, "0701", [試験店A.店名, 試験店B.店名]);
  });
  await withAdminSession(browser, account, async (page) => {
    for (const e of events) await イベントと日程を登録する(page, { イベント名日: e.名, 店舗: e.店舗, 公開状態: e.公開状態, バナーURL日: e.バナー }, [日程(e.開始)]);
  });
  issue(`イベント（${events.map((e) => `${e.名}・開始 ${e.開始}・${e.公開状態}`).join("／")}）は実行の印を付けた名前で登録した`);
}

function バナーのシード(seedId: string, label: string, 使う: (店A: string, 店B: string) => 割り当て[], events?: (店A名: string) => バナーのイベント[]): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const a = await withAdminSession(browser, SETUP_ADMIN, (page) => 試験店を用意する(page, 試験店A.店名, issue));
    notes.set(label, a);
    if (events) await バナーつきのイベントを登録する(browser, issue, events(試験店A.店名));
    await バナー設定を書き換える(browser, seed.シードID, 使う(a, 試験店B.id), issue);
  });
}

const 特設 = (k: string, 店: string, t: "1" | "2" | "3", link?: string): 割り当て => ({ 画像URL: F0701の画像(k), リンク先URL: link, 店舗: 店, 表示タイプ: t, alt: k });
export const F0701_048のリンク = "/test/f0701-feature-link-048";
バナーのシード("S-F07-01-FEATURE-BANNERS-046", "〔店舗ID-F0701-046〕", (a) => [特設("FEATURE-ONLY-046", a, "3"), 特設("FEATURE-BOTH-046", a, "1"), 特設("FEATURE-SLIDE-046", a, "2")]);
バナーのシード("S-F07-01-FEATURE-LIMIT-047", "〔店舗ID-F0701-047〕", (a) => Array.from({ length: 11 }, (_, i) => 特設(`FEATURE-LIMIT-047-${String(i + 1).padStart(2, "0")}`, a, "3")));
バナーのシード("S-F07-01-FEATURE-LINK-048", "〔店舗ID-F0701-048〕", (a) => [特設("FEATURE-LINK-048", a, "3", F0701_048のリンク)]);
バナーのシード("S-F07-01-BANNER-100", "〔店舗ID-F0701-100〕", (a) => [特設("F0701-100-BANNER", a, "2")],
  (店) => [{ 名: rc("F0701-100-BANNER"), 店舗: 店, 公開状態: "公開", バナー: F0701のイベント画像("F0701-100-BANNER"), 開始: 実行日から(0, "23:30") }]);
バナーのシード("S-F07-01-CBSLIDE-120", "〔店舗ID-F0701-120〕", (a) => ["OK", "ENDED", "PRIV"].map((k) => 特設(`F0701-120-${k}`, a, "2")),
  (店) => [
    { 名: rc("F0701-120-OK"), 店舗: 店, 公開状態: "公開", バナー: F0701のイベント画像("F0701-120-OK"), 開始: 実行日から(0, "23:30") },
    { 名: rc("F0701-120-ENDED"), 店舗: 店, 公開状態: "公開", バナー: F0701のイベント画像("F0701-120-ENDED"), 開始: "2025-10-15 10:00" },
    { 名: rc("F0701-120-PRIV"), 店舗: 店, 公開状態: "非公開", バナー: F0701のイベント画像("F0701-120-PRIV"), 開始: 実行日から(1, "15:00") },
  ]);
バナーのシード("S-F07-01-CBSLIDESHOP-121", "〔店舗ID-F0701-121〕", (a, b) => [特設("F0701-121-OK", a, "2"), 特設("F0701-121-OTHER", b, "2")],
  (店) => [
    { 名: rc("F0701-121-OK"), 店舗: 店, 公開状態: "公開", バナー: F0701のイベント画像("F0701-121-OK"), 開始: 実行日から(0, "23:30") },
    { 名: rc("F0701-121-OTHER"), 店舗: 店, 公開状態: "公開", バナー: F0701のイベント画像("F0701-121-OTHER"), 開始: 実行日から(0, "23:30") },
  ]);

// ---- イベント協賛企業様（共有のブロック event_sponsor2022051802 のコードを書き換える） ----
export const F0701_SPONSORのリンク = "/test/f0701-sponsor-a";
const 協賛のコード = [
  `<ul class="p-hareruya-banner__list p-hareruya-banner__list--col-1">`,
  `    <li class="p-hareruya-banner__item">`,
  `        <a class="p-hareruya-banner__link" href="${F0701_SPONSORのリンク}"><img class="p-hareruya-banner__image" src="/html/template/default/assets/img/noimg.png?f0701=sponsor-a" alt="SPONSOR-A" width="382" height="130"></a>`,
  `    </li>`,
  `    <li class="p-hareruya-banner__item">`,
  `        <a class="p-hareruya-banner__link" aria-disabled="true"><img class="p-hareruya-banner__image" src="/html/template/default/assets/img/noimg.png?f0701=sponsor-b" alt="SPONSOR-B" width="382" height="130"></a>`,
  `    </li>`,
  `</ul>`,
].join("\n");

defineSeed("S-F07-01-SPONSOR", async ({ browser, notes, seed }) => {
  const id = seed.シードID;
  const issue = (m: string) => reportSeedIssue(id, m);
  const a = await withAdminSession(browser, SETUP_ADMIN, (page) => 試験店を用意する(page, 試験店A.店名, issue));
  notes.set("〔店舗ID-F0701-共有〕", a);
  const ids = ファイル名のブロックID("event_sponsor2022051802");
  if (ids.length !== 1) throw new Error(`${id}: ファイル名 event_sponsor2022051802 のブロックが ${ids.length} 件（1件のはず）。新しく登録はしない`);
  const blockId = ids[0];
  const 読む = (): Promise<string> => withAdminSession(browser, SETUP_ADMIN, async (page) => { const b = new ブロック管理(page); await b.編集を開く(blockId); return b.コードを読む(); });
  const 書く = (code: string, what: string): Promise<void> => withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const b = new ブロック管理(page);
    await b.編集を開く(blockId);
    await b.コードを入れる(code);
    const r = await b.登録して結果を読む();
    if (!r.成功) throw new Error(`${what}: ブロック（ID ${blockId}）を登録できない: ${r.システムエラー ? "システムエラー" : r.入力エラー.join(" / ")}`);
  });
  const 元 = await 読む();
  registerRestore(`共有のブロック event_sponsor2022051802（ID ${blockId}）のコード`, { 元のコード: 元 },
    async () => { await 書く(元, `${id}: 元に戻す`); },
    async () => (await 読む()) === 元);
  await 書く(協賛のコード, id);
  if ((await 読む()) !== 協賛のコード) throw new Error(`${id}: 保存したブロックのコードが入れた値と違う`);
  await ブロックが届くのを待つ(Date.now());
  await 公開側に出るまで待つ(browser, `${BASE_URL}/ja/events/?shop=${a}`, async (page) => {
    const n = await page.locator('img[alt="SPONSOR-A"]').count();
    return { ok: n > 0, 様子: `イベント大会TOPの SPONSOR-A の画像 ${n} 件` };
  }, `${id}: イベント大会TOPに書き換えたブロックが出る`);
  issue(`共有のブロック event_sponsor2022051802（ID ${blockId}）のコードを画面で控えてから、SPONSOR-A（リンク先 ${F0701_SPONSORのリンク}）・SPONSOR-B（リンクなし）の2件だけのHTMLにした。画像はアプリにもとからある画像なしの画像。ケースの終わりに元のコードへ戻して確かめる。店舗はシード表の「東京試験店」を試験店Aで読み替えた`);
});
