/**
 * B05-06 ポイント重複登録チェックバッチ。正本: cases/B05-06_test_cases.tsv
 * 実装したのは 001・003・005・008・015・016。
 * 実装しないもの:
 *  - 006（スマレジ通信エラー送信メールアドレスを空にする）: 共有の設定を書き換えることになる。
 *  - 012〜014（ポイント履歴の取得で例外を起こす＝データベースを止める）: 共有の開発環境では止められない。cron の回の終了コード・標準エラー出力も残らない。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b05-06-cron.ts）:
 * - 準備の回: シードが会員・受注・ポイント履歴を作り、減算の発行日時から決まる「予定の cron の回」（毎日 4:00）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1（008 は手順2）で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   その回の開始の5秒前から終了の60秒後までに、送信先あてに届いた件名「ポイント重複登録通知メール」のメールを見る。
 * - 015 は3回流す（準備の回 → 1回目の回の確かめと、2回目のための発行日時の書き直し → 2回目の回の確かめ）。
 * - 正本の「実行コンソールで起動する」は、cron の回（引数なし）を待つことに読み替える（E2E からは流さない）。
 * - ほかの方の受注が同じ回に載ったときは、載らないことを見る 016 は「未判定: …」で止める（合否を付けない）。
 */
import { test } from "@playwright/test";
import { MAIL_URL } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { 店舗基本情報 } from "../../db/b02_04_batch";
import { B0506のポイント履歴, B0506の通知先 } from "../../db/b05_06_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0506_COMMAND, B0506_件名, B0506の実行前を読む, B0506の準備, B0506の二回目を用意する, その回に載るはずの受注, 予定の回 } from "../../seeds/b05-06-cron";
import "../../seeds/b05-06-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（共有の開発環境で、ほかの方のデータが結果に混ざる。合否を付けない）`);
}

/** 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）。まだなら止める */
async function 予定の回を確かめる(ctx: CaseCtx, no: string, 予定: 予定の回, 何回目: string): Promise<cronの回> {
  const s = B0506の準備(no);
  const 回 = cronの実行(B0506_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のポイント重複登録チェックの実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。この手順は${何回目}で、予定の回は ${予定.予定}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`${何回目}: cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}）`);
  return r;
}

async function 起動を確かめる(ctx: CaseCtx, no: string, 手順: string): Promise<cronの回> {
  const s = B0506の準備(no);
  supplement("正本の「実行コンソールで『eccube:check-duplicate-point』を起動する」は、バッチサーバーの cron（毎日 4:00・引数なし）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B05-06-${no} の会員・受注・ポイント履歴を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（ポイント重複登録チェック）`);
  return 予定の回を確かめる(ctx, no, s.記録.回, 手順);
}

type 届いたメール = { id: number; 件名: string; 届いた: string; 本文: string; 注文番号: string[] };

/** 本文の「注文番号:」の見出しのあとの行 */
function 本文の注文番号(本文: string): string[] {
  const ls = 本文.split(/\r?\n/).map((l) => l.trim());
  const i = ls.findIndex((l) => /^注文番号[:：]$/.test(l));
  return (i >= 0 ? ls.slice(i + 1) : []).filter(Boolean);
}

async function 回のメール(ctx: CaseCtx, r: cronの回, 説明 = ""): Promise<届いたメール[]> {
  const 通知先 = B0506の通知先().toLowerCase();
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  if (!通知先) throw new Error("追加システム設定の「スマレジ通信エラー送信メールアドレス」が空");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as { id: number; recipients: string[]; subject: string; created_at: string }[];
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out: 届いたメール[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const t = Date.parse(m.created_at);
    if (!(t >= from && t <= to)) continue;
    if (m.subject !== B0506_件名) continue;
    if (!m.recipients.some((x) => x.replace(/[<>]/g, "").trim().toLowerCase() === 通知先)) continue;
    const 本文 = await mailText(m.id);
    out.push({ id: m.id, 件名: m.subject, 届いた: 日本時間の文(t), 本文, 注文番号: 本文の注文番号(本文) });
  }
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）", `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、送信先（アドレスは出さない）あてに届いた件名「${B0506_件名}」のメール（読むだけ）${説明}`, [
    { 見出し: ["番号", "件名", "届いた時刻", "本文の注文番号"], 行: out.map((m) => [m.id, m.件名, m.届いた, m.注文番号.join("・")]) },
  ], out.map((m) => `■ ${m.件名}（${m.届いた}）\n${m.本文}`).join("\n\n"));
  supplement("正本の宛先（admin-b0506-…@example.test）は、追加システム設定の今のスマレジ通信エラー送信メールアドレスに読み替えた（共有の設定は書き換えない）。受け口は全員の共有なので消さず、cron の回の前後に届いたメールだけを見た");
  return out;
}

