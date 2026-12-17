/**
 * B08-05 ポイント差分発生通知（ポイント差分の自動調整）。正本: cases/B08-05_test_cases.tsv
 * 実装したのは 001・002・003・005・015・016・017・020・021 の9件。
 * 実装しないもの（2026-12-03）:
 * - 006・007・018: 追加システム設定の送信先を空・2件にする。全員が使う1件だけの設定なので書き換えない（今の値は1件）。
 * - 004・019: 差分のある会員が0人・019A の1人だけの回が要る。ほかのケースの会員と同じ cron の回に置けない（別の回で流す。未着手）。
 * - 008: スマレジAPI試験サーバー（受信の記録）を用意しない。
 * - 009〜013: 実行コンソールで「customer:batch」（バッチ名なし・存在しない名前）を起動する・コンソール出力を見る。cron の回では作れない。
 * - 022: 同じ日にバッチをもう一度起動する。cron は1日1回なので、手で流さないと作れない。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b08-05-cron.ts）:
 * - 準備の回: シードが会員を作り、次の cron の回（毎日 3:30）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   会員の今の値・その回の開始の5秒前から終了の60秒後までに送信先あてに届いたメールを見る。
 * - 正本の「実行コンソールで『customer:batch adjustPointVariance』を起動する」は、cron の回（bin/console eccube:customer:adjust-point-variance）を待つことに読み替える。
 * - 正本の it_common@hareruyamtg.com は追加システム設定の今の送信先、info@hareruyamtg.com は店舗基本情報（1番）の今の送信元に読み替える（全員が使う設定は書き換えない）。
 */
