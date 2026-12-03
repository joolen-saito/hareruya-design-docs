/**
 * B02-04 商品部門未設定チェック。正本: cases/B02-04_test_cases.tsv
 * 実装したのは 001・006・008・015・019（依頼者 2026-12-03「おすすめで」。記録 review/recheck_not_runnable_2026-12-02.md の 12/03 昼）。
 * 実装しないもの（実施不可のまま）:
 * - 003・009（通知対象が0件）: 開発環境には通知対象が約20万件あり、0件にするにはほかの方の商品の行を書き換えることになる。
 * - 004（宛先が空）・005（宛先2件）: 全員が使う買取部門集計送信メールアドレスの書き換えが前提。
 * - 007（ちょうど1万件）: 対象を1万件ちょうどにできない（008 の上限超過は今ある対象で読み替えられる）。
 * - 012（DB の全テーブルが変わらない）: 共有の DB はほかの方の操作で常に変わるので、全テーブルの前後を比べられない。
 * - 016・017（product:batch に処理の名前を渡す形）: リニューアル後は処理ごとのコマンドで、処理の名前を受け取る起動の形が無い。
 * - 002・020・021: 先頭1万件の範囲に廃止・削除済みの規格が無く、E2E で作る規格は1万件の外になるので、除外の確かめの一部ができない。
 *
 * - バッチは、バッチサーバーで bin/console eccube:check-no-section-product を流す（lib/batch_server.ts。cron には無い）。DB は読むだけで、
 *   買取部門集計送信メールアドレスの宛先へメールを1通送る（開発環境のメールは mailcatcher に届く）。
 * - この実行のケースは、1回目の結果をまとめて使う（015 だけ2回目を流す）。ワーカーが起こし直されても二重に流さないよう、回ごとに
 *   起動（process.ppid）ごとのファイル .runs/b0204_batch/run_<起動のPID>_<回>.json に「流し中」の印と結果を残す（作るのは1つのワーカーだけ）。
 * - 正本の商品は、今ある通知対象に読み替える（seeds/b02-04-batch.ts）。バッチの直前と直後に DB で通知対象の先頭 10,001件を読み、メールの本文と突き合わせる。
 */
import { test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { バッチが動いているか, バッチを流す, バッチの結果 } from "../../lib/batch_server";
import { mailIds, mailsWithSubject, mailSource, mailText } from "../../lib/mail";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { 規格の商品コード, 規格の状態, 店舗基本情報, 通知先の宛先, 部門未設定の対象, 対象の規格 } from "../../db/b02_04_batch";
import { B0204_COMMAND, B0204_上限, B0204_件名, アドレスを伏せる } from "../../seeds/b02-04-batch";
import "../../seeds/b02-04-batch";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

const 記録の場所 = path.join(__dirname, "..", "..", ".runs", "b0204_batch");
const 日本時間の今日 = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

type 回の記録 = {
  回: number;
  起動のPID: number;
  流したケース: string;
  段階: "流し中" | "流し済み" | "失敗";
  起動日: string;
  作成: string;
  前の最大番号?: number;
  前の対象?: 対象の規格[];
  後の対象?: 対象の規格[];
  結果?: バッチの結果;
  メール?: number[];
  誤り?: string;
};
const 記録のファイル = (回: number): string => path.join(記録の場所, `run_${process.ppid}_${回}.json`);
function 記録を読む(回: number): 回の記録 | null {
  try {
    const r = JSON.parse(fs.readFileSync(記録のファイル(回), "utf-8")) as 回の記録;
    if (r.起動のPID !== process.ppid || Date.now() - Date.parse(r.作成) > 12 * 3600_000) return null;
    return r;
  } catch { return null; }
}
function 記録を書く(r: 回の記録): void {
  const f = 記録のファイル(r.回);
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(r), "utf-8");
  fs.renameSync(`${f}.tmp`, f);
}
/** 回の「流し中」の印を作る。ほかのワーカーが先に作っていれば false（作るのは1つだけ） */
function 印を作る(r: 回の記録): boolean {
  fs.mkdirSync(記録の場所, { recursive: true });
  try {
    fs.writeFileSync(記録のファイル(r.回), JSON.stringify(r), { encoding: "utf-8", flag: "wx" });
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  }
}

const 同じ対象 = (a: 対象の規格[], b: 対象の規格[]): boolean => a.length === b.length && a.every((r, i) => r.規格ID === b[i].規格ID && r.商品名 === b[i].商品名 && r.商品コード === b[i].商品コード);

