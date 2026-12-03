/**
 * B08-03 ポイント有効期限通知（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がフロント本店の会員登録で作った印つきの会員と、その選手・ポイント履歴の行だけ
 * （db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口。依頼者 2026-11-10「E2E が作った行だけ書いてよい」・11/23「E2E の行だけの DB 直接設定なら流す」）。
 * 書く理由（シード表「画面で指定できないためDBへ直接設定する」）:
 *  - ポイント発行日の時刻（12:00・13:00）: ポイント履歴追加の画面は日付だけを受け付ける。
 *  - ポイント残高: 画面の操作で決まる値と、シード表の値が違う。
 *  - スマレジ会員IDの未設定: 本会員登録のときにスマレジ試験環境が値を振る。仮会員のスマレジ会員ID: 仮会員にはスマレジが値を振らない。
 * 追加システム設定・店舗基本情報・メールテンプレート・ほかの方の会員は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 会員の確かめ = (会員ID: string, 印: string) => ({
  対象の確かめ: `select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int and c.email like $2`,
  確かめのparams: [会員ID, `%${印}%`] as (string | number)[],
  印,
});

/** 印つきの会員のポイント履歴1件の発行日時を書き直す（画面は日付だけ） */
export function B0803の発行日時を書く(会員ID: string, 印: string, 履歴ID: string, 発行日時: string): void {
  const n = writeTestData({
    理由: "B08-03: 管理画面で足したポイント履歴の発行日時の時刻を、シード表の時刻（12:00・13:00）にする（画面は日付だけを受け付ける）",
    sql: `update dtb_point_history set issue_date = $3::timestamptz where customer_id = $1::int and id = $2::int`,
    params: [会員ID, 履歴ID, 発行日時],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} のポイント履歴 ${履歴ID} の発行日時を書けなかった（${n} 行）`);
}

/** 印つきの会員の選手のポイント残高を書く（画面の操作で決まる値とシード表の値が違う） */
export function B0803の残高を書く(会員ID: string, 印: string, 残高: number): void {
  const n = writeTestData({
    理由: "B08-03: 印つきの会員の選手のポイント残高をシード表の値にする（ポイント履歴追加の画面の操作で決まる値と違う）",
    sql: `update dtb_player set point = $2::int where customer_id = $1::int`,
    params: [会員ID, 残高],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の選手のポイント残高を書けなかった（${n} 行）`);
}

/** 印つきの会員の選手のスマレジ会員IDを未設定にする（本会員登録のときにスマレジが値を振る） */
export function B0803のスマレジ会員IDを空にする(会員ID: string, 印: string): void {
  const n = writeTestData({
    理由: "B08-03: 印つきの会員の選手のスマレジ会員IDを未設定にする（本会員登録のときにスマレジ試験環境が値を振るので、画面で未設定にできない）",
    sql: `update dtb_player set smaregi_id = null where customer_id = $1::int`,
    params: [会員ID],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の選手のスマレジ会員IDを空にできなかった（${n} 行）`);
}

/** 印つきの仮会員の選手に、正本のスマレジ会員IDを入れる（仮会員にはスマレジが値を振らない。未設定のときだけ） */
export function B0803のスマレジ会員IDを入れる(会員ID: string, 印: string, 値: string): void {
  const n = writeTestData({
    理由: "B08-03: 印つきの仮会員の選手に、シード表のスマレジ会員IDを入れる（仮会員にはスマレジが値を振らず、画面で指定できない）",
    sql: `update dtb_player set smaregi_id = $2 where customer_id = $1::int and smaregi_id is null`,
    params: [会員ID, 値],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の選手にスマレジ会員IDを入れられなかった（${n} 行）`);
}

/** ポイント有効期限通知メールの自動送信メールの設定（日本語・英語。読むだけ） */
export function B0803のメールテンプレート(): { テンプレートID: string; ファイル名: string; 件名: string; ヘッダー: string; フッター: string }[] {
  return query(
    `select t.id::text as id, t.file_name as f, coalesce(t.mail_subject, '') as s, coalesce(t.header, '') as h, coalesce(t.footer, '') as ft
       from dtb_mail_template t where t.file_name like 'Mail/Mall/point_expire_notification%' order by t.id`, [],
  ).map((r) => ({ テンプレートID: r.id ?? "", ファイル名: r.f ?? "", 件名: r.s ?? "", ヘッダー: r.h ?? "", フッター: r.ft ?? "" }));
}

export type B0803のポイント履歴 = { 履歴ID: string; 増減: number; 発行日時: string; 備考: string };
/** 会員のポイント履歴（ID の順。読むだけ。日時は日本時間） */
export function B0803のポイント履歴(会員ID: string): B0803のポイント履歴[] {
  return query(
    `select h.id::text as id, h.point_change::text as pc, to_char(h.issue_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as idt, coalesce(h.note, '') as note
       from dtb_point_history h where h.customer_id = $1::int order by h.id`, [会員ID],
  ).map((r) => ({ 履歴ID: r.id ?? "", 増減: Number(r.pc ?? 0), 発行日時: r.idt ?? "", 備考: r.note ?? "" }));
}

export type B0803の会員 = { 会員ID: string; 選手ID: string; 残高: number; スマレジ会員ID: string; 会員ステータス: string; 退会者フラグ: string; 都道府県: string; メール: string };
/** 会員と選手（読むだけ。スマレジ会員IDは有無だけ） */
export function B0803の会員(会員ID: string): B0803の会員 | null {
  const r = query(
    `select c.id::text as cid, coalesce(p.id::text, '') as pid, coalesce(p.point, 0)::text as pt, c.del_flg::text as del, case when p.smaregi_id is null then '' else 'あり' end as sm,
            coalesce(s.name, c.customer_status_id::text) as st, coalesce(pr.name, '') as pref, c.email as em
       from dtb_customer c left join dtb_player p on p.customer_id = c.id left join mtb_customer_status s on s.id = c.customer_status_id
       left join mtb_pref pr on pr.id = c.pref_id where c.id = $1::int`, [会員ID],
  )[0];
  if (!r) return null;
  return { 会員ID: r.cid ?? "", 選手ID: r.pid ?? "", 残高: Number(r.pt ?? 0), スマレジ会員ID: r.sm ?? "", 会員ステータス: r.st ?? "", 退会者フラグ: r.del ?? "", 都道府県: r.pref ?? "", メール: r.em ?? "" };
}

export type B0803のメール送信履歴 = { 履歴ID: string; 会員ID: string; 送信日時: string; 送信日時ms: number; 件名: string; 本文: string; テンプレートのファイル名: string; 作成者: string };
/** 会員のメール送信履歴（ID の順。読むだけ） */
export function B0803のメール送信履歴(会員IDs: string[]): B0803のメール送信履歴[] {
  if (!会員IDs.length) return [];
  return query(
    `select h.id::text as id, h.customer_id::text as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd,
            (extract(epoch from h.send_date) * 1000)::bigint::text as sdms, coalesce(h.mail_subject, '') as subj, coalesce(h.mail_body, '') as body,
            coalesce(t.file_name, '') as fn, coalesce(h.creator_id::text, '') as cr
       from dtb_mail_history h left join dtb_mail_template t on t.id = h.template_id
      where h.customer_id = any(string_to_array($1, ',')::int[]) order by h.id`, [会員IDs.join(",")],
  ).map((r) => ({ 履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "", 送信日時ms: Number(r.sdms ?? 0), 件名: r.subj ?? "", 本文: r.body ?? "", テンプレートのファイル名: r.fn ?? "", 作成者: r.cr ?? "" }));
}
