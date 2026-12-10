/**
 * B05-06 ポイント重複登録チェックバッチを、バッチサーバーで手で流すケース（006）のシード。正本: cases/B05-06_seed_data.tsv の DUP-006・MAILBOX-006
 * （CONFIG は seeds/b05-06-cron.ts の共有のシード。手で流すケースでは作り方を分ける）。
 * 依頼者 2026-12-11「すべておすすめで」（手で流すバッチを広げる。B13-01・B06-02 と同じ守りで流す）。
 *
 * - 会員はフロント本店の会員登録で作る（seeds/b05-06-cron.ts の 会員を作る）。受注は DB で足す（印つきの会員の受注。正本の「注文する」は共有の商品の在庫を減らすため）。
 * - ポイント履歴は管理画面のポイント履歴追加で、キャンペーンの付与（残高を 900 にする分）と、注文番号つきの -100 を2件足す。
 * - 減算2件の発行日時は、ここでは書かず、spec の手順1でバッチを手で流す直前に DB で「その時点の12時間前」にする（正本の「バッチ実行時刻の12時間前」）。
 * - ケースの終わりに、減算2件の発行日時を3日前へ書き直す（次の 4:00 の cron の回の通知メールに載らないように。E2E の行だけ）。
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { B0506のポイント履歴, B0506の受注を足す, B0506の残高, B0506の発行日時を書き直す } from "../db/b05_06_cron";
import { RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { ポイント履歴を追加する } from "../pages/admin/b05_06_point";
import { 会員を作る } from "./b05-06-cron";
import { defineSeed } from "./current_seed";

/** 正本のポイント残高 */
const 残高 = 900;
const 減算 = [-100, -100];

export type B0506の手の準備 = { 会員: { メール: string; 会員ID: string }; 受注: { 受注ID: string; 注文番号: string }; 減算の履歴: string[]; 印: string };
const 準備 = new Map<string, B0506の手の準備>();
export function B0506の手の準備(番号: string): B0506の手の準備 {
  const r = 準備.get(番号);
  if (!r) throw new Error(`B05-06 ${番号} のシードの準備が無い（シードが作られていない）`);
  return r;
}

/** 日本時間の今日（YYYY-MM-DD） */
const 今日 = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

defineSeed("S-B05-06-DUP-006", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  test.info().setTimeout(Math.max(test.info().timeout, 30 * 60_000));
  const m = await 会員を作る(browser, "b0506-006", issue);
  // 注文番号は数字8桁（アプリの振り方 sprintf('%08d')）。アプリが振る番号と重ならないよう「95」＋ケースの番号の末尾2桁＋作った時刻のミリ秒の下4桁にする
  const 注文番号 = `9506${String(Date.now() % 10_000).padStart(4, "0")}`;
  const 受注ID = B0506の受注を足す(m.id, { 呼び名: "B0506-006", 注文番号, 注文日時: new Date(Date.now() - 3 * 3_600_000).toISOString(), 合計: 1000 });
  issue(`正本の「注文する」は、共有の商品の在庫を減らすので、会員の本店の受注（対応状況 注文受領＝正本の「新規受付」・注文番号 ${注文番号}・注文日時は3時間前）を DB で足すことに読み替えた（E2E の行だけ）`);
  const 前の残高 = Number(B0506の残高(m.id).プレイヤー || "0");
  const 付与 = 残高 - 減算.reduce((a, b) => a + b, 0) - 前の残高;
  const 前の履歴 = new Set(B0506のポイント履歴(m.id).map((h) => h.履歴ID));
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const a = await ポイント履歴を追加する(page, m.id, { 注文番号: "", 増減量: 付与, 備考: "キャンペーン", 発行日: 今日() });
    if (a.選んだ備考 !== "キャンペーン") issue(`備考の選択肢に「キャンペーン」が無く「${a.選んだ備考}」を選んだ`);
    for (const x of 減算) {
      const b = await ポイント履歴を追加する(page, m.id, { 注文番号, 増減量: x, 備考: "特別対応", 発行日: 今日() });
      if (b.選んだ備考 !== "特別対応") issue(`備考の選択肢に「特別対応」が無く「${b.選んだ備考}」を選んだ`);
    }
  });
  const 足した = B0506のポイント履歴(m.id).filter((h) => !前の履歴.has(h.履歴ID));
  const 減算の履歴 = 足した.filter((h) => h.受注ID === 受注ID && Number(h.増減) < 0).map((h) => h.履歴ID);
  if (減算の履歴.length !== 2) throw new Error(`受注 ${受注ID} の減算のポイント履歴が ${減算の履歴.length} 件（2件のはず）`);
  const 今の残高 = B0506の残高(m.id);
  if (今の残高.プレイヤー !== String(残高)) throw new Error(`ポイント残高（プレイヤー）が ${今の残高.プレイヤー}（${残高} のはず）`);
  issue(`管理画面のポイント履歴追加で、キャンペーンの付与 ${付与}（注文番号なし）と、注文番号 ${注文番号} つきの -100 を2件保存した（ポイント残高 ${残高}）。`
    + "減算2件の発行日時（正本の「バッチ実行時刻の12時間前」）は、手順1でバッチを手で流す直前に DB で書く（画面は日付だけで時刻を指定できない）");
  準備.set("006", { 会員: { メール: m.mail, 会員ID: m.id }, 受注: { 受注ID, 注文番号 }, 減算の履歴, 印: RUN_MARK });
  notes.set("〔会員ID-B0506-006〕", m.id);
  notes.set("〔注文ID-B0506-006〕", 受注ID);
  notes.set("〔注文番号-B0506-006〕", 注文番号);
});

defineSeed("S-B05-06-MAILBOX-006", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "メールの受け口（mailcatcher）は全員の共有なので消さない。正本の「admin-b0506-006@example.test 宛ての受信メールを削除し、0件を確かめる」は、"
    + "手で流した回の開始の5秒前〜終了の60秒後に届いた件名「ポイント重複登録通知メール」のメールを、宛先を問わず数えることに読み替えた（宛先は空にして流すので、どの宛先にも届かないことを見る）");
});

/** ケースの終わり: 減算2件の発行日時を3日前へ書き直す（次の 4:00 の cron の回の通知に載らないように。E2E の行だけ）。文を返す */
export function B0506の手の後片付け(番号: string): string {
  const r = 準備.get(番号);
  if (!r) return "";
  try {
    const t = new Date(Date.now() - 3 * 86_400_000);
    B0506の発行日時を書き直す(r.会員.会員ID, r.印, r.減算の履歴, t.toISOString());
    return `後片付け: 減算のポイント履歴 ${r.減算の履歴.join("・")} の発行日時を3日前へ書き直した（次の 4:00 の cron の回の通知に載らないように。E2E の行だけ）`;
  } catch (e) {
    return `後片付け: 減算のポイント履歴の発行日時を書き直せなかった（${String((e as Error).message ?? e).slice(0, 200)}）。次の 4:00 の cron の回の通知に載ることがある`;
  }
}
