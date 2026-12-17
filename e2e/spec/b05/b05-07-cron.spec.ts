/**
 * B05-07 ポイント利用未反映チェックバッチ。正本: cases/B05-07_test_cases.tsv
 * 実装したのは 001・002・004・011・015・016。
 * 実装しないもの:
 *  - 005（送信先を2件にする）・006（送信先を空にする）: 共有の設定（追加システム設定の送信先メールアドレス）を書き換えることになる。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b05-07-cron.ts）:
 * - 準備の回: シードが会員・受注を作り、支払日時から決まる「予定の cron の回」（毎時10分）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   その回の開始の5秒前から終了の60秒後までに、送信先あてに届いた件名「ポイント利用が反映されない決済を通知するメール」のメールを見る。
 * - 016 は3回流す（準備の回 → 1回目の回の確かめと、2回目のための支払日時の書き直し → 2回目の回の確かめ）。
 * - 正本の「実行コンソールで起動する」は、cron の回（引数なし）を待つことに読み替える（E2E からは流さない）。
 * - ほかの方の受注が同じ回に載ったときは、載らないことを見る 011 は「未判定: …」で止める（合否を付けない）。
 */
import { test } from "@playwright/test";
import { MAIL_URL } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { 店舗基本情報 } from "../../db/b02_04_batch";
import { B0507の受注の行, B0507の支払日時を書き直す, B0507の通知先 } from "../../db/b05_07_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0507_COMMAND, B0507_件名, B0507の二回目を用意する, B0507の準備, その回に載るはずの受注, 予定の回 } from "../../seeds/b05-07-cron";
import "../../seeds/b05-07-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** ほかの方のデータが結果に混ざるので、合否を付けずに止める */
function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（共有の開発環境で、ほかの方のデータが結果に混ざる。合否を付けない）`);
}

/** 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）。まだなら止める */
async function 予定の回を確かめる(ctx: CaseCtx, no: string, 予定: 予定の回, 何回目: string): Promise<cronの回> {
  const s = B0507の準備(no);
  const 回 = cronの実行(B0507_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のポイント利用未反映チェックの実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。この手順は${何回目}で、予定の回は ${予定.予定}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.slice(0, 30).map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 15 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`${何回目}: cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}）`);
  return r;
}

/** 手順1: 準備の回なら止める。確かめの回なら予定の回を確かめる */
async function 起動を確かめる(ctx: CaseCtx, no: string): Promise<cronの回> {
  const s = B0507の準備(no);
  supplement("正本の「実行コンソールで『eccube:check-not-reflected-point-usage』を起動する」は、バッチサーバーの cron（毎時10分・引数なし）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B05-07-${no} の受注を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（ポイント利用未反映チェック）`);
  return 予定の回を確かめる(ctx, no, s.記録.回, "手順1の実行");
}

type 届いたメール = { id: number; 件名: string; 届いた: string; 本文: string; 注文ID: string[] };

/** 本文の「オーダーID」の見出しのあとの行（注文IDの一覧） */
function 本文の注文ID(本文: string): string[] {
  const ls = 本文.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const i = ls.indexOf("オーダーID");
  return (i >= 0 ? ls.slice(i + 1) : ls).filter((l) => /^\d+$/.test(l));
}

/** cron の回の開始の5秒前から終了の60秒後までに、送信先あてに届いた件名「ポイント利用が反映されない決済を通知するメール」のメール。宛先のアドレスは画面に出さない */
async function 回のメール(ctx: CaseCtx, r: cronの回, 説明 = ""): Promise<届いたメール[]> {
  const 通知先 = B0507の通知先().map((a) => a.toLowerCase());
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  if (通知先.length === 0) throw new Error("追加システム設定の「ポイント利用が反映されない決済の送信先メールアドレス」が空");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as { id: number; recipients: string[]; subject: string; created_at: string }[];
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out: 届いたメール[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const t = Date.parse(m.created_at);
    if (!(t >= from && t <= to)) continue;
    if (m.subject !== B0507_件名) continue;
    if (!m.recipients.some((x) => 通知先.includes(x.replace(/[<>]/g, "").trim().toLowerCase()))) continue;
    const 本文 = await mailText(m.id);
    out.push({ id: m.id, 件名: m.subject, 届いた: 日本時間の文(t), 本文, 注文ID: 本文の注文ID(本文) });
  }
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）", `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、送信先（${通知先.length} 件。アドレスは出さない）あてに届いた件名「${B0507_件名}」のメール（読むだけ）${説明}`, [
    { 見出し: ["番号", "件名", "届いた時刻", "本文の注文ID"], 行: out.map((m) => [m.id, m.件名, m.届いた, m.注文ID.join("・")]) },
  ], out.map((m) => `■ ${m.件名}（${m.届いた}）\n${m.本文}`).join("\n\n"));
  supplement("正本の宛先（admin-b0507-…@example.test）は、追加システム設定の今の送信先に読み替えた（共有の設定は書き換えない）。受け口は全員の共有なので消さず、cron の回の前後に届いたメールだけを見た");
  return out;
}

