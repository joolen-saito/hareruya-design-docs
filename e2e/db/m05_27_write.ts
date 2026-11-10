/**
 * M05-27 店頭注文番号札の、DB の書き込み（シードの準備。実行の印つきの店舗の番号札だけ）。
 * 依頼者の承認（2026-11-10「印つきデータは何でも」）の範囲で、lib/db_write.ts の writeTestData だけを通して書く。
 *
 * 画面の登録は番号札を半角英字だけに限る（シード表の「ALPHA-001」「TAG-M0527-027-A1」のようなハイフン・数字つきの値は画面で指定できない）ので、
 * 画面で英字だけの値で登録した番号札の値を、シード表の値に書き換える。
 * 書き換えるのは、この実行の印を含む店名の店舗の番号札だけ（対象の確かめの SELECT が返す行に店名が入り、印を含まなければ止まる）。
 * 物理名（テーブル・カラム）はこのファイルの SQL の中にだけ書く。
 */
import { writeTestData } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 番号札（番号札ID）の値を書き換える（この実行の印つきの店舗の番号札だけ） */
export function 番号札の値を書き換える(番号札ID: string, 値: string): void {
  writeTestData({
    理由: "番号札をシード表の値（ハイフン・数字を含む）にする（画面の登録は半角英字しか受け付けないため画面で指定できない）",
    sql: `update dtb_waiting_tag set waiting_tag = $1 where id = $2::int`,
    params: [値, 番号札ID],
    対象の確かめ: `select t.id as 番号札ID, b.shop_name as 店名 from dtb_waiting_tag t join dtb_base_info b on b.id = t.base_info_id where t.id = $1::int and b.shop_name like $2`,
    確かめのparams: [番号札ID, `%${RUN_MARK}%`],
    印: RUN_MARK,
    最大行数: 1,
  });
}
