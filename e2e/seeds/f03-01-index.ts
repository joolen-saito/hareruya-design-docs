/**
 * F03-01 商品一覧の、検索サービスの索引に載せた商品が要るシード。正本: cases/F03-01_seed_data.tsv
 *
 * 依頼者の決定（2026-11-11 夜）で開発環境のフィード連携ができるようになったので、前回まで見送っていた
 * FILTER-013・STORE-001・STORE-014・CBSTORE-089〜103・CBCATEGORY-104 を作る。19 個の組をまとめて作り、フィードを1回だけ送り、
 * 公開側の検索に出るまで待つ（seeds/f03_index_common.ts）。
 *
 * 作り方（シード表の投入方法のとおり）: グッズ商品CSV登録で、商品公開ステータス・支店の商品公開ステータス・検索ワードを行ごとに入れて取り込み、
 * 取込で作られたニアミントの規格を公開にし、店舗（本店・TC大阪支店）ごとに在庫編集で入庫して別の管理者が承認する。
 * 前回「DBへ直接設定」として見送った店舗別の公開状態は、グッズ商品CSVの商品公開ステータス・支店の商品公開ステータスで作れる。
 * 店舗別の在庫は、本店と大阪を編集できる管理者（F04 の部品と同じ）が店舗ごとの在庫編集で入れる。
 *
 * 決め打ちの識別の値（商品コード・商品名・検索ワード・カテゴリ名）には実行ごとの印を付ける（rc）。ケースも同じ印の値で検索する。
 * 「この検索語に一致する商品はこの2件だけ」は、印つきの検索ワードがこの実行だけのものであることで満たす。
 *
 * 正本の外で補ったこと（シードの注記に出す）:
 * - FILTER-013・CBCATEGORY-104 のカテゴリは、共有の左メニューの最上位に項目を増やさないため、サプライ・グッズの下に作った（F03-01 の 004・005・087 と同じ）。
 */
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { CategoryPage } from "../pages/admin/category";
import { Issue, カードの属性, 索引の商品 } from "../pages/admin/f03_index_seed";
import { Page } from "@playwright/test";
import { readGoodsRootCategoryId } from "../pages/admin/m03_23_seed_products";
import { 呼び名を控える, 索引のまとめ, 索引の組 } from "./f03_index_common";

type 公開 = "公開" | "非公開";
type 定め = {
  seedId: string;
  検索ワード: string;
  /** 正本の商品コード（＝商品名）と、本店・支店の公開、本店・大阪の在庫 */
  商品: { 商品コード: string; 本店: 公開; 支店: 公開; 在庫: [number, number]; カテゴリ?: true; 言語?: "英語"; カード?: Omit<カードの属性, "カード名"> }[];
  前の準備?: 索引の組["前の準備"];
  ほかの呼び名?: (前: Record<string, string>) => Record<string, string>;
};

const 公 = "公開" as const;
const 非 = "非公開" as const;
const cb = (n: string, ...items: [公開, 公開, number, number][]): 定め => ({
  seedId: `S-F03-01-CBSTORE-${n}`, 検索ワード: `組合せ確認商品-F0301-CB${n}`,
  商品: items.map(([本店, 支店, h, o], i) => ({ 商品コード: `F0301-CB${n}-${"AB"[i]}`, 本店, 支店, 在庫: [h, o] })),
});

/** サプライ・グッズの下にカテゴリを作る（共有の左メニューの最上位に項目を増やさない。F03-01 の 004・005・087 と同じ） */
async function グッズの下にカテゴリを作る(page: Page, 名: string, issue: Issue): Promise<Record<string, string>> {
  const 親 = await readGoodsRootCategoryId(page);
  const id = await new CategoryPage(page).createChild(親, { nameJp: rc(名), nameEn: "F0301 Index Category" }, (w) => issue(`カテゴリの登録の警告「${w}」`));
  issue(`シード作成時の問題（読み替え）: カテゴリ「${名}」（カテゴリID ${id}）は、共有の左メニューの最上位に項目を増やさないため、サプライ・グッズ（カテゴリID ${親}）の下に作った。検索パラメータは入れていない`);
  return { カテゴリID: id };
}

