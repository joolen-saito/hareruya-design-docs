/**
 * M05-03 受注一覧カスタムCSV出力の画面部品。
 * - 受注情報検索の一覧の「受注一覧カスタムCSVダウンロード」: 定義の名前を選んでCSVを受け取る・定義のダウンロード先のアドレスを読む。
 * - カスタムCSV出力設定（受注CSV。CSVの種別は3）: 名前を決め、「CSV出力しない項目」から項目を移して並べ、登録する。登録後のアドレスの末尾の番号が定義ID。
 * 受注一覧の検索（注文番号で検索する）は、M05-05 の OrderCsvPage を使う。
 */
import { expect, Page, Response } from "@playwright/test";
import { decodeCsvBytes, parseCsv } from "../../lib/csv";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

export type 受け取ったCSV = { ファイル名: string; 行: string[][]; 生のバイト: Buffer; 開始: Date; 完了: Date };

const エスケープ = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class OrderListCustomCsv {
  constructor(private readonly page: Page) { page.setDefaultTimeout(60_000); }

  private 定義の項目(定義名: string) {
    return this.page.locator("#customOrderCsvDownloadDropDown + .dropdown-menu a.dropdown-item").filter({ hasText: new RegExp(`^\\s*${エスケープ(定義名)}\\s*$`) });
  }

  /** ダウンロードを待つ。出力の要求が異常な応答（500など）を返したときは、その応答の状態を知らせて止まる */
  private async receive(open: () => Promise<void>, 待つ = 120_000): Promise<受け取ったCSV> {
    const 開始 = new Date();
    let bad: string | null = null;
    const onResp = (r: Response) => {
      if (/\/custom_csv\/export\//.test(r.url()) && r.status() >= 400) bad = `${r.status()} ${new URL(r.url()).pathname}`;
    };
    this.page.on("response", onResp);
    try {
      const dlP = this.page.waitForEvent("download", { timeout: 待つ }).then((d) => d, () => null);
      await open();
      const dl = await dlP;
      if (!dl) throw new Error(bad ? `CSVの出力の要求が異常な応答を返した（${bad}）` : "CSVのダウンロードが始まらない");
      const path = await dl.path();
      const 完了 = new Date();
      const fs = await import("node:fs");
      const 生のバイト = fs.readFileSync(path);
      return { ファイル名: dl.suggestedFilename(), 行: parseCsv(decodeCsvBytes(生のバイト)), 生のバイト, 開始, 完了 };
    } finally {
      this.page.off("response", onResp);
    }
  }

  /** 「受注一覧カスタムCSVダウンロード」のボタンが画面に出ているか（一覧に検索結果があるときだけ出る） */
  async ボタンが出ているか(): Promise<boolean> {
    return this.page.locator("#customOrderCsvDownloadDropDown").isVisible();
  }

  /** 「受注一覧カスタムCSVダウンロード」で定義の名前を選ぶ */
  async ダウンロードする(定義名: string, 待つ?: number): Promise<受け取ったCSV> {
    return this.receive(async () => {
      if (!(await this.ボタンが出ているか())) throw new Error("受注一覧に「受注一覧カスタムCSVダウンロード」のボタンが表示されていない（ボタンは検索結果がある一覧にだけ出る）");
      await this.page.locator("#customOrderCsvDownloadDropDown").click();
      const item = this.定義の項目(定義名);
      await expect(item, `受注一覧カスタムCSVの一覧に定義「${定義名}」が1つ`).toHaveCount(1);
      await item.click();
    }, 待つ);
  }

  /** 受注一覧カスタムCSVの一覧にある定義のダウンロード先のアドレス（開発者ツールで読む値） */
  async 定義のダウンロードURL(定義名: string): Promise<string> {
    await this.page.locator("#customOrderCsvDownloadDropDown").click();
    const item = this.定義の項目(定義名);
    await expect(item, `受注一覧カスタムCSVの一覧に定義「${定義名}」が1つ`).toHaveCount(1);
    const href = (await item.getAttribute("href")) ?? "";
    await this.page.keyboard.press("Escape").catch(() => undefined);
    return href;
  }

  /** ダウンロード先のアドレスをそのまま開いてCSVを受け取る（ボタンを押さずにアドレスを開く） */
  async URLを開いてダウンロードする(url: string, 待つ?: number): Promise<受け取ったCSV> {
    return this.receive(async () => {
      await this.page.goto(new URL(url, this.page.url()).toString()).catch(() => undefined); // ダウンロードが始まる画面は、遷移が中断される
    }, 待つ);
  }

  /** ダウンロード先のアドレスの定義IDだけを置き換えて開く。ダウンロードされたか、応答の状態を返す */
  async 定義IDを置き換えて開く(元のURL: string, 新しい定義ID: string): Promise<{ ダウンロードされた: boolean; 応答: number | null; ファイル名: string | null; アドレス: string }> {
    const url = new URL(元のURL, this.page.url());
    url.pathname = url.pathname.replace(/\/custom_csv\/export\/\d+/, `/custom_csv/export/${新しい定義ID}`);
    const dl = this.page.waitForEvent("download", { timeout: 15_000 }).then((d) => d, () => null);
    const nav = this.page.goto(url.toString()).then((r) => r, (e: Error) => e);
    const [d, r] = await Promise.all([dl, nav]);
    if (d) return { ダウンロードされた: true, 応答: null, ファイル名: d.suggestedFilename(), アドレス: url.pathname };
    return { ダウンロードされた: false, 応答: r && !(r instanceof Error) ? r.status() : null, ファイル名: null, アドレス: url.pathname };
  }
}

const labelsOf = (page: Page, id: string) => page.locator(`#${id} option`).evaluateAll((os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, label: (o.textContent ?? "").trim() })));