/**
 * 回（1回目・2回目）のバッチを流し、メールが届くまで待って記録する。同じ起動で流し済みならその記録を返す。
 * 流す直前に、届いているメールの最大の番号と、通知対象の先頭 10,001件（DB・読むだけ）を控え、直後にもう一度読む。
 */
async function 回を流す(回: number, ケース: string): Promise<回の記録> {
  test.info().setTimeout(Math.max(test.info().timeout, 40 * 60_000));
  const 前 = 記録を読む(回);
  if (前) return 済むのを待つ(回, 前);
  if (回 > 1) {
    const ひとつ前 = 記録を読む(回 - 1);
    if (!ひとつ前 || ひとつ前.段階 !== "流し済み") throw new Error(`${回}回目は、${回 - 1}回目が流し済みになってから流す（${ひとつ前?.段階 ?? "記録なし"}）`);
  }
  const 起動日 = 日本時間の今日();
  const r: 回の記録 = { 回, 起動のPID: process.ppid, 流したケース: ケース, 段階: "流し中", 起動日, 作成: new Date().toISOString() };
  if (!印を作る(r)) return 済むのを待つ(回, 記録を読む(回));
  try {
    const 動いている = バッチが動いているか(B0204_COMMAND);
    if (動いている.length) throw new Error(`バッチサーバーで商品部門未設定チェックが動いている（ほかの方の回）: ${動いている.join(" / ")}`);
    const ids = await mailIds();
    r.前の最大番号 = Math.max(0, ...ids);
    r.前の対象 = 部門未設定の対象(B0204_上限 + 1);
    記録を書く(r);
    r.結果 = await バッチを流す(B0204_COMMAND, [], 900);
    r.後の対象 = 部門未設定の対象(B0204_上限 + 1);
    // メールは送信の仕組み（messenger）を通ることがあるので、届くまで最大5分待つ
    const 締め = Date.now() + 5 * 60_000;
    for (;;) {
      const ms = (await mailsWithSubject(B0204_件名, new Set())).filter((m) => m.id > r.前の最大番号!);
      if (ms.length) { await new Promise((ok) => setTimeout(ok, 5000)); r.メール = (await mailsWithSubject(B0204_件名, new Set())).filter((m) => m.id > r.前の最大番号!).map((m) => m.id); break; }
      if (Date.now() > 締め) { r.メール = []; break; }
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    r.段階 = "流し済み";
    記録を書く(r);
    return r;
  } catch (e) {
    r.段階 = "失敗";
    r.誤り = String(e).slice(0, 4000);
    記録を書く(r);
    throw e;
  }
}

/** ほかのワーカーが流している回が済むのを待つ（最大30分。流し直さない） */
async function 済むのを待つ(回: number, r: 回の記録 | null): Promise<回の記録> {
  const 締め = Date.now() + 30 * 60_000;
  for (let x = r; ; x = 記録を読む(回)) {
    if (!x) throw new Error(`${回}回目の記録が読めない（同じ起動で流し始めた印はある）。二重に流さないため止める`);
    if (x.段階 === "流し済み") return x;
    if (x.段階 === "失敗") throw new Error(`同じ起動の ${x.流したケース} で流した ${回}回目が失敗した: ${(x.誤り ?? "").slice(0, 1500)}`);
    if (Date.now() > 締め) throw new Error(`同じ起動の ${x.流したケース} で流し始めた ${回}回目が30分たっても済まない（${x.作成}〜）。二重に流さないため止める`);
    await new Promise((ok) => setTimeout(ok, 5000));
  }
}

/** 手順「実行コンソールで product:batch checkNoSectionProduct を起動する」: 回を流し（済んでいればその結果を使い）、実行の様子を出す */
async function バッチを起動する(ctx: CaseCtx, 回 = 1): Promise<回の記録> {
  const 自分 = test.info().title.split(" ")[0];
  const r = await 回を流す(回, 自分);
  const x = r.結果!;
  const 最初 = r.流したケース === 自分;
  supplement("正本の「実行コンソールで product:batch checkNoSectionProduct を起動する」は、リニューアル後のコマンド bin/console eccube:check-no-section-product をバッチサーバー（開発環境と同じ DB）で流すことに読み替えた（リニューアル後は処理ごとのコマンドで、product:batch に処理の名前を渡す形は無い）");
  note(最初
    ? `バッチサーバーで「bin/console ${B0204_COMMAND}」を流した（${回}回目。${x.開始}〜${x.終了}・終了コード ${x.終了コード}）`
    : `バッチは、同じ実行の ${r.流したケース} の手順で流した${回}回目（${x.開始}〜${x.終了}・終了コード ${x.終了コード}）の結果を使う（ケースごとには流さない）`);
  if (!同じ対象(r.前の対象!, r.後の対象!)) note(`バッチの直前と直後で、通知対象の先頭 ${B0204_上限 + 1}件が変わっていた（ほかの方の操作）。突き合わせは直後の対象で行う`);
  await 読み取った内容を出す(ctx.page, "商品部門未設定チェックの実行", 最初 ? `この手順で流した${回}回目` : `同じ実行の ${r.流したケース} で流した${回}回目`, [
    { 見出し: ["命令", "開始", "終了", "終了コード", "流す前のメールの最大の番号", "この回に届いた件名「" + B0204_件名 + "」のメール"], 行: [[`bin/console ${B0204_COMMAND} --no-interaction`, x.開始, x.終了, x.終了コード, r.前の最大番号 ?? "", (r.メール ?? []).join("・") || "なし"]] },
  ], x.出力.slice(-3000));
  return r;
}

type 届いたメール = { id: number; 宛先: string[]; 件名: string; 本文: string; 届いた時刻: string };
/** 回に届いた件名「部門未設定商品通知メール」のメール（宛先・本文つき） */
async function 回のメール(r: 回の記録): Promise<届いたメール[]> {
  const all = await mailsWithSubject(B0204_件名, new Set());
  const out: 届いたメール[] = [];
  for (const id of r.メール ?? []) {
    const m = all.find((x) => x.id === id);
    if (!m) continue;
    out.push({ id, 宛先: m.recipients.map((a) => a.replace(/[<>]/g, "").trim().toLowerCase()), 件名: m.subject, 本文: await mailText(id), 届いた時刻: m.created_at });
  }
  return out;
}

/** 本文の行（行末の空白と、末尾の空行は除く。商品コードが空の行は「商品名, 」で終わるため、行末の空白の扱いの差で落ちないようにする） */
function 本文の行(本文: string): string[] {
  const ls = 本文.split(/\r?\n/).map((l) => l.trimEnd());
  while (ls.length && ls[ls.length - 1].trim() === "") ls.pop();
  return ls;
}
const 期待の行 = (r: 対象の規格): string => `${r.商品名}, ${r.商品コード ?? ""}`.trimEnd();
const HTMLの書き換え = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

/** メールの宛先・件名・本文の先頭と末尾を画面に出す */
async function メールを出す(ctx: CaseCtx, 説明: string, ms: 届いたメール[]): Promise<void> {
  const 行 = ms.map((m) => { const ls = 本文の行(m.本文); return [m.id, m.届いた時刻, m.宛先.map(アドレスを伏せる).join("・"), m.件名, ls.length - 1]; });
  const 抜き = ms[0] ? 本文の行(ms[0].本文) : [];
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）に届いたメール", 説明, [
    { 見出し: ["番号", "届いた時刻", "宛先（伏せた）", "件名", "本文の一覧の行数"], 行 },
  ], 抜き.length ? `本文の先頭5行と末尾3行（1通目）:\n${[...抜き.slice(0, 5), "…", ...抜き.slice(-3)].join("\n")}` : "（届いたメールなし）");
}

