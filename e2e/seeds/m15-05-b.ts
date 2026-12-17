/**
 * M15-05 デッキ編集（続き）のシードの作り方（画面操作）。正本: cases/M15-05_seed_data.tsv
 *
 * - 共有マスタ（フォーマット5件・デッキタグ2件・カード4件・アーキタイプ3件）は段階ごとに分けた共有シード。名前の末尾に実行の印を付けて作る。
 * - フォーマット名(英)は半角英数字だけの欄のため、英字の別名を入れる。カード・アーキタイプの代表カード画像は画面から登録できないため、
 *   画像つきの既存カード（Lightning Bolt・Saheeli Rai）を代表カードに選ぶ（カードAの代わり・カードBの代わり）。
 * - 開催店舗「デッキ試験店舗」は作らず、イベント登録画面の選択肢（大阪店があればそれ、無ければ先頭）を使う（M15-01 と同じ）。
 * - 決め打ちのデッキ名・イベント名は「M1505-NNN」に実行の印を付けた語を前半に置く（rc）。
 */
import { Browser, Page, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, adminUrl, withAdminSession } from "../lib/session";
import { rc, rcFixed } from "../lib/run_marker";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { registerSchedule } from "../pages/admin/schedule";
import { イベントと日程を用意する, デッキを登録する, デッキ登録内容, デッキ一覧 } from "../pages/admin/m15_deck";
import {
  名, カード4件を登録する, フォーマット一覧, フォーマットを登録する, アーキタイプを登録する05, デッキタグ2件を登録する, 代表カードの代役,
} from "../pages/admin/m15_05_master";
import { M1505_ADMIN } from "./m15-05";

export { 名, 代表カードの代役 };
/**
 * 最終更新者を確かめる管理者（064・065。098 は seeds/m15-05-d.ts）。決まった名前で1度だけ作って使い回す（実行のたびに管理者を作らない）。
 * 名前＝ログインID（デッキ一覧の「最終更新者」は名前で選ぶ）。前の実行でこの管理者が最終更新者になったデッキは、シードで
 * 試験管理者（m1505_admin）が開いて「更新」を押し、最終更新者を付け替えてから使う（消さない）。
 */
export const M1505_U064: Account = { loginId: rcFixed("m1505_u064").toLowerCase(), password: M1505_ADMIN.password };
export const M1505_U065: Account = { loginId: rcFixed("m1505_u065").toLowerCase(), password: M1505_ADMIN.password };

/**
 * 最終更新者がこの管理者のデッキ（前の実行の残り）を、試験管理者が開いて「更新」を押し、最終更新者を試験管理者へ付け替える。
 * 正本の「最終更新者がこの人のデッキは（ケースで作る・更新する）1件だけ」を、決まった名前の管理者で流し直しても成り立たせる。
 */
export async function 最終更新者を付け替える(browser: Browser, 対象: Account, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, M1505_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000);
    const l = new デッキ一覧(page);
    let 入力エラー = false;
    const 探す = async (): Promise<string[]> => {
      await l.開く();
      const 有る = await l.f("member").locator("option").filter({ hasText: 対象.loginId }).count();
      if (!有る) return [];
      await l.f("member").selectOption({ label: 対象.loginId });
      await l.日付クリア.click();
      if (await 最終更新者で検索すると入力エラーになる(l)) { 入力エラー = true; return []; }
      await l.結果を待つ();
      return l.表示されたID();
    };
    const 付け替えた: string[] = [];
    for (let 回 = 0; 回 < 20; 回++) {
      const ids = await 探す();
      if (入力エラー) {
        // 2026-11-28 開発環境: 最終更新者を選んで「検索する」を押すと、最終更新者の欄が入力エラーになり、検索結果が出ない。
        // 前の実行の残りを探せないので付け替えずに進む（ケースの手順4の同じ検索で、この入力エラーが結果として残る）
        issue(`最終更新者に ${対象.loginId} を選んでデッキ一覧を検索すると、最終更新者の欄が入力エラーになり検索結果が出ない。前の実行の残りのデッキを探せないため、最終更新者の付け替えはしていない`);
        return;
      }
      if (!ids.length) break;
      for (const id of ids) {
        await page.goto(adminUrl(`/deck/${id}/edit`));
        await page.waitForLoadState("load");
        await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.locator('button[type="submit"][form="admin_deck"]').first().click({ noWaitAfter: true })]);
        付け替えた.push(id);
      }
    }
    const 残り = await 探す();
    if (残り.length) throw new Error(`最終更新者が ${対象.loginId} のデッキが残る（ID ${残り.join("、")}）。試験管理者で「更新」を押しても付け替わらない`);
    if (付け替えた.length) issue(`前の実行で最終更新者が ${対象.loginId} になったデッキ ${付け替えた.length} 件（ID ${付け替えた.join("、")}）を、試験管理者 ${M1505_ADMIN.loginId} が開いて「更新」を押し、最終更新者を付け替えた（消していない）`);
  });
}

