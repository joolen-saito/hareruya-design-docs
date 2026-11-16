/** F06-16 大会デッキ登録編集のページのレイアウトに、ブロック「デッキ登録 インポート方法」を置く・外す部品（レイアウト管理の画面の操作）。共有のレイアウトなので、呼ぶ側が戻す手続きを登録する。 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { レイアウトの並び, レイアウトの並びを読む, レイアウトを並びにそろえる } from "./f01_02_layout";

export const ブロック名 = "デッキ登録 インポート方法";
export const ページ名 = "MYページ/大会デッキ登録編集";
/** 置き場の番号（メイン下部。大会デッキ登録編集の画面の下部の説明欄） */
export const メイン下部 = "7";

/** レイアウト管理(編集)の未使用ブロックから、名前のブロックのIDを読む（未使用に無ければ null） */
export async function 未使用のブロックID(page: Page, レイアウトID: string, 名前: string): Promise<string | null> {
  await page.goto(adminUrl(`/content/layout/${レイアウトID}/edit`), { waitUntil: "load", timeout: 120_000 });
  await expect(page.locator("#position_0"), "レイアウト管理(編集)の未使用ブロック").toBeAttached({ timeout: 60_000 });
  const ids = await page.locator('#position_0 > [id^="detail_box__layout_item--"]').evaluateAll((ns, n) => ns
    .filter((x) => (x.querySelector(".view_readme")?.textContent ?? "").trim() === n).map((x) => x.id.replace("detail_box__layout_item--", "")), 名前);
  return ids[0] ?? null;
}

/** ブロックをどの置き場からも外した並び */
export function ブロックを外した並び(元: レイアウトの並び): レイアウトの並び {
  const out = JSON.parse(JSON.stringify(元)) as レイアウトの並び;
  for (const k of Object.keys(out)) out[k] = out[k].filter((b) => b.名前 !== ブロック名);
  return out;
}

/** レイアウトにブロックを置く（メイン下部の最後）。置いたあとの並びを返す */
export async function ブロックを置く(page: Page, レイアウトID: string, what: string, issue: (m: string) => void): Promise<レイアウトの並び> {
  const いま = await レイアウトの並びを読む(page, レイアウトID);
  const id = await 未使用のブロックID(page, レイアウトID, ブロック名);
  if (!id) throw new Error(`${what}: 未使用ブロックに「${ブロック名}」が無い（すでに置かれているか、ブロックが無い）`);
  const 目標 = JSON.parse(JSON.stringify(いま)) as レイアウトの並び;
  (目標[メイン下部] ??= []).push({ id, 名前: ブロック名 });
  await レイアウトを並びにそろえる(page, レイアウトID, 目標, what, issue);
  return 目標;
}

/** レイアウトからブロックを外して保存する（未使用へ） */
export async function ブロックを外す(page: Page, レイアウトID: string, what: string, issue: (m: string) => void): Promise<void> {
  const いま = await レイアウトの並びを読む(page, レイアウトID);
  await レイアウトを並びにそろえる(page, レイアウトID, ブロックを外した並び(いま), what, issue);
}
