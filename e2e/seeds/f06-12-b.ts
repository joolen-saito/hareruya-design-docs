/**
 * F06-12 ネット買取の一括買取確認 の続き（-b）のシード（画面操作）。正本: cases/F06-12_seed_data.tsv
 * 既存の seeds/f06-12.ts（006・007）は変えない。
 *
 * - 会員は、フロントの会員登録で作る（依頼者決定 2026-10-31）。メールの前半に実行の印を付ける。
 * - ネット買取の依頼は、会員でフロントにログインして申込む（手元の環境の買取できる商品を使う）。店頭買取の依頼は、店舗を用意して会員として申込む。
 * - まとめて買取の明細（通常・個別入力）は、画面で作れない（外部のMTGバイヤーアプリの更新でしか作られない）ので作らない。
 *   依頼の持ち主・依頼の有無・ログインの有無だけで決まる応答を確かめるケース（008〜011）だけ、明細の無い依頼で実装する（条件付き）。
 */
import { Browser } from "@playwright/test";
import { 会員の最新のネット買取依頼ID, 会員の最新の店頭買取依頼ID } from "../db/f06_12";
import { available } from "../lib/db";
import { defineSeed } from "../lib/seeds";
import { 店舗を用意する, 店頭買取を申込む, ネット買取を申込む, OWNERS_STORE } from "./f06-11-b";
import { 本会員を作る } from "./f06-member";
import { SETUP_ADMIN } from "../config/env";
import { 依頼を査定完了にする, 個別入力の明細を足す, 会員のネット買取依頼, 商品を論理削除する, 規格の状態を変える, 規格を論理削除する, まとめて買取の明細を足す } from "../db/f06_12_x";
import { 印つき商品の番号 } from "../db/favorite_bulk";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { readExistingGoodsChildCategoryId } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { markedMail } from "./f06-member";

export type 依頼 = { 持ち主のメール前半: string; 買取依頼ID: string };
/** ケース番号 → 作った依頼 */
export const 依頼一覧 = new Map<string, 依頼>();
export const 参照会員のパスワード = (n: string): string => `F0612Case${n}Pwd!`;

async function 会員を作る(browser: Browser, 前半: string, パスワード: string, 名: string): Promise<string> {
  return 本会員を作る(browser, { 姓: "F06試験", 名, セイ: "シケン", メイ: "カイイン", 前半, パスワード });
}

function ネット依頼を作る(browser: Browser, 前半: string, パスワード: string, 会員ID: string): Promise<string> {
  return ネット買取を申込む(browser, 前半, パスワード, [null]).then(() => {
    if (!available) throw new Error("この環境はDB確認ができないため、作った買取依頼のIDを読めない");
    const id = 会員の最新のネット買取依頼ID(会員ID);
    if (!id) throw new Error(`会員 ${前半} のネット買取依頼が作られていない`);
    return id;
  });
}

for (const n of ["009"]) {
  defineSeed(`S-F06-12-BASE-${n}`, async ({ browser }) => {
    const 前半 = `f0612_member-${n}`;
    const 会員ID = await 会員を作る(browser, 前半, 参照会員のパスワード(n), `会員${n}`);
    依頼一覧.set(n, { 持ち主のメール前半: 前半, 買取依頼ID: await ネット依頼を作る(browser, 前半, 参照会員のパスワード(n), 会員ID) });
  });
}

defineSeed("S-F06-12-OTHER-008", async ({ browser }) => {
  // 参照会員（008）と、依頼の持ち主になる他会員
  await 会員を作る(browser, "f0612_member-008", 参照会員のパスワード("008"), "参照会員008");
  const 他前半 = "f0612_other-008";
  const 他ID = await 会員を作る(browser, 他前半, 参照会員のパスワード("008b"), "他会員008");
  依頼一覧.set("008", { 持ち主のメール前半: 他前半, 買取依頼ID: await ネット依頼を作る(browser, 他前半, 参照会員のパスワード("008b"), 他ID) });
});

