/**
 * M03-41 カテゴリCSV登録の、画像のパスのケース（048・050）のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く。
 * 管理画面のカテゴリ登録・編集画面は、画像の保存名からカテゴリを1件だけ引いて画像を読み込む（同じ保存名のカテゴリが2件以上あると止まる）。
 * そのため、CSVで書く保存名を持つカテゴリが、ほかに無いことを確かめる。
 */
import { query } from "../lib/db";

/** 最新セット用バナー画像・カテゴリアイコン画像のどちらかに、その保存名を持つカテゴリのカテゴリID（番号の順） */
export function 画像の保存名を持つカテゴリ(保存名: string): string[] {
  return query(`select id::text as "カテゴリID" from dtb_category where banner_image = $1 or icon_image = $1 order by id`, [保存名]).map((r) => String(r["カテゴリID"]));
}
