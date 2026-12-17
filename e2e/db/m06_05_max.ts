/** M06-05 の大量の商品履歴（12,001件）を、実行の印つきの買取に足す書き込み（lib/db_write.ts の窓口を通す）。物理名はこのファイルの SQL の中にだけ書く */
import { RUN_MARK } from "../lib/run_marker";
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 一回 = 500;
const 親の確かめ = "select o.id, o.last_name, o.first_name from dtb_otc_buy_order o where o.id = $1::int";
const 実在庫の確かめ = "select s.id, o.last_name, o.first_name from dtb_otc_buy_order_stock s join dtb_otc_buy_order o on o.id = s.otc_buy_order_id where s.otc_buy_order_id = $1::int";

/** 印つきの買取に、同じ商品規格の実在庫情報と実在庫履歴を、履歴が合計件数になるまで足す（500件ずつ書く）。足した後の履歴の件数を返す */
export function 履歴を合計件数まで足す(受注ID: string, 商品コード: string, 合計件数: number, 作業者名: string): number {
  const 現在 = () => Number(query(`select count(*) as n from dtb_otc_buy_order_stock s join dtb_otc_buy_order_stock_history h on h.otc_buy_order_stock_id = s.id where s.otc_buy_order_id = $1::int`, [受注ID])[0].n);
  const 作業者 = query("select id from dtb_member where name = $1", [作業者名]);
  if (作業者.length !== 1) throw new Error(`メンバー「${作業者名}」が ${作業者.length} 人（1人のはず）`);
  let n = 現在();
  while (n < 合計件数) {
    const 今回 = Math.min(一回, 合計件数 - n);
    writeTestData({
      理由: `買取 ${受注ID} に実在庫情報（商品 ${商品コード}・数量1・小計1200）を ${今回} 件足す`,
      sql: `insert into dtb_otc_buy_order_stock (otc_buy_order_id, product_class_id, quantity, subtotal)
            select o.id, pc.id, 1, 1200 from dtb_otc_buy_order o join dtb_product_class pc on pc.product_code = $2 cross join generate_series(1, $3::int) g where o.id = $1::int`,
      params: [受注ID, 商品コード, 今回],
      対象の確かめ: 親の確かめ, 確かめのparams: [受注ID], 印: RUN_MARK, 最大行数: 一回,
    });
    writeTestData({
      理由: `買取 ${受注ID} の履歴の無い実在庫に実在庫履歴を足す（作業者「${作業者名}」）`,
      sql: `insert into dtb_otc_buy_order_stock_history (otc_buy_order_stock_id, member_id, before_quantity, after_quantity, create_date)
            select s.id, $2::int, 10, 11, now() from dtb_otc_buy_order_stock s
             where s.otc_buy_order_id = $1::int and not exists (select 1 from dtb_otc_buy_order_stock_history h where h.otc_buy_order_stock_id = s.id)
             order by s.id limit ${一回}`,
      params: [受注ID, String(作業者[0].id)],
      対象の確かめ: 実在庫の確かめ, 確かめのparams: [受注ID], 印: RUN_MARK, 最大行数: 一回,
    });
    const 後 = 現在();
    if (後 <= n) throw new Error(`履歴の件数が増えない（${n}→${後}）`);
    n = 後;
  }
  return n;
}
