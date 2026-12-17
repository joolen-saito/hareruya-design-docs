/**
 * A06-02 の 003・004（全項目の確認）のための DB（-e。2026-12-01）。
 * 画面の申込は、本人確認・適格請求書発行事業者口座・査定担当者・フリーコメント・氏名などの記載値を指定できないため、
 * E2E の店頭買取の行（申込者の姓に実行の印がある行）の列だけ DB で書く（db/write_adapter.ts → lib/db_write.ts。ほかの方の行・マスタは書かない）。
 * 査定申込日は書き換えない（査定番号は「その日・その店舗の件数＋1」で振られるので、書き換えると次の申込みが同じ番号になる。2026-12-01 に実際に重なった）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { insertMarkedRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

export type 記載値 = {
  フリーコメント: string; 査定担当者のログインID: string; 本人確認ID: number; 口座ID: number;
  返却サプライ: string; 名: string; 生年月日: string; 電話番号: string; 郵便番号: string; 職業名: string;
};

/** 本人確認の区分（マスタ）の先頭の有効な番号。記載の 6201 はマスタに無いので読み替える */
export function 本人確認の番号(): { id: number; 名前: string } {
  const r = query(`select id, name from mtb_identification where visible = true order by id limit 1`)[0];
  if (!r) throw new Error("本人確認の区分（マスタ）が空");
  return { id: Number(r.id), 名前: String(r.name) };
}

/**
 * 適格請求書発行事業者の口座を E2E の行として1行足す（口座は店頭買取1件につき1つだけ持てる作りで、既にある口座はほかの買取が使うため指せない。2026-12-01）。
 * 登録番号は、正本の値（T1234567890123）の代わりに「T」＋実行の印（足した行だと分かるように。003 は型、004 は DB の値との一致を見るので、値そのものは期待に入らない）。
 */
export function 適格請求書の口座を足す(what: string): { id: number; コード: string } {
  const コード = `T${RUN_MARK}`;
  const 時刻 = new Date().toISOString();
  const [id] = insertMarkedRows(`${what}: 適格請求書発行事業者の口座`, {
    table: "dtb_qualified_invoice_issuer_account", key: "id", markColumn: "qualified_invoice_issuer_code",
    rows: [{ qualified_invoice_issuer_code: コード, create_date: 時刻, update_date: 時刻 }],
  });
  return { id: Number(id), コード };
}

/** 記載値を E2E の店頭買取に書く（姓に印を持つ行だけ。1行だけ） */
export function 記載値を書く(受注ID: string, 印つきの姓: string, v: 記載値): void {
  if (!/^\d+$/.test(受注ID)) throw new Error(`番号が数字でない（${受注ID}）`);
  const n = writeTestData({
    理由: `A06-02 003・004: 店頭買取 ${受注ID} に記載値（フリーコメント・査定担当者・本人確認・適格請求書発行事業者・氏名・連絡先）を書く（画面の申込では指定できない）`,
    sql: "update dtb_otc_buy_order set free_comment = $2::text, " +
      "member_id = (select m.id from dtb_member m where m.login_id = $3::text), identification_id = $4::int, qualified_invoice_issuer_account_id = $5::int, " +
      "qualified_invoice_issuer_flg = true, qualified_invoice_issuer_confirmation_flg = true, return_supply = $6::text, call_flg = true, adult_flg = true, playing_flg = false, " +
      "first_name = $7::text, birth = $8::date, tel_no = $9::text, zipcode = $10::text, " +
      "job_id = coalesce((select j.id from mtb_job j where j.name = $11::text order by j.id limit 1), job_id) where id = $1::int",
    params: [受注ID, v.フリーコメント, v.査定担当者のログインID, v.本人確認ID, v.口座ID, v.返却サプライ, v.名, v.生年月日, v.電話番号, v.郵便番号, v.職業名],
    対象の確かめ: "select o.id, o.last_name from dtb_otc_buy_order o where o.id = $1::int", 確かめのparams: [受注ID], 印: 印つきの姓, 最大行数: 1,
  });
  if (n !== 1) throw new Error(`店頭買取 ${受注ID} に書いた行が ${n} 行`);
}

export type 店頭買取の記録 = {
  id: string; 査定ID: string; 申込日時: string; フリーコメント: string | null; 査定担当者名: string | null; ステータスID: string; ステータス名: string; 返却サプライ: string | null;
  電話通知: boolean; 成人: boolean; 大会参加中: boolean; 本人確認ID: string | null; 適格請求書: boolean; 適格請求書の確認済み: boolean; 適格請求書のコード: string | null;
  名: string; 姓: string; 生年月日: string; 電話番号: string; 郵便番号: string; 職業名: string | null; 店舗ID: string;
};

/** DB 上の店頭買取、査定担当者、ステータス、本人確認、適格請求書発行事業者口座、職業、顧客情報 */
export function 店頭買取を読む(受注ID: string): 店頭買取の記録 {
  const r = query(
    `select o.id::text as id, o.assessment_id, to_char(o.apply_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI:SS"+09:00"') as apply,
            o.free_comment, m.name as member_name, o.otc_buy_order_status_id::text as st, s.name as st_name, o.return_supply,
            o.call_flg, o.adult_flg, o.playing_flg, o.identification_id::text as ident, o.qualified_invoice_issuer_flg as qf,
            o.qualified_invoice_issuer_confirmation_flg as qc, q.qualified_invoice_issuer_code as qcode,
            o.first_name, o.last_name, to_char(o.birth, 'YYYY-MM-DD') as birth, o.tel_no, o.zipcode, j.name as job_name, o.base_info_id::text as shop
       from dtb_otc_buy_order o
       left join dtb_member m on m.id = o.member_id
       left join mtb_otc_buy_order_status s on s.id = o.otc_buy_order_status_id
       left join dtb_qualified_invoice_issuer_account q on q.id = o.qualified_invoice_issuer_account_id
       left join mtb_job j on j.id = o.job_id
      where o.id = $1::int`, [受注ID])[0];
  if (!r) throw new Error(`店頭買取ID ${受注ID} が無い`);
  const b = (v: unknown): boolean => v === true || v === "true";
  return {
    id: String(r.id), 査定ID: String(r.assessment_id), 申込日時: String(r.apply), フリーコメント: r.free_comment ?? null, 査定担当者名: r.member_name ?? null,
    ステータスID: String(r.st), ステータス名: String(r.st_name), 返却サプライ: r.return_supply ?? null, 電話通知: b(r.call_flg), 成人: b(r.adult_flg), 大会参加中: b(r.playing_flg),
    本人確認ID: r.ident ?? null, 適格請求書: b(r.qf), 適格請求書の確認済み: b(r.qc), 適格請求書のコード: r.qcode ?? null,
    名: String(r.first_name), 姓: String(r.last_name), 生年月日: String(r.birth), 電話番号: String(r.tel_no), 郵便番号: String(r.zipcode), 職業名: r.job_name ?? null, 店舗ID: String(r.shop),
  };
}
