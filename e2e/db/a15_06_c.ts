/**
 * A15-06 マスタ検索（開発環境で流す 004・020）の DB の参照（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

/** 「デッキビルダーで利用」が付いていて、削除されていないフォーマットの番号（昇順） */
export function デッキビルダー対象のフォーマットの番号(): string[] {
  return query(`select id::text as id from mtb_format where deckbuilder_flg = true and deleted_at is null order by id`).map((r) => String(r.id));
}

/**
 * E2E が実行の印つきで作った最上位のカテゴリのうち、いちばん新しいもの（番号と名前）。
 * 最上位のカテゴリを新しく作るのは判断待ち（2026-11-14）なので、020 の親カテゴリは、この下に作る。
 */
export function E2Eの最上位カテゴリ(): { id: string; 名前: string } {
  const r = query(`select id::text as id, category_name as name from dtb_category
    where parent_category_id is null and category_name ~ '-MW[0-9A-Z]{6}$' and category_name ~ '(試験|テスト)'
    order by id desc limit 1`);
  if (!r[0]) throw new Error("E2E が作った最上位のカテゴリ（名前に試験・テストと実行の印があるもの）が開発環境に無い");
  return { id: String(r[0].id), 名前: String(r[0].name) };
}
