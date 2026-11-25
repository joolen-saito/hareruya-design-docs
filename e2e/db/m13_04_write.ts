/**
 * M13-04 繰返日程追加のシードが、画面で作った実行の印つきのイベントの店舗を付け替える DB 書き込み（db/write_adapter.ts の writeTestData を通す。2026-11-16 足した）
 * と、日程の件数の照会（参照だけ）。書く相手: イベント名(日)に実行の印を含むイベントだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

/** イベントの店舗を付け替える（null で店舗情報なし）。店舗の欄は登録画面で必須・編集できない店舗は選べないため */
export function イベントの店舗を設定する(イベントID: string, 店舗ID: string | null): void {
  writeTestData({
    理由: 店舗ID === null ? "イベントを店舗情報なしにする（登録画面の店舗の欄は必須）" : `イベントの店舗を ${店舗ID} にする（試験管理者が編集できない店舗のイベントを作るため）`,
    sql: 店舗ID === null ? "update dtb_event set base_info_id = null where id = $1::int" : "update dtb_event set base_info_id = $2::int where id = $1::int",
    params: 店舗ID === null ? [イベントID] : [イベントID, 店舗ID],
    対象の確かめ: "select e.id as イベントID, e.name_jp as イベント名 from dtb_event e where e.id = $1::int",
    確かめのparams: [イベントID], 印: RUN_MARK, 最大行数: 1,
  });
}

/** イベントの日程の件数（削除済みを除く） */
export function イベントの日程の件数(イベントID: string): number {
  return Number(query("select count(*) as n from dtb_event_detail where event_id = $1::int and deleted_at is null", [イベントID])[0].n);
}

/**
 * 2つのイベント（A・B）の日程の件数を別々に確かめるときの照会。確かめの帯の「DB で確認」の照会の名前と条件が、項目ごとに
 * 自分のイベントの照会になるよう、別の名前で呼ぶ（同じ名前だと、あとから呼んだ側のイベントIDが両方の帯に出る）
 */
export function イベントAの日程の件数(イベントID: string): number { return イベントの日程の件数(イベントID); }
export function イベントBの日程の件数(イベントID: string): number { return イベントの日程の件数(イベントID); }
