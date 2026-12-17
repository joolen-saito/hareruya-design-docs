/**
 * M10-05 送料無料条件の組合せ（受注の送料）006〜014 のシード。正本: cases/M10-05_seed_data.tsv（S-M10-05-CBORD-006〜014）
 *
 * ≪共有の設定を書き換える≫（依頼者 2026-11-16「M10-05 の 006〜014: 共有の宅配便の送料表を書き換える形でよい。一人で流す回に入れる」）
 * - 配送方法「宅配便」の都道府県別送料: 書き換える前に画面の全行（地域・サイズ・重さ・送料）を控えて registerRestore に登録し、
 *   各行の送料を 800 に書き換える。戻すのは各行の送料を控えた値へ（行は足さない・消さない。行の番号・地域・サイズ・重さは変えない）。
 *   正本の「全国一律送料に800を入力して各都道府県に適用」は今の画面に無い（行ごとの送料の欄だけ）。行ごとの送料の欄で 800 にした。
 *   書き換える前の表がサイズ・重さ別の行を持つとき（開発環境は 564 行）は、行を作り直さず（元のとおりに戻せないため）、全部の行の送料を 800 にする（2026-12-02）。
 *   行ごとの書き換えは、ページの中でまとめて行う（画面と同じ鉛筆→送料の欄→決定。1行ずつだと約10分かかった。2026-12-03）。
 *   書き換える前から全部の行が 800 のときは、前の回が戻っていない疑いとして止める（その値を元として控えないため）。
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
/** 行の見分け（地域・サイズ・重さ）。行の並びと見分けが書き換える前と同じことを確かめるのに使う */
const 見分け = (r: 行): string => `${r.地域ID}|${r.サイズ}|${r.重さ}`;
/**
 * 画面の並びの i 番目の行の送料が want[i] になるよう、違う行の送料だけを画面で書き換えて「設定」を押す。
 * 行の並びと見分け（地域・サイズ・重さ）が書き換える前（元）と同じでなければ書き換えない（行は足さない・消さない）。
 */
async function 送料を合わせる(browser: Browser, 元: 行[], want: string[], what: string): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const d = new DeliveryPage(page);
    await d.編集を開く(使う配送方法());
    const rows = await d.送料の行の値();
    if (rows.length !== 元.length || rows.some((r, i) => 見分け(r) !== 見分け(元[i]))) throw new Error(`${what}: 宅配便の送料の行（地域・サイズ・重さ）が書き換える前と違う（${rows.length} 行。前は ${元.length} 行）`);
    // 違う行だけを、ページの中でまとめて書き換える（1行ずつだと 564 行で約10分かかり、ケースの制限を超えた。2026-12-03）。
    // 行ごとの操作は画面と同じ（鉛筆→送料の欄→決定）。送料の欄には桁区切りを外した数字を入れる
    const 変更 = rows.flatMap((r, i) => (数(r.送料) !== 数(want[i]) ? [{ i, 送料: String(数(want[i])) }] : []));
    if (変更.length === 0) return;
    if (変更.some((c) => !Number.isFinite(Number(c.送料)))) throw new Error(`${what}: 入れる送料が数字でない`);
    const 結果 = await d.送料をまとめて書き換える(変更);
    const 誤り = 結果.filter((r, k) => r.入力の誤り || 数(r.欄) !== 数(変更[k].送料));
    if (誤り.length > 0) throw new Error(`${what}: ${誤り.length} 行の送料を画面で書き換えられなかった（最初は ${誤り[0].i + 1} 行目。欄=${誤り[0].欄}）。送信せずに止めた`);
    // 書き換えたあとの行の並びと見分け（地域・サイズ・重さ）が変わっていないことを、送信の前に確かめる
    const 後 = await d.送料の行の値();
    if (後.length !== 元.length || 後.some((r, i) => 見分け(r) !== 見分け(元[i]) || 数(r.送料) !== 数(want[i]))) throw new Error(`${what}: 書き換えたあとの送料の行が思ったとおりでない。送信せずに止めた`);
    // 行が多い（564 行）ので、送信の応答は長めに待つ
    const st = await d.登録を押して応答を待つ(180_000);
    if (st === null) throw new Error(`${what}: 「設定」がブラウザの入力チェックで送信されなかった`);
    await expectSaved(page, what);
  });
}
async function 送料が(browser: Browser, 元: 行[], want: string[]): Promise<boolean> {
  const rows = await 送料表を読む(browser);
  return rows.length === 元.length && rows.every((r, i) => 見分け(r) === 見分け(元[i]) && 数(r.送料) === 数(want[i]));
}

