/**
 * M10-05 送料無料条件の組合せ（受注の送料）006〜014 のシード。正本: cases/M10-05_seed_data.tsv（S-M10-05-CBORD-006〜014）
 *
 * ≪共有の設定を書き換える≫（依頼者 2026-11-16「M10-05 の 006〜014: 共有の宅配便の送料表を書き換える形でよい。一人で流す回に入れる」）
 * - 配送方法「宅配便」の都道府県別送料: 書き換える前に画面の全行（地域・サイズ・重さ・送料）を控えて registerRestore に登録し、
 *   各行の送料を 800 に書き換える。戻すのは各行の送料を控えた値へ（行は足さない・消さない。行の番号・地域・サイズ・重さは変えない）。
 *   正本の「全国一律送料に800を入力して各都道府県に適用」は今の画面に無い（行ごとの送料の欄だけ）。行ごとの送料の欄で 800 にした。
 *   書き換える前の表が「47都道府県が1行ずつ・サイズと重さの指定なし」でなければ、書き換えずに止める（行を作り直すと元のとおりには戻せないため）。
 * - 本店の店舗基本設定: seeds/m10-05.ts の 015〜019 と同じ部品（控えて書き換え、ケースの終わりに戻す）。7つのトグルは書き換えない（015〜019 と同じ）。
 * 書き換えている時間を短くするため、会員・商品を先に作り、最後に送料表と店舗基本設定を書き換える。
 *
 * シードでの解釈（seeds/m10-05.ts と同じ）: 会員のメール・商品コードには実行の印を付ける。スマレジ店舗コードは10文字（SHOP5CB0nn）にする。
 * 会員Aのカートは空のまま（ケースの手順でカートに入れる）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { expectSaved } from "../pages/admin/common";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { DeliveryPage } from "../pages/admin/m10_06_delivery";
import { markedMail, 本会員を作る } from "./f06-member";
import { 保存済み, 本店の基本設定を書き換える } from "./m10-05";

export const 宅配便 = "宅配便";
/** 開発環境には配送方法「宅配便」が無い（配送方法のマスタは全員が使うので足さない）。無いときは国内向けの「ゆうパック」で読み替える（M05-22・M05-23 と同じ読み替え） */
const 読み替え先 = "ゆうパック";
let 使う名前 = "";
/** シードで送料表を書き換えた配送方法の名前（宅配便、無ければゆうパック）。ケースの注文で選ぶ配送方法 */
export function 使う配送方法(): string {
  if (!使う名前) throw new Error("M10-05 の配送方法をまだ決めていない（シードの前）");
  return 使う名前;
}
async function 配送方法を決める(browser: Browser, seedId: string): Promise<void> {
  if (使う名前) return;
  const 有る = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const d = new DeliveryPage(page);
    await d.openList();
    return (await d.行(宅配便).count()) > 0;
  });
  使う名前 = 有る ? 宅配便 : 読み替え先;
  if (!有る) reportSeedIssue(seedId, `配送方法「${宅配便}」がこの環境に無いので、国内向けの「${読み替え先}」で読み替えた（配送方法のマスタは全員が使うので足さない）`);
}
const 数 = (s: string) => Number(String(s).replace(/,/g, "") || "NaN");

type 行 = { 地域ID: string; 地域: string; サイズ: string; 重さ: string; 送料: string };
async function 送料表を読む(browser: Browser): Promise<行[]> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const d = new DeliveryPage(page);
    await d.編集を開く(使う配送方法());
    return d.送料の行の値();
  });
}
/** 地域IDごとの送料（want）になるよう、違う行の送料だけを画面で書き換えて「設定」を押す */
async function 送料を合わせる(browser: Browser, want: Map<string, string>, what: string): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const d = new DeliveryPage(page);
    await d.編集を開く(使う配送方法());
    const rows = await d.送料の行の値();
    if (rows.length !== want.size || rows.some((r) => !want.has(r.地域ID))) throw new Error(`${what}: 宅配便の送料の行が書き換える前と違う（${rows.length} 行）`);
    let n = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = want.get(rows[i].地域ID)!;
      if (数(rows[i].送料) !== 数(v)) { await d.送料を書き換える(i, v); n++; }
    }
    if (n === 0) return;
    const st = await d.登録を押して応答を待つ();
    if (st === null) throw new Error(`${what}: 「設定」がブラウザの入力チェックで送信されなかった`);
    await expectSaved(page, what);
  });
}
async function 送料が(browser: Browser, want: Map<string, string>): Promise<boolean> {
  const rows = await 送料表を読む(browser);
  return rows.length === want.size && rows.every((r) => want.has(r.地域ID) && 数(r.送料) === 数(want.get(r.地域ID)!));
}

