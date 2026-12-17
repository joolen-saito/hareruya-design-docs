/**
 * B08-07 身分証有効期限切れ通知。正本: cases/B08-07_test_cases.tsv
 * 実装したのは 001〜015・017・019〜021・023・027〜030・032・033・042・060・061 の29件。
 * 実装しないもの（2026-12-03）:
 * - 024・025・026・059・063・064: 追加システム設定の送信先を空・2件にする。全員が使う1件だけの設定なので書き換えない（今の値は1件）。
 * - 062: 同じ日にバッチをもう一度起動する。cron は1日1回なので、手で流さないと作れない（判断待ち）。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b08-07-cron.ts）:
 * - 準備の回: シードが会員を作り、次の cron の回（毎日 8:00）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   その回の開始の5秒前から終了の60秒後までに届いたメール・その回のメール送信履歴・会員の今の値を見る。
 * - 正本の「バッチB08-07を起動する」は、cron の回を待つことに読み替える（E2E からは流さない）。
 * - 正本の it_common@hareruyamtg.com は追加システム設定の今の送信先、info@hareruyamtg.com は店舗基本情報（1番）の今の送信元、
 *   reply@example.test・bounce@example.test は店舗基本情報の今の返信先・送信エラーの戻り先に読み替える（全員が使う設定は書き換えない）。
 * - ほかの方の会員も同じ回に通知されうるので、管理者あてのメールの行・メール送信履歴は E2E の会員の分を見る（件数はほかの方の会員の分を除いて見る）。
 * - 017（通知の対象が1人もいない回）は、ほかのケースの会員が通知されない回（ほかのケースの予定の回の2日あと以降）に置く。ほかの方の会員が
 *   その回の対象になると、正本の前提（ほかの会員が0件）が満たせない（届いたメールに 017 の会員の行が無ければ、そのことを記録に残す）。
 */
import { test } from "@playwright/test";
import { MAIL_URL, SETUP_ADMIN } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { loginAdmin } from "../../lib/session";
import { 店舗基本情報 } from "../../db/b02_04_batch";
import { B0807のメールテンプレート, B0807のメール送信履歴, B0807の会員, B0807の回の送信履歴, B0807の回の通知の送信履歴, B0807の通知先 } from "../../db/b08_07_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { M08CustomerEditPage } from "../../pages/admin/m08_customer_edit";
import { M08CustomerListPage } from "../../pages/admin/m08_customer_list";
import { MallMailPage } from "../../pages/admin/m10_09_mall_mail";
import { B0807_COMMAND, B0807_件名_会員, B0807_件名_管理者, B0807のシード, 作った会員 } from "../../seeds/b08-07-cron";
import "../../seeds/b08-07-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

type 回の記録 = { 回: cronの回; 予定: string; 実行日: string };

