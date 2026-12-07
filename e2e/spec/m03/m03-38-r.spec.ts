/**
 * M03-38 商品公開CSV登録の追加のケース（2026-12-07。判断待ち4番・30番の依頼者決定「3-aはおすすめ」）。正本: cases/M03-38_test_cases.tsv
 * - 006・007・045（4番）: 正本の「商品公開CSV履歴0件」は全員の取込履歴を消すことになるので行わず、取込の前後の履歴（このファイル名のもの）の差で確かめる（条件付き）。
 * - 041・042（30番）: 「最新入荷アイテム」タグの商品をこの商品だけにする代わりに、ケースのあいだだけタグID 1 の優先表示商品の先頭にこの商品を置き、
 *   終わりに元の値へ戻して確かめる（lib/shared_restore.ts。1本だけで流す回）。
 */
import { test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { expect, CaseBody, caseTest } from "../../lib/case";
import { rcFixed } from "../../lib/run_marker";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { describeCsvUpload, ProductCsvUploadScreen, 商品公開CSV登録, CsvUploadResult } from "../../pages/admin/m03_38_product_status_csv";
import { F0101TopPage } from "../../pages/front/f01_01_top";
import { M0338_ADMIN, M0338L_ADMIN } from "../../seeds/m03-38";
import { 追加の取込ファイル, 最新入荷の商品, 優先表示商品にケースの間だけ置く } from "../../seeds/m03-38-r";
import { 商品の公開状態, 公開状態 } from "../../db/m03_38_w";
import { 商品の全項目, 公開ステータスの列, 商品公開CSVの取込履歴, 取込履歴 } from "../../db/m03_38_r";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 差の読み替え = "正本の「商品公開CSV履歴0件」は全員の取込履歴を全件削除することになるので行わず、取込の前後の履歴（このファイル名のもの）を比べ、増えた行で確かめた（判断待ち4番・2026-12-07 依頼者「3-aはおすすめ」。条件付き）";
const 値 = (s: 公開状態) => [s.商品公開ステータス, s.支店の商品公開ステータス];

async function 画面を開く(page: import("@playwright/test").Page): Promise<ProductCsvUploadScreen> {
  const csv = new ProductCsvUploadScreen(page, 商品公開CSV登録);
  await csv.open();
  return csv;
}
async function 取込のファイル(file: string) {
  const f = 追加の取込ファイル(file);
  await test.info().attach(`アップロードしたファイル ${file}`, { body: f.bytes, contentType: "text/csv" });
  note(`${file} の内容: ${JSON.stringify(f.内容)}`);
  return f;
}
const 増えた行 = (前: 取込履歴[], 後: 取込履歴[]): 取込履歴[] => 後.filter((h) => !前.some((b) => b.番号 === h.番号));

// ---- 006: 2種類の公開ステータスだけが変わり、ほかの項目と更新日時は変わらない ----
caseTest("IT-M03-38-006", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0338_ADMIN);
  const file = "m03-38-valid-006.csv";
  const labels = ["〔商品ID-M0338-006A〕", "〔商品ID-M0338-006B〕"];
  const ids = labels.map((l) => notes.get(l));
  const f = await 取込のファイル(file);
  const 前 = ids.map(商品の全項目);
  await test.info().attach("取込の前の全項目（DB）", { body: JSON.stringify(前, null, 2), contentType: "application/json" });
  let csv!: ProductCsvUploadScreen; let r!: CsvUploadResult; let 後 = 前;
  await step(1, async () => { csv = await 画面を開く(page); });
  await step(2, async () => { await csv.choose(f); });
  await step(3, async () => { r = await csv.pressUpload(); note(`アップロードの結果: ${describeCsvUpload(r)}`); });
  await step(4, async () => { note(`確認モーダル: ${r.確認モーダル ? "出て、確定した" : "出なかった"}`); });
  await step(5, async () => {
    後 = ids.map(商品の全項目);
    await test.info().attach("取込の後の全項目（DB）", { body: JSON.stringify(後, null, 2), contentType: "application/json" });
  });
  supplement("正本の「更新日時 2026-08-01 10:00／10:01」は画面で指定できないので、シードが作ったときの値のまま、取込の前に控えた値と比べた。公開状態は、アプリの値（1=公開・2=非公開・3=廃止）を正本の読み方（公開=1・それ以外=0）にして比べた");
  const 公開の列 = new Set<string>(公開ステータスの列);
  const 変わった項目 = (i: number) => {
    const a = 前[i].商品, b = 後[i].商品;
    const 商品 = Object.keys({ ...a, ...b }).filter((k) => !公開の列.has(k) && a[k] !== b[k]).map((k) => `${k}: ${a[k]} → ${b[k]}`);
    const 規格 = 前[i].規格.length !== 後[i].規格.length ? [`規格の数: ${前[i].規格.length} → ${後[i].規格.length}`]
      : 前[i].規格.flatMap((pa, j) => Object.keys({ ...pa, ...後[i].規格[j] }).filter((k) => pa[k] !== 後[i].規格[j][k]).map((k) => `規格${j + 1} ${k}: ${pa[k]} → ${後[i].規格[j][k]}`));
    return [...商品, ...規格];
  };
  await expected(async () => {
    expect.soft(値(商品の公開状態(ids[0])), `商品ID ${labels[0]} の2種類の公開ステータスがCSVの値（1・1）へ更新される`).toEqual([1, 1]);
    expect.soft(値(商品の公開状態(ids[1])), `商品ID ${labels[1]} の2種類の公開ステータスがCSVの値（0・0）へ更新される`).toEqual([0, 0]);
    ids.forEach((_, i) => expect.soft(変わった項目(i), `商品ID ${labels[i]} の商品名・販売価格を含む他項目および更新日時が取込前の値から変わらない（変わった項目の一覧が空）`).toEqual([]));
  });
});

