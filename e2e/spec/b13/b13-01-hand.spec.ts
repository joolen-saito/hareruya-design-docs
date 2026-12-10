/**
 * B13-01 決済処理中チェックバッチ（バッチサーバーで手で1回流す形）。正本: cases/B13-01_test_cases.tsv
 * 実装したのは 038・039・045（実行コンソールの終了コード・結果メッセージを見るケース。依頼者 2026-12-10「良い」＝手で流す）。
 *
 * - 正本の「バッチB13-01を入力引数を指定せず起動する」は、バッチサーバー（開発環境と同じ DB）で bin/console eccube:payment-status-check を
 *   引数なしで流すことに読み替える（lib/batch_server.ts の許すコマンド）。終了コードと出力（実行コンソールの表示）は、そのときの ssh の戻りで読む。
 * - 3件のケースの申込（4件）をシードでまとめて作り（seeds/b13-01.ts）、バッチは1回だけ流して、3件のケースがその結果を使う。
 *   ワーカーが起こし直されても二重に流さないよう、起動（process.ppid）ごとのファイル .runs/b1301_hand/run_<起動のPID>.json に「流し中」の印と結果を残す。
 * - cron（10分ごと・引数なし）と同じ処理で、5分のロックがある。cron の回が終わった直後の間（毎10分の1〜7分）を待ち、そこで申込の作成日時を
 *   DB の今の時刻の40分前にして（E2E が作った申込の行だけ）、すぐに流す（先に cron の回が照会しないように）。
 * - 開発環境では SP.LINKS の取引照会がいつも保留の応答になる（review/B13-01_batch_2026-12-06.md）。取引不成立（削除）にならないと、
 *   アプリは出力に支払番号を並べず、終了コードも0になる（ee PaymentStatusCheckCommand）。その回の照会の内訳は、アプリのログの完了の行（読むだけ）でも見る。
 * - 照会の対象にはほかの方の決済中の申込も入る。ほかの方の支払番号は、出力・ログとも件数だけ出す。
 */
import { test } from "@playwright/test";
import path from "node:path";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの予定, cronの実行, アプリのログの完了の行, バッチが動いているか, バッチを流す, type バッチの結果 } from "../../lib/batch_server";
import { 記録を新しく作る, 記録を読む, 記録を書く, 日本時間の日, 日本時間の文 } from "../../lib/cron_wait";
import { B1301の作成日時を前にする, B1301の照会の対象, B1301の申込 } from "../../db/b13_01";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B1301_COMMAND, B1301_手で流す号, B1301_手の置き場, B1301の手の準備を読む, B1301の申込を申込済みに戻す, type B1301の手の申込 } from "../../seeds/b13-01";
import "../../seeds/b13-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 分 = 60_000;

type 申込の今 = { 申込ID: string; 申込状況: string; 支払番号: string | null; 作成日時: string; 削除: string | null };
type 回の記録 = {
  起動のPID: number; 流したケース: string; 段階: "流し中" | "流し済み" | "失敗"; 作成: string;
  cronの行?: string; 待った?: string[]; 前の対象?: { 申込の数: number; 支払番号の数: number }; 前の申込?: 申込の今[];
  結果?: バッチの結果; ログ?: { 時刻: string; 内訳: string; 照会した数: number; 載った: Record<string, string> } | null;
  後の申込?: 申込の今[]; 誤り?: string;
};
const 回のファイル = () => path.join(B1301_手の置き場, `run_${process.ppid}.json`);
function 回を読む(): 回の記録 | null {
  const r = 記録を読む<回の記録>(回のファイル());
  // 実行の印は見ない（ワーカーが起こし直されると変わる。同じ起動なら同じ回）
  return r && r.起動のPID === process.ppid ? r : null;
}

const 申込の今 = (id: string): 申込の今 => { const a = B1301の申込(id); return { 申込ID: a.申込ID, 申込状況: a.申込状況, 支払番号: a.支払番号, 作成日時: a.作成日時, 削除: a.削除 }; };
const 日本時間の分 = (ms: number) => new Date(ms + 9 * 3600_000).getUTCMinutes();

