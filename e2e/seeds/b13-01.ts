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
import { Browser, test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { cronの予定 } from "../lib/batch_server";
import path from "node:path";
import { 記録の場所, 記録を新しく作る, 記録を読む, 記録を書く } from "../lib/cron_wait";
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
import { B1301のDBの今, B1301の作成日時を前にする, B1301の支払番号を書く, B1301の申込, B1301の申込済みの履歴を外す, B1301の申込の履歴 } from "../db/b13_01";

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
  if (手で流す実行か()) {
    reportSeedIssue(seed.シードID, `バッチ設定・実行コンソール設定・アプリケーション設定は書き換えない（共有の開発環境）。正本の「手動起動できることを確認する」は、バッチサーバー（開発環境と同じ DB）で bin/console ${B1301_COMMAND} を`
      + `引数なしで1回だけ手で流せること（e2e/lib/batch_server.ts の許すコマンド。依頼者 2026-12-10「良い」）に読み替えた。cron の行（${行[0].split(" ").slice(0, 5).join(" ")}。10分ごと・引数なし）は読むだけで、`
      + "cron の回が終わった直後の間に流す（5分のロックがあり、cron の回と重なると何もせず終わる）。参照先は開発環境の DB（専用試験DBではない）で、実行中件数は0にしない（ほかの方の決済中の申込も照会の対象になる）。"
      + "SP.LINKS の取引照会の接続先は今の開発環境の設定のまま（試験環境（実物）への切り替えはしない。照会はいつも保留の応答になる。review/B13-01_batch_2026-12-06.md）");
    return;
  }
  reportSeedIssue(seed.シードID, `バッチ設定・実行コンソール設定・アプリケーション設定は書き換えず（共有の開発環境）、バッチは手で起動しない。バッチサーバーの cron（${行[0].split(" ").slice(0, 5).join(" ")}。10分ごと・引数なし）が流すのを待つ（依頼者 2026-12-03）。`
    + "SP.LINKS の取引照会の接続先は今の開発環境の設定のまま（照会はいつも保留の応答になる）。参照先の DB は開発環境の DB（専用試験DBではない）。実行中の件数は確かめず、cron の回の記録で回を見る");
});

/** 会員B（S-B13-01-FGMEMBER。045 の2件目の申込者）。手で流す 038・039・045 の実行でだけ作る */
export const 会員B = { 姓: "試験", 名: rc("B1301-FGSHARE-B"), セイ: "シケン", メイ: "ビー" };
export const 会員Bのお名前 = () => `${会員B.姓} ${会員B.名}`;

/** バッチを手で流すケース（依頼者 2026-12-10「良い」）。3件の申込をまとめて作り、1回だけ流した結果を3件で使う */
export const B1301_手で流す号 = ["038", "039", "045"] as const;
const 今のケースの号 = (): string => /^IT-B13-01-(\d{3}) /.exec(test.info().title)?.[1] ?? "";
const 手で流す実行か = (): boolean => (B1301_手で流す号 as readonly string[]).includes(今のケースの号());

/**
 * 手で流す実行で登録した会員（お名前とメールアドレス）。起動（process.ppid）ごとのファイル .runs/b1301_hand/hand_members_<起動のPID>.json に残す。
 * ワーカーが起こし直されると共有シードを作り直し、実行の印も変わる（同じメールアドレスは2度登録できず、先に作った申込は前の印の会員のもの）。
 * そのため、同じ起動で登録済みの会員は登録し直さず、残したお名前を使う。
 */
export type 手の会員 = { お名前: string; メール: string };
type 手の会員の記録 = { 起動のPID: number; A?: 手の会員; B?: 手の会員 };
const 手の会員のファイル = () => path.join(記録の場所("b1301_hand"), `hand_members_${process.ppid}.json`);
export function B1301の手の会員(): 手の会員の記録 {
  const r = 記録を読む<手の会員の記録>(手の会員のファイル());
  return r && r.起動のPID === process.ppid ? r : { 起動のPID: process.ppid };
}