function 載った注文番号を分ける(r: cronの回, 予定ms: number, mails: 届いたメール[]): void {
  const 載るはず = その回に載るはずの受注(予定ms);
  const 全部 = mails.flatMap((m) => m.注文番号);
  const E2E = new Set(載るはず.map((x) => x.注文番号));
  const ほかの方 = [...new Set(全部.filter((n) => !E2E.has(n)))];
  note(`cron の回 ${r.開始} のメールの注文番号: ${全部.join("・") || "なし"}。この回に載るはずの E2E の受注: ${載るはず.map((x) => `${x.番号}=${x.注文番号}`).join("・") || "なし"}`
    + (ほかの方.length ? `。E2E のどのケースの受注でもない注文番号（ほかの方の受注とみる）: ${ほかの方.join("・")}` : ""));
  if (載るはず.length > 1) supplement(`同じ cron の回に、ほかの B05-06 のケースの重複した受注（${載るはず.map((x) => x.番号).join("・")}）も載る（1回の cron で確かめるため）`);
}

const 注文番号 = (no: string): string => B0506の準備(no).記録.受注.注文番号;
const 何行 = (mails: 届いたメール[], n: string): number => mails.reduce((a, m) => a + m.注文番号.filter((x) => x === n).length, 0);

async function 履歴を出す(ctx: CaseCtx, no: string): Promise<void> {
  const s = B0506の準備(no);
  const h = B0506のポイント履歴(s.記録.会員.会員ID);
  await 読み取った内容を出す(ctx.page, "DB のポイント履歴", `IT-B05-06-${no} の会員（会員ID ${s.記録.会員.会員ID}）のポイント履歴（読むだけ。日時は日本時間）。受注ID ${s.記録.受注.受注ID}・注文番号 ${s.記録.受注.注文番号}`, [
    { 見出し: ["履歴ID", "受注ID", "ポイント増減量", "種類", "備考", "ポイント発行日時", "作成日時"], 行: h.map((x) => [x.履歴ID, x.受注ID, x.増減, x.種類, x.備考, x.発行日時, x.作成日時]) },
  ]);
  supplement(`正本の「注文ID・注文番号は画面が振る」は、DB で足した受注の受注ID ${s.記録.受注.受注ID}・注文番号 ${s.記録.受注.注文番号}（数字8桁。アプリの番号と重ならない「95＋ケースの番号＋時刻の下4桁」）に読み替えた`);
}

caseTest("IT-B05-06-001", async (ctx) => {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "001", "手順1の実行"); await 履歴を出す(ctx, "001"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); 載った注文番号を分ける(回, B0506の準備("001").記録.回.予定ms, mails); });
  await ctx.expected(async () => {
    expect.soft(mails.length, "送信先あてに通知メールが1通届いた").toBe(1);
    expect.soft(何行(mails, 注文番号("001")) > 0 ? "記載あり" : "記載なし", `通知メールに、注文ID ${B0506の準備("001").記録.受注.受注ID} から取得した注文番号「${注文番号("001")}」が記載されている`).toBe("記載あり");
  });
});

caseTest("IT-B05-06-003", async (ctx) => {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "003", "手順1の実行"); await 履歴を出す(ctx, "003"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); 載った注文番号を分ける(回, B0506の準備("003").記録.回.予定ms, mails); });
  await ctx.expected(async () => {
    expect.soft(何行(mails, 注文番号("003")), `ポイント増減量-100と-200の両方が重複していても、注文番号「${注文番号("003")}」が1行だけ記載される`).toBe(1);
  });
});

// ---- メールのヘッダ（spec/b02/b02-04-batch.spec.ts と同じ読み方） ----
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
const 伏せる = (a: string): string => { const m = a.match(/^(.)[^@]*(@.*)$/); return m ? `${m[1]}***${m[2]}` : (a ? "***" : ""); };

