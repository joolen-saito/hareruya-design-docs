/**
 * B06-02 買取集計バッチ。正本: cases/B06-02_test_cases.tsv
 * 実装したのは 001・003・004・006・007・008・011・012・020・021・022・023・026・027・030・031・035。
 * 実装しないもの（cron の回を待つ形では作れない）:
 *  - 002（2つの対象日を指定して1回ずつ）・028（同じ日を2回集計）: cron は引数なしで1日1回だけ流れ、日付は選べない。
 *    → 依頼者 2026-12-10「良い」で、バッチサーバーで手で流す形にした（spec/b06/b06-02-hand.spec.ts・seeds/b06-02-hand.ts）。
 *  - 009（集計中の例外）・010（対象0件）: 共有の開発環境では例外を起こせない／その日の買取を0件にできない（ほかの方の買取がある）。
 *  - 013・014（通知先を未設定・複数に書き換える）: 共有の設定（買取集計通知先）を書き換えることになる。
 *  - 015・016（旧ディスパッチャ・実行コンソールからの起動と引数の誤り）: cron の回では起動のしかたも引数も変えられない。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b06-02-cron.ts）:
 * - 準備の回: シードが対象日（今日）の買取を作って記録に残し、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 翌日 3:00 の cron（対象日を集計する回）のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（読むだけ）で確かめる。
 * - 1件ずつ流す（ケースごとに部門が違い、共有可のシードがワーカーの中で使い回されるため。seeds/b06-02-cron.ts）。
 * - ほかの方のデータが結果に混ざるときは「未判定: …」で止める（合否を付けない）。
 */
import { test } from "@playwright/test";
import fs from "node:fs";
import { MAIL_URL } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める, 日本時間の日, 日本時間の文, 日をずらす } from "../../lib/cron_wait";
import { decodeCsvBytes, parseCsv } from "../../lib/csv";
import { CSVの内容を画面の枠に出す, CSVの枠のセル } from "../../lib/evidence_other";
import { mailText } from "../../lib/mail";
import { loginAdmin } from "../../lib/session";
import { ほかの買取, 間に更新された買取, 集計IDの行, 集計の行, 端数調整部門ID, 買取集計通知先, 部門未設定の商品がある買取, 部門未設定商品通知の件名 } from "../../db/b06_02_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { SummaryPage } from "../../pages/admin/m06_09_summary";
import { 試験店舗の名前を読む } from "../../pages/admin/test_store";
import { B0602_COMMAND, B0602_L_ADM, B0602_名の先頭, B0602の準備, 部門 } from "../../seeds/b06-02-cron";
import "../../seeds/b06-02-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const エラー通知の件名 = "店頭買取集計エラー通知メール";

/** ほかの方のデータが結果に混ざるので、合否を付けずに止める */
function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（共有の開発環境で、ほかの方のデータが結果に混ざる。合否を付けない）`);
}

const 記録 = (no: string) => B0602の準備(no).記録;
const 斜線 = (日: string) => 日.replace(/-/g, "/");

/** 手順1: 対象日を集計した cron の回（対象日の翌日 3:00 の回）を確かめる。準備の回・まだ流れていないときは止める */
async function 集計したcronの回(ctx: CaseCtx, no: string): Promise<cronの回> {
  const s = B0602の準備(no);
  supplement(`正本の「バッチB06-02『買取集計バッチ』を対象日「2026-09-xx」で手動実行する」は、準備の日（対象日 ${s.記録.日}）の翌日 3:00 にバッチサーバーの cron が引数なし（前日を集計）で流す回を待つことに読み替えた`
    + "（依頼者 2026-12-03）。実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B06-02-${no} の買取を作って記録 ${s.ファイル} に残した（対象日 ${s.記録.日}・${s.記録.作成完了}）`, `${日をずらす(s.記録.日, 1)} 3:00 の cron（買取集計バッチ）`);
  const 翌日 = 日をずらす(s.記録.日, 1);
  const 回 = cronの実行(B0602_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron の買取集計バッチの実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。対象日 ${s.記録.日} を集計するのは ${翌日} 3:00 の回`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "集計した日（開始の前日）"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", 日をずらす(日本時間の日(r.開始ms), -1)]) },
  ]);
  const r = 回.find((x) => 日本時間の日(x.開始ms) === 翌日);
  if (!r) {
    const 過ぎた = Date.now() > Date.parse(`${翌日}T04:00:00+09:00`);
    throw new Error(`対象日 ${s.記録.日} を集計する ${翌日} 3:00 の cron の回が${過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す"}（未判定・バッチ未実行）`);
  }
  if (r.終了ms === null) throw new Error(`${翌日} の cron の回（${r.開始}〜）が流れている途中。終わってから流し直す（未判定・バッチ未実行）`);
  const 今の端数 = 端数調整部門ID();
  if (今の端数 !== s.記録.部門.端数.部門ID) 未判定(`追加システム設定の端数調整部門が、準備のとき（${s.記録.部門.端数.部門ID}）から ${今の端数} に変わっている`);
  note(`手順1の実行: cron の回 ${r.開始}〜${r.終了}（対象日 ${s.記録.日} を集計した回）`);
  return r;
}

