/**
 * M14-06 028（プロモーション未設定のカード詳細）のシードが、カードCSVの取り込みで作った「実行の印つき」のカード詳細に行う DB 書き込み。
 * 依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」の範囲で、db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口を通す）だけを通して書く。
 * 書き換えるのは、カード名(英)に実行の印を含むカード詳細だけ（含まなければ書かずに止まる）。マスタ・既存のカードには書かない。
 *
 * 書く理由: カード詳細のプロモ種別の未設定は画面で指定できない（カード詳細画面では必須、カードCSVでは空欄が「プロモーションなし」になる）。
 */
import { writeTestData } from "./write_adapter";
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";

/** カード詳細のプロモ種別を未設定（空）にする */
export function プロモ種別を未設定にする(カード詳細ID: string): void {
  writeTestData({
    理由: "M14-06 028: 印つきのカード詳細のプロモ種別を未設定にする（画面では未設定にできない）",
    sql: "update mtb_card_detail set promotion_id = null where id = $1::int",
    params: [カード詳細ID],
    対象の確かめ: "select d.id as 詳細ID, c.name_en as カード名 from mtb_card_detail d join mtb_card c on c.id = d.card_id where d.id = $1::int",
    確かめのparams: [カード詳細ID],
    印: `-${RUN_MARK}`,
    最大行数: 1,
  });
}

/** カード詳細のプロモ種別のID。未設定なら null */
export function プロモ種別のID(カード詳細ID: string): string | null {
  const r = query("select d.promotion_id::text as p from mtb_card_detail d where d.id = $1::int", [カード詳細ID]);
  if (r.length !== 1) throw new Error(`カード詳細ID ${カード詳細ID} が1件に決まらない（${r.length}件）`);
  return r[0].p;
}
