/**
 * F04-01 買い物かごの画面シード。正本: cases/F04-01_seed_data.tsv
 *
 * - S-F04-01-SHOPS（共有）: 本店（店舗ID 1）は既存の店舗を使う。
 *   シードでの解釈（試験店舗の使い回し・2026-11-13 依頼者決定。pages/admin/reuse_store.ts）: 支店Aは店舗を作らず、既にある「試験支店」で読み替える。
 *   本店・支店A・支店Bの3店が要る 001・014・025 は、試験支店（店舗ID 1574）を使わず、支店A=トーナメントセンター 大阪（店舗ID 5）、
 *   支店B=E2E退避用支店（店舗ID 221）で読み替える（店舗は作らない。2026-11-24。店舗の一覧は lib/store_create_ban.ts）。支店の在庫は、
 *   決まった印の登録者・承認者（それぞれの支店に所属する承認者）で入庫する。
 *   正本の固定の配送方法ID（940100101〜103）は、ケースの文が使わないので作らない（支店の配送方法は、開発環境の試験支店の作りのまま）。
 *   支店の在庫を入庫・承認するため、本店・試験支店を編集できる試験用の登録者・承認者を作る（決まった印）。
 * - S-F04-01-SETTINGS（共有・≪共有の設定≫）: 送料無料条件（金額・数量）と入荷通知最大数は、ケースの開始時に spec が
 *   「共有の設定を整える」で正本の値にし、終わるたびに「共有の設定を戻す」で元の値へ戻す。元の値は控えのファイルにも残し、途中で止まっても次の回に戻す。
 * - ケースのシード: 会員はフロントの会員登録（本登録のメールは開発環境の受け口）。商品はグッズ商品CSV登録（購入グループ「通常商品」）と在庫編集・別の管理者の承認。
 *   カートは会員でログインした別のブラウザで、商品詳細から入れる。
 *   シードでの解釈: 購入グループ G1 は既存の「通常商品」を使う（購入グループのマスタを増やさない。ケースは購入グループの名前を確かめない）。
 *   商品名は商品コードと同じ値（印つき）。販売価格は正本が任意のときは1,000円。
 *   画面に出ない番号（プレイヤーID・購入グループID・カートID・明細ID・商品規格ID・在庫ID）は、シード表が呼び名を定めるので DB の参照で読んで控える（書き込みはしない）。
 *   決め打ちの商品コード・メールの前半には実行の印を付ける。
 */
import fs from "node:fs";
import path from "node:path";
import { Browser } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN, STATE_DIR } from "../config/env";
import { query } from "../lib/db";
import { E2E共用店舗 } from "../lib/store_create_ban";
import { 会員の店舗のカートID, カートの明細ID, 購入グループID, 商品の商品規格ID, 店舗の在庫ID, 本店の送料無料条件 } from "../db/f04_01";
import { available as dbAvailable } from "../lib/db";
import { expectSaved } from "../pages/admin/common";
import { プレイヤーID } from "../db/f03_07";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { 試験支店, 試験支店の店舗ID } from "../pages/admin/reuse_store";
import { readArrivalMax, setArrivalMax } from "../pages/admin/f03_07_restock";
import { 管理者, 商品を作って入庫する, 本店の店名 } from "../pages/admin/f04_setup";
import { ShopBasicPage } from "../pages/admin/m10_01_shop";
import { frontLogin } from "../pages/admin/m04_19_order_shortage";
import { ensureMember } from "../pages/admin/member";
import { カートに入れる } from "../pages/front/f04_shopping";
import { CartPage } from "../pages/front/f04_01_cart";
import { markedMail, 本会員を作る } from "./f06-member";

