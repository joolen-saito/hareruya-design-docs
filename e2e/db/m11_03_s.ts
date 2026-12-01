/**
 * M11-03 010・011 の DB の参照（-s。2026-12-01）。参照だけ（lib/db.ts は読み取り専用）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

export type 権限の行 = { id: string; 名前: string };

/** 権限のマスターの全行（IDの昇順）。ほかの権限の行が変わっていないことの確かめに使う */
export function 権限の全行(): 権限の行[] {
  return query(`select id::text as id, name from mtb_authority order by id`).map((r) => ({ id: String(r.id), 名前: String(r.name) }));
}

/**
 * 複製元に付ける拒否URL：「データ管理 全権」の権限URL。
 * 下位の権限を1つだけ拒否にしても、画面を開いたときに同じ大カテゴリの全権（優先度1）に合わせてチェックが付け直され、外れた欄が残らないので、全権を拒否にする。
 */
export function 拒否の例にできるURL(): string | null {
  const r = query(`select url from mtb_permission_access_url where permission_name = 'データ管理 全権'`);
  return r.length === 1 ? String(r[0].url) : null;
}
