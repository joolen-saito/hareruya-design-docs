/**
 * A17-02 関連記事取得API の、項目表で実施不可だったケース（001〜006・008・009・011・024・025）の記事・関連付けの用意（2026-12-02）。
 * db/a17_02.ts と同じ決まり（E2E が作った行だけ DB に書く。記事の URL の欄に実行の印つきの目印）。物理名はこのファイルの SQL の中にだけ書く。
 * 記事ごとに、WP投稿ID・WP種別ID・関連付ける先を指定して足せるようにした（db/a17_02.ts の 記事を足して関連付ける は、基準と同じ投稿IDの関連記事だけを足す）。
 */
import { query } from "../lib/db";
import { insertMarkedRows, insertOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { 対象 } from "./a17_02";

const 目印の前 = "e2e-a1702-";
const 持ち主 = { sql: `select a.id from dtb_article a where a.url like 'e2e-a1702-%'` };
const 関連の表: Record<対象, { 関連: string; 列: string }> = {
  デッキ: { 関連: "dtb_article_deck", 列: "deck_id" },
  アーキタイプ: { 関連: "dtb_article_archetype", 列: "archetype_id" },
  カード: { 関連: "dtb_article_card", 列: "card_id" },
  イベント詳細: { 関連: "dtb_article_event_detail", 列: "event_detail_id" },
};

export type 足す記事 = { 投稿ID: number; 種別ID: number; 対象: { 種類: 対象; 行: string }[] };

/** 記事を、並べた順に足し（目印の末尾の番号は 0 から）、それぞれの関連付ける先へ関連付ける。足した記事の連番ID（並べた順）を返す */
export function 記事を並べて足す(ケース: string, 記事: 足す記事[]): string[] {
  const 今 = new Date().toISOString();
  const rows = 記事.map((x, i) => ({ wp_post_id: String(x.投稿ID), wp_type_id: String(x.種別ID), url: `${目印の前}${ケース}-${RUN_MARK}-${i}`, update_date: 今, create_date: 今 }));
  insertMarkedRows(`A17-02 ケース${ケース}: 記事を足す`, { table: "dtb_article", key: "id", markColumn: "url", rows });
  const ids = 記事.map((_, i) => {
    const r = query(`select a.id::text as id from dtb_article a where a.url = $1`, [`${目印の前}${ケース}-${RUN_MARK}-${i}`]);
    if (r.length !== 1) throw new Error(`足した記事（${ケース} の ${i} 番目）が ${r.length} 件（1件のはず）`);
    return String(r[0].id);
  });
  記事.forEach((x, i) => {
    for (const 対 of x.対象) {
      const t = 関連の表[対.種類];
      insertOwnRows(`A17-02 ケース${ケース}: ${i} 番目の記事を${対.種類}へ関連付ける`, {
        table: t.関連, parentColumn: "article_id", rows: [{ article_id: ids[i], [t.列]: 対.行 }], owner: 持ち主,
      });
    }
  });
  return ids;
}

/** この実行で足した、ケースの i 番目の記事の連番ID（無ければ null） */
export function 足した記事の連番ID(ケース: string, i: number): string | null {
  const r = query(`select a.id::text as id from dtb_article a where a.url = $1`, [`${目印の前}${ケース}-${RUN_MARK}-${i}`]);
  return r.length === 1 ? String(r[0].id) : null;
}

/** WP投稿IDがこの値の記事の数（005 の「WP投稿ID 501 の記事は存在しない」の確かめ） */
export function 投稿IDの記事の数(投稿ID: string): number {
  return Number(query(`select count(*)::text as n from dtb_article a where a.wp_post_id = $1::bigint`, [投稿ID])[0]?.n ?? "0");
}
