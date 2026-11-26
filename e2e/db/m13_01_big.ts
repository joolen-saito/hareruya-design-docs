/**
 * M13-01 イベント一覧の大量件数のケース（件数の選択肢・1ページに出る行数）が、取り込んだ試験のイベントを片付ける DB 書き込み
 * （依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名はこのファイルの SQL の中にだけ書く。
 * 画面から1万件を超えるイベントを1件ずつ削除できないので、ケースの終わりに、実行の印つきの名前のイベントだけを削除済みにする（画面の削除と同じ論理削除）。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 名前（イベント名(日)）が 語 で始まる、削除されていないイベントの件数 */
export function 語で始まるイベントの件数(語: string): number {
  return Number(query("select count(*) as n from dtb_event where deleted_at is null and name_jp like $1", [`${語}%`])[0].n);
}

/** 実行の印つきの語で始まる名前のイベントを削除済みにする。件数を返す */
export function 語で始まるイベントを削除済みにする(理由: string, 語: string): number {
  if (!語.includes(RUN_MARK)) throw new Error(`${理由}: 語「${語}」に実行の印が無い（E2E のイベントと分からないので削除済みにしない）`);
  const ids = query("select id::text as id from dtb_event where deleted_at is null and name_jp like $1 order by id", [`${語}%`]).map((r) => String(r.id));
  const now = new Date().toISOString();
  for (let i = 0; i < ids.length; i += 3000) {
    updateOwnRows(理由, {
      table: "dtb_event", key: "id", ids: ids.slice(i, i + 3000), set: { deleted_at: now },
      owner: { sql: "select id from dtb_event where deleted_at is null and name_jp like $1", params: [`${語}%`] },
    });
  }
  return ids.length;
}
