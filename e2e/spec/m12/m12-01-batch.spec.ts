/**
 * M12-01 日別・月別集計 集計一覧表示 のうち、日次集計の更新コマンドで集計行を作るケース（IT-M12-01-009〜012・031・032・036〜041・047〜050・053〜059）と、
 * そのあと月次集計の更新コマンドで月の集計行を作るケース（IT-M12-01-042・043・051・052）。
 * ケースの正本: integration_test/casegen/cases/M12-01_test_cases.tsv。シード: seeds/m12-01-batch.ts。
 *
 * 読み替え（シードの注記にも残す）:
 * - 受注は画面で作った印つきの受注を DB で写して整え、正本の日付の年は、日次集計の行も集計の元になる行も無い遠い将来の年に読み替えた（月日・時刻は正本のとおり）。
 * - ネット買取はフロントで印つきの会員が申し込み、買取状況は買取情報編集の画面で保存し、申込日・明細の価格などは DB で設定した。
 *   店頭買取はフロントで申し込んだ印つきのひな形を写して DB で足し、在庫変動履歴は基の受注の印つきの商品の商品在庫に DB で足した（シードの注記）。
 * - 正本の「本店」と「TC東京」は、どちらも本店（店舗ID 1）。
 * - 集計行は、バッチサーバーで日次集計の更新コマンドを、読み替えた日を指定して手で流して作った（依頼者 2026-12-10）。
 *   月の集計行は、そのあと月次集計の更新コマンドを、読み替えた月を指定して手で流して作った（親 2026-12-11。依頼者 2026-12-10 の決定の範囲）。
 * - 正本の「TC東京」は本店（店舗ID 1。日次集計は本店だけ通販と店舗に分ける）。「休業店」は S-M12-01-STORES の E2E の店舗（ケースの間だけ閉店・売上集計の検索項目を表示する）。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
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
  return `集計日は正本の年（2026。2025 はその前の年）を ${c.年} 年に読み替えた（月日は正本のとおり）。集計行は、バッチサーバーで日次集計の更新コマンドを ${c.集計した日.join("・")} で手で流して作った` +
    (c.集計した月 ? `。月の集計行は、そのあと月次集計の更新コマンドを ${c.集計した月} で手で流して作った（月を省略した起動は使っていない）` : "") +
    "。正本の「TC東京」は本店（店舗ID 1。日次集計は本店だけ通販と店舗に分ける）";
};

/** 日別検索枠（月別のときは月別検索枠）を開き、日（月別のときは月。正本の日付）を入れ、集計対象を選んで検索する。手順1〜3 */
async function 日別で検索する(
  page: import("@playwright/test").Page, step: (n: number, f: () => Promise<void>) => Promise<void>,
  キー: string, 正本の日: string, 通販: boolean, 店舗ID: string[], 正本の終わりの日 = 正本の日, 種類: "daily" | "monthly" = "daily",
): Promise<{ p: SummaryPage; 行: 行[]; 日: string }> {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  const 日 = 読み替える(集計日の控えを読む(キー).年, 正本の日);
  const 終わり = 読み替える(集計日の控えを読む(キー).年, 正本の終わりの日);
  let 行: 行[] = [];
  await step(1, async () => { await p.open(種類); });
  await step(2, async () => { note(読み替えの注記(キー)); await p.期間を入れる(日, 終わり); });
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

// ---- 買取・在庫変動履歴（2026-12-11）

/** 6つの値（販売点数・取引数・買取件数・買取金額・廃棄・欠品）の並び */
const 六つ = (r: 行 | undefined) => { const v = 値(r); return [v.販売点数, v.取引数, v.買取件数, v.買取金額, v.廃棄, v.欠品]; };
const 六つの名 = "販売点数・取引数・買取件数・買取金額・廃棄・欠品";

caseTest("IT-M12-01-012", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  const 日 = 読み替える(集計日の控えを読む("012").年, "2026-04-12");
  let 通販の行: 行[] = []; let 東京の行: 行[] = []; let 名 = "";
  await step(1, async () => { await p.open("daily"); });
  await step(2, async () => { note(読み替えの注記("012")); await p.期間を入れる(日, 日); await p.集計対象を店舗IDで選ぶ(true, []); await p.検索する(); });
  await step(3, async () => { 通販の行 = 明細の行(await p.結果の行()).filter((r) => r.店舗 === "通販"); });
  await step(4, async () => { await p.集計対象を店舗IDで選ぶ(false, [本店ID]); await p.検索する(); });
  await step(5, async () => { 名 = await 表示名(p, 本店ID); 東京の行 = 明細の行(await p.結果の行()).filter((r) => r.店舗 === 名); });
  await expected(async () => {
    expect.soft(通販の行.length, "「通販」の行の数").toBe(1);
    expect.soft([値(通販の行[0]).買取件数, 値(通販の行[0]).買取金額], "「通販」の買取件数・買取金額（査定承諾済みでキャンセルでないネット買取だけ）").toEqual([1, 500]);
    expect.soft(東京の行.length, `「TC東京」（本店・表示名「${名}」）の行の数`).toBe(1);
    expect.soft([値(東京の行[0]).買取件数, 値(東京の行[0]).買取金額], "「TC東京」の買取件数・買取金額（買取成立済みで管理者取消でない店頭買取だけ）").toEqual([1, 600]);
  });
});

