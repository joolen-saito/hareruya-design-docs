/**
 * F05-04 ネット買取商品詳細 のシードの続き（カード説明の全項目。IT-F05-04-019）。正本: cases/F05-04_seed_data.tsv の S-F05-04-CARD-019
 *
 * 作り方（シード表の投入方法の順）:
 * 1. MTGマスターデータ管理で、イラストレーター「TEST ARTIST」・カードセットブロック「タルキール」が無ければ新規の行に入れて登録する（共有のマスターに足すだけ）。
 * 2. カードセット詳細（登録）で、セット名「タルキール：龍嵐録」・ブロック「タルキール」のカードセットを登録する。
 * 3. カード新規登録で、色・コスト・カードタイプ・サブタイプ・フォーマット（使用可）・詳細情報（レアリティ・ルールテキスト・フレーバーテキスト・パワー・タフネス・カードセット・イラストレーター）を入れて登録する。
 * 4. カード商品CSV登録→商品規格登録編集（JP・NM に商品コード）は、seeds/f05-04.ts の部品（カード商品を作る）に、登録したカードを渡して行う。
 *
 * シード表が値を定めないもので、ここで決めたこと:
 * - カードセット「タルキール：龍嵐録」は、共有のカードセットを書き換えないため、実行の印つきの名前（「タルキール：龍嵐録-印」）で新しく登録した。セット名の表示はこの値で確かめる。
 *   英語名・略称・リリース日は任意の値。
 * - 商品カテゴリは、S-F05-04-CATEGORY が作った「タルキール：龍嵐録」の代わりの実行の印つきのカテゴリ（単体カード配下）。
 * - カード名(日)は正本のまま「結合試験カード」（実行の印は付けない。表示を確かめる値）。カード名(英)・商品名・商品コードには実行の印を付けた。
 * - 詳細情報のレイアウト・プロモ種別・Foil・フレームは、選択肢の先頭・「なし」・「通常」（シード表は選ぶとだけ定める）。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { カードセットを登録する } from "../pages/admin/m14_08_cardset";
import { カード詳細IDs, ensureMaster, カードを登録する } from "../pages/admin/m14_card";
import { defineSeed } from "./current_seed";
import { カード商品を作る, f0504カテゴリID, F0504カテゴリ } from "./f05-04";

/** 結合試験のカード説明の値（シード表のとおり。ケースも同じ値で確かめる） */
export const F0504_019 = {
  カード名: "結合試験カード", 色: "赤", コスト: "3R", カードタイプ: "クリーチャー", サブタイプ: "ドラゴン", レアリティ: "レア",
  カードテキスト: "飛行", フレーバーテキスト: "結合試験用", パワー: "3", タフネス: "4", 忠誠度: "5",
  セット名: "タルキール：龍嵐録", ブロック: "タルキール", イラストレーター: "TEST ARTIST", フォーマット: "スタンダード",
} as const;

/** 画面に出るセット名（実行の印つき） */
export const f0504_019のセット名 = (): string => rc(F0504_019.セット名);

defineSeed("S-F05-04-CARD-019", { needs: ["S-F05-04-CATEGORY"] }, async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const v = F0504_019;
  const 登録 = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    if (await ensureMaster(page, "イラストレーター", v.イラストレーター, v.イラストレーター, seedId)) issue(`イラストレーター「${v.イラストレーター}」が無かったので登録した`);
    if (await ensureMaster(page, "カードセットブロック", v.ブロック, "Tarkir", seedId)) issue(`カードセットブロック「${v.ブロック}」が無かったので登録した`);
    await カードセットを登録する(page, { 名日: rc(v.セット名), 名英: `Tarkir Dragonstorm F0504 019 ${RUN_MARK}`, 略称: `T${RUN_MARK}`, ブロック: v.ブロック }, seedId);
    const cardNo = `${String(Date.now()).slice(-9)}19`;
    const cardId = await カードを登録する(page, {
      カード名日: v.カード名, カード名英: rc("F0504-CARD-A-019"), 点数で見たマナ: "0", マナ・コスト: v.コスト,
      ルールテキスト日: v.カードテキスト, パワー: v.パワー, タフネス: v.タフネス, 忠誠度: v.忠誠度,
      カラー: [v.色], カードタイプ: [v.カードタイプ], サブタイプ: [v.サブタイプ],
      リーガリティ: [{ フォーマット: v.フォーマット, リーガリティ: "使用可" }],
      詳細: {
        カードセット: rc(v.セット名), レアリティ: v.レアリティ, イラストレーター: v.イラストレーター, カード番号: cardNo,
        ルールテキスト日: v.カードテキスト, フレーバー日: v.フレーバーテキスト, パワー: v.パワー, タフネス: v.タフネス, Foil: "なし", フレーム: "通常",
      },
    }, `${seedId}: カード`, issue);
    const ids = await カード詳細IDs(page);
    if (ids.length !== 1) throw new Error(`${seedId}: カード詳細IDを1つに決められない（${ids.join("、")}）`);
    return { カードID: cardId, カード詳細ID: ids[0] };
  });
  issue(`カードセット「${v.セット名}」は、共有のカードセットを書き換えないため、実行の印つきの名前「${rc(v.セット名)}」で新しく登録した。詳細情報のレイアウト・プロモ種別は選択肢の先頭、Foilは「なし」、フレームは「通常」を選んだ`);
  await カード商品を作る(browser, seedId, notes, { 名英: "F0504-CARD-A-019", 登録済み: 登録 }, {
    名: "結合試験カード", 言語: ["JP"], 買取: 100, 規格: { "JP-NM": { 商品コード: "F0504-CARD-001-019" } },
    カテゴリID: f0504カテゴリID(F0504カテゴリ.単体),
  });
  issue(`商品名・商品コードは実行の印を付けた（商品名「${rc("結合試験カード")}」・商品コード「${rc("F0504-CARD-001-019")}」）。商品カテゴリは、共有の「タルキール：龍嵐録」の代わりに S-F05-04-CATEGORY が作った実行の印つきのカテゴリ（単体カード配下）`);
});
