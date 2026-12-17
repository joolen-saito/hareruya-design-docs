/**
 * M05-11 受注情報編集のスマレジ取引の受注（006・007・032・140。2026-12-01）の、印つきの受注への書き足しとDB確認。
 * 書くのは、この実行の印を含む商品コードの明細を持つ受注（と、その受注の更新履歴）だけ（db/write_adapter.ts の writeTestData を通す）。
 * 物理名（テーブル・カラム）はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

const 受注の確かめ = (受注ID: string) => ({
  対象の確かめ: `select o.id as 受注ID, i.product_code as 商品コード from dtb_order o join dtb_order_item i on i.order_id = o.id where o.id = $1::int and i.product_code like $2`,
  確かめのparams: [受注ID, `%${RUN_MARK}%`],
  印: RUN_MARK,
});

/**
 * 受注の手動変更履歴（画面の登録でできた履歴）を、スマレジ受信処理で登録された履歴（登録経路 smaregi・更新者なし）にする。
 * スマレジの取引通知（Webhook）は開発環境から送れないため、画面の登録で作った履歴の登録経路だけを書き換える。書き換えた件数を返す
 */
export function 手動変更履歴をスマレジ受信にする(受注ID: string): number {
  return writeTestData({
    理由: "受注の更新履歴をスマレジ受信処理の履歴にする（スマレジの取引通知は開発環境から送れないため）",
    sql: `update dtb_order_history set source = 'smaregi', member_id = null where order_id = $1::int and source = 'admin'`,
    params: [受注ID], ...受注の確かめ(受注ID), 最大行数: 5,
  });
}

/** 受注の更新履歴（登録経路・更新者の有無・変更日時。古い順。読むだけ） */
export function 受注の更新履歴(受注ID: string): { 経路: string; 更新者あり: boolean; 変更日時: string }[] {
  return query(`select source as s, (member_id is not null) as m, to_char(changed_at at time zone 'Asia/Tokyo', 'YYYY/MM/DD HH24:MI:SS') as t from dtb_order_history where order_id = $1::int order by id`, [受注ID])
    .map((r) => ({ 経路: String(r.s), 更新者あり: String(r.m) === "true" || r.m === "t", 変更日時: String(r.t) }));
}
