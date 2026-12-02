/** M05-01 034（納品書印刷（日本語）の国内・国外配送の受注）の DB 確認（読むだけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 国外配送区分（あり・なし）の、表示中の配送方法の先頭（IDの小さい順。無ければ null） */
export function 国外配送区分の配送方法(国外: boolean): { id: string; 名前: string } | null {
  const r = query(`select id::text as id, name from dtb_delivery where is_abroad = $1::boolean and visible = true order by id limit 1`, [国外 ? "true" : "false"]);
  return r.length === 0 ? null : { id: String(r[0].id), 名前: String(r[0].name ?? "") };
}

/** 受注（受注ID）の配送先の配送方法の国外配送区分（読むだけ。配送先が無ければ空） */
export function 受注の国外配送区分(受注ID: string): boolean[] {
  return query(`select d.is_abroad::text as a from dtb_shipping s join dtb_delivery d on d.id = s.delivery_id where s.order_id = $1::int order by s.id`, [受注ID])
    .map((r) => String(r.a) === "true");
}
