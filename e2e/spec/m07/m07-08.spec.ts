/**
 * M07-08 戻しリストCSV出力。正本: cases/M07-08_test_cases.tsv
 *
 * サプライ品だけで準備できるケースを実装した（記録 review/M07-08_progress_2026-11-02.md）。014 はサプライ品の名前に表記を含める形で実装した。
 * カード商品を使うケース（002・003・005・011・015。2026-11-28）は、M07-09 と同じ作り方（seeds/m07-09-card.ts の define戻しカードSeed）で作る:
 * 共有のマスタ（言語・状態・色・レアリティの並び・略称タグ）は書き換えず、いまの値を読んで使う。略称タグ DOM・EXP・SALE・AAA・BBB・COL・ALP、棚番号、
 * カードは既存のものに読み替え、期待結果の略称・棚番号もシードが使った値で読む。注文者名・商品名は実行の印つき（手順2も印つきの値を入れる）。
 * 高額商品閾値（共有の設定）を書き換えるケースは、ケースが終わるたびに元の値へ戻し、DBで戻った値を確かめる。
 */
import { Browser, Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの全行, CSVの内容を画面の枠に出す, CSVの枠のセル } from "../../lib/evidence_other";
import { topErrorAlerts } from "../../pages/admin/common";
import { BuyListPage, CSVを読む } from "../../pages/admin/m07_buy";
import { M0708_ADMIN, カードスリーブ名, スリーブ016名, スリーブ014名, 閾値を戻す, カードの注文者名, カードの商品名, カードの棚, 順序の比較名 } from "../../seeds/m07-08";
import { 略称名 } from "../../seeds/m07-09-card";
import { 棚戻し済みか } from "../../db/m07";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

// カード商品のケース（002・003・005・011・015）は、商品ごとにカード指定・略称タグ・規格の棚番号を画面で入れるので、シードの作成に時間が掛かる
// （011 は23商品）。流す側の既定の600秒では事前準備のうちに時間切れになるので、このファイルのケースの制限時間を45分にする（ケースの中身は変えない）
test.describe.configure({ timeout: 2_700_000 });

/** 共有の設定（高額商品閾値）を戻す。戻せなかったときは落とす */
async function 戻す(browser: Browser): Promise<void> {
  const ng = await 閾値を戻す(browser);
  expect(ng, "共有の設定（高額商品閾値）を元の値へ戻せた").toBe("");
}

const 氏名 = (s: string) => s;

/** 読んだCSV（ファイル名・見出し・全データ行）を画面の枠に出し（ダウンロードの選択肢は先に閉じる）、商品名の行の枠の行の番号（無ければ -1）を返す */
async function CSVを枠に出す(l: BuyListPage, file: import("@playwright/test").Download, csv: Awaited<ReturnType<typeof CSVを読む>>, 商品名: string): Promise<number> {
  await l.ダウンロードの選択肢を閉じる();
  await CSVの内容を画面の枠に出す(l.page, [{ 題: `ファイル名：${file.suggestedFilename()}`, 行: CSVの全行(csv) }]);
  return csv.行.findIndex((r) => r["商品名"] === 商品名);
}

