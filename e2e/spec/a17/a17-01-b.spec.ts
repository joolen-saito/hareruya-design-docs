/**
 * A17-01 記事情報取得API の 012〜018（記事に関連付けたカード・アーキタイプ・デッキ・イベント詳細の、入れ子の項目と値。2026-12-04）。
 * 正本: cases/A17-01_test_cases.tsv。シードは seeds/a17-01-b.ts。
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」・12/04「１．よい」（シードを消してよい一覧に足した）。
 * 読み替え（正本の外の補い。記録にも書く）:
 * - WPの投稿IDは正本の値に 800000000 を足した値。記事ID・関連付ける先の番号は DB が振った番号・既存の行の番号。
 * - 関連付ける先は、記載の参照先がそろう既存の行（マスタは作らず書き換えない）。正本の記載値（「A1701-012-カード」など）は、その行の DB の値に読み替えて突き合わせる。
 * - デッキの「deck_cards の先頭の要素」は、シードが選んだデッキのカードの要素に読み替える（条件を満たすカードがデッキの先頭とは限らないため）。
 * - 項目の有無は、正本が挙げた項目が応答にあるかを見る（応答にほかの項目があっても落とさない）。
 * ケースの「ブラウザでGETを開く」は、API サーバーの同じパスをページで開いて応答を読む（pages/api/a17_01_article.ts）。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { 記事を開く, 記事の応答 } from "../../pages/api/a17_01_article";
import { 投稿ID } from "../../db/a17_02";
import { 行, 種類, 応答の形で読む, 参照先, カードの結び, カード画像の番号, イベントのフォーマット, デッキのカードの番号 } from "../../db/a17_01_b";
import "../../seeds/a17-01-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
type 物 = Record<string, unknown>;
const 物か = (v: unknown): v is 物 => v !== null && typeof v === "object" && !Array.isArray(v);
const 並び = (v: unknown): 物[] => (Array.isArray(v) ? v.filter(物か) : []);
const 文字に = (v: unknown, n = 1500) => { const s = JSON.stringify(v) ?? "undefined"; return s.length > n ? `${s.slice(0, n)}…（${s.length}文字）` : s; };

// ---- 正本が挙げる項目 ----
const 鍵 = {
  カード: ["id", "name_jp", "name_en", "arena_format_name_jp", "arena_format_name_en", "text_jp", "text_en", "mana_cost", "cmc", "power", "toughness", "loyalty",
    "old_product_id", "old_en_product_id", "update_date", "create_date", "cardtypes", "subtypes", "specialtypes", "colors", "card_details", "card_formats", "color_sequence"],
  カード詳細: ["id", "card_id", "back_card_detail_id", "cardset_id", "rarity_id", "illustrator_id", "flavor_jp", "flavor_en", "text_jp", "text_en", "power", "toughness",
    "card_no", "foil_flg", "promotion_flg", "update_date", "create_date", "card_layout", "rarity", "cardset", "illustrator", "promotion", "card_images"],
  種別: ["id", "name_jp", "name_en", "product_search_flg"],
  名前: ["id", "name_jp", "name_en"],
  カードのフォーマット: ["id", "format_id", "restriction_id"],
  色順: ["id", "name", "rank"],
  コードつき: ["id", "name_jp", "name_en", "code"],
  カードセット: ["id", "name_jp", "name_en", "code", "symbol_image", "cardsetblock_id", "release_date", "special_flg", "branch_display_flg"],
  カード画像: ["id", "back_flg", "url", "create_date", "language"],
  アーキタイプ: ["archetype_id", "name_jp", "name_en", "card_image_id", "comment_jp", "comment_en", "disp_id", "update_date", "create_date", "format_id", "old_archetype_id", "format"],
  フォーマット: ["id", "name_jp", "name_en", "code", "main_max_card_count", "main_min_card_count", "side_max_card_count", "side_min_card_count", "certification_id",
    "rule_jp", "rule_en", "use_command_flg", "highlander_flg", "search_flg", "ranking_flg", "other_meta_flg", "product_search_flg", "arena_legal_flg", "include_basic_flg", "meta_range", "rank"],
  デッキ: ["deck_id", "player_name", "dci_no", "event_detail_id", "event_name_jp", "event_name_en", "event_date", "deck_name", "ranking", "result", "source_url",
    "participants", "latest_flg", "private_flg", "update_date", "create_date", "text_main", "text_side", "text_command", "member_id", "old_deck_id", "format", "player", "archetype", "deck_cards"],
  デッキのカード: ["id", "deck_id", "card_id", "board_id", "count", "card"],
  イベント詳細: ["event_detail_id", "start_date", "end_date", "entry_start_date", "entry_end_date", "online_entry_start_date", "online_entry_end_date", "deck_regist_deadline",
    "capacity", "entry_fee", "prize_jp", "prize_en", "deadline_flg", "deck_regist_flg", "entry_flg", "holiday_flg", "update_date", "create_date", "disp", "event", "articles"],
  表示区分: ["id", "name", "rank"],
  イベント: ["event_id", "name_jp", "name_en", "capacity", "entry_fee", "prize_jp", "prize_en", "detail_jp", "detail_en", "team_member_count", "disp_id", "formats", "venue", "rel",
    "short_name_jp", "short_name_en", "banner_url", "banner_en_url", "update_date", "create_date"],
  会場: ["id", "name_jp", "name_en", "pref_id", "max_capacity", "address_jp", "address_en"],
} as const;
const フォーマットの値 = ["name_jp", "name_en", "code", "main_min_card_count", "main_max_card_count", "side_min_card_count", "side_max_card_count", "certification_id"];

// ---- 確かめ（期待結果の中から呼ぶ） ----

/** 正本が挙げた項目のうち、応答に無いもの（空のはず） */
function そろう(名: string, o: unknown, 鍵s: readonly string[]): void {
  const k = 物か(o) ? Object.keys(o) : [];
  expect.soft(物か(o) ? 鍵s.filter((x) => !k.includes(x)) : `（${名} が無い。実際は ${文字に(o, 200)}）`, `${名} の項目のうち、応答に無いもの`).toEqual([]);
}

