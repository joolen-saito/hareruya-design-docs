/**
 * M05-27 002（全店指定の管理者の初期表示が TC東京＝店舗ID 1 になる）の DB の書き込みと確認。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 依頼者の方針（2026-12-01〜02「E2E のコードからの DB の直接の書き込みは、実行の印つきの行だけ実装してよい」）の範囲で書く:
 * - 書き換えるのは、この実行で店舗ID 1 に画面で登録した番号札の行だけ。持ち主の確かめは「控えた番号札ID・店舗ID 1・この実行の印（英字だけの仮の値）」の3つが
 *   そろう行（ほかの方の番号札には当たらない）。番号札の値は10文字までで、画面の登録は半角英字だけなので、印は英字に直した仮の値に入れる。
 * - 店舗ID 1 のほかの方の番号札は、読むだけ（消さない・書き換えない）。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

/** 店舗ID 1 の、この実行で登録した番号札（番号札ID・仮の値で確かめる）の値を書き換える */
export function 本店の印つきの番号札の値を書き換える(番号札ID: string, 仮の値: string, 値: string): void {
  const n = writeTestData({
    理由: "M05-27 002: TC東京（店舗ID 1）にこの実行で登録した番号札を、シード表の値（ハイフン・数字を含む。画面の登録は半角英字だけ）にする",
    sql: `update dtb_waiting_tag set waiting_tag = $1 where id = $2::int`,
    params: [値, 番号札ID],
    対象の確かめ: `select t.id as 番号札ID, t.waiting_tag as 札 from dtb_waiting_tag t where t.id = $1::int and t.base_info_id = 1 and t.waiting_tag = $2`,
    確かめのparams: [番号札ID, 仮の値],
    印: 仮の値,
    最大行数: 1,
  });
  if (Number(n) !== 1) throw new Error(`番号札ID ${番号札ID} の値を書き換えた行が ${n} 行（1行のはず）`);
}

/** 店舗（店舗ID）の番号札（番号札IDの順。読むだけ） */
export function 店舗の番号札(店舗ID: string): { id: string; 札: string }[] {
  return query(`select id::text as id, waiting_tag as "札" from dtb_waiting_tag where base_info_id = $1::int order by id`, [店舗ID])
    .map((r) => ({ id: String(r.id), 札: String(r.札 ?? "") }));
}

/** 番号札IDの行があるか（読むだけ） */
export function 番号札がある(番号札ID: string): boolean {
  return query(`select 1 from dtb_waiting_tag where id = $1::int`, [番号札ID]).length > 0;
}

/** 店舗の店名（読むだけ） */
export function 店舗の店名(店舗ID: string): string {
  return String(query(`select shop_name from dtb_base_info where id = $1::int`, [店舗ID])[0]?.shop_name ?? "");
}