/**
 * デッキ一覧で「検索する」を押し、画面が戻ったあと最終更新者の欄が入力エラー（赤枠）になっていれば true。
 * 入力エラーのときは検索結果の欄が出ないので、結果の表示を待たずに見分ける（待つと3分の時間切れになる）
 */
export async function 最終更新者で検索すると入力エラーになる(l: デッキ一覧): Promise<boolean> {
  await Promise.all([l.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), l.検索ボタン.click({ noWaitAfter: true })]);
  const 結果 = l.page.getByText(/検索結果：\d+件が該当しました|検索条件に合致するデータが見つかりませんでした/).first();
  const エラー = l.page.locator('[name="admin_search_deck[member]"].is-invalid');
  await expect(結果.or(エラー).first(), "検索結果の表示、または最終更新者の欄の入力エラー").toBeVisible({ timeout: 180_000 });
  return (await エラー.count()) > 0 && !(await 結果.isVisible());
}

/** ケースの語「M1505-NNN-…」に実行の印を付けた値（前半が検索語になる） */
export const 語 = (n: string) => rc(`M1505-${n}`);

const 管理画面 = <T>(browser: Browser, fn: (page: Page) => Promise<T>, 管理者: Account = SETUP_ADMIN) =>
  withAdminSession(browser, 管理者, async (page) => { page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000); return fn(page); });

// ---- 共有マスタ（段階ごと） ----
defineSeed("S-M15-05-FMT", { needs: ["S-M15-05-ADM"] }, async ({ browser }) => {
  await 管理画面(browser, async (p) => { for (const d of フォーマット一覧) await フォーマットを登録する(p, d, (m) => reportSeedIssue("S-M15-05-FMT", m)); });
});
defineSeed("S-M15-05-CARD", { needs: ["S-M15-05-FMT"] }, async ({ browser }) => {
  await 管理画面(browser, (p) => カード4件を登録する(p, (m) => reportSeedIssue("S-M15-05-CARD", m)));
});
defineSeed("S-M15-05-ARC", { needs: ["S-M15-05-FMT"] }, async ({ browser }) => {
  const issue = (m: string) => reportSeedIssue("S-M15-05-ARC", m);
  await 管理画面(browser, async (p) => {
    await デッキタグ2件を登録する(p);
    await アーキタイプを登録する05(p, { key: "型甲", タグ: ["タグ一", "タグ二"], 代表: "A" }, issue);
    await アーキタイプを登録する05(p, { key: "型乙", タグ: [], 代表: "B" }, issue);
    await アーキタイプを登録する05(p, { key: "型丙", タグ: [], 代表: "A" }, issue);
  });
});

// ---- デッキ ----
const 標準 = () => ({ フォーマット: 名("標準"), アーキタイプ: 名("型甲") });

