/**
 * F05-04 ネット買取商品詳細 のシードの続き（DB での準備が要るもの）。正本: cases/F05-04_seed_data.tsv
 * - S-F05-04-CARD-017: カード商品を画面で作り（f05-04.ts と同じ作り方）、本店ECの過去1週間の販売数量 3 を DB に足す。
 *   ≪DB に足すもの≫ 画面で作った印つきの商品の規格に付く「商品の販売数」1行だけ。ケースの終わりに消し、消えたことを DB の参照で確かめる（db/f05_04_x.ts）。
 *   「他の規格を含めた本商品の1週間販売数=3」は、規格が1つ（JP-NM）だけなので同じ値になる。
 * 作らないシード（理由は PM への報告）: LEGACY-044〜046（アプリにネット買取商品詳細へ旧商品コードから入る入口が無い）。
 * 2026-11-16 に作った: BANNER-056（販促バナーは、カテゴリの埋め込みHTML（カテゴリ登録/編集画面の「表示用HTML」）に決済・受取・発送・ポイントの4つの帯を入れて表す）。
 * 2026-11-26: LEGACY-044〜046 を足した（旧商品コードの対応は DB へ実行の印つきで足す。アプリに転送の入口が無ければケースは不合格になる）。
 */
import { defineSeed } from "./current_seed";
import { 本店ECの1週間販売数を足す, 本店ECの1週間販売数 } from "../db/f05_04_x";
import { カード商品を作る, PC幅の管理画面で, f0504カテゴリID, F0504カテゴリ } from "./f05-04";
import { CategoryPage } from "../pages/admin/category";
import { reportSeedIssue } from "../lib/seeds";
import { rc } from "../lib/run_marker";
import { 旧商品コードの対応を足す } from "../db/f03_02_prep";

defineSeed("S-F05-04-CARD-017", async ({ browser, notes, seed }) => {
  const p = await カード商品を作る(browser, seed.シードID, notes, { 名英: "F0504-CARD-A-017" }, {
    名: "F0504-CARD-001-017", 言語: ["JP"], 買取: 100, 規格: { "JP-NM": { 商品コード: "F0504-CARD-001-017" } },
  });
  const 規格ID = p.規格["JP-NM"];
  if (!規格ID) throw new Error(`${seed.シードID}: 言語JP・状態NMの規格が見つからない`);
  本店ECの1週間販売数を足す(`${seed.シードID} の販売数`, 規格ID, 3);
  const 値 = 本店ECの1週間販売数(規格ID);
  if (値 !== 3) throw new Error(`${seed.シードID}: 足した販売数が読めない（${値}）`);
});

/** 056 の販促バナー（カテゴリの埋め込みHTML）。決済・受取・発送・ポイントの4つの帯。実行の印つきの文字 */
export const 販促バナー = { 決済: rc("F0504-決済バナー"), 受取: rc("F0504-受取バナー"), 発送: rc("F0504-発送バナー"), ポイント: rc("F0504-ポイントバナー") };
export const バナーのカテゴリ = { id: "", 名: rc("タルキール：龍嵐録-F0504-056") };
defineSeed("S-F05-04-BANNER-056", { needs: ["S-F05-04-CATEGORY"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const html = Object.values(販促バナー).map((t, i) => `<div class="f0504-promo-banner" data-banner="${["payment", "receive", "shipping", "point"][i]}">${t}</div>`).join("\n");
  const 親 = f0504カテゴリID(F0504カテゴリ.単体);
  const id = await PC幅の管理画面で(browser, async (page) => {
    page.setDefaultTimeout(60_000);
    return new CategoryPage(page).createChild(親, { nameJp: バナーのカテゴリ.名, nameEn: "Tarkir Dragonstorm F0504 056", frontHide: false, htmlJa: html, htmlEn: html }, issue);
  });
  バナーのカテゴリ.id = id;
  issue(`カテゴリ「タルキール：龍嵐録」は共有のカテゴリを書き換えないため、実行の印つきのカテゴリ「${バナーのカテゴリ.名}」（ID ${id}）を画面で作り、カテゴリ登録/編集画面の埋め込みHTML（日本語・英語）に決済・受取・発送・ポイントの販促バナー（4つの帯。文字は実行の印つき）を入れた。販売側の商品カテゴリ一覧だけに出て、ネット買取側のカテゴリ一覧には出ない作りかを、ケースが読む`);
  await カード商品を作る(browser, seed.シードID, notes, { 名英: "F0504-056-CARD" }, {
    名: "F0504-056-A", 言語: ["JP"], 買取: 100, 規格: { "JP-NM": { 商品コード: "F0504-056-A" } }, カテゴリID: id,
  });
});

// ---- 旧商品コードからの転送（旧商品コードの対応は管理画面に登録の手段が無いので DB へ実行の印つきで足す） ----

export const 旧コードF0504 = { 成功: () => rc("OLD-F0504-OK-044"), 対応なし: () => rc("OLD-F0504-NONE-045"), 転送先なし: () => rc("OLD-F0504-MISSING-046") };

defineSeed("S-F05-04-LEGACY-044", async ({ browser, notes, seed }) => {
  const p = await カード商品を作る(browser, seed.シードID, notes, { 名英: "F0504-CARD-A-044" }, {
    名: "F0504-CARD-001-044", 言語: ["JP", "EN"], 買取: 100, 規格: { "JP-NM": { 商品コード: "F0504-CARD-001-044" } },
  });
  if (!p.規格["JP-NM"]) throw new Error(`${seed.シードID}: 言語JP・状態NMの規格が見つからない`);
  旧商品コードの対応を足す(`${seed.シードID}: 旧商品コードと転送先の商品の対応`, 旧コードF0504.成功(), rc("F0504-CARD-001-044"));
  reportSeedIssue(seed.シードID, `旧商品コード ${旧コードF0504.成功()}（実行の印つき）を商品コード ${rc("F0504-CARD-001-044")} に対応付けた（DBへ直接足した）`);
});
defineSeed("S-F05-04-LEGACY-045", async ({ seed }) => {
  reportSeedIssue(seed.シードID, `旧商品コード ${旧コードF0504.対応なし()}（実行の印つき）の対応は足さない。印つきなので、対応が無いことは作る前から決まっている（消すものは無い）`);
});
defineSeed("S-F05-04-LEGACY-046", async ({ seed }) => {
  旧商品コードの対応を足す(`${seed.シードID}: 旧商品コードと存在しない新商品コードの対応`, 旧コードF0504.転送先なし(), rc("F0504-MISSING-TARGET-046"));
  reportSeedIssue(seed.シードID, `旧商品コード ${旧コードF0504.転送先なし()}（実行の印つき）を、どの商品にも無い商品コード ${rc("F0504-MISSING-TARGET-046")} に対応付けた`);
});