caseTest("IT-M07-08-004", async ({ page, browser, notes, step, expected }) => {
  try {
    await loginAdmin(page, M0708_ADMIN);
    const l = new BuyListPage(page);
    let rows: Record<string, string>[] = [];
    let 行番号 = -1;
    await step(1, async () => { await l.open(); });
    await step(2, async () => { await l.注文者名を入れる(氏名("戻しCSV基本試験-004")); await l.検索する(); });
    await step(3, async () => { await l.対象にする(notes.get("〔買取番号-M0708-004〕")); });
    let csv: Awaited<ReturnType<typeof CSVを読む>> | null = null;
    await step(4, async () => {
      const r = await l.ダウンロードを押す("戻しリストCSV");
      expect(r.file, "戻しリストCSVのダウンロード").not.toBeNull();
      csv = await CSVを読む(r.file!);
      行番号 = await CSVを枠に出す(l, r.file!, csv, カードスリーブ名());
    });
    await step(5, async () => { rows = csv!.行.filter((r) => r["商品名"] === カードスリーブ名()); });
    await expected(async () => {
      expect.soft(rows.length, "「カードスリーブ」の行の数").toBe(1);
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "ピッキング区分"), "ピッキング区分").toHaveText("サプライ");
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "言語/状態"), "言語/状態").toHaveText("サプライ品");
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "略称"), "略称が空欄").toHaveText("");
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-006", async ({ page, browser, notes, step, expected }) => {
  try {
    await loginAdmin(page, M0708_ADMIN);
    const l = new BuyListPage(page);
    const A = () => notes.get("〔買取番号-M0708-006A〕"), B = () => notes.get("〔買取番号-M0708-006B〕");
    let got: { file: boolean } = { file: false };
    await step(1, async () => { await l.open(); });
    await step(2, async () => { await l.注文者名を入れる(氏名("戻しCSV基本試験-006")); await l.検索する(); });
    await step(3, async () => { await l.対象にする(A()); await l.対象にする(B()); });
    await step(4, async () => { const r = await l.ダウンロードを押す("戻しリストCSV"); got = { file: r.file !== null }; });
    let a: boolean | null = null, b: boolean | null = null;
    await step(5, async () => { a = 棚戻し済みか(A()); b = 棚戻し済みか(B()); });
    await expected(async () => {
      expect.soft(got.file, "CSVがダウンロードされた").toBe(true);
      expect.soft(a, "DBの、買取番号Aの棚戻し済みフラグ（棚戻し済み）").toBe(true);
      expect.soft(b, "DBの、買取番号Bの棚戻し済みフラグ（棚戻し済み）").toBe(true);
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M0708_ADMIN);
  const l = new BuyListPage(page);
  let r: Awaited<ReturnType<BuyListPage["ダウンロードを押す"]>> | null = null;
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.注文者名を入れる(氏名("戻しCSV基本試験-007")); await l.検索する(); });
  await step(3, async () => { r = await l.ダウンロードを押す("戻しリストCSV"); });
  await expected(async () => {
    expect.soft(r?.file ?? null, "CSVのダウンロード").toBeNull();
    // 送信の応答（リダイレクト）の画面にエラーの帯が出てから文を読む（移る前の画面の文を読まない）
    await expect.soft(topErrorAlerts(page).first(), "管理画面上部のエラー表示").toBeVisible();
    const top = (await topErrorAlerts(page).allInnerTexts()).join(" / ");
    expect.soft(top, "エラーの文（買取注文が未選択）").toContain("選択");
    expect.soft(new URL(page.url()).pathname, "買取一覧(検索結果)画面").toMatch(/^\/admin\/purchase\/(list|page\/\d+)?$/);
    note(`操作の結果: 警告のダイアログ ${r?.ダイアログ.length ?? 0} 件（${(r?.ダイアログ ?? []).join(" / ")}）`);
  });
});

/** 開発者ツールでチェック済み項目の買取番号を書き換える（チェック欄の値を変える） */
async function 値を変える(page: Page, 番号: string, 新: string): Promise<void> {
  const n = await page.locator(`#result_list_main__item--${Number(番号)} input[type=checkbox]`).evaluate((el, v) => { (el as HTMLInputElement).value = v; return (el as HTMLInputElement).checked; }, 新);
  expect(n, "書き換えた項目がチェック済み").toBe(true);
}

