/**
 * M07-08 戻しリストCSV出力 の画面シード。正本: cases/M07-08_seed_data.tsv
 *
 * 作るシード: サプライ品だけで準備できるもの（棚番号・グッズ商品CSV登録・商品規格・会員・ネット買取の申込・買取状況・実在庫）。
 * - 会員は、正本は管理画面の会員登録だが、フロントの会員登録で作る（依頼者決定 2026-10-31）。
 * - MASTER: 共有のマスタは書き換えず、いまの値を画面で読んで控える（M07-09 と同じ。カード商品のシードは末尾。2026-11-28）。
 * - CONFIG: 本店の高額商品閾値を 100／500／未設定にする。共有の設定なので、書き換える前の値を控え、registerRestore でケースの終わりに戻す（spec の 閾値を戻す も残す）。
 * 決め打ちの商品コード・商品名には実行ごとの印を付ける。注文者名は、ケースが検索欄へそのまま入れる正本の値のまま使い、前の実行の残りは先に一覧から削除する。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 高額商品閾値 } from "../db/m07";
import { defineSeed } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { rc } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { 閾値, 閾値を設定する, 閾値を読む } from "../pages/admin/m07_config";
import { サプライ } from "../pages/admin/m07_supply";
import { 試験管理者を用意する } from "./m07-common";
import { defineReturnListSeed, マスタを控える, 割り当てた棚, 品, 札, 戻しの型 } from "./m07-09-card";
import { 戻し買取, 戻しの試験データを作る } from "./m07-stock";

export const M0708_ADMIN: Account = { loginId: "m0708_admin", password: "Passw0rd!M0708" };

defineSeed("S-M07-08-ADM", async ({ browser }) => {
  await 試験管理者を用意する(browser, M0708_ADMIN, "M07-08試験管理者");
});

/** 書き換える前の値（共有の設定。ケースが終わるたびに戻す） */
let 前の閾値: 閾値 | null = null;

defineSeed("S-M07-08-CONFIG", async ({ browser }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    if (!前の閾値) {
      const now = await 閾値を読む(page);
      // 前の実行が途中で止まって、このシードの設定値が残っていたら、手元の元の値（開始前に確かめた 980／4800／未設定）へ戻す
      const 残り = ["100/500/", "300/3000/"].includes(now.join("/"));
      前の閾値 = 残り ? ["980", "4800", ""] : now;
    }
    // 書き換える前に「ケースの終わりに必ず戻す」を登録する（lib/shared_restore）。戻すことを登録したシードは使い回されず、ケースごとに設定し直す
    // （2026-11-28 まで、共有可のシードとして同じワーカーの2件目以降で作り方が動かず、1件目のケースの終わりに戻した閾値のまま流れるおそれがあった）
    const 元 = 前の閾値;
    registerRestore("本店の高額商品閾値1〜3（M07-08 戻しリストCSV）", { 元: 元.join("/") },
      async () => { await withAdminSession(browser, SETUP_ADMIN, async (p) => { p.setDefaultTimeout(60_000); await 閾値を設定する(p, 元); }); },
      async () => 高額商品閾値().join("/") === 元.join("/"));
    await 閾値を設定する(page, ["100", "500", ""]);
  });
});

/** 控えた値へ戻し、戻った値をDBで確かめた結果を返す（戻せなかったときは文を返す） */
export async function 閾値を戻す(browser: Browser): Promise<string> {
  if (!前の閾値) return "";
  const 値 = 前の閾値;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await 閾値を設定する(page, 値);
  });
  const now = 高額商品閾値().join("/");
  return now === 値.join("/") ? "" : `高額商品閾値を ${値.join("/")} に戻したが、DBの値は ${now}`;
}

const NEEDS = ["S-M07-08-ADM"];
const sup = (コード: string, 名前: string, 基準価格: string, 棚: string, 買取価格 = "1"): サプライ => ({ コード: rc(コード), 名前: rc(名前), 基準価格, 棚, 買取価格 });

/** 1件の買取（サプライ品の実在庫）を作る */
function 一件(seedId: string, 注文者: string, 品: サプライ, 数: string, 状況: string[], label: string, 申込数量?: string, needsConfig = false): void {
  defineSeed(seedId, { needs: needsConfig ? [...NEEDS, "S-M07-08-CONFIG"] : NEEDS }, async ({ browser, notes }) => {
    const [n] = await 戻しの試験データを作る(browser, seedId, {
      注文者名: 注文者, 棚: 品.棚 ?? "S01", 品: [品],
      買取: [{ ラベル: label, 申込: { コード: 品.コード, 数量: 申込数量 }, 状況, 実在庫: [{ コード: 品.コード, 数 }] }],
    });
    notes.set(label, n);
  });
}

