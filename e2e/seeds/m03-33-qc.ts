/**
 * M03-33 セール用高額商品価格変更CSV登録の群QC（取込が公開側の商品詳細・商品一覧へ届くこと。062〜065）のシード。正本: cases/M03-33_seed_data.tsv
 * 共通の管理者・マスタ・商品の作り方は seeds/m03-30-qc.ts。
 *
 * - 商品は基準価格1000・買取価格500・高額商品コードあり・割引率あり・本店のEC在庫5（062・063 はセールフラグ無効・販売価格1000、064・065 はセールフラグ有効・販売価格800）。
 *   割引率「割引率A」・部門「ショーケース」・販売種別「販売種別A」は開発環境に無いので読み替える（seeds/m03-30-qc.ts の注記）。
 * - 取込ファイル m0333qc-00n.tsv は、シード表のとおり UTF-8・タブ区切りの2行（見出し「商品コード」「販売価格」「セールフラグ」「帯URL」「タグ(ID)」）。
 *   アプリは商品コードで規格を引き、高額商品コードが空でない規格だけを対象にする（ec-cube-enterprise src/Eccube/Repository/ProductClassRepository.php:2485-2505）。
 *   データ行の商品コードは、実行の印を付けた実際の商品コード。ファイル名にも実行の印を付け、同じファイル名の取込履歴が0件であることを DB を読んで確かめる。
 * - 063・065 の「検索の索引に反映済み」は、この機能の QC の索引用の商品をまとめて作り、フィードを1回送って待つ（seeds/m03-30-qc.ts）。
 */
import { 取込履歴の件数, 取込種別 } from "../db/m03_32_high_price";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { QC作った商品, QC商品の定め, QC商品を作る, 取込ファイルを書く, 索引に載せる, 索引の商品を用意する } from "./m03-30-qc";

export const M0333QCの見出し = ["商品コード", "販売価格", "セールフラグ", "帯URL", "タグ(ID)"];

type 定め = { 番号: string; 種類: "HIGHNORMAL" | "HIGHSALE"; ケース: string; 索引: boolean; 値: { 販売価格: string; セールフラグ: string } };
const 定めの一覧: 定め[] = [
  { 番号: "001", 種類: "HIGHNORMAL", ケース: "062", 索引: false, 値: { 販売価格: "800", セールフラグ: "1" } },
  { 番号: "002", 種類: "HIGHNORMAL", ケース: "063", 索引: true, 値: { 販売価格: "800", セールフラグ: "1" } },
  { 番号: "003", 種類: "HIGHSALE", ケース: "064", 索引: false, 値: { 販売価格: "700", セールフラグ: "0" } },
  { 番号: "004", 種類: "HIGHSALE", ケース: "065", 索引: true, 値: { 販売価格: "700", セールフラグ: "0" } },
];

export type M0333QC = QC作った商品 & { ファイル: string; ファイル名: string };
const 作った = new Map<string, M0333QC>();
/** ケースから: シードが作った商品と取込ファイル（ケース番号で引く） */
export function m0333QC(ケース: string): M0333QC {
  const v = 作った.get(ケース);
  if (!v) throw new Error(`M03-33 ${ケース} の QC のシードをまだ作っていない`);
  return v;
}

for (const t of 定めの一覧) {
  const seedId = `S-M03-33-QC-${t.種類}-${t.ケース}`;
  const d: QC商品の定め = {
    seedId, 商品コード: `QC33${t.番号}`, 商品名: `QC連携M0333${t.番号}`, 買取価格: "500", 原価単価: "10",
    ...(t.種類 === "HIGHSALE" ? { セール販売価格: "800" } : {}), 高額商品コード: `HPQC33${t.番号}`, 割引率を選ぶ: true, 販売制限数: "5", 在庫: true,
  };
  if (t.索引) 索引に載せる(d);
  defineSeed(seedId, { needs: ["S-M03-30-QC-ADM", "S-M03-30-QC-MASTERS"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const p = t.索引 ? await 索引の商品を用意する(browser, seedId) : await QC商品を作る(browser, d, issue);
    notes.set(`〔商品ID-M0333-QC${t.番号}〕`, p.商品ID);
    notes.set(`〔商品規格ID-M0333-QC${t.番号}〕`, p.商品規格ID);
    const f = 取込ファイルを書く(seedId, `m0333qc-${t.番号}.tsv`, M0333QCの見出し, [p.商品コード, t.値.販売価格, t.値.セールフラグ, "", ""]);
    const 同名 = 取込履歴の件数(取込種別.セール用高額商品価格変更, f.ファイル名);
    if (同名 !== 0) throw new Error(`${seedId}: ファイル名 ${f.ファイル名} のセール用高額商品価格変更の取込履歴が既に ${同名} 件ある`);
    issue(`取込ファイル m0333qc-${t.番号}.tsv は、ファイル名に実行の印を付けた ${f.ファイル名} で作った（UTF-8・タブ区切り・2行。商品コードは印つきの ${p.商品コード}）。同じファイル名のセール用高額商品価格変更の取込履歴が0件であることを DB を読んで確かめた`);
    issue("グッズ商品CSVの販売制限数5・原価単価10・地域別販売制限0・スマレジ連携フラグ0はシード表のとおり。確認モーダルでの確定は、出たときだけ押す（共通のグッズ商品CSV登録の部品）");
    作った.set(t.ケース, { ...p, ...f });
  });
}
