/**
 * M16-02 画像設定（トップバナー管理）のシード（画面操作）。正本: cases/M16-02_seed_data.tsv
 *
 * 作るシード:
 * - S-M16-02-ADM: メンバー登録画面で管理者（ログインID m1602_admin）を登録する（あれば内容を確かめて使う）。管理者IDは画面が振るので、シード表の 160200 にはならない。
 *   権限は「システム管理者」にした（シード表は「画像設定を操作できる」とだけ書く。データ管理を操作でき、店舗の行の制限を受けず全店舗が選択肢に出る。
 *   「店舗オーナー」「店舗オペレーター」は所属店舗しか見えない。M13-11 の記録 2026-11-09）。所属店舗は店舗ID 1。
 * - S-M16-02-STORES: 店舗一覧で ID が 1 の行の店名を押して店舗編集画面を開き、店名・店名略称（3文字）が「トーナメントセンター東京」「tc」でなければ入れて登録する
 *   （一覧に ID 1 の行が無いときは、店舗編集画面をアドレスで開き、そのことをシードの問題として残す）。
 *   続けて店舗登録画面で「結合試験店舗」（店名略称 zz）を用意し（あれば使い、店名略称が zz であることを確かめる）、店舗一覧の ID を控える。
 *   ほかの必須項目はシード表が「任意の有効な値」とするだけなので、他の店舗と重ならない値にした（店名(英語表記) m1602 Integration Store、支店URL m1602zz など）。
 * - S-M16-02-UPLOAD: e2e/fixtures/m16-02/ に置いた入力ファイル（種別と大きさはシード表のとおり。作り方は同じ場所の README.md）。
 *   ファイルの大きさと、先頭の数バイトで画像の種別を確かめる。
 * - S-M16-02-PREP-008・009・010・011・012・015・016・022（トップバナー用フォルダ全体の画像を0件にする）:
 *   シード表の投入方法は「ストレージシードで空にする」。画像の保管先へ画面の外から触れないので、画面で代える。
 *   試験管理者で画像設定画面を開き、「アップロードした店舗」を「全て」にして、一覧の画像を上から順に「削除」→確認ダイアログの「OK」で消し、
 *   「画像がありません。」が出て0件になったことを確かめる。消した件数はシードの問題（注記）として残す。
 *
 * 作らないシード（それを使うケースは実装しない）:
 * - S-M16-02-PREP-002〜007・017〜020・025、S-M16-02-PREPDP-026〜028、S-M16-02-CBPREP-029〜036:
 *   保管先へ、名前を決めたファイル（filter-tc.png-002 など）を直接置く準備。画面のアップロードは名前を採番し直すので、画面では作れない。
 */
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { ensureMember } from "../pages/admin/member";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { TopBannerPage, 店名と略称を登録する, 店名と略称を読む, 店舗の店名と略称, 店舗一覧から店舗編集を開く, 画像の種別, 画像の種別を見る } from "../pages/admin/m16_02_top_banner";
import { ensureTenant } from "../pages/admin/tenant";

export const M1602_ADMIN: Account = { loginId: "m1602_admin", password: "Passw0rd!M1602" };

export const トーナメントセンター東京 = "トーナメントセンター東京";
export const 結合試験店舗 = "結合試験店舗";

/** 入力ファイルの置き場 */
export const M1602_FILES = path.join(REPO_ROOT, "e2e", "fixtures", "m16-02");
export const 入力ファイル = (name: string): string => path.join(M1602_FILES, name);

// ---- 管理者 ----

defineSeed("S-M16-02-ADM", async ({ browser }) => {
  const shop = await 本店の店名(browser);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await ensureMember(page, {
      名前: "m1602 画像設定試験管理者", 所属店舗: shop, ログインID: M1602_ADMIN.loginId, メールアドレス: `${M1602_ADMIN.loginId}@example.test`,
      パスワード: M1602_ADMIN.password, 権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
    });
  });
});

// ---- 店舗 ----

