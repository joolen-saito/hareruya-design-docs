/**
 * B02-05 お気に入り商品セール通知（cron の回を待つ形）。正本: cases/B02-05_test_cases.tsv
 * 実装したのは 001〜008・010〜014・020（seeds/b02-05-cron.ts）。
 * - 準備の回: シードが印つきの商品（言語・セールの規格）と試験会員・お気に入りを作り、次の cron の回（毎週水曜 17:30）を記録に残し、
 *   バッチを起動する手順で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。起動の手順で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   メールの受け口（mailcatcher）で、その回の前後に会員あてに届いたメールを読む。送信履歴は DB を読む（読むだけ）。
 * - 正本の「バッチB02-05「お気に入り商品セール通知」を起動する」は、cron の回（bin/console eccube:favorite-sale-notification）を待つことに読み替える。
 * 書いていないもの: 009（通知対象が0件の回。共有の開発環境ではほかの方の会員も対象になり0件にできない）、
 * 016・021・023（実行コンソールから2回起動する。cron は週1回で手で流さない）。
 */
import { test } from "@playwright/test";
import { MAIL_URL } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { B0205のテンプレート, B0205の基本情報, B0205の送信履歴, B0205の本文で引く送信履歴 } from "../../db/b02_05_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0205_COMMAND, B0205の準備, 作った会員 } from "../../seeds/b02-05-cron";
import "../../seeds/b02-05-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

async function 起動を確かめる(ctx: CaseCtx, シードID: string, 番号: string): Promise<cronの回> {
  const s = B0205の準備(シードID);
  supplement("正本の「バッチB02-05「お気に入り商品セール通知」を起動する」は、バッチサーバーの cron（毎週水曜 17:30。bin/console eccube:favorite-sale-notification）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B02-05-${番号} の商品・会員・お気に入りを作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（お気に入り商品セール通知）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0205_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のお気に入り商品セール通知の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}）`);
  return r;
}

// ---- メールの受け口（spec/b08/b08-07-cron.spec.ts と同じ読み方） ----
type 届いたメール = { id: number; 宛先: string[]; 件名: string; 届いた: string; 届いたms: number };
type 一覧の行 = { id: number; recipients: string[]; subject: string; created_at: string };
const アドレス = (v: string) => v.replace(/[<>]/g, "").trim().toLowerCase();
const 伏せる = (a: string): string => { const m = a.match(/^(.)[^@]*(@.*)$/); return m ? `${m[1]}***${m[2]}` : (a ? "***" : ""); };
const 窓 = (r: cronの回) => ({ from: r.開始ms - 5_000, to: (r.終了ms ?? r.開始ms) + 60_000 });

const 回のメールの控え = new Map<number, 届いたメール[]>();
/** 予定の回の前後（開始の5秒前〜終了の60秒後）に届いたメール（一覧を1回だけ読む） */
async function 回のメール(r: cronの回): Promise<届いたメール[]> {
  if (回のメールの控え.has(r.開始ms)) return 回のメールの控え.get(r.開始ms)!;
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as 一覧の行[];
  const w = 窓(r);
  const out = list.filter((m) => { const t = Date.parse(m.created_at); return t >= w.from && t <= w.to; }).sort((a, b) => a.id - b.id)
    .map((m) => ({ id: m.id, 宛先: m.recipients.map(アドレス), 件名: m.subject, 届いた: 日本時間の文(Date.parse(m.created_at)), 届いたms: Date.parse(m.created_at) }));
  回のメールの控え.set(r.開始ms, out);
  return out;
}
const 本文の控え = new Map<number, string>();
async function 本文(id: number): Promise<string> {
  if (!本文の控え.has(id)) 本文の控え.set(id, await mailText(id));
  return 本文の控え.get(id)!;
}
const 行に = (文: string): string[] => 文.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const 商品の行 = (文: string): string[] => 行に(文).filter((l) => /^【[A-Z]{2}】/.test(l));
const 並べ替え = (xs: string[]) => [...xs].sort();

type 読んだメール = 届いたメール & { 本文: string };
/** 手順: 会員のメール受信確認画面を開く。回のあいだにその会員あてに届いたメール（本文つき） */
async function 会員のメールボックス(ctx: CaseCtx, r: cronの回, xs: 作った会員[]): Promise<Map<string, 読んだメール[]>> {
  const all = await 回のメール(r);
  const out = new Map<string, 読んだメール[]>();
  for (const x of xs) {
    const ms = all.filter((m) => m.宛先.includes(x.メール.toLowerCase()));
    const 読んだ: 読んだメール[] = [];
    for (const m of ms) 読んだ.push({ ...m, 本文: await 本文(m.id) });
    out.set(x.控え, 読んだ);
  }
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）の会員のメールボックス",
    `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、会員あてに届いたメール（読むだけ）`, [
      { 見出し: ["会員", "会員ID", "メールアドレス", "回のあいだに届いた通数", "件名（番号・届いた時刻）"], 行: xs.map((x) => {
        const ms = out.get(x.控え)!;
        return [x.控え, x.会員ID, x.メール, ms.length, ms.map((m) => `${m.件名}（${m.id}・${m.届いた}）`).join(" ／ ")];
      }) },
      { 見出し: ["会員", "番号", "本文の1行目", "本文の商品の行"], 行: xs.flatMap((x) => out.get(x.控え)!.map((m) => [x.控え, m.id, 行に(m.本文)[0] ?? "", 商品の行(m.本文).join(" ／ ")])) },
    ]);
  supplement("メールの受け口は全員の共有なので受信履歴を消さず、会員のメールアドレス（正本の値に実行の印を付けたもの）あてに、予定の cron の回の前後に届いたメールだけを見た。"
    + "正本の「本シード以外の通知対象会員を0件にする」は行わない（ほかの方の会員にも通知が届くが、このケースの会員あてのメールだけを見る）");
  return out;
}
const 会員 = (S: string, 控え: string): 作った会員 => {
  const x = B0205の準備(S).記録.会員.find((m) => m.控え === 控え);
  if (!x) throw new Error(`${S} の記録に会員 ${控え} が無い`);
  return x;
};

