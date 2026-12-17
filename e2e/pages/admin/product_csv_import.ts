/**
 * 管理画面の商品管理＞商品CSV管理＞商品CSV登録（商品CSV登録）の操作。B16-09 のシード（画像の登録値だけを持つ商品）で使う。
 * 雛形ファイルを画面からダウンロードして見出しを読み、行に書いた列だけで1行ずつ値を入れた CSV を組み立て、CSVファイル選択で選び、
 * 「ファイルの有無に関わらず、ファイルパスをデータベースに追加する」のチェック欄を付けて「一括登録」→ モーダルの「一括登録」を押す。
 * 結果はモーダルの SUCCESS／WARNING／ERROR の行で読み、ERROR があれば落とす。
 */
import { expect, Page } from "@playwright/test";
import { csvLine, decodeCsvBytes, parseCsv } from "../../lib/csv";
import { adminUrl } from "../../lib/session";

export type 商品CSVの行 = Record<string, string>;

/** 雛形ファイルをダウンロードして、見出し（列の名前）を読む */
export async function 商品CSVの雛形の見出し(page: Page): Promise<string[]> {
  const res = await page.request.get(adminUrl("/product/csv_template/product"));
  expect(res.ok(), `商品CSVの雛形ファイルのダウンロード（応答 ${res.status()}）`).toBe(true);
  const headers = parseCsv(decodeCsvBytes(await res.body()))[0] ?? [];
  if (headers.length < 5) throw new Error(`商品CSVの雛形の見出しを読めない（${JSON.stringify(headers)}）。CSV出力の区切り文字がカンマでないか`);
  return headers;
}

/**
 * 商品CSV登録で、行を一括登録する。行のキーは雛形の見出しの名前（足りない列は空にする）。
 * @param ファイルパスを強制登録 「ファイルの有無に関わらず、ファイルパスをデータベースに追加する」のチェック欄を付ける
 * @returns モーダルの WARNING の行（呼ぶ側が報告に載せる）
 */
export async function 商品CSV登録で一括登録する(page: Page, a: { what: string; fileName: string; 行: 商品CSVの行[]; ファイルパスを強制登録: boolean }): Promise<string[]> {
  await page.goto(adminUrl("/product/product_csv_upload"));
  await page.waitForLoadState("load");
  const headers = await 商品CSVの雛形の見出し(page);
  for (const r of a.行) {
    const 余り = Object.keys(r).filter((k) => !headers.includes(k));
    if (余り.length) throw new Error(`${a.what}: 商品CSVの雛形に無い列がある（${余り.join("、")}。雛形の列: ${headers.join("、")}）`);
  }
  // 列は、行に書いた列だけ（雛形の並び順）。シード表が「列は…とし」と列を決めているため、雛形のほかの列（空の値）は付けない
  const 列 = headers.filter((h) => a.行.some((r) => h in r));
  const text = [csvLine(列), ...a.行.map((r) => csvLine(列.map((h) => r[h] ?? "")))].join("\n") + "\n";

  // CSVファイル選択（押すと、選択したときの処理が付く）
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#file-select").click()]);
  await chooser.setFiles({ name: a.fileName, mimeType: "text/csv", buffer: Buffer.from(text, "utf-8") });
  await expect(page.locator("#upload-button"), `${a.what}: 一括登録ボタン（ファイル選択のあと）`).toBeEnabled();
  const box = page.locator("#admin_csv_import_force_file_to_db");
  if (a.ファイルパスを強制登録) await box.check();
  else await box.uncheck();

  await page.locator("#upload-button").click();
  const modal = page.locator("#importCsvModal");
  await expect(modal, `${a.what}: 一括登録の確認のモーダル`).toBeVisible();
  await modal.locator("#importCsv").click();
  // 分割 → 1ファイルずつ登録 → 完了で「閉じる」ボタンが出る（失敗のときも出る）
  await expect(modal.locator("#importCsvDone"), `${a.what}: 一括登録の終わり`).toBeVisible({ timeout: 300_000 });

  const 行 = await modal.locator("#bulkMessages li").evaluateAll((lis) => lis.map((li) => ({
    種類: (li.querySelector(".badge")?.textContent ?? "").trim(),
    文: (li.querySelector("span:not(.badge)")?.textContent ?? "").trim(),
  })));
  const 本文 = ((await modal.locator(".modal-body p").first().innerText()) ?? "").trim();
  const errors = 行.filter((x) => x.種類 === "ERROR").map((x) => x.文);
  if (errors.length) throw new Error(`${a.what}: 商品CSV登録がエラーになった: ${errors.join(" / ")}（モーダルの文: ${本文}）`);
  if (!行.some((x) => x.種類 === "SUCCESS")) throw new Error(`${a.what}: 商品CSV登録の成功の行が出ない（モーダルの文: ${本文}。行: ${JSON.stringify(行)}）`);
  return 行.filter((x) => x.種類 === "WARNING").map((x) => x.文);
}
