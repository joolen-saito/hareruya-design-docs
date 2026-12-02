/** F03-06 最近チェックした商品の、画面で作れない商品規格の値（DB で書く）。E2E が作った商品（実行の印つきの商品コード）の規格だけ。物理名は SQL の中だけ。 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";
import { rc } from "../lib/run_marker";

const 規格の持ち主 = (商品コード: string) => ({ sql: "select pc.id from dtb_product_class pc where upper(pc.product_code) = upper($1)", params: [商品コード] });
const 規格の番号 = (商品コード: string): string => {
  const r = query("select pc.id::text as id from dtb_product_class pc where upper(pc.product_code) = upper($1)", [商品コード]);
  if (r.length !== 1) throw new Error(`商品コード ${商品コード} の規格が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
};

/** 規格の販売価格を書く（グッズCSVでは0円の規格を取り込めない） */
export function 規格の販売価格を書く(what: string, 商品コード: string, 価格: number): void {
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格の番号(商品コード)], set: { price02: 価格 }, owner: 規格の持ち主(商品コード) });
}

/** 規格のカード状態を書く（取り込みで作られる規格はニアミント。画面の規格の状態を変える操作が無い）。状態は NM・SP・MP・HP・OT */
export function 規格のカード状態を書く(what: string, 商品コード: string, 状態: string): void {
  const s = query("select id::text as id, name_jp from mtb_card_condition where code = $1", [状態]);
  if (s.length !== 1) throw new Error(`${what}: カード状態 ${状態} が ${s.length} 件（1件のはず）`);
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格の番号(商品コード)], set: { card_condition_id: String(s[0].id), card_condition_name: String(s[0].name_jp ?? 状態) }, owner: 規格の持ち主(商品コード) });
}
void rc;
