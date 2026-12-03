/**
 * B02-01 期間別販売数集計・B02-03 期間別入庫数集計（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がグッズ商品CSV登録で作った印つきの商品規格の集計の行（前回の集計値）を足すことだけ
 * （db/write_adapter.ts の writeTestData。依頼者 2026-11-10「E2E が作った行だけ書いてよい」・11/23「E2E の行だけの DB 直接設定なら流す」）。
 * 足す理由（シード表「画面で指定できないためDBへ直接設定する」）: 集計の行は、画面からは作れない（バッチと受注のときの加算だけが書く）。
 * ほかの方の商品の集計の行は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 印つきの規格 = (規格ID: string, 印: string) => ({
  対象の確かめ: `select pc.id as 規格ID, pc.product_code as 商品コード from dtb_product_class pc where pc.id = $1::int and pc.product_code like $2`,
  確かめのparams: [規格ID, `%${印}%`],
  印,
});

/** 印つきの商品規格に、前回の期間別販売数（ECCUBE 計上）の行を足す。値は当日〜365日間の8つ */
export function B0201の前回の販売数を足す(規格ID: string, 支店ID: string, 印: string, 値: number): void {
  writeTestData({
    理由: "B02-01: 印つきの商品規格に、前回の期間別販売数の行（シード表の値）を足す（画面では作れない）",
    sql: `insert into dtb_sales_quantity (product_class_id, base_info_id, sales_location, sales_quantity_01, sales_quantity_02, sales_quantity_03, sales_quantity_04,
            sales_quantity_05, sales_quantity_06, sales_quantity_07, sales_quantity_08, update_date)
          select pc.id, $2::int, 1, $3::int, $3::int, $3::int, $3::int, $3::int, $3::int, $3::int, $3::int, now() from dtb_product_class pc where pc.id = $1::int`,
    params: [規格ID, 支店ID, 値],
    ...印つきの規格(規格ID, 印), 最大行数: 1,
  });
}

/** 印つきの商品規格に、前回の期間別入庫数の行を足す。値は当日〜365日間の10個 */
export function B0203の前回の入庫数を足す(規格ID: string, 支店ID: string, 在庫場所ID: string, 印: string, 値: number): void {
  writeTestData({
    理由: "B02-03: 印つきの商品規格に、前回の期間別入庫数の行（シード表の値）を足す（画面では作れない）",
    sql: `insert into dtb_stock_up_quantity (product_class_id, base_info_id, stock_location_id, stock_up_quantity_01, stock_up_quantity_02, stock_up_quantity_03,
            stock_up_quantity_04, stock_up_quantity_05, stock_up_quantity_06, stock_up_quantity_07, stock_up_quantity_08, stock_up_quantity_09, stock_up_quantity_10, update_date)
          select pc.id, $2::int, $3::int, $4::int, $4::int, $4::int, $4::int, $4::int, $4::int, $4::int, $4::int, $4::int, $4::int, now() from dtb_product_class pc where pc.id = $1::int`,
    params: [規格ID, 支店ID, 在庫場所ID, 値],
    ...印つきの規格(規格ID, 印), 最大行数: 1,
  });
}

export type B0201の行 = { 行ID: string; 支店ID: string; 販売場所: string; 値: number[]; 更新日時: string; 更新日時ms: number };
/** 商品規格の期間別販売数の行（読むだけ）。値は当日〜365日間の8つ */
export function B0201の販売数の行(規格ID: string): B0201の行[] {
  return query(
    `select q.id::text as id, q.base_info_id::text as b, q.sales_location::text as l,
            concat_ws(',', q.sales_quantity_01, q.sales_quantity_02, q.sales_quantity_03, q.sales_quantity_04, q.sales_quantity_05, q.sales_quantity_06, q.sales_quantity_07, q.sales_quantity_08) as v,
            to_char(q.update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as u, (extract(epoch from q.update_date) * 1000)::bigint::text as ums
       from dtb_sales_quantity q where q.product_class_id = $1::int order by q.id`, [規格ID],
  ).map((r) => ({ 行ID: r.id ?? "", 支店ID: r.b ?? "", 販売場所: r.l === "1" ? "ECCUBE" : r.l === "2" ? "スマレジ" : (r.l ?? ""), 値: (r.v ?? "").split(",").map(Number), 更新日時: r.u ?? "", 更新日時ms: Number(r.ums ?? 0) }));
}