/** 店舗・日の買取集計のうち、渡した部門の行を DB で読んで画面に出す */
async function 集計を読む(ctx: CaseCtx, 題: string, 日: string, 店舗ID: string, 部門: 部門[]): Promise<集計の行[]> {
  const all = 集計の行(日, 店舗ID);
  const ours = all.filter((r) => 部門.some((p) => p.部門ID === r.部門ID));
  const 名 = (id: string) => 部門.find((p) => p.部門ID === id);
  await 読み取った内容を出す(ctx.page, `DB の買取集計データ（${題}）`, `${日}・店舗ID ${店舗ID} の買取集計のうち、このケースの部門と端数調整部門の行（読むだけ）。ほかの部門の行 ${all.length - ours.length} 行（ほかの方・ほかのケース）は出さない`, [
    { 見出し: ["集計ID", "集計日", "店舗ID", "部門ID", "部門コード", "部門", "買取金額", "売価金額"], 行: ours.map((r) => [r.集計ID, r.日, r.店舗ID, r.部門ID, 名(r.部門ID)?.コード ?? "", 名(r.部門ID)?.名前 ?? "", r.買取金額, r.販売金額]) },
  ]);
  supplement(`正本の「その日の既存の買取と集計データを0件にする」は行っていない（共有のデータは消さない）。確かめは、このケースの部門（${部門.map((p) => p.名前).join("・")}）の行だけで行った`);
  note(`${題}: ${日}・店舗ID ${店舗ID} の、このケースの部門の行 ${ours.length} 行（${ours.map((r) => `${名(r.部門ID)?.名前}=${r.買取金額}/${r.販売金額}`).join("・") || "なし"}）`);
  return ours;
}

const 金額 = (rows: 集計の行[], p: 部門 | undefined) => rows.filter((r) => r.部門ID === p?.部門ID).map((r) => ({ 買取金額: r.買取金額, 売価金額: r.販売金額 }));

/** 同じ店舗・同じ日に、ケースの買取のほかに端数が正の買取があれば未判定（端数調整部門の行に合算される） */
function 端数の確かめ(no: string, 日: string, 店舗ID: string): void {
  const ほか = ほかの買取(日, 店舗ID, 記録(no).買取.map((x) => x.受注ID), []).filter((x) => x.端数 > 0);
  if (ほか.length) 未判定(`${日}・店舗ID ${店舗ID} に、端数が正のほかの買取（${ほか.map((x) => `受注ID ${x.受注ID}・端数 ${x.端数}`).join("／")}）があり、端数調整部門の行に合算される`);
  note(`${日}・店舗ID ${店舗ID} に、このケースのほかに端数が正の買取は無い（DB を読んで確かめた）`);
}

/** 準備のあと、cron の前に、その日のほかの買取が更新されていれば未判定（ステータスの変更で、その日の集計が作り直される） */
function 作り直しの確かめ(日: string, fromMs: number, toMs: number, 何: string): void {
  const ids = 間に更新された買取(日, fromMs, toMs, B0602_名の先頭);
  if (ids.length) 未判定(`${日} を買取成立日に持つほかの買取（受注ID ${ids.join("・")}）が ${日本時間の文(fromMs)}〜${日本時間の文(toMs)} に更新された。その日の集計が作り直され、${何}が cron の前に変わったかもしれない`);
  note(`${日} を買取成立日に持つほかの買取は、${日本時間の文(fromMs)}〜${日本時間の文(toMs)} に更新されていない（${何}は cron の回まで残っていた）`);
}

type 届いたメール = { id: number; 件名: string; 届いた: string; 本文: string };