/** 値が DB の行の値と同じ（正本の記載値の読み替え）。真偽の項目（…_flg）は、正本のとおり true/false で返ること */
function 同じ(名: string, o: unknown, db: 行 | undefined, 項目: readonly string[]): void {
  if (!db) { expect.soft(db, `${名} の DB の行`).toBeTruthy(); return; }
  const v = 物か(o) ? o : {};
  for (const k of 項目) {
    if (!(k in db)) { note(`${名}.${k}: DB に対応する値が無く、値は突き合わせない（項目の有無だけを見る）`); continue; }
    const d = db[k];
    const want = d === null || d === undefined ? null : k.endsWith("_flg") ? (typeof d === "boolean" ? d : Number(d) !== 0) : d;
    expect.soft(k in v ? v[k] : "（項目が無い）", `${名}.${k}（DB の値 ${JSON.stringify(d)}）`).toEqual(want);
  }
}

/** 番号を持つ入れ子の物が、DB の参照先の番号と同じ */
function 番号が同じ(名: string, o: unknown, 鍵名: string, 番号: string | null): void {
  expect.soft(物か(o) ? String(o[鍵名]) : 番号 === null ? null : `（${名} が無い）`, `${名}.${鍵名}（DB の参照先 ${番号}）`).toBe(番号);
}

/** 配列の要素の番号が DB の結びと同じで、どの要素も項目がそろい、値が DB の行と同じ */
function 要素ごと(名: string, arr: unknown, 期待の番号: string[], 種: 種類, 鍵s: readonly string[], 値: readonly string[], 番号の鍵 = "id"): 物[] {
  const xs = 並び(arr);
  expect.soft(xs.map((x) => String(x[番号の鍵])).sort(), `${名} の要素の番号（DB の結び）`).toEqual([...期待の番号].sort());
  if (!xs.length) そろう(`${名} の要素`, undefined, 鍵s);
  for (const x of xs) { そろう(`${名}[${x[番号の鍵]}]`, x, 鍵s); 同じ(`${名}[${x[番号の鍵]}]`, x, 応答の形で読む(種, x[番号の鍵]), 値); }
  return xs;
}

type 詳細の値 = { 詳細: string[]; レイアウト: string[]; レアリティ: string[]; カードセット: string[]; イラストレーター: string[]; プロモーション: string[]; 画像: string[]; 言語: string[] };

