/** M16-07 買取価格対応表のDB確認（参照）と、開発環境に無い試験の行の追加・削除（末尾）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";
import { insertKeptRows, deleteKeptRows, isKeptKey } from "../lib/db_write";

export type 買取価格の行 = { id: number; NM価格: number; 買取価格: number; 状態コード: string; Foil: boolean };

/** NM価格・カード状態のコード・Foil or Promotion Card? が合う既存の行（いちばん小さいID）。無ければ null */
export function 既存の行(NM価格: number, 状態コード: string, Foil: boolean): number | null {
  const r = query(`select b.id from mtb_buy_price_list b join mtb_card_condition c on c.id = b.card_condition_id
    where b.nm_price = $1::int and c.code = $2 and b.special_flg = $3::boolean order by b.id limit 1`, [NM価格, 状態コード, Foil ? "true" : "false"])[0];
  return r ? Number(r.id) : null;
}

export function 買取価格の行の値(id: number): 買取価格の行 | null {
  const r = query(`select b.id, b.nm_price, b.price, b.special_flg, c.code from mtb_buy_price_list b left join mtb_card_condition c on c.id = b.card_condition_id where b.id = $1::int`, [id])[0];
  return r ? { id: Number(r.id), NM価格: Number(r.nm_price), 買取価格: Number(r.price), 状態コード: String(r.code ?? ""), Foil: r.special_flg === "true" } : null;
}

/**
 * 試験の行を足す・消す（依頼者了承 2026-12-02: 開発環境に無い行で、画面に登録の手段が無いもの）。lib/db_write.ts の窓口だけを通す。
 * この表には実行の印を書ける列が無いので、足した行の識別IDを実行の印とともに控え（insertKeptRows）、消すのはその識別IDだけ。
 * 同じ NM価格・カード状態・Foil or Promotion Card? の行が既にあれば足さない（もとからある行は変えない）。
 */
const 重なる行 = `select b.id from mtb_buy_price_list b where b.nm_price = $1::int and b.card_condition_id = $2::int and b.special_flg = $3::boolean`;

function 状態のID(状態コード: string): number {
  const r = query(`select id from mtb_card_condition where code = $1 order by id limit 1`, [状態コード])[0];
  if (!r) throw new Error(`カード状態「${状態コード}」が無い（カード状態のマスタには足さない）`);
  return Number(r.id);
}

export function 試験の行を足す(what: string, NM価格: number, 状態コード: string, Foil: boolean, 買取価格: number): number {
  const c = 状態のID(状態コード);
  const [id] = insertKeptRows(what, {
    table: "mtb_buy_price_list", key: "id",
    rows: [{ card_condition_id: c, nm_price: NM価格, price: 買取価格, special_flg: Foil ? "true" : "false" }],
    absent: { sql: 重なる行, params: [NM価格, c, Foil ? "true" : "false"] },
  });
  return Number(id);
}

/** 足した行を消す（まだあって、足したときの NM価格・カード状態・Foil or Promotion Card? のままのときだけ） */
export function 試験の行を消す(what: string, id: number, NM価格: number, 状態コード: string, Foil: boolean): void {
  if (買取価格の行の値(id) === null) return;
  const c = 状態のID(状態コード);
  deleteKeptRows(what, {
    table: "mtb_buy_price_list", key: "id", ids: [id],
    owner: { sql: `${重なる行} and b.id = $4::int`, params: [NM価格, c, Foil ? "true" : "false", id] },
  });
}

/** この実行で足した試験の行か */
export function 足した試験の行か(id: number): boolean { return isKeptKey("mtb_buy_price_list", "id", id); }
