/**
 * B05-01 店頭受取注文商品スマレジ連携バッチ（cron の回を待つ形）のシード。正本: cases/B05-01_seed_data.tsv の
 * S-B05-01-CBORDER-027・030・033・034・035、S-B05-01-CBLINK-ENV、S-B05-01-SEQUENCE、S-B05-01-BATCH、S-B05-01-CBADM-035。
 *
 * 作り方（投入方法の順）:
 * - 会員: フロントの新規会員登録で登録し、本登録のメールの URL を開いて本会員にする（seeds/f06-member.ts の 本会員を作る）。会員IDは DB の参照で控える。
 * - 商品: グッズ商品CSV登録で1行（販売価格1000円・購入グループ「通常商品」）を登録し、在庫変更CSV登録で本店・EC-CUBE に100入庫して、
 *   登録したメンバーとは別のメンバーが承認する（pages/admin/f04_setup.ts の 商品を作って入庫する）。
 * - カート: その会員でフロント（本店）にログインし、商品詳細画面で数量1をカートに入れる（ご注文方法指定画面は開かない）。
 *
 * 読み替え（reportSeedIssue・ケースの「正本の外の補い」・記録 review/B05_smaregi_cron_2026-12-09.md）:
 * - 商品コード・メールアドレス・管理者のログインIDには実行の印を付ける（案A）。
 * - 「会員登録編集画面で購入グループに『通常の購入グループ』を選ぶ」は行わない。会員の登録編集画面に購入グループの項目が無い（会員の表にも無い）。
 *   商品の購入グループは「通常商品」。
 * - 「スマレジ試験環境に商品コード 2010010027018 の商品が登録されていない（登録されていれば削除する）」は、シードでは行わない。
 *   スマレジ商品コードは手順で確定した注文の注文番号から決まる（正本の番号 50002701 は、全員が使う注文番号の採番の次回値を書き換えて作る番号なので使わない）。
 *   手順3で注文番号を控えたあと、設計の採番ルールで求めたコードの商品がスマレジ試験環境に無いことを API で確かめる。あれば前提不成立で止める（消さない）。
 * - S-B05-01-SEQUENCE（注文番号の採番の次回値を設定する）は行わない（全員が使う採番。2026-12-02 の読み替えの決まり）。注文番号は画面が振った番号を控える。
 * - S-B05-01-BATCH（定期起動を止めて手で起動する）は行わない。cron（10分ごと）はそのままで、cron の回を待つ（依頼者 2026-12-03）。
 * - S-B05-01-CBLINK-ENV は、店舗基本情報の本店のスマレジ店舗ID・店舗コード（全員が使う設定）を書き換えず、値を読んで確かめるだけ。
 */
import { Browser } from "@playwright/test";
import { BASE_URL } from "../config/env";
import { B0501の店舗のスマレジ設定 } from "../db/b05_01_cron";
import { cronの予定 } from "../lib/batch_server";
import { query } from "../lib/db";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar } from "../lib/session";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { clearCart, frontLogin } from "../pages/admin/m04_19_order_shortage";
import { カートに入れる } from "../pages/front/f04_shopping";
import { FrontMember } from "../pages/front/member_entry";
import { markedMail, 本会員を作る } from "./f06-member";
import { Actor, ensureActor } from "./m04-25";

export const B0501_COMMAND = "eccube:order:otc-smaregi-post";
export const B0501_本店ID = "1";

/** 在庫の登録・承認に使う、本店の試験用メンバー（名前・ログインIDに固定の印。1度だけ作って使い回す） */
const B0501_REG: Actor = { 名前: rcFixed("B05-01在庫登録者"), account: { loginId: rcFixed("b0501_reg").toLowerCase(), password: "Passw0rd!B0501reg" } };
const B0501_APR: Actor = { 名前: rcFixed("B05-01在庫承認者"), account: { loginId: rcFixed("b0501_apr").toLowerCase(), password: "Passw0rd!B0501apr" } };
/** 035 の本店の受注編集者（正本 cbb0501adm035。ログインIDに固定の印） */
export const B0501_ADM035: Actor = { 名前: rcFixed("B0501-CB035-管理者"), account: { loginId: rcFixed("cbb0501adm035").toLowerCase(), password: "Passw0rd-CBB0501ADM035" } };

