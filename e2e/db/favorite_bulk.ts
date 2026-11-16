/**
 * お気に入りの登録上限（100件）を確かめるケース（F03-08・F06-09）の前提を DB で整える（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * - 百件前後のお気に入りを画面で1件ずつ押して作ると時間がかかるので、E2E が画面で作った会員（実行の印つきのメール）の選手を親に、
 *   E2E が画面で作った印つきの商品へのお気に入りの行を DB で足す（作った会員の行だけ）。
 * - 物理名は SQL の中だけ。
 */
import { query } from "../lib/db";
import { insertOwnRows } from "../lib/db_write";

/** 印つきの商品コードの商品ID・商品規格ID（商品コード → 番号）。1件でない商品コードがあれば止める */
export function 印つき商品の番号(商品コード: string[]): Map<string, { 商品ID: string; 規格ID: string }> {
  const rows = query(
    "select pc.product_code as code, pc.product_id::text as pid, pc.id::text as cid from dtb_product_class pc where pc.product_code = any(string_to_array($1, ',')) and pc.visible = true",
    [商品コード.join(",")]);
  const out = new Map<string, { 商品ID: string; 規格ID: string }>();
  for (const c of 商品コード) {
    const hit = rows.filter((r) => r.code === c);
    if (hit.length !== 1) throw new Error(`商品コード ${c} の商品規格が ${hit.length} 件（1件のはず）`);
    out.set(c, { 商品ID: String(hit[0].pid), 規格ID: String(hit[0].cid) });
  }
  return out;
}

const 選手の持ち主 = (メール: string) => ({ sql: "select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", params: [メール] });

/** 会員（印つきのメール）の選手に、商品（日本語）へのお気に入りを足す */
export function お気に入りを足す(what: string, メール: string, 商品ID: string[]): void {
  const p = query("select p.id::text as id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", [メール]);
  if (p.length !== 1) throw new Error(`${what}: 会員 ${メール} の選手が ${p.length} 人（1人のはず）`);
  const lang = query("select id::text as id from mtb_language where code = 'JP'");
  if (lang.length !== 1) throw new Error(`${what}: 言語 JP が見つからない`);
  const now = Date.now();
  insertOwnRows(what, {
    table: "dtb_favorite_product", parentColumn: "player_id",
    rows: 商品ID.map((id, i) => ({ product_id: id, player_id: String(p[0].id), language_id: String(lang[0].id), create_date: new Date(now - (商品ID.length - i) * 1000).toISOString() })),
    owner: 選手の持ち主(メール),
  });
}

/** メールアドレスの会員・選手の数（会員は本会員・仮会員を問わない） */
export function メールの会員と選手の数(メール: string): { 会員: number; 選手: number } {
  const c = query("select count(*)::text as n from dtb_customer where email = $1", [メール]);
  const p = query("select count(*)::text as n from dtb_player where email = $1", [メール]);
  return { 会員: Number(c[0]?.n ?? 0), 選手: Number(p[0]?.n ?? 0) };
}