import { test } from "@playwright/test";
import { BASE_URL, MAIL_URL, SETUP_ADMIN } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の文 } from "../../lib/cron_wait";
import { mailSource, mailText } from "../../lib/mail";
import { loginAdmin } from "../../lib/session";
import { 店舗基本情報 } from "../../db/b02_04_batch";
import { B0805の会員, B0805の通知先 } from "../../db/b08_05_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { PointPage } from "../../pages/admin/m08_05_07";
import { MainNavPage } from "../../pages/front/f02_01_nav";
import { MypagePage } from "../../pages/front/f06_05_mypage";
import { 別のブラウザで会員としてログインする } from "../../pages/front/f07_04_entry";
import { B0805_COMMAND, B0805_件名, B0805の準備, 作った会員 } from "../../seeds/b08-05-cron";
import "../../seeds/b08-05-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 手順1: 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）が流れ終えたことを確かめる。まだなら止める */
async function 起動を確かめる(ctx: CaseCtx, no: string): Promise<cronの回> {
  const s = B0805の準備(no);
  supplement("正本の「実行コンソールで『customer:batch adjustPointVariance』を起動する」は、バッチサーバーの cron（毎日 3:30。bin/console eccube:customer:adjust-point-variance）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) {
    if (s.試し) 準備の回で止める(`IT-B08-05-${no} の会員を「試し」として作った（記録 ${s.ファイル}。予定の回までに 0:00 のポイント失効が入るので、確かめの回には使わない）`, "0:00 のあとの準備の回");
    準備の回で止める(`IT-B08-05-${no} の会員を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（ポイント差分発生通知）`);
  }
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0805_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のポイント差分発生通知の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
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

/** 手順「コマンドが終了するまで待つ（上限10分）」: 手順1で見た cron の回の終了（CMDEND）までの時間 */
function 完了を待つ(r: cronの回): void {
  const 秒 = Math.round(((r.終了ms ?? r.開始ms) - r.開始ms) / 1000);
  note(`cron の回は ${r.開始} に始まり ${r.終了} に終わった（${秒} 秒）`);
  supplement("「コマンドが終了するまで待つ（上限10分）」は、cron の記録の終了（CMDEND）の行で、回が流れ終えたことを見た");
  if (秒 > 600) throw new Error(`cron の回が10分を超えた（${秒} 秒）`);
}

const 会員 = (no: string, 呼び名: string): 作った会員 => {
  const x = B0805の準備(no).記録.会員.find((m) => m.呼び名 === 呼び名);
  if (!x) throw new Error(`B08-05 ${no} の記録に会員 ${呼び名} が無い`);
  return x;
};

/** 手順: DB で会員のポイント残高を見る（読むだけ） */
async function 残高を出す(ctx: CaseCtx, no: string, 呼び名: string[]): Promise<Map<string, number | null>> {
  const vs = 呼び名.map((n) => { const x = 会員(no, n); return { x, c: B0805の会員(x.会員ID) }; });
  await 読み取った内容を出す(ctx.page, "DB の会員のポイント残高", "DB の選手のポイント残高（読むだけ）。準備の回の値は記録から", [
    { 見出し: ["会員", "会員ID", "今のポイント残高", "準備の回のポイント残高", "準備の回の履歴の合計"], 行: vs.map(({ x, c }) => [`〔会員ID-B0805-${x.呼び名}〕`, x.会員ID, c?.残高 ?? "（会員が無い）", x.残高, x.履歴の合計]) },
  ]);
  return new Map(vs.map(({ x, c }) => [x.呼び名, c ? c.残高 : null]));
}

// ---- メールの受け口 ----
type 通知メール = { id: number; 件名: string; 届いた: string; 本文: string; 行: string[] };
/** 手順: 予定の回の前後（開始の5秒前〜終了の60秒後）に、送信先あてに届いたメール（件名を問わない） */
async function 回のメール(ctx: CaseCtx, no: string, r: cronの回, 呼び名: string[]): Promise<通知メール[]> {
  const 先 = B0805の通知先();
  if (先.length !== 1) throw new Error(`追加システム設定の「ポイント差分発生通知メールアドレス」が ${先.length} 件（1件のはず）`);
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as { id: number; recipients: string[]; subject: string; created_at: string }[];
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out: 通知メール[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const t = Date.parse(m.created_at);
    if (!(t >= from && t <= to)) continue;
    if (!m.recipients.some((x) => x.replace(/[<>]/g, "").trim().toLowerCase() === 先[0])) continue;
    const 文 = await mailText(m.id);
    out.push({ id: m.id, 件名: m.subject, 届いた: 日本時間の文(t), 本文: 文, 行: 文.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) });
  }
  const xs = 呼び名.map((n) => 会員(no, n));
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）の送信先のメールボックス",
    `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、送信先（アドレスは出さない）あてに届いたメール（読むだけ）。`
    + "本文には、ほかの方の会員の行も並ぶ。ここには、見出しまでの行とこのケースの会員の行だけを出す", [
      { 見出し: ["番号", "件名", "届いた時刻", "本文の行数", "1行目", "2行目"], 行: out.map((m) => [m.id, m.件名, m.届いた, m.行.length, m.行[0] ?? "", m.行[1] ?? ""]) },
      { 見出し: ["会員", "会員ID", "載ったメール", "行の文"], 行: xs.map((x) => {
        const hit = out.map((m) => ({ m, l: 会員の行(m, x.会員ID) })).find((y) => y.l !== null);
        return [`〔会員ID-B0805-${x.呼び名}〕`, x.会員ID, hit ? String(hit.m.id) : "載っていない", hit?.l ?? ""];
      }) },
    ]);
  supplement("正本の宛先 it_common@hareruyamtg.com は、追加システム設定の今の「ポイント差分発生通知メールアドレス」（1件）に読み替えた（共有の設定は書き換えない）。"
    + "受け口は全員の共有なので消さず、cron の回の前後に届いたメールだけを見た");
  return out;
}
/** 本文の行のうち、会員IDで始まる行（「会員ID, 履歴合計値, 現在のポイント, 差分」の形） */
const 会員の行 = (m: 通知メール, 会員ID: string): string | null => m.行.find((l) => l.split(",")[0].trim() === 会員ID) ?? null;
/** 半角の空白を除いた行（正本の期待結果は「会員ID,5340,5310,-30」の形。アプリはカンマのあとに半角の空白を入れる） */
const 詰める = (s: string) => s.replace(/ /g, "");
const 件名で = (ms: 通知メール[]) => ms.filter((m) => m.件名 === B0805_件名);

