/**
 * M03-31 セール用価格変更CSV登録の群QC（取込が公開側の商品詳細・商品一覧・ネット買取商品詳細・ネット買取商品一覧へ届くこと。071〜076）のシード。正本: cases/M03-31_seed_data.tsv
 * 共通の管理者・マスタ・商品の作り方は seeds/m03-30-qc.ts。
 *
 * - 取込ファイル m0331qc-00n.tsv は、シード表のとおり UTF-8・タブ区切りの2行（見出し「商品ID」「言語ID」「販売価格」「買取価格」「セールフラグ」「帯URL」「タグ(ID)」）。
 *   アプリは拡張子 .tsv をタブ区切りで読む（ec-cube-enterprise src/Eccube/Service/Csv/Importer/CsvImporter.php:178）。
 *   ファイル名には実行の印を付ける（<正本の名前>-<印>.tsv。ケースは取込履歴にこのファイル名の行が加わったことを見る）。
 *   「同名の取込履歴0件」は、印つきのファイル名の取込履歴が0件であることを DB を読んで確かめる（消さない）。
 * - 見出し「言語ID」は、ECCUBE_HARERUYA-4023（2026-11-19 リプレース環境で修正を確認・11/25 完了）で取り込めるようになった。
 * - 072・075・076 の「検索の索引に反映済み」は、この機能の QC の索引用の商品をまとめて作り、フィードを1回送って待つ（seeds/m03-30-qc.ts）。
 */
import * as price from "../db/m03_30_price";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { QC作った商品, QC商品の定め, QC商品を作る, 取込ファイルを書く, 索引に載せる, 索引の商品を用意する } from "./m03-30-qc";

export const M0331QCの見出し = ["商品ID", "言語ID", "販売価格", "買取価格", "セールフラグ", "帯URL", "タグ(ID)"];

type 定め = { 番号: string; 種類: "NORMAL" | "SALE"; ケース: string; 索引: boolean; 在庫: boolean; 値: { 販売価格: string; 買取価格: string; セールフラグ: string } };
const 定めの一覧: 定め[] = [
  { 番号: "001", 種類: "NORMAL", ケース: "071", 索引: false, 在庫: true, 値: { 販売価格: "800", 買取価格: "600", セールフラグ: "1" } },
  { 番号: "002", 種類: "NORMAL", ケース: "072", 索引: true, 在庫: true, 値: { 販売価格: "800", 買取価格: "600", セールフラグ: "1" } },
  { 番号: "003", 種類: "SALE", ケース: "073", 索引: false, 在庫: true, 値: { 販売価格: "700", 買取価格: "600", セールフラグ: "0" } },
  { 番号: "004", 種類: "NORMAL", ケース: "074", 索引: false, 在庫: false, 値: { 販売価格: "900", 買取価格: "800", セールフラグ: "1" } },
  { 番号: "005", 種類: "NORMAL", ケース: "075", 索引: true, 在庫: false, 値: { 販売価格: "900", 買取価格: "800", セールフラグ: "1" } },
  { 番号: "006", 種類: "SALE", ケース: "076", 索引: true, 在庫: true, 値: { 販売価格: "700", 買取価格: "600", セールフラグ: "0" } },
];

export type M0331QC = QC作った商品 & { ファイル: string; ファイル名: string };
const 作った = new Map<string, M0331QC>();
/** ケースから: シードが作った商品と取込ファイル（ケース番号で引く） */
export function m0331QC(ケース: string): M0331QC {
  const v = 作った.get(ケース);
  if (!v) throw new Error(`M03-31 ${ケース} の QC のシードをまだ作っていない`);
  return v;
}

for (const t of 定めの一覧) {
  const seedId = `S-M03-31-QC-${t.種類}-${t.ケース}`;
  const d: QC商品の定め = {
    seedId, 商品コード: `QC31${t.番号}`, 商品名: `QC連携M0331${t.番号}`, 買取価格: "600", 原価単価: "0",
    ...(t.種類 === "SALE" ? { セール販売価格: "800" } : {}), 在庫: t.在庫,
  };
  if (t.索引) 索引に載せる(d);
  defineSeed(seedId, { needs: ["S-M03-30-QC-ADM", "S-M03-30-QC-MASTERS"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const p = t.索引 ? await 索引の商品を用意する(browser, seedId) : await QC商品を作る(browser, d, issue);
    notes.set(`〔商品ID-M0331-QC${t.番号}〕`, p.商品ID);
    notes.set(`〔商品規格ID-M0331-QC${t.番号}〕`, p.商品規格ID);
    const f = 取込ファイルを書く(seedId, `m0331qc-${t.番号}.tsv`, M0331QCの見出し, [p.商品ID, "1", t.値.販売価格, t.値.買取価格, t.値.セールフラグ, "", ""]);
    const 同名 = price.取込履歴の件数("セール用価格変更", f.ファイル名);
    if (同名 !== 0) throw new Error(`${seedId}: ファイル名 ${f.ファイル名} のセール用価格変更の取込履歴が既に ${同名} 件ある`);
    issue(`取込ファイル m0331qc-${t.番号}.tsv は、ファイル名に実行の印を付けた ${f.ファイル名} で作った（UTF-8・タブ区切り・2行。商品IDは控えた ${p.商品ID}）。同じファイル名のセール用価格変更の取込履歴が0件であることを DB を読んで確かめた`);
    作った.set(t.ケース, { ...p, ...f });
  });
}
