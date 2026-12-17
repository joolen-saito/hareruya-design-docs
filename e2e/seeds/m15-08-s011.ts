/**
 * M15-08 011（条件を何も指定せずに検索すると、アーキタイプが絞り込まれず表示される）のシード。正本: cases/M15-08_seed_data.tsv の S-M15-08-BASE-011。
 *
 * 2026-12-02 に足した（依頼者の方針: 共有の千件超のデータで対象を絞れないものは、印つきの行だけを数える読み替えで実装してよい）。
 * - シード表の「未削除アーキタイプをすべて除去する（DB）」は、ほかの方のアーキタイプを消すので行わない。
 * - 7件は、S-M15-08-FORMATS がこの実行で登録した印つきのフォーマット「スタンダード」に、画面（アーキタイプ編集）で1件ずつ登録する（007・013 と同じ作り）。
 *   登録の前に、その印つきのフォーマットに属するアーキタイプ（この実行の E2E のものだけ）を画面の削除で消す（名前でIDを読むとき、007 の同じ名前と重ならないように）。
 * - ケースは「この7件がすべて表示され、検索結果の件数が未削除のアーキタイプの全件（DB）と同じ＝絞り込まれていない」ことで確かめる（読み替え）。
 */
import { Browser, Page } from "@playwright/test";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { アーキタイプを新規登録する, 名前でIDを読む, 該当を消す } from "../pages/admin/m15_08_archetype_search";
import { M1508_ADMIN, フォーマット } from "./m15-08-k";

const 管理画面 = <T>(browser: Browser, fn: (page: Page) => Promise<T>) =>
  withAdminSession(browser, M1508_ADMIN, async (page) => { page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000); return fn(page); });

/** 正本の7件（書いた順に登録する） */
export const M1508_011の7件 = [
  ["A", "青白制御", "Azure Control"], ["B", "赤単速攻", "Red Rush"], ["C", "青白飛行", "Azure Flyers"], ["D", "割合%試験", "Percent Literal"],
  ["E", "下線_試験", "Underscore Literal"], ["F", "制御単色", "Mono Control"], ["G", "Azure戦略", "Strategy"],
] as const;

defineSeed("S-M15-08-BASE-011", { needs: ["S-M15-08-ADM", "S-M15-08-FORMATS"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 標準 = フォーマット.スタンダード;
  await 管理画面(browser, async (page) => {
    const n = await 該当を消す(page, { フォーマット: [標準] }, seed.シードID);
    if (n) issue(`印つきのフォーマット「${標準}」に属する前のアーキタイプ ${n} 件（この実行の E2E のもの）を、行のメニューの「削除」で消した`);
    for (const [k, 名日, 名英] of M1508_011の7件) {
      const v = { 名日, 名英, フォーマット: 標準 };
      await アーキタイプを新規登録する(page, v, seed.シードID, issue);
      notes.set(`〔アーキタイプID-M1508-011${k}〕`, await 名前でIDを読む(page, v, seed.シードID));
    }
  });
  issue(`読み替え: 「未削除アーキタイプはこの7件だけ」は、ほかの方のアーキタイプを消すことになるので作らなかった。7件は、この実行で登録した印つきのフォーマット「${標準}」（正本のスタンダード）に公開で登録した。` +
    "ケースは、7件がすべて表示され、検索結果の件数が未削除のアーキタイプの全件と同じ（絞り込まれていない）ことで確かめる");
});
