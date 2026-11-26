/**
 * M12-10 特集タグ編集CSVダウンロード(検索項目)（IT-M12-10-001・002・005・006・008・013・015〜018）。ケースの正本: integration_test/casegen/cases/M12-10_test_cases.tsv
 * 画面は、出力条件の入力欄と「特集タグ編集CSVダウンロード」ボタン1つだけで、ボタンを押すとその場でCSVがダウンロードされる。
 * 正本の手順の2段のボタン（「出力条件を指定するための〜」と「表示された〜」）の2段目は画面に無いので、1段目で取得したCSVを使い、注記に残す。
 * 専用フォーマットの名前は、実行ごとの印を付けた値で作っている（rc）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { scene, ダウンロードしたCSVの内容を撮る } from "../../lib/evidence_other";
import { UsedCardPage } from "../../pages/admin/m12_09_used_card";
import { M1210_ADMIN, M1210_NOPERM } from "../../seeds/m12-10";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 二段目なし = "画面にはボタンが1つだけで、1段目のボタンを押した時点でCSVがダウンロードされた。「表示された〜ボタン」は画面に現れないので押せない（1段目で取得したCSVを使う）";

type Csv = Awaited<ReturnType<UsedCardPage["CSVを取得する"]>>;
const 列 = (rows: string[][], name: string): string[] => {
  const i = rows[0]?.indexOf(name) ?? -1;
  if (i < 0) throw new Error(`CSVの見出しに「${name}」が無い（見出し: ${(rows[0] ?? []).join("、")}）`);
  return rows.slice(1).map((r) => r[i] ?? "");
};
const 数値 = (v: string) => Number(v.replace(/,/g, ""));
const 押す = async (p: UsedCardPage): Promise<Csv> => {
  const csv = await p.CSVを取得する();
  if (csv) note("画面にはボタンが1つだけで、押した時点でCSVがダウンロードされた");
  return csv;
};
const 二段目を探す = async (p: UsedCardPage): Promise<number> => { const n = await p.CSVボタン.count(); note(二段目なし); return n; };
const CSVの行 = (csv: Csv): string[][] => csv?.rows ?? [[]];

caseTest("IT-M12-10-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  await step(1, async () => { await page.goto(adminUrl("/logout"), { waitUntil: "domcontentloaded" }); });
  await step(2, async () => { await page.goto(adminUrl("/analysis/used-card"), { waitUntil: "domcontentloaded" }); });
  await expected(async () => {
    expect.soft(await p.集計日From.count(), "特集タグ編集CSVダウンロード画面の集計日(From)欄の数（表示されない）").toBe(0);
    expect.soft(new URL(page.url()).pathname, "ログアウト後に開いた画面（ログイン画面へ移る）").toMatch(/\/login$/);
  });
});

caseTest("IT-M12-10-013", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/03/01");
    await p.入力する(p.集計日To, "2026/03/31");
    await p.フォーマットを選ぶ([rc("試験フォーマットB-013")]);
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(rows.length, "CSVの行数（ヘッダ行だけ）").toBe(1);
    expect.soft(rows[0]?.includes("商品ID"), "1行目がヘッダ行である").toBe(true);
  });
});
caseTest("IT-M12-10-008", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/06/01");
    await p.入力する(p.集計日To, "2026/06/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットB-008")]);
    await p.基本土地.setChecked(true, { timeout: 20_000 });
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(列(rows, "商品ID"), "データ行の商品ID（順に）").toEqual([notes.get("〔商品ID-M1210-008B〕"), notes.get("〔商品ID-M1210-008A〕")]);
    expect.soft(列(rows, "採用枚数").map(数値), "各行の採用枚数（数値）").toEqual([10, 6]);
  });
});
caseTest("IT-M12-10-015", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/06/01");
    await p.入力する(p.集計日To, "2026/06/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットM1210-CB015-F")]);
    await p.基本土地.setChecked(false, { timeout: 20_000 });
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(列(rows, "商品ID"), "データ行の商品ID（順に）").toEqual([notes.get("〔商品ID-M1210-CB015X〕")]);
    expect.soft(列(rows, "採用枚数").map(数値), "各行の採用枚数（数値）").toEqual([5]);
  });
});
caseTest("IT-M12-10-016", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/06/01");
    await p.入力する(p.集計日To, "2026/06/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットM1210-CB016-F")]);
    await p.基本土地.setChecked(false, { timeout: 20_000 });
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(列(rows, "商品ID"), "データ行の商品ID（順に）").toEqual([notes.get("〔商品ID-M1210-CB016Y〕")]);
    expect.soft(列(rows, "採用枚数").map(数値), "各行の採用枚数（数値）").toEqual([3]);
    expect.soft(列(rows, "商品ID").includes(notes.get("〔商品ID-M1210-CB016X〕")), "商品ID CB016X の行が出力されない").toBe(false);
  });
});
caseTest("IT-M12-10-017", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/06/01");
    await p.入力する(p.集計日To, "2026/06/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットM1210-CB017-F")]);
    await p.基本土地.setChecked(true, { timeout: 20_000 });
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(列(rows, "商品ID"), "データ行の商品ID（順に）").toEqual([notes.get("〔商品ID-M1210-CB017Y〕")]);
    expect.soft(列(rows, "採用枚数").map(数値), "各行の採用枚数（数値）").toEqual([4]);
  });
});
caseTest("IT-M12-10-018", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/06/01");
    await p.入力する(p.集計日To, "2026/06/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットM1210-CB018-F")]);
    await p.基本土地.setChecked(false, { timeout: 20_000 });
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(列(rows, "商品ID"), "データ行の商品ID（順に）").toEqual([notes.get("〔商品ID-M1210-CB018Y〕")]);
    expect.soft(列(rows, "採用枚数").map(数値), "各行の採用枚数（数値）").toEqual([3]);
    expect.soft(列(rows, "カード名(英)").some((n) => n.includes("M1210-CB018-CARD-Z")), "代表の商品が無いカード（カードID CB018Z）の行が出力されない").toBe(false);
  });
});

caseTest("IT-M12-10-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  await step(1, async () => { await p.open(); });
  await step(2, async () => { await p.入力する(p.集計日From, "2026/04/01"); await p.入力する(p.集計日To, "2026/04/30"); });
  await step(3, async () => { await p.フォーマットを選ぶ([rc("試験フォーマットA-001")]); });
  await step(4, async () => { await 押す(p); });
  await step(5, async () => { await p.open(); });
  await expected(async () => {
    expect.soft(await p.集計日From.count(), "検索フォーム（集計日(From)欄）の数").toBe(1);
    expect.soft(await page.locator("table").count(), "画面に出ている集計結果の表の数（表示されない）").toBe(0);
  });
  note("画面は出力条件の入力欄とボタン1つだけで、ボタンを押した時点でCSVがダウンロードされる。集計結果の一覧を出す画面は無いので、期待の「集計結果が表示されない」は、開き直した画面に集計結果の表が無く、検索フォームだけがあることで確かめた");
});

caseTest("IT-M12-10-002", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => { await p.入力する(p.集計日From, "2026/04/01"); await p.入力する(p.集計日To, "2026/04/30"); });
  await step(3, async () => { await p.フォーマットを選ぶ([rc("試験フォーマットA-002")]); });
  await step(4, async () => { csv = await 押す(p); rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(4, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "指定した出力条件の集計結果（CSV）が得られた").toBe(true);
    expect.soft(列(rows, "商品ID"), "集計結果の商品ID（1件）").toEqual([notes.get("〔商品ID-M1210-002〕")]);
  });
  note("画面は結果を一覧で表示せず、ボタンを押すとその場で集計結果のCSVがダウンロードされる。「集計結果が表示される」は、ダウンロードしたCSVに集計結果の行があることで確かめた");
});

caseTest("IT-M12-10-005", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => { await p.入力する(p.集計日From, "2026/04/01"); await p.入力する(p.集計日To, "2026/04/30"); });
  await step(3, async () => { await p.フォーマットを選ぶ([rc("試験フォーマットA-005")]); });
  await step(4, async () => { csv = await 押す(p); });
  await step(5, async () => { await 二段目を探す(p); });
  await step(6, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(6, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(csv !== null, "CSVがダウンロードされた").toBe(true);
    expect.soft(rows.length - 1, "集計結果のデータ行の数（1行）").toBe(1);
    expect.soft(rows[1]?.length, "データ行の項目数（商品IDからタグまでの17項目）").toBe(17);
    expect.soft(rows[0]?.length, "見出し行の項目数（17項目）").toBe(17);
    expect.soft(列(rows, "商品ID"), "データ行の商品ID").toEqual([notes.get("〔商品ID-M1210-005〕")]);
  });
});

caseTest("IT-M12-10-007", async ({ page, step, expected }) => {
  let 応答 = 0;
  const p = new UsedCardPage(page);
  await step(1, async () => { await loginAdmin(page, M1210_NOPERM); });
  await step(2, async () => {
    const res = await page.goto(adminUrl("/analysis/used-card"), { waitUntil: "domcontentloaded" });
    応答 = res?.status() ?? 0;
    note(`権限なし管理者で /analysis/used-card を開いた: 応答 ${応答}・開いた先 ${new URL(page.url()).pathname}`);
  });
  await expected(async () => {
    expect.soft(await p.集計日From.count(), "特集タグ編集CSVダウンロード画面の集計日(From)欄の数（表示されない）").toBe(0);
    expect.soft(await p.CSVボタン.count(), "特集タグ編集CSVダウンロードのボタンの数（表示されない）").toBe(0);
    expect.soft(応答 === 403 || 応答 === 404 || new URL(page.url()).pathname !== new URL(adminUrl("/analysis/used-card")).pathname, "画面が表示されず、拒否（403・404）か別の画面へ移る").toBe(true);
  });
});

caseTest("IT-M12-10-011", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  notes.get("〔デッキID-M1210-011〕");
  let csv: Csv = null;
  let 作業の宛先 = "";
  let 後: { ダウンロード: boolean; 応答: number; 先: string; 見出しあり: boolean } = { ダウンロード: false, 応答: 0, 先: "", 見出しあり: false };
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/04/01");
    await p.入力する(p.集計日To, "2026/04/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットA-011")]);
  });
  await step(3, async () => { 作業の宛先 = (await page.locator("#search_form").getAttribute("action")) ?? ""; csv = await 押す(p); });
  await step(4, async () => {
    note(二段目なし);
    // 「表示されたボタンのリンク先」は画面に無い（検索の送信先は同じ画面のアドレスの POST）。その送信先の末尾に ?_token=invalid を付けてアドレス欄から開く
    const url = `${new URL(作業の宛先, page.url()).toString()}?_token=invalid`;
    const dl = page.waitForEvent("download", { timeout: 20_000 }).catch(() => null);
    const res = await page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => null);
    const d = await dl;
    後 = { ダウンロード: d !== null, 応答: res?.status() ?? 0, 先: new URL(page.url()).pathname, 見出しあり: false };
    if (d) {
      const chunks: Buffer[] = [];
      for await (const c of await d.createReadStream()) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      後.見出しあり = Buffer.concat(chunks).toString("utf-8").includes("商品ID");
    }
    note(`送信先のアドレス（${url}）を開いた: 応答 ${後.応答}・ダウンロード ${後.ダウンロード ? "あり" : "なし"}・開いた先 ${後.先}`);
  });
  await expected(async () => {
    expect.soft(csv !== null, "検索条件を指定して押したときは、CSVがダウンロードされた").toBe(true);
    expect.soft(後.ダウンロード, "トークンの値を変えたアドレスを開いて、CSVがダウンロードされた").toBe(true);
    expect.soft(後.見出しあり, "ダウンロードされたCSVに見出し「商品ID」がある").toBe(true);
    await expect.soft(page.getByText(/なりすまし|CSRF|トークン/), "なりすまし対策トークンのエラーの表示の数").toHaveCount(0);
  });
});

caseTest("IT-M12-10-014", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1210_ADMIN);
  const p = new UsedCardPage(page);
  let csv: Csv = null;
  let rows: string[][] = [[]];
  await step(1, async () => { await p.open(); });
  await step(2, async () => {
    await p.入力する(p.集計日From, "2026/04/01");
    await p.入力する(p.集計日To, "2026/04/30");
    await p.フォーマットを選ぶ([rc("試験フォーマットM1210-014-F")]);
  });
  await step(3, async () => { csv = await 押す(p); });
  await step(4, async () => { await 二段目を探す(p); });
  await step(5, async () => { rows = CSVの行(csv); if (csv) await ダウンロードしたCSVの内容を撮る(page, rows, scene.stepLabel(5, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    const id = notes.get("〔商品ID-M1210-014〕");
    const i = 列(rows, "商品ID").indexOf(id);
    const v = (name: string) => (i >= 0 ? 列(rows, name)[i] : "（行が無い）");
    expect.soft(i >= 0, `商品IDが ${id} の行がある`).toBe(true);
    expect.soft(v("商品コード"), "商品コード（実行の印つき）").toBe(rc("M1210-014-P"));
    expect.soft(v("商品名(日)"), "商品名(日)（実行の印つき）").toBe(rc("M1210-014-N商品"));
    expect.soft(数値(v("在庫数")), "在庫数").toBe(7);
    expect.soft(数値(v("販売価格")), "販売価格").toBe(1234);
    expect.soft(数値(v("買取価格")), "買取価格").toBe(567);
    expect.soft(v("言語(ID)"), "言語(ID)").toBe("1");
    expect.soft(v("カード名(英)"), "カード名(英)（実行の印つき）").toBe(rc("M1210-014-C"));
    expect.soft(v("カードセット略称"), "カードセット略称（実行の印つき）").toBe(rc("M1210-014-S"));
    expect.soft(v("レアリティ"), "レアリティ").toBe("R");
    expect.soft(v("Foilフラグ"), "Foilフラグ").toBe("1");
    expect.soft(v("状態コード"), "状態コード").toBe("NM");
    expect.soft(数値(v("当日販売数")), "当日販売数").toBe(0);
    expect.soft(数値(v("1週間販売数")), "1週間販売数").toBe(0);
    expect.soft(数値(v("1ヵ月間販売数")), "1ヵ月間販売数").toBe(0);
    expect.soft(数値(v("採用枚数")), "採用枚数").toBe(9);
  });
});

