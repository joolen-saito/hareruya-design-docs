/**
 * B06-02 買取集計バッチ（cron の回を待つ形）のシードと確かめの DB の書き込み・参照。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 書き込み（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」。db/write_adapter.ts の writeTestData を通す）:
 *  - 書くのは、E2E がフロントで申し込んだ「実行の印つき」の買取（申込者の名に印）と、それを写して足した買取（名に同じ印）に紐づく行だけ。
 *    買取の写しと買取集計の行は db/m06_04_prep.ts の部品を使う（明細・個別入力商品は、部門なしも書けるようここに書いた）。
 *  - 部門・設定（端数調整部門・買取集計通知先）・ほかの方の買取と集計は読むだけ。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

function 数字(s: string): string {
  if (!/^\d+$/.test(s)) throw new Error(`番号が数字でない（${s}）`);
  return String(Number(s));
}
const 親の確かめ = "select o.id, o.first_name from dtb_otc_buy_order o where o.id = $1::int";

/** 日本時間の日（YYYY-MM-DD）の始まりと終わり（排他）の条件 */
const 日の範囲 = (col: string, p: string) =>
  `${col} >= (${p}::date)::timestamp at time zone 'Asia/Tokyo' and ${col} < ((${p}::date) + 1)::timestamp at time zone 'Asia/Tokyo'`;

export type 明細の値 = { 部門ID: string | null; 単価: number; 数量: number; 売価単価: number; 商品コード?: string };

/** 印つきの買取に、買取明細を1件足す（部門なし・商品の指定ありも書ける） */
export function 明細を足す(受注ID: string, 印: string, m: 明細の値): void {
  if (m.商品コード) {
    const k = Number(query("select count(*) as n from dtb_product_class where product_code = $1", [m.商品コード])[0].n);
    if (k !== 1) throw new Error(`商品コード ${m.商品コード} の商品規格が ${k} 件（1件のはず）`);
  }
  const n = writeTestData({
    理由: `買取 ${受注ID} に買取明細（部門${m.部門ID ?? "なし"}・単価${m.単価}・元数量${m.数量}・売価単価${m.売価単価}${m.商品コード ? `・商品 ${m.商品コード}` : ""}）を足す`,
    sql: `insert into dtb_otc_buy_order_detail (otc_buy_order_id, section_id, price, sell_price, original_quantity, product_class_id)
          select o.id, nullif($2, '')::int, $3::int, $4::int, $5::int, (select pc.id from dtb_product_class pc where pc.product_code = nullif($6, ''))
            from dtb_otc_buy_order o where o.id = $1::int`,
    params: [数字(受注ID), m.部門ID === null ? "" : 数字(m.部門ID), m.単価, m.売価単価, m.数量, m.商品コード ?? ""],
    対象の確かめ: 親の確かめ, 確かめのparams: [数字(受注ID)], 印, 最大行数: 1,
  });
  if (n !== 1) throw new Error(`買取明細: 書き込んだ行が ${n} 行（1行のはず）`);
}

export type 個別入力の値 = { 名前: string; 部門ID: string | null; 単価: number; 数量: number; 売価単価: number };

/** 印つきの買取に、個別入力商品を1件足す（部門なしも書ける） */
export function 個別入力商品を足す(受注ID: string, 印: string, v: 個別入力の値): void {
  const n = writeTestData({
    理由: `買取 ${受注ID} に個別入力商品（${v.名前}・部門${v.部門ID ?? "なし"}・単価${v.単価}・数量${v.数量}・売価単価${v.売価単価}）を足す`,
    sql: `insert into dtb_otc_buy_order_indivisual_input_product (otc_buy_order_id, name, section_id, price, sell_price, quantity)
          select o.id, $2, nullif($3, '')::int, $4::int, $5::int, $6::int from dtb_otc_buy_order o where o.id = $1::int`,
    params: [数字(受注ID), v.名前, v.部門ID === null ? "" : 数字(v.部門ID), v.単価, v.売価単価, v.数量],
    対象の確かめ: 親の確かめ, 確かめのparams: [数字(受注ID)], 印, 最大行数: 1,
  });
  if (n !== 1) throw new Error(`個別入力商品: 書き込んだ行が ${n} 行（1行のはず）`);
}

// ---------------------------------------------------------------- 参照だけ

/** 申込者の名（実行の印つき）と店舗で、フロントで申し込んだ買取の店頭買取受注IDを引く（1件のはず） */
export function 名で買取を引く(名: string, 店舗ID: string): { 受注ID: string; 査定ID: string } {
  const r = query(`select id, assessment_id from dtb_otc_buy_order where first_name = $1 and base_info_id = $2::int`, [名, 数字(店舗ID)]);
  if (r.length !== 1) throw new Error(`申込者の名「${名}」・店舗ID ${店舗ID} の買取が ${r.length} 件（1件のはず）`);
  return { 受注ID: r[0].id ?? "", 査定ID: r[0].assessment_id ?? "" };
}

