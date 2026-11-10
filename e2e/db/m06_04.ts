/** M06-04 買取ステータス変更のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 日時は「1970年からの秒」（null は未設定） */
export type 店頭買取の状態 = {
  ステータス: string; 買取成立日: number | null; 買取キャンセル日: number | null; 入庫日時: number | null; 更新日時: number | null;
  担当者: string | null; 買取成立日の日付: string | null;
};

const sec = (v: string | null) => (v === null ? null : Number(v));

/** 店頭買取受注（店頭買取受注ID）のステータス・ステータスに紐づく日時・更新日時・担当者 */
export function 店頭買取の状態(受注ID: string): 店頭買取の状態 {
  const rows = query(
    `select s.name as status, extract(epoch from o.complete_date)::text as complete, extract(epoch from o.cancel_date)::text as cancel,
            extract(epoch from o.restocked_date)::text as restocked, extract(epoch from o.update_date)::text as updated, m.name as member,
            to_char(o.complete_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as complete_day
       from dtb_otc_buy_order o left join mtb_otc_buy_order_status s on s.id = o.otc_buy_order_status_id
       left join dtb_member m on m.id = o.member_id
      where o.id = $1`, [受注ID]);
  if (rows.length !== 1) throw new Error(`店頭買取受注ID ${受注ID} の買取が ${rows.length} 件`);
  const r = rows[0];
  return {
    ステータス: r.status ?? "", 買取成立日: sec(r.complete), 買取キャンセル日: sec(r.cancel), 入庫日時: sec(r.restocked), 更新日時: sec(r.updated),
    担当者: r.member, 買取成立日の日付: r.complete_day,
  };
}

export type ステータス変更履歴 = { ステータス: string; 変更者: string | null; 変更日時: number };

/** 店頭買取受注のステータス変更履歴（変更日時の古い順） */
export function ステータス変更履歴(受注ID: string): ステータス変更履歴[] {
  return query(
    `select s.name as status, m.name as member, extract(epoch from h.create_date)::text as created
       from dtb_otc_buy_order_status_history h left join mtb_otc_buy_order_status s on s.id = h.otc_buy_order_status_id
       left join dtb_member m on m.id = h.member_id
      where h.otc_buy_order_id = $1 order by h.create_date, h.id`, [受注ID]).map((r) => ({
    ステータス: r.status ?? "", 変更者: r.member, 変更日時: Number(r.created),
  }));
}