/** 対象の規格が、流した回の直後の通知対象の先頭1万件に入っているか（読み替えた規格が、メールの時点でも対象だったか） */
function 先頭に入っている(r: 回の記録, 規格ID: string): 対象の規格 | undefined {
  return r.後の対象!.slice(0, B0204_上限).find((x) => x.規格ID === 規格ID);
}

caseTest("IT-B02-04-001", async (ctx) => {
  const 規格ID = ctx.notes.get("〔商品規格ID-B0204-001〕");
  let r!: 回の記録;
  let ms: 届いたメール[] = [];
  await ctx.step(1, async () => { r = await バッチを起動する(ctx); });
  await ctx.step(2, async () => {
    ms = await 回のメール(r);
    await メールを出す(ctx, `この回（番号 ${r.前の最大番号} より後）に届いた件名「${B0204_件名}」のメール`, ms);
  });
  await ctx.expected(async () => {
    const 宛先 = (通知先の宛先() ?? []).map((a) => a.trim().toLowerCase());
    const 対象 = 先頭に入っている(r, 規格ID);
    expect.soft(対象, `読み替えた商品A（商品規格ID ${規格ID}）が、流した直後も通知対象の先頭 ${B0204_上限}件に入っている`).toBeTruthy();
    expect.soft(ms.length, `この回に件名「${B0204_件名}」のメールが1通届いた`).toBe(1);
    const m = ms[0];
    expect.soft(m ? [...m.宛先].sort() : [], `宛先が買取部門集計送信メールアドレスの宛先（${宛先.length}件。正本の admin-a@example.test の読み替え）`).toEqual([...宛先].sort());
    expect.soft(m?.件名, "件名が「部門未設定商品通知メール」").toBe(B0204_件名);
    const ls = m ? 本文の行(m.本文) : [];
    if (対象) {
      note(`本文の一覧の、読み替えた商品A（商品規格ID ${規格ID}）の行: 「${期待の行(対象)}」（区切りは「, 」。現行と同じ）`);
      expect.soft(ls.includes(期待の行(対象)), `本文の一覧に「${対象.商品名},${対象.商品コード}」（正本の「商品A,PC-A-001-001」の読み替え。区切りは「, 」）がある`).toBe(true);
    }
  });
});