caseTest("IT-M12-01-036", async ({ page, step, expected }) => {
  const { p, 行 } = await 日別で検索する(page, step, "036", "2026-05-12", false, [本店ID], "2026-05-14");
  const 名 = await 表示名(p, 本店ID);
  const y = 集計日の控えを読む("036").年;
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === 名);
    for (const [d, want] of [["2026-05-12", [1, 700]], ["2026-05-13", [0, 0]], ["2026-05-14", [0, 0]]] as [string, number[]][]) {
      const 日 = 読み替える(y, d).replace(/-/g, "/");
      const r = rows.filter((x) => x.日 === 日);
      expect.soft(r.length, `${日} の「TC東京」（本店・表示名「${名}」）の行の数`).toBe(1);
      expect.soft([値(r[0]).買取件数, 値(r[0]).買取金額], `${日} の「TC東京」の買取件数・買取金額（店頭買取は申込日の日に計上し、買取成立日の日には計上しない）`).toEqual(want);
    }
  });
});

caseTest("IT-M12-01-037", async ({ page, step, expected }) => {
  const { 行 } = await 日別で検索する(page, step, "037", "2026-05-15", true, [], "2026-05-17");
  const y = 集計日の控えを読む("037").年;
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === "通販");
    for (const [d, want] of [["2026-05-15", [1, 800]], ["2026-05-16", [0, 0]], ["2026-05-17", [0, 0]]] as [string, number[]][]) {
      const 日 = 読み替える(y, d).replace(/-/g, "/");
      const r = rows.filter((x) => x.日 === 日);
      expect.soft(r.length, `${日} の「通販」の行の数`).toBe(1);
      expect.soft([値(r[0]).買取件数, 値(r[0]).買取金額], `${日} の「通販」の買取件数・買取金額（ネット買取は申込日の日に計上し、査定承諾日の日には計上しない）`).toEqual(want);
    }
  });
});

caseTest("IT-M12-01-039", async ({ page, step, expected }) => {
  const { 行 } = await 日別で検索する(page, step, "039", "2026-05-18", true, []);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === "通販");
    expect.soft(rows.length, "「通販」の行の数").toBe(1);
    expect.soft([値(rows[0]).買取件数, 値(rows[0]).買取金額], "「通販」の買取件数・買取金額（査定承諾済みでキャンセルでないネット買取だけ）").toEqual([1, 500]);
  });
});

caseTest("IT-M12-01-040", async ({ page, step, expected }) => {
  const { p, 行 } = await 日別で検索する(page, step, "040", "2026-05-19", false, [本店ID]);
  const 名 = await 表示名(p, 本店ID);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === 名);
    expect.soft(rows.length, `「TC東京」（本店・表示名「${名}」）の行の数`).toBe(1);
    expect.soft([値(rows[0]).買取件数, 値(rows[0]).買取金額], "「TC東京」の買取件数・買取金額（買取成立日が入っている店頭買取だけ）").toEqual([1, 600]);
  });
});

caseTest("IT-M12-01-041", async ({ page, step, expected }) => {
  const { 行 } = await 日別で検索する(page, step, "041", "2026-05-20", true, []);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === "通販");
    expect.soft(rows.length, "「通販」の行の数").toBe(1);
    expect.soft(値(rows[0]).買取金額, "「通販」の買取金額（査定承諾金額の合計 800。査定金額の合計 1000 や送料を加えた 1300 でない）").toBe(800);
  });
});

/** 通販と店舗（本店または大阪店）の行の6つの値を確かめる組合せのケース */
function 組合せ(キー: string, 正本の日: string, 通販: boolean, 店: "TC東京" | "大阪店" | null, 期待: { 通販?: number[]; 店?: number[] }, 出ない: string[], 種類: "daily" | "monthly" = "daily") {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const 店ID = 店 === "TC東京" ? 本店ID : 店 === "大阪店" ? 店舗("大阪店").id : null;
    const { p, 行 } = await 日別で検索する(page, step, キー, 正本の日, 通販, 店ID ? [店ID] : [], 正本の日, 種類);
    const 名 = 店ID ? await 表示名(p, 店ID) : "";
    const 大阪 = await 表示名(p, 店舗("大阪店").id);
    const 本店 = await 表示名(p, 本店ID);
    await expected(async () => {
      const rows = 明細の行(行);
      if (期待.通販) {
        const r = rows.filter((x) => x.店舗 === "通販");
        expect.soft(r.length, "「通販」の行の数").toBe(1);
        expect.soft(六つ(r[0]), `「通販」の${六つの名}`).toEqual(期待.通販);
      }
      if (期待.店 && 店) {
        const r = rows.filter((x) => x.店舗 === 名);
        expect.soft(r.length, `「${店}」（${店 === "TC東京" ? "本店" : `店舗ID ${店ID}`}・表示名「${名}」）の行の数`).toBe(1);
        expect.soft(六つ(r[0]), `「${店}」の${六つの名}`).toEqual(期待.店);
      }
      for (const n of 出ない) {
        const 表示 = n === "通販" ? "通販" : n === "TC東京" ? 本店 : 大阪;
        expect.soft(rows.filter((x) => x.店舗 === 表示).length, `「${n}」（表示名「${表示}」）の行は表示されない`).toBe(0);
      }
    });
  };
}

