/**
 * A17-03 PointGranterAPI連携（POST /admin_api/point_granter）。正本: cases/A17-03_test_cases.tsv（2026-12-04 足した）
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a17-03.ts。記録: review/A17-03_progress_2026-12-04.md
 * 「ブラウザの開発者ツールで要求を送り、Network で見る」の代わりに、試験ブラウザのコンテキストから要求を送り、HTTP ステータスと応答本文を読む。
 * 送り先は設計書のエンドポイントURL（/admin_api/point_granter）。customerId はシードが登録した試験会員のスマレジの会員の番号に読み替える。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import * as db from "../../db/a17_03";
import { GETで送る, POSTで送る, 要求, 応答, 連携内容, 空の配列だけか, 送り先 } from "../../pages/api/a17_03_point_granter";
import "../../seeds/a17-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 道具 = "開発者ツールのネットワークパネルの代わりに、試験ブラウザのコンテキストから要求を送り、応答の HTTP ステータスと本文を読む";
const 要約 = (r: 応答) => `${r.方法}・ヘッダ ${r.送ったヘッダ.join("・") || "なし"}・項目 ${r.送った項目.join("・") || "なし"} → HTTP ${r.ステータス}・本文 ${r.本文.slice(0, 300)}`;

function 正常要求(customerId: string, 契約: string, トークン: string): 要求 {
  return {
    ヘッダ: { X_contract_id: 契約, X_access_token: トークン },
    項目: { proc_name: "transaction_upd", params: 連携内容({ customerId, newPoint: 10, memo: "メモ内容", terminalTranDateTime: "2024-12-20T16:57:42+09:00", pointAttr: 2 }) },
  };
}
const 外す = (r: 要求, 名: string): 要求 => {
  const ヘッダ = { ...r.ヘッダ }, 項目 = { ...r.項目 };
  delete ヘッダ[名]; delete 項目[名];
  return { ヘッダ, 項目 };
};

caseTest("IT-A17-03-003", async ({ page, notes, step, expected }) => {
  const customerId = notes.get("〔customerId-A1703-003〕");
  const 基 = 正常要求(customerId, "A1703-003-CONTRACT", "A1703-003-TOKEN");
  const 結果: 応答[] = [];
  await step(1, async () => {
    supplement(道具);
    supplement(`customerId 22304 は、シードが登録した試験会員のスマレジの会員の番号 ${customerId} に読み替えた。正常要求の X_contract_id・X_access_token は正本が値を定めないので「A1703-003-CONTRACT」「A1703-003-TOKEN」（036 の形）。連携内容は設計書の形（data の先頭要素の rows）で、先頭行は 036 と同じ値`);
    note(`送り先: ${送り先()}`);
  });
  await step(2, async () => { const r = await POSTで送る(page, 外す(基, "X_contract_id")); 結果.push(r); note(`X_contract_id だけを省略: ${要約(r)}`); });
  await step(3, async () => {
    for (const 名 of ["X_access_token", "proc_name", "params"]) { const r = await POSTで送る(page, 外す(基, 名)); 結果.push(r); note(`${名} だけを省略: ${要約(r)}`); }
  });
  await step(4, async () => { note(`4回の HTTP ステータス: ${結果.map((r) => r.ステータス).join("・")}`); });
  await expected(async () => {
    const 名 = ["X_contract_id", "X_access_token", "proc_name", "params"];
    expect.soft(結果.length, "要求は4回").toBe(4);
    結果.forEach((r, i) => {
      expect.soft(r.ステータス, `${名[i]} だけを省略した要求の HTTP ステータス`).toBe(404);
      expect.soft(空の配列だけか(r) ? "[]" : r.本文.slice(0, 300), `${名[i]} だけを省略した要求の応答本文が空の配列「[]」だけ`).toBe("[]");
    });
  });
});

caseTest("IT-A17-03-036", async ({ page, notes, step, expected }) => {
  const customerId = notes.get("〔customerId-A1703-036〕");
  const メール = notes.get("〔会員メール-A1703-036〕");
  let r!: 応答;
  let 前: db.プレイヤーの値 | null = null;
  let 後: db.プレイヤーの値 | null = null;
  await step(1, async () => {
    supplement(道具);
    supplement(`customerId 17030036 は、シードが登録した試験会員（${メール}）のスマレジの会員の番号 ${customerId} に読み替えた`);
    前 = db.プレイヤーを読む(メール);
    note(`要求の前のプレイヤー: 保有ポイント ${前?.保有ポイント}・ポイント履歴 ${前?.履歴件数} 件`);
  });
  await step(2, async () => { r = await GETで送る(page, 正常要求(customerId, "A1703-CB036-CONTRACT", "A1703-CB036-TOKEN")); note(`GET（項目はクエリ）: ${要約(r)}`); });
  await step(3, async () => { note(`応答本文: ${r.本文.slice(0, 500)}`); });
  await step(4, async () => { 後 = db.プレイヤーを読む(メール); note(`DB の customerId ${customerId} のプレイヤー: 保有ポイント ${後?.保有ポイント}・ポイント履歴 ${後?.履歴件数} 件`); });
  await expected(async () => {
    expect.soft(空の配列だけか(r) ? "[]" : r.本文.slice(0, 300), "応答本文が空の配列「[]」だけ").toBe("[]");
    expect.soft(後?.保有ポイント, "保有ポイントが100のまま").toBe(100);
    expect.soft(後?.履歴件数, "ポイント履歴が追加されない（0件のまま）").toBe(0);
  });
});
