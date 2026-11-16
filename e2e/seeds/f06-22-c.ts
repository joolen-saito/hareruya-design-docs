/**
 * F06-22 お問い合わせ のシード（-c。2026-11-16 に書いた、受付側のメールの宛先 042〜045 の分）。正本: cases/F06-22_seed_data.tsv
 *
 * - 開始時に一致するお問い合わせが0件のシード（CONTACT-042〜045）: 入力用メールアドレスの前半に実行の印を付けた新しいアドレスで0件を成り立たせ、
 *   DBの参照で確かめる（seeds/f06-22-b.ts の他の CONTACT-… と同じ読み替え）。
 * - 受付アドレス（S-F06-22-MAIL の「開始時にショップ基本情報の受付アドレスを base-contact@example.test」・S-F06-22-STORES の店舗の受付アドレス）:
 *   S-F06-22-MAIL・STORES は他のケースと共有で、書き換えない作り（seeds/f06-22-b.ts）。この分のケースは、ケースの開始時（手順1の前）に
 *   下の部品で、書き換える前の値を lib/shared_restore.ts に登録してから書き換え、ケースの終わりに画面で戻して確かめる（1本だけで流す）。
 *   - ショップ基本情報の受付アドレス: 店舗基本設定の「問い合わせ専用メールアドレス」（共有の設定）。
 *   - 店舗の受付アドレス: 店舗登録の「問い合わせ専用メールアドレス」。元からある店舗は書き換えないので、「公開営業店10」「公開営業店20」の役は
 *     E2E の店舗（使い回す店舗の表の 5006・4973。公開・開店）が受け持つ（pages/admin/store_setting_restore.ts）。
 * - メール試験設備: 開発環境のメールの受け口（lib/mail.ts）。example.test あてのメールはそこに届く。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { お問い合わせ } from "../db/f06_22";
import { 表示の値の一覧 } from "../db/store_pick";
import { available } from "../lib/db";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { ShopBasicPage, 控え } from "../pages/admin/m10_01_shop";
import { 店舗の設定をケースの間だけ書き換える } from "../pages/admin/store_setting_restore";
import { defineSeed } from "./current_seed";
import { mailOf } from "./f06-22-b";
import { 店舗 } from "./f06-22";
import { rc } from "../lib/run_marker";
import { 会員の選手ID, 事前予約期間の終了, 事前予約期間の終了を書く } from "../db/f06_22_c";
import { F0622_ADMIN, 試験管理者を用意する } from "../pages/admin/f06_22_setup";
import { openEventCreate, registerEvent } from "../pages/admin/event";
import { registerSchedule } from "../pages/admin/schedule";
import { 申込を登録する } from "../pages/admin/f06_14_setup";

/** 入力用メールアドレスの前半（シード表の値。前半に実行の印を付けて使う） */
export const 受付確認の入力メール: Record<string, string> = {
  "042": "requester-store", "043": "requester-subject", "044": "requester-store-fallback", "045": "requester-base",
};
for (const [k, 前半] of Object.entries(受付確認の入力メール)) {
  defineSeed(`S-F06-22-CONTACT-${k}`, async () => {
    if (!available) { reportSeedIssue(`S-F06-22-CONTACT-${k}`, "この環境はDB確認ができないため、開始時の一致するお問い合わせが0件であることを確かめていない"); return; }
    const n = お問い合わせ(mailOf(前半)).length;
    if (n !== 0) throw new Error(`メールアドレス ${mailOf(前半)} のお問い合わせが開始時に ${n} 件ある`);
  });
}

/** 店舗の受付アドレスを確かめる役の E2E の店舗（公開・開店）。10 = 受付アドレスあり、20 = 受付アドレス空 */
export const 受付の店舗 = { "10": "5006", "20": "4973" } as const;
/** E2E の店舗の、お問い合わせ画面の店舗選択での表示名（略称） */
export function 受付の店舗の表示(k: "10" | "20"): string {
  const v = 表示の値の一覧([受付の店舗[k]])[0];
  if (!v) throw new Error(`E2E の店舗 ${受付の店舗[k]} が無い`);
  return v.略称 || v.店名;
}

/** ショップ基本情報の受付アドレス（店舗基本設定の問い合わせ専用メールアドレス）を、ケースの間だけ 値 にする（書き換える前の全項目を控えて、終わりに戻す） */
export async function ショップ基本情報の受付アドレスをケースの間だけ設定する(browser: Browser, 値: string, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = new ShopBasicPage(page);
    await p.open();
    const before: 控え = await p.全部読む();
    const 元 = await p.値("問い合わせ専用メールアドレス");
    if (元 === 値) { issue(`ショップ基本情報の受付アドレスは、すでに ${値} だったので書き換えなかった`); return; }
    registerRestore("ショップ基本情報（店舗基本設定）の問い合わせ専用メールアドレス", { 元, 全項目: before },
      async () => { await withAdminSession(browser, SETUP_ADMIN, async (pg) => { await new ShopBasicPage(pg).控えへ戻して保存する(before, "ショップ基本情報の受付アドレスを元へ戻す"); }); },
      async () => withAdminSession(browser, SETUP_ADMIN, async (pg) => {
        const q = new ShopBasicPage(pg);
        await q.open();
        const now = await q.全部読む();
        return Object.keys(before).every((k) => now[k] === before[k]);
      }));
    await p.入れて保存する("ショップ基本情報の受付アドレスを書き換える", async () => { await p.入れる("問い合わせ専用メールアドレス", 値); });
    issue(`ショップ基本情報（店舗基本設定）の問い合わせ専用メールアドレスを「${元}」から「${値}」へ、ケースの間だけ書き換えた（ケースの終わりに画面で元へ戻して、全項目が元と同じかを確かめる）`);
  });
}

