/**
 * M14-09 フォーマット一覧の、2026-11-16 に足したシード。
 * S-M14-09-ALL-002: シード表は「この12件以外のフォーマットを一覧対象から外す（DB）」。共有のフォーマットは外さない・消さない。
 * フォーマット01〜12（名称は実行の印つき。英名 Format 01〜12・並び順1〜12・メタゲーム分析日数14）を画面で登録し、登録順に最初と最後の番号を控える
 * （シード表が名前で出す〔…002A〕と〔…002L〕だけ）。ケースの終わりに画面で12件を消す（lib/shared_restore.ts）。一人で流す。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { FormatListPage, フォーマットを一覧から削除する, フォーマットを登録する } from "../pages/admin/m14_09_format_list";

const 二桁 = (k: number) => String(k).padStart(2, "0");
/** ケースが一覧で探す名前（実行の印つき） */
export const 十二件 = Array.from({ length: 12 }, (_, i) => ({ 日: rc(`フォーマット${二桁(i + 1)}`), 英: rc(`Format ${二桁(i + 1)}`) }));

defineSeed("S-M14-09-ALL-002", { needs: ["S-M14-09-ADM"] }, async ({ browser, notes, seed }) => {
  const id = seed.シードID;
  const ids: string[] = [];
  registerRestore(`${id} の12件のフォーマット`, { 名前: "フォーマット01〜12（実行の印つき）" },
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => {
      const 今 = await (async () => { const l = new FormatListPage(page); await l.open(); return l.行のフォーマットID(); })();
      for (const x of ids.filter((v) => 今.includes(v))) await フォーマットを一覧から削除する(page, x, `${id}: ケースの終わりにフォーマットを消す`);
    }),
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => { const l = new FormatListPage(page); await l.open(); const 今 = await l.行のフォーマットID(); return ids.every((v) => !今.includes(v)); }), { 足した印つきの行: true });
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const [i, n] of 十二件.entries()) {
      ids.push(await フォーマットを登録する(page, { 名日: n.日, 名英: n.英, 並び順: String(i + 1), メタゲーム分析日数: "14" }, id, (m) => reportSeedIssue(id, m)));
    }
  });
  notes.set("〔フォーマットID-M1409-002A〕", ids[0]);
  notes.set("〔フォーマットID-M1409-002L〕", ids[11]);
  reportSeedIssue(id, "共有のフォーマットは一覧から外さず・消さず、フォーマット01〜12（実行の印つき）を画面で登録した（「この12件だけ」は読み替え）。ケースの終わりに画面で12件を消す");
});