export type B0501の注文前 = { 号: string; 会員ID: string; 会員: FrontMember; 商品ID: string; 商品コード: string; 商品名: string };
const 作った = new Map<string, B0501の注文前>();
/** ケースから: シードが作った会員・商品（ケース番号で引く） */
export function B0501の注文前(号: string): B0501の注文前 {
  const v = 作った.get(号);
  if (!v) throw new Error(`B05-01 ${号} の注文前のシードをまだ作っていない`);
  return v;
}

let メンバーの用意: Promise<void> | null = null;
/** 在庫の登録・承認に使う本店の試験用メンバー（B05-05 のシードも使う） */
export const B0501の在庫のメンバー = { 登録者: B0501_REG, 承認者: B0501_APR };
export function 在庫のメンバーを用意する(browser: Browser): Promise<void> {
  メンバーの用意 ??= (async () => {
    await ensureActor(browser, B0501_REG, { 所属店舗ID: B0501_本店ID, 編集可能店舗ID: [B0501_本店ID], email: "b0501_reg@example.test" });
    await ensureActor(browser, B0501_APR, { 所属店舗ID: B0501_本店ID, 編集可能店舗ID: [B0501_本店ID], email: "b0501_apr@example.test" });
  })();
  return メンバーの用意;
}

function 会員IDを読む(メール: string): string {
  const r = query(`select c.id::text as id from dtb_customer c where c.email = $1`, [メール]);
  if (r.length !== 1) throw new Error(`会員 ${メール} が ${r.length} 件（1件のはず）`);
  return r[0].id ?? "";
}

function defineB0501OrderSeed(seedId: string, 号: string): void {
  defineSeed(seedId, { needs: ["S-B05-01-CBLINK-ENV"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    await 在庫のメンバーを用意する(browser);
    const 商品コード = rc(`B0501-CB${号}-P`);
    const 商品名 = rc(`B0501-CB${号}-P-商品`);
    const [p] = await 商品を作って入庫する(browser, seedId, [{ 商品コード, 商品名, 価格: "1000", 入庫数: 100, 入庫方法: "在庫変更CSV", 仕入単価: "100" }], issue,
      { 登録者: B0501_REG, 承認者: B0501_APR });
    issue(`${seedId}: 商品 ${商品コード}（商品ID ${p.productId}・販売価格1,000円・購入グループ「通常商品」）をグッズ商品CSV登録で登録し、在庫変更CSV登録で本店・EC-CUBE に100入庫して、`
      + `${B0501_REG.名前} が登録・${B0501_APR.名前} が承認した（メンバーは名前に固定の印。1度だけ作って使い回す）`);
    const 前半 = `cbb0501-${号}`;
    const パスワード = `Passw0rd-CBB0501${号}`;
    const 会員: FrontMember = { 姓: `組合せB0501CB${号}`, 名: "太郎", セイ: "クミアワセ", メイ: "タロウ", メール: markedMail(前半), パスワード };
    await 本会員を作る(browser, { 姓: 会員.姓, 名: 会員.名, セイ: 会員.セイ, メイ: 会員.メイ, 前半, パスワード, 電話番号: "0312345678" });
    const 会員ID = 会員IDを読む(会員.メール);
    notes.set(`〔会員ID-B0501-${号}〕`, 会員ID);
    issue(`${seedId}: 会員（会員ID ${会員ID}・メールアドレス ${会員.メール}）をフロントの新規会員登録で登録し、本登録のメールの URL を開いて本会員にした。`
      + "会員登録編集画面で購入グループを選ぶ手順は行っていない（会員の登録編集画面に購入グループの項目が無い）");
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(context);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      await frontLogin(page, 会員);
      await clearCart(page, () => undefined);
      await カートに入れる(page, "", p.productId, 1, `${seedId}: 商品をカートに入れる`);
    } finally {
      await context.close();
    }
    issue(`${seedId}: その会員でフロント（本店）にログインし、商品詳細画面で ${商品コード} を数量1でカートに入れた（ご注文方法指定画面は開いていない）。`
      + "「スマレジ試験環境に商品コード…の商品が登録されていない（登録されていれば削除する）」は、手順で注文番号を控えたあとに確かめる（消さない）");
    作った.set(号, { 号, 会員ID, 会員, 商品ID: p.productId, 商品コード, 商品名 });
  });
}

