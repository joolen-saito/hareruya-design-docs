/**
 * M07-06 買取商品一覧CSV出力 の画面シード。正本: cases/M07-06_seed_data.tsv
 *
 * 依頼者の方針: テストデータは画面から作り、決め打ちの値には実行の印を付ける。共有のマスタ・設定は書き換えない（いまの値を読んで使う）。
 * グッズ商品CSV登録は使わない（開発環境のカテゴリIDの不具合 ECCUBE_HARERUYA-3966）。商品はカード商品（カード登録 → カード商品CSV登録 → 商品規格）で作る。
 *
 * 作り方（買取1件ごと）:
 * 1. 明細の商品: カード（レアリティを指定）→ カード商品CSV登録（日本語。英語の商品は続けて英語も）→ 商品規格に商品コード・買取価格 → （英語の商品は日本語の規格を削除）
 *    → 略称タグを指定する商品は商品登録編集で略称タグを選ぶ。基準価格・販売価格・買取価格は同じ値（買取価格が500円未満だとフロントで買取手続きへ進めないため、
 *    シード表の基準価格がすべて500円以上であることを使う）。
 * 2. 会員: フロントの会員登録＋管理画面の会員登録編集（本会員）。お名前の姓＝注文者名は実行の印つき。
 * 3. 申込: 会員でフロントにログインして買取を申込み（数量はシード表の個数）、完了画面の買取番号を控える。
 * 4. 買取情報編集の査定編集で、明細ごとの売却を選んで保存する（申込直後の売却は未設定のため、「売却する」の明細も選んで保存する）。
 * 5. 買取状況を変えるシード（入庫待ち・キャンセル済み）は、売却を保存したあとに買取状況を変えて保存する。
 *
 * 読み替え（各シードの報告にも残る）:
 * - MASTER: 状態・レアリティ・略称タグ・言語は共有のマスタ。書き換えず、いまの値を画面で読む。レアリティ「M」「C」・状態「NM」・言語「日本語」「英語」は
 *   コードで探す（無ければ止める）。略称タグ「TAGA」は、略称タグの一覧の先頭にある既存の略称タグで代える。
 * - 買取依頼日は「実行日の前日」だが、画面から日付は決められない（申込んだ日になる）。ケースは買取依頼日を確かめない。
 * - フロントの買取カートは状態NMの規格だけを入れられる（アプリの作り）ので、状態SPの買取明細は画面から作れない（STATE-002 は作らない）。
 */