/** 部門（名前の完全一致）。無ければ null。2件以上なら投げる */
export function 部門を名前で(名前: string): { 部門ID: string; 名前: string; コード: string } | null {
  const r = query(`select id, name, code from mtb_section where name = $1`, [名前]);
  if (r.length > 1) throw new Error(`部門名「${名前}」の部門が ${r.length} 件`);
  return r[0] ? { 部門ID: r[0].id ?? "", 名前: r[0].name ?? "", コード: r[0].code ?? "" } : null;
}
/** 部門コードを使っている部門の数 */
export function 部門コードの数(コード: string): number {
  return Number(query(`select count(*) as n from mtb_section where code = $1`, [コード])[0].n);
}
/** 部門（ID） */
export function 部門をIDで(部門ID: string): { 部門ID: string; 名前: string; コード: string } | null {
  const r = query(`select id, name, code from mtb_section where id = $1::int`, [数字(部門ID)])[0];
  return r ? { 部門ID: r.id ?? "", 名前: r.name ?? "", コード: r.code ?? "" } : null;
}

/** 追加システム設定の端数調整部門（固定価格商品部門。mtb_option の fixed_price_section）の部門ID（未設定なら空） */
export function 端数調整部門ID(): string {
  return query(`select option_value from mtb_option where option_key = 'fixed_price_section'`)[0]?.option_value ?? "";
}
/** 追加システム設定の買取集計通知先（カンマ区切り）。画面・記録には出さない（個人のアドレスのため） */
export function 買取集計通知先(): string[] {
  const v = query(`select option_value from mtb_option where option_key = 'otc_summary_mail_address'`)[0]?.option_value ?? "";
  return v.split(",").map((x) => x.trim()).filter(Boolean);
}
/** 部門未設定商品通知メールの件名（メールテンプレート） */
export function 部門未設定商品通知の件名(): string {
  return query(`select mail_subject from dtb_mail_template where mail_key = 'eccube.mail.mall.otc_buy_order_no_section_alert'`)[0]?.mail_subject ?? "";
}

export type 集計の行 = { 集計ID: string; 日: string; 店舗ID: string; 部門ID: string; 買取金額: number; 販売金額: number };

/** その日（日本時間）・店舗の買取集計の行（部門IDの順。部門なしは空） */
export function 集計の行(日: string, 店舗ID: string): 集計の行[] {
  return query(
    `select s.id, to_char(s.summary_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d, s.base_info_id, coalesce(s.section_id::text, '') as section_id, s.buy_price, s.sell_price
       from dtb_otc_buy_order_summary s
      where (s.summary_date at time zone 'Asia/Tokyo')::date = $1::date and s.base_info_id = $2::int
      order by s.section_id nulls first, s.id`, [日, 数字(店舗ID)],
  ).map((r) => ({ 集計ID: r.id ?? "", 日: r.d ?? "", 店舗ID: r.base_info_id ?? "", 部門ID: r.section_id ?? "", 買取金額: Number(r.buy_price ?? 0), 販売金額: Number(r.sell_price ?? 0) }));
}
/** 集計IDの行（残っているもの） */
export function 集計IDの行(集計ID: string[]): 集計の行[] {
  if (集計ID.length === 0) return [];
  return query(
    `select s.id, to_char(s.summary_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d, s.base_info_id, coalesce(s.section_id::text, '') as section_id, s.buy_price, s.sell_price
       from dtb_otc_buy_order_summary s where s.id = any (string_to_array($1, ',')::int[]) order by s.id`, [集計ID.map(数字).join(",")],
  ).map((r) => ({ 集計ID: r.id ?? "", 日: r.d ?? "", 店舗ID: r.base_info_id ?? "", 部門ID: r.section_id ?? "", 買取金額: Number(r.buy_price ?? 0), 販売金額: Number(r.sell_price ?? 0) }));
}
/** その日・店舗・部門の集計IDの行（足した既存集計の番号を控えるため） */
export function 集計IDを引く(日: string, 店舗ID: string, 部門ID: string): string[] {
  return query(
    `select s.id from dtb_otc_buy_order_summary s where (s.summary_date at time zone 'Asia/Tokyo')::date = $1::date and s.base_info_id = $2::int and s.section_id = $3::int order by s.id`,
    [日, 数字(店舗ID), 数字(部門ID)]).map((r) => r.id ?? "");
}

/**
 * その日（日本時間）に買取成立日時を持つ、集計の対象（買取成立・入庫済み・未登録在庫あり・入庫待ち）の買取のうち、除く受注ID以外のもの（ほかの方・ほかの機能の買取）。
 * 店舗IDを渡すとその店舗だけ。端数（査定合計金額 − 明細の買取金額 − 個別入力商品の買取金額）が正のものと、部門を指定したものに当たるものを返す。
 */
