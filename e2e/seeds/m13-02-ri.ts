/**
 * M13-02 イベント登録/編集の連携ケース（086〜089）とクレジットカード決済の更新（090・091）のシード（画面操作）。正本: cases/M13-02_seed_data.tsv
 *
 * シードでの解釈:
 * - RI-ADM: 店舗「連携店舗M13-02」は作らず、元からある店舗 店舗ID 6 に読み替える（店舗は作らない。依頼者 2026-11-15。M13-04・M13-12・M13-13 の連携の店舗と同じ）。
 *   管理者 m1302_ri_admin の権限は、M13-04・M13-12・M13-13 の連携の管理者と同じ「店舗オーナー」（所属店舗・既定表示店舗・編集可能店舗は連携店舗M13-02だけ）。
 * - 会員・プレイヤー: フロントの会員情報登録画面で登録する。お名前(姓)（プレイヤー検索に入れる語）とメールの前半には実行の印を付ける。
 * - 決め打ちの識別の値（イベント名(日)・(英)、デッキのプレイヤー名）には実行の印を付ける（依頼者決定 2026-10-28）。ケースも同じ値で読む。
 * - カード（RI-CARD）: 共有可。カード一覧にカード名欄が「日本語名 / 英語名」の行があれば使い、無ければ登録する（M13-08 と同じ部品）。
 * - デッキ（RI-DECK-087）のプレイヤー: デッキのプレイヤー検索で選ぶ行のプレイヤーIDは、イベント申込登録の新規登録画面のプレイヤー検索で読む（申込は登録しない）。
 *   フォーマット・アーキタイプは登録済みの任意のもの、公開状態は「非公開」（M13-08 と同じ部品）。
 * - CBEVENT-090・091: 店舗A・M13-02 の試験管理者は seeds/m13-02.ts の共有シード。申込の会員は会員登録済みの試験会員（seeds/members.ts）。
 */
import { Browser } from "@playwright/test";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { Account, withAdminSession } from "../lib/session";
import { EventInput, openEventCreate, registerEvent } from "../pages/admin/event";
import { registerEntries } from "../pages/admin/entry";
import { EntryNewPage } from "../pages/admin/m13_12_entry_new";
import { カードを用意する, 大会デッキを登録する } from "../pages/admin/m13_08_deck_display";
import { ensureMemberFixed as ensureMember } from "../pages/admin/member";
import { registerSchedule, ScheduleInput } from "../pages/admin/schedule";
import { BannerImagePage, 準備のアップロード } from "../pages/admin/m13_15_banner_image";
import { 印店名 } from "../pages/admin/m13_marked_shop";
import { 店舗IDで選ぶ, 表の店舗 } from "../pages/admin/store_pick";
import { 本会員を作る } from "./f06-member";
import { entryMemberNames } from "./members";
import { M1302_ADMIN } from "./m13-02";
import { QK1302_ADMIN, QK連携店舗 } from "./m13-02-qk";

export const M1302_RI_ADMIN: Account = { loginId: "m1302_ri_admin", password: "Passw0rd-M1302RI" };
export const M1302連携店舗 = 表の店舗("6").店名; // 正本の「連携店舗M13-02」は店舗ID 6（店舗は作らない）

/** ケースの文に出る名前（実行の印つき） */
export const M1302RI名 = {
  改名前001: rc("RI改名前大会-001"), 改名後001: rc("RI改名後大会-001"),
  表示002: rc("RI表示大会-002"), 表示002英: rc("RI Display Cup 002"), 更新002英: rc("RI Updated Cup 002"),
  削除003: rc("RI削除大会-003"),
  詳細改名前004: rc("RI詳細改名前大会-004"), 詳細改名後004: rc("RI詳細改名後大会-004"),
  デッキのプレイヤー名002: rc("RI表示 太郎-002"),
};