// ---- 支店（共有）。001・014・025 以外の支店Aは使い回しの試験支店で読み替える ----
/** 本店・支店A・支店Bの3店が要るケース */
export const 三店のケース = ["001", "014", "025"];
export type 支店情報 = { 店舗ID: string; 店名: string; ページ: string };
let 三店の支店の控え: Record<"A" | "B", 支店情報> | null = null;
/** 三店のケースの支店A=大阪（店舗ID 5）・支店B=E2E退避用支店（店舗ID 221）。店名・支店URLは開発環境の店舗表で読む */
export function 三店の支店(k: "A" | "B"): 支店情報 {
  if (!三店の支店の控え) {
    if (!dbAvailable) throw new Error("支店の店名・支店URLを読めない（DB を参照できない環境）");
    const 読む = (id: string): 支店情報 => {
      const r = query(`select shop_name, html_class_name from dtb_base_info where id = $1::int`, [id])[0];
      if (!r || !r.shop_name || !r.html_class_name) throw new Error(`店舗ID ${id} の店名・支店URLを店舗表で読めない`);
      return { 店舗ID: id, 店名: String(r.shop_name), ページ: `/${r.html_class_name}` };
    };
    三店の支店の控え = { A: 読む("5"), B: 読む(E2E共用店舗.id) };
  }
  return 三店の支店の控え[k];
}
const 支店Bは無い = (): never => { throw new Error("支店Bは、本店・支店A・支店Bの3店が要るケース（001・014・025）だけが使う"); };
export const 支店のページ = (k: "A" | "B", 番号?: string): string => (番号 && 三店のケース.includes(番号) ? 三店の支店(k).ページ : k === "A" ? 試験支店.ページ : 支店Bは無い());
export const 支店の店名 = (k: "A" | "B", 番号?: string): string => (番号 && 三店のケース.includes(番号) ? 三店の支店(k).店名 : k === "A" ? 試験支店.店名 : 支店Bは無い());
const 店舗ID = new Map<string, string>([["本店", "1"]]);
export const 店舗IDの = (店: 店, 番号?: string): string => {
  if (番号 && 三店のケース.includes(番号) && 店 !== "本店") return 三店の支店(店 === "支店A" ? "A" : "B").店舗ID;
  const id = 店舗ID.get(店);
  if (!id) throw new Error(`${店} の店舗IDをまだ控えていない（S-F04-01-SHOPS）`);
  return id;
};
export type 店 = "本店" | "支店A" | "支店B";
export const 店のページ = (店: 店, 番号?: string): string => (店 === "本店" ? "" : 支店のページ(店 === "支店A" ? "A" : "B", 番号));

const PASS = "Passw0rd!F0401";
// 試験管理者は決まった印で1度だけ作って使い回す（2026-11-11 シードの使い回し）。
// 支店の在庫の承認通知先は、その支店に所属するメンバーの部署だけが選べる（新アプリの StockApprovalType::getDepartmentChoices）ので、
// 承認者は支店（試験支店）の所属で作る（2026-11-12 の夜、本店所属の承認者では「承認通知先のメンバーに…がいる部署が無い」で止まった）。
// 2026-11-13 試験店舗の使い回しで、編集できる店舗が本店・試験支店に変わったので、前の試験管理者（支店A・B を編集できる）とは別の名前で作る。
const F0401登録者: 管理者 = { 名前: rcFixed("F0401登録者試験支店"), account: { loginId: rcFixed("f0401regt").toLowerCase(), password: PASS } };
const F0401承認者: Record<"A", 管理者> = {
  A: { 名前: rcFixed("F0401承認者試験支店"), account: { loginId: rcFixed("f0401aprt").toLowerCase(), password: PASS } },
};