caseTest("IT-B02-04-006", async (ctx) => {
  let r!: 回の記録;
  let ms: 届いたメール[] = [];
  let 頭: Record<string, string> = {};
  await ctx.step(1, async () => { r = await バッチを起動する(ctx); });
  await ctx.step(2, async () => {
    ms = await 回のメール(r);
    if (ms[0]) 頭 = ヘッダを読む(await mailSource(ms[0].id));
    const b = 店舗基本情報();
    const from = 差出人を分ける(頭["from"] ?? "");
    await 読み取った内容を出す(ctx.page, "受信したメールのヘッダ", `この回に届いた件名「${B0204_件名}」のメール（番号 ${ms.map((m) => m.id).join("・") || "なし"}）。アドレスは伏せた`, [
      { 見出し: ["ヘッダ", "メールの値", "店舗基本情報（1番）の値"], 行: [
        ["差出人の名前（From）", from.名前, b.店名],
        ["差出人のアドレス（From）", アドレスを伏せる(from.アドレス), アドレスを伏せる(b.送信元)],
        ["返信先（Reply-To）", アドレスを伏せる(アドレスだけ(頭["reply-to"] ?? "")), アドレスを伏せる(b.返信先)],
        ["エラー返送先（Return-Path）", アドレスを伏せる(アドレスだけ(頭["return-path"] ?? "")), アドレスを伏せる(b.エラー返送先)],
      ] },
    ]);
  });
  await ctx.expected(async () => {
    const b = 店舗基本情報();
    supplement(`店舗基本情報は書き換えない（全員が使う1件だけの設定）。正本の店名「B02-04試験店」・from-b0204@example.test・reply-b0204@example.test・error-b0204@example.test は、今の店舗基本情報（1番）の店名「${b.店名}」・送信元・返信先・エラー返送先に読み替えた`);
    expect.soft(ms.length, `この回に件名「${B0204_件名}」のメールが1通届いた`).toBe(1);
    const from = 差出人を分ける(頭["from"] ?? "");
    expect.soft(from.名前, "差出人の名前が店舗基本情報の店名").toBe(b.店名);
    expect.soft(from.アドレス.toLowerCase(), "差出人のアドレスが店舗基本情報の送信元メールアドレス").toBe(b.送信元.toLowerCase());
    expect.soft(アドレスだけ(頭["reply-to"] ?? "").toLowerCase(), "返信先が店舗基本情報の返信先メールアドレス").toBe(b.返信先.toLowerCase());
    expect.soft(アドレスだけ(頭["return-path"] ?? "").toLowerCase(), "エラー返送先（Return-Path）が店舗基本情報の送信エラー通知メールアドレス").toBe(b.エラー返送先.toLowerCase());
  });
});

