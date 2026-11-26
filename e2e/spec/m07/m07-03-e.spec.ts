/**
 * M07-03 買取情報編集 のうち、買取自動入庫バッチ（B06-01）が流れたあとのDB確認（143）。正本: cases/M07-03_test_cases.tsv
 *
 * 2回に分けて流す（B06-01 と同じ。seeds/m07-03-batch.ts の冒頭）。準備の回は手順1で止める（未判定・バッチ未実行）。
 * 手順1「買取自動入庫バッチを実行する」は、開発環境のバッチの環境が毎日 15:00（日本時間）に自動で流すのを待つことに読み替える（正本の外の補い）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { 買取状況の名前 } from "../../db/m07";
import { 本店の在庫 } from "../../db/m07_03";
import { バッチの実行を確かめる143 } from "../../seeds/m07-03-batch";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

caseTest("IT-M07-03-143", async ({ notes, step, expected }) => {
  const A = notes.get("〔買取番号-M0703-143-A〕"), B = notes.get("〔買取番号-M0703-143-B〕");
  let 準備!: ReturnType<typeof バッチの実行を確かめる143>["準備"];
  let 状況A: string | null = null, 状況B: string | null = null;
  let 在庫A: number | null = null, 在庫B: number | null = null;
  await step(1, async () => {
    supplement("買取自動入庫バッチは E2E から起動する入口が無い。開発環境のバッチの環境が毎日 15:00（日本時間）に自動で流すのを待つ形に読み替えた（依頼者決定 2026-11-20）");
    const r = バッチの実行を確かめる143();
    準備 = r.準備;
    note(`準備（${r.準備.作った日時}）のあとの買取自動入庫バッチの実行: ${r.実行.join("・")}`);
  });
  await step(2, async () => { 状況A = 買取状況の名前(A); 状況B = 買取状況の名前(B); });
  await step(3, async () => {
    在庫A = 本店の在庫(準備.商品コードA)?.在庫 ?? null;
    在庫B = 本店の在庫(準備.商品コードB)?.在庫 ?? null;
    note(`商品コードは、準備の回で作った実行の印つきの値（A: ${準備.商品コードA}・B: ${準備.商品コードB}）`);
  });
  await expected(async () => {
    expect.soft(状況A, `買取番号 ${A} の買取状況`).toBe("入庫済み");
    expect.soft(在庫A, "M0703-143-A の本店の在庫").toBe(12);
    expect.soft(状況B, `買取番号 ${B} の買取状況`).toBe("未登録在庫あり");
    expect.soft(在庫B, "M0703-143-B の本店の在庫").toBe(10);
  });
});