/** カード詳細1件（012・016） */
function 詳細を確かめる(名: string, d: unknown, 詳細ID: string, v: 詳細の値): void {
  そろう(名, d, 鍵.カード詳細);
  同じ(名, d, 応答の形で読む("カード詳細", 詳細ID), v.詳細);
  const o = 物か(d) ? d : {};
  const 先 = 参照先("カード詳細", 詳細ID);
  const 入れ子: [string, keyof typeof 先, 種類, readonly string[], string[]][] = [
    ["card_layout", "レイアウト", "レイアウト", 鍵.名前, v.レイアウト], ["rarity", "レアリティ", "レアリティ", 鍵.コードつき, v.レアリティ],
    ["cardset", "カードセット", "カードセット", 鍵.カードセット, v.カードセット], ["illustrator", "イラストレーター", "イラストレーター", 鍵.名前, v.イラストレーター],
    ["promotion", "プロモーション", "プロモーション", 鍵.コードつき, v.プロモーション],
  ];
  for (const [k, 参照, 種, 鍵s, 値] of 入れ子) {
    番号が同じ(`${名}.${k}`, o[k], "id", 先[参照]);
    そろう(`${名}.${k}`, o[k], 鍵s);
    同じ(`${名}.${k}`, o[k], 応答の形で読む(種, 先[参照]), 値);
  }
  const imgs = 要素ごと(`${名}.card_images`, o.card_images, カード画像の番号(詳細ID), "カード画像", 鍵.カード画像, v.画像);
  for (const img of imgs) {
    const 言語 = 参照先("カード画像", String(img.id)).言語;
    番号が同じ(`${名}.card_images[${img.id}].language`, img.language, "id", 言語);
    if (言語 !== null) { そろう(`${名}.card_images[${img.id}].language`, img.language, 鍵.コードつき); 同じ(`${名}.card_images[${img.id}].language`, img.language, 応答の形で読む("言語", 言語), v.言語); }
  }
}

/** カードの種別・サブタイプ・色（012・014・017） */
function 種別などを確かめる(名: string, c: unknown, カードID: string, 値: { 種別: string[]; サブタイプ: string[]; 色: string[] }): void {
  const o = 物か(c) ? c : {};
  const 結び = カードの結び(カードID);
  要素ごと(`${名}.cardtypes`, o.cardtypes, 結び.種別, "種別", 鍵.種別, 値.種別);
  要素ごと(`${名}.subtypes`, o.subtypes, 結び.サブタイプ, "サブタイプ", 鍵.名前, 値.サブタイプ);
  要素ごと(`${名}.colors`, o.colors, 結び.色, "色", 鍵.名前, 値.色);
}

/** カードのフォーマットと色順（012・014・018） */
function フォーマットと色順を確かめる(名: string, c: unknown, カードID: string, 値: { フォーマット: string[]; 色順: string[] }): void {
  const o = 物か(c) ? c : {};
  要素ごと(`${名}.card_formats`, o.card_formats, カードの結び(カードID).カードのフォーマット, "カードのフォーマット", 鍵.カードのフォーマット, 値.フォーマット);
  const 色順 = 参照先("カード", カードID).色順;
  番号が同じ(`${名}.color_sequence`, o.color_sequence, "id", 色順);
  そろう(`${名}.color_sequence`, o.color_sequence, 鍵.色順);
  同じ(`${名}.color_sequence`, o.color_sequence, 応答の形で読む("色順", 色順), 値.色順);
}

/** フォーマット（013 のアーキタイプ・014 のデッキとアーキタイプ・015 のイベント） */
function フォーマットを確かめる(名: string, f: unknown, 番号: string | null, 値: readonly string[]): void {
  番号が同じ(名, f, "id", 番号);
  そろう(名, f, 鍵.フォーマット);
  同じ(名, f, 応答の形で読む("フォーマット", 番号), 値);
}

// ---- 手順 ----

