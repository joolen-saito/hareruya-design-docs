/** M07-01 の12,001件の買取情報を、画面で作った実行の印つきの買取を写して足す書き込み（lib/db_write.ts の窓口を通す）。物理名はこのファイルの SQL の中にだけ書く */
import { RUN_MARK } from "../lib/run_marker";
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

const 一回 = 500;

/** 買取番号の買取（姓に実行の印つき）と同じ内容の買取を、注文者名の買取が合計件数になるまで写して足す（500件ずつ）。写す前後の件数を返す */
export function 買取を写して合計件数にする(買取番号: string, 姓: string, 合計件数: number): { 前: number; 後: number } {
  if (!/^\d+$/.test(買取番号)) throw new Error(`番号が数字でない（${買取番号}）`);
  const id = String(Number(買取番号));
  const 件数 = () => Number(query("select count(*) as n from dtb_buy_order where last_name = $1", [姓])[0].n);
  const 列 = query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'dtb_buy_order' and column_name <> 'id' order by ordinal_position`)
    .map((r) => String(r.column_name));
  if (列.length === 0) throw new Error("買取情報の列を読めない");
  const 前 = 件数();
  let n = 前;
  while (n < 合計件数) {
    const 今回 = Math.min(一回, 合計件数 - n);
    writeTestData({
      理由: `買取 ${買取番号}（実行の印つき）と同じ内容の買取を ${今回} 件足す（注文者名「${姓}」を12,001件にするため）`,
      sql: `insert into dtb_buy_order (${列.join(", ")}) select ${列.map((c) => `b.${c}`).join(", ")} from dtb_buy_order b cross join generate_series(1, $2::int) g where b.id = $1::int`,
      params: [id, 今回],
      対象の確かめ: "select b.id, b.customer_id, b.last_name from dtb_buy_order b where b.id = $1::int", 確かめのparams: [id], 印: RUN_MARK, 最大行数: 一回,
    });
    const 後 = 件数();
    if (後 <= n) throw new Error(`買取の件数が増えない（${n}→${後}）`);
    n = 後;
  }
  return { 前, 後: n };
}