/**
 * cron の回が終わった直後の間（毎10分の1〜7分）まで待つ（最長15分）。間に入ったら、その10分の枠で始まった cron の回が終わっていることを
 * /var/log/cron（読むだけ）で確かめる。バッチサーバーで同じコマンドが動いていないことも確かめる。待ったことを返す
 */
async function 間を待つ(): Promise<string[]> {
  const 待った: string[] = [];
  const 締め = Date.now() + 15 * 分;
  for (;;) {
    if (Date.now() > 締め) throw new Error(`15分待っても、cron の回が終わった直後の間に入れなかった（${待った.join("／")}）。流さずに止める`);
    const now = Date.now();
    const m = 日本時間の分(now) % 10;
    if (m < 1 || m > 7) { await sleep(20_000); continue; }
    const 枠の始め = now - (m * 分) - (new Date(now).getUTCSeconds() * 1000) - 5_000;
    const 回 = cronの実行(B1301_COMMAND, 枠の始め);
    const 途中 = 回.filter((r) => r.終了ms === null);
    if (回.length === 0 || 途中.length) {
      待った.push(`${日本時間の文(now)}: cron の回が${回.length === 0 ? "まだ記録に無い" : `流れている途中（${途中.map((r) => r.開始).join("・")}〜）`}`);
      await sleep(20_000);
      continue;
    }
    const 動いている = バッチが動いているか(B1301_COMMAND);
    if (動いている.length) {
      待った.push(`${日本時間の文(now)}: バッチサーバーで同じコマンドが動いている（${動いている.length} 本）`);
      await sleep(20_000);
      continue;
    }
    待った.push(`${日本時間の文(now)}: cron の回 ${回.map((r) => `${r.開始}〜${r.終了}`).join("・")} のあと。同じコマンドは動いていない`);
    return 待った;
  }
}

/** その回のアプリのログの完了の行（読むだけ）。照会した支払番号はほかの方のものを含むので、数と、このケースの支払番号の扱いだけを残す */
async function 回のログ(結果: バッチの結果, 支払番号: string[]): Promise<回の記録["ログ"]> {
  const 始め = Date.parse(結果.開始), 終わり = Date.parse(結果.終了);
  for (let i = 0; i < 6; i++) {
    const 行 = アプリのログの完了の行(B1301_COMMAND, 日本時間の日(始め)).find((l) => l.時刻ms >= 始め - 5_000 && l.時刻ms <= 終わり + 60_000);
    if (行) {
      const 番号 = [...行.本文.matchAll(/(保留|削除|エラー)（決済番号：([^）]*)）/g)].map((x) => ({ 扱い: x[1], 番号: x[2] }));
      const 載った: Record<string, string> = {};
      for (const p of 支払番号) 載った[p] = 番号.filter((x) => x.番号 === p).map((x) => x.扱い).join("・") || "載っていない";
      return { 時刻: 行.時刻, 内訳: /(対象：\d+件、更新：\d+件、保留：\d+件、削除：\d+件、エラー：\d+件)/.exec(行.本文)?.[1] ?? "（内訳が読めない）", 照会した数: 番号.length, 載った };
    }
    await sleep(10_000);
  }
  return null;
}

/**
 * 手順1: バッチを1回流す（同じ起動で流し済みならその記録を返す）。直前に crontab の行・同じコマンドが動いていないこと・照会の対象の数
 * （ほかの方を含む）を読んで残し、このケースの申込の作成日時を40分前にしてから流す。cron の回とロックがぶつかって何もせず終わったら、次の間で流し直す（2回まで）
 */
