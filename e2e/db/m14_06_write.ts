/**
 * M14-06 のシードが、画面で作った「実行の印つき」のカードセット・カード詳細を整える・片付けるための DB 書き込み。
 * db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口を通す）だけを通して書く。物理名はこのファイルの SQL の中にだけ書く。
 *
 * - プロモーション未設定のカード詳細: カードCSVでは空欄が「Non Promotion」になり、カード詳細画面では必須のため、画面では作れない（シード表の投入方法のとおりDBで設定する）。
 *   書き換えるのは、この実行の印つきのカード名(英)を持つカード詳細だけ。
 * - 一覧の並びを確かめるために作った、実行の印つきのカードセット（収録カード0件）を、ケースの終わりに消す（共有の一覧の先頭に残さない）。
 *   消すのは、この実行の印つきのセット名(英)を持つカードセットだけ。
 */
import { writeTestData } from "./write_adapter";
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";

const 印 = `-${RUN_MARK}`;

/** カード詳細のプロモーションを未設定にする */
export function プロモを未設定にする(詳細ID: string | number, 理由: string): number {
  return writeTestData({
    理由,
    sql: `update mtb_card_detail set promotion_id = null, promotion_flg = false where id = $1::int`,
    params: [String(詳細ID)],
    対象の確かめ: `select d.id as 詳細ID, c.name_en as カード名 from mtb_card_detail d join mtb_card c on c.id = d.card_id where d.id = $1::int`,
    確かめのparams: [String(詳細ID)],
    印,
    最大行数: 1,
  });
}

/** カード詳細のプロモーションが未設定か（DB の値） */
export function プロモが未設定か(詳細ID: string | number): boolean {
  return query(`select promotion_id from mtb_card_detail where id = $1::int`, [String(詳細ID)])[0]?.promotion_id == null;
}

/** 実行の印つきのセット名(英)を持ち、収録カードの無いカードセットを消す（ids のうち、それに当たるものだけ） */
export function 印つきのカードセットを消す(ids: string[], 理由: string): number {
  if (ids.length === 0) return 0;
  return writeTestData({
    理由,
    sql: `delete from mtb_cardset where id = any(string_to_array($1, ',')::int[]) and not exists (select 1 from mtb_card_detail d where d.cardset_id = mtb_cardset.id)`,
    params: [ids.join(",")],
    対象の確かめ: `select s.id, s.name_en from mtb_cardset s where s.id = any(string_to_array($1, ',')::int[])`,
    確かめのparams: [ids.join(",")],
    印,
    最大行数: 100,
  });
}

/** ids のうち、いまも残っているカードセットの数 */
export function 残っているカードセットの数(ids: string[]): number {
  if (ids.length === 0) return 0;
  return Number(query(`select count(*) as n from mtb_cardset where id = any(string_to_array($1, ',')::int[])`, [ids.join(",")])[0].n);
}

/** リリース日がこの日以降のカードセット（ids に無いもの）の数 */
export function この日以降のほかのカードセットの数(日: string, ids: string[]): number {
  return Number(query(`select count(*) as n from mtb_cardset where release_date >= $1::date and not (id = any(string_to_array($2, ',')::int[]))`, [日, ids.join(",") || "0"])[0].n);
}

/** 実行の印に関わらず、名前が「…-M1406-CB0nn-印」の形で残っているカードセット（前の実行の残り）のID */
export function 前の実行の残りのカードセット(語: string): { id: string; 名英: string }[] {
  return query(`select id, name_en from mtb_cardset where name_en like $1 order by id`, [`%${語}%`]).map((r) => ({ id: String(r.id), 名英: String(r.name_en) }));
}
