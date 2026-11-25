/**
 * F06-16 の事前準備「現行カード情報の Island・Negate は Standard の使用可能フォーマット」を満たすための、共有のカードの書き換え。
 * 開発環境の既存カード（Island・Negate）に、フォーマット別リーガリティの行を足す（または使用可にする）。共有のカードなので、
 * 書き換える前の値を控え（lib/shared_restore.ts の registerRestore）、ケースの終わりに必ず元へ戻す。流すのは一人の回だけ（config/solo_cases.tsv）。
 */
import { Browser, Page } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { カードID } from "../../db/f06_16";
import { registerRestore } from "../../lib/shared_restore";
import { withAdminSession } from "../../lib/session";
import { expectSaved } from "./common";
import { CardEditPage } from "./m14_04_card_edit";

type 行 = { フォーマット: string; リーガリティ: string };

async function 行を読む(page: Page, カード: string): Promise<行[]> {
  const e = new CardEditPage(page);
  const n = await e.リーガリティ行.count();
  const out: 行[] = [];
  for (let i = 0; i < n; i++) out.push(await e.リーガリティ行の値(e.リーガリティ行.nth(i)));
  void カード;
  return out;
}

/** カードのフォーマットのリーガリティを、値（無ければ行ごと無し）にして保存する。変える前の値（無ければ null）を返す */
async function リーガリティを変える(browser: Browser, カード名: string, フォーマット: string, 値: string | null): Promise<string | null> {
  const id = カードID(カード名);
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    page.setDefaultNavigationTimeout(180_000);
    const e = new CardEditPage(page);
    await e.open(id);
    const rows = await 行を読む(page, カード名);
    const at = rows.findIndex((r) => r.フォーマット === フォーマット);
    const 前 = at >= 0 ? rows[at].リーガリティ : null;
    if (前 === 値) return 前;
    if (値 === null) {
      await e.リーガリティ行.nth(at).locator("button.delete-item").click();
    } else if (at >= 0) {
      await e.リーガリティを選ぶ(e.リーガリティ行.nth(at), フォーマット, 値);
    } else {
      await e.リーガリティを選ぶ(await e.リーガリティを追加する(), フォーマット, 値);
    }
    const r = await e.登録を押す();
    if (!r.sent) throw new Error(`カード「${カード名}」の${フォーマット}のリーガリティを保存できなかった（${r.url}）`);
    await expectSaved(page, `カード「${カード名}」の${フォーマット}のリーガリティの変更`);
    return 前;
  });
}

/**
 * 正本の事前準備「Island・Negate は Standard の使用可能フォーマット」を満たす。
 * 開発環境のカード（Island・Negate）が Standard で使用可でなければ、使用可にして、ケースの終わりに元の値へ戻す。
 */
export async function カードをStandardで使用可にする(browser: Browser, カード名: string[], 注記: (m: string) => void): Promise<void> {
  for (const 名 of カード名) {
    const id = カードID(名);
    const 現在 = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      const e = new CardEditPage(page);
      await e.open(id);
      return (await 行を読む(page, 名)).find((r) => r.フォーマット === "Standard")?.リーガリティ ?? null;
    });
    if (現在 === "使用可") continue;
    registerRestore(`カード「${名}」（ID ${id}）の Standard のリーガリティ`, { 変える前: 現在 ?? "（行なし）" },
      async () => { await リーガリティを変える(browser, 名, "Standard", 現在); },
      async () => withAdminSession(browser, SETUP_ADMIN, async (page) => {
        const e = new CardEditPage(page);
        await e.open(id);
        return ((await 行を読む(page, 名)).find((r) => r.フォーマット === "Standard")?.リーガリティ ?? null) === 現在;
      }));
    await リーガリティを変える(browser, 名, "Standard", "使用可");
    注記(`正本の事前準備（${名}は Standard の使用可能フォーマット）のため、開発環境のカード「${名}」の Standard のリーガリティを「${現在 ?? "登録なし"}」から「使用可」にして流し、終わりに元の値へ戻した`);
  }
}
