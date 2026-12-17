/**
 * F01-01 本店ECTOP の、画面で作れない前提・手順を DB で整える書き込みと、その確かめの照会（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 物理名はこのファイルの SQL の中にだけ書く。書き込みは lib/db_write.ts の窓口だけを通す（持ち主の確かめ・件数の確かめ・記録つき）。
 *
 * 書く先は、E2E が画面で作った「実行の印つきの商品コード」の商品・商品規格と、E2E が作った会員（実行の印つきのメール）にぶら下がる行だけ:
 * - 週間販売数（本店・EC-CUBE の「1週間販売数」）: 集計バッチが作るデータで、画面から作れない。db/f01_02_prep.ts の 週間販売数を設定する を使う。
 * - 商品のタグ: 手順の「DBでタグの対象商品を変更する」。印つきの商品のタグの行だけを足す・消す。
 * - お気に入りの登録日時: 画面で登録すると登録した時刻になる。印つきの会員（の選手）のお気に入りの行だけを書き換える。
 */
import { query } from "../lib/db";
import { deleteOwnRows, insertOwnRows, updateOwnRows } from "../lib/db_write";

export { 週間販売数を設定する } from "./f01_02_prep";

/** 本店・EC-CUBE の1週間販売数の最大（除く の商品コードの規格を除く）。売れ筋アイテムランキングの上位に印つきの商品を置くための基準 */
export function 本店の週間販売数の最大(除く: string[]): number {
  const r = query(
    `select coalesce(max(sq.sales_quantity_04), 0)::text as m from dtb_sales_quantity sq join dtb_product_class pc on pc.id = sq.product_class_id
      where sq.base_info_id = 1 and sq.sales_location = 1 and not (pc.product_code = any(string_to_array($1, ',')))`, [除く.join(",")]);
  return Number(r[0]?.m ?? 0);
}

/** 印つきの商品コードの規格の、本店・EC-CUBE の1週間販売数（行が無ければ 0） */
export function 印つき商品の週間販売数(商品コード: string): number {
  const r = query(
    `select coalesce(sum(sq.sales_quantity_04), 0)::text as n from dtb_sales_quantity sq join dtb_product_class pc on pc.id = sq.product_class_id
      where pc.product_code = $1 and sq.base_info_id = 1 and sq.sales_location = 1`, [商品コード]);
  return Number(r[0]?.n ?? 0);
}

const 商品の持ち主 = (商品ID: string, 商品コード: string) => ({
  sql: "select p.id from dtb_product p join dtb_product_class pc on pc.product_id = p.id where p.id = $1::int and pc.product_code = $2",
  params: [商品ID, 商品コード],
});

/** 印つきの商品（商品ID と、その規格の印つきの商品コード）にタグを付ける（商品タグの行を1行足す。店舗は商品の店舗） */
export function 印つき商品にタグを付ける(what: string, 商品ID: string, 商品コード: string, タグID: string): void {
  const p = query(`select p.base_info_id::text as b from dtb_product p join dtb_product_class pc on pc.product_id = p.id where p.id = $1::int and pc.product_code = $2`, [商品ID, 商品コード]);
  if (p.length === 0) throw new Error(`${what}: 商品ID ${商品ID}（${商品コード}）が無い`);
  insertOwnRows(what, {
    table: "dtb_product_tag", parentColumn: "product_id",
    rows: [{ product_id: 商品ID, tag_id: タグID, base_info_id: String(p[0].b), create_date: new Date().toISOString() }],
    owner: 商品の持ち主(商品ID, 商品コード),
  });
}

/** 印つきの商品から、タグ（タグID）の行を消す */
export function 印つき商品のタグを外す(what: string, 商品ID: string, 商品コード: string, タグID: string): void {
  const rows = query(`select pt.id::text as id from dtb_product_tag pt where pt.product_id = $1::int and pt.tag_id = $2::int`, [商品ID, タグID]);
  if (rows.length === 0) throw new Error(`${what}: 商品ID ${商品ID} にタグ ${タグID} が付いていない`);
  deleteOwnRows(what, {
    table: "dtb_product_tag", key: "id", ids: rows.map((r) => String(r.id)),
    owner: { sql: "select pt.id from dtb_product_tag pt join dtb_product_class pc on pc.product_id = pt.product_id where pt.product_id = $1::int and pc.product_code = $2", params: [商品ID, 商品コード] },
  });
}

/** 商品に付いているタグのID */
export function 商品のタグID(商品ID: string): string[] {
  return query(`select tag_id::text as v from dtb_product_tag where product_id = $1::int order by tag_id`, [商品ID]).map((r) => String(r.v));
}

/** 印つきの会員（メール）の、商品（商品ID）のお気に入り（会員の選手に付くもの）の登録日時を 日時 にする（行は1件のはず） */
export function お気に入りの登録日時を書き換える(what: string, メール: string, 商品ID: string, 日時: string): void {
  const rows = query(
    `select f.id::text as id from dtb_favorite_product f join dtb_player p on p.id = f.player_id join dtb_customer c on c.id = p.customer_id
      where c.email = $1 and f.product_id = $2::int`, [メール, 商品ID]);
  if (rows.length !== 1) throw new Error(`${what}: 会員 ${メール} の商品ID ${商品ID} のお気に入りが ${rows.length} 件（1件のはず）`);
  updateOwnRows(what, {
    table: "dtb_favorite_product", key: "id", ids: [String(rows[0].id)], set: { create_date: 日時 },
    owner: { sql: "select f.id from dtb_favorite_product f join dtb_player p on p.id = f.player_id join dtb_customer c on c.id = p.customer_id where c.email = $1", params: [メール] },
  });
}
