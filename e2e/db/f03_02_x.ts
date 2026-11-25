/** F03-02 商品詳細の、画面で作れない前提（DB で書く）。E2E が作った行だけ。物理名は SQL の中だけ。 */
import { query } from "../lib/db";
import { insertOwnRows, updateOwnRows } from "../lib/db_write";

/** E2E が作った会員（印つきのメール）に直接結ぶ旧お気に入りを、商品について1件足す */
export function 旧お気に入りを足す(what: string, 会員のメール: string, 商品ID: string): void {
  const r = query("select c.id::text as id from dtb_customer c where c.email = $1", [会員のメール]);
  if (r.length !== 1) throw new Error(`${what}: 会員 ${会員のメール} が ${r.length} 件（1件のはず）`);
  const now = new Date().toISOString();
  insertOwnRows(what, {
    table: "dtb_customer_favorite_product", parentColumn: "customer_id",
    rows: [{ customer_id: String(r[0].id), product_id: 商品ID, create_date: now, update_date: now }],
    owner: { sql: "select c.id from dtb_customer c where c.email = $1", params: [会員のメール] },
  });
}

/** E2E が作ったカード（カードID）のカード詳細に、裏面のカード詳細IDを書く。書いたカード詳細の番号を返す */
export function 裏面カード詳細を結ぶ(what: string, 表のカードID: string, 裏のカード詳細ID: string): string[] {
  const ids = query("select cd.id::text as id from mtb_card_detail cd where cd.card_id = $1::int order by cd.id", [表のカードID]).map((r) => String(r.id));
  if (ids.length === 0) throw new Error(`${what}: カード ${表のカードID} のカード詳細が無い`);
  updateOwnRows(what, { table: "mtb_card_detail", key: "id", ids, set: { back_card_detail_id: 裏のカード詳細ID }, owner: { sql: "select cd.id from mtb_card_detail cd where cd.card_id = $1::int", params: [表のカードID] } });
  return ids;
}
