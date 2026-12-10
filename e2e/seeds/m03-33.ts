/**
 * M03-33 セール用高額商品価格変更CSV登録の画面シード。正本: cases/M03-33_seed_data.tsv
 *
 * 作るのは、画面だけで用意できて、実装したケース（006・019・029・030・046・047・048）が使うシードだけ。
 * - S-M03-33-ADM: メンバー管理で試験管理者を登録する（M03-32 と同じ作り方）。管理者ID 33033 は画面で指定できない。
 * - S-M03-33-BRANCH-006・029・030・046・047・048: グッズ商品CSV登録で商品を作り、商品規格登録編集画面で
 *   セールフラグなし・基準価格1500・販売価格1500・買取価格600・高額商品コード＝商品コード（006 は帯URL https://before.example/ も）を入れる。
 *   「同名取込履歴0件」は、画面のCSVインポート履歴に同じファイル名の行が無いことを確かめる（正本どおり画面で）。
 *   取込ファイルは実行のたびに .state/m03-33 に作る（029 の 0バイトのファイルは fixtures/m03-33 にある）。
 *
 * 取込ファイルの作り方の注意（正本と画面・設計書の食い違い。記録の裁定案）:
 * - 正本は「雛形のヘッダ行の下に…7列のファイル」と書くが、画面の雛形（と設計書のCSVのフォーマット L0148〜L0157）の見出しは
 *   商品コード・販売価格・セールフラグ・帯URL・タグ(ID)の5列で、買取価格・スマレジ連携フラグの列が無い。
 *   ここでは正本の手順どおり、画面からダウンロードした雛形の見出し行（5列）の下に、正本が書いたデータ行（7つの値）をそのまま入れる。
 * - 030 の「雛形の正しい7列のヘッダ行だけ」は、雛形の見出し行（5列）だけで作る。
 *
 * 商品コードが固定のシードは、正本に清掃の手順が無い。同じ商品コードの商品が残っていれば作らずに止める（同じDBでは流し直さない）。
 */
import fs from "node:fs";
import path from "node:path";
import { Browser, expect, Page, test } from "@playwright/test";
import { REPO_ROOT, SETUP_ADMIN, STATE_DIR } from "../config/env";
import { getSeed } from "../lib/catalog";
import { csvLine, decodeCsvBytes, parseCsv } from "../lib/csv";
import { Notes } from "../lib/notes";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { downloadedBytes } from "../pages/admin/m03_21_shelf_number";
import { HighPriceCsvUploadPage } from "../pages/admin/m03_32_high_price_csv";
import { 価格履歴を消す } from "../db/m03_30_x";
import { createHighPriceGoods, createTestAdmin, expectNoSameNameHistory, onePixelPng } from "./m03-32";

/**
 * シード表のログインID・名前は、開発環境にほかの方が手動テストの準備で登録した同じ値のメンバーがあり得る（同名・同じログインIDは登録できず、
 * ほかの方のメンバーは使えない）。決め打ちの識別の値として実行をまたいで使い回す決まった印（lib/run_marker.ts の rcFixed。依頼者決定 2026-11-11）を
 * 付けたログインID・名前・メールアドレスで作る。ケースはこれらの値そのものを確かめない。
 */
export const M0333_ADMIN: Account = { loginId: rcFixed("m0333_admin").toLowerCase(), password: "Passw0rd!M0333" };

defineSeed("S-M03-33-ADM", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, (page) => createTestAdmin(page, seed.シードID, rcFixed("M03-33試験管理者"), M0333_ADMIN));
  reportSeedIssue(seed.シードID, "管理者ID 33033 は画面のメンバー登録で指定できない（画面が振る）。ログインID・パスワード・稼働中は正本どおり");
  await withAdminSession(browser, M0333_ADMIN, async (page) => {
    const upload = new HighPriceCsvUploadPage(page, "セール用高額商品価格変更");
    await upload.open();
    await expect(upload.アップロードボタン, "M03-33試験管理者でセール用高額商品価格変更CSVアップロード画面を開けない").toBeVisible();
  });
});

