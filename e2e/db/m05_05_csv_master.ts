/**
 * M05-05 024（受注詳細カスタムCSVの、種別の合わない列・存在しない項目名の列が空欄になる）の、CSV出力項目のマスタの行を DB で足す・消す
 * （依頼者の方針 2026-12-01「E2E のコードからの DB 直接書き込みは実装してよい。実行の印つきの行だけ」）。
 *
 * - 項目のマスタ（CSV出力項目の表）に、表示名に実行の印を付けた行を2件足す。どちらも配送CSV（受注詳細カスタムCSV）の種別で、
 *   通常のCSV出力に出ないよう「出力しない」（enabled=false）にする（ほかの方の通常のCSVの列を増やさない）。
 *     ・種別の合わない項目: 参照する表を会員（受注・配送先のどちらでもない）にした項目（項目名は会員の姓）
 *     ・存在しない項目名: 参照する表は受注で、受注に無い項目名にした項目
 * - 定義（実行の印つきの名前。画面で作る）の出力項目に、この2件を DB でつなぐ（定義の子の行。親の定義の名前に印があるときだけ足す）。
 * - ケースの終わりに、つないだ行と足したマスタの行（表示名に印のある行）だけを消す。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { deleteChildRowsOfMarked, deleteMarkedRows, insertChildRowsBySelect, insertMarkedRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 配送CSV（受注詳細カスタムCSV）の種別の番号 */
const 配送CSVの種別 = 4;

/** 配送CSVの種別で、受注の表を参照する既存の項目の、参照する表の名前の書き方（参照だけ）。会員の表の名前は同じ書き方で作る */
function 受注の表の名前(): string {
  const r = query(
    `select entity_name as e from dtb_csv where csv_type_id = $1::int and entity_name like '%Entity%Order' and entity_name not like '%OrderItem' order by id limit 1`,
    [配送CSVの種別]);
  if (r.length === 0) throw new Error("配送CSVの種別で受注の表を参照する項目が、項目のマスタに無い");
  return String(r[0].e);
}

export type 足したマスタの行 = { 種別違いID: string; 未登録項目ID: string; 受注の表: string; 会員の表: string; 無い項目名: string };

/** 項目のマスタに、種別の合わない項目と存在しない項目名の項目を足す（表示名は印つき）。足した行の番号を返す */
export function 不一致の項目を足す(種別違いの表示名: string, 未登録の表示名: string): 足したマスタの行 {
  for (const n of [種別違いの表示名, 未登録の表示名]) if (!n.includes(RUN_MARK)) throw new Error(`表示名「${n}」に実行の印が無い`);
  const 受注の表 = 受注の表の名前();
  const 会員の表 = 受注の表.replace(/Order$/, "Customer");
  if (会員の表 === 受注の表) throw new Error(`参照する表の名前「${受注の表}」から会員の表の名前を作れない`);
  const 無い項目名 = `m0505_no_such_field_${RUN_MARK.toLowerCase()}`;
  const 並び = Number(query("select coalesce(max(sort_no), 0)::text as n from dtb_csv where csv_type_id = $1::int", [配送CSVの種別])[0]?.n ?? 0);
  const 今 = new Date().toISOString();
  const ids = insertMarkedRows("M05-05 024: CSV出力項目のマスタに、種別の合わない項目と存在しない項目名の項目を足す", {
    table: "dtb_csv", key: "id", markColumn: "disp_name",
    rows: [
      { csv_type_id: 配送CSVの種別, entity_name: 会員の表, field_name: "name01", reference_field_name: null, disp_name: 種別違いの表示名, sort_no: Math.min(並び + 1, 32_000), enabled: false, create_date: 今, update_date: 今 },
      { csv_type_id: 配送CSVの種別, entity_name: 受注の表, field_name: 無い項目名, reference_field_name: null, disp_name: 未登録の表示名, sort_no: Math.min(並び + 2, 32_000), enabled: false, create_date: 今, update_date: 今 },
    ],
  });
  if (ids.length !== 2) throw new Error(`足したマスタの行が ${ids.length} 件（2件のはず）`);
  return { 種別違いID: ids[0], 未登録項目ID: ids[1], 受注の表, 会員の表, 無い項目名 };
}

/** 定義（名前に印のある定義）の出力項目の後ろに、足したマスタの行を順につなぐ */
export function 定義に項目をつなぐ(定義ID: string, 定義の名前: string, 項目ID: string[]): number {
  if (!定義の名前.includes(RUN_MARK)) throw new Error(`定義の名前「${定義の名前}」に実行の印が無い`);
  const 名 = query("select name from dtb_csv_extension where id = $1::int", [定義ID]);
  if (名.length !== 1 || String(名[0].name) !== 定義の名前) throw new Error(`定義ID ${定義ID} の名前が「${定義の名前}」でない`);
  const 最後 = Number(query("select coalesce(max(rank), 0)::text as n from dtb_csv_csv_extension where csv_extension_id = $1::int", [定義ID])[0]?.n ?? 0);
  return insertChildRowsBySelect(`M05-05 024: 定義「${定義の名前}」の出力項目に、足したマスタの行をつなぐ`, {
    table: "dtb_csv_csv_extension", columns: ["csv_extension_id", "csv_id", "rank"],
    select: `select $1::int, c.id, $2::int + row_number() over (order by array_position(string_to_array($3, ',')::int[], c.id))::int
               from dtb_csv c where c.id = any(string_to_array($3, ',')::int[])`,
    params: [定義ID, 最後, 項目ID.join(",")], parentColumn: "csv_extension_id",
    parent: { table: "dtb_csv_extension", key: "id", markColumn: "name" }, expected: 項目ID.length,
  });
}

/** 定義の出力項目の表示名（並び順。参照だけ） */
export function 定義の出力項目の表示名(定義ID: string): string[] {
  return query(
    "select c.disp_name as n from dtb_csv_csv_extension x join dtb_csv c on c.id = x.csv_id where x.csv_extension_id = $1::int order by x.rank, c.sort_no",
    [定義ID]).map((r) => String(r.n));
}

/** 足す2件の表示名（実行の印つき）と、2件に共通の印の文字（消すときに使う） */
export const 不一致の表示名 = () => ({ 種別違い: `M0505-024-${RUN_MARK}-不一致種別`, 未登録: `M0505-024-${RUN_MARK}-未登録項目名`, 共通: `M0505-024-${RUN_MARK}-` });

/** 表示名に印の文字（値）を含むマスタの行の数（参照だけ） */
export function 足したマスタの行の数(値: string): number {
  return Number(query("select count(*)::text as n from dtb_csv where position($1 in disp_name) > 0", [値])[0]?.n ?? 0);
}

/** 足したマスタの行（表示名が値を含む行）と、それをつないだ定義の出力項目の行を消す */
export function 足したマスタの行を消す(値: string): void {
  if (!値.includes(RUN_MARK)) throw new Error(`「${値}」に実行の印が無い`);
  deleteChildRowsOfMarked("M05-05 024: 足したマスタの行をつないだ、定義の出力項目の行を消す", {
    table: "dtb_csv_csv_extension", parentColumn: "csv_id", parent: { table: "dtb_csv", key: "id", markColumn: "disp_name" }, value: 値, max: 10,
  });
  deleteMarkedRows("M05-05 024: CSV出力項目のマスタに足した行を消す", { table: "dtb_csv", markColumn: "disp_name", value: 値, max: 2 });
}
