/**
 * M03-30 基準価格変更CSV登録のうち、スマレジ連携のケースの画面シード。正本: cases/M03-30_seed_data.tsv
 * 依頼者決定 2026-11-24「スマレジの試験環境を使って流す」（2026-11-10 の「スマレジは後回し」を置き換える）。
 * 対象のケース: 043・044・054・056〜058・060〜072・091・105〜109。
 *
 * 作り方（シード表の投入方法の順）:
 * 1. グッズ商品CSV登録で商品を1件登録する（状態ニアミント・セールフラグ無効・販売価格=基準価格の規格が1件できる）。
 * 2. シングルカードの商品は、商品登録編集画面のカード指定で、カード検索の結果の先頭のカードを指定して「商品を登録」する。
 * 3. 商品規格一覧の「新規作成」で、状態（スライトリープレイド・モデレトリープレイド・ヘビープレイド・その他）の規格を登録し、
 *    ニアミントの規格は削除する。スマレジ連携「連携する」の規格は、部門にショーケースを入れて登録する（保存のときにアプリがスマレジの試験環境へ商品を登録し、スマレジ商品コードを振る）。
 * 4. 控えた商品ID・商品規格ID・スマレジ商品コードを notes へ。取込ファイル（設計の5列・UTF-8・タブ区切り・LF）を e2e/.state/m03-30-smaregi/<番号>/ に作る。
 *
 * シードでの解釈（エビデンスの注記・記録 review/M03-30_progress_2026-11-24_smaregi.md にも書く）:
 * - 商品コード・商品名・取込ファイル名には実行の印を付ける（2026-10-28 案A）。
 * - 「部門=ショーケース」は、開発環境の部門「ショーケースシングル」。
 * - 「割引率設定なし」「買取減額率設定なし」: カード指定の「商品を登録」で割引率が必須なので、画面では先頭の選択肢が入る。
 *   開発環境の割引率はどれも SP・MP・HP の率が 1 未満なので、E2E の商品だけ DB で割引率・買取減額率を未設定にする（lib/db_write.ts）。
 * - 「スマレジ連携フラグ=無効」で基準価格が閾値（300円）以上の規格（063・064・070・071・109）: 画面の保存でシングルカードは閾値以上でフラグが自動で有効になるので、
 *   基準価格を閾値未満（200円）で登録し、基準価格・販売価格だけ E2E の規格に DB で書き足す。連携していないのでスマレジへは送られない。
 * - 「カードの詳細情報の Foil とプロモーションがともに無い」カードの指定（105・106・109）: カード検索の先頭のカードを選ぶ（Foil・プロモの絞り込みは画面に無い。選んだカードは注記に出す）。
 * - 107（グッズ商品）: グッズ商品はスマレジ商品コードを自動で振らず入力が要るので、実行の印つきの値を入力する（画面は必須としている）。
 * - 原価単価は商品規格に持つ欄が無く取り込まない列なので、ファイルに書くだけ（ケースは確かめない）。
 * - 非同期処理の「待機中・実行中が0件」は、共有の開発環境では全体を0件にできない（ほかの方の処理がある）。代わりに、自分の規格の連携処理が終わったことを DB で確かめる。
 */
import fs from "node:fs";
import path from "node:path";
import { Page } from "@playwright/test";
import { SETUP_ADMIN, STATE_DIR } from "../config/env";
import { getSeed } from "../lib/catalog";
import { count } from "../lib/db";
import { rc, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import {
  assignFirstCardAnyName, deleteClassOnEdit, openClassEdit, openClassList, registerGoodsProduct,
} from "../pages/admin/m03_30_products";
import { 規格を新規登録する, 連携するにして登録する } from "../pages/admin/m03_30_smaregi";
import * as sm from "../db/m03_30_smaregi";
import { M0330_COLUMNS } from "./m03-30";

type 状態 = "NM" | "スライトリープレイド" | "モデレトリープレイド" | "ヘビープレイド" | "その他";
type 定め = {
  seedId: string;
  /** 商品コードの末尾（"043"・"CB105"） */
  号: string;
  /** 商品名（正本の形） */
  商品名: string;
  種別: "カード" | "グッズ";
  状態: 状態;
  /** 画面で登録する基準価格（販売価格・買取価格100） */
  基準価格: number;
  /** 画面では登録できない基準価格（連携フラグ無効で閾値以上）。DB で規格に書き足す */
  書き足す基準価格?: number;
  連携: boolean;
  /** 取込ファイルの基準価格・買取価格 */
  取込: { 基準価格: number; 買取価格: number };
  ファイル名: string;
};

export type 作ったもの = {
  商品ID: string; 商品規格ID: string; 商品コード: string; スマレジ商品コード: string;
  ファイル: string; ファイル名: string; 連携前: sm.連携の状態;
};
const 作った = new Map<string, 作ったもの>();
export function 作ったものの(seedId: string): 作ったもの {
  const v = 作った.get(seedId);
  if (!v) throw new Error(`${seedId} はまだ作っていない`);
  return v;
}

const DIR = path.join(STATE_DIR, "m03-30-smaregi");

function 取込ファイルを書く(号: string, ファイル名: string, 商品ID: string, 取込: 定め["取込"]): string {
  const dir = path.join(DIR, 号);
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, ファイル名);
  fs.writeFileSync(p, [M0330_COLUMNS.join("\t"), [商品ID, "1", String(取込.基準価格), String(取込.買取価格), "80"].join("\t")].join("\n") + "\n", "utf-8");
  return p;
}

