/**
 * M09-04 ページ管理のシードが、日英のテンプレートのファイルが無い「利用者作成のページ」を足すための DB 書き込み。
 * 画面（登録）で作ると日英のテンプレートが同時に作られ、画面からはファイルを消せないので、ページの行だけを足す。
 * lib/db_write.ts の窓口だけを通す。足す行のページ名には実行の印を含める（含まない行は窓口が足さない）。物理名は SQL の中にだけ書く。
 */
import { insertMarkedRows } from "../lib/db_write";

/** 利用者作成のページの行を1件足す。ページIDを返す（ページ名に実行の印が含まれること） */
export function テンプレートの無い利用者作成ページを足す(理由: string, v: { ページ名: string; URL: string; ファイル名: string }): string {
  const 今 = new Date().toISOString();
  const keys = insertMarkedRows(理由, {
    table: "dtb_page", key: "id", markColumn: "page_name",
    rows: [{ page_name: v.ページ名, url: v.URL, file_name: v.ファイル名, edit_type: 0, create_date: 今, update_date: 今 }],
  });
  if (keys.length !== 1) throw new Error(`${理由}: 足したページが ${keys.length} 件（1件のはず）`);
  return keys[0];
}