// 三店のケース（001・014・025）用: 本店・大阪・E2E退避用支店を編集できる登録者と、それぞれの支店に所属する承認者（決まった印で1度だけ作って使い回す）
const F0401登録者三店: 管理者 = { 名前: rcFixed("F0401登録者三店"), account: { loginId: rcFixed("f0401reg3").toLowerCase(), password: PASS } };
const F0401承認者三店: Record<"A" | "B", 管理者> = {
  A: { 名前: rcFixed("F0401承認者大阪"), account: { loginId: rcFixed("f0401apr3a").toLowerCase(), password: PASS } },
  B: { 名前: rcFixed("F0401承認者退避"), account: { loginId: rcFixed("f0401apr3b").toLowerCase(), password: PASS } },
};
let 三店の管理者の用意済み = false;
async function 三店の管理者を用意する(browser: Browser): Promise<void> {
  if (三店の管理者の用意済み) return;
  const 本店 = await 本店の店名(browser);
  const A = 三店の支店("A").店名, B = 三店の支店("B").店名;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const [a, 所属] of [[F0401登録者三店, 本店], [F0401承認者三店.A, A], [F0401承認者三店.B, B]] as [管理者, string][]) {
      await ensureMember(page, {
        名前: a.名前, 所属店舗: 所属, ログインID: a.account.loginId, メールアドレス: `${a.account.loginId}@example.test`,
        パスワード: a.account.password, 権限: "システム管理者", デフォルト検索表示店舗: 所属, 編集可能店舗: [本店, A, B],
      });
    }
  });
  三店の管理者の用意済み = true;
}

defineSeed("S-F04-01-SHOPS", async ({ browser, notes }) => {
  const 本店 = await 本店の店名(browser);
  const id = 試験支店の店舗ID();
  店舗ID.set("支店A", id);
  notes.set("〔店舗ID-F0401-共有A〕", id);
  notes.set("〔店舗ID-F0401-共有B〕", E2E共用店舗.id);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const [a, 所属] of [[F0401登録者, 本店], [F0401承認者.A, 試験支店.店名]] as [管理者, string][]) {
      await ensureMember(page, {
        名前: a.名前, 所属店舗: 所属, ログインID: a.account.loginId, メールアドレス: `${a.account.loginId}@example.test`,
        パスワード: a.account.password, 権限: "システム管理者", デフォルト検索表示店舗: 所属, 編集可能店舗: [本店, 試験支店.店名],
      });
    }
  });
});

// ---- 共有の設定（送料無料条件・入荷通知最大数）。ケースの開始時に整え、終わるたびに戻す ----
type 設定の値 = { 金額: string; 数量: string; 入荷通知上限: string };
const 控え = path.join(STATE_DIR, "f04_01_shared_original.json");
defineSeed("S-F04-01-SETTINGS", async () => { /* 書き換えはケースの開始時（spec の 共有の設定を整える）。ここでは何もしない */ });

/** 画面の金額・数量は「30,000」のように桁区切りが付くことがあるので、数字だけにして比べる・控える */
const 数字だけ = (v: string): string => v.replace(/[,\s]/g, "");

async function 今の値(browser: Browser): Promise<設定の値> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = new ShopBasicPage(page);
    await p.open();
    const 金額 = 数字だけ(await p.値("送料無料条件(金額)"));
    const 数量 = 数字だけ(await p.値("送料無料条件(数量)"));
    return { 金額, 数量, 入荷通知上限: await readArrivalMax(page) };
  });
}

/** DB の本店の送料無料条件が v になるまで待つ（最大 waitMs）。DB を使えない環境では true */
async function DBの送料無料条件を待つ(v: 設定の値, waitMs: number): Promise<boolean> {
  if (!dbAvailable) return true;
  const until = Date.now() + waitMs;
  for (;;) {
    const d = 本店の送料無料条件();
    if (d.金額 === 数字だけ(v.金額) && d.数量 === 数字だけ(v.数量)) return true;
    if (Date.now() > until) return false;
    await new Promise((r) => setTimeout(r, 3_000));
  }
}

