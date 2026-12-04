/**
 * A02-05 更新商品規格取得API（/api/updateProducts/{開始日}/{終了日}）。正本: cases/A02-05_test_cases.tsv（2026-12-04 足した）
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a02-05.ts。記録: review/A02-05_progress_2026-12-04.md
 * ケースの「開発者ツールの Network で確かめる」の代わりに、開いたページの応答（状態・本文の JSON・送った要求）をそのまま読む（A02-01 と同じ）。
 * 件数を見るケース（003・014〜019）の日付は、開発環境にほかの方の更新日時が無い日へ読み替える（seeds/a02-05.ts の 日付の読み替え）。
 * 商品コードは実行の印つきの実際の値（seeds/a02-05.ts の A0205の）で探す。
 * 経路はケースの /api/updateProducts/… を設計書のエンドポイントURL /updateProducts/… に読み替える（pages/api/a02_05.ts の説明。条件付き）。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseBody } from "../../lib/case";
import * as db from "../../db/a02_05";
import { 一覧の応答, 更新商品規格を開く, 結果, 商品コードの要素, 要約, 認証の見出し } from "../../pages/api/a02_05";
import { A0205の, 使う日付 } from "../../seeds/a02-05";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const NETWORK = "開発者ツールの Network の代わりに、開いたページの応答（要求メソッド・状態・本文・送った要求の見出し）をそのまま読む";

/** 正本の日付で開く（読み替えがあれば読み替えた日付で開き、注記に残す） */
async function 開く(page: import("@playwright/test").Page, 開始日: string, 終了日: string, json = false): Promise<一覧の応答> {
  const a = 使う日付(開始日), b = 使う日付(終了日);
  if (a !== 開始日 || b !== 終了日) note(`日付 ${開始日}/${終了日} は、開発環境にほかの方の商品・商品規格の更新日時がある日なので、${a}/${b} に読み替えた（シードがこの日付で更新日時を書いた）`);
  const r = await 更新商品規格を開く(page, a, b, json);
  supplement(`ケースの URL「${new URL(r.ケースのURL).pathname}」は HTTP ${r.ケースのURLの状態}（${r.ケースのURLの種類}）。設計書（0502 A02-05）のエンドポイントURL「/updateProducts/{取得開始日}/{取得終了日}${json ? ".json" : ""}」に読み替えて開いた` +
    "（アプリと現行 pf-api の経路もこちら。設計書のリクエストのサンプルだけが /api/updateProducts/… で、設計書の中で食い違う）");
  note(`${new URL(r.URL).pathname} の応答: ${要約(r)}`);
  return r;
}
const コード = (seedId: string, 印 = "") => A0205の(seedId).規格[印].商品コード;

// ---- 001・002（認証なし・.json の有無） ----
function 認証なしで開く(seedId: string, json: boolean): CaseBody {
  return async ({ page, step, expected }) => {
    let r!: 一覧の応答;
    await step(1, async () => { note("ログインしていないブラウザ（管理画面・会員のログインをしていない新しい文脈）で開く"); r = await 開く(page, "2025-07-15", "2025-07-15", json); });
    await step(2, async () => {
      note(NETWORK);
      note(`要求メソッド ${r.方法}・HTTPステータス ${r.状態}・Content-Type ${r.種類}・認証の見出し ${認証の見出し(r).join("・") || "なし"}・本文の項目 ${Object.keys(r.本文 ?? {}).join("・")}`);
      note(`このケースの商品規格 ${コード(seedId)} の要素: ${商品コードの要素(r, コード(seedId)).length} 件`);
    });
    await expected(async () => {
      expect.soft(r.方法, "要求メソッド").toBe("GET");
      expect.soft(認証の見出し(r), "認証情報（Cookie・Authorization）を送っていない").toEqual([]);
      expect.soft(r.状態, "HTTPステータス").toBe(200);
      expect.soft(r.種類, "Content-Type が JSON").toContain("application/json");
      expect.soft(r.JSONか, "応答の本文が JSON として読める").toBe(true);
    });
  };
}
caseTest("IT-A02-05-001", 認証なしで開く("S-A02-05-BASE-001", false));
caseTest("IT-A02-05-002", 認証なしで開く("S-A02-05-BASE-002", true));

