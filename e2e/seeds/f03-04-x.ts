/**
 * F03-04 カテゴリ一覧（2026-11-16 に書いた 020〜022）のための、カテゴリに紐づく商品。正本: cases/F03-04_seed_data.tsv の S-F03-04-PRODUCTS
 *
 * シード表の商品ID B・C・D（商品コード F0304-LATEST-001・F0304-FORMAT-001・F0304-OTHER-001）は、本店公開・カテゴリに紐付き・検索サービスの索引にもそのカテゴリで登録されている商品。
 * ケースの中で（索引に載せる商品は束にまとめ、フィードは1回だけ送る）、画面で次を行う: グッズ商品CSV登録で商品を作り（商品コード・商品名は実行の印つき）、
 * 商品登録編集で商品カテゴリを「【予約販売】FF」「ラヴニカの献身」「デッキケース」（seeds/f03-04.ts の試験用カテゴリ）だけにし、在庫を入庫して承認し、
 * 「ユニサーチフィード作成」の「フィードファイルを更新する」で送って、公開側のカテゴリの商品一覧に出るまで待つ。
 * （S-F03-04-PRODUCTS 自体は既存商品に読み替える共有のシード。ここでは作り直さず、商品B・C・Dに当たる商品を、ケースの前に束で用意する。）
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { 入庫して承認する } from "../pages/admin/f03_02_seed_ops";
import { 商品のカテゴリを選ぶ } from "../pages/admin/f01_02_layout";
import { readExistingGoodsChildCategoryId } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { FrontProductList, 公開側の場, 店舗の入口 } from "../pages/front/f03_01_product_list";
import { 索引の束, 束の注記 } from "./unisearch_batch";

export type 束のカテゴリ = { F: string; I: string; K: string };
export const 確認商品 = {
  B: { コード: "F0304-LATEST-001", 名: "最新セット確認商品" },
  C: { コード: "F0304-FORMAT-001", 名: "フォーマット確認商品" },
  D: { コード: "F0304-OTHER-001", 名: "その他カテゴリ確認商品" },
} as const;
export type 束の結果 = { 商品ID: Record<"B" | "C" | "D", string> };

let 渡されたカテゴリ: 束のカテゴリ | null = null;
const 束 = new 索引の束<束の結果>("F03-04（カテゴリ一覧から開く商品一覧）", async (browser: Browser) => {
  const c = 渡されたカテゴリ!;
  const seedId = "S-F03-04-PRODUCTS（020〜022）";
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 商品ID: Record<string, string> = {};
  const 対象: [keyof typeof 確認商品, string][] = [["B", c.F], ["C", c.I], ["D", c.K]];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const categoryId = await readExistingGoodsChildCategoryId(page);
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: `f0304-products-${RUN_MARK}.csv`, categoryId, branchStatus: "公開",
      lines: 対象.map(([k]) => ({ code: rc(確認商品[k].コード), nameJp: rc(確認商品[k].名), nameEn: rc(確認商品[k].名), productStatus: "公開" as const })),
      common: { "基準価格": "500", "販売価格": "500", "買取価格": "10", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0" },
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 180_000,
    });
    for (const [k, cat] of 対象) {
      const id = await openProductEditByCode(page, rc(確認商品[k].コード));
      商品ID[k] = id;
      await 商品のカテゴリを選ぶ(page, id, [cat], `${seedId}: 商品 ${確認商品[k].名} のカテゴリ`, issue);
    }
  });
  await 入庫して承認する(browser, 対象.map(([k]) => ({ 商品コード: rc(確認商品[k].コード), 数: 5 })), seedId, issue);
  reportSeedIssue(seedId, `商品（${対象.map(([k, cat]) => `${確認商品[k].名}→カテゴリID ${cat}`).join("・")}）を画面で作り、本店の在庫5を入庫して承認した。${束の注記("F03-04（カテゴリ一覧から開く商品一覧）")}`);
  return { 商品ID: 商品ID as 束の結果["商品ID"] };
}, async (ctx, r) => {
  const list = new FrontProductList(await ctx.newPage());
  const c = 渡されたカテゴリ!;
  const 様子: string[] = [];
  let ok = true;
  for (const [k, cat] of [["B", c.F], ["C", c.I], ["D", c.K]] as const) {
    await list.openCategory(店舗の入口.本店, cat);
    const ids = (await list.カードを読む()).map((x) => x.商品ID);
    if (!ids.includes(r.商品ID[k])) ok = false;
    様子.push(`カテゴリ ${cat} → ${ids.join(",") || "なし"}（待つ ${r.商品ID[k]}）`);
  }
  return { ok, 様子: 様子.join("／") };
});

/** 020〜022 のケースの前に呼ぶ。商品B・C・Dを作り、検索サービスの索引に出るまで待つ（最初の1回だけ。時間がかかる） */
export async function カテゴリの確認商品を用意する(browser: Browser, カテゴリ: 束のカテゴリ): Promise<束の結果> {
  渡されたカテゴリ = カテゴリ;
  void 公開側の場;
  return 束.用意する(browser);
}
