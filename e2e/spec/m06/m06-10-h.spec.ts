/**
 * M06-10 戻しリストCSV出力（店頭買取）（2026-11-26 に足した分）。正本: cases/M06-10_test_cases.tsv の 005・014・015・017
 *
 * 棚番号は本店（店舗ID 1）の買取だけに出る仕様なので、試験用の店舗では代えられない。本店そのものの買取（実行の印つき）で確かめる（seeds/m06-10.ts）。
 * 読み替え:
 * - 棚番号「A01」「B02」は棚番登録の入力チェックを通らず画面で登録できない（シード表はDBで設定する定め）。共有のマスタに行を足さず、既存の棚番号を使い、
 *   期待結果の棚番号「A01」は、本店の商品に設定した既存の棚番号の名称として読む。
 * - 本店の高額商品閾値（100・500・1000）は共有の設定（店舗基本設定）。014・015・017 は、ケースの間だけ書き換えて、ケースの終わりに基盤が戻す（1本だけで流す回）。
 * - 支店Aは閾値 200・700・1200 の試験用の店舗（店舗ID 5007）で代えた。
 * - 査定IDは画面が振るので、作った買取の査定ID（控えた番号・作ったシードの表）を使う。ログインは本店を操作できる管理者（正本の m0610_admin は本店の買取が見えないため）。
 * - ピッキング区分は桁区切りで出る（「1,000円以上」）。正本の「1000円以上」と、桁区切りを問わず比べる。
 */
import { test } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの全行, CSVの内容を画面の枠に出す, CSVの枠のセル } from "../../lib/evidence_other";
import { OtcListPage } from "../../pages/admin/m06_otc_list";
import { CSVを読む } from "../../pages/admin/m07_buy";
import { M0610_HONTEN_ADMIN, 作った査定ID, 品名, 既存の棚の名称, 査定の呼び名 } from "../../seeds/m06-10";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

type CSV = Awaited<ReturnType<typeof CSVを読む>>;
const 桁区切り可 = (s: string) => new RegExp("^" + s.replace(/\d+/g, (m) => m.split("").join(",?")) + "$");
const 行の位置 = (csv: CSV, 名: string): number => csv.行.findIndex((r) => (r["商品名"] ?? "").includes(品名(名)));

/** 戻しリストCSVを押して読む（ダウンロードの選択肢は閉じる） */
async function CSVを出す(list: OtcListPage): Promise<{ csv: CSV; 名: string }> {
  const r = await list.ダウンロードを押す("戻しリストCSV");
  if (r.ダイアログ.length) note(`戻しリストCSVを押すと警告が出た: ${r.ダイアログ.join(" / ")}`);
  expect(r.file, `戻しリストCSVのファイル（応答 ${r.status}）`).not.toBeNull();
  const csv = await CSVを読む(r.file!);
  await list.ダウンロードの選択肢を閉じる();
  return { csv, 名: r.file!.suggestedFilename() };
}

/** 査定IDを1件指定して検索し、チェックを付けて戻しリストCSVを読む（手順の4〜5つ分は呼び出し側が step に分けて使う） */
async function 査定IDで検索する(list: OtcListPage, 査定ID: string): Promise<void> {
  await list.査定IDを入れる(査定ID);
  note("手順の査定IDは、申込完了画面で控えた査定ID（正本の決め打ちの査定IDは画面が振るため使えない）");
  await list.検索する();
}

