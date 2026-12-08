/**
 * A05-04 スマレジ受信処理（スマレジの取引の Webhook から EC-CUBE の受注・ポイントへの反映）のケースの DB 確認と、
 * E2E が作った行への書き足し（db/write_adapter.ts → lib/db_write.ts。E2E の行だけ）。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 書き足すのは、画面で作れない状態だけ:
 * - 会員の選手情報のスマレジ会員番号（管理画面の会員編集では入力できない）。持ち主の確かめは「会員のメールアドレス（実行の印つき）」。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";
import { RUN_MARK } from "../lib/run_marker";

export type 選手 = { 会員ID: string; スマレジ会員番号: string; ポイント: number };

/** メールアドレスの会員の選手情報（スマレジ会員番号・保有ポイント） */
export function 選手の(メール: string): 選手 {
  const r = query(
    `select c.id, p.smaregi_id, p.point from dtb_customer c join dtb_player p on p.customer_id = c.id where c.email = $1`, [メール]);
  if (r.length !== 1) throw new Error(`会員 ${メール} の選手情報が ${r.length} 件（1件のはず）`);
  return { 会員ID: String(r[0].id), スマレジ会員番号: r[0].smaregi_id ?? "", ポイント: Number(r[0].point ?? 0) };
}

/** 会員の保有ポイント（選手情報） */
export function 保有ポイント(会員ID: string): number {
  const r = query(`select p.point from dtb_player p where p.customer_id = $1::int`, [会員ID]);
  if (r.length !== 1) throw new Error(`会員ID ${会員ID} の選手情報が ${r.length} 件（1件のはず）`);
  return Number(r[0].point ?? 0);
}

export type 受注 = {
  受注ID: string; 注文番号: string; 状態: string; 会員ID: string; 注文日: string; 取引ID: string; スマレジコード: string;
  移行先受注ID: string; 配送情報の件数: number; 配送方法: string[]; 付与ポイント: number;
  /** 受注のポイント発生（晴れる屋の付与ポイント。スマレジへ送る付与ポイントの元）と使用 */
  ポイント発生: number; ポイント使用: number;
  スマレジ連携エラー: boolean; ポイント連携エラー: string;
  /** 店頭受取の受注を、アプリ（cron）がスマレジへ商品・在庫として載せたか */
  スマレジ商品登録済み: boolean; スマレジ在庫登録済み: boolean;
};

const 受注の列 = `o.id, o.order_number, s.name as status_name, o.customer_id, to_char(o.order_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as order_date,
  o.smaregi_transaction_id, o.smaregi_code, o.next_order_id, o.add_point, o.gained_points, o.spended_points, o.smaregi_error_flg, o.point_error_message, o.smaregi_product_flg, o.smaregi_stock_flg,
  (select count(*) from dtb_shipping sh where sh.order_id = o.id) as shipping_count,
  (select string_agg(coalesce(d.name, ''), ',' order by sh.id) from dtb_shipping sh left join dtb_delivery d on d.id = sh.delivery_id where sh.order_id = o.id) as deliveries`;

function 受注の行(r: Record<string, string | null>): 受注 {
  return {
    受注ID: String(r.id), 注文番号: r.order_number ?? "", 状態: r.status_name ?? "", 会員ID: r.customer_id ?? "", 注文日: r.order_date ?? "",
    取引ID: r.smaregi_transaction_id ?? "", スマレジコード: r.smaregi_code ?? "", 移行先受注ID: r.next_order_id ?? "",
    配送情報の件数: Number(r.shipping_count ?? 0), 配送方法: (r.deliveries ?? "").split(",").filter(Boolean),
    付与ポイント: Number(r.add_point ?? 0), ポイント発生: Number(r.gained_points ?? 0), ポイント使用: Number(r.spended_points ?? 0), スマレジ連携エラー: r.smaregi_error_flg === "true", ポイント連携エラー: r.point_error_message ?? "",
    スマレジ商品登録済み: r.smaregi_product_flg === "true", スマレジ在庫登録済み: r.smaregi_stock_flg === "true",
  };
}

/** スマレジの取引ID が入った受注（古い順） */
export function 取引の受注(取引ID: string): 受注[] {
  return query(
    `select ${受注の列} from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.smaregi_transaction_id = $1 order by o.id`, [取引ID],
  ).map(受注の行);
}