/** その回に載ったメールの注文IDを、E2E のこの回の受注・ほかのケースの受注・それ以外（ほかの方の受注）に分けて注記する */
function 載った注文IDを分ける(r: cronの回, 予定ms: number, mails: 届いたメール[]): { ほかの方: string[] } {
  const 載るはず = その回に載るはずの受注(予定ms);
  const 全部 = mails.flatMap((m) => m.注文ID);
  const E2E = new Set(載るはず.map((x) => x.受注.受注ID));
  const ほかの方 = [...new Set(全部.filter((id) => !E2E.has(id)))];
  note(`cron の回 ${r.開始} のメールの注文ID: ${全部.join("・") || "なし"}。この回に載るはずの E2E の受注: ${載るはず.map((x) => `${x.番号} の ${x.受注.呼び名}=${x.受注.受注ID}`).join("・") || "なし"}`
    + (ほかの方.length ? `。E2E のどのケースの受注でもない注文ID（ほかの方の受注とみる）: ${ほかの方.join("・")}` : ""));
  if (載るはず.length > 1) supplement(`正本の「本受注以外の抽出対象は0件」は、同じ cron の回に、ほかの B05-07 のケースの載る受注（${載るはず.map((x) => `${x.番号}`).filter((v, i, a) => a.indexOf(v) === i).join("・")}）も載ることに読み替えた（1回の cron で確かめるため）`);
  return { ほかの方 };
}

/** 足した受注を DB で読んで画面に出す（読むだけ） */
async function 受注を出す(ctx: CaseCtx, no: string, 題 = "DB の受注（足した E2E の受注）"): Promise<void> {
  const s = B0507の準備(no);
  const rows = B0507の受注の行(s.記録.受注.map((o) => o.受注ID));
  await 読み取った内容を出す(ctx.page, 題, `IT-B05-07-${no} のシードで足した受注（読むだけ。日時は日本時間）`, [
    { 見出し: ["正本の注文ID", "受注ID", "注文番号", "対応状況", "購入金額合計", "支払合計", "購入金額割引", "備考", "支払日時", "論理削除", "決済状態金額", "欠品履歴", "正本で載るか"],
      行: s.記録.受注.map((o) => { const r = rows.find((x) => x.受注ID === o.受注ID); return [o.正本の注文ID, o.受注ID, r?.注文番号 || "（NULL）", r?.対応状況 ?? "", r?.購入金額合計 ?? "", r?.支払合計 ?? "", r?.購入金額割引 ?? "", r?.備考 ?? "", r?.支払日時 ?? "", r?.削除日時 ? "済み" : "", r?.決済状態金額 ?? "", r?.欠品履歴 ?? "", o.載る ? "載る" : "載らない"]; }) },
  ]);
  supplement(`正本の決め打ちの注文ID（${s.記録.受注.map((o) => o.正本の注文ID).join("・")}）は、足した受注に振られた受注ID（${s.記録.受注.map((o) => o.受注ID).join("・")}）に読み替えた`);
}

const 受注ID = (no: string, 呼び名: string): string => {
  const o = B0507の準備(no).記録.受注.find((x) => x.呼び名 === 呼び名);
  if (!o) throw new Error(`B05-07 ${no} の記録に受注 ${呼び名} が無い`);
  return o.受注ID;
};
const 載っているか = (mails: 届いたメール[], id: string): string => (mails.some((m) => m.注文ID.includes(id)) ? "記載あり" : "記載なし");

caseTest("IT-B05-07-001", async (ctx) => {
  let 回!: cronの回;
  let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "001"); await 受注を出す(ctx, "001"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); 載った注文IDを分ける(回, B0507の準備("001").記録.回.予定ms, mails); });
  await ctx.expected(async () => {
    const id = 受注ID("001", "001");
    expect.soft(mails.length, "送信先あてに通知メールが1通届いた").toBe(1);
    expect.soft(載っているか(mails, id), `通知メールに、抽出された受注ID ${id}（正本の注文ID 507001001）が記載されている`).toBe("記載あり");
  });
});