/** 013 の全条件（カード言語JP・Foil特殊・神話レア・赤・クリーチャー） */
const 全条件013: Omit<カードの属性, "カード名"> = { カードタイプ: ["クリーチャー"], カラー: ["赤"], レアリティ: "神話レア", Foil: "特殊" };

const 定めの一覧: 定め[] = [
  {
    seedId: "S-F03-01-FILTER-013", 検索ワード: "絞り込み確認商品-F0301-013",
    商品: [
      { 商品コード: "FILTER-ALL-013", 本店: "公開", 支店: "公開", 在庫: [3, 0], カテゴリ: true, カード: 全条件013 },
      { 商品コード: "FILTER-ALL-013-C1", 本店: "公開", 支店: "公開", 在庫: [3, 0], カテゴリ: true, カード: { ...全条件013, カードタイプ: ["アーティファクト"] } },
      { 商品コード: "FILTER-ALL-013-C2", 本店: "公開", 支店: "公開", 在庫: [3, 0], カテゴリ: true, カード: { ...全条件013, カラー: ["青"] } },
      { 商品コード: "FILTER-ALL-013-C3", 本店: "公開", 支店: "公開", 在庫: [3, 0], カテゴリ: true, カード: { ...全条件013, レアリティ: "レア" } },
      { 商品コード: "FILTER-ALL-013-C4", 本店: "公開", 支店: "公開", 在庫: [3, 0], カテゴリ: true, カード: { ...全条件013, Foil: "なし" } },
      { 商品コード: "FILTER-ALL-013-C5", 本店: "公開", 支店: "公開", 在庫: [3, 0], カテゴリ: true, 言語: "英語", カード: 全条件013 },
    ],
    前の準備: async (page, issue) => {
      issue("シード作成時の問題（読み替え）: 比較商品C1〜C4が満たさない1条件は正本が定めないので、C1はカードタイプ（アーティファクト）・C2はカラー（青）・C3はレアリティ（レア）・C4はFoil（なし）とした（C5は正本どおり言語が英語）。比較商品の在庫も正本が定めないので、FILTER-ALL-013と同じ本店3にした。商品の検索ワードは正本に無いので、反映の確かめのために印つきの「絞り込み確認商品-F0301-013」を入れた");
      return グッズの下にカテゴリを作る(page, "絞り込み確認カテゴリ-013", issue);
    },
    ほかの呼び名: (前) => ({ "〔カテゴリレコードID-F0301-013〕": 前.カテゴリID }),
  },
  {
    seedId: "S-F03-01-STORE-001", 検索ワード: "店舗確認商品-001",
    商品: [{ 商品コード: "HQ-001-F0301-001", 本店: 公, 支店: 非, 在庫: [5, 0] }, { 商品コード: "OSA-001-001", 本店: 非, 支店: 公, 在庫: [0, 4] }],
  },
  {
    seedId: "S-F03-01-STORE-014", 検索ワード: "店舗確認商品-014",
    商品: [{ 商品コード: "HQ-001-014", 本店: 公, 支店: 非, 在庫: [5, 0] }, { 商品コード: "OSA-001-014", 本店: 非, 支店: 公, 在庫: [0, 4] }],
  },
  cb("089", [公, 公, 0, 4], [公, 公, 5, 4]),
  cb("090", [公, 公, 5, 0], [公, 公, 5, 4]),
  cb("091", [公, 非, 5, 0]),
  cb("092", [公, 公, 0, 4]),
  cb("093", [公, 公, 5, 4]),
  cb("094", [公, 公, 0, 0]),
  cb("095", [公, 公, 0, 4]),
  cb("096", [公, 非, 5, 4], [公, 公, 5, 4]),
  cb("097", [公, 公, 5, 0]),
  cb("098", [公, 公, 5, 4]),
  cb("099", [公, 公, 0, 0]),
  cb("100", [公, 非, 0, 4]),
  cb("101", [公, 非, 5, 4]),
  cb("102", [公, 非, 0, 0]),
  cb("103", [公, 公, 0, 0], [公, 公, 5, 4]),
  {
    seedId: "S-F03-01-CBCATEGORY-104", 検索ワード: "組合せ確認カテゴリ商品-F0301-CB104",
    商品: [{ 商品コード: "F0301-CB104-A", 本店: 公, 支店: 公, 在庫: [5, 0], カテゴリ: true }, { 商品コード: "F0301-CB104-B", 本店: 公, 支店: 公, 在庫: [5, 0] }],
    前の準備: (page, issue) => グッズの下にカテゴリを作る(page, "組合せ確認カテゴリ-F0301-CB104", issue),
    ほかの呼び名: (前) => ({ "〔カテゴリレコードID-F0301-CB104〕": 前.カテゴリID }),
  },
];

