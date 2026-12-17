/** M05-11 受注情報編集のシード（共有: 価格帯・Foil・フレーム・状態EX の5商品の受注）。型は seeds/m05-11-f.ts と同じ */
import { rc } from "../lib/run_marker";
import { 商品注文のシード } from "./m05-11-f";

const 入庫 = [{ 数量: 10, 仕入単価: "100" }];
const 商品 = [
  { code: "M0511-PRODUCT-1", name: "表示確認商品【日/NM】Foil", カード: { Foil: "通常" }, 入庫 },
  { code: "M0511-PRODUCT-2", name: "表示確認商品【日/NM】通常", カード: { Foil: "なし", フレーム: "通常" }, 入庫 },
  { code: "M0511-PRODUCT-3", name: "表示確認商品【日/NM】特殊Foil", カード: { Foil: "特殊" }, 入庫 },
  { code: "M0511-PRODUCT-4", name: "表示確認商品【日/NM】特殊フレーム", カード: { フレーム: "特殊" }, 入庫 },
  // 正本のシード表どおり、商品5は規格の状態はニアミントのまま、商品名を「表示確認商品【日/EX】」にする（設計書: 商品名の【言語/状態】の状態部分が NM～HP 以外なら、それを状態アイコンにする）
  { code: "M0511-PRODUCT-5", name: "表示確認商品【日/EX】", 入庫 },
];
/** 受注の明細の商品コード */
export const 明細のコード = ["M0511-PRODUCT-1", "M0511-PRODUCT-2", "M0511-PRODUCT-3", "M0511-PRODUCT-4", "M0511-PRODUCT-5"];
/** 受注の明細の商品名（印を付ける前の値。明細のコードと同じ順） */
export const 明細の商品名 = 明細のコード.map((c) => 商品.find((p) => p.code === c)!.name);
const 価格 = ["0", "979", "980", "4799", "4800"];

商品注文のシード("S-M05-11-PRODUCT-READ", {
  番号: "共有PRODUCT", メール前半: "m0511-shared-product", 商品,
  注文: 商品.map((p) => ({ code: p.code, 数量: 1 })),
  整える: async (_p, items) => {
    for (let i = 0; i < 明細のコード.length; i++) await items.明細に入れる(rc(明細のコード[i]), { 価格: 価格[i] });
  },
});
