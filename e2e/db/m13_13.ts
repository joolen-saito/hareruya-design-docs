/** M13-13 イベント一括登録のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/**
 * イベントとイベント日程の総数。削除の印が付いた行も数える（取込で行が足されたかを、前後の数の差で見るため。
 * 画面の削除は削除の印を付けるだけなので、ほかの操作で数が減ることはない）。
 */
export function イベントと日程の総数(): { イベント: number; 日程: number } {
  const r = query(`select (select count(*) from dtb_event) as events, (select count(*) from dtb_event_detail) as details`)[0];
  return { イベント: Number(r.events), 日程: Number(r.details) };
}
