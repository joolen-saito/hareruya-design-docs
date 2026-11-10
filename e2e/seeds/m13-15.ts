/**
 * M13-15 画像設定のシード（画面操作）。正本: cases/M13-15_seed_data.tsv
 *
 * 作るシード:
 * - S-M13-15-SHOPS: 店舗登録画面で「東京店」（支店URL tc）・「大阪店」（os）・「名古屋店」（nk）を用意し（あれば使う）、店舗一覧のIDを控える。
 *   あったものを使うときは、店舗編集画面で支店URLがシード表の識別子であることを確かめる（違えば止める。名古屋店だけは、識別子を見るケースを
 *   実装していないので、違っても止めずに注記に残して使う。2026-11-10）。
 *   そのほかの必須項目（会社名・店名カナ・店名英語・住所・電話番号・メールアドレスなど）はシード表が「入力チェックを通る任意の値」とするだけなので、
 *   他の店舗と重ならない値にした。
 * - S-M13-15-UPLOAD-FILES: e2e/fixtures/m13-15/ に置いた入力ファイル（形式と大きさはシード表のとおり。作り方は同じ場所の README.md）。
 *   ファイルの大きさと、先頭の数バイトで画像の種別（GIF・JPEG・PNG・画像でない）を確かめる。
 * - S-M13-15-CASE-001〜006・009・032: メンバー登録画面で管理者（ログインID m1315_admin-0NN）を登録し、メンバー編集画面のアドレスの番号を控える。
 *   権限は「モールオペレーター」で代える（シード表は「画像設定画面を利用できる権限」とだけ書く。「店舗オーナー」は所属店舗の店舗しか見えず、
 *   大阪店を扱えない。M13-11 の記録 2026-11-09）。登録済みなら内容を確かめて使う（ログインIDは決め打ちで、二重に登録できない）。
 *   004〜006・009 は、その管理者で画像設定画面の選択店舗を「東京店」にし、一覧の画像を削除して0件にする（032 は「大阪店」）。
 * - S-M13-15-QK-IMAGE-037: 入力ファイル QK-1315-001.png（PNG・520000バイト以下）を確かめ、qk1302admin でバナー設定の画像URLを空にし、
 *   開き直して識別番号1〜15の画像URLが空であること、画像の一覧に QK-1315-001.png が無いことを確かめる。
 *   S-M13-02-QK-ADM・QK-MASTERS は seeds/m13-02-qk.ts（M13-13 の担当が書いたものをそのまま使う）。
 *
 * 作らないシード（それを使うケースは実装しない）:
 * - S-M13-15-CASE-007・012〜015・017〜023・030・031・033〜036、S-M13-15-CBSORT-039・040:
 *   投入方法が「試験用画像保管領域の管理画面」「試験データ投入スクリプト」で、画像の保管先へファイル名を指定して直接置く・消す準備（画面では作れない）。
 * - S-M13-15-BANNER-SETTING: これを使うのは 019 だけ（019 は上の CASE-019 が保管先の直接の準備のため実装しない）。
 */
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { BannerImagePage, ファイル名, 店舗の支店URL } from "../pages/admin/m13_15_banner_image";
import { ensureMember } from "../pages/admin/member";
import { ensureTenant } from "../pages/admin/tenant";
import { QK1302_ADMIN } from "./m13-02-qk";

export const 東京店 = "東京店";
export const 大阪店 = "大阪店";
export const 名古屋店 = "名古屋店";

/** 入力ファイルの置き場 */
export const M1315_FILES = path.join(REPO_ROOT, "e2e", "fixtures", "m13-15");
export const 入力ファイル = (name: string): string => path.join(M1315_FILES, name);

/** ケースの番号（"001" など）の管理者 */
export const M1315_ADMIN = (n: string): Account => ({ loginId: `m1315_admin-${n}`, password: `M1315Pass${n}X` });

// ---- 店舗 ----