/** cron の回の開始の5秒前から終了の60秒後までに、買取集計通知先あてに届いたメール（件名を渡すとその件名だけ）。宛先のアドレスは画面に出さない */
async function 回のメール(ctx: CaseCtx, r: cronの回, 件名: string[] | null): Promise<届いたメール[]> {
  const 通知先 = 買取集計通知先().map((a) => a.toLowerCase());
  if (!MAIL_URL) throw new Error("メールの受け口（E2E_MAIL_URL）が無い");
  if (通知先.length === 0) throw new Error("追加システム設定の買取集計通知先が空");
  const res = await fetch(`${MAIL_URL}/messages`);
  if (!res.ok) throw new Error(`メールの受け口の一覧の応答が ${res.status}`);
  const list = (await res.json()) as { id: number; recipients: string[]; subject: string; created_at: string }[];
  const from = r.開始ms - 5_000;
  const to = (r.終了ms ?? r.開始ms) + 60_000;
  const out: 届いたメール[] = [];
  for (const m of list.sort((a, b) => a.id - b.id)) {
    const t = Date.parse(m.created_at);
    if (!(t >= from && t <= to)) continue;
    if (件名 && !件名.includes(m.subject)) continue;
    if (!m.recipients.some((x) => 通知先.includes(x.replace(/[<>]/g, "").trim().toLowerCase()))) continue;
    out.push({ id: m.id, 件名: m.subject, 届いた: 日本時間の文(t), 本文: await mailText(m.id) });
  }
  await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）", `cron の回 ${r.開始}〜${r.終了} の前後（開始の5秒前〜終了の60秒後）に、買取集計通知先（${通知先.length} 件。アドレスは出さない）あてに届いた${件名 ? `件名「${件名.join("」「")}」の` : ""}メール（読むだけ）`, [
    { 見出し: ["番号", "件名", "届いた時刻"], 行: out.map((m) => [m.id, m.件名, m.届いた]) },
  ], out.map((m) => `■ ${m.件名}（${m.届いた}）\n${m.本文}`).join("\n\n"));
  supplement("正本の宛先（b0602-admin@example.test など）は、追加システム設定の今の買取集計通知先に読み替えた（共有の設定は書き換えない）。受け口は全員の共有なので消さず、cron の回の前後に届いたメールだけを見た");
  return out;
}
const 行 = (本文: string) => 本文.split(/\r?\n/).map((l) => l.replace(/\s+$/, ""));

/** 部門未設定商品通知の本文に、商品名・商品コードの行があるか */
function 通知の行(mails: 届いたメール[], 名前: string, コード: string): string {
  const want = `${名前}, ${コード}`.replace(/\s+$/, "");
  return mails.some((m) => 行(m.本文).includes(want)) ? "あり" : "なし";
}

// ---------------------------------------------------------------- 集計の値（DB）のケース

caseTest("IT-B06-02-001", async (ctx) => {
  let rows: 集計の行[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "001"); });
  await ctx.step(2, async () => { const r = 記録("001"); rows = await 集計を読む(ctx, "東京店・カード部門", r.日, r.部門.店舗ID, [r.部門.カード!]); });
  await ctx.expected(async () => {
    expect.soft(金額(rows, 記録("001").部門.カード), "対象日・東京店・カード部門の集計データが1件で、買取金額350・売価金額840").toEqual([{ 買取金額: 350, 売価金額: 840 }]);
  });
});

caseTest("IT-B06-02-003", async (ctx) => {
  let rows: 集計の行[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "003"); });
  await ctx.step(2, async () => { const r = 記録("003"); rows = await 集計を読む(ctx, "東京店・カード部門", r.日, r.部門.店舗ID, [r.部門.カード!]); });
  await ctx.expected(async () => {
    expect.soft(金額(rows, 記録("003").部門.カード), "買取成立・入庫済み・未登録在庫あり・入庫待ちの4件が集計され、買取金額1000・売価金額1040").toEqual([{ 買取金額: 1000, 売価金額: 1040 }]);
  });
});

caseTest("IT-B06-02-004", async (ctx) => {
  let rows: 集計の行[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "004"); });
  await ctx.step(2, async () => { const r = 記録("004"); rows = await 集計を読む(ctx, "東京店・カード部門", r.日, r.部門.店舗ID, [r.部門.カード!]); });
  await ctx.expected(async () => {
    expect.soft(金額(rows, 記録("004").部門.カード).map((x) => x.買取金額), "買取成立日が対象日 00:00:00 と 23:59:59 の買取だけが集計され、買取金額300（前日 23:59:59・翌日 00:00:00 は入らない）").toEqual([300]);
  });
});

