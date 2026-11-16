/**
 * F01-01 本店ECTOP の、表示の前後でDBが変わらないこと（074）を確かめる照会（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 「F01-01関連データ」は、事前準備のシードが作った・書き換えたもの（タグ商品・在庫・タグ関係・優先順・本店用ブロックとレイアウト・会員）と読む:
 *   - 商品・商品規格・在庫・週間販売数・商品タグ: S-F01-01-TAG-PRODUCTS が作った商品（商品ID の並び）にぶら下がる行
 *   - タグ（優先表示商品を含む）: 本店TOPの欄が使う固定タグ（タグID の並び）
 *   - ブロック・ブロックの配置: S-F01-01-CONTENT が作ったブロック（ブロックID の並び）と、それを置いたレイアウトの配置の全行
 *   - 会員・お気に入り: 試験会員（メール）の会員の行と、その選手のお気に入り
 * 行ごとの全部の列を文字にして、表ごとに行の数と中身の指紋（md5）を返す。
 */
type Q = (sql: string, params?: (string | number)[]) => { [k: string]: string | null }[];

export type 関係データの控え = Record<string, { 行数: number; 指紋: string }>;

export function F0101の関係データ(q: Q, a: { 商品ID: string[]; タグID: string[]; ブロックID: string[]; 会員のメール: string }): 関係データの控え {
  const ids = (xs: string[]) => xs.map((x) => { if (!/^\d+$/.test(x)) throw new Error(`番号が数字でない（${x}）`); return x; }).join(",");
  const p = ids(a.商品ID), t = ids(a.タグID), b = ids(a.ブロックID);
  const 表: Record<string, string> = {
    商品: `select row_to_json(x)::text as r from dtb_product x where x.id = any(string_to_array($1, ',')::int[])`,
    商品規格: `select row_to_json(x)::text as r from dtb_product_class x where x.product_id = any(string_to_array($1, ',')::int[])`,
    在庫: `select row_to_json(x)::text as r from dtb_product_stock x join dtb_product_class pc on pc.id = x.product_class_id where pc.product_id = any(string_to_array($1, ',')::int[])`,
    週間販売数: `select row_to_json(x)::text as r from dtb_sales_quantity x join dtb_product_class pc on pc.id = x.product_class_id where pc.product_id = any(string_to_array($1, ',')::int[])`,
    商品タグ: `select row_to_json(x)::text as r from dtb_product_tag x where x.product_id = any(string_to_array($1, ',')::int[])`,
    タグ: `select row_to_json(x)::text as r from dtb_tag x where x.id = any(string_to_array($2, ',')::int[])`,
    ブロック: `select row_to_json(x)::text as r from dtb_block x where x.id = any(string_to_array($3, ',')::int[])`,
    ブロックの配置: `select row_to_json(x)::text as r from dtb_block_position x where x.layout_id in (select bp.layout_id from dtb_block_position bp where bp.block_id = any(string_to_array($3, ',')::int[]))`,
    会員: `select row_to_json(x)::text as r from dtb_customer x where x.email = $4`,
    お気に入り: `select row_to_json(x)::text as r from dtb_favorite_product x join dtb_player pl on pl.id = x.player_id join dtb_customer c on c.id = pl.customer_id where c.email = $4`,
  };
  const out: 関係データの控え = {};
  for (const [名, sql] of Object.entries(表)) {
    const rows = q(`select count(*)::text as n, coalesce(md5(string_agg(r, '|' order by r)), '') as h from (${sql}) z`, [p, t, b, a.会員のメール]);
    out[名] = { 行数: Number(rows[0]?.n ?? 0), 指紋: String(rows[0]?.h ?? "") };
  }
  return out;
}
