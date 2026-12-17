/** 棚番号一覧のページの見当（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { count, query } from "../lib/db";

/**
 * 棚番号一覧（並び順の昇順・1ページの件数ずつ）で、この棚番号の行が載りうるページの範囲。棚番号が無ければ null。
 * 一覧は並び順だけで並べる（同じ並び順の行どうしの並びは決まらない）ので、同じ並び順の行の分だけ幅を持たせる。
 */
export function 棚番号の載るページ(棚番号ID: string, 件数: number): { 最初: number; 最後: number; 前の行: number; 同じ並び順: number } | null {
  const rows = query(`select sort_no as "並び順" from dtb_shelf_number where id = $1`, [棚番号ID]);
  if (!rows.length) return null;
  const 並び順 = rows[0].並び順 ?? "0";
  const 前の行 = count(`select id from dtb_shelf_number where sort_no < $1`, [並び順]);
  const 同じ並び順 = count(`select id from dtb_shelf_number where sort_no = $1`, [並び順]);
  return { 最初: Math.floor(前の行 / 件数) + 1, 最後: Math.floor((前の行 + 同じ並び順 - 1) / 件数) + 1, 前の行, 同じ並び順 };
}
