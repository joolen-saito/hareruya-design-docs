/**
 * M03-38 商品公開CSV登録の追加のケース（006・007・041・042・045）の DB の確かめ（読むだけ）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

/** タグの「優先表示商品」（商品コードの改行区切り。空なら ""） */
export function タグの優先表示商品(タグID: string): string {
  const r = query(`select coalesce(t.priority_products, '') as v from dtb_tag t where t.id = $1`, [タグID]);
  if (r.length !== 1) throw new Error(`タグID ${タグID} の行が ${r.length} 件`);
  return String(r[0].v ?? "");
}

/** 商品の行と、その商品規格の行の全項目（列名→値の文字列）。比べるために、列名の順にそろえて返す */
export function 商品の全項目(商品ID: string): { 商品: Record<string, string>; 規格: Record<string, string>[] } {
  const p = query(`select row_to_json(p)::text as j from dtb_product p where p.id = $1`, [商品ID]);
  if (p.length !== 1) throw new Error(`商品ID ${商品ID} の商品が ${p.length} 件`);
  const c = query(`select row_to_json(pc)::text as j from dtb_product_class pc where pc.product_id = $1 order by pc.id`, [商品ID]);
  const 平ら = (j: string): Record<string, string> => {
    const o = JSON.parse(j) as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k] === null ? "" : String(o[k])]));
  };
  return { 商品: 平ら(String(p[0].j)), 規格: c.map((r) => 平ら(String(r.j))) };
}

/** 商品の全項目のうち、商品公開CSVが書き換える2つの列（商品公開ステータス・支店の商品公開ステータス）の列名 */
export const 公開ステータスの列 = ["product_status_id", "is_branch_published"] as const;

export type 取込履歴 = { 番号: string; 種別: string; ファイル名: string; 取込日時: string; 管理者: string };

/** 商品公開CSV（取込の種別 14）の取込履歴のうち、ファイル名が一致するもの（番号の順） */
export function 商品公開CSVの取込履歴(ファイル名: string): 取込履歴[] {
  return query(
    `select h.id::text as id, coalesce(ty.name, '') as kind, h.file_name as f, to_char(h.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as d, coalesce(m.name, '') as m
       from dtb_csv_import_history h left join mtb_csv_import_type ty on ty.id = h.csv_import_type_id left join dtb_member m on m.id = h.member_id
      where h.csv_import_type_id = 14 and h.file_name = $1 order by h.id`, [ファイル名],
  ).map((r) => ({ 番号: String(r.id), 種別: String(r.kind), ファイル名: String(r.f), 取込日時: String(r.d), 管理者: String(r.m) }));
}