export type B0203の行 = { 行ID: string; 支店ID: string; 在庫場所ID: string; 値: number[]; 更新日時: string; 更新日時ms: number };
/** 商品規格の期間別入庫数の行（読むだけ）。値は当日〜365日間の10個 */
export function B0203の入庫数の行(規格ID: string): B0203の行[] {
  return query(
    `select q.id::text as id, q.base_info_id::text as b, q.stock_location_id::text as l,
            concat_ws(',', q.stock_up_quantity_01, q.stock_up_quantity_02, q.stock_up_quantity_03, q.stock_up_quantity_04, q.stock_up_quantity_05,
                      q.stock_up_quantity_06, q.stock_up_quantity_07, q.stock_up_quantity_08, q.stock_up_quantity_09, q.stock_up_quantity_10) as v,
            to_char(q.update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as u, (extract(epoch from q.update_date) * 1000)::bigint::text as ums
       from dtb_stock_up_quantity q where q.product_class_id = $1::int order by q.id`, [規格ID],
  ).map((r) => ({ 行ID: r.id ?? "", 支店ID: r.b ?? "", 在庫場所ID: r.l ?? "", 値: (r.v ?? "").split(",").map(Number), 更新日時: r.u ?? "", 更新日時ms: Number(r.ums ?? 0) }));
}

/** 商品規格の受注明細の数（読むだけ。シード表「集計対象の商品明細が0件」の確かめ） */
export function B0201の受注明細の数(規格ID: string): number {
  return Number(query(`select count(*)::text as n from dtb_order_item where product_class_id = $1::int`, [規格ID])[0]?.n ?? 0);
}

/** 商品規格の在庫履歴の数（読むだけ。シード表「在庫履歴なし」の確かめ） */
export function B0203の在庫履歴の数(規格ID: string): number {
  return Number(query(
    `select count(*)::text as n from dtb_stock_history h join dtb_product_stock ps on ps.id = h.product_stock_id where ps.product_class_id = $1::int`, [規格ID],
  )[0]?.n ?? 0);
}

/** 商品規格のその店舗の商品在庫の在庫場所（読むだけ。番号の若い順） */
export function B0203の在庫場所(規格ID: string, 支店ID: string): string[] {
  return query(`select distinct stock_location_id::text as l from dtb_product_stock where product_class_id = $1::int and base_info_id = $2::int order by 1`, [規格ID, 支店ID])
    .map((r) => r.l ?? "").filter(Boolean);
}

/** 店舗の名前・開店（読むだけ） */
export function B0201の店舗(支店ID: string): { 店名: string; 開店: boolean } | null {
  const r = query(`select coalesce(shop_name, '') as n, is_open_shop::text as o from dtb_base_info where id = $1::int`, [支店ID])[0];
  return r ? { 店名: r.n ?? "", 開店: r.o === "true" } : null;
}

// ---- B02-01 の受注（E2E の印つきの商品の受注・配送・商品明細を足す） ----
// 足す理由（読み替え）: シード表はフロントの支店サイトで注文し、注文日・ステータスを DB で直す。E2E の商品は在庫0で作られ、001 は数量32,768 まで要るので、
// フロントの注文の代わりに、印つきの商品の受注・配送・商品明細を DB で足す（seeds/b05-06 の受注と同じ形。注文日・ステータス・数量はシード表の値）。
// 配送方法は付けない（店頭受取のスマレジ連携の cron は、店頭受取の配送方法の受注だけを拾う）。会員は付けない。

