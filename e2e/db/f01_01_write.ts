/**
 * F01-01 本店ECTOP のケースが、画面で作った「実行の印つき」のデッキの採用枚数を書き換える DB 書き込み
 * （依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名はこのファイルの SQL の中にだけ書く。
 * 理由: 表示後に採用枚数が変わってもランキングが変わらないこと（保存済みの結果を使うこと）を確かめるには、画面の外で採用枚数を変えるしかない
 * （デッキの編集画面で変えると、デッキの更新を契機に保存済みの結果が消える可能性があり、確かめたいことと変わってしまう）。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 実行の印つきのカード（カード名の末尾に実行の印）を使うデッキのメインボードの行 */
const 自分のデッキの行 = () => ({
  sql: "select dc.id from dtb_deck_card dc join mtb_card c on c.id = dc.card_id where c.name_en like $1",
  params: [`%-${RUN_MARK}`],
});

/** カード名（実行の印つきの実際の値）のメインボードの採用枚数を読む */
export function 採用枚数を読む(カード名: string): number {
  const r = query(
    `select dc.count::text as n from dtb_deck_card dc join mtb_card c on c.id = dc.card_id where c.name_en = $1 and dc.board_id = 1 order by dc.id limit 1`, [カード名]);
  if (!r.length) throw new Error(`カード ${カード名} のメインボードの採用枚数が読めない`);
  return Number(r[0].n);
}

/** カード名（実行の印つきの実際の値）のメインボードの採用枚数を書き換える（デッキ1件・カード1行の前提。行が1つでなければ書かない） */
export function 採用枚数を書き換える(理由: string, カード名: string, 枚数: number): void {
  const rows = query(
    `select dc.id::text as id from dtb_deck_card dc join mtb_card c on c.id = dc.card_id where c.name_en = $1 and dc.board_id = 1`, [カード名]);
  if (rows.length !== 1) throw new Error(`${理由}: カード ${カード名} のメインボードの行が ${rows.length} 行ある（1行のはず）`);
  updateOwnRows(理由, { table: "dtb_deck_card", key: "id", ids: [String(rows[0].id)], set: { count: 枚数 }, owner: 自分のデッキの行() });
}