// ---- メールのヘッダ（spec/b08/b08-07-cron.spec.ts と同じ読み方） ----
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
const 表示名だけ = (v: string): string => (v.includes("<") ? v.slice(0, v.indexOf("<")) : "").trim().replace(/^"(.*)"$/, "$1");
async function ヘッダの値(id: number): Promise<{ 送信元: string; 送信元の名前: string; 返信先: string; 戻り先: string; 戻り先の出どころ: string; 件名: string }> {
  const 頭 = ヘッダを読む(await mailSource(id));
  let 戻り先 = 頭["return-path"] ? アドレスだけ(頭["return-path"]) : "";
  let 出どころ = "Return-Path の行";
  if (!戻り先 && MAIL_URL) {
    const j = (await (await fetch(`${MAIL_URL}/messages/${id}.json`)).json()) as { sender?: string };
    戻り先 = アドレス(j.sender ?? ""); 出どころ = "受け口が受けた送信者（エンベロープの MAIL FROM）";
  }
  return { 送信元: アドレスだけ(頭["from"] ?? ""), 送信元の名前: 表示名だけ(頭["from"] ?? ""), 返信先: アドレスだけ(頭["reply-to"] ?? ""), 戻り先, 戻り先の出どころ: 出どころ, 件名: 頭["subject"] ?? "" };
}

function テンプレート() {
  const t = B0205のテンプレート();
  if (!t.日本語 || !t.英語) throw new Error("お気に入り商品セール通知のメールテンプレート（日本語・英語）が1つずつに定まらない");
  return { 日本語: t.日本語, 英語: t.英語 };
}

// ---- ケース ----

caseTest("IT-B02-05-001", async (ctx) => {
  const S = "S-B02-05-JP-MATRIX-001";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "001"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "001")]); });
  await ctx.expected(async () => {
    const ms = box.get("001") ?? [];
    const 行 = ms.length === 1 ? 商品の行(ms[0].本文) : [];
    note(`会員 001 あてのメール ${ms.length} 通。商品の行: ${行.join(" ／ ")}`);
    expect.soft(ms.length, "jp-target-b0205-001@example.test（実行の印つき）宛てに1通送信される").toBe(1);
    expect.soft(行, "本文の商品一覧に「【JP】セール商品JP」が含まれる").toContain("【JP】セール商品JP");
    expect.soft(行, "本文の商品一覧に「【EN】セール商品EN」が含まれる").toContain("【EN】セール商品EN");
    expect.soft(行, "本文の商品一覧に「【JP】通常商品」が含まれない").not.toContain("【JP】通常商品");
  });
});

