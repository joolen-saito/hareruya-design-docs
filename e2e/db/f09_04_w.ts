/**
 * F09-04 採用枚数ランキングの、画面で作れない手順（DB で足す・書き換える）。依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」。
 * 物理名はこのファイルの SQL の中だけ。足すのは、E2E が画面で作った行（実行の印つきのデッキ名・カード・フォーマット）を写した行と、
 * その行にぶら下がる行だけ。書き換えるのは、E2E が画面で作ったフォーマットの設定だけ。
 */
import { query } from "../lib/db";
import { insertMarkedRows, insertOwnRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

type 行 = Record<string, string | number | boolean | null>;
const 読む = (sql: string, params: (string | number)[]): 行[] => query(sql, params).map((r) => JSON.parse(String(r.j ?? "{}")) as 行);

/**
 * フォーマットの元のデッキ（デッキ名）を写して、新しい大会デッキ（デッキ名は実行の印つき）を足し、採用カード（元のデッキの採用カードのうち、カード名のもの）を指定の枚数で足す。
 * 新しいデッキの番号を返す。
 */
export function 大会デッキを足す(what: string, a: { フォーマットID: string; 元のデッキ名: string; 新しいデッキ名: string; 採用: { カード名: string; 枚数: number }[] }): string {
  if (!a.新しいデッキ名.includes(RUN_MARK)) throw new Error(`${what}: 新しいデッキ名に実行の印が無い`);
  const 元 = 読む(`select row_to_json(d)::text as j from dtb_deck d where d.format_id = $1::int and d.deck_name = $2 and d.deleted_at is null`, [a.フォーマットID, a.元のデッキ名]);
  if (元.length !== 1) throw new Error(`${what}: 元のデッキ「${a.元のデッキ名}」が ${元.length} 件（1件のはず）`);
  const 新 = { ...元[0], deck_name: a.新しいデッキ名, display_token: null, old_deck_id: null };
  delete (新 as Partial<行>).id;
  const [新ID] = insertMarkedRows(`${what}: デッキ「${a.新しいデッキ名}」を足す`, { table: "dtb_deck", key: "id", markColumn: "deck_name", rows: [新] });
  if (!新ID) throw new Error(`${what}: 足したデッキの番号を読めない`);
  const 持ち主 = { sql: "select id from dtb_deck where deck_name = $1", params: [a.新しいデッキ名] };
  for (const c of a.採用) {
    const 写し = 読む(
      `select row_to_json(dc)::text as j from dtb_deck_card dc join mtb_card k on k.id = dc.card_id join dtb_deck d on d.id = dc.deck_id where d.format_id = $1::int and d.deck_name = $2 and k.name_jp = $3 order by dc.id`,
      [a.フォーマットID, a.元のデッキ名, c.カード名]);
    if (写し.length !== 1) throw new Error(`${what}: 元のデッキの採用カード「${c.カード名}」が ${写し.length} 件（1件のはず）`);
    const 行 = { ...写し[0], deck_id: 新ID, count: c.枚数 };
    delete (行 as Partial<行>).id;
    insertOwnRows(`${what}: デッキ「${a.新しいデッキ名}」に「${c.カード名}」を ${c.枚数} 枚`, { table: "dtb_deck_card", parentColumn: "deck_id", rows: [行], owner: 持ち主 });
  }
  return 新ID;
}

/** E2E が作ったフォーマット（日本語名）の「採用枚数ランキングに基本土地を含める」を 有り / 無し にする */
export function フォーマットの基本土地を含める(what: string, フォーマットID: string, 日本語名: string, 有り: boolean): void {
  updateOwnRows(what, { table: "mtb_format", key: "id", ids: [フォーマットID], set: { include_basic_flg: 有り }, owner: { sql: "select id from mtb_format where name_jp = $1", params: [日本語名] } });
}

/**
 * E2E が作ったカード（日本語名）に、いまあるカード詳細を写して、別のカードセットのカード詳細と表側の画像（日本語）を足す。
 * 足すカード詳細のカードNoには実行の印を入れる（E2E の行の目印）。足したカード詳細の番号を返す。
 */
export function カード詳細と画像を足す(what: string, a: { カード名: string; カードセット名: string; 画像のファイル名: string }): string {
  const 詳細 = 読む(`select row_to_json(cd)::text as j from mtb_card_detail cd join mtb_card c on c.id = cd.card_id where c.name_jp = $1 order by cd.id`, [a.カード名]);
  if (詳細.length !== 1) throw new Error(`${what}: カード「${a.カード名}」のカード詳細が ${詳細.length} 件（1件のはず）`);
  const セット = query(`select id::text as id from mtb_cardset where name_jp = $1`, [a.カードセット名]);
  if (セット.length !== 1) throw new Error(`${what}: カードセット「${a.カードセット名}」が ${セット.length} 件（1件のはず）`);
  const 画像 = 読む(`select row_to_json(ci)::text as j from mtb_card_image ci where ci.card_detail_id = $1::int and ci.back_flg = false order by ci.id`, [String(詳細[0].id)]);
  if (画像.length < 1) throw new Error(`${what}: 元のカード詳細（${詳細[0].id}）の表側の画像が無い`);
  const 次の番号 = (表: string) => String(Number(query(`select coalesce(max(id), 0) + 1 as n from ${表}`)[0]?.n ?? 1));
  const 新詳細ID = 次の番号("mtb_card_detail");
  const 新詳細 = { ...詳細[0], id: 新詳細ID, cardset_id: セット[0].id, card_no: RUN_MARK };
  insertMarkedRows(`${what}: カード詳細を足す`, { table: "mtb_card_detail", key: "id", markColumn: "card_no", rows: [新詳細] });
  const 新画像 = { ...画像[0], id: 次の番号("mtb_card_image"), card_detail_id: 新詳細ID, url: a.画像のファイル名 };
  insertOwnRows(`${what}: カード詳細 ${新詳細ID} の画像を足す`, { table: "mtb_card_image", parentColumn: "card_detail_id", rows: [新画像], owner: { sql: "select id from mtb_card_detail where card_no = $1", params: [RUN_MARK] } });
  return 新詳細ID;
}