caseTest("IT-B05-07-002", async (ctx) => {
  let 回!: cronの回;
  let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "002"); await 受注を出す(ctx, "002"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); 載った注文IDを分ける(回, B0507の準備("002").記録.回.予定ms, mails); });
  await ctx.expected(async () => {
    const 理由: Record<string, string> = {
      "507201": "支払日時が実行の61分前", "507202": "購入金額合計と支払合計が等しい", "507203": "注文番号がNULL", "507204": "備考がNULLでない",
      "507205": "購入金額割引がない", "507206": "欠品履歴がある", "507207": "大きい方の金額が小さい方の金額と購入金額割引の合計に一致する", "507208": "論理削除された",
    };
    const id = 受注ID("002", "507200");
    expect.soft(載っているか(mails, id), `注文ID欄に、全条件を満たす受注ID ${id}（正本の 507200）が記載されている`).toBe("記載あり");
    for (const [呼び名, なぜ] of Object.entries(理由)) {
      const x = 受注ID("002", 呼び名);
      expect.soft(載っているか(mails, x), `${なぜ}受注ID ${x}（正本の ${呼び名}）が記載されない`).toBe("記載なし");
    }
  });
});

// ---- メールのヘッダ ----

/** 元の文のヘッダ（名前は小文字。折り返しをつなぎ、=?utf-8?B?…?= などの書き方を戻す。spec/b02/b02-04-batch.spec.ts と同じ） */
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
/** アドレスを伏せる（先頭1文字と @ のあとだけ残す） */
const 伏せる = (a: string): string => { const m = a.match(/^(.)[^@]*(@.*)$/); return m ? `${m[1]}***${m[2]}` : (a ? "***" : ""); };

caseTest("IT-B05-07-004", async (ctx) => {
  let 回!: cronの回;
  let mails: 届いたメール[] = [];
  let 頭: Record<string, string> = {};
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "004"); await 受注を出す(ctx, "004"); });
  await ctx.step(2, async () => {
    mails = await 回のメール(ctx, 回);
    const 自分の = mails.filter((m) => m.注文ID.includes(受注ID("004", "004")));
    if (自分の[0]) 頭 = ヘッダを読む(await mailSource(自分の[0].id));
    const b = 店舗基本情報();
    const from = 差出人を分ける(頭["from"] ?? "");
    await 読み取った内容を出す(ctx.page, "受信したメールのヘッダ", `この回に届いた、受注ID ${受注ID("004", "004")} を記載した通知メール（番号 ${自分の.map((m) => m.id).join("・") || "なし"}）。アドレスは伏せた`, [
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
    supplement(`店舗基本情報は書き換えない（全員が使う1件だけの設定）。正本の店名「B05-07試験店」・from-b0507@example.test・reply-b0507@example.test・return-b0507@example.test は、今の店舗基本情報（1番）の店名「${b.店名}」・送信元・返信先・送信エラー通知メールアドレスに読み替えた`);
    expect.soft(Object.keys(頭).length > 0 ? "あり" : "なし", `受注ID ${受注ID("004", "004")} を記載した通知メールが届いた`).toBe("あり");
    const from = 差出人を分ける(頭["from"] ?? "");
    expect.soft(from.名前, "差出人の名前が店舗基本情報の店名").toBe(b.店名);
    expect.soft(from.アドレス.toLowerCase(), "差出人のアドレスが店舗基本情報の送信元メールアドレス").toBe(b.送信元.toLowerCase());
    expect.soft(アドレスだけ(頭["reply-to"] ?? "").toLowerCase(), "返信先が店舗基本情報の返信先メールアドレス").toBe(b.返信先.toLowerCase());
    expect.soft(アドレスだけ(頭["return-path"] ?? "").toLowerCase(), "返送先（Return-Path）が店舗基本情報の送信エラー通知メールアドレス").toBe(b.エラー返送先.toLowerCase());
  });
});

