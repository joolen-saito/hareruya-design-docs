/**
 * B08-04 必須項目が空欄の会員発生通知。正本: cases/B08-04_test_cases.tsv
 * 実装したのは 001・003・004・005・006・007・008・009・010・011・012・014・019。
 * 実装しないもの:
 *  - 018（郵便番号1だけ・郵便番号2だけが未設定の会員）: 新しいアプリの会員は郵便番号を1項目（7桁）で持ち、会員編集の画面も片方だけの入力を受け付けない
 *    （CustomerType の POST_SUBMIT。設計書 0408 の入力データ詳細も「郵便番号」1項目）。シード表の会員の状態を作れない。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b08-04.ts）:
 * - 準備の回: シードが会員を作り、次の cron の回（毎日 4:05）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   手順2で、その回の開始の5秒前から終了の60秒後までに送信先あてに届いたメールを見る。
 * - 正本の「バッチを起動し、終了するまで待つ」は、cron の回（引数なし）を待つことに読み替える（E2E からは流さない）。
 * - 共有の開発環境なので、ほかの方の必須項目が空欄の会員（2026-12-03 時点で約1万4千人）も同じメールに載る。E2E の会員の行だけを見る。
 *   載らないこと・件数を見る 006・012 は、ほかの方の会員だけのために決められないときは「未判定: …」で止める（合否を付けない）。
 */