async function 作る(page: Page, d: 定め, issue: (m: string) => void): Promise<Omit<作ったもの, "ファイル" | "ファイル名" | "連携前">> {
  const code = rc(`M0330-${d.号}`);
  const name = rc(d.商品名);
  const 初期 = String(d.基準価格);
  await registerGoodsProduct(page, {
    what: d.seedId, code, nameJp: name, nameEn: name, onIssue: issue,
    values: { "言語(ID)": "1", "サイズ": "1", "重量": "1", "基準価格": 初期, "販売価格": 初期, "買取価格": "100", "原価単価": "0", "スマレジ連携フラグ": "0" },
  });
  const 商品ID = await openProductEditByCode(page, code);
  const rows = await classRowsFromProductEdit(page, 商品ID);
  if (rows.length !== 1 || rows[0].商品コード !== code || rows[0].状態 !== "NM") {
    throw new Error(`${d.seedId}: 取込直後の商品規格が、商品コード ${code}・NM の1件でない: ${JSON.stringify(rows)}`);
  }
  const NM規格ID = rows[0].商品規格ID;
  if (d.種別 === "カード") await assignFirstCardAnyName(page, { productId: 商品ID, productNameJp: name, productNameEn: name }, d.seedId, issue);
  const 商品コード = [code];
  let 規格ID = NM規格ID;
  let 規格の商品コード = code;
  let スマレジ商品コード = "";
  if (d.状態 === "NM") {
    if (d.連携) {
      await openClassList(page, 商品ID);
      await openClassEdit(page, 商品ID, NM規格ID);
      // グッズ商品はスマレジ商品コードを自動で振らない（入力が要る）
      const 入力 = d.種別 === "グッズ" ? `M0330${d.号}${RUN_MARK}` : undefined;
      スマレジ商品コード = await 連携するにして登録する(page, { 商品コード: 入力 }, `${d.seedId}: ニアミント規格のスマレジ連携`, issue);
      if (入力) issue(`${d.seedId}: グッズ商品なのでスマレジ商品コードは自動で振られない。実行の印つきの値「${入力}」を入力した`);
    }
  } else {
    await openClassList(page, 商品ID);
    規格の商品コード = `${code}B`;
    商品コード.push(規格の商品コード);
    const r = await 規格を新規登録する(page, 商品ID, {
      言語: "日本語", 状態: d.状態, 商品コード: 規格の商品コード, 基準価格: 初期, 販売価格: 初期, 買取価格: "100", 連携する: d.連携,
    }, `${d.seedId}: ${d.状態}の規格`, issue);
    規格ID = r.商品規格ID;
    スマレジ商品コード = r.スマレジ商品コード;
    // ニアミントの規格を削除する（廃止規格にする）
    await openClassList(page, 商品ID);
    await openClassEdit(page, 商品ID, NM規格ID);
    await deleteClassOnEdit(page, `${d.seedId}: ニアミント規格の削除`, issue);
  }
  if (d.連携 && !スマレジ商品コード) throw new Error(`${d.seedId}: 連携する規格にスマレジ商品コードが振られていない`);
  // 画面で作れない状態だけ、E2E の行に DB で書き足す
  if (d.種別 === "カード") {
    sm.割引率と買取減額率を外す(d.seedId, 商品ID, 商品コード);
    issue(`${d.seedId}: 割引率・買取減額率は、カード指定で画面が先頭の選択肢を入れたので、E2E の商品だけ DB で未設定にした（割引率設定なし）`);
  }
  if (d.書き足す基準価格 !== undefined) {
    sm.基準価格と販売価格を書き足す(d.seedId, { 商品規格ID: 規格ID, 商品コード: 規格の商品コード }, d.書き足す基準価格);
    issue(`${d.seedId}: スマレジ連携フラグ無効・基準価格 ${d.書き足す基準価格} は画面で作れない（保存で連携フラグが自動で有効になる）ので、基準価格 ${初期} で登録した規格の基準価格・販売価格を DB で ${d.書き足す基準価格} にした`);
  }
  const 消した = sm.呼出履歴を消す(d.seedId, { 商品規格ID: 規格ID, 商品コード: 規格の商品コード });
  if (消した) issue(`${d.seedId}: 規格の登録のときに記録された連携の呼出履歴 ${消した} 件を、E2E の規格の分だけ DB で消した（呼出履歴0件）`);
  return { 商品ID, 商品規格ID: 規格ID, 商品コード: 規格の商品コード, スマレジ商品コード };
}

