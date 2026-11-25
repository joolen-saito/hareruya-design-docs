/**
 * F05-06 の画面で作れない前提を DB で整える書き込み（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名は SQL の中だけ。
 * - 買取価格なしの商品（S-F05-06-CART-NOPRICE）: 商品規格登録編集では買取価格が必須なので、E2E が作った印つきの商品コードの規格の買取価格を空にする。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

/** 印つきの商品コードの規格（規格ID）の買取価格を空にする */
export function 買取価格を空にする(what: string, 規格ID: string, 商品コード: string): void {
  updateOwnRows(what, {
    table: "dtb_product_class", key: "id", ids: [規格ID], set: { buy_price: null },
    owner: { sql: "select pc.id from dtb_product_class pc where pc.product_code = $1", params: [商品コード] },
  });
}

/** 規格の買取価格（空なら null） */
export function 規格の買取価格(規格ID: string): string | null {
  const r = query("select buy_price::text as p from dtb_product_class where id = $1::int", [規格ID]);
  return r[0]?.p ?? null;
}
