/**
 * イベント申込のシードが使う、会員登録済みの会員。
 * シード表（例: S-M13-02-DATES-004）は「プレイヤー検索に会員登録済みの会員（この日程にまだ申込していない会員。
 * 該当する会員が無ければ、フロントの新規会員登録画面で会員を登録しておく）の名前を入れて」と定める。
 * E2E_MEMBER_NAMES で会員の名前を与えなければ、試験用の会員を会員一覧で探し、いなければフロントの新規会員登録画面で登録する
 * （依頼者決定 2026-10-16）。手元の環境では本登録のメールを読んで本会員にする。
 * 本登録のメールを読めない環境（共有の開発環境など）では、メールアドレスの前半と名に実行の印を付けた試験会員を、
 * フロントで登録して管理画面で本会員にする（同じ実行の中で既にあれば使う）。そのときはシードの注記に残す。
 */
import { Browser } from "@playwright/test";
import { BASE_URL, MEMBER_NAMES, SETUP_ADMIN } from "../config/env";
import { RUN_MARK } from "../lib/run_marker";
import { reportCurrentSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import { 管理画面で本会員にした注記, 管理画面で本会員にする, 本登録のメールを読める } from "../pages/admin/member_activate";
import { FrontMember, registerFrontMember } from "../pages/front/member_entry";

/** 試験用の会員。プレイヤー検索には「姓 名」で入れる（語ごとに絞り込まれるので、ほかの会員と取り違えない） */
const ENTRY_MEMBERS: FrontMember[] = [
  { 姓: "試験会員", 名: "申込一", セイ: "シケンカイイン", メイ: "モウシコミイチ", メール: "e2e-entry-1@example.test", パスワード: "Passw0rd!E2EEntry1" },
  { 姓: "試験会員", 名: "申込二", セイ: "シケンカイイン", メイ: "モウシコミニ", メール: "e2e-entry-2@example.test", パスワード: "Passw0rd!E2EEntry2" },
];

/** 本登録のメールを読めない環境で使う試験用の会員（メールアドレスの前半と名に実行の印を付ける） */
const MARKED_ENTRY_MEMBERS: FrontMember[] = ENTRY_MEMBERS.map((m, i) => ({
  ...m,
  名: `${m.名}${RUN_MARK}`,
  メール: `e2e-entry-${i + 1}-${RUN_MARK}@example.test`.toLowerCase(),
}));

/** このワーカーで、先頭から何人まで本会員になっていることを確かめたか */
let ready = 0;

/** 申込に使う会員の名前（プレイヤー検索に入れる文字）を、先頭から n 人ぶん返す。いなければ画面から登録する */
export async function entryMemberNames(browser: Browser, n: number): Promise<string[]> {
  if (MEMBER_NAMES.length) {
    if (MEMBER_NAMES.length < n) throw new Error(`申込を登録するのに会員が ${n} 人要る。E2E_MEMBER_NAMES の会員は ${MEMBER_NAMES.length} 人`);
    return MEMBER_NAMES.slice(0, n);
  }
  if (n > ENTRY_MEMBERS.length) throw new Error(`申込を登録するのに会員が ${n} 人要るが、試験用の会員は ${ENTRY_MEMBERS.length} 人しか定めていない`);
  const mailReadable = 本登録のメールを読める();
  const members = mailReadable ? ENTRY_MEMBERS : MARKED_ENTRY_MEMBERS;
  for (const m of members.slice(ready, n)) {
    const state = await withAdminSession(browser, SETUP_ADMIN, (page) => customerStateByEmail(page, m.メール));
    if (state === "仮会員") {
      if (mailReadable) throw new Error(`試験用の会員 ${m.メール} が仮会員のまま。本登録のメールのURLを開いて本会員にしてから流す`);
      await 管理画面で本会員にする(browser, m.メール);
    }
    if (state === null) {
      // 本登録のメールを読めない環境では、registerFrontMember が仮会員を管理画面で本会員にする
      const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
      try {
        await hideDebugToolbar(context);
        await registerFrontMember(await context.newPage(), m);
      } finally {
        await context.close();
      }
    }
    if (state !== "本会員") {
      const after = await withAdminSession(browser, SETUP_ADMIN, (page) => customerStateByEmail(page, m.メール));
      if (after !== "本会員") throw new Error(`試験用の会員 ${m.メール} を登録したが、会員一覧で本会員にならない（${after ?? "見つからない"}）`);
    }
  }
  if (!mailReadable) {
    reportCurrentSeedIssue(`申込の試験会員（${members.slice(0, n).map((m) => `${m.姓} ${m.名}`).join("、")}）は、${管理画面で本会員にした注記}。メールアドレスの前半と名に実行の印を付けて作った`);
  }
  ready = Math.max(ready, n);
  return (本登録のメールを読める() ? ENTRY_MEMBERS : MARKED_ENTRY_MEMBERS).slice(0, n).map((m) => `${m.姓} ${m.名}`);
}
