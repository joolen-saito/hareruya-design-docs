/**
 * F06-12 ネット買取の一括買取確認の前提を DB で整える（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名は SQL の中だけ。
 * - まとめて買取の明細（通常・個別入力）は外部の査定アプリの更新でしか作られず、画面で作れない。E2E の会員がフロントで申込んだネット買取の依頼を親に、
 *   E2E が画面で作った印つきの商品の明細だけを足す。依頼の状態（査定完了）も、その依頼の行だけを書き換える。
 * - 「査定後に商品・商品規格を削除済み」は、E2E の印つきの商品・規格の行だけを書き換える。
 */
import { query } from "../lib/db";
import { insertOwnRows, Owner, updateOwnRows } from "../lib/db_write";

const 依頼の持ち主 = (メール: string): Owner => ({ sql: "select b.id from dtb_buy_order b join dtb_customer c on c.id = b.customer_id where c.email = $1", params: [メール] });
const 番号 = (sql: string, params: (string | number)[], what: string): string => {
  const r = query(sql, params);
  if (r.length !== 1) throw new Error(`${what} が ${r.length} 件（1件のはず）`);
  return String(Object.values(r[0])[0]);
};

/** 会員（メール）のネット買取の依頼を、IDの小さい順に */
export function 会員のネット買取依頼(メール: string): string[] {
  return query("select b.id::text as id from dtb_buy_order b join dtb_customer c on c.id = b.customer_id where c.email = $1 order by b.id", [メール]).map((r) => String(r.id));
}

/** 依頼の状態を「査定完了」にする */
export function 依頼を査定完了にする(what: string, 依頼ID: string, メール: string): void {
  updateOwnRows(what, { table: "dtb_buy_order", key: "id", ids: [依頼ID], set: { buy_order_status_id: 3 }, owner: 依頼の持ち主(メール) });
}

/** まとめて買取の通常の明細を足す（商品は E2E の印つきの商品。言語 JP・状態は状態の記号） */
export function まとめて買取の明細を足す(what: string, 依頼ID: string, メール: string, rows: { 商品ID: string; 状態: string; 価格: number; 数量: number }[]): void {
  const jp = 番号("select id::text as id from mtb_language where code = 'JP'", [], "言語 JP");
  insertOwnRows(what, {
    table: "dtb_buy_main_card", parentColumn: "buy_order_id",
    rows: rows.map((r) => ({
      buy_order_id: 依頼ID, product_id: r.商品ID, language_id: jp, card_condition_id: 番号("select id::text as id from mtb_card_condition where code = $1", [r.状態], `状態 ${r.状態}`),
      count: r.数量, price: r.価格, foil_flg: 0, sale_flg: true, purchase_category: 2,
    })),
    owner: 依頼の持ち主(メール),
  });
}

/** 個別入力の明細を足す */
export function 個別入力の明細を足す(what: string, 依頼ID: string, メール: string, rows: { 名前: string; 価格: number; 数量: number }[]): void {
  insertOwnRows(what, {
    table: "dtb_buy_order_indivisual_input_product", parentColumn: "buy_order_id",
    rows: rows.map((r) => ({ buy_order_id: 依頼ID, product_class_id: null, name: r.名前, price: r.価格, quantity: r.数量, sale_flg: true })),
    owner: 依頼の持ち主(メール),
  });
}

const 規格の持ち主 = (商品コード: string): Owner => ({ sql: "select pc.id from dtb_product_class pc where pc.product_code = $1", params: [商品コード] });

/** 印つきの商品の規格の状態（状態の記号）を変える */
export function 規格の状態を変える(what: string, 規格ID: string, 商品コード: string, 状態: string): void {
  const id = 番号("select id::text as id from mtb_card_condition where code = $1", [状態], `状態 ${状態}`);
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格ID], set: { card_condition_id: id }, owner: 規格の持ち主(商品コード) });
}

/** 印つきの商品を論理削除（商品公開ステータス「廃止」）にする */
export function 商品を論理削除する(what: string, 商品ID: string, 商品コード: string): void {
  updateOwnRows(what, { table: "dtb_product", key: "id", ids: [商品ID], set: { product_status_id: 3 }, owner: { sql: "select pc.product_id from dtb_product_class pc where pc.product_code = $1", params: [商品コード] } });
}

/** 印つきの商品規格を論理削除（表示しない）にする */
export function 規格を論理削除する(what: string, 規格ID: string, 商品コード: string): void {
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格ID], set: { visible: false }, owner: 規格の持ち主(商品コード) });
}
