/**
 * B05-07 ポイント利用未反映チェックバッチを、バッチサーバーで手で流すケース。正本: cases/B05-07_test_cases.tsv の 005・006。
 * 依頼者 2026-12-11「すべておすすめで」（手で流すバッチを広げる。B13-01・B06-02 と同じ守り）。ほかのケースは spec/b05/b05-07-cron.spec.ts（cron の回を待つ形）。
 *
 * - 手順1で、cron の回（毎時10分）の前後（毎時5〜15分）でないこと・同じコマンドが動いていないことを確かめ、E2E の受注の支払日時を「その時点の30分前」にし、
 *   追加システム設定の「ポイント利用が反映されない決済の送信先メールアドレス」の1行の値だけを DB で書き換えて（005 は印つきの2件のカンマ区切り・006 は空）、
 *   「bin/console eccube:check-not-reflected-point-usage」を引数なしで1回流し、流し終えたらすぐ元の値へ戻す（db/option_rewrite.ts。戻せなければ STOP）。
 * - バッチは DB を読むだけ（ほかの方の受注も読む）。ほかの方の受注も同じ回の通知に載ることがある（005 は宛先が E2E のアドレスなので、その回の通知は E2E のアドレスに届く）。
 * - 手順2で、流した回の開始の5秒前〜終了の60秒後に届いた件名「ポイント利用が反映されない決済を通知するメール」のメールを読む。
 * - ケースの終わりに、E2E の受注の支払日時を3時間前へ戻す（次の毎時10分の cron の回の通知に載らないように）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { バッチを流す, type バッチの結果 } from "../../lib/batch_server";
import { 日本時間の文 } from "../../lib/cron_wait";
import { 宛先の見せ方, 流す前に確かめる, 結果メッセージ, 窓のメール, ログの行のまとめ, type 届いたメール } from "../../lib/hand_batch";
import { 設定を書き換えて流す } from "../../db/option_rewrite";
import { B0507の抽出の条件を満たす受注, B0507の抽出の条件を満たす受注の数 } from "../../db/b05_07_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0507_COMMAND, B0507_件名 } from "../../seeds/b05-07-cron";
import { B0507の手の後片付け, B0507の手の支払日時を前にする, B0507の手の準備 } from "../../seeds/b05-07-hand";
import "../../seeds/b05-07-cron";
import "../../seeds/b05-07-hand";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 未判定 = (理由: string): never => { throw new Error(`未判定: ${理由}`); };

/** 毎時5〜15分は流さない（毎時10分の cron の回と重ねない。宛先を書き換えている間に cron の回が流れると、ほかの方の受注の通知が E2E の宛先へ行く・送られない） */
const 避ける = (t: { 時: number; 分: number }) => t.分 >= 5 && t.分 < 15;

/** 本文の「オーダーID」の見出しのあとの行（受注IDの一覧） */
function 本文の受注ID(本文: string): string[] {
  const ls = 本文.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const i = ls.indexOf("オーダーID");
  return (i >= 0 ? ls.slice(i + 1) : ls).filter((l) => /^\d+$/.test(l));
}

