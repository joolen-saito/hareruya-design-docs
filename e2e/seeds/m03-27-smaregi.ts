/**
 * M03-27 グッズ商品CSV登録のうち、スマレジ連携フラグ=1 の行のケース（023・024・025・033・034・054・067・081・085・088・092）の画面シード。
 * 023 は 2026-12-10 依頼者「残りの19件を進めて」で足した（項目表 IT-M03-27-017）。
 * 正本: cases/M03-27_seed_data.tsv。依頼者決定 2026-11-24「スマレジ試験環境を使う」、2026-12-07「スマレジの行はおすすめで進める」
 * （E2E の資格情報を開発環境のアプリの値にそろえ、スマレジの行を見直した。記録 review/smaregi_rows_2026-12-07.md）。
 *
 * 作り方（シード表の投入方法の順）:
 * 1. グッズ商品CSV登録画面で、印つきの商品コードの1行の CSV を取り込む（スマレジ連携フラグ=1 の行は、取込のあとアプリがスマレジ試験環境へ商品を登録する）。
 * 2. スマレジの商品ID が規格に入るまで待つ（連携フラグ=1 の商品）。
 * 3. ケースごとの整え（034 の買取価格の取込・085 のセールフラグ・024/088 のスマレジの在庫・092 の EC-CUBE の在庫）。
 * 4. ケースの取込ファイルを作る。
 *
 * シードでの解釈（reportSeedIssue とケースの「正本の外の補い」に残す）:
 * - 商品コード・商品名・取込のファイル名・スマレジ商品コードには実行の印を付ける（2026-10-28 案A）。正本の決まった値（GOODS-OLD-001-033・900000000002033 など）は
 *   前の回の商品やスマレジの商品と重ならないよう印を付けた値で作り、ケースの文の値も同じく読む。「該当する商品があれば削除する」「スマレジの管理画面で削除する」は行わず、
 *   印つきの値の商品が無いことを DB で確かめる（消す操作はしない）。
 * - 部門ID（正本 123456789012）は開発環境に無いので、スマレジ試験環境に部門がある開発環境の部門「ショーケースシングル」に読み替える。
 * - 「価格履歴を0件にする（DB で削除）」「取込履歴を0件にする（DB で削除）」は行わない（E2E の行でも消す操作はしない）。ケースは価格履歴の件数を取込の前後の差で、
 *   取込履歴をこの回の印つきのファイル名の件数で読む。
 * - 「スマレジ試験環境の管理画面で在庫を1にする」（024・088）は行えない（E2E の資格情報に在庫を書き換える範囲が無く、アプリは商品を在庫管理対象外でスマレジへ登録する）。
 *   取込が見るのは EC-CUBE 側の、EC-CUBE 以外の在庫場所の在庫（アプリの作り）なので、EC-CUBE の店舗ID 1・在庫区分スマレジの在庫を在庫編集と承認で1にする。
 * - 原価単価（034 の 50）は商品規格に持つ欄が無く、取込は原価単価を規格に入れない（M03-30 と同じ）。取込ファイルに書くだけで DB へは設定しない。
 * - 規格画像（S-M03-27-IMAGE）はサーバーの画像の置き場へファイルを置けない。使う 033 の期待結果は価格履歴だけなので、取込ファイルの規格画像の列は空にする。
 */