export const カードスリーブ名 = (): string => rc("カードスリーブ");
export const スリーブ016名 = (): string => rc("戻しスリーブM0708-CB016");

一件("S-M07-08-BASIC-004", "戻しCSV基本試験-004", sup("M0708-SUP-004", "カードスリーブ", "50", "S01"), "3", ["入庫待ち"], "〔買取番号-M0708-004〕", "3", true);
一件("S-M07-08-BASIC-007", "戻しCSV基本試験-007", sup("M0708-NOSEL-007", "M0708-NOSEL-007", "50", "S01"), "1", ["入庫待ち"], "〔買取番号-M0708-007〕");
一件("S-M07-08-BASIC-008", "戻しCSV基本試験-008", sup("M0708-INVALID-BASE-008", "M0708-INVALID-BASE-008", "50", "S01"), "1", ["入庫待ち"], "〔買取番号-M0708-008〕");
一件("S-M07-08-CBSUPPLY-016", "戻しリスト組合せ試験-M0708-CB016", sup("M0708-CB016-A", "戻しスリーブM0708-CB016", "50", "S01", "30"), "3", ["入庫待ち", "入庫済み"], "〔買取番号-M0708-CB016〕", "3", true);

// 014: サプライ品の商品名に、略称・言語・状態・色・レアリティの表記を含める（「戻しスリーブM0708-014[DOM]【JP/NM】金R」。印は表記の前の部分に付ける）
export const スリーブ014名 = (): string => `${rc("戻しスリーブM0708-014")}[DOM]【JP/NM】金R`;
一件("S-M07-08-DP-SUPNAME-014", "戻しCSV基本試験-014", { コード: rc("M0708-SUP-014"), 名前: スリーブ014名(), 基準価格: "50", 棚: "S01", 買取価格: "1" }, "3", ["入庫待ち"], "〔買取番号-M0708-014〕", "3", true);

/** 2件の買取（A・B）を作る */
function 二件(seedId: string, 注文者: string, a: サプライ, b: サプライ, 状況A: string[], 状況B: string[], la: string, lb: string, needsConfig = false): void {
  defineSeed(seedId, { needs: needsConfig ? [...NEEDS, "S-M07-08-CONFIG"] : NEEDS }, async ({ browser, notes }) => {
    const 買取: 戻し買取[] = [
      { ラベル: la, 申込: { コード: a.コード }, 状況: 状況A, 実在庫: [{ コード: a.コード, 数: "1" }] },
      { ラベル: lb, 申込: { コード: b.コード }, 状況: 状況B, 実在庫: [{ コード: b.コード, 数: "1" }] },
    ];
    const nums = await 戻しの試験データを作る(browser, seedId, { 注文者名: 注文者, 棚: "S01", 品: [a, b], 買取 });
    notes.set(la, nums[0]);
    notes.set(lb, nums[1]);
  });
}
二件("S-M07-08-BASIC-006", "戻しCSV基本試験-006", sup("M0708-FLAG-A-006", "M0708-FLAG-A-006", "50", "S01"), sup("M0708-FLAG-B-006", "M0708-FLAG-B-006", "60", "S02"), ["入庫待ち"], ["入庫待ち", "入庫済み"], "〔買取番号-M0708-006A〕", "〔買取番号-M0708-006B〕", true);
二件("S-M07-08-BASIC-009", "戻しCSV基本試験-009", sup("M0708-PART-A-009", "M0708-PART-A-009", "50", "S01"), sup("M0708-PART-B-009", "M0708-PART-B-009", "60", "S02"), ["入庫待ち"], ["入庫待ち", "入庫済み"], "〔買取番号-M0708-009A〕", "〔買取番号-M0708-009B〕");
二件("S-M07-08-CBMIXED-019", "戻しリスト組合せ試験-M0708-CB019", sup("M0708-CB019-A", "戻しスリーブM0708-CB019-A", "50", "S01", "30"), sup("M0708-CB019-B", "戻しスリーブM0708-CB019-B", "60", "S01", "30"), ["入庫待ち"], ["入庫待ち", "キャンセル済み"], "〔買取番号-M0708-CB019A〕", "〔買取番号-M0708-CB019B〕");

