/**
 * M05-27 店頭注文番号札管理の 002（デフォルト検索表示店舗が全店の管理者で開くと、TC東京の番号札が出る）。正本: cases/M05-27_test_cases.tsv
 *
 * 2026-12-02 に足した（seeds/m05-27-tc.ts）。TC東京（店舗ID 1）は共有の本店で、ほかの方の番号札を消せないので、
 * 期待結果の「TOKYO-002 だけが表示される」は、「一覧が TC東京の番号札（DB）とちょうど同じで、その中にこの実行の TOKYO-002 が1件ある
 * （ほかの店舗の番号札は出ない）」と読み替えて確かめる（印つきの行だけを数える読み替え。条件付き）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { WaitingTagPage } from "../../pages/admin/m05_27_waiting_tag";
import { 店舗の店名, 店舗の番号札 } from "../../db/m05_27_tc_write";
import { M0527_ALL, TC東京, TOKYO_002, 全店の管理者を整える, 足した番号札 } from "../../seeds/m05-27-tc";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M05-27-002", async ({ page, browser, step, expected }) => {
  // 事前準備③: 開始時に m0527_all のデフォルト検索表示店舗を全店（未選択）、編集可能店舗を TC東京にして、その管理者でログインする
  await 全店の管理者を整える(browser);
  page.setDefaultTimeout(60_000);
  await loginAdmin(page, M0527_ALL);
  const w = new WaitingTagPage(page);
  const 店名 = 店舗の店名(TC東京);
  const 足した = 足した番号札();
  let 店舗ID = "", 選ばれた店名 = "", 一覧: string[] = [];
  await step(1, async () => {
    await w.open();
    店舗ID = await w.検索店舗の店舗ID();
    選ばれた店名 = await w.検索店舗の店名();
    一覧 = await w.一覧の番号札();
  });
  const DB = 店舗の番号札(TC東京);
  note(`正本の「TC東京」は、店舗ID 1 の既存の本店「${店名}」。TC東京のほかの方の番号札（${DB.length - 1}件）は消さずに残したので、` +
    `期待結果の「TOKYO-002 だけ」は、一覧が TC東京の番号札（DB の ${DB.length}件）とちょうど同じで、その中にこの実行の「${TOKYO_002}」（番号札ID ${足した}）が1件あることで確かめた（読み替え）`);
  await expected(async () => {
    expect.soft(店舗ID, "検索店舗の選択値（TC東京＝店舗ID 1）").toBe(TC東京);
    expect.soft(選ばれた店名, `検索店舗に選ばれた店名（TC東京＝「${店名}」）`).toBe(店名);
    expect.soft(一覧.filter((t) => t === TOKYO_002).length, `一覧の「${TOKYO_002}」の行の数（この実行の1件）`).toBe(1);
    expect.soft(DB.filter((t) => t.札 === TOKYO_002).map((t) => t.id), `TC東京の「${TOKYO_002}」の番号札ID（この実行で足したもの）`).toEqual([足した]);
    expect.soft([...一覧].sort(), "一覧の番号札が TC東京の番号札（DB）とちょうど同じ（ほかの店舗の番号札は出ない）").toEqual(DB.map((t) => t.札).sort());
  });
});
