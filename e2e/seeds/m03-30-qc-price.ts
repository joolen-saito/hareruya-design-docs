/**
 * M03-30 基準価格変更CSV登録の群QC（取込が公開側の商品詳細・商品一覧・ネット買取商品詳細・ネット買取商品一覧へ届くこと。073〜076）のシード。
 * 正本: cases/M03-30_seed_data.tsv の S-M03-30-QC-PRICE-073・074、S-M03-30-QC-BUY-075・076
 * 共通の管理者・マスタ・商品の作り方は seeds/m03-30-qc.ts。
 *
 * - 取込ファイル m0330qc-00n.tsv は、シード表のとおり UTF-8・タブ区切りの2行（見出し「商品ID」「言語ID」「基準価格」「買取価格」「原価単価」の5列）。
 *   アプリの画面・雛形は原価単価の無い4列で、設計どおりの5列のファイルは受け付けない（ECCUBE_HARERUYA-4008。2026-11-28 時点で未対応）。正本のとおり5列で作る。
 *   ファイル名には実行の印を付け、同じファイル名の基準価格変更の取込履歴が0件であることを DB を読んで確かめる。
 * - 本店のEC在庫5は、シード表の状態・属性にある 073・074 だけ（075・076 のネット買取の商品は在庫を入れない）。
 * - 074・076 の「検索の索引に反映済み」は、この機能の QC の索引用の商品をまとめて作り、フィードを1回送って待つ（seeds/m03-30-qc.ts）。
 */
import * as price from "../db/m03_30_price";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { QC作った商品, QC商品の定め, QC商品を作る, 取込ファイルを書く, 索引に載せる, 索引の商品を用意する } from "./m03-30-qc";

export const M0330QCの見出し = ["商品ID", "言語ID", "基準価格", "買取価格", "原価単価"];

type 定め = { 番号: string; 種類: "PRICE" | "BUY"; ケース: string; 索引: boolean; 在庫: boolean; 値: { 基準価格: string; 買取価格: string; 原価単価: string } };
const 定めの一覧: 定め[] = [
  { 番号: "001", 種類: "PRICE", ケース: "073", 索引: false, 在庫: true, 値: { 基準価格: "1200", 買取価格: "600", 原価単価: "0" } },
  { 番号: "002", 種類: "PRICE", ケース: "074", 索引: true, 在庫: true, 値: { 基準価格: "1200", 買取価格: "600", 原価単価: "0" } },
  { 番号: "003", 種類: "BUY", ケース: "075", 索引: false, 在庫: false, 値: { 基準価格: "1200", 買取価格: "800", 原価単価: "0" } },
  { 番号: "004", 種類: "BUY", ケース: "076", 索引: true, 在庫: false, 値: { 基準価格: "1200", 買取価格: "800", 原価単価: "0" } },
];

export type M0330QC = QC作った商品 & { ファイル: string; ファイル名: string };
const 作った = new Map<string, M0330QC>();
/** ケースから: シードが作った商品と取込ファイル（ケース番号で引く） */
export function m0330QC(ケース: string): M0330QC {
  const v = 作った.get(ケース);
  if (!v) throw new Error(`M03-30 ${ケース} の QC のシードをまだ作っていない`);
  return v;
}

for (const t of 定めの一覧) {
  const seedId = `S-M03-30-QC-${t.種類}-${t.ケース}`;
  const d: QC商品の定め = { seedId, 商品コード: `QC30${t.番号}`, 商品名: `QC連携M0330${t.番号}`, 買取価格: "600", 原価単価: "0", 在庫: t.在庫 };
  if (t.索引) 索引に載せる(d);
  defineSeed(seedId, { needs: ["S-M03-30-QC-ADM", "S-M03-30-QC-MASTERS"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const p = t.索引 ? await 索引の商品を用意する(browser, seedId) : await QC商品を作る(browser, d, issue);
    notes.set(`〔商品ID-M0330-QC${t.番号}〕`, p.商品ID);
    notes.set(`〔商品規格ID-M0330-QC${t.番号}〕`, p.商品規格ID);
    const f = 取込ファイルを書く(seedId, `m0330qc-${t.番号}.tsv`, M0330QCの見出し, [p.商品ID, "1", t.値.基準価格, t.値.買取価格, t.値.原価単価]);
    const 同名 = price.取込履歴の件数("基準価格変更", f.ファイル名);
    if (同名 !== 0) throw new Error(`${seedId}: ファイル名 ${f.ファイル名} の基準価格変更の取込履歴が既に ${同名} 件ある`);
    issue(`取込ファイル m0330qc-${t.番号}.tsv は、ファイル名に実行の印を付けた ${f.ファイル名} で作った（UTF-8・タブ区切り・2行・5列。商品IDは控えた ${p.商品ID}）。同じファイル名の基準価格変更の取込履歴が0件であることを DB を読んで確かめた`);
    作った.set(t.ケース, { ...p, ...f });
  });
}