caseTest("IT-B02-05-002", async (ctx) => {
  const S = "S-B02-05-STATUS-002";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "002"); });
  await ctx.step(2, async () => {
    box = await 会員のメールボックス(ctx, r!, [会員(S, "002A"), 会員(S, "002B")]);
    supplement("退会済みの会員（002B）は、管理画面の削除の代わりに、E2E の会員の行だけ退会者フラグを DB で立てた（削除はスマレジの会員削除ジョブも登録するため）");
  });
  await ctx.expected(async () => {
    note(`仮会員（002A）あて ${box.get("002A")?.length} 通・退会済み会員（002B）あて ${box.get("002B")?.length} 通`);
    expect.soft(box.get("002A")?.length ?? -1, "仮会員の provisional-b0205-002@example.test（実行の印つき）にお気に入り商品セール通知メールが送信されない").toBe(0);
    expect.soft(box.get("002B")?.length ?? -1, "退会済み会員の withdrawn-b0205-002@example.test（実行の印つき）にお気に入り商品セール通知メールが送信されない").toBe(0);
  });
});

caseTest("IT-B02-05-003", async (ctx) => {
  const S = "S-B02-05-CUSTOMER-GROUP-003";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "003"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "003A"), 会員(S, "003B")]); });
  await ctx.expected(async () => {
    note(`店内注文専用（003A・${会員(S, "003A").顧客グループ}）あて ${box.get("003A")?.length} 通・支店店内注文専用（003B・${会員(S, "003B").顧客グループ}）あて ${box.get("003B")?.length} 通`);
    expect.soft(box.get("003A")?.length ?? -1, "会員グループが「店内注文専用アカウント」の shop-only-b0205-003@example.test（実行の印つき）にお気に入り商品セール通知メールが送信されない").toBe(0);
    expect.soft(box.get("003B")?.length ?? -1, "会員グループが「支店店内注文専用アカウント」の branch-shop-only-b0205-003@example.test（実行の印つき）にお気に入り商品セール通知メールが送信されない").toBe(0);
  });
});

caseTest("IT-B02-05-004", async (ctx) => {
  const S = "S-B02-05-GROUPING-004";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "004"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "004A"), 会員(S, "004B")]); });
  await ctx.expected(async () => {
    const a = box.get("004A") ?? [], b = box.get("004B") ?? [];
    const aの行 = a.length === 1 ? 並べ替え(商品の行(a[0].本文)) : [], bの行 = b.length === 1 ? 商品の行(b[0].本文) : [];
    note(`004A あて ${a.length} 通（商品の行 ${aの行.join(" ／ ")}）・004B あて ${b.length} 通（商品の行 ${bの行.join(" ／ ")}）`);
    expect.soft(a.length, "grouping-a-b0205-004@example.test（実行の印つき）にはメールが1通").toBe(1);
    expect.soft(aの行, "そのメールに商品「集約商品A1」「集約商品A2」をまとめて記載").toEqual(並べ替え(["【JP】集約商品A1", "【JP】集約商品A2"]));
    expect.soft(b.length, "grouping-b-b0205-004@example.test（実行の印つき）にはメールが1通").toBe(1);
    expect.soft(bの行, "そのメールに商品「集約商品B1」だけを記載").toEqual(["【JP】集約商品B1"]);
  });
});

caseTest("IT-B02-05-005", async (ctx) => {
  const S = "S-B02-05-JP-MATRIX-005";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "005"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "005")]); });
  await ctx.expected(async () => {
    const t = テンプレート();
    const ms = box.get("005") ?? [];
    supplement(`正本の件名「B02-05日本語セール通知」は、テンプレートを書き換えない（共有の設定）ので、日本語のお気に入り商品セール通知テンプレート（ID ${t.日本語.テンプレートID}）の今の件名「${t.日本語.件名}」に読み替えた`);
    note(`会員 005（住所 東京都）あて ${ms.length} 通・件名 ${ms.map((m) => m.件名).join(" ／ ")}`);
    expect.soft(ms.length, "住所が日本の会員へお気に入り商品セール通知メールが1通送信される").toBe(1);
    expect.soft(ms.map((m) => m.件名), "日本語テンプレートの件名を持つ").toEqual([t.日本語.件名]);
  });
});

