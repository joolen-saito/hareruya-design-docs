/**
 * M16-05 販売割引率一覧・M16-08 買取減額率一覧 の試験の行を、DBで足す・消す（画面に登録の手段が無いマスタ）。
 * lib/db_write.ts の窓口（insertMarkedRows・insertOwnRows・deleteOwnRows）だけを通す。物理名はこのファイルの SQL の中にだけ書く。
 *
 * - 割引率（減額率）の行は、名称に実行の印を含めて足す。組別の率は、その印つきの行にぶら下がる行として足す。
 * - 消すのは、この実行の印つきの名称の行と、それにぶら下がる組別の率だけ。
 */
import { insertMarkedRows, insertOwnRows, deleteOwnRows } from "../lib/db_write";
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";

export type 種類 = "販売割引率" | "買取減額率";
const 表 = (k: 種類) => (k === "販売割引率"
  ? { 親: "mtb_discount", 子: "dtb_discount_card_condition", 親の列: "discount_id" }
  : { 親: "mtb_buy_discount", 子: "dtb_buy_discount_card_condition", 親の列: "buy_discount_id" });

/** カード状態のコードからID（無ければ null） */
export function カード状態ID(code: string): string | null {
  return query(`select id from mtb_card_condition where code = $1 order by id limit 1`, [code])[0]?.id ?? null;
}

/** カード状態のコードの一覧（IDの昇順） */
export function カード状態のコード(): string[] {
  return query(`select code from mtb_card_condition order by id`).map((r) => String(r.code));
}

export type 足す行 = { 名称: string; 率: Record<string, string> };

/** 名称（実行の印つき）の行と、カード状態のコードごとの率を足す。足した行のIDを返す（行の順） */
export function 率の行を足す(k: 種類, what: string, 行: 足す行[]): string[] {
  const t = 表(k);
  const ids: string[] = [];
  for (const x of 行) {
    if (!x.名称.includes(RUN_MARK)) throw new Error(`${what}: 名称「${x.名称}」に実行の印が無い`);
    const [id] = insertMarkedRows(what, { table: t.親, key: "id", markColumn: "name", rows: [{ name: x.名称 }] });
    if (!id) throw new Error(`${what}: ${k}の行「${x.名称}」を足せなかった`);
    ids.push(id);
    const 子 = Object.entries(x.率).map(([code, rate]) => {
      const c = カード状態ID(code);
      if (!c) throw new Error(`${what}: カード状態「${code}」が無い（共有のマスタには足さない）`);
      return { [t.親の列]: id, card_condition_id: c, rate };
    });
    if (子.length) insertOwnRows(what, { table: t.子, parentColumn: t.親の列, rows: 子, owner: { sql: `select id from ${t.親} where name like '%' || $1 || '%'`, params: [RUN_MARK] } });
  }
  return ids;
}

/** 足した行（ids）と、ぶら下がる組別の率を消す。ids のうち、まだあるものだけ */
export function 率の行を消す(k: 種類, what: string, ids: string[]): void {
  const t = 表(k);
  const 残り = ids.filter((id) => Number(query(`select count(*) as n from ${t.親} where id = $1::int`, [id])[0].n) > 0);
  if (!残り.length) return;
  const owner = { sql: `select id from ${t.親} where name like '%' || $1 || '%'`, params: [RUN_MARK] };
  // 組別の率は1つの親に複数あるので、行の数だけ親の番号を並べて渡す（窓口は消した行の数と番号の数が同じことを確かめる）
  const 子の親 = 残り.flatMap((id) => Array(Number(query(`select count(*) as n from ${t.子} where ${t.親の列} = $1::int`, [id])[0].n)).fill(id) as string[]);
  if (子の親.length) deleteOwnRows(what, { table: t.子, key: t.親の列, ids: 子の親, owner });
  deleteOwnRows(what, { table: t.親, key: "id", ids: 残り, owner });
}

export function 残っている行の数(k: 種類, ids: string[]): number {
  if (!ids.length) return 0;
  return Number(query(`select count(*) as n from ${表(k).親} where id = any(string_to_array($1, ',')::int[])`, [ids.join(",")])[0].n);
}

/** カード状態・割引率（減額率）・組別の率の全レコード（件数と保存値を比べるため。行ごとの文字列） */
export function 全レコード(k: 種類): { カード状態: string[]; 率: string[]; 組別: string[] } {
  const t = 表(k);
  const rows = (sql: string) => query(sql).map((r) => JSON.stringify(r));
  return {
    カード状態: rows(`select * from mtb_card_condition order by id`),
    率: rows(`select * from ${t.親} order by id`),
    組別: rows(`select * from ${t.子} order by ${t.親の列}, card_condition_id`),
  };
}
