/**
 * M15-03 一括削除（デッキ・管理画面）。ケースの正本: integration_test/casegen/cases/M15-03_test_cases.tsv
 *
 * - 決め打ちの名前（フォーマット・アーキタイプ・プレイヤー・イベント）は、実行の印を付けて作っている（seeds/m15-03.ts）。
 *   手順・期待結果の同じ名前と検索の語も、同じ印を付けた値として読む。一括削除で選ぶのは、この実行で作った印つきのデッキだけ。
 * - 店頭のデッキ検索の「クリア」とプレイヤー名の欄は、デッキ検索TOPの画面上部の「詳細検索」で開く画面の中にある。開いてから押す（M15-04 と同じ）。
 * - 管理画面のデッキ一覧の件数・並べかえ項目・ソート順の選択欄は、検索結果の上にあり、選ぶと画面が移る。004 の手順2は、
 *   日付クリア・プレイヤー名を入れて「検索する」を押したあと、件数・並べかえ項目・ソート順の順に選んだ。
 * - 実装しないケース: 002（手順に「3601秒以上待つ」があり、1件の実行の制限時間 1800秒を超える。M15-04 の 004 と同じ扱い）、
 *   006・008（デッキと試験記事の関連付けをシードで DB へ直接設定する。依頼者の指示待ち）。
 */
import { test, Page } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { デッキ一覧 } from "../../pages/admin/m15_deck";
import { デッキ一括削除 } from "../../pages/admin/m15_03_bulk_delete";
import { DeckSearchModal, DeckTopPage } from "../../pages/front/f09_01_deck_top";
import { DeckResultPage, 結果の行 } from "../../pages/front/f09_02_deck_result";
import { M1503_QM, QM名, CB名 } from "../../seeds/m15-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 待ちを延ばす = (page: Page) => { page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000); };
const クリアの注記 = "「クリア」とプレイヤー名の欄は、デッキ検索TOPの画面上部の「詳細検索」で開く画面の中にある。開いてから押した";
const 該当なしの文 = /^\s*ご指定の条件に一致するデッキが見つかりませんでした。\s*$/;

/** デッキ検索TOP→「詳細検索」→「クリア」→プレイヤー名→「検索」。デッキ検索結果の画面の行を返す */
async function 店頭でプレイヤーを検索する(page: Page, 語: string): Promise<結果の行[]> {
  await new DeckTopPage(page).開く();
  const m = new DeckSearchModal(page);
  await m.開く();
  await m.クリアする();
  await m.入れる("player", 語);
  await m.検索する();
  return new DeckResultPage(page).行();
}

/** 管理画面のデッキ一覧で「日付クリア」を押し、デッキID（カンマ区切り）を入れて「検索する」を押す */
async function デッキIDで検索する(page: Page, ids: string[]): Promise<デッキ一覧> {
  const l = new デッキ一覧(page);
  await l.開く();
  await l.日付クリア.click();
  await l.f("deck_id").fill(ids.join(","));
  await l.検索する();
  return l;
}

// ---------------------------------------------------------------- 001 2件を一括削除すると店頭の検索結果から消える

caseTest("IT-M15-03-001", async ({ page, notes, step, expected }) => {
  待ちを延ばす(page);
  const A = notes.get("〔デッキID-M1503-001A〕"), B = notes.get("〔デッキID-M1503-001B〕");
  const 語 = QM名("001", "選手"), 甲 = QM名("001", "選手甲"), 乙 = QM名("001", "選手乙");
  let 行: 結果の行[] = [];
  await step(1, async () => { 行 = await 店頭でプレイヤーを検索する(page, 語); note(クリアの注記); });
  await step(2, async () => {
    expect(行.map((r) => r.プレイヤー).sort(), "一覧のプレイヤーの行").toEqual([甲, 乙].sort());
  });
  await step(3, async () => { await loginAdmin(page, M1503_QM); });
  let l!: デッキ一覧;
  await step(4, async () => {
    l = await デッキIDで検索する(page, [A, B]);
    expect((await l.表示されたID()).sort(), "デッキIDの検索結果").toEqual([A, B].sort());
  });
  const d = new デッキ一括削除(page);
  await step(5, async () => { await d.デッキを選ぶ(A); await d.デッキを選ぶ(B); });
  await step(6, async () => {
    const r = await d.削除する();
    note(`確認の文「${r.確認}」で「OK」を押した。削除のあとの表示: ${[...r.成功, ...r.エラー].join(" / ") || "（帯なし）"}`);
  });
  let 後: 結果の行[] = [];
  await step(7, async () => { 後 = await 店頭でプレイヤーを検索する(page, 語); note(クリアの注記); });
  await expected(async () => {
    await expect.soft(new DeckResultPage(page).該当なしの案内, "一覧の領域の、該当なしの案内").toHaveText(該当なしの文);
    expect.soft(後.filter((r) => r.プレイヤー === 甲).length, `一覧のプレイヤー「${甲}」の行の数`).toBe(0);
    expect.soft(後.filter((r) => r.プレイヤー === 乙).length, `一覧のプレイヤー「${乙}」の行の数`).toBe(0);
  });
});