// ================= ケース =================

caseTest("IT-B08-05-001", async (ctx) => {
  let v = new Map<string, number | null>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "001"); });
  await ctx.step(2, async () => { v = await 残高を出す(ctx, "001", ["001A", "001B"]); });
  await ctx.expected(async () => {
    expect.soft(v.get("001A"), `会員ID 〔会員ID-B0805-001A〕（${会員("001", "001A").会員ID}）のポイント残高が5310から履歴合計値5340へ更新される`).toBe(5340);
    expect.soft(v.get("001B"), `会員ID 〔会員ID-B0805-001B〕（${会員("001", "001B").会員ID}）のポイント残高が1562から履歴合計値1362へ更新される`).toBe(1362);
  });
});

caseTest("IT-B08-05-002", async (ctx) => {
  let r!: cronの回; let ms: 通知メール[] = []; let 頭: Record<string, string> = {};
  const b = 店舗基本情報();
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "002"); });
  await ctx.step(2, async () => {
    ms = await 回のメール(ctx, "002", r, ["002A", "002B"]);
    const m = 件名で(ms).find((y) => 会員の行(y, 会員("002", "002A").会員ID)) ?? ms[0];
    頭 = m ? ヘッダを読む(await mailSource(m.id)) : {};
    note(`メール ${m?.id ?? "（無い）"}: 宛先 ${伏せる(アドレスだけ(頭["to"] ?? ""))}・送信元 ${伏せる(アドレスだけ(頭["from"] ?? ""))}（店舗基本情報の送信元 ${伏せる(b.送信元)}）・件名「${頭["subject"] ?? ""}」`);
  });
  await ctx.expected(async () => {
    const a = 会員("002", "002A"); const c = 会員("002", "002B");
    const m = 件名で(ms).find((y) => 会員の行(y, a.会員ID));
    supplement("正本の送信元 info@hareruyamtg.com は、店舗基本情報が全員の使う1件だけの設定なので書き換えず、今の店舗基本情報（1番）の送信元に読み替えた（アドレスは一部を伏せて記録）。"
      + "本文の行は、半角の空白を除いて比べた（アプリはカンマのあとに半角の空白を入れる。読んだ行は注記に出す）");
    note(`本文の行: ${[a, c].map((x) => `${x.呼び名}「${m ? 会員の行(m, x.会員ID) ?? "無い" : "メールが無い"}」`).join("・")}`);
    expect.soft(m ? 1 : 0, "件名が「ポイント差分発生通知メール」で、〔会員ID-B0805-002A〕の行を含むメールを受信する").toBe(1);
    expect.soft(アドレスだけ(頭["to"] ?? ""), "宛先が it_common@hareruyamtg.com（追加システム設定の今の送信先に読み替え）").toBe(B0805の通知先()[0]);
    expect.soft(アドレスだけ(頭["from"] ?? ""), "送信元が info@hareruyamtg.com（店舗基本情報の送信元に読み替え）").toBe(b.送信元.toLowerCase());
    expect.soft(頭["subject"] ?? "", "件名").toBe(B0805_件名);
    expect.soft(詰める(m ? 会員の行(m, a.会員ID) ?? "" : ""), `本文に「〔会員ID-B0805-002A〕,5340,5310,-30」（${a.会員ID}）`).toBe(`${a.会員ID},5340,5310,-30`);
    expect.soft(詰める(m ? 会員の行(m, c.会員ID) ?? "" : ""), `本文に「〔会員ID-B0805-002B〕,1362,1562,200」（${c.会員ID}）`).toBe(`${c.会員ID},1362,1562,200`);
  });
});

caseTest("IT-B08-05-003", async (ctx) => {
  let v = new Map<string, number | null>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "003"); });
  await ctx.step(2, async () => { v = await 残高を出す(ctx, "003", ["003"]); });
  await ctx.expected(async () => {
    expect.soft(v.get("003"), `履歴合計値とポイント残高がともに500の会員ID 〔会員ID-B0805-003〕（${会員("003", "003").会員ID}）のポイント残高が500のまま`).toBe(500);
  });
});

