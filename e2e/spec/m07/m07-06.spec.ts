/**
 * M07-06 買取商品一覧CSV出力。正本: cases/M07-06_test_cases.tsv
 *
 * 実装したケース: 001・002・003・004・005・006・007・008・009・011・012・013・014・015・016・017・018・019。
 * 002・005・006・011 は、画面で作れない値（明細の状態SP・未設定、個別入力商品、更新日時、在庫数）を、E2E が作った印つきの買取・商品にだけ DB で書いて作る（seeds/m07-06.ts）。
 * 実装していないケース:
 * - 010: 商品IDの昇順・商品コードあり／なし・状態の昇順の並びを見るには、1つの商品に状態SPの規格・商品コードなしの規格を足し、買取明細にも足す必要がある
 *   （申込みで入れられるのは状態NMの規格で、買取明細を DB で足す部品が無い）。
 * 決め打ちの商品コード・商品名・注文者名は実行ごとの印つきの値で作ってあり、ケースの文の同じ値も印つきの値として確かめる（lib/run_marker.ts）。
 * 略称タグ「TAGA」は、略称タグの一覧の先頭にある既存の略称タグ、言語ID・「M」などは共有のマスタを読んだ値（seeds/m07-06.ts）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの内容を画面の枠に出す, CSVの枠のセル, CSVの枠のデータ行, CSVの枠の列, CSVの枠の見出し, CSVの枠の題 } from "../../lib/evidence_other";
import { BuyListPage, CSVを読む, 買取番号の表示 } from "../../pages/admin/m07_buy";
import { 一覧の買取詳細, 編集画面からCSVを出す, 詳細の行 } from "../../pages/admin/m07_06";
import { 基準価格 } from "../../db/m07_06";
import { M0706_ADMIN, 品コード, 品名, 注文者名, 読んだ前提, 作った買取の, 個別カード名 } from "../../seeds/m07-06";
import { 買取の記録 } from "../../db/m07_06";
import { 在庫 } from "../../db/m04_09_move";
import { 本店の店名 } from "../../pages/admin/f04_setup";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

type CSV = Awaited<ReturnType<typeof CSVを読む>> & { ファイル名: string };

const 見出し9 = ["商品コード", "在庫増減数", "商品名", "販売価格", "買取価格", "言語ID", "略称タグ", "レアリティ", "状態"];

/** ダウンロードしたファイルを読む */
async function 読む(file: import("@playwright/test").Download | null): Promise<CSV> {
  expect(file, "CSVのダウンロード").not.toBeNull();
  const csv = await CSVを読む(file!);
  return { ...csv, ファイル名: file!.suggestedFilename() };
}

/**
 * 読んだCSV（ファイル名・見出し・データ行）を画面の枠に書き出して残す。ダウンロードの選択肢は先に閉じる（一覧の列を隠さない）。
 * 続く期待結果の確かめは、この枠の要素（題・見出し・セル・行）で行い、赤枠がCSVの値に付く。
 */