/** 手順1: 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）が流れ終えたことを確かめる。まだなら止める */
async function 起動を確かめる(ctx: CaseCtx, no: string): Promise<回の記録> {
  const ss = B0807のシード(no);
  supplement("正本の「バッチB08-07『身分証有効期限切れ通知』を起動し、終了するまで待つ」は、バッチサーバーの cron（毎日 8:00）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (ss.some((s) => s.今回作った)) 準備の回で止める(`IT-B08-07-${no} の会員を作って記録 ${ss.map((s) => s.ファイル).join("・")} に残した（${ss.map((s) => s.記録.作成完了).join("・")}）`, `予定の回 ${ss[0].記録.回.予定} の cron（身分証有効期限切れ通知）`);
  const 予定 = ss[0].記録.回;
  if (ss.some((s) => s.記録.回.予定ms !== 予定.予定ms)) throw new Error(`IT-B08-07-${no}: シードごとの予定の回が揃っていない（${ss.map((s) => s.記録.回.予定).join("・")}）`);
  const 終え = Math.max(...ss.map((s) => s.記録.作成完了ms));
  const 回 = cronの実行(B0807_COMMAND, 終え);
  await 読み取った内容を出す(ctx.page, "cron の身分証有効期限切れ通知の実行", `準備を終えた ${日本時間の文(終え)} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}（実行日 ${予定.実行日}）`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}・実行日 ${予定.実行日}）`);
  return { 回: r, 予定: 予定.予定, 実行日: 予定.実行日 };
}

const 会員 = (no: string, 控え: string): 作った会員 => {
  for (const s of B0807のシード(no)) { const x = s.記録.会員.find((m) => m.控え === 控え); if (x) return x; }
  throw new Error(`B08-07 ${no} の記録に会員 ${控え} が無い`);
};

// ---- メールの受け口 ----
type 届いたメール = { id: number; 宛先: string[]; 件名: string; 届いた: string; 届いたms: number };
type 一覧の行 = { id: number; recipients: string[]; subject: string; created_at: string };
const アドレス = (v: string) => v.replace(/[<>]/g, "").trim().toLowerCase();
const 伏せる = (a: string): string => { const m = a.match(/^(.)[^@]*(@.*)$/); return m ? `${m[1]}***${m[2]}` : (a ? "***" : ""); };

/** 予定の回の前後（開始の5秒前〜終了の60秒後）に届いたメール（宛先・件名を問わない。一覧を1回だけ読む） */
const 回のメールの控え = new Map<number, 届いたメール[]>();
async function 回のメール(r: cronの回): Promise<届いたメール[]> {
  if (回のメールの控え.has(r.開始ms)) return 回のメールの控え.get(r.開始ms)!;
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as 一覧の行[];
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out = list.filter((m) => { const t = Date.parse(m.created_at); return t >= from && t <= to; }).sort((a, b) => a.id - b.id)
    .map((m) => ({ id: m.id, 宛先: m.recipients.map(アドレス), 件名: m.subject, 届いた: 日本時間の文(Date.parse(m.created_at)), 届いたms: Date.parse(m.created_at) }));
  回のメールの控え.set(r.開始ms, out);
  return out;
}
const 本文の控え = new Map<number, string>();
async function 本文(id: number): Promise<string> {
  if (!本文の控え.has(id)) 本文の控え.set(id, await mailText(id));
  return 本文の控え.get(id)!;
}

/** 手順: 会員のメールボックス（受信メール一覧）を開く。回のあいだにその会員あてに届いたメール */
async function 会員のメールボックス(ctx: CaseCtx, r: cronの回, xs: 作った会員[]): Promise<Map<string, 届いたメール[]>> {
  const all = await 回のメール(r);
  const out = new Map(xs.map((x) => [x.控え, all.filter((m) => m.宛先.includes(x.メール.toLowerCase()))]));
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）の会員のメールボックス",
    `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、会員あてに届いたメール（読むだけ）`, [
      { 見出し: ["会員", "会員ID", "メールアドレス", "回のあいだに届いた通数", "件名（番号・届いた時刻）"], 行: xs.map((x) => {
        const ms = out.get(x.控え)!;
        return [x.控え, x.会員ID, x.メール, ms.length, ms.map((m) => `${m.件名}（${m.id}・${m.届いた}）`).join(" ／ ")];
      }) },
    ]);
  supplement("メールの受け口は全員の共有なので受信履歴を消さず、会員のメールアドレス（正本の値に実行の印を付けたもの）あてに、予定の cron の回の前後に届いたメールだけを見た");
  return out;
}

type 管理者メール = 届いたメール & { 本文: string; 行: string[] };
/** 手順: 送信先（正本の it_common@hareruyamtg.com）のメールボックスを開き、届いたメールの本文を開く */
async function 送信先のメールボックス(ctx: CaseCtx, r: cronの回, xs: 作った会員[]): Promise<管理者メール[]> {
  const 先 = B0807の通知先();
  if (先.length !== 1) throw new Error(`追加システム設定の「身分証の有効期限切れ会員送信メールアドレス」が ${先.length} 件（1件のはず）`);
  const all = (await 回のメール(r)).filter((m) => m.宛先.includes(先[0]));
  const out: 管理者メール[] = [];
  for (const m of all) { const 文 = await 本文(m.id); out.push({ ...m, 本文: 文, 行: 文.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) }); }
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）の送信先のメールボックス",
    `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、追加システム設定の送信先（アドレスは出さない）あてに届いたメール（読むだけ）。`
    + "本文には、ほかの方の会員の行も並ぶ。ここには、見出しの行とこのケースの会員の行だけを出す", [
      { 見出し: ["番号", "件名", "届いた時刻", "本文の行数", "1行目"], 行: out.map((m) => [m.id, m.件名, m.届いた, m.行.length, m.行[0] ?? ""]) },
      { 見出し: ["会員", "会員ID", "載ったメール", "本文の行（何行目）", "行の文"], 行: xs.map((x) => {
        const hit = out.map((m) => ({ m, i: m.行.findIndex((l) => l.split(" ")[0] === x.会員ID) })).find((y) => y.i >= 0);
        return [x.控え, x.会員ID, hit ? String(hit.m.id) : "載っていない", hit ? hit.i + 1 : "", hit ? hit.m.行[hit.i] : ""];
      }) },
    ]);
  supplement("正本の宛先 it_common@hareruyamtg.com は、追加システム設定の今の「身分証の有効期限切れ会員送信メールアドレス」（1件）に読み替えた（共有の設定は書き換えない）。"
    + "受け口は全員の共有なので消さず、cron の回の前後に届いたメールだけを見た");
  return out;
}
/** 本文の行のうち、会員IDで始まる行（会員ID と氏名を半角の空白で区切った行） */
const 会員の行 = (m: 管理者メール, 会員ID: string): { i: number; 文: string } | null => {
  const i = m.行.findIndex((l) => l.split(" ")[0] === 会員ID);
  return i >= 0 ? { i, 文: m.行[i] } : null;
};

// ---- メールのヘッダ（spec/b08/b08-03-cron.spec.ts と同じ読み方） ----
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
const アドレスだけ = (v: string): string => (v.match(/<([^>]+)>/)?.[1] ?? v).trim().toLowerCase();

/** 1通のヘッダ（送信元・返信先・送信エラーの戻り先）。戻り先は Return-Path の行、無ければ受け口が受けた送信者（エンベロープ） */
async function ヘッダの値(id: number): Promise<{ 送信元: string; 返信先: string; 戻り先: string; 戻り先の出どころ: string; 日時: string; 日時ms: number; 件名: string }> {
  const 頭 = ヘッダを読む(await mailSource(id));
  let 戻り先 = 頭["return-path"] ? アドレスだけ(頭["return-path"]) : "";
  let 出どころ = "Return-Path の行";
  if (!戻り先 && MAIL_URL) {
    const j = (await (await fetch(`${MAIL_URL}/messages/${id}.json`)).json()) as { sender?: string };
    戻り先 = アドレス(j.sender ?? ""); 出どころ = "受け口が受けた送信者（エンベロープの MAIL FROM）";
  }
  const 日時ms = Date.parse(頭["date"] ?? "");
  return { 送信元: アドレスだけ(頭["from"] ?? ""), 返信先: アドレスだけ(頭["reply-to"] ?? ""), 戻り先, 戻り先の出どころ: 出どころ, 日時: Number.isNaN(日時ms) ? "" : 日時本文(日時ms), 日時ms, 件名: 頭["subject"] ?? "" };
}
const 日時本文 = (ms: number) => 日本時間の文(ms);
const 詰める = (s: string) => s.replace(/[ \t\r\n]+/g, "");

/** DB の会員の今の値（読むだけ） */
async function 会員の値を出す(ctx: CaseCtx, xs: 作った会員[], 題: string) {
  const vs = xs.map((x) => ({ x, c: B0807の会員(x.会員ID) }));
  await 読み取った内容を出す(ctx.page, 題, "DB の会員・選手の今の値（読むだけ）", [
    { 見出し: ["会員", "会員ID", "本人確認ステータスID", "本人確認ステータス", "身分証有効期限日", "準備の回の身分証有効期限日"], 行: vs.map(({ x, c }) => [x.控え, x.会員ID, c?.本人確認ステータスID || "（未設定）", c?.本人確認ステータス ?? "", c?.身分証有効期限 || "（未設定）", `${x.身分証有効期限 || "（未設定）"}（${x.期限の定め}）`]) },
  ]);
  return new Map(vs.map(({ x, c }) => [x.控え, c]));
}

/** DB の会員のメール送信履歴のうち、回のあいだ（開始の2秒前〜終了の2秒後）のもの（読むだけ） */
async function 会員の送信履歴を出す(ctx: CaseCtx, r: cronの回, xs: 作った会員[], 題: string) {
  const 中 = (ms: number) => ms >= r.開始ms - 2_000 && ms <= (r.終了ms ?? r.開始ms) + 2_000;
  const hs = B0807のメール送信履歴(xs.map((x) => x.会員ID)).filter((h) => 中(h.送信日時ms));
  await 読み取った内容を出す(ctx.page, 題, `DB のメール送信履歴のうち、会員あてで送信日時が cron の回 ${r.開始}〜${r.終了}（前後2秒）のもの（読むだけ）`, [
    { 見出し: ["履歴ID", "会員ID", "送信日時", "件名", "使用したテンプレート", "作成者", "本文の行数"], 行: hs.map((h) => [h.履歴ID, h.会員ID, h.送信日時, h.件名, `${h.テンプレート名}（${h.テンプレートのファイル名}）`, h.作成者 || "（未設定）", h.本文.split(/\r?\n/).filter((l) => l.trim()).length]) },
  ]);
  return hs;
}

// ================= ケース =================

caseTest("IT-B08-07-001", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const x = () => 会員("001", "〔会員ID-807001001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "001"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, [x()]); });
  await ctx.expected(async () => {
    expect.soft(ms.length, "送信先（it_common@hareruyamtg.com に読み替え）宛のメールが1通受信される").toBe(1);
    expect.soft(ms.some((m) => 会員の行(m, x().会員ID) !== null), `本文に〔会員ID-807001001〕（${x().会員ID}）が記載される`).toBe(true);
  });
});

caseTest("IT-B08-07-002", async (ctx) => {
  let 回!: 回の記録; let box = new Map<string, 届いたメール[]>();
  const b = () => 会員("002", "〔会員ID-807002002〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "002"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, 回.回, [会員("002", "〔会員ID-807002001〕"), b()]); });
  await ctx.expected(async () => {
    expect.soft(box.get(b().控え)!.length, `身分証有効期限が実行日の1年後の ${b().メール} 宛のメールが0通`).toBe(0);
  });
});

caseTest("IT-B08-07-003", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const a = () => 会員("003", "〔会員ID-807003001〕"); const b = () => 会員("003", "〔会員ID-807003002〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "003"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, [a(), b()]); });
  await ctx.expected(async () => {
    expect.soft(ms.length, "送信先（it_common@hareruyamtg.com に読み替え）宛のメールが1通受信される").toBe(1);
    expect.soft(ms.some((m) => 会員の行(m, a().会員ID) !== null), `本文に〔会員ID-807003001〕（${a().会員ID}。オンライン本人確認済み）が記載される`).toBe(true);
    expect.soft(ms.some((m) => 会員の行(m, b().会員ID) !== null), `本文に〔会員ID-807003002〕（${b().会員ID}。簡易書留確認済み）が記載される`).toBe(true);
  });
});

caseTest("IT-B08-07-004", async (ctx) => {
  let v = new Map<string, ReturnType<typeof B0807の会員>>();
  const x = () => 会員("004", "〔会員ID-807004001〕");
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "004"); });
  await ctx.step(2, async () => { v = await 会員の値を出す(ctx, [x()], "DB の〔会員ID-807004001〕の身分証有効期限日"); });
  await ctx.expected(async () => {
    expect.soft(v.get(x().控え)?.身分証有効期限 ?? "（会員が無い）", `〔会員ID-807004001〕（${x().会員ID}）の身分証有効期限日が未設定値(NULL)`).toBe("");
  });
});

caseTest("IT-B08-07-005", async (ctx) => {
  let v = new Map<string, ReturnType<typeof B0807の会員>>();
  const x = () => 会員("005", "〔会員ID-807005001〕");
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "005"); });
  await ctx.step(2, async () => { v = await 会員の値を出す(ctx, [x()], "DB の〔会員ID-807005001〕の本人確認ステータスID"); });
  await ctx.expected(async () => {
    expect.soft(v.get(x().控え)?.本人確認ステータスID ?? "（会員が無い）", `〔会員ID-807005001〕（${x().会員ID}）の本人確認ステータスIDが0（未設定）`).toBe("0");
  });
});

caseTest("IT-B08-07-006", async (ctx) => {
  let v = new Map<string, ReturnType<typeof B0807の会員>>();
  const xs = () => ["〔会員ID-807006001〕", "〔会員ID-807006002〕", "〔会員ID-807006003〕"].map((k) => 会員("006", k));
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "006"); });
  await ctx.step(2, async () => { v = await 会員の値を出す(ctx, xs(), "DB の〔会員ID-807006001〕〜〔会員ID-807006003〕の身分証有効期限日"); });
  await ctx.expected(async () => {
    for (const x of xs()) expect.soft(v.get(x.控え)?.身分証有効期限 ?? "（会員が無い）", `${x.控え}（${x.会員ID}）の身分証有効期限日が未設定値(NULL)`).toBe("");
  });
});

/** 007・008 の手順2: 管理画面の会員検索一覧で会員IDを検索し、会員登録編集画面を開く */
async function 会員編集を開く(ctx: CaseCtx, x: 作った会員): Promise<M08CustomerEditPage> {
  await loginAdmin(ctx.page, SETUP_ADMIN);
  const l = new M08CustomerListPage(ctx.page);
  await l.open();
  await l.検索語を入れる(x.会員ID);
  await l.検索する();
  const ids = await l.結果の会員ID();
  if (!ids.includes(x.会員ID)) throw new Error(`会員検索一覧で会員ID ${x.会員ID} を検索したが、結果に無い（${ids.join("・") || "0件"}）`);
  note(`会員検索一覧で会員ID ${x.会員ID} を検索し、結果 ${ids.length} 件の中にその会員の行がある`);
  const ed = new M08CustomerEditPage(ctx.page);
  const s = await ed.open(x.会員ID);
  if (s !== 200) throw new Error(`会員ID ${x.会員ID} の会員登録/編集画面を開けない（応答 ${s}）`);
  supplement("会員登録編集画面は、検索結果の行から開くかわりに、同じ会員IDの編集画面のURLを開いた");
  return ed;
}

caseTest("IT-B08-07-007", async (ctx) => {
  let ed!: M08CustomerEditPage; let 選択 = "";
  const x = () => 会員("007", "〔会員ID-807007001〕");
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "007"); });
  await ctx.step(2, async () => { ed = await 会員編集を開く(ctx, x()); });
  await ctx.step(3, async () => { 選択 = await ed.ラジオ選択中("Player][IdentityConfirmStatus"); note(`本人確認ステータスの選択: ${選択 || "（選ばれていない）"}`); });
  await ctx.expected(async () => {
    expect.soft(選択, `〔会員ID-807007001〕（${x().会員ID}）の本人確認ステータスが「簡易書留確認済み」のまま`).toBe("簡易書留確認済み");
  });
});

caseTest("IT-B08-07-008", async (ctx) => {
  let ed!: M08CustomerEditPage; let 欄 = "";
  const x = () => 会員("008", "〔会員ID-807008001〕");
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "008"); });
  await ctx.step(2, async () => { ed = await 会員編集を開く(ctx, x()); });
  await ctx.step(3, async () => {
    欄 = (await ed.f("Player][id_expiration_date").getAttribute("value")) ?? "";
    note(`身分証有効期限の欄（オンライン本人確認のモーダルの欄。画面に入っている値）: ${欄 || "（空）"}`);
  });
  await ctx.expected(async () => {
    const 日 = x().身分証有効期限;
    expect.soft(欄, `〔会員ID-807008001〕（${x().会員ID}）の身分証有効期限が実行日の1年後の日付（${日}）のまま`).toBe(日);
  });
});

caseTest("IT-B08-07-009", async (ctx) => {
  let 回!: 回の記録; let box1 = new Map<string, 届いたメール[]>(); let box2 = new Map<string, 届いたメール[]>();
  const a = () => 会員("009", "〔会員ID-807009001〕"); const b = () => 会員("009", "〔会員ID-807009002〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "009"); });
  await ctx.step(2, async () => { box1 = await 会員のメールボックス(ctx, 回.回, [a()]); });
  await ctx.step(3, async () => { box2 = await 会員のメールボックス(ctx, 回.回, [b()]); });
  await ctx.expected(async () => {
    expect.soft(box1.get(a().控え)!.length, `${a().メール}（オンライン本人確認済み）宛にメールが1通受信される`).toBe(1);
    expect.soft(box2.get(b().控え)!.length, `${b().メール}（簡易書留確認済み）宛にメールが1通受信される`).toBe(1);
  });
});

caseTest("IT-B08-07-010", async (ctx) => {
  let 回!: 回の記録; let 会員の送信元 = ""; let 管理者の送信元 = "";
  const x = () => 会員("010", "〔会員ID-807010001〕");
  const b = 店舗基本情報();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "010"); });
  await ctx.step(2, async () => {
    const m = (await 会員のメールボックス(ctx, 回.回, [x()])).get(x().控え)![0];
    会員の送信元 = m ? (await ヘッダの値(m.id)).送信元 : "";
    note(`会員宛メール ${m?.id ?? "（無い）"} の送信元: ${伏せる(会員の送信元)}（店舗基本情報の送信元: ${伏せる(b.送信元)}）`);
  });
  await ctx.step(3, async () => {
    const ms = await 送信先のメールボックス(ctx, 回.回, [x()]);
    const m = ms.find((y) => 会員の行(y, x().会員ID)) ?? ms[0];
    管理者の送信元 = m ? (await ヘッダの値(m.id)).送信元 : "";
    note(`送信先宛メール ${m?.id ?? "（無い）"} の送信元: ${伏せる(管理者の送信元)}`);
  });
  await ctx.expected(async () => {
    supplement("正本の送信元 info@hareruyamtg.com は、店舗基本情報が全員の使う1件だけの設定なので書き換えず、今の店舗基本情報（1番）の送信元に読み替えた（アドレスは一部を伏せて記録）");
    expect.soft(会員の送信元, "会員宛メールの送信元が info@hareruyamtg.com（店舗基本情報の送信元に読み替え）").toBe(b.送信元.toLowerCase());
    expect.soft(管理者の送信元, "送信先（it_common@hareruyamtg.com に読み替え）宛メールの送信元が info@hareruyamtg.com（店舗基本情報の送信元に読み替え）").toBe(b.送信元.toLowerCase());
  });
});

caseTest("IT-B08-07-011", async (ctx) => {
  let 回!: 回の記録; let ms: 届いたメール[] = [];
  const x = () => 会員("011", "〔会員ID-807011001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "011"); });
  await ctx.step(2, async () => { ms = (await 会員のメールボックス(ctx, 回.回, [x()])).get(x().控え)!; note(`受信したメールの件名: ${ms.map((m) => `「${m.件名}」`).join("・") || "（無い）"}`); });
  await ctx.expected(async () => {
    expect.soft(ms.length, `${x().メール} 宛のメールが1通`).toBe(1);
    expect.soft(ms[0]?.件名 ?? "（無い）", "会員宛メールの件名").toBe(B0807_件名_会員);
  });
});

caseTest("IT-B08-07-012", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const x = () => 会員("012", "〔会員ID-807012001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "012"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, [x()]); note(`受信したメールの件名: ${ms.map((m) => `「${m.件名}」`).join("・") || "（無い）"}`); });
  await ctx.expected(async () => {
    expect.soft(ms.length, "送信先（it_common@hareruyamtg.com に読み替え）宛のメールが1通").toBe(1);
    expect.soft(ms[0]?.件名 ?? "（無い）", "送信先宛メールの件名").toBe(B0807_件名_管理者);
  });
});

caseTest("IT-B08-07-013", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const xs = () => ["〔会員ID-807013001〕", "〔会員ID-807013002〕", "〔会員ID-807013003〕"].map((k) => 会員("013", k));
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "013"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, xs()); });
  await ctx.expected(async () => {
    const m = ms[0];
    const 行 = xs().map((x) => (m ? 会員の行(m, x.会員ID) : null));
    expect.soft(ms.length, "送信先宛のメールが1通").toBe(1);
    xs().forEach((x, i) => {
      expect.soft(行[i]?.文 ?? "（行が無い）", `${x.控え}（${x.会員ID}）の行が「会員ID ユーザー名」を半角の空白で区切った1行`).toBe(`${x.会員ID} ${x.姓} ${x.名}`);
    });
    expect.soft(new Set(行.filter(Boolean).map((y) => y!.i)).size, "3名がユーザーごとに別の行").toBe(3);
  });
});

caseTest("IT-B08-07-014", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const x = () => 会員("014", "〔会員ID-807014001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "014"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, [x()]); });
  await ctx.expected(async () => {
    const 行 = ms.map((m) => 会員の行(m, x().会員ID)).find(Boolean)?.文 ?? "";
    note(`〔会員ID-807014001〕の行: ${行 || "（無い）"}`);
    expect.soft(行.split(" ").slice(1).includes("B0807-014-S1"), `本文の〔会員ID-807014001〕（${x().会員ID}）の行に名前(姓) B0807-014-S1 が含まれる`).toBe(true);
    expect.soft(行.split(" ").slice(1).includes("B0807-014-N1"), `本文の〔会員ID-807014001〕（${x().会員ID}）の行に名前(名) B0807-014-N1 が含まれる`).toBe(true);
  });
});

caseTest("IT-B08-07-015", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const xs = () => ["〔会員ID-807015001〕", "〔会員ID-807015002〕", "〔会員ID-807015003〕"].map((k) => 会員("015", k));
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "015"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, xs()); });
  await ctx.expected(async () => {
    expect.soft(ms.length, "送信先宛のメールが1通受信される").toBe(1);
    for (const x of xs()) expect.soft(ms[0] ? 会員の行(ms[0], x.会員ID) !== null : false, `本文に${x.控え}（${x.会員ID}）が記載される`).toBe(true);
  });
});

caseTest("IT-B08-07-019", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const x = () => 会員("019", "〔会員ID-807019001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "019"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, [x()]); });
  await ctx.expected(async () => {
    const m = ms.find((y) => 会員の行(y, x().会員ID));
    const 見出し = m ? m.行.findIndex((l) => l === "会員ID 氏名") : -1;
    const 自分 = m ? 会員の行(m, x().会員ID)!.i : -1;
    note(`見出しの行: ${見出し >= 0 ? `${見出し + 1}行目` : "無い"}・〔会員ID-807019001〕の行: ${自分 >= 0 ? `${自分 + 1}行目` : "無い"}`);
    expect.soft(見出し >= 0, "本文に「会員ID 氏名」の行がある").toBe(true);
    expect.soft(見出し >= 0 && 自分 > 見出し, `〔会員ID-807019001〕（${x().会員ID}）の行が「会員ID 氏名」の行より後にある`).toBe(true);
  });
});

caseTest("IT-B08-07-020", async (ctx) => {
  let 回!: 回の記録; let 受件名 = ""; let 受本文 = ""; let 画件名 = ""; let 画本文 = "";
  const x = () => 会員("020", "〔会員ID-807020001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "020"); });
  await ctx.step(2, async () => {
    const m = (await 会員のメールボックス(ctx, 回.回, [x()])).get(x().控え)![0];
    受件名 = m?.件名 ?? ""; 受本文 = m ? await 本文(m.id) : "";
    await 読み取った内容を出す(ctx.page, "受信した会員宛メール", `メール ${m?.id ?? "（無い）"} の件名と本文（読むだけ）`, [{ 見出し: ["件名"], 行: [[受件名]] }, { 見出し: ["本文の行"], 行: 受本文.split(/\r?\n/).map((l) => [l]) }]);
  });
  await ctx.step(3, async () => {
    const t = B0807のメールテンプレート();
    if (!t) throw new Error("メールテンプレート「身分証有効期限切れ通知メール」が無い");
    await loginAdmin(ctx.page, SETUP_ADMIN);
    // テンプレート46は自動送信の印が無い（手動送信のテンプレート）ので、自動送信メールの画面では開けない（12/04 の確かめの回で空の画面だった）。
    // モール共有の手動送信のテンプレートの編集画面（メールテンプレート設定 /mall/mail/<ID>）で開く。
    const p = new MallMailPage(ctx.page);
    const s = await p.開く(t.テンプレートID);
    if (s !== 200) throw new Error(`メールテンプレート設定の「${t.名称}」（${t.テンプレートID}）の画面を開けない（応答 ${s}）`);
    if (!(await p.編集画面である())) throw new Error(`メールテンプレート設定の「${t.名称}」（${t.テンプレートID}）の編集画面ではない`);
    await expect(p.名称, "開いたテンプレートの名前").toHaveValue(t.名称);
    const v = await p.値を読む();
    画件名 = v.件名;
    // 本文は、画面の上から順に並ぶ欄（雛形の前文・ヘッダー・雛形の本文・フッター・雛形の後文）の文をつないだもの
    const 欄 = await ctx.page.locator("#form1 textarea, #form1 pre").evaluateAll((els) => els.map((e) => (e.tagName === "PRE" ? e.textContent ?? "" : (e as HTMLTextAreaElement).value).replace(/\r\n/g, "\n")));
    画本文 = 欄.filter((x) => x.trim()).join("\n");
    note(`管理画面のメールテンプレート設定「${t.名称}」: 件名「${画件名}」・本文の欄 ${欄.length} 個（文のある欄 ${欄.filter((x) => x.trim()).length} 個）・ヘッダー ${v.ヘッダー.length} 文字・フッター ${v.フッター.length} 文字`);
    supplement("メールテンプレート「身分証有効期限切れ通知メール」は手動送信のテンプレート（自動送信の印が無い）なので、管理画面のメールテンプレート設定（/mall/mail/<テンプレートID>）で開いた。"
      + "正本の「試験用の固定文面を登録する」は共有の設定なので行わず、今の件名・本文で比べた。本文は半角の空白・改行を除いて比べた");
  });
  await ctx.expected(async () => {
    expect.soft(受件名, "受信した会員宛メールの件名が、メールテンプレートの件名と同じ").toBe(画件名);
    expect.soft(詰める(受本文), "受信した会員宛メールの本文が、メールテンプレートの本文と同じ（半角の空白・改行を除いて比べる）").toBe(詰める(画本文));
  });
});

caseTest("IT-B08-07-017", async (ctx) => {
  let 回!: 回の記録; let ms: 管理者メール[] = [];
  const x = () => 会員("017", "〔会員ID-807017001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "017"); });
  await ctx.step(2, async () => { ms = await 送信先のメールボックス(ctx, 回.回, [x()]); });
  await ctx.expected(async () => {
    const この回の = ms.filter((m) => m.件名 === B0807_件名_管理者);
    const ほか = ms.filter((m) => m.件名 !== B0807_件名_管理者);
    if (ほか.length) note(`回の前後に送信先へ届いた、件名の違うメール（この回のバッチのものではない）: ${ほか.map((m) => `${m.件名}（${m.id}・${m.届いた}）`).join(" ／ ")}`);
    if (この回の.length) {
      note(`回の前後に「${B0807_件名_管理者}」が ${この回の.length} 通届いた（本文の会員の行の数 ${この回の.map((m) => m.行.filter((l) => /^\d+ /.test(l)).length).join("・")}。`
        + `〔会員ID-807017001〕（${x().会員ID}）の行は${この回の.some((m) => 会員の行(m, x().会員ID)) ? "ある" : "無い（ほかの方の会員が通知の対象になった。正本の前提「本ケース専用会員以外の会員を0件にする」が共有の開発環境では満たせない）"}）`);
    }
    supplement("回の前後に送信先へ届いたメールのうち、件名「" + B0807_件名_管理者 + "」のものを数えた（受け口は全員の共有。件名の違うメールはこのバッチのものではない）");
    expect.soft(この回の.length, `身分証有効期限が実行日の1年後の会員だけのとき、送信先（it_common@hareruyamtg.com の読み替え）宛のメールが0通`).toBe(0);
  });
});

caseTest("IT-B08-07-021", async (ctx) => {
  let 回!: 回の記録; let box = new Map<string, 届いたメール[]>();
  const x = () => 会員("021", "〔会員ID-807021001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "021"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, 回.回, [x()]); });
  await ctx.expected(async () => {
    expect.soft(box.get(x().控え)!.length, `身分証有効期限が実行日の15日後の ${x().メール} 宛のメールが0通`).toBe(0);
  });
});

caseTest("IT-B08-07-023", async (ctx) => {
  let 回!: 回の記録; let box = new Map<string, 届いたメール[]>();
  const x = () => 会員("023", "〔会員ID-807023001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "023"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, 回.回, [x()]); });
  await ctx.expected(async () => {
    expect.soft(box.get(x().控え)!.length, `身分証有効期限が未設定の ${x().メール} 宛のメールが0通`).toBe(0);
  });
});

caseTest("IT-B08-07-027", async (ctx) => {
  let 回!: 回の記録; let 受件名 = ""; let 受本文 = ""; let hs: ReturnType<typeof B0807のメール送信履歴> = [];
  const x = () => 会員("027", "〔会員ID-807027001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "027"); });
  await ctx.step(2, async () => {
    const m = (await 会員のメールボックス(ctx, 回.回, [x()])).get(x().控え)![0];
    受件名 = m?.件名 ?? ""; 受本文 = m ? await 本文(m.id) : "";
  });
  await ctx.step(3, async () => { hs = await 会員の送信履歴を出す(ctx, 回.回, [x()], "DB の〔会員ID-807027001〕のメール配信履歴"); });
  await ctx.expected(async () => {
    const h = hs[0];
    expect.soft(hs.length, `〔会員ID-807027001〕（${x().会員ID}）の回のあいだのメール配信履歴が1件`).toBe(1);
    expect.soft(h?.件名 ?? "（無い）", "メール配信履歴の件名が、受信したメールの件名と同じ").toBe(受件名);
    expect.soft(詰める(h?.本文 ?? ""), "メール配信履歴の本文が、受信したメールの本文と同じ（半角の空白・改行を除いて比べる）").toBe(詰める(受本文));
  });
});

caseTest("IT-B08-07-028", async (ctx) => {
  let 回!: 回の記録; let hs: ReturnType<typeof B0807のメール送信履歴> = [];
  const x = () => 会員("028", "〔会員ID-807028001〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "028"); });
  await ctx.step(2, async () => { hs = await 会員の送信履歴を出す(ctx, 回.回, [x()], "DB の〔会員ID-807028001〕のメール配信履歴（使用したメールテンプレート）"); });
  await ctx.expected(async () => {
    expect.soft(hs.length, `〔会員ID-807028001〕（${x().会員ID}）の回のあいだのメール配信履歴が1件`).toBe(1);
    expect.soft(hs[0]?.テンプレート名 ?? "（無い）", "メール配信履歴の使用したメールテンプレートが「身分証有効期限切れ通知メール」").toBe("身分証有効期限切れ通知メール");
  });
});

caseTest("IT-B08-07-029", async (ctx) => {
  let 回!: 回の記録; let 受日時 = ""; let hs: ReturnType<typeof B0807のメール送信履歴> = [];
  const x = () => 会員("029", "〔会員ID-B0807-029〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "029"); });
  await ctx.step(2, async () => {
    const m = (await 会員のメールボックス(ctx, 回.回, [x()])).get(x().控え)![0];
    const h = m ? await ヘッダの値(m.id) : null;
    受日時 = h?.日時 ?? "";
    note(`受信したメール ${m?.id ?? "（無い）"} の送信日時（Date の行）: ${受日時 || "（無い）"}・受け口が受けた時刻: ${m?.届いた ?? ""}`);
  });
  await ctx.step(3, async () => { hs = await 会員の送信履歴を出す(ctx, 回.回, [x()], "DB の〔会員ID-B0807-029〕のメール配信履歴（送信日時）"); });
  await ctx.expected(async () => {
    expect.soft(hs.length, `〔会員ID-B0807-029〕（${x().会員ID}）の回のあいだのメール配信履歴が1件`).toBe(1);
    expect.soft(hs[0]?.送信日時 ?? "（無い）", "メール配信履歴の送信日時が、受信したメールの送信日時（Date の行。日本時間・秒まで）と同じ").toBe(受日時);
  });
});

caseTest("IT-B08-07-030", async (ctx) => {
  let 回!: 回の記録; let hs: { 履歴ID: string; 会員ID: string; 送信日時: string }[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "030"); });
  await ctx.step(2, async () => {
    const r = 回.回;
    hs = B0807の回の送信履歴(B0807_件名_管理者, r.開始ms - 2_000, (r.終了ms ?? r.開始ms) + 2_000);
    await 読み取った内容を出す(ctx.page, "DB のメール配信履歴（件名「身分証の有効期限切れ会員の存在を通知するメール」）",
      `DB のメール配信履歴のうち、件名が「${B0807_件名_管理者}」で送信日時が cron の回 ${r.開始}〜${r.終了}（前後2秒）のもの（読むだけ）`, [
        { 見出し: ["履歴ID", "会員ID", "送信日時"], 行: hs.map((h) => [h.履歴ID, h.会員ID || "（未設定）", h.送信日時]) },
      ]);
    supplement("試験DBを作り直さないので、件名が同じ履歴は cron の回のあいだ（前後2秒）に送信日時があるものだけを数えた");
  });
  await ctx.expected(async () => {
    expect.soft(hs.length, `件名が「${B0807_件名_管理者}」のメール配信履歴が0件（cron の回のあいだ）`).toBe(0);
  });
});

caseTest("IT-B08-07-032", async (ctx) => {
  let 回!: 回の記録; let v: Awaited<ReturnType<typeof ヘッダの値>> | null = null;
  const x = () => 会員("032", "〔会員ID-B0807-032〕");
  const b = 店舗基本情報();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "032"); });
  await ctx.step(2, async () => {
    const m = (await 会員のメールボックス(ctx, 回.回, [x()])).get(x().控え)![0];
    v = m ? await ヘッダの値(m.id) : null;
    note(`会員宛メール ${m?.id ?? "（無い）"}: 返信先 ${伏せる(v?.返信先 ?? "")}・送信エラーの戻り先 ${伏せる(v?.戻り先 ?? "")}（${v?.戻り先の出どころ ?? ""}）。店舗基本情報: 返信先 ${伏せる(b.返信先)}・送信エラーの戻り先 ${伏せる(b.エラー返送先)}`);
  });
  await ctx.expected(async () => {
    supplement("正本の reply@example.test・bounce@example.test は、店舗基本情報が全員の使う1件だけの設定なので書き換えず、今の返信受付・送信エラー受付のメールアドレスに読み替えた（アドレスは一部を伏せて記録）");
    expect.soft(v?.返信先 ?? "（メールが無い）", "会員宛メールの返信先が reply@example.test（店舗基本情報の返信受付メールアドレスに読み替え）").toBe(b.返信先.toLowerCase());
    expect.soft(v?.戻り先 ?? "（メールが無い）", "会員宛メールの送信エラーの戻り先が bounce@example.test（店舗基本情報の送信エラー受付メールアドレスに読み替え）").toBe(b.エラー返送先.toLowerCase());
  });
});

caseTest("IT-B08-07-033", async (ctx) => {
  let 回!: 回の記録; let v: Awaited<ReturnType<typeof ヘッダの値>> | null = null;
  const x = () => 会員("033", "〔会員ID-B0807-033〕");
  const b = 店舗基本情報();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "033"); });
  await ctx.step(2, async () => {
    const ms = await 送信先のメールボックス(ctx, 回.回, [x()]);
    const m = ms.find((y) => 会員の行(y, x().会員ID)) ?? ms[0];
    v = m ? await ヘッダの値(m.id) : null;
    note(`送信先宛メール ${m?.id ?? "（無い）"}: 返信先 ${伏せる(v?.返信先 ?? "")}・送信エラーの戻り先 ${伏せる(v?.戻り先 ?? "")}（${v?.戻り先の出どころ ?? ""}）。店舗基本情報: 返信先 ${伏せる(b.返信先)}・送信エラーの戻り先 ${伏せる(b.エラー返送先)}`);
  });
  await ctx.expected(async () => {
    supplement("正本の reply@example.test・bounce@example.test は、店舗基本情報が全員の使う1件だけの設定なので書き換えず、今の返信受付・送信エラー受付のメールアドレスに読み替えた（アドレスは一部を伏せて記録）");
    expect.soft(v?.返信先 ?? "（メールが無い）", "送信先宛メールの返信先が reply@example.test（店舗基本情報の返信受付メールアドレスに読み替え）").toBe(b.返信先.toLowerCase());
    expect.soft(v?.戻り先 ?? "（メールが無い）", "送信先宛メールの送信エラーの戻り先が bounce@example.test（店舗基本情報の送信エラー受付メールアドレスに読み替え）").toBe(b.エラー返送先.toLowerCase());
  });
});

caseTest("IT-B08-07-042", async (ctx) => {
  let 回!: 回の記録; let hs: ReturnType<typeof B0807のメール送信履歴> = [];
  const x = () => 会員("042", "〔会員ID-B0807-042〕");
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "042"); });
  await ctx.step(2, async () => { hs = await 会員の送信履歴を出す(ctx, 回.回, [x()], "DB の〔会員ID-B0807-042〕のメール配信履歴（作成者）"); });
  await ctx.expected(async () => {
    expect.soft(hs.length, `〔会員ID-B0807-042〕（${x().会員ID}）の回のあいだのメール配信履歴が1件`).toBe(1);
    expect.soft(hs[0] ? (hs[0].作成者 || "（未設定）") : "（履歴が無い）", "メール配信履歴の作成者が未設定").toBe("（未設定）");
  });
});

caseTest("IT-B08-07-060", async (ctx) => {
  let 回!: 回の記録; const hs = new Map<string, ReturnType<typeof B0807のメール送信履歴>>();
  const xs = () => ["〔会員ID-B0807-060-1〕", "〔会員ID-B0807-060-2〕", "〔会員ID-B0807-060-3〕"].map((k) => 会員("060", k));
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "060"); });
  for (const [i, n] of [[0, 2], [1, 3], [2, 4]] as const) {
    await ctx.step(n, async () => { const x = xs()[i]; hs.set(x.控え, await 会員の送信履歴を出す(ctx, 回.回, [x], `DB の${x.控え}のメール配信履歴`)); });
  }
  await ctx.expected(async () => {
    const r = 回.回;
    const 回の履歴 = B0807の回の通知の送信履歴(r.開始ms - 2_000, (r.終了ms ?? r.開始ms) + 2_000);
    const 管理者 = (await 回のメール(r)).filter((m) => m.宛先.includes(B0807の通知先()[0] ?? "-"));
    const 載った = new Set<string>();
    for (const m of 管理者) for (const l of (await 本文(m.id)).split(/\r?\n/)) { const id = l.trim().split(" ")[0]; if (/^\d+$/.test(id)) 載った.add(id); }
    const 外 = 回の履歴.filter((h) => !載った.has(h.会員ID));
    note(`回のあいだの身分証有効期限切れ通知メールの配信履歴: ${回の履歴.length} 件・送信先宛のメールに載った会員: ${載った.size} 人・載っていない会員あての履歴: ${外.length} 件`);
    supplement("正本の「ほかの会員ID宛の履歴が無い（合計3件）」は、試験DBを作り直さずほかの方の会員も通知されうるので、"
      + "回のあいだの身分証有効期限切れ通知メールの配信履歴がすべて、送信先宛のメールに載った（通知の対象の）会員あてで、1人1件であることに読み替えた");
    for (const x of xs()) expect.soft(hs.get(x.控え)!.length, `会員ID ${x.控え}（${x.会員ID}）のメール配信履歴が1件`).toBe(1);
    expect.soft(外.length, "通知の対象でない会員ID宛の履歴が無い").toBe(0);
    expect.soft(new Set(回の履歴.map((h) => h.会員ID)).size, "回のあいだの配信履歴が1人1件（重複が無い）").toBe(回の履歴.length);
  });
});

caseTest("IT-B08-07-061", async (ctx) => {
  let v = new Map<string, ReturnType<typeof B0807の会員>>();
  const x = () => 会員("061", "〔会員ID-B0807-061-1〕");
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "061"); });
  await ctx.step(2, async () => { v = await 会員の値を出す(ctx, [x()], "DB の〔会員ID-B0807-061-1〕の身分証有効期限日"); });
  await ctx.expected(async () => {
    expect.soft(v.get(x().控え)?.身分証有効期限 ?? "（会員が無い）", `身分証有効期限が実行日の14日後（境界）の〔会員ID-B0807-061-1〕（${x().会員ID}）の身分証有効期限日が未設定値(NULL)`).toBe("");
  });
});
