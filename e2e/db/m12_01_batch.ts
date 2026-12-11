/**
 * M12-01 の、日次集計の更新コマンド（バッチサーバーで手で流す）を使うケースの DB 参照・書き込み。物理名はこのファイルの SQL の中にだけ書く。
 *
 * - 集計の元になる行（受注・ネット買取・店頭買取・在庫変動履歴）と日次集計の行は、正本の日付の年を、どれも1行も無い遠い将来の年に読み替えて置く。
 *   日次集計の更新コマンドは、渡した日の集計行を全店舗ぶん消して作り直すので、その日にほかの方の行が無いことを、流す直前に lib/batch_server.ts が
 *   このファイルの「日次集計の前の確かめ」で確かめる（ほかの方の行が1件でもあれば流さない）。
 * - 書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口）だけを通し、実行の印つきの受注明細にだけ行う。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { E2Eの店舗 } from "../lib/store_create_ban";
import { writeTestData } from "./write_adapter";

const E2E店舗ID = E2Eの店舗.map((s) => s.id);

/** 日本時間の日（YYYY-MM-DD）の範囲の条件 */
const 日の範囲 = (col: string, p: string) =>
  `${col} >= (${p}::date)::timestamp at time zone 'Asia/Tokyo' and ${col} < ((${p}::date) + 1)::timestamp at time zone 'Asia/Tokyo'`;

const 日の形 = /^\d{4}-\d{2}-\d{2}$/;
function 日を確かめる(日: string): string {
  if (!日の形.test(日)) throw new Error(`日の形が違う: ${日}（YYYY-MM-DD）`);
  return 日;
}
function 番号の並び(ids: string[]): string {
  for (const id of ids) if (!/^\d+$/.test(id)) throw new Error(`番号が数字でない（${id}）`);
  return ids.join(",");
}

export type 日の行の数 = { 集計: number; 受注: number; ネット買取: number; 店頭買取: number; 在庫履歴: number };

/** その日（日本時間）の、日次集計の行（全店舗）と、集計の元になる行の数（読むだけ） */
export function 日の行の数(日: string): 日の行の数 {
  const d = 日を確かめる(日);
  const r = query(
    `select (select count(*) from dtb_daily_summary where summary_date = $1::date) as s,
            (select count(*) from dtb_order where ${日の範囲("order_date", "$1")}) as o,
            (select count(*) from dtb_buy_order where ${日の範囲("order_date", "$1")}) as b,
            (select count(*) from dtb_otc_buy_order where ${日の範囲("apply_date", "$1")}) as c,
            (select count(*) from dtb_stock_history where ${日の範囲("registered_at", "$1")}) as h`, [d]);
  return { 集計: Number(r[0].s), 受注: Number(r[0].o), ネット買取: Number(r[0].b), 店頭買取: Number(r[0].c), 在庫履歴: Number(r[0].h) };
}

/** 日本時間の月（YYYY-MM）の範囲の条件 */
const 月の範囲 = (col: string, p: string) =>
  `${col} >= ((${p} || '-01')::date)::timestamp at time zone 'Asia/Tokyo' and ${col} < (((${p} || '-01')::date) + interval '1 month')::timestamp at time zone 'Asia/Tokyo'`;
const 月の形 = /^\d{4}-\d{2}$/;
function 月を確かめる(月: string): string {
  if (!月の形.test(月)) throw new Error(`月の形が違う: ${月}（YYYY-MM）`);
  return 月;
}

export type 月の行の数 = { 月次集計: number; 日次集計: number; 受注: number; ネット買取: number; 店頭買取: number; 在庫履歴: number };

