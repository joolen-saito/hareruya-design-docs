/**
 * M13-03 日程登録/編集のシード（-d: 2026-11-16 足した 043・044・054・061・062）。正本: cases/M13-03_seed_data.tsv
 *
 * シードでの解釈:
 * - EDIT-043・044: seeds/m13-03.ts の EDIT-0xx と同じ作り（店舗A・試験管理者・日程は 2026/10/01 18:00 の既定の日程）。
 *   祝日一覧の 2026/10/01 の行は、共有の祝日なので確かめるだけにして消さない（シード表の「あれば削除」は行わない）。
 *   043 のデッキ: デッキ登録にはプレイヤーの選択が要る（シード表は書いていない）。会員登録済みの試験会員（seeds/members.ts）のプレイヤーを選ぶ。
 *   プレイヤーIDは、日程の新規申込登録画面のプレイヤー検索で読む（申込は登録しない）。デッキタイプは event、フォーマット・アーキタイプは登録済みの任意のもの。
 *   044 の会員: メールアドレスの前半とお名前(姓)に実行の印を付けて、フロントの会員登録で作る。申込はオンライン受付なしの日程なので、新規申込登録画面を日程IDのアドレスで開く（seeds/m13-02.ts と同じ）。
 * - QK-EVENT-054: QK連携店舗（店舗ID 4）・qk1302admin は M13-02 の共有シード。イベント名に実行の印（「この名前を含むイベントはこの1件だけ」を印で満たす）。
 * - RI-ADM: 店舗「連携店舗M13-03」は作らず、元からある店舗 店舗ID 6 に読み替える（M13-02・M13-04・M13-12・M13-13 の連携の店舗と同じ）。権限は「店舗オーナー」。
 * - RI-EVENT-061・RI-DECK-062: イベント名・会員の姓・デッキのプレイヤー名に実行の印。カードは M13-08 と同じ部品（あれば使い、無ければ登録）。
 */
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
import { 印店名 } from "../pages/admin/m13_marked_shop";
import { 店舗IDで選ぶ, 表の店舗 } from "../pages/admin/store_pick";
import { 本会員を作る } from "./f06-member";
import { entryMemberNames } from "./members";
import { 基本イベント, M1303_ADMIN } from "./m13-03";
import { QK1302_ADMIN, QK連携店舗 } from "./m13-02-qk";

const 既定の日程: ScheduleInput = { 開始時間: "2026-10-01 18:00", 受付あり: false, デッキ登録あり: false, 定員: "16", 参加費: "500", 公開状態: "公開" };
const 祝日の注記 = "祝日一覧の 2026/10/01 の行は共有の祝日なので消していない（シード表の「あれば削除」は行わない）";

/** 日程の新規申込登録画面（日程IDのアドレス）のプレイヤー検索で、お名前が語で始まる1人のプレイヤーIDを読む（申込は登録しない） */
async function プレイヤーIDを読む(page: import("@playwright/test").Page, 日程ID: string, 語: string, what: string): Promise<string> {
  const f = new EntryNewPage(page);
  await f.日程IDのアドレスから開く(日程ID);
  await f.ポップアップを開く();
  await f.プレイヤーを検索する(語);
  const rows = (await f.結果の行の中身()).filter((r) => r.名前.startsWith(語));
  if (rows.length < 1) throw new Error(`${what}: プレイヤー検索「${語}」で、お名前がその語で始まる行が無い`);
  await f.ポップアップを閉じる();
  return rows[0].ID;
}

defineSeed("S-M13-03-EDIT-043", { needs: ["S-M13-03-ADM"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const [会員] = await entryMemberNames(browser, 1);
  // デッキのメインに入れるカード（あれば使い、無ければ登録する。M13-08 と同じ部品）
  await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(120_000); await カードを用意する(page, { 日本語名: "連携稲妻", 英語名: "RI Bolt", カードタイプ: "インスタント" }, issue); });
  await withAdminSession(browser, M1303_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const 名前 = 基本イベント("M1303-043編集イベント").イベント名日!;
    const id = await registerEvent(page, 基本イベント("M1303-043編集イベント"));
    notes.set("〔イベントID-M1303-043〕", id);
    const 日程ID = await registerSchedule(page, id, 既定の日程);
    notes.set("〔日程ID-M1303-043〕", 日程ID);
    const プレイヤーID = await プレイヤーIDを読む(page, 日程ID, 会員, seed.シードID);
    notes.set("〔デッキID-M1303-043〕", await 大会デッキを登録する(page, {
      // デッキのプレイヤー検索は姓・名などの欄ごとに部分一致で探す（姓と名を空白でつないだ語では当たらない）。名の部分で探し、行はプレイヤーIDで選ぶ
      プレイヤー検索語: 会員.split(/\s+/).pop()!, プレイヤーID, プレイヤー名: 会員, イベント名: 名前, 店舗: 印店名.A, 日程ID, 開催日: "2026/10/01", メイン: "1 連携稲妻",
    }, issue));
  });
  issue(`${祝日の注記}。デッキのプレイヤーは会員登録済みの試験会員「${会員}」（シード表はプレイヤーを定めない。デッキ登録に要る）。公開状態はデッキ登録の部品の「非公開」（シード表は公開。ケースは日程が消えないことだけを見る）。メインは「1 連携稲妻」（シード表は中身を定めない）`);
});

