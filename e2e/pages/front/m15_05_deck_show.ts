/** 店頭のデッキリスト詳細（M15-05 の連携試験が見る）。セレクタはここだけに置く。 */
import { Page } from "@playwright/test";
import { BASE_URL } from "../../config/env";

/**
 * デッキIDを指定して、日本語表示のデッキリスト詳細を開く。応答のHTTPステータスを返す。
 * 店頭の画面のアドレスは表示言語（/ja/）から始まる。言語の無いアドレスは、デッキの有無に関わらずページが見つからない扱いになる。
 */
export async function デッキリスト詳細を開く(page: Page, デッキID: string): Promise<number> {
  const res = await page.goto(`${BASE_URL}/ja/deck/${デッキID}/show/`);
  await page.waitForLoadState("load");
  return res?.status() ?? 0;
}

/** 情報欄の見出し→内容（例: 「デッキ名」→「…」）。情報欄が無ければ空 */
export async function 情報欄(page: Page): Promise<Record<string, string>> {
  return page.locator(".deckSearch-deckList__information__flex__list").evaluateAll((uls) => {
    const out: Record<string, string> = {};
    for (const ul of uls) {
      const h = (ul.querySelector(".deckSearch-deckList__information__list__header")?.textContent ?? "").trim();
      const b = ((ul.querySelector(".deckSearch-deckList__information__list__body") as HTMLElement | null)?.innerText ?? "").replace(/\s+/g, " ").trim();
      if (h) out[h] = b;
    }
    return out;
  });
}
