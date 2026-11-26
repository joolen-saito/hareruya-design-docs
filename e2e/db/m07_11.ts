/**
 * M07-11 買取商品履歴CSV出力 のシードの、画面で作れない部分を DB で整える書き込み。
 * 物理名はこのファイルの SQL の中にだけ書く。書き込みは db/write_adapter.ts の writeTestData を通す。
 * 書く先は、E2E が画面で作った「実行の印つき」の買取（会員のメールアドレスに実行の印が入っている）の実在庫履歴だけ。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 履歴の確かめ = `select h.id, b.email from dtb_buy_order_stock_history h
   join dtb_buy_order_stock s on s.id = h.buy_order_stock_id join dtb_buy_order b on b.id = s.buy_order_id
   join dtb_product_class pc on pc.id = s.product_class_id
  where b.id = $1::int and pc.product_code = $2`;

/** 印つきの買取の、商品の実在庫履歴（1件）の変更前・変更後の数量を設定する */
export function 実在庫履歴の前後を設定する(買取番号: string, 印: string, 商品コード: string, 前: number, 後: number): void {
  if (!/^\d+$/.test(買取番号)) throw new Error(`番号が数字でない（${買取番号}）`);
  const b = String(Number(買取番号));
  const n = query(履歴の確かめ, [b, 商品コード]).length;
  if (n !== 1) throw new Error(`買取 ${買取番号} の ${商品コード} の実在庫履歴が ${n} 件（1件のはず）`);
  const w = writeTestData({
    理由: `買取 ${買取番号} の ${商品コード} の実在庫履歴の数量を ${前} → ${後} にする`,
    sql: `update dtb_buy_order_stock_history set before_quantity = $3::int, after_quantity = $4::int
           where id in (select h.id from dtb_buy_order_stock_history h join dtb_buy_order_stock s on s.id = h.buy_order_stock_id
                         join dtb_product_class pc on pc.id = s.product_class_id where s.buy_order_id = $1::int and pc.product_code = $2)`,
    params: [b, 商品コード, 前, 後],
    対象の確かめ: 履歴の確かめ, 確かめのparams: [b, 商品コード], 印, 最大行数: 1,
  });
  if (w !== 1) throw new Error(`実在庫履歴の数量: 書き込んだ行が ${w} 行（1行のはず）`);
}

/** 会員IDの数字が、別の会員IDの頭の数字になっている2人（短い会員ID・長い会員ID）。削除されていない会員から選ぶ（共有の会員。読むだけ） */
export function 前方一致する会員の組(): { 短い: string; 長い: string } {
  const r = query(`select a.id as 短い, b.id as 長い from dtb_customer a join dtb_customer b on b.id::text like a.id::text || '%' and b.id <> a.id
                    where a.del_flg = 0 and b.del_flg = 0 and length(a.id::text) >= 3 order by length(a.id::text) desc, a.id desc limit 1`);
  if (!r[0]) throw new Error("会員IDが別の会員IDの頭の数字になっている会員の組が、削除されていない会員の中に無い");
  return { 短い: String(r[0].短い), 長い: String(r[0].長い) };
}

/** 印つきの買取の申込者（会員）を、既存の会員にする（画面では会員IDを選べない。買取の行だけを書き、会員の行は書かない） */
export function 申込者の会員を設定する(買取番号: string, 印: string, 会員ID: string): void {
  if (!/^\d+$/.test(買取番号) || !/^\d+$/.test(会員ID)) throw new Error("番号が数字でない");
  const w = writeTestData({
    理由: `買取 ${買取番号} の申込者を会員ID ${会員ID} の会員にする（会員IDの前方一致を確かめるため。既存の会員の行は書かない）`,
    sql: "update dtb_buy_order set customer_id = $2::int where id = $1::int",
    params: [String(Number(買取番号)), String(Number(会員ID))],
    対象の確かめ: "select b.id, b.email from dtb_buy_order b where b.id = $1::int", 確かめのparams: [String(Number(買取番号))], 印, 最大行数: 1,
  });
  if (w !== 1) throw new Error(`買取の申込者: 書き込んだ行が ${w} 行（1行のはず）`);
}
