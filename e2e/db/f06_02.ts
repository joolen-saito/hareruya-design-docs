/** F06-02 本会員登録のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 秘密鍵を持つ会員の数（削除されたものを含めて数える） */
export function 秘密鍵を持つ会員数(秘密鍵: string): number {
  return Number(query(`select count(*) as n from dtb_customer where secret_key = $1`, [秘密鍵])[0].n);
}

// ---- 2026-11-16 追加（005・006） ----
import { updateOwnRows } from "../lib/db_write";

/** E2E が作った仮会員（印つきのメール）の選手情報に、スマレジIDを書く（画面にスマレジIDを指定する欄が無い） */
export function スマレジIDを書く(what: string, メール: string, スマレジID: string): void {
  const r = query(`select p.id::text as id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1`, [メール]);
  if (r.length !== 1) throw new Error(`${what}: 会員 ${メール} の選手情報が ${r.length} 件（1件のはず）`);
  updateOwnRows(what, {
    table: "dtb_player", key: "id", ids: [String(r[0].id)], set: { smaregi_id: スマレジID },
    owner: { sql: "select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", params: [メール] },
  });
}

/** メールアドレスの会員の、会員ステータスの名前（無ければ空） */
export function 会員のステータス(メール: string): string {
  return String(query(`select s.name as n from dtb_customer c join mtb_customer_status s on s.id = c.customer_status_id where c.email = $1`, [メール])[0]?.n ?? "");
}
