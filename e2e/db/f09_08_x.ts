/**
 * F09-08 デッキ一括購入の、画面で作れない前提を DB で整える（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名は SQL の中だけ。
 * - 限定公開用の値: デッキ編集画面に欄が無い。E2E が作ったデッキ（実行の印つきのデッキ名）の行だけに書く。
 * - プレイヤーを持たない会員: 会員登録と同時に作られるプレイヤーを、E2E が作った会員（実行の印つきのメール）から外す。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

export function 限定公開の値を書く(what: string, デッキID: string, デッキ名: string, 値: string): void {
  updateOwnRows(what, { table: "dtb_deck", key: "id", ids: [デッキID], set: { display_token: 値 }, owner: { sql: "select d.id from dtb_deck d where d.deck_name = $1", params: [デッキ名] } });
}

export function 会員からプレイヤーを外す(what: string, メール: string): void {
  const r = query("select p.id::text as id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", [メール]);
  if (r.length === 0) throw new Error(`${what}: 会員 ${メール} のプレイヤーが無い`);
  updateOwnRows(what, {
    table: "dtb_player", key: "id", ids: r.map((x) => String(x.id)), set: { customer_id: null },
    owner: { sql: "select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", params: [メール] },
  });
}

/** デッキIDのデッキがあるか（参照だけ） */
export function デッキがあるか(デッキID: string): boolean {
  return query("select 1 from dtb_deck where id = $1::int", [デッキID]).length > 0;
}

// ---- 2026-11-16 追加（028・059） ----
import { RUN_MARK } from "../lib/run_marker";

/** E2E が作った商品（商品コードに実行の印が入っている規格を持つ商品）の持ち主の確かめ */
const 商品の持ち主 = { sql: "select pc.product_id from dtb_product_class pc where pc.product_code like $1", params: [`%${RUN_MARK}%`] as (string | number)[] };

/** 商品を「削除済み」にする（商品の公開状態を廃止にする。管理画面の商品の削除と同じ状態）。E2E が作った商品だけ */
export function 商品を削除済みにする(what: string, 商品ID: string): void {
  updateOwnRows(what, { table: "dtb_product", key: "id", ids: [商品ID], set: { product_status_id: 3 }, owner: 商品の持ち主 });
}

/** 商品・規格・デッキの更新日時を 値（「2026-01-01 00:00:00+09」の形）にする。E2E が作った行だけ */
export function 更新日時を書く(what: string, v: { 商品ID: string; 規格ID: string; デッキID: string; デッキ名: string; 値: string }): void {
  updateOwnRows(`${what}（商品）`, { table: "dtb_product", key: "id", ids: [v.商品ID], set: { update_date: v.値 }, owner: 商品の持ち主 });
  updateOwnRows(`${what}（規格）`, { table: "dtb_product_class", key: "id", ids: [v.規格ID], set: { update_date: v.値 }, owner: { sql: "select pc.id from dtb_product_class pc where pc.product_code like $1", params: [`%${RUN_MARK}%`] } });
  updateOwnRows(`${what}（デッキ）`, { table: "dtb_deck", key: "id", ids: [v.デッキID], set: { update_date: v.値 }, owner: { sql: "select d.id from dtb_deck d where d.deck_name = $1", params: [v.デッキ名] } });
}

export type 永続化の値 = { 在庫: string; 販売価格: string; 規格の更新日時: string; 商品名: string; 商品の更新日時: string; デッキの更新日時: string };
/**
 * 規格・商品・デッキの、在庫数・販売価格・更新日時・商品名（日本時間「YYYY-MM-DD HH24:MI:SS」）。
 * 在庫数は、その規格の在庫の行（店舗ごと）を合計した数（2026-12-02: 先頭の1行だけを読み、在庫を入れた店舗でない行の 0 を読んでいた。IT-F09-08-059）
 */
export function 永続化の値(規格ID: string, 商品ID: string, デッキID: string): 永続化の値 {
  const t = (c: string) => `to_char(${c} at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS')`;
  const pc = query(`select pc.price02::text as p, ${t("pc.update_date")} as u, (select coalesce(sum(ps.stock), 0)::text from dtb_product_stock ps where ps.product_class_id = pc.id) as s from dtb_product_class pc where pc.id = $1::int`, [規格ID])[0] ?? {};
  const pr = query(`select p.name as n, ${t("p.update_date")} as u from dtb_product p where p.id = $1::int`, [商品ID])[0] ?? {};
  const dk = query(`select ${t("d.update_date")} as u from dtb_deck d where d.id = $1::int`, [デッキID])[0] ?? {};
  return { 在庫: String(pc.s ?? ""), 販売価格: String(pc.p ?? ""), 規格の更新日時: String(pc.u ?? ""), 商品名: String(pr.n ?? ""), 商品の更新日時: String(pr.u ?? ""), デッキの更新日時: String(dk.u ?? "") };
}
/** デッキの件数とデッキIDの一覧（削除されていないもの。IDの順） */
export function デッキの一覧(): { 件数: number; ID: string[] } {
  const ids = query(`select d.id::text as id from dtb_deck d where d.deleted_at is null order by d.id`).map((r) => String(r.id));
  return { 件数: ids.length, ID: ids };
}