const FIXTURE_DIR = path.join(REPO_ROOT, "e2e", "fixtures", "m03-33");
const RUNTIME_DIR = path.join(STATE_DIR, "m03-33");

/**
 * 取込ファイルの名前（正本のファイル名の拡張子の前に、実行の印を小文字で付ける）。
 * 前の回の E2E が同じ名前の取込ファイルを CSVインポート履歴に残すので（正本の「同名取込履歴0件」は DB で消すと定めるが、履歴は消さない）、
 * 実行ごとに名前を変えて「同じ名前の行が無い」状態を作る（M03-35 と同じ形。依頼者 2026-12-11「すべておすすめで」の流し直し）。
 */
export function m0333印(file: string): string {
  const dot = file.lastIndexOf(".");
  const mark = RUN_MARK.toLowerCase();
  return dot < 0 ? `${file}-${mark}` : `${file.slice(0, dot)}-${mark}${file.slice(dot)}`;
}

/** 取込ファイルの場所（シードが用意したもの。名前は実行の印つき。fixtures のファイルは印つきの名前で写す） */
export function m0333FilePath(file: string): string {
  const out = path.join(RUNTIME_DIR, m0333印(file));
  const inFixture = path.join(FIXTURE_DIR, file);
  if (fs.existsSync(inFixture)) {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
    fs.copyFileSync(inFixture, out);
  }
  if (!fs.existsSync(out)) throw new Error(`${file}（${m0333印(file)}）がまだ用意されていない`);
  const 注記 = `取込ファイルの名前は、正本の ${file} に実行の印を付けた ${m0333印(file)} にした（前の回の E2E が同じ名前の取込ファイルをCSVインポート履歴に残すため。中身は変えていない）`;
  try {
    const a = test.info().annotations;
    if (!a.some((x) => x.description === 注記)) a.push({ type: "正本の外の補い", description: 注記 });
  } catch { /* テストの外（シード）から呼ばれたときは注記しない */ }
  return out;
}

/** 7つの値のデータ行を、5列の雛形に合わせて直す（3つ目の買取価格と7つ目のスマレジ連携フラグを除く）。直した行の説明を返す */
function 五列の行に(text: string): { text: string; 直した: string[] } {
  const lines = text.split("\n");
  const 見出し = ["商品コード", "販売価格", "セールフラグ", "帯URL", "タグ(ID)"];
  // カンマ区切り（引用符つき）と、タブ区切り（022 の tab_valid-022.tsv。引用符なし）
  const タブ = lines[0] === 見出し.join("\t");
  if (!タブ && lines[0] !== csvLine(見出し)) return { text, 直した: [] };
  const 分ける = (l: string): string[] | null => {
    if (タブ) return l.split("\t");
    try { const rows = parseCsv(l); return rows.length === 1 ? rows[0] : null; } catch { return null; } // 引用符の中の改行などで1行に収まらない行はそのまま
  };
  const つなぐ = (v: string[]): string => (タブ ? v.join("\t") : csvLine(v));
  const 直した: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const v = 分ける(lines[i]);
    if (!v || v.length !== 7 || つなぐ(v) !== lines[i]) continue; // 7つの値でない・書き直すと形が変わる行はそのまま
    lines[i] = つなぐ([v[0], v[1], v[3], v[4], v[5]]);
    直した.push(`${i + 1}行目の買取価格「${v[2]}」・スマレジ連携フラグ「${v[6]}」`);
  }
  return { text: lines.join("\n"), 直した };
}

/**
 * 取込ファイルを ECCUBE_HARERUYA-4071 の回答（2026-12-02 緑川さん「正しいフォーマットは5列。設計書の記述は 3720 で削除済み。5列で再確認を」）に合わせる。
 * 見出しが雛形の5列で、データ行の値がちょうど7つ（シード表の 商品コード・販売価格・買取価格・セールフラグ・帯URL・タグ(ID)・スマレジ連携フラグ）のときだけ、
 * 買取価格とスマレジ連携フラグを除いた5列にして、シードの注記に残す（2026-12-10 依頼者「よい」・4071 を理由に不合格にした行の流し直し）。
 */