/**
 * カスタムCSV出力設定で「受注CSV」の定義を新規作成する。出力する項目は、渡した順に「CSV出力しない項目」から1つずつ移す（移した順に並ぶ）。
 * 登録後に開いた画面のアドレスの末尾の番号（定義ID）を返す。項目名が画面に無いときは止める。
 */
export async function createCustomOrderCsv(page: Page, 定義名: string, 項目: string[], what: string): Promise<string> {
  page.setDefaultTimeout(60_000);
  const res = await page.goto(adminUrl("/setting/shop/custom_csv/3"));
  await page.waitForLoadState("load");
  expect(res?.status() ?? 0, `${what}: カスタムCSV出力設定（受注CSV）の応答`).toBeLessThan(400);
  await expect(page.locator("#csv-form"), `${what}: カスタムCSV出力設定画面`).toBeVisible();
  await page.locator('[name="admin_custom_csv[name]"]').fill(定義名);
  const notOut = await labelsOf(page, "csv-not-output");
  const used = new Set<string>();
  const values: string[] = [];
  for (const label of 項目) {
    const hit = notOut.find((o) => o.label === label && !used.has(o.value));
    if (!hit) throw new Error(`${what}: カスタムCSV出力設定の「CSV出力しない項目」に「${label}」が無い（ある項目: ${notOut.map((o) => o.label).join("、")}）`);
    used.add(hit.value);
    values.push(hit.value);
  }
  for (const v of values) {
    await page.locator("#csv-not-output").selectOption(v);
    await page.locator("#add").click();
  }
  const out = (await labelsOf(page, "csv-output")).map((o) => o.label);
  if (JSON.stringify(out) !== JSON.stringify(項目)) throw new Error(`${what}: 「CSV出力する項目」の並びが指定と違う（画面: ${out.join("、")}）`);
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), page.locator('#csv-form button[type="submit"]').click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  await expectSaved(page, `${what}: カスタムCSV出力設定の登録`);
  const m = /\/custom_csv\/3\/(\d+)\/?$/.exec(new URL(page.url()).pathname);
  if (!m) throw new Error(`${what}: 登録後のアドレスの末尾に定義IDが無い（${page.url()}）`);
  return m[1];
}