function 定める(d: 定め): void {
  defineSeed(d.seedId, { needs: ["S-M03-30-MASTER"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(d.seedId, m);
    const got = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(120_000);
      return 作る(page, d, issue);
    });
    const ファイル名 = `${rc(d.ファイル名.replace(/\.tsv$/, ""))}.tsv`;
    const ファイル = 取込ファイルを書く(d.号, ファイル名, got.商品ID, d.取込);
    const 定め文 = getSeed(d.seedId)["状態・属性"] + getSeed(d.seedId).投入方法;
    const 控える = (呼び名: string, 値: string) => { if (定め文.includes(呼び名) && 値) notes.set(呼び名, 値); };
    控える(`〔商品ID-M0330-${d.号}〕`, got.商品ID);
    控える(`〔商品規格ID-M0330-${d.号}〕`, got.商品規格ID);
    控える(`〔スマレジ商品コード-M0330-${d.号}〕`, got.スマレジ商品コード);
    作った.set(d.seedId, { ...got, ファイル, ファイル名, 連携前: sm.連携の状態(got.商品規格ID) });
  });
}

const データ = (no: string, o: Pick<定め, "状態" | "基準価格" | "連携" | "取込"> & { 書き足す基準価格?: number }): void =>
  定める({
    seedId: `S-M03-30-DATA-${no}`, 号: no, 商品名: `M0330試験商品${no}`, 種別: "カード", ファイル名: `smaregi-${no}.tsv`, ...o,
  });
const SP = "スライトリープレイド", MP = "モデレトリープレイド", HP = "ヘビープレイド";
const 取込 = (基準価格: number, 買取価格 = 100) => ({ 基準価格, 買取価格 });

データ("043", { 状態: SP, 基準価格: 299, 連携: false, 取込: 取込(300) });
データ("044", { 状態: SP, 基準価格: 300, 連携: true, 取込: 取込(299) });
データ("054", { 状態: SP, 基準価格: 200, 連携: false, 取込: 取込(299) });
データ("056", { 状態: MP, 基準価格: 299, 連携: false, 取込: 取込(300) });
データ("057", { 状態: HP, 基準価格: 299, 連携: false, 取込: 取込(300) });
データ("058", { 状態: "その他", 基準価格: 299, 連携: false, 取込: 取込(300) });
データ("060", { 状態: SP, 基準価格: 200, 連携: true, 取込: 取込(250) });
データ("061", { 状態: SP, 基準価格: 299, 連携: true, 取込: 取込(300) });
データ("062", { 状態: SP, 基準価格: 500, 連携: true, 取込: 取込(600) });
データ("063", { 状態: SP, 基準価格: 200, 書き足す基準価格: 500, 連携: false, 取込: 取込(600) });
データ("064", { 状態: SP, 基準価格: 200, 書き足す基準価格: 300, 連携: false, 取込: 取込(299) });
データ("065", { 状態: SP, 基準価格: 200, 連携: true, 取込: 取込(250) });
データ("066", { 状態: SP, 基準価格: 299, 連携: true, 取込: 取込(300) });
データ("067", { 状態: SP, 基準価格: 500, 連携: true, 取込: 取込(600) });
データ("068", { 状態: SP, 基準価格: 300, 連携: true, 取込: 取込(299) });
データ("069", { 状態: SP, 基準価格: 299, 連携: false, 取込: 取込(300) });
データ("070", { 状態: SP, 基準価格: 200, 書き足す基準価格: 500, 連携: false, 取込: 取込(600) });
データ("071", { 状態: SP, 基準価格: 200, 書き足す基準価格: 300, 連携: false, 取込: 取込(299) });
データ("072", { 状態: SP, 基準価格: 200, 連携: false, 取込: 取込(250) });