const 店舗 = [
  { 控え: "〔店舗ID-M1315-共有A〕", 店名: 東京店, 店名カナ: "トウキョウテン", 店名英語: "Event Banner Tokyo", 支店URL: "tc", 店名略称3文字: "M1T", ショップ名略称: 東京店 },
  { 控え: "〔店舗ID-M1315-共有B〕", 店名: 大阪店, 店名カナ: "オオサカテン", 店名英語: "Event Banner Osaka", 支店URL: "os", 店名略称3文字: "M1O", ショップ名略称: 大阪店 },
  { 控え: "〔店舗ID-M1315-共有C〕", 店名: 名古屋店, 店名カナ: "ナゴヤテン", 店名英語: "Event Banner Nagoya", 支店URL: "nk", 店名略称3文字: "M1N", ショップ名略称: 名古屋店 },
];

defineSeed("S-M13-15-SHOPS", async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const { 控え, ...v } of 店舗) {
      const id = await ensureTenant(page, v, (m) => reportSeedIssue(seed.シードID, m));
      const url = await 店舗の支店URL(page, id);
      if (url !== v.支店URL) {
        // 名古屋店は、実装したケースでは「編集権限のない店舗」としてだけ使い、識別子（支店URL）を見ない。共有の店舗の設定は書き換えずに、
        // 既にある店舗の識別子のまま読み替える（テストデータの読み替え。チームの手順）。識別子を見る店舗（東京店・大阪店）は違えば止める
        if (v.店名 !== 名古屋店) throw new Error(`${seed.シードID}: 店名「${v.店名}」の店舗（店舗ID ${id}）の支店URLが「${url}」で、シード表の識別子「${v.支店URL}」と違う`);
        reportSeedIssue(seed.シードID, `店名「${v.店名}」の店舗（店舗ID ${id}）の支店URLは「${url}」で、シード表の識別子「${v.支店URL}」と違う。店舗の設定は書き換えず、その店舗をそのまま使った（実装したケースは名古屋店の識別子を見ない）`);
      }
      notes.set(控え, id);
    }
  });
});

// ---- 入力ファイル ----

type 種別 = "GIF" | "JPEG" | "PNG" | "画像でない";
const 種別を見る = (b: Buffer): 種別 => {
  if (b.subarray(0, 6).toString("latin1") === "GIF87a" || b.subarray(0, 6).toString("latin1") === "GIF89a") return "GIF";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "JPEG";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "PNG";
  return "画像でない";
};

/** シード表の条件（種別と大きさ）を満たすかを確かめる。満たさなければ止める */
export function 入力ファイルを確かめる(seedId: string, name: string, want: 種別, size: { 以下?: number; ちょうど?: number }): void {
  const p = 入力ファイル(name);
  if (!fs.existsSync(p)) throw new Error(`${seedId}: 入力ファイル ${name} が e2e/fixtures/m13-15/ に無い`);
  const b = fs.readFileSync(p);
  const got = 種別を見る(b);
  if (got !== want) throw new Error(`${seedId}: ${name} の中身が${got}で、シード表の${want}と違う`);
  if (size.以下 !== undefined && b.length > size.以下) throw new Error(`${seedId}: ${name} が ${b.length} バイトで、${size.以下} バイトを超える`);
  if (size.ちょうど !== undefined && b.length !== size.ちょうど) throw new Error(`${seedId}: ${name} が ${b.length} バイトで、${size.ちょうど} バイトでない`);
}

defineSeed("S-M13-15-UPLOAD-FILES", async ({ seed }) => {
  const id = seed.シードID;
  入力ファイルを確かめる(id, "valid.gif", "GIF", { 以下: 520000 });
  入力ファイルを確かめる(id, "valid.jpg", "JPEG", { 以下: 520000 });
  入力ファイルを確かめる(id, "valid.png", "PNG", { 以下: 520000 });
  入力ファイルを確かめる(id, "original-name.JPG", "PNG", { 以下: 520000 });
  入力ファイルを確かめる(id, "size-520000.png", "PNG", { ちょうど: 520000 });
  入力ファイルを確かめる(id, "size-520001.png", "PNG", { ちょうど: 520001 });
  入力ファイルを確かめる(id, "not-image.png", "画像でない", { 以下: 520000 });
});

