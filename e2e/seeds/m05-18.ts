/**
 * M05-18 出荷指示リスト生成のシード（001・003・004・012〜015・020〜022。2026-12-02）。正本: cases/M05-18_seed_data.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 *
 * 019（2026-12-04 足した）: 試験会員がフロントで支払方法「銀行振込」を選んで注文する（新しいアプリは銀行振込の注文だけを対応状況「入金待ち」で受け付ける。
 * 管理画面では注文受領から入金待ちへ変えられない）。管理者 qf-m0518-admin は作らず E2E の試験管理者で操作する。
 * 作り方: グッズ商品CSV登録＋在庫の入庫・承認で商品を作り（pages/admin/f04_setup.ts）、フロントで登録した試験会員がその商品を注文する
 * （pages/front/m05_front_order.ts。配送方法は出荷指示リストから除外しないもの）。注文番号は注文した順に大きくなる。
 * 画面で作れない状態（注文日時・発送日・購入処理中/キャンセルの対応状況）は、この実行の試験会員の受注にだけ DB で書く（依頼者決定 2026-11-10）。
 *
 * 正本の外の補い（読み替え。エビデンスの注記にも出す）:
 * - 管理者 m0518_admin は作らず、E2E の試験管理者（SETUP_ADMIN）で操作する（メンバーを増やさない。判断待ち28番）。013 の「M05-18試験管理者が記録」は、この管理者の番号で確かめる。
 * - 注文タイプは開発環境のマスタ（通常・予約・大量）が既にあることを確かめるだけ（書き換えない）。
 * - 受注サブ情報: 新しいアプリには受注サブ情報の表が無く、作れない。「受注サブ情報あり」は作らずに流す。
 * - 配送方法「M0518配送001」などの新規登録はせず、既存の「出荷指示リストから除外しない」配送方法で注文する（フロントの注文の部品が選ぶ）。
 * - 商品コード・商品名・会員のメールアドレスに実行の印を付ける。
 */
import { SETUP_ADMIN } from "../config/env";
import { 受注IDの } from "../db/m05_09";
import { 受注の対応状況を書き足す, 受注日時を書き足す } from "../db/m05_09";
import { 受注の対応状況と出荷指示日, 注文タイプ, 注文番号の受注の数, 発送日を書く, 管理者の番号 } from "../db/m05_18";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { 会員が商品を注文する } from "../pages/front/m05_front_order";
import { markedMail, 本会員を作る } from "./f06-member";
import { Browser } from "@playwright/test";

const PW = "Passw0rd!M0518E2E";
type 受注 = { 受注ID: string; 注文番号: string };

/** 商品1件（在庫 件数+2）と試験会員1人を作り、会員がその商品を1個ずつ 件数 回注文する。受注を注文した順に返す */
async function 受注を作る(browser: Browser, seedId: string, 番号: string, 件数: number, issue: (m: string) => void): Promise<{ メール: string; 受注: 受注[] }> {
  const made = await 商品を作って入庫する(browser, seedId, [{ 商品コード: rc(`M0518-${番号}-P`), 商品名: rc(`通常商品M0518-${番号}`), 価格: "1000", 入庫数: 件数 + 2 }], issue);
  await 本会員を作る(browser, { 姓: "出荷指示", 名: `試験${番号}`, セイ: "シュッカシジ", メイ: "シケン", 前半: `m0518-${番号}`, パスワード: PW });
  const メール = markedMail(`m0518-${番号}`);
  const 受注: 受注[] = [];
  for (let i = 0; i < 件数; i++) {
    const 注文番号 = await 会員が商品を注文する(browser, { メール, パスワード: PW }, [{ 商品ID: made[0].productId, 数量: 1 }], `${seedId}: ${i + 1}件目の注文`);
    受注.push({ 受注ID: 受注IDの(注文番号, メール), 注文番号 });
  }
  issue(`商品 ${made[0].商品コード}（商品ID ${made[0].productId}）を作り、試験会員 ${メール} がフロントで ${件数} 回注文した（受注ID ${受注.map((x) => x.受注ID).join("・")}・注文番号 ${受注.map((x) => x.注文番号).join("・")}）。配送方法は出荷指示リストから除外しない既存のもの。受注サブ情報は新しいアプリに表が無く作っていない`);
  return { メール, 受注 };
}

defineSeed("S-M05-18-ADM", async ({ notes, seed }) => {
  const id = 管理者の番号(SETUP_ADMIN.loginId);
  notes.set("〔管理者ID-M0518-共有〕", id);
  reportSeedIssue(seed.シードID, `管理者 m0518_admin は作らず、E2E の試験管理者（管理者ID ${id}）で操作した（メンバーを増やさない）`);
});

defineSeed("S-M05-18-TYPE-MASTER", async ({ seed }) => {
  const t = 注文タイプ();
  const want = [["1", "通常"], ["2", "予約"], ["3", "大量"]];
  const ng = want.filter(([id, n]) => !t.some((x) => x.id === id && x.名前 === n));
  if (ng.length) throw new Error(`${seed.シードID}: 注文タイプのマスタに ${ng.map((x) => x.join("=")).join("・")} が無い`);
  reportSeedIssue(seed.シードID, "注文タイプ 通常（1）・予約（2）・大量（3）が開発環境のマスタにあることを DB で確かめた（全員が使うマスタなので登録・退避はしていない）");
});