/** その月（日本時間）の、月次集計の行・日次集計の行（全店舗）と、集計の元になる行の数（読むだけ） */
export function 月の行の数(月: string): 月の行の数 {
  const m = 月を確かめる(月);
  const r = query(
    `select (select count(*) from dtb_monthly_summary where summary_month = ($1 || '-01')::date) as ms,
            (select count(*) from dtb_daily_summary where summary_date >= ($1 || '-01')::date and summary_date < (($1 || '-01')::date + interval '1 month')) as s,
            (select count(*) from dtb_order where ${月の範囲("order_date", "$1")}) as o,
            (select count(*) from dtb_buy_order where ${月の範囲("order_date", "$1")}) as b,
            (select count(*) from dtb_otc_buy_order where ${月の範囲("apply_date", "$1")}) as c,
            (select count(*) from dtb_stock_history where ${月の範囲("registered_at", "$1")}) as h`, [m]);
  return { 月次集計: Number(r[0].ms), 日次集計: Number(r[0].s), 受注: Number(r[0].o), ネット買取: Number(r[0].b), 店頭買取: Number(r[0].c), 在庫履歴: Number(r[0].h) };
}

const reserved = new Set<number>();
/** 正本の日付（2026年）を年 y に読み替える（2025年は y-1） */
export function 読み替える(y: number, 正本の日付: string): string {
  return 正本の日付.replace(/^(\d{4})/, (_, a) => String(y + (Number(a) - 2026)));
}

/**
 * 正本の日付（2026年の日の並び）を読み替えた日のどれにも、日次集計の行（全店舗）も集計の元になる行（受注・ネット買取・店頭買取・在庫変動履歴）も
 * 1行も無い年を探す（2102〜2499。同じ処理の中で重ねない）。見つからなければ止める。
 * 正本の月（YYYY-MM）を渡したときは、読み替えた月の全部の日にも、月次集計の行・日次集計の行・元の行が1行も無い年に限る。
 */
export function 空いている年(キー: string, 正本の日付: string[], 正本の月: string[] = []): number {
  const hash = [...キー].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100000, 7);
  const start = 2102 + ((parseInt(RUN_MARK.slice(-3), 36) || 0) * 31 + hash) % 398;
  for (let i = 0; i < 398; i++) {
    const y = 2102 + ((start - 2102 + i) % 398);
    if (reserved.has(y)) continue;
    const 空き = 正本の日付.every((d) => Object.values(日の行の数(読み替える(y, d))).every((n) => n === 0)) &&
      // 月次集計を流す月は、月の全部の日に、日次集計の行も元の行も無く、月次集計の行も無いこと（月次集計はその月の日次集計の行を全部足すため）
      正本の月.every((m) => Object.values(月の行の数(読み替える(y, m))).every((n) => n === 0));
    if (!空き) continue;
    reserved.add(y);
    return y;
  }
  throw new Error(`集計の日（${キー}）: 日次集計の行も集計の元になる行も無い年が見つからない（2102年〜2499年）。ほかの方の行に触れないので止める`);
}

export type 自分の行 = { 受注ID: string[]; ネット買取ID: string[]; 店頭買取ID: string[]; 在庫履歴ID: string[] };
export type 前の確かめ = {
  日: string;
  /** E2E の店舗でない店舗の、その日の日次集計の行のうち、値が0でないもの */
  ほかの店の値のある集計行: number;
  /** その日の日次集計の行（全店舗） */
  集計行: number;
  ほかの受注: number; ほかのネット買取: number; ほかの店頭買取: number; ほかの在庫履歴: number;
  自分の受注: number; 自分のネット買取: number; 自分の店頭買取: number; 自分の在庫履歴: number;
};

/**
 * 日次集計の更新コマンドを流す前の確かめ（読むだけ）。lib/batch_server.ts の「日次集計を流す」だけが使う。
 * その日の日次集計の行のうち E2E の店舗でない店舗の値のある行と、その日を集計日に持つ元の行のうち自分の行（控えた番号）でないものを数える。
 */