caseTest("IT-B06-02-006", async (ctx) => {
  let rows: 集計の行[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "006"); });
  await ctx.step(2, async () => {
    const r = 記録("006");
    端数の確かめ("006", r.日, r.部門.店舗ID);
    rows = await 集計を読む(ctx, "東京店・端数調整部門", r.日, r.部門.店舗ID, [r.部門.端数]);
  });
  await ctx.expected(async () => {
    expect.soft(金額(rows, 記録("006").部門.端数), "端数5（買取合計金額100−明細の買取金額95）が端数調整部門の買取金額に計上され、売価金額0").toEqual([{ 買取金額: 5, 売価金額: 0 }]);
  });
});

caseTest("IT-B06-02-007", async (ctx) => {
  let rows: 集計の行[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "007"); });
  await ctx.step(2, async () => {
    const r = 記録("007");
    端数の確かめ("007", r.日, r.部門.店舗ID);
    rows = await 集計を読む(ctx, "東京店・端数調整部門", r.日, r.部門.店舗ID, [r.部門.端数]);
  });
  await ctx.expected(async () => {
    expect.soft(金額(rows, 記録("007").部門.端数), "端数が0・-10の買取による端数調整部門の集計データが登録されない").toEqual([]);
  });
});

caseTest("IT-B06-02-008", async (ctx) => {
  let 当日: 集計の行[] = [];
  let 前日: 集計の行[] = [];
  let 消えた: { 呼び名: string; 残り: number }[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "008"); });
  await ctx.step(2, async () => {
    const r = 記録("008");
    const 回 = cronの実行(B0602_COMMAND, r.作成完了ms);
    const 翌日の回 = 回.find((x) => 日本時間の日(x.開始ms) === 日をずらす(r.日, 1))!;
    作り直しの確かめ(r.日, r.作成完了ms, 翌日の回.開始ms, "対象日の既存の集計（買取999・888）");
    const 前日の回 = 回.filter((x) => 日本時間の日(x.開始ms) === r.日);
    if (前日の回.length) 未判定(`準備のあとに、前日 ${日をずらす(r.日, -1)} を集計する cron の回（${前日の回.map((x) => x.開始).join("・")}）が流れ、前日の既存の集計が作り直された`);
    作り直しの確かめ(日をずらす(r.日, -1), r.作成完了ms, Date.now(), "前日の既存の集計（買取777）");
    当日 = await 集計を読む(ctx, "対象日・東京店", r.日, r.部門.店舗ID, [r.部門.カード!, r.部門.サプライ!]);
    前日 = await 集計を読む(ctx, "前日・大阪店", 日をずらす(r.日, -1), r.部門.相手の店舗ID, [r.部門.カード!]);
    消えた = r.既存集計.filter((c) => c.日 === r.日).map((c) => ({ 呼び名: c.呼び名, 残り: 集計IDの行(c.集計ID).length }));
    note(`準備で足した既存の集計: ${r.既存集計.map((c) => `${c.呼び名}（集計ID ${c.集計ID.join("・")}・${c.買取}/${c.販売}）`).join("／")}`);
  });
  await ctx.expected(async () => {
    const r = 記録("008");
    expect.soft(消えた, "対象日の既存2件（カード999・サプライ888）が削除される").toEqual(消えた.map((x) => ({ ...x, 残り: 0 })));
    expect.soft(金額(当日, r.部門.カード), "対象日・東京店・カード部門が、買取金額100・売価金額200の1件に置き換わる").toEqual([{ 買取金額: 100, 売価金額: 200 }]);
    expect.soft(金額(当日, r.部門.サプライ), "対象日・東京店・サプライ部門の行が残らない").toEqual([]);
    const 前日の既存 = r.既存集計.find((c) => c.日 !== r.日)!;
    expect.soft(前日.map((x) => ({ 集計ID: x.集計ID, 買取金額: x.買取金額, 売価金額: x.販売金額 })), "前日・大阪店の既存データ（買取777・売価777）が変更されない")
      .toEqual(前日の既存.集計ID.map((id) => ({ 集計ID: id, 買取金額: 777, 売価金額: 777 })));
  });
});

