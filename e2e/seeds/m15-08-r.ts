/**
 * M15-08 の追加シード（002。課題 ECCUBE_HARERUYA-4974 の確かめ）。正本: cases/M15-08_seed_data.tsv
 * 読み替え: 正本の「この3件以外のアーキタイプをすべて削除状態にする」は、ほかの方のアーキタイプを消すので行わない。並べ替えA・B・C は実行の印つきで作る。
 */
import { Page } from "@playwright/test";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { デッキを登録する } from "../pages/admin/m15_05_deck_edit";
import { アーキタイプを新規登録する, 名前でIDを読む } from "../pages/admin/m15_08_archetype_search";
import { M1508_ADMIN, フォーマット, 名 } from "./m15-08-k";

defineSeed("S-M15-08-SORT-002", { needs: ["S-M15-08-ADM", "S-M15-08-FORMATS"] }, async ({ browser, notes, seed }) => {
  const id = seed.シードID, issue = (m: string) => reportSeedIssue(id, m);
  const n = (x: string) => 名(`並べ替え${x}`, "並べ替え");
  const デッキ = (page: Page, x: string) => デッキを登録する(page, { デッキ種別: "event", フォーマット: フォーマット.スタンダード, アーキタイプ: n(x), 公開状態: "非公開" }, issue);
  await withAdminSession(browser, M1508_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000);
    for (const x of ["A", "B", "C"]) {
      const a = { 名日: n(x), 名英: `Sort${x}`, フォーマット: フォーマット.スタンダード };
      await アーキタイプを新規登録する(page, a, id, issue);
      notes.set(`〔アーキタイプID-M1508-002${x}〕`, await 名前でIDを読む(page, a, id));
    }
    notes.set("〔デッキID-M1508-002A〕", await デッキ(page, "A"));
    notes.set("〔デッキID-M1508-002B〕", await デッキ(page, "A"));
    notes.set("〔デッキID-M1508-002C〕", await デッキ(page, "C"));
  });
  issue("ほかの方のアーキタイプを消さないため、この3件以外のアーキタイプは残した（正本は全部を削除状態にする）。何も削除していない");
});
