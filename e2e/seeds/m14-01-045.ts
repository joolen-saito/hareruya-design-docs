/**
 * M14-01 カード検索 のシードの続き（カード情報CSV出力の確認用カード。IT-M14-01-045）。正本: cases/M14-01_seed_data.tsv の S-M14-01-CSV-045
 *
 * 作り方（シード表の投入方法の順）:
 * 1. 前の実行の残り（カード詳細ID 249101045・249102045 のカード）があれば、カード詳細（編集・削除）の削除ボタンで消す（詳細IDが固定の値のため）。
 * 2. CSVで指定する名称のマスターを、MTGマスターデータ管理・フォーマット登録・カードセット詳細（登録）で、無ければ登録する（既にある名称は登録しない）。
 * 3. カード情報CSVアップロード画面の雛形から2行のCSVを組んで取り込む。
 * 4. 取込はマナコストの波括弧を丸括弧に置き換えて保存するので、カード編集画面でマナ・コストに「{W}」「{U}」を入れ直して登録する。
 * 5. カード一覧でカードセットを選んで検索し、2件だけ出ることを確かめ、カードIDを控える。
 * 6. キーワード能力（CSVAに「Flying」、CSVBに「Scry」）は画面で指定できないため、画面で作った印つきのカードにDBで設定する（db/m14_01.ts）。
 *
 * シード表が値を定めないもの・実行ごとに変えたもの:
 * - カードセット「SET-CSV」は、共有のカードセットに前の実行のカードが残らないよう、実行の印つきの名前（「SET-CSV-印」。日本語名・英語名とも）で新しく登録した。
 *   CSV出力の「カードセット」の値も、この名前で確かめる。略称は任意の半角英数字。
 * - カード名(日本語)「CSV日本A/B」・カード名(英語)「CSVA/B」には実行の印を付けた（同じ名前のカードが前の実行から残らないようにする）。出力でも同じ値で確かめる。
 * - ほかの値（マスターの名称・カードNo・カード詳細ID など）は、シード表のとおり。マスターの名称は共有のマスターに足すだけで、消さない。
 * - フォーマットは英語名で引く（「Standard」「Modern」「Commander」。既にあれば登録しない）。
 */
import { SETUP_ADMIN } from "../config/env";
import { カードにキーワード能力を設定する, カードのキーワード能力 } from "../db/m14_01";
import { 詳細IDのカードID } from "../db/m14_05_card_csv";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { buildCardCsv, downloadCardCsvTemplate, uploadCardCsv } from "../pages/admin/card_csv";
import { expectSaved } from "../pages/admin/common";
import { カードセットを登録する } from "../pages/admin/m14_08_cardset";
import { CardEditPage } from "../pages/admin/m14_04_card_edit";
import { CardSearchPage, select2に入れる, 検索欄 } from "../pages/admin/m14_card";
import { フォーマットを用意する, マスターを用意する, カード一覧で探す, マスター種別 } from "../pages/admin/m14_05_card_csv_upload";
import { defineSeed } from "./current_seed";
import { 画面でカードを消す } from "./m14-04";

/** カードセット「SET-CSV」の画面の名前（実行の印つき） */
export const セットCSVの名前 = (): string => rc("SET-CSV");

/** 出力される値（CSVの列名 → 値）。シード表の「各CSV出力値」。カード名・カードセットだけ実行の印つき */
export function csv045の出力値(): { A: Record<string, string>; B: Record<string, string> } {
  const A: Record<string, string> = {
    name_jp: rc("CSV日本A"), name_en: rc("CSVA"), arena_format_name_jp: "Arena日本A", arena_format_name_en: "ArenaA", text_jp: "ルールA", text_en: "RuleA",
    mana_cost: "{W}", cmc: "1", power: "1", toughness: "2", loyalty: "", cardtype: "Creature", color: "White", color_identity: "White",
    subtype: "Wizard", specialtype: "Legendary", keyword_ability: "Flying", format: "Standard", restriction_format: "Modern", ban_format: "Commander",
    set: セットCSVの名前(), rarity: "Rare", illustrator: "ArtistCSV-A", layout: "Normal", flavor_jp: "フレーバーA", flavor_en: "FlavorA",
    card_no: "CSV-A-001", promotion_type: "PromoA", foil: "1", frame: "Normal", image_jp: "img/goods/a-jp.jpg", image_en: "img/goods/a-en.jpg",
    card_detail_id: "249101045", back_card_detail_id: "", color_sequence: "1",
  };
  const B: Record<string, string> = {
    name_jp: rc("CSV日本B"), name_en: rc("CSVB"), arena_format_name_jp: "Arena日本B", arena_format_name_en: "ArenaB", text_jp: "ルールB", text_en: "RuleB",
    mana_cost: "{U}", cmc: "2", power: "2", toughness: "3", loyalty: "4", cardtype: "Sorcery", color: "Blue", color_identity: "Blue",
    subtype: "Arcane", specialtype: "Snow", keyword_ability: "Scry", format: "Modern", restriction_format: "Standard", ban_format: "Commander",
    set: セットCSVの名前(), rarity: "Uncommon", illustrator: "ArtistCSV-B", layout: "Split", flavor_jp: "フレーバーB", flavor_en: "FlavorB",
    card_no: "CSV-B-001", promotion_type: "PromoB", foil: "2", frame: "Special", image_jp: "img/goods/b-jp.jpg", image_en: "img/goods/b-en.jpg",
    card_detail_id: "249102045", back_card_detail_id: "", color_sequence: "2",
  };
  return { A, B };
}