export function 五列に直す(seedId: string, file: string, text: string): string {
  const r = 五列の行に(text);
  if (r.直した.length) {
    reportSeedIssue(seedId, `${file} は、シード表のデータ行（7つの値）から ${r.直した.join("・")} を除いた5列で作った` +
      "（ECCUBE_HARERUYA-4071 の回答 2026-12-02「正しいフォーマットは5列」。買取価格・スマレジ連携フラグはこの取込に無い。正本の外の補い）");
  }
  return r.text;
}

/**
 * 2026-12-11 依頼者の決定（M03-33 の不合格13行は、買取価格・スマレジ連携の2項目を確かめから外し、合格・条件付きにする）。
 * ECCUBE_HARERUYA-4071 の回答（2026-12-02 緑川さん「正しいフォーマットは5列」）で、取込ファイルに買取価格・スマレジ連携フラグが無いため。
 * 確かめはせず、正本の期待と実際の値を「正本の外の補い」の注記に残す。
 */
export function 五列で外す(項目: string, 正本の期待: string, 実際: unknown): void {
  const 値 = typeof 実際 === "string" ? `「${実際}」` : JSON.stringify(実際);
  test.info().annotations.push({
    type: "正本の外の補い",
    description: `「${項目}」は確かめから外した（正本の期待: ${正本の期待}・実際: ${値}）。` +
      "ECCUBE_HARERUYA-4071 の回答（2026-12-02「正しいフォーマットは5列」）で、取込ファイルに買取価格・スマレジ連携フラグが無い（2026-12-11 依頼者の決定）",
  });
}

/** 正本のアラートの文言から、5列の取込に無い「買取価格および」を除いた文言（残りは正本どおり確かめる）。除いたことは注記に残す */
export function 買取価格を除いた文言(正本の文言: string): string {
  const s = 正本の文言.replace("買取価格および", "");
  if (s === 正本の文言) throw new Error(`正本の文言に「買取価格および」が無い: ${正本の文言}`);
  test.info().annotations.push({
    type: "正本の外の補い",
    description: `アラートの文言「${正本の文言}」は、「買取価格および」を除いた「${s}」で確かめた。` +
      "ECCUBE_HARERUYA-4071 の回答（2026-12-02「正しいフォーマットは5列」）で、取込ファイルに買取価格が無い（2026-12-11 依頼者の決定）",
  });
  return s;
}

export function writeRuntime(file: string, bytes: Buffer | string, seedId?: string): void {
  if (fs.existsSync(path.join(FIXTURE_DIR, file))) throw new Error(`${file} は fixtures にもある（どちらを使うか決まらない）`);
  let out = bytes;
  if (typeof bytes === "string" && 五列の行に(bytes).直した.length) {
    if (!seedId) throw new Error(`${file}: 7つの値のデータ行を5列に直すが、注記を残すシードIDが渡されていない`);
    out = 五列に直す(seedId, file, bytes);
  }
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  fs.writeFileSync(path.join(RUNTIME_DIR, m0333印(file)), out);
}

/** 画面の「雛形ファイルダウンロード」で得た雛形の見出し行（列名の並び） */
export async function templateHeader(page: Page, seedId: string): Promise<string[]> {
  const upload = new HighPriceCsvUploadPage(page, "セール用高額商品価格変更");
  await upload.open();
  const rows = parseCsv(decodeCsvBytes(await downloadedBytes(await upload.downloadTemplate())));
  if (rows.length !== 1 || rows[0].length === 0) throw new Error(`${seedId}: 雛形が見出し行1行だけでない: ${JSON.stringify(rows)}`);
  reportSeedIssue(seedId, `画面の雛形の見出し行は「${rows[0].join(",")}」（${rows[0].length}列）。正本の「7列」と違う（記録の裁定案）`);
  return rows[0];
}

/** シード表の状態・属性に、書かれた文字列がそのままあること（書き写しの誤りを止める） */
export function expectInSeed(seedId: string, parts: string[]): void {
  const text = getSeed(seedId)["状態・属性"];
  for (const p of parts) if (!text.includes(p)) throw new Error(`${seedId}: シード表の状態・属性に「${p}」が無い`);
}

