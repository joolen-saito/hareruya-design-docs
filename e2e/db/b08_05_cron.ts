/**
 * B08-05 ポイント差分発生通知（ポイント差分の自動調整。cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がフロント本店の会員登録で作った印つきの会員の選手のポイント残高だけ
 * （db/write_adapter.ts の writeTestData。依頼者 2026-11-10「E2E が作った行だけ書いてよい」・11/23「E2E の行だけの DB 直接設定なら流す」）。
 * 書く理由（シード表「ポイント残高は画面で指定できないためDBへ直接設定する」）: 画面でポイント履歴を追加すると、残高は履歴の合計になる。
 * 追加システム設定（ポイント差分発生通知の送信先）・ほかの方の会員は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

/** 印つきの会員の選手のポイント残高を書く（画面でポイント履歴を追加した直後の残高は履歴の合計になるので、シード表の残高にする） */
export function B0805の残高を書く(会員ID: string, 印: string, 残高: number): void {
  const n = writeTestData({
    理由: "B08-05: 印つきの会員の選手のポイント残高を、シード表の値（履歴の合計と違う値）にする（画面では指定できない）",
    sql: `update dtb_player set point = $2::int where customer_id = $1::int`,
    params: [会員ID, String(残高)],
    対象の確かめ: `select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int and c.email like $2`,
    確かめのparams: [会員ID, `%${印}%`],
    印, 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の選手のポイント残高を書けなかった（${n} 行）`);
}

export type B0805の会員 = { 会員ID: string; 選手ID: string; 残高: number; スマレジ会員ID: string; 会員ステータス: string; 姓: string; 名: string };
/** 会員と選手（読むだけ。スマレジ会員IDは有無だけ） */
export function B0805の会員(会員ID: string): B0805の会員 | null {
  const r = query(
    `select c.id::text as cid, coalesce(p.id::text, '') as pid, coalesce(p.point, 0)::text as pt, case when p.smaregi_id is null then '' else 'あり' end as sm,
            coalesce(s.name, c.customer_status_id::text) as st, coalesce(c.name01, '') as n1, coalesce(c.name02, '') as n2
       from dtb_customer c left join dtb_player p on p.customer_id = c.id left join mtb_customer_status s on s.id = c.customer_status_id
      where c.id = $1::int`, [会員ID],
  )[0];
  if (!r) return null;
  return { 会員ID: r.cid ?? "", 選手ID: r.pid ?? "", 残高: Number(r.pt ?? 0), スマレジ会員ID: r.sm ?? "", 会員ステータス: r.st ?? "", 姓: r.n1 ?? "", 名: r.n2 ?? "" };
}

export type B0805のポイント履歴 = { 履歴ID: string; 増減: number; 発行日: string; 備考: string };
/** 会員のポイント履歴（ID の順。読むだけ。発行日は日本時間の年-月-日） */
export function B0805のポイント履歴(会員ID: string): B0805のポイント履歴[] {
  return query(
    `select h.id::text as id, h.point_change::text as pc, to_char(h.issue_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d, coalesce(h.note, '') as note
       from dtb_point_history h where h.customer_id = $1::int order by h.id`, [会員ID],
  ).map((r) => ({ 履歴ID: r.id ?? "", 増減: Number(r.pc ?? 0), 発行日: r.d ?? "", 備考: r.note ?? "" }));
}

/** 追加システム設定「ポイント差分発生通知メールアドレス」（カンマ区切り。アプリは前後の空白を除いて分ける）。画面・記録には出さない */
export function B0805の通知先(): string[] {
  const v = (query(`select option_value from mtb_option where option_key = 'adjust_point_variance_mail_addr'`)[0]?.option_value ?? "").trim();
  return v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
}
