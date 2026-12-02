/**
 * A17-04 商品詳細取得API（商品IDから商品詳細を取得）の、項目表で実施不可だった 001〜010・012〜015・018・023〜031（2026-12-02）。正本: cases/A17-04_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a17-04.ts（読み替えはそちらの冒頭）。
 * ケースの「開発者ツールを開き、HTTP GET で要求を送り、Network で確かめる」は、API サーバーの同じパスをブラウザで開き、応答（状態・本文）を読む。
 * 商品コード・カード名・カードセット名には実行の印が付くので、期待結果の値も印つきの値で読む。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { rc, rcFixed } from "../../lib/run_marker";
import { 先頭の明細 } from "../../db/a17_04";
import { カード詳細, 商品の応答, 商品詳細を開く, 規格の並び, 規格の要素 } from "../../pages/api/a17_04_product";
import "../../seeds/a17-04";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 開発者ツールの代わり = "開発者ツールの代わりに、API サーバーの商品詳細取得API（GET /api/product/detail/{商品ID}.json?lang=JP）をブラウザで開き、応答の状態と本文を読んだ";
const 見る = (r: 商品の応答) => note(`${r.URL}: HTTP ${r.状態}・種類「${r.種類}」・本文 ${r.文字.length > 1500 ? `${r.文字.slice(0, 1500)}…（${r.文字.length}文字）` : r.文字}`);
const 規格 = (r: 商品の応答, id: string): 規格の要素 | undefined => 規格の並び(r).find((x) => String(x.product_class_id) === id);
const 規格の番号 = (r: 商品の応答): string[] => 規格の並び(r).map((x) => String(x.product_class_id));
const N = (ctx: CaseCtx, n: string) => ctx.notes.get(`〔商品規格ID-A1704-${n}〕`);

/** 3手順のケース（1 開発者ツール・2 要求・3 確かめる）の 1・2・3 */
async function 開いて読む(ctx: CaseCtx, 呼び名: string): Promise<商品の応答> {
  let r!: 商品の応答;
  await ctx.step(1, async () => { supplement(開発者ツールの代わり); });
  await ctx.step(2, async () => { r = await 商品詳細を開く(ctx.page, ctx.notes.get(呼び名)); 見る(r); });
  await ctx.step(3, async () => { note(`product_classes の商品規格ID: ${規格の番号(r).join("、") || "（無し）"}`); });
  return r;
}
const 基本 = "〔商品ID-A1704-共有BASE〕";

caseTest("IT-A17-04-001", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    expect.soft(r.状態, "未認証の GET 要求の HTTP ステータス").toBe(200);
    expect.soft(r.本文 !== null, `応答本文が JSON（種類「${r.種類}」）`).toBe(true);
  });
});

caseTest("IT-A17-04-002", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    const b = r.本文 ?? {};
    expect.soft(r.本文 !== null, "応答JSONがオブジェクト").toBe(true);
    expect.soft(b.code, "code（整数 200）").toBe(200);
    expect.soft(b.product_id, "product_id（整数）").toBe(Number(ctx.notes.get(基本)));
    expect.soft(b.language_code, "language_code").toBe("JP");
    expect.soft(b.description_detail, "description_detail").toBe("結合試験説明");
  });
});

caseTest("IT-A17-04-003", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    const c = カード詳細(r) ?? {};
    supplement(`カード名・カードセット名は実行の印つきの値（${rc("結合試験カード")}・${rcFixed("試験セット")}）で読んだ`);
    expect.soft(カード詳細(r) !== null, "card_detail がオブジェクト").toBe(true);
    expect.soft(c.card_name, "card_name").toBe(rc("結合試験カード"));
    expect.soft(c.colors, "colors").toBe("赤");
    expect.soft(c.mana_cost, "mana_cost").toBe("(3)(R)");
    expect.soft(c.rarity, "rarity").toBe("神話レア");
    expect.soft(c.card_type, "card_type").toBe("エンチャント,クリーチャー");
    expect.soft(c.card_text, "card_text").toBe("結合試験ルール");
    expect.soft(c.flavor, "flavor").toBe("結合試験フレーバー");
    expect.soft(c.power_toughness, "power_toughness").toBe("6/5");
    expect.soft(c.loyalty, "loyalty").toBe("4");
    expect.soft(c.cardset, "cardset").toBe(rcFixed("試験セット"));
    expect.soft(c.cardsetblock, "cardsetblock").toBe("試験ブロック");
    expect.soft(c.illustrator, "illustrator").toBe("Test Illustrator");
    expect.soft(c.formats, "formats").toBe("Standard,Modern");
  });
});

