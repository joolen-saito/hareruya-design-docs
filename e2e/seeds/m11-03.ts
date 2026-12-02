/**
 * M11-03 権限管理のシード（開発環境で作れる 036 の会員だけ）。正本: cases/M11-03_seed_data.tsv
 *
 * - S-M11-03-FRONT-MEMBER-036: フロントの会員登録で本会員を作る（seeds/f06-member.ts の 本会員を作る。本登録のメールの URL を開く）。
 *   メールアドレスの前半に実行の印を付ける（正本は m1103-036-member@example.test。同じアドレスの会員が開発環境にあると作れないため。依頼者決定 2026-10-28）。
 *   お名前は「結合」「太郎」、パスワードは正本どおり。会員IDは管理画面の会員一覧で控える（〔会員ID-M1103-036〕）。
 *
 * 権限グループ・拒否設定のシード（NAV・VIEW-ONLY・PREFIX・CASE・DPNAV。依頼者決定 2026-11-14「権限のマスタは、試験用の権限グループなどを足すだけなら作ってよい」）:
 *   権限のマスターへの行（マスタデータ管理画面）と、メンバー（メンバー登録画面）は画面で作る。権限の名前・ログインID・メンバーの名前に、
 *   実行をまたいで使い回す決まった印（-E2E）を付け、あれば使い回す（2026-12-01。以前は実行の印で流すたびに足し、権限が溜まった）。
 *   権限の拒否設定は「記載の拒否URLだけ」にするので、権限管理の画面ではなく DB で足す（シード表の「画面で指定できないためDBへ直接設定する」のとおり。
 *   lib/db_write.ts の insertOwnRows。E2E が作った権限だけ。既存の権限・拒否URL・権限URLのマスタには触れない）。
 *   正本の権限グループID（26085 など）は画面が振る番号に読み替える。
 *
 * 権限URLマスターを全件消して置き換えるシード（L-URL・L-CATEGORY ほか）と、身分証画像のシードは作らない
 * （review/recheck_not_buildable_M11-03.tsv・review/M11-03_progress_2026-11-11_dev.md）。
 */
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { rcFixed } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { SETUP_ADMIN } from "../config/env";
import { ensureAuthorityMasterRow } from "../pages/admin/m04_22_move_transfer_csv";
import { ensureMemberFixed } from "../pages/admin/member";
import { 試験支店 } from "../pages/admin/reuse_store";
import { 権限に拒否URLを足す } from "../db/m11_03";
import { markedMail, 本会員を作る } from "./f06-member";
import { BASE_URL } from "../config/env";
import { hideDebugToolbar } from "../lib/session";
import { frontLogin } from "../pages/admin/m04_19_order_shortage";
import { IdentificationPage, スマホ端末, テスト用カメラを用意する, 全撮影枠 } from "../pages/front/f06_13_identification";

export const M1103_036 = { 前半: "m1103-036-member", パスワード: "Pw-M1103-036!" };
export const M1103_036のメール = (): string => markedMail(M1103_036.前半);

defineSeed("S-M11-03-FRONT-MEMBER-036", async ({ browser, notes, seed }) => {
  const id = await 本会員を作る(browser, { 姓: "結合", 名: "太郎", セイ: "ケツゴウ", メイ: "タロウ", 前半: M1103_036.前半, パスワード: M1103_036.パスワード });
  const s = getSeed(seed.シードID);
  if (Notes.labelsIn(s["状態・属性"] + s.投入方法).includes("〔会員ID-M1103-036〕")) notes.set("〔会員ID-M1103-036〕", id);
});

// ---- 権限グループ・拒否設定のシード ----

export type 試験権限の定め = { 控え: string; 権限名: string; 名前: string; ログインID: string; パスワード: string; 拒否URL: string[] };

/** ケースが使うログインの情報（シードを作ったあとに読む） */
const accounts = new Map<string, Account>();
export function M1103のアカウント(seedId: string): Account {
  const a = accounts.get(seedId);
  if (!a) throw new Error(`${seedId} のシードがまだ作られていない（管理者のログイン情報が無い）`);
  return a;
}

/**
 * 試験権限と、その権限のメンバーの名前・ログインID。実行をまたいで使い回す決まった印（-E2E）を付ける（2026-12-01 依頼者の承認）。
 * 以前は実行の印を付けて流すたびに権限を足しており、権限が溜まって権限管理の画面のチェック欄が送信の上限（10,000）を超え、保存が壊れた。
 * いまは権限のマスターに同じ名前の行があれば使い、拒否URLは指定と同じなら何もしない（違えば止める）。メンバーもログインIDで探して使う。
 */
