/** 部門のDB確認（参照だけ）と、E2E が作った部門の書き換え。物理名はこのファイルの SQL の中にだけ書く。部門1件・名称・コードでの照会は M03-18 のものを使う */
import { count } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

export type { 保存された部門 } from "./m03_18_department";
export { 部門, 部門コードの部門, 部門名の部門 } from "./m03_18_department";

/** 部門の総件数 */
export function 部門の総件数(): number {
  return count("select id from mtb_section");
}

/**
 * E2E が画面（部門登録CSVアップロード画面）で仮の数字の部門コードで作った部門の部門コードを、正本の値（文字を含む値）に書き換える。
 * 画面は数字だけの部門コードしか受け付けないので、正本の文字の部門コードの部門は画面で作れない（lib/db_write.ts の「画面の入力チェックを通らない値」）。
 * 書き換える相手は「番号・部門名・仮の部門コード」がすべて合う1行だけ（E2E が直前に作ったもの）。
 */
export function 部門コードを書き換える(what: string, a: { 部門ID: string; 部門名: string; 仮の部門コード: string; 部門コード: string }): void {
  updateOwnRows(what, {
    table: "mtb_section", key: "id", ids: [a.部門ID], set: { code: a.部門コード },
    owner: { sql: "select id from mtb_section where id::text = $1 and name = $2 and code = $3", params: [a.部門ID, a.部門名, a.仮の部門コード] },
  });
}
