/**
 * M12-01 日別・月別集計 集計一覧表示 のシードの作り方。正本: cases/M12-01_seed_data.tsv
 *
 * - S-M12-01-ADM: 試験管理者をメンバー管理で登録する。権限は、分析・集計管理を操作できる「システム管理者」、所属店舗は本店
 *   （正本の所属店舗「TC東京」は、店舗を新しく作らない決まり（2026-11-11）のため作れない。ケースは所属店舗を確かめない）。
 * - S-M12-01-STORES: 店舗5つ（大阪店・TC東京・休業店・非集計店・非公開店）は、店舗が消せず在庫の行が大量に増えるため新しく作らない（2026-11-11 の決まり）。
 *   このシードは作らず、読み替えを記録するだけにする。この店舗の名前に頼るケース（008 ほか）は実装しない。
 */
import { defineSeed } from "./current_seed";
import { reportSeedIssue } from "../lib/seeds";
import { Account } from "../lib/session";
import { ensureAnalysisAdmin } from "./m12-common";

export const M1201_ADMIN: Account = { loginId: "m1201_admin", password: "Passw0rd!M1201" };

defineSeed("S-M12-01-ADM", async ({ browser, seed }) => {
  await ensureAnalysisAdmin(browser, { 名前: "M12-01試験管理者", account: M1201_ADMIN, メール: "m1201_admin@example.test" });
  reportSeedIssue(seed.シードID, "読み替え: 所属店舗は、正本の「TC東京」の代わりに本店にした（店舗は新しく作らない決まり）。権限は分析・集計管理を操作できる「システム管理者」");
});

defineSeed("S-M12-01-STORES", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "店舗5つ（大阪店・TC東京・休業店・非集計店・非公開店）は新しく作らない決まり（2026-11-11）なので作らなかった。ケースは、画面に出ている店舗の一覧をそのまま使う");
});
