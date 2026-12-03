/**
 * B08-03 ポイント有効期限通知。正本: cases/B08-03_test_cases.tsv
 * 実装したのは 001〜010・014・021〜026（正本の全17件）。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b08-03-cron.ts）:
 * - 準備の回: シードが会員とポイント履歴を作り、次の cron の回（毎日 0:05）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   その回の開始の5秒前から終了の60秒後までに会員あてに届いたメールを見る。
 * - 正本の「バッチB08-03を起動する」は、cron の回を待つことに読み替える（E2E からは流さない）。
 * - 正本の送信元 info@hareruyamtg.com は、店舗基本情報（1番）の今の送信元に読み替える（全員が使う設定は書き換えない）。
 * - 本文の「0408 の全文」は、設計書の本文の行（有効期限間近ポイント・有効期限日を入れたもの）と、受信したメールの本文を、
 *   半角の空白・改行を除いて比べる。行の折り返しの違いは注記に出す（合否に入れない）。
 */
import { test } from "@playwright/test";
import { MAIL_URL, SETUP_ADMIN } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文, 日をずらす } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { loginAdmin } from "../../lib/session";
import { 店舗基本情報 } from "../../db/b02_04_batch";
import { B0803のメール送信履歴 } from "../../db/b08_03_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { MailHistoryPage } from "../../pages/admin/m08_05_07";
import { B0803_COMMAND, B0803_件名_英語, B0803_件名_日本語, B0803の準備, 作った会員 } from "../../seeds/b08-03-cron";
import "../../seeds/b08-03-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 手順1: 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）が流れ終えたことを確かめる。まだなら止める */
async function 起動を確かめる(ctx: CaseCtx, no: string): Promise<cronの回> {
  const s = B0803の準備(no);
  supplement("正本の「バッチB08-03『ポイント有効期限通知』を起動する」は、バッチサーバーの cron（毎日 0:05）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B08-03-${no} の会員を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（ポイント有効期限通知）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0803_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のポイント有効期限通知の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}（実行日 ${予定.実行日}）`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}・実行日 ${予定.実行日}）`);
  return r;
}

type 届いたメール = { id: number; 宛先: string; 件名: string; 届いた: string; 届いたms: number; 本文: string };
type 一覧の行 = { id: number; recipients: string[]; subject: string; created_at: string };

const 本文の控え = new Map<number, string>();
async function 本文(id: number): Promise<string> {
  if (!本文の控え.has(id)) 本文の控え.set(id, await mailText(id));
  return 本文の控え.get(id)!;
}
const アドレス = (v: string) => v.replace(/[<>]/g, "").trim().toLowerCase();

/** 手順2: 会員のメールアドレスあてに、予定の回の前後（開始の5秒前〜終了の60秒後）に届いたメール（件名は問わない） */
async function 回のメール(ctx: CaseCtx, no: string, r: cronの回, 呼び名: string[]): Promise<届いたメール[]> {
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as 一覧の行[];
  const 会員たち = 呼び名.map((n) => 会員(no, n));
  const 宛先 = new Set(会員たち.map((x) => x.メール.toLowerCase()));
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out: 届いたメール[] = [];
  const 回の外: { 宛先: string; 件名: string; 届いた: string }[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const hit = m.recipients.map(アドレス).find((x) => 宛先.has(x));
    if (!hit) continue;
    const t = Date.parse(m.created_at);
    if (!(t >= from && t <= to)) { 回の外.push({ 宛先: hit, 件名: m.subject, 届いた: 日本時間の文(t) }); continue; }
    out.push({ id: m.id, 宛先: hit, 件名: m.subject, 届いた: 日本時間の文(t), 届いたms: t, 本文: await 本文(m.id) });
  }
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）",
    `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、このケースの会員あてに届いたメール（読むだけ）。回の外に届いたメール（本登録のご案内など）は別の表に出す`, [
      { 見出し: ["呼び名", "会員ID", "宛先", "回のあいだに届いた通数", "件名（番号）"], 行: 会員たち.map((x) => {
        const ms = out.filter((m) => m.宛先 === x.メール.toLowerCase());
        return [x.呼び名, x.会員ID, x.メール, ms.length, ms.map((m) => `${m.件名}（${m.id}・${m.届いた}）`).join(" ／ ")];
      }) },
      { 見出し: ["宛先", "件名", "届いた時刻（回の外）"], 行: 回の外.map((x) => [x.宛先, x.件名, x.届いた]) },
    ]);
  supplement("メールの受け口は全員の共有なので受信履歴を消さず、会員のメールアドレス（正本の値に実行の印を付けたもの）あてに、予定の cron の回の前後に届いたメールだけを見た");
  return out;
}

