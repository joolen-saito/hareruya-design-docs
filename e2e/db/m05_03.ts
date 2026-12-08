/**
 * M05-03 受注一覧カスタムCSV出力のシード・ケースの DB の読み書き。物理名はこのファイルの SQL の中にだけ書く。
 * 書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口）だけを通す（依頼者の承認 2026-11-10「印つきデータは何でも」）。
 *  - 受注: この実行の印つきの商品コードの明細を持つ受注（M05-01 の部品が画面で作った受注とその複製）の行だけ。
 *  - カスタムCSV定義: 印つきの名前（決まった印 -E2E）の定義と、その項目の並びの行だけ。
 *  - マスタ（CSVの項目表・国・対応状況）・設定・ほかの人のデータには書かない（読むだけ）。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

const 印 = RUN_MARK;

/** 受注が、この実行の印つきの商品コードの明細を持つことを確かめる SELECT */
function 受注の確かめ(受注ID: string) {
  return {
    対象の確かめ: `select o.id as 受注ID, i.product_code as 商品コード from dtb_order o join dtb_order_item i on i.order_id = o.id
                    where o.id = $1::int and i.product_code like $2`,
    確かめのparams: [受注ID, `%${印}%`],
    印,
  };
}

/** 定義が、その名前（印つき）であることを確かめる SELECT */
function 定義の確かめ(定義ID: string, 名前: string) {
  return {
    対象の確かめ: `select id as 定義ID, name as 名前 from dtb_csv_extension where id = $1::int and name = $2`,
    確かめのparams: [定義ID, 名前],
    印: 名前,
  };
}

// ---------------------------------------------------------------- 読むだけ

/** 受注CSV（種別3）のカスタムCSV定義で、名前が一致するものの定義ID（番号の順） */
export function 受注CSVの定義ID(名前: string): string[] {
  return query(`select id from dtb_csv_extension where name = $1 and csv_type_id = 3 order by id`, [名前]).map((r) => String(r.id));
}

/** 定義の項目（CSVの項目表の表示名）と、その並びの値（並びの値・項目表の表示順の順） */
export function 定義の項目(定義ID: string): { 項目: string; 並び: string; 項目表の表示順: string }[] {
  return query(`select c.disp_name as 項目, x.rank::text as 並び, c.sort_no::text as 項目表の表示順 from dtb_csv_csv_extension x join dtb_csv c on c.id = x.csv_id
                 where x.csv_extension_id = $1::int order by x.rank, c.sort_no`, [定義ID])
    .map((r) => ({ 項目: String(r["項目"]), 並び: String(r["並び"]), 項目表の表示順: String(r["項目表の表示順"]) }));
}

/** 受注CSVの項目表の行（表示名で引く。項目表の表示順・有効か） */
export function 受注CSVの項目(表示名: string): { 項目ID: string; 表示順: string; 有効: string }[] {
  return query(`select id::text as 項目ID, sort_no::text as 表示順, enabled::text as 有効 from dtb_csv where csv_type_id = 3 and disp_name = $1 order by id`, [表示名])
    .map((r) => ({ 項目ID: String(r["項目ID"]), 表示順: String(r["表示順"]), 有効: String(r["有効"]) }));
}

/** カスタムCSV定義IDの定義の数（読むだけ。999999 が無いことの確かめ） */
export function 定義IDの定義の数(定義ID: string): number {
  return Number(query(`select count(*)::text as n from dtb_csv_extension where id = $1::int`, [定義ID])[0]?.n ?? "0");
}

/** 注文番号にその文字を含む受注の数（読むだけ。受注一覧の注文番号の検索は部分一致） */
export function 注文番号を含む受注の数(部分: string): number {
  return Number(query(`select count(*)::text as n from dtb_order where order_number like $1`, [`%${部分}%`])[0]?.n ?? "0");
}

