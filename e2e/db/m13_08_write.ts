/**
 * M13-08 デッキ表示のシードが、画面で作った実行の印つきのデータを整える DB 書き込み（db/write_adapter.ts の writeTestData を通す。2026-11-16 足した）。
 * 書く相手: 印つきのプレイヤー名のデッキ・印つきのメールアドレスの会員とプレイヤーだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { RUN_MARK } from "../lib/run_marker";
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

/** デッキのプレイヤー名を設定する（前後の空白・空は画面の入力で作れないため）。null で空にする */
export function デッキのプレイヤー名を設定する(デッキID: string, 値: string | null): void {
  writeTestData({
    理由: "デッキのプレイヤー名を前後の空白つき・空にする（画面の入力では作れないため）",
    sql: 値 === null ? "update dtb_deck set player_name = null where id = $1::int" : "update dtb_deck set player_name = $2 where id = $1::int",
    params: 値 === null ? [デッキID] : [デッキID, 値],
    対象の確かめ: "select d.id as デッキID, d.player_name as プレイヤー名 from dtb_deck d where d.id = $1::int",
    確かめのparams: [デッキID], 印: RUN_MARK, 最大行数: 1,
  });
}

/** 会員のカナ姓・カナ名を設定する（「アメミヤ-007」のような記号・数字を含むカナは画面の入力チェックを通らないため） */
export function 会員のカナを設定する(会員ID: string, カナ姓: string, カナ名: string): void {
  writeTestData({
    理由: "会員のカナ姓・カナ名をシード表の値にする（記号・数字を含むカナは画面の入力チェックを通らないため）",
    sql: "update dtb_customer set kana01 = $2, kana02 = $3 where id = $1::int",
    params: [会員ID, カナ姓, カナ名],
    対象の確かめ: "select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int",
    確かめのparams: [会員ID], 印: RUN_MARK.toLowerCase(), 最大行数: 1,
  });
}

/** プレイヤーの DCI 番号を設定する（画面に入力欄が無いため） */
export function プレイヤーのDCI番号を設定する(プレイヤーID: string, 値: string): void {
  writeTestData({
    理由: "プレイヤーの DCI 番号をシード表の値にする（画面に入力欄が無いため）",
    sql: "update dtb_player set dci_no = $2 where id = $1::int",
    params: [プレイヤーID, 値],
    対象の確かめ: "select p.id as プレイヤーID, p.email as メール from dtb_player p where p.id = $1::int",
    確かめのparams: [プレイヤーID], 印: RUN_MARK.toLowerCase(), 最大行数: 1,
  });
}

/** カードのカードタイプの名前（日本語。カード編集画面の選択肢の表示と同じ）。参照だけ */
export function カードのカードタイプ(カードID: string): string[] {
  return query(
    `select t.name_jp as n from dtb_card_cardtype ct join mtb_cardtype t on t.id = ct.cardtype_id where ct.card_id = $1::int order by t.sort_no, t.id`,
    [カードID],
  ).map((r) => String(r.n));
}
