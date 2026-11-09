/**
 * M13-13 イベント一括登録。正本: cases/M13-13_test_cases.tsv
 * 正本の「イベント申込一括CSV登録画面」は、メニュー「イベント管理」→「イベント一括登録」の画面（見出し「イベント一括登録CSVアップロード」）。
 * 実装したのは 001・025・039・043。ほかは使用シードに S-M13-13-MASTER（DBシード）があるので実装しない。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { イベントと日程の総数 } from "../../db/m13_13";
import { loginAdmin } from "../../lib/session";
import { EventBulkCsvPage, ダウンロードした文字, 雛形の見出し } from "../../pages/admin/m13_13_event_bulk_csv";
import { EntrySearchPage } from "../../pages/admin/m13_11_entry_search";
import { EventSearchPage } from "../../pages/front/f07_02_event_search";
import { 検索結果のカード, 結果なしの文 } from "../../pages/front/m13_13_event_cards";
import { QK1302_ADMIN, QK連携店舗 } from "../../seeds/m13-02-qk";
import { M1313_ADMIN, M1313_RI_ADMIN, QK大会名, RI大会名, m1313File, 連携店舗 } from "../../seeds/m13-13";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M13-13-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1313_ADMIN);
  const bulk = new EventBulkCsvPage(page);
  let download: import("@playwright/test").Download | undefined;
  await step(1, async () => { await bulk.開く(); });
  await step(2, async () => { download = await bulk.雛形をダウンロードする(); });
  await expected(async () => {
    expect(download, "雛形ファイルのダウンロード").toBeTruthy();
    const d = download!;
    expect.soft(await d.failure(), "ダウンロードの失敗の理由（無いこと）").toBeNull();
    expect.soft(d.suggestedFilename(), "ダウンロードしたファイルの名前").toMatch(/\.csv$/);
    const headers = 雛形の見出し(await ダウンロードした文字(d));
    note(`ダウンロードした雛形ファイル「${d.suggestedFilename()}」の1行目: ${headers.join(",")}`);
    expect.soft(headers[0], "雛形ファイルの1行目の先頭の項目").toBe("イベント名(日)");
  });
});

caseTest("IT-M13-13-025", async ({ page, step, expected }) => {
  await loginAdmin(page, M1313_ADMIN);
  // 事前準備③: 開始時のイベント総数とイベント日程総数を記録する
  const 開始時 = イベントと日程の総数();
  note(`開始時の総数: イベント ${開始時.イベント} 件・イベント日程 ${開始時.日程} 件（削除の印が付いた行も数える）`);
  const bulk = new EventBulkCsvPage(page);
  let 後 = 開始時;
  await step(1, async () => { await bulk.開く(); });
  await step(2, async () => { await bulk.ファイルを選ぶ(m1313File("M13-13-HEADER-ONLY-025.csv")); });
  await step(3, async () => {
    await bulk.アップロードする();
    note(`アップロード後の画面の赤の帯: ${(await bulk.エラーの文()).join(" / ") || "（なし）"}／緑の帯: ${(await bulk.成功の文()).join(" / ") || "（なし）"}`);
  });
  await step(4, async () => { 後 = イベントと日程の総数(); });
  await expected(async () => {
    expect.soft(後.イベント - 開始時.イベント, "取込で追加されたイベントの件数").toBe(0);
    expect.soft(後.日程 - 開始時.日程, "取込で追加されたイベント日程の件数").toBe(0);
  });
});

caseTest("IT-M13-13-039", async ({ page, step, expected }) => {
  const front = new EventSearchPage(page);
  const bulk = new EventBulkCsvPage(page);
  let 手順1の結果なしの文 = "";
  let 手順1のカード = 0;
  let 手順6のカード: Awaited<ReturnType<typeof 検索結果のカード>> = [];
  const 検索 = async () => {
    await front.open();
    await front.モーダルを開く();
    await front.条件を入れる({ キーワード: QK大会名 });
    const status = await front.検索する();
    note(`大会詳細検索（キーワード「${QK大会名}」）の結果の画面の応答: ${status}`);
  };
  await step(1, async () => {
    await 検索();
    手順1の結果なしの文 = await 結果なしの文(page);
    手順1のカード = (await 検索結果のカード(page)).length;
  });
  await step(2, async () => { await loginAdmin(page, QK1302_ADMIN); });
  await step(3, async () => { await bulk.開く(); });
  await step(4, async () => {
    // ファイルを選ぶ窓は CSV のファイルを既定で絞るが、正本のファイルは拡張子 tsv。窓でファイルを選ぶ操作で選んだ
    await bulk.ファイルを選ぶ(m1313File("QK-1313-001.tsv"));
  });
  await step(5, async () => {
    await bulk.アップロードする();
    note(`アップロード後の画面の赤の帯: ${(await bulk.エラーの文()).join(" / ") || "（なし）"}／緑の帯: ${(await bulk.成功の文()).join(" / ") || "（なし）"}`);
  });
  await step(6, async () => {
    await 検索();
    手順6のカード = await 検索結果のカード(page);
  });
  await expected(async () => {
    expect.soft(手順1の結果なしの文, "手順1の検索結果の文").toContain("条件に合うイベントが見つかりませんでした");
    expect.soft(手順1のカード, "手順1の検索結果に出たイベントの数").toBe(0);
    expect.soft(手順6のカード.length, "手順6の検索結果に出た日程の数").toBe(1);
    const c = 手順6のカード[0];
    expect.soft(c?.イベント名, "手順6の日程のイベント名").toBe(QK大会名);
    expect.soft(c?.フォーマット, "手順6の日程のフォーマット").toEqual(["スタンダード"]);
    expect.soft(c?.開催日時の値, "手順6の日程の開催日時（機械向けの値）").toBe("2030-10-21T10:00");
    expect.soft(c?.開催日時の表示, "手順6の日程の開催日時（表示）").toContain("2030年10月21日 10時");
    expect.soft(c?.開催店舗, "手順6の日程の開催店舗").toBe(QK連携店舗);
  });
});

caseTest("IT-M13-13-043", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1313_RI_ADMIN);
  const search = new EntrySearchPage(page);
  const bulk = new EventBulkCsvPage(page);
  const 店舗ID = notes.get("〔店舗ID-M1313-RI共有〕");
  const 行の文 = async () => (await search.結果の行.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  let 取込前の行: string[] = [];
  let 取込後の行: string[] = [];
  await step(1, async () => { await search.開く(); });
  await step(2, async () => {
    await search.条件を入れて検索する([連携店舗], RI大会名);
    取込前の行 = await 行の文();
    note(`取込前の検索（店舗「${連携店舗}」＝店舗ID ${店舗ID}）の一覧の行: ${取込前の行.length} 行`);
    expect(取込前の行.filter((t) => t.includes(RI大会名)), "取込前の一覧に出た対象のイベントの行").toEqual([]);
  });
  await step(3, async () => { await bulk.メニューから開く(); });
  await step(4, async () => { await bulk.ファイルを選ぶ(m1313File("M13-13-RI-001.csv")); });
  await step(5, async () => {
    await bulk.アップロードする();
    note(`アップロード後の画面の赤の帯: ${(await bulk.エラーの文()).join(" / ") || "（なし）"}／緑の帯: ${(await bulk.成功の文()).join(" / ") || "（なし）"}`);
  });
  await step(6, async () => {
    await search.開く();
    await search.条件を入れて検索する([連携店舗], RI大会名);
    取込後の行 = await 行の文();
  });
  await expected(async () => {
    const 行 = 取込後の行.filter((t) => t.includes(RI大会名));
    expect.soft(行.length, "取込後の一覧に出た、イベント名「RI取込大会-001」の行の数").toBeGreaterThan(0);
    // 開始時間の書式は画面の作り（2026/12/18 10:00 か 2026-12-18 10:00）。区切りを問わず日時として探す
    expect.soft(行.some((t) => /2026[-/]12[-/]18 10:00/.test(t)), "取込後の一覧の行に出た日程の開始時間 2026-12-18 10:00").toBe(true);
  });
});
