/** M15-03 デッキ一括削除（ページ送りの戻り先）。正本: cases/M15-03_test_cases.tsv */
import { caseTest, expect, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { デッキ一覧 } from "../../pages/admin/m15_deck";
import { M1503QM_ADMIN, 選手名CB, 語CB } from "../../seeds/m15-03";

type 型 = "004" | "006" | "008";

/** 手順は3ケース共通（検索→2ページ目→選手11〜13を選ぶ→一括削除）。期待結果だけ違う */
async function 手順(ctx: CaseCtx, id: 型): Promise<デッキ一覧> {
  const { page, step } = ctx;
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(90_000);
  const l = new デッキ一覧(page);
  const 対象 = ["11", "12", "13"].map((nn) => 選手名CB(id, nn));
  await step(1, async () => { await loginAdmin(page, M1503QM_ADMIN); });
  await step(2, async () => {
    await l.開く();
    await l.日付クリア.click();
    await l.f("player_name").fill(`${語CB(id)}-選手`);
    await l.検索する();
    // 件数・並べかえ項目・ソート順は、選ぶと検索条件を保ったまま一覧が読み直される
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), l.件数選択.selectOption({ label: "10件" })]); await l.結果を待つ();
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), l.並べ替え項目.selectOption({ label: "プレイヤー名" })]); await l.結果を待つ();
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), l.並び順.selectOption({ label: "昇順" })]); await l.結果を待つ();
  });
  await step(3, async () => {
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.locator(".pagination a.page-link", { hasText: "2" }).first().click({ noWaitAfter: true })]);
    await l.結果を待つ();
    await expect(page.locator(".pagination .page-item.active"), "現在のページ（2ページ目）").toContainText("2");
  });
  await step(4, async () => {
    for (const n of 対象) await page.locator("tr", { hasText: n }).locator("input.searched_deck_id").check();
  });
  await step(5, async () => {
    page.once("dialog", (d) => { void d.accept(); });
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), l.一括削除.click({ noWaitAfter: true })]);
    await l.結果を待つ();
  });
  return l;
}

caseTest("IT-M15-03-004", async (ctx) => {
  const { page, expected } = ctx;
  const l = await 手順(ctx, "004");
  const 対象 = ["11", "12", "13"].map((nn) => 選手名CB("004", nn));
  await expected(async () => {
    const 文言 = (await page.locator(".alert").allInnerTexts()).join(" ").replace(/\s+/g, " ");
    expect.soft(文言, "管理画面上部のメッセージ").toContain("削除しました");
    expect.soft(await page.locator(".pagination .page-item.active").first().innerText().catch(() => ""), "表示されているページ（2ページ目）").toContain("2");
    expect.soft(await l.件数(), "該当件数").toBe(11);
    const 表 = (await page.locator(".deck-result-table tbody").innerText().catch(() => "")).replace(/\s+/g, " ");
    expect.soft(表.includes(選手名CB("004", "14")), "プレイヤー「選手14」の行が表示される").toBe(true);
    for (const n of 対象) expect.soft(表.includes(n), `プレイヤー「${n.split("-").pop()}」の行が含まれない`).toBe(false);
    expect.soft(await page.locator(".deck-result-table tbody tr").count(), "そのページに表示された行数").toBe(1);
  });
});

/** 006（先頭が記事に使用中）・008（2番目が使用中）: 一括削除は止まり、メッセージが出る */
function 記事使用中(id: "006" | "008") {
  return async (ctx: CaseCtx) => {
    const { page, expected } = ctx;
    const l = await 手順(ctx, id);
    const 対象 = ["11", "12", "13"].map((nn) => 選手名CB(id, nn));
    await expected(async () => {
      const 文言 = (await page.locator(".alert").allInnerTexts()).join(" ").replace(/\s+/g, " ");
      expect.soft(文言, "管理画面上部のメッセージ（記事に紐付いているため削除できない）").toContain("記事に紐付いているデッキがあるため削除できません。");
      expect.soft(文言.includes("削除しました"), "「削除しました」は表示されない").toBe(false);
      expect.soft(await page.locator(".pagination .page-item.active").first().innerText().catch(() => ""), "表示されているページ（2ページ目）").toContain("2");
      const 表 = (await page.locator(".deck-result-table tbody").innerText().catch(() => "")).replace(/\s+/g, " ");
      if (id === "006") {
        expect.soft(await l.件数(), "該当件数").toBe(14);
        for (const nn of ["11", "12", "13", "14"]) expect.soft(表.includes(選手名CB(id, nn)), `プレイヤー「選手${nn}」の行が表示される`).toBe(true);
        for (const n of 対象) expect.soft(表.includes(n), `削除対象に選んだ「${n.split("-").pop()}」が残っている`).toBe(true);
        expect.soft(await page.locator(".deck-result-table tbody tr").count(), "そのページに表示された行数").toBe(4);
      } else {
        expect.soft(await l.件数(), "該当件数").toBe(13);
        for (const nn of ["12", "13", "14"]) expect.soft(表.includes(選手名CB(id, nn)), `プレイヤー「選手${nn}」の行が表示される`).toBe(true);
        expect.soft(表.includes(選手名CB(id, "11")), "プレイヤー「選手11」の行は含まれない").toBe(false);
        expect.soft(await page.locator(".deck-result-table tbody tr").count(), "そのページに表示された行数").toBe(3);
      }
    });
  };
}
caseTest("IT-M15-03-006", 記事使用中("006"));
caseTest("IT-M15-03-008", 記事使用中("008"));
