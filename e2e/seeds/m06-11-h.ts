/**
 * M06-11 戻しリストPDF出力（店頭買取）のシードのうち、本店（店舗ID 1）の棚番号の並びを使うもの（2026-11-26 に足した 004・029）。正本: cases/M06-11_seed_data.tsv
 *
 * 作り方は seeds/m06-10.ts の「本店の買取」と同じ（商品はカード商品CSV登録、買取はフロントの店頭買取査定申込 → 入庫待ち → 実在庫の編集で商品を追加）。
 * 読み替え:
 * - 本店は店舗ID 1 そのもの（棚番号の並びを使うのは本店だけ）。管理者は本店を操作できる専用の管理者（M0610_HONTEN_ADMIN）。
 * - 棚番号「A01」「B02」「M0611-029-S1」「M0611-029-S2」は、共有のマスタに行を足さず、既存の棚番号を並び順の昇順で先頭＝先に出る棚・2番目＝あとに出る棚として使う。
 * - 商品名「SHELF-A01」「SHELF-B02」「M0611-029-A」「M0611-029-B」は実行の印つき。買取番号は買取一覧の査定ID（画面が振るので控えた番号）。
 * - 029 は本店の高額商品閾値を 1000・5000・10000 にする（店舗基本設定。ケースの終わりに基盤が戻す）。004 は閾値を書き換えない（同じ金額の2商品の順だけを見る）。
 * - 言語・状態・レアリティ・色などの並び順属性は、2商品で同じ（日本語・NM・非Foil・C・同じカラー）にそろえた。
 */
import { defineSeed } from "./current_seed";
import { Notes } from "../lib/notes";
import { reportSeedIssue } from "../lib/seeds";
import { rc } from "../lib/run_marker";
import { 作る, 品, 定義 } from "./m06-10";

function 本店の棚つき2商品(seedId: string, 申込者の姓: string, 呼び名: string, 商品: [string, string], 価格: number, 閾値?: [string, string, string]): void {
  defineSeed(seedId, { needs: ["S-M06-11-ADM", "S-M06-11-REF"] }, async ({ browser, notes, seed }) => {
    const 品々: 品[] = [{ 名: 商品[0], 価格, 棚: 0 }, { 名: 商品[1], 価格, 棚: 1 }];
    const d: 定義 = { 店: "honten", 買取: [{ ラベル: 呼び名, 品: 品々 }], 閾値を書き換えない: !閾値, 本店の閾値: 閾値 };
    const [id] = await 作る(browser, seedId, 申込者の姓, d);
    notes.set(呼び名, id);
    // シード表の〔実在庫ID-…A〕〔…B〕は、画面に表示されない実在庫を買取詳細画面の実在庫情報の商品名の行で指す呼び名（seeds/m06-11.ts の買取シードと同じ控え方）。
    // 呼び名の英字の順に、商品を並べた順の商品名（実行の印つき）を控える
    const 実在庫ラベル = [...new Set(Notes.labelsIn(seed["状態・属性"] + seed.投入方法).filter((l) => /^〔実在庫ID-M0611-[^〕…]+〕$/.test(l)))].sort();
    実在庫ラベル.forEach((l, i) => { if (i < 商品.length) notes.set(l, rc(商品[i])); });
    if (実在庫ラベル.length) reportSeedIssue(seedId, `${実在庫ラベル.join("・")} は、画面に表示されない実在庫を商品名の行で指す呼び名なので、商品を並べた順に商品名を控えた`);
  });
}

本店の棚つき2商品("S-M06-11-SORT-SHELF-004", "戻しPDF004", "〔買取番号-M0611-004〕", ["SHELF-A01", "SHELF-B02"], 6000);
本店の棚つき2商品("S-M06-11-CBSHELF-029", "戻しPDF029", "〔買取番号-M0611-029〕", ["M0611-029-A", "M0611-029-B"], 12000, ["1000", "5000", "10000"]);