/** シード表の状態・属性の「<ファイル名>=<データ行>」のデータ行（次の「／」まで） */
export function dataRowInSeed(seedId: string, file: string): string {
  const text = getSeed(seedId)["状態・属性"];
  const m = new RegExp(`${file.replace(/[.]/g, "\\.")}=([^／]+)`).exec(text);
  if (!m) throw new Error(`${seedId}: シード表の状態・属性に ${file} のデータ行が無い`);
  return m[1];
}

/**
 * 商品コード（＝高額商品コード）は正本の決め打ちの値。開発環境には前の実行の商品（在庫の記録が付いて消せないことがある）や、ほかの方が登録した
 * 同じ商品コードの商品が残り得るので、実行ごとの印を付けた商品コードで作る（lib/run_marker.ts の rc。ケースは商品コードの値そのものを確かめない）。
 * 取込ファイルのデータ行の商品コードにも同じ値を使う。
 */
const offCode = (n: string): string => rc(`HP-OFF-01-${n}`);

/** M03-33 の通常（セール外）の高額商品。基準価格1500・販売価格1500・買取価格600・セールなし・高額商品コード＝商品コード */
async function offProduct(page: Page, seedId: string, n: string, notes: Notes, 帯URL?: string): Promise<void> {
  const code = offCode(n);
  expectInSeed(seedId, [`商品コード=HP-OFF-01-${n}`, "基準価格1500", "販売価格1500", "買取価格600", "セール無効", ...(帯URL ? [`帯URL=${帯URL}`] : [])]);
  await createHighPriceGoods(page, seedId, {
    商品コード: code, 商品名: `M0333-${n}`,
    CSV: { 基準価格: "1500", 販売価格: "1500", 買取価格: "600" },
    規格: { 高額商品コード: code, セール: false, 基準価格: "1500", 販売価格: "1500", 買取価格: "600", ...(帯URL ? { 帯URL } : {}) },
  }, { 商品ID: `〔商品ID-M0333-${n}〕`, 商品規格ID: `〔商品規格ID-M0333-${n}〕` }, notes);
}

export type FileMaker = (page: Page, seedId: string) => Promise<string>;

/** 商品と取込ファイルを作り、CSVインポート履歴に同じファイル名の行が無いことを確かめる */
export async function branchSeed(browser: Browser, seedId: string, n: string, notes: Notes, makeFile: FileMaker, 帯URL?: string): Promise<void> {
  await withAdminSession(browser, M0333_ADMIN, async (page) => {
    const file = await makeFile(page, seedId);
    await expectNoSameNameHistory(page, "セール用高額商品価格変更", seedId, m0333印(file));
    await offProduct(page, seedId, n, notes, 帯URL);
    reportSeedIssue(seedId, `同名取込履歴0件: 画面のCSVインポート履歴に ${m0333印(file)}（正本の ${file} に実行の印を付けた名前）の行が無いことを確かめた`);
  });
}

/** 雛形の見出し行の下に、正本のデータ行を1行入れた UTF-8・カンマ区切りのファイル（LF・末尾改行1つ） */
export function headerPlusRow(file: string, row: string): FileMaker {
  return async (page, seedId) => {
    const header = await templateHeader(page, seedId);
    writeRuntime(file, `${csvLine(header)}\n${row}\n`, seedId);
    return file;
  };
}

defineSeed("S-M03-33-BRANCH-006", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => {
  // 「商品コードHP-OFF-01-006・販売価格1500・買取価格600・セールフラグ0・帯URLは空・タグ(ID)は空・スマレジ連携フラグ0のデータ行」
  //  （状態・属性「帯URLを空、他の値をHP-OFF-01-006,1500,600,0,タグ空,0とする」）。値の並びは正本の他のデータ行（off_on-001.csv など）と同じ
  expectInSeed(seed.シードID, ["belt_empty-006.csvは帯URLを空、他の値をHP-OFF-01-006,1500,600,0,タグ空,0とする"]);
  await branchSeed(browser, seed.シードID, "006", notes, headerPlusRow("belt_empty-006.csv", `${offCode("006")},1500,600,0,,,0`), "https://before.example/");
});