import { Browser, Page } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { Account, hideDebugToolbar, withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { readExistingSellGroupName } from "../pages/admin/m03_01_goods_csv";
import { readLanguageIds } from "../pages/admin/m03_23_seed_products";
import { ensureCardset } from "../pages/admin/product_masters";
import {
  F0504カードを登録する, カード商品CSVの公開の値, カード商品CSVの見出し, カード商品CSVを登録する, 商品名で商品IDを読む, 商品規格一覧を読む, 商品規格を削除する, 商品規格を登録する,
  単体カード配下のカテゴリID, 登録済みの割引率ID, 規格IDを選ぶ,
} from "../pages/admin/f05_04_products";
import { BuyEditPage, BuyListPage } from "../pages/admin/m07_buy";
import { マスタを読む, 商品をカードにする, 略称タグを読む } from "../pages/admin/m07_09_card";
import { 売却を明細ごとに設定する } from "../pages/admin/m07_06";
import { query } from "../lib/db";
import { 明細に書く, 明細を読む } from "../db/a07_06";
import { 個別入力商品を置く } from "../db/a07_07";
import { 更新日時と担当を書く } from "../db/a07_04";
import { 印つき商品の在庫数を書き換える } from "../db/m04_23_split_join_csv";
import { 本店の店名 } from "../pages/admin/f04_setup";
import { 条件つきで申込む } from "../pages/front/m07_03_apply";
import { ログインする } from "../pages/front/m07_net_buy";
import { 会員のパスワード, 会員を用意する } from "./m07-03-b";
import { 試験管理者を用意する } from "./m07-common";

export const M0706_ADMIN: Account = { loginId: "m0706_admin", password: "Passw0rd!M0706" };

defineSeed("S-M07-06-ADM", async ({ browser }) => {
  await 試験管理者を用意する(browser, M0706_ADMIN, "M07-06試験管理者");
});

// ---------------------------------------------------------------------------
// 共有の前提（MASTER）を画面で読んで控える（書き換えない）
// ---------------------------------------------------------------------------

type 前提 = {
  言語ID: { JP: string; EN: string };
  レアリティID: { M: string; C: string; R?: string };
  略称タグ: string;
  /** 略称タグの一覧の2番目（無ければ先頭と同じ）。「TAGB」の代わり */
  略称タグ2: string;
  common: { 見出し: string[]; 公開: { 商品公開ステータス: string; 支店の商品公開ステータス: string }; カテゴリ: string; 割引率: string; 購入グループ: string; カードセット: string; 日本語: string; 英語: string };
};
let 控え: 前提 | null = null;

/** ケース（期待結果）が使う、読んだ言語ID・略称タグの名前 */
export function 読んだ前提(): { 言語ID: { JP: string; EN: string }; 略称タグ: string; 略称タグ2: string } {
  if (!控え) throw new Error("共有の前提（S-M07-06-MASTER）を読んでいない");
  return { 言語ID: 控え.言語ID, 略称タグ: 控え.略称タグ, 略称タグ2: 控え.略称タグ2 };
}

async function 前提を読む(browser: Browser, seedId: string): Promise<前提> {
  if (控え) return 控え;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const v = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const byCode = async (種別: string, コード: string) => {
      const r = (await マスタを読む(page, 種別)).find((x) => x.コード === コード);
      if (!r) throw new Error(`MTGマスターデータ管理の${種別}に、コード ${コード} の行が無い（共有のマスタは書き換えない）`);
      return r;
    };
    const jp = await byCode("言語", "JP"), en = await byCode("言語", "EN");
    await byCode("状態", "NM");
    const m = await byCode("レアリティ", "M"), c = await byCode("レアリティ", "C");
    // レアリティ R は M07-03 の 023 だけが使う。無くても他のケースは止めない（023 のシードが、R が無いときは M で代えて報告する）
    const r = (await マスタを読む(page, "レアリティ")).find((x) => x.コード === "R");
    const tags = await 略称タグを読む(page);
    if (tags.length === 0) throw new Error("略称タグの一覧が空（共有のマスタは書き換えない）");
    const lang = await readLanguageIds(page);
    const cardset = await ensureCardset(page, rc("M0706試験カードセット"), `M0706 Test Set ${RUN_MARK}`, `M6${RUN_MARK}`, issue);
    return {
      jp, en, m, c, r, tag: tags[0].名称, tag2: (tags[1] ?? tags[0]).名称,
      common: {
        見出し: await カード商品CSVの見出し(page), 公開: await カード商品CSVの公開の値(page), カテゴリ: (await 単体カード配下のカテゴリID(page)).id, 割引率: (await 登録済みの割引率ID(page)).id,
        購入グループ: await readExistingSellGroupName(page), カードセット: cardset, 日本語: lang.日本語, 英語: lang.英語,
      },
    };
  });
  控え = { 言語ID: { JP: v.jp.ID, EN: v.en.ID }, レアリティID: { M: v.m.ID, C: v.c.ID, R: v.r?.ID }, 略称タグ: v.tag, 略称タグ2: v.tag2, common: v.common };
  issue(`シード作成時の問題: MASTER は共有のマスタなので書き換えず、いまの値を読んで使った（言語のID 日本語=${v.jp.ID}・英語=${v.en.ID}、レアリティのID M=${v.m.ID}・C=${v.c.ID}）。`
    + `略称タグ「TAGA」「TAGB」は新しく作らず、略称タグの一覧の先頭にある既存の「${v.tag}」で代えた`);
  return 控え;
}

