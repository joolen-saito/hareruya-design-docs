/**
 * M05-21 ピッキングリスト印刷の並び順・関連の欠けの追加分（026・031・078）。正本: cases/M05-21_test_cases.tsv
 * 2026-12-07 追加（依頼者決定「3-aはおすすめ」・判断待ち23番）。判定済みのケース（m05-21.spec.ts・m05-21-b.spec.ts）の指紋を変えないため、別のファイルに書く。
 * 出荷指示リスト詳細で受注を選び、「ピッキングリスト印刷」で開いた画面の、980円未満のグループの行の順序を確かめる（m05-21-b.spec.ts の並びのケースと同じ見方）。
 * 商品は seeds/m05-21.ts の SORT-026・SORT-KEYS-031・CBRELATIONS-078（M05-09 の並び順のケースと同じ作り）。
 * 078 は判断待ち15番（依頼者決定 2026-12-07）で、「商品サブ情報」「商品規格サブ情報」の2明細を作らず、残りの3通りの欠け方で確かめる。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { PickingPrintPage, ピッキングのページ, ピッキングの行, ピッキングリストを読む } from "../../pages/admin/m05_21_picking";
import { M0521_ADMIN } from "../../seeds/m05-21";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 低 = "商品単位_980円未満";
const 行の文 = (pages: ピッキングのページ[]) => pages.map((p) => `【${p.見出し}】${p.行.map((r) => `${r.No}:${r.商品名}(略称 ${r.略称 || "空"}・色/R ${r.色R || "空"}・${r.数})`).join(" ")}`).join(" / ") || "（グループ無し）";

const 作りの補い = [
  "略称タグ・棚番号・試験用カードは印つきで作った（棚番号の名前は入力チェックを通らないので、E2E の棚番号の行だけ DB で正本の名前に書き換えた）。商品のカテゴリは「カード」へ付け替えず、グッズ商品CSV登録のカテゴリのまま（カードとサプライの分かれ目は、商品にカード詳細が付いているかで決まる）",
  "シード表がレアリティ・Foil の値を定めないカードは、レアリティ「レア」・Foil「なし」にした。試験用カードは商品ごとに1枚ずつ作った（シード表は1枚のカードにカード詳細を足す作り。並びはカード詳細の値で決まる）",
];

/** 手順1〜3: 出荷指示リスト詳細を開き、受注を選び、ピッキングリスト印刷を押して、980円未満のグループの行の順序を確かめる */
function 並びを見る(番号: string, 順: string[], 補い: string[]) {
  return async (ctx: CaseCtx): Promise<void> => {
    const { page, notes, step, expected } = ctx;
    await loginAdmin(page, M0521_ADMIN);
    const p = new PickingPrintPage(page);
    let popup!: Page; let pages: ピッキングのページ[] = []; let 行: ピッキングの行[] = [];
    await step(1, async () => { expect(await p.詳細を開く(notes.get(`〔出荷指示リストID-M0521-${番号}〕`)), "出荷指示リスト詳細画面の応答").toBeLessThan(400); });
    await step(2, async () => {
      await p.受注を選ぶ([notes.get(`〔受注ID-M0521-${番号}〕`)]);
      note(`注文番号 ${notes.get(`〔注文番号-M0521-${番号}〕`)} の受注（受注ID ${notes.get(`〔受注ID-M0521-${番号}〕`)}）の行を選んだ`);
    });
    await step(3, async () => {
      popup = await p.印刷を押す();
      pages = await ピッキングリストを読む(popup);
      行 = pages.filter((x) => x.グループ === 低).flatMap((x) => x.行);
      note(`ピッキングリスト印刷画面: ${行の文(pages)}`);
    });
    await expected(async () => {
      for (const m of [...作りの補い, ...補い]) supplement(m);
      expect.soft(pages.some((x) => x.グループ === 低), `「${低}」のグループがある`).toBe(true);
      const names = 行.map((r) => r.商品名);
      const 位置 = 順.map((n) => names.indexOf(n));
      expect.soft(位置.every((i) => i >= 0), `${低}のグループに ${順.map((n) => `「${n}」`).join("・")} の行がある`).toBe(true);
      expect.soft(位置, `${低}のグループの行が ${順.map((n) => `「${n}」`).join("→")} の順`).toEqual([...位置].sort((a, b) => a - b));
    });
  };
}