// ---- 003（境界） ----
caseTest("IT-A02-05-003", async ({ page, step, expected }) => {
  const s = "S-A02-05-BOUNDARY-003";
  const c = (印: string) => A0205の(`${s}#${印}`).規格[""].商品コード;
  let r!: 一覧の応答;
  await step(1, async () => { r = await 開く(page, "2025-08-02", "2025-08-02"); });
  await step(2, async () => {
    note(`count ${String(r.本文?.count)}・result の商品コード ${結果(r).map((e) => String(e.productCode)).join("・") || "なし"}`);
    note(`このケースの商品コード: PSTART ${c("A")}・CEND ${c("B")}・BEFORE ${c("C")}・AFTER ${c("D")}`);
  });
  await expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(結果(r).map((e) => String(e.productCode)).sort(), "result の商品コードは A0205-PSTART-003 と A0205-CEND-003 だけ").toEqual([c("A"), c("B")].sort());
    expect.soft(r.本文?.count, "count").toBe(2);
  });
});

// ---- 005（応答の形） ----
const 項目 = ["productId", "productCode", "name", "nameEn", "descriptionDetail", "descriptionDetailEn", "statusId", "statusName", "stock", "price02", "imageFileName",
  "categoryId", "categoryName", "strageCodeId", "storageCodeName", "languageCode", "cardsetCode", "cardConditionCode", "productClassUpdateDate", "productUpdateDate"];
caseTest("IT-A02-05-005", async ({ page, step, expected }) => {
  let r!: 一覧の応答;
  let 要素: Record<string, unknown>[] = [];
  await step(1, async () => { r = await 開く(page, "2025-07-15", "2025-07-15"); });
  await step(2, async () => {
    要素 = 商品コードの要素(r, コード("S-A02-05-BASE-005"));
    note(`ルートの項目: ${Object.keys(r.本文 ?? {}).map((k) => `${k}（${Array.isArray(r.本文?.[k]) ? "配列" : typeof r.本文?.[k]}）`).join("・")}`);
    note(`このケースの商品規格 ${コード("S-A02-05-BASE-005")} の要素の項目: ${要素[0] ? Object.keys(要素[0]).join("・") : "要素が無い"}`);
  });
  await expected(async () => {
    expect.soft(typeof r.本文?.count, "ルートの count が数値型").toBe("number");
    expect.soft(Array.isArray(r.本文?.result), "ルートの result が配列型").toBe(true);
    expect.soft(要素, `result に商品規格 ${コード("S-A02-05-BASE-005")} の要素が1件`).toHaveLength(1);
    expect.soft(Object.keys(要素[0] ?? {}).sort(), "result の要素の項目（20項目がそろう）").toEqual(expect.arrayContaining(項目));
    const 欠け = 結果(r).filter((e) => 項目.some((k) => !(k in e))).length;
    expect.soft(欠け, "result のどの要素も20項目を持つ（欠けた要素の数）").toBe(0);
  });
});