defineSeed("S-M07-06-MASTER", async ({ browser, seed }) => {
  await 前提を読む(browser, seed.シードID);
});

// ---------------------------------------------------------------------------
// 部品
// ---------------------------------------------------------------------------

export const 注文者名 = (n: string): string => rc(`M0706-${n}-顧客`);
export const 品コード = (n: string, 枝: string): string => rc(`M0706-${n}-${枝}`);
export const 品名 = (n: string, 枝: string): string => rc(`M0706-${n}-カード${枝}`);

export type 明細 = {
  枝: string;
  数量: number;
  基準価格: number;
  売却: "売却する" | "売却しない";
  言語?: "JP" | "EN";
  /** 略称タグを付ける（既存の略称タグの先頭） */
  略称?: boolean | "B";
  レア?: "M" | "C" | "R";
  /** 買取価格（省略は基準価格と同じ）。M07-03 の 023 が使う */
  買取価格?: number;
  /** 商品コード・商品名の上書き（省略は M0706-<番号>-<枝> など）。M07-03 の 023 が使う */
  コード?: string;
  商品名?: string;
};
export type 買取の定義 = { ラベル: string; 明細: 明細[]; 状況?: "入庫待ち" | "キャンセル済み" };

let cardSeq = 0;
const CARD_NO_BASE = String(Date.now()).slice(-9);
const 次のカード番号 = () => `${CARD_NO_BASE}${String(++cardSeq).padStart(2, "0")}`;

/** 作ったカードのレアリティ（R が無く M で代えたときは、M07-03 の 023 の期待が読む） */
export let 作ったレアリティ = "";
function レアリティを決める(前: 前提, 指定: "M" | "C" | "R", issue: (m: string) => void): string {
  if (指定 === "R" && !前.レアリティID.R) {
    issue("シード作成時の問題: レアリティ「R」が共有のマスタに無いため、レアリティ「M」で代えた（共有のマスタは書き換えない）");
    作ったレアリティ = "M";
    return 前.レアリティID.M;
  }
  作ったレアリティ = 指定;
  return 前.レアリティID[指定]!;
}

/** カード商品を1つ作る。商品IDを返す */
async function 商品を作る(page: Page, 前: 前提, seedId: string, n: string, d: 明細): Promise<string> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const c = 前.common;
  const 言語 = d.言語 ?? "JP";
  const name = d.商品名 ?? 品名(n, d.枝);
  const code = d.コード ?? 品コード(n, d.枝);
  const price = String(d.基準価格);
  const 買取 = String(d.買取価格 ?? d.基準価格);
  const reg = await F0504カードを登録する(page, {
    カード名英: rc(`M0706 CARD ${n} ${d.枝}`),
    詳細: [{ カードセットID: c.カードセット, カード番号: 次のカード番号(), レアリティID: レアリティを決める(前, d.レア ?? "M", issue) }],
  }, `${seedId}: カード ${n}-${d.枝}`, issue);
  const row = (言語ID: string, 商品ID: string): Record<string, string> => ({
    "商品ID": 商品ID, "言語(ID)": 言語ID, "商品公開ステータス": c.公開.商品公開ステータス, "支店の商品公開ステータス": c.公開.支店の商品公開ステータス,
    "商品名(日)": name, "商品名(英)": name, "サイズ": "1", "重量": "1", "商品カテゴリ(ID)": c.カテゴリ,
    "購入グループ名称": c.購入グループ, "割引率(ID)": c.割引率, "基準価格": price, "販売価格": price, "買取価格": 買取,
    "カード詳細(ID)": reg.カード詳細IDs[0],
  });
  await カード商品CSVを登録する(page, c.見出し, [row(c.日本語, "")], `m0706-${n}-${d.枝}-jp-${RUN_MARK.toLowerCase()}.csv`, `${seedId}: カード商品CSV登録（日本語）`, issue);
  const productId = await 商品名で商品IDを読む(page, name);
  if (言語 === "EN") {
    await カード商品CSVを登録する(page, c.見出し, [row(c.英語, productId)], `m0706-${n}-${d.枝}-en-${RUN_MARK.toLowerCase()}.csv`, `${seedId}: カード商品CSV登録（英語）`, issue);
  }
  if (d.略称) {
    await 商品をカードにする(page, productId, { 商品名: name, 略称タグ: d.略称 === "B" ? 前.略称タグ2 : 前.略称タグ }, issue);
  }
  const rows = await 商品規格一覧を読む(page, productId);
  const target = 規格IDを選ぶ(rows, 言語, "NM");
  await 商品規格を登録する(page, productId, target, { 商品コード: code, 買取価格: 買取 }, `${seedId}: ${n}-${d.枝} の規格`, issue);
  if (言語 === "EN") {
    // 買取商品詳細で英語の規格が入れられるよう、日本語の規格は削除する
    for (const r of rows.filter((x) => x.言語 === "日本語")) await 商品規格を削除する(page, productId, r.商品規格ID, `${seedId}: ${n}-${d.枝} の日本語の規格`, issue);
  }
  return productId;
}

