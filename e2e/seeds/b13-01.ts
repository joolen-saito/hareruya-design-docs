/**
 * B13-01 決済処理中チェックバッチのシード（cron の回を待つ形。041〜043）。正本: cases/B13-01_seed_data.tsv
 *
 * - S-B13-01-FGENV（バッチ設定・実行コンソール・アプリの設定で手で起動できるようにする）は行わない。設定は共有の開発環境で全員に効くので書き換えず、
 *   バッチサーバーの cron（10分ごと。bin/console eccube:payment-status-check）が流すのを待つ（依頼者 2026-12-03「cron にあるバッチは手で流さず、
 *   データを作って cron のあとに確かめる」）。crontab の行があることだけを読んで確かめる（読むだけ）。
 *   SP.LINKS の取引照会の接続先は今の開発環境の設定のまま（照会はいつも保留になる。review/B13-01_batch_2026-12-06.md）。
 * - S-B13-01-FGMEMBER: 会員はフロントの会員情報登録画面で登録する（依頼者決定 2026-10-31）。お名前の名とメールアドレスには実行の印を付ける
 *   （同じメールアドレスは2度登録できない。依頼者決定 2026-10-28）。041〜043 が使うのは会員Aだけなので、会員Bは作らない（注記に残す）。
 * - イベントは本店。全権限の管理者（SETUP_ADMIN）は編集可能店舗を持たずイベントの店舗を選べないので、本店を所属・編集可能店舗とする
 *   試験管理者（決まった印で1度だけ作って使い回す）で登録する。
 * - 申込の支払番号・作成日時は画面で決められないので、E2E が作った申込の行だけ DB で書く（db/b13_01.ts。依頼者決定 2026-11-10）。
 */
import { Browser } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { cronの予定 } from "../lib/batch_server";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { Account, hideDebugToolbar, withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { registerEvent } from "../pages/admin/event";
import { ensureMemberFixed } from "../pages/admin/member";
import { 申込を登録する, 申込状況を変える } from "../pages/admin/m13_06_entry_list";
import { 本店の店名DB } from "../pages/admin/reuse_store";
import { registerSchedule } from "../pages/admin/schedule";
import { registerFrontMember } from "../pages/front/member_entry";
import { B1301のDBの今, B1301の作成日時を前にする, B1301の支払番号を書く, B1301の申込 } from "../db/b13_01";

export const B1301_COMMAND = "eccube:payment-status-check";
export const B1301_ADMIN: Account = { loginId: rcFixed("b1301_admin").toLowerCase(), password: "Passw0rd!B1301adm" };

/** 会員A（S-B13-01-FGMEMBER）。プレイヤー検索はお名前（姓 名）で行う */
export const 会員A = { 姓: "試験", 名: rc("B1301-FGSHARE-A"), セイ: "シケン", メイ: "エー" };
export const 会員Aのお名前 = () => `${会員A.姓} ${会員A.名}`;

/** 準備を終えた申込（ケースが読む）。作り終えた時刻は DB の時刻 */
export type B1301の準備 = { 号: string; イベント名: string; イベントID: string; 日程ID: string; 申込ID: string; 支払番号: string | null; 作り終えたms: number; 作り終えた: string };
const 準備 = new Map<string, B1301の準備>();
export function B1301の準備(号: string): B1301の準備 {
  const s = 準備.get(号);
  if (!s) throw new Error(`B13-01 ${号} のシードの準備が無い（シードが作られていない）`);
  return s;
}

defineSeed("S-B13-01-FGENV", async ({ seed }) => {
  const 行 = cronの予定(B1301_COMMAND);
  if (行.length !== 1) throw new Error(`バッチサーバーの crontab に ${B1301_COMMAND} の行が ${行.length} 行ある（1行のはず）。cron の回を待てない`);
  reportSeedIssue(seed.シードID, `バッチ設定・実行コンソール設定・アプリケーション設定は書き換えず（共有の開発環境）、バッチは手で起動しない。バッチサーバーの cron（${行[0].split(" ").slice(0, 5).join(" ")}。10分ごと・引数なし）が流すのを待つ（依頼者 2026-12-03）。`
    + "SP.LINKS の取引照会の接続先は今の開発環境の設定のまま（照会はいつも保留の応答になる）。参照先の DB は開発環境の DB（専用試験DBではない）。実行中の件数は確かめず、cron の回の記録で回を見る");
});

defineSeed("S-B13-01-FGMEMBER", async ({ browser, seed }) => {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), { ...会員A, メール: `fgb1301-share-a-${RUN_MARK.toLowerCase()}@example.test`, パスワード: "Passw0rd-FGB1301SHAREA" });
  } finally {
    await context.close();
  }
  reportSeedIssue(seed.シードID, `会員Aのお名前は「${会員Aのお名前()}」、メールアドレスは「fgb1301-share-a-（実行の印）@example.test」（同じ値は2度登録できないので実行の印を付けた）。`
    + "会員B（試験 B1301-FGSHARE-B）は 041〜043 が使わないので作っていない");
});

async function 試験管理者を用意する(browser: Browser): Promise<void> {
  const 本店 = 本店の店名DB();
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await ensureMemberFixed(page, {
      名前: rcFixed("B13-01試験管理者"), 所属店舗: 本店, ログインID: B1301_ADMIN.loginId, メールアドレス: "b1301_admin-e2e@example.test",
      パスワード: B1301_ADMIN.password, 権限: "システム管理者", デフォルト検索表示店舗: 本店, 編集可能店舗: [本店],
    });
  });
}

