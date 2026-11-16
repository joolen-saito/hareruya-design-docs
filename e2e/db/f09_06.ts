/** F09-06 デッキリスト詳細のDB確認と、E2E が作ったデッキの行だけの書き換え（依頼者決定 2026-11-10）。物理名はこのファイルの SQL の中だけに書く。 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

export type 行数と更新日時 = { デッキ: number; 大会: number; アーキタイプ: number; 採用カード: number; このデッキの更新日時: string };

/** デッキ・大会・アーキタイプ・採用カードの各行数と、指定のデッキの更新日時 */
export function 行数と更新日時(デッキID: string): 行数と更新日時 {
  const r = query(
    `select (select count(*) from dtb_deck) as deck, (select count(*) from dtb_event) as event,
            (select count(*) from dtb_archetype) as archetype, (select count(*) from dtb_deck_card) as deck_card,
            (select update_date::text from dtb_deck where id = $1::int) as updated`,
    [デッキID],
  )[0];
  return {
    デッキ: Number(r.deck), 大会: Number(r.event), アーキタイプ: Number(r.archetype), 採用カード: Number(r.deck_card),
    このデッキの更新日時: r.updated ?? "",
  };
}

/** E2E が画面で作ったデッキ（実行の印つきのデッキ名）の列を書き換える（フォーマットを未設定にする・旧デッキIDを入れる） */
export function 印つきデッキを書き換える(what: string, デッキID: string, デッキ名: string, set: { フォーマット未設定?: boolean; 旧デッキID?: string }): void {
  const s: Record<string, string | null> = {};
  if (set.フォーマット未設定) s.format_id = null;
  if (set.旧デッキID !== undefined) s.old_deck_id = set.旧デッキID;
  updateOwnRows(what, { table: "dtb_deck", key: "id", ids: [デッキID], set: s, owner: { sql: "select d.id from dtb_deck d where d.deck_name = $1", params: [デッキ名] } });
}
