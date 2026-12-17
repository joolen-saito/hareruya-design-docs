/**
 * F06-21 退会の続き（-c）の画面シード。正本: cases/F06-21_seed_data.tsv
 * 既存の seeds/f06-21.ts は変えない。ここは「退会を完了する」ケース専用の試験会員（026・027・028・032・033・034）。
 *
 * - 会員は seeds/f06-21.ts と同じ作り方（仮会員機能の共有の設定は書き換えず、本会員として登録し、スマレジ会員番号が付けばDBで外す）。
 *   メールの前半に実行の印を付ける。選手データIDは会員の選手情報を DB の参照で控える（書き込みはしない）。
 * - 退会完了メールの試験設定（S-F06-21-MAIL）は、運営アドレスを店舗基本設定の送信元に書き換える共有の設定。メールの設定の書き換えは行わないので、
 *   作り方は無い（確かめるだけ）。退会完了メールの送信元を確かめないケースだけで、送信元は既定のまま退会する。ケースの注記に残す。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { プレイヤーID } from "../db/f03_07";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { ShopBasicPage, 控え } from "../pages/admin/m10_01_shop";
import { available } from "../lib/db";
import { defineSeed } from "../lib/seeds";
import { スマレジ会員番号なしの本会員を作る, スマレジ番号を外した注記 } from "./f06-member";
import { reportCurrentSeedIssue } from "./current_seed";

const PW2 = "Passw0rd!F0621Ja2";
const PW = "Passw0rd!F0621Ja";
export const PWEN = "Passw0rd!F0621En";

defineSeed("S-F06-21-MAIL", async () => { /* 運営アドレスの書き換えはしない（共有の設定）。退会完了メールのテンプレートは導入時から登録済み */ });

let 選手データID028 = "";
for (const n of ["026", "027", "028", "030", "031", "032", "033", "034"]) {
  defineSeed(`S-F06-21-MEMBER-JA-${n}`, async ({ browser, notes }) => {
    const 氏名の姓 = n === "027" ? "退会試験027A" : `退会試験${n}`;
    const { 会員ID: id, 外した } = await スマレジ会員番号なしの本会員を作る(browser, { 姓: 氏名の姓, 名: "太郎", セイ: "タイカイシケン", メイ: "タロウ", 前半: `f0621-ja-${n}`, パスワード: PW, 電話番号: "0300000000" });
    if (外した) reportCurrentSeedIssue(スマレジ番号を外した注記);
    const key = n === "027" ? "027A" : n;
    notes.set(`〔会員データID-F0621-${key}〕`, id);
    const pid = available ? プレイヤーID(id) : "（DB確認なし）";
    if (!pid) throw new Error("会員の選手情報が見つからない");
    // 028 の選手データIDは、シード表のとおり選手情報のシード（S-F06-21-PLAYER-028）で控える
    if (n === "028") 選手データID028 = pid; else notes.set(`〔選手データID-F0621-${key}〕`, pid);
  });
}

// 031 の英語会員（氏名 Withdraw Test031。英語サイトで退会する）
defineSeed("S-F06-21-MEMBER-EN-031", async ({ browser, notes }) => {
  const { 会員ID: id, 外した } = await スマレジ会員番号なしの本会員を作る(browser, { 姓: "Withdraw", 名: "Test031", セイ: "ウィズドロー", メイ: "テスト", 前半: "f0621-en-031", パスワード: PWEN, 電話番号: "0300000000" });
  if (外した) reportCurrentSeedIssue(スマレジ番号を外した注記);
  notes.set("〔会員データID-F0621-031B〕", id);
  const pid = available ? プレイヤーID(id) : "（DB確認なし）";
  if (!pid) throw new Error("会員の選手情報が見つからない");
  notes.set("〔選手データID-F0621-031B〕", pid);
});

// 030・031 のメール受信環境: 宛先は実行の印つきの新しいアドレスなので、開始時に関係するメールは0通（削除は要らない）
for (const n of ["030", "031"]) {
  defineSeed(`S-F06-21-MAILBOX-${n}`, async () => { reportCurrentSeedIssue("宛先の会員のメールアドレスは実行の印つきの新しい値なので、開始時に関係する退会完了メールは0通（受信環境のメールは削除しない）"); });
}

defineSeed("S-F06-21-MEMBER-JA2-027", async ({ browser, notes }) => {
  const { 会員ID: id, 外した } = await スマレジ会員番号なしの本会員を作る(browser, { 姓: "退会試験F0621027B", 名: "花子", セイ: "タイカイシケン", メイ: "ハナコ", 前半: "f0621-ja2-027", パスワード: PW2, 電話番号: "0300000000" });
  if (外した) reportCurrentSeedIssue(スマレジ番号を外した注記);
  notes.set("〔会員データID-F0621-027B〕", id);
  const pid = available ? プレイヤーID(id) : "（DB確認なし）";
  if (!pid) throw new Error("会員の選手情報が見つからない");
  notes.set("〔選手データID-F0621-027B〕", pid);
});

// 選手情報は、会員の登録と同時に作られる（会員を二重には登録しない）。会員の作成を先に行う
defineSeed("S-F06-21-PLAYER-028", { needs: ["S-F06-21-MEMBER-JA-028"] }, async ({ notes }) => {
  if (!選手データID028) throw new Error("会員（S-F06-21-MEMBER-JA-028）の選手情報を読めていない");
  notes.set("〔選手データID-F0621-028〕", 選手データID028);
});

/**
 * 運営アドレス（店舗基本設定の「送信元メールアドレス」。退会完了メールの BCC）を、ケースの間だけ 値 にする。書き換える前に全項目を控え、終わりに戻して確かめる（共有の設定。1本だけで流す）。
 */
export async function 運営アドレスをケースの間だけ設定する(browser: Browser, 値: string, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = new ShopBasicPage(page);
    await p.open();
    const before: 控え = await p.全部読む();
    const 元 = await p.値("送信元メールアドレス");
    if (元 === 値) { issue(`運営アドレス（送信元メールアドレス）は、すでに ${値} だったので書き換えなかった`); return; }
    registerRestore("店舗基本設定の送信元メールアドレス（運営アドレス）", { 元, 全項目: before },
      async () => { await withAdminSession(browser, SETUP_ADMIN, async (pg) => { await new ShopBasicPage(pg).控えへ戻して保存する(before, "運営アドレスを元へ戻す"); }); },
      async () => withAdminSession(browser, SETUP_ADMIN, async (pg) => {
        const q = new ShopBasicPage(pg);
        await q.open();
        const now = await q.全部読む();
        return Object.keys(before).every((k) => now[k] === before[k]);
      }));
    await p.入れて保存する("運営アドレスを書き換える", async () => { await p.入れる("送信元メールアドレス", 値); });
    issue(`店舗基本設定の送信元メールアドレス（運営アドレス）を「${元}」から「${値}」へ、ケースの間だけ書き換えた（ケースの終わりに画面で元へ戻して、全項目が元と同じかを確かめる）`);
  });
}
