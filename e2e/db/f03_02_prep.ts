/**
 * F03-02 商品詳細のシードが、画面で作れない状態を E2E の行に足す DB 書き込み（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 物理名はこのファイルの SQL の中にだけ書く。書くのは、実行の印つきの旧商品コードの対応と、実行の印つきの商品の商品画像だけ。
 *  - 旧商品コードの対応: 管理画面に登録の手段が無い（シード表も DB へ直接設定すると定める）。足した行は旧商品コードに実行の印が付く。
 *  - 商品画像: 決まったファイル名の画像を画面から置けない（シード表も DB へ直接設定すると定める）。画像の実体は置かない（画面の画像の宛先にファイル名が出る）。
 */
import { insertMarkedRows, insertOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 旧商品コード（実行の印つき）と対応する商品コードの対応を1行足す */
export function 旧商品コードの対応を足す(理由: string, 旧商品コード: string, 商品コード: string): void {
  insertMarkedRows(理由, { table: "mtb_product_code_mapping", key: "id", markColumn: "old_product_code", rows: [{ product_code: 商品コード, old_product_code: 旧商品コード }] });
}

/** E2E が作った商品（商品名の末尾に実行の印）の商品画像を1件足す。画像の実体は置かない */
export function 商品画像を足す(理由: string, 商品ID: string, ファイル名: string): void {
  insertOwnRows(理由, {
    table: "dtb_product_image", parentColumn: "product_id",
    owner: { sql: "select p.id from dtb_product p where p.name like $1", params: [`%-${RUN_MARK}`] },
    rows: [{ product_id: 商品ID, base_info_id: 1, file_name: ファイル名, sort_no: 1, create_date: new Date().toISOString() }],
  });
}
