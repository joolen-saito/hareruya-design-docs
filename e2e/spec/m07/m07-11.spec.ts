/**
 * M07-11 買取商品履歴CSV出力。正本: cases/M07-11_test_cases.tsv
 *
 * 決め打ちの商品コード・商品名・査定担当者は実行の印つきの値で作ってあり、ケースの文の同じ値も印つきの値として確かめる（lib/run_marker.ts）。
 * 買取番号・会員IDは、シードが画面で振られた番号を控えたものを使う（シード表の固定の値は画面で決められない）。
 * 実装していないケース: IT-M07-11-011（会員ID 20711011 と 207110110 は画面で振る会員IDなので、前方一致の取り違えを確かめる固定の値を作れない）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの全行, CSVの内容を画面の枠に出す, CSVの枠のセル, CSVの枠の列 } from "../../lib/evidence_other";
import { CSVを読む } from "../../pages/admin/m07_buy";
import { HistoryPage, 金額の数, 履歴の行 } from "../../pages/admin/m07_10_history";
import { 買取の中身を読む } from "../../db/m07_10";
import { 前方一致の会員, 会員の呼び名, M0711_ADMIN, 買取番号の呼び名, 品コード, 品名, 担当名 } from "../../seeds/m07-11";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

// 009〜011 は買取11件・商品11件のシードを画面で作るので、複数人が使う環境では10分の制限を毎回超える（2026-11-27〜28 に6回とも600秒で時間切れ。
// 2〜5件のケースで300〜570秒）。シードの前に制限を30分にする（beforeEach はケースの事前準備より先に動く。2026-11-29）
const 長くかかるケース = ["IT-M07-11-009", "IT-M07-11-010", "IT-M07-11-011"];
test.beforeEach(async ({}, testInfo) => {
  if (長くかかるケース.some((id) => testInfo.title.startsWith(`${id} `))) testInfo.setTimeout(Math.max(testInfo.timeout, 1_800_000));
});
const 番号 = (s: string): number => Number(s.replace(/\D/g, ""));
/** 日付（2026-08-04・2026/08/04・日時つきなど）の年月日を YYYY-MM-DD にそろえる。読めなければ元の文字 */
const 日付 = (s: string): string => {
  const m = /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(s);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : s;
};
type CSVの行 = Record<string, string>;
const コードの行 = (rows: CSVの行[], コード: string): CSVの行 | undefined => rows.find((r) => r["商品コード"] === コード);

/** 「検索結果全件取得」でダウンロードして読み、読んだCSV（ファイル名・見出し・全データ行）を画面の枠に出す（選択肢は先に閉じる）。続く確かめは、この枠の要素で行い、赤枠がCSVの値に付く */
async function CSVを取る(h: HistoryPage): Promise<CSVの行[]> {
  const file = await h.CSVをダウンロードする("検索結果全件取得");
  const csv = await CSVを読む(file);
  await h.CSVダウンロードの選択肢を閉じる();
  await CSVの内容を画面の枠に出す(h.page, [{ 題: `ファイル名：${file.suggestedFilename()}`, 行: CSVの全行(csv) }]);
  return csv.行;
}

/** CSVの枠の、商品コードの行の列のセル（行が無ければ、無い行を指して確かめが落ちる） */
const 枠のセル = (h: HistoryPage, csv: CSVの行[], コード: string, 列: string) => CSVの枠のセル(h.page, 0, csv.findIndex((r) => r["商品コード"] === コード), 列);
/** 画面の金額（数字だけを取り出した値）がその数になる表示（「4,300」「¥4300」など）。金額の数と同じ読み方 */
const 金額一致 = (n: number) => new RegExp(`^[^\\d-]*${String(n).split("").join("[^\\d]*")}[^\\d-]*$`);
/** 年月日がその日付になる表示（2026-08-04・2026/08/04・日時つきなど） */
const 日付一致 = (ymd: string) => { const [y, m, d] = ymd.split("-"); return new RegExp(`^\\D*${y}\\D+0?${Number(m)}\\D+0?${Number(d)}(?!\\d)`); };

/** 買取番号で検索して「検索結果全件取得」までを行う共通の手順1〜（検索結果の画面の行も返す） */
async function 買取番号で検索する(ctx: { page: import("@playwright/test").Page; notes: { get(k: string): string }; step: (n: number, f: () => Promise<void>) => Promise<void> }, n: string): Promise<HistoryPage> {
  const { page, notes, step } = ctx;
  const h = new HistoryPage(page);
  await step(1, async () => { await loginAdmin(page, M0711_ADMIN); });
  await step(2, async () => { await h.開く(); });
  await step(3, async () => { await h.買取番号を入れる(String(番号(notes.get(買取番号の呼び名(n))))); await h.検索する(); });
  return h;
}