import { Browser, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import * as a0101 from "../db/a01_01_smaregi";
import { 所属がある } from "../db/m04_21_x";
import { 規格コードのグッズ, グッズの取込履歴, 商品名のグッズ } from "../db/m03_27_b";
import * as db from "../db/m03_27_smaregi";
import { Notes } from "../lib/notes";
import * as smaregiApi from "../lib/smaregi_api";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { topMessages } from "../pages/admin/m03_21_shelf_number";
import { CsvUploadPage } from "../pages/admin/m03_26_card_csv_upload";
import { ClassEditPage } from "../pages/admin/m03_09_class_edit";
import { approveOne, fillStockEdit, searchApprovals, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { StockListPage } from "../pages/admin/stock_edit";
import { M0327_ADMIN } from "./m03-27";
import { CSVを書く, ファイル名, 既存の行 } from "./m03-27-b";
import { 人, 人の, 管理者を用意する, 試験所属 } from "./m04-21-q";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** S-M03-27-QB-ADM の2名（ログインIDは実行をまたいで同じ印つきの値。開発環境の手動テストのメンバーと重ならないように） */
export const QB試験管理者: 人 = 人の(rcFixed("m0327qb-admin").toLowerCase(), rcFixed("M03-27QB試験管理者"), "Passw0rd-M0327QB");
export const QB承認者: 人 = 人の(rcFixed("m0327qb-approver").toLowerCase(), rcFixed("M03-27QB承認者"), "Passw0rd-M0327QB");

/** 正本の部門ID 123456789012 の読み替え先 */
export const 読み替えの部門名 = "ショーケースシングル";

export type 作った商品 = { 商品ID: string; 規格ID: string; 商品コード: string; スマレジ商品コード: string; スマレジ商品ID: string };
const 作った = new Map<string, 作った商品>();
export function 作った商品の(号: string): 作った商品 {
  const v = 作った.get(号);
  if (!v) throw new Error(`M03-27 の ${号} の商品はまだ作っていない`);
  return v;
}
/** スマレジ商品コード（正本の 900000000007024 などの読み替え。スマレジの契約の中で重ならないよう実行の印つき） */
export const スマレジ商品コード = (号: string): string => `M0327${号}${RUN_MARK}`.slice(0, 20);

// ---------------------------------------------------------------- 共通

defineSeed("S-M03-27-QB-ADM", async ({ browser, seed }) => {
  if (!所属がある(試験所属)) throw new Error(`所属のマスタに「${試験所属}」が無い（所属は足さない）`);
  for (const p of [QB試験管理者, QB承認者]) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => { await 管理者を用意する(page, p, "1"); });
    await withAdminSession(browser, p.account, async () => undefined);
  }
  reportSeedIssue(seed.シードID, `${QB試験管理者.名前}（${QB試験管理者.account.loginId}）と ${QB承認者.名前}（${QB承認者.account.loginId}）をメンバー管理で登録した（あれば使う）。ログインIDは開発環境の手動テストのメンバーと重ならないよう印つき（案A）。権限はシステム管理者（在庫編集と承認ができる）、所属店舗・デフォルト検索表示店舗・編集可能店舗は店舗ID 1、所属は既存の「${試験所属}」`);
});

defineSeed("S-M03-27-IMAGE", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "規格画像のファイル（img/goods/L/UGD/11552.jpg）はサーバーの画像の置き場へ置けない（E2E からサーバーへ書かない）。使うケース（033）の期待結果は価格履歴だけなので、取込ファイルの規格画像の列は空にした");
});

/** 準備の取込（画面）。成功の表示が出てエラーが無いことを確かめる */
async function 準備の取込(browser: Browser, seedId: string, 正本のファイル名: string, 場所: string): Promise<void> {
  await withAdminSession(browser, M0327_ADMIN, async (page) => {
    const up = new CsvUploadPage(page, "グッズ商品");
    await up.open();
    await up.choose(場所);
    const r = await up.pressUpload();
    if (!r || !r.sent) throw new Error(`${seedId}: 準備の取込の要求が送られない`);
    const m = await topMessages(page);
    if (m.エラー.length || !m.成功.length) throw new Error(`${seedId}: 準備の取込（${ファイル名(正本のファイル名)}）が成功しない: 成功「${m.成功.join(" / ")}」・エラー「${m.エラー.join(" / ")}」`);
  });
}

