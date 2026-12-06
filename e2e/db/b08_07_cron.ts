/**
 * B08-07 身分証有効期限切れ通知（cron の回を待つ形）の DB の読み取り。
 *
 * 書き込みは無い（会員・本人確認ステータス・身分証有効期限は画面で作る）。
 * 追加システム設定（身分証の有効期限切れ会員送信メールアドレス）・店舗基本情報・メールテンプレート・ほかの方の会員は読むだけ。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

export type B0807の会員 = {
  会員ID: string; 選手ID: string; 姓: string; 名: string; メール: string; 会員ステータス: string; 退会者フラグ: string;
  /** 本人確認ステータスID（未設定は空） */
  本人確認ステータスID: string; 本人確認ステータス: string;
  /** 身分証有効期限日（年-月-日。未設定は空） */
  身分証有効期限: string;
};
/** 会員と選手（読むだけ） */
export function B0807の会員(会員ID: string): B0807の会員 | null {
  const r = query(
    `select c.id::text as cid, coalesce(p.id::text, '') as pid, coalesce(c.name01, '') as n1, coalesce(c.name02, '') as n2, coalesce(c.email, '') as em,
            coalesce(s.name, coalesce(c.customer_status_id::text, '')) as st, coalesce(c.del_flg::text, '') as del,
            coalesce(p.identity_confirm_status_id::text, '') as icid, coalesce(ics.name_jp, '') as icn,
            coalesce(to_char(p.id_expiration_date, 'YYYY-MM-DD'), '') as exp
       from dtb_customer c left join dtb_player p on p.customer_id = c.id left join mtb_customer_status s on s.id = c.customer_status_id
       left join mtb_identity_confirm_status ics on ics.id = p.identity_confirm_status_id where c.id = $1::int`, [会員ID],
  )[0];
  if (!r) return null;
  return {
    会員ID: r.cid ?? "", 選手ID: r.pid ?? "", 姓: r.n1 ?? "", 名: r.n2 ?? "", メール: r.em ?? "", 会員ステータス: r.st ?? "", 退会者フラグ: r.del ?? "",
    本人確認ステータスID: r.icid ?? "", 本人確認ステータス: r.icn ?? "", 身分証有効期限: r.exp ?? "",
  };
}

export type B0807のメール送信履歴 = {
  履歴ID: string; 会員ID: string; 送信日時: string; 送信日時ms: number; 件名: string; 本文: string;
  テンプレートID: string; テンプレート名: string; テンプレートのファイル名: string; 作成者: string;
};
/** 会員のメール送信履歴（ID の順。読むだけ。送信日時は日本時間） */
export function B0807のメール送信履歴(会員IDs: string[]): B0807のメール送信履歴[] {
  if (!会員IDs.length) return [];
  return query(
    `select h.id::text as id, h.customer_id::text as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd,
            (extract(epoch from h.send_date) * 1000)::bigint::text as sdms, coalesce(h.mail_subject, '') as subj, coalesce(h.mail_body, '') as body,
            coalesce(h.template_id::text, '') as tid, coalesce(t.name, '') as tn, coalesce(t.file_name, '') as fn, coalesce(h.creator_id::text, '') as cr
       from dtb_mail_history h left join dtb_mail_template t on t.id = h.template_id
      where h.customer_id = any(string_to_array($1, ',')::int[]) order by h.id`, [会員IDs.join(",")],
  ).map((r) => ({
    履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "", 送信日時ms: Number(r.sdms ?? 0), 件名: r.subj ?? "", 本文: r.body ?? "",
    テンプレートID: r.tid ?? "", テンプレート名: r.tn ?? "", テンプレートのファイル名: r.fn ?? "", 作成者: r.cr ?? "",
  }));
}

/** 送信日時が [fromMs, toMs] のメール送信履歴のうち、件名が一致するもの（会員を問わない。読むだけ。ほかの方の会員の行は会員IDだけを返す） */
export function B0807の回の送信履歴(件名: string, fromMs: number, toMs: number): { 履歴ID: string; 会員ID: string; 送信日時: string }[] {
  return query(
    `select h.id::text as id, coalesce(h.customer_id::text, '') as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd
       from dtb_mail_history h
      where h.mail_subject = $1 and h.send_date >= to_timestamp($2::bigint / 1000.0) and h.send_date <= to_timestamp($3::bigint / 1000.0) order by h.id`,
    [件名, String(Math.floor(fromMs)), String(Math.ceil(toMs))],
  ).map((r) => ({ 履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "" }));
}

/** 送信日時が [fromMs, toMs] のメール送信履歴のうち、テンプレートが「身分証有効期限切れ通知メール」のもの（会員を問わない。読むだけ） */
export function B0807の回の通知の送信履歴(fromMs: number, toMs: number): { 履歴ID: string; 会員ID: string; 送信日時: string }[] {
  return query(
    `select h.id::text as id, coalesce(h.customer_id::text, '') as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd
       from dtb_mail_history h join dtb_mail_template t on t.id = h.template_id
      where t.mail_key = 'eccube.mail.id_expire_notification' and h.send_date >= to_timestamp($1::bigint / 1000.0) and h.send_date <= to_timestamp($2::bigint / 1000.0) order by h.id`,
    [String(Math.floor(fromMs)), String(Math.ceil(toMs))],
  ).map((r) => ({ 履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "" }));
}

/** メールテンプレート「身分証有効期限切れ通知メール」（読むだけ） */
export function B0807のメールテンプレート(): { テンプレートID: string; 名称: string; 件名: string; ファイル名: string } | null {
  const r = query(`select id::text as id, coalesce(name, '') as n, coalesce(mail_subject, '') as s, coalesce(file_name, '') as f from dtb_mail_template where mail_key = 'eccube.mail.id_expire_notification' order by id limit 1`)[0];
  return r ? { テンプレートID: r.id ?? "", 名称: r.n ?? "", 件名: r.s ?? "", ファイル名: r.f ?? "" } : null;
}

/** 追加システム設定「身分証の有効期限切れ会員送信メールアドレス」（カンマ区切り。アプリは前後の空白を除いて分ける）。画面・記録には出さない */
export function B0807の通知先(): string[] {
  const v = (query(`select option_value from mtb_option where option_key = 'check_id_expired_mail_address'`)[0]?.option_value ?? "").trim();
  return v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
}
