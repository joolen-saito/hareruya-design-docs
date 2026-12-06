/**
 * M03-31 セール用価格変更CSV登録の 090〜094（カードの状態ごとの買取価格）で、シードが確かめる DB の値。読むだけ（lib/db の query）。
 * 買取価格表は全員が使う既存のマスタなので書き換えない（シード表の「価格が○○でなければ更新する」は、値が違えば止める形に読み替える）。
 */
import { query } from "../lib/db";

const 真 = (v: string | null) => ["t", "true", "1"].includes(String(v));

/** 買取価格表の、NM価格・状態（コード）・箔押しの有無が一致する行の価格（行が無ければ空の配列） */
export function 買取価格表の価格(NM価格: number, 状態コード: string, 箔押し: boolean): string[] {
  const r = query(
    `select b.price, b.special_flg from mtb_buy_price_list b join mtb_card_condition c on c.id = b.card_condition_id where b.nm_price = $1 and c.code = $2`,
    [NM価格, 状態コード],
  );
  return r.filter((x) => 真(x.special_flg) === 箔押し).map((x) => String(x.price));
}

/** 商品の割引率・買取減額率・紐づくカード詳細と、そのカード詳細の Foil・プロモの印（アプリの取込が「箔押しまたはプロモ」を見る値） */
export function 商品のカードと割引(商品ID: string): { 割引率: string; 買取減額率: string; カード詳細ID: string; Foil: string; プロモ: boolean } {
  const r = query(
    `select p.discount_id, p.buy_discount_id, p.card_detail_id, cd.foil_flg, cd.promotion_flg
       from dtb_product p left join mtb_card_detail cd on cd.id = p.card_detail_id where p.id = $1`,
    [商品ID],
  );
  if (!r.length) throw new Error(`商品ID ${商品ID} が無い`);
  return {
    割引率: r[0].discount_id ?? "", 買取減額率: r[0].buy_discount_id ?? "", カード詳細ID: r[0].card_detail_id ?? "",
    Foil: r[0].foil_flg ?? "", プロモ: 真(r[0].promotion_flg),
  };
}