/** 連携フラグ=1 の規格に、スマレジの商品ID が入るまで待つ（最長3分。登録の処理が失敗したら投げる） */
async function スマレジの商品IDを待つ(seedId: string, 商品コード: string): Promise<a0101.規格> {
  const start = Date.now();
  for (;;) {
    const k = a0101.規格の(商品コード);
    if (k.スマレジ商品ID) return k;
    const 失敗 = a0101.商品の連携の処理(k.商品規格ID).filter((j) => j.状態 === "failed");
    if (失敗.length) throw new Error(`${seedId}: ${商品コード} のスマレジへの商品の登録が失敗した: ${JSON.stringify(失敗)}`);
    if (Date.now() - start > 180_000) throw new Error(`${seedId}: ${商品コード} のスマレジ商品ID が 180 秒たっても入らない（処理: ${JSON.stringify(a0101.商品の連携の処理(k.商品規格ID))}）`);
    await sleep(3000);
  }
}

/** 在庫編集（入庫/その他）を QB試験管理者が登録し、QB承認者が承認する（入庫の前の在庫は0） */
async function 入庫して承認する(browser: Browser, seedId: string, v: { 商品コード: string; 在庫区分: "EC-CUBE" | "スマレジ"; 数: number; 単価: number }, issue: (m: string) => void): Promise<void> {
  let 本店名 = "";
  await withAdminSession(browser, QB試験管理者.account, async (page) => {
    page.setDefaultTimeout(120_000);
    本店名 = await new StockListPage(page).shopNameById("1");
    const list = await searchStockByCode(page, { 商品コード: v.商品コード, 店舗: 本店名, 在庫区分: v.在庫区分 });
    const row = list.row(v.商品コード, 本店名, v.在庫区分);
    await expect(row, `${seedId}: 在庫検索一覧の ${本店名}・${v.在庫区分} の行は1件`).toHaveCount(1);
    expect(await stockInRow(row), `${seedId}: 入庫の前の ${本店名}・${v.在庫区分} の在庫`).toBe(0);
    await row.locator("td.col-name a").click();
    await expect(page.locator("form#stock_approval_form"), `${seedId}: 在庫編集の画面`).toBeVisible({ timeout: 90_000 });
    await page.waitForLoadState("load");
    await fillStockEdit(page, { 在庫変動区分: "入庫/その他", 在庫変動理由: "試験データ", 在庫増減数: String(v.数), 仕入単価: String(v.単価), 承認通知先: QB承認者.名前 });
    await submitStockEdit(page, `${seedId} の在庫編集（${v.在庫区分}・入庫${v.数}）`, issue);
  });
  await withAdminSession(browser, QB承認者.account, async (page) => {
    page.setDefaultTimeout(180_000);
    await searchApprovals(page, { 店舗: 本店名, 登録者: QB試験管理者.名前 });
    await approveOne(page, "在庫編集", `${seedId} の在庫編集の承認`, issue);
  });
  const k = a0101.規格の(v.商品コード);
  const s = a0101.本店の在庫(k.商品規格ID, v.在庫区分);
  if (s.在庫 !== v.数) throw new Error(`${seedId}: 承認のあとの店舗ID 1・在庫区分${v.在庫区分}の在庫が ${s.在庫}（${v.数} のはず）`);
  issue(`${seedId}: ${v.商品コード} の店舗ID 1（${本店名}）・在庫区分${v.在庫区分}の在庫${v.数}は、${QB試験管理者.名前} が在庫編集（入庫/その他・在庫増減数${v.数}・仕入単価${v.単価}）を登録し、${QB承認者.名前} が承認して作った`);
}

// ---------------------------------------------------------------- ケースごと

