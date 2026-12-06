/**
 * A02-03 旧商品IDからポップアップ用の商品情報を1件取得 の 005・006〜009・021・023・025〜028（2026-12-04 足した）。正本: cases/A02-03_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。カードのマスタは 11/14 の決定で作ってよい（作り方は seeds/a02-03.ts の冒頭）。
 * 006〜009・025〜028 は、カードセット（特殊フラグ・リリース日）・プロモ・Foil の違うカード詳細を1つの旧商品IDに並べ、先の優先の段が効くことを見る。
 * 既に判定した 001〜004 などの spec（a02-03.spec.ts）の指紋を変えないよう、別のファイルにした。下の部品（開く・商品IDを見る・該当なしである）は a02-03.spec.ts と同じ。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseBody } from "../../lib/case";
import { 旧商品IDで開く, 値, 項目の名前, 要約, 応答 } from "../../pages/api/a02_popup";
import { 旧商品IDの } from "../../seeds/a02-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const NETWORK = "開発者ツールの Network の代わりに、開いたページの応答（状態・本文・送った要求の見出し）をそのまま読む";
const n = (v: string) => Number(v);

/** 正本の旧商品ID（ケースの文の値）を、シードが選んだカードの値で読み替えて開き、応答を注記に残す */
async function 開く(page: Page, lang: string, 正本の値: string, 実際の値: string, json = true): Promise<応答> {
  if (正本の値 !== 実際の値) note(`旧商品ID「${正本の値}」は、開発環境の既にあるカードの値「${実際の値}」で読み替えた`);
  const r = await 旧商品IDで開く(page, lang, 実際の値, json);
  note(`/api/popup/old/${lang}/${実際の値}${json ? ".json" : ""} の応答: ${要約(r)}`);
  return r;
}
const 旧 = (seedId: string) => 旧商品IDの(seedId).旧商品ID;

/** 該当なしの応答（状態404・本文がコードとメッセージの2項目だけ） */
function 該当なしである(r: 応答, what: string, メッセージ?: string): void {
  expect.soft(r.状態, `${what}: HTTPステータス`).toBe(404);
  expect.soft(項目の名前(r), `${what}: 応答本文の項目（コードとメッセージの2項目だけ）`).toEqual(["code", "message"]);
  expect.soft(値(r, "code"), `${what}: コード`).toBe(404);
  if (メッセージ !== undefined) expect.soft(値(r, "message"), `${what}: メッセージ`).toBe(メッセージ);
}

/** 1回開いて productId を見るケースの処理 */
function 商品IDを見る(lang: string, seedId: string, 正本の値: string, 返る: string, 返らない?: string, 状態200 = false): CaseBody {
  return async ({ page, notes, step, expected }) => {
    let r!: 応答;
    await step(1, async () => { note(NETWORK); r = await 開く(page, lang, 正本の値, 旧(seedId)); });
    await step(2, async () => { note(`HTTPステータス ${r.状態}・productId ${String(値(r, "productId"))}`); });
    await expected(async () => {
      if (状態200) expect.soft(r.状態, "HTTPステータス").toBe(200);
      expect.soft(値(r, "productId"), `productId（${返る}）`).toBe(n(notes.get(返る)));
      if (返らない) expect.soft(値(r, "productId"), `productId が ${返らない} でない`).not.toBe(n(notes.get(返らない)));
    });
  };
}

// ---- 005・006〜009・021・023・025〜028 ----

// 005: 削除済み商品・削除済み商品規格だけを持つ商品・非公開商品は対象外（3回とも 404）
caseTest("IT-A02-03-005", async ({ page, step, expected }) => {
  const r: 応答[] = [];
  const 正本 = ["A0203DELPROD-005", "A0203DELCLASS-005", "A0203PRIVATE-005"];
  for (const [i, 印] of ["A", "B", "C"].entries()) {
    await step(i + 1, async () => { if (i === 0) note(NETWORK); r[i] = await 開く(page, "ja", 正本[i], 旧(`S-A02-03-FILTER-005#${印}`)); });
  }
  await step(4, async () => { note(r.map((x, i) => `${正本[i]}: HTTPステータス ${x.状態}・本文 ${x.文字}`).join("／")); });
  await expected(async () => {
    expect.soft(r.map((x) => x.状態), "3回の HTTPステータス").toEqual([404, 404, 404]);
    該当なしである(r[0], "削除済み商品", "Not Found");
    該当なしである(r[1], "削除済み商品規格だけを持つ商品", "Not Found");
    該当なしである(r[2], "非公開商品", "Not Found");
  });
});

