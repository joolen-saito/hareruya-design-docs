/**
 * F06-02 本会員登録の画面シード。正本: cases/F06-02_seed_data.tsv
 *
 * - 「この秘密鍵を持つ会員は0件」（NOUSER）: シード表は「DBで0件を確認し、存在すれば試験データを削除する」と定める。DBへは書き込まない決まりのため、
 *   DBの参照で0件であることを確かめるだけにする（残っていれば止める）。秘密鍵は英数字だけの書式を確かめる値なので実行の印は付けない（正本の外の補い）。
 * - 本会員（REGULAR-004）: 仮会員機能（共有の設定）が有効であることを前提に（共有の環境では書き換えず、無効なら止める。手元の環境では有効にして終わりに戻す）、フロントの会員登録で仮会員を作り、届いた本登録のメールのURLは開かずに秘密鍵を控え、
 *   管理画面で会員ステータスを本会員にして保存する。メールアドレスの前半に実行の印を付ける（依頼者決定 2026-10-28）。
 * - 仮会員でスマレジIDを持つ会員（LINKED-005・006。2026-11-16）: 仮会員機能（共有の設定）を、書き換える前の値を registerRestore で控えて有効にし、フロントの会員登録で仮会員を作り、
 *   アクティベート用URLは開かずに秘密鍵を控え、会員ID・選手情報IDを控えて、スマレジIDは E2E が作った会員の選手情報の行に DB で書く（画面で指定できない）。1本だけで流す。
 */
import { Browser } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN, SHARED_ENV } from "../config/env";
import { プレイヤーID } from "../db/f03_07";
import { スマレジIDを書く, 秘密鍵を持つ会員数 } from "../db/f06_02";
import { registerRestore } from "../lib/shared_restore";
import { 仮会員機能が有効か } from "../db/f06_01";
import { available } from "../lib/db";
import { mailIds, waitForMailTo } from "../lib/mail";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { M08CustomerEditPage } from "../pages/admin/m08_customer_edit";
import { openEditFromResult, resultCustomerId, searchCustomer } from "../pages/admin/f06_customer";
import { readTempMember, setTempMember } from "../pages/admin/f06_masters";
import { EntryPage } from "../pages/front/f06_01_entry";

export const mailOf = (前半: string): string => `${rc(前半)}@example.test`;

// ---- 共有の設定: 仮会員機能（書き換える前の値を控え、ケースが終わるたびに戻す） ----
let 前の仮会員機能: boolean | null = null;
export async function 仮会員機能を戻す(browser: Browser): Promise<string> {
  if (前の仮会員機能 === null) return "";
  const 値 = 前の仮会員機能;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); await setTempMember(page, 値); });
  if (!available) return "";
  const now = 仮会員機能が有効か();
  return now === 値 ? "" : `仮会員機能を ${値 ? "有効" : "無効"} に戻したが、DBの値は ${now ? "有効" : "無効"}`;
}

for (const [id, key] of [["S-F06-02-NOUSER-003", "F0602NOUSER003"], ["S-F06-02-NOUSER-022", "F0602NOUSER022"]] as const) {
  defineSeed(id, async () => {
    if (!available) { reportSeedIssue(id, "この環境はDB確認ができないため、秘密鍵の会員が0件であることを確かめていない"); return; }
    const n = 秘密鍵を持つ会員数(key);
    if (n !== 0) throw new Error(`秘密鍵 ${key} を持つ会員が開始時に ${n} 件ある`);
  });
}

defineSeed("S-F06-02-REGULAR-004", async ({ browser, notes }) => {
  const mail = mailOf("it-f0602-regular-004");
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const now = await readTempMember(page);
    if (!now) {
      // 共有の環境では共有の設定を書き換えない。仮会員を作るので、いまの設定が有効のときだけ作れる
      if (SHARED_ENV) throw new Error("共有の環境では仮会員機能（共有の設定）を書き換えない。いまは無効で、仮会員（このシードの前提は有効）を作れない");
      if (前の仮会員機能 === null) 前の仮会員機能 = now;
      await setTempMember(page, true);
    }
  });
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  let 秘密鍵 = "";
  try {
    await hideDebugToolbar(context);
    const e = new EntryPage(await context.newPage());
    await e.open();
    await e.fill({
      姓: "結合", 名: "試験004", セイ: "ケツゴウ", メイ: "シケン", 生年月日: ["1990", "1", "1"], メール: mail, パスワード: "Passw0rd!F0602",
      国: "Japan", 郵便番号: "1000001", 都道府県: "東京都", 住所1: "千代田区千代田", 住所2: "1-1", 電話番号: "09062020004",
    });
    const before = await mailIds();
    const r = await e.同意する();
    if (!r.sent) throw new Error(`会員 ${mail} の登録: 「同意する」を押しても確認画面へ進めない`);
    await e.登録する();
    if (!e.完了画面か) throw new Error(`会員 ${mail} の登録が仮会員登録完了画面にならない（${e.path}）`);
    const m = await waitForMailTo(mail, before);
    const url = /https?:\/\/[^\s"'<>]+\/entry\/activate\/([0-9A-Za-z]+)/.exec(m.text);
    if (!url) throw new Error(`会員 ${mail} の仮会員登録のメール（${m.subject}）にアクティベート用URLが無い`);
    秘密鍵 = url[1];
  } finally { await context.close(); }
  notes.set("〔秘密鍵-F0602-004〕", 秘密鍵);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await searchCustomer(page, mail);
    const id = await resultCustomerId(page, mail);
    if (!id) throw new Error(`会員 ${mail} が管理画面の会員検索一覧で1件に定まらない`);
    notes.set("〔会員ID-F0602-004〕", id);
    if (available) {
      const pid = プレイヤーID(id);
      if (!pid) throw new Error(`会員 ${mail} に選手情報が無い`);
      notes.set("〔選手情報ID-F0602-004〕", pid);
    } else { notes.set("〔選手情報ID-F0602-004〕", "（DB確認なし）"); }
    await openEditFromResult(page, mail);
    const ed = new M08CustomerEditPage(page);
    await ed.選ぶ("status", "本会員");
    await ed.登録する();
    if (!(await ed.成功メッセージ())) throw new Error(`会員 ${mail} を本会員にする保存が成功の表示にならない（${(await ed.エラー文()).join(" / ")}）`);
  });
});