/** E2E の店舗の受付アドレス（店舗登録の問い合わせ専用メールアドレス）を、ケースの間だけ 値 にする */
export async function 店舗の受付アドレスをケースの間だけ設定する(browser: Browser, k: "10" | "20", 値: string, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await 店舗の設定をケースの間だけ書き換える(page, 受付の店舗[k], { 問い合わせ専用メールアドレス: 値 }, `公開営業店${k}の役の店舗の受付アドレスを「${値}」にする`, issue);
  });
}

// ---- 大会・日程（S-F06-22-EVENT）と申込（S-F06-22-ENTRY） ----
export const F0622の試験イベント = rc("F06-22試験イベント");
let 作った日程ID = "";
defineSeed("S-F06-22-EVENT", { needs: ["S-F06-22-STORES"] }, async ({ browser, seed, notes }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const A = 店舗("A");
  if (!A) throw new Error(`${seed.シードID}: 公開営業店10 に当たる店舗が無い`);
  await withAdminSession(browser, SETUP_ADMIN, (page) => 試験管理者を用意する(page, A.店名));
  const 日程ID = await withAdminSession(browser, F0622_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const form = await openEventCreate(page);
    const formats = (await form.options(form.フォーマット)).filter(Boolean);
    const rels = (await form.options(form.ルール適用度)).filter(Boolean);
    if (!formats.length || !rels.length) throw new Error("イベント登録画面のフォーマット・ルール適用度に選択肢が無い");
    const イベントID = await registerEvent(page, {
      イベント名日: F0622の試験イベント, イベント名英: rc("F06-22 Test Event"), 店舗: A.店名, フォーマット: [formats.includes("スタンダード") ? "スタンダード" : formats[0]],
      ルール適用度: rels[0], 公開状態: "公開", 定員: "10", 参加費: "0", チーム戦: false, 支払方法: [],
    });
    return registerSchedule(page, イベントID, {
      開始時間: "2026-09-15 10:30", 受付あり: false, デッキ登録あり: false, オンライン受付: { 開始: "2026-01-01 00:00", 終了: "2026-09-15 10:29" },
      定員: "10", 参加費: "0", 公開状態: "公開",
    });
  });
  事前予約期間の終了を書く(seed.シードID, 日程ID, F0622の試験イベント, "2099-12-31 23:59:00+09");
  const 終了 = 事前予約期間の終了(日程ID);
  if (終了 !== "2099-12-31 23:59") throw new Error(`${seed.シードID}: 事前予約期間の終了を書いたが、DBの値が ${終了}`);
  作った日程ID = 日程ID;
  notes.set("〔イベント詳細ID-F0622-共有〕", 日程ID);
  issue(`実施店舗（公開営業店10＝店舗「${A.店名}」）を編集できる F06-22 の試験管理者（シード表に無い。あれば使う）で、イベント名(日)・(英)に実行の印を付けて登録した。フォーマット・ルール適用度は選択肢の値（任意の有効な値）。事前予約期間の終了 2099-12-31 23:59 は、画面で入れた仮の値のあと DB でこの日程の行に書いた`);
});

defineSeed("S-F06-22-ENTRY", { needs: ["S-F06-22-MEMBER-A", "S-F06-22-EVENT"] }, async ({ browser, seed, notes }) => {
  if (!作った日程ID) throw new Error(`${seed.シードID}: この実行の S-F06-22-EVENT が日程を作っていない`);
  const 選手ID = 会員の選手ID(mailOf("member-a"));
  const 申込ID = await withAdminSession(browser, F0622_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    return 申込を登録する(page, 作った日程ID, "晴屋", 選手ID, `${seed.シードID}: 会員A（晴屋 太郎）の申込`);
  });
  notes.set("〔プレイヤーID-F0622-共有〕", 選手ID);
  notes.set("〔申込ID-F0622-共有〕", 申込ID);
  reportSeedIssue(seed.シードID, `F06-22 の試験管理者で、イベント新規申込登録画面のプレイヤー検索で「晴屋」を検索し、会員A の選手（ID ${選手ID}。DB の参照で会員Aのメールアドレスから引いた）の行を選んで、申込状況を初期値のまま登録した（申込ID ${申込ID}）`);
});