async function 書く(browser: Browser, v: 設定の値, 今: 設定の値, what: string): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    if (数字だけ(v.金額) !== 数字だけ(今.金額) || 数字だけ(v.数量) !== 数字だけ(今.数量)) {
      const p = new ShopBasicPage(page);
      await p.open();
      await p.入れる("送料無料条件(金額)", 数字だけ(v.金額));
      await p.入れる("送料無料条件(数量)", 数字だけ(v.数量));
      // 押したあと画面が移る（保存して読み込み直す）のを待つ。読み込みの終わりだけを待つと、保存の前に先へ進んで画面を閉じ、
      // 開発環境が遅いときに保存の要求が途中で切れる（2026-11-13 夜: 戻したつもりの送料無料条件が 5,000 のまま残った）
      await Promise.all([
        page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }),
        p.設定ボタン.click({ timeout: 30_000 }),
      ]);
      await page.waitForLoadState("load");
      await expectSaved(page, `${what}（送料無料条件 金額「${v.金額 || "設定なし"}」・数量「${v.数量 || "設定なし"}」）`);
      // 保存されたことを DB で確かめる（画面を閉じる前に）
      if (!(await DBの送料無料条件を待つ(v, 60_000))) throw new Error(`${what}: 送料無料条件が DB で ${JSON.stringify(本店の送料無料条件())} のまま（入れた値 金額「${v.金額}」・数量「${v.数量}」）`);
    }
    if (v.入荷通知上限 !== 今.入荷通知上限) await setArrivalMax(page, v.入荷通知上限);
  });
}
/** 共有の設定をケースの開始時の値にする（元の値は控えのファイルに残す。前の回の控えがあれば、それが元の値） */
export async function 共有の設定を整える(browser: Browser, v: 設定の値): Promise<void> {
  const 今 = await 今の値(browser);
  if (!fs.existsSync(控え)) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(控え, JSON.stringify(今));
  }
  await 書く(browser, v, 今, "共有の設定をケースの開始時の値にする");
}
/**
 * 共有の設定を元の値へ戻し、戻った値を確かめて返す（戻せなかったときは文を返す）。
 * 送料無料条件は DB で、入荷通知最大数は画面で確かめ、戻っていなければ最大3回まで戻し直す。控えのファイルは、元の値に戻ったと確かめてから消す。
 */
export async function 共有の設定を戻す(browser: Browser): Promise<string> {
  if (!fs.existsSync(控え)) return "";
  const 元読み = JSON.parse(fs.readFileSync(控え, "utf-8")) as 設定の値;
  const 元: 設定の値 = { 金額: 数字だけ(元読み.金額), 数量: 数字だけ(元読み.数量), 入荷通知上限: 元読み.入荷通知上限 };
  let 後: 設定の値 = await 今の値(browser);
  let 失敗 = "";
  for (let i = 0; i < 3; i++) {
    // 書き直すかは、DB を見られるなら DB の送料無料条件で決める。画面が元の値（30,000）を出していても DB が 5,000 のままのことがあり、
    // 画面の値だけで決めると書き直さずに終わっていた（2026-11-13 夜 053: 画面 30,000・DB 5,000）
    const 判断の値: 設定の値 = dbAvailable ? { ...後, ...本店の送料無料条件() } : 後;
    try { await 書く(browser, 元, 判断の値, `共有の設定を元の値へ戻す（${i + 1}回目）`); } catch (e) { 失敗 = (e as Error).message.split("\n")[0]; }
    後 = await 今の値(browser);
    const DBで戻った = await DBの送料無料条件を待つ(元, 30_000);
    if (DBで戻った && 後.金額 === 元.金額 && 後.数量 === 元.数量 && 後.入荷通知上限 === 元.入荷通知上限) {
      fs.rmSync(控え, { force: true });
      return "";
    }
  }
  return `共有の設定を元の値へ戻せていない（元 ${JSON.stringify(元)}・今 ${JSON.stringify(後)}・DB ${dbAvailable ? JSON.stringify(本店の送料無料条件()) : "見られない"}${失敗 ? `・${失敗}` : ""}）`;
}

