/** カスタムCSV出力定義のDB確認（参照だけ）。物理名はSQLの中にだけ書く */
import { query } from "../lib/db";
import { deleteChildRowsOfMarked, deleteMarkedRows, insertMarkedRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

export type 定義の状態 = { 定義の行数: number; 削除済みの行数: number; 出力項目の関連数: number };

/** 名称で定義を探し、削除されていない行・削除済みの行・出力項目の関連の数を返す（名称は実行の印つきで一意） */
export function 定義の状態を読む(名称: string): 定義の状態 {
  const r = query(`select count(*) filter (where e.deleted_at is null) as "生", count(*) filter (where e.deleted_at is not null) as "削除済み",
    coalesce(sum((select count(*) from dtb_csv_csv_extension x where x.csv_extension_id = e.id)), 0) as "関連"
    from dtb_csv_extension e where e.name = $1`, [名称]);
  return { 定義の行数: Number(r[0].生), 削除済みの行数: Number(r[0].削除済み), 出力項目の関連数: Number(r[0].関連) };
}

export type 定義の内容 = { 件数: number; 名称: string | null; 種別: string | null; 更新者: string | null };

/** 定義IDまたは名称で、削除されていない定義を読む（IDを渡したら名称は問わない）。無ければ件数0 */
export function 定義を読む(キー: { id: string } | { 名称: string }): 定義の内容 {
  const where = "id" in キー ? "e.id = $1::int" : "e.name = $1";
  const v = "id" in キー ? キー.id : キー.名称;
  const rows = query(`select e.name as "名称", t.name as "種別", m.name as "更新者"
    from dtb_csv_extension e left join mtb_csv_type t on t.id = e.csv_type_id left join dtb_member m on m.id = e.member_id
    where ${where} and e.deleted_at is null`, [v]);
  if (rows.length === 0) return { 件数: 0, 名称: null, 種別: null, 更新者: null };
  return { 件数: rows.length, 名称: rows[0].名称, 種別: rows[0].種別, 更新者: rows[0].更新者 };
}

/** 定義の出力項目の関連を、並び順どおりに画面の項目名で返す（定義IDまたは名称で指定） */
export function 定義の出力項目(キー: { id: string } | { 名称: string }): string[] {
  const where = "id" in キー ? "x.csv_extension_id = $1::int" : "e.name = $1 and e.deleted_at is null";
  const v = "id" in キー ? キー.id : キー.名称;
  return query(`select c.disp_name as "項目" from dtb_csv_csv_extension x join dtb_csv c on c.id = x.csv_id
    join dtb_csv_extension e on e.id = x.csv_extension_id where ${where} order by x."rank"`, [v]).map((r) => r.項目 ?? "");
}

/** CSV種別の出力項目そのものの状態（ID・表示名・有効・並び順）を、項目ごとの1行の文字列で返す。関連の変更で変わらないことの確認用 */
export function 出力項目の属性(csvTypeId: string): string[] {
  return query(`select c.id::text || ':' || c.disp_name || ':' || c.enabled::text || ':' || c.sort_no::text as "行"
    from dtb_csv c where c.csv_type_id = $1::int order by c.id`, [csvTypeId]).map((r) => r.行 ?? "");
}

/** CSV種別の出力項目のうち、無効（出力の対象外）の項目名 */
export function 無効な出力項目名(csvTypeId: string): string[] {
  return query(`select distinct c.disp_name as "項目" from dtb_csv c where c.csv_type_id = $1::int and c.enabled = false`, [csvTypeId]).map((r) => r.項目 ?? "");
}

/** 商品コードの商品の商品ID（シードが画面で作った商品の番号を控えるための参照） */
export function 商品IDを読む(商品コード: string): string {
  const rows = query(`select distinct pc.product_id::text as "id" from dtb_product_class pc where pc.product_code = $1`, [商品コード]);
  if (rows.length !== 1) throw new Error(`商品コード ${商品コード} の商品が ${rows.length} 件（1件のはず）`);
  return rows[0].id ?? "";
}

export type 出力項目の有効状態 = { id: string; 名: string; 有効: boolean };

/** CSV種別の出力項目（画面の項目名で指定）の、いまの有効・無効（参照だけ）。名前ごとにちょうど1件であること */
export function 出力項目の有効状態を読む(csvTypeId: string, 項目名: string[]): 出力項目の有効状態[] {
  const rows = query(`select c.id::text as "id", c.disp_name as "名", c.enabled::text as "有効" from dtb_csv c
    where c.csv_type_id = $1::int and c.disp_name = any(string_to_array($2, '|')) order by c.id`, [csvTypeId, 項目名.join("|")]);
  const 結果 = rows.map((r) => ({ id: r.id ?? "", 名: r.名 ?? "", 有効: r.有効 === "true" }));
  for (const n of 項目名) {
    const k = 結果.filter((x) => x.名 === n).length;
    if (k !== 1) throw new Error(`CSV種別 ${csvTypeId} の出力項目「${n}」が ${k} 件ある（1件のはず）`);
  }
  return 結果;
}

/**
 * 共有のマスタの出力項目の有効・無効だけを書き換える（有効・無効の列だけ。並び順などは触らない）。
 * 依頼者 OK（2026-11-16）: M10-13 の 006 の前提を作るため、共有のマスタの有効・無効を書き換え、lib/shared_restore.ts の registerRestore で必ず元へ戻す。
 * 持ち主の確かめは、書く相手を指定の番号（その種別の出力項目）に限ること。
 */
export function 出力項目の有効状態を書く(what: string, csvTypeId: string, 項目: { id: string }[], 有効: boolean): void {
  if (項目.length === 0) return;
  const ids = 項目.map((x) => x.id);
  updateOwnRows(what, {
    table: "dtb_csv", key: "id", ids, set: { enabled: 有効 },
    owner: { sql: "select c.id from dtb_csv c where c.csv_type_id = $1::int and c.id::text = any(string_to_array($2, ','))", params: [csvTypeId, ids.join(",")] },
  });
}

/** 受注の配送の配送ID（配送CSVの「配送ID」で出る値。027・028・031 がシードの作った受注の配送を引く。参照だけ） */
export function 受注の配送ID(受注ID: string): string[] {
  return query(`select id::text as "id" from dtb_shipping where order_id = $1::int order by id`, [受注ID]).map((r) => r.id ?? "");
}

// ---- 在庫移動・振替CSV／在庫分割結合CSV の試験の出力項目（036・037。2026-11-30） ----
// この2種別には出力項目が1件も無く、画面にも出力項目を足す手段が無い。表示名に実行の印を付けた項目を1件だけ足し、ケースの終わりに関連ごと消す（lib/shared_restore.ts）。
const 項目の実体 = { "11": "Eccube\\Entity\\DtbStockMoveTransfer", "12": "Eccube\\Entity\\DtbStockSplitJoin" } as Record<string, string>;

/** 実行の印つきの表示名の出力項目を、CSV種別に1件足す（並び順10・有効）。足した出力項目のIDを返す */
export function 試験の出力項目を足す(what: string, csvTypeId: "11" | "12", 表示名: string): string {
  if (!表示名.includes(RUN_MARK)) throw new Error(`${what}: 表示名「${表示名}」に実行の印が無い`);
  const [id] = insertMarkedRows(what, {
    table: "dtb_csv", key: "id", markColumn: "disp_name",
    rows: [{ csv_type_id: csvTypeId, entity_name: 項目の実体[csvTypeId], field_name: "id", disp_name: 表示名, sort_no: 10, enabled: true, create_date: "now", update_date: "now" }],
  });
  if (!id) throw new Error(`${what}: 出力項目を足せなかった`);
  return id;
}

/** 試験の出力項目（実行の印つきの表示名）と、それを使う定義の出力項目の関連を消す。消した出力項目の数を返す */
export function 試験の出力項目を消す(what: string, 表示名: string): number {
  deleteChildRowsOfMarked(`${what}: 出力項目の関連`, { table: "dtb_csv_csv_extension", parentColumn: "csv_id", parent: { table: "dtb_csv", key: "id", markColumn: "disp_name" }, value: 表示名, max: 10 });
  return deleteMarkedRows(`${what}: 出力項目`, { table: "dtb_csv", markColumn: "disp_name", value: 表示名, max: 1 });
}

/** 表示名の出力項目の数（参照だけ。戻したことの確かめ） */
export function 表示名の出力項目の数(表示名: string): number {
  return Number(query(`select count(*) as "n" from dtb_csv where disp_name = $1`, [表示名])[0].n);
}
