/**
 * F10（フロント アクセス解析）で、ページのレイアウトの先頭部に「受け渡し領域（dataLayer）へ項目名・値の要素を1件積む試験用ブロック」を置く部品。
 * 共有のレイアウトを書き換えるので、書き換える前に並びを全部控え、ケースの終わりに戻して確かめる（lib/shared_restore.ts）。試験用ブロックも終わりに消す。
 * 使うケースは1本だけで流す（config/solo_cases.tsv）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { RUN_MARK } from "../../lib/run_marker";
import { registerRestore } from "../../lib/shared_restore";
import { withAdminSession } from "../../lib/session";
import { ブロックが届くのを待つ, ブロックがあるか, ブロックのコードを確かめる, ブロックを作る, ブロックを消す, 共有のレイアウトを書き換える } from "./f01_02_layout";
import { URLでページを探す, ページのPCのレイアウト } from "./f10_03_setup";

/** 先頭部の置き場の番号（レイアウト管理の画面の「<head></head>タグ内」） */
const 先頭部 = "1";

export async function ページの先頭部へ試験用ブロックを置く(
  browser: Browser,
  v: { ページのURL: string; ブロック名: string; ファイル名: string; 項目名: string; 値: string; what: string },
  issue: (m: string) => void,
): Promise<void> {
  const コード = ["<script>", "window.dataLayer = window.dataLayer || [];", `window.dataLayer.push(${JSON.stringify({ [v.項目名]: v.値 })});`, "</script>"].join("\n");
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックを作る(page, { ブロック名: v.ブロック名, ファイル名: `${v.ファイル名}${RUN_MARK.toLowerCase()}`, コード }));
  const 作った時刻 = Date.now();
  registerRestore(`E2E が作った試験用ブロック「${v.ブロック名}」（ID ${id}）`, { ブロックID: id },
    async () => { await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックを消す(page, id)); },
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => !(await ブロックがあるか(page, id))));
  await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックのコードを確かめる(page, id, コード, v.what));
  await ブロックが届くのを待つ(作った時刻);
  const レイアウト = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = await URLでページを探す(page, v.ページのURL);
    const l = await ページのPCのレイアウト(page, p.ページID);
    if (!l) throw new Error(`${v.what}: ページ「${p.ページ名}」（URL ${v.ページのURL}）のPCのレイアウトが選ばれていない`);
    return { id: l.レイアウトID, 名前: l.名称, ページ名: p.ページ名 };
  });
  await 共有のレイアウトを書き換える(browser, レイアウト, (元) => {
    const out = JSON.parse(JSON.stringify(元)) as typeof 元;
    (out[先頭部] ??= []).push({ id, 名前: v.ブロック名 });
    return out;
  }, v.what, issue, registerRestore);
  issue(`ページ「${レイアウト.ページ名}」（URL ${v.ページのURL}）のPCのレイアウト「${レイアウト.名前}」（ID ${レイアウト.id}）の先頭部の最後に、試験用ブロック「${v.ブロック名}」（項目名 ${v.項目名}・値 ${v.値} の要素を1件積むフリー入力のスクリプト）を置いた。ケースの終わりにレイアウトを元の並びへ戻してブロックを消す`);
}