caseTest("IT-M07-11-002", async (ctx) => {
  const { notes, step, expected } = ctx;
  const h = await 買取番号で検索する(ctx, "002");
  let csv: CSVの行[] = [];
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { csv = await CSVを取る(h); });
  let 行: CSVの行 | undefined;
  await step(6, async () => { 行 = コードの行(csv, 品コード("002", "P")); });
  await expected(async () => {
    note("買取番号・会員IDはシードが画面で振られた値を控えて使った（シード表の買取番号 10711002 は画面で決められない）。商品コード・商品名・査定担当者は実行の印つきの値");
    expect.soft(行 !== undefined, `商品コード ${品コード("002", "P")} の行がCSVにある`).toBe(true);
    const c = (列: string) => 枠のセル(h, csv, 品コード("002", "P"), 列);
    await expect.soft(c("買取番号"), "買取番号").toHaveText(new RegExp(`^\\D*0*${番号(notes.get(買取番号の呼び名("002")))}\\D*$`));
    await expect.soft(c("会員ID"), "会員ID").toHaveText(notes.get(会員の呼び名("002")));
    await expect.soft(c("商品名"), "商品名").toHaveText(品名("002", ""));
    await expect.soft(c("査定担当者"), "査定担当者").toHaveText(担当名("002"));
  });
});

caseTest("IT-M07-11-003", async (ctx) => {
  const { step, expected } = ctx;
  const h = await 買取番号で検索する(ctx, "003");
  const コード = 品コード("003", "P");
  let 画面: 履歴の行 | undefined;
  let csv: CSVの行[] = [];
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { 画面 = (await h.行()).find((r) => r.商品コード === コード); });
  await step(6, async () => { csv = await CSVを取る(h); });
  let 行: CSVの行 | undefined;
  await step(7, async () => { 行 = コードの行(csv, コード); });
  await expected(async () => {
    note("金額は「4,300」のように桁区切りで表示されることがあるので、数字だけを取り出して比べた");
    expect.soft(画面 !== undefined && 行 !== undefined, "検索結果画面とCSVの両方に商品コードの行がある").toBe(true);
    await expect.soft(枠のセル(h, csv, コード, "基準価格"), "CSVの基準価格").toHaveText(金額一致(4300));
    expect.soft(金額の数(画面?.基準価格 ?? ""), "検索結果画面の基準価格").toBe(4300);
    await expect.soft(枠のセル(h, csv, コード, "基準価格"), "CSVの基準価格が検索結果画面の表示と同じ").toHaveText(金額一致(金額の数(画面?.基準価格 ?? "")));
  });
});

caseTest("IT-M07-11-004", async (ctx) => {
  const { step, expected } = ctx;
  const h = await 買取番号で検索する(ctx, "004");
  const コード = 品コード("004", "P");
  let 画面: 履歴の行 | undefined;
  let csv: CSVの行[] = [];
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { 画面 = (await h.行()).find((r) => r.商品コード === コード); });
  await step(6, async () => { csv = await CSVを取る(h); });
  let 行: CSVの行 | undefined;
  await step(7, async () => { 行 = コードの行(csv, コード); });
  await expected(async () => {
    note("金額は「1,650」のように桁区切りで表示されることがあるので、数字だけを取り出して比べた");
    expect.soft(画面 !== undefined && 行 !== undefined, "検索結果画面とCSVの両方に商品コードの行がある").toBe(true);
    await expect.soft(枠のセル(h, csv, コード, "買取価格"), "CSVの買取価格").toHaveText(金額一致(1650));
    expect.soft(金額の数(画面?.買取価格 ?? ""), "検索結果画面の買取価格").toBe(1650);
    await expect.soft(枠のセル(h, csv, コード, "買取価格"), "CSVの買取価格が検索結果画面の表示と同じ").toHaveText(金額一致(金額の数(画面?.買取価格 ?? "")));
  });
});

