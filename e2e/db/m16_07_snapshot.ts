/**
 * M16-07 018（買取価格の更新で、買取価格対応表以外の表が変わらないこと）の DB 確認（参照だけ。2026-11-28）。
 * 表ごとに、全行の内容から作った指紋（行ごとの md5 を並べ替えてつないだ md5）と件数を、1つの照会で読む。
 * 共有の開発環境では、ほかの方の操作でも表は変わる（変わった表は名前で分かるので、判定のときに見分ける）。物理名はこのファイルの SQL の中だけ。
 */
import { query } from "../lib/db";

/** 除く表（買取価格対応表）以外の全表の「件数:指紋」。表の名前 → 値 */
export function 買取価格対応表以外の表の指紋(): Map<string, string> {
  const rows = query(
    `select t.table_name as n,
            (xpath('/row/c/text()', query_to_xml(format('select count(*)::text || '':'' || md5(coalesce(string_agg(md5(x::text), '','' order by md5(x::text)), '''')) as c from %I.%I x', t.table_schema, t.table_name), false, true, '')))[1]::text as h
       from information_schema.tables t
      where t.table_schema = current_schema() and t.table_type = 'BASE TABLE' and t.table_name <> 'mtb_buy_price_list'
      order by t.table_name`,
  );
  return new Map(rows.map((r) => [String(r.n), String(r.h ?? "")]));
}

/** 2つの指紋の表で、値が違う表・片方にだけある表の名前 */
export function 違う表(前: Map<string, string>, 後: Map<string, string>): string[] {
  const names = new Set([...前.keys(), ...後.keys()]);
  return [...names].filter((n) => 前.get(n) !== 後.get(n)).sort();
}
