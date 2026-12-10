/**
 * M12-01 日別・月別集計 集計一覧表示 のうち、日次集計の更新コマンドで集計行を作るケース（IT-M12-01-009〜011・031・032・038・047・048）。
 * ケースの正本: integration_test/casegen/cases/M12-01_test_cases.tsv。シード: seeds/m12-01-batch.ts。
 *
 * 読み替え（シードの注記にも残す）:
 * - 受注は画面で作った印つきの受注を DB で写して整え、正本の日付の年は、日次集計の行も集計の元になる行も無い遠い将来の年に読み替えた（月日・時刻は正本のとおり）。
 * - 集計行は、バッチサーバーで日次集計の更新コマンドを、読み替えた日を指定して手で流して作った（依頼者 2026-12-10）。
 * - 正本の「TC東京」は本店（店舗ID 1。日次集計は本店だけ通販と店舗に分ける）。「休業店」は S-M12-01-STORES の E2E の店舗（ケースの間だけ閉店・売上集計の検索項目を表示する）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 店舗 } from "../../db/m12_01";
import { 読み替える } from "../../db/m12_01_batch";
import { SummaryPage } from "../../pages/admin/m12_01_summary";
import { M1201_ADMIN } from "../../seeds/m12-01";
import { 本店ID, 集計日の控えを読む } from "../../seeds/m12-01-batch";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

type 行 = { 日: string; 店舗: string; 値: string[] };
const 数 = (r: 行) => r.値.map((v) => Number(v.replace(/,/g, "")));
/** 総合計を除いた結果の行 */
const 明細の行 = (rows: 行[]) => rows.filter((r) => r.日 !== "総合計");
/** 値の並び: 総売上・原価・粗利益高・販売点数・取引数・取引単価(平均)・買取件数・買取金額・廃棄・欠品 */
const 値 = (r: 行 | undefined) => {
  const n = r ? 数(r) : [];
  return { 原価: n[1], 販売点数: n[3], 取引数: n[4], 買取件数: n[6], 買取金額: n[7], 廃棄: n[8], 欠品: n[9] };
};

/** 集計対象(各店舗)のチェック欄の店舗IDの、画面の表示名 */
async function 表示名(p: SummaryPage, 店舗ID: string): Promise<string> {
  const ids = await p.店舗のID();
  const names = await p.店舗の表示名();
  const i = ids.indexOf(店舗ID);
  if (i < 0) throw new Error(`集計対象(各店舗)に店舗ID ${店舗ID} が無い`);
  return names[i];
}

const 読み替えの注記 = (キー: string) => {
  const c = 集計日の控えを読む(キー);
  return `集計日は正本の年（2026）を ${c.年} 年に読み替えた（月日は正本のとおり）。集計行は、バッチサーバーで日次集計の更新コマンドを ${c.集計した日.join("・")} で手で流して作った。` +
    "正本の「TC東京」は本店（店舗ID 1。日次集計は本店だけ通販と店舗に分ける）";
};

/** 日別検索枠を開き、日（正本の日付）を入れ、集計対象を選んで検索する。手順1〜3 */
async function 日別で検索する(
  page: import("@playwright/test").Page, step: (n: number, f: () => Promise<void>) => Promise<void>,
  キー: string, 正本の日: string, 通販: boolean, 店舗ID: string[],
): Promise<{ p: SummaryPage; 行: 行[]; 日: string }> {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  const 日 = 読み替える(集計日の控えを読む(キー).年, 正本の日);
  let 行: 行[] = [];
  await step(1, async () => { await p.open("daily"); });
  await step(2, async () => { note(読み替えの注記(キー)); await p.期間を入れる(日, 日); });
  await step(3, async () => { await p.集計対象を店舗IDで選ぶ(通販, 店舗ID); await p.検索する(); 行 = await p.結果の行(); });
  return { p, 行, 日 };
}

caseTest("IT-M12-01-009", async ({ page, step, expected }) => {
  const { 行, 日 } = await 日別で検索する(page, step, "009", "2026-04-10", true, []);
  await expected(async () => {
    const rows = 明細の行(行);
    expect.soft(rows.map((r) => r.店舗), "表示された行（総合計を除く）は「通販」の行だけ").toEqual(["通販"]);
    expect.soft(rows[0]?.日, "集計日").toBe(日.replace(/-/g, "/"));
    const v = 値(rows.find((r) => r.店舗 === "通販"));
    expect.soft(v.販売点数, "「通販」の販売点数（出荷完了で店頭受取・なし以外の受注だけ）").toBe(2);
    expect.soft(v.取引数, "「通販」の取引数").toBe(1);
  });
});

