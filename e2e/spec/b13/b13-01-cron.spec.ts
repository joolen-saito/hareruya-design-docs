/**
 * B13-01 決済処理中チェックバッチ（cron の回を待つ形）。正本: cases/B13-01_test_cases.tsv
 * 実装したのは 041・042・043（seeds/b13-01.ts）。どれも「バッチが流れても申込状況が変わらない」ことを確かめるケース。
 *
 * - 正本の「バッチB13-01を入力引数を指定せず起動する」は、バッチサーバーの cron（10分ごと。bin/console eccube:payment-status-check）が
 *   流すのを待つことに読み替える（依頼者 2026-12-03。E2E からはバッチを流さない）。回の開始・終了は /var/log/cron の CMD・CMDEND の行（読むだけ）。
 * - 開発環境では SP.LINKS の取引照会がいつも保留の応答になり（review/B13-01_batch_2026-12-06.md）、照会された申込も状況が変わらない。
 *   状況が変わらないことだけでは「照会の対象にならなかった」ことを示せないので、その回のアプリのログ（バッチサーバーの var/log の
 *   「決済処理中チェックが完了しました」の行。照会した支払番号ごとに「保留（決済番号：…）」が並ぶ。読むだけ）に、
 *   この申込の支払番号が無いことも確かめる（正本の外の補い）。照会の結果を通知するメールは、通知先（全員が使う設定）が空で送られない。
 * - 対象の条件（新しいアプリ）: 申込状況が決済中・作成から30分を過ぎた・支払番号がある・削除されていない申込
 *   （ec-cube-enterprise DtbEventEntryRepository::getBeforeMinutesEntry・PaymentStatusCheckAction）。
 * 書いていないもの: 037・040・044（取引の無い申込の削除。照会がいつも保留になる）、038・039・045（実行コンソールの終了コード・出力。cron の回は出力が残らない。依頼者 2026-12-10「良い」で手で流す形にした: spec/b13/b13-01-hand.spec.ts）、
 * 001〜036（参照先を専用試験DBにする・接続先の切り替え・手で起動する前提。review/not_runnable_vague_rows_2026-12-10.tsv）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行, アプリのログの完了の行, type アプリのログの行 } from "../../lib/batch_server";
import { loginAdmin } from "../../lib/session";
import { B1301の申込 } from "../../db/b13_01";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { EntryListPage, type 結果の行 } from "../../pages/admin/m13_06_entry_list";
import { B1301_ADMIN, B1301_COMMAND, B1301の準備, B1301の申込を申込済みに戻す, type B1301の準備 as 準備 } from "../../seeds/b13-01";
import "../../seeds/b13-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 分 = 60_000;
const 日本時間 = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
const 日本時間の日 = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** 合否を付けずに止める */
function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（合否を付けない。流し直す）`);
}

type 回の結果 = { 回: cronの回; ログ: アプリのログの行 | null; 保留の支払番号: string[]; 内訳: string };

/** 手順1: 準備を終えたあとの最初の cron の回が流れ終えるまで待ち（最長13分）、その回のアプリのログの完了の行を読む */
async function 次の回を待つ(ctx: CaseCtx, s: 準備): Promise<回の結果> {
  supplement("正本の「バッチB13-01「決済処理中チェックバッチ」を入力引数を指定せず起動する」は、バッチサーバーの cron（10分ごと・引数なし。"
    + "bin/console eccube:payment-status-check）が流すのを待つことに読み替えた（依頼者 2026-12-03）。回の開始・終了は /var/log/cron の CMD・CMDEND の行（読むだけ）で見た。E2E からはバッチを流さない");
  const 上限 = Date.now() + 13 * 分;
  let 回: cronの回[] = [];
  for (;;) {
    回 = cronの実行(B1301_COMMAND, s.作り終えたms + 1000);
    if (回.some((r) => r.終了ms !== null)) break;
    if (Date.now() > 上限) 未判定(`準備を終えた ${s.作り終えた} のあと13分たっても、cron の決済処理中チェックの回が流れ終えていない（${回.map((r) => `${r.開始} 始まり`).join("・") || "記録なし"}）`);
    await sleep(30_000);
  }
  const r = 回.find((v) => v.終了ms !== null)!;
  // アプリのログは回の終わりに書かれる。書き終わりを少し待つ
  let ログ: アプリのログの行 | null = null;
  for (let i = 0; i < 6 && !ログ; i++) {
    const 行 = アプリのログの完了の行(B1301_COMMAND, 日本時間の日(r.開始ms));
    ログ = 行.find((l) => l.時刻ms >= r.開始ms - 5_000 && l.時刻ms <= (r.終了ms ?? r.開始ms) + 60_000) ?? null;
    if (!ログ) await sleep(10_000);
  }
  const 保留の支払番号 = ログ ? [...ログ.本文.matchAll(/(?:保留|削除|エラー)（決済番号：([^）]*)）/g)].map((m) => m[1]) : [];
  const 内訳 = ログ ? (/(対象：\d+件、更新：\d+件、保留：\d+件、削除：\d+件、エラー：\d+件)/.exec(ログ.本文)?.[1] ?? "（内訳が読めない）") : "（完了の行が無い）";
  await 読み取った内容を出す(ctx.page, "cron の決済処理中チェックの実行", `準備を終えた ${s.作り終えた}（DB の時刻）のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）と、`
    + "その回のアプリのログの完了の行（バッチサーバーの var/log の site-<日>.log。読むだけ）。照会した支払番号は、ほかの方の申込のものを含むので件数だけ出す", [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）"], 行: 回.slice(0, 5).map((v, i) => [i + 1, v.開始, v.終了 ?? "（流れている途中）"]) },
    { 見出し: ["ログの時刻", "内訳", "照会した支払番号の数", `この申込の支払番号（${s.支払番号 ?? "未登録"}）が載っているか`],
      行: [[ログ?.時刻 ?? "（無い）", 内訳, 保留の支払番号.length, s.支払番号 ? (保留の支払番号.includes(s.支払番号) ? "載っている" : "載っていない") : "（支払番号が無い）"]] },
  ]);
  if (!ログ) 未判定(`cron の回 ${r.開始}〜${r.終了} の、アプリのログの完了の行が読めない`);
  note(`cron の回 ${r.開始}〜${r.終了}。アプリのログ ${ログ.時刻}: ${内訳}`);
  return { 回: r, ログ, 保留の支払番号, 内訳 };
}

/** 手順2: 管理画面のイベント申込一覧でイベント名を検索する（店舗・開始時間の条件は空） */
async function 申込一覧で検索する(ctx: CaseCtx, s: 準備): Promise<結果の行[]> {
  await loginAdmin(ctx.page, B1301_ADMIN);
  const list = new EntryListPage(ctx.page);
  await list.開く();
  await list.検索種別("イベント申込を検索").check();
  await list.イベント名.fill(s.イベント名);
  await list.店舗を選ぶ([]);
  await list.開始時間を空にする();
  await list.検索する();
  supplement("正本の「イベント申込一覧でイベント名を検索する」は、店舗と開始時間（初期値は画面を開いた日）の条件を空にして検索した（日程の開始時間はケース開始日の翌日）");
  return list.行を読む();
}

/** 申込の DB の行を出す（読むだけ） */
async function 申込を出す(ctx: CaseCtx, s: 準備, 題: string): Promise<ReturnType<typeof B1301の申込>> {
  const a = B1301の申込(s.申込ID);
  await 読み取った内容を出す(ctx.page, 題, `申込ID ${s.申込ID}（読むだけ。日時は日本時間）`, [
    { 見出し: ["申込ID", "イベント名", "申込状況", "支払番号", "作成日時", "作成からの分", "削除"], 行: [[a.申込ID, a.イベント名, a.申込状況, a.支払番号 ?? "（未登録）", a.作成日時, a.作成からの分, a.削除 ?? "（削除されていない）"]] },
  ]);
  return a;
}

const 申込状況の欄 = (r: 結果の行 | undefined) => (r?.申込欄.split("\n")[1] ?? "").trim();

/** 手順1・2（バッチの回を待ち、イベント申込一覧で検索する）。期待結果はケースの中で確かめる */
async function 手順(ctx: CaseCtx, no: string): Promise<{ s: 準備; x: 回の結果; rows: 結果の行[] }> {
  test.setTimeout(40 * 分);
  const s = B1301の準備(no);
  let x!: 回の結果;
  let rows: 結果の行[] = [];
  await ctx.step(1, async () => {
    await 申込を出す(ctx, s, "準備を終えたときの申込（DB）");
    x = await 次の回を待つ(ctx, s);
    if (no === "041") {
      const a = B1301の申込(s.申込ID);
      const 作成ms = Date.parse(`${a.作成日時.replace(" ", "T")}+09:00`);
      const 経過 = (x.回.開始ms - 作成ms) / 分;
      note(`申込の作成 ${a.作成日時} から cron の回の開始まで ${経過.toFixed(1)} 分`);
      if (経過 >= 20) 未判定(`申込の作成から cron の回の開始まで ${経過.toFixed(1)} 分（正本は投入から20分以内に起動する）`);
    }
  });
  await ctx.step(2, async () => {
    rows = await 申込一覧で検索する(ctx, s);
    note(`イベント申込一覧の行: ${rows.map((r) => `申込ID ${r.申込ID}・申込欄「${r.申込欄.replace(/\n/g, " / ")}」`).join("、") || "なし"}`);
  });
  await 申込を出す(ctx, s, "バッチの回のあとの申込（DB）");
  if (s.支払番号) supplement("開発環境では SP.LINKS の取引照会がいつも保留の応答になり、照会された申込も状況が変わらない。照会の対象にならなかったことを、その回のアプリのログ"
    + "（照会した支払番号ごとに「保留（決済番号：…）」が並ぶ）にこの申込の支払番号が無いことで確かめた。ほかの方の申込の支払番号は件数だけ出した");
  else note("支払番号の無い申込は、アプリのログの照会の一覧に載る番号が無いので、申込状況が変わらないことだけを確かめた（照会の対象の条件は支払番号があること。DtbEventEntryRepository::getBeforeMinutesEntry）");
  return { s, x, rows };
}

/** このケースの決済中の申込を「申込済み」に戻す（確かめのあと・落ちたときも。シードが無ければ何もしない） */
async function 片付ける(ctx: CaseCtx, no: string): Promise<void> {
  let s: 準備;
  try { s = B1301の準備(no); } catch { return; }
  note(await B1301の申込を申込済みに戻す(ctx.browser, [s.申込ID]));
}

const 載っているか = (x: 回の結果, 支払番号: string) => (x.保留の支払番号.includes(支払番号) ? "載っている" : "載っていない");

caseTest("IT-B13-01-041", async (ctx) => {
  try {
    const { s, x, rows } = await 手順(ctx, "041");
    await ctx.expected(async () => {
      expect.soft(rows.length, `イベント名「${s.イベント名}」の検索結果の件数`).toBe(1);
      expect.soft(rows[0]?.申込ID ?? "", "検索結果の申込ID").toBe(s.申込ID);
      expect.soft(申込状況の欄(rows[0]), `申込ID ${s.申込ID} の申込状況が決済中のまま`).toBe("決済中");
      expect.soft(載っているか(x, s.支払番号 ?? ""), `（開発環境の補い）cron の回 ${x.回.開始} のアプリのログで、支払番号 ${s.支払番号} が照会の対象に載っていない`).toBe("載っていない");
    });
  } finally {
    await 片付ける(ctx, "041");
  }
});

caseTest("IT-B13-01-042", async (ctx) => {
  try {
    const { s, rows } = await 手順(ctx, "042");
    await ctx.expected(async () => {
      expect.soft(rows.length, `イベント名「${s.イベント名}」の検索結果の件数`).toBe(1);
      expect.soft(rows[0]?.申込ID ?? "", "検索結果の申込ID").toBe(s.申込ID);
      expect.soft(申込状況の欄(rows[0]), `申込ID ${s.申込ID} の申込状況が決済中のまま`).toBe("決済中");
    });
  } finally {
    await 片付ける(ctx, "042");
  }
});

caseTest("IT-B13-01-043", async (ctx) => {
  const { s, x, rows } = await 手順(ctx, "043");
  await ctx.expected(async () => {
    expect.soft(rows.length, `イベント名「${s.イベント名}」の検索結果の件数`).toBe(1);
    expect.soft(rows[0]?.申込ID ?? "", "検索結果の申込ID").toBe(s.申込ID);
    expect.soft(申込状況の欄(rows[0]), `申込ID ${s.申込ID} の申込状況が申込済みのまま`).toBe("申込済み");
    expect.soft(載っているか(x, s.支払番号 ?? ""), `（開発環境の補い）cron の回 ${x.回.開始} のアプリのログで、支払番号 ${s.支払番号} が照会の対象に載っていない`).toBe("載っていない");
  });
});
