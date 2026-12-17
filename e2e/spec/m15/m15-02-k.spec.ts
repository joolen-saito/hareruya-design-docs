// 取り込み注記: 同じ機能を main 側（別の方）も実装していたため、栗野側の版を別ファイルにした。main に無いケースだけを残している（main にあるケースは main を優先して除いた）。
/**
 * M15-02 デッキCSV出力（管理画面）。ケースの正本: integration_test/casegen/cases/M15-02_test_cases.tsv
 *
 * - 「開発者ツールのNetwork」「ブラウザのダウンロード履歴」は、CSV出力の要求・応答とダウンロードを Playwright で見張って読む（記録・消去の手順は見張りを始めること）。
 * - アーキタイプ「青白コントロール」「バーン」は実行の印を付けて作っている（seeds/m15-02.ts）。期待結果の同じ名前も、同じ印を付けた値として読む。
 * - 実装しないケース: 009・022（イベント開催日の秒を DB で設定する）、010・022（フォーマット・アーキタイプ・代表カード画像の未設定は DB でだけ作れる）、
 *   015・024（CSV出力文字コード設定を SJIS-win へ変える必要があり、アプリの設定ファイルとコンテナの起こし直しが要る）。
 */
import fs from "node:fs";
import path from "node:path";
import { test, Page } from "@playwright/test";
import { expect, caseTest, CaseBody } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの内容を画面の枠に出す, CSVの枠のセル, CSVの枠のデータ行, CSVの枠の列 } from "../../lib/evidence_other";
import { アプリの時刻帯, サーバーの時刻 } from "../../lib/app_config";
import { デッキ一覧 } from "../../pages/admin/m15_deck";
import { デッキ一括編集 } from "../../pages/admin/m15_04_bulk_edit";
import {
  BOMがある, CSVを読む, CSV出力の見張り, CSV出力のトークンを書き換える, CSV出力を押す, UTF8で読む, デッキIDを入れて検索する, デッキ一覧のパスの形, デッキ一覧の見出し,
  一括編集でフォーマットを選ぶ, 上部のメッセージ, 未選択で送る文, 選ぶ, 選択の値を書き換える, 選択済みの数,
} from "../../pages/admin/m15_02_deck_csv_export";
import { M1502_ADMIN, ダウンロード先, 参照, 青白コントロール, バーン } from "../../seeds/m15-02-k";
import { 保存済みのフォーマットとアーキタイプ } from "../../db/m15_02_deck_csv";
import { 保存済みのデッキを読む } from "../../db/m15_02_deck_seed";
import "../../seeds/m15-02"; // 取り込みで抜けた登録を戻す: main 側が作り方を登録している seeds を読み込む（二重定義ではない）

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const path_ = (page: Page) => new URL(page.url()).pathname;
const 見張りの注記 = "開発者ツールの Network とブラウザのダウンロード履歴は、Playwright でCSV出力の要求・応答とダウンロードを見張って読んだ";

async function login(page: Page): Promise<void> {
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, M1502_ADMIN);
}

/** CSV の行のうち、デッキIDの列の値の並び */
const デッキIDの列 = (rows: Record<string, string>[]) => rows.map((r) => r["デッキID"] ?? "");

type 読んだCSV = ReturnType<typeof CSVを読む>;

/**
 * 「検索 → 選ぶ → CSV出力 → 中身を読む」の形（001・002・012）。手順の分け方はケースごとに違う:
 * 001 = 検索 / 選ぶ / 押す（ダウンロードを読むのは期待結果）、002 = 検索 / 選ぶ / 押す / 表形式で開く、012 = 検索 / 選んで押す / レコードとして読む
 */