/** 受注の番号の一式（読むだけ） */
export function 受注の番号(受注ID: string): { 会員ID: string | null; 明細ID: string[]; 商品の明細ID: string[]; 配送ID: string[] } {
  const o = query(`select customer_id::text as c from dtb_order where id = $1::int`, [受注ID])[0];
  const items = query(`select id::text as id, product_code as code from dtb_order_item where order_id = $1::int order by id`, [受注ID]);
  return {
    会員ID: o?.c ? String(o.c) : null,
    明細ID: items.map((r) => String(r.id)),
    商品の明細ID: items.filter((r) => String(r.code ?? "").includes(印)).map((r) => String(r.id)),
    配送ID: query(`select id::text as id from dtb_shipping where order_id = $1::int order by id`, [受注ID]).map((r) => String(r.id)),
  };
}

/** 受注の中身（読むだけ。009 で、ほかの E2E がアプリ経由で作った受注を書き換えずに使うときの確かめ）。列の別名に t を使わない（query が外側を t で包むため） */
export function 受注の中身(受注ID: string): {
  注文番号: string; 会員ID: string | null; お名前姓: string; 店舗ID: string; スマレジ取引ID: string; 商品コード: string[]; 配送先ID: string[];
} | undefined {
  const o = query(`select order_number as n, customer_id::text as c, coalesce(name01, '') as s, base_info_id::text as b, coalesce(smaregi_transaction_id, '') as tx
    from dtb_order where id = $1::int`, [受注ID])[0];
  if (!o) return undefined;
  return {
    注文番号: String(o.n ?? ""),
    会員ID: o.c ? String(o.c) : null,
    お名前姓: String(o.s ?? ""),
    店舗ID: String(o.b ?? ""),
    スマレジ取引ID: String(o.tx ?? ""),
    商品コード: query(`select coalesce(product_code, '') as p from dtb_order_item where order_id = $1::int and order_item_type_id = 1 order by id`, [受注ID]).map((r) => String(r.p)),
    配送先ID: query(`select id::text as i from dtb_shipping where order_id = $1::int order by id`, [受注ID]).map((r) => String(r.i)),
  };
}

/** 国のマスタの名前（読むだけ） */
export function 国の名前(国ID: string): string {
  const r = query(`select name from mtb_country where id = $1::int`, [国ID])[0];
  if (!r) throw new Error(`国ID ${国ID} が国のマスタに無い`);
  return String(r.name);
}

/** 受注の対応状況の名前（読むだけ。受注が参照する対応状況のマスタの名前） */
export function 受注の対応状況の名前(受注ID: string): string {
  const r = query(`select s.name from dtb_order o join mtb_order_status s on s.id = o.order_status_id where o.id = $1::int`, [受注ID])[0];
  if (!r) throw new Error(`受注ID ${受注ID} の対応状況を読めない`);
  return String(r.name);
}

/** 受注の店舗ID（読むだけ） */
export function 受注の店舗ID(受注ID: string): string {
  const r = query(`select base_info_id::text as s from dtb_order where id = $1::int`, [受注ID])[0];
  if (!r) throw new Error(`受注ID ${受注ID} が無い`);
  return String(r.s ?? "");
}

/** 受注・受注明細・配送先・定義（項目の並びを含む）の値・件数・更新日時の記録（読むだけ。比べるための文字列） */
export function 受注と定義の記録(受注ID: string, 定義ID: string): string {
  const one = (label: string, sql: string, p: string): string => `${label}: ${JSON.stringify(query(sql, [p]).map((r) => r.j))}`;
  return [
    one("受注", `select to_jsonb(o)::text as j from dtb_order o where o.id = $1::int`, 受注ID),
    one("受注明細", `select to_jsonb(i)::text as j from dtb_order_item i where i.order_id = $1::int order by i.id`, 受注ID),
    one("配送先", `select to_jsonb(s)::text as j from dtb_shipping s where s.order_id = $1::int order by s.id`, 受注ID),
    one("定義", `select to_jsonb(e)::text as j from dtb_csv_extension e where e.id = $1::int`, 定義ID),
    one("定義の項目", `select to_jsonb(c)::text as j from dtb_csv_csv_extension c where c.csv_extension_id = $1::int order by c.csv_id`, 定義ID),
  ].join("\n");
}