/** 買取を作る: 商品 → 会員 → 申込 → 売却 → 買取状況。買取番号を ラベル → 番号 で返す */
export async function 買取を作る(browser: Browser, seedId: string, n: string, 買取: 買取の定義[], notes: Map<string, string> | { set(k: string, v: string): void }): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 前 = await 前提を読む(browser, seedId);
  const ids = new Map<string, string>();
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const b of 買取) for (const d of b.明細) if (!ids.has(d.枝)) ids.set(d.枝, await 商品を作る(page, 前, seedId, n, d));
  });
  issue("シード作成時の問題: 買取依頼日は「実行日の前日」だが、画面からは決められない（申込んだ日になる）。ケースは買取依頼日を確かめない。商品は基準価格＝販売価格＝買取価格のカード商品（フロントの買取に公開される）で作った");
  issue(`シード作成時の問題: カード商品CSVの商品公開ステータスは、「2」（公開のつもり）でなく、画面のCSVの形式の説明で「公開」に当たる値 ${前.common.公開.商品公開ステータス} を入れた（説明では 1:公開 2:非公開 3:廃止。2 を入れると非公開になる）。支店の商品公開ステータスは ${前.common.公開.支店の商品公開ステータス}（公開）`);

  const 姓 = 注文者名(n);
  const メール = `${rc(`m0706-${n}`)}@example.test`.toLowerCase();
  await 会員を用意する(browser, seedId, { 姓, 名: "シード", セイ: "シケン", メイ: "シード", メール, 電話: ["090", "1234", "5678"] });
  issue(`シード作成時の問題: 会員はフロントの会員登録＋管理画面の会員登録編集（本会員）で作った。お名前の姓（注文者名）は実行の印つき（${姓}）`);

  const 番号 = new Map<string, string>();
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    const fp = await ctx.newPage();
    fp.setDefaultTimeout(60_000);
    await ログインする(fp, { メール, パスワード: 会員のパスワード });
    for (const b of 買取) {
      番号.set(b.ラベル, await 条件つきで申込む(fp, b.明細.map((d) => ({ 商品ID: ids.get(d.枝)!, 数量: String(d.数量) })), { 承諾方法: "査定結果を確認してから承諾する", 登録番号: null, 口座名義: "シケンシード" }));
    }
  } finally { await ctx.close(); }

  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const b of 買取) {
      const num = 番号.get(b.ラベル)!;
      await 売却を明細ごとに設定する(page, num, b.明細.map((d) => ({ 名前: d.商品名 ?? 品名(n, d.枝), 売却: d.売却 })));
      if (b.状況) {
        const l = new BuyListPage(page);
        await l.open();
        await l.買取番号を入れる(String(Number(num)));
        await l.検索する();
        await l.編集画面を開く(num);
        await new BuyEditPage(page).買取状況を変えて保存する(b.状況);
      }
    }
  });
  for (const [k, v] of 番号) notes.set(k, v);
}