export function 日次集計の前の確かめ(日: string, 自分: 自分の行): 前の確かめ {
  const d = 日を確かめる(日);
  const o = 番号の並び(自分.受注ID), b = 番号の並び(自分.ネット買取ID), c = 番号の並び(自分.店頭買取ID), h = 番号の並び(自分.在庫履歴ID);
  const 値のある = "(gross_sales <> 0 or total_cost <> 0 or sale_quantity <> 0 or sale_count <> 0 or purchase_count <> 0 or purchase_amount <> 0 or waste_cost <> 0 or shortage_cost <> 0)";
  const r = query(
    `select (select count(*) from dtb_daily_summary where summary_date = $1::date and base_info_id <> all (string_to_array($2, ',')::int[]) and ${値のある}) as fs,
            (select count(*) from dtb_daily_summary where summary_date = $1::date) as s,
            (select count(*) from dtb_order where ${日の範囲("order_date", "$1")} and id <> all (string_to_array($3, ',')::int[])) as fo,
            (select count(*) from dtb_buy_order where ${日の範囲("order_date", "$1")} and id <> all (string_to_array($4, ',')::int[])) as fb,
            (select count(*) from dtb_otc_buy_order where ${日の範囲("apply_date", "$1")} and id <> all (string_to_array($5, ',')::int[])) as fc,
            (select count(*) from dtb_stock_history where ${日の範囲("registered_at", "$1")} and id <> all (string_to_array($6, ',')::int[])) as fh,
            (select count(*) from dtb_order where ${日の範囲("order_date", "$1")} and id = any (string_to_array($3, ',')::int[])) as mo,
            (select count(*) from dtb_buy_order where ${日の範囲("order_date", "$1")} and id = any (string_to_array($4, ',')::int[])) as mb,
            (select count(*) from dtb_otc_buy_order where ${日の範囲("apply_date", "$1")} and id = any (string_to_array($5, ',')::int[])) as mc,
            (select count(*) from dtb_stock_history where ${日の範囲("registered_at", "$1")} and id = any (string_to_array($6, ',')::int[])) as mh`,
    [d, E2E店舗ID.join(","), o, b, c, h]);
  const n = (k: string) => Number(r[0][k]);
  return {
    日: d, ほかの店の値のある集計行: n("fs"), 集計行: n("s"),
    ほかの受注: n("fo"), ほかのネット買取: n("fb"), ほかの店頭買取: n("fc"), ほかの在庫履歴: n("fh"),
    自分の受注: n("mo"), 自分のネット買取: n("mb"), 自分の店頭買取: n("mc"), 自分の在庫履歴: n("mh"),
  };
}

/** その日の日次集計の行（店舗ID・集計区分〔1=通販・2=店舗〕・値）。読むだけ（確かめと記録に使う） */
export function 日次集計の行(日: string, 店舗ID: string[]): { 店舗ID: string; 区分: number; 販売点数: number; 取引数: number; 原価: number; 買取件数: number; 買取金額: number; 廃棄: number; 欠品: number }[] {
  const d = 日を確かめる(日);
  return query(
    `select base_info_id, summary_sales_channel, sale_quantity, sale_count, total_cost, purchase_count, purchase_amount, waste_cost, shortage_cost
       from dtb_daily_summary where summary_date = $1::date and base_info_id = any (string_to_array($2, ',')::int[]) order by base_info_id, summary_sales_channel`,
    [d, 番号の並び(店舗ID)]).map((x) => ({
    店舗ID: String(x.base_info_id), 区分: Number(x.summary_sales_channel), 販売点数: Number(x.sale_quantity), 取引数: Number(x.sale_count), 原価: Number(x.total_cost),
    買取件数: Number(x.purchase_count), 買取金額: Number(x.purchase_amount), 廃棄: Number(x.waste_cost), 欠品: Number(x.shortage_cost),
  }));
}

export type 月の前の確かめ = {
  月: string;
  /** その月の月次集計の行（全店舗）と、そのうち E2E の店舗でない店舗の値のある行 */
  月次行: number; ほかの店の値のある月次行: number;
  /**
   * その月の日次集計の行のうち、自分が日次集計を流した日でない日の、E2E の店舗でない店舗の値のある行（ほかの方の集計）と、店舗を問わない値のある行。
   * 自分が流した日の行は、流す前に「その日の元の行は自分の行だけ」を確かめて作ったもの（本店の行を含む）なので数えない
   */
  ほかの店の値のある日次行: number; 集計した日でない値のある日次行: number;
  ほかの受注: number; ほかのネット買取: number; ほかの店頭買取: number; ほかの在庫履歴: number;
  自分の受注: number; 自分のネット買取: number; 自分の店頭買取: number; 自分の在庫履歴: number;
};