// ---- 007: 取込履歴が1件追加される ----
caseTest("IT-M03-38-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M0338_ADMIN);
  const file = "m03-38-valid-007.csv";
  const f = await 取込のファイル(file);
  const 前 = 商品公開CSVの取込履歴(file);
  note(`取込の前の、このファイル名の取込履歴: ${前.length} 件`);
  const 始め = Date.now();
  let csv!: ProductCsvUploadScreen; let r!: CsvUploadResult; let 後 = 前;
  await step(1, async () => { csv = await 画面を開く(page); });
  await step(2, async () => { await csv.choose(f); });
  await step(3, async () => { r = await csv.pressUpload(); note(`アップロードの結果: ${describeCsvUpload(r)}`); });
  await step(4, async () => { note(`確認モーダル: ${r.確認モーダル ? "出て、確定した" : "出なかった"}`); });
  await step(5, async () => { 後 = 商品公開CSVの取込履歴(file); note(`取込の後の、このファイル名の取込履歴: ${後.length} 件。増えた行: ${JSON.stringify(増えた行(前, 後))}`); });
  supplement(差の読み替え);
  const 管理者名 = rcFixed("M03-38試験管理者");
  const 新 = () => 増えた行(前, 後);
  await expected(async () => {
    expect.soft(新().length, "取込履歴が1件追加される（このファイル名の履歴の、取込の前後の差）").toBe(1);
    expect.soft(新()[0]?.種別, "追加された取込履歴の種別が商品公開CSV").toBe("商品公開変更登録");
    expect.soft(新()[0]?.ファイル名, "追加された取込履歴の元のファイル名").toBe("m03-38-valid-007.csv");
    const 時刻 = 新()[0] ? Date.parse(`${新()[0].取込日時.replace(" ", "T")}+09:00`) : NaN;
    expect.soft(Number.isFinite(時刻) && 時刻 >= 始め - 120_000 && 時刻 <= Date.now() + 120_000, `追加された取込履歴に取込日時がある（今回の取込の時刻。実際 ${新()[0]?.取込日時 ?? "なし"}）`).toBe(true);
    expect.soft(新()[0]?.管理者, "追加された取込履歴の管理者がM03-38試験管理者").toBe(管理者名);
  });
});

// ---- 045: 同じCSVを2回取り込む ----
caseTest("IT-M03-38-045", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0338_ADMIN);
  const file = "dp-m0338-045-repeat.csv";
  const label = "〔商品ID-M0338-045〕";
  const id = notes.get(label);
  const f = await 取込のファイル(file);
  const 前 = 商品公開CSVの取込履歴(file);
  note(`取込の前の、このファイル名の取込履歴: ${前.length} 件`);
  let csv!: ProductCsvUploadScreen; let r1!: CsvUploadResult; let r2!: CsvUploadResult; let 後 = 前;
  await step(1, async () => { csv = await 画面を開く(page); });
  await step(2, async () => { await csv.choose(f); });
  await step(3, async () => { r1 = await csv.pressUpload(); note(`1回目のアップロードの結果: ${describeCsvUpload(r1)}`); });
  await step(4, async () => { note(`1回目の確認モーダル: ${r1.確認モーダル ? "出て、確定した" : "出なかった"}`); });
  await step(5, async () => {
    if (!r1.上部の成功.some((m) => m.includes("登録が完了しました。"))) note(`1回目のあとに登録完了が表示されていない（上部の成功 ${JSON.stringify(r1.上部の成功)}・上部のエラー ${JSON.stringify(r1.上部のエラー)}）。そのまま2回目へ進めた`);
    csv = await 画面を開く(page); await csv.choose(f);
  });
  await step(6, async () => { r2 = await csv.pressUpload(); note(`2回目のアップロードの結果: ${describeCsvUpload(r2)}`); });
  await step(7, async () => { note(`2回目の確認モーダル: ${r2.確認モーダル ? "出て、確定した" : "出なかった"}`); });
  let 状態!: 公開状態;
  await step(8, async () => { 状態 = 商品の公開状態(id); 後 = 商品公開CSVの取込履歴(file); note(`取込の後: 公開状態 ${JSON.stringify(状態)}・このファイル名の取込履歴 ${後.length} 件（増えた行 ${JSON.stringify(増えた行(前, 後))}）`); });
  supplement(差の読み替え + "。公開状態は、アプリの値（1=公開・2=非公開・3=廃止）を正本の読み方（公開=1・それ以外=0）にして比べた");
  await expected(async () => {
    expect.soft(r2.上部の成功.join(" "), "2回目の取込も登録完了となる（画面上部の「登録が完了しました。」）").toContain("登録が完了しました。");
    expect.soft(r2.上部のエラー, "2回目の取込の画面上部にエラーが無い").toEqual([]);
    expect.soft(値(状態), `商品ID ${label} の商品公開ステータスと支店の商品公開ステータスがともに1`).toEqual([1, 1]);
    expect.soft(増えた行(前, 後).length, "元のファイル名「dp-m0338-045-repeat.csv」を持つ商品公開CSVの取込履歴が2件ある（取込の前後の差）").toBe(2);
    expect.soft(増えた行(前, 後).every((h) => h.ファイル名 === file && h.種別 === "商品公開変更登録"), "増えた2件の履歴が商品公開CSVで元のファイル名を持つ").toBe(true);
  });
});

