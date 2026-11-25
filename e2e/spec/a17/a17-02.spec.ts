/**
 * A17-02 関連記事取得 API（GET /article/related/{WP投稿ID}）。正本: cases/A17-02_test_cases.tsv
 * 書いたケース: 009（関連記事なし）。012〜024 の組合せのケースは、親になるデッキ・アーキタイプ・カード・イベント詳細が要るため書いていない
 * （記録 review/A17-02_progress_2026-11-25_dev.md）。
 * ケースの「ブラウザで開き、HTTPステータスと応答JSONを確認する」は、ページでAPIを開き、その応答（状態・本文）を読む。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { 関連記事を開く, 関連記事の応答 } from "../../pages/api/a17_02_related_articles";
import "../../seeds/a17-02";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-A17-02-009", async ({ page, step, expected }) => {
  let r!: 関連記事の応答;
  await step(1, async () => { r = await 関連記事を開く(page, 1300); });
  await step(2, async () => { note(`応答: 状態 ${r.状態}・本文 ${r.文字.slice(0, 600)}`); });
  await expected(async () => {
    expect.soft(r.状態, "HTTP ステータス").toBe(404);
    expect.soft(r.JSONか, "応答がJSONとして読める").toBe(true);
    expect.soft(r.文字, "応答JSONに「Not Found」を含む").toContain("Not Found");
  });
});