defineSeed("S-M16-02-STORES", async ({ browser, notes, seed }) => {
  const id = seed.シードID;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    // 店舗ID 1
    const 一覧から = await 店舗一覧から店舗編集を開く(page, "1");
    if (!一覧から) reportSeedIssue(id, "店舗一覧に ID 1 の行が無い（一覧は親店舗を出さない作り）ので、店舗ID 1 の店舗編集画面をアドレスで開いた");
    const 前 = await 店名と略称を読む(page);
    if (前.店名 !== トーナメントセンター東京 || 前.略称 !== "tc") {
      await 店名と略称を登録する(page, { 店名: トーナメントセンター東京, 略称: "tc" });
      reportSeedIssue(id, `店舗ID 1 の店名・店名略称（3文字）を「${前.店名}」「${前.略称}」から「${トーナメントセンター東京}」「tc」に変えて登録した`);
    }
    const 後 = await 店舗の店名と略称(page, "1");
    if (後.店名 !== トーナメントセンター東京 || 後.略称 !== "tc") {
      throw new Error(`${id}: 店舗ID 1 の店名・店名略称が「${後.店名}」「${後.略称}」で、シード表の「${トーナメントセンター東京}」「tc」でない`);
    }
    // 結合試験店舗
    const zz = await ensureTenant(page, {
      店名: 結合試験店舗, 店名カナ: "ケツゴウシケンテンポ", 店名英語: "Top Banner Integration Store", 支店URL: "m1602zz", 店名略称3文字: "zz", ショップ名略称: 結合試験店舗,
    }, (m) => reportSeedIssue(id, m));
    const v = await 店舗の店名と略称(page, zz);
    if (v.略称 !== "zz") throw new Error(`${id}: 店名「${結合試験店舗}」の店舗（店舗ID ${zz}）の店名略称が「${v.略称}」で、シード表の「zz」と違う`);
    notes.set("〔店舗ID-M1602-共有〕", zz);
  });
});

// ---- 入力ファイル ----

/** シード表の条件（種別と大きさ）を満たすかを確かめる。満たさなければ止める */
function 入力ファイルを確かめる(seedId: string, name: string, want: 画像の種別, size: { 以下?: number; ちょうど?: number }): void {
  const p = 入力ファイル(name);
  if (!fs.existsSync(p)) throw new Error(`${seedId}: 入力ファイル ${name} が e2e/fixtures/m16-02/ に無い`);
  const b = fs.readFileSync(p);
  const got = 画像の種別を見る(b);
  if (got !== want) throw new Error(`${seedId}: ${name} の中身が${got}で、シード表の${want}と違う`);
  if (size.以下 !== undefined && b.length > size.以下) throw new Error(`${seedId}: ${name} が ${b.length} バイトで、${size.以下} バイトを超える`);
  if (size.ちょうど !== undefined && b.length !== size.ちょうど) throw new Error(`${seedId}: ${name} が ${b.length} バイトで、${size.ちょうど} バイトでない`);
}

defineSeed("S-M16-02-UPLOAD", async ({ seed }) => {
  const id = seed.シードID;
  入力ファイルを確かめる(id, "m1602-valid.gif", "GIF", { 以下: 520000 });
  入力ファイルを確かめる(id, "m1602-valid.jpeg", "JPEG", { 以下: 520000 });
  入力ファイルを確かめる(id, "m1602-valid.png", "PNG", { 以下: 520000 });
  入力ファイルを確かめる(id, "OriginalBanner.PNG", "PNG", { 以下: 520000 });
  入力ファイルを確かめる(id, "m1602-520000.png", "PNG", { ちょうど: 520000 });
  入力ファイルを確かめる(id, "m1602-520001.png", "PNG", { ちょうど: 520001 });
  入力ファイルを確かめる(id, "m1602-not-image.png", "画像でない", { 以下: 520000 });
});

// ---- トップバナー用フォルダ全体を0件にする ----

function defineEmptySeed(seedId: string): void {
  defineSeed(seedId, { needs: ["S-M16-02-ADM"] }, async ({ browser }) => {
    await withAdminSession(browser, M1602_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const p = new TopBannerPage(page);
      await p.開く();
      const 消した = await p.全ての画像を消す();
      await p.開く();
      const left = await p.画像のURL();
      if (left.length) throw new Error(`${seedId}: トップバナーの画像が0件にならない（残り: ${left.slice(0, 5).join("、")}${left.length > 5 ? " ほか" : ""}）`);
      if ((await p.画像なしの行.count()) !== 1) throw new Error(`${seedId}: 画像を消したあとの一覧に「画像がありません。」が出ない`);
      reportSeedIssue(seedId, `シード表の「ストレージシードで空にする」を画面で代えた: 画像設定画面の「全て」の一覧から${消した.length}件を「削除」で消し、0件を確かめた`
        + (消した.length ? `（消した画像: ${消した.slice(0, 5).join("、")}${消した.length > 5 ? " ほか" : ""}）` : ""));
    });
  });
}

defineEmptySeed("S-M16-02-PREP-008");
defineEmptySeed("S-M16-02-PREP-009");
defineEmptySeed("S-M16-02-PREP-010");
defineEmptySeed("S-M16-02-PREP-011");
defineEmptySeed("S-M16-02-PREP-012");
defineEmptySeed("S-M16-02-PREP-015");
defineEmptySeed("S-M16-02-PREP-016");
defineEmptySeed("S-M16-02-PREP-022");
