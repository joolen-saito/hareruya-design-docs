/**
 * M14-06 カードセット管理(一覧) の大量データ（12001件）を、実行の印つきで足す・消すための DB 書き込み。
 * 一覧の表示件数（最大12000件）と2ページ目の確認に必要な件数を、画面から1件ずつ登録できないため。lib/db_write.ts の窓口だけを通す。
 * 足す行の名称・略称はどれも「印 + 連番」。リリース日は古い日付（一覧の後ろのほうに並ぶ）。物理名は SQL の中にだけ書く。
 */
import { RUN_MARK } from "../lib/run_marker";
import { deleteSeriesRows, insertSeriesRows } from "../lib/db_write";
import { query } from "../lib/db";

export const 大量の件数 = 12001;
/** ケースごとの印（実行の印を含む）。名称・略称・セット名(英)の頭に付く */
export const 大量の印 = (キー: string) => `M1406L${キー}-${RUN_MARK}`;

export function 大量のカードセットを足す(理由: string, キー: string): void {
  const 式 = `:'mark' || '-' || lpad(g.n::text, 5, '0')`;
  insertSeriesRows(理由, {
    table: "mtb_cardset", markColumn: "code", mark: 大量の印(キー), count: 大量の件数,
    columns: [
      { name: "name_jp", expr: 式 }, { name: "name_en", expr: 式 }, { name: "code", expr: 式 },
      { name: "release_date", expr: `timestamptz '1900-01-01 00:00:00+09' + g.n * interval '1 day'` },
      { name: "special_flg", expr: "false" }, { name: '"rank"', expr: "0" }, { name: "display_side_menu_flg", expr: "true" },
      { name: "arena_legal_flg", expr: "false" }, { name: "rarity_display_flg", expr: "false" }, { name: "branch_display_flg", expr: "true" },
      { name: "single_and_packbox_display_flg", expr: "false" },
    ],
  });
}

export function 大量のカードセットを消す(理由: string, キー: string): void {
  deleteSeriesRows(理由, { table: "mtb_cardset", markColumn: "code", mark: 大量の印(キー), count: 大量の件数 });
}

/** 足したカードセットの数（印の略称で数える） */
export function 大量のカードセットの数(キー: string): number {
  return Number(query(`select count(*) as n from mtb_cardset where position($1 in code) = 1`, [大量の印(キー)])[0].n);
}

/** カードセットの総数 */
export function 一覧の総数(): number {
  return Number(query(`select count(*) as n from mtb_cardset`)[0].n);
}