/** 手順1・2。宛先（005 は印つきの2件・006 は空）に書き換えて流し、流した回の前後のメールを読む */
async function 流して読む(ctx: CaseCtx, 番号: "005" | "006"): Promise<{ x: バッチの結果; 届いた: 届いたメール[]; 検出: number }> {
  test.setTimeout(40 * 60_000);
  const s = B0507の手の準備(番号);
  const 宛先の値 = s.宛先.join(",");
  let x!: バッチの結果;
  let 検出 = -1;
  await ctx.step(1, async () => {
    const 守り = await 流す前に確かめる(B0507_COMMAND, 避ける);
    const 支払 = B0507の手の支払日時を前にする(番号);
    const 今ms = Date.now();
    const 自分が載る = B0507の抽出の条件を満たす受注([s.受注ID], 今ms + 1_000);
    const 全部の数 = B0507の抽出の条件を満たす受注の数(今ms + 1_000);
    if (自分が載る.length !== 1) 未判定(`流す直前に、E2E の受注 ${s.受注ID} がバッチの抽出の条件を満たしていない（前提が作れていない）`);
    x = await 設定を書き換えて流す("ポイント利用が反映されない決済の送信先メールアドレス", 宛先の値, `B05-07 ${番号} 宛先を${番号 === "005" ? "2件" : "空"}にして流す`,
      () => バッチを流す(B0507_COMMAND, [], 600), note);
    const msg = 結果メッセージ(x.出力);
    const m = /ポイント利用未反映が検出されました。（(\d+)件）/.exec(msg);
    検出 = m ? Number(m[1]) : /ポイント利用未反映は検出されませんでした/.test(msg) ? 0 : -1;
    await 読み取った内容を出す(ctx.page, "ポイント利用未反映チェックを手で流した", `バッチサーバーで「bin/console ${B0507_COMMAND} --no-interaction」を引数なしで1回流した（記録は e2e/.runs/batch_server/<日付>.log）。`
      + `宛先（ポイント利用が反映されない決済の送信先メールアドレス）は流す間だけ「${宛先の値 || "空"}」にし、すぐ戻した。抽出の条件を満たす受注の数はほかの方の受注を含む（番号は出さない）`, [
      { 見出し: ["crontab の行（読むだけ）", "待ったこと"], 行: [[守り.cronの行, 守り.待った.join("\n")]] },
      { 見出し: ["E2E の受注", "注文番号", "支払日時（流す直前に書いた）", "流す直前に抽出の条件を満たすか", "流す直前に抽出の条件を満たす受注の数（全員）"],
        行: [[s.受注ID, s.注文番号, 日本時間の文(Date.parse(支払)), 自分が載る.length ? "満たす" : "満たさない", 全部の数]] },
      { 見出し: ["開始", "終了", "終了コード", "結果メッセージ"], 行: [[日本時間の文(Date.parse(x.開始)), 日本時間の文(Date.parse(x.終了)), x.終了コード, msg || "（なし）"]] },
      { 見出し: ["除いたコンソールのログの行（種類ごとの行数）"], 行: [[ログの行のまとめ(x.出力) || "（なし）"]] },
    ]);
    supplement(`正本の「実行コンソールで eccube:check-not-reflected-point-usage を起動する」は、バッチサーバー（開発環境と同じ DB）で引数なしで1回手で流すことに読み替えた（依頼者 2026-12-11「すべておすすめで」）。`
      + "毎時10分の cron の回の前後（毎時5〜15分）は避け、同じコマンドが動いていないことを確かめてから流した。バッチはほかの方の受注も読む（共有の開発環境）");
    supplement("正本の「支払日時=シード投入時のDB現在日時の30分前」は、流す直前に E2E の受注の支払日時だけを DB で「その時点の30分前」にした（シードで足すときは抽出の範囲の外の3時間前）");
    note(`流した（${日本時間の文(Date.parse(x.開始))}〜${日本時間の文(Date.parse(x.終了))}・終了コード ${x.終了コード}）。結果メッセージ「${msg.replace(/\n/g, " / ")}」`);
    if (x.終了コード !== 0) 未判定(`バッチの終了コードが ${x.終了コード}（流れていない）`);
    if (検出 < 1) 未判定(`バッチの結果メッセージに検出の件数が無い・0件（「${msg.replace(/\n/g, " / ").slice(0, 200)}」。E2E の受注を拾っていない）`);
  });
  let 届いた: 届いたメール[] = [];
  await ctx.step(2, async () => {
    const 始め = Date.parse(x.開始) - 5_000;
    const 終わり = Date.parse(x.終了) + 60_000;
    届いた = await 窓のメール(B0507_件名, 始め, 終わり);
    await 読み取った内容を出す(ctx.page, "メールの受け口（mailcatcher）", `手で流した回の開始の5秒前（${日本時間の文(始め)}）〜終了の60秒後（${日本時間の文(終わり)}）に届いた、件名「${B0507_件名}」のメール（宛先を問わない。E2E 以外の宛先は伏せた）。本文の受注IDは E2E の受注だけ出し、ほかの方の受注は数だけ出す`, [
      { 見出し: ["番号", "件名", "宛先", "届いた時刻", `E2E の受注 ${s.受注ID} が載っているか`, "ほかの受注の数"],
        行: 届いた.map((m) => { const ids = 本文の受注ID(m.本文); return [m.id, m.件名, 宛先の見せ方(m.宛先), m.届いた, ids.includes(s.受注ID) ? "載っている" : "載っていない", ids.filter((i) => i !== s.受注ID).length]; }) },
    ]);
    supplement(番号 === "005"
      ? "正本の宛先 admin-b0507-a-005@example.test・admin-b0507-b-005@example.test は、実行の印を付けたアドレスにした。受信箱は消さず、手で流した回の前後に届いたメールだけを読んだ"
      : "正本の「テスト用メール受信環境の受信メールを0件にする」は、メールの受け口（全員の共有）を消さず、手で流した回の前後に届いた同じ件名のメールを宛先を問わず数えることに読み替えた");
    if (番号 === "005") note(`同じ回の通知に載ったほかの受注（ほかの方の受注を含む）: ${[...new Set(届いた.flatMap((m) => 本文の受注ID(m.本文)).filter((i) => i !== s.受注ID))].length} 件（番号は出さない）`);
  });
  return { x, 届いた, 検出 };
}

caseTest("IT-B05-07-005", async (ctx) => {
  try {
    const { 届いた, 検出 } = await 流して読む(ctx, "005");
    const s = B0507の手の準備("005");
    await ctx.expected(async () => {
      expect.soft(検出, "（前提）流した回のバッチがポイント利用未反映を検出した件数（結果メッセージ）").toBeGreaterThanOrEqual(1);
      for (const a of s.宛先) {
        const 自分の = 届いた.filter((m) => m.宛先.includes(a));
        expect.soft(自分の.length, `${a} が受信した通知メールの数`).toBe(1);
        expect.soft(自分の.filter((m) => 本文の受注ID(m.本文).includes(s.受注ID)).length, `${a} が受信した通知メールのうち、受注ID ${s.受注ID}（正本の 507001005）を記載したもの`).toBe(1);
      }
    });
  } finally {
    const m = B0507の手の後片付け("005");
    if (m) note(m);
  }
});

caseTest("IT-B05-07-006", async (ctx) => {
  try {
    const { 届いた, 検出 } = await 流して読む(ctx, "006");
    await ctx.expected(async () => {
      expect.soft(検出, "（前提）流した回のバッチがポイント利用未反映を検出した件数（結果メッセージ。受注ID 507001006 にあたる E2E の受注が条件を満たす）").toBeGreaterThanOrEqual(1);
      expect.soft(届いた.length, `送信先メールアドレスが空のとき、件名「${B0507_件名}」の通知メールの受信件数`).toBe(0);
    });
  } finally {
    const m = B0507の手の後片付け("006");
    if (m) note(m);
  }
});