// ---- ケースのシード ----
export type 品 = { 字: string; 店: 店; 価格?: number; 在庫: number; 上限?: number; カート: number };
type 定め = { 番号: string; 接頭: "f0401" | "cbf0401"; 品: 品[] };
export const 会員の = (d: { 番号: string; 接頭: string }) => ({ メール: markedMail(`${d.接頭}-${d.番号}`), パスワード: "Passw0rd!F0401" });
export const 商品コードの = (d: { 番号: string; 接頭: string }, 字: string): string => rc(`${d.接頭 === "cbf0401" ? "CBF0401" : "F0401"}-${字}-${d.番号}`);

/** シードが作った商品（字 → 商品ID・商品規格ID・在庫ID・店舗）と会員 */
export type 作ったもの = { 会員ID: string; 品: Map<string, { 商品ID: string; 商品規格ID: string; 在庫ID: string; 店: 店; 商品コード: string }> };
const 作った = new Map<string, 作ったもの>();
export function 作ったものの(番号: string): 作ったもの {
  const x = 作った.get(番号);
  if (!x) throw new Error(`F04-01 の ${番号} のシードをまだ作っていない`);
  return x;
}

/** シード表の文に出る呼び名を、作ったものから控える（シード表が定める呼び名だけ） */
function 呼び名を控える(seedId: string, notes: Notes, d: 定め, x: 作ったもの): void {
  const s = getSeed(seedId);
  const labels = Notes.labelsIn(s["状態・属性"] + s.投入方法).filter((l) => !l.includes("…"));
  for (const l of labels) {
    const m = /^〔([^-〕]+)-F0401-(\d{3})([A-Z]?)(本店|支店A|支店B)?〕$/.exec(l);
    if (!m) throw new Error(`${seedId}: 呼び名 ${l} の読み方が決まらない`);
    const [, 種類, , 字, 店名] = m;
    const p = 字 ? x.品.get(字) : (x.品.size === 1 ? [...x.品.values()][0] : undefined);
    const 店: 店 = (店名 as 店) ?? p?.店 ?? (d.品[0]?.店 ?? "本店");
    let v = "";
    if (種類 === "会員ID") v = x.会員ID;
    else if (種類 === "プレイヤーID") v = プレイヤーID(x.会員ID) ?? "";
    else if (種類 === "購入グループID") v = 購入グループID("通常商品");
    else if (種類 === "商品ID") v = p?.商品ID ?? "";
    else if (種類 === "商品規格ID") v = p?.商品規格ID ?? "";
    else if (種類 === "在庫ID") v = p?.在庫ID ?? "";
    else if (種類 === "カートID") {
      v = 会員の店舗のカートID(x.会員ID, 店舗IDの(店, d.番号));
      // 商品を1件も入れていないカートは、行がまだ作られない（ケースの手順・期待結果はこの番号を使わない）
      if (!v && !d.品.some((q) => q.店 === 店 && q.カート > 0)) v = "（商品を入れていないので、カートの行はまだ作られていない）";
    }
    else if (種類 === "明細ID") v = p ? カートの明細ID(x.会員ID, 店舗IDの(p.店, d.番号), p.商品規格ID) : "";
    if (!v) throw new Error(`${seedId}: 呼び名 ${l} の値を読めない（作っていないか、画面が振っていない）`);
    notes.set(l, v);
  }
}

