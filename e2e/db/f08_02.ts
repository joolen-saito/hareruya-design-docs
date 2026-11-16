/** F08-02 店頭買取査定申込情報入力のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く。会員・プレイヤー・店舗ごとの申込みは db/f08_05.ts を使う */
import { query } from "../lib/db";

/** 会員の店頭買取査定申込み（どの店舗のものも）の数と、査定番号の付いたものの数 */
export function 会員の査定申込みの数(会員ID: string): { 件数: number; 査定番号つき: number } {
  const r = query(
    `select count(*) as n, count(nullif(assessment_id, '')) as numbered from dtb_otc_buy_order where customer_id = $1`, [会員ID])[0];
  return { 件数: Number(r.n), 査定番号つき: Number(r.numbered) };
}

/** 会員のネット買取に紐づく適格請求書発行事業者の登録番号（新しい申込みの順。アプリが会員の登録番号を読む元と同じ） */
export function 会員の保存された登録番号(会員ID: string): { 買取ID: string; 登録番号: string }[] {
  return query(
    `select b.id as id, q.qualified_invoice_issuer_code as code from dtb_buy_order b
       join dtb_qualified_invoice_issuer_account q on q.id = b.qualified_invoice_issuer_account_id
      where b.customer_id = $1 order by b.id desc`, [会員ID]).map((r) => ({ 買取ID: String(r.id), 登録番号: String(r.code) }));
}

/** メールアドレスの会員のネット買取に紐づく適格請求書発行事業者の登録番号（新しい申込みの順）。読むだけ */
export function メールの会員の保存された登録番号(メール: string): { 買取ID: string; 登録番号: string }[] {
  return query(
    `select b.id as id, q.qualified_invoice_issuer_code as code from dtb_buy_order b
       join dtb_qualified_invoice_issuer_account q on q.id = b.qualified_invoice_issuer_account_id
       join dtb_customer c on c.id = b.customer_id
      where c.email = $1 order by b.id desc`, [メール]).map((r) => ({ 買取ID: String(r.id), 登録番号: String(r.code) }));
}