caseTest("IT-A17-04-004", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    expect.soft([...規格の番号(r)].sort(), "返った商品規格ID（410・411・412・414 だけ）").toEqual(["410", "411", "412", "414"].map((n) => N(ctx, `共有${n}`)).sort());
    for (const n of ["413", "415", "416"]) expect.soft(規格の番号(r).includes(N(ctx, `共有${n}`)), `商品規格ID ${N(ctx, `共有${n}`)}（${n}）が返らない`).toBe(false);
  });
});

caseTest("IT-A17-04-005", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    expect.soft(規格の番号(r), "商品規格の並び（状態の昇順・同じ状態では商品規格IDの昇順）").toEqual(["410", "411", "412", "414"].map((n) => N(ctx, `共有${n}`)));
  });
});

caseTest("IT-A17-04-006", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    expect.soft(規格(r, N(ctx, "共有410"))?.card_condition_code, "備考が未登録の 410 の card_condition_code").toBe("NM");
    expect.soft(規格(r, N(ctx, "共有412"))?.card_condition_code, "備考が登録された 412 の card_condition_code").toBe("状態備考SP");
  });
});

caseTest("IT-A17-04-007", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    expect.soft(規格(r, N(ctx, "共有411"))?.sale_limit, "販売制限数7の 411 の sale_limit").toBe(7);
    expect.soft(規格(r, N(ctx, "共有412"))?.sale_limit, "販売制限数0の 412 の sale_limit").toBeNull();
    expect.soft(規格(r, N(ctx, "共有414"))?.sale_limit, "販売制限数が未設定の 414 の sale_limit").toBeNull();
  });
});

caseTest("IT-A17-04-008", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    const imgs = (規格(r, N(ctx, "共有411"))?.product_class_images ?? null) as unknown;
    const a = Array.isArray(imgs) ? imgs.map(String) : [];
    supplement(`配信の基点は開発環境の値に読み替え、ファイル名の部分（/373556_jp.jpg）で確かめた（正本の基点 https://stg-files.hareruyamtg.com/img/goods/L/）。返った URL: ${a.join("、") || "（無し）"}`);
    expect.soft(Array.isArray(imgs), "411 の商品画像が配列").toBe(true);
    expect.soft(a.length, "重複して登録されたファイル名の画像の URL の数（1件だけ）").toBe(1);
    expect.soft(a.every((u) => u.endsWith("/373556_jp.jpg") && /^https?:\/\//.test(u)), "URL が配信の基点＋ファイル名「373556_jp.jpg」").toBe(true);
  });
});

caseTest("IT-A17-04-009", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    expect.soft(r.本文?.weekly_sold, "weekly_sold（413 の5を含む各明細の合計 18）").toBe(18);
  });
});

caseTest("IT-A17-04-010", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, 基本);
  await ctx.expected(async () => {
    const x = 規格(r, N(ctx, "共有411")) ?? {};
    expect.soft(x.product_class_id, "商品規格ID（整数）").toBe(Number(N(ctx, "共有411")));
    expect.soft(x.product_code, "product_code").toBe(rc("A1704-NM-411"));
    expect.soft(x.high_price_code, "high_price_code（整数 71）").toBe(71);
    expect.soft(x.price, "price").toBe(1801);
    expect.soft(x.stock, "stock").toBe(9);
  });
});

caseTest("IT-A17-04-012", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-共有CARDNULL〕");
  await ctx.expected(async () => {
    const c = カード詳細(r);
    expect.soft(c !== null, "card_detail がある（カード商品）").toBe(true);
    expect.soft(c?.power_toughness, "power_toughness").toBeNull();
    expect.soft(c?.loyalty, "loyalty").toBeNull();
  });
});

/** 404・code 404・message「Not Found」 */
function 見つからない(r: 商品の応答, 名: string): void {
  expect.soft(r.状態, `${名}の HTTP ステータス`).toBe(404);
  expect.soft(r.本文?.code, `${名}のレスポンス結果（code）`).toBe(404);
  expect.soft(r.本文?.message, `${名}のメッセージ（本文 ${r.文字.slice(0, 200)}）`).toBe("Not Found");
}

caseTest("IT-A17-04-013", async (ctx: CaseCtx) => {
  let r!: 商品の応答;
  await ctx.step(1, async () => { supplement(開発者ツールの代わり); });
  await ctx.step(2, async () => { r = await 商品詳細を開く(ctx.page, "170499"); 見る(r); });
  await ctx.step(3, async () => { note(`HTTP ${r.状態}`); });
  await ctx.expected(async () => { expect.soft(r.状態, "HTTP ステータス").toBe(404); 見つからない(r, "存在しない商品ID"); });
});