const 会員 = (no: string, 呼び名: string): 作った会員 => {
  const x = B0803の準備(no).記録.会員.find((m) => m.呼び名 === 呼び名);
  if (!x) throw new Error(`B08-03 ${no} の記録に会員 ${呼び名} が無い`);
  return x;
};
const 通知の件名 = new Set([B0803_件名_日本語, B0803_件名_英語]);
/** 会員あてのポイント有効期限通知メール（日本語・英語の件名のもの） */
const 通知 = (mails: 届いたメール[], x: 作った会員) => mails.filter((m) => m.宛先 === x.メール.toLowerCase() && 通知の件名.has(m.件名));

/** ケース共通の2手順（起動を確かめる・会員あてのメールを開く） */
async function 手順(ctx: CaseCtx, no: string, 呼び名: string[]): Promise<{ 回: cronの回; mails: 届いたメール[] }> {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, no); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, no, 回, 呼び名); });
  return { 回, mails };
}

// ---- 有効期限日・本文 ----
const 有効期限日 = (no: string, 日数: number): string => 日をずらす(B0803の準備(no).記録.回.実行日, 日数);
const 年月日 = (d: string) => d.replace(/-/g, "/");
const 日月年 = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** 0408「ポイント有効期限通知」の日本語メール本文（設計書の行のまま。[…] に値を入れる） */
const 日本語の本文 = (pt: number, 日: string): string[] => [
  "いつも晴れる屋をご利用いただき誠にありがとうございます。",
  "下記のポイントに関しまして有効期限が迫っていることをお知らせさせていただきます。",
  "---------------------------",
  `${pt} ポイント　有効期限　${日}`,
  "---------------------------",
  "※有効期限内にご利用いただけないポイントは失効となってしまいます。",
  "失効となったポイントの再加算はいたしかねますのでご注意ください。",
  "※こちらのメールは自動送信となっております。",
  "ご返信いただきましても、お問い合わせにはお答えできかねますのでご了承ください。",
  "お問い合わせにつきましてはこちらからお願いいたします",
  "https://www.hareruyamtg.com/ja/contact",
  "*************************************",
  "《晴れる屋/Hareruya》",
  "〒169-0075",
  "東京都新宿区高田馬場3-12-2 OCビル2F",
  "E-MAIL : info@hareruyamtg.com",
  "URL :https://www.hareruyamtg.com",
  "*************************************",
];
/** 0408「ポイント有効期限通知」の英語メール本文 */
const 英語の本文 = (pt: number, 日: string): string[] => [
  "We strongly recommend you to spend these points before expired.",
  "---------------------------",
  "Points nearing expiration:",
  `${pt}  points`,
  "Expiration date:",
  日,
  "---------------------------",
  "*This e-mail message was sent to you by an automated e-mail system.",
  "Please click the following link if you'd like to contact us.",
  "https://www.hareruyamtg.com/en/contact",
  "*************************************",
  "[Hareruya]",
  "〒169-0075",
  "3-12-2 OC Building 2F Takadanobaba Shinjuku-ku Tokyo-to",
  "E-MAIL : info@hareruyamtg.com",
  "URL :https://www.hareruyamtg.com/en/",
  "*************************************",
];
/** 半角の空白・タブ・改行を除いた文（全角の空白は残す） */
const 詰める = (s: string) => s.replace(/[ \t\r\n]+/g, "");
const 行に分ける = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