// ---- 041・042: 本店TOPの「最新入荷アイテム」 ----
function 最新入荷への反映(n: string, 前に表示: boolean, 後に表示: boolean): CaseBody {
  return async ({ page, browser, step, expected }) => {
    const p = 最新入荷の商品(n);
    supplement("「最新入荷アイテム」タグの商品をこの商品だけにする代わりに、ケースのあいだだけタグID 1 の優先表示商品の先頭にこの商品の商品コードを置いた（元の行は後ろに残し、ケースの終わりに元の値へ戻して DB で確かめる。判断待ち30番・2026-12-07 依頼者「3-aはおすすめ」）。置いたあと、掲載の取得結果のキャッシュが切れるまで31秒待ってから手順1を始めた。管理者 m0338qb-admin は連携試験の管理者で読み替えた。商品名には実行の印が付く");
    await 優先表示商品にケースの間だけ置く(browser, p.商品コード, `IT-M03-38-${n}`, note);
    await page.waitForTimeout(31_000);
    const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
    await hideDebugToolbar(ctx);
    const top = new F0101TopPage(await ctx.newPage());
    const 見る = async (when: string): Promise<{ 欄: number; 載る: boolean }> => {
      await top.本店TOPを開く("ja");
      const 欄 = top.欄("最新入荷アイテム");
      const 数 = await 欄.count();
      const 名前 = 数 > 0 ? await top.商品名の一覧(欄) : [];
      const 載る = 名前.some((x) => x.includes(p.商品名));
      note(`${when}: 「最新入荷アイテム」欄 ${数} 個・商品 ${名前.length} 件。商品名「${p.商品名}」は${載る ? "ある" : "無い"}（先頭5件: ${JSON.stringify(名前.slice(0, 5))}）`);
      return { 欄: 数, 載る };
    };
    let 前 = { 欄: -1, 載る: false }, 後 = { 欄: -1, 載る: false };
    let r: CsvUploadResult | null = null;
    try {
      await step(1, async () => { 前 = await 見る("手順1"); });
      await step(2, async () => { await loginAdmin(page, M0338L_ADMIN); });
      await step(3, async () => {
        await test.info().attach(`アップロードしたファイル ${p.csv.name}`, { body: p.csv.bytes, contentType: "text/csv" });
        note(`${p.csv.name} の内容: ${JSON.stringify(p.csv.内容)}`);
        const csv = new ProductCsvUploadScreen(page, 商品公開CSV登録);
        await csv.open();
        r = await csv.upload(p.csv);
        note(`アップロードの結果: ${describeCsvUpload(r)}`);
        if (!r.送信した) throw new Error("アップロードが送信されなかった");
      });
      await step(4, async () => { note(`画面上部: 成功 ${JSON.stringify((r as unknown as CsvUploadResult).上部の成功)}・エラー ${JSON.stringify((r as unknown as CsvUploadResult).上部のエラー)}`); });
      await step(5, async () => { await page.waitForTimeout(31_000); note("登録完了から31秒待った"); });
      await step(6, async () => { 後 = await 見る("手順6"); });
      await expected(async () => {
        expect.soft((r as unknown as CsvUploadResult).上部の成功.join(" "), "手順4: 画面上部に「登録が完了しました。」と表示される").toContain("登録が完了しました。");
        expect.soft(前.載る, `手順1の「最新入荷アイテム」に商品名「${p.商品名}」が${前に表示 ? "表示される" : "表示されない"}`).toBe(前に表示);
        expect.soft(後.載る, `手順6の「最新入荷アイテム」に商品名「${p.商品名}」が${後に表示 ? "表示される" : "表示されない"}`).toBe(後に表示);
      });
    } finally { await ctx.close(); }
  };
}

caseTest("IT-M03-38-041", 最新入荷への反映("041", false, true));
caseTest("IT-M03-38-042", 最新入荷への反映("042", true, false));