defineSeed("S-M13-02-RI-ADM", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    notes.set("〔店舗ID-M1302-RI共有〕", (await 店舗IDで選ぶ(page, "6", "連携店舗M13-02", issue)).id);
    await ensureMember(page, {
      名前: "M13-02連携試験管理者", 所属店舗: M1302連携店舗, ログインID: M1302_RI_ADMIN.loginId, メールアドレス: "m1302_ri_admin@example.test",
      パスワード: M1302_RI_ADMIN.password, 権限: "店舗オーナー", デフォルト検索表示店舗: M1302連携店舗, 編集可能店舗: [M1302連携店舗],
    });
  });
  issue("店舗「連携店舗M13-02」は作らず、元からある店舗（店舗ID 6）に読み替えた。管理者 m1302_ri_admin の権限は、M13-04・M13-12・M13-13 の連携の管理者と同じ「店舗オーナー」（編集可能店舗は連携店舗M13-02だけ）にした");
  // ログインでき（有効・ロックなし）、イベント管理の画面を開けることを、別のセッションで確かめる
  await withAdminSession(browser, M1302_RI_ADMIN, async (page) => { await openEventCreate(page); });
});

defineSeed("S-M13-02-RI-CARD", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    notes.set("〔カードID-M1302-RI共有A〕", await カードを用意する(page, { 日本語名: "連携稲妻", 英語名: "RI Bolt", カードタイプ: "インスタント" }, issue));
    notes.set("〔カードID-M1302-RI共有B〕", await カードを用意する(page, { 日本語名: "連携島", 英語名: "RI Island", カードタイプ: "土地" }, issue));
    notes.set("〔カードID-M1302-RI共有C〕", await カードを用意する(page, { 日本語名: "連携否認", 英語名: "RI Negate", カードタイプ: "インスタント" }, issue));
  });
});

const RIイベント = (名日: string, 名英: string): EventInput => ({
  イベント名日: 名日, イベント名英: 名英, 店舗: M1302連携店舗, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "0",
});
const RI日程 = (開始時間: string): ScheduleInput => ({
  開始時間, 受付あり: true, 受付時間: { 開始: "09:00", 終了: "09:30" }, デッキ登録あり: false, オンライン受付: { 開始: "2026-10-01 00:00", 終了: "2026-11-30 00:00" },
});

/** フロントの会員情報登録画面で会員を登録する（プレイヤーは会員と同時に作られる）。プレイヤー検索に入れるお名前(姓)を返す */
async function 会員を作る(browser: Browser, 正本の姓: string, メールの前半: string): Promise<string> {
  const 姓 = rc(正本の姓);
  await 本会員を作る(browser, { 姓, 名: "一郎", セイ: "ケンショウ", メイ: "イチロウ", 前半: メールの前半, パスワード: "Passw0rd!M1302RI" });
  return 姓;
}

/** 086・089: 会員・イベント・日程・申込 */
function 申込のシード(seedId: string, 記号: string, 正本の姓: string, メールの前半: string, 名日: string, 名英: string, 開始時間: string): void {
  defineSeed(seedId, { needs: ["S-M13-02-RI-ADM"] }, async ({ browser, notes, seed }) => {
    const 姓 = await 会員を作る(browser, 正本の姓, メールの前半);
    await withAdminSession(browser, M1302_RI_ADMIN, async (page) => {
      page.setDefaultTimeout(120_000);
      const id = await registerEvent(page, RIイベント(名日, 名英));
      notes.set(`〔イベントID-M1302-${記号}〕`, id);
      const 日程ID = await registerSchedule(page, id, RI日程(開始時間));
      notes.set(`〔日程ID-M1302-${記号}〕`, 日程ID);
      const [申込ID] = await registerEntries(page, 名日, 日程ID, 開始時間, [`${姓} 一郎`]);
      notes.set(`〔申込ID-M1302-${記号}〕`, 申込ID);
    });
    reportSeedIssue(seed.シードID, `会員のお名前(姓)「${姓}」・イベント名には実行の印を付けた。申込IDは登録後のイベント申込詳細・編集画面の「申込ID」から控えた（シード表の申込一覧での控えと同じ番号）`);
  });
}
申込のシード("S-M13-02-RI-ENTRY-086", "RI001", "検証M1302RI-001", "m1302ri-001", M1302RI名.改名前001, rc("RI Before Cup 001"), "2026-12-05 10:00");
申込のシード("S-M13-02-RI-ENTRY-089", "RI004", "検証M1302RI-004", "m1302ri-004", M1302RI名.詳細改名前004, rc("RI Detail Before Cup 004"), "2026-12-09 10:00");