caseTest("IT-B06-02-012", async (ctx) => {
  let rows: 集計の行[] = [];
  let mails: 届いたメール[] = [];
  let 回: cronの回 | null = null;
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "012"); });
  await ctx.step(2, async () => {
    const r = 記録("012");
    mails = await 回のメール(ctx, 回!, [部門未設定商品通知の件名()]);
    rows = await 集計を読む(ctx, "東京店・カード部門", r.日, r.部門.店舗ID, [r.部門.カード!]);
  });
  await ctx.expected(async () => {
    const r = 記録("012");
    expect.soft(mails.length > 0 ? "届いた" : "届いていない", "部門未設定商品の通知（通知条件を満たしている）").toBe("届いた");
    expect.soft(金額(rows, r.部門.カード), "通知条件を満たしていても集計が続き、東京店・カード部門の買取金額100・売価金額150の集計データが登録される").toEqual([{ 買取金額: 100, 売価金額: 150 }]);
  });
});

caseTest("IT-B06-02-023", async (ctx) => {
  let rows: 集計の行[] = [];
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "023"); });
  await ctx.step(2, async () => { const r = 記録("023"); rows = await 集計を読む(ctx, "東京店・カード部門", r.日, r.部門.店舗ID, [r.部門.カード!]); });
  await ctx.expected(async () => {
    expect.soft(金額(rows, 記録("023").部門.カード), "集計データが1件で買取金額100・売価金額110（経理払い出し待ち・管理者取消の買取は入らない）").toEqual([{ 買取金額: 100, 売価金額: 110 }]);
  });
});

caseTest("IT-B06-02-030", async (ctx) => {
  let rows: 集計の行[] = [];
  let 残り = -1;
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "030"); });
  await ctx.step(2, async () => {
    const r = 記録("030");
    const 回 = cronの実行(B0602_COMMAND, r.作成完了ms).find((x) => 日本時間の日(x.開始ms) === 日をずらす(r.日, 1))!;
    端数の確かめ("030", r.日, r.部門.店舗ID);
    作り直しの確かめ(r.日, r.作成完了ms, 回.開始ms, "既存の集計（買取999）");
    rows = await 集計を読む(ctx, "対象日・東京店", r.日, r.部門.店舗ID, [r.部門.カード!, r.部門.端数]);
    残り = 集計IDの行(r.既存集計.flatMap((c) => c.集計ID)).length;
    note(`準備で足した既存の集計: ${r.既存集計.map((c) => `集計ID ${c.集計ID.join("・")}（${c.買取}/${c.販売}）`).join("／")}`);
  });
  await ctx.expected(async () => {
    const r = 記録("030");
    expect.soft(rows.length, "対象日の東京店の集計データ（このケースの部門と端数調整部門）が2件だけ").toBe(2);
    expect.soft(金額(rows, r.部門.カード), "カード部門の買取金額95・売価金額150の行").toEqual([{ 買取金額: 95, 売価金額: 150 }]);
    expect.soft(金額(rows, r.部門.端数), "端数調整部門の買取金額5・売価金額0の行").toEqual([{ 買取金額: 5, 売価金額: 0 }]);
    expect.soft(残り, "既存の集計（買取金額999・売価金額999）の行が残らない").toBe(0);
  });
});

caseTest("IT-B06-02-031", async (ctx) => {
  let rows: 集計の行[] = [];
  let 残り = -1;
  await ctx.step(1, async () => { await 集計したcronの回(ctx, "031"); });
  await ctx.step(2, async () => {
    const r = 記録("031");
    const 回 = cronの実行(B0602_COMMAND, r.作成完了ms).find((x) => 日本時間の日(x.開始ms) === 日をずらす(r.日, 1))!;
    端数の確かめ("031", r.日, r.部門.店舗ID);
    作り直しの確かめ(r.日, r.作成完了ms, 回.開始ms, "既存の集計（買取999）");
    rows = await 集計を読む(ctx, "対象日・東京店", r.日, r.部門.店舗ID, [r.部門.カード!, r.部門.端数]);
    残り = 集計IDの行(r.既存集計.flatMap((c) => c.集計ID)).length;
    note(`準備で足した既存の集計: ${r.既存集計.map((c) => `集計ID ${c.集計ID.join("・")}（${c.買取}/${c.販売}）`).join("／")}`);
  });
  await ctx.expected(async () => {
    const r = 記録("031");
    expect.soft(金額(rows, r.部門.カード), "カード部門の買取金額210・売価金額310の1件だけ").toEqual([{ 買取金額: 210, 売価金額: 310 }]);
    expect.soft(金額(rows, r.部門.端数), "端数調整部門の行が無い").toEqual([]);
    expect.soft(残り, "既存の集計（買取金額999・売価金額999）の行が残らない").toBe(0);
  });
});