定める({
  seedId: "S-M03-30-SMAREGI-091", 号: "091", 商品名: "M0330試験商品091", 種別: "カード", 状態: SP, 基準価格: 200, 連携: true,
  取込: 取込(200, 180), ファイル名: "dp-m0330-091.tsv",
});
定める({
  seedId: "S-M03-30-CBSMAREGI-105", 号: "CB105", 商品名: "M0330CB105試験商品", 種別: "カード", 状態: "NM", 基準価格: 200, 連携: true,
  取込: 取込(250), ファイル名: "smaregi-m0330-cb105.tsv",
});
定める({
  seedId: "S-M03-30-CBSMAREGI-106", 号: "CB106", 商品名: "M0330CB106試験商品", 種別: "カード", 状態: "NM", 基準価格: 400, 連携: false,
  取込: 取込(400), ファイル名: "smaregi-m0330-cb106.tsv",
});
定める({
  seedId: "S-M03-30-CBSMAREGI-107", 号: "CB107", 商品名: "M0330CB107試験商品", 種別: "グッズ", 状態: "NM", 基準価格: 200, 連携: true,
  取込: 取込(200), ファイル名: "smaregi-m0330-cb107.tsv",
});
定める({
  seedId: "S-M03-30-CBSMAREGI-108", 号: "CB108", 商品名: "M0330CB108試験商品", 種別: "グッズ", 状態: "その他", 基準価格: 400, 連携: false,
  取込: 取込(500), ファイル名: "smaregi-m0330-cb108.tsv",
});
定める({
  seedId: "S-M03-30-CBSMAREGI-109", 号: "CB109", 商品名: "M0330CB109試験商品", 種別: "カード", 状態: SP, 基準価格: 200, 書き足す基準価格: 400, 連携: false,
  取込: 取込(400), ファイル名: "smaregi-m0330-cb109.tsv",
});

// ---- 共有の設定の確認（書き換えない） ----

/** スマレジ連携を自動で有効にする基準価格の閾値（アプリの設定ファイルの値）。画面での設定は無い */
const 設定ファイル = "/home/y-saito/Developments/ec-cube-enterprise/app/config/eccube/packages/eccube.yaml";
export const 閾値の確かめ: { 値: number | null } = { 値: null };

defineSeed("S-M03-30-THRESH", async () => {
  const text = fs.readFileSync(設定ファイル, "utf-8");
  const m = /eccube_smaregi_alignment_standard_price_threshold:\s*(\d+)/.exec(text);
  if (!m) throw new Error("S-M03-30-THRESH: アプリの設定ファイルに、スマレジ連携を自動で有効にする基準価格の閾値が見つからない");
  閾値の確かめ.値 = Number(m[1]);
  if (閾値の確かめ.値 !== 300) throw new Error(`S-M03-30-THRESH: 閾値が ${m[1]} 円（300円のはず）`);
  reportSeedIssue("S-M03-30-THRESH", "閾値300円は、画面で設定するものではなく、アプリの設定ファイル（ec-cube-enterprise の eccube.yaml）で300に固定されている。「設定の確認」として満たしたことにした（書き換えていない）");
});

defineSeed("S-M03-30-ASYNC", async () => {
  const 直近の完了 = count(`select id from dtb_messenger_job where status = 'completed' and completed_at > now() - interval '3 days'`);
  if (直近の完了 === 0) throw new Error("S-M03-30-ASYNC: 直近3日に完了した非同期処理が無い（処理の基盤が動いていない可能性）");
  const 待ち = sm.待機中と実行中の件数();
  reportSeedIssue("S-M03-30-ASYNC", `非同期処理の基盤は動いている（直近3日の完了 ${直近の完了} 件）。待機中・実行中を0件にするのは、共有の開発環境ではほかの方の処理があり（準備のとき ${待ち} 件）できない。代わりに、ケースの中で自分の規格の連携処理が終わったことを DB で確かめてから呼出履歴を見る`);
});
