/**
 * M14-03 カード削除 のシード（2026-11-16 追加）。正本: cases/M14-03_seed_data.tsv
 * - S-M14-03-FGADM: メンバー管理で登録する（権限は「システム管理者」。カード・商品・デッキ管理を操作できる。M15-08 と同じ部品）。
 * - S-M14-03-FGENV: カードのマスタ（レアリティ・レイアウト・プロモ種別など）は M14-04 のマスタのシード（S-M14-04-MASTER）で用意する。
 *   フォーマット「M1403-FG-FMT」・アーキタイプ「M1403-FG-ARC」は、使う 002（デッキ）を実装していないので作らない（共有のフォーマットに足さない）。
 * - S-M14-03-FGSTALE-007: カード2件を画面で登録する。カード名は検索語「M1403-FG007」に実行の印を付けた値（例 M1403-FG007-印-A）。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { 画面でカードを作る } from "./m14-04";

export const M1403FG_ADMIN: Account = { loginId: "m1403fg_admin", password: "Passw0rd-FGM1403" };
/** ケースの検索語（実行の印つき） */
export const 検索語 = (n: string) => rc(`M1403-FG${n}`);

defineSeed("S-M14-03-FGADM", async ({ browser }) => {
  await ensureM05Admin(browser, { 名前: "M14-03試験管理者", account: M1403FG_ADMIN, メール: "m1403fg_admin@example.test" });
});
defineSeed("S-M14-03-FGENV", { needs: ["S-M14-04-MASTER"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "カードのマスタは M14-04 のマスタのシードで用意した。フォーマット「M1403-FG-FMT」・アーキタイプ「M1403-FG-ARC」は、使うケース（002）を実装していないので作っていない（共有のフォーマットに足さない）");
});
defineSeed("S-M14-03-FGSTALE-007", { needs: ["S-M14-03-FGENV"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const s of ["A", "B"]) {
      const 名 = `${検索語("007")}-${s}`;
      const r = await 画面でカードを作る(page, { 日: 名, 英: 名, 詳細数: 1 }, seed.シードID);
      notes.set(`〔カードID-M1403-007${s}〕`, r.カードID);
    }
  });
  reportSeedIssue(seed.シードID, "カード名は検索語「M1403-FG007」に実行の印を付けた値（M1403-FG007-印-A・-B）。カード詳細は1件ずつ（商品・デッキとの紐づきなし）");
});
