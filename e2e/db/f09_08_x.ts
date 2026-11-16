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
