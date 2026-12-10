/**
 * M05-21 ピッキングリスト印刷の、状態 EX の明細の並び（064・065）。正本: cases/M05-21_test_cases.tsv
 * 2026-12-11 追加（依頼者「すべておすすめで」: 印つきのカードの状態 EX を DB で足し、ケースが終わったらすぐ消す。
 * 2026-12-07 の「足さない」（判断待ち17番）を見直した）。判定済みのケースの指紋を変えないため、別のファイルに書く。
 *
 * 流れ: シード（商品・受注・出荷指示リスト）は事前準備で、乙も NM の商品規格のまま作り終える → 管理画面にログイン →
 * カードの状態のマスタに印つきの EX の行を足し、乙の E2E の商品規格だけ EX にする（db/m05_21_card_state_ex.ts）→
 * 正本の手順1〜4（出荷指示リスト詳細で受注を選び、ピッキングリスト印刷を押し、印刷画面を読む）→ 乙の商品規格を NM へ戻し、
 * EX の行を参照する行が無いことを確かめてから消し、消えたことを DB で確かめる → 期待結果を確かめる。
 * 確かめ方は m05-21-b.spec.ts の 並びを見る（066・067 など）と同じ（980円未満のグループの行の順序・商品名欄・色/R欄）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { PickingPrintPage, ピッキングのページ, ピッキングの行, ピッキングリストを読む } from "../../pages/admin/m05_21_picking";
import { M0521_ADMIN } from "../../seeds/m05-21";
import { EXの状態で流す } from "../../db/m05_21_card_state_ex";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 低 = "商品単位_980円未満";
const 行の文 = (pages: ピッキングのページ[]) => pages.map((p) => `【${p.見出し}】${p.行.map((r) => `${r.No}:${r.商品名}(略称 ${r.略称 || "空"}・色/R ${r.色R || "空"}・${r.数})`).join(" ")}`).join(" / ") || "（グループ無し）";

const 作りの補い = [
  "略称タグ・棚番号・試験用カードは印つきで作った（棚番号の名前は入力チェックを通らないので、E2E の棚番号の行だけ DB で正本の名前に書き換えた）。商品のカテゴリは「カード」へ付け替えず、グッズ商品CSV登録のカテゴリのまま（カードとサプライの分かれ目は、商品にカード詳細が付いているかで決まる）",
  "商品名の先頭の [略称タグ] は、印つきの略称タグの名前で書いた（ピッキングリストは商品の略称タグの名前で [〜] を取り除くため）。ほかの部分は正本の表記のまま",
  "色順（白＝順序1）は、全員が使う色順のマスタを書き換えないため、開発環境に元からある色順「白」で読み替えた",
  "乙の状態 EX: 開発環境のカードの状態のマスタに EX が無く、足す画面も無いので、シードでは乙も NM の商品規格で作り、手順1の直前に、マスタへ印つきの EX の行（コード EX・名前(英)に実行の印）を DB で足して乙の E2E の商品規格だけ EX にした。" +
    "手順4で印刷画面を読み終えたらすぐ乙を NM へ戻し、EX の行を参照する行が無いことを確かめてから消した（全員が使うマスタのため、足している時間を短くした。依頼者 2026-12-11「すべておすすめで」）。期待結果は、読み終えた印刷画面の内容で確かめた",
];

const 白R = (名: string) => ({ 名, 色R: "白/R" });

/** 064・065: 甲（JP・NM）→ 乙（JP・EX）の順。乙の状態だけ、手順の間 EX にする */
function EXの並びを見る(番号: string, 順: { 名: string; 色R: string }[]) {
  return async (ctx: CaseCtx): Promise<void> => {
    const { page, notes, step, expected } = ctx;
    await loginAdmin(page, M0521_ADMIN);
    const p = new PickingPrintPage(page);
    let popup!: Page; let pages: ピッキングのページ[] = []; let 行: ピッキングの行[] = [];
    await EXの状態で流す(`IT-M05-21-${番号}`, rc(`M0521-${番号}-B`), async () => {
      await step(1, async () => { expect(await p.詳細を開く(notes.get(`〔出荷指示リストID-M0521-${番号}〕`)), "出荷指示リスト詳細画面の応答").toBeLessThan(400); });
      await step(2, async () => {
        await p.受注を選ぶ([notes.get(`〔受注ID-M0521-${番号}〕`)]);
        note(`注文番号 ${notes.get(`〔注文番号-M0521-${番号}〕`)} の受注（受注ID ${notes.get(`〔受注ID-M0521-${番号}〕`)}）の行を選んだ`);
      });
      await step(3, async () => { popup = await p.印刷を押す(); });
      await step(4, async () => {
        pages = await ピッキングリストを読む(popup);
        行 = pages.filter((x) => x.グループ === 低).flatMap((x) => x.行);
        note(`ピッキングリスト印刷画面: ${行の文(pages)}`);
      });
    }, note);
    await expected(async () => {
      for (const m of 作りの補い) supplement(m);
      expect.soft(pages.some((x) => x.グループ === 低), `「${低}」のグループがある`).toBe(true);
      const names = 行.map((r) => r.商品名);
      const 位置 = 順.map((r) => names.indexOf(r.名));
      expect.soft(位置.every((i) => i >= 0), `${低}のグループに ${順.map((r) => `「${r.名}」`).join("・")} の行がある（商品名欄の表示）`).toBe(true);
      expect.soft(位置, `${低}のグループの行が ${順.map((r) => `「${r.名}」`).join("→")} の順`).toEqual([...位置].sort((a, b) => a - b));
      for (const r of 順) {
        const row = 行.find((x) => x.商品名 === r.名);
        expect.soft(row?.色R ?? "（行が無い）", `「${r.名}」の行の色/R欄`).toBe(r.色R);
      }
    });
  };
}

caseTest("IT-M05-21-064", EXの並びを見る("064", [白R("前半甲-M0521-CB064 後半甲-M0521-CB064"), 白R("前半乙-M0521-CB064 後半乙-M0521-CB064")]));
caseTest("IT-M05-21-065", EXの並びを見る("065", [白R("角括弧甲-M0521-CB065 [注記甲]"), 白R("角括弧乙-M0521-CB065 [注記乙]")]));
