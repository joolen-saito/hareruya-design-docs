/**
 * M03-02 の連携試験（QA群）の販売割引率（依頼者決定 2026-12-10「販売割引率はDBへ直接設定する方式でも流してよい」）。
 * シード S-M03-02-QA-MASTERS の「販売割引率「QA群割引率0302」は登録する画面が無いためDBへ直接設定する」を、印つきで1件だけ足して使い回す。
 * 人が作った同名の割引率（手動テスト用）には触れない: 名前の頭「QA群割引率0302-E2E」で探して使う（無ければ足す）。
 * 率は全部の状態 100%（割引なし）。足した行は E2E の行だけで、書き換え・削除はしない。
 */
import { query } from "../lib/db";
import { insertMarkedRows, insertOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 頭 = "QA群割引率0302-E2E";
/** カードの状態（ニアミント・スライトリープレイド・モデレトリープレイド・ヘビープレイド・その他）の番号 */
const 状態 = ["1", "2", "3", "4", "5"];

function 使える行(): { 番号: string; 名前: string } | null {
  const r = query(
    `select m.id, m.name from mtb_discount m where m.name like $1
       and (select count(*) from dtb_discount_card_condition c where c.discount_id = m.id) = ${状態.length} order by m.id limit 1`,
    [`${頭}%`],
  );
  return r.length ? { 番号: String(r[0].id), 名前: String(r[0].name) } : null;
}

/** 「QA群割引率0302」にあたる印つきの販売割引率を用意し（無ければ足し）、番号と選択肢の表示名を返す */
export function QA群割引率を用意する(what: string): { 番号: string; 名前: string; 足した: boolean } {
  const あれば = 使える行();
  if (あれば) return { ...あれば, 足した: false };
  const [番号] = insertMarkedRows(`${what}（${頭}の行）`, { table: "mtb_discount", key: "id", markColumn: "name", rows: [{ name: `${頭}-${RUN_MARK}` }] });
  if (!番号) throw new Error(`${what}: 販売割引率に行を足せなかった`);
  insertOwnRows(`${what}（${頭}の状態ごとの率）`, {
    table: "dtb_discount_card_condition", parentColumn: "discount_id",
    rows: 状態.map((s) => ({ discount_id: 番号, card_condition_id: s, rate: "1" })),
    owner: { sql: `select id from mtb_discount where name like $1`, params: [`${頭}%`] },
  });
  const 後 = 使える行();
  if (!後) throw new Error(`${what}: 足した販売割引率の行 ${番号} が読めない`);
  return { ...後, 足した: true };
}

/** タグの名称（共有のマスタを確かめるだけ。書かない） */
export function タグの名称(タグID: string): string | null {
  const r = query(`select name from dtb_tag where id = $1::int`, [タグID]);
  return r.length ? String(r[0].name) : null;
}

/** 商品に付いているタグが「最新入荷アイテム」（タグID 1）の商品の数（人の商品を含む。数えるだけ） */
export function 最新入荷タグの商品数(): number {
  return Number(query(`select count(distinct pt.product_id) as c from dtb_product_tag pt where pt.tag_id = 1`)[0].c);
}

/** 商品コード（実行の印つき）の商品の、本店の在庫の合計（確かめ用。読むだけ） */
export function 商品の在庫の合計(商品コード: string): number | null {
  const r = query(`select sum(ps.stock) as s from dtb_product_class pc join dtb_product_stock ps on ps.product_class_id = pc.id where pc.product_code = $1 and ps.base_info_id = 1 and ps.stock_location_id = 1`, [商品コード]);
  return r.length && r[0].s !== null ? Number(r[0].s) : null;
}