/** 手順1: 開く。手順2: 応答の 一覧 の中から 番号の鍵 が 番号 の物を探す */
async function 開いて探す(ctx: CaseCtx, 正本の投稿ID: number, 一覧: string, 番号の鍵: string, 番号: string, 正本の番号: string): Promise<{ r: 記事の応答; 物: 物 | undefined }> {
  let r!: 記事の応答;
  let 見つけた: 物 | undefined;
  await ctx.step(1, async () => {
    supplement(`WPの投稿ID ${正本の投稿ID} は、実在の記事とぶつからないよう正本の値に 800000000 を足した ${投稿ID(正本の投稿ID)} で作り、開いた`);
    r = await 記事を開く(ctx.page, "/article.json", 投稿ID(正本の投稿ID));
    note(`${r.URL} の応答: 状態 ${r.状態}・種類「${r.種類}」・本文 ${r.文字.length > 1500 ? `${r.文字.slice(0, 1500)}…（${r.文字.length}文字）` : r.文字}`);
  });
  await ctx.step(2, async () => {
    supplement(`${一覧} の ${番号の鍵} ${正本の番号} は、記事に関連付けた既存の行の番号 ${番号} に読み替えた（記載値はその行の DB の値に読み替えて突き合わせる）`);
    見つけた = 並び(物か(r.本文) ? r.本文[一覧] : undefined).find((x) => String(x[番号の鍵]) === 番号);
    note(`${一覧} の中の ${番号の鍵} ${番号}: ${見つけた ? 文字に(見つけた, 4000) : "見つからない"}`);
  });
  return { r, 物: 見つけた };
}

/** デッキのケース: デッキの中の、シードが選んだデッキのカードの要素 */
function デッキのカード(デッキ: 物 | undefined, デッキのカードID: string): 物 | undefined {
  return 並び(デッキ?.deck_cards).find((x) => String(x.id) === デッキのカードID);
}

caseTest("IT-A17-01-012", async (ctx: CaseCtx) => {
  const カードID = ctx.notes.get("〔カードID-A1701-012〕"), 詳細ID = ctx.notes.get("〔カード詳細ID-A1701-012〕");
  const { r, 物: c } = await 開いて探す(ctx, 14663012, "cards", "id", カードID, "2165012");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(c ? String(c.id) : null, `cards の中の id ${カードID} のカード1件`).toBe(カードID);
    そろう("card", c, 鍵.カード);
    同じ("card", c, 応答の形で読む("カード", カードID), ["name_jp", "name_en", "text_jp", "text_en", "mana_cost", "cmc", "power", "toughness", "old_product_id", "old_en_product_id"]);
    種別などを確かめる("card", c, カードID, { 種別: ["name_jp", "name_en", "product_search_flg"], サブタイプ: ["name_jp", "name_en"], 色: ["name_jp", "name_en"] });
    フォーマットと色順を確かめる("card", c, カードID, { フォーマット: ["format_id", "restriction_id"], 色順: ["name", "rank"] });
    const 詳細 = 並び(c?.card_details);
    expect.soft(詳細.map((x) => String(x.id)).sort(), "card.card_details の要素の番号（DB のカード詳細）").toEqual(カードの結び(カードID).カード詳細.sort());
    supplement(`card_details の要素は、参照先（レイアウト・レアリティ・カードセット・イラストレーター・プロモーション）と言語つきの画像がそろうカード詳細 ${詳細ID} を確かめた`);
    詳細を確かめる(`card.card_details[${詳細ID}]`, 詳細.find((x) => String(x.id) === 詳細ID), 詳細ID, {
      詳細: ["card_no"], レイアウト: ["name_jp", "name_en"], レアリティ: ["name_jp", "name_en", "code"],
      カードセット: ["name_jp", "name_en", "code", "symbol_image", "special_flg", "branch_display_flg"], イラストレーター: ["name_en"],
      プロモーション: ["name_jp", "name_en", "code"], 画像: ["back_flg", "url"], 言語: ["name_jp", "name_en", "code"],
    });
  });
});

caseTest("IT-A17-01-013", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔アーキタイプID-A1701-013〕");
  const { r, 物: a } = await 開いて探す(ctx, 14664013, "archetypes", "archetype_id", id, "4644013");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(a ? String(a.archetype_id) : null, `archetypes の中の archetype_id ${id} のアーキタイプ1件`).toBe(id);
    そろう("archetype", a, 鍵.アーキタイプ);
    同じ("archetype", a, 応答の形で読む("アーキタイプ", id), ["name_jp", "name_en", "comment_jp", "comment_en", "old_archetype_id"]);
    フォーマットを確かめる("archetype.format", a?.format, 参照先("アーキタイプ", id).フォーマット, [...フォーマットの値, "rule_jp", "rule_en",
      "use_command_flg", "highlander_flg", "search_flg", "ranking_flg", "other_meta_flg", "product_search_flg", "arena_legal_flg", "include_basic_flg", "meta_range", "rank"]);
  });
});

