/**
 * A17-01 記事情報取得API の 012〜018（入れ子のカード・アーキタイプ・デッキ・イベント詳細の項目と値。2026-12-04）の DB の照会。
 * シード表は、カード・種別・サブタイプ・色・カード詳細・フォーマット・デッキ・イベントなどを「記載値」で DB に登録する形だが、
 * 全員が使うマスタの行は作らず書き換えない。記載の条件（入れ子の参照先がそろっている）を満たす既存の行を選び、
 * E2E の記事に関連付ける（関連付けの行だけ E2E の行として足す。db/a17_01.ts の 記事を足す）。
 * 応答の値は、その既存の行の DB の値と突き合わせる（正本の記載値の読み替え）。
 * このファイルは読むだけ（SELECT）。物理名はこのファイルの SQL の中にだけ書く。
 * 選ぶ行は、どの記事にも関連付けられていない行（ほかの方の記事の関連記事の結果を変えない。A17-02 と同じ考え）。
 */
import { query } from "../lib/db";

export type 行 = Record<string, unknown>;

const 表 = {
  カード: "mtb_card", カード詳細: "mtb_card_detail", カード画像: "mtb_card_image", 種別: "mtb_cardtype", サブタイプ: "mtb_subtype",
  色: "mtb_color", カードのフォーマット: "dtb_card_format", 色順: "mtb_color_sequence", レイアウト: "mtb_card_layout", レアリティ: "mtb_rarity",
  カードセット: "mtb_cardset", イラストレーター: "mtb_illustrator", プロモーション: "mtb_promotion", 言語: "mtb_language",
  アーキタイプ: "dtb_archetype", フォーマット: "mtb_format", デッキ: "dtb_deck", デッキのカード: "dtb_deck_card",
  イベント詳細: "dtb_event_detail", イベント: "dtb_event", 表示区分: "mtb_disp", イベント区分: "mtb_rel",
} as const;
export type 種類 = keyof typeof 表;

/**
 * 番号で1行を読む（無ければ undefined）。値は DB の型のまま（数・真偽・文字。lib/db.ts の query は値を文字にするので、行を JSON の文字で受け取って戻す）。
 * 応答の型（整数・真偽）も突き合わせるため。
 */
export function 行を読む(種: 種類, id: unknown): 行 | undefined {
  if (id === null || id === undefined || !/^\d+$/.test(String(id))) return undefined;
  const j = query(`select row_to_json(t)::text as j from ${表[種]} t where t.id = $1::int`, [String(id)])[0]?.j;
  return j ? (JSON.parse(j) as 行) : undefined;
}

const 番号 = (sql: string, params: string[]): string[] => query(sql, params).map((r) => String((r as 行).id));

/** カードに結びつく番号（種類ごと。番号の昇順） */
export function カードの結び(カードID: string): { 種別: string[]; サブタイプ: string[]; 色: string[]; カードのフォーマット: string[]; カード詳細: string[] } {
  return {
    種別: 番号("select x.cardtype_id as id from dtb_card_cardtype x where x.card_id = $1::int order by 1", [カードID]),
    サブタイプ: 番号("select x.subtype_id as id from dtb_card_subtype x where x.card_id = $1::int order by 1", [カードID]),
    色: 番号("select x.color_id as id from dtb_card_color x where x.card_id = $1::int order by 1", [カードID]),
    カードのフォーマット: 番号("select x.id from dtb_card_format x where x.card_id = $1::int order by 1", [カードID]),
    カード詳細: 番号("select d.id from mtb_card_detail d where d.card_id = $1::int order by 1", [カードID]),
  };
}

/** カード詳細のカード画像の番号（昇順） */
export function カード画像の番号(カード詳細ID: string): string[] {
  return 番号("select i.id from mtb_card_image i where i.card_detail_id = $1::int order by 1", [カード詳細ID]);
}

/** イベントのフォーマットの番号（昇順） */
export function イベントのフォーマット(イベントID: string): string[] {
  return 番号("select f.format_id as id from dtb_event_format f where f.event_id = $1::int order by 1", [イベントID]);
}