defineSeed("S-F06-12-OTC-010", async ({ browser, seed }) => {
  const 前半 = "f0612_member-010";
  const 会員ID = await 会員を作る(browser, 前半, 参照会員のパスワード("010"), "会員010");
  await 店舗を用意する(browser, OWNERS_STORE, seed.シードID);
  await 店頭買取を申込む(browser, OWNERS_STORE.支店URL, 前半, 参照会員のパスワード("010"), 1);
  if (!available) throw new Error("この環境はDB確認ができないため、作った店頭買取依頼のIDを読めない");
  const id = 会員の最新の店頭買取依頼ID(会員ID);
  if (!id) throw new Error(`会員 ${前半} の店頭買取依頼が作られていない`);
  依頼一覧.set("010", { 持ち主のメール前半: 前半, 買取依頼ID: id });
});


// ---- 2026-11-16 追加: まとめて買取の明細を使うケース（001・002・003・005・012・013） ----
// 会員はフロントの会員登録、ネット買取の依頼は会員でフロントから申込む（画面）。依頼の状態「査定完了」と、まとめて買取の明細（通常・個別入力）は
// 画面で作れないので、その依頼の行だけを DB で書く（db/f06_12_x.ts）。通常の明細の商品は、グッズ商品CSV登録で作った印つきの商品（日本語・NM の規格）。
// 状態 HP の商品は、作った商品の規格の状態を DB で HP にした。削除済みの商品・規格は、明細を足したあと DB で商品を「廃止」・規格を表示しないにした。
// 会員ID・依頼ID・明細ID・商品IDの固定の番号は、画面と DB が振った番号に読み替える。

type 通常の明細 = { 名前: string; 状態?: string; 価格: number; 数量: number; 削除?: "商品" | "規格" };
type 依頼の明細 = { 通常: 通常の明細[]; 個別: { 名前: string; 価格: number; 数量: number }[] };
/** ケース番号 → 作った依頼（明細を確かめる依頼の順） */
export const 明細つきの依頼 = new Map<string, { 前半: string; パスワード: string; 依頼ID: string[] }>();

