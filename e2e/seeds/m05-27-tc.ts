/**
 * M05-27 002（デフォルト検索表示店舗が全店の管理者で開くと、TC東京＝店舗ID 1 の番号札の一覧が出る）のシード。正本: cases/M05-27_seed_data.tsv
 *
 * 2026-12-02 に足した（依頼者の方針: 印つきの行への DB の書き込みは実装してよい・共有のデータは控えて戻せば書き換えてよい・店舗は作らない）。
 * - S-M05-27-ADM-ALL: 管理者 m0527_all をメンバー登録画面で登録する（権限は M05-27 のほかの管理者と同じ「システム管理者」）。
 *   所属店舗・編集可能店舗は TC東京（店舗ID 1）、デフォルト検索表示店舗は全店（未選択）。ケースの開始時にも同じ値に整える（事前準備③）。
 * - S-M05-27-TCSTORE: 店舗ID 1 の店舗があることを確かめ、店名を控える（店舗は作らない・書き換えない）。
 * - S-M05-27-TAGS-002: シード表は「TC東京の番号札を全件退避し、TOKYO-002 だけにする（終わりに復元）」。TC東京は共有の本店で、ほかの方の番号札がある。
 *   画面で消して作り直すと番号札IDが変わって元へ戻せず、DB はほかの方の行に書けないので、ほかの方の番号札は消さない。
 *   代わりに、この実行の番号札「TOKYO-002」を TC東京に1件足し（画面で英字だけの仮の値で登録し、DB でシード表の値に書き換える）、
 *   ケースの終わりに画面の削除で消して、なくなったことを確かめる（lib/shared_restore.ts）。
 *   ケースは「一覧の番号札が TC東京の番号札（DB）とちょうど同じで、その中にこの実行の TOKYO-002 が1件ある」ことを確かめる（印つきの行だけを数える読み替え）。
 */
import { Browser, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { 生きたブラウザ } from "../lib/live_browser";
import { Account, withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { ensureMemberByStoreIdsFix } from "../pages/admin/m04_24_member";
import { WaitingTagPage } from "../pages/admin/m05_27_waiting_tag";
import { 番号札がある, 本店の印つきの番号札の値を書き換える, 店舗の店名, 店舗の番号札 } from "../db/m05_27_tc_write";

export const M0527_ALL: Account = { loginId: "m0527_all", password: "Passw0rd!M0527A" };
export const M0527_ALL_NAME = "M05-27全店試験管理者";
/** TC東京（全店指定のときに出る本店） */
export const TC東京 = "1";
export const TOKYO_002 = "TOKYO-002";

/** 実行の印を英字だけにした値（番号札の画面の登録は半角英字だけ。10文字まで） */
export const 仮の札 = (): string => `TK${RUN_MARK.toUpperCase().replace(/[0-9]/g, (d) => "ABCDEFGHIJ"[Number(d)]).replace(/[^A-Z]/g, "")}`.slice(0, 10);

let 足した番号札ID = "";
export function 足した番号札(): string {
  if (!足した番号札ID) throw new Error("S-M05-27-TAGS-002 がまだ番号札を足していない");
  return 足した番号札ID;
}

/** m0527_all の所属・編集可能店舗を TC東京、デフォルト検索表示店舗を全店（未選択）にする（無ければ登録する）。管理者IDを返す */
export async function 全店の管理者を整える(browser: Browser): Promise<string> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    return ensureMemberByStoreIdsFix(page, {
      名前: M0527_ALL_NAME, ログインID: M0527_ALL.loginId, メールアドレス: "m0527_all@example.test", パスワード: M0527_ALL.password,
      権限: "システム管理者", 所属店舗ID: TC東京, デフォルト検索表示店舗ID: "", 編集可能店舗ID: [TC東京],
    });
  });
}

defineSeed("S-M05-27-ADM-ALL", async ({ browser, notes, seed }) => {
  notes.set("〔管理者ID-M0527-共有B〕", await 全店の管理者を整える(browser));
  reportSeedIssue(seed.シードID, "権限は、店頭注文番号札管理を操作できる「システム管理者」にした（正本に権限の名前が無い）。所属店舗・編集可能店舗は TC東京（店舗ID 1）、デフォルト検索表示店舗は全店（未選択）");
});

