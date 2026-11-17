/**
 * M06-08・M06-09 が使う部門（正本の「カード」「サプライ」「価格検証部門」。コード D01・D02・D03）を、無ければ部門登録画面で1度だけ作る。
 * 開発環境に部門「カード」「サプライ」が無く、これまで「0 件ある」で全ケースが止まっていた（2026-11-14 から）。
 * すでにあれば作らない（名前で探して1件ならそれを使う。2件以上なら決められないので止める）。同じ部門を同時に作らないよう、鍵を取る。
 * 部門を作るとアプリはスマレジへ部門を連携する（部門登録の画面の仕様）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { withCreateOnceLock } from "../lib/create_once_lock";
import { withAdminSession } from "../lib/session";
import { DepartmentPage } from "../pages/admin/m03_18_department";

export const 正本の部門 = [
  // アプリの部門コードは数字だけ（入力チェック「数字で入力してください」。正本の D01 などの文字は登録できず、2026-11-17 の M06-08 が全件止まった）。
  // 正本の D01・D02・D03 の代わりに、昇順がカード・サプライ・価格検証部門の順になる数字のコードで登録する（ケースの期待の D01〜D03 は、その部門の実際のコードとして読む）
  { 名: "カード", コード: "680899911" },
  { 名: "サプライ", コード: "680899912" },
  { 名: "価格検証部門", コード: "680899913" },
] as const;

/** 部門を用意し、作ったものの名前を返す（すべてあれば空） */
export async function 正本の部門を用意する(browser: Browser, 名前: readonly string[] = 正本の部門.map((d) => d.名)): Promise<string[]> {
  const 作った: string[] = [];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const dept = new DepartmentPage(page);
    const find = async (名: string) => {
      await dept.openNew();
      const found = (await dept.allRows()).filter((r) => r.部門名 === 名);
      if (found.length > 1) throw new Error(`部門「${名}」が ${found.length} 件ある。どれを使うか決められない`);
      return found[0]?.ID;
    };
    for (const d of 正本の部門.filter((x) => 名前.includes(x.名))) {
      if (await find(d.名)) continue;
      await withCreateOnceLock(`section-${d.名}`, async () => {
        if (await find(d.名)) return;
        await dept.register({ 部門名: d.名, 部門コード: d.コード, 免税区分: "対象外", MTGBuyer表示フラグ: true }, `部門「${d.名}」の登録`);
        作った.push(d.名);
      });
    }
  });
  return 作った;
}