function 実際の商品(d: 定め, 前: Record<string, string>): 索引の商品[] {
  return d.商品.map((i) => ({
    商品コード: rc(i.商品コード), 商品名: rc(i.商品コード), 検索ワード: rc(d.検索ワード), 本店: i.本店, 支店: i.支店,
    在庫: { 本店: i.在庫[0], 大阪: i.在庫[1] }, ...(i.カテゴリ ? { カテゴリID: 前.カテゴリID } : {}),
    ...(i.言語 ? { 言語: i.言語 } : {}), ...(i.カード ? { カード: { ...i.カード, カード名: rc(i.商品コード) } } : {}),
  }));
}

export const F0301索引 = new 索引のまとめ("F03-01", 定めの一覧.map((d) => ({
  名前: d.seedId,
  前の準備: d.前の準備,
  商品: (前: Record<string, string>) => 実際の商品(d, 前),
  // 反映の目印: 組の1件目（どの組も本店公開）を、検索ワードで本店の検索
  確かめ: (前: Record<string, string>) => [{ 店: "/ja" as const, 検索語: rc(d.検索ワード), 商品コード: [実際の商品(d, 前)[0].商品コード] }],
})));

/** ケースから: 正本の商品コードの商品の商品ID */
export function F0301の商品ID(seedId: string, 正本の商品コード: string): string {
  return F0301索引.作った(seedId, rc(正本の商品コード)).商品ID;
}

function defineF0301IndexSeed(seedId: string): void {
  const d = 定めの一覧.find((x) => x.seedId === seedId);
  if (!d) throw new Error(`${seedId} の定めが無い`);
  defineSeed(seedId, { needs: ["S-F03-01-ENV"] }, async ({ browser, notes }) => {
    const r = await F0301索引.用意する(browser, seedId);
    呼び名を控える(seedId, notes, r, d.商品.map((i) => rc(i.商品コード)), d.ほかの呼び名 ? d.ほかの呼び名(r.前) : {});
    reportSeedIssue(seedId, "シード作成時の問題（読み替え）: 作った商品は、商品管理「ユニサーチフィード作成」の「フィードファイルを更新する」で検索サービスへ送り、公開側の検索に出るまで待った（F03-01 の索引用の組をまとめて1回送る）。商品コード・商品名・検索ワードには実行の印を付けた");
  });
}

defineF0301IndexSeed("S-F03-01-FILTER-013");
defineF0301IndexSeed("S-F03-01-STORE-001");
defineF0301IndexSeed("S-F03-01-STORE-014");
defineF0301IndexSeed("S-F03-01-CBSTORE-089");
defineF0301IndexSeed("S-F03-01-CBSTORE-090");
defineF0301IndexSeed("S-F03-01-CBSTORE-091");
defineF0301IndexSeed("S-F03-01-CBSTORE-092");
defineF0301IndexSeed("S-F03-01-CBSTORE-093");
defineF0301IndexSeed("S-F03-01-CBSTORE-094");
defineF0301IndexSeed("S-F03-01-CBSTORE-095");
defineF0301IndexSeed("S-F03-01-CBSTORE-096");
defineF0301IndexSeed("S-F03-01-CBSTORE-097");
defineF0301IndexSeed("S-F03-01-CBSTORE-098");
defineF0301IndexSeed("S-F03-01-CBSTORE-099");
defineF0301IndexSeed("S-F03-01-CBSTORE-100");
defineF0301IndexSeed("S-F03-01-CBSTORE-101");
defineF0301IndexSeed("S-F03-01-CBSTORE-102");
defineF0301IndexSeed("S-F03-01-CBSTORE-103");
defineF0301IndexSeed("S-F03-01-CBCATEGORY-104");
