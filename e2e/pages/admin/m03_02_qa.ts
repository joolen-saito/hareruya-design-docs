/**
 * M03-02 の連携試験（QA群）で使う商品登録編集の画面操作。
 * - 割引率を表示名で選んで「商品を登録」する（商品編集で選んで登録する は必須の割引率を先頭で埋めるので、そのあとに選び直す）
 * - 商品公開ステータスを「非公開」にして「商品を登録」を押し、保存できたか・出た文を読む（保存できなくても投げない。結果を事実として返す）
 */
import { expect, Page } from "@playwright/test";
import { withoutEnvBanners } from "./common";
import { ProductEditForm } from "./m03_02_product";

export async function 割引率を選んで登録する(page: Page, 商品ID: string, 割引率の表示名: string, what: string, issue: (m: string) => void): Promise<void> {
  const edit = new ProductEditForm(page);
  await edit.open(商品ID);
  // 選択肢の表示は「名前 率の一覧」の形なので、名前で始まる選択肢の値で選ぶ
  const 選択肢 = await edit.割引率.locator("option").evaluateAll((ns) => ns.map((n) => ({ value: (n as HTMLOptionElement).value, text: (n.textContent ?? "").trim() })));
  const 当たり = 選択肢.filter((o) => o.value !== "" && o.text.startsWith(割引率の表示名));
  if (当たり.length !== 1) throw new Error(`${what}: 割引率の選択肢に「${割引率の表示名}」で始まるものが ${当たり.length} 件（全 ${選択肢.length} 件。先頭の例: ${選択肢.slice(0, 3).map((o) => o.text).join(" / ")}）`);
  await edit.割引率.selectOption(当たり[0].value);
  if (!(await edit.販売制限の選択())) {
    await edit.販売制限を選ぶ("制限なし");
    issue(`${what}: 販売制限が未選択で保存できないので「制限なし」を選んだ（正本の作り方の外）`);
  }
  for (const w of await edit.登録(`${what}: 割引率「${割引率の表示名}」を選んで「商品を登録」`)) issue(`${what}: 保存のときの警告: ${w}`);
  await expect(edit.割引率.locator("option:checked"), `${what}: 登録後の割引率`).toContainText(割引率の表示名);
}

export type 登録の結果 = { 保存できた: boolean; 成功の文: string[]; エラーの文: string[]; 警告の文: string[]; 登録後の公開ステータス: string };

const texts = async (l: ReturnType<Page["locator"]>) => (await l.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);

/** 商品編集画面で商品公開ステータスに「非公開」を選び、支店の商品公開ステータスは触らず、「商品を登録」を押した結果を読む */
export async function 非公開にして登録を試みる(page: Page, 商品ID: string): Promise<登録の結果> {
  const edit = new ProductEditForm(page);
  await edit.open(商品ID);
  await edit.商品公開ステータスを選ぶ("非公開");
  await expect(edit.商品を登録, "「商品を登録」ボタン").toBeVisible();
  await Promise.all([page.waitForEvent("load"), edit.商品を登録.click()]);
  const ok = page.locator(".alert-success");
  const ng = page.locator(".alert-danger, .invalid-feedback, .form-error-message");
  await expect(ok.or(ng).first(), "保存の結果（成功の文かエラーの文）").toBeVisible({ timeout: 60_000 });
  const 成功の文 = await texts(ok);
  const エラーの文 = withoutEnvBanners(await texts(ng));
  const 警告の文 = await texts(page.locator(".alert-warning"));
  const 登録後 = await page.locator('[name="admin_product[Status]"]').first().evaluate((e) => {
    const s = e as HTMLSelectElement;
    return s.tagName.toLowerCase() === "select" ? (s.selectedOptions[0]?.textContent ?? "").trim() : "";
  }).catch(() => "");
  return { 保存できた: 成功の文.length > 0, 成功の文, エラーの文, 警告の文, 登録後の公開ステータス: 登録後 };
}

