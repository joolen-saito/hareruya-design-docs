/**
 * F06-01 会員登録のうち、メールの受け口・仮会員機能の切り替えを使う見送りケース（2026-11-16 に足した）。正本: cases/F06-01_test_cases.tsv
 * 仮会員機能（共有の設定）は書き換える前の値を控え、ケースの終わりに戻す（シードの作りに合わせ、各ケースの finally で戻す）。基盤が1本だけで流す。
 * メールは開発環境の試験用のメールの受け口で読む（lib/mail.ts）。宛先は実行の印つきのメールアドレス。
 */
import { Browser, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { mailIds, mailsTo, waitForMailTo } from "../../lib/mail";
import { 会員, 会員の住所 } from "../../db/f06_01";
import { EntryPage, 入力値 } from "../../pages/front/f06_01_entry";
import { mailOf, 仮会員機能を戻す } from "../../seeds/f06-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
async function 戻す(browser: Browser): Promise<void> { expect(await 仮会員機能を戻す(browser), "共有の設定（仮会員機能）を元の値へ戻せた").toBe(""); }

/** シード表のパスワード「Passw0rd!01」は11文字で画面の規則（12〜50文字）に満たないので「Passw0rd!0123」で代える（f06-01-reg.spec.ts と同じ） */
const PW = "Passw0rd!0123";
const jp = (前半: string, o: Partial<入力値> = {}): 入力値 => ({
  姓: "晴", 名: "太郎", セイ: "ハレ", メイ: "タロウ", 生年月日: ["1990", "1", "2"], 性別: "男性", メール: mailOf(前半), パスワード: PW,
  国: "Japan", 郵便番号: "100-0001", 都道府県: "東京都", 住所1: "千代田区千代田", 住所2: "1-1", 電話番号: "0312345678",
  会社名: "晴屋テスト", 職業: "会社員", MTG姓: "HARE", MTG名: "TARO", ...o,
});
const 補い = (pw = true) => {
  supplement("「対象メールアドレスの会員を削除し0件にする」は、メールアドレスの前半に実行の印を付けた新しいメールアドレスで代えた（開始時に0件であることは DB の参照で確かめた）");
  if (pw) supplement("シード表のパスワード「Passw0rd!01」（11文字）は画面の規則（12〜50文字）に満たないので「Passw0rd!0123」で代えた");
  supplement("スマレジの接続は組み込みのモックへ切り替えず、環境に設定済みの接続のまま流した");
};

function 宛先の通数(前半: string): (ctx: Parameters<Parameters<typeof caseTest>[1]>[0]) => Promise<void> {
  return async ({ page, browser, step, expected }) => {
    補い();
    try {
      const e = new EntryPage(page);
      const v = jp(前半);
      const 前 = await mailIds();
      let 届いた: { id: number; subject: string }[] = [];
      await step(1, async () => { await e.open(); });
      await step(2, async () => { await e.fill(v); });
      await step(3, async () => { const r = await e.同意する(); if (!r.sent) note(`「同意する」が送信されなかった: ${(await e.エラー文()).join(" / ")}`); });
      await step(4, async () => { await e.登録する(); });
      await step(5, async () => {
        await waitForMailTo(v.メール, 前, 120_000).catch(() => null);
        await page.waitForTimeout(5_000); // 続けて届くメールも数える
        届いた = await mailsTo(v.メール, 前);
      });
      note(`テストメールボックスは試験用のメールの受け口で読んだ。宛先 ${v.メール}。受信の消去は、ケースの前に控えたメールの番号より後に届いたものだけを数えることで代えた。届いた件名: ${届いた.map((m) => m.subject).join("・") || "なし"}`);
      await expected(async () => { expect.soft(届いた.length, `${v.メール} 宛てに届いた会員登録のメールの通数`).toBe(1); });
    } finally { await 戻す(browser); }
  };
}
caseTest("IT-F06-01-044", 宛先の通数("it-f0601-jp-044"));
caseTest("IT-F06-01-050", 宛先の通数("it-f0601-jp-050"));

caseTest("IT-F06-01-045", async ({ page, browser, step, expected }) => {
  補い();
  try {
    const e = new EntryPage(page);
    const v = jp("it-f0601-jp-045");
    const 前 = await mailIds();
    let 本文 = ""; let url = "";
    await step(1, async () => {
      await e.open(); await e.fill(v); await e.同意する(); await e.登録する();
      expect(e.完了画面か, "仮会員登録完了画面").toBe(true);
    });
    await step(2, async () => {
      本文 = (await waitForMailTo(v.メール, 前, 120_000)).text;
      url = /https?:\/\/[^\s"'<>]+\/entry\/activate\/[^\s"'<>]+/.exec(本文)?.[0]?.replace(/&amp;/g, "&") ?? "";
      expect(url, "メール内の本会員登録のURL").not.toBe("");
    });
    await step(3, async () => { await page.goto(url, { timeout: 60_000 }); await page.waitForLoadState("load"); });
    note("「メール内のURLを押す」は、受け口で読んだメール本文のURLをブラウザで開くことで行った");
    await expected(async () => {
      expect.soft(e.本登録画面か, `開いた画面（本会員登録画面。${e.path}）`).toBe(true);
      await expect.soft(page.locator(".p-hareruya-entry-complete__message-text").first(), "本会員登録が完了した表示").toBeVisible();
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-F06-01-051", async ({ page, browser, step, expected }) => {
  補い();
  try {
    const e = new EntryPage(page);
    const v = jp("it-f0601-jp-051");
    await step(1, async () => { await e.open(); });
    await step(2, async () => { await e.fill(v); });
    await step(3, async () => { await e.同意する(); });
    await step(4, async () => { await e.登録する(); });
    await expected(async () => {
      expect.soft(e.本登録画面か, `移った画面（本会員登録画面。${e.path}）`).toBe(true);
      await expect.soft(page.locator(".p-hareruya-entry-complete__message-text").first(), "本会員登録が完了した表示").toBeVisible();
    });
  } finally { await 戻す(browser); }
});

caseTest("IT-F06-01-069", async ({ page, browser, step, expected }) => {
  補い(false);
  try {
    const e = new EntryPage(page);
    const v = jp("it-f0601-cb-069", { パスワード: "Passw0rd-CBF0601069" });
    let 会員の行: ReturnType<typeof 会員> = []; let 住所: ReturnType<typeof 会員の住所> = [];
    await step(1, async () => { await e.open(); });
    await step(2, async () => { await e.fill(v); });
    await step(3, async () => { await e.同意する(); });
    await step(4, async () => { await e.登録する(); });
    await step(5, async () => { 会員の行 = 会員(v.メール); 住所 = 会員の行[0] ? 会員の住所(会員の行[0].id) : []; });
    note("ブラックリスト（氏名・住所・電話番号）はシードが管理画面で用意したもの（入力値はどれにも当たらない）");
    await expected(async () => {
      expect.soft(会員の行.length, `DB: メールアドレス ${v.メール} の会員の件数`).toBe(1);
      expect.soft(住所.length, "DB: 会員住所の件数").toBe(1);
      expect.soft(会員の行[0]?.状態 ?? "", "DB: 会員状態（本会員）").toBe("本会員");
    });
  } finally { await 戻す(browser); }
});