export function ほかの買取(日: string, 店舗ID: string | null, 除く受注ID: string[], 部門ID: string[]): { 受注ID: string; 店舗ID: string; 端数: number; 部門に当たる: boolean }[] {
  return query(
    `select o.id, o.base_info_id,
            coalesce(o.total_price, 0)
              - coalesce((select sum(coalesce(d.price, 0) * coalesce(d.original_quantity, 0)) from dtb_otc_buy_order_detail d where d.otc_buy_order_id = o.id), 0)
              - coalesce((select sum(coalesce(i.price, 0) * coalesce(i.quantity, 0)) from dtb_otc_buy_order_indivisual_input_product i where i.otc_buy_order_id = o.id), 0) as fraction,
            (exists (select 1 from dtb_otc_buy_order_detail d where d.otc_buy_order_id = o.id and d.section_id = any (string_to_array($4, ',')::int[]))
              or exists (select 1 from dtb_otc_buy_order_indivisual_input_product i where i.otc_buy_order_id = o.id and i.section_id = any (string_to_array($4, ',')::int[]))) as hit
       from dtb_otc_buy_order o
      where ${日の範囲("o.complete_date", "$1")} and o.otc_buy_order_status_id in (1, 11, 12, 13)
        and ($2 = '' or o.base_info_id = nullif($2, '')::int)
        and o.id <> all (string_to_array($3, ',')::int[])
      order by o.id`,
    [日, 店舗ID ? 数字(店舗ID) : "", 除く受注ID.map(数字).join(",") || "0", 部門ID.map(数字).join(",") || "0"],
  ).map((r) => ({ 受注ID: r.id ?? "", 店舗ID: r.base_info_id ?? "", 端数: Number(r.fraction ?? 0), 部門に当たる: r.hit === "t" || r.hit === "true" }));
}

/**
 * その日（日本時間）に買取成立日時を持つ買取（全店舗・ステータスを問わない）のうち、更新日時が from〜to（ミリ秒）のもの。名が 除く名の先頭 で始まる買取（E2E が DB で足したもの）は除く。
 * 買取のステータスを画面で変えると、その買取の成立日の集計が作り直される（cron の前に作り直されていないかの確かめ）。
 */
export function 間に更新された買取(日: string, fromMs: number, toMs: number, 除く名の先頭: string): string[] {
  if (除く名の先頭.length < 4) throw new Error(`除く名の先頭「${除く名の先頭}」が短い`);
  return query(
    `select o.id from dtb_otc_buy_order o
      where ${日の範囲("o.complete_date", "$1")} and o.update_date > to_timestamp($2::double precision / 1000) and o.update_date < to_timestamp($3::double precision / 1000)
        and coalesce(o.first_name, '') not like $4 || '%' order by o.id`,
    [日, fromMs, toMs, 除く名の先頭]).map((r) => r.id ?? "");
}

/**
 * 部門未設定の商品（部門が空の買取明細・個別入力商品）を持つ買取のうち、買取成立日時が from〜to（日本時間の文。to は含まない）のもの（ステータスを問わない。アプリの部門未設定商品の通知と同じ）。
 * 除く名の先頭で始まる名の買取は除く。
 */
export function 部門未設定の商品がある買取(from: string, to: string, 除く名の先頭: string): string[] {
  return query(
    `select o.id from dtb_otc_buy_order o
      where o.complete_date >= ($1::timestamp) at time zone 'Asia/Tokyo' and o.complete_date < ($2::timestamp) at time zone 'Asia/Tokyo'
        and coalesce(o.first_name, '') not like $3 || '%'
        and (exists (select 1 from dtb_otc_buy_order_detail d where d.otc_buy_order_id = o.id and d.section_id is null and d.product_class_id is not null)
             or exists (select 1 from dtb_otc_buy_order_indivisual_input_product i where i.otc_buy_order_id = o.id and i.section_id is null))
      order by o.id`, [from, to, 除く名の先頭]).map((r) => r.id ?? "");
}

/**
 * その日（日本時間）の、全店舗の買取集計の行と、その日を買取成立日に持つ買取（全店舗・ステータスを問わない）のうち名が 除く名の先頭 で始まらないもの
 * （ほかの方・ほかの機能の買取）の数（読むだけ）。バッチを手で流す前に、ほかの方の集計の行を作り直したり消したりしないかを見る
 */
export function 日の買取と集計(日: string, 除く名の先頭: string): { ほかの買取: number; 集計: 集計の行[] } {
  if (除く名の先頭.length < 4) throw new Error(`除く名の先頭「${除く名の先頭}」が短い`);
  const n = Number(query(
    `select count(*) as n from dtb_otc_buy_order o where ${日の範囲("o.complete_date", "$1")} and coalesce(o.first_name, '') not like $2 || '%'`, [日, 除く名の先頭])[0].n);
  const 集計 = query(
    `select s.id, to_char(s.summary_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as d, s.base_info_id, coalesce(s.section_id::text, '') as section_id, s.buy_price, s.sell_price
       from dtb_otc_buy_order_summary s where (s.summary_date at time zone 'Asia/Tokyo')::date = $1::date order by s.base_info_id, s.section_id nulls first, s.id`, [日],
  ).map((r) => ({ 集計ID: r.id ?? "", 日: r.d ?? "", 店舗ID: r.base_info_id ?? "", 部門ID: r.section_id ?? "", 買取金額: Number(r.buy_price ?? 0), 販売金額: Number(r.sell_price ?? 0) }));
  return { ほかの買取: n, 集計 };
}