caseTest("IT-B08-05-005", async (ctx) => {
  let v = new Map<string, number | null>();
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "005"); });
  await ctx.step(2, async () => { v = await 残高を出す(ctx, "005", ["005"]); });
  await ctx.expected(async () => {
    expect.soft(v.get("005"), `ポイント履歴が0件の会員ID 〔会員ID-B0805-005〕（${会員("005", "005").会員ID}）のポイント残高が100のまま`).toBe(100);
  });
});

caseTest("IT-B08-05-015", async (ctx) => {
  let r!: cronの回; let 残高: number | null = null;
  const x = () => 会員("015", "015");
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "015"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  const p = new PointPage(ctx.page);
  await ctx.step(3, async () => {
    await loginAdmin(ctx.page, SETUP_ADMIN);
    const res = await p.開く(x().会員ID, "history");
    if (res && res.status() !== 200) throw new Error(`会員ID ${x().会員ID} のポイント履歴確認画面の応答が ${res.status()}`);
    supplement("正本の管理者 b0805l_admin は作らず、E2E の管理者でログインした");
  });
  await ctx.step(4, async () => { 残高 = await p.ポイント残高(); note(`ポイント履歴確認画面のポイント残高: ${残高 ?? "読めない"}`); });
  await ctx.expected(async () => {
    expect.soft(残高, `会員ID 〔会員ID-B0805-015〕（${x().会員ID}）のポイント履歴確認画面のポイント残高が、バッチ実行前の310ではなく、ポイント履歴の増減量の全期間合計340`).toBe(340);
  });
});

caseTest("IT-B08-05-016", async (ctx) => {
  let r!: cronの回; let 数字 = "";
  const x = () => 会員("016", "016");
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "016"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  const s: { v?: Awaited<ReturnType<typeof 別のブラウザで会員としてログインする>> } = {};
  try {
    await ctx.step(3, async () => {
      s.v = await 別のブラウザで会員としてログインする(ctx.browser, { メール: x().メール, パスワード: x().パスワード });
      await new MypagePage(s.v.page).開く();
      supplement("正本のログインID b0805l-002@example.test は、実行の印を付けた値で登録してログインした（パスワードは正本の値）");
    });
    await ctx.step(4, async () => {
      数字 = await new MypagePage(s.v!.page).現在のポイント();
      await s.v!.page.screenshot({ path: test.info().outputPath("b0805-016-mypage.png") }).catch(() => undefined);
      note(`マイページのポイント（識別ID 6）: ${数字 || "読めない"}`);
    });
  } finally {
    await s.v?.context.close().catch(() => undefined);
  }
  await ctx.expected(async () => {
    expect.soft(数字.replace(/[^\d-]/g, ""), `マイページのポイント（識別ID 6）が、バッチ実行前の310ではなく、補正後の保有ポイント340（会員ID ${x().会員ID}）`).toBe("340");
  });
});

caseTest("IT-B08-05-017", async (ctx) => {
  let r!: cronの回; let 数字: string[] = [];
  const x = () => 会員("017", "017");
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "017"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  const s: { v?: Awaited<ReturnType<typeof 別のブラウザで会員としてログインする>> } = {};
  try {
    await ctx.step(3, async () => {
      s.v = await 別のブラウザで会員としてログインする(ctx.browser, { メール: x().メール, パスワード: x().パスワード });
      await s.v.page.goto(`${BASE_URL}/ja/`, { timeout: 60_000 });
      await s.v.page.waitForLoadState("load");
      supplement("正本のログインID b0805l-003@example.test は、実行の印を付けた値で登録してログインした（パスワードは正本の値）");
    });
    await ctx.step(4, async () => {
      数字 = (await new MainNavPage(s.v!.page).ポイントの数字().allInnerTexts()).map((t) => t.replace(/[,\s]|pt/gi, "")).filter(Boolean);
      await s.v!.page.screenshot({ path: test.info().outputPath("b0805-017-top.png") }).catch(() => undefined);
      note(`共通ヘッダーの保有ポイントの数字: ${数字.join("・") || "読めない"}`);
    });
  } finally {
    await s.v?.context.close().catch(() => undefined);
  }
  await ctx.expected(async () => {
    expect.soft(数字.length, "共通ヘッダーの保有ポイントの表示がある").toBeGreaterThan(0);
    expect.soft(数字.every((n) => n === "362"), `共通ヘッダーの保有ポイントが、バッチ実行前の562ではなく、補正後の保有ポイント362（会員ID ${x().会員ID}。読んだ値: ${数字.join("・")}）`).toBe(true);
  });
});