function 行の違い(期待: string[], 実際: string): string {
  const a = 期待.map((l) => l.trim()).filter(Boolean);
  const b = 行に分ける(実際);
  const 無い = a.filter((l) => !b.some((x) => 詰める(x) === 詰める(l)));
  const 余分 = b.filter((l) => !a.some((x) => 詰める(x) === 詰める(l)));
  return 無い.length || 余分.length ? `設計書の行と1行ずつは一致しない（設計書にあって受信に無い行: ${無い.join(" ／ ") || "なし"}・受信にあって設計書に無い行: ${余分.join(" ／ ") || "なし"}）` : "設計書の行と1行ずつ一致";
}

// ---- メールのヘッダ（spec/b08/b08-04.spec.ts と同じ読み方） ----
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
const アドレスだけ = (v: string): string => (v.match(/<([^>]+)>/)?.[1] ?? v).trim();
const 伏せる = (a: string): string => { const m = a.match(/^(.)[^@]*(@.*)$/); return m ? `${m[1]}***${m[2]}` : (a ? "***" : ""); };

/** 本文の「N ポイント　有効期限」「N points」の N（無ければ空） */
function 間近ポイント(本文: string): string {
  return 本文.match(/(\d+)\s*ポイント\s*有効期限/)?.[1] ?? 本文.match(/(\d+)\s*points/)?.[1] ?? "";
}

/** 宛先・送信元・件名・本文の全文を見る（007・008・022〜026。expect は呼ぶ側の ctx.expected の中） */
async function 一通を読む(ctx: CaseCtx, mails: 届いたメール[], x: 作った会員, 言語: "日本語" | "英語", pt: number, 日数: number, no: string) {
  const ms = 通知(mails, x);
  const m = ms[0];
  const 頭 = m ? ヘッダを読む(await mailSource(m.id)) : {};
  const b = 店舗基本情報();
  const 日 = 有効期限日(no, 日数);
  const 期待行 = 言語 === "日本語" ? 日本語の本文(pt, 年月日(日)) : 英語の本文(pt, 日月年(日));
  const 違い = m ? 行の違い(期待行, m.本文) : "";
  if (m) {
    await 読み取った内容を出す(ctx.page, `${x.呼び名} あてのポイント有効期限通知メール`, `メール ${m.id}（${m.届いた}）のヘッダと本文（読むだけ）`, [
      { 見出し: ["項目", "値"], 行: [["宛先", アドレスだけ(頭["to"] ?? "")], ["送信元", 伏せる(アドレスだけ(頭["from"] ?? ""))], ["店舗基本情報の送信元", 伏せる(b.送信元)], ["件名", 頭["subject"] ?? m.件名]] },
      { 見出し: ["受信した本文の行"], 行: 行に分ける(m.本文).map((l) => [l]) },
      { 見出し: ["設計書 0408 の本文の行（値を入れたもの）"], 行: 期待行.map((l) => [l]) },
    ]);
    note(`${x.呼び名}（${x.メール}）: ${違い}`);
  }
  supplement("正本の送信元 info@hareruyamtg.com は、店舗基本情報が全員の使う1件だけの設定なので書き換えず、今の店舗基本情報（1番）の送信元に読み替えた");
  supplement("本文の全文は、半角の空白・改行を除いて比べた（行の折り返しの違いは注記に出し、合否に入れない）。"
    + (言語 === "日本語" ? "日本語の有効期限日は設計書に書き方が無いので「年/月/日」で見た" : "英語の有効期限日は設計書の「D/M/Y形式」を「日/月/年（2桁/2桁/4桁）」で見た"));
  return {
    通数: ms.length, 宛先: アドレスだけ(頭["to"] ?? "").toLowerCase(), 送信元: アドレスだけ(頭["from"] ?? "").toLowerCase(), 店の送信元: b.送信元.toLowerCase(),
    件名: 頭["subject"] ?? m?.件名 ?? "", 本文: 詰める(m?.本文 ?? ""), 期待の本文: 詰める(期待行.join("\n")), 日,
  };
}
const 件名の文 = (言語: "日本語" | "英語") => (言語 === "日本語" ? B0803_件名_日本語 : B0803_件名_英語);

// ---- ケース ----

