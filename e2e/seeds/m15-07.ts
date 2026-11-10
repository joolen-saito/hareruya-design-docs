/**
 * M15-07 デッキタグ一覧のシードの作り方（画面操作）。正本: cases/M15-07_seed_data.tsv
 *
 * シード表と違えたところ（解釈）:
 * - 試験管理者（m1507_admin）: メンバー管理で登録する。権限は「システム管理者」（デッキ管理メニューの「デッキタグ一覧」と
 *   MTGマスターデータ管理を閲覧できる。M15-04・M15-05 と同じ部品）。共有可なので、あれば内容を確かめて使う。
 */
import { defineSeed } from "../lib/seeds";
import { Account } from "../lib/session";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";

export const M1507_ADMIN: Account = { loginId: "m1507_admin", password: "Passw0rd!M1507" };

defineSeed("S-M15-07-ADM", async ({ browser }) => {
  await ensureM05Admin(browser, { 名前: "M15-07試験管理者", account: M1507_ADMIN, メール: "m1507_admin@example.test" });
});
