/**
 * F03-02 の「他のバージョン」の102件の商品（S-F03-02-OTHER-VERSIONS）の、画面で1件ずつ行うと時間のかかる設定を DB で行う
 * （依頼者の方針 2026-12-01「E2E のコードからの DB 直接書き込みは実装してよい。実行の印つきの行だけ」）。
 *
 * - 商品はグッズ商品CSV登録（画面）で作る。ここでは、その印つきの商品にだけ書く（商品コードがこの実行の印で終わる商品規格の商品）。
 * - 商品のカード指定: 商品登録編集の「カード指定 >」で保存したときと同じく、商品のカード詳細と、カード詳細のカードセットを商品に入れる。
 * - 規格の公開: 取込で作られた規格が公開でなければ、公開ステータスを公開にする。
 * - 本店の在庫: 本店・EC-CUBE の在庫の行の在庫数を書く（在庫編集の入庫と承認の代わり）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 印 = () => `%-${RUN_MARK}`;
const 商品の持ち主 = () => ({ sql: "select p.id from dtb_product p join dtb_product_class pc on pc.product_id = p.id where pc.product_code like $1", params: [印()] });
const 規格の持ち主 = () => ({ sql: "select id from dtb_product_class where product_code like $1", params: [印()] });
const 在庫の持ち主 = () => ({ sql: "select ps.id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id where pc.product_code like $1", params: [印()] });

export type 取り込んだ規格 = { 商品ID: string; 商品規格ID: string; 公開: boolean };

/** 商品コード（印つき）ごとの、取込で作られた商品規格（1商品に1規格のはず） */
export function 取り込んだ規格(商品コード: string[]): Map<string, 取り込んだ規格> {
  const rows = query(
    `select pc.product_code as c, pc.product_id::text as p, pc.id::text as k, (pc.product_status_id = 1)::text as pub
       from dtb_product_class pc where pc.product_code = any(string_to_array($1, ',')) and pc.visible order by pc.id`,
    [商品コード.join(",")]);
  const out = new Map<string, 取り込んだ規格>();
  for (const r of rows) {
    const c = String(r.c);
    if (out.has(c)) throw new Error(`商品コード ${c} の商品規格が2件以上ある`);
    out.set(c, { 商品ID: String(r.p), 商品規格ID: String(r.k), 公開: ["t", "true"].includes(String(r.pub)) });
  }
  const 無い = 商品コード.filter((c) => !out.has(c));
  if (無い.length) throw new Error(`取り込んだはずの商品規格が無い: ${無い.slice(0, 5).join("・")}${無い.length > 5 ? ` ほか ${無い.length - 5} 件` : ""}`);
  return out;
}

/** 印つきの商品に、カード詳細と、そのカード詳細のカードセットを入れる（商品登録編集の「カード指定 >」で保存したときと同じ値） */
export function 商品にカードを付ける(what: string, 商品ID: string[], カード詳細ID: string): void {
  if (商品ID.length === 0) return;
  const cs = query("select cardset_id::text as c from mtb_card_detail where id = $1::int", [カード詳細ID])[0];
  if (!cs) throw new Error(`${what}: カード詳細 ${カード詳細ID} が無い`);
  updateOwnRows(what, {
    table: "dtb_product", key: "id", ids: 商品ID, set: { card_detail_id: カード詳細ID, cardset_id: cs.c === null || cs.c === "" ? null : String(cs.c), update_date: new Date().toISOString() },
    owner: 商品の持ち主(),
  });
}

/** 印つきの商品規格を公開にする */
export function 規格を公開にする(what: string, 商品規格ID: string[]): void {
  if (商品規格ID.length === 0) return;
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: 商品規格ID, set: { product_status_id: 1 }, owner: 規格の持ち主() });
}

/** 印つきの商品規格の、本店・EC-CUBE の在庫数を書く。行が無い規格があれば止める */
export function 本店の在庫を書く(what: string, 商品規格ID: string[], 在庫数: number): void {
  if (商品規格ID.length === 0) return;
  const rows = query(
    "select ps.id::text as id, ps.product_class_id::text as k from dtb_product_stock ps where ps.product_class_id = any(string_to_array($1, ',')::int[]) and ps.base_info_id = 1 and ps.stock_location_id = 1",
    [商品規格ID.join(",")]);
  const 行のある規格 = new Set(rows.map((r) => String(r.k)));
  const 無い = 商品規格ID.filter((k) => !行のある規格.has(k));
  if (無い.length) throw new Error(`${what}: 本店・EC-CUBE の在庫の行が無い商品規格がある（${無い.slice(0, 5).join("・")}）`);
  if (rows.length !== 商品規格ID.length) throw new Error(`${what}: 本店・EC-CUBE の在庫の行が商品規格の数と合わない（${rows.length} 行・${商品規格ID.length} 規格）`);
  updateOwnRows(what, { table: "dtb_product_stock", key: "id", ids: rows.map((r) => String(r.id)), set: { stock: 在庫数 }, owner: 在庫の持ち主() });
}