caseTest("IT-M12-01-010", async ({ page, step, expected }) => {
  const { p, 行 } = await 日別で検索する(page, step, "010", "2026-04-10", false, [本店ID]);
  const 名 = await 表示名(p, 本店ID);
  await expected(async () => {
    const rows = 明細の行(行);
    expect.soft(rows.map((r) => r.店舗), `表示された行（総合計を除く）は「TC東京」（本店・表示名「${名}」）の行だけ`).toEqual([名]);
    const v = 値(rows.find((r) => r.店舗 === 名));
    expect.soft(v.販売点数, "「TC東京」の販売点数（出荷完了で配送方法が店頭受取またはなしの受注だけ）").toBe(7);
    expect.soft(v.取引数, "「TC東京」の取引数").toBe(2);
  });
});

caseTest("IT-M12-01-011", async ({ page, step, expected }) => {
  const { 行, 日 } = await 日別で検索する(page, step, "011", "2026-04-11", true, []);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === "通販");
    expect.soft(rows.map((r) => r.日), "「通販」の行の集計日").toEqual([日.replace(/-/g, "/")]);
    const v = 値(rows[0]);
    expect.soft(v.販売点数, "「通販」の販売点数（受注日がその日の 00:00:00 と 23:59:59 の受注だけ）").toBe(3);
    expect.soft(v.取引数, "「通販」の取引数").toBe(2);
  });
});

caseTest("IT-M12-01-031", async ({ page, step, expected }) => {
  const { 行 } = await 日別で検索する(page, step, "031", "2026-05-04", true, []);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === "通販");
    expect.soft(rows.length, "「通販」の行の数").toBe(1);
    const v = 値(rows[0]);
    expect.soft(v.販売点数, "「通販」の販売点数（配送ありの受注だけ。店頭受取・スムーズ店頭受取・配送方法なしは計上されない）").toBe(2);
    expect.soft(v.取引数, "「通販」の取引数").toBe(1);
  });
});

caseTest("IT-M12-01-032", async ({ page, step, expected }) => {
  const { p, 行 } = await 日別で検索する(page, step, "032", "2026-05-05", false, [本店ID]);
  const 名 = await 表示名(p, 本店ID);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === 名);
    expect.soft(rows.length, `「TC東京」（本店・表示名「${名}」）の行の数`).toBe(1);
    const v = 値(rows[0]);
    expect.soft(v.販売点数, "「TC東京」の販売点数（スムーズ店頭受取の受注だけ。配送ありは計上されない）").toBe(3);
    expect.soft(v.取引数, "「TC東京」の取引数").toBe(1);
  });
});

caseTest("IT-M12-01-038", async ({ page, step, expected }) => {
  const { 行 } = await 日別で検索する(page, step, "038", "2026-05-06", true, []);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === "通販");
    expect.soft(rows.length, "「通販」の行の数").toBe(1);
    expect.soft(値(rows[0]).原価, "「通販」の原価（出荷完了の受注の受注時原価 120＋80）").toBe(200);
  });
});

caseTest("IT-M12-01-047", async ({ page, step, expected }) => {
  const { p, 行 } = await 日別で検索する(page, step, "047", "2026-06-03", false, [本店ID]);
  const 名 = await 表示名(p, 本店ID);
  await expected(async () => {
    const rows = 明細の行(行);
    expect.soft(rows.map((r) => r.店舗), `表示された行（総合計を除く）は「TC東京」（本店・表示名「${名}」）の行だけ`).toEqual([名]);
    const v = 値(rows.find((r) => r.店舗 === 名));
    expect.soft(v.販売点数, "「TC東京」の販売点数（1件の受注の2明細の数量 2＋3）").toBe(5);
    expect.soft(v.取引数, "「TC東京」の取引数").toBe(1);
  });
});

caseTest("IT-M12-01-048", async ({ page, step, expected }) => {
  const 休業 = () => 店舗("休業店");
  const { 行 } = await 日別で検索する(page, step, "048", "2026-06-04", false, [休業().id]);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === 休業().店名);
    expect.soft(rows.length, `「休業店」（店舗ID ${休業().id}・表示名「${休業().店名}」）の行の数`).toBe(1);
    const v = 値(rows[0]);
    expect.soft(v.販売点数, "「休業店」の販売点数（出荷完了の受注）").toBe(4);
    expect.soft(v.取引数, "「休業店」の取引数").toBe(1);
  });
});