/**
 * 宅配便の47都道府県の送料を800にする（書き換える前の送料を控えて、ケースの終わりに戻す手続きを登録する）。
 * 開発環境の宅配便の送料表は、都道府県ごとにサイズ・重さ別の行がある（2026-12-02 時点で 564 行・地域 47 種。サイズか重さの指定のある行 517 行）。
 * 行を作り直す（サイズ指定なしの47行にする）と元のとおりに戻せないので、行の数・地域・サイズ・重さは変えず、全部の行の送料を800にする
 * （どのサイズ・重さの行が当たっても送料は800になる。M10-04 の 062 がゆうパケットの全部の行の送料を書き換えたのと同じ形。2026-12-02）。
 */
export async function 宅配便の送料を一律にする(browser: Browser, seedId: string, 送料: string): Promise<void> {
  await 配送方法を決める(browser, seedId);
  const 宅配便 = 使う配送方法();
  const 元 = await 送料表を読む(browser);
  const ids = 元.map((r) => r.地域ID);
  const なし = (v: string) => v === "" || 数(v) === 0;
  const 地域の数 = new Set(ids).size;
  if (地域の数 !== 47) throw new Error(`${seedId}: 宅配便の送料表の地域が ${地域の数} 種（47都道府県のはず。${元.length} 行）。書き換えずに止めた`);
  if (new Set(元.map(見分け)).size !== 元.length) throw new Error(`${seedId}: 宅配便の送料表に、地域・サイズ・重さが同じ行が2つ以上ある（${元.length} 行）。戻すときに行を見分けられないので、書き換えずに止めた`);
  // 書き換える前から全部の行が既に同じ送料なら、前の回の書き換えが戻っていない疑いが強い（2026-12-03 の 007 は時間切れで戻せず、
  // 008 以降はその 800 を「元」として控えた）。その値を元として控えると本当の元に戻せなくなるので、書き換えずに止める
  if (元.length > 1 && 元.every((r) => 数(r.送料) === 数(送料))) throw new Error(`${seedId}: 配送方法「${宅配便}」の送料表の全部の行（${元.length} 行）が既に${送料}。前の回の書き換えが戻っていない疑いがあるので、書き換えずに止めた（元の送料は .runs/shared_restore/journal.tsv の「書き換える前」の行にある）`);
  const 元の送料 = 元.map((r) => r.送料);
  registerRestore(`宅配便の都道府県別送料（${seedId}）`, 元, () => 送料を合わせる(browser, 元, 元の送料, "宅配便の送料を元の値へ戻す"), () => 送料が(browser, 元, 元の送料));
  const 一律 = 元.map(() => 送料);
  await 送料を合わせる(browser, 元, 一律, `${seedId}: 宅配便の47都道府県の送料を${送料}にする`);
  if (!(await 送料が(browser, 元, 一律))) throw new Error(`${seedId}: 宅配便の47都道府県の送料が${送料}にならない`);
  const 指定のある行 = 元.filter((r) => !なし(r.サイズ) || !なし(r.重さ)).length;
  reportSeedIssue(seedId, `配送方法「${宅配便}」の47都道府県の送料を、行ごとの送料の欄で${送料}にした（今の画面に「全国一律送料」の欄と「各都道府県に適用」のボタンが無いため）。` +
    (指定のある行 > 0
      ? `シード表は「サイズ指定なし」だが、この環境の送料表は ${元.length} 行（サイズか重さの指定のある行 ${指定のある行} 行）あり、行を作り直すと元のとおりに戻せないので、行はそのままにして全部の行の送料を${送料}にした（どの行が当たっても送料は${送料}）。`
      : "サイズ・重さは元から指定なし。") + "元の送料はケースの終わりに戻す");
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