// ---------------------------------------------------------------- メールのケース

caseTest("IT-B06-02-011", async (ctx) => {
  let mails: 届いたメール[] = [];
  let 回: cronの回 | null = null;
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "011"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回!, [部門未設定商品通知の件名()]); });
  await ctx.expected(async () => {
    const r = 記録("011");
    expect.soft(mails.length > 0 ? "届いた" : "届いていない", "部門未設定商品の通知メール").toBe("届いた");
    for (const p of r.商品) {
      expect.soft(通知の行(mails, p.商品名, p.商品コード), `一覧に「${p.商品名}, ${p.商品コード}」（部門未設定商品${p.呼び名}の商品名と商品コード）が1件1行で載る`).toBe("あり");
    }
    const E = r.個別入力商品の名前[0];
    expect.soft(通知の行(mails, E, ""), `一覧に「${E}, 」（部門未設定個別商品E。商品名だけで商品コードが空欄）が1行で載る`).toBe("あり");
  });
});

caseTest("IT-B06-02-026", async (ctx) => {
  let mails: 届いたメール[] = [];
  let 回: cronの回 | null = null;
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "026"); });
  await ctx.step(2, async () => { mails = await 回のメール(ctx, 回!, [部門未設定商品通知の件名()]); });
  await ctx.expected(async () => {
    const F = 記録("026").商品[0];
    expect.soft(通知の行(mails, F.商品名, F.商品コード), `管理者取消の買取にある部門未設定商品F が「${F.商品名}, ${F.商品コード}」の1行で載る`).toBe("あり");
  });
});

caseTest("IT-B06-02-035", async (ctx) => {
  let mails: 届いたメール[] = [];
  let 回: cronの回 | null = null;
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "035"); });
  await ctx.step(2, async () => {
    const r = 記録("035");
    const ほか = 部門未設定の商品がある買取(`${r.日} 00:00:00`, `${日をずらす(r.日, 1)} 09:00:00`, B0602_名の先頭);
    if (ほか.length) 未判定(`対象日 ${r.日} の前後に、部門未設定の商品を持つほかの買取（受注ID ${ほか.join("・")}）があり、部門未設定商品通知が送られる（正本の「部門未設定の商品はこの日の買取に1件も無い」が成り立たない）`);
    note(`対象日 ${r.日} に、部門未設定の商品を持つ買取は無い（DB を読んで確かめた。アプリの通知の時間の幅のずれも見込んで翌日 9:00 まで見た）`);
    mails = await 回のメール(ctx, 回!, null);
  });
  await ctx.expected(async () => {
    expect.soft(mails.filter((m) => m.件名 === エラー通知の件名).length, "集計エラーの内容を含む通知（店頭買取集計エラー通知メール）が届かない").toBe(0);
    expect.soft(mails.map((m) => m.件名), "通知先あての受信メールが0通").toEqual([]);
  });
});

// ---------------------------------------------------------------- 画面のケース（買取集計データ）

/** 手順2: 実行履歴の代わりに、cron の回が終わり（CMDEND）、集計エラー通知メールが届いていないことを確かめる */
async function 成功で完了したか(ctx: CaseCtx, r: cronの回): Promise<void> {
  supplement("正本の「バッチの実行履歴で、手順1の実行が成功で完了するまで待つ」は、cron の記録に終わり（CMDEND）があることと、その回の前後に店頭買取集計エラー通知メール（失敗のときに送られる）が届いていないことで確かめた（実行履歴の画面は無く、cron の記録には終了コードが残らない）");
  const errors = 買取集計通知先().length ? await 回のメール(ctx, r, [エラー通知の件名]) : [];
  if (errors.length) throw new Error(`手順1の実行は失敗した（店頭買取集計エラー通知メールが ${errors.length} 通届いた）`);
  note(`手順1の実行は ${r.終了} に終わり、店頭買取集計エラー通知メールは届いていない`);
}