caseTest("IT-M05-21-026", 並びを見る("026", ["M0521レアリティなしカード-026", "M0521レアリティRカード-026"], [
  "シード表の中で食い違う（状態・属性は「レアリティなし商品とレアリティRの商品が各1件」、投入方法①は2件ともレアリティR）。状態・属性を正とし、レアリティなしの商品のカード詳細のレアリティを、注文のあとで DB で外した（E2E のカード詳細の行だけ。画面では外せない）",
  "レアリティより後のキー（英語カード名・カード番号）は、シード表に値が無いので、レアリティを見なければレアリティRの商品が先になる値（なし: Zulu-M0521-026・026010、R: Alpha-M0521-026・026002）にした",
]));
caseTest("IT-M05-21-031", 並びを見る("031", ["並び確認D", "並び確認C", "並び確認B", "並び確認A"], [
  "状態ID 2 は、開発環境のカード状態の番号2（スライトリープレイド SP）で読み替えた（シード表のマスタは「カード状態ID 2=EX」と書くが、開発環境に EX は無い。期待結果は状態の名前を見ない）。グッズ商品CSVは状態 NM の規格を作るので、並び確認B の規格だけ DB で状態を書き換えた（シード表の「NM の規格を非公開にして、状態ID 2 の規格を新規作成する」の代わり）",
  "英語カード名「Same Card」は印つきで登録した（4枚とも同じ印が付くので、同じ名前のまま）。色順は白（並び順1）",
]));

// 078: 980円未満のグループに「関連正常」の明細だけが出て、商品・商品規格・カテゴリのどれかを持たない3明細はどのグループにも出ない（手順4で読む）
caseTest("IT-M05-21-078", async (ctx) => {
  const { page, notes, step, expected } = ctx;
  await loginAdmin(page, M0521_ADMIN);
  const p = new PickingPrintPage(page);
  let popup!: Page; let pages: ピッキングのページ[] = []; let 行: ピッキングの行[] = [];
  await step(1, async () => { expect(await p.詳細を開く(notes.get("〔出荷指示リストID-M0521-078〕")), "出荷指示リスト詳細画面の応答").toBeLessThan(400); });
  await step(2, async () => {
    await p.受注を選ぶ([notes.get("〔受注ID-M0521-078〕")]);
    note(`注文番号 ${notes.get("〔注文番号-M0521-078〕")} の受注（受注ID ${notes.get("〔受注ID-M0521-078〕")}）の行を選んだ`);
  });
  await step(3, async () => { popup = await p.印刷を押す(); });
  await step(4, async () => {
    pages = await ピッキングリストを読む(popup);
    行 = pages.filter((x) => x.グループ === 低).flatMap((x) => x.行);
    note(`ピッキングリスト印刷画面: ${行の文(pages)}`);
  });
  await expected(async () => {
    for (const m of [...作りの補い,
      "「商品サブなし-M0521-CB078」「規格サブなし-M0521-CB078」の2明細は作っていない。「商品サブ情報」「商品規格サブ情報」はベース実装（pf-api）の別の表で、新しいアプリに当たる表が無く、欠けた状態を作れない（依頼者決定 2026-12-07・判断待ち15番。正本の問題）。残りの3通り（商品・商品規格・カテゴリ）で確かめた",
      "商品・商品規格の紐付けは、出荷指示リストを生成したあとで、E2E の受注の明細だけ DB で外した（画面で外せない）。カテゴリの紐付けも、出荷指示リストを生成したあとで、E2E の商品だけ DB で外した（商品登録編集はカテゴリを1つ以上選ばないと保存できない）"]) supplement(m);
    expect.soft(pages.some((x) => x.グループ === 低), `「${低}」のグループがある`).toBe(true);
    expect.soft(行.map((r) => r.商品名), `${低}のグループに「関連正常-M0521-CB078」の明細だけが出る`).toEqual(["関連正常-M0521-CB078"]);
    const 全部 = pages.flatMap((x) => x.行.map((r) => r.商品名));
    for (const n of ["商品なし-M0521-CB078", "規格なし-M0521-CB078", "カテゴリなし-M0521-CB078"]) {
      expect.soft(全部.some((v) => v.includes(n)), `「${n}」の明細がどのグループにも出ない`).toBe(false);
    }
  });
});