// ---------------------------------------------------------------- 003 1件だけ選んで一括削除する

caseTest("IT-M15-03-003", async ({ page, notes, step, expected }) => {
  待ちを延ばす(page);
  const id = notes.get("〔デッキID-M1503-003〕");
  const 語 = QM名("003", "選手"), 甲 = QM名("003", "選手甲");
  let 行: 結果の行[] = [];
  await step(1, async () => { 行 = await 店頭でプレイヤーを検索する(page, 語); note(クリアの注記); });
  await step(2, async () => {
    expect(行.map((r) => r.プレイヤー), "一覧のプレイヤーの行").toEqual([甲]);
  });
  await step(3, async () => { await loginAdmin(page, M1503_QM); });
  let l!: デッキ一覧;
  await step(4, async () => {
    l = await デッキIDで検索する(page, [id]);
    expect(await l.表示されたID(), "デッキIDの検索結果").toEqual([id]);
  });
  const d = new デッキ一括削除(page);
  await step(5, async () => { await d.デッキを選ぶ(id); });
  let 削除後のID: string[] = [];
  await step(6, async () => {
    const r = await d.削除する();
    await l.結果を待つ();
    削除後のID = await l.表示されたID();
    note(`確認の文「${r.確認}」で「OK」を押した。削除のあとの表示: ${[...r.成功, ...r.エラー].join(" / ") || "（帯なし）"}`);
  });
  let 再検索のID: string[] = [];
  await step(7, async () => { l = await デッキIDで検索する(page, [id]); 再検索のID = await l.表示されたID(); });
  let 後: 結果の行[] = [];
  await step(8, async () => { 後 = await 店頭でプレイヤーを検索する(page, 語); note(クリアの注記); });
  await expected(async () => {
    expect.soft(削除後のID.includes(id), `一括削除のあとに戻ったデッキ検索・一覧画面に、デッキID ${id} が表示されている`).toBe(false);
    expect.soft(再検索のID.includes(id), `検索し直したデッキ検索・一覧画面に、デッキID ${id} が表示されている`).toBe(false);
    await expect.soft(new DeckResultPage(page).該当なしの案内, "一覧の領域の、該当なしの案内").toHaveText(該当なしの文);
    expect.soft(後.filter((r) => r.プレイヤー === 甲).length, `一覧のプレイヤー「${甲}」の行の数`).toBe(0);
  });
});

// ---------------------------------------------------------------- 004 2ページ目で3件を一括削除し、2ページ目へ戻る

caseTest("IT-M15-03-004", async ({ page, step, expected }) => {
  待ちを延ばす(page);
  const N = (後: string) => CB名("004", 後);
  const 選手 = (i: number) => N(`選手${String(i).padStart(2, "0")}`);
  const l = new デッキ一覧(page);
  const d = new デッキ一括削除(page);
  await step(1, async () => { await loginAdmin(page, M1503_QM); });
  await step(2, async () => {
    await l.開く();
    await l.日付クリア.click();
    await l.f("player_name").fill(N("選手"));
    await l.検索する();
    await d.件数を選ぶ("10件");
    await d.並べかえ項目を選ぶ("プレイヤー名");
    await d.ソート順を選ぶ("昇順");
    note("件数・並べかえ項目・ソート順の選択欄は検索結果の上にあり、選ぶと画面が移る。日付クリア・プレイヤー名を入れて「検索する」を押したあと、件数「10件」・並べかえ項目「プレイヤー名」・ソート順「昇順」の順に選んだ");
    note(`選んだあとの表示: 件数「${await d.選ばれている(l.件数選択)}」・並べかえ項目「${await d.選ばれている(l.並べ替え項目)}」・ソート順「${await d.選ばれている(l.並び順)}」・該当件数 ${await l.件数()}件`);
  });
  await step(3, async () => {
    await d.ページへ移る(2);
    note(`2ページ目の行: ${(await d.行ごと()).map((r) => r.プレイヤー名).join("、")}`);
  });
  await step(4, async () => {
    for (const i of [11, 12, 13]) await d.プレイヤーの行を選ぶ(選手(i));
  });
  let r!: Awaited<ReturnType<デッキ一括削除["削除する"]>>;
  await step(5, async () => {
    r = await d.削除する();
    await l.結果を待つ();
    note(`確認の文「${r.確認}」で「OK」を押した`);
  });
  await expected(async () => {
    expect.soft(r.成功.join(" / "), "管理画面上部の成功の帯").toContain("削除しました");
    expect.soft(new URL(page.url()).pathname, "表示された画面（デッキ検索・一覧の2ページ目）").toMatch(/\/deck\/search\/2$/);
    expect.soft(await d.いまのページ(), "ページ送りのいまのページ").toBe("2");
    expect.soft(await l.件数(), "該当件数").toBe(11);
    const 名 = (await d.行ごと()).map((x) => x.プレイヤー名);
    expect.soft(名, "そのページに表示されたプレイヤー").toEqual([選手(14)]);
    for (const i of [11, 12, 13]) expect.soft(名.includes(選手(i)), `プレイヤー「${選手(i)}」の行が表示されている`).toBe(false);
  });
});