/** デッキのカードの番号（昇順） */
export function デッキのカードの番号(デッキID: string): string[] {
  return 番号("select dc.id from dtb_deck_card dc where dc.deck_id = $1::int order by 1", [デッキID]);
}

// ---- 記載の条件を満たす既存の行を選ぶ（どの記事にも関連付けられていない行。番号の大きい順の先頭） ----

const 一つ = (what: string, sql: string): 行 => {
  const r = query(sql) as 行[];
  if (r.length !== 1) throw new Error(`${what}の条件を満たす、どの記事にも関連付けられていない既存の行が無い`);
  return r[0];
};

/** カード詳細の参照先（レイアウト・レアリティ・カードセット・イラストレーター・プロモーション）と、言語つきのカード画像がそろう */
const 詳細がそろう = (d: string) => `${d}.rarity_id is not null and ${d}.cardset_id is not null and ${d}.illustrator_id is not null
  and ${d}.card_layout_id is not null and ${d}.promotion_id is not null
  and exists (select 1 from mtb_card_image i where i.card_detail_id = ${d}.id and i.language_id is not null)`;
const 種別などがそろう = (c: string) => `exists (select 1 from dtb_card_cardtype x where x.card_id = ${c}.id)
  and exists (select 1 from dtb_card_subtype x where x.card_id = ${c}.id) and exists (select 1 from dtb_card_color x where x.card_id = ${c}.id)`;
const フォーマットと色順がそろう = (c: string) => `${c}.color_sequence_id is not null and exists (select 1 from dtb_card_format x where x.card_id = ${c}.id)`;
const デッキが空き = (k: string) => `${k}.deleted_at is null and not exists (select 1 from dtb_article_deck x where x.deck_id = ${k}.id)`;

/** 012: 種別・サブタイプ・色・カードのフォーマット・色順と、参照先のそろうカード詳細（言語つきのカード画像）を持つカード */
export function 選ぶ_カード(): { カード: string; カード詳細: string } {
  const r = 一つ("カード（012）", `select c.id as card_id, d.id as detail_id from mtb_card c join mtb_card_detail d on d.card_id = c.id
    where ${フォーマットと色順がそろう("c")} and ${種別などがそろう("c")} and ${詳細がそろう("d")}
      and not exists (select 1 from dtb_article_card x where x.card_id = c.id)
    order by d.id desc limit 1`);
  return { カード: String(r.card_id), カード詳細: String(r.detail_id) };
}

/** 013: フォーマットを持つ、削除されていないアーキタイプ */
export function 選ぶ_アーキタイプ(): string {
  const r = 一つ("アーキタイプ（013）", `select a.id from dtb_archetype a where a.deleted_at is null and a.format_id is not null
      and not exists (select 1 from dtb_article_archetype x where x.archetype_id = a.id) order by a.id desc limit 1`);
  return String(r.id);
}

/** 014: フォーマットと、フォーマットを持つアーキタイプのあるデッキ。デッキのカードのうち、種別・サブタイプ・色・カード詳細・フォーマット・色順のそろうカードの1件 */
export function 選ぶ_デッキ014(): { デッキ: string; デッキのカード: string; カード: string } {
  const r = 一つ("デッキ（014）", `select k.id as deck_id, dc.id as deck_card_id, c.id as card_id from dtb_deck k
      join dtb_archetype a on a.id = k.archetype_id join dtb_deck_card dc on dc.deck_id = k.id join mtb_card c on c.id = dc.card_id
    where ${デッキが空き("k")} and k.format_id is not null and a.format_id is not null
      and ${フォーマットと色順がそろう("c")} and ${種別などがそろう("c")} and exists (select 1 from mtb_card_detail d where d.card_id = c.id)
    order by k.id desc, dc.id limit 1`);
  return { デッキ: String(r.deck_id), デッキのカード: String(r.deck_card_id), カード: String(r.card_id) };
}