caseTest("IT-B05-07-011", async (ctx) => {
  let 回!: cronの回;
  let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "011"); await 受注を出す(ctx, "011"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); });
  await ctx.expected(async () => {
    const id = 受注ID("011", "011");
    const s = B0507の準備("011");
    const 重なり = その回に載るはずの受注(s.記録.回.予定ms);
    if (重なり.length) throw new Error(`予定の回 ${s.記録.回.予定} に、ほかのケースの載る受注（${重なり.map((x) => `${x.番号} の ${x.受注.受注ID}`).join("・")}）がある。準備の重なりの確かめが漏れた`);
    expect.soft(載っているか(mails, id), `支払日時だけが条件を満たさない受注ID ${id}（正本の 507501011）が記載されない`).toBe("記載なし");
    if (mails.length > 0 && mails.every((m) => !m.注文ID.includes(id))) {
      未判定(`この回（${回.開始}）に、E2E の受注でない注文ID（${mails.flatMap((m) => m.注文ID).join("・")}）を載せた通知メールが ${mails.length} 通届いた。正本の「本受注以外の抽出対象は0件」を満たせなかった`);
    }
    expect.soft(mails.length, `抽出条件を満たす注文が0件で、送信先が設定済みでも、通知メールの受信件数が0件`).toBe(0);
  });
});

caseTest("IT-B05-07-015", async (ctx) => {
  let 回!: cronの回;
  let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, "015"); await 受注を出す(ctx, "015"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回); 載った注文IDを分ける(回, B0507の準備("015").記録.回.予定ms, mails); });
  await ctx.expected(async () => {
    const id = 受注ID("015", "015");
    expect.soft(mails.length, "送信先あてに通知メールが1通届いた").toBe(1);
    expect.soft(載っているか(mails, id), `購入金額合計9000より支払合計10000の方が大きい受注ID ${id}（正本の 507015001）が記載されている`).toBe("記載あり");
  });
});

caseTest("IT-B05-07-016", async (ctx) => {
  const no = "016";
  let 一回目!: cronの回;
  let 二回目!: cronの回;
  let mails1: 届いたメール[] = [];
  let mails2: 届いたメール[] = [];
  await ctx.step(1, async () => { 一回目 = await 起動を確かめる(ctx, no); await 受注を出す(ctx, no); });
  await ctx.step(2, async () => {
    mails1 = (await 回のメール(ctx, 一回目, "。1回目の回")).filter((m) => m.注文ID.includes(受注ID(no, "016")));
    note(`1回目の回で、受注ID ${受注ID(no, "016")} を記載した通知メール: ${mails1.length} 通`);
  });
  await ctx.step(3, async () => {
    const s = B0507の準備(no);
    supplement("正本の「続けて、もう一度起動する」は、次の cron の回を待つことに読み替えた。バッチは実行の1時間前からの支払日時だけを見るので、"
      + "1回目の回のあとに、足した受注の支払日時を2回目の予定の回の30分前に書き直した（E2E の受注だけ。ほかの抽出の条件は変えない）");
    if (!s.記録.二回目) {
      const 二 = await B0507の二回目を用意する(no, B0507の支払日時を書き直す);
      await 受注を出す(ctx, no, "DB の受注（2回目のために支払日時を書き直したあと）");
      準備の回で止める(`1回目の回（${一回目.開始}）の確かめのあと、受注ID ${受注ID(no, "016")} の支払日時を ${二.支払日時} に書き直して記録 ${s.ファイル} に残した（${二.書いた}）`, `2回目の予定の回 ${二.予定} の cron`);
    }
    二回目 = await 予定の回を確かめる(ctx, no, s.記録.二回目, "手順3の2回目の実行");
    if (二回目.開始ms <= 一回目.開始ms) throw new Error("2回目の回が1回目の回より後でない");
  });
  await ctx.step(4, async () => {
    await 受注を出す(ctx, no);
    mails2 = (await 回のメール(ctx, 二回目, "。2回目の回")).filter((m) => m.注文ID.includes(受注ID(no, "016")));
  });
  await ctx.expected(async () => {
    const id = 受注ID(no, "016");
    expect.soft(mails1.length, `手順2: 1回目の回のあと、受注ID ${id}（正本の 507016001）を記載した通知メールが1通`).toBe(1);
    expect.soft(mails1.length + mails2.length, `2回目の回のあと、受注ID ${id} を記載した通知メールが合計2通`).toBe(2);
    expect.soft(mails2.length > 0 && mails2.every((m) => m.注文ID.includes(id)) ? "記載あり" : "記載なし", `2通目の本文にも受注ID ${id} が記載されている`).toBe("記載あり");
  });
});