caseTest("IT-B08-03-001", async (ctx) => {
  const { mails } = await 手順(ctx, "001", ["001"]);
  await ctx.expected(async () => {
    const x = 会員("001", "001");
    const ms = 通知(mails, x);
    const 日 = 年月日(有効期限日("001", 30));
    note(`有効期限日（実行日 ${B0803の準備("001").記録.回.実行日} の30日後）: ${日}。本文の有効期限の行: ${ms.map((m) => 行に分ける(m.本文).find((l) => /有効期限\s/.test(l) || /有効期限　/.test(l)) ?? "").join(" ／ ")}`);
    supplement("日本語の有効期限日は設計書に書き方が無いので「年/月/日」で見た");
    expect.soft(ms.length, `${x.メール} 宛てにポイント有効期限通知メールが1通送信される`).toBe(1);
    expect.soft(ms.every((m) => m.本文.includes(日)), `本文に実行日から30日後の有効期限日（${日}）が記載される`).toBe(true);
  });
});

caseTest("IT-B08-03-002", async (ctx) => {
  const { mails } = await 手順(ctx, "002", ["002"]);
  await ctx.expected(async () => {
    const x = 会員("002", "002");
    const ms = 通知(mails, x);
    const 日 = 年月日(有効期限日("002", 7));
    note(`有効期限日（実行日 ${B0803の準備("002").記録.回.実行日} の7日後）: ${日}`);
    supplement("日本語の有効期限日は設計書に書き方が無いので「年/月/日」で見た");
    expect.soft(ms.length, `${x.メール} 宛てにポイント有効期限通知メールが1通送信される`).toBe(1);
    expect.soft(ms.every((m) => m.本文.includes(日)), `本文に実行日から7日後の有効期限日（${日}）が記載される`).toBe(true);
  });
});

caseTest("IT-B08-03-003", async (ctx) => {
  const { mails } = await 手順(ctx, "003", ["003A", "003B"]);
  await ctx.expected(async () => {
    const a = 会員("003", "003A"); const b = 会員("003", "003B");
    expect.soft(通知(mails, a).length, `30日前通知の指定日より1日前にポイントを取得した ${a.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
    expect.soft(通知(mails, b).length, `指定日より1日後にポイントを取得した ${b.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
  });
});

caseTest("IT-B08-03-004", async (ctx) => {
  const { mails } = await 手順(ctx, "004", ["004"]);
  await ctx.expected(async () => {
    const x = 会員("004", "004");
    expect.soft(通知(mails, x).length, `指定日にポイントを取得しているが残ポイントが0の ${x.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
  });
});

caseTest("IT-B08-03-005", async (ctx) => {
  const { mails } = await 手順(ctx, "005", ["005A", "005B"]);
  await ctx.expected(async () => {
    const a = 会員("005", "005A"); const b = 会員("005", "005B");
    supplement("退会済みの会員は、開発環境の会員ステータスのマスタに「退会」が無いので、管理画面の会員一覧で削除した会員（退会者フラグあり）に読み替えた（seeds/b08-03-cron.ts）");
    expect.soft(通知(mails, a).length, `仮会員の ${a.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
    expect.soft(通知(mails, b).length, `退会済み会員の ${b.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
  });
});

caseTest("IT-B08-03-006", async (ctx) => {
  const { mails } = await 手順(ctx, "006", ["006A", "006B"]);
  await ctx.expected(async () => {
    const a = 会員("006", "006A"); const b = 会員("006", "006B");
    expect.soft(通知(mails, a).length, `スマレジ会員IDが設定されていない ${a.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
    expect.soft(通知(mails, b).length, `プレイヤーデータのポイント残高が0の ${b.メール} のポイント有効期限通知メール受信件数が0件`).toBe(0);
  });
});

caseTest("IT-B08-03-007", async (ctx) => {
  const { mails } = await 手順(ctx, "007", ["007A", "007B"]);
  const x = 会員("007", "007A");
  const v = await 一通を読む(ctx, mails, x, "日本語", 120, 30, "007");
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が東京都の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("日本語"));
    expect.soft(v.本文, `本文が0408「日本語メール本文」の全文（有効期限間近ポイント120ポイント・実行日から30日後の有効期限日 ${年月日(v.日)}）`).toBe(v.期待の本文);
  });
});

caseTest("IT-B08-03-008", async (ctx) => {
  const { mails } = await 手順(ctx, "008", ["008A", "008B"]);
  const x = 会員("008", "008B");
  const v = await 一通を読む(ctx, mails, x, "英語", 90, 30, "008");
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が「日本国外」の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("英語"));
    expect.soft(v.本文, `本文が0408「英語メール本文」の全文（有効期限間近ポイント90ポイント・実行日から30日後の有効期限日 ${日月年(v.日)}）`).toBe(v.期待の本文);
  });
});

