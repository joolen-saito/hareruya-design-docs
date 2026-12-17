/**
 * M06-01 買取一覧(検索入力・検索結果)（2026-11-26 に足した分）。正本: cases/M06-01_test_cases.tsv の 080
 *
 * 棚番でソートするのは本店（店舗ID 1）の買取だけなので、本店そのもので作った買取（seeds/m06-01-h.ts）で確かめる。ログインは本店を操作できる専用の管理者
 * （正本の管理者Aは買取店舗A＝新しく作った店舗だけを操作できるため、本店の買取が見えない）。棚2・棚1は既存の棚番号（2番目・先頭）で代えた。
 * 053（2026-12-01 に足した）: 本店の戻しリストCSVの全ソートキー。本店の高額商品閾値を書き換えて戻すので、一人で流す回に回す（config/solo_cases.tsv）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { loginAdmin } from "../../lib/session";
import { OtcListPage } from "../../pages/admin/m06_otc_list";
import { 戻しリストを読む } from "../../pages/admin/m07_buy";
import { decodeCsvBytes, csvRecords } from "../../lib/csv";
import { M0610_HONTEN_ADMIN, 既存の棚の名称 } from "../../seeds/m06-10";
import "../../seeds/m06-01";
import "../../seeds/m06-01-h";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M06-01-080", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0610_HONTEN_ADMIN);
  const id = notes.get("〔査定ID-M0601-080〕");
  const list = new OtcListPage(page);
  let popup: import("@playwright/test").Page | null = null;
  let 商品名: { 名: string; 棚番号: string }[] = [];
  await step(1, async () => { await list.open(); await list.査定IDを入れる(id); await list.日時を空にする(); await list.検索する(); });
  await step(2, async () => { await list.対象にする(id); });
  await step(3, async () => { const r = await list.ダウンロードを押す("戻しリストPDF"); popup = r.popup; });
  await step(4, async () => {
    expect(popup, "戻しリストPDFのページ（別ウィンドウ）が開いた").not.toBeNull();
    商品名 = (await 戻しリストを読む(popup!)).行.map((x) => ({ 名: x.商品名.trim(), 棚番号: x.棚番号 }));
  });
  await expected(async () => {
    note(`棚2・棚1は、既存の棚番号（棚2＝${既存の棚の名称(1)}・棚1＝${既存の棚の名称(0)}）で代えた。本店の戻しリスト金額閾値は共有の設定なので書き換えず、2商品は同じ基準価格（300円）にした`);
    const a = 商品名.findIndex((x) => x.名 === rc("M0601-CB080-A"));
    const b = 商品名.findIndex((x) => x.名 === rc("M0601-CB080-B"));
    expect.soft(a, "日本語商品「M0601-CB080-A」がPDFに出力される").toBeGreaterThanOrEqual(0);
    expect.soft(b, "英語商品「M0601-CB080-B」がPDFに出力される").toBeGreaterThanOrEqual(0);
    expect.soft(a >= 0 && b >= 0 && b < a, `棚番の昇順で、英語商品「M0601-CB080-B」（棚番号 ${商品名[b]?.棚番号 ?? "なし"}）が日本語商品「M0601-CB080-A」（棚番号 ${商品名[a]?.棚番号 ?? "なし"}）より先に出力される（位置: ${b + 1}行目・${a + 1}行目）`).toBe(true);
  });
});

// 053: 本店の戻しリストCSVは、価格帯・棚番・言語・状態・Foil・略称・レアリティ・色・コレクター番号／英語名の順に並ぶ
caseTest("IT-M06-01-053", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0610_HONTEN_ADMIN);
  const id = notes.get("〔査定ID-M0601-053〕");
  const list = new OtcListPage(page);
  let r: Awaited<ReturnType<OtcListPage["ダウンロードを押す"]>> | undefined;
  let 名: string[] = [];
  await step(1, async () => { await list.open(); await list.査定IDを入れる(id); await list.日時を空にする(); await list.検索する(); });
  await step(2, async () => { await list.対象にする(id); });
  await step(3, async () => { r = await list.ダウンロードを押す("戻しリストCSV"); });
  await step(4, async () => {
    expect(r?.file, "戻しリストCSVがダウンロードされた").toBeTruthy();
    const chunks: Buffer[] = [];
    for await (const c of await r!.file!.createReadStream()) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    名 = csvRecords(decodeCsvBytes(Buffer.concat(chunks))).map((x) => (x["商品名"] ?? "").trim());
  });
  await expected(async () => {
    const 期待 = Array.from({ length: 14 }, (_, i) => rc(`RS-${String(i + 1).padStart(2, "0")}-053`));
    expect.soft(名, "CSVの商品名の並び（RS-01-053〜RS-14-053 の順）").toEqual(期待);
  });
  const 棚名 = (n: number): string => { try { return 既存の棚の名称(n); } catch { return `並び順の${n + 1}番目`; } };
  note(`商品名・申込者名・略称タグ・カード名は実行の印を付けた値。棚1・棚2は既存の棚番号（棚1＝${棚名(0)}・棚2＝${棚名(1)}）で代えた。`
    + "買取店舗A（本店）は本店（店舗ID 1）そのもので、ログインは本店を操作できる管理者。戻しリスト金額閾値は本店の高額商品閾値1・2を100・500（閾値3は1000）にし、ケースの終わりに元へ戻す。品ごとの値はシードの報告参照");
});
