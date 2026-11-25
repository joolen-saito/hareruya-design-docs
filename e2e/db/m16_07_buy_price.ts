/** M16-07 買取価格対応表のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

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