/** 015: イベント区分とイベントのフォーマットを持つイベントの、削除されていないイベント詳細 */
export function 選ぶ_イベント詳細(): { イベント詳細: string; イベント: string } {
  const r = 一つ("イベント詳細（015）", `select e.id as detail_id, v.id as event_id from dtb_event_detail e join dtb_event v on v.id = e.event_id
    where e.deleted_at is null and v.rel_id is not null and exists (select 1 from dtb_event_format f where f.event_id = v.id)
      and not exists (select 1 from dtb_article_event_detail x where x.event_detail_id = e.id)
    order by e.id desc limit 1`);
  return { イベント詳細: String(r.detail_id), イベント: String(r.event_id) };
}

/** 016〜018: デッキのカードのカードが条件を満たすデッキ（デッキのカードの番号の小さい方から1件） */
function 選ぶ_デッキのカード(what: string, 条件: string): { デッキ: string; デッキのカード: string; カード: string; カード詳細?: string } {
  const r = 一つ(what, `select k.id as deck_id, dc.id as deck_card_id, c.id as card_id, ${what.includes("016") ? "d.id" : "null"} as detail_id
    from dtb_deck k join dtb_deck_card dc on dc.deck_id = k.id join mtb_card c on c.id = dc.card_id
      ${what.includes("016") ? "join mtb_card_detail d on d.card_id = c.id" : ""}
    where ${デッキが空き("k")} and ${条件}
    order by k.id desc, dc.id limit 1`);
  return { デッキ: String(r.deck_id), デッキのカード: String(r.deck_card_id), カード: String(r.card_id), ...(r.detail_id != null ? { カード詳細: String(r.detail_id) } : {}) };
}
/** 016 はシード表のとおり、フォイルフラグなし・プロモーションフラグなしのカード詳細 */
export const 選ぶ_デッキ016 = () => 選ぶ_デッキのカード("デッキ（016）", `${詳細がそろう("d")} and d.foil_flg = 0 and d.promotion_flg = false`);
export const 選ぶ_デッキ017 = () => 選ぶ_デッキのカード("デッキ（017）", 種別などがそろう("c"));
export const 選ぶ_デッキ018 = () => 選ぶ_デッキのカード("デッキ（018）", フォーマットと色順がそろう("c"));

// ---- 応答の項目の名前で読む・参照先の番号を読む（列の名前はこのファイルの中だけ） ----

/** 応答の項目の名前で1行を読む（項目と列の名前が違うものを直す。色順の rank は並び順） */
export function 応答の形で読む(種: 種類, id: unknown): 行 | undefined {
  const r = 行を読む(種, id);
  if (!r) return r;
  return 種 === "色順" ? { ...r, rank: r.sort_no } : r;
}

const 参照の列 = {
  カード: { 色順: "color_sequence_id" },
  カード詳細: { レイアウト: "card_layout_id", レアリティ: "rarity_id", カードセット: "cardset_id", イラストレーター: "illustrator_id", プロモーション: "promotion_id" },
  カード画像: { 言語: "language_id" },
  アーキタイプ: { フォーマット: "format_id" },
  デッキ: { フォーマット: "format_id", アーキタイプ: "archetype_id" },
  イベント詳細: { 表示区分: "disp_id", イベント: "event_id" },
  イベント: { イベント区分: "rel_id" },
} as const;
type 参照の種類 = keyof typeof 参照の列;

/** 行が参照する先の番号（種類ごと。無ければ null） */
export function 参照先<T extends 参照の種類>(種: T, id: string): Record<keyof (typeof 参照の列)[T], string | null> {
  const r = 行を読む(種, id);
  if (!r) throw new Error(`${種} ${id} の行が無い`);
  const out: Record<string, string | null> = {};
  for (const [k, c] of Object.entries(参照の列[種])) out[k] = r[c] === null || r[c] === undefined ? null : String(r[c]);
  return out as Record<keyof (typeof 参照の列)[T], string | null>;
}
