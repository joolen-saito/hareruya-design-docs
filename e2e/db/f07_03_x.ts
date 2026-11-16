/**
 * F07-03 大会詳細の、画面で作れない前提を DB で整える書き込みと、表示の前後で比べる照会（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 物理名は SQL の中だけ。書くのは E2E が画面で作った大会（実行の印つきのイベント名）とその日程の行だけ。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

const 日程の持ち主 = (イベント名: string) => ({
  sql: "select d.id from dtb_event_detail d join dtb_event e on e.id = d.event_id where e.name_jp = $1", params: [イベント名],
});
const 大会の持ち主 = (イベント名: string) => ({ sql: "select e.id from dtb_event e where e.name_jp = $1", params: [イベント名] });

/** 日程の受付開始・受付終了を書く（null は未設定）。日時は「2026-10-01 00:00:00+09」の形 */
export function 日程の受付期間を書く(what: string, 日程ID: string, イベント名: string, 受付: { 開始: string | null; 終了: string | null }): void {
  updateOwnRows(what, { table: "dtb_event_detail", key: "id", ids: [日程ID], set: { entry_start_date: 受付.開始, entry_end_date: 受付.終了 }, owner: 日程の持ち主(イベント名) });
}

/** 大会と日程の作成日時・更新日時を書く */
export function 大会と日程の作成更新日時を書く(what: string, イベントID: string, 日程ID: string, イベント名: string, 作成: string, 更新: string): void {
  updateOwnRows(what, { table: "dtb_event", key: "id", ids: [イベントID], set: { create_date: 作成, update_date: 更新 }, owner: 大会の持ち主(イベント名) });
  updateOwnRows(what, { table: "dtb_event_detail", key: "id", ids: [日程ID], set: { create_date: 作成, update_date: 更新 }, owner: 日程の持ち主(イベント名) });
}

/** 日程（イベント詳細）に関係する大会・日程・申込・デッキの件数・状態・更新日時（表示の前後で比べる） */
export function 大会詳細の記録(日程ID: string): Record<string, string> {
  const r = query(
    `select
       (select count(*)::text from dtb_event e join dtb_event_detail d on d.event_id = e.id where d.id = $1::int) as events,
       (select string_agg(e.disp_id::text || '/' || coalesce(e.deleted_at::text, '') || '/' || e.update_date::text, ',') from dtb_event e join dtb_event_detail d on d.event_id = e.id where d.id = $1::int) as event_state,
       (select count(*)::text from dtb_event_detail d where d.id = $1::int) as details,
       (select string_agg(d.disp_id::text || '/' || coalesce(d.deleted_at::text, '') || '/' || d.update_date::text, ',') from dtb_event_detail d where d.id = $1::int) as detail_state,
       (select count(*)::text from dtb_event_entry x where x.event_detail_id = $1::int) as entries,
       (select coalesce(string_agg(x.entry_status_id::text || '/' || x.update_date::text, ',' order by x.id), '') from dtb_event_entry x where x.event_detail_id = $1::int) as entry_state,
       (select count(*)::text from dtb_deck k where k.event_detail_id = $1::int) as decks,
       (select coalesce(string_agg(k.disp_id::text || '/' || k.update_date::text, ',' order by k.id), '') from dtb_deck k where k.event_detail_id = $1::int) as deck_state`,
    [日程ID]);
  const x = r[0] ?? {};
  return {
    大会の件数: String(x.events ?? ""), "大会の公開・削除・更新日時": String(x.event_state ?? ""),
    日程の件数: String(x.details ?? ""), "日程の公開・削除・更新日時": String(x.detail_state ?? ""),
    申込の件数: String(x.entries ?? ""), "申込の状態・更新日時": String(x.entry_state ?? ""),
    デッキの件数: String(x.decks ?? ""), "デッキの公開・更新日時": String(x.deck_state ?? ""),
  };
}