const マスター: [マスター種別, string[]][] = [
  ["カードタイプ", ["Creature", "Sorcery"]], ["カラー", ["White", "Blue"]], ["サブタイプ", ["Wizard", "Arcane"]], ["特殊タイプ", ["Legendary", "Snow"]],
  ["レアリティ", ["Rare", "Uncommon"]], ["カードレイアウト", ["Normal", "Split"]], ["イラストレーター", ["ArtistCSV-A", "ArtistCSV-B"]],
  ["プロモーション", ["PromoA", "PromoB"]], ["色順", ["1", "2"]],
];

defineSeed("S-M14-01-CSV-045", { needs: ["S-M14-01-ADM"] }, async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const { A, B } = csv045の出力値();
  const ids = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    // 1. 前の実行の残り
    const done = new Set<string>();
    for (const d of [A.card_detail_id, B.card_detail_id]) {
      const id = 詳細IDのカードID(d);
      if (id && !done.has(id)) {
        done.add(id);
        await 画面でカードを消す(page, id, seedId);
        issue(`前の実行で作ったカード（ID ${id}、詳細ID ${d}）を画面の削除ボタンで消してから取り込んだ`);
      }
    }
    // 2. マスター
    for (const [種別, 値s] of マスター) for (const 値 of 値s) if (await マスターを用意する(page, 種別, 値, seedId)) issue(`${種別}「${値}」が無かったので登録した（共有のマスターに足しただけ。消さない）`);
    let rank = 9210;
    for (const f of ["Standard", "Modern", "Commander"]) for (const w of await フォーマットを用意する(page, f, String(rank++), seedId)) issue(`フォーマット「${f}」の登録: ${w}`);
    await カードセットを登録する(page, { 名日: セットCSVの名前(), 名英: セットCSVの名前(), 略称: `C${RUN_MARK}` }, seedId);
    issue(`カードセット「SET-CSV」は、実行の印つきの名前「${セットCSVの名前()}」で新しく登録した（共有のカードセットに前の実行のカードを残さないため）`);
    // 3. CSV（キーワード能力は空。マナコストの波括弧は取込が丸括弧に置き換える）
    const headers = await downloadCardCsvTemplate(page);
    const csv = buildCardCsv(headers, [A, B].map((r) => ({ ...r, keyword_ability: "" })));
    await uploadCardCsv(page, csv, `m1401-045-${RUN_MARK}.csv`, `${seedId}: カード情報CSVの取込`, issue);
    // 4. マナ・コストを入れ直す
    const edit = new CardEditPage(page);
    for (const r of [A, B]) {
      const found = await カード一覧で探す(page, r.name_en);
      if (found.length !== 1) throw new Error(`${seedId}: 取り込んだカード「${r.name_en}」がカード一覧に ${found.length} 件ある（1件のはず）`);
      await edit.open(found[0]);
      expect詳細ID(await edit.詳細IDs(), r.card_detail_id, seedId, r.name_en);
      await edit.基本情報を入れる({ マナ・コスト: r.mana_cost });
      const sent = await edit.登録を押す();
      if (!sent.sent) throw new Error(`${seedId}: 「${r.name_en}」のマナ・コストを入れ直して登録できない（${sent.url}）`);
      for (const w of await expectSaved(page, `${seedId}: 「${r.name_en}」のマナ・コストの入れ直し`)) issue(`警告「${w}」`);
    }
    // 5. カードセットで検索して2件だけ出ることを確かめ、カードIDを控える
    const list = new CardSearchPage(page);
    await list.open();
    await list.検索条件を展開する();
    await select2に入れる(page, 検索欄.カードセット, セットCSVの名前(), true);
    await list.検索する();
    const rows = await list.表示行();
    if (rows.length !== 2) throw new Error(`${seedId}: カードセット「${セットCSVの名前()}」で ${rows.length} 件出た（2件のはず）`);
    const idOf = (name: string): string => {
      const hit = rows.filter((x) => x.カード名.split(" / ").map((t) => t.trim()).includes(name));
      if (hit.length !== 1) throw new Error(`${seedId}: 一覧に「${name}」の行が ${hit.length} 件ある（1件のはず）`);
      return hit[0].カードID;
    };
    return { A: idOf(A.name_jp), B: idOf(B.name_jp), A英: A.name_en, B英: B.name_en };
  });
  if (!(Number(ids.A) < Number(ids.B))) throw new Error(`${seedId}: カードID ${ids.A}（CSV日本A）が ${ids.B}（CSV日本B）より小さくない`);
  notes.set("〔カードID-M1401-045A〕", ids.A);
  notes.set("〔カードID-M1401-045B〕", ids.B);
  // 6. キーワード能力（DB）
  for (const [id, r] of [[ids.A, A], [ids.B, B]] as const) {
    カードにキーワード能力を設定する(id, r.keyword_ability, `${seedId}: ${r.name_en} のキーワード能力`);
    const now = カードのキーワード能力(id);
    if (now.length !== 1 || now[0] !== r.keyword_ability) throw new Error(`${seedId}: カード「${r.name_en}」のキーワード能力が ${JSON.stringify(now)}（「${r.keyword_ability}」のはず。キーワード能力のマスターに無い可能性）`);
  }
  issue("キーワード能力（CSVAに「Flying」、CSVBに「Scry」）は画面で指定できないため、画面で作った印つきのカードにDBで設定した（カードとキーワード能力の紐付けを1行ずつ足しただけ。マスターは読むだけ）");
});

function expect詳細ID(画面の詳細ID: string[], 詳細ID: string, seedId: string, 名: string): void {
  if (!画面の詳細ID.some((t) => t.includes(詳細ID))) throw new Error(`${seedId}: カード「${名}」の詳細情報の見出しにカード詳細ID ${詳細ID} が無い（${画面の詳細ID.join(" / ")}）`);
}