/**
 * 月次集計の更新コマンドを流す前の確かめ（読むだけ）。lib/batch_server.ts の「月次集計を流す」だけが使う。
 * 月次集計はその月の月次集計の行を全店舗ぶん消して、その月の日次集計の行を足し合わせて入れ直すので、ほかの方の値が混ざらないことを数える。
 */
export function 月次集計の前の確かめ(月: string, 自分: 自分の行, 集計した日: string[]): 月の前の確かめ {
  const m = 月を確かめる(月);
  for (const d of 集計した日) 日を確かめる(d);
  const o = 番号の並び(自分.受注ID), b = 番号の並び(自分.ネット買取ID), c = 番号の並び(自分.店頭買取ID), h = 番号の並び(自分.在庫履歴ID);
  const 値のある = "(gross_sales <> 0 or total_cost <> 0 or sale_quantity <> 0 or sale_count <> 0 or purchase_count <> 0 or purchase_amount <> 0 or waste_cost <> 0 or shortage_cost <> 0)";
  const 月の日次 = "summary_date >= ($1 || '-01')::date and summary_date < (($1 || '-01')::date + interval '1 month')";
  const r = query(
    `select (select count(*) from dtb_monthly_summary where summary_month = ($1 || '-01')::date) as ms,
            (select count(*) from dtb_monthly_summary where summary_month = ($1 || '-01')::date and base_info_id <> all (string_to_array($2, ',')::int[]) and ${値のある}) as fms,
            (select count(*) from dtb_daily_summary where ${月の日次} and summary_date <> all (string_to_array($7, ',')::date[]) and base_info_id <> all (string_to_array($2, ',')::int[]) and ${値のある}) as fds,
            (select count(*) from dtb_daily_summary where ${月の日次} and summary_date <> all (string_to_array($7, ',')::date[]) and ${値のある}) as nds,
            (select count(*) from dtb_order where ${月の範囲("order_date", "$1")} and id <> all (string_to_array($3, ',')::int[])) as fo,
            (select count(*) from dtb_buy_order where ${月の範囲("order_date", "$1")} and id <> all (string_to_array($4, ',')::int[])) as fb,
            (select count(*) from dtb_otc_buy_order where ${月の範囲("apply_date", "$1")} and id <> all (string_to_array($5, ',')::int[])) as fc,
            (select count(*) from dtb_stock_history where ${月の範囲("registered_at", "$1")} and id <> all (string_to_array($6, ',')::int[])) as fh,
            (select count(*) from dtb_order where ${月の範囲("order_date", "$1")} and id = any (string_to_array($3, ',')::int[])) as mo,
            (select count(*) from dtb_buy_order where ${月の範囲("order_date", "$1")} and id = any (string_to_array($4, ',')::int[])) as mb,
            (select count(*) from dtb_otc_buy_order where ${月の範囲("apply_date", "$1")} and id = any (string_to_array($5, ',')::int[])) as mc,
            (select count(*) from dtb_stock_history where ${月の範囲("registered_at", "$1")} and id = any (string_to_array($6, ',')::int[])) as mh`,
    [m, E2E店舗ID.join(","), o, b, c, h, 集計した日.join(",")]);
  const n = (k: string) => Number(r[0][k]);
  return {
    月: m, 月次行: n("ms"), ほかの店の値のある月次行: n("fms"), ほかの店の値のある日次行: n("fds"), 集計した日でない値のある日次行: n("nds"),
    ほかの受注: n("fo"), ほかのネット買取: n("fb"), ほかの店頭買取: n("fc"), ほかの在庫履歴: n("fh"),
    自分の受注: n("mo"), 自分のネット買取: n("mb"), 自分の店頭買取: n("mc"), 自分の在庫履歴: n("mh"),
  };
}