caseTest("IT-B02-05-006", async (ctx) => {
  const S = "S-B02-05-EN-006";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "006"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "006")]); });
  await ctx.expected(async () => {
    const t = テンプレート();
    const ms = box.get("006") ?? [];
    supplement(`正本の件名「B02-05 English Sale Notification」は、テンプレートを書き換えない（共有の設定）ので、英語のお気に入り商品セール通知テンプレート（ID ${t.英語.テンプレートID}）の今の件名「${t.英語.件名}」に読み替えた`);
    note(`会員 006（住所 国外）あて ${ms.length} 通・件名 ${ms.map((m) => m.件名).join(" ／ ")}`);
    expect.soft(ms.length, "住所が国外の会員へお気に入り商品セール通知メールが1通送信される").toBe(1);
    expect.soft(ms.map((m) => m.件名), "英語テンプレートの件名を持つ").toEqual([t.英語.件名]);
  });
});

caseTest("IT-B02-05-007", async (ctx) => {
  const S = "S-B02-05-LANGUAGE-007";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "007"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "007")]); });
  await ctx.expected(async () => {
    const ms = box.get("007") ?? [];
    const 行 = ms.length === 1 ? 商品の行(ms[0].本文) : [];
    note(`会員 007 あて ${ms.length} 通。商品の行: ${行.join(" ／ ")}`);
    expect.soft(ms.length, "language-b0205-007@example.test（実行の印つき）で受信したメールが1通").toBe(1);
    expect.soft(並べ替え(行), "本文の商品一覧に、お気に入り登録言語側がセール中の「【JP】言語一致JP」と「【EN】言語一致EN」だけが記載される").toEqual(並べ替え(["【JP】言語一致JP", "【EN】言語一致EN"]));
    expect.soft(行, "お気に入り登録言語側がセール中ではない「【EN】言語不一致EN」が記載されない").not.toContain("【EN】言語不一致EN");
  });
});

caseTest("IT-B02-05-008", async (ctx) => {
  const S = "S-B02-05-NO-TARGET-008";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "008"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "008")]); });
  await ctx.expected(async () => {
    note(`会員 008（お気に入りの商品はセールでない）あて ${box.get("008")?.length} 通`);
    supplement("正本の「通知対象が0件の場合」は、ほかの方の会員も通知の対象になるため回全体を0件にできない。この会員が通知の対象でない（お気に入りの商品がセールでない）ことで読み替えた");
    expect.soft(box.get("008")?.length ?? -1, "no-target-b0205-008@example.test（実行の印つき）のお気に入り商品セール通知メール受信件数が0件").toBe(0);
  });
});

caseTest("IT-B02-05-010", async (ctx) => {
  const S = "S-B02-05-JP-MATRIX-010";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "010"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "010")]); });
  await ctx.expected(async () => {
    const ms = box.get("010") ?? [];
    const 文 = ms.length === 1 ? ms[0].本文 : "";
    const 一行目 = 行に(文)[0] ?? "";
    const 行 = 商品の行(文);
    note(`会員 010 あて ${ms.length} 通。本文の1行目「${一行目}」・商品の行: ${行.join(" ／ ")}`);
    expect.soft(ms.length, "jp-target-b0205-010@example.test（実行の印つき）宛てに1通").toBe(1);
    expect.soft(一行目.startsWith("通知 太郎"), `本文が会員氏名「通知 太郎」で始まる（1行目「${一行目}」）`).toBe(true);
    expect.soft(並べ替え(行), "続く商品一覧に「【JP】セール商品JP」と「【EN】セール商品EN」が1商品1行で日本語の商品名を用いて記載される").toEqual(並べ替え(["【JP】セール商品JP", "【EN】セール商品EN"]));
  });
});

