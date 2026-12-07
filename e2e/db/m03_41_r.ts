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

/** カテゴリの祖先の番号（最上位から順に、そのカテゴリ自身まで。読むだけ） */
export function カテゴリの祖先(カテゴリID: string): string[] {
  const out: string[] = [];
  let id: string | null = カテゴリID;
  for (let i = 0; id && i < 10; i++) {
    out.unshift(id);
    const rows: Record<string, unknown>[] = query(`select parent_category_id::text as p from dtb_category where id = $1::int`, [id]);
    const r = rows[0];
    id = r?.p ? String(r.p) : null;
  }
  return out;
}

/** カテゴリの名前（日）（読むだけ） */
export function カテゴリの名前(カテゴリID: string): string {
  const rows: Record<string, unknown>[] = query(`select category_name as n from dtb_category where id = $1::int`, [カテゴリID]);
  return rows[0]?.n ? String(rows[0].n) : "";
}
