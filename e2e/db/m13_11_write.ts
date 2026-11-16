/**
 * M13-11 イベント申込登録のシードが、画面で作った実行の印つきのイベントの日程を整える DB 書き込み（db/write_adapter.ts の writeTestData を通す。2026-11-16 足した）。
 * 書く相手: イベント名(日)に実行の印を含むイベントの日程だけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

/** 日程の開始日時を秒まで設定する（画面の入力欄は分までしか入らないため）。値は日本時間の "YYYY-MM-DD HH:MM:SS" */
export function 日程の開始日時を設定する(日程ID: string, 日時: string): void {
  writeTestData({
    理由: `日程の開始日時を ${日時} にする（画面の入力欄は秒を指定できないため）`,
    sql: "update dtb_event_detail set start_date = $2::timestamptz where id = $1::int",
    params: [日程ID, `${日時}+09:00`],
    対象の確かめ: "select ed.id as 日程ID, e.name_jp as イベント名 from dtb_event_detail ed join dtb_event e on e.id = ed.event_id where ed.id = $1::int",
    確かめのparams: [日程ID], 印: RUN_MARK, 最大行数: 1,
  });
}