// 006〜009: 先の優先の段が、後続の優先条件より先に効く（ja で開く。A が返る）
caseTest("IT-A02-03-006", 商品IDを見る("ja", "S-A02-03-PRIORITY-006", "A0203PR1-006", "〔商品ID-A0203-006A〕", "〔商品ID-A0203-006B〕"));
caseTest("IT-A02-03-007", 商品IDを見る("ja", "S-A02-03-PRIORITY-007", "A0203PR2-007", "〔商品ID-A0203-007A〕", "〔商品ID-A0203-007B〕"));
caseTest("IT-A02-03-008", 商品IDを見る("ja", "S-A02-03-PRIORITY-008", "A0203PR3-008", "〔商品ID-A0203-008A〕", "〔商品ID-A0203-008B〕"));
caseTest("IT-A02-03-009", 商品IDを見る("ja", "S-A02-03-PRIORITY-009", "A0203PR4-009", "〔商品ID-A0203-009A〕", "〔商品ID-A0203-009B〕"));

// 021: 6条件がすべて等しい2商品のどちらか1件
caseTest("IT-A02-03-021", async ({ page, notes, step, expected }) => {
  let r!: 応答;
  await step(1, async () => { note(NETWORK); r = await 開く(page, "en", "A0203TIE-021", 旧("S-A02-03-TIE-021")); });
  await step(2, async () => { note(`HTTPステータス ${r.状態}・productClassId ${String(値(r, "productClassId"))}`); });
  await expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    const 候補 = [n(notes.get("〔商品規格ID-A0203-021A〕")), n(notes.get("〔商品規格ID-A0203-021B〕"))];
    expect.soft(候補.includes(Number(値(r, "productClassId"))), `productClassId（${String(値(r, "productClassId"))}）が 〔商品規格ID-A0203-021A〕（${候補[0]}）か 〔商品規格ID-A0203-021B〕（${候補[1]}）のどちらか1件`).toBe(true);
  });
});

// 023: 商品状態が廃止の商品は対象外
caseTest("IT-A02-03-023", async ({ page, step, expected }) => {
  let r!: 応答;
  await step(1, async () => { note(NETWORK); r = await 開く(page, "ja", "A0203ABOL-023", 旧("S-A02-03-ABOLISHED-023")); });
  await step(2, async () => { note(`HTTPステータス ${r.状態}・本文 ${r.文字}`); });
  await expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(404);
    該当なしである(r, "商品状態が廃止の商品", "Not Found");
  });
});

// 025〜028: en で開く。B が返る
caseTest("IT-A02-03-025", 商品IDを見る("en", "S-A02-03-CBSPECIAL-025", "A0203-CB025-JN", "〔商品ID-A0203-025B〕", "〔商品ID-A0203-025A〕", true));
caseTest("IT-A02-03-026", 商品IDを見る("en", "S-A02-03-CBPROMO-026", "A0203-CB026-JN", "〔商品ID-A0203-026B〕", "〔商品ID-A0203-026A〕", true));
caseTest("IT-A02-03-027", 商品IDを見る("en", "S-A02-03-CBRELEASE-027", "A0203-CB027-JN", "〔商品ID-A0203-027B〕", "〔商品ID-A0203-027A〕", true));
caseTest("IT-A02-03-028", 商品IDを見る("en", "S-A02-03-CBFOIL-028", "A0203-CB028-JN", "〔商品ID-A0203-028B〕", "〔商品ID-A0203-028A〕", true));
