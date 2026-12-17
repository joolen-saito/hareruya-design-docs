/**
 * M06-05 の S-M06-05-MAX-PAGING（商品コード MAX-PG-M0605 の商品履歴 12,001件）。正本: cases/M06-05_seed_data.tsv
 * 買取は M06-06 と同じ作り方（フロントの店頭買取査定申込・サプライ品・DBでの履歴）で1件作り、その買取に実在庫情報と実在庫履歴を
 * 12,001件になるまでDBで足す（500件ずつ）。正本は12,001件の店頭買取注文・商品規格・実在庫・商品履歴だが、注文は1件にまとめた（履歴は商品履歴の1行ずつ。
 * 画面の一覧・ページ分割は履歴の件数で決まるので、確かめに関わらない）。商品コードは実行の印つき。
 */
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { 履歴を合計件数まで足す } from "../db/m06_05_max";
import { 受注ID } from "../db/m06_05";
import { 買取を作る } from "./m06-06";

export const 最大件数 = 12001;
export const MAX商品コード = (): string => rc("MAX-PG-M0605");

defineSeed("S-M06-05-MAX-PAGING", { needs: ["S-M06-06-ADM"] }, async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const r = await 買取を作る(browser, "MAXPG", {
    姓: "M0605-MAXPG姓",
    履歴: [{ コード: "MAX-PG-M0605", 商品名: "MAX-PG-M0605-商品", 数量: 1, 単価: 1200, 変更前: 10, 変更後: 11 }],
  }, issue);
  const n = 履歴を合計件数まで足す(受注ID(r.査定ID), r.コード[0], 最大件数, "M06-06試験管理者");
  issue(`シード作成時の問題（読み替え）: 買取は店頭買取査定申込で1件（査定ID ${r.査定ID}）作り、その買取に、同じ商品（商品コード ${r.コード[0]}）の実在庫情報と実在庫履歴を DB で ${n} 件になるまで足した（正本は12,001件の店頭買取注文。注文は1件にまとめた）。買取成立・買取日時は M06-06 の作り方と同じ`);
});