/** その月の月次集計の行（店舗ID・集計区分〔1=通販・2=店舗〕・値）。読むだけ（確かめと記録に使う） */
export function 月次集計の行(月: string, 店舗ID: string[]): { 店舗ID: string; 区分: number; 販売点数: number; 取引数: number; 原価: number; 買取件数: number; 買取金額: number; 廃棄: number; 欠品: number }[] {
  const m = 月を確かめる(月);
  return query(
    `select base_info_id, summary_sales_channel, sale_quantity, sale_count, total_cost, purchase_count, purchase_amount, waste_cost, shortage_cost
       from dtb_monthly_summary where summary_month = ($1 || '-01')::date and base_info_id = any (string_to_array($2, ',')::int[]) order by base_info_id, summary_sales_channel`,
    [m, 番号の並び(店舗ID)]).map((x) => ({
    店舗ID: String(x.base_info_id), 区分: Number(x.summary_sales_channel), 販売点数: Number(x.sale_quantity), 取引数: Number(x.sale_count), 原価: Number(x.total_cost),
    買取件数: Number(x.purchase_count), 買取金額: Number(x.purchase_amount), 廃棄: Number(x.waste_cost), 欠品: Number(x.shortage_cost),
  }));
}

/** 印つきの受注明細の、受注時原価（明細の原価の合計）を設定する（画面では指定できない） */
export function 明細の原価を設定する(明細ID: string, 原価: number): void {
  writeTestData({
    理由: "受注明細の受注時原価を、シード表の値にする",
    sql: `update dtb_order_item set total_cost = $1::numeric where id = $2::int`,
    params: [原価, 番号の並び([明細ID])],
    対象の確かめ: `select oi.id as 明細ID, oi.product_code as 商品コード from dtb_order_item oi where oi.id = $1::int and oi.product_code like $2`,
    確かめのparams: [明細ID, `%${RUN_MARK}%`], 印: RUN_MARK, 最大行数: 1,
  });
}

/** 受注の先頭の配送情報の配送方法ID（空は配送方法なし）と受注の店舗ID（読むだけ。作った受注の確かめに使う） */
export function 受注の店舗と配送方法(受注ID: string): { 店舗ID: string; 配送方法ID: string; 対応状況ID: string } {
  const r = query(
    `select o.base_info_id, o.order_status_id, s.delivery_id from dtb_order o
       left join lateral (select delivery_id from dtb_shipping where order_id = o.id and deleted_at is null order by id limit 1) s on true where o.id = $1::int`,
    [番号の並び([受注ID])]);
  if (r.length === 0) throw new Error(`受注ID ${受注ID} が無い`);
  return { 店舗ID: String(r[0].base_info_id ?? ""), 配送方法ID: String(r[0].delivery_id ?? ""), 対応状況ID: String(r[0].order_status_id ?? "") };
}

// ---------------------------------------------------------------- 買取・在庫変動履歴（2026-12-11。012・036・037・039〜041・049〜059）

const 日本時間で = (s: string): string => {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) throw new Error(`日時の形が違う: ${s}（YYYY-MM-DD HH:MM:SS）`);
  return `${s}+09:00`;
};
// 会員のメールは小文字で残る（A07のメール）。実行の印は大文字なので、メールを大文字にして比べる（b05_03_cron と同じ）
const ネット買取の持ち主 = `select b.id as 買取ID, upper(c.email) as メール from dtb_buy_order b join dtb_customer c on c.id = b.customer_id where b.id = $1::int and upper(c.email) like $2`;
const 会員の印 = RUN_MARK.toUpperCase();

/** 印つきの会員のネット買取の申込日（申込日時）を設定する（画面では指定できない。遠い将来の日に置く） */
export function ネット買取の申込日を設定する(買取ID: string, 日時: string): void {
  writeTestData({
    理由: "ネット買取の申込日を、読み替えた遠い将来の日にする（画面では指定できない）",
    sql: `update dtb_buy_order set order_date = $1::timestamptz where id = $2::int`,
    params: [日本時間で(日時), 番号の並び([買取ID])],
    対象の確かめ: ネット買取の持ち主, 確かめのparams: [買取ID, `%${会員の印}%`], 印: 会員の印, 最大行数: 1,
  });
}

