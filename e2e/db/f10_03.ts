/**
 * F10-03 閲覧商品の連携のケースが使う DB の読み取り（参照だけ。書かない）。物理名はこのファイルの SQL の中にだけ書く。
 *
 * - 商品登録編集画面の商品規格の表は、規格（カードの状態など）を持つ商品だけに出る（アプリの admin/Product/product.twig の has_class）。
 *   グッズ商品CSVで作ったシードの商品（状態ニアミントの規格が1件）では表が出ないので、051〜055 の「公開・在庫・日本語版の商品規格NMの税抜価格のまま」を、
 *   画面の表の代わりに DB の商品規格から読む（2026-12-02 IT-F10-03-052・053: 表が無く0行と読んで落ちていた）。
 * - 表と同じく廃止の規格は除く。在庫は規格の在庫の行（店舗ごと）の合計、価格は販売価格（税抜）を円の整数で返す。
 */
import { query } from "../lib/db";

export type 規格の行 = { 公開状態: string; 言語: string; 状態: string; 商品コード: string; 在庫: string; 価格: string };

/** 商品の商品規格（廃止を除く。規格IDの順） */
export function 商品規格をDBで読む(商品ID: string): 規格の行[] {
  if (!/^\d+$/.test(商品ID)) throw new Error(`商品IDが数字でない（${商品ID}）`);
  return query(
    `select coalesce(s.name, '') as st, coalesce(l.name_jp, '') as lang, coalesce(cc.code, '') as cond, coalesce(pc.product_code, '') as code,
            coalesce((select sum(ps.stock) from dtb_product_stock ps where ps.product_class_id = pc.id), 0)::text as stock,
            round(pc.price02)::bigint::text as price
       from dtb_product_class pc
       left join mtb_product_status s on s.id = pc.product_status_id
       left join mtb_language l on l.id = pc.language_id
       left join mtb_card_condition cc on cc.id = pc.card_condition_id
      where pc.product_id = $1::int and coalesce(pc.product_status_id, 0) <> 3
      order by pc.id`,
    [商品ID],
  ).map((r) => ({ 公開状態: String(r.st ?? ""), 言語: String(r.lang ?? ""), 状態: String(r.cond ?? ""), 商品コード: String(r.code ?? ""), 在庫: String(r.stock ?? ""), 価格: String(r.price ?? "") }));
}
