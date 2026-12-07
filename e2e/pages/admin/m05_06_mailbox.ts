/**
 * M05-06・M08-08 の「メール受信確認画面」の代わり。開発環境のメールの受け口（E2E_MAIL_URL。開発環境が送るメールを外へ出さずに全部受けるもの）を読む（読むだけ。消さない）。
 * 受信箱の全削除はしない（ほかの方の試験のメールも入っているため）。操作の前に受け口のメールの番号を控え、そのあとに届いたものだけを数える。
 * 宛先は試験会員の実行の印つきのアドレスなので、ほかの実行・ほかの方のメールと混ざらない。
 */
import { MAIL_URL } from "../../config/env";
import { mailIds } from "../../lib/mail";

export type 受けたメール = {
  番号: number;
  /** 封筒の宛先（To・Bcc を含む、受け口に届いた宛先の全部） */
  宛先: string[];
  /** 封筒の差出人（送信エラーの戻り先＝Return-Path） */
  戻り先: string;
  件名: string;
  /** ヘッダーの From（表示名つき） */
  差出人: string;
  /** ヘッダーの To */
  To: string;
  /** ヘッダーの Reply-To */
  返信先: string;
  本文: string;
};

const 素の = (a: string): string => a.replace(/[<>]/g, "").trim().toLowerCase();

async function json<T>(path: string): Promise<T> {
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  const res = await fetch(`${MAIL_URL}${path}`);
  if (!res.ok) throw new Error(`メールの受け口 ${path} の応答が ${res.status}`);
  return res.json() as Promise<T>;
}
async function text(path: string): Promise<string> {
  const res = await fetch(`${MAIL_URL}${path}`);
  return res.ok ? res.text() : "";
}

/** 符号の1語（=?charset?B|Q?…?=）のバイト列 */
function 語のバイト(enc: string, s: string): Buffer {
  return enc.toUpperCase() === "B"
    ? Buffer.from(s, "base64")
    : Buffer.from(s.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (__, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1");
}

/**
 * ヘッダーの値の MIME の符号（=?utf-8?B?…?= / =?utf-8?Q?…?=）を戻す。
 * 続けて並ぶ符号の語のあいだの空白（ヘッダーの折り返し）は、RFC 2047 の決まりどおり捨て、続く語のバイトをつないでから文字に戻す
 * （2026-12-08: 前は語ごとに戻してから空白を消そうとしていて、折り返した差出人の店名に空白が入った。M08-08 017）。
 */
function 符号を戻す(v: string): string {
  const 語 = /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/;
  const 続く語 = new RegExp(`${語.source}(?:\\s+${語.source})*`, "g");
  return v.replace(続く語, (run: string) => {
    const 語たち = [...run.matchAll(new RegExp(語.source, "g"))];
    const 戻す = (cs: string, bytes: Buffer): string => { try { return new TextDecoder(cs.toLowerCase()).decode(bytes); } catch { return bytes.toString("utf-8"); } };
    const cs = 語たち[0][1].toLowerCase();
    if (語たち.some((m) => m[1].toLowerCase() !== cs)) return 語たち.map((m) => 戻す(m[1], 語のバイト(m[2], m[3]))).join("");
    return 戻す(cs, Buffer.concat(語たち.map((m) => 語のバイト(m[2], m[3]))));
  });
}

/** 生のメールのヘッダー（折り返しをつないで、名前ごとに最初の値） */
function ヘッダー(src: string): Record<string, string> {
  const head = src.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, " ");
  const out: Record<string, string> = {};
  for (const line of head.split(/\r?\n/)) {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (m && !(m[1].toLowerCase() in out)) out[m[1].toLowerCase()] = 符号を戻す(m[2]).trim();
  }
  return out;
}

/** 操作の前に、いま受け口にあるメールの番号を控える */
export async function 受け口を控える(): Promise<Set<number>> { return mailIds(); }

type 一覧の行 = { id: number; recipients: string[]; subject: string };

async function 読む(id: number): Promise<受けたメール> {
  const j = await json<{ id: number; sender: string; recipients: string[]; subject: string }>(`/messages/${id}.json`);
  const h = ヘッダー(await text(`/messages/${id}.source`));
  let 本文 = await text(`/messages/${id}.plain`);
  if (!本文) 本文 = await text(`/messages/${id}.html`);
  return {
    番号: j.id, 宛先: j.recipients.map(素の), 戻り先: 素の(j.sender ?? ""), 件名: 符号を戻す(j.subject ?? ""),
    差出人: h["from"] ?? "", To: h["to"] ?? "", 返信先: h["reply-to"] ?? "", 本文: 本文.replace(/\r\n/g, "\n"),
  };
}

/**
 * 控えた番号より後に、宛先（封筒の宛先）へ届いたメールを読む。何通を待つかを渡すと、その数がそろうまで（最大 待つ秒）待つ。
 * 0 通を確かめるとき（届かないこと）は 何通=0 にして、待つ秒だけ待ってから数える。
 */
/**
 * 注文の受付メールを数えない（M05-06 の「送信のあとに宛先へ0通」を数えるケースだけが、シードから呼ぶ。2026-11-16）。
 * 開発環境では、注文の受付メール（件名「晴れる屋をご利用いただきありがとうございます。」。本文は注文の控え）が、注文の直後に1通届いたあと、
 * 1〜3分おいてもう1通（同じ本文）届くことがある。送信の操作の結果でなく、操作のあとに届くと「0通」の確かめを誤って落とす。
 * 呼ばないかぎり（M08 などほかの機能）は、これまでどおり宛先に届いた全部を数える。
 */
let 受付メールを除く = false;
export function 注文の受付メールを数えない(): void { 受付メールを除く = true; }
const 注文の受付の件名 = "晴れる屋をご利用いただきありがとうございます";

export async function 届いたメール(宛先: string, 控え: Set<number>, 何通: number, 待つ秒 = 60): Promise<受けたメール[]> {
  const want = 素の(宛先);
  const deadline = Date.now() + 待つ秒 * 1000;
  for (;;) {
    const hit = (await json<一覧の行[]>("/messages")).filter((m) => !控え.has(m.id) && m.recipients.some((r) => 素の(r) === want) && !(受付メールを除く && 符号を戻す(m.subject ?? "").includes(注文の受付の件名))).sort((a, b) => a.id - b.id);
    if ((何通 > 0 && hit.length >= 何通) || Date.now() > deadline) return Promise.all(hit.map((m) => 読む(m.id)));
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/**
 * メールのソース（受け口に届いた生のメール）の、ヘッダー（名前は小文字。MIME の符号は戻す）と、本文の部分（転送の符号のまま）。
 * 本文の文字コード（Content-Type の charset）と転送方式（Content-Transfer-Encoding）を確かめるのに使う（M08-02 で足した。読むだけ）。
 */
export async function メールのソース(番号: number): Promise<{ ヘッダー: Record<string, string>; 生の本文: string }> {
  const src = await text(`/messages/${番号}.source`);
  if (!src) throw new Error(`メール ${番号} のソースを読めない`);
  const m = /\r?\n\r?\n/.exec(src);
  return { ヘッダー: ヘッダー(src), 生の本文: m ? src.slice(m.index + m[0].length) : "" };
}