caseTest("IT-M07-11-005", async (ctx) => {
  const { step, expected } = ctx;
  const h = await 買取番号で検索する(ctx, "005");
  const コード = 品コード("005", "P");
  let 画面: 履歴の行 | undefined;
  let csv: CSVの行[] = [];
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { 画面 = (await h.行()).find((r) => r.商品コード === コード); });
  await step(6, async () => { csv = await CSVを取る(h); });
  let 行: CSVの行 | undefined;
  await step(7, async () => { 行 = コードの行(csv, コード); });
  await expected(async () => {
    note("買取数は「買取情報に紐づく明細の数」（買取明細3件で3）。数量（2・4・1）の合計ではない");
    expect.soft(画面 !== undefined && 行 !== undefined, "検索結果画面とCSVの両方に商品コードの行がある").toBe(true);
    expect.soft(画面?.買取数, "検索結果画面の買取数").toBe("3");
    await expect.soft(枠のセル(h, csv, コード, "買取数"), "CSVの買取数").toHaveText("3");
    await expect.soft(枠のセル(h, csv, コード, "買取数"), "CSVの買取数が検索結果画面の表示と同じ").toHaveText(画面?.買取数 ?? "（画面の行が無い）");
  });
});

caseTest("IT-M07-11-008", async (ctx) => {
  const { step, expected } = ctx;
  const h = await 買取番号で検索する(ctx, "008");
  const コード = 品コード("008", "P");
  let 画面: 履歴の行 | undefined;
  let csv: CSVの行[] = [];
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { 画面 = (await h.行()).find((r) => r.商品コード === コード); });
  await step(6, async () => { csv = await CSVを取る(h); });
  let 行: CSVの行 | undefined;
  await step(7, async () => { 行 = コードの行(csv, コード); });
  await expected(async () => {
    note("振込完了日は日付の値として比べた（表示の区切りや時刻の有無は問わず、年月日を YYYY-MM-DD にそろえた）");
    expect.soft(画面 !== undefined && 行 !== undefined, "検索結果画面とCSVの両方に商品コードの行がある").toBe(true);
    expect.soft(日付(画面?.振込完了日 ?? ""), "検索結果画面の振込完了日").toBe("2026-08-04");
    await expect.soft(枠のセル(h, csv, コード, "振込完了日"), "CSVの振込完了日").toHaveText(日付一致("2026-08-04"));
    await expect.soft(枠のセル(h, csv, コード, "振込完了日"), "CSVの振込完了日が検索結果画面の表示と同じ日付").toHaveText(日付一致(日付(画面?.振込完了日 ?? "")));
  });
});

caseTest("IT-M07-11-009", async (ctx) => {
  const { page, notes, step, expected } = ctx;
  const h = new HistoryPage(page);
  const 会員ID = () => notes.get(会員の呼び名("009"));
  let csv: CSVの行[] = [];
  await step(1, async () => { await loginAdmin(page, M0711_ADMIN); });
  await step(2, async () => { await h.開く(); });
  await step(3, async () => { await h.会員IDを入れる(会員ID()); await h.検索する(); });
  await step(4, async () => { await h.件数を選ぶ(10); });
  await step(5, async () => { csv = await CSVを取る(h); });
  let 対象: CSVの行[] = [];
  await step(6, async () => { 対象 = csv.filter((r) => r["会員ID"] === 会員ID()); });
  await expected(async () => {
    note("画面の件数は10件でも、CSVは検索結果全件（11件）が出力される。会員IDで行を数えた");
    await expect.soft(CSVの枠の列(page, 0, "会員ID").filter({ hasText: new RegExp(`^${会員ID()}$`) }), "会員IDの行の数").toHaveCount(11);
    const 期待 = Array.from({ length: 11 }, (_, i) => 品コード("009", `P${String(i + 1).padStart(2, "0")}`));
    for (const c of 期待) await expect.soft(CSVの枠のセル(page, 0, csv.findIndex((r) => r["商品コード"] === c), "会員ID"), `商品コード ${c}（P01〜P11の11件）の行の会員ID`).toHaveText(会員ID());
  });
});

caseTest("IT-M07-11-010", async (ctx) => {
  const { page, notes, step, expected } = ctx;
  const h = new HistoryPage(page);
  const 会員ID = () => notes.get(会員の呼び名("010"));
  let csv: CSVの行[] = [];
  await step(1, async () => { await loginAdmin(page, M0711_ADMIN); });
  await step(2, async () => { await h.開く(); });
  await step(3, async () => { await h.会員IDを入れる(会員ID()); await h.検索する(); });
  await step(4, async () => { await h.対象にする(品コード("010", "P1")); await h.対象にする(品コード("010", "P2")); });
  await step(5, async () => { csv = await CSVを取る(h); });
  let 対象: CSVの行[] = [];
  await step(6, async () => { 対象 = csv.filter((r) => r["会員ID"] === 会員ID()); });
  await expected(async () => {
    note("対象のチェックを付けても、「検索結果全件取得」は検索結果全件（5件）が出力される");
    await expect.soft(CSVの枠の列(page, 0, "会員ID").filter({ hasText: new RegExp(`^${会員ID()}$`) }), "会員IDの行の数").toHaveCount(5);
    const 期待 = [1, 2, 3, 4, 5].map((i) => 品コード("010", `P${i}`));
    for (const c of 期待) await expect.soft(CSVの枠のセル(page, 0, csv.findIndex((r) => r["商品コード"] === c), "会員ID"), `商品コード ${c}（P1〜P5の5件）の行の会員ID`).toHaveText(会員ID());
  });
});