function デッキのシード(seedId: string, n: string, defs: { key: string; デッキ名: string; 内容?: Partial<デッキ登録内容> }[], needs: string[] = ["S-M15-05-ADM", "S-M15-05-FMT", "S-M15-05-ARC"]): void {
  defineSeed(seedId, { needs }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    await 管理画面(browser, async (p) => {
      for (const d of defs) notes.set(`〔デッキID-M1505-${d.key}〕`, await デッキを登録する(p, { デッキ名: d.デッキ名, ...d.内容 }, issue));
    });
  });
}
const 通常 = (n: string) => ({ key: n, デッキ名: `${語(n)}-デッキ`, 内容: 標準() });

for (const n of ["005", "006", "007", "022", "065"]) デッキのシード(`S-M15-05-DECK-${n}`, n, [通常(n)]);

デッキのシード("S-M15-05-DECK-008", "008", [{
  key: "008", デッキ名: `${語("008")}-デッキ`,
  内容: { ...標準(), リスト非公開: true, タグ: [名("タグ一")], 代表カード検索語: 代表カードの代役.A, 公開状態: "公開",
    プレイヤー名: `${語("008")}-プレイヤー`, イベント名日: `${語("008")}-大会`, イベント名英: `${語("008")}-Event`, 開催日: "2026-05-10T13:30",
    順位: "3", 成績: `${語("008")}-成績`, 引用元URL: "https://example.com/M1505-008", 参加人数: "64" },
}], ["S-M15-05-ADM", "S-M15-05-FMT", "S-M15-05-CARD", "S-M15-05-ARC"]);

デッキのシード("S-M15-05-DECK-009", "009", [{
  key: "009", デッキ名: `${語("009")}-デッキ`,
  内容: { ...標準(), メイン: `4 ${名("カードA")}\n2 ${名("カードB")}`, サイド: `3 ${名("カードB")}`, 統率: `1 ${名("カードA")}` },
}], ["S-M15-05-ADM", "S-M15-05-FMT", "S-M15-05-CARD", "S-M15-05-ARC"]);

// 共有のマスタから任意の1件を使うデッキ（フォーマット・アーキタイプの指定なし）
defineSeed("S-M15-05-DECK2-012", { needs: ["S-M15-05-ADM"] }, async ({ browser, notes }) => {
  const issue = (m: string) => reportSeedIssue("S-M15-05-DECK2-012", m);
  await 管理画面(browser, async (p) => {
    notes.set("〔デッキID-M1505-012A〕", await デッキを登録する(p, { デッキ名: `${語("012")}-甲` }, issue));
    notes.set("〔デッキID-M1505-012B〕", await デッキを登録する(p, { デッキ名: `${語("012")}-乙` }, issue));
  });
});
defineSeed("S-M15-05-DECK-013", { needs: ["S-M15-05-ADM"] }, async ({ browser, notes }) => {
  await 管理画面(browser, async (p) => { notes.set("〔デッキID-M1505-013〕", await デッキを登録する(p, { デッキ名: `${語("013")}-デッキ` }, (m) => reportSeedIssue("S-M15-05-DECK-013", m))); });
});

