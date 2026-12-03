/**
 * B02-04 商品部門未設定チェックの DB の読み出し（物理名はここにだけ書く）。どれも読むだけで、DB には何も書かない。
 *
 * バッチ（ee BatchCheckNoSectionProductAction・ProductClassRepository::findNoSectionProductClasses）が通知する対象は、
 * 商品の公開ステータスが公開・商品規格の公開ステータスが廃止でない・商品規格の部門が未設定の商品規格を、商品規格の番号の若い順に1万件まで。
 * ここでは同じ条件で DB を読み、メールの本文と突き合わせる。
 */
import { query } from "../lib/db";

/** 商品の公開ステータス（mtb_product_status）: 1=公開・3=廃止 */
const 公開 = 1;
const 廃止 = 3;

export type 対象の規格 = { 規格ID: string; 商品ID: string; 商品名: string; 商品コード: string | null };

/** 通知の対象（公開・廃止でない・部門未設定）の商品規格を、規格の番号の若い順に件数まで */
export function 部門未設定の対象(件数: number): 対象の規格[] {
  return query(
    `select pc.id::text as 規格id, p.id::text as 商品id, p.name as 商品名, pc.product_code as 商品コード
       from dtb_product_class pc join dtb_product p on p.id = pc.product_id
      where p.product_status_id = $1 and pc.product_status_id <> $2 and pc.section_id is null
      order by pc.id limit $3`,
    [公開, 廃止, 件数],
  ).map((r) => ({ 規格ID: r.規格id!, 商品ID: r.商品id!, 商品名: r.商品名 ?? "", 商品コード: r.商品コード }));
}

/** 通知の対象の件数（全部） */
export function 部門未設定の対象の件数(): number {
  const r = query(
    `select count(*)::text as n from dtb_product_class pc join dtb_product p on p.id = pc.product_id
      where p.product_status_id = $1 and pc.product_status_id <> $2 and pc.section_id is null`,
    [公開, 廃止],
  );
  return Number(r[0]?.n ?? 0);
}

export type 部門の分かれた商品 = {
  商品ID: string;
  商品名: string;
  未設定: { 規格ID: string; 商品コード: string };
  設定済み: { 規格ID: string; 商品コード: string; 部門ID: string };
};

/**
 * 先頭の上限件数の範囲で、同じ商品に「部門未設定の対象の規格」と「部門設定済み（公開・廃止でない）の規格」がある商品（商品の番号の若い順の最初の1件）。
 * 未設定の規格は、その商品の対象のうち規格の番号が一番小さいもの。どちらも商品コードが空でないもの・ほかの規格と商品コードが重ならないもの、
 * 商品名・商品コードにカンマ・改行・HTML で書き換わる記号（& < > " '）が無いものに限る（本文の行をはっきり読み取るため）。
 */
export function 部門の分かれた商品(上限件数: number): 部門の分かれた商品 | null {
  // 商品コードの重なりは、候補の商品コードだけを1回で数える（行ごとに全件を数えると共有の DB に重い。2026-12-03 の試しで数分かかった）
  const rows = query(
    `with t as (
       select pc.id, pc.product_id, pc.product_code from dtb_product_class pc join dtb_product p on p.id = pc.product_id
        where p.product_status_id = $1 and pc.product_status_id <> $2 and pc.section_id is null order by pc.id limit $3),
     c as (
       select t.product_id, p.name, t.id as tid, t.product_code as tcode, s.id as sid, s.product_code as scode, s.section_id
         from t join dtb_product p on p.id = t.product_id
         join dtb_product_class s on s.product_id = t.product_id and s.section_id is not null and s.product_status_id <> $2
        where coalesce(t.product_code, '') <> '' and coalesce(s.product_code, '') <> ''
          and p.name !~ '[,&<>"'']' and strpos(p.name, chr(10)) = 0 and strpos(p.name, chr(13)) = 0
          and t.product_code !~ '[,&<>"'']' and s.product_code !~ '[,&<>"'']'),
     d as (
       select x.product_code, count(*) as n from dtb_product_class x
        where x.product_code in (select tcode from c union select scode from c) group by x.product_code)
     select c.product_id::text as 商品id, c.name as 商品名, c.tid::text as 未設定id, c.tcode as 未設定コード,
            c.sid::text as 設定済みid, c.scode as 設定済みコード, c.section_id::text as 部門id
       from c join d dt on dt.product_code = c.tcode and dt.n = 1 join d ds on ds.product_code = c.scode and ds.n = 1
      order by c.product_id, c.tid, c.sid limit 1`,
    [公開, 廃止, 上限件数],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    商品ID: r.商品id!, 商品名: r.商品名 ?? "",
    未設定: { 規格ID: r.未設定id!, 商品コード: r.未設定コード! },
    設定済み: { 規格ID: r.設定済みid!, 商品コード: r.設定済みコード!, 部門ID: r.部門id! },
  };
}

/** 規格の番号の部門・公開ステータス（読み直しの確かめ用） */
export function 規格の状態(規格ID: string): { 部門ID: string | null; 規格の公開ステータス: string; 商品の公開ステータス: string } | null {
  const r = query(
    `select pc.section_id::text as 部門id, pc.product_status_id::text as 規格, p.product_status_id::text as 商品
       from dtb_product_class pc join dtb_product p on p.id = pc.product_id where pc.id = $1::int`,
    [規格ID],
  )[0];
  return r ? { 部門ID: r.部門id, 規格の公開ステータス: r.規格!, 商品の公開ステータス: r.商品! } : null;
}

/** 規格の商品コード */
export function 規格の商品コード(規格ID: string): string {
  return query(`select product_code from dtb_product_class where id = $1::int`, [規格ID])[0]?.product_code ?? "";
}

/** 部門の名前（mtb_section） */
export function 部門の名前(部門ID: string): string {
  return query(`select name from mtb_section where id = $1::int`, [部門ID])[0]?.name ?? "";
}

/** 追加システム設定の買取部門集計送信メールアドレス（カンマ区切りを分けたもの。空の要素は除く。アプリと同じ） */
export function 通知先の宛先(): string[] | null {
  const r = query(`select option_value from mtb_option where option_key = 'otc_summary_mail_address'`)[0];
  if (!r) return null;
  return (r.option_value ?? "").split(",").filter((s) => s !== "");
}

/** 店舗基本情報（バッチは店舗基本情報の1番を使う。差出人・返信先・エラー返送先） */
export function 店舗基本情報(): { 店名: string; 送信元: string; 返信先: string; エラー返送先: string } {
  const r = query(`select shop_name, email01, email03, email04 from dtb_base_info where id = 1`)[0];
  if (!r) throw new Error("店舗基本情報（1番）が無い");
  return { 店名: r.shop_name ?? "", 送信元: r.email01 ?? "", 返信先: r.email03 ?? "", エラー返送先: r.email04 ?? "" };
}

/** 部門未設定商品通知メールの定義（メールテンプレート） */
export function 通知メールの定義(): { 件名: string; ファイル: string } | null {
  const r = query(`select mail_subject, file_name from dtb_mail_template where mail_key = 'eccube.mail.mall.no_section_product_alert'`)[0];
  return r ? { 件名: r.mail_subject ?? "", ファイル: r.file_name ?? "" } : null;
}
