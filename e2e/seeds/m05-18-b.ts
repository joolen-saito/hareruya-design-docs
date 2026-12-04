/**
 * M05-18 出荷指示リスト生成のシード（002・010。2026-12-04 足した）。正本: cases/M05-18_seed_data.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。記録: review/M05-18_progress_2026-12-02.md の 12/04 の節。
 *
 * 作り方は seeds/m05-18.ts と同じ（グッズ商品CSV登録＋入庫・承認で商品を作り、フロントで登録した試験会員がフロントで注文する）。
 * 配送方法は、受注情報編集の配送方法の選択で変える（M05-09 の SIGNATURE-020 と同じ部品）。
 *
 * 正本の外の補い（読み替え。エビデンスの注記にも出す）:
 * - 配送方法「M0518配送002」「M0518配送010除外」「M0518配送010対象」などは新しく作らない（配送方法は全員が使うマスタ）。
 *   出荷指示リストから除外する配送方法は既存の「スムーズ店頭受取」、除外しない配送方法は既存の「ゆうパック」で読み替える。
 * - 支店受注（002 の 518102）: 試験会員は本店のフロントで注文し、受注と配送先の店舗を試験支店（1574）に DB で書く（M05-09 と同じ。E2E の行だけ）。
 * - スマレジ取引（002 の 518103）: スマレジの取引通知で作られる受注は画面で作れないので、フロントの受注にスマレジ取引IDを印つきで DB で書く（M05-09 と同じ）。
 * - 注文番号 518101〜518103 は、画面が振った注文番号に読み替える。
 * - 010 の2件目の配送先: シード表は受注の出荷登録画面の「出荷情報の追加」で足すと定めるが、開発環境の出荷登録画面はシステムエラーで開けなかった（11/23。M05-09）。
 *   この実行でも開けるかを試し、開けなければ、E2E の受注の配送先を写して DB で足し、配送方法を「ゆうパック」にする（E2E の行だけ）。
 *   明細は1件目の配送先に残す（購入種類数1のまま）。
 * - 注文日時 2026-08-15 10:00 は DB で書く（seeds/m05-18.ts と同じ）。受注サブ情報は新しいアプリに表が無く作らない。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 受注IDの, 受注の配送先ID, 受注の配送方法, 受注日時を書き足す, 受注のスマレジ取引IDを書き足す, 配送先を写して足す } from "../db/m05_09";
import { 受注の店舗を書き足す, 受注の店舗 } from "../db/m05_10";
import { 配送方法の番号と除外 } from "../db/m05_18_b";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { adminUrl, withAdminSession } from "../lib/session";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { 受注情報編集を開く, 配送方法を選ぶ } from "../pages/admin/m05_09_delivery_slips";
import { OrderEditPage } from "../pages/admin/m05_11_order_edit";
import { 会員が商品を注文する } from "../pages/front/m05_front_order";
import { markedMail, 本会員を作る } from "./f06-member";

const PW = "Passw0rd!M0518E2E";
export const 除外する配送 = "スムーズ店頭受取";
export const 除外しない配送 = "ゆうパック";
type 受注 = { 受注ID: string; 注文番号: string };

/** 配送方法のマスタ（名前・除外フラグ）が読み替えに使える値であることを確かめる（書き換えない） */
function 配送方法を確かめる(what: string): { 除外: string; 対象: string } {
  const a = 配送方法の番号と除外(除外する配送), b = 配送方法の番号と除外(除外しない配送);
  if (!a || !a.除外) throw new Error(`${what}: 配送方法「${除外する配送}」が無いか、出荷指示リストから除外する設定でない`);
  if (!b || b.除外) throw new Error(`${what}: 配送方法「${除外しない配送}」が無いか、出荷指示リストから除外する設定になっている`);
  return { 除外: a.id, 対象: b.id };
}

