/**
 * M04-31 棚卸計画（2026-12-02 の見直しで足したケース）の DB の参照と、E2E が作った棚卸計画だけへの書き込み。物理名はこのファイルの SQL の中にだけ書く。
 * 書き込みは lib/db_write.ts を通し、「棚卸名が M0431- で始まり、登録した作業者が M04-31 の試験管理者（m0431_admin_t）」の棚卸計画だけに限る。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

/** E2E の棚卸計画だと分かる SELECT（棚卸計画IDと棚卸名で引く） */
const 計画の持ち主 = (id: string, 棚卸名: string) => ({
  sql: `select p.id from dtb_inventory_plan p join dtb_member m on m.id = p.member_id
         where p.id = $1::int and p.name = $2 and p.name like 'M0431-%' and m.login_id = 'm0431_admin_t'`,
  params: [id, 棚卸名],
});

/** 棚卸計画の在庫反映日を入れる（画面では、差異未確認のまま在庫反映済みにできない） */
export function 計画を在庫反映済みにする(what: string, id: string, 棚卸名: string, 日時: string): void {
  updateOwnRows(what, { table: "dtb_inventory_plan", key: "id", ids: [id], set: { stock_reflectioned_date: 日時 }, owner: 計画の持ち主(id, 棚卸名) });
}

/** 棚卸計画の在庫反映日（無ければ null） */
export function 計画の在庫反映日(id: string): string | null {
  const r = query("select stock_reflectioned_date as d from dtb_inventory_plan where id = $1::int", [id])[0];
  return r ? (r.d ?? null) : null;
}

/** 商品規格の商品コードごとの、店舗・在庫区分の在庫数（無ければ null） */
export function 在庫数(商品コード: string, 店舗ID: string, 在庫区分: 1 | 2): number | null {
  const r = query(
    `select ps.stock from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id
      where pc.product_code = $1 and ps.base_info_id = $2::int and ps.stock_location_id = $3::int`, [商品コード, 店舗ID, 在庫区分],
  );
  return r.length === 1 ? Number(r[0].stock) : null;
}

export type 在庫変動履歴の行 = { 増減数: number; 在庫区分: string; 在庫変動区分: string; 登録元: string; 仕入総価格: number | null; 理由: string };

/**
 * 商品コード・店舗・在庫区分の在庫の在庫変動履歴（古い順）。仕入総価格は履歴の列ではなく、総原価の増減（変更後総原価 − 変更前総原価）と同じ値
 * （ECCUBE_HARERUYA-3614 で決定。db/m04_21_x.ts と同じ読み方）。
 */
export function 在庫変動履歴(商品コード: string, 店舗ID: string, 在庫区分: 1 | 2): 在庫変動履歴の行[] {
  return query(
    `select sh.stock_change_quantity as q, ps.stock_location_id as loc, d.child_name as detail, t.name as type,
            sh.total_cost_price_before as b, sh.total_cost_price_after as a, coalesce(sh.stock_change_reason, '') as reason, hs.source_name as source
       from dtb_stock_history sh
       join dtb_product_stock ps on ps.id = sh.product_stock_id
       join dtb_product_class pc on pc.id = ps.product_class_id
       left join mtb_stock_change_type_detail d on d.id = sh.stock_change_type_detail_id
       left join mtb_stock_change_type t on t.id = d.stock_change_type_id
       left join mtb_stock_history_source_type hs on hs.id = sh.history_source_type
      where pc.product_code = $1 and ps.base_info_id = $2::int and ps.stock_location_id = $3::int
      order by sh.id`, [商品コード, 店舗ID, 在庫区分],
  ).map((r) => ({
    増減数: Number(r.q), 在庫区分: Number(r.loc) === 1 ? "EC-CUBE" : "スマレジ",
    在庫変動区分: [r.type, r.detail].filter(Boolean).join("／"), 登録元: String(r.source ?? ""),
    仕入総価格: r.a === null || r.b === null ? null : Number(r.a) - Number(r.b), 理由: String(r.reason),
  }));
}

/** 棚卸計画の作業者（管理者のログインID）と備考 */
export function 計画の作業者と備考(id: string): { ログインID: string | null; 備考: string | null } {
  const r = query(`select m.login_id, p.memo from dtb_inventory_plan p left join dtb_member m on m.id = p.member_id where p.id = $1::int`, [id])[0];
  return { ログインID: r?.login_id ?? null, 備考: r?.memo ?? null };
}
