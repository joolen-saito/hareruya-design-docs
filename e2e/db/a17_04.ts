/**
 * A17-04 商品詳細取得API（商品IDから商品詳細を取得）のシードと確かめが使う DB の読み書き（2026-12-02）。物理名はこのファイルの SQL の中にだけ書く。
 * 書くのは、この実行で E2E が画面で作った商品・商品規格（商品コードに実行の印）にぶら下がる行と列だけ（依頼者決定 2026-11-10。lib/db_write.ts）。
 */
import { query } from "../lib/db";
import { insertOwnRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 規格の持ち主 = { sql: "select pc.id from dtb_product_class pc where pc.product_code like $1", params: [`%-${RUN_MARK}`] };
const 商品の持ち主 = { sql: "select p.id from dtb_product p where exists (select 1 from dtb_product_class pc where pc.product_id = p.id and pc.product_code like $1)", params: [`%-${RUN_MARK}`] };

/** 状態のマスタ（コード → 番号・並び順） */
export function 状態のマスタ(): { id: string; code: string; sort: string }[] {
  return query(`select id::text as id, code, coalesce(sort_no, 0)::text as sort from mtb_card_condition order by id`).map((r) => ({ id: String(r.id), code: String(r.code), sort: String(r.sort) }));
}

/** 販売制限数を書く（画面は 0 を入れられない。null は未設定） */
export function 販売制限数を書く(what: string, 規格ID: string, 値: number | null): void {
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格ID], set: { sale_limit: 値 === null ? null : String(値) }, owner: 規格の持ち主 });
}

/** 販売価格を書く（画面は負の値を入れられない） */
export function 販売価格を書く(what: string, 規格ID: string, 値: number): void {
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格ID], set: { price02: String(値) }, owner: 規格の持ち主 });
}

/** 週間販売数（本店・EC-CUBE の販売の集計の4列目）を足す。画面に入れる手段が無い */
export function 週間販売数を書く(what: string, 規格ID: string, 数: number): void {
  insertOwnRows(what, {
    table: "dtb_sales_quantity", parentColumn: "product_class_id", owner: 規格の持ち主,
    rows: [{ product_class_id: 規格ID, base_info_id: "1", sales_location: "1", sales_quantity_04: String(数), update_date: new Date().toISOString() }],
  });
}

/** 商品画像の行を足して、商品規格へ紐付ける（同じファイル名を2行にもできる）。足した商品画像の番号を返す */
export function 規格に画像を足す(what: string, 商品ID: string, 規格ID: string, ファイル名: string, 順: number): string {
  insertOwnRows(`${what}: 商品画像`, {
    table: "dtb_product_image", parentColumn: "product_id", owner: 商品の持ち主,
    rows: [{ product_id: 商品ID, base_info_id: "1", file_name: ファイル名, sort_no: String(順), create_date: new Date().toISOString() }],
  });
  const r = query(`select i.id::text as id from dtb_product_image i where i.product_id = $1::int and i.file_name = $2 and i.sort_no = $3::int order by i.id desc limit 1`, [商品ID, ファイル名, String(順)]);
  if (r.length !== 1) throw new Error(`${what}: 足した商品画像が見つからない`);
  insertOwnRows(`${what}: 商品規格の画像`, {
    table: "dtb_product_class_image", parentColumn: "product_class_id", owner: 規格の持ち主,
    rows: [{ product_class_id: 規格ID, product_image_id: String(r[0].id), rank: String(順) }],
  });
  return String(r[0].id);
}

/** 商品IDの商品・商品規格の数（S-A17-04-NOTFOUND の0件の確かめ） */
export function 商品と規格の数(商品ID: string): { 商品: number; 規格: number } {
  const r = query(`select (select count(*) from dtb_product where id = $1::int)::text as p, (select count(*) from dtb_product_class where product_id = $1::int)::text as c`, [商品ID])[0];
  return { 商品: Number(r?.p ?? 0), 規格: Number(r?.c ?? 0) };
}

/** 018: 商品の明細を言語ID・状態ID・商品規格IDの昇順に並べた先頭の明細の、商品名・言語コード・商品説明・カテゴリ名（並び: カテゴリIDの昇順） */
export function 先頭の明細(商品ID: string): { 商品規格ID: string; 商品名: string; 言語コード: string; 商品説明: string; カテゴリ: string[] } {
  const r = query(`select pc.id::text as pcid, p.name, l.code, coalesce(p.description_detail, '') as d from dtb_product p join dtb_product_class pc on pc.product_id = p.id
      join mtb_language l on l.id = pc.language_id where p.id = $1::int order by pc.language_id, pc.card_condition_id, pc.id limit 1`, [商品ID])[0];
  const cats = query(`select c.category_name as n from dtb_product_category pc join dtb_category c on c.id = pc.category_id where pc.product_id = $1::int order by c.id`, [商品ID]).map((x) => String(x.n));
  return { 商品規格ID: String(r?.pcid ?? ""), 商品名: String(r?.name ?? ""), 言語コード: String(r?.code ?? ""), 商品説明: String(r?.d ?? ""), カテゴリ: cats };
}

/** 名前の行（カードセット・カテゴリ）の番号。無ければ null */
export function カードセットの番号(名日: string): string | null {
  const r = query(`select id::text as id from mtb_cardset where name_jp = $1 order by id limit 1`, [名日]);
  return r.length ? String(r[0].id) : null;
}
export function カテゴリの番号(名: string): string | null {
  const r = query(`select id::text as id from dtb_category where category_name = $1 order by id limit 1`, [名]);
  return r.length ? String(r[0].id) : null;
}
