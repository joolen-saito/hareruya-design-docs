/**
 * M03-31 090〜094 のシードが使う、商品登録編集画面の操作（2026-12-04）。
 * 「カード指定 >」でカード詳細を選び、商品名(日/英)を入れ直し、商品カテゴリをサプライ・グッズから単体カードへ替え、
 * 買取減額率（指定があれば）を選んで「商品を登録」する。流れは pages/admin/m07_09_card.ts の 商品をカードにする と同じで、
 * 違うのは、略称タグに触らないことと、買取減額率を選べることだけ（既存の部品は変えない）。
 * 割引率は必須の欄なので、未選択なら選択肢の先頭を選んで onIssue に渡す（シード表は「割引率は設定なし」。取込の買取価格の計算は割引率を使わない）。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

type Issue = (m: string) => void;
const OPEN = 30_000;

export async function 商品をカード商品にする(page: Page, 商品ID: string, v: {
  カード名: string; カード詳細ID: string; 商品名日: string; 商品名英: string;
  /** 買取減額率の選択肢の表示に含まれる文（例「【NM】1.00【SP】0.90【MP】0.85【HP】0.80」）。省略すると未選択のまま */
  買取減額率?: string;
}, what: string, onIssue: Issue): Promise<{ 割引率: string; 買取減額率: string }> {
  await page.goto(adminUrl(`/product/product/${商品ID}/edit`), { timeout: 60_000 });
  await page.waitForLoadState("load");
  const form = page.locator("form#form1");
  await expect(form, `${what}: 商品ID ${商品ID} の商品登録編集画面`).toBeVisible({ timeout: OPEN });
  // カード指定
  const open = page.locator('button[data-bs-target="#searchCardDetailModal"]');
  await expect(open, `${what}: 「カード指定 >」を押せる（カード未指定の商品）`).toBeEnabled({ timeout: OPEN });
  await open.click({ timeout: OPEN });
  const modal = page.locator("#searchCardDetailModal");
  await expect(modal, `${what}: カード検索`).toBeVisible({ timeout: OPEN });
  await modal.locator("#admin_search_card_detail_card_name").fill(v.カード名, { timeout: OPEN });
  await modal.locator("#searchCardDetailModalButton").click({ timeout: OPEN });
  const decide = modal.locator(`#searchCardDetailModalList .set-carddetail[data-card-detail="${v.カード詳細ID}"]`);
  await expect(decide, `${what}: カード検索の結果に、カード詳細ID ${v.カード詳細ID}（${v.カード名}）の「決定」`).toHaveCount(1, { timeout: 60_000 });
  await decide.click({ timeout: OPEN });
  await expect(modal, `${what}: カードを決定するとカード検索が閉じる`).toBeHidden({ timeout: OPEN });
  // 商品名（カード指定で自動で入った値は書き換える）
  for (const [name, 値, label] of [["admin_product[name]", v.商品名日, "商品名(日)"], ["admin_product[name_en]", v.商品名英, "商品名(英)"]] as const) {
    const f = form.locator(`input[name="${name}"]`);
    const now = await f.inputValue();
    if (now !== 値) { await f.fill(値, { timeout: OPEN }); onIssue(`${what}: カードを選ぶと${label}が「${now}」になったので、シード表の「${値}」に入れ直した`); }
  }
  // 商品カテゴリ: サプライ・グッズ（とその下）の選択を外し、単体カードを選ぶ（開発環境の名前は「シングルカード」）
  const boxes = form.locator('input[name="admin_product[Category][]"]');
  const cats = await boxes.evaluateAll((els) => els.map((e) => ({ id: (e as HTMLInputElement).id, checked: (e as HTMLInputElement).checked, label: ((e as HTMLInputElement).labels?.[0]?.textContent ?? "").trim() })));
  for (const c of cats.filter((x) => x.checked)) await form.locator(`#${c.id}`).uncheck({ timeout: OPEN });
  const single = cats.filter((x) => x.label === "単体カード").length ? cats.filter((x) => x.label === "単体カード") : cats.filter((x) => x.label.replace(/\s+/g, "") === "シングルカード");
  if (single.length === 0) throw new Error(`${what}: 商品カテゴリに「単体カード」が無い（${cats.map((x) => x.label).slice(0, 20).join("、")}…）`);
  await form.locator(`#${single[0].id}`).check({ timeout: OPEN });
  if (single[0].label !== "単体カード") onIssue(`${what}: 商品カテゴリの「単体カード」は、開発環境の最上位カテゴリ「${single[0].label}」で読み替えた`);
  // 割引率（必須。未選択なら先頭）
  const discount = form.locator('select[name="admin_product[Discount]"]');
  let 割引率 = "";
  if ((await discount.count()) > 0) {
    if (!(await discount.inputValue())) {
      const opts = await discount.locator("option").evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? "").trim() })).filter((o) => o.v));
      if (opts.length === 0) throw new Error(`${what}: 割引率の選択肢が無い`);
      await discount.selectOption(opts[0].v);
      onIssue(`${what}: 割引率は必須の欄で、未選択では「商品を登録」できないので、選択肢の先頭「${opts[0].t}」を選んだ（シード表は「割引率は設定なし」。セール用価格変更CSVの取込は、買取価格の計算に割引率を使わない）`);
    }
    割引率 = await discount.inputValue();
  }
  // 買取減額率
  const buy = form.locator('select[name="admin_product[BuyDiscount]"]');
  await expect(buy, `${what}: 買取減額率の欄`).toHaveCount(1);
  if (v.買取減額率) {
    const want = v.買取減額率;
    const opts = await buy.locator("option").evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? "").replace(/\s+/g, "") })).filter((o) => o.v));
    const hit = opts.filter((o) => o.t.includes(want));
    if (hit.length !== 1) throw new Error(`${what}: 買取減額率に「${want}」の選択肢が ${hit.length} 件（1件のはず）: ${opts.map((o) => o.t).join("・")}`);
    await buy.selectOption(hit[0].v);
  } else if (await buy.inputValue()) {
    throw new Error(`${what}: 買取減額率が選ばれている（シード表は「設定なし」）`);
  }
  const 買取減額率 = await buy.inputValue();
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }).catch(() => null),
    (async () => {
      const submit = form.locator('button[type="submit"]').filter({ hasText: /^\s*商品を登録\s*$/ });
      try { await submit.click({ timeout: OPEN, noWaitAfter: true }); } catch { await submit.evaluate((b) => (b as HTMLButtonElement).click()); }
    })(),
  ]);
  for (const w of await expectSaved(page, `${what}: カード指定・商品カテゴリ・買取減額率の登録`)) onIssue(`${what}: 警告「${w}」`);
  return { 割引率, 買取減額率 };
}