// ---------------------------------------------------------------------------
// カード商品を実在庫に持つ買取（002・003・005・011・015）。作り方は seeds/m07-09-card.ts の defineReturnListSeed（M07-09 と同じ部品）。
// - MASTER: 言語・状態・色・レアリティの並び順と略称タグは、共有のマスタなので書き換えず、いまの値を画面で読んで控える（M07-09 と同じ読み方）。
//   略称タグ DOM・EXP・SALE は既存の略称タグに読み替える（AAA・BBB・ALP と同じもの。シードの報告に出る）。
// - CONFIG: 本店の高額商品閾値は 100／500／未設定に書き換え、ケースの終わりに戻す。金額はシード表のまま。
// - 棚番号は既存の棚（足りなければ M07-09 の試験用の棚）、カードは既存のカード詳細（無ければ決まった名前の試験カード）に読み替える。
// - 注文者名・商品コード・商品名は実行の印つき（前の実行の買取を消さずに分けるため）。手順2の注文者名も印つきの値を入れる。
// ---------------------------------------------------------------------------

defineSeed("S-M07-08-MASTER", async ({ browser, seed }) => {
  await マスタを控える(browser, seed.シードID);
});

const 注文者名の正本: Record<string, string> = {
  "002": "戻しCSV基本試験-002", "003": "戻しCSV基本試験-003", "005": "戻しCSV基本試験-005",
  "011": "戻しCSV順序試験-011", "CB015": "戻しリスト組合せ試験-M0708-CB015",
};
/** カード商品のシードの注文者名（お名前の姓）。実行の印つき */
export const カードの注文者名 = (n: string): string => rc(注文者名の正本[n]);
/** カード商品のシードの商品名の土台（印つき）。戻しリストCSVの商品名列には、略称・言語・状態・色・レアリティを除いたこの値が出る */
export const カードの商品名 = (正本: string): string => rc(正本);
/** カード商品のシードで、シード表の棚の名前に割り当てた棚の名前 */
export const カードの棚 = (n: string, 棚名: string): string => 割り当てた棚(n, 棚名, "m0708");

const M0708の型: 戻しの型 = {
  機能: "m0708", needs: ["S-M07-08-ADM", "S-M07-08-CONFIG", "S-M07-08-MASTER"], 前提の名前: "S-M07-08-MASTER", 閾値を読む: false,
  注文者名: カードの注文者名, 品コード: (n, 枝) => rc(`M0708-${n}-${枝}`), 商品名: カードの商品名, 価格: (p) => p, 呼び名: /〔買取番号-M0708-[^〕]+〕/g,
};

const 金RF: 札 = { 色: "金", レア: "R", Foil: true };
const 黒M: 札 = { 色: "黒", レア: "M", Foil: false };
const 赤C: 札 = { 色: "赤", レア: "C", Foil: false };
const 赤M: 札 = { 色: "赤", レア: "M", Foil: false };
const 赤MF: 札 = { 色: "赤", レア: "M", Foil: true };
const 青M: 札 = { 色: "青", レア: "M", Foil: false };

// 002・003・005 の共通の品（シード表の値）
const 稲妻 = (): 品 => ({ 枝: "LGT", 名前: "稲妻", 札: 金RF, 略称: "DOM", 棚: "A01", 数: "2", 基準価格: 99, セール価格: 600 });
const 黒蓮 = (): 品 => ({ 枝: "BLK", 名前: "Black Lotus", 札: 黒M, 言語: "EN", 状態: "HP", 略称: "EXP", 棚: "A02", 数: "1", 基準価格: 100 });
const スリーブ = (): 品 => ({ 枝: "SUP", 名前: "カードスリーブ", 棚: "S01", 数: "3", 基準価格: 50 });
const セール = (): 品 => ({ 枝: "SALE", 名前: "セール確認カード", 札: 赤C, 略称: "SALE", 棚: "A03", 数: "4", 基準価格: 500, セール価格: 50 });

const 申込の読み替え = "申込に使ったサプライ品は買取価格500円・基準価格501円（シード表の申込の品の金額では申込めない）。買取明細だけに残り、実在庫には足していない";