caseTest("IT-B02-04-008", async (ctx) => {
  const 先頭 = ctx.notes.get("〔商品規格ID-B0204-008A〕"), 末尾 = ctx.notes.get("〔商品規格ID-B0204-008B〕");
  let r!: 回の記録;
  let ms: 届いたメール[] = [];
  await ctx.step(1, async () => { r = await バッチを起動する(ctx); });
  await ctx.step(2, async () => {
    ms = await 回のメール(r);
    await メールを出す(ctx, `この回に届いた件名「${B0204_件名}」のメール。DB の通知対象（規格の番号の若い順）の先頭 ${B0204_上限}件と、1行ずつ突き合わせる`, ms);
  });
  await ctx.expected(async () => {
    const 対象 = r.後の対象!;
    expect.soft(対象.length, `流した直後の通知対象が ${B0204_上限 + 1}件以上ある`).toBe(B0204_上限 + 1);
    expect.soft(対象[0]?.規格ID, `通知対象の先頭が、読み替えた〔商品規格ID-B0204-008A〕（${先頭}）のまま`).toBe(先頭);
    expect.soft(対象[B0204_上限]?.規格ID, `通知対象の ${B0204_上限 + 1}件目が、読み替えた〔商品規格ID-B0204-008B〕（${末尾}）のまま`).toBe(末尾);
    expect.soft(ms.length, `この回に件名「${B0204_件名}」のメールが1通届いた`).toBe(1);
    const ls = ms[0] ? 本文の行(ms[0].本文) : [];
    const 一覧 = ls.slice(1);
    let そのまま = 0, 書き換え = 0;
    const 違う: string[] = [];
    対象.slice(0, B0204_上限).forEach((x, i) => {
      const e = 期待の行(x);
      if (一覧[i] === e) そのまま++;
      else if (一覧[i] === HTMLの書き換え(e)) { 書き換え++; if (書き換え <= 3) note(`${i + 1}行目は、商品名の記号が HTML の書き方に置き換わっていた: 本文「${一覧[i]}」・DB「${e}」`); }
      else if (違う.length < 5) 違う.push(`${i + 1}行目 本文「${一覧[i] ?? "（なし）"}」・DB「${e}」`);
    });
    note(`本文の一覧 ${一覧.length}行。DB の先頭 ${B0204_上限}件と同じ順で一致: ${そのまま}行、商品名の記号（& < > " '）が HTML の書き方（&amp; など）に置き換わって一致: ${書き換え}行、違う: ${B0204_上限 - そのまま - 書き換え}行${違う.length ? `（${違う.join("／")}）` : ""}`);
    expect.soft(ls[0], "本文の見出しの行が「商品名, 商品コード」").toBe("商品名, 商品コード");
    expect.soft(一覧.length, `本文の一覧が合計 ${B0204_上限}件`).toBe(B0204_上限);
    expect.soft(そのまま + 書き換え, `本文の一覧が、商品規格IDの昇順の先頭 ${B0204_上限}件と同じ順で並ぶ（商品名の記号の書き方を除いて）`).toBe(B0204_上限);
    // 「記載される」は登録した商品名のままで載ること（現行は商品名をそのまま載せる。設計書 0404「商品名,商品コード」の一覧）。
    // 2026-12-03 の回で、商品名の記号（& < > " '）が HTML の書き方（&#039; など）に置き換わった行が360行あった
    expect.soft(書き換え, `商品名が登録した値のまま記載される（記号が HTML の書き方に置き換わった行が無い）`).toBe(0);
    const 外 = 対象[B0204_上限];
    if (外) expect.soft(一覧.includes(期待の行(外)) || 一覧.includes(HTMLの書き換え(期待の行(外))), `${B0204_上限 + 1}件目（〔商品規格ID-B0204-008B〕${外.規格ID}・「${期待の行(外)}」）が記載されない（正本の B0204-10001-008 の読み替え）`).toBe(false);
  });
});

