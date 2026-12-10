/**
 * バッチサーバーで手で流すケースの共通の守りと読み方（依頼者 2026-12-10「良い」・12/11「すべておすすめで」）。
 * - 流す前: crontab の行を読み、cron の回の近く（避ける時間）なら過ぎるまで待ち、同じコマンドが動いていないことを確かめる。
 * - 流したあと: 出力からコンソールのログの行（開発環境のバッチサーバーでは PHP の警告が並ぶ）を除いた結果メッセージを読む。
 * - メールの受け口（mailcatcher。全員の共有）は消さず、流した回の開始の5秒前〜終了の60秒後に届いたメールだけを見る。
 */
import { MAIL_URL } from "../config/env";
import { cronの予定, バッチが動いているか } from "./batch_server";
import { 日本時間の文 } from "./cron_wait";
import { mailText } from "./mail";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** コンソールのログの行（「22:41:34 ERROR     [php] Warning: …」の形） */
const コンソールのログの行 = /^\d{2}:\d{2}:\d{2}\s+(DEBUG|INFO|NOTICE|WARNING|ERROR|CRITICAL|ALERT|EMERGENCY)\s+\[/;
/** 出力のうち、コンソールのログの行を除いた行（＝バッチの結果メッセージ） */
export const 結果メッセージ = (出力: string): string => 出力.split("\n").filter((l) => !コンソールのログの行.test(l)).join("\n").trim();
/** 除いたコンソールのログの行の、種類ごとの行数 */
export function ログの行のまとめ(出力: string): string {
  const 行 = 出力.split("\n").filter((l) => コンソールのログの行.test(l));
  const 種類 = new Map<string, number>();
  for (const l of 行) { const k = l.replace(/^\d{2}:\d{2}:\d{2}\s+/, "").replace(/\s+\[".*$|\s+\{.*$/, "").slice(0, 120); 種類.set(k, (種類.get(k) ?? 0) + 1); }
  return [...種類].map(([k, n]) => `${k}（${n} 行）`).join("\n");
}

/** 日本時間の時・分 */
export function 日本時間の時分(ms = Date.now()): { 時: number; 分: number } {
  const d = new Date(ms + 9 * 3_600_000);
  return { 時: d.getUTCHours(), 分: d.getUTCMinutes() };
}

/**
 * 流す前の守り: crontab の行（1行のはず）を読み、避ける時間（cron の回の前後）なら過ぎるまで待ち（最長 上限分）、同じコマンドが動いていないことを確かめる。
 * 待ったこと・確かめたことの文を返す。
 */
export async function 流す前に確かめる(コマンド: string, 避ける: (時分: { 時: number; 分: number }) => boolean, 上限分 = 25): Promise<{ cronの行: string; 待った: string[] }> {
  const 行 = cronの予定(コマンド);
  if (行.length !== 1) throw new Error(`バッチサーバーの crontab に ${コマンド} の行が ${行.length} 行（1行のはず）: ${行.join(" / ")}`);
  const 待った: string[] = [];
  const 上限 = Date.now() + 上限分 * 60_000;
  let 前の理由 = "";
  for (;;) {
    const 避けるとき = 避ける(日本時間の時分());
    const 動いている = 避けるとき ? [] : バッチが動いているか(コマンド);
    if (!避けるとき && 動いている.length === 0) break;
    if (Date.now() > 上限) throw new Error(`${上限分}分待っても流せる時間にならない（${避けるとき ? "cron の回の前後" : `同じコマンドが動いている: ${動いている.length} 件`}）`);
    const 理由 = 避けるとき ? "cron の回の前後なので待つ" : "同じコマンドが動いているので待つ";
    if (理由 !== 前の理由) 待った.push(`${日本時間の文(Date.now())}: ${理由}`);
    前の理由 = 理由;
    await sleep(30_000);
  }
  待った.push(`${日本時間の文(Date.now())}: cron の回の前後でなく、同じコマンドは動いていない`);
  return { cronの行: 行[0], 待った };
}

export type 届いたメール = { id: number; 件名: string; 宛先: string[]; 届いた: string; 本文: string };

/** 件名のメールのうち、始め〜終わり（ms）に届いたもの（宛先は問わない。読むだけ）。終わりまで待ってから読む */
export async function 窓のメール(件名: string, 始めms: number, 終わりms: number): Promise<届いたメール[]> {
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  const 待つ = 終わりms - Date.now();
  if (待つ > 0) await sleep(待つ);
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as { id: number; recipients: string[]; subject: string; created_at: string }[];
  const out: 届いたメール[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const t = Date.parse(m.created_at);
    if (!(t >= 始めms && t <= 終わりms) || m.subject !== 件名) continue;
    out.push({ id: m.id, 件名: m.subject, 宛先: m.recipients.map((x) => x.replace(/[<>]/g, "").trim().toLowerCase()), 届いた: 日本時間の文(t), 本文: await mailText(m.id) });
  }
  return out;
}

/** 宛先の見せ方（E2E の example.test のアドレスだけ出し、ほかは伏せる） */
export const 宛先の見せ方 = (a: string[]): string => a.map((x) => (/@example\.test$/i.test(x) ? x : "（ほかの宛先）")).join(", ");