defineReturnListSeed("S-M07-08-BASIC-002", M0708の型, "002", [
  { ラベル: "〔買取番号-M0708-002A〕", 品々: [稲妻(), 黒蓮(), スリーブ()], 申込: { 名前: "買取明細専用品", 数量: "9" } },
  { ラベル: "〔買取番号-M0708-002B〕", 品々: [セール()], 入庫済み: true },
], { 読み替え: [`1件目の申込は「${カードの商品名("買取明細専用品")}」数量9で行った（シード表の「買取明細専用品」。基準価格10円・買取価格1円では申込めないので、買取価格500円・基準価格501円にした）。2件目の申込は別のサプライ品で行った`] });
defineReturnListSeed("S-M07-08-BASIC-003", M0708の型, "003", [{ ラベル: "〔買取番号-M0708-003〕", 品々: [稲妻(), 黒蓮()] }], { 読み替え: [申込の読み替え] });
defineReturnListSeed("S-M07-08-BASIC-005", M0708の型, "005", [
  { ラベル: "〔買取番号-M0708-005A〕", 品々: [稲妻(), 黒蓮(), スリーブ()] },
  { ラベル: "〔買取番号-M0708-005B〕", 品々: [セール()], 入庫済み: true },
], { 読み替え: [申込の読み替え] });
defineReturnListSeed("S-M07-08-CBSINGLE-015", M0708の型, "CB015", [
  { ラベル: "〔買取番号-M0708-CB015〕", 品々: [{ 枝: "A", 名前: "戻しカードM0708-CB015", 札: 赤M, 略称: "DOM", 棚: "A01", 数: "2", 基準価格: 800 }] },
], { 読み替え: [申込の読み替え] });

// 011: 数量1の実在庫23件。共通値は基準価格100円・棚A01・言語JP・状態NM・非Foil・略称AAA・レアリティM・色赤（比較名だけを変える）
const 順 = (no: string, 名前: string, o: Partial<品> = {}): 品 => ({ 枝: no, 名前, 札: 赤M, 略称: "AAA", 棚: "A01", 数: "1", 基準価格: 100, ...o });
/** 011 の比較名（シード表の商品コードの番号順） */
export const 順序の比較名 = ["T-LOW", "T-MID", "T-HIGH", "T-SUP", "SH-A1", "SH-A2", "LG-JP", "LG-EN", "LG-FR", "ST-NM", "ST-HP", "FL-NON", "FL-FOIL", "TG-A", "TG-B", "RA-M", "RA-C", "CO-RED", "CO-BLUE", "CN-001", "CN-002", "AL-ALPHA", "AL-BETA"] as const;
defineReturnListSeed("S-M07-08-SORT-011", M0708の型, "011", [{
  ラベル: "〔買取番号-M0708-011〕",
  品々: [
    順("01", "T-LOW", { 基準価格: 99 }), 順("02", "T-MID"), 順("03", "T-HIGH", { 基準価格: 500 }),
    { 枝: "04", 名前: "T-SUP", 棚: "S01", 数: "1", 基準価格: 50 },
    順("05", "SH-A1"), 順("06", "SH-A2", { 棚: "A02" }),
    順("07", "LG-JP"), 順("08", "LG-EN", { 言語: "EN" }), 順("09", "LG-FR", { 言語: "FR" }),
    順("10", "ST-NM"), 順("11", "ST-HP", { 状態: "HP" }),
    順("12", "FL-NON"), 順("13", "FL-FOIL", { 札: 赤MF }),
    順("14", "TG-A"), 順("15", "TG-B", { 略称: "BBB" }),
    順("16", "RA-M"), 順("17", "RA-C", { 札: 赤C }),
    順("18", "CO-RED"), 順("19", "CO-BLUE", { 札: 青M }),
    順("20", "CN-001", { 略称: "COL", 組: { 鍵: "番号", 位: 0 } }), 順("21", "CN-002", { 略称: "COL", 組: { 鍵: "番号", 位: 1 } }),
    順("22", "AL-ALPHA", { 略称: "ALP", 組: { 鍵: "英名", 位: 0 } }), 順("23", "AL-BETA", { 略称: "ALP", 組: { 鍵: "英名", 位: 1 } }),
  ],
}], {
  要る: ["言語JP<EN", "言語EN<FR", "状態NM<HP", "レアM<C", "色赤<青", "略称AAA<BBB"],
  読み替え: [申込の読み替え, "シード表の申込の品「T-SUP」は実在庫にも足すので、申込は別のサプライ品で行った。コレクター番号（001・002・010）・英語カード名（Alpha・Beta・Common）は既存のカード詳細から、比較する組の大小の関係が同じになるものを選んだ（組でない品の番号・英名は比べないので選んだカードのまま）"],
});
