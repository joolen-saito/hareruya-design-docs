/**
 * B13-01 決済処理中チェックバッチのシード・確かめの DB（物理名はこのファイルの SQL の中にだけ書く）。
 * 書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口）を通し、書く先は実行の印つきのイベント名のイベントの申込だけ
 * （依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。支払番号と作成日時は画面で決められない。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 対象の確かめ = "select ev.name_jp as 印つきの名前 from dtb_event_entry ee join dtb_event_detail d on d.id = ee.event_detail_id join dtb_event ev on ev.id = d.event_id where ee.id = $1::int";

function 数字(申込ID: string): void {
  if (!/^\d+$/.test(申込ID)) throw new Error(`申込IDが数字でない（${申込ID}）`);
}

/** 印つきの申込の支払番号を書く（null なら未登録＝空にする） */
export function B1301の支払番号を書く(申込ID: string, 支払番号: string | null, 印: string): void {
  数字(申込ID);
  const n = 支払番号 === null
    ? writeTestData({ 理由: `実行の印つきの申込 ${申込ID} の支払番号を未登録にする`, sql: "update dtb_event_entry set payment_no = null where id = $1::int", params: [申込ID], 対象の確かめ, 確かめのparams: [申込ID], 印, 最大行数: 1 })
    : writeTestData({ 理由: `実行の印つきの申込 ${申込ID} の支払番号を ${支払番号} にする（画面には設定する操作が無い）`, sql: "update dtb_event_entry set payment_no = $1 where id = $2::int", params: [支払番号, 申込ID], 対象の確かめ, 確かめのparams: [申込ID], 印, 最大行数: 1 });
  if (n !== 1) throw new Error(`申込 ${申込ID} の支払番号の書き込みが ${n} 行（1行のはず）`);
}

/** 印つきの申込の作成日時を、DB の今の時刻の「分」前にする（画面には設定する操作が無い） */
export function B1301の作成日時を前にする(申込ID: string, 分: number, 印: string): void {
  数字(申込ID);
  if (!(Number.isInteger(分) && 分 > 0 && 分 < 24 * 60)) throw new Error(`分（${分}）が範囲外`);
  const n = writeTestData({
    理由: `実行の印つきの申込 ${申込ID} の作成日時を ${分} 分前にする（画面には設定する操作が無い）`,
    sql: "update dtb_event_entry set create_date = now() - make_interval(mins => $1::int) where id = $2::int",
    params: [分, 申込ID], 対象の確かめ, 確かめのparams: [申込ID], 印, 最大行数: 1,
  });
  if (n !== 1) throw new Error(`申込 ${申込ID} の作成日時の書き込みが ${n} 行（1行のはず）`);
}

/**
 * 印つきの申込の「申込済み」の履歴を「決済中」の履歴に書き換える（画面には操作が無い）。
 * 管理画面で登録した申込は登録の時点で申込済みの履歴が付き、決済処理中チェックは申込済みの履歴がある申込を照会の前に外す
 * （ee PaymentStatusCheckAction の「イベント申込履歴の重複チェック」）。フロントのクレジット決済の申込（決済中のまま申込済みに一度もなっていない申込）と同じにする。
 */
export function B1301の申込済みの履歴を外す(申込ID: string, 印: string): number {
  数字(申込ID);
  return writeTestData({
    理由: `実行の印つきの申込 ${申込ID} の申込済みの履歴を決済中の履歴にする（決済処理中チェックが申込済みの履歴のある申込を照会の前に外すため。画面には操作が無い）`,
    sql: "update dtb_entry_history set entry_status_id = 1 where event_entry_id = $1::int and entry_status_id = 4",
    params: [申込ID], 対象の確かめ, 確かめのparams: [申込ID], 印, 最大行数: 3,
  });
}

/** 申込の履歴の申込状況（読むだけ。古い順・名前） */
export function B1301の申込の履歴(申込ID: string): string[] {
  数字(申込ID);
  return query(`select s.name from dtb_entry_history h join mtb_entry_status s on s.id = h.entry_status_id where h.event_entry_id = $1::int order by h.id`, [申込ID])
    .map((r) => String(r.name));
}

export type B1301の申込 = { 申込ID: string; 申込状況: string; 支払番号: string | null; 作成日時: string; 作成からの分: number; 削除: string | null; イベント名: string };

/** 申込の行（読むだけ。日時は日本時間） */
export function B1301の申込(申込ID: string): B1301の申込 {
  数字(申込ID);
  const r = query(
    `select ee.id::text as id, st.name as st, ee.payment_no as pno, to_char(ee.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as cd,
            round(extract(epoch from (now() - ee.create_date)) / 60.0, 1)::text as mins, to_char(ee.deleted_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as del, ev.name_jp as ev
       from dtb_event_entry ee join mtb_entry_status st on st.id = ee.entry_status_id
       join dtb_event_detail d on d.id = ee.event_detail_id join dtb_event ev on ev.id = d.event_id where ee.id = $1::int`, [申込ID])[0];
  if (!r) throw new Error(`申込 ${申込ID} が DB に無い`);
  return { 申込ID: String(r.id), 申込状況: String(r.st), 支払番号: r.pno, 作成日時: String(r.cd), 作成からの分: Number(r.mins), 削除: r.del, イベント名: String(r.ev) };
}

/** 日本時間の「YYYY-MM-DD HH:MM:SS」での DB の今の時刻と、そのミリ秒 */
export function B1301のDBの今(): { 文: string; ms: number } {
  // 列の名前を「t」にしない（lib/db.ts は結果を「select row_to_json(t) from (…) t」で包む）
  const r = query(`select to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as jst, (extract(epoch from now()) * 1000)::bigint::text as epoch_ms`)[0];
  return { 文: String(r.jst), ms: Number(r.epoch_ms) };
}

/**
 * 決済処理中チェックの照会の対象（読むだけ。ほかの方の申込を含む）: 申込状況が決済中・作成から30分を過ぎた・支払番号がある・削除されていない申込の数と、
 * 支払番号の数（ec-cube-enterprise DtbEventEntryRepository::getBeforeMinutesEntry と同じ条件）。申込済みの履歴がある申込は除く
 * （PaymentStatusCheckAction が照会の前に外し、アプリのログの「対象」に数えない）。番号はほかの方のものを含むので数だけ返す
 */
export function B1301の照会の対象(): { 申込の数: number; 支払番号の数: number } {
  const r = query(
    `select count(*)::text as n, count(distinct ee.payment_no)::text as p from dtb_event_entry ee
      where ee.entry_status_id = 1 and ee.create_date <= now() - interval '30 minutes' and ee.payment_no is not null and ee.deleted_at is null
        and not exists (select 1 from dtb_entry_history h where h.event_entry_id = ee.id and h.entry_status_id = 4)`)[0];
  return { 申込の数: Number(r.n), 支払番号の数: Number(r.p) };
}