/** フロントの会員情報登録画面で1人登録する（1人ごとに別のブラウザセッション。登録するとそのセッションはログインした状態になり、次の登録画面が開かない） */
async function 会員を登録する(browser: Browser, v: { 姓: string; 名: string; セイ: string; メイ: string }, メール: string, パスワード: string): Promise<void> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), { ...v, メール, パスワード });
  } finally {
    await context.close();
  }
}

defineSeed("S-B13-01-FGMEMBER", async ({ browser, seed }) => {
  if (!手で流す実行か()) {
    await 会員を登録する(browser, 会員A, `fgb1301-share-a-${RUN_MARK.toLowerCase()}@example.test`, "Passw0rd-FGB1301SHAREA");
    reportSeedIssue(seed.シードID, `会員Aのお名前は「${会員Aのお名前()}」、メールアドレスは「fgb1301-share-a-（実行の印）@example.test」（同じ値は2度登録できないので実行の印を付けた）。`
      + "会員B（試験 B1301-FGSHARE-B）は 041〜043 が使わないので作っていない");
    return;
  }
  const r = B1301の手の会員();
  const 済み = [r.A ? "会員A" : "", r.B ? "会員B" : ""].filter(Boolean);
  if (!r.A) {
    const m = `fgb1301-share-a-${RUN_MARK.toLowerCase()}@example.test`;
    await 会員を登録する(browser, 会員A, m, "Passw0rd-FGB1301SHAREA");
    r.A = { お名前: 会員Aのお名前(), メール: m };
    記録を書く(手の会員のファイル(), r);
  }
  if (!r.B) {
    const m = `fgb1301-share-b-${RUN_MARK.toLowerCase()}@example.test`;
    await 会員を登録する(browser, 会員B, m, "Passw0rd-FGB1301SHAREB");
    r.B = { お名前: 会員Bのお名前(), メール: m };
    記録を書く(手の会員のファイル(), r);
  }
  reportSeedIssue(seed.シードID, `会員Aのお名前は「${r.A.お名前}」、会員Bのお名前は「${r.B.お名前}」。メールアドレスは「fgb1301-share-a-（実行の印）@example.test」「fgb1301-share-b-（実行の印）@example.test」`
    + "（同じ値は2度登録できないので実行の印を付けた。1人ずつ別のブラウザセッションで登録した）"
    + (済み.length ? `。${済み.join("・")}は、同じ実行の先のケースで登録したものを使った（ワーカーが起こし直されると実行の印が変わるので、印は先のケースのもの）` : ""));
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
    if (d.決済中にする) 申込済みの履歴を外して確かめる(made.申込ID, RUN_MARK);
    const 後 = B1301の申込(made.申込ID);
    const 今 = B1301のDBの今();
    const 状況 = d.決済中にする ? "決済中" : "申込済み";
    if (後.申込状況 !== 状況) throw new Error(`申込 ${made.申込ID} の申込状況が「${後.申込状況}」（${状況}のはず）`);
    if ((後.支払番号 ?? null) !== 支払番号) throw new Error(`申込 ${made.申込ID} の支払番号が「${後.支払番号}」（${支払番号 ?? "未登録"}のはず）`);
    reportSeedIssue(seed.シードID, `イベント名は「${名}」（実行の印つき）、店舗は本店（${本店の店名DB()}）。日程の開始時間は ${翌日()} 10:00（ケース開始日の翌日）。イベント申込登録の検索に出るように、日程はオンライン受付あり（${今日()} 00:00〜${翌日()} 00:00）にした（正本に記載なし）。`
      + `申込は本店を編集できる試験管理者で登録し、${d.決済中にする ? "イベント申込詳細・編集画面で申込状況を「決済中」に変えた（登録の時点で付く申込済みの履歴は、E2E の申込の行だけ DB で決済中の履歴にした。バッチは申込済みの履歴がある申込を照会の前に外すため。正本の決済中の申込は一度も申込済みになっていないもの）。" : "申込状況は登録時の値（申込済み）のまま。"}`
      + `支払番号${支払番号 ? `は正本の「FGB1301-${d.号}-PAY」に実行の印を付けた「${支払番号}」を` : "は未登録（画面の登録のあとの値: " + (登録直後.支払番号 ?? "未登録") + "）で、"}`
      + `${d.作成日時を40分前にする ? "作成日時は DB の今の時刻の40分前に、" : "作成日時は登録したときのまま、"}E2E が作った申込の行だけ DB で書いた。`
      + `準備を終えた時点（DB の時刻 ${今.文}）で、申込状況 ${後.申込状況}・支払番号 ${後.支払番号 ?? "未登録"}・作成日時 ${後.作成日時}（${後.作成からの分} 分前）`);
    準備.set(d.号, { 号: d.号, イベント名: 名, イベントID: made.イベントID, 日程ID: made.日程ID, 申込ID: made.申込ID, 支払番号, 作り終えたms: 今.ms, 作り終えた: 今.文 });
  });
}