/** 印つきの会員のネット買取の、査定金額の合計・送料を設定する（買取金額の集計は明細の買取する分だけで、これらは使わないことの確かめに使う） */
export function ネット買取の合計と送料を設定する(買取ID: string, 合計: number, 送料: number): void {
  writeTestData({
    理由: "ネット買取の査定金額の合計と送料を、シード表の値にする（画面では指定できない）",
    sql: `update dtb_buy_order set total_price = $1::int, delivery_fee = $2::int where id = $3::int`,
    params: [合計, 送料, 番号の並び([買取ID])],
    対象の確かめ: ネット買取の持ち主, 確かめのparams: [買取ID, `%${会員の印}%`], 印: 会員の印, 最大行数: 1,
  });
}

export type ネット買取の明細 = { 価格: number; 枚数: number; 買取する: boolean };
/**
 * 印つきの会員のネット買取の明細（代表カード）を整える。申込みで作られた明細は1行のはずで、その行を1つめの値にし、2つめ以降は同じ商品で足す。
 * 個別入力商品の行があれば止める（集計の買取金額に入るため）。
 */
export function ネット買取の明細を整える(買取ID: string, 明細: ネット買取の明細[]): void {
  const cards = query(`select id from dtb_buy_main_card where buy_order_id = $1::int order by id`, [番号の並び([買取ID])]);
  if (cards.length !== 1) throw new Error(`ネット買取 ${買取ID} の明細が ${cards.length} 行（申込みで作られた1行のはず）`);
  const indiv = query(`select count(*) as n from dtb_buy_order_indivisual_input_product where buy_order_id = $1::int`, [番号の並び([買取ID])]);
  if (Number(indiv[0].n) !== 0) throw new Error(`ネット買取 ${買取ID} に個別入力商品の行がある（集計の買取金額に入る）`);
  const [first, ...rest] = 明細;
  if (!first) throw new Error("明細が無い");
  writeTestData({
    理由: "ネット買取の明細（代表カード）の価格・枚数・買取するかを、シード表の値にする（査定の画面を使わずに決める）",
    sql: `update dtb_buy_main_card set price = $1::int, count = $2::int, sale_flg = $3::boolean where id = $4::int`,
    params: [first.価格, first.枚数, first.買取する ? "true" : "false", String(cards[0].id)],
    対象の確かめ: `select m.id as 明細ID, upper(c.email) as メール from dtb_buy_main_card m join dtb_buy_order b on b.id = m.buy_order_id join dtb_customer c on c.id = b.customer_id where m.id = $1::int and upper(c.email) like $2`,
    確かめのparams: [String(cards[0].id), `%${会員の印}%`], 印: 会員の印, 最大行数: 1,
  });
  for (const m of rest) {
    writeTestData({
      理由: "ネット買取に明細（代表カード）を足す（同じ商品。シード表の査定金額の合計にするため）",
      sql: `insert into dtb_buy_main_card (buy_order_id, product_id, language_id, card_condition_id, count, price, foil_flg, sale_flg, purchase_category)
            select m.buy_order_id, m.product_id, m.language_id, m.card_condition_id, $2::int, $3::int, m.foil_flg, $4::boolean, m.purchase_category from dtb_buy_main_card m where m.id = $1::int`,
      params: [String(cards[0].id), m.枚数, m.価格, m.買取する ? "true" : "false"],
      対象の確かめ: ネット買取の持ち主, 確かめのparams: [買取ID, `%${会員の印}%`], 印: 会員の印, 最大行数: 1,
    });
  }
}