/** 受注ID の受注 */
export function 受注の(受注ID: string): 受注 {
  const r = query(`select ${受注の列} from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.id = $1::int`, [受注ID]);
  if (r.length !== 1) throw new Error(`受注ID ${受注ID} の受注が ${r.length} 件（1件のはず）`);
  return 受注の行(r[0]);
}

/** 注文番号（画面の「注文番号」。ご注文完了の画面・受注一覧に出る番号）の受注ID（1件でなければ投げる） */
export function 注文番号の受注ID(注文番号: string): string {
  const r = query(`select o.id from dtb_order o where o.order_number = $1`, [注文番号]);
  if (r.length !== 1) throw new Error(`注文番号 ${注文番号} の受注が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
}

/** 移行先受注データID がこの受注を指す受注（古い順） */
export function 移行元の受注(受注ID: string): 受注[] {
  return query(
    `select ${受注の列} from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.next_order_id = $1::int order by o.id`, [受注ID],
  ).map(受注の行);
}

export type 明細 = { 商品コード: string; 数: number; 種類: string };

/** 受注の商品の明細（送料・手数料などを除く） */
export function 受注の明細(受注ID: string): 明細[] {
  return query(
    `select i.product_code, i.quantity, t.name as type_name from dtb_order_item i left join mtb_order_item_type t on t.id = i.order_item_type_id
      where i.order_id = $1::int and i.order_item_type_id = 1 order by i.id`, [受注ID],
  ).map((r) => ({ 商品コード: r.product_code ?? "", 数: Number(r.quantity ?? 0), 種類: r.type_name ?? "" }));
}

export type ポイント履歴 = { 番号: string; 増減: number; 備考: string; 種類: string; 受注ID: string; 取引ID: string };

function ポイント履歴の行(r: Record<string, string | null>): ポイント履歴 {
  return { 番号: String(r.id), 増減: Number(r.point_change ?? 0), 備考: r.note ?? "", 種類: r.type_name ?? "", 受注ID: r.order_id ?? "", 取引ID: r.transaction_id ?? "" };
}

const 履歴の列 = `h.id, h.point_change, h.note, t.name as type_name, h.order_id, h.transaction_id
  from dtb_point_history h left join mtb_point_type t on t.id = h.point_type_id`;

/** スマレジの取引ID が入ったポイント履歴（古い順） */
export function 取引のポイント履歴(取引ID: string): ポイント履歴[] {
  return query(`select ${履歴の列} where h.transaction_id::text = $1 order by h.id`, [取引ID])
    .map(ポイント履歴の行);
}

/** 受注のポイント履歴（古い順） */
export function 受注のポイント履歴(受注ID: string): ポイント履歴[] {
  return query(`select ${履歴の列} where h.order_id = $1::int order by h.id`, [受注ID])
    .map(ポイント履歴の行);
}

/** 会員のポイント履歴（古い順） */
export function 会員のポイント履歴(会員ID: string): ポイント履歴[] {
  return query(`select ${履歴の列} where h.customer_id = $1::int order by h.id`, [会員ID])
    .map(ポイント履歴の行);
}

export type 呼出 = { 番号: string; 種類: string; 送り方: string; 宛先: string; 応答: string; 中身: string; 日時: string };

/** アプリがスマレジ試験環境の会員（会員ID）あてに送った呼出（番号が「より後」のもの。古い順） */
export function 会員あての呼出(スマレジ会員ID: string, より後: number): 呼出[] {
  return query(
    `select l.id, l.operation, l.method, l.request_url, l.response_status, l.request_body,
            to_char(l.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as created
       from dtb_smaregi_platform_api_call_log l
      where l.id > $1::bigint and l.request_url ~ $2 order by l.id`, [String(より後), `/pos/customers/${スマレジ会員ID}(/|$|\\?)`],
  ).map((r) => ({
    番号: String(r.id), 種類: r.operation ?? "", 送り方: r.method ?? "", 宛先: (r.request_url ?? "").replace(/^https?:\/\/[^/]+\/[^/]+/, ""),
    応答: r.response_status ?? "", 中身: r.request_body ?? "", 日時: r.created ?? "",
  }));
}

/** アプリのスマレジの呼出の記録の、いまの番号の最大 */
export function 呼出の番号の最大(): number {
  const r = query(`select coalesce(max(id), 0) as m from dtb_smaregi_platform_api_call_log`);
  return Number(r[0]?.m ?? 0);
}

// ---- 書き足し（E2E の行だけ） ----

/** 印つきの会員の選手情報に、スマレジ会員番号を書く（会員とスマレジの会員を結び付ける。管理画面では入力できない） */
export function スマレジ会員番号を書く(メール: string, 会員番号: string): number {
  return writeTestData({
    理由: `会員 ${メール} の選手情報のスマレジ会員番号を ${会員番号} にする（スマレジの会員と結び付ける。管理画面の会員編集では入力できない）`,
    sql: "update dtb_player set smaregi_id = $2, exists_smaregi_flg = true where customer_id = (select id from dtb_customer where email = $1)",
    params: [メール, 会員番号],
    対象の確かめ: "select c.id, c.email from dtb_customer c join dtb_player p on p.customer_id = c.id where c.email = $1",
    確かめのparams: [メール], 印: メール, 最大行数: 1,
  });
}

/**
 * 印つきの会員の選手情報の保有ポイントを書く（085: EC-CUBE とスマレジの保有ポイントが食い違う状態）。
 * スマレジで会員のポイントを変えると、スマレジがポイントの取引（取引区分6・7）を作り、アプリがそれを EC-CUBE の保有ポイントへ反映するので、
 * EC-CUBE とスマレジで保有ポイントが違う状態は画面や API では作れない。
 */
export function 保有ポイントを書く(メール: string, ポイント: number): number {
  return writeTestData({
    理由: `会員 ${メール} の選手情報の保有ポイントを ${ポイント} にする（EC-CUBE とスマレジの保有ポイントの食い違い。スマレジでポイントを変えるとアプリが EC-CUBE へ反映するので画面や API では作れない）`,
    sql: "update dtb_player set point = $2::int where customer_id = (select id from dtb_customer where email = $1)",
    params: [メール, String(ポイント)],
    対象の確かめ: "select c.id, c.email from dtb_customer c join dtb_player p on p.customer_id = c.id where c.email = $1",
    確かめのparams: [メール], 印: メール, 最大行数: 1,
  });
}

/**
 * 受注のスマレジコードを、別の受注（同じ会員・この実行の印つきの商品の受注）と同じ値にする（082: 商品コードに対応する注文が複数）。
 * 新しいアプリはスマレジコードを受注ごとに振るので、同じスマレジコードの受注が2件ある状態は画面で作れない。
 * 書き換えるのは、この実行の印を含む商品コードの明細を持つ受注だけ（対象の確かめ）。
 */
/**
 * 受注の付与ポイント（晴れる屋のポイント発生）を書き足す。店頭支払の受注はアプリが付与ポイントを0にし（PointProcessor）、スムーズ店頭受取の支払は
 * クレジットカード決済・支払いなしだけで E2E はカード決済を通せないので、「付与ポイントのあるスムーズ店頭受取の受注」は画面で作れない。
 * 書き換えるのは、この実行の印を含む商品コードの明細を持つ受注だけ（対象の確かめ）。
 */
export function 付与ポイントを書く(受注ID: string, 付与ポイント: number): number {
  return writeTestData({
    理由: `受注ID ${受注ID} の付与ポイントを ${付与ポイント} にする（付与ポイントのあるスムーズ店頭受取の受注は画面で作れない）`,
    sql: "update dtb_order set gained_points = $2::int where id = $1::int",
    params: [受注ID, String(付与ポイント)],
    対象の確かめ: `select o.id as 受注ID, i.product_code as 商品コード from dtb_order o join dtb_order_item i on i.order_id = o.id
                    where o.id = $1::int and i.product_code like $2`,
    確かめのparams: [受注ID, `%${RUN_MARK}%`], 印: RUN_MARK, 最大行数: 1,
  });
}

export function スマレジコードを書く(受注ID: string, スマレジコード: string): number {
  return writeTestData({
    理由: `受注ID ${受注ID} のスマレジコードを ${スマレジコード} にする（同じスマレジコードの受注が複数ある状態を作る。新しいアプリは受注ごとに振るので画面で作れない）`,
    sql: "update dtb_order set smaregi_code = $2 where id = $1::int",
    params: [受注ID, スマレジコード],
    対象の確かめ: `select o.id as 受注ID, i.product_code as 商品コード from dtb_order o join dtb_order_item i on i.order_id = o.id
                    where o.id = $1::int and i.product_code like $2`,
    確かめのparams: [受注ID, `%${RUN_MARK}%`], 印: RUN_MARK, 最大行数: 1,
  });
}
