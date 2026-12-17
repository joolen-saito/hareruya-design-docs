/**
 * M06-11 戻しリストPDF出力（店頭買取）（2026-11-26 に足した分）。正本: cases/M06-11_test_cases.tsv の 004・029
 *
 * 棚番号の並びを使うのは本店（店舗ID 1）だけなので、本店そのもの（実行の印つきの買取）で確かめる（seeds/m06-11-h.ts → seeds/m06-10.ts の本店の買取）。
 * 読み替え: 棚番号は、共有のマスタに行を足さず既存の棚番号を使った（並び順の昇順で先頭が先、2番目があと）。商品名・買取番号は実行の印つき・画面が振った値。
 * 029 は本店の高額商品閾値を 1000・5000・10000 円にして確かめる（店舗基本設定。ケースの終わりに基盤が戻す。1本だけで流す回）。
 */
import { Page, test } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { loginAdmin } from "../../lib/session";
import { OtcListPage } from "../../pages/admin/m06_otc_list";
import { PDFの行, 戻しリストを読む } from "../../pages/admin/m07_buy";
import { M0610_HONTEN_ADMIN, 既存の棚の名称 } from "../../seeds/m06-10";
import "../../seeds/m06-11";
import "../../seeds/m06-11-h";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

type PDF = { popup: Page | null; 行: PDFの行[] };

/** 手順1〜5（買取一覧 → 買取番号で検索 → チェック → 戻しリストPDF → 表示を読む） */
async function 手順1から5(ctx: CaseCtx, 買取番号: string): Promise<PDF> {
  const { page, step } = ctx;
  await loginAdmin(page, M0610_HONTEN_ADMIN);
  const list = new OtcListPage(page);
  let pdf: PDF = { popup: null, 行: [] };
  await step(1, async () => { await list.open(); });
  await step(2, async () => {
    await list.査定IDを入れる(買取番号);
    note("手順2の「買取番号」は、買取一覧の検索欄の「査定ID」の欄に入れた（一覧の査定IDの欄が買取番号）。ログインは本店を操作できる専用の管理者（正本の管理者61100001は本店の買取が見える管理者）");
    await list.検索する();
  });
  await step(3, async () => { await list.対象にする(買取番号); });
  await step(4, async () => {
    const r = await list.ダウンロードを押す("戻しリストPDF");
    if (r.ダイアログ.length) note(`戻しリストPDFを押すと警告が出た: ${r.ダイアログ.join(" / ")}`);
    pdf = { popup: r.popup, 行: [] };
  });
  await step(5, async () => {
    expect(pdf.popup, "戻しリストPDFのページ（別ウィンドウ）が開いた").not.toBeNull();
    const r = await 戻しリストを読む(pdf.popup!);
    pdf = { popup: pdf.popup, 行: r.行 };
  });
  return pdf;
}

const 位置 = (p: PDF, 名: string): number => p.行.findIndex((r) => r.商品名.trim() === rc(名));

caseTest("IT-M06-11-004", async (ctx) => {
  const p = await 手順1から5(ctx, ctx.notes.get("〔買取番号-M0611-004〕"));
  await ctx.expected(async () => {
    note(`棚番号「A01」「B02」は、既存の棚番号（${既存の棚の名称(0)}・${既存の棚の名称(1)}。並び順の昇順で先頭と2番目）で代えた。商品名は実行の印つき`);
    const a = 位置(p, "SHELF-A01"), b = 位置(p, "SHELF-B02");
    expect.soft(a, "「SHELF-A01」が表示される").toBeGreaterThanOrEqual(0);
    expect.soft(b, "「SHELF-B02」が表示される").toBeGreaterThanOrEqual(0);
    expect.soft(a >= 0 && b >= 0 && a < b, `「SHELF-A01」（棚番号 ${p.行[a]?.棚番号 ?? "なし"}）が「SHELF-B02」（棚番号 ${p.行[b]?.棚番号 ?? "なし"}）より上に表示される（位置: ${a + 1}行目・${b + 1}行目）`).toBe(true);
    expect.soft(p.行[a]?.棚番号, "「SHELF-A01」の棚番号").toBe(既存の棚の名称(0));
    expect.soft(p.行[b]?.棚番号, "「SHELF-B02」の棚番号").toBe(既存の棚の名称(1));
  });
});

caseTest("IT-M06-11-029", async (ctx) => {
  const p = await 手順1から5(ctx, ctx.notes.get("〔買取番号-M0611-029〕"));
  await ctx.expected(async () => {
    note(`本店（店舗ID 1）の高額商品閾値は 1000・5000・10000 円にした（店舗基本設定。ケースの終わりに基盤が戻す）。基準価格12000円は閾値3の10000円以上。棚番号「M0611-029-S1」「M0611-029-S2」は、既存の棚番号（${既存の棚の名称(0)}・${既存の棚の名称(1)}。並び順の昇順で先頭と2番目）で代えた`);
    const a = 位置(p, "M0611-029-A"), b = 位置(p, "M0611-029-B");
    expect.soft(a, "「M0611-029-A」が表示される").toBeGreaterThanOrEqual(0);
    expect.soft(b, "「M0611-029-B」が表示される").toBeGreaterThanOrEqual(0);
    const 見出し = "（商品単位_10,000円以上）";
    expect.soft(p.行[a]?.仕訳 ?? "（行が無い）", "「M0611-029-A」の行の商品仕訳（10000円以上）").toContain(見出し);
    expect.soft(p.行[b]?.仕訳 ?? "（行が無い）", "「M0611-029-B」の行の商品仕訳（10000円以上）").toContain(見出し);
    expect.soft(a >= 0 && b >= 0 && a < b, `「M0611-029-A」（棚番号 ${p.行[a]?.棚番号 ?? "なし"}）が「M0611-029-B」（棚番号 ${p.行[b]?.棚番号 ?? "なし"}）より先の順になる（位置: ${a + 1}行目・${b + 1}行目）`).toBe(true);
  });
});