caseTest("IT-B02-05-011", async (ctx) => {
  const S = "S-B02-05-EN-011";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "011"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "011")]); });
  await ctx.expected(async () => {
    const ms = box.get("011") ?? [];
    const 文 = ms.length === 1 ? ms[0].本文 : "";
    const 一行目 = 行に(文)[0] ?? "";
    const 行 = 商品の行(文);
    note(`会員 011 あて ${ms.length} 通。本文の1行目「${一行目}」・商品の行: ${行.join(" ／ ")}`);
    expect.soft(ms.length, "en-target-b0205-011@example.test（実行の印つき）宛てに1通").toBe(1);
    expect.soft(一行目.startsWith("Jane Doe"), `本文が名・姓の順の「Jane Doe」で始まる（1行目「${一行目}」）`).toBe(true);
    expect.soft(並べ替え(行), "続く商品一覧に「【JP】Sale Product JP」と「【EN】Sale Product EN」が1商品1行で英語の商品名を用いて記載される").toEqual(並べ替え(["【JP】Sale Product JP", "【EN】Sale Product EN"]));
  });
});

caseTest("IT-B02-05-012", async (ctx) => {
  const S = "S-B02-05-JP-MATRIX-012";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  let 頭: Awaited<ReturnType<typeof ヘッダの値>> | null = null;
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "012"); });
  await ctx.step(2, async () => {
    box = await 会員のメールボックス(ctx, r!, [会員(S, "012")]);
    const ms = box.get("012") ?? [];
    if (ms.length === 1) 頭 = await ヘッダの値(ms[0].id);
    const b = B0205の基本情報();
    await 読み取った内容を出す(ctx.page, "受信したメールのヘッダ（差出人・返信先・エラー戻し先）", "メールの受け口のメールのソースのヘッダ（読むだけ）と、ルートの店舗の基本情報（DB。読むだけ）。アドレスは一部を伏せる", [
      { 見出し: ["項目", "メール", "基本情報", "一致"], 行: 頭 && b ? [
        ["差出人の名前", 頭.送信元の名前, b.店名, 頭.送信元の名前 === b.店名 ? "一致" : "不一致"],
        ["差出人のアドレス", 伏せる(頭.送信元), 伏せる(b.代表), 頭.送信元 === b.代表 ? "一致" : "不一致"],
        ["返信先", 伏せる(頭.返信先), 伏せる(b.返信先), 頭.返信先 === b.返信先 ? "一致" : "不一致"],
        [`エラー戻し先（${頭.戻り先の出どころ}）`, 伏せる(頭.戻り先), 伏せる(b.戻り先), 頭.戻り先 === b.戻り先 ? "一致" : "不一致"],
      ] : [["（メールが1通でない、または基本情報が読めない）", ms.length, "", ""]] },
    ]);
  });
  await ctx.expected(async () => {
    const b = B0205の基本情報();
    supplement("正本の「ショップ名=B02-05試験店／代表メールアドレス・返信先・エラー戻し先」は、基本情報を書き換えない（共有の設定）ので、ルートの店舗の基本情報の今の値（DB で読む）に読み替えた。アドレスはエビデンスに出さない");
    note(`差出人の名前「${頭?.送信元の名前 ?? ""}」（基本情報のショップ名「${b?.店名 ?? ""}」）`);
    expect.soft(box.get("012")?.length ?? -1, "jp-target-b0205-012@example.test（実行の印つき）宛てに1通").toBe(1);
    expect.soft(頭?.送信元の名前 ?? "", "差出人が基本情報設定のショップ名").toBe(b?.店名 ?? "(基本情報が読めない)");
    expect.soft((頭?.送信元 ?? "") === (b?.代表 ?? "(基本情報が読めない)"), "差出人のアドレスが基本情報設定の代表メールアドレス").toBe(true);
    expect.soft((頭?.返信先 ?? "") === (b?.返信先 ?? "(基本情報が読めない)"), "返信先が基本情報設定の返信先").toBe(true);
    expect.soft((頭?.戻り先 ?? "") === (b?.戻り先 ?? "(基本情報が読めない)"), "エラー戻し先が基本情報設定のエラー戻し先").toBe(true);
  });
});

