/** F04 カート・ご注文方法指定のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 会員の購入処理中（処理中）の受注の受注ID（古い順） */
export function 処理中受注ID一覧(会員ID: string): string[] {
  return query(`select id from dtb_order where customer_id = $1 and order_status_id = 8 order by id`, [会員ID]).map((r) => r.id ?? "");
}

export type 受注の配送先 = { 郵便番号: string; 海外郵便番号: string; 都道府県ID: string; 住所1: string; 住所2: string; 住所3: string; 姓: string; 名: string; 電話: string };

/** 受注の1件目の配送先 */
export function 受注の配送先(受注ID: string): 受注の配送先 {
  const r = query(
    `select coalesce(postal_code,'') as p, coalesce(abroad_postal_code,'') as ap, coalesce(pref_id::text,'') as pr, coalesce(addr01,'') as a1,
            coalesce(addr02,'') as a2, coalesce(addr03,'') as a3, coalesce(name01,'') as n1, coalesce(name02,'') as n2
       from dtb_shipping where order_id = $1 order by id limit 1`, [受注ID])[0];
  if (!r) throw new Error(`受注 ${受注ID} の配送先がDBに無い`);
  return { 郵便番号: r.p ?? "", 海外郵便番号: r.ap ?? "", 都道府県ID: r.pr ?? "", 住所1: r.a1 ?? "", 住所2: r.a2 ?? "", 住所3: r.a3 ?? "", 姓: r.n1 ?? "", 名: r.n2 ?? "", 電話: "" };
}

export type 配送先の登録 = { 配送先ID: string; 配送先名称: string; 姓カナ: string; 名カナ: string; 郵便番号: string; 住所2: string; 住所3: string; 会社名: string };

/** 会員の配送先（配送先名称で引く） */
export function 会員の配送先(会員ID: string, 配送先名称: string): 配送先の登録 | null {
  const r = query(
    `select id, coalesce(address_name,'') as an, coalesce(kana01,'') as k1, coalesce(kana02,'') as k2, coalesce(postal_code,'') as p,
            coalesce(addr02,'') as a2, coalesce(addr03,'') as a3, coalesce(company_name,'') as c
       from dtb_customer_address where customer_id = $1 and address_name = $2 and del_flg = 0 order by id desc limit 1`, [会員ID, 配送先名称])[0];
  return r ? { 配送先ID: r.id ?? "", 配送先名称: r.an ?? "", 姓カナ: r.k1 ?? "", 名カナ: r.k2 ?? "", 郵便番号: r.p ?? "", 住所2: r.a2 ?? "", 住所3: r.a3 ?? "", 会社名: r.c ?? "" } : null;
}

/** 会員のアドレス帳の件数 */
export function アドレス帳の件数(会員ID: string): number {
  return Number(query(`select count(*) as n from dtb_customer_address where customer_id = $1 and del_flg = 0`, [会員ID])[0].n);
}

/** 表示中（有効）の配送方法の名称 */
export function 表示中の配送方法名(): string[] {
  return query(`select name from dtb_delivery where visible = true`).map((r) => r.name ?? "");
}
/** 表示中（有効）の支払方法の名称 */
export function 表示中の支払方法名(): string[] {
  return query(`select payment_method from dtb_payment where visible = true`).map((r) => r.payment_method ?? "");
}
/** 受注の備考（お客様の備考欄） */
export function 受注の備考(受注ID: string): string {
  return query(`select coalesce(message,'') as m from dtb_order where id = $1`, [受注ID])[0]?.m ?? "";
}

/** 受注（注文者）の住所3 */
export function 受注の注文者住所3(受注ID: string): string {
  return query(`select coalesce(addr03,'') as a from dtb_order where id = $1`, [受注ID])[0]?.a ?? "";
}
/** 受注の1件目の配送先に保存されている配送方法の名称 */
export function 受注の配送方法名(受注ID: string): string {
  return query(`select coalesce(shipping_delivery_name,'') as n from dtb_shipping where order_id = $1 order by id limit 1`, [受注ID])[0]?.n ?? "";
}
/** 受注に保存された支払方法名・手数料・送料・使用ポイント・合計・配送先の郵便番号 */
export function 受注の保存金額(受注ID: string): { 支払方法: string; 手数料: string; 送料: string; 使用ポイント: string; 合計: string; 郵便番号: string } {
  const r = query(
    `select coalesce(o.payment_method,'') as pm, o.charge as ch, o.delivery_fee_total as df, coalesce(o.spended_points,0) as up, o.payment_total as pt,
            coalesce((select postal_code from dtb_shipping where order_id = o.id order by id limit 1),'') as pc
       from dtb_order o where o.id = $1`, [受注ID])[0];
  return { 支払方法: r?.pm ?? "", 手数料: r?.ch ?? "", 送料: r?.df ?? "", 使用ポイント: r?.up ?? "", 合計: r?.pt ?? "", 郵便番号: r?.pc ?? "" };
}
/** 会員のカートに、商品コードの商品が入っている明細の数（本店・支店を問わない） */
export function カートの商品の数(会員ID: string, 商品コード: string): number {
  return Number(query(
    `select count(*) as n from dtb_cart_item ci join dtb_cart c on c.id = ci.cart_id join dtb_product_class pc on pc.id = ci.product_class_id
      where c.customer_id = $1 and pc.product_code = $2`, [会員ID, 商品コード])[0]?.n ?? "0");
}
/** 会員の保有ポイント */
export function 会員の保有ポイント(会員ID: string): number {
  return Number(query(`select point::text as p from dtb_player where customer_id = $1::int and deleted_at is null order by id desc limit 1`, [会員ID])[0]?.p ?? "0");
}
/** 表示中の支払方法の利用条件（下限・上限。空は設定なし）と手数料。名称が同じものは全部 */
export function 支払方法の利用条件(名称: string): { 下限: string; 上限: string; 手数料: string }[] {
  return query(`select coalesce(rule_min::text,'') as lo, coalesce(rule_max::text,'') as hi, charge as c from dtb_payment where payment_method = $1 and visible = true order by id`, [名称])
    .map((r) => ({ 下限: r.lo ?? "", 上限: r.hi ?? "", 手数料: r.c ?? "" }));
}