caseTest("IT-B08-03-009", async (ctx) => {
  const { mails } = await 手順(ctx, "009", ["009A", "009B", "009C"]);
  await ctx.expected(async () => {
    const 値 = (n: string) => { const ms = 通知(mails, 会員("009", n)); return ms.length === 1 ? 間近ポイント(ms[0].本文) : `（${ms.length}通）`; };
    note(`本文の有効期限間近ポイント: 009A=${値("009A")}・009B=${値("009B")}・009C=${値("009C")}`);
    expect.soft(値("009A"), `${会員("009", "009A").メール} にはプレイヤーデータのポイント残高40が有効期限間近ポイントとして記載される`).toBe("40");
    expect.soft(値("009B"), `${会員("009", "009B").メール} には残ポイント50が有効期限間近ポイントとして記載される`).toBe("50");
    expect.soft(値("009C"), `${会員("009", "009C").メール} には指定日獲得ポイント60が有効期限間近ポイントとして記載される`).toBe("60");
  });
});

caseTest("IT-B08-03-010", async (ctx) => {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  const s = () => B0803の準備("010");
  await ctx.step(1, async () => {
    const r = s().記録;
    const 前 = r.実行前のメール送信履歴;
    if (前) {
      await 読み取った内容を出す(ctx.page, "メール送信履歴データの件数（実行前）", `準備の回の終わり（${前.読んだ}）に DB で数えた、このケースの会員のメール送信履歴の件数（読むだけ）`, [
        { 見出し: ["呼び名", "会員ID", "件数"], 行: r.会員.map((x) => [x.呼び名, x.会員ID, 前.件数[x.会員ID] ?? ""]) },
      ]);
    }
    supplement("正本の「DBでメール送信履歴データの件数を記録する」は、準備の回の終わりに DB で数えた件数（記録に残したもの）を使った。ほかの方の会員のメール送信履歴も増えるので、このケースの会員の行だけを数えた");
  });
  await ctx.step(2, async () => { 回 = await 起動を確かめる(ctx, "010"); });
  await ctx.step(3, async () => { mails = await 回のメール(ctx, "010", 回, ["010A", "010B"]); });
  let 行: ReturnType<typeof B0803のメール送信履歴> = [];
  await ctx.step(4, async () => {
    行 = B0803のメール送信履歴(s().記録.会員.map((x) => x.会員ID));
    await 読み取った内容を出す(ctx.page, "メール送信履歴データ（実行後）", "このケースの会員のメール送信履歴（DB。読むだけ）", [
      { 見出し: ["履歴ID", "ユーザーID（会員ID）", "送信日時", "件名", "テンプレートのファイル名", "本文の行数"], 行: 行.map((h) => [h.履歴ID, h.会員ID, h.送信日時, h.件名, h.テンプレートのファイル名, 行に分ける(h.本文).length]) },
    ]);
  });
  await ctx.expected(async () => {
    const r = s().記録;
    const 前 = r.実行前のメール送信履歴?.件数 ?? {};
    const 回の中 = (h: (typeof 行)[number]) => h.送信日時ms >= 回.開始ms - 2_000 && h.送信日時ms <= (回.終了ms ?? 回.開始ms) + 2_000;
    const 足された = 行.filter(回の中);
    note(`cron の回 ${回.開始}〜${回.終了}。実行前の件数: ${r.会員.map((x) => `${x.呼び名}=${前[x.会員ID] ?? "?"}`).join("・")}。実行後: ${r.会員.map((x) => `${x.呼び名}=${行.filter((h) => h.会員ID === x.会員ID).length}`).join("・")}`);
    expect.soft(足された.length, "メール送信履歴データが送信メール1通ごとに計2件追加される（B08-03 の実行中の送信日時のもの）").toBe(2);
    expect.soft(行.length - Object.values(前).reduce((a, b) => a + b, 0), "このケースの会員のメール送信履歴データの増えた件数が2件").toBe(2);
    for (const [n, 言語, file] of [["010A", "日本語", "Mail/point_expire_notification.twig"], ["010B", "英語", "Mail/point_expire_notification.en.twig"]] as const) {
      const x = 会員("010", n);
      const h = 足された.filter((y) => y.会員ID === x.会員ID);
      const m = 通知(mails, x);
      expect.soft(h.length, `${言語}メールの送信相手（${x.メール}・会員ID ${x.会員ID}）のメール送信履歴データが1件`).toBe(1);
      expect.soft(m.length, `${x.メール} の受信メールが1通`).toBe(1);
      expect.soft(h[0]?.件名 ?? "", `${n} の行の件名が受信メールと同じ`).toBe(m[0]?.件名 ?? "（受信なし）");
      expect.soft((h[0]?.本文 ?? "").replace(/\r\n/g, "\n").trim(), `${n} の行の本文全文が受信メールと同じ`).toBe((m[0]?.本文 ?? "（受信なし）").replace(/\r\n/g, "\n").trim());
      expect.soft(h[0]?.テンプレートのファイル名 ?? "", `${言語}メールの行のテンプレートのファイル名`).toBe(file);
      expect.soft(h[0]?.会員ID ?? "", `${n} の行のユーザーIDが送信相手のユーザーID`).toBe(x.会員ID);
    }
  });
});