/** 商品1件と試験会員1人を作り、会員がその商品を1個ずつ 件数 回注文する。注文日時を 2026-08-15 10:00 にする */
async function 受注を作る(browser: Browser, seedId: string, 番号: string, 件数: number, issue: (m: string) => void): Promise<{ メール: string; 受注: 受注[] }> {
  const made = await 商品を作って入庫する(browser, seedId, [{ 商品コード: rc(`M0518-${番号}-P`), 商品名: rc(`通常商品M0518-${番号}`), 価格: "1000", 入庫数: 件数 + 2 }], issue);
  await 本会員を作る(browser, { 姓: "出荷指示", 名: `試験${番号}`, セイ: "シュッカシジ", メイ: "シケン", 前半: `m0518-${番号}`, パスワード: PW });
  const メール = markedMail(`m0518-${番号}`);
  const 受注: 受注[] = [];
  for (let i = 0; i < 件数; i++) {
    const 注文番号 = await 会員が商品を注文する(browser, { メール, パスワード: PW }, [{ 商品ID: made[0].productId, 数量: 1 }], `${seedId}: ${i + 1}件目の注文`);
    受注.push({ 受注ID: 受注IDの(注文番号, メール), 注文番号 });
  }
  受注日時を書き足す(`${seedId}: 注文日時`, 受注.map((x) => x.受注ID), メール, "2026-08-15 10:00:00");
  issue(`商品 ${made[0].商品コード}（商品ID ${made[0].productId}）を作り、試験会員 ${メール} がフロントで ${件数} 回注文した（受注ID ${受注.map((x) => x.受注ID).join("・")}・注文番号 ${受注.map((x) => x.注文番号).join("・")}）。注文日時 2026-08-15 10:00 は DB で書いた。受注サブ情報は新しいアプリに表が無く作っていない`);
  return { メール, 受注 };
}

/** 受注情報編集で配送方法を選び直して登録する（画面） */
async function 配送方法を変える(browser: Browser, seedId: string, x: 受注, 名前: string, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await 受注情報編集を開く(page, x.受注ID);
    await 配送方法を選ぶ(page, 名前);
    await page.waitForTimeout(1500);
    const warnings = await new OrderEditPage(page).受注情報を登録する((m) => issue(`${x.注文番号}: 受注情報の登録の確認「${m}」`));
    for (const w of warnings) issue(`${x.注文番号}: 受注情報の登録の警告「${w}」`);
  });
  const now = 受注の配送方法(x.受注ID);
  if (now.length !== 1 || now[0] !== 名前) throw new Error(`${seedId}: ${x.注文番号} の配送方法が ${now.join("・")}（${名前} のはず）`);
  issue(`${x.注文番号}: 受注情報編集で配送方法を「${名前}」にして登録した`);
}

// 002: 本店の通常受注（除外しない配送方法）・支店受注（除外する配送方法）・スマレジ取引（除外する配送方法）
defineSeed("S-M05-18-DELIVERY-002", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const d = 配送方法を確かめる(seed.シードID);
  issue(`配送方法は新しく作らず、出荷指示リストから除外する「${除外する配送}」（配送方法ID ${d.除外}）と除外しない「${除外しない配送}」（配送方法ID ${d.対象}）で読み替えた（マスタは参照だけ）`);
  const r = await 受注を作る(browser, seed.シードID, "002", 3, issue);
  const [a, b, c] = r.受注;
  for (const x of [a, b, c]) {
    const now = 受注の配送方法(x.受注ID);
    if (x === a) {
      if (now.length !== 1 || now[0] !== 除外しない配送) await 配送方法を変える(browser, seed.シードID, x, 除外しない配送, issue);
    } else await 配送方法を変える(browser, seed.シードID, x, 除外する配送, issue);
  }
  受注の店舗を書き足す(seed.シードID, b.受注ID, 受注の配送先ID(b.受注ID), r.メール, 1574);
  const now = 受注の店舗(b.受注ID);
  if (now.受注 !== "1574" || now.配送先.some((x) => x !== "1574")) throw new Error(`${seed.シードID}: ${b.注文番号} の店舗が試験支店（1574）になっていない`);
  issue(`${b.注文番号}（518102 の読み替え）の受注と配送先の店舗を試験支店（1574）にした（DB。シード表の「支店受注」の読み替え。試験会員は本店のフロントで注文する）`);
  const 取引 = rc("JP-SMAREGI-518103");
  受注のスマレジ取引IDを書き足す(seed.シードID, c.受注ID, r.メール, 取引);
  issue(`${c.注文番号}（518103 の読み替え）をスマレジ取引の受注として、スマレジ取引IDに印つきの「${取引}」を DB で書いた（スマレジの取引通知で作られる受注は画面で作れない）`);
  // シード表は 518101〜518103 を固定の番号で書き、呼び名を定めないので、画面が振った番号は setExtra で控える（set だと「シード表に無い呼び名」で止まる。12/04 18:27 の回）
  ["A", "B", "C"].forEach((k, i) => { notes.setExtra(`〔受注ID-M0518-002${k}〕`, r.受注[i].受注ID); notes.setExtra(`〔注文番号-M0518-002${k}〕`, r.受注[i].注文番号); });
});