// ---- 006（DB の値との一致） ----
caseTest("IT-A02-05-006", async ({ page, step, expected }) => {
  const s = "S-A02-05-BASE-006";
  let r!: 一覧の応答;
  let e: Record<string, unknown> = {};
  let d!: db.DBの値;
  await step(1, async () => { r = await 開く(page, "2025-07-15", "2025-07-15"); });
  await step(2, async () => {
    const hit = 商品コードの要素(r, コード(s));
    expect(hit, `result に商品規格 ${コード(s)} の要素が1件`).toHaveLength(1);
    e = hit[0];
    note(`商品規格 ${コード(s)} の要素: ${JSON.stringify(e)}`);
  });
  await step(3, async () => {
    d = db.規格のDBの値(A0205の(s).規格[""].規格ID);
    note(`DB の値（商品・商品規格・在庫（店舗ID 1・EC-CUBE）・公開ステータス・略称タグ・言語・カードセット・カード状態・画像・カテゴリ・更新日時（日本時間））: ${JSON.stringify(d)}`);
  });
  await expected(async () => {
    const 同じ時刻 = (api: unknown, jst: string) => typeof api === "string" && Date.parse(api) === Date.parse(`${jst}+09:00`);
    expect.soft(e.productId, "productId").toBe(Number(d.商品ID));
    expect.soft(e.productCode, "productCode").toBe(d.商品コード);
    expect.soft(e.name, "name").toBe(d.商品名);
    expect.soft(e.nameEn, "nameEn").toBe(d.商品名英);
    expect.soft(e.descriptionDetail, "descriptionDetail").toBe(d.商品説明);
    expect.soft(e.descriptionDetailEn, "descriptionDetailEn").toBe(d.商品説明英);
    expect.soft(e.statusId, "statusId").toBe(Number(d.公開ステータスID));
    expect.soft(e.statusName, "statusName").toBe(d.公開ステータス名);
    expect.soft(String(e.stock), "stock（店舗ID 1・在庫場所 EC-CUBE の在庫）").toBe(d.在庫);
    expect.soft(Number(e.price02), "price02（数として同じ）").toBe(Number(d.販売価格));
    expect.soft(String(e.price02), "price02（丸めた跡が無い。DB の値の小数部が0）").toBe(String(Number(d.販売価格)));
    expect.soft(e.imageFileName, "imageFileName").toBe(d.画像.join(","));
    expect.soft(e.categoryId, "categoryId").toBe(d.カテゴリ.map((c) => c.ID).join(","));
    expect.soft(e.categoryName, "categoryName").toBe(d.カテゴリ.map((c) => c.名称).join(","));
    expect.soft(e.strageCodeId, "strageCodeId").toBe(Number(d.略称タグID));
    expect.soft(e.storageCodeName, "storageCodeName").toBe(d.略称タグ名);
    expect.soft(e.languageCode, "languageCode").toBe(d.言語コード);
    expect.soft(e.cardsetCode, "cardsetCode").toBe(d.カードセット略称);
    expect.soft(e.cardConditionCode, "cardConditionCode").toBe(d.カード状態コード);
    expect.soft(同じ時刻(e.productClassUpdateDate, d.商品規格更新日時), `productClassUpdateDate（${String(e.productClassUpdateDate)}）が DB の ${d.商品規格更新日時}（日本時間）と同じ時刻`).toBe(true);
    expect.soft(同じ時刻(e.productUpdateDate, d.商品更新日時), `productUpdateDate（${String(e.productUpdateDate)}）が DB の ${d.商品更新日時}（日本時間）と同じ時刻`).toBe(true);
  });
});

// ---- 007（画像） ----
caseTest("IT-A02-05-007", async ({ page, step, expected }) => {
  const c = コード("S-A02-05-IMAGE-007");
  let r!: 一覧の応答;
  let 要素: Record<string, unknown>[] = [];
  await step(1, async () => { r = await 開く(page, "2025-10-01", "2025-10-01"); });
  await step(2, async () => { 要素 = 商品コードの要素(r, c); note(`商品規格 ${c} の imageFileName: ${要素.map((x) => JSON.stringify(x.imageFileName)).join("・") || "要素が無い"}`); });
  await expected(async () => {
    expect.soft(要素, `result に商品規格 ${c} の要素が1件`).toHaveLength(1);
    const v = 要素[0]?.imageFileName;
    expect.soft(typeof v, "imageFileName が文字列").toBe("string");
    const parts = String(v ?? "").split(",");
    expect.soft(parts.filter((p) => p === "img/goods/L/a0205-1-007.jpg").length, "「img/goods/L/a0205-1-007.jpg」が1回だけ").toBe(1);
    expect.soft(parts.filter((p) => p === "img/goods/L/a0205-2-007.jpg").length, "「img/goods/L/a0205-2-007.jpg」が1回だけ").toBe(1);
  });
});

// ---- 008・018・019（0件） ----
function 零件(開始日: string, 終了日: string, 含まない?: { seedId: string }): CaseBody {
  return async ({ page, step, expected }) => {
    let r!: 一覧の応答;
    await step(1, async () => { r = await 開く(page, 開始日, 終了日); });
    await step(2, async () => {
      note(NETWORK);
      note(`HTTPステータス ${r.状態}・count ${String(r.本文?.count)}・result ${JSON.stringify(r.本文?.result).slice(0, 300)}`);
      if (含まない) note(`このケースの商品コード: ${コード(含まない.seedId)}`);
    });
    await expected(async () => {
      expect.soft(r.状態, "HTTPステータス").toBe(200);
      expect.soft(r.本文?.count, "count").toBe(0);
      expect.soft(r.本文?.result, "result が空の配列").toEqual([]);
      if (含まない) expect.soft(商品コードの要素(r, コード(含まない.seedId)), `商品コード ${コード(含まない.seedId)} の要素が含まれない`).toHaveLength(0);
    });
  };
}
caseTest("IT-A02-05-008", 零件("2099-01-01", "2099-01-31"));
caseTest("IT-A02-05-018", 零件("2026-02-18", "2026-02-18", { seedId: "S-A02-05-CBPRODDEL-018" }));
caseTest("IT-A02-05-019", 零件("2026-02-19", "2026-02-19", { seedId: "S-A02-05-CBCLASSDEL-019" }));

