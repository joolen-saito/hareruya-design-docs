/**
 * M05-18 出荷指示リスト生成の DB の読み書き（2026-12-02）。物理名はこのファイルの SQL の中にだけ書く。
 * 書くのは、この実行で E2E の試験会員（実行の印つきのメールアドレス）がフロントで注文した受注の列だけ（依頼者決定 2026-11-10。lib/db_write.ts）。
 */
import { count, query } from "../lib/db";
import { Owner, updateOwnRows } from "../lib/db_write";

const 受注の持ち主 = (受注IDs: string[], メール: string): Owner => ({
  sql: `select o.id from dtb_order o join dtb_customer c on c.id = o.customer_id where o.id = any($1::int[]) and c.email = $2`,
  params: [`{${受注IDs.join(",")}}`, メール],
});

/** 発送日（受注の発送日）を指定の日時（日本時間）にする。画面では入れない */
export function 発送日を書く(what: string, 受注IDs: string[], メール: string, 日時: string): void {
  updateOwnRows(what, { table: "dtb_order", key: "id", ids: 受注IDs, set: { shipping_date: `${日時}+09:00` }, owner: 受注の持ち主(受注IDs, メール) });
}

/** 受注を含む出荷指示リストの番号・区分（注文タイプの名前）・担当者の番号（新しい順） */
export function 受注の出荷指示リスト(受注ID: string): { id: string; 区分: string; 担当者: string }[] {
  return query(`select s.id::text as id, t.name as k, s.member_id::text as m from dtb_order_shipping_standby x join dtb_shipping_standby s on s.id = x.standby_id
      left join mtb_order_type t on t.id = s.order_type_id where x.order_id = $1::int order by s.id desc`, [受注ID]).map((r) => ({ id: String(r.id), 区分: String(r.k), 担当者: String(r.m) }));
}

/** 受注の対応状況の名前と、出荷指示日（新しいアプリの列。ISO の文字列。無ければ null） */
export function 受注の対応状況と出荷指示日(受注ID: string): { 対応状況: string; 出荷指示日: string | null } {
  const r = query(`select s.name as a, to_char(o.commit_date, 'YYYY-MM-DD"T"HH24:MI:SS.MSOF') as b from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.id = $1::int`, [受注ID])[0];
  return { 対応状況: String(r?.a ?? ""), 出荷指示日: r?.b ? String(r.b).replace(/([+-]\d\d)$/, "$1:00") : null };
}

/** 注文番号（数字の文字列）の受注の数（削除済みを含む） */
export function 注文番号の受注の数(注文番号: string): number {
  return count(`select 1 from dtb_order where order_number ~ '^[0-9]{1,15}$' and order_number::bigint = $1::bigint`, [注文番号]);
}

/** 注文タイプのマスタ（番号・名前） */
export function 注文タイプ(): { id: string; 名前: string }[] {
  return query(`select id::text as id, name from mtb_order_type order by id`).map((r) => ({ id: String(r.id), 名前: String(r.name) }));
}

/** 管理者のログインIDから管理者の番号 */
export function 管理者の番号(ログインID: string): string {
  const r = query(`select id::text as id from dtb_member where login_id = $1`, [ログインID]);
  if (r.length !== 1) throw new Error(`ログインID ${ログインID} の管理者が ${r.length} 件`);
  return String(r[0].id);
}

/**
 * 注文番号が from〜to にある、指定の受注以外の受注のうち、出荷指示リストの生成が集める条件に当たるものの数（読むだけ）。
 * 新しいアプリの条件（OrderRepository::getOrdersForStandby）: 対応状況が購入処理中・キャンセル以外・出荷指示日（commit_date）が無い・
 * 配送先の配送方法が「出荷指示リストから除外」でない。削除済みの受注も数える（数え過ぎて止まる側に倒す）。
 */
export function 範囲内のほかの対象の受注の件数(from: string, to: string, 自分の受注ID: string[]): number {
  return count(
    `select distinct o.id from dtb_order o
       join mtb_order_status st on st.id = o.order_status_id
       join dtb_shipping s on s.order_id = o.id
       join dtb_delivery d on d.id = s.delivery_id
      where o.order_number ~ '^[0-9]{1,15}$'
        and (case when o.order_number ~ '^[0-9]{1,15}$' then o.order_number::bigint end) between $1::bigint and $2::bigint
        and not (o.id = any(string_to_array($3, ',')::int[]))
        and st.name not in ('購入処理中', 'キャンセル')
        and o.commit_date is null
        and coalesce(d.is_shipping_standby_list_exclusion, false) = false`, [from, to, 自分の受注ID.join(",") || "0"]);
}
