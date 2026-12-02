/**
 * F07-02 039（無条件検索の結果が10000件）のシードが使う、件数の照会と、日程の大量の写し・後片付け（2026-11-28）。
 * 依頼者の指示（大量データは DB の連番登録で作る。印つきの行だけ・ケースの終わりに印つきで消す）に従い、
 * 画面で作った実行の印つきの大会の日程（ひな形）を写して、足りない件数だけ日程を足す（db/bulk_rows.ts。lib/db_write.ts の窓口）。
 * 写した日程は、賞品(日)に実行の印つきの目印を入れる（後片付けで、その目印の行だけを消す）。ほかの方のイベントには触れない。
 * 件数の照会は、大会詳細検索の無条件検索（公開側）と同じ条件（未削除・イベントと日程が公開・開始が今以降・フォーマットが無いか「イベントに表示」のものがある）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { ひな形を写して足す, 印の行を消す } from "./bulk_rows";

/** 大会詳細検索の無条件検索で数えられる日程の数（参照だけ） */
export function 無条件検索の日程の数(): number {
  const r = query(`select count(distinct d.id)::text as n
      from dtb_event_detail d join dtb_event e on e.id = d.event_id
     where e.deleted_at is null and d.deleted_at is null and e.disp_id = 1 and d.disp_id = 1 and d.start_date >= now()
       and (not exists (select 1 from dtb_event_format ef where ef.event_id = e.id)
            or exists (select 1 from dtb_event_format ef join mtb_format f on f.id = ef.format_id where ef.event_id = e.id and f.is_shown_in_event = true))`);
  return Number(r[0]?.n ?? 0);
}

/** ひな形の日程を写して件数だけ足す（同じ大会の日程。開始は 2032-01-01 10:00 から1分ずつ。賞品(日)に目印） */
export function 日程を写して足す(理由: string, ひな形の日程ID: string, 件数: number, 目印: string): number {
  return ひな形を写して足す(`${理由}: 日程を ${件数} 件足す（ひな形の日程 ${ひな形の日程ID} を写す）`, {
    表: "dtb_event_detail", ひな形ID: ひな形の日程ID, 件数, 印の列: "prize_jp",
    上書き: {
      prize_jp: "$1", start_date: "(timestamptz '2032-01-01 10:00:00+09' + (g.n || ' minutes')::interval)", update_date: "now()", create_date: "now()",
    },
    params: [目印],
  });
}

/** 写した日程を消す（目印の行だけ）。消した件数を返す */
export function 写した日程を消す(理由: string, 目印: string, 上限: number): number {
  return 印の行を消す(`${理由}: 写した日程を消す`, "dtb_event_detail", "prize_jp", 目印, 上限);
}
