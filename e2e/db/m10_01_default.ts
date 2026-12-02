/**
 * M10-01 IT-M10-01-049・050（2026-12-01）: 店舗基本情報の7つのトグルを「一度も保存されていない」状態（DBの列の既定値）にする書き込み。
 * 本店（店舗ID 1）の店舗基本情報は共有の設定。シードが書き換える前に画面で全項目を控え（pages/admin/m10_01_shop.ts の 元の値を控える）、
 * ケースの終わりに spec の 戻して() が画面から控えへ戻して確かめる。ここは lib/db_write.ts の窓口（updateOwnRows）だけを通す。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { updateOwnRows } from "../lib/db_write";

/** アプリの店舗基本情報の列の既定値（src/Eccube/Entity/BaseInfo.php の options.default）。初期データ投入で値を指定しないと、この値が入る */
export const トグルの既定値: Record<string, boolean> = {
  商品ごとの送料設定: false, 複数配送: false, 自動ログイン: false, 在庫切れ商品の非表示: false,
  仮会員: true, マイページの注文状況表示: true, お気に入り商品: true,
};
const 列: Record<string, string> = {
  商品ごとの送料設定: "option_product_delivery_fee", 複数配送: "option_multiple_shipping", 自動ログイン: "option_remember_me", 在庫切れ商品の非表示: "option_nostock_hidden",
  仮会員: "option_customer_activate", マイページの注文状況表示: "option_mypage_order_status_display", お気に入り商品: "option_favorite_product",
};

/**
 * 本店の店舗基本情報の7つのトグルを列の既定値にする（ほかの項目は、シードが画面で保存した S-M10-01-BASE-VALUE の値とスマレジ店舗コードのまま）。
 * 書き換える行は「店舗ID 1 で、スマレジ店舗コードがシードが画面で保存した値（保存済みコード）の行」に限る（ほかの回が書き換えた後なら件数が合わず取り消す）。
 */
export function トグルを既定値にする(what: string, 保存済みコード: string): void {
  const set: Record<string, string> = Object.fromEntries(Object.entries(トグルの既定値).map(([k, v]) => [列[k], v ? "true" : "false"]));
  updateOwnRows(`${what}: 本店の店舗基本情報の7つのトグルを列の既定値（未保存の状態）にする`, {
    table: "dtb_base_info", key: "id", ids: ["1"], set,
    owner: { sql: "select id from dtb_base_info where id = 1 and smaregi_shop_code = $1", params: [保存済みコード] },
  });
}