/** 読んだCSV（ファイル名・見出し・全データ行）を画面の枠に書き出して残す。続く期待結果の確かめはこの枠の要素で行い、赤枠がCSVの値に付く */
async function CSVを枠に出す(page: Page, w: CSV出力の見張り, 中身: Buffer): Promise<void> {
  const 名 = w.ダウンロード[0]?.suggestedFilename() ?? "";
  await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${名}`, 行: CSVを読む(中身).全行 }]);
}

function 選んで出力する(控え: string[], 選ぶ控え: string[], 形: "001" | "002" | "012", 確かめ: (ids: Record<string, string>, csv: 読んだCSV, w: CSV出力の見張り) => void): CaseBody {
  return async ({ page, notes, step, expected }) => {
    await login(page);
    const ids = Object.fromEntries(控え.map((k) => [k, notes.get(`〔デッキID-M1502-${k}〕`)]));
    let l!: デッキ一覧;
    let w!: CSV出力の見張り;
    let csv: 読んだCSV = { 全行: [], 行: [] };
    const 読む = async () => {
      expect(w.ダウンロード.length, "ダウンロードしたCSVの数").toBeGreaterThan(0);
      csv = CSVを読む(await w.中身());
    };
    await step(1, async () => { l = await デッキIDを入れて検索する(page, 控え.map((k) => ids[k])); });
    if (形 === "012") {
      await step(2, async () => { await 選ぶ(l, 選ぶ控え.map((k) => ids[k])); w = await CSV出力を押す(l); w.止める(); });
      await step(3, async () => { await 読む(); });
    } else {
      await step(2, async () => { await 選ぶ(l, 選ぶ控え.map((k) => ids[k])); });
      await step(3, async () => { w = await CSV出力を押す(l); w.止める(); });
      if (形 === "002") await step(4, async () => { await 読む(); });
    }
    await expected(async () => {
      if (形 === "001" && w.ダウンロード.length) csv = CSVを読む(await w.中身());
      expect.soft(w.ダウンロード.length, "ダウンロードされたCSVファイルの数").toBe(1);
      確かめ(ids, csv, w);
    });
  };
}

// ---------------------------------------------------------------- 007・008 選択の値を無いデッキIDへ書き換える

caseTest("IT-M15-02-007", async ({ page, notes, step, expected }) => {
  await login(page);
  const id = notes.get("〔デッキID-M1502-007〕");
  let l!: デッキ一覧;
  let w!: CSV出力の見張り;
  await step(1, async () => { l = await デッキIDを入れて検索する(page, [id]); });
  await step(2, async () => { await 選ぶ(l, [id]); });
  await step(3, async () => {
    const 元 = await l.選択(id).getAttribute("value");
    await 選択の値を書き換える(l, id, "159999007");
    note(`選択済みのチェックボックスの値を「${元}」から「159999007」（存在しないデッキID）に書き換えた（開発者ツールで値を書き換えるのにあたる操作）。書き換え後の値は ${await page.locator('input.searched_deck_id[value="159999007"]').count()} 件の欄が持ち、チェックが入っている`);
  });
  await step(4, async () => { w = new CSV出力の見張り(page); note(見張りの注記); });
  await step(5, async () => { await l.CSV出力.click(); await w.終わりを待つ(); });
  let 件 = 0;
  await step(6, async () => { 件 = w.ダウンロード.length; w.止める(); note(`CSV出力の要求 ${w.要求.length}件・応答 ${w.応答[0]?.status() ?? "なし"}、ダウンロード ${件}件`); });
  await expected(async () => {
    expect(件, "新しくダウンロードされたファイルの数").toBe(0);
  });
});

caseTest("IT-M15-02-008", async ({ page, notes, step, expected }) => {
  await login(page);
  const id = notes.get("〔デッキID-M1502-008〕");
  let l!: デッキ一覧;
  await step(1, async () => { l = await デッキIDを入れて検索する(page, [id]); });
  await step(2, async () => { await 選ぶ(l, [id]); });
  await step(3, async () => { await 選択の値を書き換える(l, id, "159999008"); });
  await step(4, async () => { const w = await CSV出力を押す(l); w.止める(); note(`CSV出力の応答 ${w.応答[0]?.status() ?? "なし"}、ダウンロード ${w.ダウンロード.length}件`); });
  await expected(async () => {
    const m = await 上部のメッセージ(page);
    expect.soft(m.エラー.length, `管理画面上部のエラーの表示（${m.エラー.join(" / ")}）`).toBeGreaterThan(0);
    expect.soft(path_(page), "戻った画面（デッキ検索・一覧）のアドレス").toMatch(デッキ一覧のパスの形());
    await expect.soft(デッキ一覧の見出し(page), "戻った画面の見出し（デッキ一覧）").toContainText("デッキ一覧");
  });
});

// ---------------------------------------------------------------- 014 UTF-8 の応答と本文

caseTest("IT-M15-02-014", async ({ page, notes, step, expected }) => {
  await login(page);
  const id = notes.get("〔デッキID-M1502-014〕");
  let l!: デッキ一覧;
  let w!: CSV出力の見張り;
  await step(1, async () => { l = await デッキIDを入れて検索する(page, [id]); });
  await step(2, async () => { w = new CSV出力の見張り(page); note(見張りの注記); });
  await step(3, async () => { await 選ぶ(l, [id]); await l.CSV出力.click(); await w.終わりを待つ(); });
  let 型 = "";
  let 中身: Buffer = Buffer.alloc(0);
  await step(4, async () => {
    型 = w.頭書き("Content-Type");
    if (w.ダウンロード.length) 中身 = await w.中身();
    w.止める();
    note(`応答の Content-Type「${型}」、ファイルの先頭3バイト ${[...中身.subarray(0, 3)].map((b) => b.toString(16).padStart(2, "0")).join(" ")}`);
    await CSVを枠に出す(page, w, 中身);
  });
  await expected(async () => {
    expect.soft(型, "CSV出力の応答の Content-Type").toBe("text/csv;charset=UTF-8");
    expect.soft(BOMがある(中身), "ファイルの先頭が UTF-8 の BOM").toBe(true);
    const t = UTF8で読む(中身);
    expect.soft(t !== null, "BOM に続く本文を UTF-8 で読める").toBe(true);
    await expect.soft(page.locator("#e2e-csv-note td").filter({ hasText: "M15-02日本語デッキ-014" }).first(), "UTF-8 で読んだ本文に日本語のデッキ名がある").toBeVisible();
    await expect.soft(page.locator("#e2e-csv-note td").filter({ hasText: 青白コントロール() }).first(), "UTF-8 で読んだ本文に日本語のアーキタイプ名がある").toBeVisible();
  });
});

// ---------------------------------------------------------------- 016 一括編集の未保存の値は使われない

caseTest("IT-M15-02-016", async ({ page, notes, step, expected, db }) => {
  await login(page);
  const id = notes.get("〔デッキID-M1502-016〕");
  await step(1, async () => {
    void db;
    const v = 保存済みのフォーマットとアーキタイプ(id);
    expect(v.フォーマット名英, "保存済みのフォーマット（名(英)）").toBe("Standard");
    expect(v.アーキタイプ名日, "保存済みのアーキタイプ（名(日)）").toBe(青白コントロール());
  });
  let l!: デッキ一覧;
  await step(2, async () => { l = await デッキIDを入れて検索する(page, [id]); });
  await step(3, async () => { await 選ぶ(l, [id]); });
  const b = new デッキ一括編集(page);
  await step(4, async () => {
    await b.開く();
    await b.チェック("format", true);
    const 表示 = await 一括編集でフォーマットを選ぶ(b, 参照.ModernのID);
    await b.チェック("archetype", true);
    await b.アーキタイプを選ぶ(バーン());
    note(`一括編集の入力欄は変更チェックを付けると表示されるため、フォーマット・アーキタイプの変更チェックを付けてから選んだ。フォーマットはフォーマットID 2（Modern。選択肢の表示「${表示}」）を選んだ`);
  });
  let csv: ReturnType<typeof CSVを読む> = { 全行: [], 行: [] };
  await step(5, async () => {
    const w = await CSV出力を押す(l);
    if (w.ダウンロード.length) { const 中身 = await w.中身(); csv = CSVを読む(中身); await CSVを枠に出す(page, w, 中身); }
    w.止める();
  });
  let 行: Record<string, string> | undefined;
  await step(6, async () => { 行 = csv.行.find((r) => r["デッキID"] === id); expect(行, `CSVにデッキID ${id} の行がある`).toBeTruthy(); });
  await expected(async () => {
    const i = csv.行.findIndex((r) => r["デッキID"] === id);
    await expect.soft(CSVの枠のセル(page, 0, i, "フォーマット"), "CSVのフォーマット").toHaveText("Standard");
    await expect.soft(CSVの枠のセル(page, 0, i, "アーキタイプ"), "CSVのアーキタイプ").toHaveText(青白コントロール());
  });
});

// ---------------------------------------------------------------- 023 存在するIDと存在しないIDの混在（UTF-8）

caseTest("IT-M15-02-023", async ({ page, notes, step, expected }) => {
  await login(page);
  const A = notes.get("〔デッキID-M1502-023A〕"), B = notes.get("〔デッキID-M1502-023B〕");
  let l!: デッキ一覧;
  let w!: CSV出力の見張り;
  await step(1, async () => { l = await デッキIDを入れて検索する(page, [A, B]); });
  await step(2, async () => { w = new CSV出力の見張り(page); note(見張りの注記); });
  await step(3, async () => { await 選ぶ(l, [A, B]); });
  await step(4, async () => { await 選択の値を書き換える(l, B, "159999023"); });
  await step(5, async () => { await l.CSV出力.click(); await w.終わりを待つ(); });
  let 型 = "";
  let 中身: Buffer = Buffer.alloc(0);
  let csv: ReturnType<typeof CSVを読む> = { 全行: [], 行: [] };
  await step(6, async () => {
    型 = w.頭書き("Content-Type");
    if (w.ダウンロード.length) { 中身 = await w.中身(); csv = CSVを読む(中身); await CSVを枠に出す(page, w, 中身); }
    w.止める();
    note(`応答の Content-Type「${型}」、ファイルの先頭3バイト ${[...中身.subarray(0, 3)].map((b) => b.toString(16).padStart(2, "0")).join(" ")}、データ行 ${csv.行.length}行`);
  });
  await expected(async () => {
    expect.soft(型, "CSV出力の応答の Content-Type").toBe("text/csv;charset=UTF-8");
    expect.soft(BOMがある(中身), "ファイルの先頭が UTF-8 の BOM").toBe(true);
    expect.soft(UTF8で読む(中身) !== null, "BOM に続く本文を UTF-8 で読める").toBe(true);
    await expect.soft(CSVの枠の列(page, 0, "デッキID"), "見出し行に続くデータ行のデッキID（存在するデッキの1行だけ）").toHaveText([A]);
    const i = csv.行.findIndex((r) => r["デッキID"] === A);
    await expect.soft(CSVの枠のセル(page, 0, i, "フォーマット"), "デッキの行のフォーマット").toHaveText("Standard");
    await expect.soft(CSVの枠のセル(page, 0, i, "アーキタイプ"), "デッキの行のアーキタイプ").toHaveText(青白コントロール());
    await expect.soft(CSVの枠のセル(page, 0, i, "メインリスト"), "デッキの行のメインリスト").toHaveText("4 Lightning Bolt");
    await expect.soft(CSVの枠の列(page, 0, "メインリスト").filter({ hasText: "3 Sol Ring" }), "メインリスト 3 Sol Ring の行を含む").toHaveCount(0);
    await expect.soft(CSVの枠の列(page, 0, "デッキID").filter({ hasText: /^159999023$/ }), "ID 159999023 の行を含む").toHaveCount(0);
    await expect.soft(CSVの枠の列(page, 0, "デッキID").filter({ hasText: new RegExp(`^${B}$`) }), `デッキID ${B} の行を含む`).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- 009・010・022 保存されている値がCSVへ出る（2026-11-26 に足した）
// シード（seeds/m15-02-k.ts）: 画面で登録したデッキに、画面で作れない状態（イベント開催日の秒・フォーマットとアーキタイプの未設定）だけDBで足した。
// デッキ名・アーキタイプ名は実行の印つきの値。CSV の列は、見出しの名前（フォーマット・アーキタイプ・統率者・代表カード名・メインリスト・サイドリスト・イベント開催日）で読む。

type 期待の値 = { フォーマット: string; アーキタイプ: string; 統率者: string; 代表カード名: string; メインリスト: string; サイドリスト: string; イベント開催日: string };
const 全項目の期待 = (開催日: string): 期待の値 => ({
  フォーマット: "Standard", アーキタイプ: 青白コントロール(), 統率者: "Sol Ring", 代表カード名: "Lightning Bolt",
  メインリスト: "4 Lightning Bolt\n56 Island", サイドリスト: "2 Negate\n13 Plains", イベント開催日: 開催日,
});
const 空の期待: 期待の値 = { フォーマット: "", アーキタイプ: "", 統率者: "", 代表カード名: "", メインリスト: "", サイドリスト: "", イベント開催日: "" };
const 列の名前 = Object.keys(空の期待) as (keyof 期待の値)[];

/** DBで確かめた保存済みの値を、CSVの列の言葉に直す */
function 保存済みの値(id: string): 期待の値 {
  const v = 保存済みのデッキを読む(id);
  return { フォーマット: v.フォーマット名英, アーキタイプ: v.アーキタイプ名日, 統率者: v.統率者名, 代表カード名: v.代表カード名, メインリスト: v.メイン.replace(/\r\n/g, "\n"), サイドリスト: v.サイド.replace(/\r\n/g, "\n"), イベント開催日: v.イベント開催日 };
}

/** CSV に出力して、デッキID の行ごとの期待を確かめる（手順: DB確認 → 検索 → 選んで出力 → CSVの行を読む） */
function 値がCSVへ出るケース(控え: string[], 期待: Record<string, 期待の値>): CaseBody {
  return async ({ page, notes, step, expected, db }) => {
    await login(page);
    const ids = Object.fromEntries(控え.map((k) => [k, notes.get(`〔デッキID-M1502-${k}〕`)]));
    void db;
    let l!: デッキ一覧;
    let csv: ReturnType<typeof CSVを読む> = { 全行: [], 行: [] };
    const 保存: Record<string, 期待の値> = {};
    await step(1, async () => {
      for (const k of 控え) {
        保存[k] = 保存済みの値(ids[k]);
        for (const c of 列の名前) expect.soft(保存[k][c], `DBに保存されているデッキ ${k} の ${c}`).toBe(期待[k][c]);
      }
    });
    await step(2, async () => { l = await デッキIDを入れて検索する(page, 控え.map((k) => ids[k])); });
    await step(3, async () => {
      await 選ぶ(l, 控え.map((k) => ids[k]));
      const w = await CSV出力を押す(l);
      w.止める();
      expect(w.ダウンロード.length, "ダウンロードしたCSVの数").toBe(1);
      csv = CSVを読む(await w.中身());
      await CSVを枠に出す(page, w, await w.中身());
    });
    await step(4, async () => {
      for (const k of 控え) expect(csv.行.some((r) => r["デッキID"] === ids[k]), `CSVにデッキID ${ids[k]} の行がある`).toBe(true);
    });
    await expected(async () => {
      for (const k of 控え) {
        const i = csv.行.findIndex((r) => r["デッキID"] === ids[k]);
        for (const c of 列の名前) await expect.soft(CSVの枠のセル(page, 0, i, c), `デッキ ${k} の行の ${c}`).toHaveText(期待[k][c]);
      }
    });
    note("デッキ名・アーキタイプ名は実行の印つきの値。イベント開催日の秒は、画面で入らないので、DBでデッキ名に実行の印があるデッキだけに足した");
  };
}

caseTest("IT-M15-02-009", 値がCSVへ出るケース(["009"], { "009": 全項目の期待("2026-08-31 14:05:06") }));
caseTest("IT-M15-02-010", 値がCSVへ出るケース(["010"], { "010": 空の期待 }));
caseTest("IT-M15-02-022", 値がCSVへ出るケース(["022A", "022B"], { "022A": 全項目の期待("2026-09-30 11:22:33"), "022B": 空の期待 }));
