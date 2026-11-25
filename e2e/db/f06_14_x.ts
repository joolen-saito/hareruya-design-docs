/** F06-14 マイイベント・デッキ登録の、画面で作れない申込状態のマスタの行（DB で足す）。足すのは実行の印つきの行だけ。物理名は SQL の中だけ。 */
import { query } from "../lib/db";
import { insertMarkedRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/**
 * 申込状態のマスタに、複製元の行を写して日本語名・英語名だけ違う行を足し（英語名に実行の印）、E2E が作った大会（実行の印つきのイベント名）の申込をその状態にする。
 * 足した申込状態の番号を返す。
 */
export function 申込状態を足して申込に付ける(what: string, v: { 複製元の名称: string; 日本語名: string; 英語名: string; 申込ID: string; イベント名: string }): string {
  if (!v.英語名.includes(RUN_MARK)) throw new Error(`${what}: 英語名に実行の印が無い`);
  const src = query("select row_to_json(s)::text as j from mtb_entry_status s where s.name = $1", [v.複製元の名称]).map((r) => JSON.parse(String(r.j)) as Record<string, string | number | boolean | null>);
  if (src.length !== 1) throw new Error(`${what}: 申込状態「${v.複製元の名称}」が ${src.length} 件（1件のはず）`);
  const 次 = String(Number(query("select coalesce(max(id), 0) + 1 as n from mtb_entry_status")[0]?.n ?? 1));
  const 行 = { ...src[0], id: 次, name: v.日本語名, name_en: v.英語名 };
  insertMarkedRows(`${what}: 申込状態を足す`, { table: "mtb_entry_status", key: "id", markColumn: "name_en", rows: [行] });
  updateOwnRows(`${what}: 申込 ${v.申込ID} の申込状態`, {
    table: "dtb_event_entry", key: "id", ids: [v.申込ID], set: { entry_status_id: 次 },
    owner: { sql: "select e.id from dtb_event_entry e join dtb_event_detail d on d.id = e.event_detail_id join dtb_event ev on ev.id = d.event_id where ev.name_jp = $1", params: [v.イベント名] },
  });
  return 次;
}