type 定め = {
  seedId: string;
  号: string;
  /** 正本の商品コード・商品名 */
  コード: string; 名日: string; 名英: string;
  /** 準備の取込の行の値（既存の行への上書き） */
  値: Record<string, string>;
  /** 連携フラグ=1 で登録する（スマレジ商品コードを入れる） */
  連携: boolean;
  /** 準備の取込のあとに整える */
  整える?: (browser: Browser, p: 作った商品, issue: (m: string) => void) => Promise<void>;
  /** ケースの取込ファイル（正本のファイル名と、上書きする値。商品ID は控えた値を入れる） */
  ファイル: { 名前: string; 値: Record<string, string> }[];
  /** 控える呼び名（〔商品ID-M0327-024〕など） */
  控え?: string;
  /** 準備の取込をしない（新規登録のケース） */
  新規?: boolean;
};

function 行(d: 定め, 部門: string, extra: Record<string, string> = {}): Record<string, string> {
  return 既存の行(d.コード, d.名日, d.名英, {
    ...(d.連携 ? { "スマレジ連携フラグ": "1", "スマレジ商品コード": スマレジ商品コード(d.号), "部門ID": 部門 } : {}),
    ...d.値, ...extra,
  });
}

function 定める(d: 定め): void {
  const needs = ["S-M03-27-ADM", "S-M03-27-MASTER", ...(d.整える ? ["S-M03-27-QB-ADM"] : [])];
  defineSeed(d.seedId, { needs }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(d.seedId, m);
    const 部門 = db.部門の番号(読み替えの部門名);
    const コード = rc(d.コード);
    // 印つきの値の商品・取込履歴が無いこと（消す操作はしない）
    if (規格コードのグッズ(コード).length) throw new Error(`${d.seedId}: 商品コード「${コード}」の商品がある（無いはず）`);
    if (商品名のグッズ(rc(d.名日)).length) throw new Error(`${d.seedId}: 商品名「${rc(d.名日)}」の商品がある（無いはず）`);
    for (const f of [`m0327-${d.号}-base.csv`, ...d.ファイル.map((x) => x.名前)]) {
      const n = グッズの取込履歴(ファイル名(f));
      if (n) throw new Error(`${d.seedId}: ${ファイル名(f)} の取込履歴が ${n} 件ある（0件のはず）`);
    }
    if (d.連携) issue(`${d.seedId}: スマレジ商品コード（正本の決まった値）は、スマレジの契約の中で重ならないよう実行の印つきの「${スマレジ商品コード(d.号)}」で作った。部門ID（正本 123456789012）は開発環境に無いので、スマレジ試験環境に部門がある「${読み替えの部門名}」（${部門}）に読み替えた`);
    if (d.新規) {
      for (const f of d.ファイル) await CSVを書く(browser, f.名前, [行(d, 部門, f.値)]);
      issue(`${d.seedId}: 商品コード「${コード}」の商品は0件（DB で確かめた。消す操作はしない）。取込ファイル ${d.ファイル.map((f) => ファイル名(f.名前)).join("・")} を作った`);
      return;
    }
    const base = `m0327-${d.号}-base.csv`;
    const 場所 = await CSVを書く(browser, base, [行(d, 部門)]);
    await 準備の取込(browser, d.seedId, base, 場所);
    const g = 規格コードのグッズ(コード);
    if (g.length !== 1) throw new Error(`${d.seedId}: 準備の取込のあと、商品コード「${コード}」の規格が ${g.length} 件（1件のはず）`);
    const p: 作った商品 = { 商品ID: g[0].商品ID, 規格ID: g[0].規格ID, 商品コード: コード, スマレジ商品コード: d.連携 ? スマレジ商品コード(d.号) : "", スマレジ商品ID: "" };
    if (d.連携) {
      const k = await スマレジの商品IDを待つ(d.seedId, コード);
      p.スマレジ商品ID = k.スマレジ商品ID;
      issue(`${d.seedId}: 準備の取込（${ファイル名(base)}・スマレジ連携フラグ1）のあと、アプリがスマレジ試験環境へ商品を登録した（スマレジの商品ID ${p.スマレジ商品ID}）`);
    }
    if (d.整える) await d.整える(browser, p, issue);
    for (const f of d.ファイル) await CSVを書く(browser, f.名前, [行(d, 部門, { "商品ID": p.商品ID, ...f.値 })]);
    if (d.控え) notes.set(d.控え, p.商品ID);
    作った.set(d.号, p);
    issue(`${d.seedId}: 準備の取込（${ファイル名(base)}）は取込履歴を残す。正本の「取込履歴・価格履歴を0件にする（DB で削除）」は行わず、ケースは取込履歴をケースのファイル（${d.ファイル.map((f) => ファイル名(f.名前)).join("・")}）の件数で、価格履歴を取込の前後の差で読む`);
  });
}