// 010: 配送先2件（1件目は除外する配送方法・2件目は除外しない配送方法）の受注
defineSeed("S-M05-18-MULTI-SHIPPING-010", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const d = 配送方法を確かめる(seed.シードID);
  issue(`配送方法「M0518配送010除外」「M0518配送010対象」は新しく作らず、既存の「${除外する配送}」（配送方法ID ${d.除外}・除外する）と「${除外しない配送}」（配送方法ID ${d.対象}・除外しない）で読み替えた（マスタは参照だけ）`);
  const r = await 受注を作る(browser, seed.シードID, "010", 1, issue);
  const x = r.受注[0];
  await 配送方法を変える(browser, seed.シードID, x, 除外する配送, issue);
  const 元 = 受注の配送先ID(x.受注ID);
  if (元.length !== 1) throw new Error(`${seed.シードID}: ${x.注文番号} の配送先が ${元.length} 件（1件のはず）`);
  // 出荷登録画面（出荷情報の追加）が開けるかを試す（11/23 はシステムエラー）
  let 画面 = "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const res = await page.goto(adminUrl(`/shipping/${x.受注ID}/edit`), { timeout: 120_000 }).catch((e) => { 画面 = `開けなかった（${String(e).slice(0, 120)}）`; return null; });
    if (res) {
      const title = (await page.title().catch(() => "")).trim();
      const 追加 = await page.locator("#addShipping").count();
      画面 = `HTTP ${res.status()}・題「${title}」・「出荷情報の追加」ボタン ${追加} 個`;
    }
  });
  issue(`受注の出荷登録画面（/shipping/${x.受注ID}/edit）を試した: ${画面}`);
  const 足した = 配送先を写して足す(seed.シードID, x.受注ID, 元[0], r.メール, {
    delivery_id: d.対象, delivery_name: 除外しない配送, name02: "010B届け先", addr02: "M0518-010-2件目の配送先",
  });
  const 配送 = 受注の配送方法(x.受注ID);
  if (配送.length !== 2 || 配送[0] !== 除外する配送 || 配送[1] !== 除外しない配送) throw new Error(`${seed.シードID}: ${x.注文番号} の配送先の配送方法が ${配送.join("・")}`);
  issue(`${x.注文番号} に2件目の配送先（配送先ID ${足した}。1件目の配送先を写し、名・番地を変え、配送方法を「${除外しない配送}」にした）を DB で足した。` +
    "シード表の「出荷情報の追加」の読み替え（出荷登録画面で出荷情報を足す代わり。E2E の行だけ）。明細は1件目の配送先に残した");
  notes.set("〔受注ID-M0518-010〕", x.受注ID);
  notes.set("〔注文番号-M0518-010〕", x.注文番号);
  notes.set("〔配送先ID-M0518-010A〕", 元[0]);
  notes.set("〔配送先ID-M0518-010B〕", 足した);
});