defineSeed("S-M13-02-RI-DECK-087", { needs: ["S-M13-02-RI-ADM", "S-M13-02-RI-CARD"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 姓 = await 会員を作る(browser, "検証M1302RI-002", "m1302ri-002");
  await withAdminSession(browser, M1302_RI_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const id = await registerEvent(page, RIイベント(M1302RI名.表示002, M1302RI名.表示002英));
    notes.set("〔イベントID-M1302-RI002〕", id);
    const 日程ID = await registerSchedule(page, id, RI日程("2026-12-06 10:00"));
    notes.set("〔日程ID-M1302-RI002〕", 日程ID);
    // デッキのプレイヤー検索で選ぶ行のプレイヤーIDを、イベント申込登録の新規登録画面のプレイヤー検索で読む（申込は登録しない）
    const f = new EntryNewPage(page);
    await f.検索結果から開く(M1302RI名.表示002, 日程ID);
    await f.ポップアップを開く();
    await f.プレイヤーを検索する(姓);
    const rows = (await f.結果の行の中身()).filter((r) => r.名前.startsWith(姓));
    if (rows.length !== 1) throw new Error(`${seed.シードID}: プレイヤー検索「${姓}」で、お名前がその語で始まる行が ${rows.length} 行ある（1行のはず）`);
    await f.ポップアップを閉じる();
    notes.set("〔デッキID-M1302-RI002〕", await 大会デッキを登録する(page, {
      プレイヤー検索語: 姓, プレイヤーID: rows[0].ID, プレイヤー名: M1302RI名.デッキのプレイヤー名002, イベント名: M1302RI名.表示002, 店舗: M1302連携店舗, 日程ID, 開催日: "2026/12/06",
      メイン: "4 連携稲妻\n20 連携島", サイド: "3 連携否認",
    }, issue));
  });
  issue(`会員のお名前(姓)「${姓}」・イベント名・デッキのプレイヤー名には実行の印を付けた。デッキのプレイヤーIDは、イベント申込登録の新規登録画面のプレイヤー検索で読んだ（申込は登録していない）`);
});

defineSeed("S-M13-02-RI-DATES-088", { needs: ["S-M13-02-RI-ADM"] }, async ({ browser, notes }) => {
  await withAdminSession(browser, M1302_RI_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const id = await registerEvent(page, RIイベント(M1302RI名.削除003, rc("RI Delete Cup 003")));
    notes.set("〔イベントID-M1302-RI003〕", id);
    notes.set("〔日程ID-M1302-RI003A〕", await registerSchedule(page, id, RI日程("2026-12-07 10:00")));
    notes.set("〔日程ID-M1302-RI003B〕", await registerSchedule(page, id, RI日程("2026-12-08 10:00")));
  });
});