// ---- 014（カテゴリ） ----
caseTest("IT-A02-05-014", async ({ page, notes, step, expected }) => {
  const c = コード("S-A02-05-CATEGORY-014");
  let r!: 一覧の応答;
  let 要素: Record<string, unknown>[] = [];
  await step(1, async () => { r = await 開く(page, "2025-11-14", "2025-11-14"); });
  await step(2, async () => {
    要素 = 商品コードの要素(r, c);
    note(`商品規格 ${c} の categoryId ${要素.map((x) => JSON.stringify(x.categoryId)).join("・") || "要素が無い"}・categoryName ${要素.map((x) => JSON.stringify(x.categoryName)).join("・")}`);
  });
  await expected(async () => {
    const id = notes.get("〔カテゴリID-A0205-共有〕");
    const 名 = db.商品のカテゴリ(A0205の("S-A02-05-CATEGORY-014").商品ID).find((x) => x.ID === id)?.名称 ?? "";
    note(`〔カテゴリID-A0205-共有〕は ${id}（カテゴリ名「${名}」）。最上位のカテゴリ「A02-05カテゴリ」は作らず（判断待ち）、グッズ商品CSV登録が付けるグッズのカテゴリに読み替えた`);
    expect.soft(要素, `result に商品規格 ${c} の要素が1件`).toHaveLength(1);
    expect.soft(String(要素[0]?.categoryId), "categoryId（値型は問わない）").toBe(id);
    expect.soft(String(要素[0]?.categoryName), "categoryName（読み替えたカテゴリの名前）").toBe(名);
  });
});

// ---- 015（未設定ばかり） ----
caseTest("IT-A02-05-015", async ({ page, step, expected }) => {
  const c = コード("S-A02-05-NOSET-015");
  let r!: 一覧の応答;
  await step(1, async () => { r = await 開く(page, "2025-11-15", "2025-11-15"); });
  await step(2, async () => { note(`count ${String(r.本文?.count)}・result ${JSON.stringify(r.本文?.result)}`); });
  await expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(商品コードの要素(r, c), `result に商品規格 ${c}（保管コード・言語・カードセット・カード状態・商品画像・カテゴリが未設定）が1件`).toHaveLength(1);
    expect.soft(r.本文?.count, "count").toBe(1);
  });
});

// ---- 016（2規格） ----
caseTest("IT-A02-05-016", async ({ page, step, expected }) => {
  const x = A0205の("S-A02-05-TWOCLASS-016");
  let r!: 一覧の応答;
  await step(1, async () => { r = await 開く(page, "2025-12-16", "2025-12-16"); });
  await step(2, async () => { note(`count ${String(r.本文?.count)}・result の productId と cardConditionCode: ${結果(r).map((e) => `${String(e.productId)}/${String(e.cardConditionCode)}`).join("・")}（このケースの商品ID ${x.商品ID}）`); });
  await expected(async () => {
    expect.soft(r.本文?.count, "count").toBe(2);
    const mine = 結果(r).filter((e) => String(e.productId) === x.商品ID).map((e) => String(e.cardConditionCode)).sort();
    expect.soft(mine, `productId ${x.商品ID} の要素の cardConditionCode が NM と SP の2件`).toEqual(["NM", "SP"]);
  });
});

// ---- 017（在庫0） ----
caseTest("IT-A02-05-017", async ({ page, step, expected }) => {
  const c = コード("S-A02-05-STOCK0-017");
  let r!: 一覧の応答;
  let 要素: Record<string, unknown>[] = [];
  await step(1, async () => { r = await 開く(page, "2025-12-17", "2025-12-17"); });
  await step(2, async () => { 要素 = 商品コードの要素(r, c); note(`count ${String(r.本文?.count)}・商品規格 ${c} の stock ${要素.map((x) => JSON.stringify(x.stock)).join("・") || "要素が無い"}`); });
  await expected(async () => {
    expect.soft(要素, `result に商品規格 ${c} の要素が1件`).toHaveLength(1);
    expect.soft(String(要素[0]?.stock), "stock（値型は問わない）").toBe("0");
    expect.soft(r.本文?.count, "count").toBe(1);
  });
});