/** 受注・配送先・定義の更新日時（読むだけ。受注明細には更新日時の列が無い） */
export function 更新日時の一覧(受注ID: string, 定義ID: string): Record<string, string[]> {
  const col = (sql: string, p: string) => query(sql, [p]).map((r) => String(r.v));
  const 形 = `to_char(update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS')`;
  return {
    受注: col(`select ${形} as v from dtb_order where id = $1::int`, 受注ID),
    配送先: col(`select ${形} as v from dtb_shipping where order_id = $1::int order by id`, 受注ID),
    定義: col(`select ${形} as v from dtb_csv_extension where id = $1::int`, 定義ID),
  };
}

// ---------------------------------------------------------------- 書く（印つきの行だけ）

/** 定義に項目を1つ足す（並びの値を指定。印つきの名前の定義だけ） */
export function 定義に項目を足す(定義ID: string, 定義名: string, 表示名: string, 並び: number): void {
  writeTestData({
    理由: "カスタムCSV定義に項目を足す（並びの値が同じ項目を作る）",
    sql: `insert into dtb_csv_csv_extension (csv_extension_id, csv_id, rank) select $1::int, c.id, $3::int from dtb_csv c where c.csv_type_id = 3 and c.disp_name = $2`,
    params: [定義ID, 表示名, 並び],
    ...定義の確かめ(定義ID, 定義名), 最大行数: 1,
  });
}

/** 定義の更新日時を設定する（日本時間「YYYY-MM-DD HH:MM:SS」。印つきの名前の定義だけ） */
export function 定義の更新日時を設定する(定義ID: string, 定義名: string, 日時: string): void {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(日時)) throw new Error(`日時の形が違う: ${日時}`);
  writeTestData({
    理由: "カスタムCSV定義の更新日時を設定する", sql: `update dtb_csv_extension set update_date = $2::timestamptz where id = $1::int`,
    params: [定義ID, `${日時}+09:00`], ...定義の確かめ(定義ID, 定義名), 最大行数: 1,
  });
}

/** 受注・配送先の更新日時を設定する（日本時間。印つきの受注だけ）。新アプリの受注明細には更新日時の列が無いので設定しない */
export function 受注の更新日時を設定する(受注ID: string, 日時: string): void {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(日時)) throw new Error(`日時の形が違う: ${日時}`);
  const t = `${日時}+09:00`;
  for (const [表, 列, 最大] of [["dtb_order", "id", 1], ["dtb_shipping", "order_id", 5]] as const) {
    writeTestData({
      理由: `${表 === "dtb_order" ? "受注" : "配送先"}の更新日時を設定する`,
      sql: `update ${表} set update_date = $2::timestamptz where ${列} = $1::int`,
      params: [受注ID, t], ...受注の確かめ(受注ID), 最大行数: 最大,
    });
  }
}

/** 受注の商品の明細（印つきの商品コードの明細）の商品名を、明細IDの順に設定する */
export function 商品の明細の名前を設定する(受注ID: string, 名前: string[]): string[] {
  const ids = 受注の番号(受注ID).商品の明細ID;
  if (ids.length !== 名前.length) throw new Error(`受注ID ${受注ID} の商品の明細が ${ids.length} 件（${名前.length} 件のはず）`);
  ids.forEach((id, i) => writeTestData({
    理由: "受注明細の商品名を設定する",
    sql: `update dtb_order_item set product_name = $3::text where id = $2::int and order_id = $1::int`,
    params: [受注ID, id, 名前[i]], ...受注の確かめ(受注ID), 最大行数: 1,
  }));
  return ids;
}

/** 受注の受注明細をすべて消す（配送先は残す。印つきの受注だけ） */
export function 受注明細を無くす(受注ID: string): number {
  return writeTestData({
    理由: "受注明細を消す（受注明細0件の受注にする）",
    sql: `delete from dtb_order_item where order_id = $1::int`,
    params: [受注ID], ...受注の確かめ(受注ID), 最大行数: 30,
  });
}

/** 受注の配送先の国を設定する（印つきの受注の配送先だけ） */
export function 配送先の国を設定する(受注ID: string, 配送ID: string, 国ID: string): void {
  writeTestData({
    理由: "配送先の国を設定する",
    sql: `update dtb_shipping set country_id = $3::int where id = $2::int and order_id = $1::int`,
    params: [受注ID, 配送ID, 国ID], ...受注の確かめ(受注ID), 最大行数: 1,
  });
}