申込シード("S-B13-01-FGRECENT-041", { 号: "041", 決済中にする: true, 支払番号: true, 作成日時を40分前にする: false });
申込シード("S-B13-01-FGNOPAY-042", { 号: "042", 決済中にする: true, 支払番号: false, 作成日時を40分前にする: true });
申込シード("S-B13-01-FGSTATUS-043", { 号: "043", 決済中にする: false, 支払番号: true, 作成日時を40分前にする: true });

// ---------------------------------------------------------------- バッチを手で流す 038・039・045（依頼者 2026-12-10「良い」）

/**
 * 手で流すケースの申込（3件のケースで4件）。どのケースのシードが先に作られても、最初のシードが3件のケースの申込をまとめて作る
 * （バッチは1回だけ流し、3件のケースがその結果を使う。spec/b13/b13-01-hand.spec.ts）。
 * 作成日時はここでは書かない（cron の回が先に照会しないよう、流す直前に40分前にする）。
 * ワーカーが起こし直されても作り直さないよう、起動（process.ppid）ごとのファイル .runs/b1301_hand/apps_<起動のPID>.json に残す。
 */
export type B1301の手の申込 = { 号: string; イベント名: string; イベントID: string; 日程ID: string; 申込ID: string[]; 申込者: string[]; 支払番号: string; 印: string };
export type B1301の手の準備 = { 起動のPID: number; 段階: "作成中" | "作成済み"; 作成開始: string; 作成完了?: string; 申込: B1301の手の申込[] };
export const B1301_手の置き場 = 記録の場所("b1301_hand");
const 手の準備のファイル = () => path.join(B1301_手の置き場, `apps_${process.ppid}.json`);

export function B1301の手の準備を読む(): B1301の手の準備 | null {
  const r = 記録を読む<B1301の手の準備>(手の準備のファイル());
  return r && r.起動のPID === process.ppid ? r : null;
}

/**
 * 管理画面で登録した申込には登録の時点で「申込済み」の履歴が付き、決済処理中チェックは申込済みの履歴がある申込を照会の前に外す
 * （ee PaymentStatusCheckAction の「イベント申込履歴の重複チェック」）。正本の「決済中の申込」はフロントのクレジット決済の途中の申込
 * （一度も申込済みになっていない）なので、E2E が作った申込の申込済みの履歴だけ DB で決済中の履歴にする（2026-12-11。前は付いたままで照会されなかった）
 */
function 申込済みの履歴を外して確かめる(申込ID: string, 印: string): void {
  B1301の申込済みの履歴を外す(申込ID, 印);
  const 履歴 = B1301の申込の履歴(申込ID);
  if (履歴.includes("申込済み")) throw new Error(`申込 ${申込ID} の履歴に申込済みが残っている（${履歴.join("→")}）`);
}

