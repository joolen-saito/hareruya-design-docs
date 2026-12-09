/**
 * M04-31 棚卸計画の 2026-12-09 の追加分（一覧・CSV出力・棚卸在庫確認・在庫反映の残りのケース）の DB の参照と、E2E が作った行だけへの書き込み。
 * 物理名はこのファイルの SQL の中にだけ書く。書き込みは lib/db_write.ts を通し、次の行だけに限る（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * - 棚卸計画・棚卸詳細・在庫確認登録履歴: 棚卸名が「M0431-」で始まり、計画の作業者が E2E の M04-31 の管理者（ログインID が m0431・rc0431 で始まる）のもの。
 * - 商品規格・商品在庫・在庫変動履歴: 商品コードが「M0431」で始まり、この実行の印（RUN_MARK）を含むもの（グッズ商品CSV登録で E2E が作った商品）。
 */
import { query } from "../lib/db";
import { deleteOwnRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 持ち主の計画の条件 = "p.name like 'M0431-%' and m.login_id ~ '^(m0431|rc0431)'";

const 計画の持ち主 = (id: string, 棚卸名: string) => ({
  sql: `select p.id from dtb_inventory_plan p join dtb_member m on m.id = p.member_id where p.id = $1::int and p.name = $2 and ${持ち主の計画の条件}`,
  params: [id, 棚卸名],
});
const 明細の持ち主 = (id: string, 棚卸名: string) => ({
  sql: `select d.id from dtb_inventory_plan_detail d join dtb_inventory_plan p on p.id = d.inventory_plan_id join dtb_member m on m.id = p.member_id
         where p.id = $1::int and p.name = $2 and ${持ち主の計画の条件}`,
  params: [id, 棚卸名],
});
const 履歴の持ち主 = (id: string, 棚卸名: string) => ({
  sql: `select h.id from dtb_inventory_plan_detail_edit_history h join dtb_inventory_plan_detail d on d.id = h.inventory_plan_detail_id
         join dtb_inventory_plan p on p.id = d.inventory_plan_id join dtb_member m on m.id = p.member_id
         where p.id = $1::int and p.name = $2 and ${持ち主の計画の条件}`,
  params: [id, 棚卸名],
});
/** この実行で E2E が作った商品の商品コードか（「M0431」で始まり、実行の印を含む） */
function 自分の商品コード(code: string): void {
  if (!code.startsWith("M0431") || !code.includes(RUN_MARK)) throw new Error(`商品コード ${code} は、この実行で E2E が作った商品のものではない（M0431 で始まり印 ${RUN_MARK} を含むはず）`);
}
const 規格の持ち主 = (code: string) => ({
  sql: "select pc.id from dtb_product_class pc where pc.product_code = $1 and pc.product_code like 'M0431%' and strpos(pc.product_code, $2) > 0",
  params: [code, RUN_MARK],
});

/** 棚卸計画の日時・在庫反映中の印を書く（画面では過去の日時・処理中の状態を作れない） */
export function 計画の値を書く(what: string, id: string, 棚卸名: string, v: { 作成日時?: string; 更新日時?: string; 在庫反映日時?: string; 在庫反映中?: boolean }): void {
  const set: Record<string, string | boolean> = {};
  if (v.作成日時) set.create_date = v.作成日時;
  if (v.更新日時) set.update_date = v.更新日時;
  if (v.在庫反映日時) set.stock_reflectioned_date = v.在庫反映日時;
  if (v.在庫反映中 !== undefined) set.reflecting_flg = v.在庫反映中;
  updateOwnRows(what, { table: "dtb_inventory_plan", key: "id", ids: [id], set, owner: 計画の持ち主(id, 棚卸名) });
}

/** 棚卸計画の棚卸詳細の番号（商品コードで引く） */
export function 明細の番号(計画ID: string, 商品コード: string): string {
  const r = query(
    `select d.id from dtb_inventory_plan_detail d join dtb_product_stock ps on ps.id = d.product_stock_id join dtb_product_class pc on pc.id = ps.product_class_id
      where d.inventory_plan_id = $1::int and pc.product_code = $2`, [計画ID, 商品コード]);
  if (r.length !== 1) throw new Error(`棚卸計画 ${計画ID} の商品コード ${商品コード} の棚卸詳細が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
}

/** 棚卸詳細の日時を書く（作成日時・最終更新日・在庫反映日） */
export function 明細の値を書く(what: string, 計画ID: string, 棚卸名: string, 明細ID: string, v: { 作成日時?: string; 更新日時?: string; 在庫反映日時?: string }): void {
  const set: Record<string, string> = {};
  if (v.作成日時) set.create_date = v.作成日時;
  if (v.更新日時) set.update_date = v.更新日時;
  if (v.在庫反映日時) set.stock_reflectioned_date = v.在庫反映日時;
  updateOwnRows(what, { table: "dtb_inventory_plan_detail", key: "id", ids: [明細ID], set, owner: 明細の持ち主(計画ID, 棚卸名) });
}

/** 棚卸詳細の在庫確認登録履歴の番号（古い順） */
export function 確認履歴の番号(明細ID: string): string[] {
  return query("select id from dtb_inventory_plan_detail_edit_history where inventory_plan_detail_id = $1::int order by id", [明細ID]).map((r) => String(r.id));
}

/** 在庫確認登録履歴の登録日時を書く */
export function 確認履歴の日時を書く(what: string, 計画ID: string, 棚卸名: string, 履歴ID: string, 日時: string): void {
  updateOwnRows(what, { table: "dtb_inventory_plan_detail_edit_history", key: "id", ids: [履歴ID], set: { create_date: 日時 }, owner: 履歴の持ち主(計画ID, 棚卸名) });
}

export type 変動の行 = { id: string; 前: number; 後: number; 理由: string };
/** 商品コード・店舗・在庫区分（1=EC-CUBE、2=スマレジ）の在庫変動履歴（古い順） */
export function 在庫変動履歴の行(商品コード: string, 店舗ID: string, 在庫区分: 1 | 2): 変動の行[] {
  return query(
    `select sh.id, sh.old_stock, sh.stock, coalesce(sh.stock_change_reason, '') as reason from dtb_stock_history sh
       join dtb_product_stock ps on ps.id = sh.product_stock_id join dtb_product_class pc on pc.id = ps.product_class_id
      where pc.product_code = $1 and ps.base_info_id = $2::int and ps.stock_location_id = $3::int order by sh.id`, [商品コード, 店舗ID, 在庫区分],
  ).map((r) => ({ id: String(r.id), 前: Number(r.old_stock), 後: Number(r.stock), 理由: String(r.reason) }));
}

/** E2E が作った商品の在庫変動履歴の登録日時を書く（画面では過去の日時の履歴を作れない） */
export function 在庫変動履歴の日時を書く(what: string, 商品コード: string, 履歴ID: string, 日時: string): void {
  自分の商品コード(商品コード);
  updateOwnRows(what, {
    table: "dtb_stock_history", key: "id", ids: [履歴ID], set: { create_date: 日時 },
    owner: {
      sql: `select sh.id from dtb_stock_history sh join dtb_product_stock ps on ps.id = sh.product_stock_id join dtb_product_class pc on pc.id = ps.product_class_id
             where pc.product_code = $1 and pc.product_code like 'M0431%' and strpos(pc.product_code, $2) > 0`,
      params: [商品コード, RUN_MARK],
    },
  });
}

/**
 * E2E が作った商品の、店舗・在庫区分の商品在庫の行を消す（「その店舗・在庫区分の在庫が無い」状態。グッズ商品CSV登録は全店舗・両在庫区分に在庫0の行を作り、画面では消せない）。
 * 消すのは、在庫が0で在庫変動履歴の無い行だけ。
 */
export function 在庫の行を消す(what: string, 商品コード: string, 店舗ID: string, 在庫区分: 1 | 2): void {
  自分の商品コード(商品コード);
  const owner = {
    sql: `select ps.id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id
           where pc.product_code = $1 and pc.product_code like 'M0431%' and strpos(pc.product_code, $2) > 0
             and ps.base_info_id = $3::int and ps.stock_location_id = $4::int and ps.stock = 0
             and not exists (select 1 from dtb_stock_history sh where sh.product_stock_id = ps.id)`,
    params: [商品コード, RUN_MARK, 店舗ID, 在庫区分],
  };
  const ids = query(owner.sql, owner.params).map((r) => String(r.id));
  if (ids.length !== 1) throw new Error(`${what}: ${商品コード} の店舗ID ${店舗ID}・在庫区分 ${在庫区分} の在庫の行（在庫0・在庫変動履歴なし）が ${ids.length} 件（1件のはず）`);
  deleteOwnRows(what, { table: "dtb_product_stock", key: "id", ids, owner });
}

/** 商品在庫の行があるか */
export function 在庫の行がある(商品コード: string, 店舗ID: string, 在庫区分: 1 | 2): boolean {
  return query(
    `select ps.id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id
      where pc.product_code = $1 and ps.base_info_id = $2::int and ps.stock_location_id = $3::int`, [商品コード, 店舗ID, 在庫区分]).length > 0;
}

/** E2E が作った商品規格の商品コードを書き換える（同じ商品コードの商品規格を2つ作るため。画面とCSVは重複を断る） */
export function 規格の商品コードを書く(what: string, いまの商品コード: string, 新しい商品コード: string): void {
  自分の商品コード(いまの商品コード);
  自分の商品コード(新しい商品コード);
  const ids = query(規格の持ち主(いまの商品コード).sql, 規格の持ち主(いまの商品コード).params).map((r) => String(r.id));
  if (ids.length !== 1) throw new Error(`${what}: 商品コード ${いまの商品コード} の商品規格が ${ids.length} 件（1件のはず）`);
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids, set: { product_code: 新しい商品コード }, owner: 規格の持ち主(いまの商品コード) });
}

/** E2E が作った商品規格の状態（カードの状態）を書き換える（グッズ商品CSV登録は状態を一律ニアミントで作り、画面に変える欄が無い） */
export function 規格の状態を書く(what: string, 商品コード: string, 状態コード: string): void {
  自分の商品コード(商品コード);
  const c = query("select id from mtb_card_condition where code = $1", [状態コード]);
  if (c.length !== 1) throw new Error(`状態コード ${状態コード} が状態のマスタに無い`);
  const ids = query(規格の持ち主(商品コード).sql, 規格の持ち主(商品コード).params).map((r) => String(r.id));
  if (ids.length !== 1) throw new Error(`${what}: 商品コード ${商品コード} の商品規格が ${ids.length} 件（1件のはず）`);
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids, set: { card_condition_id: String(c[0].id) }, owner: 規格の持ち主(商品コード) });
}

/** 言語の番号（言語コードで引く。グッズ商品CSVの言語(ID)の列に入れる） */
export function 言語の番号(言語コード: string): string {
  const r = query("select id from mtb_language where code = $1", [言語コード]);
  if (r.length !== 1) throw new Error(`言語コード ${言語コード} が言語のマスタに無い`);
  return String(r[0].id);
}

/** 商品規格の言語コードと状態コード */
export function 規格の言語と状態(商品コード: string): { 言語: string; 状態: string }[] {
  return query(
    `select l.code as lang, c.code as cond from dtb_product_class pc left join mtb_language l on l.id = pc.language_id
       left join mtb_card_condition c on c.id = pc.card_condition_id where pc.product_code = $1 order by pc.id`, [商品コード],
  ).map((r) => ({ 言語: String(r.lang ?? ""), 状態: String(r.cond ?? "") }));
}

/** 棚卸計画IDの棚卸計画があるか */
export function 計画がある(id: string): boolean {
  return query("select id from dtb_inventory_plan where id = $1::int", [id]).length > 0;
}

/** 棚卸計画の作業者（名前）と在庫反映日・在庫反映中の印 */
export function 計画の反映の値(id: string): { 作業者名: string | null; 在庫反映日: string | null; 在庫反映中: boolean | null } {
  const r = query(`select m.name, p.stock_reflectioned_date as d, p.reflecting_flg as f from dtb_inventory_plan p left join dtb_member m on m.id = p.member_id where p.id = $1::int`, [id])[0];
  return { 作業者名: r?.name ?? null, 在庫反映日: r?.d ?? null, 在庫反映中: r ? String(r.f) === "true" : null };
}