caseTest("IT-B02-04-019", async (ctx) => {
  const 未設定 = ctx.notes.get("〔商品規格ID-B0204-019A〕"), 設定済み = ctx.notes.get("〔商品規格ID-B0204-019B〕");
  let r!: 回の記録;
  let ms: 届いたメール[] = [];
  await ctx.step(1, async () => { r = await バッチを起動する(ctx); });
  await ctx.step(2, async () => {
    ms = await 回のメール(r);
    await メールを出す(ctx, `この回に届いた件名「${B0204_件名}」のメール。読み替えた商品の2つの規格の行を探す`, ms);
  });
  await ctx.expected(async () => {
    const a = 先頭に入っている(r, 未設定);
    const s = 規格の状態(設定済み);
    const b = r.前の対象!.find((x) => x.規格ID === 設定済み) ?? null;
    expect.soft(a, `部門未設定の規格（〔商品規格ID-B0204-019A〕${未設定}）が、流した直後も通知対象の先頭 ${B0204_上限}件に入っている`).toBeTruthy();
    expect.soft(s?.部門ID ?? null, `部門設定済みの規格（〔商品規格ID-B0204-019B〕${設定済み}）に部門が設定されたまま`).not.toBeNull();
    expect.soft(b, "部門設定済みの規格は、通知対象に入っていない（DB）").toBeNull();
    const 設定済みのコード = 規格の商品コード(設定済み);
    expect.soft(ms.length, `この回に件名「${B0204_件名}」のメールが1通届いた`).toBe(1);
    const ls = ms[0] ? 本文の行(ms[0].本文).slice(1) : [];
    if (a) {
      note(`部門未設定の規格の行「${期待の行(a)}」・部門設定済みの規格の商品コード ${設定済みのコード}`);
      expect.soft(ls.includes(期待の行(a)), `本文の一覧に「${a.商品名},${a.商品コード}」（正本の「商品B0204-019-A,PC-B0204-019-A」の読み替え）がある`).toBe(true);
    }
    expect.soft(ls.filter((l) => l.endsWith(`, ${設定済みのコード}`)), `同じ商品で部門が設定済みの規格（商品コード ${設定済みのコード}。正本の PC-B0204-019-B の読み替え）は記載されない`).toEqual([]);
  });
});

caseTest("IT-B02-04-015", async (ctx) => {
  const 規格ID = ctx.notes.get("〔商品規格ID-B0204-015〕");
  let r1!: 回の記録, r2!: 回の記録;
  let ms: 届いたメール[] = [];
  await ctx.step(1, async () => { r1 = await バッチを起動する(ctx, 1); });
  await ctx.step(2, async () => { r2 = await バッチを起動する(ctx, 2); });
  await ctx.step(3, async () => {
    ms = [...await 回のメール(r1), ...await 回のメール(r2)];
    await メールを出す(ctx, `1回目と2回目に届いた件名「${B0204_件名}」のメール`, ms);
  });
  await ctx.expected(async () => {
    const 宛先 = (通知先の宛先() ?? []).map((a) => a.trim().toLowerCase()).sort();
    const 対象 = 先頭に入っている(r2, 規格ID);
    expect.soft(対象, `読み替えた商品A（商品規格ID ${規格ID}）が、2回目の直後も通知対象の先頭 ${B0204_上限}件に入っている`).toBeTruthy();
    expect.soft(ms.length, `件名「${B0204_件名}」のメールを2通受信した（1回目・2回目に1通ずつ: ${(r1.メール ?? []).length}通・${(r2.メール ?? []).length}通）`).toBe(2);
    for (const [i, m] of ms.entries()) {
      expect.soft([...m.宛先].sort(), `${i + 1}通目の宛先が買取部門集計送信メールアドレスの宛先（正本の admin-a@example.test の読み替え）`).toEqual(宛先);
      if (対象) expect.soft(本文の行(m.本文).includes(期待の行(対象)), `${i + 1}通目の本文の一覧に「${対象.商品名},${対象.商品コード}」（正本の「商品A,PC-A-001-015」の読み替え）がある`).toBe(true);
    }
  });
});

// ---- メールのヘッダ ----

/** 元の文のヘッダ（名前は小文字。折り返しをつなぎ、=?utf-8?B?…?= などの書き方を戻す） */
function ヘッダを読む(src: string): Record<string, string> {
  const 頭 = src.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, " ");
  const out: Record<string, string> = {};
  for (const l of 頭.split(/\r?\n/)) {
    const i = l.indexOf(":");
    if (i <= 0) continue;
    const k = l.slice(0, i).trim().toLowerCase();
    if (!(k in out)) out[k] = 書き方を戻す(l.slice(i + 1).trim());
  }
  return out;
}
function 書き方を戻す(v: string): string {
  return v.replace(/(\?=)\s+(=\?)/g, "$1$2").replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs: string, enc: string, t: string) => {
    const buf = enc.toUpperCase() === "B"
      ? Buffer.from(t, "base64")
      : Buffer.from(t.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1");
    return buf.toString(/utf-?8/i.test(cs) ? "utf-8" : "latin1");
  });
}
function 差出人を分ける(v: string): { 名前: string; アドレス: string } {
  const m = v.match(/^(.*)<([^>]+)>\s*$/);
  if (!m) return { 名前: "", アドレス: v.trim() };
  return { 名前: m[1].trim().replace(/^"(.*)"$/, "$1"), アドレス: m[2].trim() };
}
const アドレスだけ = (v: string): string => (v.match(/<([^>]+)>/)?.[1] ?? v).trim();
