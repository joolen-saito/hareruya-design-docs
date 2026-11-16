/**
 * F06-22 お問い合わせ（-c）の、画面で作れない前提を DB で整える書き込みと照会（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 物理名は SQL の中だけ。書くのは E2E が画面で作った大会（実行の印つきのイベント名）の日程の行だけ。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

const 日程の持ち主 = (イベント名: string) => ({
  sql: "select d.id from dtb_event_detail d join dtb_event e on e.id = d.event_id where e.name_jp = $1", params: [イベント名],
});

/** 日程の事前予約期間（オンライン受付）の終了日時を書く。日時は「2099-12-31 23:59:00+09」の形 */
export function 事前予約期間の終了を書く(what: string, 日程ID: string, イベント名: string, 終了: string): void {
  updateOwnRows(what, { table: "dtb_event_detail", key: "id", ids: [日程ID], set: { online_entry_end_date: 終了 }, owner: 日程の持ち主(イベント名) });
}

/** 日程の事前予約期間の終了日時（日本時間「YYYY-MM-DD HH:MI」） */
export function 事前予約期間の終了(日程ID: string): string {
  const r = query(`select to_char(online_entry_end_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') as t from dtb_event_detail where id = $1::int`, [日程ID]);
  return String(r[0]?.t ?? "");
}

/** 会員（メールアドレス）の選手のID（1件のはず） */
export function 会員の選手ID(メール: string): string {
  const r = query(`select p.id::text as id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1 order by p.id`, [メール]);
  if (r.length !== 1) throw new Error(`会員 ${メール} の選手が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
}