caseTest("IT-B08-03-014", async (ctx) => {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  const x = () => 会員("014", "014");
  let 控え = { 件名: "", 本文: "" };
  let 一覧: Awaited<ReturnType<MailHistoryPage["一覧"]>> = [];
  let ポップアップ = { 件名: "", 本文: "" };
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "014"); });
  await ctx.step(2, async () => {
    supplement("正本の「実行一覧で当該実行が完了になるまで待つ（上限30分）」は、cron の記録で回の終了（CMDEND）を見たことに読み替えた（実行一覧の画面は使わない）");
    note(`cron の回の終了: ${回.終了}`);
  });
  await ctx.step(3, async () => {
    mails = await 回のメール(ctx, "014", 回, ["014"]);
    const m = 通知(mails, x())[0];
    if (!m) throw new Error(`${x().メール} あてのポイント有効期限通知メールが cron の回の前後に届いていない（件名と本文を控えられない）`);
    控え = { 件名: m.件名, 本文: m.本文 };
    note(`控えた件名: ${控え.件名}`);
  });
  await ctx.step(4, async () => {
    supplement("正本の管理者 b0803l_admin は作らず、E2E の管理者（システム管理者。会員管理を操作できる）でログインした");
    await loginAdmin(ctx.page, SETUP_ADMIN);
  });
  await ctx.step(5, async () => {
    const h = new MailHistoryPage(ctx.page);
    const st = await h.開く(x().会員ID);
    if (st && st.status() !== 200) throw new Error(`会員ID ${x().会員ID} のメール配信履歴の画面の応答が ${st.status()}`);
    一覧 = await h.一覧();
    supplement("正本の「会員検索一覧で会員IDを検索し、その会員のメール配信履歴を開く」は、メール配信履歴の画面（/customer/mail/{会員ID}/history）を会員IDで直接開いた");
  });
  await ctx.step(6, async () => {
    const h = new MailHistoryPage(ctx.page);
    if (!一覧.some((r) => r.件名 === 控え.件名)) throw new Error(`メール配信履歴の一覧に件名「${控え.件名}」の行が無い（${一覧.map((r) => r.件名).join("・") || "0件"}）`);
    ポップアップ = await h.件名を押す(控え.件名);
  });
  await ctx.expected(async () => {
    expect.soft(一覧.filter((r) => r.件名 === 控え.件名).length, `会員ID 〔会員ID-B0803-014〕のメール配信履歴の一覧に、手順3で控えた件名（${B0803_件名_日本語}）の履歴が表示される`).toBeGreaterThanOrEqual(1);
    expect.soft(控え.件名, "手順3で控えた件名").toBe(B0803_件名_日本語);
    expect.soft(ポップアップ.件名, "件名リンクのポップアップの件名が手順3で控えた件名").toBe(控え.件名);
    expect.soft(行に分ける(ポップアップ.本文).join("\n"), "件名リンクのポップアップの本文が手順3で控えた本文全文（各行の前後の空白と空の行を除いて比べた）").toBe(行に分ける(控え.本文).join("\n"));
  });
});