// ---- 090・091: クレジットカード決済オンのイベントの更新 ----
const CBイベント = (n: string, 参加費: string): EventInput => ({
  イベント名日: `更新前イベントM1302-${n}`, イベント名英: `M1302-${n}-EVENTE`, 店舗: 印店名.A, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎",
  公開状態: "公開", 定員: "16", 参加費, 支払方法: ["クレジットカード決済"],
});
defineSeed("S-M13-02-CBEVENT-090", { needs: ["S-M13-02-ADM"] }, async ({ browser, notes }) => {
  await withAdminSession(browser, M1302_ADMIN, async (page) => {
    const id = await registerEvent(page, CBイベント("CB090", "0"));
    notes.set("〔イベントID-M1302-CB090〕", id);
    notes.set("〔日程ID-M1302-CB090〕", await registerSchedule(page, id, { 開始時間: "2026-11-01 10:00", 受付あり: false, デッキ登録あり: false, 参加費: "0" }));
  });
});
defineSeed("S-M13-02-CBEVENT-091", { needs: ["S-M13-02-ADM"] }, async ({ browser, notes, seed }) => {
  const [会員] = await entryMemberNames(browser, 1);
  await withAdminSession(browser, M1302_ADMIN, async (page) => {
    const id = await registerEvent(page, CBイベント("CB091", "500"));
    notes.set("〔イベントID-M1302-CB091〕", id);
    const v: ScheduleInput = { 開始時間: "2026-11-01 10:00", 受付あり: false, デッキ登録あり: false, オンライン受付: { 開始: "2026-10-25 12:00", 終了: "2026-10-31 23:00" }, 参加費: "500" };
    const 日程ID = await registerSchedule(page, id, v);
    notes.set("〔日程ID-M1302-CB091〕", 日程ID);
    const [申込ID] = await registerEntries(page, "更新前イベントM1302-CB091", 日程ID, v.開始時間, [会員]);
    notes.set("〔申込ID-M1302-CB091〕", 申込ID);
  });
  reportSeedIssue(seed.シードID, `申込の会員は会員登録済みの試験会員「${会員}」。オンライン受付の期間はシード表の 2026-10-25 12:00〜2026-10-31 23:00`);
});

// ---- 085: QK連携店舗の日程2件のイベント（QK連携店舗・qk1302admin は seeds/m13-02-qk.ts の共有シード） ----
/** 085 のイベント名（実行の印つき。「この名前を含むイベントはこの1件だけ」を印で満たす） */
export const QK日程削除大会 = (): string => rc("QK日程削除大会-1302-002");
defineSeed("S-M13-02-QK-EVENT-085", { needs: ["S-M13-02-QK-ADM"] }, async ({ browser, notes, seed }) => {
  日程085.length = 0;
  await withAdminSession(browser, QK1302_ADMIN, async (page) => {
    const id = await registerEvent(page, {
      イベント名日: QK日程削除大会(), イベント名英: rc("QK Delete 1302-002"), 店舗: QK連携店舗, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "500",
    });
    notes.set("〔イベントID-M1302-QK002〕", id);
    for (const t of ["2030-10-18 10:00", "2030-10-19 10:00"]) 日程085.push(await registerSchedule(page, id, { 開始時間: t, 受付あり: false, デッキ登録あり: false }));
  });
  reportSeedIssue(seed.シードID, "イベント名には実行の印を付けた（「イベント名に〜を含むイベントはこの1件だけ」を印で満たす）。日程IDはシード表が控えないので、このシードの中だけで持つ");
});
/** 085 の日程ID（2030-10-18・2030-10-19 の順。シード表は控えないので、画面が振った番号をシードの中で持つ） */
export const 日程085: string[] = [];

// ---- 084: QK連携店舗の編集前イベント（日程1件・バナーURLは空）と、同じ店舗にアップロードした画像 ----
export const QK編集前大会 = (): string => rc("QK編集前大会-1302-001");
export const QK編集後大会 = (): string => rc("QK編集後大会-1302-001");
defineSeed("S-M13-02-QK-EVENT-084", { needs: ["S-M13-02-QK-ADM"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, QK1302_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const id = await registerEvent(page, {
      イベント名日: QK編集前大会(), イベント名英: rc("QK Before 1302-001"), 店舗: QK連携店舗, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "500",
    });
    notes.set("〔イベントID-M1302-QK001〕", id);
    notes.set("〔日程ID-M1302-QK001〕", await registerSchedule(page, id, { 開始時間: "2030-10-18 10:00", 受付あり: false, デッキ登録あり: false }));
    const url = await 準備のアップロード(new BannerImagePage(page), QK連携店舗, path.join(__dirname, "..", "fixtures", "m13-15", "valid.png"));
    notes.set("〔画像URL-M1302-QK001〕", url);
  });
  reportSeedIssue(seed.シードID, "イベント名には実行の印を付けた。画像「QK-1302-001.png」は名前を決めて置けないので、QK連携店舗（店舗ID 4・札幌店）に既存の入力ファイル valid.png を画面からアップロードし、増えた画像のURLを控えた（名前は画面が採番する）");
});