/** ネット買取の今の買取状況と、状況の履歴（古い順の状況の番号）。読むだけ */
export function ネット買取の状況(買取ID: string): { 現在: number; 履歴: number[] } {
  const b = query(`select buy_order_status_id from dtb_buy_order where id = $1::int`, [番号の並び([買取ID])]);
  if (b.length !== 1) throw new Error(`ネット買取 ${買取ID} が無い`);
  const h = query(`select buy_order_status_id from dtb_buy_order_status_histry where buy_order_id = $1::int order by create_date, id`, [番号の並び([買取ID])]);
  return { 現在: Number(b[0].buy_order_status_id), 履歴: h.map((x) => Number(x.buy_order_status_id)) };
}

/** ネット買取の、ある状況の履歴の日時を設定する（査定承諾日を正本の日にする。集計には使わない） */
export function ネット買取の状況の日時を設定する(買取ID: string, 状況番号: number, 日時: string): void {
  writeTestData({
    理由: "ネット買取の状況の履歴の日時（査定承諾日）を、読み替えた日にする（画面では指定できない）",
    sql: `update dtb_buy_order_status_histry set create_date = $1::timestamptz where buy_order_id = $2::int and buy_order_status_id = $3::int`,
    params: [日本時間で(日時), 番号の並び([買取ID]), 状況番号],
    対象の確かめ: ネット買取の持ち主, 確かめのparams: [買取ID, `%${会員の印}%`], 印: 会員の印, 最大行数: 1,
  });
}

export type 店頭買取の値 = { 査定ID: string; 名: string; 状態番号: number; 店舗ID: string; 申込日時: string; 成立日時: string | null; 合計金額: number };
/**
 * 印つきのひな形の店頭買取（フロントで申し込んだもの。名に実行の印）の申込者情報を写して、店頭買取を1件足す。
 * 申込日は読み替えた遠い将来の日で入れる（写したあとに申込日を書き換えない。申込日の件数で振る査定番号に触れないため）。店頭買取の受注IDを返す。
 */
export function 店頭買取を足す(ひな形ID: string, 印: string, v: 店頭買取の値): string {
  if (!v.名.includes(印)) throw new Error(`名 ${v.名} に印 ${印} が無い`);
  writeTestData({
    理由: `店頭買取 ${ひな形ID} の申込者情報を写して、店頭買取（店舗 ${v.店舗ID}・状態 ${v.状態番号}・申込日 ${v.申込日時}・成立日 ${v.成立日時 ?? "空"}・合計 ${v.合計金額}）を足す`,
    sql: `insert into dtb_otc_buy_order (otc_buy_order_status_id, assessment_id, last_name, first_name, last_name_kana, first_name_kana,
            addr01, addr02, addr03, zipcode, birth, tel_no, base_info_id, total_price, apply_date, complete_date, country_id, pref_id, job_id, update_date)
          select $2::int, $3, o.last_name, $4, o.last_name_kana, o.first_name_kana,
                 o.addr01, o.addr02, o.addr03, o.zipcode, o.birth, o.tel_no, $5::int, $6::int,
                 $7::timestamptz, nullif($8, '')::timestamptz, o.country_id, o.pref_id, o.job_id, now()
            from dtb_otc_buy_order o where o.id = $1::int`,
    params: [番号の並び([ひな形ID]), v.状態番号, v.査定ID, v.名, 番号の並び([v.店舗ID]), v.合計金額, 日本時間で(v.申込日時), v.成立日時 ? 日本時間で(v.成立日時) : ""],
    対象の確かめ: "select o.id, o.first_name, o.last_name from dtb_otc_buy_order o where o.id = $1::int", 確かめのparams: [番号の並び([ひな形ID])], 印, 最大行数: 1,
  });
  const r = query("select id from dtb_otc_buy_order where assessment_id = $1", [v.査定ID]);
  if (r.length !== 1) throw new Error(`足した店頭買取（査定ID ${v.査定ID}）が ${r.length} 件`);
  return String(r[0].id);
}

