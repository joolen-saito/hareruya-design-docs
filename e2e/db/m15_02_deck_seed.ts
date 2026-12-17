/**
 * M15-02 デッキCSV出力の、画面で作れない状態のシードと、その確かめ（2026-11-26 に足した）。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 書くのは、E2E が画面で登録したデッキ（デッキ名に実行の印がある行）だけ。lib/db_write.ts の窓口（db/write_adapter.ts）を通る。
 * - イベント開催日の秒: 画面の入力は分まで（秒は 00）なので、秒だけ足す。
 * - フォーマット・アーキタイプの未設定: 画面では必須なので、登録したあとに外す。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

const 持ち主の確かめ = "select id, deck_name from dtb_deck where id = $1::int";

function 数字(s: string): number {
  if (!/^\d+$/.test(s)) throw new Error(`番号が数字でない（${s}）`);
  return Number(s);
}
function 一件(n: number, 何: string): void {
  if (n !== 1) throw new Error(`${何}: 書いた行が ${n} 行（1行のはず）`);
}

/** 印つきのデッキのイベント開催日の秒を設定する（分までの値に秒を足す。開催日が入っていなければ止める） */
export function イベント開催日の秒を設定する(デッキID: string, 秒: number): void {
  if (!(秒 >= 0 && 秒 <= 59)) throw new Error(`秒が範囲外（${秒}）`);
  const r = query("select event_date::text as d from dtb_deck where id = $1::int", [数字(デッキID)]);
  if (r.length !== 1 || !r[0].d) throw new Error(`デッキID ${デッキID} にイベント開催日が無い`);
  一件(writeTestData({
    理由: `デッキ ${デッキID} のイベント開催日の秒を ${秒} にする`,
    sql: "update dtb_deck set event_date = date_trunc('minute', event_date) + ($2::int * interval '1 second') where id = $1::int",
    params: [数字(デッキID), 秒],
    対象の確かめ: 持ち主の確かめ, 確かめのparams: [数字(デッキID)], 印: RUN_MARK, 最大行数: 1,
  }), "イベント開催日の秒の設定");
}

/** 印つきのデッキのフォーマットとアーキタイプを未設定にする（画面では必須なので、登録したあとに外す） */
export function フォーマットとアーキタイプを未設定にする(デッキID: string): void {
  一件(writeTestData({
    理由: `デッキ ${デッキID} のフォーマットとアーキタイプを未設定にする`,
    sql: "update dtb_deck set format_id = null, archetype_id = null where id = $1::int",
    params: [数字(デッキID)],
    対象の確かめ: 持ち主の確かめ, 確かめのparams: [数字(デッキID)], 印: RUN_MARK, 最大行数: 1,
  }), "フォーマット・アーキタイプの未設定");
}

export type 保存済みのデッキ = {
  フォーマット名英: string; アーキタイプ名日: string; 統率者名: string; 代表カード名: string;
  メイン: string; サイド: string; イベント開催日: string; 代表カード画像あり: boolean;
};

/** デッキに保存されているフォーマット・アーキタイプ・統率者・代表カード・デッキリスト・イベント開催日（未設定は空）。参照だけ */
export function 保存済みのデッキを読む(デッキID: string): 保存済みのデッキ {
  const id = 数字(デッキID);
  const r = query(
    `select coalesce(f.name_en,'') as f, coalesce(a.name_jp,'') as a, coalesce(d.text_main,'') as m, coalesce(d.text_side,'') as s,
       coalesce(to_char(d.event_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'),'') as e, (d.card_image_id is not null) as ci,
       coalesce((select c.name_en from mtb_card_image i join mtb_card_detail cd on cd.id = i.card_detail_id join mtb_card c on c.id = cd.card_id where i.id = d.card_image_id),'') as rep,
       coalesce((select c.name_en from dtb_deck_card dc join mtb_card c on c.id = dc.card_id where dc.deck_id = d.id and dc.board_id = 3 order by dc.id limit 1),'') as cmd
     from dtb_deck d left join mtb_format f on f.id = d.format_id left join dtb_archetype a on a.id = d.archetype_id where d.id = $1::int`,
    [id],
  );
  if (r.length !== 1) throw new Error(`デッキID ${デッキID} が1件に決まらない（${r.length}件）`);
  const x = r[0];
  return {
    フォーマット名英: x.f ?? "", アーキタイプ名日: x.a ?? "", 統率者名: x.cmd ?? "", 代表カード名: x.rep ?? "",
    メイン: x.m ?? "", サイド: x.s ?? "", イベント開催日: x.e ?? "", 代表カード画像あり: x.ci === "true",
  };
}

/** 印つきのデッキ（プレイヤー名に実行の印がある）の旧デッキIDを設定する（画面では入れられない。M15-06 の 038 が使う。2026-11-26） */
export function 旧デッキIDを設定する(デッキID: string, 値: string): void {
  一件(writeTestData({
    理由: `デッキ ${デッキID} の旧デッキIDを「${値}」にする`,
    sql: "update dtb_deck set old_deck_id = $2 where id = $1::int",
    params: [数字(デッキID), 値],
    対象の確かめ: "select id, player_name from dtb_deck where id = $1::int", 確かめのparams: [数字(デッキID)], 印: RUN_MARK, 最大行数: 1,
  }), "旧デッキIDの設定");
}

/** デッキの旧デッキID（未設定は空）。参照だけ */
export function 旧デッキIDを読む(デッキID: string): string {
  const r = query("select coalesce(old_deck_id, '') as o from dtb_deck where id = $1::int", [数字(デッキID)]);
  if (r.length !== 1) throw new Error(`デッキID ${デッキID} が1件に決まらない（${r.length}件）`);
  return r[0].o ?? "";
}
