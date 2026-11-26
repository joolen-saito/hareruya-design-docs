/**
 * M15-08 アーキタイプ検索・一覧の大量データ（12001件）の後片付け。画面のCSV取り込みで作った、実行の印つきのアーキタイプだけを消す。
 * lib/db_write.ts の窓口だけを通す。物理名は SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { deleteSeriesRows } from "../lib/db_write";

/** 日本語名が印で始まるアーキタイプのID（小さい順） */
export function 名前の先頭のアーキタイプID(印: string): string[] {
  return query(`select id from dtb_archetype where position($1 in name_jp) = 1 order by id`, [印]).map((r) => String(r.id));
}

/** 実行の印で始まる日本語名のアーキタイプを、件数が合うときだけ消す */
export function 印つきのアーキタイプを消す(理由: string, 印: string, 件数: number): void {
  deleteSeriesRows(理由, { table: "dtb_archetype", markColumn: "name_jp", mark: 印, count: 件数 });
}