const コード = (seedId: string, i: number): string => rc(`${seedId.replace(/^S-/, "")}-P${i + 1}`);
async function 明細の商品を作る(browser: Browser, seedId: string, 名前: string[]): Promise<Map<string, { 商品ID: string; 規格ID: string }>> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const categoryId = await readExistingGoodsChildCategoryId(page);
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: `${seedId.toLowerCase()}-${Date.now()}.csv`, categoryId,
      lines: 名前.map((n) => ({ code: コード(seedId, 名前.indexOf(n)), nameJp: rc(n), nameEn: rc(n) })),
      onWarning: (w) => reportSeedIssue(seedId, `グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 180_000,
    });
  });
  const codes = 名前.map((n) => コード(seedId, 名前.indexOf(n)));
  const ids = 印つき商品の番号(codes);
  return new Map(名前.map((n, i) => [n, ids.get(codes[i])!]));
}

function define明細(seedId: string, n: string, 前半: string, パスワード: string, 依頼: 依頼の明細[]): void {
  defineSeed(seedId, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    await 会員を作る(browser, 前半, パスワード, `会員${n}`);
    const メール = markedMail(前半);
    await ネット買取を申込む(browser, 前半, パスワード, 依頼.map(() => null));
    const ids = 会員のネット買取依頼(メール);
    if (ids.length !== 依頼.length) throw new Error(`${seedId}: 会員のネット買取依頼が ${ids.length} 件（${依頼.length} 件のはず）`);
    const 通常 = 依頼.flatMap((d) => d.通常);
    const 商品 = 通常.length ? await 明細の商品を作る(browser, seedId, 通常.map((x) => x.名前)) : new Map();
    for (const x of 通常) if (x.状態 && x.状態 !== "NM") { const p = 商品.get(x.名前)!; 規格の状態を変える(seedId, p.規格ID, コード(seedId, 通常.indexOf(x)), x.状態); }
    依頼.forEach((d, i) => {
      依頼を査定完了にする(seedId, ids[i], メール);
      if (d.通常.length) まとめて買取の明細を足す(seedId, ids[i], メール, d.通常.map((x) => ({ 商品ID: 商品.get(x.名前)!.商品ID, 状態: x.状態 ?? "NM", 価格: x.価格, 数量: x.数量 })));
      if (d.個別.length) 個別入力の明細を足す(seedId, ids[i], メール, d.個別.map((x) => ({ ...x, 名前: rc(x.名前) })));
    });
    for (const x of 通常) {
      const p = 商品.get(x.名前)!; const code = コード(seedId, 通常.indexOf(x));
      if (x.削除 === "商品") 商品を論理削除する(seedId, p.商品ID, code);
      if (x.削除 === "規格") 規格を論理削除する(seedId, p.規格ID, code);
    }
    明細つきの依頼.set(n, { 前半, パスワード, 依頼ID: ids });
    issue(`会員 ${メール} がフロントでネット買取を ${ids.length} 回申込み（依頼 ${ids.join("・")}）、依頼の状態「査定完了」と、まとめて買取の明細（通常 ${通常.length} 件・個別入力 ${依頼.flatMap((d) => d.個別).length} 件）を DB で書いた。商品名は実行の印つき。通常の明細の商品はグッズ商品CSV登録で作った（日本語・NM。HP は規格の状態を DB で変えた）`);
  });
}
define明細("S-F06-12-BASE-001", "001", "f0612_member-001", "F0612Case001Pwd!", [{ 通常: [{ 名前: "通常査定商品-001", 価格: 1200, 数量: 2 }], 個別: [{ 名前: "個別入力査定商品-001", 価格: 300, 数量: 3 }] }]);
define明細("S-F06-12-BASE-002", "002", "f0612_member-002", "F0612Case002Pwd!", [{ 通常: [{ 名前: "通常査定商品-002", 価格: 1200, 数量: 2 }], 個別: [{ 名前: "個別入力査定商品-002", 価格: 300, 数量: 3 }] }]);
define明細("S-F06-12-STATES-003", "003", "f0612_member-003", "F0612Case003Pwd!", [{ 通常: [{ 名前: "状態NM商品-003", 価格: 1000, 数量: 1 }, { 名前: "状態HP商品-003", 状態: "HP", 価格: 900, 数量: 1 }], 個別: [] }]);
define明細("S-F06-12-DELETED-005", "005", "f0612_member-005", "F0612Case005Pwd!", [{ 通常: [{ 名前: "削除済み査定商品-005", 価格: 1000, 数量: 1, 削除: "商品" }, { 名前: "規格削除済み査定商品-005", 価格: 900, 数量: 1, 削除: "規格" }], 個別: [] }]);
define明細("S-F06-12-INDIV-012", "012", "dpf0612-012", "Passw0rd-F0612012", [{ 通常: [], 個別: [{ 名前: "個別入力査定商品-012", 価格: 300, 数量: 3 }] }]);
define明細("S-F06-12-OTHERREQ-013", "013", "dpf0612-013", "Passw0rd-F0612013", [
  { 通常: [{ 名前: "指定依頼商品-013", 価格: 1000, 数量: 1 }], 個別: [] },
  { 通常: [{ 名前: "別依頼商品-013", 価格: 800, 数量: 2 }], 個別: [] },
]);
// 011（一覧 IT-F06-12-010）: まとめて買取の通常明細1件・個別入力明細1件を持つ本人の依頼（正本どおり）。001 などと同じ作り方
define明細("S-F06-12-BASE-011", "011", "f0612_member-011", "F0612Case011Pwd!", [{ 通常: [{ 名前: "通常査定商品-011", 価格: 1200, 数量: 2 }], 個別: [{ 名前: "個別入力査定商品-011", 価格: 300, 数量: 3 }] }]);
