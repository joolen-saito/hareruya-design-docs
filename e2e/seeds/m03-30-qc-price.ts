/**
 * M03-30 基準価格変更CSV登録の群QC（取込が公開側の商品一覧へ届くこと。074）のシード。正本: cases/M03-30_seed_data.tsv の S-M03-30-QC-PRICE-074
 * 共通の管理者・マスタ・商品の作り方は seeds/m03-30-qc.ts。
 *
 * - 取込ファイル m0330qc-002.tsv は、シード表のとおり UTF-8・タブ区切りの2行（見出し「商品ID」「言語ID」「基準価格」「買取価格」「原価単価」の5列）。
 *   アプリの画面・雛形は原価単価の無い4列で、設計どおりの5列のファイルは受け付けない（ECCUBE_HARERUYA-4008。2026-11-28 時点で未対応）。正本のとおり5列で作る。
 *   ファイル名には実行の印を付け、同じファイル名の基準価格変更の取込履歴が0件であることを DB を読んで確かめる。
 * - 「検索の索引に反映済み」は、この機能の QC の索引用の商品をまとめて作り、フィードを1回送って待つ（seeds/m03-30-qc.ts）。
 */
import * as price from "../db/m03_30_price";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { QC作った商品, QC商品の定め, 取込ファイルを書く, 索引に載せる, 索引の商品を用意する } from "./m03-30-qc";

export const M0330QCの見出し = ["商品ID", "言語ID", "基準価格", "買取価格", "原価単価"];

export type M0330QC = QC作った商品 & { ファイル: string; ファイル名: string };
const 作った = new Map<string, M0330QC>();
/** ケースから: シードが作った商品と取込ファイル（ケース番号で引く） */
export function m0330QC(ケース: string): M0330QC {
  const v = 作った.get(ケース);
  if (!v) throw new Error(`M03-30 ${ケース} の QC のシードをまだ作っていない`);
  return v;
}

const seedId = "S-M03-30-QC-PRICE-074";
const d: QC商品の定め = { seedId, 商品コード: "QC30002", 商品名: "QC連携M0330002", 買取価格: "600", 原価単価: "0", 在庫: true };
索引に載せる(d);
defineSeed(seedId, { needs: ["S-M03-30-QC-ADM", "S-M03-30-QC-MASTERS"] }, async ({ browser, notes }) => {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const p = await 索引の商品を用意する(browser, seedId);
  notes.set("〔商品ID-M0330-QC002〕", p.商品ID);
  notes.set("〔商品規格ID-M0330-QC002〕", p.商品規格ID);
  const f = 取込ファイルを書く(seedId, "m0330qc-002.tsv", M0330QCの見出し, [p.商品ID, "1", "1200", "600", "0"]);
  const 同名 = price.取込履歴の件数("基準価格変更", f.ファイル名);
  if (同名 !== 0) throw new Error(`${seedId}: ファイル名 ${f.ファイル名} の基準価格変更の取込履歴が既に ${同名} 件ある`);
  issue(`取込ファイル m0330qc-002.tsv は、ファイル名に実行の印を付けた ${f.ファイル名} で作った（UTF-8・タブ区切り・2行・5列。商品IDは控えた ${p.商品ID}）。同じファイル名の基準価格変更の取込履歴が0件であることを DB を読んで確かめた`);
  作った.set("074", { ...p, ...f });
});