/** 印つきの商品規格の受注を1件足す（受注・配送・商品明細）。注文日時は「YYYY-MM-DD HH:MM:SS」（日本時間） */
export function B0201の受注を足す(規格ID: string, 印: string, v: { 呼び名: string; 支店ID: string; 状態ID: number; 数量: number; 注文日時: string }): { 受注ID: string; 明細ID: string } {
  if (!v.呼び名.includes(印)) throw new Error(`受注の呼び名 ${v.呼び名} に実行の印 ${印} が無い`);
  writeTestData({
    理由: "B02-01: 印つきの商品規格の受注を足す（フロントの注文の代わり。注文日・ステータスはシード表の値）",
    sql: `insert into dtb_order (base_info_id, name01, name02, order_no, order_status_id, subtotal, total, payment_total, create_date, update_date, order_date)
          select $2::int, 'B0201', $3::text, $3::text, $4::smallint, 0, 0, 0, now(), now(), ($5::text || '+09')::timestamptz from dtb_product_class pc where pc.id = $1::int`,
    params: [規格ID, v.支店ID, v.呼び名, v.状態ID, v.注文日時],
    // 持ち主の確かめ: 印つきの商品規格であること。足す受注の呼び名（印つき）を親の列として返す
    対象の確かめ: `select pc.id as 規格ID, pc.product_code as 商品コード, $3::text as 呼び名 from dtb_product_class pc where pc.id = $1::int and pc.product_code like $2`,
    確かめのparams: [規格ID, `%${印}%`, v.呼び名], 印, 最大行数: 1,
  });
  const o = query(`select o.id::text as id from dtb_order o where o.name02 = $1 and o.order_no = $1 order by o.id`, [v.呼び名]);
  if (o.length !== 1 || !o[0].id) throw new Error(`足した受注（${v.呼び名}）が ${o.length} 件（1件のはず）`);
  const 受注ID = o[0].id;
  const 受注の確かめ = {
    対象の確かめ: `select o.id as 受注ID, o.name02 as 呼び名 from dtb_order o where o.id = $1::int and o.name02 like $2`,
    確かめのparams: [受注ID, `%${印}%`], 印,
  };
  writeTestData({
    理由: "B02-01: 足した受注の配送（配送先店舗）を足す",
    sql: `insert into dtb_shipping (order_id, base_info_id, name01, name02, create_date, update_date)
          select o.id, $2::int, o.name01, o.name02, now(), now() from dtb_order o where o.id = $1::int`,
    params: [受注ID, v.支店ID],
    ...受注の確かめ, 最大行数: 1,
  });
  const s = query(`select s.id::text as id from dtb_shipping s where s.order_id = $1::int`, [受注ID]);
  if (s.length !== 1 || !s[0].id) throw new Error(`受注 ${受注ID} の配送が ${s.length} 件（1件のはず）`);
  writeTestData({
    理由: "B02-01: 足した受注の商品明細（印つきの商品規格・数量）を足す",
    sql: `insert into dtb_order_item (order_id, shipping_id, base_info_id, product_id, product_class_id, product_name, product_code, order_item_type_id, price, quantity)
          select o.id, $2::int, o.base_info_id, pc.product_id, pc.id, pc.product_code, pc.product_code, 1, 1, $4::numeric
            from dtb_order o join dtb_product_class pc on pc.id = $3::int where o.id = $1::int`,
    params: [受注ID, s[0].id, 規格ID, v.数量],
    ...受注の確かめ, 最大行数: 1,
  });
  const i = query(`select i.id::text as id from dtb_order_item i where i.order_id = $1::int`, [受注ID]);
  if (i.length !== 1 || !i[0].id) throw new Error(`受注 ${受注ID} の商品明細が ${i.length} 件（1件のはず）`);
  return { 受注ID, 明細ID: i[0].id };
}

export type B0201の受注 = { 受注ID: string; 呼び名: string; 状態: string; 注文日時: string; 支店ID: string; 配送先店舗: string; 規格ID: string; 数量: number; 削除: boolean };
/** 商品規格の受注（読むだけ） */
export function B0201の受注(規格ID: string): B0201の受注[] {
  return query(
    `select o.id::text as id, coalesce(o.name02, '') as n, coalesce(st.name, o.order_status_id::text) as st,
            to_char(o.order_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as d, o.base_info_id::text as b, coalesce(s.base_info_id::text, '') as sb,
            i.product_class_id::text as pc, i.quantity::text as q, (o.deleted_at is not null)::text as del
       from dtb_order_item i join dtb_order o on o.id = i.order_id left join dtb_shipping s on s.id = i.shipping_id left join mtb_order_status st on st.id = o.order_status_id
      where i.product_class_id = $1::int order by o.order_date, o.id`, [規格ID],
  ).map((r) => ({ 受注ID: r.id ?? "", 呼び名: r.n ?? "", 状態: r.st ?? "", 注文日時: r.d ?? "", 支店ID: r.b ?? "", 配送先店舗: r.sb ?? "", 規格ID: r.pc ?? "", 数量: Number(r.q ?? 0), 削除: r.del === "true" }));
}

/** 受注の状態の番号（名前で引く。読むだけ） */
export function B0201の状態ID(名前: string): number {
  const r = query(`select id::text as id from mtb_order_status where name = $1`, [名前]);
  if (r.length !== 1) throw new Error(`受注の状態「${名前}」が ${r.length} 件（1件のはず）`);
  return Number(r[0].id);
}

// ---- B02-03 の在庫変動履歴（E2E の印つきの商品の商品在庫に、日時・親区分・在庫数を指定して足す） ----
// 足す理由（シード表「画面で指定できないためDBへ直接設定する」）: 在庫変動履歴の日時（実行日の0:00・365日前など）と親区分（移動・分割の加算）は画面では指定できない。
// 登録者・承認者・更新者・操作者は、その商品をグッズ商品CSV登録で作った E2E の管理者にする（空にすると在庫変動履歴の画面が読めなくなるおそれがある）。
// 履歴の元（画面へのリンク）は付けない。販売価格・仕入価格・原価は0。