/** 手順3〜4: 買取集計データ画面を開き、集計日と買取店舗を入れて（部門は選ばない）検索する */
async function 画面を開く(ctx: CaseCtx): Promise<{ s: SummaryPage; 店名: string }> {
  await loginAdmin(ctx.page, B0602_L_ADM);
  const 店名 = (await 試験店舗の名前を読む(ctx.page)).試験支店;
  const s = new SummaryPage(ctx.page);
  await s.open();
  return { s, 店名 };
}
async function 検索する(s: SummaryPage, 日: string, 店名: string): Promise<void> {
  await s.集計日を入れる(日, 日);
  await s.買取店舗を選ぶ(店名);
  await s.検索する();
  supplement(`集計日は対象日 ${斜線(日)}（準備の日）、買取店舗はリンク試験東京店の読み替えの「${店名}」を選んだ。部門は選ばない`);
}

type 画面の行 = { 部門コード: string; 部門: string; 買取金額: number; 販売金額: number };
const コード順 = <T extends { 部門コード: string }>(xs: T[]) => [...xs].sort((a, b) => a.部門コード.localeCompare(b.部門コード));
const 画面の期待 = (p: 部門, 買取金額: number, 販売金額: number): 画面の行 => ({ 部門コード: p.コード, 部門: p.名前, 買取金額, 販売金額 });

async function 画面の結果(ctx: CaseCtx, s: SummaryPage, 部門: 部門[]): Promise<{ 集計: 画面の行[]; 日別: (画面の行 & { 集計日: string })[] }> {
  const codes = 部門.map((p) => p.コード);
  const 集計 = (await s.期間全体の行()).filter((r) => codes.includes(r.部門コード));
  const 日別 = (await s.日別の行()).filter((r) => codes.includes(r.部門コード));
  await ctx.capture("買取集計データ(検索結果)の「集計」と「日別」");
  note(`「集計」と「日別」の行のうち、このケースの部門（${部門.map((p) => `${p.コード} ${p.名前}`).join("・")}）の行だけを見た（ほかの方・ほかのケースの部門の行も同じ店舗に出る）: `
    + `集計=${集計.map((r) => `${r.部門コード}:${r.買取金額}/${r.販売金額}`).join("・") || "なし"}／日別=${日別.map((r) => `${r.集計日} ${r.部門コード}:${r.買取金額}/${r.販売金額}`).join("・") || "なし"}`);
  return { 集計, 日別 };
}

caseTest("IT-B06-02-020", async (ctx) => {
  let 回: cronの回 | null = null;
  let s: SummaryPage | null = null;
  let 店名 = "";
  let 結果: Awaited<ReturnType<typeof 画面の結果>> = { 集計: [], 日別: [] };
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "020"); });
  await ctx.step(2, async () => { await 成功で完了したか(ctx, 回!); });
  await ctx.step(3, async () => { ({ s, 店名 } = await 画面を開く(ctx)); });
  await ctx.step(4, async () => { await 検索する(s!, 記録("020").日, 店名); });
  await ctx.step(5, async () => { const p = 記録("020").部門; 結果 = await 画面の結果(ctx, s!, [p.LD01!, p.LD02!]); });
  await ctx.expected(async () => {
    const r = 記録("020");
    const 期待 = [画面の期待(r.部門.LD01!, 700, 1500), 画面の期待(r.部門.LD02!, 200, 480)];
    expect.soft(コード順(結果.集計), "「集計」に LD01（カード部門）700・1500 と LD02（サプライ部門）200・480").toEqual(コード順(期待));
    expect.soft(コード順(結果.日別), `「日別」に ${斜線(r.日)} の同じ2部門が同じ金額`).toEqual(コード順(期待.map((x) => ({ 集計日: 斜線(r.日), ...x }))));
  });
});