function 本店の一件(seedId: string, 呼び名: string, 商品: string, ピッキング区分: string, 閾値の説明: string): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    const { page, notes, step, expected } = ctx;
    void seedId;
    await loginAdmin(page, M0610_HONTEN_ADMIN);
    const 査定ID = notes.get(呼び名);
    const list = new OtcListPage(page);
    let r!: { csv: CSV; 名: string };
    await step(1, async () => { await list.open(); });
    await step(2, async () => { await 査定IDで検索する(list, 査定ID); });
    await step(3, async () => { await list.対象にする(査定ID); });
    await step(4, async () => { r = await CSVを出す(list); });
    await step(5, async () => { await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${r.名}`, 行: CSVの全行(r.csv) }]); });
    await expected(async () => {
      note(`${閾値の説明}。棚番号「A01」は、本店の商品に設定した既存の棚番号の名称（${既存の棚の名称(0)}）として確かめた。ピッキング区分は桁区切りを問わず比べた`);
      const i = 行の位置(r.csv, 商品);
      expect(i, `CSVに「${商品}」の行がある`).toBeGreaterThanOrEqual(0);
      await expect.soft(CSVの枠のセル(page, 0, i, "ピッキング区分"), `「${商品}」のピッキング区分`).toHaveText(桁区切り可(ピッキング区分));
      await expect.soft(CSVの枠のセル(page, 0, i, "棚番号"), `「${商品}」の棚番号`).toHaveText(既存の棚の名称(0));
    });
  };
}

caseTest("IT-M06-10-015", 本店の一件("S-M06-10-CBLOW-015", 査定の呼び名("M0610-015"), "最低閾値カード-015", "100円未満", "本店（店舗ID 1）の高額商品閾値は 100・500・1000 円にした。基準価格50円は閾値1の100円を参照する"));
caseTest("IT-M06-10-017", 本店の一件("S-M06-10-CBHIGH-017", 査定の呼び名("M0610-017"), "最高閾値カード-017", "1000円以上", "本店（店舗ID 1）の高額商品閾値は 100・500・1000 円にした。基準価格1500円は閾値3の1000円を参照する"));

caseTest("IT-M06-10-005", async (ctx) => {
  const { page, step, expected } = ctx;
  await loginAdmin(page, M0610_HONTEN_ADMIN);
  const [本店ID, 支店ID] = 作った査定ID.get("S-M06-10-SHELF-005") ?? [];
  if (!本店ID || !支店ID) throw new Error("S-M06-10-SHELF-005 で作った買取の査定IDが無い");
  const list = new OtcListPage(page);
  let a!: { csv: CSV; 名: string };
  let b!: { csv: CSV; 名: string };
  await step(1, async () => { await list.open(); });
  await step(2, async () => { await 査定IDで検索する(list, 本店ID); });
  await step(3, async () => { await list.対象にする(本店ID); });
  await step(4, async () => { a = await CSVを出す(list); });
  await step(5, async () => { await list.open(); });
  await step(6, async () => { await 査定IDで検索する(list, 支店ID); });
  await step(7, async () => { await list.対象にする(支店ID); });
  await step(8, async () => {
    b = await CSVを出す(list);
    await CSVの内容を画面の枠に出す(page, [{ 題: `本店のCSV ファイル名：${a.名}`, 行: CSVの全行(a.csv) }, { 題: `支店AのCSV ファイル名：${b.名}`, 行: CSVの全行(b.csv) }]);
  });
  await expected(async () => {
    note(`棚番号「A01」は、本店の商品に設定した既存の棚番号の名称（${既存の棚の名称(0)}）として確かめた。支店Aは試験用の店舗（店舗ID 5007）で代え、その商品にも棚番号（${既存の棚の名称(1)}）を設定している`);
    const i = 行の位置(a.csv, "本店棚確認カード-005");
    const j = 行の位置(b.csv, "支店棚確認カード-005");
    expect(i, "本店のCSVに「本店棚確認カード-005」の行がある").toBeGreaterThanOrEqual(0);
    expect(j, "支店AのCSVに「支店棚確認カード-005」の行がある").toBeGreaterThanOrEqual(0);
    await expect.soft(CSVの枠のセル(page, 0, i, "棚番号"), "本店の商品「本店棚確認カード-005」の棚番号").toHaveText(既存の棚の名称(0));
    await expect.soft(CSVの枠のセル(page, 1, j, "棚番号"), "支店Aの商品「支店棚確認カード-005」の棚番号（空）").toHaveText("");
  });
});

caseTest("IT-M06-10-014", async (ctx) => {
  const { page, step, expected } = ctx;
  await loginAdmin(page, M0610_HONTEN_ADMIN);
  const [本店ID, 支店ID] = 作った査定ID.get("S-M06-10-MIXED-014") ?? [];
  if (!本店ID || !支店ID) throw new Error("S-M06-10-MIXED-014 で作った買取の査定IDが無い");
  const list = new OtcListPage(page);
  let r!: { csv: CSV; 名: string };
  await step(1, async () => { await list.open(); });
  await step(2, async () => {
    await list.日時を空にする();
    await list.日時の範囲を入れる("査定申込日時", "2026/10/14", "2026/10/14");
    await list.買取店舗を選ぶ("");
    await list.検索する();
    await list.表示件数を最大にする();
  });
  await step(3, async () => { await list.対象にする(本店ID); await list.対象にする(支店ID); });
  await step(4, async () => { r = await CSVを出す(list); });
  await step(5, async () => { await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${r.名}`, 行: CSVの全行(r.csv) }]); });
  await expected(async () => {
    note("本店の閾値は 100・500・1000 円（店舗基本設定。ケースの終わりに基盤が戻す）。支店Aは閾値 200・700・1200 円の試験用の店舗（店舗ID 5007）で代えた。棚番号「A01」は本店の商品に設定した既存の棚番号の名称として確かめた。買取の査定申込日時は 2026/10/14 00:00（シード表は10:00。日付だけの入力は00:00になるため）");
    const i = 行の位置(r.csv, "混在本店カード-014");
    const j = 行の位置(r.csv, "混在支店カード-014");
    expect(i, "CSVに「混在本店カード-014」の行がある").toBeGreaterThanOrEqual(0);
    expect(j, "CSVに「混在支店カード-014」の行がある").toBeGreaterThanOrEqual(0);
    await expect.soft(CSVの枠のセル(page, 0, i, "ピッキング区分"), "本店の商品のピッキング区分（本店の閾値3の1000円を参照）").toHaveText(桁区切り可("1000円以上"));
    await expect.soft(CSVの枠のセル(page, 0, i, "棚番号"), "本店の商品の棚番号").toHaveText(既存の棚の名称(0));
    await expect.soft(CSVの枠のセル(page, 0, j, "ピッキング区分"), "支店Aの商品のピッキング区分（支店Aの閾値3の1200円を参照）").toHaveText(桁区切り可("1200円以上"));
    await expect.soft(CSVの枠のセル(page, 0, j, "棚番号"), "支店Aの商品の棚番号（空）").toHaveText("");
  });
});
