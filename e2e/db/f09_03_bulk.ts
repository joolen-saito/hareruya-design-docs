/**
 * F09-03 メタゲーム一覧の 017・018（アーキタイプ1000件・1001件）の大量の行を DB で足す・消す（2026-11-28。依頼者の指示「大量データは DB の連番登録で作る」）。
 * ひな形のアーキタイプ（A0001）・デッキ（1件）は画面で登録し、残りをひな形から写して足す（db/bulk_rows.ts。lib/db_write.ts の窓口だけを通す）。
 * 写した行は、アーキタイプは解説(日)に、デッキはデッキ名に、この実行の印つきの目印を入れる（後片付けで、その目印の行だけを消す）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { count } from "../lib/db";
import { ひな形を写して足す, 印の行を消す } from "./bulk_rows";

/** 写したアーキタイプ A0002〜A<最後> を足す（名前の頭＋4桁の番号）。足した件数を返す */
export function アーキタイプを写して足す(理由: string, ひな形ID: string, 名前の頭: string, 最後: number, 写しの目印: string): number {
  return ひな形を写して足す(`${理由}: アーキタイプ A0002〜A${String(最後).padStart(4, "0")} を足す`, {
    表: "dtb_archetype", ひな形ID, 件数: 最後 - 1, 印の列: "comment_jp",
    上書き: {
      name_jp: "$1 || lpad((g.n + 1)::text, 4, '0')", name_en: "$1 || lpad((g.n + 1)::text, 4, '0')",
      comment_jp: "$2", update_date: "now()", create_date: "now()",
    },
    params: [名前の頭, 写しの目印],
  });
}

/**
 * フォーマットのアーキタイプ（名前の頭で始まるもの）ごとに、ひな形のデッキを写して足す。
 * 各アーキタイプに2件ずつ。ただし、ひな形のデッキが使うアーキタイプ（1件目はひな形）と、1件だけにするアーキタイプ（2件目を足さない）は除く。
 */
export function デッキを写して足す(理由: string, a: {
  ひな形ID: string; フォーマットID: string; 名前の頭: string; ひな形のアーキタイプID: string; 一件だけの名前: string; 件数: number; 写しの目印: string;
}): number {
  return ひな形を写して足す(`${理由}: 大会デッキ（公開）を ${a.件数} 件足す`, {
    表: "dtb_deck", ひな形ID: a.ひな形ID, 件数: a.件数, 印の列: "deck_name",
    行の出どころ: `cross join (select ar.id as aid, k.n from dtb_archetype ar cross join generate_series(1, 2) as k(n)
        where ar.format_id = $1::int and position($2 in ar.name_jp) = 1 and ar.deleted_at is null
          and not (ar.id = $3::int and k.n = 1) and not (ar.name_jp = $4 and k.n = 2)) x`,
    上書き: {
      archetype_id: "x.aid", deck_name: "$5 || x.aid::text || '-' || x.n::text", display_token: "null", old_deck_id: "null",
      update_date: "now()", create_date: "now()",
    },
    params: [a.フォーマットID, a.名前の頭, a.ひな形のアーキタイプID, a.一件だけの名前, a.写しの目印],
  });
}

/** フォーマットのアーキタイプのうち、名前の頭で始まる未削除のものの数（参照だけ） */
export function アーキタイプの数(フォーマットID: string, 名前の頭: string): number {
  return count("select 1 from dtb_archetype where format_id = $1::int and position($2 in name_jp) = 1 and deleted_at is null", [フォーマットID, 名前の頭]);
}

/** 写したデッキ・アーキタイプを消す（目印の行だけ。画面で作ったひな形は残す）。消した件数を返す */
export function 写しを消す(理由: string, 写しの目印: string): { デッキ: number; アーキタイプ: number } {
  const デッキ = 印の行を消す(`${理由}: 写したデッキを消す`, "dtb_deck", "deck_name", 写しの目印, 5000);
  const アーキタイプ = 印の行を消す(`${理由}: 写したアーキタイプを消す`, "dtb_archetype", "comment_jp", 写しの目印, 5000);
  return { デッキ, アーキタイプ };
}