defineSeed("S-M03-33-BRANCH-029", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => {
  expectInSeed(seed.シードID, ["empty-029.csv=0バイト"]);
  await branchSeed(browser, seed.シードID, "029", notes, async () => {
    const p = path.join(FIXTURE_DIR, "empty-029.csv");
    if (!fs.existsSync(p) || fs.statSync(p).size !== 0) throw new Error(`${seed.シードID}: ${p} が 0バイトのファイルでない`);
    return "empty-029.csv";
  });
});

defineSeed("S-M03-33-BRANCH-030", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => {
  expectInSeed(seed.シードID, ["header_only-030.csv=正しい7列ヘッダだけ"]);
  await branchSeed(browser, seed.シードID, "030", notes, async (page, seedId) => {
    const header = await templateHeader(page, seedId);
    writeRuntime("header_only-030.csv", `${csvLine(header)}\n`);
    reportSeedIssue(seedId, `header_only-030.csv: 正本の「正しい7列ヘッダ」は、画面の雛形の見出し行（${header.length}列）で作った`);
    return "header_only-030.csv";
  });
});

/** off_on-<n>.csv: 雛形の見出し行の下に、状態・属性に書いた off_on-<n>.csv のデータ行をそのまま入れる */
async function offOnSeed(browser: Browser, seedId: string, n: string, notes: Notes): Promise<void> {
  const file = `off_on-${n}.csv`;
  const row = dataRowInSeed(seedId, file);
  if (row !== `HP-OFF-01-${n},1200,700,1,https://replace-dev.hareruyamtg.com:8443/new,"2,3",1`) throw new Error(`${seedId}: ${file} のデータ行の読み取りが想定と違う: ${row}`);
  await branchSeed(browser, seedId, n, notes, headerPlusRow(file, row.replace(`HP-OFF-01-${n}`, offCode(n))));
}

defineSeed("S-M03-33-BRANCH-046", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => { await offOnSeed(browser, seed.シードID, "046", notes); });
defineSeed("S-M03-33-BRANCH-047", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => { await offOnSeed(browser, seed.シードID, "047", notes); });

defineSeed("S-M03-33-BRANCH-048", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => {
  expectInSeed(seed.シードID, ["invalid-048.pngは画像として有効なPNG"]);
  await branchSeed(browser, seed.シードID, "048", notes, async () => {
    writeRuntime("invalid-048.png", onePixelPng());
    return "invalid-048.png";
  });
});

// ---- 価格履歴（009〜012。2026-11-14 追加） ----
// 商品は画面（グッズ商品CSV登録・商品規格の登録）で作る。商品規格を登録すると、そのときの価格履歴が1件できて、消す画面が無いので、
// シード表の「価格履歴0件」は、E2E が作った商品規格の価格履歴の行だけを DB で消して作る（db/m03_30_x.ts の 価格履歴を消す・lib/db_write.ts。
// 依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。商品コードには実行ごとの印を付ける（ほかの BRANCH と同じ）。

const histCode = (kind: string, n: string): string => rc(`HP-HIST-${kind}-${n}`);

/** 価格履歴のケースの取込ファイルの見出し（画面の雛形と同じ5列） */
const 五列の見出し = ["商品コード", "販売価格", "セールフラグ", "帯URL", "タグ(ID)"];

/**
 * 価格履歴のケース（009〜012）の取込ファイル。シード表のデータ行は7列（商品コード・販売価格・買取価格・セールフラグ・帯URL・タグ(ID)・スマレジ連携フラグ）で、
 * 画面の雛形の5列と合わず取り込めなかった（ECCUBE_HARERUYA-4071）。4071 の回答（2026-12-02）は「正しいフォーマットは5列（商品コード・販売価格・
 * セールフラグ・帯URL・タグ(ID)）。設計書の買取価格・スマレジ連携フラグの記述は ECCUBE_HARERUYA-3720 で削除済み。5列にした形で再確認を」。
 * そこで、雛形が5列のときだけ、データ行から買取価格（3列目）とスマレジ連携フラグ（7列目）を除いた5列で作る（依頼者 2026-12-10「残りの19件を進めて」）。
 */
