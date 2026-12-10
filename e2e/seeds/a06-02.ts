/**
 * A06-02 未完了店頭買取一覧取得（MTGBuyer の API）のシード。正本: cases/A06-02_seed_data.tsv。記録 review/A06-02_progress_2026-11-20_dev.md。
 * 書いたのは 014・015・016 が使う S-A06-02-AUTH-ENV と、016 が使う S-A06-02-GHOST-TOKEN-016。
 * - S-A06-02-AUTH-ENV（署名方式・署名の鍵とAPIの再起動）: シード表は≪共有の設定≫で「共有の開発環境では行わず手元の環境で行う」とする。
 *   共有の開発環境では API の認証の秘密の値を書き換えず、再起動もせず、環境に設定済みの値を使う（A06-04・A06-13 と同じ）。
 *   この端末から API サーバーへ要求が届くことは、ケースの要求そのもので見る（IP 許可リストには触れない）。
 * - S-A06-02-GHOST-TOKEN-016（管理者の居ない利用者の jwt-token）: seeds/a07-common.ts の 削除した管理者のトークン（A07-03 008・A07-04 003 と同じ）。
 *   実行の印つきの管理者をいま登録し、管理者ログインの API でトークンを受け取ってから、番号を確かめてその管理者だけをメンバー管理で削除する。
 *   ログインID・パスワードはシード表の a0602ghost016 でなく実行の印つき（決まったログインIDで作ると、前の回の残りに当たる）。
 */
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { 削除した管理者のトークン } from "./a07-common";

/** シードで受け取った認証トークン（ケースが読む。値は記録しない） */
export const A0602控え = new Map<string, string>();

defineSeed("S-A06-02-AUTH-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "共有の開発環境では、API の認証の署名方式・秘密の値を書き換えず、API の再起動もせず、環境に設定済みの値を使う" +
    "（シード表の≪共有の設定≫。IP 許可リストにも触れない）");
});

defineSeed("S-A06-02-GHOST-TOKEN-016", async ({ browser, seed, notes }) => {
  const g = await 削除した管理者のトークン(browser, seed.シードID, "0602ghost016");
  A0602控え.set("GHOST-TOKEN-016", g.トークン);
  notes.setExtra("〔管理者ID-A0602-016〕", g.管理者ID);
});