caseTest("IT-B05-06-005", async (ctx) => {
  let 回!: cronの回; let mails: 届いたメール[] = []; let 頭: Record<string, string> = {};
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "005", "手順1の実行"); await 履歴を出す(ctx, "005"); });
  await ctx.step(2, async () => {
    mails = await 回のメール(ctx, 回);
    const 自分の = mails.filter((m) => m.注文番号.includes(注文番号("005")));
    if (自分の[0]) 頭 = ヘッダを読む(await mailSource(自分の[0].id));
    const b = 店舗基本情報();
    const from = 差出人を分ける(頭["from"] ?? "");
    await 読み取った内容を出す(ctx.page, "受信したメールのヘッダ", `この回に届いた、注文番号「${注文番号("005")}」を記載した通知メール（番号 ${自分の.map((m) => m.id).join("・") || "なし"}）。アドレスは伏せた`, [
      { 見出し: ["ヘッダ", "メールの値", "店舗基本情報（1番）の値"], 行: [
        ["差出人の名前（From）", from.名前, b.店名],
        ["差出人のアドレス（From）", 伏せる(from.アドレス), 伏せる(b.送信元)],
        ["返信先（Reply-To）", 伏せる(アドレスだけ(頭["reply-to"] ?? "")), 伏せる(b.返信先)],
        ["返送先（Return-Path）", 伏せる(アドレスだけ(頭["return-path"] ?? "")), 伏せる(b.エラー返送先)],
      ] },
    ]);
  });
  await ctx.expected(async () => {
    const b = 店舗基本情報();
    supplement(`店舗基本情報は書き換えない（全員が使う1件だけの設定）。正本の店名「B05-06試験店」・from-b0506@example.test・reply-b0506@example.test・return-b0506@example.test は、今の店舗基本情報（1番。バッチは基点の店舗基本情報を使う）の店名「${b.店名}」・送信元・返信先・送信エラー通知メールアドレスに読み替えた`);
    expect.soft(Object.keys(頭).length > 0 ? "あり" : "なし", `注文番号「${注文番号("005")}」を記載した通知メールが届いた`).toBe("あり");
    const from = 差出人を分ける(頭["from"] ?? "");
    expect.soft(from.名前, "差出人の名前が店舗基本情報の店名").toBe(b.店名);
    expect.soft(from.アドレス.toLowerCase(), "差出人のアドレスが店舗基本情報の送信元メールアドレス").toBe(b.送信元.toLowerCase());
    expect.soft(アドレスだけ(頭["reply-to"] ?? "").toLowerCase(), "返信先が店舗基本情報の返信先メールアドレス").toBe(b.返信先.toLowerCase());
    expect.soft(アドレスだけ(頭["return-path"] ?? "").toLowerCase(), "返送先（Return-Path）が店舗基本情報の送信エラー通知メールアドレス").toBe(b.エラー返送先.toLowerCase());
  });
});

caseTest("IT-B05-06-008", async (ctx) => {
  const no = "008";
  let 前!: ReturnType<typeof B0506の実行前を読む>;
  let 後!: ReturnType<typeof B0506の実行前を読む>;
  await ctx.step(1, async () => {
    const s = B0506の準備(no);
    if (!s.記録.実行前) throw new Error(`記録 ${s.ファイル} に実行前の記録が無い`);
    前 = s.記録.実行前;
    note(`手順1の記録は、準備の回の終わり（${前.読んだ}。予定の回 ${s.記録.回.予定} より前）に DB で読んで記録に残した値を使う`);
    await 読み取った内容を出す(ctx.page, "実行前の記録（DB）", `準備の回の終わり（${前.読んだ}）に読んだ、受注ID ${s.記録.受注.受注ID}・会員ID ${s.記録.会員.会員ID} の値`, [
      { 見出し: ["項目", "値"], 行: [...Object.entries(前.受注 ?? {}).map(([k, v]) => [`受注の${k}`, v]), ["ポイント残高（プレイヤー）", 前.残高.プレイヤー], ["ポイント残高（会員）", 前.残高.会員], ["ポイント履歴の件数", 前.履歴.length]] },
      { 見出し: ["履歴ID", "受注ID", "増減", "種類", "備考", "発行日時", "作成日時"], 行: 前.履歴.map((x) => [x.履歴ID, x.受注ID, x.増減, x.種類, x.備考, x.発行日時, x.作成日時]) },
    ]);
  });
  await ctx.step(2, async () => { await 起動を確かめる(ctx, no, "手順2の実行"); });
  await ctx.step(3, async () => {
    const s = B0506の準備(no);
    後 = B0506の実行前を読む(s.記録.会員.会員ID, s.記録.受注.受注ID);
    await 読み取った内容を出す(ctx.page, "実行後の値（DB）", `cron の回のあと（${後.読んだ}）に読んだ値（読むだけ）`, [
      { 見出し: ["項目", "実行前", "実行後"], 行: [...Object.keys(前.受注 ?? {}).map((k) => [`受注の${k}`, 前.受注?.[k] ?? "", 後.受注?.[k] ?? ""]), ["ポイント残高（プレイヤー）", 前.残高.プレイヤー, 後.残高.プレイヤー], ["ポイント残高（会員）", 前.残高.会員, 後.残高.会員], ["ポイント履歴の件数", 前.履歴.length, 後.履歴.length]] },
      { 見出し: ["履歴ID", "受注ID", "増減", "種類", "備考", "発行日時", "作成日時"], 行: 後.履歴.map((x) => [x.履歴ID, x.受注ID, x.増減, x.種類, x.備考, x.発行日時, x.作成日時]) },
    ]);
  });
  await ctx.expected(async () => {
    expect.soft(後.受注, `B05-06の実行前後で、受注ID ${B0506の準備(no).記録.受注.受注ID} の受注が変化していない`).toEqual(前.受注);
    expect.soft(後.残高, `会員ID ${B0506の準備(no).記録.会員.会員ID} のポイント残高が変化していない`).toEqual(前.残高);
    expect.soft(後.履歴.length, "ポイント履歴のレコード件数が変化していない").toBe(前.履歴.length);
    expect.soft(後.履歴, "ポイント履歴の内容が変化していない").toEqual(前.履歴);
  });
});

