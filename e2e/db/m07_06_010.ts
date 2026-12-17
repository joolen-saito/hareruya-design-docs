/**
 * M07-06 010（買取商品一覧CSVの並び順）のシードが、画面で作れない「同じ商品の規格を足す・同じ商品の明細を足す」を DB で行う（2026-11-28）。
 * 依頼者の承認 2026-11-10「E2E が作った行だけ書いてよい」: 足す行の親は、E2E が画面で作った実行の印つきの商品（商品名に印）と、
 * 実行の印つきの買取（会員のメールアドレスに印）だけ。書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口）を通す。
 * 足す行は、画面で作った同じ商品の規格・明細を写し、状態・商品コードだけを変える。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { 表の列 } from "./bulk_rows";
import { writeTestData } from "./write_adapter";

function 一件(n: number, 何: string): void {
  if (n !== 1) throw new Error(`${何}: 書き込んだ行が ${n} 行（1行のはず）`);
}

/** 商品コードの商品規格（1件）の番号と商品の番号 */
function 規格(商品コード: string): { id: string; 商品: string } {
  const r = query("select id::text as id, product_id::text as p from dtb_product_class where product_code = $1", [商品コード]);
  if (r.length !== 1) throw new Error(`商品コード ${商品コード} の商品規格が ${r.length} 件（1件のはず）`);
  return { id: String(r[0].id), 商品: String(r[0].p) };
}

/**
 * 商品コードの規格（画面で作った状態NMの規格）を写して、同じ商品に規格を1件足す。
 * 商品コードなし（null）にする・状態を変える（状態のコード）のどちらか、または両方。
 */
export function 規格を写して足す(商品コード: string, v: { 商品コードなし?: boolean; 状態のコード?: string }): void {
  const s = 規格(商品コード);
  const cols = 表の列("dtb_product_class").filter((c) => c !== "id");
  const exprs = cols.map((c) => {
    if (c === "product_code" && v.商品コードなし) return "null";
    // スマレジ商品コードは一意（空でないとき）。写した行には持たせない
    if (c === "smaregi_product_code") return "null";
    if (c === "card_condition_id" && v.状態のコード) return "(select cc.id from mtb_card_condition cc where cc.code = $2)";
    if (c === "create_date" || c === "update_date") return "now()";
    return `t.${c}`;
  });
  一件(writeTestData({
    理由: `商品 ${s.商品}（${商品コード} の商品）に、規格（${v.商品コードなし ? "商品コードなし" : `商品コード ${商品コード}`}・状態 ${v.状態のコード ?? "写し元のまま"}）を写して足す`,
    sql: `insert into dtb_product_class (${cols.join(", ")}) select ${exprs.join(", ")} from dtb_product_class t where t.id = $1::int`,
    params: [s.id, v.状態のコード ?? ""],
    対象の確かめ: "select p.id, p.name from dtb_product p where p.id = $1::int", 確かめのparams: [s.商品], 印: RUN_MARK, 最大行数: 1,
  }), "規格の写し");
}

/** 印つきの買取の、商品コードの商品の選んで買取の明細（1件）を写し、状態だけを変えて足す */
export function 明細を写して足す(買取番号: string, 印: string, 商品コード: string, 状態のコード: string): void {
  const s = 規格(商品コード);
  const src = query("select id::text as id from dtb_buy_main_card where buy_order_id = $1::int and product_id = $2::int and purchase_category = 1", [買取番号, s.商品]);
  if (src.length !== 1) throw new Error(`買取 ${買取番号} の商品 ${商品コード} の選んで買取の明細が ${src.length} 件（1件のはず）`);
  const cols = 表の列("dtb_buy_main_card").filter((c) => c !== "id");
  const exprs = cols.map((c) => {
    if (c === "card_condition_id") return "(select cc.id from mtb_card_condition cc where cc.code = $2)";
    if (c === "create_date" || c === "update_date") return "now()";
    return `t.${c}`;
  });
  一件(writeTestData({
    理由: `買取 ${買取番号} に、商品 ${商品コード} の選んで買取の明細を写し、状態 ${状態のコード} で足す`,
    sql: `insert into dtb_buy_main_card (${cols.join(", ")}) select ${exprs.join(", ")} from dtb_buy_main_card t where t.id = $1::int`,
    params: [String(src[0].id), 状態のコード],
    対象の確かめ: "select b.id, b.email from dtb_buy_order b where b.id = $1::int", 確かめのparams: [買取番号], 印, 最大行数: 1,
  }), "明細の写し");
}
