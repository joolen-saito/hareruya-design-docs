/**
 * A01-01 のケースが読む、在庫変更CSV登録画面の「在庫変更CSV登録履歴」の行。セレクタはここにだけ書く。
 *
 * 画面の作り（ec-cube-enterprise src/Eccube/Resource/template/admin/Stock/change.twig:502-545）:
 * - 1行が CSV履歴の1件。100件ごとに分割して登録されたときは、ファイル名の後ろに「 (分割番号/分割数)」が付く（分割が1つなら付かない）。
 * - 列は 承認状態・ファイル名・店舗（店名と在庫場所）・対象商品規格数・合計在庫増減数・合計原価変動・在庫変動区分・登録日時・登録者・承認日・承認者。
 *   対象商品規格数と合計在庫増減数は、その分割（小データ）の分だけを数える。
 */
import { expect, Page } from "@playwright/test";

export type CSV履歴の行 = { ファイル名: string; 分割番号: number | null; 分割数: number | null; 店舗: string; 対象商品規格数: number; 合計在庫増減数: number; 承認状態: string; 登録者: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 在庫変更CSV登録画面（開いた状態）の履歴のうち、ファイル名（分割の印を除く）が一致する行（画面の並びのまま） */
export async function CSV履歴の行(page: Page, ファイル名: string): Promise<CSV履歴の行[]> {
  const rows = page.locator('tr[id^="ex-stock-"]');
  await expect(rows.first(), "在庫変更CSV登録履歴の行").toBeVisible();
  const all = await rows.evaluateAll((trs) => trs.map((tr) => {
    const td = (i: number) => (tr.querySelectorAll("td")[i]?.textContent ?? "").replace(/\s+/g, " ").trim();
    return { 承認状態: td(0), 名: td(1), 店舗: td(2), 数: td(3), 増減: td(4), 登録者: td(8) };
  }));
  const re = new RegExp(`^${esc(ファイル名)}(?: \\((\\d+)/(\\d+)\\))?$`);
  return all.flatMap((r) => {
    const m = re.exec(r.名);
    if (!m) return [];
    return [{
      ファイル名: r.名, 分割番号: m[1] ? Number(m[1]) : null, 分割数: m[2] ? Number(m[2]) : null, 店舗: r.店舗,
      対象商品規格数: Number(r.数), 合計在庫増減数: Number(r.増減), 承認状態: r.承認状態, 登録者: r.登録者,
    }];
  });
}
