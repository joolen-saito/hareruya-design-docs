/**
 * M06-01 買取一覧の 033（12001件）の大量の買取を DB で足す・消す（2026-11-28。依頼者の指示「大量データは DB の連番登録で作る。印つきの行だけ・ケースの終わりに印つきで消す」）。
 * ひな形の買取1件は画面（フロントの店頭買取査定申込）で作り、残りをひな形から写して足す（db/bulk_rows.ts。lib/db_write.ts の窓口だけを通す）。
 * 写した買取は、フリーコメントにこの実行の印つきの目印を入れる（後片付けで、その目印の行だけを消す。ひな形は残す）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { ひな形を写して足す, 印の行を消す } from "./bulk_rows";
import { 受注IDを調べる } from "./m06_01";

/** ひな形の買取（査定ID）を写して件数だけ足す。査定IDは「頭＋5桁の連番」（2から）。棚戻し済みにする。足した件数を返す */
export function 買取を写して足す(理由: string, ひな形の査定ID: string, 件数: number, 査定IDの頭: string, 目印: string): number {
  return ひな形を写して足す(`${理由}: 買取を ${件数} 件足す（ひな形 ${ひな形の査定ID} を写す）`, {
    表: "dtb_otc_buy_order", ひな形ID: 受注IDを調べる(ひな形の査定ID), 件数, 印の列: "free_comment",
    上書き: {
      assessment_id: "$1 || lpad((g.n + 1)::text, 5, '0')", free_comment: "$2", restocked_flg: "true", update_date: "now()",
    },
    params: [査定IDの頭, 目印],
  });
}

/** 写した買取を消す（目印の行だけ）。消した件数を返す */
export function 写した買取を消す(理由: string, 目印: string, 上限: number): number {
  return 印の行を消す(`${理由}: 写した買取を消す`, "dtb_otc_buy_order", "free_comment", 目印, 上限);
}