async function 回を流す(ケース: string): Promise<回の記録> {
  test.info().setTimeout(Math.max(test.info().timeout, 50 * 分));
  const 前 = 回を読む();
  if (前?.段階 === "流し済み") return 前;
  if (前) throw new Error(`同じ起動の ${前.流したケース} で流した回が「${前.段階}」のまま（${(前.誤り ?? "").slice(0, 800)}）。二重に流さないため止める`);
  const 準備 = B1301の手の準備を読む();
  if (準備?.段階 !== "作成済み" || 準備.申込.length !== B1301_手で流す号.length) throw new Error("手で流す3件のケースの申込がそろっていない（シードが作り終えていない）");
  const r: 回の記録 = { 起動のPID: process.ppid, 流したケース: ケース, 段階: "流し中", 作成: new Date().toISOString() };
  if (!記録を新しく作る(回のファイル(), r)) throw new Error(`回の記録 ${回のファイル()} がもうある（流す途中）。二重に流さないため止める`);
  try {
    const 行 = cronの予定(B1301_COMMAND);
    if (行.length !== 1) throw new Error(`バッチサーバーの crontab に ${B1301_COMMAND} の行が ${行.length} 行（1行のはず）`);
    r.cronの行 = 行[0];
    const ids = 準備.申込.flatMap((a) => a.申込ID);
    const 印 = new Map(準備.申込.flatMap((a) => a.申込ID.map((id) => [id, a.印] as const)));
    r.待った = [];
    for (let 回目 = 1; ; 回目++) {
      r.待った.push(...await 間を待つ());
      for (const id of ids) B1301の作成日時を前にする(id, 40, 印.get(id)!);
      r.前の対象 = B1301の照会の対象();
      r.前の申込 = ids.map(申込の今);
      記録を書く(回のファイル(), r);
      r.結果 = await バッチを流す(B1301_COMMAND, [], 600, { 終了コードが0以外でも返す: true });
      記録を書く(回のファイル(), r);
      // ロックで何もせず終わった回は、出力が空・終了コード0（PaymentStatusCheckCommand）。次の間で流し直す
      if (r.結果.出力.trim() !== "" || r.結果.終了コード !== 0) break;
      r.待った.push(`${日本時間の文(Date.now())}: ${回目}回目は出力が空で終わった（ほかの回とロックがぶつかり何もしなかった）。次の間で流し直す`);
      if (回目 >= 3) throw new Error(`3回流して3回とも出力が空（ロックで何もしなかった）: ${r.待った.join("／")}`);
    }
    r.ログ = await 回のログ(r.結果, 準備.申込.map((a) => a.支払番号));
    r.後の申込 = ids.map(申込の今);
    r.段階 = "流し済み";
    記録を書く(回のファイル(), r);
    return r;
  } catch (e) {
    r.段階 = "失敗";
    r.誤り = String(e).slice(0, 4000);
    記録を書く(回のファイル(), r);
    throw e;
  }
}

/**
 * 出力（標準出力と標準エラー）のうち、コンソールのログの行（「22:41:34 ERROR     [php] Warning: …」の形。Symfony のコンソールのログ。
 * 開発環境のバッチサーバーでは PHP の警告が並ぶ）を除いた行＝バッチの結果メッセージ
 */
