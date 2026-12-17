/**
 * F10-02 購入完了の売上連携の DB 確認・書き足し。物理名はこのファイルの SQL の中にだけ書く。
 * 書き足しは lib/db_write.ts を通す（E2E が作った行だけ。持ち主の確かめは、実行の印つきの配送方法の名前・会員のメール）。
 */
import { query } from "../lib/db";
import { insertOwnRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { 二件目の配送を足す } from "./f04_03_x";
import { 明細を足す } from "./m05_01_order_write";
import { writeTestData } from "./write_adapter";

/** 会員の最新の受注の番号（購入処理中の受注も、購入完了の受注も同じ受注） */
export function 会員の最新の受注ID(会員ID: string): string {
  const r = query(`select id from dtb_order where customer_id = $1 order by id desc limit 1`, [会員ID]);
  if (r.length === 0) throw new Error(`会員ID ${会員ID} の受注が無い`);
  return String(r[0].id);
}

/** 購入グループの番号（名前で引く） */
export function 購入グループの番号(名前: string): string {
  const r = query(`select id from mtb_sell_group where name = $1 order by id`, [名前]);
  if (r.length === 0) throw new Error(`購入グループ「${名前}」が無い`);
  return String(r[0].id);
}

/** 配送方法の番号（実行の印つきの名前で引く。ちょうど1件でなければ落とす） */
export function 配送方法の番号(名前: string): string {
  const r = query(`select id from dtb_delivery where name = $1 order by id`, [名前]);
  if (r.length !== 1) throw new Error(`配送方法「${名前}」が ${r.length} 件ある（1件のはず）`);
  return String(r[0].id);
}

/**
 * 画面の配送方法設定には、購入グループと地域別販売制限へ結びつける欄が無いので、画面で作った（印つきの）配送方法を、
 * 購入グループと、その購入グループの配送方法が結びついている地域別販売制限へ結びつける。ご注文方法指定画面の配送方法の選択肢に出すため。
 */
export function 配送方法を購入できる状態にする(what: string, 配送ID: string, 配送名: string, 購入グループ名: string): void {
  const owner = { sql: `select d.id from dtb_delivery d where d.name = $1`, params: [配送名] };
  const g = 購入グループの番号(購入グループ名);
  insertOwnRows(`${what}: 配送方法を購入グループへ結びつける`, {
    table: "dtb_sell_group_delivery", parentColumn: "delivery_id", rows: [{ sell_group_id: g, delivery_id: 配送ID }], owner,
  });
  const rr = query(
    `select distinct rd.region_restriction_id as id from dtb_region_restriction_delivery rd
       join dtb_sell_group_delivery sd on sd.delivery_id = rd.delivery_id where sd.sell_group_id = $1 and rd.delivery_id <> $2 order by 1`, [g, 配送ID]);
  if (rr.length === 0) return;
  insertOwnRows(`${what}: 配送方法を地域別販売制限へ結びつける`, {
    table: "dtb_region_restriction_delivery", parentColumn: "delivery_id",
    rows: rr.map((x) => ({ region_restriction_id: String(x.id), delivery_id: 配送ID })), owner,
  });
}

/** 受注に保存されたメールアドレスを変える（画面に、購入処理中の受注のメールを会員と別にする操作が無い）。持ち主は印つきの会員 */
export function 受注のメールを変える(what: string, 受注ID: string, 会員のメール: string, 新しいメール: string): void {
  updateOwnRows(what, {
    table: "dtb_order", key: "id", ids: [受注ID], set: { email: 新しいメール },
    owner: { sql: `select o.id from dtb_order o join dtb_customer c on c.id = o.customer_id where c.email = $1`, params: [会員のメール] },
  });
}

/**
 * シード表「税込単価・商品小計（税込）は画面で指定できないため DB へ直接設定する」に当たる書き込み（IT-F10-02-039 のシード）。
 * 印つきの会員の受注の、先頭の商品の明細の税（税込単価 − 税抜単価）と税率、受注の商品小計だけを書く。持ち主の確かめは、受注のメールが実行の印を含むこと。
 */
export function 受注の税込単価と小計を設定する(受注ID: string, 税抜単価: number, 税込単価: number, 税率: number, 小計: number): void {
  const 印 = RUN_MARK.toUpperCase();
  const 確かめ = {
    対象の確かめ: `select o.id as 受注ID, upper(o.email) as メール from dtb_order o where o.id = $1::int and upper(o.email) like $2`,
    確かめのparams: [受注ID, `%${印}%`] as (string | number)[],
    印,
  };
  writeTestData({
    理由: "先頭の商品の明細の税込単価を整える",
    sql: `update dtb_order_item i set price = $2::numeric, tax = $3::numeric, tax_rate = $4::numeric
            where i.id = (select min(x.id) from dtb_order_item x where x.order_id = $1::int and x.order_item_type_id = 1)`,
    params: [受注ID, 税抜単価, 税込単価 - 税抜単価, 税率],
    ...確かめ, 最大行数: 1,
  });
  writeTestData({
    理由: "受注の商品小計（税込）を整える",
    sql: `update dtb_order set subtotal = $2::numeric where id = $1::int`,
    params: [受注ID, 小計], ...確かめ, 最大行数: 1,
  });
}

/**
 * 購入処理中の受注に2件目のお届け先を足し、別の配送方法を付ける（F10-02 の 005。画面に、お届け先2件で配送方法を変える操作が無い）。
 * 1件目のお届け先の配送方法は変えない。足したお届け先の番号を返す。
 */
export function 二つ目のお届け先を別の配送方法で足す(what: string, 受注ID: string, 会員のメール: string, 配送ID: string, 配送名: string): string {
  const 新 = 二件目の配送を足す(`${what}: 2件目のお届け先を足す`, 受注ID, 会員のメール, { 住所1: "二件目のお届け先", 住所2: "F1002" });
  updateOwnRows(`${what}: 2件目のお届け先の配送方法`, {
    table: "dtb_shipping", key: "id", ids: [新], set: { delivery_id: 配送ID, delivery_name: 配送名 },
    owner: { sql: `select s.id from dtb_shipping s join dtb_order o on o.id = s.order_id join dtb_customer c on c.id = o.customer_id where c.email = $1`, params: [会員のメール] },
  });
  return 新;
}

/**
 * 購入処理中の受注に、手数料と値引きの明細を足し、受注の手数料・値引きの欄も合わせる（F10-02 の 009。画面に、購入前の受注へ手数料・値引きを入れる操作が無い）。
 * 明細は先頭の商品の明細を写し、種別・名称・単価・数量だけ変える（値引きの単価は負の値）。持ち主は、受注のメールが実行の印を含むこと。
 */
export function 手数料と値引きを足す(受注ID: string, 手数料: number, 値引き: number): void {
  const 印 = RUN_MARK.toUpperCase();
  const 確かめ = { 対象の確かめ: `select o.id as 受注ID, upper(o.email) as メール from dtb_order o where o.id = $1::int and upper(o.email) like $2`, 確かめのparams: [受注ID, `%${印}%`] as (string | number)[], 印 };
  const 明細の確かめ = {
    対象の確かめ: `select o.id as 受注ID, i.product_code as 商品コード from dtb_order o join dtb_order_item i on i.order_id = o.id where o.id = $1::int and i.product_code like $2`,
    確かめのparams: [受注ID, `%${RUN_MARK}%`] as (string | number)[], 印: RUN_MARK,
  };
  const cols = query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'dtb_order_item' order by ordinal_position`)
    .map((r) => String(r.column_name)).filter((c) => c !== "id");
  const 種別: [number, string, number][] = [[3, "手数料", 手数料], [4, "値引き", -値引き]];
  for (const [型, 名, 単価] of 種別) {
    const over: Record<string, string> = {
      order_item_type_id: "$2::int", product_name: "$3::text", price: "$4::numeric", quantity: "1", tax: "0",
      product_id: "null", product_class_id: "null", product_code: "null", shipping_id: "null",
    };
    const sel = cols.map((c) => over[c] ?? `s.${c}`).join(", ");
    writeTestData({
      理由: `${名}の明細を足す`,
      sql: `insert into dtb_order_item (${cols.join(", ")}) select ${sel} from dtb_order_item s
             where s.id = (select min(x.id) from dtb_order_item x where x.order_id = $1::int and x.order_item_type_id = 1)`,
      params: [受注ID, 型, 名, 単価], ...明細の確かめ, 最大行数: 1,
    });
  }
  writeTestData({
    理由: "受注の手数料・値引きの欄を合わせる",
    sql: `update dtb_order set charge = $2::numeric, discount = $3::numeric where id = $1::int`,
    params: [受注ID, 手数料, 値引き], ...確かめ, 最大行数: 1,
  });
}

/**
 * 同じ商品の明細を2行にする（F10-02 の 017）。先頭の商品の明細を写して1行足し、1行目の数量を1つ目、2行目の数量を2つ目にする。
 * 足した明細の番号は、書く前後の明細の並びから決める。
 */
export function 同じ商品の明細を2行にする(what: string, 受注ID: string, 会員のメール: string, 数量: [number, number]): void {
  const 商品の明細 = () => query(`select id from dtb_order_item where order_id = $1::int and order_item_type_id = 1 order by id`, [受注ID]).map((r) => String(r.id));
  if (商品の明細().length !== 1) throw new Error(`${what}: 受注 ${受注ID} の商品の明細が1行でない`);
  明細を足す(受注ID);
  const ids = 商品の明細();
  if (ids.length !== 2) throw new Error(`${what}: 明細を足したあとの商品の明細が ${ids.length} 行（2行のはず）`);
  const owner = { sql: `select i.id from dtb_order_item i join dtb_order o on o.id = i.order_id join dtb_customer c on c.id = o.customer_id where c.email = $1`, params: [会員のメール] };
  updateOwnRows(`${what}: 1行目の数量`, { table: "dtb_order_item", key: "id", ids: [ids[0]], set: { quantity: 数量[0] }, owner });
  updateOwnRows(`${what}: 2行目の数量`, { table: "dtb_order_item", key: "id", ids: [ids[1]], set: { quantity: 数量[1] }, owner });
}