caseTest("IT-M07-08-008", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0708_ADMIN);
  const l = new BuyListPage(page);
  let r: Awaited<ReturnType<BuyListPage["ダウンロードを押す"]>> | null = null;
  const N = () => notes.get("〔買取番号-M0708-008〕");
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.注文者名を入れる(氏名("戻しCSV基本試験-008")); await l.検索する(); });
  await step(3, async () => { await l.対象にする(N()); });
  await step(4, async () => { await 値を変える(page, N(), "7999999"); });
  await step(5, async () => { r = await l.ダウンロードを押す("戻しリストCSV"); });
  await expected(async () => {
    expect.soft(r?.file ?? null, "CSVのダウンロード").toBeNull();
    // 送信の応答（リダイレクト）の画面にエラーの帯が出てから文を読む（移る前の画面の文を読まない）
    await expect.soft(topErrorAlerts(page).first(), "管理画面上部のエラー表示").toBeVisible();
    const top = (await topErrorAlerts(page).allInnerTexts()).join(" / ");
    expect.soft(top, "エラーの文（選択した全件が存在しない）").toMatch(/対象のデータが見つかりません。/);
    expect.soft(new URL(page.url()).pathname, "買取一覧(検索結果)画面").toMatch(/^\/admin\/purchase\/(list|page\/\d+)?$/);
  });
});

caseTest("IT-M07-08-009", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0708_ADMIN);
  const l = new BuyListPage(page);
  let r: Awaited<ReturnType<BuyListPage["ダウンロードを押す"]>> | null = null;
  const A = () => notes.get("〔買取番号-M0708-009A〕"), B = () => notes.get("〔買取番号-M0708-009B〕");
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.注文者名を入れる(氏名("戻しCSV基本試験-009")); await l.検索する(); });
  await step(3, async () => { await l.対象にする(A()); await l.対象にする(B()); });
  await step(4, async () => { await 値を変える(page, B(), "7999999"); });
  await step(5, async () => { r = await l.ダウンロードを押す("戻しリストCSV"); });
  await expected(async () => {
    expect.soft(r?.file ?? null, "CSVのダウンロード").toBeNull();
    // 送信の応答（リダイレクト）の画面にエラーの帯が出てから文を読む（移る前の画面の文を読まない）
    await expect.soft(topErrorAlerts(page).first(), "管理画面上部のエラー表示").toBeVisible();
    const top = (await topErrorAlerts(page).allInnerTexts()).join(" / ");
    expect.soft(top, "エラーの文（選択中に存在しない買取が含まれる）").toMatch(/買取番号: 7999999 は存在しません。/);
    expect.soft(new URL(page.url()).pathname, "買取一覧(検索結果)画面").toMatch(/^\/admin\/purchase\/(list|page\/\d+)?$/);
  });
});