import { test } from "@playwright/test";
import { MAIL_URL } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { query } from "../../lib/db";
import { 店舗基本情報 } from "../../db/b02_04_batch";
import { B0804の会員の行, B0804の通知先 } from "../../db/b08_04";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0804_COMMAND, B0804_件名, B0804の準備, 作った会員 } from "../../seeds/b08-04";
import "../../seeds/b08-04";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（共有の開発環境で、ほかの方の会員が結果に混ざる。合否を付けない）`);
}

/** 手順1: 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）が流れ終えたことを確かめる。まだなら止める */
async function 起動を確かめる(ctx: CaseCtx, no: string): Promise<cronの回> {
  const s = B0804の準備(no);
  supplement("正本の「バッチB08-04を起動し、終了するまで待つ」は、バッチサーバーの cron（毎日 4:05・引数なし）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B08-04-${no} の会員を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（必須項目が空欄の会員発生通知）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0804_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron の必須項目が空欄の会員発生通知の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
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

type 抜粋 = { 会員ID: string; 行: number; 抜粋行: string };
type 届いたメール = { id: number; 件名: string; 届いた: string; 本文: string; 行: string[]; 会員: Map<string, 抜粋> };

/** 本文の「会員ID」の見出しのあとの、会員IDの行と次の抜粋行（「contory:」で始まる行）の組 */
function 会員の組(行: string[]): Map<string, 抜粋> {
  const out = new Map<string, 抜粋>();
  for (let i = 1; i < 行.length; i++) {
    if (/^\d+$/.test(行[i]) && (行[i + 1] ?? "").startsWith("contory:")) { out.set(行[i], { 会員ID: 行[i], 行: i, 抜粋行: 行[i + 1] }); i++; }
  }
  return out;
}

const 本文の控え = new Map<number, string>();
async function 本文(id: number): Promise<string> {
  if (!本文の控え.has(id)) 本文の控え.set(id, await mailText(id));
  return 本文の控え.get(id)!;
}

/** 手順2: 予定の回の前後（開始の5秒前〜終了の60秒後）に、送信先あてに届いたメール（件名は問わない。件名は各ケースで見る） */
async function 回のメール(ctx: CaseCtx, no: string, r: cronの回): Promise<届いたメール[]> {
  const 通知先 = B0804の通知先().toLowerCase();
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  if (!通知先) throw new Error("追加システム設定の「必須項目が空欄である会員送信メールアドレス」が空");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as { id: number; recipients: string[]; subject: string; created_at: string }[];
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out: 届いたメール[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const t = Date.parse(m.created_at);
    if (!(t >= from && t <= to)) continue;
    if (!m.recipients.some((x) => x.replace(/[<>]/g, "").trim().toLowerCase() === 通知先)) continue;
    const 文 = await 本文(m.id);
    const 行 = 文.split(/\r?\n/).map((l) => l.trim());
    out.push({ id: m.id, 件名: m.subject, 届いた: 日本時間の文(t), 本文: 文, 行, 会員: 会員の組(行) });
  }
  const s = B0804の準備(no);
  const 自分 = s.記録.会員;
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）",
    `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、送信先（アドレスは出さない）あてに届いたメール（読むだけ）。`
    + "本文には、ほかの方の会員の行（会員ID と抜粋行）も並ぶ。ここには、このケースの会員の行と件数だけを出す", [
      { 見出し: ["番号", "件名", "届いた時刻", "本文の行数", "会員の組の数", "「contory:」で始まる行の数", "1行目"], 行: out.map((m) => [m.id, m.件名, m.届いた, m.行.length, m.会員.size, m.行.filter((l) => l.startsWith("contory:")).length, m.行[0] ?? ""]) },
      { 見出し: ["呼び名", "会員ID", "載ったメール", "本文の行（会員IDの行）", "抜粋行"], 行: 自分.map((x) => {
        const hit = out.find((m) => m.会員.has(x.会員ID));
        const a = hit?.会員.get(x.会員ID);
        return [`〔会員ID-B0804-${x.呼び名}〕`, x.会員ID, hit ? String(hit.id) : "載っていない", a ? a.行 + 1 : "", a?.抜粋行 ?? ""];
      }) },
    ]);
  supplement("正本の宛先（it_common@hareruyamtg.com）は、追加システム設定の今の「必須項目が空欄である会員送信メールアドレス」に読み替えた（共有の設定は書き換えない）。"
    + "受け口は全員の共有なので消さず、cron の回の前後に届いたメールだけを見た");
  return out;
}

const 件名で = (mails: 届いたメール[]) => mails.filter((m) => m.件名 === B0804_件名);
const 会員 = (no: string, 呼び名: string): 作った会員 => {
  const x = B0804の準備(no).記録.会員.find((m) => m.呼び名 === 呼び名);
  if (!x) throw new Error(`B08-04 ${no} の記録に会員 ${呼び名} が無い`);
  return x;
};
const 載ったか = (mails: 届いたメール[], 会員ID: string): boolean => 件名で(mails).some((m) => m.会員.has(会員ID));
const 抜粋行 = (mails: 届いたメール[], 会員ID: string): string => 件名で(mails).map((m) => m.会員.get(会員ID)?.抜粋行).find((x) => x !== undefined) ?? "";

/** 1通のメールに載ったはずの会員（呼び名）がすべて載っているかを見る（ケース共通の2手順） */
async function 手順(ctx: CaseCtx, no: string): Promise<{ 回: cronの回; mails: 届いたメール[] }> {
  let 回!: cronの回; let mails: 届いたメール[] = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, no); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, no, 回); });
  return { 回, mails };
}

/** 会員（呼び名）が通知メールに載ったか（確かめの値と文。expect は各ケースの期待結果に書く） */
function 載り方(mails: 届いたメール[], no: string, 呼び名: string[], なぜ = ""): { 値: string; 文: string }[] {
  return 呼び名.map((n) => {
    const x = 会員(no, n);
    return { 値: 載ったか(mails, x.会員ID) ? "記載あり" : "記載なし", 文: `${なぜ}会員ID 〔会員ID-B0804-${n}〕（${x.会員ID}。未設定: ${x.空にした.join("・") || "なし"}${x.退会 ? "・退会者" : ""}）が本文に記載される` };
  });
}
const 一通の文 = "送信先あてに必須項目が空欄の会員の通知メールが1通受信された";

caseTest("IT-B08-04-001", async (ctx) => {
  const { mails } = await 手順(ctx, "001");
  await ctx.expected(async () => {
    expect.soft(件名で(mails).length, 一通の文).toBe(1);
    for (const c of 載り方(mails, "001", ["001A", "001B", "001C", "001D", "001E", "001F", "001G", "001H"])) expect.soft(c.値, c.文).toBe("記載あり");
  });
});

caseTest("IT-B08-04-003", async (ctx) => {
  const { mails } = await 手順(ctx, "003");
  await ctx.expected(async () => {
    supplement("正本の「郵便番号1(上3桁)・郵便番号2(上4桁)・郵便番号(ハイフン無し7桁)の3項目が未設定」は、新しいアプリの会員は郵便番号を1項目（7桁）で持つので、その1項目を未設定にした（管理画面の会員編集で2つの欄を両方とも空にして登録）");
    expect.soft(件名で(mails).length, 一通の文).toBe(1);
    for (const c of 載り方(mails, "003", ["003"])) expect.soft(c.値, c.文).toBe("記載あり");
  });
});

caseTest("IT-B08-04-004", async (ctx) => {
  const { mails } = await 手順(ctx, "004");
  await ctx.expected(async () => {
    for (const c of 載り方(mails, "004", ["004B"])) expect.soft(c.値, c.文).toBe("記載あり");
    for (const c of 載り方(mails, "004", ["004A"], "全項目が設定済みの")) expect.soft(c.値, c.文.replace("記載される", "記載されない")).toBe("記載なし");
  });
});

caseTest("IT-B08-04-005", async (ctx) => {
  const { mails } = await 手順(ctx, "005");
  await ctx.expected(async () => {
    const b = B0804の会員の行([会員("005", "005B").会員ID])[0];
    note(`会員ID 〔会員ID-B0804-005B〕（${会員("005", "005B").会員ID}）の退会者フラグ（DB の削除フラグ）: ${b?.削除フラグ ?? "（行が無い）"}`);
    for (const c of 載り方(mails, "005", ["005A"])) expect.soft(c.値, c.文).toBe("記載あり");
    for (const c of 載り方(mails, "005", ["005B"], "退会者である")) expect.soft(c.値, c.文.replace("記載される", "記載されない")).toBe("記載なし");
  });
});

caseTest("IT-B08-04-006", async (ctx) => {
  const { mails } = await 手順(ctx, "006");
  await ctx.expected(async () => {
    const x = 会員("006", "006");
    const 通 = 件名で(mails);
    // 006 の会員が載れば、全項目が設定済みの会員を通知したことになる（不合格）
    expect.soft(載ったか(mails, x.会員ID) ? "記載あり" : "記載なし", `全項目が設定済みの会員ID 〔会員ID-B0804-006〕（${x.会員ID}）は通知されない`).toBe("記載なし");
    if (通.length > 0 && !載ったか(mails, x.会員ID)) {
      未判定(`この回に通知メールが ${通.length} 通届いたが、載ったのはほかの方の会員（${通.map((m) => m.会員.size).join("・")} 人）で、E2E の会員 ${x.会員ID} は載っていない。正本の「メールが0通」は、ほかの方の未設定の会員がいる共有の開発環境では確かめられない`);
    }
    expect.soft(通.length, "送信先あてのメールが0通").toBe(0);
  });
});

caseTest("IT-B08-04-007", async (ctx) => {
  const { mails } = await 手順(ctx, "007");
  await ctx.expected(async () => {
    expect.soft(件名で(mails).length, 一通の文).toBe(1);
    note(`この回に届いた通知メールのうち、会員ID 〔会員ID-B0804-007〕（${会員("007", "007").会員ID}）を記載したもの: ${件名で(mails).filter((m) => m.会員.has(会員("007", "007").会員ID)).map((m) => m.id).join("・") || "なし"}`);
  });
});

caseTest("IT-B08-04-008", async (ctx) => {
  const { mails } = await 手順(ctx, "008");
  await ctx.expected(async () => {
    const x = 会員("008", "008");
    const 自分の = mails.filter((m) => m.会員.has(x.会員ID));
    note(`送信先あてに届いたメールのうち、会員ID ${x.会員ID} を記載したもの: ${自分の.map((m) => `${m.id}「${m.件名}」`).join("・") || "なし"}`);
    expect.soft(自分の.length, `会員ID 〔会員ID-B0804-008〕（${x.会員ID}）を記載したメールが届いた`).toBeGreaterThan(0);
    for (const m of 自分の) expect.soft(m.件名, "受信したメールの件名").toBe("必須項目が空欄である会員の存在を通知するメール");
  });
});

/** 抜粋行を「キー:値:キー:値…」に分ける（E2E の会員の値にはコロンが無い） */
function キーと値(行: string): [string, string][] {
  const p = 行.split(":");
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i], p[i + 1]]);
  return out;
}
const 国の名前 = (): string => query(`select name from mtb_country where id = 392`)[0]?.name ?? "";

caseTest("IT-B08-04-009", async (ctx) => {
  const { mails } = await 手順(ctx, "009");
  await ctx.expected(async () => {
    const x = 会員("009", "009");
    const 行 = 抜粋行(mails, x.会員ID);
    const 国 = 国の名前();
    supplement(`正本の国名「日本」は、国マスタの今の名前（日本＝国ID 392 の名前「${国}」）に読み替えた（シード S-B08-04-DB の「国マスタに『日本』」は、共有の DB を作り直さないので今のマスタのまま）。`
      + `メールアドレスは、正本の b0804-009-01@example.test に実行の印を付けた ${x.メール}`);
    note(`会員ID 〔会員ID-B0804-009〕（${x.会員ID}）の次の行: ${行 || "（無い）"}`);
    expect.soft(行.startsWith(`contory:${国}:pref:東京都:name01:B0804-009-S1:`) ? "そのとおり" : 行, `抜粋行が「contory:${国}:pref:東京都:name01:B0804-009-S1:」で始まる`).toBe("そのとおり");
    const 中 = `tel01:080:tel02:4009:tel03:0001:email:${x.メール}:addr01:B0804-009-A11:addr02:B0804-009-A12`;
    expect.soft(行.includes(中) ? "含む" : 行, `抜粋行が「${中}」を含む`).toBe("含む");
    expect.soft(行.includes("addr03:null") ? "含む" : 行, "抜粋行が「addr03:null」を含む").toBe("含む");
  });
});

caseTest("IT-B08-04-010", async (ctx) => {
  const { mails } = await 手順(ctx, "010");
  await ctx.expected(async () => {
    const x = 会員("010", "010");
    const m = 件名で(mails).find((y) => y.会員.has(x.会員ID));
    const a = m?.会員.get(x.会員ID);
    const 行 = m?.行 ?? [];
    expect.soft(行[0] ?? "", "本文の1行目が「会員ID」の行").toBe("会員ID");
    expect.soft(a ? "ある" : "ない", `「会員ID」の行のあとに「${x.会員ID}」（〔会員ID-B0804-010〕）の行があり、その次の行が抜粋行`).toBe("ある");
    if (m && a) {
      // 見出しと 010 の行のあいだは、ほかの方の会員の「会員IDの行・抜粋行」の組だけか
      const あいだ = 行.slice(1, a.行);
      const 組の形 = あいだ.length % 2 === 0 && あいだ.every((l, i) => (i % 2 === 0 ? /^\d+$/.test(l) : l.startsWith("contory:")));
      note(`「会員ID」の行（1行目）と 〔会員ID-B0804-010〕 の行（${a.行 + 1}行目）のあいだに ${あいだ.length} 行（ほかの方の会員 ${あいだ.length / 2} 人の「会員IDの行・抜粋行」の組）`);
      if (あいだ.length > 0) supplement("正本の「『会員ID』の行、続けて〔会員ID-B0804-010〕の行」は、共有の開発環境ではほかの方の会員が先に並ぶので、"
        + "あいだの行がすべて同じ形（会員IDの行・抜粋行の組）であることを見た（並びの形を見る。ほかの方の会員の値は見ない）");
      expect.soft(組の形 ? "組だけ" : "ほかの行がある", "「会員ID」の行と〔会員ID-B0804-010〕の行のあいだは、会員IDの行・抜粋行の組だけ").toBe("組だけ");
      const キー = キーと値(a.抜粋行).map(([k]) => k);
      const 正本の順 = ["contory", "pref", "name01", "name02", "tel01", "tel02", "tel03", "email", "addr01", "addr02", "addr03"];
      note(`抜粋行のキー: ${キー.join("・")}`);
      if (キー.length > 正本の順.length) supplement(`抜粋行は「${キー.slice(正本の順.length).join("・")}」も続く（設計書 0408 の取得例も末尾に postal_code）。正本の11のキーがその順に並ぶことを見た`);
      expect.soft(キー.slice(0, 正本の順.length).join("・"), "抜粋行のキーが contory・pref・name01・name02・tel01・tel02・tel03・email・addr01・addr02・addr03 の順に並ぶ").toBe(正本の順.join("・"));
    }
  });
});

caseTest("IT-B08-04-011", async (ctx) => {
  const { mails } = await 手順(ctx, "011");
  await ctx.expected(async () => {
    const x = 会員("011", "011");
    const 行 = 抜粋行(mails, x.会員ID);
    supplement(`メールアドレスは、正本の b0804-011-01@example.test に実行の印を付けた ${x.メール}`);
    note(`会員ID 〔会員ID-B0804-011〕（${x.会員ID}）の次の行: ${行 || "（無い）"}`);
    expect.soft(行.startsWith("contory:null:pref:null:") ? "そのとおり" : 行, "抜粋行が「contory:null:pref:null:」で始まる").toBe("そのとおり");
    const 中 = `tel01:080:tel02:4011:tel03:0001:email:${x.メール}`;
    expect.soft(行.includes(中) ? "含む" : 行, `抜粋行が「${中}」を含む`).toBe("含む");
    expect.soft(行.includes("addr01:null") ? "含む" : 行, "抜粋行が「addr01:null」を含む").toBe("含む");
  });
});

caseTest("IT-B08-04-012", async (ctx) => {
  const { mails } = await 手順(ctx, "012");
  await ctx.expected(async () => {
    expect.soft(件名で(mails).length, 一通の文).toBe(1);
    const 呼び名 = ["012A", "012B", "012C"];
    for (const c of 載り方(mails, "012", 呼び名)) expect.soft(c.値, c.文).toBe("記載あり");
    const m = 件名で(mails)[0];
    const 数 = m ? m.行.filter((l) => l.startsWith("contory:")).length : 0;
    const 全部載った = 呼び名.every((n) => 載ったか(mails, 会員("012", n).会員ID));
    note(`通知メール ${m?.id ?? "（無い）"} の「contory:」で始まる行: ${数} 行（会員の組 ${m?.会員.size ?? 0}）`);
    if (全部載った && 件名で(mails).length === 1 && 数 !== 3) {
      const 自分の = 呼び名.map((n) => m.会員.get(会員("012", n).会員ID)).filter((a) => a && a.抜粋行.startsWith("contory:")).length;
      note(`E2E の3人の会員IDの次の行は、どれも「contory:」で始まる抜粋行: ${自分の} 人`);
      未判定(`「contory:」で始まる行が ${数} 行。ほかの方の未設定の会員 ${数 - 3} 人も同じメールに載るので、正本の「3行」は共有の開発環境では確かめられない`);
    }
    expect.soft(数, "「contory:」で始まる行が3行").toBe(3);
  });
});

caseTest("IT-B08-04-014", async (ctx) => {
  const s = B0804の準備("014");
  const x = 会員("014", "014");
  let 今: ReturnType<typeof B0804の会員の行>[number] | undefined;
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "014"); });
  await ctx.step(2, async () => {
    今 = B0804の会員の行([x.会員ID])[0];
    await 読み取った内容を出す(ctx.page, "DB の会員", `会員ID 〔会員ID-B0804-014〕（${x.会員ID}）の住所3と名前(姓)（読むだけ）。準備の回の終わり（${s.記録.実行前?.読んだ ?? "（記録なし）"}）に読んだ値と、いまの値`, [
      { 見出し: ["項目", "準備の回の終わり", "いま"], 行: [
        ["住所3", s.記録.実行前?.住所3 ?? "", 今?.住所3 ?? "（行が無い）"],
        ["名前(姓)", s.記録.実行前?.姓 ?? "", 今?.姓 ?? "（行が無い）"],
        ["最終更新日時", "", 今?.更新日時 ?? ""],
      ] },
    ]);
  });
  await ctx.expected(async () => {
    expect.soft(今?.住所3, "会員の住所3が未設定(NULL)のまま").toBe("（NULL）");
    expect.soft(今?.姓, "会員の名前(姓)が B0804-014-S1 のまま").toBe("B0804-014-S1");
  });
});

// ---- メールのヘッダ（spec/b05/b05-06-cron.spec.ts と同じ読み方） ----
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

caseTest("IT-B08-04-019", async (ctx) => {
  const { mails } = await 手順(ctx, "019");
  await ctx.expected(async () => {
    const x = 会員("019", "019");
    const b = 店舗基本情報();
    supplement("正本の「本店の店舗設定のメールアドレス欄すべてに b0804-019-sender@example.test を設定」は、店舗基本情報が全員の使う1件だけの設定なので書き換えず、"
      + "今の店舗基本情報（1番。バッチが送信元を取る基点の店舗）の送信元メールアドレスに読み替えた");
    expect.soft(件名で(mails).length, 一通の文).toBe(1);
    const m = 件名で(mails).find((y) => y.会員.has(x.会員ID));
    const 頭 = m ? ヘッダを読む(await mailSource(m.id)) : {};
    const from = アドレスだけ(頭["from"] ?? "");
    note(`会員ID 〔会員ID-B0804-019〕（${x.会員ID}）を記載した通知メール ${m?.id ?? "（無い）"} の送信元: ${伏せる(from)}（店舗基本情報の送信元: ${伏せる(b.送信元)}）`);
    expect.soft(from.toLowerCase(), "通知メールの送信元が本店（店舗基本情報 1番）の送信元メールアドレス").toBe(b.送信元.toLowerCase());
  });
});