/** 日本時間の今日・翌日の「YYYY-MM-DD」 */
const 今日 = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const 翌日 = (): string => new Date(Date.now() + 9 * 3600_000 + 24 * 3600_000).toISOString().slice(0, 10);

type 定め = { 号: string; 決済中にする: boolean; 支払番号: boolean; 作成日時を40分前にする: boolean };

function 申込シード(seedId: string, d: 定め): void {
  defineSeed(seedId, { needs: ["S-B13-01-FGMEMBER"] }, async ({ browser, notes, seed }) => {
    await 試験管理者を用意する(browser);
    const 名 = rc(`FGB1301-${d.号}-EVT`);
    const 支払番号 = d.支払番号 ? rc(`FGB1301-${d.号}-PAY`) : null;
    const made = await withAdminSession(browser, B1301_ADMIN, async (page) => {
      const イベントID = await registerEvent(page, {
        イベント名日: 名, イベント名英: `Seed B1301 ${d.号} ${RUN_MARK}`, 店舗: 本店の店名DB(), フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "0",
      });
      const 日程ID = await registerSchedule(page, イベントID, {
        開始時間: `${翌日()} 10:00`, 受付あり: true, 受付時間: { 開始: "09:00", 終了: "09:30" }, デッキ登録あり: false, 公開状態: "公開",
        // イベント申込登録（新規申込）の検索に出るのは、オンライン受付ありの日程を持つイベントだけ（DtbEventRepository::getQueryBuilderByEntryRegistrationSearchData）
        オンライン受付: { 開始: `${今日()} 00:00`, 終了: `${翌日()} 00:00` },
      });
      const 申込ID = await 申込を登録する(page, 名, 日程ID, 会員Aのお名前());
      if (d.決済中にする) await 申込状況を変える(page, 申込ID, "決済中");
      return { イベントID, 日程ID, 申込ID };
    });
    notes.set(`〔イベントID-B1301-${d.号}〕`, made.イベントID);
    notes.set(`〔申込ID-B1301-${d.号}〕`, made.申込ID);
    const 登録直後 = B1301の申込(made.申込ID);
    // 支払番号: 041・043 は書く。042 は未登録（画面の登録で入っていれば空にする）
    if (支払番号) B1301の支払番号を書く(made.申込ID, 支払番号, RUN_MARK);
    else if (登録直後.支払番号 !== null) B1301の支払番号を書く(made.申込ID, null, RUN_MARK);
    if (d.作成日時を40分前にする) B1301の作成日時を前にする(made.申込ID, 40, RUN_MARK);
    const 後 = B1301の申込(made.申込ID);
    const 今 = B1301のDBの今();
    const 状況 = d.決済中にする ? "決済中" : "申込済み";
    if (後.申込状況 !== 状況) throw new Error(`申込 ${made.申込ID} の申込状況が「${後.申込状況}」（${状況}のはず）`);
    if ((後.支払番号 ?? null) !== 支払番号) throw new Error(`申込 ${made.申込ID} の支払番号が「${後.支払番号}」（${支払番号 ?? "未登録"}のはず）`);
    reportSeedIssue(seed.シードID, `イベント名は「${名}」（実行の印つき）、店舗は本店（${本店の店名DB()}）。日程の開始時間は ${翌日()} 10:00（ケース開始日の翌日）。イベント申込登録の検索に出るように、日程はオンライン受付あり（${今日()} 00:00〜${翌日()} 00:00）にした（正本に記載なし）。`
      + `申込は本店を編集できる試験管理者で登録し、${d.決済中にする ? "イベント申込詳細・編集画面で申込状況を「決済中」に変えた。" : "申込状況は登録時の値（申込済み）のまま。"}`
      + `支払番号${支払番号 ? `は正本の「FGB1301-${d.号}-PAY」に実行の印を付けた「${支払番号}」を` : "は未登録（画面の登録のあとの値: " + (登録直後.支払番号 ?? "未登録") + "）で、"}`
      + `${d.作成日時を40分前にする ? "作成日時は DB の今の時刻の40分前に、" : "作成日時は登録したときのまま、"}E2E が作った申込の行だけ DB で書いた。`
      + `準備を終えた時点（DB の時刻 ${今.文}）で、申込状況 ${後.申込状況}・支払番号 ${後.支払番号 ?? "未登録"}・作成日時 ${後.作成日時}（${後.作成からの分} 分前）`);
    準備.set(d.号, { 号: d.号, イベント名: 名, イベントID: made.イベントID, 日程ID: made.日程ID, 申込ID: made.申込ID, 支払番号, 作り終えたms: 今.ms, 作り終えた: 今.文 });
  });
}

申込シード("S-B13-01-FGRECENT-041", { 号: "041", 決済中にする: true, 支払番号: true, 作成日時を40分前にする: false });
申込シード("S-B13-01-FGNOPAY-042", { 号: "042", 決済中にする: true, 支払番号: false, 作成日時を40分前にする: true });
申込シード("S-B13-01-FGSTATUS-043", { 号: "043", 決済中にする: false, 支払番号: true, 作成日時を40分前にする: true });