caseTest("IT-A17-01-014", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔デッキID-A1701-014〕"), dcID = ctx.notes.get("〔デッキのカードID-A1701-014〕"), カードID = ctx.notes.get("〔カードID-A1701-014〕");
  const { r, 物: d } = await 開いて探す(ctx, 14665014, "decks", "deck_id", id, "208570014");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(d ? String(d.deck_id) : null, `decks の中の deck_id ${id} のデッキ1件`).toBe(id);
    そろう("deck", d, 鍵.デッキ);
    同じ("deck", d, 応答の形で読む("デッキ", id), ["player_name", "event_name_jp", "event_name_en", "deck_name", "result", "participants", "latest_flg", "private_flg", "text_main", "text_side"]);
    const 先 = 参照先("デッキ", id);
    フォーマットを確かめる("deck.format", d?.format, 先.フォーマット, [...フォーマットの値, "search_flg", "meta_range", "rank"]);
    番号が同じ("deck.archetype", d?.archetype, "archetype_id", 先.アーキタイプ);
    そろう("deck.archetype", d?.archetype, 鍵.アーキタイプ);
    同じ("deck.archetype", d?.archetype, 応答の形で読む("アーキタイプ", 先.アーキタイプ), ["name_jp", "name_en", "comment_jp", "old_archetype_id"]);
    const af = 物か(d?.archetype) ? (d!.archetype as 物).format : undefined;
    フォーマットを確かめる("deck.archetype.format", af, 先.アーキタイプ === null ? null : 参照先("アーキタイプ", 先.アーキタイプ).フォーマット, ["name_jp", "name_en", "code"]);
    expect.soft(並び(d?.deck_cards).map((x) => String(x.id)).sort(), "deck.deck_cards の要素の番号（DB のデッキのカード）").toEqual(デッキのカードの番号(id).sort());
    supplement(`deck_cards の要素は、種別・サブタイプ・色・カード詳細・フォーマット・色順のそろうカード ${カードID} を持つデッキのカード ${dcID} を確かめた`);
    const dc = デッキのカード(d, dcID);
    そろう(`deck.deck_cards[${dcID}]`, dc, 鍵.デッキのカード);
    同じ(`deck.deck_cards[${dcID}]`, dc, 応答の形で読む("デッキのカード", dcID), ["board_id", "count"]);
    const c = dc?.card;
    そろう(`deck.deck_cards[${dcID}].card`, c, 鍵.カード);
    同じ(`deck.deck_cards[${dcID}].card`, c, 応答の形で読む("カード", カードID), ["name_jp", "name_en", "text_jp", "mana_cost", "cmc"]);
    種別などを確かめる(`deck.deck_cards[${dcID}].card`, c, カードID, { 種別: ["name_en"], サブタイプ: ["name_en"], 色: ["name_en"] });
    要素ごと(`deck.deck_cards[${dcID}].card.card_details`, 物か(c) ? c.card_details : undefined, カードの結び(カードID).カード詳細, "カード詳細", [], ["card_no"]);
    フォーマットと色順を確かめる(`deck.deck_cards[${dcID}].card`, c, カードID, { フォーマット: ["format_id", "restriction_id"], 色順: ["name", "rank"] });
  });
});

caseTest("IT-A17-01-015", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔イベント詳細ID-A1701-015〕"), イベントID = ctx.notes.get("〔イベントID-A1701-015〕");
  const { r, 物: e } = await 開いて探す(ctx, 14666015, "event_details", "event_detail_id", id, "438809015");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(e ? String(e.event_detail_id) : null, `event_details の中の event_detail_id ${id} のイベント詳細1件`).toBe(id);
    そろう("event_detail", e, 鍵.イベント詳細);
    同じ("event_detail", e, 応答の形で読む("イベント詳細", id), ["capacity", "entry_fee", "prize_jp", "prize_en", "deadline_flg", "deck_regist_flg", "entry_flg", "holiday_flg"]);
    const 先 = 参照先("イベント詳細", id);
    番号が同じ("event_detail.disp", e?.disp, "id", 先.表示区分);
    そろう("event_detail.disp", e?.disp, 鍵.表示区分);
    同じ("event_detail.disp", e?.disp, 応答の形で読む("表示区分", 先.表示区分), ["name"]);
    const ev = 物か(e?.event) ? (e!.event as 物) : undefined;
    番号が同じ("event_detail.event", ev, "event_id", イベントID);
    そろう("event_detail.event", ev, 鍵.イベント);
    同じ("event_detail.event", ev, 応答の形で読む("イベント", イベントID), ["name_jp", "name_en", "short_name_jp", "short_name_en", "capacity", "entry_fee", "banner_url", "banner_en_url", "team_member_count"]);
    const fs = 並び(ev?.formats);
    expect.soft(fs.map((x) => String(x.id)).sort(), "event.formats の要素の番号（DB のイベントのフォーマット）").toEqual(イベントのフォーマット(イベントID).sort());
    for (const f of fs) フォーマットを確かめる(`event.formats[${f.id}]`, f, String(f.id), [...フォーマットの値, "search_flg", "meta_range", "rank"]);
    そろう("event.venue", ev?.venue, 鍵.会場);
    note("event.venue は、新しいアプリの DB に会場の行が無く、値は突き合わせない（項目の有無だけを見る）");
    const rel = 参照先("イベント", イベントID).イベント区分;
    番号が同じ("event.rel", ev?.rel, "id", rel);
    そろう("event.rel", ev?.rel, 鍵.名前);
    同じ("event.rel", ev?.rel, 応答の形で読む("イベント区分", rel), ["name_jp", "name_en"]);
  });
});