/** 受注の、印つきの商品の明細の商品規格ID（受注明細の商品コードに実行の印）。読むだけ */
export function 受注の印つき商品規格(受注ID: string): string {
  const r = query(`select distinct oi.product_class_id from dtb_order_item oi where oi.order_id = $1::int and oi.product_code like $2 and oi.product_class_id is not null`,
    [番号の並び([受注ID]), `%${RUN_MARK}%`]);
  if (r.length < 1) throw new Error(`受注 ${受注ID} に実行の印つきの商品の明細が無い`);
  return String(r[0].product_class_id);
}

/** 在庫変動区分の詳細の番号（区分の名前・詳細の名前）。読むだけ */
export function 在庫変動区分詳細ID(区分: string, 詳細: string): string {
  const r = query(`select d.id from mtb_stock_change_type_detail d join mtb_stock_change_type t on t.id = d.stock_change_type_id where t.name = $1 and d.child_name = $2`, [区分, 詳細]);
  if (r.length !== 1) throw new Error(`在庫変動区分「${区分}／${詳細}」が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
}

export type 在庫変動履歴の値 = { 店舗ID: string; 在庫場所: "EC" | "スマレジ"; 区分詳細ID: string; 数量: number; 前の総原価: number; 後の総原価: number; 日時: string; 理由: string };
/**
 * 印つきの商品の、店舗・在庫場所の商品在庫に、在庫変動履歴を1行足す（日時・区分・総原価は画面では指定できない）。履歴IDを返す。
 * 在庫数は変更前 100 から数量だけ動かした値にする（集計は総原価の差だけを使う）。商品在庫の在庫数は変えない。
 */
export function 在庫変動履歴を足す(商品規格ID: string, v: 在庫変動履歴の値): string {
  if (!v.理由.includes(RUN_MARK)) throw new Error(`在庫変動理由 ${v.理由} に実行の印が無い`);
  const loc = v.在庫場所 === "EC" ? 1 : 2;
  const ps = query(`select id from dtb_product_stock where product_class_id = $1::int and base_info_id = $2::int and stock_location_id = $3::int`,
    [番号の並び([商品規格ID]), 番号の並び([v.店舗ID]), loc]);
  if (ps.length !== 1) throw new Error(`商品規格 ${商品規格ID}・店舗 ${v.店舗ID}・在庫場所 ${v.在庫場所} の商品在庫が ${ps.length} 件（1件のはず）`);
  const psId = String(ps[0].id);
  const t = `$7::timestamptz`;
  writeTestData({
    理由: "印つきの商品の商品在庫に、在庫変動履歴（日時・区分・総原価はシード表の値）を足す（画面では日時・区分・総原価を指定できない）",
    sql: `insert into dtb_stock_history (product_stock_id, member_id, stock_change_type_detail_id, approval_member_id, registered_member_id, update_member_id, base_info_id,
            stock, old_stock, stock_change_quantity, unit_cost_price_before, unit_cost_price_after, total_cost_price_before, total_cost_price_after, sell_price, buy_price,
            stock_change_reason, operator_member_name, approval_at, registered_at, create_date, update_date)
          select ps.id, p.creator_id, $2::int, p.creator_id, p.creator_id, p.creator_id, ps.base_info_id,
            100 + $3::int, 100, $3::int, 0, 0, $4::numeric, $5::numeric, 0, 0,
            $6::text, (select m.name from dtb_member m where m.id = p.creator_id), ${t}, ${t}, ${t}, ${t}
            from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id join dtb_product p on p.id = pc.product_id where ps.id = $1::int`,
    params: [psId, v.区分詳細ID, v.数量, v.前の総原価, v.後の総原価, v.理由, 日本時間で(v.日時)],
    対象の確かめ: `select ps.id as 商品在庫ID, pc.product_code as 商品コード from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id where ps.id = $1::int and pc.product_code like $2`,
    確かめのparams: [psId, `%${RUN_MARK}%`], 印: RUN_MARK, 最大行数: 1,
  });
  const r = query(`select max(id) as id from dtb_stock_history where product_stock_id = $1::int and stock_change_reason = $2`, [psId, v.理由]);
  if (!r[0]?.id) throw new Error(`足した在庫変動履歴が見つからない（商品在庫 ${psId}）`);
  return String(r[0].id);
}
