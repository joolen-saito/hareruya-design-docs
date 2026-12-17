/** F09-03 メタゲーム一覧のDB確認と、E2E が作ったデッキの行だけの書き換え（依頼者決定 2026-11-10）。物理名はこのファイルの SQL の中だけに書く。 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

/** フォーマットのデッキの、デッキの番号と更新日時（番号の順） */
export function フォーマットのデッキの更新日時(フォーマットの番号: string): { デッキ: string; 更新日時: string }[] {
  return query(
    "select d.id as i, to_char(d.update_date, 'YYYY-MM-DD HH24:MI:SS.US TZ') as u from dtb_deck d where d.format_id = $1 order by d.id",
    [フォーマットの番号],
  ).map((r) => ({ デッキ: r.i ?? "", 更新日時: r.u ?? "" }));
}

/** E2E が作ったデッキ（実行の印つきのイベント名(日)のデッキ）のアーキタイプを未設定にする。書き換えた件数を返す */
export function 印つきのイベントのデッキのアーキタイプを外す(what: string, イベント名: string): number {
  const ids = query("select d.id::text as id from dtb_deck d where d.event_name_jp = $1", [イベント名]).map((r) => String(r.id));
  if (ids.length === 0) throw new Error(`${what}: イベント名「${イベント名}」のデッキが無い`);
  updateOwnRows(what, { table: "dtb_deck", key: "id", ids, set: { archetype_id: null }, owner: { sql: "select d.id from dtb_deck d where d.event_name_jp = $1", params: [イベント名] } });
  return ids.length;
}
