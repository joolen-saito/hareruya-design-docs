/**
 * B02-07 週間在庫履歴更新バッチの DB の読み書き（物理名はここにだけ書く）。
 *
 * - 読むだけ: 商品在庫の番号、在庫変動履歴、週間在庫履歴（本テーブル・一時テーブル）。
 * - 書くのは、この実行で E2E が画面から作った商品（商品コードに実行の印）の行だけ（依頼者決定 2026-11-10。lib/db_write.ts）:
 *   - 在庫変動履歴: 画面の入庫で作られた行の日時を過去へ移す・過去の日時の行を足す（画面では過去の日時の履歴を作れない）。
 *   - 商品在庫（スマレジ）: 現在庫の数を書く（スマレジ在庫は画面から入れられない。スマレジとの同期で入る）。
 *   - 週間在庫履歴: 「前回結果」の行を足す（020。前回のバッチの結果は画面から作れない）。
 */
import { query } from "../lib/db";
import { insertOwnRows, Owner, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

export type 在庫区分 = "ECCUBE" | "スマレジ";
const 区分の番号: Record<在庫区分, number> = { ECCUBE: 1, スマレジ: 2 };

/** 1〜11週間前在庫の列 */
const 週の列 = Array.from({ length: 11 }, (_, i) => `stock_${String(i + 1).padStart(2, "0")}`);

/** 商品コードに実行の印を含む商品の、指定の番号の商品在庫（持ち主の確かめ） */
function 自分の商品在庫(商品在庫IDs: string[]): Owner {
  return {
    sql: `select ps.id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id
           where ps.id = any(string_to_array($1, ',')::int[]) and strpos(pc.product_code, $2) > 0`,
    params: [商品在庫IDs.join(","), RUN_MARK],
  };
}

/** 商品コードに実行の印を含む商品の、指定の番号の在庫変動履歴（持ち主の確かめ） */
function 自分の在庫変動履歴(履歴IDs: string[]): Owner {
  return {
    sql: `select h.id from dtb_stock_history h join dtb_product_stock ps on ps.id = h.product_stock_id join dtb_product_class pc on pc.id = ps.product_class_id
           where h.id = any(string_to_array($1, ',')::int[]) and strpos(pc.product_code, $2) > 0`,
    params: [履歴IDs.join(","), RUN_MARK],
  };
}

/** 商品コード・店舗・在庫区分の商品在庫の番号（1件に決まらなければ投げる） */
export function 商品在庫ID(商品コード: string, 店舗ID: string, 区分: 在庫区分): string {
  const rows = query(`select ps.id::text as id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id
      where pc.product_code = $1 and ps.base_info_id = $2::int and ps.stock_location_id = $3::int`, [商品コード, 店舗ID, 区分の番号[区分]]);
  if (rows.length !== 1) throw new Error(`商品コード ${商品コード}・店舗ID ${店舗ID}・在庫区分 ${区分} の商品在庫が ${rows.length} 件（1件のはず）`);
  return String(rows[0].id);
}

/** 商品在庫の現在庫 */
export function 現在庫(商品在庫ID: string): number {
  return Number(query(`select coalesce(stock, 0)::text as s from dtb_product_stock where id = $1::int`, [商品在庫ID])[0]?.s ?? NaN);
}

export type 履歴の行 = { id: string; 在庫数: number; 前の在庫数: number; 日時: string };

/** 商品在庫の在庫変動履歴（古い順。日時は日本時間の文字列） */
export function 在庫変動履歴(商品在庫ID: string): 履歴の行[] {
  return query(`select id::text as id, stock::text as s, old_stock::text as o,
        to_char(create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as d
      from dtb_stock_history where product_stock_id = $1::int order by create_date, id`, [商品在庫ID])
    .map((r) => ({ id: String(r.id), 在庫数: Number(r.s), 前の在庫数: Number(r.o), 日時: String(r.d) }));
}

/** 画面の入庫で作られた履歴の行の日時（作成・承認・登録・更新）を、日本時間の「YYYY-MM-DD HH:MM:SS」へ移す */
export function 履歴の日時を移す(what: string, 履歴ID: string, 日時: string): void {
  const t = `${日時}+09:00`;
  updateOwnRows(what, {
    table: "dtb_stock_history", key: "id", ids: [履歴ID],
    set: { create_date: t, approval_at: t, registered_at: t, update_date: t }, owner: 自分の在庫変動履歴([履歴ID]),
  });
}

/**
 * 商品在庫に、過去の日時の在庫変動履歴を足す。登録者・承認者・在庫変動区分・店舗・販売価格などは、同じ商品の画面の入庫で作られた見本の行の値を写す
 * （履歴の行の持ち主が E2E の試験管理者になる）。在庫増減数は「在庫数 − 前の在庫数」、原価の列は0、承認の元の番号は空にする。
 */
export function 履歴を足す(what: string, 見本の履歴ID: string, 商品在庫ID: string, 行: { 在庫数: number; 前の在庫数: number; 日時: string }[]): void {
  const s = query(`select member_id::text as m, stock_change_type_detail_id::text as ty, history_source_type::text as hs, approval_member_id::text as am,
        registered_member_id::text as rm, update_member_id::text as um, sell_price::text as sp, buy_price::text as bp,
        stock_change_reason as r, operator_member_name as op
      from dtb_stock_history where id = $1::int`, [見本の履歴ID])[0];
  if (!s) throw new Error(`${what}: 見本の在庫変動履歴 ${見本の履歴ID} が無い`);
  const 店舗 = query(`select base_info_id::text as b from dtb_product_stock where id = $1::int`, [商品在庫ID])[0]?.b;
  if (!店舗) throw new Error(`${what}: 商品在庫 ${商品在庫ID} が無い`);
  insertOwnRows(what, {
    table: "dtb_stock_history", parentColumn: "product_stock_id", owner: 自分の商品在庫([商品在庫ID]),
    rows: 行.map((r) => {
      const t = `${r.日時}+09:00`;
      return {
        product_stock_id: 商品在庫ID, member_id: s.m, stock_change_type_detail_id: s.ty, history_source_type: s.hs,
        approval_member_id: s.am, registered_member_id: s.rm, update_member_id: s.um, base_info_id: 店舗,
        stock: r.在庫数, old_stock: r.前の在庫数, stock_change_quantity: r.在庫数 - r.前の在庫数,
        unit_cost_price_before: 0, unit_cost_price_after: 0, total_cost_price_before: 0, total_cost_price_after: 0,
        sell_price: s.sp, buy_price: s.bp, stock_change_reason: s.r, operator_member_name: s.op,
        approval_at: t, registered_at: t, create_date: t, update_date: t,
      };
    }),
  });
}

/** スマレジ在庫の商品在庫の現在庫を書く（スマレジとの同期で入る数の代わり） */
export function スマレジ在庫を書く(what: string, 商品在庫ID: string, 数: number): void {
  updateOwnRows(what, { table: "dtb_product_stock", key: "id", ids: [商品在庫ID], set: { stock: 数 }, owner: 自分の商品在庫([商品在庫ID]) });
}

export type 週間在庫履歴の表 = "本テーブル" | "一時テーブル";
const 表の名前: Record<週間在庫履歴の表, string> = { 本テーブル: "dtb_weekly_stock_history", 一時テーブル: "dtb_weekly_stock_history_temp" };

/** 週間在庫履歴（または一時テーブル）に、前回結果として商品在庫の行を足す（1〜11週間前在庫はすべて 値） */
export function 前回結果の行を足す(what: string, 表: 週間在庫履歴の表, 商品在庫ID: string, 値: number): void {
  insertOwnRows(what, {
    table: 表の名前[表], parentColumn: "product_stock_id", owner: 自分の商品在庫([商品在庫ID]),
    rows: [{ product_stock_id: 商品在庫ID, ...Object.fromEntries(週の列.map((c) => [c, 値])) }],
  });
}

export type 週間在庫履歴の行 = { 商品在庫ID: string; 在庫: number[] };

/** 週間在庫履歴（または一時テーブル）の、商品在庫の行（1〜11週間前在庫の順） */
export function 週間在庫履歴(表: 週間在庫履歴の表, 商品在庫IDs: string[]): 週間在庫履歴の行[] {
  return query(`select product_stock_id::text as id, ${週の列.map((c) => `${c}::text as ${c}`).join(", ")}
      from ${表の名前[表]} where product_stock_id = any(string_to_array($1, ',')::int[]) order by product_stock_id`, [商品在庫IDs.join(",")])
    .map((r) => ({ 商品在庫ID: String(r.id), 在庫: 週の列.map((c) => Number(r[c])) }));
}

/** 商品コード・店舗の週間在庫履歴（在庫区分ごとの行。商品在庫の番号と在庫区分つき） */
export function 商品と店舗の週間在庫履歴(表: 週間在庫履歴の表, 商品コード: string, 店舗ID: string): (週間在庫履歴の行 & { 在庫区分: string })[] {
  return query(`select w.product_stock_id::text as id, ps.stock_location_id::text as loc, ${週の列.map((c) => `w.${c}::text as ${c}`).join(", ")}
      from ${表の名前[表]} w join dtb_product_stock ps on ps.id = w.product_stock_id join dtb_product_class pc on pc.id = ps.product_class_id
      where pc.product_code = $1 and ps.base_info_id = $2::int order by w.product_stock_id`, [商品コード, 店舗ID])
    .map((r) => ({ 商品在庫ID: String(r.id), 在庫区分: r.loc === "1" ? "ECCUBE" : r.loc === "2" ? "スマレジ" : `区分${r.loc}`, 在庫: 週の列.map((c) => Number(r[c])) }));
}

/**
 * 前回のバッチ（cron の回など）のあとに、週間在庫履歴テーブルへ足された・書き換えられた行のうち、E2E のこの実行の商品でないもの（読むだけ）。
 * バッチは表を全部消して作り直すので、ほかの方が手動テストの準備（seed_files の db.sql など）で書いた行があれば、流すと消える。
 * 一時テーブルは前回のバッチの結果のまま残るので、本テーブルとの違いで見つける（約30秒）。
 */
export function 前回のバッチのあとに書かれたほかの行(): { 商品在庫ID: string; 商品コード: string }[] {
  const t = 週の列.map((c) => `t.${c}`).join(", ");
  const w = 週の列.map((c) => `w.${c}`).join(", ");
  return query(`select w.product_stock_id::text as id, pc.product_code as code
      from dtb_weekly_stock_history w
      left join dtb_weekly_stock_history_temp t on t.product_stock_id = w.product_stock_id
      join dtb_product_stock ps on ps.id = w.product_stock_id join dtb_product_class pc on pc.id = ps.product_class_id
      where (t.product_stock_id is null or (${t}) is distinct from (${w}))
        and strpos(pc.product_code, $1) = 0
      limit 50`, [RUN_MARK]).map((r) => ({ 商品在庫ID: String(r.id), 商品コード: String(r.code) }));
}
