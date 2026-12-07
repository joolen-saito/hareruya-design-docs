/**
 * M03-41 カテゴリ登録・編集画面の「最新セット用バナー画像」「カテゴリアイコン画像」の欄（画像の選択と表示の部品 FilePond）。
 * - 上げる: 欄のファイル選択へファイルを渡し、仮の置き場への送信が済んで、追加の印の欄（隠し項目）に名前が入るまで待つ。
 * - 表示を読む: 登録済みの画像を読み込んだ欄の、ファイル名・読み込みの状態・画像のプレビューの数。
 */
import { expect, Locator, Page } from "@playwright/test";

export type 画像の欄 = "最新セット用バナー画像" | "カテゴリアイコン画像";
const 追加の印 = { 最新セット用バナー画像: "add_banner_image", カテゴリアイコン画像: "add_icon_image" } as const;

export type 欄の表示 = { ファイル名: string[]; 状態: string[]; プレビュー: number };

export class CategoryImageFields {
  constructor(readonly page: Page) {}

  /** 見出しが一致する行（見出しの列と入力の列） */
  欄(種類: 画像の欄): Locator {
    return this.page.locator("div.row").filter({ has: this.page.locator(":scope > .col-form-label > span", { hasText: new RegExp(`^\\s*${種類}\\s*$`) }) });
  }

  /** 画像を選び、仮の置き場への送信が済むまで待つ。追加の印の欄に入った名前を返す */
  async 上げる(種類: 画像の欄, f: { name: string; mimeType: string; buffer: Buffer }): Promise<string> {
    const zone = this.欄(種類);
    await expect(zone, `${種類}の欄`).toHaveCount(1, { timeout: 30_000 });
    const input = zone.locator("input.filepond--browser[type=file]");
    await expect(input, `${種類}のファイル選択欄`).toHaveCount(1, { timeout: 30_000 });
    await input.setInputFiles(f, { timeout: 30_000 });
    const add = zone.locator(`input[name$="[${追加の印[種類]}]"]`);
    await expect.poll(() => add.inputValue(), { timeout: 60_000, message: `${種類}の仮の置き場への送信が済むまで` }).not.toBe("");
    return add.inputValue();
  }

  /** 欄の表示（登録済みの画像の読み込みが済むのを待ってから読む。画像が無い欄は、読み込みの欄が出ないまま数秒待って空を返す） */
  async 表示を読む(種類: 画像の欄): Promise<欄の表示> {
    const zone = this.欄(種類);
    await expect(zone, `${種類}の欄`).toHaveCount(1, { timeout: 30_000 });
    const items = zone.locator(".filepond--item");
    await items.first().waitFor({ state: "attached", timeout: 10_000 }).catch(() => undefined);
    const 状態 = () => items.evaluateAll((es) => es.map((e) => e.getAttribute("data-filepond-item-state") ?? ""));
    if ((await items.count()) > 0) {
      await expect.poll(async () => (await 状態()).every((s) => !/^(init|loading|load|busy|processing|processing-queued)$/.test(s)),
        { timeout: 60_000, message: `${種類}の画像の読み込みが済むまで` }).toBe(true).catch(() => undefined);
      await zone.locator(".filepond--image-preview-wrapper canvas").first().waitFor({ state: "visible", timeout: 30_000 }).catch(() => undefined);
      await this.page.waitForTimeout(1_000); // 描かれたあとのフェードイン
    }
    return {
      ファイル名: (await zone.locator(".filepond--file-info-main").allTextContents()).map((s) => s.trim()),
      状態: await 状態(),
      プレビュー: await zone.locator(".filepond--image-preview-wrapper canvas").count(),
    };
  }
}