caseTest("IT-B05-06-015", async (ctx) => {
  const no = "015";
  let 一回目!: cronの回; let 二回目!: cronの回;
  let mails1: 届いたメール[] = []; let mails2: 届いたメール[] = [];
  await ctx.step(1, async () => { 一回目 = await 起動を確かめる(ctx, no, "1回目の実行"); await 履歴を出す(ctx, no); });
  await ctx.step(2, async () => {
    mails1 = (await 回のメール(ctx, 一回目, "。1回目の回")).filter((m) => m.注文番号.includes(注文番号(no)));
    note(`1回目の回で、注文番号「${注文番号(no)}」を記載した通知メール: ${mails1.length} 通`);
  });
  await ctx.step(3, async () => {
    const s = B0506の準備(no);
    supplement("正本の「続けて、もう一度起動する」は、次の cron の回（翌日以降の 4:00）を待つことに読み替えた。バッチは実行の1日前からの発行日時だけを見るので、"
      + "1回目の回のあとに、注文番号つきの減算の履歴の発行日時を2回目の予定の回の12時間前に書き直した（E2E の履歴だけ。重複の形は変えない）");
    if (!s.記録.二回目) {
      const 二 = await B0506の二回目を用意する(no);
      await 履歴を出す(ctx, no);
      準備の回で止める(`1回目の回（${一回目.開始}）の確かめのあと、減算の履歴の発行日時を ${二.発行日時} に書き直して記録 ${s.ファイル} に残した（${二.書いた}）`, `2回目の予定の回 ${二.予定} の cron`);
    }
    二回目 = await 予定の回を確かめる(ctx, no, s.記録.二回目, "手順3の2回目の実行");
    if (二回目.開始ms <= 一回目.開始ms) throw new Error("2回目の回が1回目の回より後でない");
  });
  await ctx.step(4, async () => {
    mails2 = (await 回のメール(ctx, 二回目, "。2回目の回")).filter((m) => m.注文番号.includes(注文番号(no)));
  });
  await ctx.expected(async () => {
    const n = 注文番号(no);
    expect.soft(mails1.length, `手順2: 1回目の回のあと、注文番号「${n}」を記載した通知メールが1通`).toBe(1);
    expect.soft(mails1.length + mails2.length, `2回目の回のあと、注文番号「${n}」を記載した通知メールが合計2通`).toBe(2);
    expect.soft(mails2.length > 0 ? 何行(mails2, n) : 0, `2通目の本文にも注文番号「${n}」が1行記載されている`).toBe(1);
  });
});

caseTest("IT-B05-06-016", async (ctx) => {
  const no = "016";
  let 回!: cronの回; let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, no, "手順1の実行"); await 履歴を出す(ctx, no); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); });
  await ctx.expected(async () => {
    const s = B0506の準備(no);
    const 重なり = その回に載るはずの受注(s.記録.回.予定ms);
    if (重なり.length) throw new Error(`予定の回 ${s.記録.回.予定} に、ほかのケースの重複した受注（${重なり.map((x) => `${x.番号}=${x.注文番号}`).join("・")}）がある。準備の重なりの確かめが漏れた`);
    expect.soft(何行(mails, 注文番号(no)), `二重登録の無い注文番号「${注文番号(no)}」が記載されない`).toBe(0);
    if (mails.length > 0 && 何行(mails, 注文番号(no)) === 0) {
      未判定(`この回（${回.開始}）に、E2E の受注でない注文番号（${mails.flatMap((m) => m.注文番号).join("・")}）を載せた通知メールが ${mails.length} 通届いた。正本の「環境内の直近1日のポイント履歴に注文IDとポイント増減量が同じ組が複数ある状態は無い」を満たせなかった`);
    }
    expect.soft(mails.length, "ポイント履歴に二重登録が無く、例外が起きないとき、通知メールの受信件数が0件").toBe(0);
  });
});
