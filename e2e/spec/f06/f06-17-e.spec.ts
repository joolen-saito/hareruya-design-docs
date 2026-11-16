/**
 * F06-17 大会デッキ登録確認〜完了のうち、DB で前提・手順を整える見送りケース（2026-11-16 に足した）。正本: cases/F06-17_test_cases.tsv
 * 前提は seeds/f06-17.ts（末尾）。DCI ナンバー・選手との紐づけは、E2E が作った会員の選手の行だけを DB で書く。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { frontLogin } from "../../pages/admin/m04_19_order_shortage";
import { DeckEditPage } from "../../pages/front/f06_16_deck_entry";
import { DeckCheckPage } from "../../pages/front/f06_17_deck_check";
import * as DB from "../../db/f06_16";
import { デッキのDCIナンバー, 会員から選手を外す, 日程のデッキの件数 } from "../../db/f06_17_x";
import { カード名 } from "../../pages/admin/f06_17_setup";
import { 会員一覧, 大会一覧, 提出したデッキ } from "../../seeds/f06-17";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 会員 = (n: string) => { const m = 会員一覧.get(n); if (!m) throw new Error(`会員 ${n} が作られていない`); return m; };
const 大会 = (n: string) => { const d = 大会一覧.get(n); if (!d) throw new Error(`大会 ${n} が作られていない`); return d; };
async function ログイン(page: Page, n: string): Promise<void> {
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await frontLogin(page, 会員(n));
}

caseTest("IT-F06-17-002", async ({ page, step, expected }) => {
  await ログイン(page, "002");
  const e = new DeckEditPage(page);
  const d = 大会("002");
  await step(1, async () => { await e.開く(d.日程ID); await expect(e.メイン).toBeVisible(); });
  await step(2, async () => {
    if ((await e.フォーマット選択肢()).length > 1) await e.フォーマットを選ぶ("スタンダード試験");
    else note("フォーマットの選択は表示されない（大会のフォーマットが「スタンダード試験」の1つだけ）。フォーマットは画面の隠し項目で送られる");
    await e.入力する("メイン", `1 ${カード名.通常A()}`); await e.入力する("サイド", `1 ${カード名.通常B()}`);
  });
  await step(3, async () => { await e.提出する(); });
  let decks: DB.大会デッキ[] = []; let dci = "";
  await step(4, async () => { decks = DB.大会デッキ一覧(d.日程ID, 会員("002").選手ID); dci = decks[0] ? デッキのDCIナンバー(decks[0].デッキID) : "（デッキなし）"; });
  note("選手の DCI ナンバー 987654321 は、DB で作った会員の選手の行に書いたもの");
  await expected(async () => {
    expect.soft(decks.length, "DB: 登録されたデッキの件数（確かめの前提）").toBe(1);
    expect.soft(dci, "DB: 登録されたデッキの DCI ナンバー（選手の 987654321 が保持されない）").not.toBe("987654321");
  });
});

caseTest("IT-F06-17-010", async ({ page, step, expected }) => {
  await ログイン(page, "010");
  const e = new DeckEditPage(page);
  const d = 大会("010");
  let 件数 = -1;
  await step(1, async () => { await e.開く(d.日程ID); await expect(e.メイン).toBeVisible(); });
  await step(2, async () => { await e.入力する("メイン", `1 ${カード名.通常A()}`); await e.入力する("サイド", `1 ${カード名.通常B()}`); });
  await step(3, async () => { 会員から選手を外す("IT-F06-17-010 手順3", 会員("010").メール); });
  await step(4, async () => { await e.提出する(); });
  await step(5, async () => { 件数 = 日程のデッキの件数(d.日程ID); });
  note("手順3の「選手情報を削除する」は、E2E の会員の選手の行から会員との紐づけを外すことで行った（選手の行は消さない。ほかの方のデータに触れない）");
  await expected(async () => { expect.soft(件数, `DB: イベント詳細 ${d.日程ID} のデッキの件数（登録されない）`).toBe(0); });
});

caseTest("IT-F06-17-025", async ({ page, step, expected }) => {
  await ログイン(page, "025");
  const c = new DeckCheckPage(page);
  const id = 提出したデッキ.get("025");
  if (!id) throw new Error("デッキ 025 が提出されていない");
  let status = 0;
  await step(1, async () => { status = (await c.開く(id))?.status() ?? 0; });
  note("選手情報を持たない会員は、会員登録で作られた選手との紐づけを DB で外した E2E の会員");
  await expected(async () => {
    expect.soft(await c.表示されている(), "大会デッキ登録完了画面が表示されない").toBe(false);
  });
});
