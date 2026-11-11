/**
 * M13-14 バナー設定のシード（画面操作）。正本: cases/M13-14_seed_data.tsv
 *
 * - S-M13-14-SHOPS: シード表の「晴れる屋東京店」「晴れる屋大阪店」は、M13 のイベント系と同じ実行の印つきの店舗A・B（pages/admin/m13_marked_shop.ts）に読み替える。
 *   店舗を足すだけで、既存の店舗は変えない。ケースは店名を使わない。
 * - S-M13-14-LANGUAGES: 言語はマスタ（日本語・英語）で、画面から作れない。登録しない。
 * - S-M13-14-BANNERS: 「バナー設定ID 1〜15を15件だけ、画像URLを before-01〜…にする」準備は、全開発環境で共有するバナー設定（開発用の実データが入っている）を
 *   書き換えることになり、元に戻せない。行わない。バナー設定を保存しないケース（002・008・009・010・012・014）だけを書き、
 *   「保存前の内容から更新されない」は、操作の前後で画面に出る全枠の内容が同じことで確かめる。
 * - S-M13-14-CASE-0NN（実装した各ケースの番号）: メンバー登録画面で管理者（ログインID m1314_admin-0NN）を登録する。
 *   権限は「モールオペレーター」で代える（「店舗オーナー」は所属店舗の店舗しか見えない）。編集可能店舗は店舗A・B。
 */
import { SETUP_ADMIN } from "../config/env";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { Account, withAdminSession } from "../lib/session";
import { ensureMarkedTenant, 印店名 } from "../pages/admin/m13_marked_shop";
import { ensureMember } from "../pages/admin/member";

export const M1314_ADMIN = (n: string): Account => ({ loginId: `m1314_admin-${n}`, password: `M1314Pass${n}X` });

defineSeed("S-M13-14-SHOPS", async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    notes.set("〔店舗ID-M1314-共有A〕", await ensureMarkedTenant(page, "A", issue));
    notes.set("〔店舗ID-M1314-共有B〕", await ensureMarkedTenant(page, "B", issue));
  });
  reportSeedIssue(seed.シードID, "シード表の「晴れる屋東京店」「晴れる屋大阪店」は、実行の印つきの店舗A・Bに読み替えた（ケースは店名を使わない）");
});

defineSeed("S-M13-14-LANGUAGES", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "言語（日本語・英語）はマスタで、画面から作れない。登録しない（ケースは言語の選択肢を使わない）");
});

defineSeed("S-M13-14-BANNERS", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "共有のバナー設定（識別番号1〜15）は書き換えない。保存しないケースだけを実装し、前後の画面の内容を比べる");
});

function defineCaseAdminSeed(seedId: string, n: string): void {
  defineSeed(seedId, { needs: ["S-M13-14-SHOPS"] }, async ({ browser, notes }) => {
    const a = M1314_ADMIN(n);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      notes.set(`〔管理者ID-M1314-${n}〕`, await ensureMember(page, {
        名前: a.loginId, 所属店舗: 印店名.A, ログインID: a.loginId, メールアドレス: `${a.loginId}@example.test`, パスワード: a.password,
        権限: "モールオペレーター", デフォルト検索表示店舗: 印店名.A, 編集可能店舗: [印店名.A, 印店名.B],
      }));
    });
  });
}

for (const n of ["002", "008", "009", "010", "012", "014"]) defineCaseAdminSeed(`S-M13-14-CASE-${n}`, n);