caseTest("IT-M07-08-014", async ({ page, browser, notes, step, expected }) => {
  try {
    await loginAdmin(page, M0708_ADMIN);
    const l = new BuyListPage(page);
    let csv: Awaited<ReturnType<typeof CSVを読む>> | null = null;
    let 商品名: string[] = [];
    await step(1, async () => { await l.open(); });
    await step(2, async () => { await l.注文者名を入れる(氏名("戻しCSV基本試験-014")); await l.検索する(); });
    await step(3, async () => { await l.対象にする(notes.get("〔買取番号-M0708-014〕")); });
    await step(4, async () => {
      const r = await l.ダウンロードを押す("戻しリストCSV");
      expect(r.file, "戻しリストCSVのダウンロード").not.toBeNull();
      csv = await CSVを読む(r.file!);
      await CSVを枠に出す(l, r.file!, csv, スリーブ014名());
    });
    await step(5, async () => { 商品名 = csv!.行.map((r) => r["商品名"]); });
    await expected(async () => {
      expect.soft(商品名.filter((n) => n === スリーブ014名()).length, `商品名列に「${スリーブ014名()}」（略称・言語・状態・色・レアリティの表記を含んだまま）の行がある`).toBe(1);
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-016", async ({ page, browser, notes, step, expected }) => {
  try {
    await loginAdmin(page, M0708_ADMIN);
    const l = new BuyListPage(page);
    let csv: Awaited<ReturnType<typeof CSVを読む>> | null = null;
    let rows: Record<string, string>[] = [];
    let 行番号 = -1;
    await step(1, async () => { await l.open(); });
    await step(2, async () => { await l.注文者名を入れる(氏名("戻しリスト組合せ試験-M0708-CB016")); await l.検索する(); });
    await step(3, async () => { await l.対象にする(notes.get("〔買取番号-M0708-CB016〕")); });
    await step(4, async () => {
      const r = await l.ダウンロードを押す("戻しリストCSV");
      expect(r.file, "戻しリストCSVのダウンロード").not.toBeNull();
      csv = await CSVを読む(r.file!);
      行番号 = await CSVを枠に出す(l, r.file!, csv, スリーブ016名());
    });
    await step(5, async () => { rows = csv!.行.filter((r) => r["商品名"] === スリーブ016名()); });
    await expected(async () => {
      expect.soft(rows.length, "「戻しスリーブM0708-CB016」の行の数").toBe(1);
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "ピッキング区分"), "ピッキング区分").toHaveText("サプライ");
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "言語/状態"), "言語/状態").toHaveText("サプライ品");
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "略称"), "略称が空欄").toHaveText("");
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "数"), "数").toHaveText("3");
      await expect.soft(CSVの枠のセル(page, 0, 行番号, "基準価格"), "基準価格").toHaveText("50");
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-019", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0708_ADMIN);
  const l = new BuyListPage(page);
  let r: Awaited<ReturnType<BuyListPage["ダウンロードを押す"]>> | null = null;
  const A = () => notes.get("〔買取番号-M0708-CB019A〕"), B = () => notes.get("〔買取番号-M0708-CB019B〕");
  await step(1, async () => { await l.open(); });
  await step(2, async () => { await l.注文者名を入れる(氏名("戻しリスト組合せ試験-M0708-CB019")); await l.検索する(); });
  await step(3, async () => { await l.対象にする(A()); await l.対象にする(B()); });
  await step(4, async () => { r = await l.ダウンロードを押す("戻しリストCSV"); });
  await step(5, async () => { await page.waitForLoadState("load"); });
  await expected(async () => {
    // 送信の応答（リダイレクト）の画面にエラーの帯が出てから文を読む（移る前の画面の文を読まない）
    await expect.soft(topErrorAlerts(page).first(), "管理画面上部のエラー表示").toBeVisible();
    const top = (await topErrorAlerts(page).allInnerTexts()).join(" / ");
    expect.soft(top, "エラーに買取番号（7桁）").toContain(`買取番号: ${String(Number(B())).padStart(7, "0")}`);
    expect.soft(top, "エラーの文").toContain("出力対象に入庫待ち、入庫済み以外のステータスが設定されています。");
    expect.soft(new URL(page.url()).pathname, "買取一覧(検索結果)画面").toMatch(/^\/admin\/purchase\/(list|page\/\d+)?$/);
    expect.soft(r?.file ?? null, "CSVファイルのダウンロード（追加されない）").toBeNull();
  });
});

// ---------------------------------------------------------------------------
// カード商品を使うケース（002・003・005・011・015）
// ---------------------------------------------------------------------------

type CSV = Awaited<ReturnType<typeof CSVを読む>>;

