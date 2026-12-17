/**
 * M06-01 047・049（買取商品一覧CSVの並び・項目）のシードが、画面で作れない「同じ商品の規格（状態違い・状態なし）」「規格を指定した買取明細」
 * 「商品の略称タグ・カード詳細」を DB で整える（2026-11-28）。
 * 書くのは、E2E が画面で作った実行の印つきの商品（商品名に印）と、実行の印つきの買取（申込者の姓に印）にぶら下がる行だけ
 * （db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口）。共有のマスタ（状態・略称タグ・カード）は既にある行を指すだけで、書き換えない。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { 表の列 } from "./bulk_rows";
import { 受注IDを調べる } from "./m06_01";
import { writeTestData } from "./write_adapter";

function 一件(n: number, 何: string): void {
  if (n !== 1) throw new Error(`${何}: 書き込んだ行が ${n} 行（1行のはず）`);
}

/** 商品コードの規格（画面で作った1件）の番号と商品の番号 */
function 規格(商品コード: string): { id: string; 商品: string } {
  const r = query("select id::text as id, product_id::text as p from dtb_product_class where product_code = $1 order by id", [商品コード]);
  if (r.length < 1) throw new Error(`商品コード ${商品コード} の商品規格が無い`);
  return { id: String(r[0].id), 商品: String(r[0].p) };
}

/** 商品の規格の番号と状態のコード（番号の順。参照だけ） */
export function 商品の規格(商品コード: string): { 規格ID: string; 状態: string | null; 商品コード: string | null }[] {
  const s = 規格(商品コード);
  return query(`select pc.id::text as id, cc.code as c, pc.product_code as pcode from dtb_product_class pc left join mtb_card_condition cc on cc.id = pc.card_condition_id
                 where pc.product_id = $1::int order by pc.id`, [s.商品]).map((r) => ({ 規格ID: String(r.id), 状態: r.c ?? null, 商品コード: r.pcode ?? null }));
}

/** 商品コードの規格（画面で作った状態NMの規格）を写して、同じ商品に規格を1件足す。状態のコードを変える、または状態なしにする */
export function 状態違いの規格を足す(商品コード: string, v: { 状態のコード?: string; 状態なし?: boolean }): string {
  const s = 規格(商品コード);
  const cols = 表の列("dtb_product_class").filter((c) => c !== "id");
  const exprs = cols.map((c) => {
    if (c === "card_condition_id") return v.状態なし ? "null" : "(select cc.id from mtb_card_condition cc where cc.code = $2)";
    if (c === "create_date" || c === "update_date") return "now()";
    return `t.${c}`;
  });
  const 前 = new Set(商品の規格(商品コード).map((x) => x.規格ID));
  一件(writeTestData({
    理由: `商品 ${s.商品}（${商品コード} の商品）に、規格（状態 ${v.状態なし ? "なし" : v.状態のコード}）を写して足す`,
    sql: `insert into dtb_product_class (${cols.join(", ")}) select ${exprs.join(", ")} from dtb_product_class t where t.id = $1::int`,
    params: [s.id, v.状態のコード ?? ""],
    対象の確かめ: "select p.id, p.name from dtb_product p where p.id = $1::int", 確かめのparams: [s.商品], 印: RUN_MARK, 最大行数: 1,
  }), "規格の写し");
  const 足した = 商品の規格(商品コード).filter((x) => !前.has(x.規格ID));
  if (足した.length !== 1) throw new Error(`足した規格が ${足した.length} 件（1件のはず）`);
  return 足した[0].規格ID;
}

/** 印つきの買取に、規格を指定して買取明細を1件足す（数量は査定時の個数） */
export function 規格の買取明細を足す(査定ID: string, 規格ID: string, 数量: number, 買取金額: number): void {
  const id = 受注IDを調べる(査定ID);
  一件(writeTestData({
    理由: `買取 ${査定ID} に買取明細（規格 ${規格ID}・数量${数量}・買取金額${買取金額}）を足す`,
    sql: `insert into dtb_otc_buy_order_detail (otc_buy_order_id, product_class_id, price, sell_price, original_quantity)
          select o.id, pc.id, $3::int, $3::int, $4::int from dtb_otc_buy_order o join dtb_product_class pc on pc.id = $2::int where o.id = $1::int`,
    params: [id, 規格ID, 買取金額, 数量],
    対象の確かめ: "select o.id, o.last_name from dtb_otc_buy_order o where o.id = $1::int", 確かめのparams: [id], 印: RUN_MARK, 最大行数: 1,
  }), "買取明細");
}

/** 印つきの商品に、略称タグ（既存の略称タグの先頭）と、カード詳細（画面で作った印つきのカードの詳細）を設定する。設定した略称タグの名前を返す */
export function 商品の略称タグとカードを設定する(商品コード: string, カード詳細ID: string): string {
  const s = 規格(商品コード);
  const tag = query("select id::text as id, name from mtb_storage_code order by id limit 1")[0];
  if (!tag) throw new Error("略称タグのマスタが空");
  一件(writeTestData({
    理由: `商品 ${s.商品}（${商品コード}）に略称タグ「${tag.name}」（既存の先頭）とカード詳細 ${カード詳細ID} を設定する`,
    sql: "update dtb_product set storage_code_id = $2::int, card_detail_id = $3::int where id = $1::int",
    params: [s.商品, String(tag.id), カード詳細ID],
    対象の確かめ: "select p.id, p.name from dtb_product p where p.id = $1::int", 確かめのparams: [s.商品], 印: RUN_MARK, 最大行数: 1,
  }), "略称タグとカード詳細");
  return String(tag.name);
}

/** カード詳細のレアリティのコード（参照だけ） */
export function カード詳細のレアリティ(カード詳細ID: string): string {
  return String(query("select r.code from mtb_card_detail cd join mtb_rarity r on r.id = cd.rarity_id where cd.id = $1::int", [カード詳細ID])[0]?.code ?? "");
}

/** 規格の基準価格と言語ID（参照だけ） */
export function 規格の値(規格ID: string): { 基準価格: string; 言語ID: string } {
  const r = query("select standard_price::text as p, language_id::text as l from dtb_product_class where id = $1::int", [規格ID])[0];
  return { 基準価格: String(r?.p ?? ""), 言語ID: String(r?.l ?? "") };
}
