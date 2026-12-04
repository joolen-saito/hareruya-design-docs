/**
 * A17-01 記事情報取得API の記事・関連付けの用意（2026-12-02）。記事は外部の投稿の連携が作る行で、画面からは作れないため、E2E の行として DB に足す
 * （依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」。A17-02 の db/a17_02.ts と同じ決まり）。物理名はこのファイルの SQL の中にだけ書く。
 * - 記事の URL の欄には、記事のホスト「https://article.hareruyamtg.com/」の後ろに「#e2e-a1701-<ケース>-<実行の印>-<連番>」を付けて、E2E の行と分かるようにする（URL の欄しか文字の欄が無い）。
 *   URL の欄は64文字まで。正本の URL（https://article.hareruyamtg.com/article/test__trashed/ ＝53文字）に目印を付けると78文字になり入らない（12/04 18:25 の回で9件がシードで止まった）。
 *   テストは応答の url を DB に書いた値（控えた〔記事のURL-…〕）と比べるので、確かめは弱まらない（A17-02 は URL の欄に目印だけを入れている）。
 * - 関連付ける先（カード・アーキタイプ・デッキ・イベント詳細）の行は読むだけで書き換えない。
 */
import { query } from "../lib/db";
import { deleteOwnRows, insertMarkedRows, insertOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { 対象 } from "./a17_02";

export const 正本のURL = "https://article.hareruyamtg.com/article/test__trashed/";
/** 足す記事の URL の頭（64文字までの欄に目印と実行の印が入るよう、正本の URL のホストまでにする） */
const URLの頭 = "https://article.hareruyamtg.com/";
const 目印 = (ケース: string) => `#e2e-a1701-${ケース}-`;
const 持ち主 = { sql: `select a.id from dtb_article a where a.url like '%#e2e-a1701-%'` };
const 関連の表: Record<対象, { 関連: string; 列: string }> = {
  デッキ: { 関連: "dtb_article_deck", 列: "deck_id" },
  アーキタイプ: { 関連: "dtb_article_archetype", 列: "archetype_id" },
  カード: { 関連: "dtb_article_card", 列: "card_id" },
  イベント詳細: { 関連: "dtb_article_event_detail", 列: "event_detail_id" },
};

/** このケースの、前の実行までの記事（目印つき）の連番ID */
function 前の記事(ケース: string): string[] {
  return query(`select a.id::text as id from dtb_article a where a.url like $1 order by a.id`, [`%${目印(ケース)}%`]).map((r) => String(r.id));
}

/** 前の実行が残した、このケースの記事と関連付けを消す（目印つきの行だけ） */
export function 前の記事を片づける(ケース: string): void {
  const ids = 前の記事(ケース);
  if (ids.length === 0) return;
  for (const t of Object.values(関連の表)) {
    const 行 = query(`select x.article_id::text as id from ${t.関連} x where x.article_id = any(string_to_array($1, ',')::int[])`, [ids.join(",")]).map((r) => String(r.id));
    if (行.length) deleteOwnRows(`A17-01 ケース${ケース}: 前の関連付けを片づける`, { table: t.関連, key: "article_id", ids: [...new Set(行)], owner: 持ち主 });
  }
  deleteOwnRows(`A17-01 ケース${ケース}: 前の記事を片づける`, { table: "dtb_article", key: "id", ids, owner: 持ち主 });
}

export type 足す記事 = { 投稿ID: number; 削除日時?: string; 対象?: { 種類: 対象; 行: string }[] };
const 日時 = "2018-11-02 15:29:49+09:00";

/** 記事を並べた順に足し（作成・更新日時は正本の 2018/11/02 15:29:49+09:00・WP種別ID 1）、連番IDとURLを返す */
export function 記事を足す(ケース: string, 記事: 足す記事[]): { id: string; url: string }[] {
  const urls = 記事.map((_, i) => `${URLの頭}${目印(ケース)}${RUN_MARK}-${i}`);
  for (const u of urls) if (u.length > 64) throw new Error(`足す記事の URL が ${u.length} 文字（64文字までの欄）: ${u}`);
  insertMarkedRows(`A17-01 ケース${ケース}: 記事を足す`, {
    table: "dtb_article", key: "id", markColumn: "url",
    rows: 記事.map((x, i) => ({ wp_post_id: String(x.投稿ID), wp_type_id: "1", url: urls[i], update_date: 日時, create_date: 日時, deleted_at: x.削除日時 ?? null })),
  });
  const out = urls.map((url) => {
    const r = query(`select a.id::text as id from dtb_article a where a.url = $1`, [url]);
    if (r.length !== 1) throw new Error(`足した記事（${url}）が ${r.length} 件（1件のはず）`);
    return { id: String(r[0].id), url };
  });
  記事.forEach((x, i) => {
    for (const 対 of x.対象 ?? []) {
      const t = 関連の表[対.種類];
      insertOwnRows(`A17-01 ケース${ケース}: 記事を${対.種類}へ関連付ける`, { table: t.関連, parentColumn: "article_id", rows: [{ article_id: out[i].id, [t.列]: 対.行 }], owner: 持ち主 });
    }
  });
  return out;
}

/** WPの投稿IDがこの値の記事の数（目印の無い行も数える。「この1件だけ」「0件」の確かめ） */
export function 投稿IDの記事の数(投稿ID: number): number {
  return Number(query(`select count(*)::text as n from dtb_article a where a.wp_post_id = $1::bigint`, [String(投稿ID)])[0]?.n ?? "0");
}

/** どの記事にも関連付けられていない、削除されていない既存の行（順番 番目。番号の大きい順）。足りなければ投げる */
export function 関連の無い対象(種類: 対象, 順番: number): string {
  const 親: Record<対象, { 表: string; 削除: string }> = {
    デッキ: { 表: "dtb_deck", 削除: "and p.deleted_at is null" },
    アーキタイプ: { 表: "dtb_archetype", 削除: "and p.deleted_at is null" },
    カード: { 表: "mtb_card", 削除: "" },
    イベント詳細: { 表: "dtb_event_detail", 削除: "and p.deleted_at is null" },
  };
  const t = 関連の表[種類];
  const r = query(`select p.id::text as id from ${親[種類].表} p where true ${親[種類].削除}
      and not exists (select 1 from ${t.関連} x where x.${t.列} = p.id) order by p.id desc offset ${Number(順番)} limit 1`);
  if (r.length !== 1) throw new Error(`${種類}の、どの記事にも関連付けられていない既存の行が足りない`);
  return String(r[0].id);
}

/** 記事に関連付けた先の番号（種類ごと） */
export function 記事の関連付け先(記事ID: string): Record<対象, string[]> {
  const out = {} as Record<対象, string[]>;
  for (const [種類, t] of Object.entries(関連の表) as [対象, { 関連: string; 列: string }][]) {
    out[種類] = query(`select x.${t.列}::text as id from ${t.関連} x where x.article_id = $1::int order by 1`, [記事ID]).map((r) => String(r.id));
  }
  return out;
}