export const NEEDS = ["S-M07-06-ADM", "S-M07-06-MASTER"];

export function 作り方(n: string, 買取: 買取の定義[]): (ctx: { browser: Browser; seed: { シードID: string }; notes: { set(k: string, v: string): void } }) => Promise<void> {
  return async ({ browser, seed, notes }) => { await 買取を作る(browser, seed.シードID, n, 買取, notes); };
}

const m = (枝: string, 数量: number, 基準価格: number, o: Partial<明細> = {}): 明細 => ({ 枝, 数量, 基準価格, 売却: "売却する", ...o });

defineSeed("S-M07-06-NORMAL-001", { needs: NEEDS }, 作り方("001", [{ ラベル: "〔買取番号-M0706-001〕", 明細: [m("A", 1, 1500, { 略称: true, レア: "M" })] }]));
defineSeed("S-M07-06-QTY-003", { needs: NEEDS }, 作り方("003", [{ ラベル: "〔買取番号-M0706-003〕", 明細: [m("A", 3, 1000), m("B", 5, 1000)] }]));
defineSeed("S-M07-06-PRICE-004", { needs: NEEDS }, 作り方("004", [{ ラベル: "〔買取番号-M0706-004〕", 明細: [m("A", 1, 2000), m("B", 1, 800)] }]));
defineSeed("S-M07-06-LANG-007", { needs: NEEDS }, 作り方("007", [{ ラベル: "〔買取番号-M0706-007〕", 明細: [m("A", 1, 1000, { 言語: "EN", 略称: true, レア: "M" })] }]));
defineSeed("S-M07-06-PICK-008", { needs: NEEDS }, 作り方("008", [
  { ラベル: "〔買取番号-M0706-008A〕", 明細: [m("A", 1, 1000)] },
  { ラベル: "〔買取番号-M0706-008B〕", 明細: [m("B", 1, 1000)] },
]));
defineSeed("S-M07-06-SELL-009", { needs: NEEDS }, 作り方("009", [{ ラベル: "〔買取番号-M0706-009〕", 明細: [m("A", 1, 1000), m("B", 1, 1000, { 売却: "売却しない" })] }]));
defineSeed("S-M07-06-NOPICK-012", { needs: NEEDS }, 作り方("012", [{ ラベル: "〔買取番号-M0706-012〕", 明細: [m("A", 1, 1000)] }]));
defineSeed("S-M07-06-EDIT-014", { needs: NEEDS }, 作り方("014", [
  { ラベル: "〔買取番号-M0706-014A〕", 明細: [m("A", 1, 1000)] },
  { ラベル: "〔買取番号-M0706-014B〕", 明細: [m("B", 1, 1000)] },
]));
defineSeed("S-M07-06-CBSELLNO-015", { needs: NEEDS }, 作り方("CB015", [{ ラベル: "〔買取番号-M0706-CB015〕", 明細: [m("A", 1, 1000, { 売却: "売却しない" })] }]));
defineSeed("S-M07-06-CBSELLCANCEL-016", { needs: NEEDS }, 作り方("CB016", [{ ラベル: "〔買取番号-M0706-CB016〕", 明細: [m("A", 2, 1000)], 状況: "キャンセル済み" }]));
defineSeed("S-M07-06-CBSELLACTIVE-017", { needs: NEEDS }, 作り方("CB017", [{ ラベル: "〔買取番号-M0706-CB017〕", 明細: [m("A", 3, 1000)], 状況: "入庫待ち" }]));
defineSeed("S-M07-06-CBCANCELSELL-018", { needs: NEEDS }, 作り方("CB018", [{ ラベル: "〔買取番号-M0706-CB018〕", 明細: [m("A", 1, 1000)] }]));
defineSeed("S-M07-06-CBCANCELCSV-019", { needs: NEEDS }, 作り方("CB019", [{ ラベル: "〔買取番号-M0706-CB019〕", 明細: [m("A", 1, 1000, { 売却: "売却しない" })], 状況: "キャンセル済み" }]));

