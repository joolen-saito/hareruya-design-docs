/** M08-13（共有のブラックリストへ実在の形の値を足すケース）のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く。 */
import { query } from "../lib/db";

export type ブラックリストの行 = { ブラックリストID: string; 項目: string; キーワード: string };

const SELECT = `select b.id as "ブラックリストID", g.name as "項目", coalesce(b.keyword, '') as "キーワード"
  from dtb_blacklist b join mtb_blacklist_tag g on g.id = b.blacklist_tag_id`;

const toRow = (r: Record<string, string | null>): ブラックリストの行 => ({ ブラックリストID: r.ブラックリストID ?? "", 項目: r.項目 ?? "", キーワード: r.キーワード ?? "" });

/** 保存されている全行（ほかの方の行を含む。ブラックリストIDの順）。自分の行以外が変わっていないことの確かめに使う */
export function 全行(): ブラックリストの行[] {
  return query(`${SELECT} order by b.id`).map(toRow);
}

/** いまの最大のブラックリストID（行が無ければ 0）。これから足す行の見分けに使う */
export function 最大のブラックリストID(): number {
  return Number(query(`select coalesce(max(id), 0) as m from dtb_blacklist`)[0].m);
}

/** 項目とキーワードが一致する行（ブラックリストIDの順） */
export function 項目とキーワードの行(項目: string, キーワード: string): ブラックリストの行[] {
  return query(`${SELECT} where g.name = $1 and b.keyword = $2 order by b.id`, [項目, キーワード]).map(toRow);
}

/** ブラックリストIDの行（無ければ null） */
export function IDの行(ID: string): ブラックリストの行 | null {
  const rows = query(`${SELECT} where b.id = $1::int`, [ID]);
  return rows.length ? toRow(rows[0]) : null;
}