caseTest("IT-B02-05-013", async (ctx) => {
  const S = "S-B02-05-BILINGUAL-013";
  let r: cronの回 | null = null;
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, S, "013"); });
  await ctx.step(2, async () => { box = await 会員のメールボックス(ctx, r!, [会員(S, "013A"), 会員(S, "013B")]); });
  await ctx.expected(async () => {
    const t = テンプレート();
    const 詰める = (s: string) => s.replace(/[ \t\r\n]+/g, "");
    const jp = box.get("013A") ?? [], en = box.get("013B") ?? [];
    supplement(`正本の件名・ヘッダー・フッター（「B02-05日本語セール通知」など）は、テンプレートを書き換えない（共有の設定）ので、日本語（ID ${t.日本語.テンプレートID}）・英語（ID ${t.英語.テンプレートID}）のお気に入り商品セール通知テンプレートの今の値に読み替えた。`
      + "ヘッダー・フッターは、空白・改行を詰めて本文に含まれるかで見た");
    note(`日本語メール（013A）${jp.length} 通・件名 ${jp.map((m) => m.件名).join(" ／ ")}／英語メール（013B）${en.length} 通・件名 ${en.map((m) => m.件名).join(" ／ ")}`);
    expect.soft(jp.length, "国内会員（013A）宛てに日本語メールが1通").toBe(1);
    expect.soft(jp.map((m) => m.件名), "日本語メールの件名が日本語テンプレートの件名").toEqual([t.日本語.件名]);
    expect.soft(jp.length === 1 && 詰める(jp[0].本文).includes(詰める(t.日本語.ヘッダー)), "日本語メールのヘッダーが日本語テンプレートのヘッダー").toBe(true);
    expect.soft(jp.length === 1 && 詰める(jp[0].本文).includes(詰める(t.日本語.フッター)), "日本語メールのフッターが日本語テンプレートのフッター").toBe(true);
    expect.soft(en.length, "国外会員（013B）宛てに英語メールが1通").toBe(1);
    expect.soft(en.map((m) => m.件名), "英語メールの件名が英語テンプレートの件名").toEqual([t.英語.件名]);
    expect.soft(en.length === 1 && 詰める(en[0].本文).includes(詰める(t.英語.ヘッダー)), "英語メールのヘッダーが英語テンプレートのヘッダー").toBe(true);
    expect.soft(en.length === 1 && 詰める(en[0].本文).includes(詰める(t.英語.フッター)), "英語メールのフッターが英語テンプレートのフッター").toBe(true);
  });
});

caseTest("IT-B02-05-014", async (ctx) => {
  const S = "S-B02-05-JP-MATRIX-014";
  let r: cronの回 | null = null;
  let 前の件数 = 0;
  let 履歴: ReturnType<typeof B0205の送信履歴> = [];
  let box = new Map<string, 読んだメール[]>();
  await ctx.step(1, async () => {
    const x = 会員(S, "014");
    const s = B0205の準備(S).記録;
    前の件数 = B0205の送信履歴([x.会員ID]).filter((h) => h.送信日時ms < s.回.予定ms - 120_000).length;
    await 読み取った内容を出す(ctx.page, "メール送信履歴の件数（DB。読むだけ）", `会員 014（会員ID ${x.会員ID}）のメール送信履歴のうち、予定の回 ${s.回.予定} より前のもの`, [
      { 見出し: ["会員ID", "件数"], 行: [[x.会員ID, 前の件数]] },
    ]);
    supplement("正本の手順1「DBでメール送信履歴の件数を記録する」は、cron の回のあとに流すので、予定の回より前に送られた履歴（会員登録のときのメールなど）の件数で読み替えた");
  });
  await ctx.step(2, async () => { r = await 起動を確かめる(ctx, S, "014"); });
  await ctx.step(3, async () => {
    const x = 会員(S, "014");
    const w = 窓(r!);
    履歴 = B0205の送信履歴([x.会員ID]).filter((h) => h.送信日時ms >= w.from && h.送信日時ms <= w.to);
    box = await 会員のメールボックス(ctx, r!, [x]);
    await 読み取った内容を出す(ctx.page, "追加されたメール送信履歴（DB。読むだけ）", `会員 014（会員ID ${x.会員ID}）のメール送信履歴のうち、cron の回の前後（開始の5秒前〜終了の60秒後）に送られたもの`, [
      { 見出し: ["履歴ID", "送信日時", "件名", "テンプレート", "本文の1行目"], 行: 履歴.map((h) => [h.履歴ID, h.送信日時, h.件名, `${h.テンプレート名}（${h.テンプレートID}）`, 行に(h.本文)[0] ?? ""]) },
    ]);
  });
  await ctx.expected(async () => {
    const t = テンプレート();
    const ms = box.get("014") ?? [];
    const 同じ = (a: string, b: string) => a.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
    supplement(`正本の件名「B02-05日本語セール通知」は、日本語のお気に入り商品セール通知テンプレート（ID ${t.日本語.テンプレートID}）の今の件名「${t.日本語.件名}」に読み替えた。本文は改行の形と行末の空白をそろえて比べた`);
    note(`予定の回より前の履歴 ${前の件数} 件・cron の回の前後の履歴 ${履歴.length} 件（${履歴.map((h) => `${h.履歴ID} ${h.送信日時}`).join("・")}）・cron の回 ${r?.開始}〜${r?.終了}`);
    expect.soft(履歴.length, "メール送信履歴が1件追加される").toBe(1);
    expect.soft(履歴.map((h) => h.件名), "件名が日本語のお気に入り商品セール通知テンプレートの件名").toEqual([t.日本語.件名]);
    expect.soft(履歴.length === 1 && ms.length === 1 && 同じ(履歴[0].本文, ms[0].本文), "本文が送信メール本文と同じ値").toBe(true);
    expect.soft(履歴.length === 1 && 履歴[0].送信日時ms >= (r?.開始ms ?? 0) - 1_000 && 履歴[0].送信日時ms <= (r?.終了ms ?? 0) + 1_000, "送信日時がB02-05の実行中の日時").toBe(true);
    expect.soft(履歴.map((h) => h.テンプレートID), "使用テンプレートが日本語のお気に入り商品セール通知テンプレート").toEqual([t.日本語.テンプレートID]);
  });
});

