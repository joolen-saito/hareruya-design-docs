/**
 * M08-01 021 の「表示件数12000を選択可能に設定する」（S-M08-01-DISPLAY の一部）。マスタデータ管理画面で表示件数のマスタ（共有）を操作する。
 * 12000 が無いときだけ空の行へ足し、ケースの終わりに足した行を空に戻す（lib/shared_restore の registerRestore から呼ぶ）。既存の行には触れない。
 * 画面の作りは M03-01 の部品（pages/admin/m03_01_page_count.ts）と同じ画面。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

async function 表示件数のマスタを開く(page: Page): Promise<void> {
  await page.goto(adminUrl("/setting/system/masterdata"), { timeout: 60_000 });
  const master = page.locator("#admin_system_masterdata_masterdata");
  await expect(master.locator("option", { hasText: "mtb_page_max" }), "マスタデータ管理に表示件数のマスタがある").toHaveCount(1, { timeout: 30_000 });
  await master.selectOption({ label: "mtb_page_max" });
  await page.locator("form#form1 button[type=submit]").click();
  await expect(page.locator("form#form2"), "表示件数のマスタの行の表").toBeVisible({ timeout: 30_000 });
}

async function 行(page: Page): Promise<{ id: string; name: string; tr: import("@playwright/test").Locator }[]> {
  const out = [];
  for (const tr of await page.locator("form#form2 tbody tr").all()) {
    out.push({ tr, id: (await tr.locator('input[name$="[id]"]').inputValue()).trim(), name: (await tr.locator('input[name$="[name]"]').inputValue()).trim() });
  }
  return out;
}

/** 表示件数 値 の行を空の行へ足す（ID・名称とも 値）。足したら true、もとからあれば false */
export async function 表示件数を足す(page: Page, 値: string, issue: (m: string) => void): Promise<boolean> {
  await 表示件数のマスタを開く(page);
  const rows = await 行(page);
  if (rows.some((r) => r.name === 値)) return false;
  if (rows.some((r) => r.id === 値)) throw new Error(`表示件数のマスタで ID ${値} がほかの名称に使われている（書き換えない）`);
  const blank = rows.find((r) => r.id === "" && r.name === "");
  if (!blank) throw new Error(`表示件数 ${値} を足す空の行が無い`);
  await blank.tr.locator('input[name$="[id]"]').fill(値);
  await blank.tr.locator('input[name$="[name]"]').fill(値);
  await page.locator("form#form2 button[type=submit]").click();
  for (const w of await expectSaved(page, `表示件数 ${値} の登録`)) issue(w);
  return true;
}

/** 表示件数 値 の行を空にする（足した行を戻す） */
export async function 表示件数を消す(page: Page, 値: string): Promise<void> {
  await 表示件数のマスタを開く(page);
  const hit = (await 行(page)).filter((r) => r.name === 値 && r.id === 値);
  if (hit.length === 0) return;
  for (const r of hit) {
    await r.tr.locator('input[name$="[id]"]').fill("");
    await r.tr.locator('input[name$="[name]"]').fill("");
  }
  await page.locator("form#form2 button[type=submit]").click();
  await expectSaved(page, `表示件数 ${値} の削除`);
}
