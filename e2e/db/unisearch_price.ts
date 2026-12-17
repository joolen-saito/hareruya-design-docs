/**
 * 検索サービスの索引の商品のシード（F05-01 など）で、画面で指定できない販売価格 0 円を DB で整える書き込み（依頼者決定 2026-11-10「印つきデータは何でも」）。
 * 物理名はこのファイルの SQL の中にだけ書く。書き込みは db/write_adapter.ts の writeTestData を通す。
 * 書く先は、E2E が画面で作った「実行の印つき」の商品コードの商品規格だけ。
 */
import { available } from "../lib/db";
import { writeTestData } from "./write_adapter";

/** 印つきの商品コードの商品規格の販売価格だけを設定する（印は商品コード。基準価格・買取価格は変えない） */
export function 商品の販売価格だけを設定する(商品コード: string, 販売価格: number): void {
  if (!available) throw new Error(`商品 ${商品コード} の販売価格は DB で設定する。この環境は DB へ接続できない`);
  const n = writeTestData({
    理由: `商品規格 ${商品コード} の販売価格を ${販売価格} にする`,
    sql: "update dtb_product_class set price02 = $2::int where product_code = $1",
    params: [商品コード, 販売価格],
    対象の確かめ: "select pc.id, pc.product_code from dtb_product_class pc where pc.product_code = $1", 確かめのparams: [商品コード], 印: 商品コード, 最大行数: 1,
  });
  if (n !== 1) throw new Error(`商品規格 ${商品コード} の販売価格: 書き込んだ行が ${n} 行（1行のはず）`);
}