caseTest("IT-B06-02-021", async (ctx) => {
  let 回: cronの回 | null = null;
  let s: SummaryPage | null = null;
  let 店名 = "";
  let 結果: Awaited<ReturnType<typeof 画面の結果>> = { 集計: [], 日別: [] };
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "021"); });
  await ctx.step(2, async () => {
    await 成功で完了したか(ctx, 回!);
    const r = 記録("021");
    端数の確かめ("021", r.日, r.部門.店舗ID);
  });
  await ctx.step(3, async () => { ({ s, 店名 } = await 画面を開く(ctx)); });
  await ctx.step(4, async () => { await 検索する(s!, 記録("021").日, 店名); });
  await ctx.step(5, async () => { const p = 記録("021").部門; 結果 = await 画面の結果(ctx, s!, [p.LD01!, p.LD02!, p.端数]); });
  await ctx.expected(async () => {
    const r = 記録("021");
    const 期待 = [画面の期待(r.部門.端数, 300, 0), 画面の期待(r.部門.LD01!, 700, 1750)];
    expect.soft(コード順(結果.集計), "「集計」に端数調整部門（LD03 の読み替え）300・0 と LD01（カード部門）700・1750").toEqual(コード順(期待));
    expect.soft(コード順(結果.日別), "「日別」にも同じ2部門が同じ金額").toEqual(コード順(期待.map((x) => ({ 集計日: 斜線(r.日), ...x }))));
  });
});

caseTest("IT-B06-02-022", async (ctx) => {
  let 回: cronの回 | null = null;
  let s: SummaryPage | null = null;
  let 店名 = "";
  let csv: string[][] = [];
  let ファイル = "";
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "022"); });
  await ctx.step(2, async () => { await 成功で完了したか(ctx, 回!); });
  await ctx.step(3, async () => { ({ s, 店名 } = await 画面を開く(ctx)); });
  await ctx.step(4, async () => { await 検索する(s!, 記録("022").日, 店名); });
  await ctx.step(5, async () => {
    const dl = ctx.page.waitForEvent("download", { timeout: 60_000 });
    await s!.CSVダウンロードのボタン().click({ timeout: 30_000 });
    const d = await dl;
    ファイル = d.suggestedFilename();
    csv = parseCsv(decodeCsvBytes(fs.readFileSync(await d.path())));
  });
  await ctx.step(6, async () => {
    await CSVの内容を画面の枠に出す(ctx.page, [{ 題: `ファイル名：${ファイル}`, 行: csv }], Math.max(40, csv.length));
    note(`CSV のデータ行 ${Math.max(0, csv.length - 1)} 行のうち、このケースの部門（LD01・LD02 の読み替え）の行を見た（ほかの方・ほかのケースの部門の行も同じ店舗に出る）`);
  });
  await ctx.expected(async () => {
    const r = 記録("022");
    const data = csv.slice(1);
    for (const e of [[斜線(r.日), r.部門.LD01!.コード, r.部門.LD01!.名前, "600", "1500"], [斜線(r.日), r.部門.LD02!.コード, r.部門.LD02!.名前, "600", "1600"]]) {
      const i = data.findIndex((x) => x[1] === e[1]);
      expect.soft(i >= 0 ? "あり" : "なし", `CSV の2行目以降に部門コード ${e[1]}（${e[2]}）の行がある`).toBe("あり");
      if (i < 0) continue;
      for (const [k, h] of ["集計日", "部門コード", "部門", "買取金額", "販売金額"].entries()) {
        await expect.soft(CSVの枠のセル(ctx.page, 0, i, h), `部門コード ${e[1]} の行の「${h}」（金額に桁区切り・通貨記号が付かない）`).toHaveText(e[k]);
      }
    }
  });
});

caseTest("IT-B06-02-027", async (ctx) => {
  let 回: cronの回 | null = null;
  let s: SummaryPage | null = null;
  let 店名 = "";
  let 結果: Awaited<ReturnType<typeof 画面の結果>> = { 集計: [], 日別: [] };
  await ctx.step(1, async () => { 回 = await 集計したcronの回(ctx, "027"); });
  await ctx.step(2, async () => { await 成功で完了したか(ctx, 回!); });
  await ctx.step(3, async () => { ({ s, 店名 } = await 画面を開く(ctx)); });
  await ctx.step(4, async () => { await 検索する(s!, 記録("027").日, 店名); });
  await ctx.step(5, async () => { const p = 記録("027").部門; 結果 = await 画面の結果(ctx, s!, [p.LD01!, p.LD02!]); });
  await ctx.expected(async () => {
    const r = 記録("027");
    const 期待 = [画面の期待(r.部門.LD01!, 700, 1500)];
    expect.soft(結果.集計, "「集計」は LD01（カード部門）700・1500 の1行だけで、LD02（サプライ部門）の行が無い").toEqual(期待);
    expect.soft(結果.日別, `「日別」は ${斜線(r.日)} の LD01 の同じ金額の1行だけで、LD02 の行が無い`).toEqual(期待.map((x) => ({ 集計日: 斜線(r.日), ...x })));
  });
});
