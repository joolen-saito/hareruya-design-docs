/**
 * M04-31 の「店舗A・EC-CUBE の棚卸計画が0件」の前提のために、E2E が作った棚卸計画だけを消す
 * （依頼者決定 2026-12-07「3-aはおすすめ」・判断待ち32番「シードの頭で、試験支店の印つきの棚卸計画を DB から消す（E2E の行だけ）」）。
 * 棚卸計画を消す画面が無いので DB で消す。消すのは、名前が「M0431-」で始まり、E2E の M04-31 の管理者（ログインID が m0431・rc0431 で始まる）が作った行だけ。
 * 明細の編集履歴 → 明細 → 棚卸計画の順に、lib/db_write の deleteOwnRows で消す（持ち主の確かめに当たる行だけ・件数が合うときだけ確定）。
 */
import { query } from "../lib/db";
import { deleteOwnRows } from "../lib/db_write";

/** E2E が作った棚卸計画（店舗・在庫区分 1=EC-CUBE で絞る） */
const 持ち主の計画 = `select p.id from dtb_inventory_plan p join dtb_member m on m.id = p.member_id
  where p.base_info_id::text = $1 and p.stock_location_id = 1 and p.name like 'M0431-%' and m.login_id ~ '^(m0431|rc0431)'`;
const 持ち主の明細 = `select d.id from dtb_inventory_plan_detail d where d.inventory_plan_id in (${持ち主の計画})`;
const 持ち主の履歴 = `select h.id from dtb_inventory_plan_detail_edit_history h where h.inventory_plan_detail_id in (${持ち主の明細})`;

const ids = (sql: string, storeId: string) => query(sql, [storeId]).map((r) => String(r.id));

/** 店舗の EC-CUBE の棚卸計画のうち、E2E のものを消す。消した件数（計画・明細・履歴）を返す。E2E のもの以外が残れば、呼ぶ側の0件の確かめで止まる */
export function E2Eの棚卸計画を消す(what: string, storeId: string): { 計画: number; 明細: number; 履歴: number } {
  const 履歴 = ids(持ち主の履歴, storeId);
  if (履歴.length) deleteOwnRows(`${what}（明細の編集履歴）`, { table: "dtb_inventory_plan_detail_edit_history", key: "id", ids: 履歴, owner: { sql: 持ち主の履歴, params: [storeId] } });
  const 明細 = ids(持ち主の明細, storeId);
  if (明細.length) deleteOwnRows(`${what}（明細）`, { table: "dtb_inventory_plan_detail", key: "id", ids: 明細, owner: { sql: 持ち主の明細, params: [storeId] } });
  const 計画 = ids(持ち主の計画, storeId);
  if (計画.length) deleteOwnRows(`${what}（棚卸計画）`, { table: "dtb_inventory_plan", key: "id", ids: 計画, owner: { sql: 持ち主の計画, params: [storeId] } });
  return { 計画: 計画.length, 明細: 明細.length, 履歴: 履歴.length };
}