async function 手の申込を作る(browser: Browser, 号: string, 申込者: string[]): Promise<B1301の手の申込> {
  const 名 = rc(`FGB1301-${号}-EVT`);
  const 支払番号 = rc(`FGB1301-${号}-PAY`);
  const made = await withAdminSession(browser, B1301_ADMIN, async (page) => {
    const イベントID = await registerEvent(page, {
      イベント名日: 名, イベント名英: `Seed B1301 ${号} ${RUN_MARK}`, 店舗: 本店の店名DB(), フォーマット: ["スタンダード"], ルール適用度: "初心者歓迎", 公開状態: "公開", 定員: "16", 参加費: "0",
    });
    const 日程ID = await registerSchedule(page, イベントID, {
      開始時間: `${翌日()} 10:00`, 受付あり: true, 受付時間: { 開始: "09:00", 終了: "09:30" }, デッキ登録あり: false, 公開状態: "公開",
      // イベント申込登録（新規申込）の検索に出るのは、オンライン受付ありの日程を持つイベントだけ（DtbEventRepository::getQueryBuilderByEntryRegistrationSearchData）
      オンライン受付: { 開始: `${今日()} 00:00`, 終了: `${翌日()} 00:00` },
    });
    const 申込ID: string[] = [];
    for (const 人 of 申込者) {
      const id = await 申込を登録する(page, 名, 日程ID, 人);
      await 申込状況を変える(page, id, "決済中");
      申込ID.push(id);
    }
    return { イベントID, 日程ID, 申込ID };
  });
  for (const id of made.申込ID) {
    B1301の支払番号を書く(id, 支払番号, RUN_MARK);
    申込済みの履歴を外して確かめる(id, RUN_MARK);
    const 後 = B1301の申込(id);
    if (後.申込状況 !== "決済中") throw new Error(`申込 ${id} の申込状況が「${後.申込状況}」（決済中のはず）`);
    if (後.支払番号 !== 支払番号) throw new Error(`申込 ${id} の支払番号が「${後.支払番号}」（${支払番号} のはず）`);
  }
  // 印: イベント名に付けた実行の印（ワーカーが起こし直されると RUN_MARK が変わるので、DB へ書くときはこの印で持ち主を確かめる）
  return { 号, イベント名: 名, イベントID: made.イベントID, 日程ID: made.日程ID, 申込ID: made.申込ID, 申込者, 支払番号, 印: RUN_MARK };
}

/** 3件のケースの申込を用意する（同じ起動で作り済みならそれを使う） */
async function 手の準備を用意する(browser: Browser): Promise<{ r: B1301の手の準備; 今回作った: boolean }> {
  const 前 = B1301の手の準備を読む();
  if (前?.段階 === "作成済み") return { r: 前, 今回作った: false };
  if (前) throw new Error(`同じ起動の前のワーカーが、手で流すケースの申込を作る途中で止まった（${手の準備のファイル()}）。作り直すと重なるので止める`);
  const 会員 = B1301の手の会員();
  if (!会員.A || !会員.B) throw new Error("手で流すケースの会員A・会員Bが登録されていない（S-B13-01-FGMEMBER）");
  const r: B1301の手の準備 = { 起動のPID: process.ppid, 段階: "作成中", 作成開始: new Date().toISOString(), 申込: [] };
  if (!記録を新しく作る(手の準備のファイル(), r)) {
    const x = B1301の手の準備を読む();
    if (x?.段階 === "作成済み") return { r: x, 今回作った: false };
    throw new Error(`手で流すケースの申込の記録 ${手の準備のファイル()} がもうある（作る途中）。作り直さない`);
  }
  await 試験管理者を用意する(browser);
  for (const 号 of B1301_手で流す号) {
    r.申込.push(await 手の申込を作る(browser, 号, 号 === "045" ? [会員.A.お名前, 会員.B.お名前] : [会員.A.お名前]));
    記録を書く(手の準備のファイル(), r);
  }
  r.段階 = "作成済み";
  r.作成完了 = new Date().toISOString();
  記録を書く(手の準備のファイル(), r);
  return { r, 今回作った: true };
}

