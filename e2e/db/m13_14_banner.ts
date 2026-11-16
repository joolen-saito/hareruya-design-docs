/** M13-14 バナー設定（イベント管理のバナー）のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

export type バナーのDBの値 = { 画像URL: string | null; リンク先URL: string | null; 表示タイプ: string; 画像alt属性: string | null; 表示店舗: string[]; 言語: string[] };

/** 識別番号（バナーID）の値。無ければ null */
export function バナーの値(id: number): バナーのDBの値 | null {
  const r = query(`select image_url, link, disp_type, image_alt from mtb_banner where id = $1::int`, [id])[0];
  if (!r) return null;
  const 店舗 = query(`select base_info_id as v from dtb_banner_base_info where banner_id = $1::int order by base_info_id`, [id]).map((x) => String(x.v));
  const 言語 = query(`select language_id as v from dtb_banner_language where banner_id = $1::int order by language_id`, [id]).map((x) => String(x.v));
  return { 画像URL: r.image_url, リンク先URL: r.link, 表示タイプ: String(r.disp_type), 画像alt属性: r.image_alt, 表示店舗: 店舗, 言語 };
}

/** イベントバナー設定の件数 */
export function バナーの件数(): number {
  return Number(query(`select count(*) as n from mtb_banner`)[0].n);
}
