/**
 * M05-18 出荷指示リスト生成のシード（024。2026-12-04 足した）。正本: cases/M05-18_seed_data.tsv の S-M05-18-CBBULK-RESERVED-024
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。記録: review/M05-18_progress_2026-12-02.md の 12/04 の節。
 *
 * 作り方は seeds/m05-18.ts と同じ（グッズ商品CSV登録と在庫変更CSV（入庫と承認）を100商品・50商品の2回に分けて150商品を作り、フロントで登録した試験会員が
 * 150商品を各1個カートに入れて1回で注文する）。カートに入れる順は、先頭が「予約商品M0518-CB024-001」、その後が「通常商品M0518-CB024-002〜150」。
 *
 * 正本の外の補い（読み替え。エビデンスの注記にも出す）:
 * - 配送方法「M0518-CB024-配送」は新しく作らず、出荷指示リストから除外しない既存の配送方法で注文する（フロントの注文の部品が選ぶ）。
 * - 支払方法: 合計 150,000円は開発環境の「代金引換」の上限（99,999円）を超えるので、部品が代わりの支払方法（郵便振替など）を選ぶ。
 * - 会員のメールアドレス・商品コード・商品名に実行の印を付ける。注文日時 2026-08-15 10:00 は DB で書く。受注サブ情報は新しいアプリに表が無く作らない。
 */
import { 受注IDの, 受注日時を書き足す } from "../db/m05_09";
import { 受注の明細の様子 } from "../db/m05_18_c";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { 会員が商品を注文する } from "../pages/front/m05_front_order";
import { markedMail, 本会員を作る } from "./f06-member";

const PW = "Passw0rd!M0518E2E";
const 三桁 = (n: number) => String(n).padStart(3, "0");

defineSeed("S-M05-18-CBBULK-RESERVED-024", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const defs = Array.from({ length: 150 }, (_, i) => ({
    商品コード: rc(`M0518-CB024-P${三桁(i + 1)}`),
    商品名: rc(i === 0 ? "予約商品M0518-CB024-001" : `通常商品M0518-CB024-${三桁(i + 1)}`),
    価格: "1000", 入庫数: 2,
  }));
  // 在庫変更CSVの取込は100行ごとに分けて取り込み、履歴も100行ごとに1行になる（ec-cube-enterprise StockChangeCsvImportHandler の CSV_CHUNK_SIZE=100）。
  // 部品（商品を作って入庫する）は履歴が1行であることを確かめるので、100商品と50商品の2回に分けて作る（12/04 13:41・14:42 の回で履歴2行で止まった）
  const made = [...await 商品を作って入庫する(browser, seed.シードID, defs.slice(0, 100), issue), ...await 商品を作って入庫する(browser, seed.シードID, defs.slice(100), issue)];
  if (made.length !== 150) throw new Error(`${seed.シードID}: 作った商品が ${made.length} 件（150件のはず）`);
  await 本会員を作る(browser, { 姓: "出荷指示", 名: "試験CB024", セイ: "シュッカシジ", メイ: "シケン", 前半: "cbm0518-024", パスワード: PW });
  const メール = markedMail("cbm0518-024");
  const 注文番号 = await 会員が商品を注文する(browser, { メール, パスワード: PW }, made.map((p) => ({ 商品ID: p.productId, 数量: 1 })), `${seed.シードID}: 150商品の注文`);
  const 受注ID = 受注IDの(注文番号, メール);
  受注日時を書き足す(`${seed.シードID}: 注文日時`, [受注ID], メール, "2026-08-15 10:00:00");
  const s = 受注の明細の様子(受注ID);
  if (s.商品の明細 !== 150) throw new Error(`${seed.シードID}: 受注 ${受注ID} の商品の明細が ${s.商品の明細} 件（150件のはず）`);
  if (!s.先頭の商品名.includes("予約")) throw new Error(`${seed.シードID}: 受注 ${受注ID} の先頭の明細の商品名が「${s.先頭の商品名}」（予約商品のはず）`);
  issue(`グッズ商品CSV登録で150商品（${made[0].商品コード}〜${made[149].商品コード}）を作って入庫し、試験会員 ${メール} がフロントで150商品を各1個カートに入れ（先頭が予約商品）、1回で注文した` +
    `（受注ID ${受注ID}・注文番号 ${注文番号}）。受注の明細 ${s.明細} 件（うち商品 ${s.商品の明細} 件）・番号の小さい順の先頭の明細「${s.先頭の商品名}」を DB で確かめた。` +
    "注文日時 2026-08-15 10:00 は DB で書いた。配送方法は出荷指示リストから除外しない既存のもの。受注サブ情報は新しいアプリに表が無く作っていない");
  notes.set("〔受注ID-M0518-CB024〕", 受注ID);
  notes.set("〔注文番号-M0518-CB024〕", 注文番号);
});