caseTest("IT-B08-05-020", async (ctx) => {
  let r!: cronの回; let v = new Map<string, number | null>(); let ms: 通知メール[] = [];
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "020"); });
  await ctx.step(2, async () => { v = await 残高を出す(ctx, "020", ["020A", "020B"]); });
  await ctx.step(3, async () => { ms = await 回のメール(ctx, "020", r, ["020A", "020B"]); });
  await ctx.expected(async () => {
    const a = 会員("020", "020A"); const b = 会員("020", "020B");
    const m = 件名で(ms).find((y) => 会員の行(y, a.会員ID));
    note(`本文の行: 020A「${m ? 会員の行(m, a.会員ID) ?? "無い" : "メールが無い"}」・020B「${件名で(ms).map((y) => 会員の行(y, b.会員ID)).find(Boolean) ?? "無い"}」`);
    supplement("正本の「〔会員ID-B0805-020A〕の行だけが含まれて」は、このケースの2人のうち020A の行だけがあることに読み替えた（ほかの方の会員の行も並ぶ）。本文の行は半角の空白を除いて比べた");
    expect.soft(v.get("020A"), `会員ID 〔会員ID-B0805-020A〕（${a.会員ID}）のポイント残高が700から履歴合計値600へ更新される`).toBe(600);
    expect.soft(v.get("020B"), `会員ID 〔会員ID-B0805-020B〕（${b.会員ID}）のポイント残高が400のまま`).toBe(400);
    expect.soft(詰める(m ? 会員の行(m, a.会員ID) ?? "" : ""), `受信メールの本文に「〔会員ID-B0805-020A〕,600,700,100」の行がある`).toBe(`${a.会員ID},600,700,100`);
    expect.soft(件名で(ms).some((y) => 会員の行(y, b.会員ID) !== null), "受信メールの本文に〔会員ID-B0805-020B〕の行を含まない").toBe(false);
  });
});

caseTest("IT-B08-05-021", async (ctx) => {
  let r!: cronの回; let v = new Map<string, number | null>(); let ms: 通知メール[] = [];
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "021"); });
  await ctx.step(2, async () => { v = await 残高を出す(ctx, "021", ["021A"]); });
  await ctx.step(3, async () => { ms = await 回のメール(ctx, "021", r, ["021A"]); });
  await ctx.expected(async () => {
    const a = 会員("021", "021A");
    const m = 件名で(ms).find((y) => 会員の行(y, a.会員ID));
    note(`本文の行: 「${m ? 会員の行(m, a.会員ID) : "無い"}」`);
    supplement("本文の行は半角の空白を除いて比べた（アプリはカンマのあとに半角の空白を入れる）");
    expect.soft(v.get("021A"), `会員ID 〔会員ID-B0805-021A〕（${a.会員ID}）のポイント残高が100から履歴合計値0へ更新される`).toBe(0);
    expect.soft(詰める(m ? 会員の行(m, a.会員ID) ?? "" : ""), `受信メールの本文に「〔会員ID-B0805-021A〕,0,100,100」の行がある`).toBe(`${a.会員ID},0,100,100`);
  });
});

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
function アドレスだけ(v: string): string { return (v.match(/<([^>]+)>/)?.[1] ?? v).trim().toLowerCase(); }
function 伏せる(a: string): string { const m = a.match(/^(.)[^@]*(@.*)$/); return m ? `${m[1]}***${m[2]}` : (a ? "***" : ""); }