caseTest("IT-B02-05-020", async (ctx) => {
  const S = "S-B02-05-HIST-NOMEMBER-020";
  let r: cronの回 | null = null;
  let 履歴: ReturnType<typeof B0205の本文で引く送信履歴> = [];
  await ctx.step(1, async () => {
    const x = 会員(S, "020");
    const s = B0205の準備(S).記録;
    const 前 = B0205の送信履歴([x.会員ID]).filter((h) => h.送信日時ms < s.回.予定ms - 120_000);
    await 読み取った内容を出す(ctx.page, "メール送信履歴の件数（DB。読むだけ）", `会員 020（会員ID ${x.会員ID}）のメール送信履歴のうち、予定の回 ${s.回.予定} より前のもの`, [
      { 見出し: ["会員ID", "件数", "件名"], 行: [[x.会員ID, 前.length, [...new Set(前.map((h) => h.件名))].join("・")]] },
    ]);
    supplement("正本の手順1「DBでメール送信履歴の件数を記録する」は、cron の回のあとに流すので、予定の回より前に送られた履歴の件数で読み替えた");
  });
  await ctx.step(2, async () => { r = await 起動を確かめる(ctx, S, "020"); });
  await ctx.step(3, async () => {
    const s = B0205の準備(S).記録;
    const t = テンプレート();
    const w = 窓(r!);
    const 商品名 = s.商品.find((p) => p.控え === "020A")?.日本語名 ?? "";
    履歴 = B0205の本文で引く送信履歴([t.日本語.テンプレートID, t.英語.テンプレートID], 商品名, w.from, w.to);
    await 読み取った内容を出す(ctx.page, "追加されたメール送信履歴の会員の指定（DB。読むだけ）",
      `cron の回の前後に送られたお気に入り商品セール通知の履歴のうち、本文にこのケースの商品名「${商品名}」（実行の印つき）を含むもの（会員の指定が空の履歴も拾うため、会員でなく本文で引いた）`, [
        { 見出し: ["履歴ID", "送信日時", "件名", "会員の指定"], 行: 履歴.map((h) => [h.履歴ID, h.送信日時, h.件名, h.会員ID || "（空）"]) },
      ]);
  });
  await ctx.expected(async () => {
    const x = 会員(S, "020");
    note(`このケースの商品名を含む履歴 ${履歴.length} 件（会員の指定: ${履歴.map((h) => h.会員ID || "空").join("・")}）。会員 020 の会員ID ${x.会員ID}`);
    expect.soft(履歴.length, "追加されたメール送信履歴は1件").toBe(1);
    expect.soft(履歴.map((h) => h.会員ID), `その履歴には会員ID ${x.会員ID} を含むどの会員も紐づいていない（会員の指定が空である）`).toEqual([""]);
  });
});
