/** F06-01 会員登録の、画面で指定できない値（DB で書く）。E2E が作った会員（実行の印つきのメール）の選手の行だけ。物理名は SQL の中だけ。 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

export function デッキ登録用ユーザーIDを書く(what: string, メール: string, 値: string): void {
  const r = query("select p.id::text as id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1 and p.deleted_at is null", [メール]);
  if (r.length !== 1) throw new Error(`${what}: 会員 ${メール} の選手が ${r.length} 人（1人のはず）`);
  updateOwnRows(what, {
    table: "dtb_player", key: "id", ids: [String(r[0].id)], set: { deck_user_id: 値 },
    owner: { sql: "select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", params: [メール] },
  });
}