function 試験権限の名前(d: 試験権限の定め): { 権限名: string; 名前: string; account: Account } {
  return { 権限名: rcFixed(d.権限名), 名前: rcFixed(d.名前), account: { loginId: rcFixed(d.ログインID).toLowerCase(), password: d.パスワード } };
}

export function 試験権限を定める(seedId: string, d: 試験権限の定め): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const { 権限名, 名前, account } = 試験権限の名前(d);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(120_000);
      const id = await ensureAuthorityMasterRow(page, 権限名);
      reportSeedIssue(seedId, `権限「${d.権限名}」は、実行をまたいで使い回す印を付けた「${権限名}」を権限のマスターで使った（無ければ足す。正本の権限グループID は画面が振った番号 ${id} に読み替え）。拒否URLは ${d.拒否URL.join("、")} だけを DB で足した（E2E が作った権限だけ。済んでいれば足さない。既存の権限・拒否URLには触れない）`);
      if (d.拒否URL.length > 0) 権限に拒否URLを足す(権限名, d.拒否URL);
      const メンバーID = await ensureMemberFixed(page, {
        名前, 所属店舗: 試験支店.店名, ログインID: account.loginId, メールアドレス: `${account.loginId}@example.test`,
        パスワード: account.password, 権限: 権限名, デフォルト検索表示店舗: 試験支店.店名, 編集可能店舗: [試験支店.店名],
      }, (m) => reportSeedIssue(seedId, m));
      const s = getSeed(seed.シードID);
      if (Notes.labelsIn(s["状態・属性"] + s.投入方法).includes(d.控え)) notes.set(d.控え, メンバーID);
    });
    await withAdminSession(browser, account, async () => undefined); // 作ったメンバーでログインできること
    accounts.set(seedId, account);
  });
}

// ---- 身分証画像のシード（017・018・019）----
// 正本は会員・選手情報・身分証画像・権限グループ・拒否設定・メンバーを固定の番号で DB に足し、画像を保存先へ置く。
// ここでは同じ状態を画面で作る（番号は画面が振った番号に読み替え）: 会員はフロントの会員登録、身分証画像はフロントのオンライン本人確認の申請
// （撮影4枠・保存先へ画像が置かれる）、権限グループとメンバーは管理画面。拒否設定「身分証閲覧不可権限」だけは
// 画面で指定できないため、E2E が作った権限にだけ DB で足す（seeds 上の 試験権限を定める と同じ）。

/** シードID → 会員（身分証画像を申請した会員）の管理画面の会員ID */
const 身分証会員 = new Map<string, string>();
export function M1103の身分証会員ID(seedId: string): string {
  const id = 身分証会員.get(seedId);
  if (!id) throw new Error(`${seedId} のシードがまだ作られていない（会員IDが無い）`);
  return id;
}

async function 身分証画像つきの会員を作る(browser: import("@playwright/test").Browser, seedId: string, 番号: string): Promise<void> {
  const 前半 = `m1103-${番号}-idm`;
  const パスワード = `Pw-M1103-${番号}-idm!`;
  const 会員ID = await 本会員を作る(browser, { 姓: "結合", 名: `身分証${番号}`, セイ: "ケツゴウ", メイ: "ミブンショウ", 前半, パスワード });
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, ...スマホ端末 });
  try {
    await hideDebugToolbar(context);
    await テスト用カメラを用意する(context);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    page.setDefaultNavigationTimeout(120_000);
    await frontLogin(page, { メール: markedMail(前半), パスワード });
    const p = new IdentificationPage(page);
    await p.開く();
    await p.種類を選ぶ("自動車運転免許証");
    await p.撮影画面へ();
    for (const 枠 of 全撮影枠) await p.撮影する(枠);
    await p.同意する();
    await p.確定を押す();
    if (!(await p.申請完了画面か())) throw new Error(`${seedId}: 会員の身分証画像の申請が完了の画面にならない`);
  } finally { await context.close(); }
  reportSeedIssue(seedId, `正本の固定の番号（会員ID・選手情報ID・身分証画像ID・メンバーID・権限グループID・拒否設定ID）は、画面が振った番号に読み替えた。身分証画像は、フロントのオンライン本人確認でテスト用カメラの絵を申請して保存先へ置いた（画像識別子は画面が振った名前）。会員は ${会員ID}`);
  身分証会員.set(seedId, 会員ID);
}

