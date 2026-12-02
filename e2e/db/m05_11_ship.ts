/**
 * M05-11 受注情報編集の、配送先が2件の受注を作るための DB 書き込み（2026-11-28 追加。IT-M05-11-050・226。2026-11-30 に 228・232・234・237 で使う）。
 * フロントのご注文手続きに「お届け先の複数指定」の導線が無いので、画面で作った E2E の受注（実行の印つきの商品の明細を持つもの）の
 * 配送先を写して2件目を足し、商品の明細を2件目の配送先へ数量で分ける（明細の行を写して足し、元の行の数量と総原価を減らす）。
 * 書くのは lib/db_write.ts の窓口だけ（持ち主の確かめ＝その受注・明細の商品コードが実行の印を含むこと）。物理名はこのファイルの SQL の中だけ。
 */
import { query } from "../lib/db";
import { insertOwnRows, updateOwnRows, Owner } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { 受注の配送先ID } from "./m05_09";

const 受注の持ち主 = (受注ID: string): Owner => ({
  sql: `select distinct o.id from dtb_order o join dtb_order_item i on i.order_id = o.id where o.id = $1::int and i.product_code like $2`,
  params: [受注ID, `%${RUN_MARK}%`],
});
const 明細の持ち主 = (明細ID: string): Owner => ({
  sql: `select i.id from dtb_order_item i where i.id = $1::int and i.product_code like $2`,
  params: [明細ID, `%${RUN_MARK}%`],
});

function 行を読む(sql: string, params: string[]): Record<string, string | null> {
  const j = query(sql, params)[0]?.j;
  if (!j) throw new Error(`DBの行を読めない（${params.join("・")}）`);
  const row: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(JSON.parse(String(j)) as Record<string, unknown>)) {
    if (k === "id") continue;
    row[k] = v === null || v === undefined ? null : typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return row;
}

/**
 * 受注の1件目の配送先を写して2件目の配送先を足し、商品コードの明細のうち 分ける数量 を2件目へ移す。足した配送先IDを返す。
 * 元の明細の数量・総原価は、移した分だけ減らす（総原価は数量で按分）。
 */
export function 二件目の配送先へ分ける(what: string, 受注ID: string, 商品コード: string, 分ける数量: number, 姓: string, 足した配送先ID?: string): string {
  if (!商品コード.includes(RUN_MARK)) throw new Error(`${what}: 商品コード ${商品コード} が実行の印を含まない`);
  let added: string[];
  if (足した配送先ID) {
    // 2件目の配送先は足してある（同じ受注の2つ目の商品を、同じ2件目の配送先へ分けるとき）
    const now = 受注の配送先ID(受注ID);
    if (now.length !== 2 || !now.includes(足した配送先ID)) throw new Error(`${what}: 受注 ${受注ID} の配送先 ${now.join("・")} に 2件目の配送先 ${足した配送先ID} が無い`);
    added = [足した配送先ID];
  } else {
    const before = 受注の配送先ID(受注ID);
    if (before.length !== 1) throw new Error(`${what}: 受注 ${受注ID} の配送先が ${before.length} 件（1件のはず）`);
    const s = 行を読む(`select row_to_json(s)::text as j from dtb_shipping s where s.id = $1::int and s.order_id = $2::int`, [before[0], 受注ID]);
    s.name01 = 姓;
    insertOwnRows(`${what}: 2件目の配送先`, { table: "dtb_shipping", parentColumn: "order_id", rows: [s], owner: 受注の持ち主(受注ID) });
    added = 受注の配送先ID(受注ID).filter((id) => !before.includes(id));
    if (added.length !== 1) throw new Error(`${what}: 足した配送先が ${added.length} 件（1件のはず）`);
  }
  const items = query(`select i.id::text as id, i.quantity::text as q, coalesce(i.total_cost, 0)::text as c from dtb_order_item i
    where i.order_id = $1::int and i.product_code = $2 and i.order_item_type_id = 1 and i.shipping_id <> $3::int order by i.id`, [受注ID, 商品コード, added[0]]);
  if (items.length !== 1) throw new Error(`${what}: 受注 ${受注ID} の商品 ${商品コード} の明細が ${items.length} 件（1件のはず）`);
  const 元の数量 = Number(items[0].q), 元の総原価 = Number(items[0].c);
  if (!(分ける数量 >= 1 && 分ける数量 < 元の数量)) throw new Error(`${what}: 分ける数量 ${分ける数量} が明細の数量 ${元の数量} に合わない`);
  const 移す総原価 = Math.round((元の総原価 * 分ける数量) / 元の数量);
  const it = 行を読む(`select row_to_json(i)::text as j from dtb_order_item i where i.id = $1::int`, [items[0].id!]);
  it.shipping_id = added[0]; it.quantity = String(分ける数量); it.total_cost = String(移す総原価);
  insertOwnRows(`${what}: 2件目の配送先の明細`, { table: "dtb_order_item", parentColumn: "order_id", rows: [it], owner: 受注の持ち主(受注ID) });
  updateOwnRows(`${what}: 1件目の配送先の明細の数量`, {
    table: "dtb_order_item", key: "id", ids: [items[0].id!],
    set: { quantity: 元の数量 - 分ける数量, total_cost: 元の総原価 - 移す総原価 }, owner: 明細の持ち主(items[0].id!),
  });
  return added[0];
}

/** 受注の、商品コードの明細の配送先ごとの数量（配送先ID順） */
export function 配送先ごとの数量(受注ID: string, 商品コード: string): { 配送先ID: string; 数量: number }[] {
  return query(`select coalesce(i.shipping_id::text, '') as s, i.quantity::text as q from dtb_order_item i
    where i.order_id = $1::int and i.product_code = $2 and i.order_item_type_id = 1 order by i.shipping_id, i.id`, [受注ID, 商品コード])
    .map((r) => ({ 配送先ID: r.s!, 数量: Number(r.q) }));
}