async function CSVを枠に出す(page: Page, csv: CSV, l?: BuyListPage): Promise<void> {
  if (l) await l.ダウンロードの選択肢を閉じる();
  await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${csv.ファイル名}`, 行: [csv.見出し, ...csv.行.map((r) => csv.見出し.map((k) => r[k] ?? ""))] }], 40, "14px 12px");
}

/** CSVの枠の中の、商品コードの行の列のセル（行が無ければ、無い行を指して確かめが落ちる） */
function セル(page: Page, csv: CSV, コード: string, 列: string) {
  return CSVの枠のセル(page, 0, csv.行.findIndex((r) => r["商品コード"] === コード), 列);
}

/** 015〜019: ファイル名の接頭辞・見出しの第2項目（CSVの枠の題・見出し） */
async function 題と見出しを確かめる(page: Page, 接頭辞: string, 第2項目: string): Promise<void> {
  await expect.soft(CSVの枠の題(page, 0), `CSVのファイル名が${接頭辞}で始まる`).toContainText(`ファイル名：${接頭辞}`);
  await expect.soft(CSVの枠の見出し(page, 0, 1), "CSVの見出し行の第2項目").toHaveText(第2項目);
}

type 検索 = { 買取番号: string } | { 注文者名: string };

/**
 * 手順1〜5（開く・検索・対象にチェック・ダウンロードの項目を押す・CSVを開く）。
 * 対象は呼び名の買取番号（チェックを付ける）。ダウンロードの項目は 買取商品一覧CSV か 買取商品（キャンセル）CSV。
 */
async function 標準手順(ctx: CaseCtx, 検索: 検索, 対象: string[], 項目: "買取商品一覧CSV" | "買取商品（キャンセル）CSV" = "買取商品一覧CSV", 数量を見る?: (l: BuyListPage) => Promise<void>, 読んだ後?: () => Promise<void>, 一覧に出る明細?: string[]): Promise<CSV> {
  const { page, notes, step } = ctx;
  await loginAdmin(page, M0706_ADMIN);
  const l = new BuyListPage(page);
  let file: import("@playwright/test").Download | null = null;
  let csv: CSV | null = null;
  let n = 1;
  await step(n++, async () => { await l.open(); });
  await step(n++, async () => {
    if ("買取番号" in 検索) await l.買取番号を入れる(notes.get(検索.買取番号)); else await l.注文者名を入れる(検索.注文者名);
    await l.検索する();
  });
  await step(n++, async () => {
    for (const k of 対象) await l.対象にする(notes.get(k));
    // 「CSVに出ない」を確かめるケースは、出ないはずの明細が買取にあること（一覧の買取詳細に出ていること）を先に見る。明細が無くて出ないのでは確かめにならない
    if (一覧に出る明細) {
      const 名 = (await 一覧の買取詳細(page, notes.get(対象[0]))).map((x) => x.商品名);
      for (const m of 一覧に出る明細) expect(名, `チェックした買取の「買取詳細」に ${m} の明細がある`).toContain(m);
    }
  });
  if (数量を見る) await step(n++, async () => { await 数量を見る(l); });
  await step(n++, async () => { file = (await l.ダウンロードを押す(項目)).file; });
  await step(n++, async () => { csv = await 読む(file); await CSVを枠に出す(page, csv, l); if (読んだ後) await 読んだ後(); });
  return csv!;
}

const 行 = (csv: CSV, コード: string) => csv.行.filter((r) => r["商品コード"] === コード);

caseTest("IT-M07-06-001", async (ctx) => {
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-001〕" }, ["〔買取番号-M0706-001〕"]);
  const p = 読んだ前提();
  await ctx.expected(async () => {
    const r = 行(csv, 品コード("001", "A"));
    expect.soft(csv.見出し, "見出し行の9項目（識別ID順）").toEqual(見出し9);
    expect.soft(r.length, "商品コードM0706-001-Aの行の数").toBe(1);
    expect.soft(r[0]?.["商品コード"], "第1項目 商品コード").toBe(品コード("001", "A"));
    expect.soft(Number(r[0]?.["在庫増減数"]), "第2項目 在庫増減数").toBe(1);
    expect.soft(r[0]?.["商品名"], "第3項目 商品名").toBe(品名("001", "A"));
    expect.soft(Number(r[0]?.["販売価格"]), "第4項目 販売価格").toBe(1500);
    expect.soft(r[0]?.["言語ID"], "第6項目 言語ID（日本語）").toBe(p.言語ID.JP);
    expect.soft(r[0]?.["略称タグ"], "第7項目 略称タグ").toBe(p.略称タグ);
    expect.soft(r[0]?.["レアリティ"], "第8項目 レアリティ").toBe("M");
    expect.soft(r[0]?.["状態"], "第9項目 状態").toBe("NM");
  });
  note(`略称タグ「TAGA」は略称タグの一覧の先頭の既存の略称タグ「${p.略称タグ}」で代えた。販売価格は金額として比べた（CSVは「1500」でも「1500.00」でも同じ）。言語「日本語」の言語IDはマスタを読んだ値（${p.言語ID.JP}）`);
});

caseTest("IT-M07-06-002", async (ctx) => {
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-002〕" }, ["〔買取番号-M0706-002〕"]);
  const p = 読んだ前提();
  await ctx.expected(async () => {
    const a = 行(csv, 品コード("002", "A")), b = 行(csv, 品コード("002", "B"));
    expect.soft(a.length, "商品コードM0706-002-Aの行の数").toBe(1);
    expect.soft(a[0]?.["商品名"], "A: 商品名").toBe(品名("002", "A"));
    expect.soft(a[0]?.["略称タグ"], "A: 略称タグ（1番目の既存の略称タグで読み替え）").toBe(p.略称タグ);
    expect.soft(a[0]?.["レアリティ"], "A: レアリティ").toBe("M");
    expect.soft(a[0]?.["状態"], "A: 状態").toBe("NM");
    expect.soft(b.length, "商品コードM0706-002-Bの行の数").toBe(1);
    expect.soft(b[0]?.["商品名"], "B: 商品名").toBe(品名("002", "B"));
    expect.soft(b[0]?.["略称タグ"], "B: 略称タグ（2番目の既存の略称タグで読み替え）").toBe(p.略称タグ2);
    expect.soft(b[0]?.["レアリティ"], "B: レアリティ").toBe("C");
    expect(b[0]?.["状態"], "B: 状態").toBe("SP");
  });
  note(`略称タグ「TAGA」「TAGB」は新しく作らず、略称タグの一覧の1番目「${p.略称タグ}」・2番目「${p.略称タグ2}」の既存の略称タグで読み替えた`);
});

/** 買取番号が固定のケース（シード表が呼び名で控えると定めない）の、手順1〜5（開く・検索・チェック・ダウンロード・CSVを開く） */
async function 番号指定の手順(ctx: CaseCtx, 番号: string): Promise<CSV> {
  const { page, step } = ctx;
  await loginAdmin(page, M0706_ADMIN);
  const l = new BuyListPage(page);
  let file: import("@playwright/test").Download | null = null;
  let csv: CSV | null = null;
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.買取番号を入れる(String(Number(番号))); await l.検索する(); });
  await step(3, async () => { await l.対象にする(番号); });
  await step(4, async () => { file = (await l.ダウンロードを押す("買取商品一覧CSV")).file; });
  await step(5, async () => { csv = await 読む(file); await CSVを枠に出す(page, csv, l); });
  return csv!;
}

caseTest("IT-M07-06-005", async (ctx) => {
  const { 番号 } = 作った買取の("005");
  const csv = await 番号指定の手順(ctx, 番号);
  const p = 読んだ前提();
  await ctx.expected(async () => {
    const r = csv.行.filter((x) => x["商品名"] === 個別カード名("005"));
    expect.soft(r.length, `商品名「${個別カード名("005")}」の行の数`).toBe(1);
    expect.soft(r[0]?.["商品コード"], "商品コード（空）").toBe("");
    expect.soft(r[0]?.["販売価格"], "販売価格（空）").toBe("");
    expect.soft(r[0]?.["略称タグ"], "略称タグ（空）").toBe("");
    expect.soft(r[0]?.["レアリティ"], "レアリティ（空）").toBe("");
    expect.soft(r[0]?.["状態"], "状態（空）").toBe("");
    expect(r[0]?.["言語ID"], "言語ID（日本語）").toBe(p.言語ID.JP);
  });
  note(`買取番号706005001は指定できないので、画面が振った買取番号（${番号}）で行った。言語IDは正本の「1」でなく、共有のマスタを読んだ日本語の言語ID（${p.言語ID.JP}）で比べた。申込みで作られる通常買取明細1件は残っているので、CSVにはその行も出る（個別入力商品の行だけを確かめた）`);
});

caseTest("IT-M07-06-006", async (ctx) => {
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-006〕" }, ["〔買取番号-M0706-006〕"]);
  const p = 読んだ前提();
  await ctx.expected(async () => {
    const r = csv.行.filter((x) => x["商品名"] === 品名("006", "A"));
    expect.soft(r.length, `商品名「${品名("006", "A")}」の行の数`).toBe(1);
    expect.soft(r[0]?.["商品コード"], "商品コード（空）").toBe("");
    expect.soft(r[0]?.["販売価格"], "販売価格（空）").toBe("");
    expect.soft(r[0]?.["略称タグ"], "略称タグ（空）").toBe("");
    expect.soft(r[0]?.["レアリティ"], "レアリティ（空）").toBe("");
    expect.soft(r[0]?.["状態"], "状態（空）").toBe("");
    expect(r[0]?.["言語ID"], "言語ID（日本語）").toBe(p.言語ID.JP);
  });
  note(`言語IDは正本の「1」でなく、共有のマスタを読んだ日本語の言語ID（${p.言語ID.JP}）で比べた`);
});

caseTest("IT-M07-06-011", async (ctx) => {
  const { page, notes, step, expected } = ctx;
  await loginAdmin(page, M0706_ADMIN);
  const 番号 = notes.get("〔買取番号-M0706-011〕");
  const code = 品コード("011", "A");
  const 本店 = await 本店の店名(ctx.browser);
  const l = new BuyListPage(page);
  type 記録 = { 買取状況: string; 更新日時: string; 個数: string[]; 在庫: number | null };
  const 読む記録 = (): 記録 => ({ ...買取の記録(番号), 在庫: 在庫(code, 本店, "EC-CUBE")?.在庫 ?? null });
  let 前!: 記録, 後!: 記録;
  await step(1, async () => { 前 = 読む記録(); note(`出力の前の記録: ${JSON.stringify(前)}`); });
  await step(2, async () => { await l.open(); });
  await step(3, async () => { await l.買取番号を入れる(String(Number(番号))); await l.検索する(); });
  await step(4, async () => { await l.対象にする(番号); });
  let file: import("@playwright/test").Download | null = null;
  await step(5, async () => { file = (await l.ダウンロードを押す("買取商品一覧CSV")).file; expect(file, "CSVのダウンロード").not.toBeNull(); });
  await step(6, async () => { 後 = 読む記録(); note(`出力の後の記録: ${JSON.stringify(後)}`); });
  await expected(async () => {
    expect.soft(後.買取状況, "買取状況（注文のまま）").toBe("注文");
    expect.soft(後.更新日時, "更新日時（2026/09/01 10:00:00のまま）").toBe("2026/09/01 10:00:00");
    expect.soft(後.個数, "買取明細の個数（4のまま）").toEqual(["4"]);
    expect.soft(後.在庫, "商品規格の在庫数（20のまま。本店・EC-CUBE の在庫）").toBe(20);
    expect.soft(後, "出力の前後で変わらない").toEqual(前);
  });
});

caseTest("IT-M07-06-003", async (ctx) => {
  let 表示: 詳細の行[] = [];
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-003〕" }, ["〔買取番号-M0706-003〕"], "買取商品一覧CSV",
    async () => { 表示 = await 一覧の買取詳細(ctx.page, ctx.notes.get("〔買取番号-M0706-003〕")); });
  await ctx.expected(async () => {
    const a = 行(csv, 品コード("003", "A")), b = 行(csv, 品コード("003", "B"));
    await expect.soft(セル(ctx.page, csv, 品コード("003", "A"), "在庫増減数"), "CSVのM0706-003-Aの在庫増減数が3").toHaveText(/^3(\.0+)?$/);
    await expect.soft(セル(ctx.page, csv, 品コード("003", "B"), "在庫増減数"), "CSVのM0706-003-Bの在庫増減数が5").toHaveText(/^5(\.0+)?$/);
    const 数量 = (名: string) => 表示.find((x) => x.商品名 === 名)?.数量;
    expect.soft(数量(品名("003", "A")), "一覧の買取詳細 数量（M0706-003-カードA）がCSVの在庫増減数と一致").toBe(String(Number(a[0]?.["在庫増減数"])));
    expect.soft(数量(品名("003", "B")), "一覧の買取詳細 数量（M0706-003-カードB）がCSVの在庫増減数と一致").toBe(String(Number(b[0]?.["在庫増減数"])));
  });
});

caseTest("IT-M07-06-004", async (ctx) => {
  let dbA: number | null = null, dbB: number | null = null;
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-004〕" }, ["〔買取番号-M0706-004〕"], "買取商品一覧CSV", undefined,
    async () => { dbA = 基準価格(品コード("004", "A")); dbB = 基準価格(品コード("004", "B")); });
  await ctx.expected(async () => {
    const a = 行(csv, 品コード("004", "A")), b = 行(csv, 品コード("004", "B"));
    expect.soft(Number(a[0]?.["販売価格"]), "M0706-004-Aの販売価格").toBe(2000);
    expect.soft(Number(b[0]?.["販売価格"]), "M0706-004-Bの販売価格").toBe(800);
    expect.soft(dbA, "DBの商品規格の基準価格（M0706-004-A）と一致").toBe(Number(a[0]?.["販売価格"]));
    expect.soft(dbB, "DBの商品規格の基準価格（M0706-004-B）と一致").toBe(Number(b[0]?.["販売価格"]));
  });
  note("金額は数値として比べた（CSVは「2000」でも「2000.00」でも同じ）");
});

caseTest("IT-M07-06-007", async (ctx) => {
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-007〕" }, ["〔買取番号-M0706-007〕"]);
  const p = 読んだ前提();
  await ctx.expected(async () => {
    const r = 行(csv, 品コード("007", "A"));
    expect.soft(r.length, "商品コードM0706-007-Aの行の数").toBe(1);
    expect.soft(r[0]?.["言語ID"], "言語ID（英語の言語ID）").toBe(p.言語ID.EN);
  });
  note(`英語の言語IDはマスタを読んだ値（${p.言語ID.EN}）`);
});

caseTest("IT-M07-06-008", async (ctx) => {
  const csv = await 標準手順(ctx, { 注文者名: 注文者名("008") }, ["〔買取番号-M0706-008A〕"]);
  await ctx.expected(async () => {
    expect.soft(csv.行.length, "CSVのデータ行の数").toBe(1);
    expect.soft(行(csv, 品コード("008", "A")).length, "商品コードM0706-008-Aの行の数").toBe(1);
    expect.soft(行(csv, 品コード("008", "B")).length, "商品コードM0706-008-Bの行の数").toBe(0);
  });
});

caseTest("IT-M07-06-009", async (ctx) => {
  const csv = await 標準手順(ctx, { 買取番号: "〔買取番号-M0706-009〕" }, ["〔買取番号-M0706-009〕"], "買取商品一覧CSV", undefined, undefined, [品名("009", "A"), 品名("009", "B")]);
  await ctx.expected(async () => {
    expect.soft(csv.行.length, "CSVのデータ行の数").toBe(1);
    expect.soft(行(csv, 品コード("009", "A")).length, "商品コードM0706-009-Aの行の数").toBe(1);
    expect.soft(行(csv, 品コード("009", "B")).length, "売却しないM0706-009-Bの行の数").toBe(0);
  });
});

caseTest("IT-M07-06-012", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0706_ADMIN);
  const l = new BuyListPage(page);
  let r: Awaited<ReturnType<BuyListPage["ダウンロードを押す"]>> | null = null;
  await step(1, async () => { await l.open(); });
  await step(2, async () => {
    await l.買取番号を入れる(notes.get("〔買取番号-M0706-012〕")); await l.検索する();
    // チェックを付けずに押すことの確かめになるよう、対象の買取が検索結果に出ている（チェックを付けられた）ことを見る
    await expect(l.行の(notes.get("〔買取番号-M0706-012〕")), "検索結果の買取番号M0706-012の行").toHaveCount(1);
  });
  await step(3, async () => {
    await expect(page.locator('#result_list_main input[type="checkbox"]:checked'), "チェックの付いた買取情報").toHaveCount(0);
    r = await l.ダウンロードを押す("買取商品一覧CSV");
  });
  let 履歴の追加 = 0;
  await step(4, async () => { /* ブラウザのダウンロード履歴は、手順3で起きたダウンロードのイベントの数で見る */ 履歴の追加 = r!.file ? 1 : 0; });
  await expected(async () => {
    expect.soft(r!.ダイアログ.length, "警告が表示された数").toBeGreaterThan(0);
    expect.soft(履歴の追加, "ダウンロード履歴に追加されたCSVファイルの数").toBe(0);
  });
  note(`ブラウザのダウンロード履歴は、ダウンロードのイベントが起きたかで見た。警告の文: ${r!.ダイアログ.join(" / ")}`);
});

caseTest("IT-M07-06-013", async ({ page, step, expected }) => {
  await loginAdmin(page, M0706_ADMIN);
  const l = new BuyListPage(page);
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.買取番号を入れる("706013001"); await l.検索する(); });
  await step(3, async () => { await page.waitForLoadState("load"); });
  await expected(async () => {
    await expect.soft(page.getByText("検索条件に該当するデータがありませんでした。"), "該当データなしのメッセージ").toBeVisible();
    await expect.soft(l.ダウンロードのボタン(), "「ダウンロード▼」の表示").toHaveCount(0);
    await expect.soft(l.ダウンロードの項目(), "買取商品一覧CSVなどの出力操作の表示").toHaveCount(0);
  });
});

caseTest("IT-M07-06-014", async (ctx) => {
  const { page, notes, step, expected } = ctx;
  await loginAdmin(page, M0706_ADMIN);
  const l = new BuyListPage(page);
  const A = () => notes.get("〔買取番号-M0706-014A〕");
  let file: import("@playwright/test").Download | null = null;
  let csv: CSV | null = null;
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.買取番号を入れる(A()); await l.検索する(); });
  await step(3, async () => { await l.編集画面を開く(A()); });
  await step(4, async () => { file = await 編集画面からCSVを出す(page); });
  await step(5, async () => { csv = await 読む(file); await CSVを枠に出す(page, csv); });
  await expected(async () => {
    await expect.soft(CSVの枠の題(page, 0), "CSVのファイル名（当該買取の買取番号を含む）").toContainText(買取番号の表示(A()));
    await expect.soft(CSVの枠の列(page, 0, "商品コード").filter({ hasText: 品コード("014", "A") }), "CSVの商品コードM0706-014-Aの行の数が1").toHaveCount(1);
    await expect.soft(CSVの枠の列(page, 0, "商品コード").filter({ hasText: 品コード("014", "B") }), "CSVの商品コードM0706-014-Bの行が無い").toHaveCount(0);
  });
});

/** 015〜019: 注文者名で検索して1件にチェックし、CSVの項目を押して見出し・行を確かめる */
async function 組合せの手順(ctx: CaseCtx, n: string, 項目: "買取商品一覧CSV" | "買取商品（キャンセル）CSV"): Promise<CSV> {
  return 標準手順(ctx, { 注文者名: 注文者名(n) }, [`〔買取番号-M0706-${n}〕`], 項目, undefined, undefined, [品名(n, "A")]);
}
caseTest("IT-M07-06-015", async (ctx) => {
  const csv = await 組合せの手順(ctx, "CB015", "買取商品一覧CSV");
  await ctx.expected(async () => {
    await 題と見出しを確かめる(ctx.page, "purchase_product_list_", "在庫増減数");
    await expect.soft(CSVの枠のデータ行(ctx.page, 0), "CSVのデータ行の数（見出し行だけ）が0").toHaveCount(0);
    expect.soft(行(csv, 品コード("CB015", "A")).length, "商品コードM0706-CB015-Aの行の数").toBe(0);
  });
});
caseTest("IT-M07-06-016", async (ctx) => {
  const csv = await 組合せの手順(ctx, "CB016", "買取商品一覧CSV");
  await ctx.expected(async () => {
    await 題と見出しを確かめる(ctx.page, "purchase_product_list_", "在庫増減数");
    await expect.soft(CSVの枠のデータ行(ctx.page, 0), "CSVのデータ行の数が1").toHaveCount(1);
    await expect.soft(CSVの枠のセル(ctx.page, 0, 0, "商品コード"), "CSVのデータ行の商品コード").toHaveText(品コード("CB016", "A"));
    await expect.soft(CSVの枠のセル(ctx.page, 0, 0, "在庫増減数"), "CSVのデータ行の第2項目（在庫増減数）が2").toHaveText(/^2(\.0+)?$/);
    await expect.soft(CSVの枠のセル(ctx.page, 0, 0, "商品名"), "CSVのデータ行の第3項目（商品名）").toHaveText(品名("CB016", "A"));
  });
});
caseTest("IT-M07-06-017", async (ctx) => {
  const csv = await 組合せの手順(ctx, "CB017", "買取商品一覧CSV");
  await ctx.expected(async () => {
    await 題と見出しを確かめる(ctx.page, "purchase_product_list_", "在庫増減数");
    await expect.soft(CSVの枠のデータ行(ctx.page, 0), "CSVのデータ行の数が1").toHaveCount(1);
    await expect.soft(CSVの枠のセル(ctx.page, 0, 0, "商品コード"), "CSVのデータ行の商品コード").toHaveText(品コード("CB017", "A"));
    await expect.soft(CSVの枠のセル(ctx.page, 0, 0, "在庫増減数"), "CSVのデータ行の第2項目（在庫増減数）が3").toHaveText(/^3(\.0+)?$/);
    await expect.soft(CSVの枠のセル(ctx.page, 0, 0, "商品名"), "CSVのデータ行の第3項目（商品名）").toHaveText(品名("CB017", "A"));
  });
});
caseTest("IT-M07-06-018", async (ctx) => {
  const csv = await 組合せの手順(ctx, "CB018", "買取商品（キャンセル）CSV");
  await ctx.expected(async () => {
    await 題と見出しを確かめる(ctx.page, "purchase_product_cancel_list_", "キャンセル数");
    await expect.soft(CSVの枠のデータ行(ctx.page, 0), "CSVのデータ行の数（見出し行だけ）が0").toHaveCount(0);
    expect.soft(行(csv, 品コード("CB018", "A")).length, "商品コードM0706-CB018-Aの行の数").toBe(0);
  });
});
caseTest("IT-M07-06-019", async (ctx) => {
  const csv = await 組合せの手順(ctx, "CB019", "買取商品（キャンセル）CSV");
  await ctx.expected(async () => {
    await 題と見出しを確かめる(ctx.page, "purchase_product_cancel_list_", "キャンセル数");
    await expect.soft(CSVの枠のデータ行(ctx.page, 0), "CSVのデータ行の数（見出し行だけ）が0").toHaveCount(0);
    expect.soft(行(csv, 品コード("CB019", "A")).length, "商品コードM0706-CB019-Aの行の数").toBe(0);
  });
});