caseTest("IT-A17-01-016", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔デッキID-A1701-016〕"), dcID = ctx.notes.get("〔デッキのカードID-A1701-016〕"), 詳細ID = ctx.notes.get("〔カード詳細ID-A1701-016〕");
  const { r, 物: d } = await 開いて探す(ctx, 14665016, "decks", "deck_id", id, "208570016");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(d ? String(d.deck_id) : null, `decks の中の deck_id ${id} のデッキ1件`).toBe(id);
    supplement(`deck_cards の「先頭の要素」は、参照先と言語つきの画像がそろうカード詳細 ${詳細ID} のカードを持つデッキのカード ${dcID} に読み替えた`);
    const c = デッキのカード(d, dcID)?.card;
    const 詳細 = 並び(物か(c) ? c.card_details : undefined).find((x) => String(x.id) === 詳細ID);
    詳細を確かめる(`deck.deck_cards[${dcID}].card.card_details[${詳細ID}]`, 詳細, 詳細ID, {
      詳細: ["flavor_jp", "flavor_en", "text_jp", "text_en", "power", "toughness", "card_no", "foil_flg", "promotion_flg"],
      レイアウト: ["name_jp", "name_en"], レアリティ: ["name_en", "code"], カードセット: ["name_en", "code", "symbol_image", "special_flg", "branch_display_flg"],
      イラストレーター: ["name_en"], プロモーション: ["code"], 画像: ["url", "back_flg"], 言語: ["code"],
    });
  });
});

caseTest("IT-A17-01-017", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔デッキID-A1701-017〕"), dcID = ctx.notes.get("〔デッキのカードID-A1701-017〕"), カードID = ctx.notes.get("〔カードID-A1701-017〕");
  const { r, 物: d } = await 開いて探す(ctx, 14665017, "decks", "deck_id", id, "208570017");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(d ? String(d.deck_id) : null, `decks の中の deck_id ${id} のデッキ1件`).toBe(id);
    supplement(`deck_cards の「先頭の要素」は、種別・サブタイプ・色を持つカード ${カードID} のデッキのカード ${dcID} に読み替えた`);
    種別などを確かめる(`deck.deck_cards[${dcID}].card`, デッキのカード(d, dcID)?.card, カードID,
      { 種別: ["id", "name_jp", "name_en", "product_search_flg"], サブタイプ: ["id", "name_jp", "name_en"], 色: ["id", "name_jp", "name_en"] });
  });
});

caseTest("IT-A17-01-018", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔デッキID-A1701-018〕"), dcID = ctx.notes.get("〔デッキのカードID-A1701-018〕"), カードID = ctx.notes.get("〔カードID-A1701-018〕");
  const { r, 物: d } = await 開いて探す(ctx, 14665018, "decks", "deck_id", id, "208570018");
  await ctx.expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(d ? String(d.deck_id) : null, `decks の中の deck_id ${id} のデッキ1件`).toBe(id);
    supplement(`deck_cards の「先頭の要素」は、カードのフォーマットと色順を持つカード ${カードID} のデッキのカード ${dcID} に読み替えた`);
    フォーマットと色順を確かめる(`deck.deck_cards[${dcID}].card`, デッキのカード(d, dcID)?.card, カードID,
      { フォーマット: ["id", "format_id", "restriction_id"], 色順: ["id", "name", "rank"] });
  });
});
