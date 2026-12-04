/**
 * A16-01 トップバナー情報取得（GET /topBanner/{バナーID}）の DB の参照（2026-12-04）。参照だけ（lib/db.ts は読み取り専用）。
 * 物理名はこのファイルの SQL の中にだけ書く。トップバナーと言語は全員が見るトップページに出る共有の設定なので、書き換えない（依頼者の指示 2026-11-21）。
 */
import { query } from "../lib/db";

export type 言語の値 = { ID: number; 名日: string; 名英: string; コード: string };
export type バナーの値 = { ID: number; 画像URL: string | null; リンク先: string | null; 表示タイプ: number; 言語: 言語の値[] };

/** 言語IDの言語（無ければ null） */
export function 言語を読む(ID: number): 言語の値 | null {
  const r = query("select id::text as id, name_jp, name_en, code from mtb_language where id = $1::int", [String(ID)])[0];
  return r ? { ID: Number(r.id), 名日: String(r.name_jp ?? ""), 名英: String(r.name_en ?? ""), コード: String(r.code ?? "") } : null;
}

/** トップバナーの保存された値（無い ID は null）。言語は言語IDの昇順 */
export function バナーを読む(ID: number): バナーの値 | null {
  const b = query("select id::text as id, image_url, link, disp_type::text as disp_type from mtb_top_banner where id = $1::int", [String(ID)])[0];
  if (!b) return null;
  const 言語 = query(
    `select l.id::text as id, l.name_jp, l.name_en, l.code from dtb_top_banner_language tl join mtb_language l on l.id = tl.language_id
      where tl.top_banner_id = $1::int order by l.id`, [String(ID)],
  ).map((r) => ({ ID: Number(r.id), 名日: String(r.name_jp ?? ""), 名英: String(r.name_en ?? ""), コード: String(r.code ?? "") }));
  return { ID: Number(b.id), 画像URL: b.image_url === null ? null : String(b.image_url), リンク先: b.link === null ? null : String(b.link), 表示タイプ: Number(b.disp_type), 言語 };
}

/** 表示タイプと紐づく言語IDの組（言語IDは昇順・カンマ区切り）が合うトップバナーの ID（昇順） */
export function 合うバナーのID(表示タイプ: number, 言語IDs: number[]): number[] {
  return query(
    `select b.id::text as id from mtb_top_banner b
      where b.disp_type = $1::int and b.image_url is not null and b.image_url <> ''
        and coalesce((select string_agg(tl.language_id::text, ',' order by tl.language_id) from dtb_top_banner_language tl where tl.top_banner_id = b.id), '') = $2
      order by b.id`, [String(表示タイプ), 言語IDs.join(",")],
  ).map((r) => Number(r.id));
}