// 013: 買取番号 706013001 の買取情報が存在しない状態（作らない。画面から作れない番号で、前の実行の残りも作られない）
defineSeed("S-M07-06-ZERO-013", { needs: NEEDS }, async () => { /* 買取情報を作らない */ });

// ---------------------------------------------------------------------------
// M07-03 の 023（買取情報編集の「買取商品一覧CSV出力」）が使う買取。M07-06 の作り方を使う
// ---------------------------------------------------------------------------
/** 023 の商品（正本は商品コード CSV-PROD-023・商品名 CSV確認商品。実行の印を付ける） */
export const 商品023 = { コード: rc("CSV-PROD-023"), 商品名: rc("CSV確認商品") };
defineSeed("S-M07-03-CASE-023", { needs: NEEDS }, 作り方("M0703-023", [{
  ラベル: "〔買取番号-M0703-023〕",
  明細: [{ 枝: "A", 数量: 2, 基準価格: 1500, 買取価格: 700, 売却: "売却する", 略称: true, レア: "R", コード: 商品023.コード, 商品名: 商品023.商品名 }],
}]));

// ---------------------------------------------------------------------------
// 画面で作れない値（明細の状態・個別入力商品・更新日時・在庫数）を、E2E が作った印つきの買取にだけ DB で書くもの（002・005・006・011）
// ---------------------------------------------------------------------------
/** 作った買取（シード表の番号 → 買取番号・会員のメール）。シード表が呼び名で控えると定めない番号（005）は、ここから読む */
export const 作った買取 = new Map<string, { 番号: string; メール: string }>();
export function 作った買取の(n: string): { 番号: string; メール: string } {
  const v = 作った買取.get(n);
  if (!v) throw new Error(`M07-06 の ${n} の買取をまだ作っていない`);
  return v;
}

function 作って書く(n: string, 買取: 買取の定義[], 後: (c: { 番号: string; メール: string; issue: (m: string) => void; browser: Browser }) => Promise<void> | void, 呼び名を控える = true): ReturnType<typeof 作り方> {
  return async ({ browser, seed, notes }) => {
    const 番号の控え = new Map<string, string>();
    await 買取を作る(browser, seed.シードID, n, 買取, { set: (k: string, v: string) => { 番号の控え.set(k, v); if (呼び名を控える) notes.set(k, v); } });
    const 番号 = 番号の控え.get(買取[0].ラベル);
    if (!番号) throw new Error(`${seed.シードID}: 買取番号を読めない`);
    const メール = `${rc(`m0706-${n}`)}@example.test`.toLowerCase();
    作った買取.set(n, { 番号, メール });
    await 後({ 番号, メール, issue: (m) => reportSeedIssue(seed.シードID, m), browser });
  };
}
const 状態ID = (コード: string): number => {
  const r = query("select id::text as id from mtb_card_condition where code = $1", [コード])[0];
  if (!r) throw new Error(`カードの状態のコード ${コード} が共有のマスタに無い`);
  return Number(r.id);
};