caseTest("IT-B08-03-021", async (ctx) => {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "021"); });
  await ctx.step(2, async () => {
    supplement("正本の「実行一覧で当該実行が完了になるまで待つ（上限30分）」は、cron の記録で回の終了（CMDEND）を見たことに読み替えた");
    note(`cron の回の終了: ${回.終了}`);
  });
  await ctx.step(3, async () => { mails = await 回のメール(ctx, "021", 回, ["021A", "021B", "021C"]); });
  await ctx.expected(async () => {
    const a = 会員("021", "021A"); const b = 会員("021", "021B"); const c = 会員("021", "021C");
    expect.soft(通知(mails, a).length, `${a.メール} の受信件数が1件`).toBe(1);
    expect.soft(通知(mails, b).length, `${b.メール}（仮会員）の受信件数が0件`).toBe(0);
    expect.soft(通知(mails, c).length, `${c.メール}（スマレジ会員IDなし）の受信件数が0件`).toBe(0);
  });
});

/** 022〜026: 手順1・2とメールの読み取り（expect は各ケースの期待結果に書く） */
async function 本文のケースの手順(ctx: CaseCtx, no: string, 言語: "日本語" | "英語", pt: number, 日数: number) {
  const { mails } = await 手順(ctx, no, [no]);
  const x = 会員(no, no);
  return { x, v: await 一通を読む(ctx, mails, x, 言語, pt, 日数, no) };
}

caseTest("IT-B08-03-022", async (ctx) => {
  const { x, v } = await 本文のケースの手順(ctx, "022", "英語", 60, 30);
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が「日本国外」の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("英語"));
    expect.soft(v.本文, `本文が0408「英語メール本文」の全文（有効期限間近ポイント60ポイント・実行日から30日後の有効期限日 ${日月年(v.日)}）`).toBe(v.期待の本文);
  });
});

caseTest("IT-B08-03-023", async (ctx) => {
  const { x, v } = await 本文のケースの手順(ctx, "023", "日本語", 70, 30);
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が東京都の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("日本語"));
    expect.soft(v.本文, `本文が0408「日本語メール本文」の全文（有効期限間近ポイント70ポイント・実行日から30日後の有効期限日 ${年月日(v.日)}）`).toBe(v.期待の本文);
  });
});

caseTest("IT-B08-03-024", async (ctx) => {
  const { x, v } = await 本文のケースの手順(ctx, "024", "英語", 70, 7);
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が「日本国外」の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("英語"));
    expect.soft(v.本文, `本文が0408「英語メール本文」の全文（有効期限間近ポイント70ポイント・実行日から7日後の有効期限日 ${日月年(v.日)}）`).toBe(v.期待の本文);
  });
});

caseTest("IT-B08-03-025", async (ctx) => {
  const { x, v } = await 本文のケースの手順(ctx, "025", "日本語", 60, 7);
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が東京都の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("日本語"));
    expect.soft(v.本文, `本文が0408「日本語メール本文」の全文（有効期限間近ポイント60ポイント・実行日から7日後の有効期限日 ${年月日(v.日)}）`).toBe(v.期待の本文);
  });
});

caseTest("IT-B08-03-026", async (ctx) => {
  const { x, v } = await 本文のケースの手順(ctx, "026", "英語", 40, 30);
  await ctx.expected(async () => {
    expect.soft(v.通数, `都道府県が「日本国外」の ${x.メール} 宛てにポイント有効期限通知メールが1通`).toBe(1);
    expect.soft(v.宛先, "宛先").toBe(x.メール.toLowerCase());
    expect.soft(v.送信元, "送信元（店舗基本情報の送信元に読み替え）").toBe(v.店の送信元);
    expect.soft(v.件名, "件名").toBe(件名の文("英語"));
    expect.soft(v.本文, `本文が0408「英語メール本文」の全文（有効期限間近ポイント40ポイント・実行日から30日後の有効期限日 ${日月年(v.日)}）`).toBe(v.期待の本文);
  });
});