defineB0501OrderSeed("S-B05-01-CBORDER-027", "027");
defineB0501OrderSeed("S-B05-01-CBORDER-030", "030");
defineB0501OrderSeed("S-B05-01-CBORDER-033", "033");
defineB0501OrderSeed("S-B05-01-CBORDER-034", "034");
defineB0501OrderSeed("S-B05-01-CBORDER-035", "035");

defineSeed("S-B05-01-CBLINK-ENV", async () => {
  const s = B0501の店舗のスマレジ設定(B0501_本店ID);
  if (s.スマレジ店舗ID !== "1" || s.スマレジ店舗コード !== "1") {
    throw new Error(`S-B05-01-CBLINK-ENV: 本店（店舗ID 1）のスマレジ店舗ID が「${s.スマレジ店舗ID}」・スマレジ店舗コードが「${s.スマレジ店舗コード}」（どちらも 1 のはず）。`
      + "全員が使う設定なので書き換えずに止める（前提不成立）");
  }
  reportSeedIssue("S-B05-01-CBLINK-ENV", "本店（店舗ID 1）のスマレジ店舗ID 1・スマレジ店舗コード 1 を、店舗基本情報（全員が使う設定）を書き換えずに DB で読んで確かめた。"
    + "スマレジの接続先は開発環境に設定済みの値を使った（書き換えていない）");
});

defineSeed("S-B05-01-SEQUENCE", async () => {
  reportSeedIssue("S-B05-01-SEQUENCE", "注文番号の採番の次回値は設定していない（全員が使う採番。書き換えると、ほかの方の注文の番号が変わる）。"
    + "注文番号は手順でご注文完了画面に表示された番号を控え、スマレジ商品コードはその番号から設計の採番ルールで求める");
});

defineSeed("S-B05-01-BATCH", async () => {
  const 行 = cronの予定(B0501_COMMAND);
  if (行.length !== 1 || !/^\*\/10 \* \* \* \* /.test(行[0])) throw new Error(`S-B05-01-BATCH: バッチサーバーの crontab の ${B0501_COMMAND} の行が10分ごとの1行でない（${行.join(" / ") || "無い"}）`);
  reportSeedIssue("S-B05-01-BATCH", `バッチは手で起動せず、バッチサーバーの cron（${行[0].split(" ").slice(0, 5).join(" ")}。10分ごと）が流すのを待つ（依頼者 2026-12-03）。`
    + "定期起動は止めていない。起動の確かめは /var/log/cron の CMD・CMDEND の行（読むだけ）、受注別処理の完了は、手順で確定した受注の非同期処理で見る");
});

defineSeed("S-B05-01-CBADM-035", async ({ browser }) => {
  await ensureActor(browser, B0501_ADM035, { 所属店舗ID: B0501_本店ID, 編集可能店舗ID: [B0501_本店ID], email: "cbb0501adm035@example.test" });
  reportSeedIssue("S-B05-01-CBADM-035", `本店の受注編集者は、名前「${B0501_ADM035.名前}」・ログインID「${B0501_ADM035.account.loginId}」（正本の cbb0501adm035 に固定の印）・`
    + "パスワードは正本どおり・権限システム管理者・所属店舗と編集可能店舗は本店で登録した（1度だけ作って使い回す）");
});
