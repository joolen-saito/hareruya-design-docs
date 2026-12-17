/**
 * M13-01 イベント一覧の、2026-11-16 に足したシード（選択肢の過不足）。
 * - S-M13-01-OPTFMT-037: 「登録済みのフォーマットを3種だけにする」は、共有のフォーマットを消さないので読み替える。
 *   M1301-037-FMT（実行の印つき）を画面で1件登録し、ケースは選択肢が「登録済みの全種（削除されていないフォーマット）」と過不足なく一致し、
 *   足した1件を含むことを確かめる。ケースの終わりに画面で消す（lib/shared_restore.ts）。一人で流す。
 * - S-M13-01-OPTSHOP-038: 店舗は作らない（依頼者決定 2026-11-15）。登録済みの全店舗が選択肢に並ぶか（編集権限の無い店舗も）を確かめる形に読み替え、作るものは無い。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { FormatListPage, フォーマットを一覧から削除する, フォーマットを登録する } from "../pages/admin/m14_09_format_list";

export const 足したフォーマット = () => ({ 日: rc("M1301-037-FMT"), 英: rc("M1301-037-FMT") });

defineSeed("S-M13-01-OPTFMT-037", { needs: ["S-M13-01-ADM"] }, async ({ browser, seed }) => {
  const id = seed.シードID;
  let 足した = "";
  registerRestore(`${id} のフォーマット`, { 名前: 足したフォーマット().日 },
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => {
      if (!足した) return;
      const l = new FormatListPage(page); await l.open();
      if ((await l.行のフォーマットID()).includes(足した)) await フォーマットを一覧から削除する(page, 足した, `${id}: ケースの終わりにフォーマットを消す`);
    }),
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => { const l = new FormatListPage(page); await l.open(); return !足した || !(await l.行のフォーマットID()).includes(足した); }), { 足した印つきの行: true });
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const f = 足したフォーマット();
    足した = await フォーマットを登録する(page, { 名日: f.日, 名英: f.英, 並び順: "9000", メタゲーム分析日数: "14" }, id, (m) => reportSeedIssue(id, m));
  });
  reportSeedIssue(id, "共有のフォーマットは消さず、M1301-037-FMT（実行の印つき）だけを画面で登録した（「3種だけ」は「登録済みの全種」に読み替え）。並び順は、ほかの画面の既定の選択にならないよう 9000 にした。ケースの終わりに画面で消す");
});

defineSeed("S-M13-01-OPTSHOP-038", { needs: ["S-M13-01-ADM"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "店舗は作らない（依頼者決定 2026-11-15）。東京店・大阪店・名古屋店・M1301-038-SHOP の4店舗だけにはせず、登録済みの全店舗が選択肢に並ぶか（編集権限の無い店舗も）を確かめる形に読み替えた");
});