/** 1件の受注のシード（注文日時 2026-08-15 10:00） */
for (const n of ["001", "012", "013", "014"]) {
  defineSeed(`S-M05-18-BASE-${n}`, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const r = await 受注を作る(browser, seed.シードID, n, 1, issue);
    受注日時を書き足す(`${seed.シードID}: 注文日時`, [r.受注[0].受注ID], r.メール, "2026-08-15 10:00:00");
    notes.set(`〔受注ID-M0518-${n}〕`, r.受注[0].受注ID);
    notes.set(`〔注文番号-M0518-${n}〕`, r.受注[0].注文番号);
    issue("注文日時 2026-08-15 10:00 は DB で書いた");
  });
}

/** 2〜3件の受注のシード。後ろの受注に発送日・対応状況を DB で書く */
function 複数の受注(seedId: string, n: string, 文字: string[], 書く: (r: { メール: string; 受注: 受注[] }, issue: (m: string) => void, what: string) => void): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const r = await 受注を作る(browser, seed.シードID, n, 文字.length, issue);
    書く(r, issue, seed.シードID);
    文字.forEach((c, i) => { notes.set(`〔受注ID-M0518-${n}${c}〕`, r.受注[i].受注ID); notes.set(`〔注文番号-M0518-${n}${c}〕`, r.受注[i].注文番号); });
  });
}
const 発送日つき = (r: { メール: string; 受注: 受注[] }, issue: (m: string) => void, what: string) => {
  発送日を書く(`${what}: 2件目の発送日`, [r.受注[1].受注ID], r.メール, "2026-08-14 12:00:00");
  issue(`2件目の受注 ${r.受注[1].受注ID} の発送日 2026-08-14 12:00 は DB で書いた`);
};
複数の受注("S-M05-18-SHIPPING-DATE-003", "003", ["A", "B"], 発送日つき);
複数の受注("S-M05-18-DP-MIXED-021", "021", ["A", "B"], 発送日つき);
複数の受注("S-M05-18-DP-MIXED-022", "022", ["A", "B"], 発送日つき);
複数の受注("S-M05-18-DP-MULTI-020", "020", ["A", "B"], () => { /* 2件とも対象 */ });
複数の受注("S-M05-18-STATUS-004", "004", ["A", "B", "C"], (r, issue, what) => {
  受注の対応状況を書き足す(`${what}: 2件目を購入処理中に`, [r.受注[1].受注ID], r.メール, "購入処理中");
  受注の対応状況を書き足す(`${what}: 3件目をキャンセルに`, [r.受注[2].受注ID], r.メール, "キャンセル");
  issue(`2件目 ${r.受注[1].受注ID} を購入処理中、3件目 ${r.受注[2].受注ID} をキャンセルにした（DB。画面からはこの状態にできない）`);
});

defineSeed("S-M05-18-NO-TARGET-015", async ({ seed }) => {
  const n = 注文番号の受注の数("519900");
  if (n) throw new Error(`${seed.シードID}: 注文番号 519900 の受注が ${n} 件ある（0件のはず。ほかの方の受注かもしれないので消さない）`);
  reportSeedIssue(seed.シードID, "注文番号 519900 の受注が0件であることを DB で数えて確かめた（消すものは無かった）");
});

// ---- 018・023（2026-12-02 足した） ----
/** 商品名ごとに商品を1件ずつ作り（在庫3）、試験会員が並べた順に1件ずつ注文する（先頭商品名＝その商品名） */
async function 名前の違う受注を作る(browser: Browser, seedId: string, 番号: string, 商品名: string[], issue: (m: string) => void): Promise<{ メール: string; 会員ID: string; 受注: 受注[] }> {
  const made = await 商品を作って入庫する(browser, seedId, 商品名.map((n, i) => ({ 商品コード: rc(`M0518-${番号}-P${i + 1}`), 商品名: rc(n), 価格: "1000", 入庫数: 3 })), issue);
  const 会員ID = await 本会員を作る(browser, { 姓: "出荷指示", 名: `試験${番号}`, セイ: "シュッカシジ", メイ: "シケン", 前半: `m0518-${番号}`, パスワード: PW });
  const メール = markedMail(`m0518-${番号}`);
  const 受注: 受注[] = [];
  for (const [i, p] of made.entries()) {
    const 注文番号 = await 会員が商品を注文する(browser, { メール, パスワード: PW }, [{ 商品ID: p.productId, 数量: 1 }], `${seedId}: ${i + 1}件目の注文`);
    受注.push({ 受注ID: 受注IDの(注文番号, メール), 注文番号 });
  }
  issue(`商品 ${made.map((p) => `${p.商品名}（${p.商品コード}）`).join("・")} を作り、試験会員 ${メール}（会員ID ${会員ID}）がフロントで1件ずつ注文した（受注ID ${受注.map((x) => x.受注ID).join("・")}・注文番号 ${受注.map((x) => x.注文番号).join("・")}）。受注サブ情報は新しいアプリに表が無く作っていない`);
  return { メール, 会員ID, 受注 };
}