caseTest("IT-M12-01-049", 組合せ("049", "2026-07-01", true, "TC東京", { 通販: [3, 1, 1, 500, 30, 0], 店: [0, 0, 1, 600, 0, 0] }, []));
caseTest("IT-M12-01-050", 組合せ("050", "2026-07-02", true, "大阪店", { 通販: [0, 0, 0, 0, 0, 0], 店: [0, 0, 0, 0, 0, 40] }, []));
caseTest("IT-M12-01-053", 組合せ("053", "2026-07-05", false, "大阪店", { 店: [0, 0, 1, 1200, 45, 0] }, ["通販"]));
caseTest("IT-M12-01-054", 組合せ("054", "2026-07-06", false, "TC東京", { 店: [0, 0, 0, 0, 0, 0] }, ["通販"]));
caseTest("IT-M12-01-055", 組合せ("055", "2026-07-07", true, "TC東京", { 通販: [2, 1, 1, 550, 0, 0], 店: [0, 0, 1, 650, 0, 40] }, []));
caseTest("IT-M12-01-056", 組合せ("056", "2026-07-08", true, "大阪店", { 通販: [3, 1, 1, 600, 50, 0], 店: [0, 0, 1, 700, 35, 0] }, []));
caseTest("IT-M12-01-057", 組合せ("057", "2026-07-09", true, null, { 通販: [0, 0, 1, 500, 55, 0] }, ["TC東京", "大阪店"]));
caseTest("IT-M12-01-058", 組合せ("058", "2026-07-10", true, null, { 通販: [2, 1, 0, 0, 0, 65] }, ["TC東京", "大阪店"]));
caseTest("IT-M12-01-059", 組合せ("059", "2026-07-12", true, null, { 通販: [0, 0, 0, 0, 0, 0] }, []));

// 042・043・051・052: 月別検索（日次集計を流したあと、月次集計の更新コマンドを読み替えた月で流して作った月の集計行）
/** 月別の結果の集計月の表示（「YYYY/M」など）を「YYYY-MM」にそろえる */
const 月の見た目 = (t: string) => t.replace(/^(\d{4})[/-](\d{1,2})$/, (_, y, m) => `${y}-${String(m).padStart(2, "0")}`);

caseTest("IT-M12-01-042", async ({ page, step, expected }) => {
  const { p, 行, 日: 月 } = await 日別で検索する(page, step, "042", "2026-02", false, [本店ID], "2026-02", "monthly");
  const 名 = await 表示名(p, 本店ID);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === 名);
    expect.soft(rows.length, `「TC東京」（本店・表示名「${名}」）の行の数`).toBe(1);
    expect.soft(rows[0] ? 月の見た目(rows[0].日) : "", "「TC東京」の行の集計月").toBe(月);
    const v = 値(rows[0]);
    expect.soft(v.販売点数, "「TC東京」の販売点数（出荷完了の受注だけ。新規受付の数量9は数えない）").toBe(3);
    expect.soft(v.取引数, "「TC東京」の取引数").toBe(1);
  });
});

caseTest("IT-M12-01-043", async ({ page, step, expected }) => {
  const { p, 行, 日: 月 } = await 日別で検索する(page, step, "043", "2026-03", false, [本店ID], "2026-03", "monthly");
  const 名 = await 表示名(p, 本店ID);
  await expected(async () => {
    const rows = 明細の行(行).filter((r) => r.店舗 === 名);
    expect.soft(rows.length, `「TC東京」（本店・表示名「${名}」）の行の数`).toBe(1);
    expect.soft(rows[0] ? 月の見た目(rows[0].日) : "", "「TC東京」の行の集計月").toBe(月);
    const v = 値(rows[0]);
    expect.soft([v.買取件数, v.買取金額], "「TC東京」の買取件数・買取金額（買取成立済みで管理者取消でない店頭買取だけ）").toEqual([1, 600]);
  });
});

caseTest("IT-M12-01-051", 組合せ("051", "2025-12", true, null, { 通販: [0, 0, 1, 900, 0, 0] }, ["TC東京", "大阪店"], "monthly"));
caseTest("IT-M12-01-052", 組合せ("052", "2026-01", false, "TC東京", { 店: [2, 1, 0, 0, 0, 0] }, ["通販"], "monthly"));