const 共通の値 = { "サイズ": "200", "重量": "148", "商品カテゴリ(ID)": "2", "購入グループ名称": "通常商品" };

/** 023 の変更先のスマレジ商品コード（正本 900000000003。スマレジ試験環境に無いことを確かめた、実行の印つきの値） */
export const 変更先のスマレジ商品コード = (号: string): string => `M0327${号}X${RUN_MARK}`.slice(0, 20);

定める({
  seedId: "S-M03-27-CASE-023", 号: "023", コード: "GOODS-OLD-001-023", 名日: "更新前グッズ-023", 名英: "Before Goods-023", 連携: true,
  値: { ...共通の値, "基準価格": "300", "販売価格": "300", "買取価格": "15" }, 控え: "〔商品ID-M0327-023〕",
  整える: async (_browser, p, issue) => {
    // 正本④: 変更先コード（900000000003）の商品がスマレジ試験環境に0件。削除は行わず、印つきの値の商品が無いことを API で確かめる
    const c = 変更先のスマレジ商品コード("023");
    const n = (await smaregiApi.商品コードの商品(c)).length;
    if (n) throw new Error(`S-M03-27-CASE-023: スマレジ試験環境に変更先のスマレジ商品コード「${c}」の商品が ${n} 件ある（0件のはず）`);
    issue(`S-M03-27-CASE-023: 変更先のスマレジ商品コード（正本 900000000003）は実行の印つきの「${c}」で読み、スマレジ試験環境に0件であることを API（pos.products）で確かめた（管理画面での検索・削除は行わない）。` +
      `現在のスマレジ商品コード（正本 900000000002）は「${p.スマレジ商品コード}」`);
  },
  ファイル: [{ 名前: "smart-update-missing-023.csv", 値: { "スマレジ商品コード": 変更先のスマレジ商品コード("023") } }],
});
定める({
  seedId: "S-M03-27-CASE-024", 号: "024", コード: "GOODS-SMARTSTOCK-001-024", 名日: "更新前グッズ-024", 名英: "Before Goods-024", 連携: true,
  値: { ...共通の値, "基準価格": "300", "販売価格": "300", "買取価格": "15" }, 控え: "〔商品ID-M0327-024〕",
  整える: async (browser, p, issue) => {
    await 入庫して承認する(browser, "S-M03-27-CASE-024", { 商品コード: p.商品コード, 在庫区分: "スマレジ", 数: 1, 単価: 15 }, issue);
    issue("S-M03-27-CASE-024: 正本の「スマレジ試験環境の管理画面で在庫を1にする」は行えない（在庫を書き換える範囲が無い・在庫管理対象外で登録される）。取込が見る EC-CUBE 側の在庫区分スマレジの在庫を1にした");
  },
  ファイル: [{ 名前: "flag-off-stock-024.csv", 値: { "スマレジ連携フラグ": "0" } }],
});
定める({
  seedId: "S-M03-27-CASE-025", 号: "025", コード: "GOODS-NOSTOCK-001-025", 名日: "更新前グッズ-025", 名英: "Before Goods-025", 連携: true,
  値: { ...共通の値, "基準価格": "300", "販売価格": "300", "買取価格": "15" }, 控え: "〔商品ID-M0327-025〕",
  ファイル: [{ 名前: "flag-off-025.csv", 値: { "スマレジ連携フラグ": "0" } }],
});
定める({
  seedId: "S-M03-27-CASE-033", 号: "033", コード: "GOODS-OLD-001-033", 名日: "更新前グッズ-033", 名英: "Before Goods-033", 連携: true,
  値: { ...共通の値, "基準価格": "100", "販売価格": "100", "買取価格": "40" }, 控え: "〔商品ID-M0327-033〕",
  ファイル: [{ 名前: "update-full-033.csv", 値: { "基準価格": "400", "販売価格": "15", "買取価格": "15" } }],
});
定める({
  seedId: "S-M03-27-CASE-034", 号: "034", コード: "GOODS-OLD-001-034", 名日: "更新前グッズ-034", 名英: "Before Goods-034", 連携: true,
  値: { ...共通の値, "基準価格": "100", "販売価格": "100", "買取価格": "30" }, 控え: "〔商品ID-M0327-034〕",
  整える: async (browser, p, issue) => {
    // 正本④: 買取価格=40 の取込で、基準価格100・販売価格100・買取価格40・価格履歴2件にする
    const 部門 = db.部門の番号(読み替えの部門名);
    const 場所 = await CSVを書く(browser, "m0327-034-price.csv", [既存の行("GOODS-OLD-001-034", "更新前グッズ-034", "Before Goods-034", {
      ...共通の値, "基準価格": "100", "販売価格": "100", "買取価格": "40", "スマレジ連携フラグ": "1", "スマレジ商品コード": スマレジ商品コード("034"), "部門ID": 部門, "商品ID": p.商品ID,
    })]);
    await 準備の取込(browser, "S-M03-27-CASE-034", "m0327-034-price.csv", 場所);
    const n = db.価格履歴の件数(p.規格ID);
    issue(`S-M03-27-CASE-034: 買取価格40 の取込（${ファイル名("m0327-034-price.csv")}）で、基準価格100・販売価格100・買取価格40 にした（価格履歴 ${n} 件。正本の2件）。原価単価50 は商品規格に持つ欄が無く DB へは設定しない（取込ファイルに書くだけ）`);
  },
  ファイル: [{ 名前: "unchanged-price-034.csv", 値: { "基準価格": "100", "販売価格": "100", "買取価格": "40", "原価単価": "50" } }],
});
定める({
  seedId: "S-M03-27-CASE-054", 号: "054", コード: "GOODS-OLD-001-054", 名日: "更新前グッズ-054", 名英: "Before Goods-054", 連携: true,
  値: { ...共通の値, "基準価格": "100", "販売価格": "100", "買取価格": "40" }, 控え: "〔商品ID-M0327-054〕",
  ファイル: [{ 名前: "price-over-054.csv", 値: { "買取価格": "101" } }, { 名前: "price-equal-054.csv", 値: { "買取価格": "100" } }],
});
定める({
  seedId: "S-M03-27-LINKOFF-067", 号: "067", コード: "M0327-067-CODE", 名日: "連携OFF高額-M0327-067", 名英: "M0327-067-LinkOff", 連携: false, 新規: true,
  値: { ...共通の値, "基準価格": "500", "販売価格": "500", "買取価格": "15", "原価単価": "300", "スマレジ連携フラグ": "0", "スマレジ商品コード": "", "部門ID": "" },
  ファイル: [{ 名前: "m0327-067-linkoff.csv", 値: {} }],
});
定める({
  seedId: "S-M03-27-CBNEW-081", 号: "081", コード: "M0327-CB081", 名日: "M0327CB081新規グッズ", 名英: "M0327CB081 New Goods", 連携: true, 新規: true,
  値: { ...共通の値, "基準価格": "600", "販売価格": "100", "買取価格": "50", "原価単価": "300" },
  ファイル: [{ 名前: "m0327-081-new.csv", 値: {} }],
});
定める({
  seedId: "S-M03-27-CBSALE-085", 号: "085", コード: "M0327-CB085", 名日: "M0327CB085更新前グッズ", 名英: "M0327CB085 Before Goods", 連携: true,
  値: { ...共通の値, "基準価格": "200", "販売価格": "200", "買取価格": "40", "原価単価": "300" }, 控え: "〔商品ID-M0327-085〕",
  整える: async (browser, p, issue) => {
    // 正本④: 商品規格登録画面で、セールフラグにチェックを付け、販売価格150 にして「商品規格を登録」
    await withAdminSession(browser, M0327_ADMIN, async (page) => {
      const c = new ClassEditPage(page);
      await c.編集で開く(p.商品ID, p.規格ID);
      await c.セールフラグ.check();
      await c.販売価格.fill("150");
      const r = await c.登録を押す();
      if (!r.転送があった) throw new Error(`S-M03-27-CBSALE-085: 商品規格の登録（セールフラグ・販売価格150）が保存されない（${r.URL}）`);
    });
    const g = 規格コードのグッズ(p.商品コード)[0];
    if (!g?.セール || g.販売価格 !== 150 || g.基準価格 !== 200 || g.買取価格 !== 40) throw new Error(`S-M03-27-CBSALE-085: 商品規格の登録のあとが セール${g?.セール}・基準価格${g?.基準価格}・販売価格${g?.販売価格}・買取価格${g?.買取価格}（セール有効・200・150・40 のはず）`);
    issue("S-M03-27-CBSALE-085: 商品規格登録画面で、セールフラグを有効・販売価格150 にして登録した（基準価格200・買取価格40 のまま）");
  },
  ファイル: [{ 名前: "m0327-085-update.csv", 値: { "商品公開ステータス": "2", "基準価格": "200", "販売価格": "999", "買取価格": "40" } }],
});
定める({
  seedId: "S-M03-27-CBSMSTK-088", 号: "088", コード: "M0327-CB088", 名日: "M0327CB088更新前グッズ", 名英: "M0327CB088 Before Goods", 連携: true,
  値: { ...共通の値, "基準価格": "200", "販売価格": "200", "買取価格": "40", "原価単価": "300" }, 控え: "〔商品ID-M0327-088〕",
  整える: async (browser, p, issue) => {
    await 入庫して承認する(browser, "S-M03-27-CBSMSTK-088", { 商品コード: p.商品コード, 在庫区分: "スマレジ", 数: 1, 単価: 40 }, issue);
    issue("S-M03-27-CBSMSTK-088: 正本の「スマレジ試験環境の管理画面で在庫を1にする」は行えない（在庫を書き換える範囲が無い・在庫管理対象外で登録される）。EC-CUBE 側の在庫区分スマレジの在庫を1にした");
  },
  ファイル: [{ 名前: "m0327-088-update.csv", 値: { "商品公開ステータス": "1" } }],
});
定める({
  seedId: "S-M03-27-CBPRICE-092", 号: "092", コード: "M0327-CB092", 名日: "M0327CB092更新前グッズ", 名英: "M0327CB092 Before Goods", 連携: true,
  値: { ...共通の値, "基準価格": "300", "販売価格": "300", "買取価格": "50", "原価単価": "300" }, 控え: "〔商品ID-M0327-092〕",
  整える: async (browser, p, issue) => {
    await 入庫して承認する(browser, "S-M03-27-CBPRICE-092", { 商品コード: p.商品コード, 在庫区分: "EC-CUBE", 数: 2, 単価: 50 }, issue);
  },
  ファイル: [{ 名前: "m0327-092-update.csv", 値: { "商品公開ステータス": "1", "基準価格": "500", "販売価格": "300", "買取価格": "50" } }],
});

/** ケースで使う: 取込の前の控え（価格履歴の件数） */
export function 取込前の価格履歴(notes: Notes, 号: string): number {
  const n = db.価格履歴の件数(作った商品の(号).規格ID);
  notes.set(`〔取込前の価格履歴の件数-M0327-${号}〕`, String(n));
  return n;
}