const コンソールのログの行 = /^\d{2}:\d{2}:\d{2}\s+(DEBUG|INFO|NOTICE|WARNING|ERROR|CRITICAL|ALERT|EMERGENCY)\s+\[/;
const 結果メッセージ = (出力: string): string => 出力.split("\n").filter((l) => !コンソールのログの行.test(l)).join("\n").trim();
function ログの行のまとめ(出力: string): string {
  const 行 = 出力.split("\n").filter((l) => コンソールのログの行.test(l));
  const 種類 = new Map<string, number>();
  for (const l of 行) { const k = l.replace(/^\d{2}:\d{2}:\d{2}\s+/, "").replace(/\s+\[".*$|\s+\{.*$/, "").slice(0, 120); 種類.set(k, (種類.get(k) ?? 0) + 1); }
  return [...種類].map(([k, n]) => `${k}（${n} 行）`).join("\n");
}

/** 出力のうち、このケースの支払番号でない「OrderId<…>」（ほかの方の取引不成立）の番号を伏せる */
function 出力を伏せる(出力: string, 自分の: string[]): string {
  return 出力.replace(/OrderId<([^>]*)>/g, (m, p: string) => (自分の.includes(p) ? m : "OrderId<（ほかの方の支払番号）>"));
}

/** 手順1・2（バッチを流し、実行コンソールの表示＝終了コードと出力を読む）。期待結果はケースの中で確かめる */
async function 手順(ctx: CaseCtx, no: string): Promise<{ a: B1301の手の申込; r: 回の記録 }> {
  const 自分 = `IT-B13-01-${no}`;
  let r!: 回の記録;
  let a!: B1301の手の申込;
  await ctx.step(1, async () => {
    r = await 回を流す(自分);
    const 準備 = B1301の手の準備を読む()!;
    a = 準備.申込.find((x) => x.号 === no)!;
    const x = r.結果!;
    supplement(`正本の「バッチB13-01を入力引数を指定せず起動する」は、バッチサーバー（開発環境と同じ DB）で「bin/console ${B1301_COMMAND} --no-interaction」を引数なしで1回流すことに読み替えた`
      + "（依頼者 2026-12-10「良い」。手で流すのは 038・039・045 の3件で1回だけ。3件の申込をシードでまとめて作り、同じ回の結果を3件で使った）");
    supplement("正本の「参照先を専用試験DB・実行中件数0・SP.LINKS試験環境（実物）」は行っていない（共有の開発環境）。参照先は開発環境の DB で、ほかの方の決済中の申込も同じ回の照会の対象になる。"
      + "SP.LINKS の接続先は今の開発環境の設定のまま（照会はいつも保留の応答になる。review/B13-01_batch_2026-12-06.md）");
    supplement("申込の作成日時は、cron の回が終わった直後の間（毎10分の1〜7分）に、E2E が作った申込の行だけ DB で「その時点の40分前」にし、そのまま流した（先に cron の回が照会しないように）");
    note(r.流したケース === 自分
      ? `バッチサーバーで流した（${日本時間の文(Date.parse(x.開始))}〜${日本時間の文(Date.parse(x.終了))}・終了コード ${x.終了コード}）`
      : `バッチは、同じ実行の ${r.流したケース} の手順1で流した回（${日本時間の文(Date.parse(x.開始))}〜${日本時間の文(Date.parse(x.終了))}・終了コード ${x.終了コード}）の結果を使う（ケースごとには流さない）`);
    await 読み取った内容を出す(ctx.page, "決済処理中チェックを手で流す前と後", `バッチサーバーの crontab の行・流す前に待ったこと・照会の対象の数（ほかの方の申込を含む。DB を読むだけ）と、このケースの申込（DB・読むだけ。日時は日本時間）`, [
      { 見出し: ["crontab の行（読むだけ）", "待ったこと"], 行: [[r.cronの行 ?? "", (r.待った ?? []).join("\n")]] },
      { 見出し: ["流す直前の照会の対象（決済中・作成から30分超・支払番号あり・未削除）", "その支払番号の数"], 行: [[r.前の対象?.申込の数 ?? "", r.前の対象?.支払番号の数 ?? ""]] },
      { 見出し: ["申込ID", "支払番号", "流す前の申込状況", "流す前の作成日時", "流した後の申込状況", "流した後の削除"],
        行: a.申込ID.map((id) => { const p = r.前の申込?.find((v) => v.申込ID === id); const q = r.後の申込?.find((v) => v.申込ID === id); return [id, p?.支払番号 ?? "", p?.申込状況 ?? "", p?.作成日時 ?? "", q?.申込状況 ?? "", q?.削除 ?? "（削除されていない）"]; }) },
      { 見出し: ["その回のアプリのログ（読むだけ）", "内訳", "照会した支払番号の数", `このケースの支払番号（${a.支払番号}）の扱い`],
        行: [[r.ログ?.時刻 ?? "（完了の行が無い）", r.ログ?.内訳 ?? "", r.ログ?.照会した数 ?? "", r.ログ?.載った[a.支払番号] ?? ""]] },
    ]);
    if (r.ログ && r.ログ.載った[a.支払番号] === "載っていない") {
      note(`この申込（支払番号 ${a.支払番号}）は、流す直前に作成日時を40分前にした決済中・支払番号ありの申込だが、その回のアプリのログの照会の一覧に載っていない`
        + `（ログの内訳「${r.ログ.内訳}」、流す直前に DB で数えた「決済中・作成から30分超・支払番号あり・未削除」の申込 ${r.前の対象?.申込の数} 件・支払番号 ${r.前の対象?.支払番号の数} 件）`);
    }
  });
  await ctx.step(2, async () => {
    const 準備 = B1301の手の準備を読む()!;
    const 自分の = 準備.申込.map((x) => x.支払番号);
    const x = r.結果!;
    const msg = 結果メッセージ(x.出力);
    await 読み取った内容を出す(ctx.page, "実行コンソールの表示（終了コードと結果メッセージ）", `バッチサーバーで流した「bin/console ${B1301_COMMAND} --no-interaction」の終了コードと出力（標準出力と標準エラー）。`
      + "結果メッセージは、コンソールのログの行（時刻・重さ・[チャンネル] で始まる行）を除いた行。ほかの方の支払番号は伏せた", [
      { 見出し: ["開始", "終了", "終了コード"], 行: [[日本時間の文(Date.parse(x.開始)), 日本時間の文(Date.parse(x.終了)), x.終了コード]] },
      { 見出し: ["結果メッセージ"], 行: [[出力を伏せる(msg, 自分の) || "（なし）"]] },
      { 見出し: ["除いたコンソールのログの行（種類ごとの行数）"], 行: [[ログの行のまとめ(x.出力) || "（なし）"]] },
    ]);
    supplement("正本の「実行コンソールに表示された終了コード・結果メッセージ」は、手で流した ssh の戻り（bin/console の終了コードと、標準出力・標準エラー）で見た。"
      + "結果メッセージは、出力からコンソールのログの行（開発環境のバッチサーバーでは PHP の警告が並ぶ）を除いた行とした。記録は e2e/.runs/batch_server/<日付>.log");
    note(`終了コード ${x.終了コード}。結果メッセージ「${出力を伏せる(msg, 自分の).replace(/\n/g, " / ")}」（除いたコンソールのログの行 ${x.出力.split("\n").filter((l) => コンソールのログの行.test(l)).length} 行）。その回のアプリのログ: ${r.ログ ? `${r.ログ.時刻} ${r.ログ.内訳}・このケースの支払番号 ${a.支払番号} は「${r.ログ.載った[a.支払番号]}」` : "完了の行が読めない"}`);
  });
  return { a, r };
}

/** このケースの申込を「申込済み」に戻す（確かめのあと・落ちたときも） */
async function 片付ける(ctx: CaseCtx, no: string): Promise<void> {
  const a = B1301の手の準備を読む()?.申込.find((x) => x.号 === no);
  if (!a) return;
  note(await B1301の申込を申込済みに戻す(ctx.browser, a.申込ID));
}

const 行の数 = (出力: string, 支払番号: string) => 出力.split("\n").filter((l) => l.includes(支払番号)).length;
const 現れた数 = (出力: string, 支払番号: string) => 出力.split(支払番号).length - 1;

caseTest("IT-B13-01-038", async (ctx) => {
  try {
    const { r } = await 手順(ctx, "038");
    await ctx.expected(async () => {
      expect.soft(r.結果!.終了コード, "バッチの終了コードが異常（0以外）").not.toBe(0);
    });
  } finally {
    await 片付ける(ctx, "038");
  }
});

caseTest("IT-B13-01-039", async (ctx) => {
  try {
    const { a, r } = await 手順(ctx, "039");
    await ctx.expected(async () => {
      const 出力 = 結果メッセージ(r.結果!.出力);
      expect.soft(行の数(出力, a.支払番号), `結果メッセージに決済番号 ${a.支払番号} を添えた行が列挙される`).toBeGreaterThanOrEqual(1);
      expect.soft(/^\[\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}\]/.test(出力.trimStart()), "結果メッセージの先頭に実行日時（[YYYY/MM/DD HH:MM]）が付いている").toBe(true);
    });
  } finally {
    await 片付ける(ctx, "039");
  }
});

caseTest("IT-B13-01-045", async (ctx) => {
  try {
    const { a, r } = await 手順(ctx, "045");
    await ctx.expected(async () => {
      expect.soft(現れた数(結果メッセージ(r.結果!.出力), a.支払番号), `結果メッセージに決済番号 ${a.支払番号} が1回だけ列挙される`).toBe(1);
    });
  } finally {
    await 片付ける(ctx, "045");
  }
});