/** 権限グループ・メンバー（拒否設定が空なら権限グループは画面で作るだけ） */
async function 身分証用の管理者を作る(browser: import("@playwright/test").Browser, seedId: string, d: 試験権限の定め, 番号: string): Promise<void> {
  const { 権限名, 名前, account } = 試験権限の名前(d);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const id = await ensureAuthorityMasterRow(page, 権限名);
    reportSeedIssue(seedId, `権限「${d.権限名}」は、実行をまたいで使い回す印を付けた「${権限名}」を権限のマスターで使った（無ければ足す。権限グループID は画面が振った番号 ${id}）。` +
      (d.拒否URL.length > 0 ? `拒否設定は ${d.拒否URL.join("、")} だけを DB で足した（E2E が作った権限だけ。済んでいれば足さない）` : "拒否設定は持たない（会員詳細画面と身分証画像を許可）"));
    if (d.拒否URL.length > 0) 権限に拒否URLを足す(権限名, d.拒否URL);
    await ensureMemberFixed(page, {
      名前, 所属店舗: 試験支店.店名, ログインID: account.loginId, メールアドレス: `${account.loginId}@example.test`,
      パスワード: account.password, 権限: 権限名, デフォルト検索表示店舗: 試験支店.店名, 編集可能店舗: [試験支店.店名],
    }, (m) => reportSeedIssue(seedId, m));
  });
  await withAdminSession(browser, account, async () => undefined);
  accounts.set(`${seedId}#${番号}`, account);
}

const 身分証制限 = (n: string): 試験権限の定め => ({ 控え: "", 権限名: `身分証制限権限-${n}`, 名前: `身分証制限メンバー${n}`, ログインID: `id_restricted-${n}`, パスワード: `Passw0rd-${n}!M1103R-${n}`, 拒否URL: ["身分証閲覧不可権限"] });
const 身分証許可 = (n: string): 試験権限の定め => ({ 控え: "", 権限名: `身分証許可権限-${n}`, 名前: `身分証許可メンバー${n}`, ログインID: `id_allowed-${n}`, パスワード: `Passw0rd-${n}!M1103A-${n}`, 拒否URL: [] });

defineSeed("S-M11-03-ID-IMAGE-017", async ({ browser, seed }) => {
  await 身分証画像つきの会員を作る(browser, seed.シードID, "017");
  await 身分証用の管理者を作る(browser, seed.シードID, 身分証制限("017"), "R");
});
defineSeed("S-M11-03-ID-IMAGE-018", async ({ browser, seed }) => {
  await 身分証画像つきの会員を作る(browser, seed.シードID, "018");
  await 身分証用の管理者を作る(browser, seed.シードID, 身分証制限("018"), "R");
});
defineSeed("S-M11-03-ID-IMAGE-019", async ({ browser, seed }) => {
  await 身分証画像つきの会員を作る(browser, seed.シードID, "019");
  await 身分証用の管理者を作る(browser, seed.シードID, 身分証許可("019"), "A");
  await 身分証用の管理者を作る(browser, seed.シードID, 身分証制限("019"), "R");
});

/** 身分証画像のシードの管理者（番号 "R"=制限側・"A"=許可側） */
export function M1103の身分証管理者(seedId: string, 側: "R" | "A"): Account {
  return M1103のアカウント(`${seedId}#${側}`);
}

試験権限を定める("S-M11-03-DPNAV-041", { 控え: "〔メンバーID-M1103-041〕", 権限名: "左ナビ混在確認権限M1103-041", 名前: "左ナビ混在確認メンバー041", ログインID: "m1103_nav-041", パスワード: "Passw0rd-M1103041", 拒否URL: ["/product"] });
試験権限を定める("S-M11-03-PREFIX-034", { 控え: "〔メンバーID-M1103-034〕", 権限名: "配下拒否試験権限-M1103-034", 名前: "配下拒否試験メンバー034", ログインID: "m1103-034-member", パスワード: "Pw-M1103-034!", 拒否URL: ["/product"] });
試験権限を定める("S-M11-03-CASE-035", { 控え: "〔メンバーID-M1103-035〕", 権限名: "大文字拒否試験権限-M1103-035", 名前: "大文字拒否試験メンバー035", ログインID: "m1103-035-member", パスワード: "Pw-M1103-035!", 拒否URL: ["/PRODUCT/LIST"] });
試験権限を定める("S-M11-03-VIEW-ONLY-023", { 控え: "〔メンバーID-M1103-023〕", 権限名: "閲覧専用権限-023", 名前: "閲覧専用メンバー023", ログインID: "view_only-023", パスワード: "Passw0rd-023!M1103V-023", 拒否URL: ["/product/product/new", "/product/edit"] });