for (const id of ["S-M05-18-L-ADM", "S-M05-18-RE-ADM"]) {
  defineSeed(id, async ({ seed }) => { reportSeedIssue(seed.シードID, "シード表の管理者は作らず、E2E の試験管理者で操作する（メンバーを増やさない。判断待ち28番）"); });
}
for (const id of ["S-M05-18-L-TYPE", "S-M05-18-RE-TYPE"]) {
  defineSeed(id, async ({ seed }) => {
    const t = 注文タイプ();
    if (!["通常", "予約", "大量"].every((n) => t.some((x) => x.名前 === n))) throw new Error(`${seed.シードID}: 注文タイプのマスタに 通常・予約・大量 がそろっていない`);
    reportSeedIssue(seed.シードID, "注文タイプ 通常・予約・大量 が開発環境のマスタにあることを DB で確かめた（書き換えない）");
  });
}
defineSeed("S-M05-18-L-ORD-018", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const r = await 名前の違う受注を作る(browser, seed.シードID, "018", ["通常商品", "予約商品"], issue);
  ["A", "B"].forEach((c, i) => { notes.set(`〔受注ID-M0518-018${c}〕`, r.受注[i].受注ID); notes.set(`〔注文番号-M0518-018${c}〕`, r.受注[i].注文番号); });
});
defineSeed("S-M05-18-RE-ORD-023", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const r = await 名前の違う受注を作る(browser, seed.シードID, "023", ["通常商品RE001"], issue);
  notes.set("〔会員ID-M0518-RE001〕", r.会員ID);
  notes.set("〔注文番号-M0518-RE001〕", r.受注[0].注文番号);
  notes.setExtra("〔受注ID-M0518-RE001〕", r.受注[0].受注ID);
});

// ---- 019（2026-12-04 足した） ----
/** 019 の試験会員（ブラウザAでログインする。メールアドレスは実行の印つき） */
export const QF019_会員 = { 前半: "qf-m0518-001", パスワード: "Passw0rd!M0518QF" };
defineSeed("S-M05-18-QF-ADM", async ({ seed }) => { reportSeedIssue(seed.シードID, "管理者 qf-m0518-admin は作らず、E2E の試験管理者で操作する（メンバーを増やさない。判断待ち28番）"); });
defineSeed("S-M05-18-QF-TYPE", async ({ seed }) => {
  const t = 注文タイプ();
  const want = [["1", "通常"], ["2", "予約"], ["3", "大量"]];
  const ng = want.filter(([id, n]) => !t.some((x) => x.id === id && x.名前 === n));
  if (ng.length) throw new Error(`${seed.シードID}: 注文タイプのマスタに ${ng.map((x) => x.join("=")).join("・")} が無い`);
  reportSeedIssue(seed.シードID, "注文タイプ 通常（1）・予約（2）・大量（3）が開発環境のマスタにあることを DB で確かめた（書き換えない）");
});
defineSeed("S-M05-18-QF-ORDER-019", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const made = await 商品を作って入庫する(browser, seed.シードID, [{ 商品コード: rc("QF-M0518-001"), 商品名: rc("QF出荷指示商品-001"), 価格: "1000", 入庫数: 3 }], issue);
  await 本会員を作る(browser, { 姓: "出荷指示", 名: "試験QF", セイ: "シュッカシジ", メイ: "シケン", 前半: QF019_会員.前半, パスワード: QF019_会員.パスワード });
  const メール = markedMail(QF019_会員.前半);
  const 注文番号 = await 会員が商品を注文する(browser, { メール, パスワード: QF019_会員.パスワード }, [{ 商品ID: made[0].productId, 数量: 1 }], `${seed.シードID}: 注文`, { 支払方法: ["銀行振込"] });
  const 受注ID = 受注IDの(注文番号, メール);
  const s = 受注の対応状況と出荷指示日(受注ID);
  if (s.対応状況 !== "入金待ち") throw new Error(`${seed.シードID}: 銀行振込で注文した受注 ${受注ID} の対応状況が「${s.対応状況}」（入金待ちのはず）`);
  if (s.出荷指示日) throw new Error(`${seed.シードID}: 受注 ${受注ID} に出荷指示日 ${s.出荷指示日} がある`);
  notes.set("〔注文番号-M0518-QF001〕", 注文番号);
  notes.setExtra("〔受注ID-M0518-QF001〕", 受注ID);
  issue(`商品 ${made[0].商品名}（${made[0].商品コード}・数量1）を作り、試験会員 ${メール} がフロントで支払方法「銀行振込」を選んで注文した（注文番号 ${注文番号}・受注ID ${受注ID}・対応状況 入金待ち・出荷指示日なし）。` +
    "配送方法は「QFM0518配送001」を新しく作らず、既存の出荷指示リストから除外しない配送方法を選んだ。受注サブ情報は新しいアプリに表が無く作っていない");
});
