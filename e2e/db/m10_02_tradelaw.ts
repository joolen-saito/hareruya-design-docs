/** M10-02 特定商取引法の DB 確認（参照だけ）。本店（モールの店舗基本情報＝店舗ID 1）の特定商取引法の行。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 名称がその値の行の説明（行が無ければ null。同じ名称の行が2行以上なら止める） */
export function 特定商取引法の説明(名称: string): string | null {
  const r = query(`select coalesce(description, '') as d from dtb_tradelaw where base_info_id = 1 and name = $1`, [名称]);
  if (r.length > 1) throw new Error(`特定商取引法に名称「${名称}」の行が ${r.length} 行ある`);
  return r.length ? String(r[0].d) : null;
}
