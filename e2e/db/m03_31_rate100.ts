/**
 * M03-31 の「割引率に率が100%の選択肢、買取減額率に率が100%の選択肢を選ぶ」のための、印つきの割引率・買取減額率（依頼者決定 2026-12-07「3-aはおすすめ」・判断待ち29番）。
 * 開発環境の割引率・買取減額率には SP の率が 100% の選択肢が無く、割引率・買取減額率の画面は一覧を見るだけで登録できない。
 * そこで、名前に印を付けた「全部の状態が 100%」の割引率・買取減額率を1件ずつ DB で足し、次の回からはそれを使い回す（増やさない）。
 * 付ける相手は E2E が作った商品だけ（商品コードで持ち主を確かめる）。人の割引率・買取減額率・商品には触れない。
 */
import { query } from "../lib/db";
import { insertMarkedRows, insertOwnRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 割引率の頭 = "割引率M0331-率100-";
const 買取減額率の頭 = "買取減額率M0331-率100-";
/** カードの状態（ニアミント・スライトリープレイド・モデレトリープレイド・ヘビープレイド・その他）の番号 */
const 状態 = ["1", "2", "3", "4", "5"];

type 表 = { マスタ: string; 率の表: string; 率の親: string; 頭: string };
const 割引率: 表 = { マスタ: "mtb_discount", 率の表: "dtb_discount_card_condition", 率の親: "discount_id", 頭: 割引率の頭 };
const 買取減額率: 表 = { マスタ: "mtb_buy_discount", 率の表: "dtb_buy_discount_card_condition", 率の親: "buy_discount_id", 頭: 買取減額率の頭 };

/** 印つきで、全部の状態が 100% の行があればその番号（いちばん小さいもの） */
function 使える行(t: 表): string | null {
  const r = query(
    `select m.id from ${t.マスタ} m where m.name like $1 and (select count(*) from ${t.率の表} c where c.${t.率の親} = m.id and c.rate = 1) = ${状態.length}
       and (select count(*) from ${t.率の表} c where c.${t.率の親} = m.id) = ${状態.length} order by m.id limit 1`,
    [`${t.頭}%`],
  );
  return r.length ? String(r[0].id) : null;
}

function 用意する(what: string, t: 表): { 番号: string; 足した: boolean } {
  const あれば = 使える行(t);
  if (あれば) return { 番号: あれば, 足した: false };
  const [番号] = insertMarkedRows(`${what}（${t.頭}の行）`, { table: t.マスタ, key: "id", markColumn: "name", rows: [{ name: `${t.頭}${RUN_MARK}` }] });
  if (!番号) throw new Error(`${what}: ${t.マスタ} に行を足せなかった`);
  insertOwnRows(`${what}（${t.頭}の状態ごとの率）`, {
    table: t.率の表, parentColumn: t.率の親,
    rows: 状態.map((s) => ({ [t.率の親]: 番号, card_condition_id: s, rate: "1" })),
    owner: { sql: `select id from ${t.マスタ} where name like $1`, params: [`${t.頭}%`] },
  });
  if (使える行(t) === null) throw new Error(`${what}: 足した ${t.マスタ} の行 ${番号} が、全部の状態 100% になっていない`);
  return { 番号, 足した: true };
}

/** 率100%の割引率・買取減額率を用意し（無ければ印つきで足す）、E2E の商品に付ける。付けたあとの番号と、足したかを返す */
export function 率100の割引率と買取減額率を付ける(what: string, 商品: { 商品ID: string; 商品コード: string }[]): { 割引率: string; 買取減額率: string; 足した: string[] } {
  const a = 用意する(what, 割引率);
  const b = 用意する(what, 買取減額率);
  for (const p of 商品) {
    updateOwnRows(`${what}（商品 ${p.商品ID} に率100%を付ける）`, {
      table: "dtb_product", key: "id", ids: [p.商品ID], set: { discount_id: a.番号, buy_discount_id: b.番号 },
      owner: { sql: `select distinct pc.product_id from dtb_product_class pc where pc.product_code = $1`, params: [p.商品コード] },
    });
  }
  return { 割引率: a.番号, 買取減額率: b.番号, 足した: [a.足した ? "割引率" : "", b.足した ? "買取減額率" : ""].filter(Boolean) };
}
