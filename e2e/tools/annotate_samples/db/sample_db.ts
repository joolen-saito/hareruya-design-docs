/**
 * 見本用の「DB確認」の関数（本物の DB には繋がない）。lib/db.ts の query と同じく、照会の条件の値を lib/annotate.ts に知らせる。
 * ファイルを db/ の下に置くのは、spec の書き方から「DB で確認した」と判定させるため（lib/annotate_text.ts の originOf）。
 */
import { noteDbQuery } from "../../../lib/annotate";

export function 受注の状態(注文番号: string): string {
  noteDbQuery([注文番号], 1);
  return "発送済み";
}

export function お気に入りの件数(メール: string, 商品ID: string): number {
  noteDbQuery([メール, 商品ID], 1);
  return 1;
}
