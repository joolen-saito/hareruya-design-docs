/**
 * メールの受け口（mailcatcher）に届いたメールを読む（読むだけ）。
 * 会員登録の本登録のメールのように、利用者がメールを開いてリンクを押す手順で使う。
 * 手元の環境は http://localhost:1080。開発環境は .env.dev の E2E_MAIL_URL（開発環境とバッチサーバーのメールが届く mailcatcher。依頼者 2026-12-03）。
 */
import { ENV_NAME, MAIL_URL } from "../config/env";

type Summary = { id: number; sender?: string; recipients: string[]; subject: string; created_at: string };

async function getJson<T>(path: string): Promise<T> {
  if (!MAIL_URL) throw new Error(`E2E_ENV=${ENV_NAME} ではメールの受け口を読めない（E2E_MAIL_URL を与える）`);
  const res = await fetch(`${MAIL_URL}${path}`);
  if (!res.ok) throw new Error(`メールの受け口 ${MAIL_URL}${path} の応答が ${res.status}`);
  return res.json() as Promise<T>;
}

/** いま届いているメールの番号（このあと届くメールと区別するために、操作の前に控える） */
export async function mailIds(): Promise<Set<number>> {
  return new Set((await getJson<Summary[]>("/messages")).map((m) => m.id));
}

/** 宛先あてに、控えた番号より後に届いたメールを待って、件名と本文（テキスト）を返す */
export async function waitForMailTo(address: string, before: Set<number>, timeoutMs = 60_000): Promise<{ subject: string; text: string }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const hit = (await getJson<Summary[]>("/messages"))
      .filter((m) => !before.has(m.id) && m.recipients.some((r) => r.replace(/[<>]/g, "").trim().toLowerCase() === address.toLowerCase()))
      .sort((a, b) => b.id - a.id)[0];
    if (hit) {
      // テキストの本文が無いメールは、HTMLの本文を読む（リンクのURLは属性にも残る）
      let text = "";
      for (const part of ["plain", "html"]) {
        const res = await fetch(`${MAIL_URL}/messages/${hit.id}.${part}`);
        if (res.ok) { text = await res.text(); if (text) break; }
      }
      if (!text) throw new Error(`メール ${hit.id}（${hit.subject}）の本文を読めない`);
      return { subject: hit.subject, text };
    }
    if (Date.now() > deadline) throw new Error(`${address} あてのメールが ${timeoutMs / 1000} 秒待っても届かない`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** 宛先あてに、控えた番号より後に届いたメールの一覧（件名つき。古い順）。届いた通数を数えるのに使う（読むだけ。F05-06 で足した） */
export async function mailsTo(address: string, before: Set<number>): Promise<{ id: number; subject: string }[]> {
  return (await getJson<Summary[]>("/messages"))
    .filter((m) => !before.has(m.id) && m.recipients.some((r) => r.replace(/[<>]/g, "").trim().toLowerCase() === address.toLowerCase()))
    .sort((a, b) => a.id - b.id)
    .map((m) => ({ id: m.id, subject: m.subject }));
}

/** メールの本文（テキスト。無ければ HTML）を読む */
export async function mailText(id: number): Promise<string> {
  for (const part of ["plain", "html"]) {
    const res = await fetch(`${MAIL_URL}/messages/${id}.${part}`);
    if (res.ok) { const t = await res.text(); if (t) return t; }
  }
  throw new Error(`メール ${id} の本文を読めない`);
}

/** 件名が同じで、控えた番号より後に届いたメール（古い順。宛先は問わない）。バッチが管理者の宛先へ送るメールを探すのに使う（読むだけ。B02-04 で足した） */
export async function mailsWithSubject(subject: string, before: Set<number>): Promise<Summary[]> {
  return (await getJson<Summary[]>("/messages"))
    .filter((m) => !before.has(m.id) && m.subject === subject)
    .sort((a, b) => a.id - b.id);
}

/** メールの元の文（ヘッダつき）。差出人・返信先・エラー返送先のヘッダを読むのに使う（B02-04 で足した） */
export async function mailSource(id: number): Promise<string> {
  if (!MAIL_URL) throw new Error(`E2E_ENV=${ENV_NAME} ではメールの受け口を読めない（E2E_MAIL_URL を与える）`);
  const res = await fetch(`${MAIL_URL}/messages/${id}.source`);
  if (!res.ok) throw new Error(`メールの受け口 ${MAIL_URL}/messages/${id}.source の応答が ${res.status}`);
  return res.text();
}

/**
 * メールの宛先の内訳を読む（読むだけ）。recipients は実際に送られる先（宛先・CC・BCC の全部）、to・cc は本文のヘッダー（To・Cc）の宛先。
 * BCC は recipients から to・cc を除いたもの（ヘッダーに出ない）。退会完了メールなど、BCC の宛先を確かめるのに使う。
 */
export async function mailEnvelope(id: number): Promise<{ recipients: string[]; to: string[]; cc: string[]; bcc: string[] }> {
  const j = await getJson<{ recipients?: string[] }>(`/messages/${id}.json`);
  const res = await fetch(`${MAIL_URL}/messages/${id}.source`);
  if (!res.ok) throw new Error(`メール ${id} の原文を読めない（応答 ${res.status}）`);
  const head = (await res.text()).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, " ");
  const emails = (name: string): string[] => {
    const m = new RegExp(`^${name}:(.*)$`, "im").exec(head);
    return m ? (m[1].match(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+/g) ?? []).map((x) => x.toLowerCase()) : [];
  };
  const norm = (a: string[]) => a.map((r) => r.replace(/[<>]/g, "").trim().toLowerCase());
  const recipients = norm(j.recipients ?? []);
  const to = emails("To"), cc = emails("Cc");
  return { recipients, to, cc, bcc: recipients.filter((r) => !to.includes(r) && !cc.includes(r)) };
}

/** メールの原文のヘッダーから、指定のヘッダー（例: Reply-To）に書かれたメールアドレスを読む（読むだけ。小文字にそろえる） */
export async function mailHeaderAddresses(id: number, header: string): Promise<string[]> {
  const res = await fetch(`${MAIL_URL}/messages/${id}.source`);
  if (!res.ok) throw new Error(`メール ${id} の原文を読めない（応答 ${res.status}）`);
  const head = (await res.text()).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, " ");
  const m = new RegExp(`^${header.replace(/[-]/g, "\\-")}:(.*)$`, "im").exec(head);
  return m ? (m[1].match(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+/g) ?? []).map((x) => x.toLowerCase()) : [];
}