defineSeed("S-M13-03-EDIT-044", { needs: ["S-M13-03-ADM"] }, async ({ browser, notes, seed }) => {
  const 姓 = rc("M1303試験044");
  notes.set("〔会員ID-M1303-044〕", await 本会員を作る(browser, { 姓, 名: "一郎", セイ: "シケン", メイ: "イチロウ", 前半: "m1303-entry-044", パスワード: "Passw0rd!M1303E" }));
  await withAdminSession(browser, M1303_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const 名前 = 基本イベント("M1303-044編集イベント").イベント名日!;
    const id = await registerEvent(page, 基本イベント("M1303-044編集イベント"));
    notes.set("〔イベントID-M1303-044〕", id);
    const 日程ID = await registerSchedule(page, id, 既定の日程);
    notes.set("〔日程ID-M1303-044〕", 日程ID);
    const [申込ID] = await registerEntries(page, 名前, 日程ID, 既定の日程.開始時間, [`${姓} 一郎`], true);
    notes.set("〔申込ID-M1303-044〕", 申込ID);
  });
  reportSeedIssue(seed.シードID, `${祝日の注記}。会員のメールアドレスの前半とお名前(姓)「${姓}」に実行の印を付けた。申込はオンライン受付なしの日程なので、新規申込登録画面を日程IDのアドレスで開いて登録した（申込状況・支払方法は初期表示のまま）`);
});

// ---- 054: QK連携店舗の日程1件のイベント ----
export const QK日程追加大会 = (): string => rc("QK日程追加大会-1303-001");
/** 054 の日程ID（シード表は控えないので、画面が振った番号をシードの中で持つ） */
export const 日程054: string[] = [];
defineSeed("S-M13-03-QK-EVENT-054", { needs: ["S-M13-02-QK-ADM"] }, async ({ browser, notes, seed }) => {
  日程054.length = 0;
  await withAdminSession(browser, QK1302_ADMIN, async (page) => {
    const id = await registerEvent(page, {
      イベント名日: QK日程追加大会(), イベント名英: rc("QK Add 1303-001"), 店舗: QK連携店舗, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "500",
    });
    notes.set("〔イベントID-M1303-QK001〕", id);
    日程054.push(await registerSchedule(page, id, { 開始時間: "2030-10-17 10:00", 受付あり: false, デッキ登録あり: false }));
  });
  reportSeedIssue(seed.シードID, "イベント名には実行の印を付けた（「イベント名に〜を含むイベントはこの1件だけ」を印で満たす）");
});

// ---- 061・062: 連携店舗M13-03 ----
export const M1303_RI_ADMIN: Account = { loginId: "m1303_ri_admin", password: "Passw0rd-M1303RI" };
export const M1303連携店舗 = 表の店舗("6").店名;
export const M1303RI名 = {
  日付002: rc("RI日付大会-002"), 日付002英: rc("RI Date Cup 002"), デッキのプレイヤー名002: rc("RI日付 太郎-002"),
  追加001: rc("RI追加大会-001"), 追加001英: rc("RI Add Cup 001"),
};

defineSeed("S-M13-03-RI-ADM", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    notes.set("〔店舗ID-M1303-RI共有〕", (await 店舗IDで選ぶ(page, "6", "連携店舗M13-03", issue)).id);
    await ensureMember(page, {
      名前: "M13-03連携試験管理者", 所属店舗: M1303連携店舗, ログインID: M1303_RI_ADMIN.loginId, メールアドレス: "m1303_ri_admin@example.test",
      パスワード: M1303_RI_ADMIN.password, 権限: "店舗オーナー", デフォルト検索表示店舗: M1303連携店舗, 編集可能店舗: [M1303連携店舗],
    });
  });
  issue("店舗「連携店舗M13-03」は作らず、元からある店舗（店舗ID 6）に読み替えた。管理者 m1303_ri_admin の権限は「店舗オーナー」（編集可能店舗は連携店舗M13-03だけ）");
  await withAdminSession(browser, M1303_RI_ADMIN, async (page) => { await openEventCreate(page); });
});