// ---- 仮会員でスマレジIDを持つ会員（005・006） ----
async function 仮会員機能を有効にして控える(browser: Browser, seedId: string): Promise<void> {
  const 元 = await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); return readTempMember(page); });
  registerRestore("店舗基本設定の仮会員機能（有効/無効）", { 元 },
    async () => { await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); await setTempMember(page, 元); }); },
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); return (await readTempMember(page)) === 元; }));
  if (!元) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); await setTempMember(page, true); });
    reportSeedIssue(seedId, "仮会員機能（共有の設定）はいま無効だったので、書き換える前の値を控えて有効にした（ケースの終わりに元の値へ戻して確かめる）");
  } else reportSeedIssue(seedId, "仮会員機能（共有の設定）はもともと有効。書き換えなかった（終わりに同じ値であることを確かめる）");
}

function defineLinkedSeed(seedId: string, n: "005" | "006", スマレジID: string): void {
  defineSeed(seedId, async ({ browser, notes }) => {
    const mail = mailOf(`it-f0602-linked-${n}`);
    await 仮会員機能を有効にして控える(browser, seedId);
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    let 秘密鍵 = "";
    try {
      await hideDebugToolbar(context);
      const e = new EntryPage(await context.newPage());
      await e.open();
      await e.fill({
        姓: "結合", 名: `試験${n}`, セイ: "ケツゴウ", メイ: "シケン", 生年月日: ["1990", "1", "1"], メール: mail, パスワード: "Passw0rd!F0602",
        国: "Japan", 郵便番号: "1000001", 都道府県: "東京都", 住所1: "千代田区千代田", 住所2: "1-1", 電話番号: `09062020${n}`,
      });
      const before = await mailIds();
      const r = await e.同意する();
      if (!r.sent) throw new Error(`会員 ${mail} の登録: 「同意する」を押しても確認画面へ進めない`);
      await e.登録する();
      if (!e.完了画面か) throw new Error(`会員 ${mail} の登録が仮会員登録完了画面にならない（${e.path}）`);
      const m = await waitForMailTo(mail, before);
      const url = /https?:\/\/[^\s"'<>]+\/entry\/activate\/([0-9A-Za-z]+)/.exec(m.text);
      if (!url) throw new Error(`会員 ${mail} の仮会員登録のメール（${m.subject}）にアクティベート用URLが無い`);
      秘密鍵 = url[1];
    } finally { await context.close(); }
    notes.set(`〔秘密鍵-F0602-${n}〕`, 秘密鍵);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      await searchCustomer(page, mail);
      const id = await resultCustomerId(page, mail);
      if (!id) throw new Error(`会員 ${mail} が管理画面の会員検索一覧で1件に定まらない`);
      notes.set(`〔会員ID-F0602-${n}〕`, id);
      notes.set(`〔選手情報ID-F0602-${n}〕`, available ? (プレイヤーID(id) ?? "") : "（DB確認なし）");
    });
    スマレジIDを書く(`${seedId}: スマレジID ${スマレジID}`, mail, スマレジID);
    reportSeedIssue(seedId, `仮会員（${mail}）をフロントの会員登録で作り、アクティベート用URLは開かず、スマレジID ${スマレジID} は E2E が作った会員の選手情報の行に DB で書いた（秘密鍵は登録の確認メールから控えた）。同じスマレジIDの既存データを消す操作は行っていない（E2E の会員の印つきメールアドレスなので重ならない）`);
  });
}
defineLinkedSeed("S-F06-02-LINKED-005", "005", "6002999005");
defineLinkedSeed("S-F06-02-LINKED-006", "006", "6002999006");
