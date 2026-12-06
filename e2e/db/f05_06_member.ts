/**
 * F05-06 ネット買取買取手続き～完了のシードで、E2E が作った会員へ書き足す（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 物理名はこのファイルの SQL の中にだけ書く。書き足しは lib/db_write.ts を通し、持ち主（実行の印つきの試験会員のメールアドレス）を確かめてから書く。
 */
import { Owner, updateOwnRows } from "../lib/db_write";

const 会員の持ち主 = (メール: string): Owner => ({ sql: `select c.id from dtb_customer c where c.email = $1`, params: [メール] });

/** 会員の住所3を書く（日本の会員情報登録画面に住所3の入力欄が無いため。2026-12-02 IT-F05-06-009・055） */
export function 会員の住所3を書く(what: string, 会員ID: string, メール: string, 住所3: string): void {
  updateOwnRows(what, { table: "dtb_customer", key: "id", ids: [会員ID], set: { addr03: 住所3 }, owner: 会員の持ち主(メール) });
}