// ---- イベントとデッキ ----
const イベント日 = "2026/07/20 18:00";
defineSeed("S-M15-05-EVT-010", { needs: ["S-M15-05-ADM"] }, async ({ browser, notes }) => {
  const issue = (m: string) => reportSeedIssue("S-M15-05-EVT-010", m);
  await 管理画面(browser, async (p) => {
    const ev = await イベントと日程を用意する(p, { 名日: `${語("010")}-大会`, 名英: `${語("010")}-Event`, 開始時間: イベント日.replace(/\//g, "-") }, issue);
    notes.set("〔デッキID-M1505-010〕", await デッキを登録する(p, { デッキ名: `${語("010")}-デッキ`, イベント: { 検索語: `${語("010")}-大会`, 日程ID: ev.日程ID }, 選択後に空にする: true }, issue));
  });
});

/** イベントA（2026-03-10 10:00）とイベントB（2026-06-20 10:00） */
for (const n of ["027", "028", "030", "031"]) {
  defineSeed(`S-M15-05-EVT-${n}`, { needs: ["S-M15-05-ADM"] }, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(`S-M15-05-EVT-${n}`, m);
    await 管理画面(browser, async (p) => {
      await イベントと日程を用意する(p, { 名日: `${語(n)}-甲大会`, 名英: `${語(n)}-AlphaCup`, 開始時間: "2026-03-10 10:00" }, issue);
      await イベントと日程を用意する(p, { 名日: `${語(n)}-乙大会`, 名英: `${語(n)}-BetaCup`, 開始時間: "2026-06-20 10:00" }, issue);
    });
  });
}
defineSeed("S-M15-05-EVT-029", { needs: ["S-M15-05-ADM"] }, async ({ browser }) => {
  const issue = (m: string) => reportSeedIssue("S-M15-05-EVT-029", m);
  await 管理画面(browser, async (p) => {
    const ev = await イベントと日程を用意する(p, { 名日: `${語("029")}-複数大会`, 名英: `${語("029")}-MultiCup`, 開始時間: "2026-04-01 10:00" }, issue);
    await registerSchedule(p, ev.イベントID, { 開始時間: "2026-04-02 10:00", 受付あり: false, デッキ登録あり: false });
  });
});

// ---- 削除済みの番号 ----
defineSeed("S-M15-05-NOEXIST-011", { needs: ["S-M15-05-ADM"] }, async ({ browser, notes }) => {
  const issue = (m: string) => reportSeedIssue("S-M15-05-NOEXIST-011", m);
  await 管理画面(browser, async (p) => {
    const 消す = await デッキを登録する(p, { デッキ名: `${語("011")}-消す` }, issue);
    await p.goto(adminUrl(`/deck/${消す}/edit`));
    p.once("dialog", (d) => d.accept());
    await Promise.all([p.waitForURL((u) => !/\/edit$/.test(u.pathname), { waitUntil: "load", timeout: 120_000 }), p.locator("#btn_delete").click({ noWaitAfter: true })]);
    notes.set("〔デッキID-M1505-011A〕", 消す);
    notes.set("〔デッキID-M1505-011B〕", await デッキを登録する(p, { デッキ名: `${語("011")}-元` }, issue));
  });
});

// ---- 新規登録のあとで作られるものは無い（不存在状態）。登録の入力に使う共有マスタを先に作る ----
for (const n of ["039", "040", "041", "042", "043", "044", "045", "046", "047", "048", "049", "050", "051", "052", "053", "054", "055", "056", "060", "061", "064"]) {
  defineSeed(`S-M15-05-${/^03/.test(n) ? "NEWALL" : /^04[89]|^05[0-3]/.test(n) ? "NEWMAX" : "NEWREQ"}-${n}`, { needs: ["S-M15-05-ADM"] }, async () => { /* 作るものは無い（登録前の状態） */ });
}
defineSeed("S-M15-05-ADM2-064", { needs: ["S-M15-05-ADM"] }, async ({ browser }) => {
  await ensureM05Admin(browser, { 名前: M1505_U064.loginId, account: M1505_U064, メール: `${M1505_U064.loginId}@example.test` });
  await 最終更新者を付け替える(browser, M1505_U064, (m) => reportSeedIssue("S-M15-05-ADM2-064", m));
});
defineSeed("S-M15-05-ADM2-065", { needs: ["S-M15-05-ADM"] }, async ({ browser }) => {
  await ensureM05Admin(browser, { 名前: M1505_U065.loginId, account: M1505_U065, メール: `${M1505_U065.loginId}@example.test` });
  await 最終更新者を付け替える(browser, M1505_U065, (m) => reportSeedIssue("S-M15-05-ADM2-065", m));
});

for (const n of ["015", "016", "018"]) {
  defineSeed(`S-M15-05-SESS-${n}`, async () => { /* ケースごとの新しいブラウザの状態で成り立つ */ });
}