caseTest("IT-A17-04-014", async (ctx: CaseCtx) => {
  let a!: 商品の応答, b!: 商品の応答;
  await ctx.step(1, async () => { supplement(開発者ツールの代わり); });
  await ctx.step(2, async () => { a = await 商品詳細を開く(ctx.page, ctx.notes.get("〔商品ID-A1704-共有非公開〕")); 見る(a); });
  await ctx.step(3, async () => { supplement("削除済みの商品は、画面で削除した（行が無い）商品で読み替えた（新しいアプリに削除済みの印の列が無い）"); b = await 商品詳細を開く(ctx.page, ctx.notes.get("〔商品ID-A1704-共有削除済み〕")); 見る(b); });
  await ctx.step(4, async () => { note(`2回の応答: HTTP ${a.状態}・${b.状態}`); });
  await ctx.expected(async () => {
    expect.soft([a.状態, b.状態], "非公開・削除済みの商品の HTTP ステータス").toEqual([404, 404]);
    見つからない(a, "非公開の商品"); 見つからない(b, "削除済みの商品");
  });
});

caseTest("IT-A17-04-015", async (ctx: CaseCtx) => {
  const r: 商品の応答[] = [];
  await ctx.step(1, async () => { supplement(開発者ツールの代わり); });
  await ctx.step(2, async () => { supplement("削除済み商品規格は、画面で削除した（行が無い）商品規格で読み替えた"); r.push(await 商品詳細を開く(ctx.page, ctx.notes.get("〔商品ID-A1704-共有規格削除〕"))); 見る(r[0]); });
  await ctx.step(3, async () => { r.push(await 商品詳細を開く(ctx.page, ctx.notes.get("〔商品ID-A1704-共有価格0〕"))); 見る(r[1]); });
  await ctx.step(4, async () => { r.push(await 商品詳細を開く(ctx.page, ctx.notes.get("〔商品ID-A1704-共有価格負〕"))); 見る(r[2]); });
  await ctx.step(5, async () => { note(`3回の応答: HTTP ${r.map((x) => x.状態).join("・")}`); });
  await ctx.expected(async () => {
    expect.soft(r.map((x) => x.状態), "規格削除・価格0・価格負の商品の HTTP ステータス").toEqual([404, 404, 404]);
    見つからない(r[0], "削除済み商品規格だけの商品"); 見つからない(r[1], "販売価格0の商品規格だけの商品"); 見つからない(r[2], "販売価格-1の商品規格だけの商品");
  });
});

caseTest("IT-A17-04-018", async (ctx: CaseCtx) => {
  let d!: ReturnType<typeof 先頭の明細>;
  let r!: 商品の応答;
  await ctx.step(1, async () => {
    d = 先頭の明細(ctx.notes.get(基本));
    note(`DB の先頭の明細: 商品規格ID ${d.商品規格ID}・商品名「${d.商品名}」・言語コード ${d.言語コード}・商品説明「${d.商品説明}」・カテゴリ ${d.カテゴリ.join("|")}`);
  });
  await ctx.step(2, async () => { supplement(開発者ツールの代わり); });
  await ctx.step(3, async () => { r = await 商品詳細を開く(ctx.page, ctx.notes.get(基本)); 見る(r); });
  await ctx.step(4, async () => { note(`product_name「${String(r.本文?.product_name)}」・language_code ${String(r.本文?.language_code)}・categories ${JSON.stringify(r.本文?.categories)}`); });
  await ctx.expected(async () => {
    const name = String(r.本文?.product_name ?? "");
    expect.soft(d.商品規格ID, "先頭の明細が商品規格 410").toBe(N(ctx, "共有410"));
    expect.soft(name.endsWith(d.商品名) && name.slice(0, name.length - d.商品名.length).includes("JP"), `product_name が先頭の明細の商品名の先頭に言語コード（JP）を付した値（実際「${name}」）`).toBe(true);
    expect.soft(r.本文?.language_code, "language_code").toBe(d.言語コード);
    expect.soft(r.本文?.description_detail, "description_detail").toBe(d.商品説明);
    expect.soft(r.本文?.categories, "categories").toEqual(d.カテゴリ);
  });
});

caseTest("IT-A17-04-023", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-023〕");
  await ctx.expected(async () => { expect.soft(r.本文?.language_code, "language_code（JP。状態の昇順で先頭の EN でない）").toBe("JP"); });
});