defineSeed("S-M05-27-TCSTORE", async ({ seed }) => {
  const 店名 = 店舗の店名(TC東京);
  if (!店名) throw new Error("店舗ID 1 の店舗が無い");
  reportSeedIssue(seed.シードID, `店舗ID 1 の店舗は「${店名}」（正本の店名「TC東京」に当たる既存の本店。店舗は作らず、書き換えない）`);
});

/** 番号札の行（削除ボタンの送り先の番号札ID）で、削除確認を開いて削除する */
async function 番号札IDで消す(browser: Browser, 番号札ID: string): Promise<void> {
  const b = await 生きたブラウザ(browser);
  await withAdminSession(b, M0527_ALL, async (page) => {
    const w = new WaitingTagPage(page);
    await w.open();
    if (await w.検索店舗の店舗ID() !== TC東京) await w.検索店舗を選ぶ(店舗の店名(TC東京));
    const row = page.locator("tbody.sortable-container tr.sortable-item").filter({ has: page.locator(`[data-url*="/waiting_tag/${番号札ID}/delete"]`) });
    if ((await row.count()) === 0) return; // 消えている
    await row.locator("a.btn").filter({ hasText: /^\s*削除\s*$/ }).first().click();
    await expect(w.削除確認, "削除確認").toBeVisible();
    await w.削除確認で削除する();
  });
}

defineSeed("S-M05-27-TAGS-002", { needs: ["S-M05-27-ADM-ALL", "S-M05-27-TCSTORE"] }, async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 前 = 店舗の番号札(TC東京);
  if (前.some((t) => t.札 === TOKYO_002)) {
    throw new Error(`TC東京（店舗ID 1）に番号札「${TOKYO_002}」がすでにある（番号札ID ${前.filter((t) => t.札 === TOKYO_002).map((t) => t.id).join("・")}）。ほかの方のもの・前の実行の戻し残りかを確かめるまで、足さずに止める`);
  }
  const 仮 = 仮の札();
  if (前.some((t) => t.札 === 仮)) throw new Error(`TC東京に仮の値「${仮}」の番号札がすでにある`);
  const id = await withAdminSession(browser, M0527_ALL, async (page) => {
    page.setDefaultTimeout(60_000);
    const w = new WaitingTagPage(page);
    await w.open();
    if (await w.検索店舗の店舗ID() !== TC東京) throw new Error(`全店指定の管理者で開いた検索店舗が店舗ID 1 でない（${await w.検索店舗の店舗ID()}）`);
    const r = await w.登録する(仮);
    if (!r.成功の表示) throw new Error(`TC東京に番号札「${仮}」を登録できない: ${r.エラーの表示.join(" / ") || "成功の表示なし"}`);
    return w.番号札ID(仮);
  });
  // 足したらすぐに、ケースの終わりに消すことを登録する（書き換えの前に落ちても消す）
  registerRestore(`TC東京（店舗ID 1）にこの実行で足した番号札（番号札ID ${id}）`, { 番号札ID: id, 足す前のTC東京の番号札の件数: 前.length },
    async () => { await 番号札IDで消す(browser, id); },
    async () => !番号札がある(id));
  本店の印つきの番号札の値を書き換える(id, 仮, TOKYO_002);
  足した番号札ID = id;
  issue(`読み替え: TC東京（店舗ID 1。共有の本店）のほかの方の番号札（${前.length}件）は退避・削除せず残した（画面で消して作り直すと番号札IDが変わり元へ戻せず、DB はほかの方の行に書けない）。` +
    `この実行の番号札を1件、管理者 m0527_all で画面から英字だけの仮の値「${仮}」で登録し（番号札ID ${id}。正本の 527100201 は画面が振るので固定しない）、DBで値を「${TOKYO_002}」に書き換えた。ケースの終わりに画面の削除で消し、なくなったことを確かめる`);
});