// ---- ケースごとの管理者 ----

async function 管理者を用意する(browser: import("@playwright/test").Browser, n: string): Promise<string> {
  const a = M1315_ADMIN(n);
  return withAdminSession(browser, SETUP_ADMIN, async (page) => ensureMember(page, {
    名前: a.loginId, 所属店舗: 東京店, ログインID: a.loginId, メールアドレス: `${a.loginId}@example.test`, パスワード: a.password,
    権限: "モールオペレーター", デフォルト検索表示店舗: 東京店, 編集可能店舗: [東京店, 大阪店],
  }));
}

/** ケースの管理者のシード。消す店を書いたものは、その管理者で画像設定画面の選択店舗をその店にし、一覧の画像を0件にする */
function defineCaseAdminSeed(seedId: string, n: string, 消す店: string | null): void {
  defineSeed(seedId, { needs: ["S-M13-15-SHOPS"] }, async ({ browser, notes }) => {
    notes.set(`〔管理者ID-M1315-${n}〕`, await 管理者を用意する(browser, n));
    if (!消す店) return;
    await withAdminSession(browser, M1315_ADMIN(n), async (page) => {
      const p = new BannerImagePage(page);
      await p.開く();
      await p.店舗の画像を消す(消す店);
      const left = await p.画像のURL();
      if (left.length) throw new Error(`「${消す店}」の画像が0件にならない（残り: ${left.join("、")}）`);
    });
  });
}

defineCaseAdminSeed("S-M13-15-CASE-001", "001", null);
defineCaseAdminSeed("S-M13-15-CASE-002", "002", null);
defineCaseAdminSeed("S-M13-15-CASE-003", "003", null);
defineCaseAdminSeed("S-M13-15-CASE-004", "004", 東京店);
defineCaseAdminSeed("S-M13-15-CASE-005", "005", 東京店);
defineCaseAdminSeed("S-M13-15-CASE-006", "006", 東京店);
defineCaseAdminSeed("S-M13-15-CASE-009", "009", 東京店);
defineCaseAdminSeed("S-M13-15-CASE-032", "032", 大阪店);

// ---- 037 ----

defineSeed("S-M13-15-QK-IMAGE-037", { needs: ["S-M13-02-QK-ADM"] }, async ({ browser, seed }) => {
  入力ファイルを確かめる(seed.シードID, "QK-1315-001.png", "PNG", { 以下: 520000 });
  await withAdminSession(browser, QK1302_ADMIN, async (page) => {
    const p = new BannerImagePage(page);
    // ログインのあとの画面で、メニューの「イベント管理」→「バナー設定」を開く
    await p.イベント管理メニューを展開する();
    await p.メニューを押す(p.メニューの項目("バナー設定"));
    await p.読み込みを待つ();
    const n = await p.バナー設定の数();
    if (n < 15) throw new Error(`${seed.シードID}: バナー設定の識別番号が ${n} 個しかない（1〜15を求める）`);
    const filled: number[] = [];
    for (let i = 1; i <= n; i++) if ((await p.バナー設定の画像URL(i)).trim() !== "") filled.push(i);
    if (filled.length) {
      for (const i of filled) await p.バナー設定の画像URLを入れる(i, "");
      await p.バナー設定を押す("バナー設定の画像URLを空にする");
      reportSeedIssue(seed.シードID, `バナー設定の識別番号 ${filled.join("・")} の画像URLを空にして「バナー設定」を押した`);
    }
    await p.開く();
    const left: number[] = [];
    for (let i = 1; i <= 15; i++) if ((await p.バナー設定の画像URL(i)).trim() !== "") left.push(i);
    if (left.length) throw new Error(`${seed.シードID}: 開き直しても識別番号 ${left.join("・")} の画像URLが空でない`);
    const same = (await p.画像のURL()).filter((u) => ファイル名(u) === "QK-1315-001.png");
    if (same.length) throw new Error(`${seed.シードID}: 画像の一覧に QK-1315-001.png がある（${same.join("、")}）`);
  });
});
