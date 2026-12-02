/**
 * M14-04 カード詳細(登録・編集・削除) の IT-M14-04-028（画面に無い関連の維持）のための DB の書き込みと照会（2026-11-28 追加）。
 * 書くのは、画面に登録の手段が無い関連（デッキのメイビーカード・買取のメインカード）だけで、E2E が画面で作った実行の印つきの
 * デッキ・買取（会員のメールアドレスが印つき）に限る（lib/db_write.ts の窓口）。物理名はこのファイルの SQL の中だけ。
 */
import { query } from "../lib/db";
import { insertOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 印つきのデッキに、カードのメイビーカード（1枚）を足す */
export function メイビーカードを足す(what: string, デッキID: string, カードID: string): void {
  insertOwnRows(what, {
    table: "dtb_maybe_card", parentColumn: "deck_id", rows: [{ deck_id: デッキID, card_id: カードID, count: 1 }],
    owner: { sql: `select d.id from dtb_deck d where d.id = $1::int and (d.deck_name like $2 or d.event_name_jp like $2)`, params: [デッキID, `%${RUN_MARK}%`] },
  });
}

/** 印つきの会員（メールアドレス）の買取に、商品の買取メインカード（1枚）を足す。区分は既存の買取メインカードの最小の値（無ければ 1） */
export function 買取メインカードを足す(what: string, 買取ID: string, メール: string, 商品ID: string): void {
  if (!メール.toLowerCase().includes(RUN_MARK.toLowerCase())) throw new Error(`${what}: メールアドレス ${メール} が実行の印を含まない`);
  const 区分 = query(`select coalesce(min(purchase_category), 1)::text as c from dtb_buy_main_card`)[0]?.c ?? "1";
  insertOwnRows(what, {
    table: "dtb_buy_main_card", parentColumn: "buy_order_id",
    rows: [{ buy_order_id: 買取ID, product_id: 商品ID, count: 1, price: 100, foil_flg: 0, sale_flg: true, purchase_category: 区分 }], // foil_flg は数（smallint）
    owner: { sql: `select b.id from dtb_buy_order b where b.id = $1::int and lower(b.email) = lower($2)`, params: [買取ID, メール] },
  });
}

export type 関連 = {
  商品規格: string[]; 商品サブ: string[]; 買取メインカード: string[]; デッキ: string[]; デッキ明細: string[]; メイビーカード: string[]; アーキタイプ: string[];
};

/** カード（とその詳細）に紐づく7種類の関連の番号（それぞれ番号の昇順） */
export function カードの関連(カードID: string): 関連 {
  const ids = (sql: string) => query(sql, [カードID]).map((r) => String(r.id));
  return {
    // 商品規格: カード詳細を指定した商品の規格
    商品規格: ids(`select pc.id::text as id from dtb_product_class pc join dtb_product p on p.id = pc.product_id join mtb_card_detail d on d.id = p.card_detail_id where d.card_id = $1::int order by pc.id`),
    // 商品サブ: 商品とカード詳細の紐づき（アプリに商品サブの行は無く、商品のカード詳細の指定で紐づく）
    商品サブ: ids(`select p.id::text || ':' || p.card_detail_id::text as id from dtb_product p join mtb_card_detail d on d.id = p.card_detail_id where d.card_id = $1::int order by p.id`),
    買取メインカード: ids(`select m.id::text || ':' || m.product_id::text as id from dtb_buy_main_card m join dtb_product p on p.id = m.product_id join mtb_card_detail d on d.id = p.card_detail_id where d.card_id = $1::int order by m.id`),
    デッキ: ids(`select distinct dc.deck_id::text as id from dtb_deck_card dc where dc.card_id = $1::int order by 1`),
    デッキ明細: ids(`select dc.id::text || ':' || dc.deck_id::text as id from dtb_deck_card dc where dc.card_id = $1::int order by dc.id`),
    メイビーカード: ids(`select m.id::text || ':' || m.deck_id::text as id from dtb_maybe_card m where m.card_id = $1::int order by m.id`),
    アーキタイプ: ids(`select a.id::text || ':' || a.card_image_id::text as id from dtb_archetype a join mtb_card_image i on i.id = a.card_image_id join mtb_card_detail d on d.id = i.card_detail_id where d.card_id = $1::int order by a.id`),
  };
}

export function カード名日(カードID: string): string | null {
  return query(`select c.name_jp from mtb_card c where c.id = $1::int`, [カードID])[0]?.name_jp ?? null;
}