defineSeed("S-M13-03-RI-CARD", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    notes.set("〔カードID-M1303-RI共有A〕", await カードを用意する(page, { 日本語名: "連携稲妻", 英語名: "RI Bolt", カードタイプ: "インスタント" }, issue));
    notes.set("〔カードID-M1303-RI共有B〕", await カードを用意する(page, { 日本語名: "連携島", 英語名: "RI Island", カードタイプ: "土地" }, issue));
    notes.set("〔カードID-M1303-RI共有C〕", await カードを用意する(page, { 日本語名: "連携否認", 英語名: "RI Negate", カードタイプ: "インスタント" }, issue));
  });
});

const RIイベント = (名日: string, 名英: string): EventInput => ({
  イベント名日: 名日, イベント名英: 名英, 店舗: M1303連携店舗, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "0",
});

/** 061: 日程0件のイベント（連携店舗）。日程の追加は、ケースの手順で行う */
defineSeed("S-M13-03-RI-EVENT-061", { needs: ["S-M13-03-RI-ADM"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, M1303_RI_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    notes.set("〔イベントID-M1303-RI001〕", await registerEvent(page, RIイベント(M1303RI名.追加001, M1303RI名.追加001英)));
    // 手順5「日程IDとして控える（〔日程ID-M1303-RI001〕）」の呼び名は、手順に「以下」が無いため基盤が事前準備で引いて止まる。実際の番号はケースの手順5で振られ、ケースは変数に控えて使う（この値は使わない）
    notes.setExtra("〔日程ID-M1303-RI001〕", "（手順5で控える）");
  });
  reportSeedIssue(seed.シードID, "イベント名に実行の印を付けた（日程は追加しない）");
});

defineSeed("S-M13-03-RI-DECK-062", { needs: ["S-M13-03-RI-ADM", "S-M13-03-RI-CARD"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 姓 = rc("検証M1303RI-002");
  await 本会員を作る(browser, { 姓, 名: "一郎", セイ: "ケンショウ", メイ: "イチロウ", 前半: "m1303ri-002", パスワード: "Passw0rd!M1303RI" });
  await withAdminSession(browser, M1303_RI_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const id = await registerEvent(page, RIイベント(M1303RI名.日付002, M1303RI名.日付002英));
    notes.set("〔イベントID-M1303-RI002〕", id);
    const 日程ID = await registerSchedule(page, id, {
      開始時間: "2026-12-20 10:00", 受付あり: true, 受付時間: { 開始: "09:00", 終了: "09:30" }, デッキ登録あり: false, オンライン受付: { 開始: "2026-10-01 00:00", 終了: "2026-11-30 00:00" },
    });
    notes.set("〔日程ID-M1303-RI002〕", 日程ID);
    const プレイヤーID = await プレイヤーIDを読む(page, 日程ID, 姓, seed.シードID);
    notes.set("〔デッキID-M1303-RI002〕", await 大会デッキを登録する(page, {
      プレイヤー検索語: 姓, プレイヤーID, プレイヤー名: M1303RI名.デッキのプレイヤー名002, イベント名: M1303RI名.日付002, 店舗: M1303連携店舗, 日程ID, 開催日: "2026/12/20",
      メイン: "4 連携稲妻\n20 連携島", サイド: "3 連携否認",
    }, issue));
  });
  issue(`会員のお名前(姓)「${姓}」・イベント名・デッキのプレイヤー名には実行の印を付けた。デッキのプレイヤーIDは、日程の新規申込登録画面のプレイヤー検索で読んだ（申込は登録していない）`);
});

// ---- 055: QK連携店舗の日程1件（2030-10-17 10:00・定員16・参加費500）のイベント ----
export const QK日程更新大会 = (): string => rc("QK日程更新大会-1303-002");
defineSeed("S-M13-03-QK-EVENT-055", { needs: ["S-M13-02-QK-ADM"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, QK1302_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const id = await registerEvent(page, {
      イベント名日: QK日程更新大会(), イベント名英: rc("QK Update 1303-002"), 店舗: QK連携店舗, フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "500",
    });
    notes.set("〔イベントID-M1303-QK002〕", id);
    notes.set("〔日程ID-M1303-QK002〕", await registerSchedule(page, id, { 開始時間: "2030-10-17 10:00", 受付あり: false, デッキ登録あり: false, 定員: "16", 参加費: "500" }));
  });
  reportSeedIssue(seed.シードID, "イベント名には実行の印を付けた（「イベント名に〜を含むイベントはこの1件だけ」を印で満たす）");
});