function ケースのシード(seedId: string, d: 定め): void {
  defineSeed(seedId, { needs: ["S-F04-01-SHOPS"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const 会員 = 会員の(d);
    const 会員ID = await 本会員を作る(browser, { 姓: "F0401試験", 名: d.番号, セイ: "シケン", メイ: "カイイン", 前半: `${d.接頭}-${d.番号}`, パスワード: 会員.パスワード });
    const x: 作ったもの = { 会員ID, 品: new Map() };
    for (const 店 of ["本店", "支店A", "支店B"] as 店[]) {
      const items = d.品.filter((p) => p.店 === 店);
      if (items.length === 0) continue;
      const 三店 = 三店のケース.includes(d.番号);
      if (三店 && 店 !== "本店") await 三店の管理者を用意する(browser);
      const 店名 = 店 === "本店" ? await 本店の店名(browser) : 支店の店名(店 === "支店A" ? "A" : "B", d.番号);
      const made = await 商品を作って入庫する(browser, seedId, items.map((p) => ({
        商品コード: 商品コードの(d, p.字), 商品名: 商品コードの(d, p.字), 価格: String(p.価格 ?? 1000), 入庫数: p.在庫, 入庫方法: "在庫編集" as const,
        在庫変動理由: "結合テスト用", ...(p.上限 !== undefined ? { CSVの値: { "販売制限数": String(p.上限) } } : {}),
      })), issue, 店 === "本店" ? {} : { 店舗名: 店名, 登録者: 三店 ? F0401登録者三店 : F0401登録者, 承認者: 三店 ? F0401承認者三店[店 === "支店A" ? "A" : "B"] : 店 === "支店A" ? F0401承認者.A : 支店Bは無い() });
      items.forEach((p, i) => {
        const 商品規格ID = 商品の商品規格ID(made[i].productId);
        x.品.set(p.字, { 商品ID: made[i].productId, 商品規格ID, 在庫ID: 店舗の在庫ID(商品規格ID, 店舗IDの(店, d.番号)), 店, 商品コード: made[i].商品コード });
      });
    }
    const 入れる = d.品.filter((p) => p.カート > 0);
    if (入れる.length === 0) {
      // 本店の買い物かごに商品を入れず、買い物かご画面で商品が0件であることを確かめる（031・053）
      const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
      try {
        await hideDebugToolbar(ctx);
        const page = await ctx.newPage();
        await frontLogin(page, 会員);
        const cart = new CartPage(page);
        await cart.開く();
        if ((await cart.商品の行.count()) !== 0) throw new Error(`${seedId}: 会員の本店の買い物かごに商品がある（0件のはず）`);
      } finally { await ctx.close(); }
    }
    if (入れる.length) {
      const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
      try {
        await hideDebugToolbar(ctx);
        const page = await ctx.newPage();
        await frontLogin(page, 会員);
        for (const p of 入れる) await カートに入れる(page, 店のページ(p.店, d.番号), x.品.get(p.字)!.商品ID, p.カート, `${seedId}: ${p.店}の商品${p.字}をカートへ`);
      } finally { await ctx.close(); }
    }
    作った.set(d.番号, x);
    呼び名を控える(seedId, notes, d, x);
  });
}

const 三店 = (): 品[] => [
  { 字: "A", 店: "本店", 在庫: 10, カート: 1 }, { 字: "B", 店: "本店", 在庫: 10, カート: 1 },
  { 字: "C", 店: "支店A", 在庫: 10, カート: 1 }, { 字: "D", 店: "支店A", 在庫: 10, カート: 1 },
  { 字: "E", 店: "支店B", 在庫: 10, カート: 1 }, { 字: "F", 店: "支店B", 在庫: 10, カート: 1 },
];
const 支店Aの二品 = (): 品[] => [{ 字: "C", 店: "支店A", 在庫: 10, カート: 1 }, { 字: "D", 店: "支店A", 在庫: 10, カート: 1 }];
const 本店A = (o: Partial<品> = {}): 品[] => [{ 字: "A", 店: "本店", 在庫: 10, カート: 1, ...o }];
const 本店AB = (): 品[] => [{ 字: "A", 店: "本店", 在庫: 10, カート: 1 }, { 字: "B", 店: "本店", 在庫: 10, カート: 1 }];

export const ケースの定め: Record<string, { seedId: string; d: 定め }> = {};
const 定める = (seedId: string, 番号: string, 品: 品[], 接頭: 定め["接頭"] = "f0401") => {
  const d = { 番号, 接頭, 品 };
  ケースの定め[番号] = { seedId, d };
  ケースのシード(seedId, d);
};
for (const n of ["001", "014", "025"]) 定める(`S-F04-01-CASE-${n}`, n, 三店());
for (const n of ["002", "013", "018", "024", "026"]) 定める(`S-F04-01-CASE-${n}`, n, 支店Aの二品());
定める("S-F04-01-CASE-003", "003", 本店A({ 価格: 1000, 上限: 10, カート: 1 }));
定める("S-F04-01-CASE-004", "004", 本店A({ 価格: 1000, 上限: 10, カート: 2 }));
定める("S-F04-01-CASE-005", "005", 本店A({ 価格: 1000, 上限: 10, カート: 1 }));
定める("S-F04-01-CASE-006", "006", [{ 字: "S", 店: "本店", 在庫: 2, 上限: 10, カート: 2 }]);
定める("S-F04-01-CASE-007", "007", [{ 字: "L", 店: "本店", 在庫: 10, 上限: 4, カート: 4 }]);
for (const n of ["008", "009", "019", "020"]) 定める(`S-F04-01-CASE-${n}`, n, 本店A({ 上限: 10, カート: 1 }));
定める("S-F04-01-CASE-011", "011", [{ 字: "T", 店: "本店", 在庫: 5, 上限: 5, カート: 1 }]);
定める("S-F04-01-CASE-012", "012", [{ 字: "T", 店: "本店", 在庫: 5, 上限: 5, カート: 1 }]);
定める("S-F04-01-CASE-027", "027", 本店A({ 価格: 1000, カート: 1 }));
定める("S-F04-01-CASE-028", "028", 本店A({ 価格: 1000, カート: 5 }));
定める("S-F04-01-CASE-029", "029", [{ 字: "Q", 店: "本店", 価格: 100, 在庫: 10, カート: 3 }]);
定める("S-F04-01-CASE-030", "030", 本店A({ 価格: 1000, カート: 1 }));
定める("S-F04-01-CASE-031", "031", []);
定める("S-F04-01-CASE-048", "048", 本店A({ 価格: 1000, 上限: 10, カート: 1 }));
定める("S-F04-01-CASE-049", "049", [{ 字: "A", 店: "本店", 価格: 100, 在庫: 2000, 上限: 2000, カート: 1 }]);
定める("S-F04-01-CASE-053", "053", 本店A({ カート: 0 }));
定める("S-F04-01-CASE-054", "054", [{ 字: "R", 店: "本店", 価格: 100, 在庫: 10, カート: 1 }, { 字: "S", 店: "本店", 価格: 200, 在庫: 10, カート: 2 }]);
定める("S-F04-01-CASE-055", "055", 本店AB());
定める("S-F04-01-CASE-056", "056", 本店A({ 価格: 1000, カート: 1 }));
定める("S-F04-01-CBBRNOSET-060", "060", [{ 字: "C", 店: "支店A", 価格: 1000, 在庫: 10, カート: 1 }], "cbf0401");
定める("S-F04-01-CBMAINCNTLOW-061", "061", 本店A({ 価格: 1000, カート: 1 }), "cbf0401");
定める("S-F04-01-CBBOTHREACH-062", "062", 本店A({ 価格: 1000, カート: 5 }), "cbf0401");
定める("S-F04-01-CBAMTONLY-063", "063", 本店A({ 価格: 1000, カート: 5 }), "cbf0401");
定める("S-F04-01-CBDELONE-064", "064", 本店AB(), "cbf0401");
定める("S-F04-01-CBDELALL-065", "065", 本店AB(), "cbf0401");
定める("S-F04-01-CBVIEWBR-066", "066", 支店Aの二品(), "cbf0401");
