/**
 * M05-24 出荷実績インポート（020）の確かめ（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

/** 配送先の発送日（日本時間 YYYY/MM/DD HH:MM:SS。未設定は null） */
export function 配送先の発送日(配送先ID: string): string | null {
  const r = query(`select to_char(s.shipping_date at time zone 'Asia/Tokyo', 'YYYY/MM/DD HH24:MI:SS') as d from dtb_shipping s where s.id = $1::int`, [配送先ID]);
  if (r.length !== 1) throw new Error(`配送先ID ${配送先ID} の行が ${r.length} 件`);
  return r[0].d === null || r[0].d === undefined || r[0].d === "" ? null : String(r[0].d);
}

/** 出荷完了メールの日本語の定型文（番号 25）の自動送信が有効か（読むだけ。行が無ければ null） */
export function 出荷完了メールの日本語の定型文が有効(): boolean | null {
  const r = query(`select t.is_auto_send as v from dtb_mail_template t where t.id = 25`);
  if (r.length !== 1) return null;
  return ["t", "true", "1"].includes(String(r[0].v).toLowerCase());
}
