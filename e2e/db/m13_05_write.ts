/**
 * M13-05 複製新規 のシードが、画面で作った「実行の印つき」のイベントに足す DB 書き込み。
 * 依頼者の承認（2026-11-10「印つきデータは何でも」）の範囲で、db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口を通す） だけを通して書く。
 * 対象は、イベント名に実行の印を含むイベントだけ。マスタ（支払方法など）は読むだけで書き換えない。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

/** 支払方法のマスタから、名前で支払方法の番号を引く（共有のマスタを読むだけ） */
export function 支払方法の番号(名前: string): string | null {
  return query(`select id from dtb_payment where payment_method = $1 order by id limit 1`, [名前])[0]?.id ?? null;
}

/** 印つきのイベントに、旧来の支払方法（画面の選択肢に無いもの）を紐づける（画面の支払方法の欄は、クレジットカード決済しか出さない） */
export function 支払方法を紐づける(イベントID: string, 支払方法名: string, 理由: string): void {
  const 番号 = 支払方法の番号(支払方法名);
  if (!番号) throw new Error(`支払方法「${支払方法名}」が支払方法のマスタに無い（共有のマスタは書き足さない）`);
  writeTestData({
    理由,
    sql: `insert into dtb_event_payment (event_id, payment_id) select e.id, $2::int from dtb_event e where e.id = $1::int`,
    params: [イベントID, 番号],
    対象の確かめ: `select e.id as イベントID, e.name_jp as イベント名 from dtb_event e where e.id = $1::int`,
    確かめのparams: [イベントID],
    印: RUN_MARK, 最大行数: 1,
  });
}

/** 会員の選手ID（会員の登録と同時に1件作られる。読むだけ） */
export function 会員の選手ID(会員ID: string): string {
  const r = query(`select id from dtb_player where customer_id = $1::int order by id limit 1`, [会員ID])[0];
  if (!r) throw new Error(`会員 ${会員ID} の選手が無い`);
  return String(r.id);
}

/** 申込の状況（マスタ）の先頭の番号。読むだけ */
function 申込状況の先頭(): string {
  const r = query(`select id from mtb_entry_status order by id limit 1`)[0];
  if (!r) throw new Error("申込状況のマスタが空");
  return String(r.id);
}

/** 印つきのイベントの日程に、申込を1件足し、その申込に選手を1人付ける。申込IDを返す（申込者は印つきの会員） */
export function 申込と選手を足す(日程ID: string, 会員ID: string, 理由: string): string {
  const 状況 = 申込状況の先頭();
  const 選手ID = 会員の選手ID(会員ID);
  writeTestData({
    理由: `${理由}（申込）`,
    sql: `insert into dtb_event_entry (event_detail_id, entry_status_id, price, payment_no, paying_customer_id, create_date, update_date)
          select d.id, $2::int, 1000, $3::text, $4::int, now(), now() from dtb_event_detail d where d.id = $1::int`,
    params: [日程ID, 状況, `M1305-${RUN_MARK}`, 会員ID],
    対象の確かめ: `select d.id as 日程ID, e.name_jp as イベント名 from dtb_event_detail d join dtb_event e on e.id = d.event_id where d.id = $1::int`,
    確かめのparams: [日程ID],
    印: RUN_MARK, 最大行数: 1,
  });
  const 申込ID = query(`select max(id) as id from dtb_event_entry where event_detail_id = $1::int and payment_no = $2`, [日程ID, `M1305-${RUN_MARK}`])[0]?.id;
  if (!申込ID) throw new Error(`${理由}: 足した申込が見つからない`);
  writeTestData({
    理由: `${理由}（申込の選手）`,
    sql: `insert into dtb_entry_player (event_entry_id, player_id, confirm_flg, seat_order)
          select en.id, $2::int, true, 1 from dtb_event_entry en where en.id = $1::int`,
    params: [申込ID, 選手ID],
    対象の確かめ: `select en.id as 申込ID, e.name_jp as イベント名 from dtb_event_entry en join dtb_event_detail d on d.id = en.event_detail_id join dtb_event e on e.id = d.event_id where en.id = $1::int`,
    確かめのparams: [申込ID],
    印: RUN_MARK, 最大行数: 1,
  });
  return String(申込ID);
}

/** イベントに紐づく日程・申込・申込の選手・デッキ登録の件数（読むだけ） */
export function イベントの関連の件数(イベントID: string): { 日程: number; 申込: number; 申込の選手: number; デッキ登録: number } {
  const n = (sql: string) => Number(query(sql, [イベントID])[0]?.n ?? 0);
  return {
    日程: n(`select count(*) as n from dtb_event_detail where event_id = $1::int`),
    申込: n(`select count(*) as n from dtb_event_entry en join dtb_event_detail d on d.id = en.event_detail_id where d.event_id = $1::int`),
    申込の選手: n(`select count(*) as n from dtb_entry_player p join dtb_event_entry en on en.id = p.event_entry_id join dtb_event_detail d on d.id = en.event_detail_id where d.event_id = $1::int`),
    デッキ登録: n(`select count(*) as n from dtb_deck k join dtb_event_detail d on d.id = k.event_detail_id where d.event_id = $1::int`),
  };
}
