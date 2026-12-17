/**
 * B08-02 ポイント失効（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がフロント本店の会員登録で作った印つきの会員の選手・ポイント履歴の行だけ
 * （db/write_adapter.ts の writeTestData。依頼者 2026-11-10「E2E が作った行だけ書いてよい」・11/23「E2E の行だけの DB 直接設定なら流す」）。
 * 書く理由（シード表「画面で指定できないためDBへ直接設定する」）:
 *  - ポイント発行日の時刻（12:00）: ポイント履歴追加の画面は日付だけを受け付ける。
 *  - スマレジ会員IDの未登録（006）: 本会員登録のときにスマレジ試験環境が値を振る。
 * ほかの方の会員・設定は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 会員の確かめ = (会員ID: string, 印: string) => ({
  対象の確かめ: `select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int and c.email like $2`,
  確かめのparams: [会員ID, `%${印}%`] as (string | number)[],
  印,
});

/** 印つきの会員のポイント履歴1件の発行日時を書き直す（画面は日付だけ） */
export function B0802の発行日時を書く(会員ID: string, 印: string, 履歴ID: string, 発行日時: string): void {
  const n = writeTestData({
    理由: "B08-02: 管理画面で足したポイント履歴の発行日時の時刻を、シード表の時刻（12:00）にする（画面は日付だけを受け付ける）",
    sql: `update dtb_point_history set issue_date = $3::timestamptz where customer_id = $1::int and id = $2::int`,
    params: [会員ID, 履歴ID, 発行日時],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} のポイント履歴 ${履歴ID} の発行日時を書けなかった（${n} 行）`);
}

/** 印つきの会員の選手のスマレジ会員IDを未登録にする（本会員登録のときにスマレジが値を振る） */
export function B0802のスマレジ会員IDを空にする(会員ID: string, 印: string): void {
  const n = writeTestData({
    理由: "B08-02: 印つきの会員の選手のスマレジ会員IDを未登録にする（本会員登録のときにスマレジ試験環境が値を振るので、画面で消せない）",
    sql: `update dtb_player set smaregi_id = null where customer_id = $1::int`,
    params: [会員ID],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の選手のスマレジ会員IDを空にできなかった（${n} 行）`);
}

export type B0802のポイント履歴 = { 履歴ID: string; 増減: number; 発行日時: string; 備考: string; 作成日時: string };
/** 会員のポイント履歴（ID の順。読むだけ。日時は日本時間） */
export function B0802のポイント履歴(会員ID: string): B0802のポイント履歴[] {
  return query(
    `select h.id::text as id, h.point_change::text as pc, to_char(h.issue_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as idt, coalesce(h.note, '') as note,
            to_char(h.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as cdt
       from dtb_point_history h where h.customer_id = $1::int order by h.id`, [会員ID],
  ).map((r) => ({ 履歴ID: r.id ?? "", 増減: Number(r.pc ?? 0), 発行日時: r.idt ?? "", 備考: r.note ?? "", 作成日時: r.cdt ?? "" }));
}

export type B0802の会員 = { 会員ID: string; 選手ID: string; 残高: number; スマレジ会員ID: string; 会員ステータス: string; 顧客グループ: string };
/** 会員と選手（読むだけ。スマレジ会員IDは有無だけ） */
export function B0802の会員(会員ID: string): B0802の会員 | null {
  const r = query(
    `select c.id::text as cid, coalesce(p.id::text, '') as pid, coalesce(p.point, 0)::text as pt, case when p.smaregi_id is null then '' else 'あり' end as sm,
            coalesce(s.name, c.customer_status_id::text) as st, coalesce(g.name, '') as grp
       from dtb_customer c left join dtb_player p on p.customer_id = c.id left join mtb_customer_status s on s.id = c.customer_status_id
       left join dtb_customer_group g on g.id = p.customer_group_id where c.id = $1::int`, [会員ID],
  )[0];
  if (!r) return null;
  return { 会員ID: r.cid ?? "", 選手ID: r.pid ?? "", 残高: Number(r.pt ?? 0), スマレジ会員ID: r.sm ?? "", 会員ステータス: r.st ?? "", 顧客グループ: r.grp ?? "" };
}