function defineB1301HandSeed(seedId: string, 号: "038" | "039" | "045"): void {
  defineSeed(seedId, { needs: ["S-B13-01-FGMEMBER"] }, async ({ browser, notes, seed }) => {
    if (!手で流す実行か()) throw new Error(`${seedId} は手で流すケース（${B1301_手で流す号.join("・")}）のシード（今は ${test.info().title.split(" ")[0]}）`);
    const { r, 今回作った } = await 手の準備を用意する(browser);
    const a = r.申込.find((x) => x.号 === 号);
    if (!a) throw new Error(`手で流すケースの申込の記録に ${号} が無い`);
    notes.set(`〔イベントID-B1301-${号}〕`, a.イベントID);
    if (号 === "045") {
      notes.set("〔申込ID-B1301-045A〕", a.申込ID[0]);
      notes.set("〔申込ID-B1301-045B〕", a.申込ID[1]);
    } else notes.set(`〔申込ID-B1301-${号}〕`, a.申込ID[0]);
    const 今 = a.申込ID.map((id) => B1301の申込(id));
    reportSeedIssue(seed.シードID, `イベント名は「${a.イベント名}」（実行の印つき）、店舗は本店（${本店の店名DB()}）。日程の開始時間は ${翌日()} 10:00（ケース開始日の翌日）。イベント申込登録の検索に出るように、`
      + `日程はオンライン受付あり（${今日()} 00:00〜${翌日()} 00:00）にした（正本に記載なし）。申込は本店を編集できる試験管理者で登録し、イベント申込詳細・編集画面で申込状況を「決済中」に変えた（登録の時点で付く申込済みの履歴は、E2E の申込の行だけ DB で決済中の履歴にした。バッチは申込済みの履歴がある申込を照会の前に外すため。正本の決済中の申込は一度も申込済みになっていないもの）`
      + `（${a.申込ID.map((id, i) => `申込ID ${id}・申込者「${a.申込者[i]}」`).join("、")}）。支払番号は正本の「FGB1301-${号}-PAY」に実行の印を付けた「${a.支払番号}」を、E2E が作った申込の行だけ DB で書いた。`
      + "作成日時は、ここでは書かず、バッチを手で流す直前に DB の今の時刻の40分前にする（cron の回は10分ごとに同じ条件で照会するので、先に cron の回が照会しないように）");
    reportSeedIssue(seed.シードID, (今回作った ? `手で流す ${B1301_手で流す号.join("・")} の3件のケースの申込（${r.申込.map((x) => `${x.号}=${x.申込ID.join("・")}`).join("、")}）を、このシードでまとめて作った`
      : `手で流す3件のケースの申込は、同じ実行の先のケースのシードがまとめて作ったもの（${r.作成完了} に作り終えた）を使った`)
      + `（バッチは1回だけ流し、3件のケースがその結果を使う）。今の申込: ${今.map((x) => `${x.申込ID}=${x.申込状況}・${x.支払番号 ?? "未登録"}・作成 ${x.作成日時}`).join("、")}`);
  });
}

defineB1301HandSeed("S-B13-01-FGEXIT-038", "038");
defineB1301HandSeed("S-B13-01-FGMSG-039", "039");
defineB1301HandSeed("S-B13-01-FGSAMEMSG-045", "045");

/**
 * ケースの終わりに、E2E が作った決済中の申込を、イベント申込詳細・編集画面で「申込済み」に戻す（2026-12-11）。
 * 申込済みの履歴を外した決済中の申込は、作成から30分を過ぎると cron の回（10分ごと）が毎回照会し、開発環境では保留の通知メールに毎回載るため。
 * 削除済み・決済中でない申込は触らない。戻せなかったときは止めずに、その旨を返す（注記に残す）。
 */
export async function B1301の申込を申込済みに戻す(browser: Browser, 申込ID: string[]): Promise<string> {
  const 戻す = 申込ID.filter((id) => { const a = B1301の申込(id); return a.申込状況 === "決済中" && !a.削除; });
  if (!戻す.length) return `後片付け: 申込 ${申込ID.join("・")} は決済中でないか削除済みなので、そのままにした`;
  try {
    await withAdminSession(browser, B1301_ADMIN, async (page) => {
      for (const id of 戻す) await 申込状況を変える(page, id, "申込済み");
    });
    const 後 = 戻す.map((id) => `${id}=${B1301の申込(id).申込状況}`);
    return `後片付け: 確かめを終えたあと、E2E が作った決済中の申込をイベント申込詳細・編集画面で「申込済み」に戻した（${後.join("、")}。cron の回が照会し続けないように）`;
  } catch (e) {
    return `後片付け: 申込 ${戻す.join("・")} を「申込済み」に戻せなかった（${String((e as Error).message ?? e).slice(0, 200)}）。決済中のまま残っている`;
  }
}