caseTest("IT-M07-11-013", async (ctx) => {
  const { page, notes, db, step, expected } = ctx;
  const h = new HistoryPage(page);
  const 番 = () => notes.get(買取番号の呼び名("013"));
  let 前: ReturnType<typeof 買取の中身を読む> | null = null, 後: ReturnType<typeof 買取の中身を読む> | null = null;
  let csv: CSVの行[] = [];
  await step(1, async () => { await loginAdmin(page, M0711_ADMIN); });
  await step(2, async () => { await h.開く(); });
  await step(3, async () => { 前 = 買取の中身を読む(db.query, 番()); await h.買取番号を入れる(String(番号(番()))); await h.検索する(); });
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { csv = await CSVを取る(h); });
  await step(6, async () => { expect(コードの行(csv, 品コード("013", "P")) !== undefined, "CSVに商品コードの行がある").toBe(true); });
  await step(7, async () => { 後 = 買取の中身を読む(db.query, 番()); });
  await expected(async () => {
    note("「商品の在庫数量」は、買取の実在庫の数量（シード表の変更後数量15）として確かめた。出力の前後で変わらないことも確かめた");
    expect.soft(後?.実在庫履歴の件数, "実在庫履歴の件数").toBe(1);
    expect.soft(後?.買取明細の件数, "買取明細の件数").toBe(1);
    expect.soft(後?.実在庫の数量, "実在庫の数量（15のまま）").toBe(15);
    expect.soft(後, "CSV出力の前後で変わらない").toEqual(前);
  });
});

caseTest("IT-M07-11-014", async (ctx) => {
  const { step, expected } = ctx;
  const h = await 買取番号で検索する(ctx, "014");
  const コード = 品コード("014", "P");
  let csv: CSVの行[] = [];
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { csv = await CSVを取る(h); });
  let 行: CSVの行 | undefined;
  await step(6, async () => { 行 = コードの行(csv, コード); });
  await expected(async () => {
    note("金額は桁区切りがあっても数字だけを取り出して比べた");
    expect.soft(行 !== undefined, `商品コード ${コード} の行がCSVにある`).toBe(true);
    await expect.soft(枠のセル(h, csv, コード, "買取価格"), "買取価格（実際の買取単価）").toHaveText(金額一致(1500));
    await expect.soft(枠のセル(h, csv, コード, "買取価格"), "買取価格が商品設定の買取価格 1800 になっている").not.toHaveText(金額一致(1800));
  });
});

caseTest("IT-M07-11-011", async (ctx) => {
  const { page, step, expected } = ctx;
  const h = new HistoryPage(page);
  const g = () => 前方一致の会員();
  let csv: CSVの行[] = [];
  await step(1, async () => { await loginAdmin(page, M0711_ADMIN); });
  await step(2, async () => { await h.開く(); });
  await step(3, async () => {
    await h.会員IDを入れる(g().短い);
    await h.検索する();
    note(`会員IDは、正本の 20711011（前方一致する別の会員 207110110 がある）の代わりに、会員IDの数字が別の会員IDの頭になっている既存の2人（短い ${g().短い}・長い ${g().長い}）の短いほうを入れた`);
  });
  await step(4, async () => { expect((await h.行()).length, "検索結果画面に行が表示される").toBeGreaterThan(0); });
  await step(5, async () => { csv = await CSVを取る(h); });
  await step(6, async () => {
    note(`CSVの行の商品コード: ${csv.map((r) => r["商品コード"]).filter((c) => c.includes("M0711-011")).join("・") || "（M0711-011 の行なし）"}`);
  });
  await expected(async () => {
    const コード = csv.map((r) => r["商品コード"]);
    expect.soft(コード.includes(品コード("011", "PA1")), `短い会員ID ${g().短い} の買取の商品コード ${品コード("011", "PA1")} の行が出力される`).toBe(true);
    expect.soft(コード.includes(品コード("011", "PA2")), `短い会員ID ${g().短い} の買取の商品コード ${品コード("011", "PA2")} の行が出力される`).toBe(true);
    expect.soft(コード.includes(品コード("011", "PB")), `長い会員ID ${g().長い} の買取の商品コード ${品コード("011", "PB")} の行は出力されない（会員IDの前方一致で取り違えない）`).toBe(false);
  });
});
