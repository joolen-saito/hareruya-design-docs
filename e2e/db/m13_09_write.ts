/**
 * M13-09 CSVダウンロードのシードの、画面で作れない値（席順）を DB で整える書き込み（db/write_adapter.ts の writeTestData を通す）。
 * 書く先は、実行の印つきのイベント名のイベントの申込の申込選手だけ。物理名はこのファイルの SQL の中にだけ書く。
 * 支払番号は db/m13_06_prep.ts、DCIナンバーは db/m13_08_write.ts の部品を使う。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

/** 申込の申込選手（有効なもの）のプレイヤーID（古い順の先頭）。無ければ null */
export function 申込選手のプレイヤーID(申込ID: string): string | null {
  if (!/^\d+$/.test(申込ID)) throw new Error(`申込IDが数字でない（${申込ID}）`);
  return query("select player_id as pid from dtb_entry_player where event_entry_id = $1::int and deleted_at is null order by id limit 1", [申込ID])[0]?.pid ?? null;
}

/** 印つきの申込の申込選手（1人）の席順を設定する（画面には席順を入れる欄が無い） */
export function 申込選手の席順を設定する(申込ID: string, 席順: number, 印: string): void {
  if (!/^\d+$/.test(申込ID)) throw new Error(`申込IDが数字でない（${申込ID}）`);
  const n = writeTestData({
    理由: `実行の印つきの申込 ${申込ID} の申込選手の席順を ${席順} にする（画面には設定する操作が無い）`,
    sql: "update dtb_entry_player set seat_order = $2::int where event_entry_id = $1::int",
    params: [申込ID, 席順],
    対象の確かめ: "select ep.id as 申込選手ID, ev.name_jp as 印つきの名前 from dtb_entry_player ep join dtb_event_entry ee on ee.id = ep.event_entry_id join dtb_event_detail d on d.id = ee.event_detail_id join dtb_event ev on ev.id = d.event_id where ee.id = $1::int",
    確かめのparams: [申込ID],
    印,
    最大行数: 1,
  });
  if (n !== 1) throw new Error(`申込 ${申込ID} の申込選手の書き込みが ${n} 行（1行のはず）`);
}