/** 手順1〜4（開く・印つきの注文者名で検索・チェック・戻しリストCSV）。読んだCSVを画面の枠に出して返す */
async function カードの手順1から4(ctx: CaseCtx, n: string, ラベル: string[]): Promise<{ l: BuyListPage; csv: CSV }> {
  const { page, notes, step } = ctx;
  await loginAdmin(page, M0708_ADMIN);
  const l = new BuyListPage(page);
  let csv: CSV | null = null;
  await step(1, async () => { await l.open(); });
  await step(2, async () => {
    await l.注文者名を入れる(カードの注文者名(n));
    await l.検索する();
    note(`手順2の注文者名は、実行の印つきの値「${カードの注文者名(n)}」を入れた（前の実行の買取を消さずに分けるため）`);
  });
  await step(3, async () => { for (const x of ラベル) await l.対象にする(notes.get(x)); });
  await step(4, async () => {
    const r = await l.ダウンロードを押す("戻しリストCSV");
    expect(r.file, "戻しリストCSVのダウンロード").not.toBeNull();
    csv = await CSVを読む(r.file!);
    await l.ダウンロードの選択肢を閉じる();
    await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${r.file!.suggestedFilename()}`, 行: CSVの全行(csv) }]);
  });
  return { l, csv: csv! };
}

/** 商品名列が name の行の番号（無ければ -1） */
const 行の番号 = (csv: CSV, name: string): number => csv.行.findIndex((r) => r["商品名"] === name);

const 列8 = ["ピッキング区分", "棚番号", "言語/状態", "略称", "色/R", "数", "商品名", "基準価格"] as const;

/** 行の8列の値を、CSVの枠のセルで確かめる */
async function 八列を確かめる(page: Page, csv: CSV, 商品名: string, 値: string[]): Promise<void> {
  const i = 行の番号(csv, 商品名);
  expect.soft(csv.行.filter((r) => r["商品名"] === 商品名).length, `商品名「${商品名}」の行の数`).toBe(1);
  for (const [k, c] of 列8.entries()) await expect.soft(CSVの枠のセル(page, 0, i, c), `「${商品名}」の行の${c}`).toHaveText(値[k]);
}

caseTest("IT-M07-08-002", async (ctx) => {
  const { browser, step, expected } = ctx;
  try {
    const { csv } = await カードの手順1から4(ctx, "002", ["〔買取番号-M0708-002A〕"]);
    let 名前: string[] = [];
    await step(5, async () => { 名前 = csv.行.map((r) => r["商品名"]); });
    await expected(async () => {
      for (const x of ["稲妻", "Black Lotus", "カードスリーブ"]) expect.soft(名前.filter((v) => v === カードの商品名(x)).length, `「${カードの商品名(x)}」（〔買取番号-M0708-002A〕の実在庫）の行が表示される`).toBe(1);
      expect.soft(名前.filter((v) => v.startsWith(カードの商品名("買取明細専用品"))).length, `買取明細だけにある「${カードの商品名("買取明細専用品")}」の行が無い`).toBe(0);
      expect.soft(名前.filter((v) => v.startsWith(カードの商品名("セール確認カード"))).length, `未選択の〔買取番号-M0708-002B〕の「${カードの商品名("セール確認カード")}」の行が無い`).toBe(0);
      note("商品名は実行の印つきの値で読んだ（「稲妻」→「" + カードの商品名("稲妻") + "」など）");
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-003", async (ctx) => {
  const { page, browser, step, expected } = ctx;
  try {
    const { csv } = await カードの手順1から4(ctx, "003", ["〔買取番号-M0708-003〕"]);
    await step(5, async () => { expect(csv.行.length, "CSVのデータ行").toBeGreaterThan(0); });
    await expected(async () => {
      for (const x of ["稲妻", "Black Lotus"]) expect.soft(行の番号(csv, カードの商品名(x)), `商品名「${カードの商品名(x)}」の行がある`).toBeGreaterThanOrEqual(0);
      await 八列を確かめる(page, csv, カードの商品名("稲妻"), ["100円未満", カードの棚("003", "A01"), "FoilJP/NM", 略称名("DOM"), "金R", "2", カードの商品名("稲妻"), "99"]);
      await 八列を確かめる(page, csv, カードの商品名("Black Lotus"), ["100円以上500円未満", カードの棚("003", "A02"), "EN/HP", 略称名("EXP"), "黒M", "1", カードの商品名("Black Lotus"), "100"]);
      note(`期待結果の棚番号 A01・A02 は、シードが割り当てた既存の棚（${カードの棚("003", "A01")}・${カードの棚("003", "A02")}）、略称 DOM・EXP は既存の略称タグ（${略称名("DOM")}・${略称名("EXP")}）、商品名は実行の印つきの値で読んだ`);
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-005", async (ctx) => {
  const { page, browser, step, expected } = ctx;
  try {
    const { csv } = await カードの手順1から4(ctx, "005", ["〔買取番号-M0708-005A〕", "〔買取番号-M0708-005B〕"]);
    await step(5, async () => { expect(csv.行.length, "CSVのデータ行").toBeGreaterThan(0); });
    await expected(async () => {
      const 期待: [string, string, string][] = [
        ["稲妻", "100円未満", "99"], ["Black Lotus", "100円以上500円未満", "100"], ["セール確認カード", "500円以上", "500"], ["カードスリーブ", "サプライ", "50"],
      ];
      for (const [x, 区分, 基準] of 期待) {
        const name = カードの商品名(x), i = 行の番号(csv, name);
        expect.soft(i, `「${name}」の行がある`).toBeGreaterThanOrEqual(0);
        await expect.soft(CSVの枠のセル(page, 0, i, "ピッキング区分"), `「${name}」のピッキング区分`).toHaveText(区分);
        await expect.soft(CSVの枠のセル(page, 0, i, "基準価格"), `「${name}」の基準価格`).toHaveText(基準);
      }
      note("商品名は実行の印つきの値で読んだ。基準価格の列も、セール価格ではなく基準価格で仕訳けたことの裏づけとして見た");
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-011", async (ctx) => {
  const { browser, step, expected } = ctx;
  try {
    const { csv } = await カードの手順1から4(ctx, "011", ["〔買取番号-M0708-011〕"]);
    const 位置 = new Map<string, number>();
    await step(5, async () => { for (const x of 順序の比較名) 位置.set(x, 行の番号(csv, カードの商品名(x))); });
    await expected(async () => {
      for (const x of 順序の比較名) expect.soft(位置.get(x), `「${カードの商品名(x)}」の行がある`).toBeGreaterThanOrEqual(0);
      const 前 = (a: string, b: string) => expect.soft(位置.get(a)!, `${a}（${位置.get(a)! + 1}行目）が ${b}（${位置.get(b)! + 1}行目）より前`).toBeLessThan(位置.get(b)!);
      前("T-LOW", "T-MID"); 前("T-MID", "T-HIGH"); 前("T-HIGH", "T-SUP");
      for (const [a, b] of [["SH-A1", "SH-A2"], ["LG-JP", "LG-EN"], ["LG-EN", "LG-FR"], ["ST-NM", "ST-HP"], ["FL-NON", "FL-FOIL"], ["TG-A", "TG-B"], ["RA-M", "RA-C"], ["CO-RED", "CO-BLUE"], ["CN-001", "CN-002"], ["AL-ALPHA", "AL-BETA"]]) 前(a, b);
      note(`行の位置はCSVのデータ行の番号で比べた。商品名は実行の印つきの値。略称タグ AAA・BBB・COL・ALP は既存の略称タグ（${["AAA", "BBB", "COL", "ALP"].map((t) => `${t}→${略称名(t as "AAA")}`).join("・")}）、棚 A01・A02・S01 は既存の棚（${["A01", "A02", "S01"].map((t) => `${t}→${カードの棚("011", t)}`).join("・")}）に読み替えた`);
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-M07-08-015", async (ctx) => {
  const { page, browser, step, expected } = ctx;
  try {
    const { csv } = await カードの手順1から4(ctx, "CB015", ["〔買取番号-M0708-CB015〕"]);
    await step(5, async () => { expect(行の番号(csv, カードの商品名("戻しカードM0708-CB015")), "「戻しカードM0708-CB015」の行").toBeGreaterThanOrEqual(0); });
    await expected(async () => {
      const name = カードの商品名("戻しカードM0708-CB015");
      expect.soft(行の番号(csv, name), `商品名「${name}」の行がある`).toBeGreaterThanOrEqual(0);
      await 八列を確かめる(page, csv, name, ["500円以上", カードの棚("CB015", "A01"), "JP/NM", 略称名("DOM"), "赤M", "2", name, "800"]);
      note(`期待結果の棚番号 A01 は既存の棚 ${カードの棚("CB015", "A01")}、略称 DOM は既存の略称タグ ${略称名("DOM")}、商品名は実行の印つきの値で読んだ`);
    });
  } finally { await 戻す(browser); }
});

void (null as unknown as CaseCtx);