caseTest("IT-A17-04-024", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-024〕");
  await ctx.expected(async () => {
    expect.soft(規格の番号(r), "product_classes の商品規格ID（024A だけ）").toEqual([N(ctx, "024A")]);
    expect.soft(規格(r, N(ctx, "024A"))?.price, "024A の価格").toBe(99);
  });
});

caseTest("IT-A17-04-025", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-025〕");
  await ctx.expected(async () => {
    const imgs = 規格(r, N(ctx, "025"))?.product_class_images;
    const a = Array.isArray(imgs) ? imgs.map(String) : [];
    supplement(`配信の基点は開発環境の値に読み替え、ファイル名の部分で確かめた（正本の基点 https://stg-files.hareruyamtg.com/img/goods/L/）。返った URL: ${a.join("、") || "（無し）"}`);
    expect.soft(a.length, "025 の商品画像の URL の数").toBe(2);
    expect.soft(["A1704-025-front.jpg", "A1704-025-back.jpg"].every((f) => a.some((u) => u.endsWith(`/${f}`))), "front・back の2ファイルの配信 URL").toBe(true);
  });
});

caseTest("IT-A17-04-026", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-026〕");
  await ctx.expected(async () => {
    const x = 規格(r, N(ctx, "026A"));
    expect.soft(x?.price, "026A の販売価格").toBe(99);
    expect.soft(x?.card_condition_code, "026A の card_condition_code（備考の値）").toBe("備考A1704-CB026");
    expect.soft(r.本文?.card_detail, "card_detail").toBeNull();
  });
});

caseTest("IT-A17-04-027", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-027〕");
  await ctx.expected(async () => {
    const x = 規格(r, N(ctx, "027B"));
    expect.soft(x?.price, "027B の販売価格").toBe(150);
    expect.soft(x?.card_condition_code, "027B の card_condition_code（状態マスタのコード）").toBe("SP");
    expect.soft(r.本文?.card_detail, "card_detail").toBeNull();
  });
});

caseTest("IT-A17-04-028", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-028〕");
  await ctx.expected(async () => {
    const x = 規格(r, N(ctx, "028B"));
    expect.soft(x?.price, "028B の販売価格").toBe(150);
    expect.soft(x?.card_condition_code, "028B の card_condition_code（備考の値）").toBe("備考A1704-CB028");
    expect.soft(カード詳細(r)?.power_toughness, "card_detail の power_toughness").toBe("6/5");
    expect.soft(カード詳細(r)?.loyalty, "card_detail の loyalty").toBe("4");
  });
});

caseTest("IT-A17-04-029", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-029〕");
  await ctx.expected(async () => {
    const x = 規格(r, N(ctx, "029B"));
    expect.soft(x?.price, "029B の販売価格").toBe(150);
    expect.soft(x?.card_condition_code, "029B の card_condition_code（備考の値）").toBe("備考A1704-CB029");
    expect.soft(カード詳細(r) !== null, "card_detail がある（カード商品）").toBe(true);
    expect.soft(カード詳細(r)?.power_toughness, "card_detail の power_toughness").toBeNull();
    expect.soft(カード詳細(r)?.loyalty, "card_detail の loyalty").toBeNull();
  });
});

caseTest("IT-A17-04-030", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-030〕");
  await ctx.expected(async () => {
    expect.soft(規格の番号(r), "product_classes の商品規格ID（030A だけ）").toEqual([N(ctx, "030A")]);
    expect.soft(規格(r, N(ctx, "030A"))?.card_condition_code, "030A の card_condition_code（状態マスタのコード）").toBe("NM");
    expect.soft(カード詳細(r)?.power_toughness, "card_detail の power_toughness").toBe("6/5");
    expect.soft(カード詳細(r)?.loyalty, "card_detail の loyalty").toBe("4");
  });
});

caseTest("IT-A17-04-031", async (ctx: CaseCtx) => {
  const r = await 開いて読む(ctx, "〔商品ID-A1704-031〕");
  await ctx.expected(async () => {
    const x = 規格(r, N(ctx, "031A"));
    expect.soft(x?.price, "031A の販売価格").toBe(99);
    expect.soft(x?.card_condition_code, "031A の card_condition_code（状態マスタのコード）").toBe("NM");
    expect.soft(カード詳細(r) !== null, "card_detail がある（カード商品）").toBe(true);
    expect.soft(カード詳細(r)?.power_toughness, "card_detail の power_toughness").toBeNull();
    expect.soft(カード詳細(r)?.loyalty, "card_detail の loyalty").toBeNull();
  });
});