/** 宅配便の47都道府県の送料を800にする（書き換える前の送料を控えて、ケースの終わりに戻す手続きを登録する） */
export async function 宅配便の送料を一律にする(browser: Browser, seedId: string, 送料: string): Promise<void> {
  await 配送方法を決める(browser, seedId);
  const 宅配便 = 使う配送方法();
  const 元 = await 送料表を読む(browser);
  const ids = 元.map((r) => r.地域ID);
  const なし = (v: string) => v === "" || 数(v) === 0;
  if (元.length !== 47 || new Set(ids).size !== 47 || 元.some((r) => !なし(r.サイズ) || !なし(r.重さ))) {
    throw new Error(`${seedId}: 宅配便の送料表が「47都道府県が1行ずつ・サイズと重さの指定なし」でない（${元.length} 行・地域 ${new Set(ids).size} 種・サイズか重さの指定のある行 ${元.filter((r) => !なし(r.サイズ) || !なし(r.重さ)).length} 行）。` +
      "行を作り直すと元のとおりに戻せないので、書き換えずに止めた");
  }
  const 元の送料 = new Map(元.map((r) => [r.地域ID, r.送料]));
  registerRestore(`宅配便の都道府県別送料（${seedId}）`, 元, () => 送料を合わせる(browser, 元の送料, "宅配便の送料を元の値へ戻す"), () => 送料が(browser, 元の送料));
  const 一律 = new Map(元.map((r) => [r.地域ID, 送料]));
  await 送料を合わせる(browser, 一律, `${seedId}: 宅配便の47都道府県の送料を${送料}にする`);
  if (!(await 送料が(browser, 一律))) throw new Error(`${seedId}: 宅配便の47都道府県の送料が${送料}にならない`);
  reportSeedIssue(seedId, `配送方法「${宅配便}」の47都道府県の送料を、行ごとの送料の欄で${送料}にした（今の画面に「全国一律送料」の欄と「各都道府県に適用」のボタンが無いため。サイズ・重さは元から指定なし）。元の送料はケースの終わりに戻す`);
}

export type 組合せの会員 = { メール: string; パスワード: string };
const 作った = new Map<string, 組合せの会員>();
export function 組合せの会員の(番号: string): 組合せの会員 {
  const m = 作った.get(番号);
  if (!m) throw new Error(`M10-05 の ${番号} の会員をまだ作っていない`);
  return m;
}
/** 006〜014 の送料無料条件（金額・数量。空は設定なし） */
export const 組合せの条件: Record<string, [金額: string, 数量: string]> = {
  "006": ["", ""], "007": ["", "10"], "008": ["", "3"], "009": ["10000", ""], "010": ["10000", "10"], "011": ["10000", "3"],
  "012": ["3000", ""], "013": ["3000", "10"], "014": ["3000", "3"],
};
export const 組合せの店名 = (番号: string): string => `組合せ店舗${番号}`;

for (const [n, [金額, 数量]] of Object.entries(組合せの条件)) {
  defineSeed(`S-M10-05-CBORD-${n}`, async ({ browser, seed, notes }) => {
    const id = seed.シードID;
    const パスワード = `Passw0rd-CBM1005${n}`;
    const 会員ID = await 本会員を作る(browser, { 姓: "M1005試験", 名: n, セイ: "シケン", メイ: "カイイン", 前半: `cbm1005-${n}`, パスワード });
    const [商品] = await 商品を作って入庫する(browser, id, [{
      商品コード: rc(`M1005CB-A-${n}`), 商品名: rc(`M1005CB-A-${n}`), 価格: "1000", 入庫数: 10, 入庫方法: "在庫編集", 在庫変動理由: "結合テスト用", CSVの値: { 販売制限数: "10" },
    }], (m) => reportSeedIssue(id, m));
    notes.set(`〔会員ID-M1005-${n}〕`, 会員ID);
    notes.set(`〔商品ID-M1005-${n}〕`, 商品.productId);
    作った.set(n, { メール: markedMail(`cbm1005-${n}`), パスワード });
    await 宅配便の送料を一律にする(browser, id, "800");
    await 本店の基本設定を書き換える(browser, id, 保存済み(組合せの店名(n), `SHOP5CB${n}`, 金額, 数量));
  });
}