// 002: 通常買取明細2件（A: 略称タグ1番目・レアリティM・NM、B: 略称タグ2番目・レアリティC）。Bの明細の状態は、フロントの買取カートが状態NMしか入れられないので、DBでSPにする
defineSeed("S-M07-06-STATE-002", { needs: NEEDS }, 作って書く("002", [{ ラベル: "〔買取番号-M0706-002〕", 明細: [m("A", 1, 1000, { 略称: true, レア: "M" }), m("B", 1, 1000, { 略称: "B", レア: "C" })] }], ({ 番号, メール, issue }) => {
  const rows = 明細を読む(番号);
  if (rows.length !== 2) throw new Error(`買取 ${番号} の明細が ${rows.length} 件（2件のはず）`);
  明細に書く(rows[1].ID, メール, { 状態ID: 状態ID("SP") });
  issue("シード作成時の問題: 買取明細Bの状態SPは、フロントの買取カートが状態NMの規格しか入れられないので、画面で作った買取の明細の状態を、E2E が作った印つきの買取にだけ DB で SP にした（lib/db_write.ts）。略称タグ「TAGA」「TAGB」は略称タグの一覧の1番目・2番目の既存の略称タグで代えた");
}));

// 005: 個別入力商品（商品名 M0706-005-個別カード・個数1・売却する）。買取番号706005001は指定できないので、画面が振った番号。通常買取明細（申込みで必ず作られる1件）は消さずに残す
defineSeed("S-M07-06-FREE-005", { needs: NEEDS }, 作って書く("005", [{ ラベル: "〔買取番号-M0706-005〕", 明細: [m("A", 1, 1000)] }], ({ 番号, メール, issue }) => {
  const id = String(940_000_000 + (Date.now() % 50_000_000));
  個別入力商品を置く(番号, メール, { ID: id, 名前: 個別カード名("005"), 金額: null, 枚数: 1, 売却: true });
  issue(`シード作成時の問題: 個別入力商品（ID ${id}）は画面で作れないので、E2E が作った印つきの買取（買取番号 ${番号}。正本は706005001）に DB で足した。申込みで作られる通常買取明細1件は、消さずに残した（消すには「消してよい」の一覧の了承が要る）`);
}, false));
export const 個別カード名 = (n: string): string => rc(`M0706-${n}-個別カード`);

// 006: 通常買取明細1件（言語英語・略称タグ2番目・レアリティC）。明細の状態は、DBで未設定にする
defineSeed("S-M07-06-NOSTATE-006", { needs: NEEDS }, 作って書く("006", [{ ラベル: "〔買取番号-M0706-006〕", 明細: [m("A", 1, 1000, { 言語: "EN", 略称: "B", レア: "C" })] }], ({ 番号, メール, issue }) => {
  const rows = 明細を読む(番号);
  if (rows.length !== 1) throw new Error(`買取 ${番号} の明細が ${rows.length} 件（1件のはず）`);
  明細に書く(rows[0].ID, メール, { 状態ID: null });
  issue("シード作成時の問題: 買取明細の状態の未設定は画面で作れないので、E2E が作った印つきの買取の明細にだけ DB で書いた（lib/db_write.ts）");
}));

// 011: 買取状況「注文」・更新日時2026/09/01 10:00:00・明細の個数4・商品規格の在庫数20。更新日時と在庫数は、DBで書く
defineSeed("S-M07-06-NOUPD-011", { needs: NEEDS }, 作って書く("011", [{ ラベル: "〔買取番号-M0706-011〕", 明細: [m("A", 4, 1000)] }], async ({ 番号, メール, issue, browser }) => {
  更新日時と担当を書く(番号, メール, "2026-09-01 10:00:00+09");
  const 本店 = await 本店の店名(browser);
  const code = 品コード("011", "A");
  const n = 印つき商品の在庫数を書き換える(code, "1", 1, 20, RUN_MARK, `S-M07-06-NOUPD-011: ${code} の本店・EC-CUBE の在庫数を20にする（画面で指定できない値）`);
  if (n !== 1) throw new Error(`${code} の本店の在庫の書き換えが ${n} 行（1行のはず）`);
  issue(`シード作成時の問題: 更新日時（2026/09/01 10:00:00）と商品規格の在庫数（20。本店「${本店}」・EC-CUBE の在庫）は画面で指定できないので、E2E が作った印つきの買取・商品にだけ DB で書いた。買取状況は申込み直後の「注文」のまま`);
}));
