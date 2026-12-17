/**
 * M13-06 032（表示件数10〜12000件）の大量の申込・デッキを DB で足す・消す（2026-11-28。依頼者の指示「大量データは DB の連番登録で作る。
 * 印つきの行だけ・ケースの終わりに印つきで消す」）。ひな形の申込（プレイヤー1名）・デッキは画面で作り、残りをひな形から写して足す。
 * 写した申込は支払番号に、写したデッキはデッキ名に、この実行の印つきの目印を入れる（後片付けで、その目印の行と、それにぶら下がる申込のプレイヤーだけを消す）。
 * 書き込みは lib/db_write.ts の窓口だけを通す。物理名はこのファイルの SQL の中にだけ書く。
 */
import { deleteChildRowsOfMarked, insertChildRowsBySelect } from "../lib/db_write";
import { ひな形を写して足す, 印の行を消す, 表の列 } from "./bulk_rows";

const 申込の親 = { table: "dtb_event_entry", key: "id", markColumn: "payment_no" };

/** ひな形の申込を写して件数だけ足し、それぞれに、ひな形の申込のプレイヤー（1名）を写して付ける。足した申込の件数を返す */
export function 申込を写して足す(理由: string, ひな形の申込ID: string, 件数: number, 目印: string): number {
  const n = ひな形を写して足す(`${理由}: 申込を ${件数} 件足す（ひな形の申込 ${ひな形の申込ID} を写す）`, {
    表: "dtb_event_entry", ひな形ID: ひな形の申込ID, 件数, 印の列: "payment_no",
    上書き: { payment_no: "$1", update_date: "now()", create_date: "now()" },
    params: [目印],
  });
  const cols = 表の列("dtb_entry_player").filter((c) => c !== "id");
  const exprs = cols.map((c) => (c === "event_entry_id" ? "e.id" : `t.${c}`));
  insertChildRowsBySelect(`${理由}: 写した申込 ${n} 件に、ひな形の申込のプレイヤーを写して付ける`, {
    table: "dtb_entry_player", columns: cols, parentColumn: "event_entry_id", parent: 申込の親, expected: n,
    select: `select ${exprs.join(", ")} from dtb_entry_player t cross join (select x.id from dtb_event_entry x where x.payment_no = $1) e
              where t.id = (select min(y.id) from dtb_entry_player y where y.event_entry_id = $2::int)`,
    params: [目印, ひな形の申込ID],
  });
  return n;
}

/** ひな形のデッキを写して件数だけ足す（デッキ名に目印）。足した件数を返す */
export function デッキを写して足す(理由: string, ひな形のデッキID: string, 件数: number, 目印: string): number {
  return ひな形を写して足す(`${理由}: デッキを ${件数} 件足す（ひな形のデッキ ${ひな形のデッキID} を写す）`, {
    表: "dtb_deck", ひな形ID: ひな形のデッキID, 件数, 印の列: "deck_name",
    上書き: { deck_name: "$1", display_token: "null", old_deck_id: "null", update_date: "now()", create_date: "now()" },
    params: [目印],
  });
}

/** 写した申込（とそのプレイヤー）・デッキを消す。消した件数を返す */
export function 写しを消す(理由: string, 申込の目印: string, デッキの目印: string): { プレイヤー: number; 申込: number; デッキ: number } {
  const プレイヤー = deleteChildRowsOfMarked(`${理由}: 写した申込のプレイヤーを消す`, { table: "dtb_entry_player", parentColumn: "event_entry_id", parent: 申込の親, value: 申込の目印, max: 20_000 });
  const 申込 = 印の行を消す(`${理由}: 写した申込を消す`, "dtb_event_entry", "payment_no", 申込の目印, 20_000);
  const デッキ = 印の行を消す(`${理由}: 写したデッキを消す`, "dtb_deck", "deck_name", デッキの目印, 20_000);
  return { プレイヤー, 申込, デッキ };
}
