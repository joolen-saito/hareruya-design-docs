/**
 * A08-01（トップバナーIDのトップバナー情報を取得）の 001・003・005 のための DB（-s。2026-12-01）。
 * 書くのは、画像URLに実行の印を入れて足した E2E のトップバナーの行と、その言語の紐づけの行だけ（lib/db_write.ts）。言語のマスタは読むだけ。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { deleteOwnRows } from "../lib/db_write";

export type 紐づく言語 = { id: string; 名日: string; 名英: string; コード: string };

/** バナーに紐づく言語（言語IDの昇順） */
export function 紐づく言語を読む(バナーID: string): 紐づく言語[] {
  return query(
    `select l.id::text as id, l.name_jp, l.name_en, l.code from dtb_top_banner_language bl join mtb_language l on l.id = bl.language_id where bl.top_banner_id = $1::int order by l.id`,
    [バナーID],
  ).map((r) => ({ id: String(r.id), 名日: String(r.name_jp), 名英: String(r.name_en), コード: String(r.code) }));
}

/**
 * 前の実行・この実行が足した、同じ目印の E2E のバナーの言語の紐づけを（バナーごとの本数ぶん）消し、バナーも消す。返すのはバナーの数。
 * 消すのは「画像URLの末尾に実行の印（?e2e=印）が付いた、目印の接頭のバナー」とその紐づけだけ（持ち主の確かめつき）。
 */
export function 目印のバナーを紐づけごと片づける(what: string, 目印の接頭: string): number {
  const owner = { sql: "select id from mtb_top_banner where image_url like $1", params: [`${目印の接頭}%?e2e=%`] };
  const ids = query("select id::text as id from mtb_top_banner where image_url like $1", [`${目印の接頭}%?e2e=%`]).map((r) => String(r.id));
  if (ids.length === 0) return 0;
  // deleteOwnRows は「消した行数＝渡した番号の数」で確定するので、紐づけが複数あるバナーは本数ぶん同じ番号を渡す
  const 紐づけの番号: string[] = [];
  for (const id of ids) {
    const n = Number(query("select count(*)::int as n from dtb_top_banner_language where top_banner_id = $1::int", [id])[0]?.n ?? 0);
    for (let i = 0; i < n; i++) 紐づけの番号.push(id);
  }
  if (紐づけの番号.length > 0) deleteOwnRows(`${what}: 言語の紐づけ`, { table: "dtb_top_banner_language", key: "top_banner_id", ids: 紐づけの番号, owner });
  deleteOwnRows(`${what}: バナー`, { table: "mtb_top_banner", key: "id", ids, owner });
  return ids.length;
}
