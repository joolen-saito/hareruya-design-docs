/**
 * M10-07 税率設定の、商品・商品規格に紐づく税率（商品別税率）を足す・消す DB 書き込み（2026-11-30 追加。IT-M10-07-006・028）。
 * 税率設定の画面は共通税率（商品にも商品規格にも紐づかない税率）だけを扱い、商品別税率を登録する画面が無いので、
 * E2E が画面で作った商品（商品コードに実行の印を含むもの）に紐づく税率の行だけを、lib/db_write.ts の窓口で足す。
 * 足す行は、画面で作った共通税率の行を写し、商品（と商品規格）・適用日時・税率だけを変える（列の過不足を避けるため）。
 * 物理名はこのファイルの SQL の中だけ。
 */
import { query } from "../lib/db";
import { deleteOwnRows, insertOwnRows, Owner } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 印 = `%${RUN_MARK}%`;
/** 商品の持ち主の確かめ（その商品の規格の商品コードが実行の印を含む） */
const 商品の持ち主 = (商品ID: string): Owner => ({
  sql: `select distinct pc.product_id from dtb_product_class pc where pc.product_id = $1::int and pc.product_code like $2`,
  params: [商品ID, 印],
});
/** 税率の持ち主の確かめ（紐づく商品の規格の商品コードが実行の印を含む） */
const 税率の持ち主: Owner = {
  sql: `select distinct t.id from dtb_tax_rule t join dtb_product_class pc on pc.product_id = t.product_id where t.product_id is not null and pc.product_code like $1`,
  params: [印],
};

/** 商品コードの商品ID・商品規格ID（実行の印を含む商品コードだけ） */
export function 商品と規格の番号(商品コード: string): { 商品ID: string; 規格ID: string } {
  if (!商品コード.includes(RUN_MARK)) throw new Error(`商品コード ${商品コード} が実行の印を含まない`);
  const r = query(`select pc.product_id::text as p, pc.id::text as c from dtb_product_class pc where pc.product_code = $1 order by pc.id`, [商品コード]);
  if (r.length !== 1) throw new Error(`商品コード ${商品コード} の商品規格が ${r.length} 件（1件のはず）`);
  return { 商品ID: String(r[0].p), 規格ID: String(r[0].c) };
}

/**
 * 商品（規格ID を渡せば商品規格）に紐づく税率を1件足し、足した税率IDを返す。
 * 写しの元は、画面で作った共通税率の行（元の税率ID）。適用日時は日本時間の「YYYY-MM-DD HH:MM」。
 */
export function 商品に紐づく税率を足す(what: string, a: { 元の税率ID: string; 商品ID: string; 規格ID?: string; 日時: string; 税率: number; 規則: string }): string {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(a.日時)) throw new Error(`${what}: 日時の形が違う: ${a.日時}`);
  const j = query(`select row_to_json(t)::text as j from dtb_tax_rule t where t.id = $1::int and t.product_id is null and t.product_class_id is null`, [a.元の税率ID])[0]?.j;
  if (!j) throw new Error(`${what}: 写しの元の共通税率 ${a.元の税率ID} が無い`);
  const row: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(JSON.parse(String(j)) as Record<string, unknown>)) {
    if (k === "id") continue;
    row[k] = v === null || v === undefined ? null : String(v);
  }
  const 規則 = query(`select id::text as id from mtb_rounding_type where name = $1`, [a.規則]);
  if (規則.length !== 1) throw new Error(`${what}: 課税規則「${a.規則}」が ${規則.length} 件（1件のはず）`);
  const before = new Set(紐づく税率ID(a.商品ID));
  row.product_id = a.商品ID;
  row.product_class_id = a.規格ID ?? null;
  row.apply_date = `${a.日時}:00+09:00`;
  row.tax_rate = String(a.税率);
  row.rounding_type_id = String(規則[0].id);
  insertOwnRows(what, { table: "dtb_tax_rule", parentColumn: "product_id", rows: [row], owner: 商品の持ち主(a.商品ID) });
  const added = 紐づく税率ID(a.商品ID).filter((id) => !before.has(id));
  if (added.length !== 1) throw new Error(`${what}: 足した税率が ${added.length} 件（1件のはず）`);
  return added[0];
}

/** 商品に紐づく税率ID（商品規格に紐づくものを含む。ID順） */
export function 紐づく税率ID(商品ID: string): string[] {
  return query(`select id::text as id from dtb_tax_rule where product_id = $1::int order by id`, [商品ID]).map((r) => String(r.id));
}

/** 足した商品別税率を消す（実行の印つきの商品に紐づく行だけ） */
export function 商品に紐づく税率を消す(what: string, ids: string[]): void {
  const ある = ids.filter((id) => query(`select 1 as x from dtb_tax_rule where id = $1::int`, [id]).length > 0);
  if (ある.length === 0) return;
  deleteOwnRows(what, { table: "dtb_tax_rule", key: "id", ids: ある, owner: 税率の持ち主 });
}

/** 税率IDの行があるか */
export function 税率の行があるか(id: string): boolean {
  return query(`select 1 as x from dtb_tax_rule where id = $1::int`, [id]).length > 0;
}
