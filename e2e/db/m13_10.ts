/** M13-10 イベント申込詳細・編集のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 申込の申込状況の名前（申込が無ければ null） */
export function 申込の申込状況(申込ID: string): string | null {
  return query(
    `select s.name as status from dtb_event_entry e join mtb_entry_status s on s.id = e.entry_status_id where e.id = $1::int`, [申込ID],
  )[0]?.status ?? null;
}

/** 申込に付く、有効な参加者のプレイヤーID（古い順） */
export function 申込の参加者のプレイヤーID(申込ID: string): string[] {
  return query(
    `select player_id as pid from dtb_entry_player where event_entry_id = $1::int and deleted_at is null order by id`, [申込ID],
  ).map((r) => r.pid ?? "");
}

/** 申込に付く申込履歴のID（古い順） */
export function 申込の申込履歴ID(申込ID: string): string[] {
  return query(`select id from dtb_entry_history where event_entry_id = $1::int order by id`, [申込ID]).map((r) => r.id ?? "");
}
