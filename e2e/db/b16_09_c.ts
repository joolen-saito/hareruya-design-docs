/**
 * B16-09 サイトマップ（開発環境で流す 019・049・050。2026-12-02）の DB の参照（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { insertOwnRows } from "../lib/db_write";

/** 登録済みの販売種別のID（商品CSV登録の「販売種別(ID)」に入れる。いちばん小さいもの） */
export function 販売種別のID(): string {
  const r = query(`select id::text as id from mtb_sale_type order by id limit 1`);
  if (!r[0]) throw new Error("販売種別が1件も登録されていない");
  return String(r[0].id);
}

/** 管理画面のページ管理で作ったページ（ユーザーページ）の件数 */
export function ユーザーページの数(): number {
  return Number(query(`select count(*)::text as n from dtb_page where edit_type = 0`)[0]?.n ?? "0");
}

/** 商品の画像の登録値（ファイル名の欄の値。並び順） */
export function 商品の画像の登録値(商品ID: string): string[] {
  if (!/^\d+$/.test(商品ID)) return [];
  return query(`select file_name from dtb_product_image where product_id = ${商品ID} order by sort_no, id`).map((r) => String(r.file_name));
}

/**
 * E2E が作った商品（実行の印つきの商品名と控えた商品ID で持ち主を確かめる）に、画像の登録値の行を1つ足す。
 * 商品CSV登録（シード表の手順）が開発環境で HTTP 500 になり、画面では任意の画像の登録値を入れられないため（2026-12-02）。
 */
export function 商品に画像の登録値を足す(商品ID: string, 商品名: string, 画像の登録値: string): void {
  const b = query(`select base_info_id::text as b from dtb_product where id = $1::int and name = $2`, [商品ID, 商品名]);
  if (b.length !== 1) throw new Error(`商品ID ${商品ID}・商品名「${商品名}」の商品が ${b.length} 件`);
  insertOwnRows(`B16-09 商品 ${商品ID} に画像の登録値「${画像の登録値}」を足す`, {
    table: "dtb_product_image", parentColumn: "product_id",
    owner: { sql: `select id from dtb_product where id = $1::int and name = $2`, params: [商品ID, 商品名] },
    rows: [{ product_id: 商品ID, base_info_id: String(b[0].b), file_name: 画像の登録値, sort_no: 1, create_date: new Date().toISOString(), creator_id: null }],
  });
}