async function historyFile(page: Page, seedId: string, file: string, row7: string): Promise<void> {
  const header = await templateHeader(page, seedId);
  if (header.join(",") !== 五列の見出し.join(",")) throw new Error(`${seedId}: 雛形の見出し行が5列（${五列の見出し.join(",")}）でない: ${header.join(",")}`);
  const v = row7.split(",");
  if (v.length !== 7) throw new Error(`${seedId}: シード表の ${file} のデータ行が7列でない: ${row7}`);
  const row5 = [v[0], v[1], v[3], v[4], v[5]];
  writeRuntime(file, `${csvLine(header)}\n${csvLine(row5)}\n`);
  reportSeedIssue(seedId, `${file} は、シード表のデータ行（7列）から買取価格「${v[2]}」・スマレジ連携フラグ「${v[6]}」を除いた5列（${row5.join(",")}）で作った（ECCUBE_HARERUYA-4071 の回答 2026-12-02：正しいフォーマットは5列）`);
}

async function historySeed(browser: Browser, seedId: string, kind: string, n: string, notes: Notes, sale: boolean): Promise<void> {
  const file = `history_${{ S: "sell", B: "buy", BOTH: "both", NONE: "none" }[kind]}-${n}.csv`;
  const row = dataRowInSeed(seedId, file);
  const code = histCode(kind, n);
  const 販売価格 = sale ? "1000" : "1500";
  expectInSeed(seedId, [`商品コード=HP-HIST-${kind}-${n}`, "基準価格1500", `販売価格${販売価格}`, "買取価格600", sale ? "セール有効" : "セール無効", "価格履歴0件"]);
  await withAdminSession(browser, M0333_ADMIN, async (page) => {
    await historyFile(page, seedId, file, row.replace(`HP-HIST-${kind}-${n}`, code).replace(/空/g, ""));
    await expectNoSameNameHistory(page, "セール用高額商品価格変更", seedId, m0333印(file));
    await createHighPriceGoods(page, seedId, {
      商品コード: code, 商品名: `M0333-${n}`,
      CSV: { 基準価格: "1500", 販売価格: 販売価格, 買取価格: "600" },
      規格: { 高額商品コード: code, セール: sale, 基準価格: "1500", 販売価格: 販売価格, 買取価格: "600" },
    }, { 商品ID: `〔商品ID-M0333-${n}〕`, 商品規格ID: `〔商品規格ID-M0333-${n}〕` }, notes);
  });
  const n消 = 価格履歴を消す(seedId, [{ 商品規格ID: notes.get(`〔商品規格ID-M0333-${n}〕`), 商品コード: code }]);
  reportSeedIssue(seedId, `価格履歴0件: 商品規格を画面で登録するとできる価格履歴（${n消} 件）を、E2E が作ったこの商品規格の分だけ DB で消した（lib/db_write.ts）。` +
    `取込ファイルは画面の雛形の見出し行の下に、シード表のデータ行（「空」は空の値・商品コードは実行の印つき）から買取価格・スマレジ連携フラグを除いた5列を入れた（ECCUBE_HARERUYA-4071 の回答）。同名取込履歴0件は、実行の印を付けたファイル名（${m0333印(file)}）で画面のCSVインポート履歴で確かめた`);
}

defineSeed("S-M03-33-HISTORY-PRODUCTS-009", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => { await historySeed(browser, seed.シードID, "S", "009", notes, true); });
defineSeed("S-M03-33-HISTORY-PRODUCTS-010", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => { await historySeed(browser, seed.シードID, "B", "010", notes, true); });
defineSeed("S-M03-33-HISTORY-PRODUCTS-011", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => { await historySeed(browser, seed.シードID, "BOTH", "011", notes, true); });
defineSeed("S-M03-33-HISTORY-PRODUCTS-012", { needs: ["S-M03-33-ADM"] }, async ({ browser, seed, notes }) => { await historySeed(browser, seed.シードID, "NONE", "012", notes, false); });
