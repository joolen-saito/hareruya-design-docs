/** F07-01 のDB確認（参照のみ） */
import { count, query } from "../lib/db";

/** 店舗IDの店舗が登録されているか */
export function 店舗が登録されている(店舗ID: number): boolean {
  return count("select 1 from dtb_base_info where id = $1", [店舗ID]) > 0;
}

/** ブロック管理のブロックのうち、ファイル名がちょうど ファイル名 のもののID（1件でなければ空の並び以外の件数で返す） */
export function ファイル名のブロックID(ファイル名: string): string[] {
  return query("select id::text as id from dtb_block where file_name = $1 order by id", [ファイル名]).map((r) => String(r.id));
}
