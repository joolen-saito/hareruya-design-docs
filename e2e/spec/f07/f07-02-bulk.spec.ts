/**
 * F07-02 大会詳細検索（ページング・件数上限）。正本: cases/F07-02_test_cases.tsv
 * 大量のイベント（1001組・9999組）は、シードがイベント一括登録（CSV取込）で作る（seeds/f07-02-bulk.ts）。
 * 039（上限の10000件ちょうど）は実装しない: 専用テスト環境で既存イベントを退避し、現在以降のイベントを10000組だけにする作りで、
 * 共有の開発環境のほかの人のイベントを退避・復元できない。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { EventSearchPage } from "../../pages/front/f07_02_event_search";
import { EventPagingPage, ページ項目 } from "../../pages/front/f07_02_paging";
import { 大量のイベント名, 大量の語 } from "../../seeds/f07-02-bulk";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 語 = (検索語: string, 番号: string) => 大量の語(検索語, 番号);
const 名 = (検索語: string, 番号: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => 大量のイベント名(検索語, 番号, from + k));
const 番号の並び = (x: ページ項目[]) => x.filter((y): y is Extract<ページ項目, { 種類: "番号" }> => y.種類 === "番号").map((y) => y.番号);
const 検索語の注記 = "検索語には、実行の印とシード表の番号が付いている（前の実行の残り・ほかのシードのデータと混ざらないため）";

caseTest("IT-F07-02-029", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("ページング対象", "029");
  let 名前: string[] = [];
  let 項目: ページ項目[] = [];
  await step(1, async () => { note(検索語の注記); await s.open(`term=${encodeURIComponent(検索語)}`); });
  await step(2, async () => { 名前 = await p.結果のイベント名(); 項目 = await p.項目().catch(() => []); });
  await expected(async () => {
    expect.soft(名前.length, "1ページ目に表示されたイベントの件数").toBe(100);
    expect.soft(名前, "1ページ目の先頭から末尾（0001〜0100）").toEqual(名("ページング対象", "029", 1, 100));
    expect.soft(項目.length > 0, "ページングが表示されている").toBe(true);
    await expect.soft(p.ページング, "ページング").toBeVisible();
  });
});

caseTest("IT-F07-02-030", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("ページング対象", "030");
  let 項目: ページ項目[] = [];
  await step(1, async () => { note(検索語の注記); await s.open(`term=${encodeURIComponent(検索語)}`); });
  await step(2, async () => {
    // 1ページ目のページングには6ページ目へのリンクが無い（1〜5と末尾が並ぶ）ので、見えている最も大きい番号（5）を押し、6ページ目が見えてから押す
    await p.番号を押す(5);
    await p.番号を押す(6);
    note("1ページ目から6ページ目を直接押せないため、5ページ目を経て6ページ目を押した");
  });
  await step(3, async () => { 項目 = await p.項目(); note(`6ページ目のページング: ${EventPagingPage.文字(項目)}`); });
  await expected(async () => {
    const 番号 = 番号の並び(項目);
    const 現在 = 項目.findIndex((x) => x.種類 === "番号" && x.現在);
    expect.soft(EventPagingPage.文字(項目), "現在ページ6のページング").toContain("[6]");
    for (const n of [2, 3, 4, 5, 7, 8, 9, 10]) expect.soft(番号.includes(n), `ページ番号 ${n} が表示されている`).toBe(true);
    expect.soft(項目.some((x) => x.種類 === "前"), "前への移動が表示されている").toBe(true);
    expect.soft(項目.some((x) => x.種類 === "次"), "次への移動が表示されている").toBe(true);
    expect.soft(番号.includes(1), "先頭（1ページ目）への移動が表示されている").toBe(true);
    expect.soft(番号.includes(11), "末尾（11ページ目）への移動が表示されている").toBe(true);
    expect.soft(項目.slice(0, 現在).some((x) => x.種類 === "省略記号"), "1ページ側の省略記号が表示されている").toBe(true);
    expect.soft(項目.slice(現在 + 1).some((x) => x.種類 === "省略記号"), "11ページ側の省略記号が表示されている").toBe(true);
  });
});

caseTest("IT-F07-02-031", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("ページング対象", "031");
  let 名前: string[] = [];
  let キーワード = "";
  await step(1, async () => { note(検索語の注記); await s.open(`term=${encodeURIComponent(検索語)}`); });
  await step(2, async () => { await p.次を押す(); 名前 = await p.結果のイベント名(); });
  await step(3, async () => { await s.モーダルを開く(); キーワード = await s.入力欄の文字("term"); });
  await expected(async () => {
    expect.soft(名前, "2ページ目の先頭から末尾（0101〜0200）").toEqual(名("ページング対象", "031", 101, 200));
    expect.soft(キーワード, "詳細検索モーダルのキーワード").toBe(検索語);
  });
});

caseTest("IT-F07-02-032", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("ページング対象", "032");
  const 見た: string[] = [];
  let ページ数 = 0;
  await step(1, async () => { note(検索語の注記); await s.open(`term=${encodeURIComponent(検索語)}`); });
  await step(2, async () => {
    見た.push(...await p.結果のイベント名());
    ページ数 = 1;
    for (let guard = 0; guard < 30; guard++) {
      if (!(await p.項目()).some((x) => x.種類 === "次")) break;
      await p.次を押す();
      見た.push(...await p.結果のイベント名());
      ページ数++;
    }
    note(`1ページ目から順に「次」を押して ${ページ数} ページ分を見た`);
  });
  await expected(async () => {
    expect.soft(ページ数, "移動したページの数").toBe(11);
    expect.soft(見た.length, "見たイベントの延べ件数").toBe(1001);
    expect.soft(new Set(見た).size, "重複を除いた件数（重複なし）").toBe(1001);
    expect.soft(見た, "全ページを通した並び（0001〜1001が1回ずつ）").toEqual(名("ページング対象", "032", 1, 1001));
  });
});

caseTest("IT-F07-02-038", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("上限内", "038");
  let 名前: string[] = [];
  let 項目: ページ項目[] = [];
  let 総件数 = "";
  await step(1, async () => { note(検索語の注記); await s.open(); await s.モーダルを開く(); await s.条件を入れる({ キーワード: 検索語 }); });
  await step(2, async () => {
    await s.検索する();
    名前 = await p.結果のイベント名();
    総件数 = await s.総件数の文字();
    項目 = await p.項目().catch(() => []);
  });
  await expected(async () => {
    expect.soft(総件数, "検索結果の総件数").toBe("9,999");
    expect.soft(名前.length, "検索結果一覧の1ページ目に表示された件数").toBe(100);
    expect.soft(名前, "1ページ目の先頭から末尾（0001〜0100）").toEqual(名("上限内", "038", 1, 100));
    expect.soft(項目.length > 0, "ページングを利用できる").toBe(true);
    expect.soft(番号の並び(項目).includes(100), "ページングの末尾が100ページ目（9,999件÷100件）").toBe(true);
  });
});

caseTest("IT-F07-02-047", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("ページ端確認", "047");
  let 項目: ページ項目[] = [];
  await step(1, async () => { note(検索語の注記); await s.open(`term=${encodeURIComponent(検索語)}`); });
  await step(2, async () => { 項目 = await p.項目(); note(`1ページ目のページング: ${EventPagingPage.文字(項目)}`); });
  await expected(async () => {
    const 番号 = 番号の並び(項目);
    expect.soft(番号.slice(0, 5), "先頭から並ぶページ番号（1〜5）").toEqual([1, 2, 3, 4, 5]);
    const 省略 = 項目.map((x, i) => (x.種類 === "省略記号" ? i : -1)).filter((i) => i >= 0);
    expect.soft(省略.length, "省略記号の数（後ろ側の1つだけ）").toBe(1);
    const 現在 = 項目.findIndex((x) => x.種類 === "番号" && x.現在);
    expect.soft(省略.every((i) => i > 現在), "省略記号が現在ページより後ろ側だけにある").toBe(true);
  });
});

caseTest("IT-F07-02-048", async ({ page, step, expected }) => {
  const s = new EventSearchPage(page);
  const p = new EventPagingPage(page);
  const 検索語 = 語("ページ端確認", "048");
  let 項目: ページ項目[] = [];
  let 末尾 = 0;
  await step(1, async () => { note(検索語の注記); await s.open(`term=${encodeURIComponent(検索語)}`); });
  await step(2, async () => { 末尾 = await p.末尾を押す(); });
  await step(3, async () => { 項目 = await p.項目(); note(`${末尾}ページ目のページング: ${EventPagingPage.文字(項目)}`); });
  await expected(async () => {
    const 番号 = 番号の並び(項目);
    expect.soft(末尾, "末尾への移動で開いたページ").toBe(11);
    for (const n of [7, 8, 9, 10, 11]) expect.soft(番号.includes(n), `ページ番号 ${n} が表示されている`).toBe(true);
    const 現在 = 項目.findIndex((x) => x.種類 === "番号" && x.現在);
    expect.soft(EventPagingPage.文字(項目), "現在ページ11").toContain("[11]");
    const 省略 = 項目.map((x, i) => (x.種類 === "省略記号" ? i : -1)).filter((i) => i >= 0);
    expect.soft(省略.length, "省略記号の数（前側の1つだけ）").toBe(1);
    expect.soft(省略.every((i) => i < 現在), "省略記号が現在ページより前側だけにある").toBe(true);
  });
});