/** 在庫変動区分（親区分の名前・子区分の名前）の番号（読むだけ） */
export function B0203の区分詳細ID(親: string, 子: string): string {
  const r = query(`select d.id::text as id from mtb_stock_change_type_detail d join mtb_stock_change_type t on t.id = d.stock_change_type_id where t.name = $1 and d.child_name = $2`, [親, 子]);
  if (r.length !== 1 || !r[0].id) throw new Error(`在庫変動区分「${親}／${子}」が ${r.length} 件（1件のはず）`);
  return r[0].id;
}

/** 商品規格・店舗・在庫場所の商品在庫の番号（読むだけ。1件に決まらなければ投げる） */
export function B0203の商品在庫ID(規格ID: string, 支店ID: string, 在庫場所ID: string): string {
  const r = query(`select id::text as id from dtb_product_stock where product_class_id = $1::int and base_info_id = $2::int and stock_location_id = $3::int`, [規格ID, 支店ID, 在庫場所ID]);
  if (r.length !== 1 || !r[0].id) throw new Error(`商品規格 ${規格ID}・店舗 ${支店ID}・在庫場所 ${在庫場所ID} の商品在庫が ${r.length} 件（1件のはず）`);
  return r[0].id;
}

/** 印つきの商品の商品在庫に、在庫変動履歴を1行足す。日時は「YYYY-MM-DD HH:MM:SS」（日本時間） */
export function B0203の在庫履歴を足す(商品在庫ID: string, 印: string, v: { 区分詳細ID: string; 前の在庫数: number; 在庫数: number; 日時: string; 理由: string }): void {
  if (!v.理由.includes(印)) throw new Error(`在庫変動理由 ${v.理由} に実行の印 ${印} が無い`);
  const t = `($5::text || '+09')::timestamptz`;
  writeTestData({
    理由: "B02-03: 印つきの商品の商品在庫に、在庫変動履歴（日時・親区分・在庫数はシード表の値）を足す（画面では日時・親区分を指定できない）",
    sql: `insert into dtb_stock_history (product_stock_id, member_id, stock_change_type_detail_id, approval_member_id, registered_member_id, update_member_id, base_info_id,
            stock, old_stock, stock_change_quantity, unit_cost_price_before, unit_cost_price_after, total_cost_price_before, total_cost_price_after, sell_price, buy_price,
            stock_change_reason, operator_member_name, approval_at, registered_at, create_date, update_date)
          select ps.id, p.creator_id, $2::int, p.creator_id, p.creator_id, p.creator_id, ps.base_info_id,
            $4::int, $3::int, $4::int - $3::int, 0, 0, 0, 0, 0, 0,
            $6::text, (select m.name from dtb_member m where m.id = p.creator_id), ${t}, ${t}, ${t}, ${t}
            from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id join dtb_product p on p.id = pc.product_id where ps.id = $1::int`,
    params: [商品在庫ID, v.区分詳細ID, v.前の在庫数, v.在庫数, v.日時, v.理由],
    対象の確かめ: `select ps.id as 商品在庫ID, pc.product_code as 商品コード from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id where ps.id = $1::int and pc.product_code like $2`,
    確かめのparams: [商品在庫ID, `%${印}%`], 印, 最大行数: 1,
  });
}

export type B0203の履歴 = { 履歴ID: string; 支店ID: string; 在庫場所ID: string; 親区分: string; 前の在庫数: number; 在庫数: number; 日時: string };
/** 商品規格の在庫変動履歴（読むだけ。古い順） */
export function B0203の在庫履歴(規格ID: string): B0203の履歴[] {
  return query(
    `select h.id::text as id, h.base_info_id::text as b, ps.stock_location_id::text as l, t.name as p, h.old_stock::text as o, h.stock::text as s,
            to_char(h.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as d
       from dtb_stock_history h join dtb_product_stock ps on ps.id = h.product_stock_id
       join mtb_stock_change_type_detail sd on sd.id = h.stock_change_type_detail_id join mtb_stock_change_type t on t.id = sd.stock_change_type_id
      where ps.product_class_id = $1::int order by h.create_date, h.id`, [規格ID],
  ).map((r) => ({ 履歴ID: r.id ?? "", 支店ID: r.b ?? "", 在庫場所ID: r.l ?? "", 親区分: r.p ?? "", 前の在庫数: Number(r.o ?? 0), 在庫数: Number(r.s ?? 0), 日時: r.d ?? "" }));
}
