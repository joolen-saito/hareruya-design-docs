/**
 * M06-05 買取商品履歴(検索入力・検索結果)。正本: cases/M06-05_test_cases.tsv
 *
 * 画面だけで準備できる5件（001・002・027・032・042）を実装した（記録 review/M06-05_progress_2026-11-01.md）。
 * MTGバイヤー（買取端末のアプリ）で査定・買取成立を行うシード（013・016・017・048・049・052）と、DBへ直接設定するシードを使うケースは実装しない。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 選択肢を広げたままにする } from "../../lib/evidence_select";
import { HistoryPage } from "../../pages/admin/m06_05_history";
import { MAX商品コード, 最大件数 } from "../../seeds/m06-05-max";
import { M0605_ALL, M0605_TOKYO, prepareRestore0, 大阪店の店名, 東京店の店名 } from "../../seeds/m06-05";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

// 買取店舗の選択肢とデフォルト検索表示店舗
caseTest("IT-M06-05-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M0605_TOKYO);
  const h = new HistoryPage(page);
  await step(1, async () => { await h.open(); });
  let options: string[] = [];
  let selected = "";
  await step(2, async () => { options = await h.買取店舗の選択肢(); selected = await h.買取店舗の選択中(); });
  // 期待結果の画像は、買取店舗の選択肢を広げたまま撮る（東京店・大阪店の読み替え先が選択肢に並ぶのを見せる）
  const 戻す = await 選択肢を広げたままにする(h.買取店舗の選択());
  await expected(async () => {
    expect.soft(options, "買取店舗の選択肢（店舗マスタの東京店）").toContain(東京店の店名());
    expect.soft(options, "買取店舗の選択肢（店舗マスタの大阪店）").toContain(大阪店の店名());
    expect.soft(selected, "選択されている買取店舗（デフォルト検索表示店舗の東京店）").toBe(東京店の店名());
  });
  await 戻す();
});

// 全店のメンバーは買取店舗が未選択
caseTest("IT-M06-05-002", async ({ page, step, expected }) => {
  await loginAdmin(page, M0605_ALL);
  const h = new HistoryPage(page);
  await step(1, async () => { await h.open(); });
  let selected = "(未取得)";
  await step(2, async () => { selected = await h.買取店舗の選択中(); });
  await expected(async () => {
    expect.soft(selected, "選択されている買取店舗（未選択）").toBe("");
  });
});

// 検索を実行していないセッションで2ページ目を開く
caseTest("IT-M06-05-027", async ({ page, step, expected }) => {
  await loginAdmin(page, M0605_ALL);
  const h = new HistoryPage(page);
  let status = 0;
  await step(1, async () => { status = await h.ページを開く(2); });
  await expected(async () => {
    expect.soft(status, "2ページ目を開いたときの応答").toBeLessThan(400);
    await expect.soft(h.結果の表の行(), "履歴一覧が表示されない").toHaveCount(0);
    await expect.soft(h.ページング(), "ページングが表示されない").toHaveCount(0);
    await expect.soft(page.locator("form#search_form"), "買取商品履歴(検索入力)画面の検索欄が表示される").toBeVisible();
  });
  note("既定表示件数を50件に設定する事前準備は、管理画面に設定の項目が無く行えていない（アプリの設定値は10件）。一覧が出ない画面には件数の表示が無く、件数が50件であることは確かめていない");
});

// CSVダウンロードの検索結果全件取得（検索結果が無い画面には、ダウンロードのボタンが出ない）
caseTest("IT-M06-05-032", async ({ page, step, expected }) => {
  await loginAdmin(page, M0605_ALL);
  const h = new HistoryPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => {
    // 検索結果が無い画面には「CSVダウンロード」のボタンが出ない。出ていなければ、押す操作の時間切れでなく「画面に無い」として止める（2026-11-27 の 032）
    await expect(h.CSVダウンロードのボタン(), "「CSVダウンロード」のボタンが画面にある（検索結果が1件以上のときだけ出る）").toBeVisible({ timeout: 10_000 });
    await h.CSVダウンロードで選ぶ("検索結果全件取得");
  });
  await expected(async () => {
    await expect.soft(h.上部のエラーの帯().first(), "管理画面上部にエラーが表示される").toBeVisible();
    expect.soft(new URL(page.url()).pathname, "移った先の画面（買取商品履歴）").toMatch(/\/otcbuyorder\/history(\/page\/\d+)?$/);
    await expect.soft(h.結果の表の行(), "一覧を伴わない").toHaveCount(0);
  });
});

// 保持済みの検索条件の結果が0件のとき、ページ切替で「該当データなし」
caseTest("IT-M06-05-042", async ({ page, capture, step, expected }) => {
  await loginAdmin(page, M0605_ALL);
  const h = new HistoryPage(page);
  await prepareRestore0(page);
  await capture("保持済みの検索条件（商品コードM0605-042-P・表示件数10件）を作ったあと");
  await step(1, async () => { await h.ページを開く(2); });
  await expected(async () => {
    expect.soft(await h.結果の欄の文(), "検索結果ボックスの見出し").toContain("検索条件に該当するデータがありませんでした。");
    await expect.soft(h.結果の表の行(), "履歴一覧が表示されない").toHaveCount(0);
    await expect.soft(h.ページング(), "ページ送りが表示されない").toHaveCount(0);
  });
});

// 029: 12,001件を12,000件表示で、1ページ目12,000件・2ページ目1件に分かれる
caseTest("IT-M06-05-029", async ({ page, step, expected }) => {
  await loginAdmin(page, M0605_ALL);
  const h = new HistoryPage(page);
  const 履歴の番号 = () => page.locator('#result_list_main table tbody tr[id^="result_list_main__item--"]').evaluateAll((trs) => trs.map((tr) => tr.id));
  let 総件数 = -1;
  let ids1: string[] = [];
  let ids2: string[] = [];
  await step(1, async () => { await h.open(); await h.商品コードを入れる(MAX商品コード()); await h.検索する(); });
  await step(2, async () => { await h.表示件数を選ぶ("12000件"); });
  await step(3, async () => {
    総件数 = await h.該当件数();
    ids1 = await 履歴の番号();
    await h.ページへ移る(2);
    ids2 = await 履歴の番号();
    note("12,000件の行は、行の番号だけを読んだ。正本の「重複および欠落なく」は、2つのページの履歴の番号が重ならず、合計が検索結果の件数に等しいことで確かめた");
  });
  await expected(async () => {
    expect.soft(総件数, "検索結果の件数").toBe(最大件数);
    expect.soft(ids1.length, "1ページ目の件数").toBe(12_000);
    expect.soft(ids2.length, "2ページ目の件数").toBe(1);
    expect.soft(new Set([...ids1, ...ids2]).size, "2ページ分の履歴の番号の重複を除いた件数").toBe(最大件数);
  });
});
