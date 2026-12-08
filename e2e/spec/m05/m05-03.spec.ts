/**
 * M05-03 受注一覧カスタムCSV出力。正本: cases/M05-03_test_cases.tsv
 * 2026-12-07 判断待ち14番の依頼者決定「3-aはおすすめ」で、全員が使う設定・専用店舗・固定IDの定義を読み替えて流す（合格でも条件付き）。
 * 読み替えの中身はシード（seeds/m05-03.ts）の記録と、各ケースの「正本の外の補い」に書く。
 * 実施しないケース: 004（全員が使う出力項目設定で「注文ID」を無効にする必要がある）・026（全員が使うCSVの項目表に、受注・受注明細以外の種別の項目と、
 *   両方に無い項目名の項目を足す必要がある）。
 */
import { test } from "@playwright/test";
import { getCase } from "../../lib/catalog";
import { expect, caseTest } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { adminUrl, loginAdmin } from "../../lib/session";
import { 受注ID } from "../../db/m05_01_order_write";
import { 受注と定義の記録, 受注の対応状況の名前, 受注の店舗ID, 国の名前 } from "../../db/m05_03";
import { OrderSearchPage } from "../../pages/admin/m05_01_order_search_k";
import { OrderCsvPage } from "../../pages/admin/m05_05_custom_csv";
import { OrderListCustomCsv, 受け取ったCSV } from "../../pages/admin/m05_03_order_custom_csv";
import { 注文番号の読み替え } from "../../seeds/m05-01";
import { M0503_ADMIN, M0503_ADMIN_三販路, 定義名, 検索条件名 } from "../../seeds/m05-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

const 共通の読み替え = "読み替え（判断待ち14番・2026-12-07 依頼者「3-aはおすすめ」）: CSV出力の設定（文字コード・区切り文字・日時形式・代替文字）は全員が使う設定なので書き換えず、" +
  "開発環境の今の値のまま出力した。店舗ID 560000001 は本店。定義は、E2E がカスタムCSV出力設定の画面で作った決まった印（-E2E）つきの名前の定義（1度だけ作って使い回す）";

/** 見出しの名前の列の、データ行の値（見出しが無ければ位置 -1） */
function 列(r: 受け取ったCSV | undefined, 見出し: string): { 位置: number; 値: string[] } {
  const i = (r?.行[0] ?? []).indexOf(見出し);
  return { 位置: i, 値: i >= 0 ? (r?.行 ?? []).slice(1).map((x) => x[i] ?? "") : [] };
}
const 行数 = (値: string[], 番号: string): number => 値.filter((v) => v === 番号).length;

/** 管理画面にログインし、受注情報検索の一覧で注文番号を検索する */
async function 検索する(page: import("@playwright/test").Page, 注文番号: string) {
  await loginAdmin(page, M0503_ADMIN);
  const s = new OrderCsvPage(page);
  await s.openSearch();
  await s.注文番号で検索する(注文番号);
}

caseTest("IT-M05-03-001", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  const 期待の見出し = [...(/見出し行が(.*?)の52列/.exec(getCase("IT-M05-03-001").期待結果)?.[1] ?? "").matchAll(/「([^」]+)」/g)].map((m) => m[1]);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await loginAdmin(page, M0503_ADMIN); await new OrderCsvPage(page).openSearch(); });
  await step(2, async () => { await new OrderCsvPage(page).注文番号で検索する(notes.get("〔注文番号-M0503-001〕")); });
  await step(3, async () => { r = await csv.ダウンロードする(定義名("M0503項目表確認")); });
  await step(4, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(期待の見出し.length, "正本の見出しの列数").toBe(52);
    expect.soft(r?.行[0] ?? [], "見出し行が正本の52列の順").toEqual(期待の見出し);
  });
});

caseTest("IT-M05-03-002", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 定義Aの表示順の値（注文番号10・注文詳細ID20）・定義Bの表示順の値（会員ID10）は設定していない。定義の項目は画面で注文番号→注文詳細IDの順に移して作った（並びは同じ）");
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-002〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503選択定義A")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(r?.行[0] ?? [], "定義Aに登録した「注文番号」「注文詳細ID」だけが登録表示順の昇順").toEqual(["注文番号", "注文詳細ID"]);
    expect.soft((r?.行[0] ?? []).includes("会員ID"), "定義Bだけに登録した「会員ID」を含む").toBe(false);
  });
});

caseTest("IT-M05-03-003", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 定義ID 530000301 の定義は、E2E が画面で「会員ID」だけで作り、DBで「注文ID」を同じ並びの値で足した定義（名前は決まった印つき）。" +
    "出力項目自体の表示順は全員が使う項目表のまま（注文IDが先であることをシードで確かめた）");
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-003〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503同順位定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(r?.行[0] ?? [], "同じ登録表示順の「注文ID」「会員ID」が出力項目自体の表示順（注文IDが先）で出る").toEqual(["注文ID", "会員ID"]);
  });
});

caseTest("IT-M05-03-005", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let url = "";
  let 結果: Awaited<ReturnType<OrderListCustomCsv["定義IDを置き換えて開く"]>> | undefined;
  await step(1, async () => {
    // 一覧(検索結果)画面: ボタンは検索結果がある一覧にだけ出るので、このケースの受注の注文番号で検索した一覧を開く
    await 検索する(page, notes.get("〔注文番号-M0503-005〕"));
    note("一覧(検索結果)画面は、このケースの受注の注文番号で検索して開いた");
  });
  await step(2, async () => { url = await csv.定義のダウンロードURL(定義名("M0503基本定義")); expect(url, "ダウンロードURL").toMatch(/custom_csv\/export\/\d+/); note(`ダウンロードURL: ${new URL(url, page.url()).pathname}`); });
  await step(3, async () => { 結果 = await csv.定義IDを置き換えて開く(url, "999999"); });
  await expected(async () => {
    expect.soft(結果?.応答 ?? null, "定義IDを999999に置き換えたアドレスの要求に応答が返った（応答の状態）").not.toBeNull();
    if (結果?.応答 != null) note(`定義IDを999999に置き換えたアドレス ${結果.アドレス} の応答の状態: ${結果.応答}`);
    expect.soft(結果?.ダウンロードされた, "CSVファイルがダウンロードされない").toBe(false);
  });
});

caseTest("IT-M05-03-006", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-006〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await expected(async () => {
    expect.soft(r?.ファイル名 ?? "", "受注一覧カスタムCSVがダウンロードとして返される（ファイル名が .csv）").toMatch(/\.csv$/);
    expect.soft(r?.行.length ?? 0, "ダウンロードしたCSVに行がある（行数）").toBeGreaterThan(0);
  });
});

caseTest("IT-M05-03-007", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let 開始 = new Date(0), 完了 = new Date(0);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-007〕")); });
  await step(2, async () => { 開始 = new Date(); note(`ダウンロード開始直前の日時: ${開始.toISOString()}`); });
  await step(3, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await step(4, async () => { 完了 = new Date(); note(`ダウンロード完了時の日時: ${完了.toISOString()}`); });
  await step(5, async () => { expect(r?.ファイル名, "ダウンロードしたファイル名").toBeTruthy(); note(`ファイル名: ${r?.ファイル名}`); });
  await expected(async () => {
    const name = r?.ファイル名 ?? "";
    expect.soft(name, "ファイル名が「order_YYYYMMDDhhmmss.csv」（14桁）の形").toMatch(/^order_\d{14}\.csv$/);
    const d = /^order_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.csv$/.exec(name);
    if (d) {
      // ファイル名の日時を日本時間として読み、手順2〜4の日時の間にあるかを確かめる（秒の切り捨てを見込む）
      const t = Date.UTC(+d[1], +d[2] - 1, +d[3], +d[4], +d[5], +d[6]) - 9 * 3600_000;
      expect.soft(t >= Math.floor(開始.getTime() / 1000) * 1000 && t <= 完了.getTime(), `ファイル名の日時が手順2（${開始.toISOString()}）から手順4（${完了.toISOString()}）の間（日本時間として読んだ）`).toBe(true);
    }
  });
});

caseTest("IT-M05-03-008", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 3店舗は本店・試験店舗B・試験スマレジ店舗（M05-01 の試験店舗。店舗は作らない）。検索条件「M0503三販路」は注文番号の共通の前半だけの条件で、3受注だけに一致する。" +
    "3店舗の受注を一覧に出すため、編集可能店舗に3店舗を持つ「M05-03試験管理者（三販路）」で行った");
  const csv = new OrderListCustomCsv(page);
  const s = new OrderSearchPage(page);
  const 本店 = 注文番号の読み替え("05030011");
  const 支店 = 注文番号の読み替え("05030012");
  const スマレジ = 注文番号の読み替え("05030013");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await loginAdmin(page, M0503_ADMIN_三販路); await s.open(); });
  await step(2, async () => { await s.choosePattern(検索条件名("M0503三販路")); });
  await step(3, async () => { r = await csv.ダウンロードする(定義名("M0503販路確認定義")); });
  await step(4, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const no = 列(r, "注文番号");
    expect.soft(no.位置, "見出し行に「注文番号」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(行数(no.値, 本店), `本店受注 ${本店}（正本 05030011）の行数`).toBe(1);
    expect.soft(行数(no.値, 支店), `支店受注 ${支店}（正本 05030012）の行数`).toBe(1);
    expect.soft(行数(no.値, スマレジ), `スマレジ取引 ${スマレジ}（正本 05030013）の行数`).toBe(1);
  });
});

caseTest("IT-M05-03-009", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const no = notes.get("〔注文番号-M0503-009〕");
  supplement("読み替え（2026-12-08 依頼者決定「おすすめ（案B）」）: 正本の非会員の受注（注文番号 05030014-009・受注ID 500009001）は作らず、" +
    `A01-01 の E2E（IT-A01-01-063）がアプリ経由（スマレジの非会員取引の取り込み）で作った本店の非会員の受注（受注ID ${notes.get("〔受注ID-M0503-009〕")}・注文番号 ${no}）に読み替え、` +
    "読むだけで使った（書き換えない・新しく作らない）。アプリは非会員の受注をスマレジの非会員取引からだけ作るため。手順1の注文番号も、この受注の注文番号に読み替えた");
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503非会員定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const 番号 = 列(r, "注文番号");
    expect.soft(番号.値, `データ行が非会員受注 ${no} の行だけ`).toEqual([no]);
    const v = 列(r, "お名前(姓)");
    expect.soft(v.位置, "見出し行に「お名前(姓)」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, `非会員受注 ${no}（正本 05030014-009）のお名前(姓)列に「非会員」`).toEqual(["非会員"]);
  });
});

caseTest("IT-M05-03-010", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-010〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503住所3定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const v = 列(r, "住所3");
    expect.soft(v.位置, "見出し行に「住所3」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, "住所3列に「Building 3, Floor 2」").toEqual(["Building 3, Floor 2"]);
  });
});

caseTest("IT-M05-03-011", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const no = 注文番号の読み替え("05030016-011");
  const 店舗 = 受注の店舗ID(受注ID(no));
  supplement(`読み替え: スマレジ店舗ID「ST-03-011」は作れない（店舗は作らない）ので、受注の店舗は本店のまま。「店舗ID」の列の期待値は、受注の店舗の店舗ID（${店舗}）に読み替えた。` +
    `取引IDは正本の値に実行の印を付けた値（${rc("TRX-05030016-011")}）。項目名はアプリの項目表の名前（取引ID→スマレジ取引ID、区分→小計値引き/割引区分、値引き→クーポン値引き、メモ→スマレジメモ）`);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503刷新追加項目定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const want: [string, string][] = [
      ["店舗ID", 店舗], ["スマレジ取引ID", rc("TRX-05030016-011")], ["小計値引き/割引区分", "クーポン"],
      ["クーポン値引き", "500"], ["スマレジメモ", "店頭取引メモ"], ["免税額", "800"],
    ];
    for (const [名, 値] of want) {
      const v = 列(r, 名);
      expect.soft(v.位置, `見出し行に「${名}」の列がある（位置）`).toBeGreaterThanOrEqual(0);
      expect.soft(v.値, `「${名}」列の値`).toEqual([値]);
    }
  });
});

caseTest("IT-M05-03-012", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-012A〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const no = 列(r, "注文番号").値;
    expect.soft(no, "最後に実行した検索条件に一致する受注Aだけが出力される").toEqual([notes.get("〔注文番号-M0503-012A〕")]);
    expect.soft(no.includes(notes.get("〔注文番号-M0503-012B〕")), "受注Bを含む").toBe(false);
  });
});

caseTest("IT-M05-03-013", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 専用管理者（570013001・m0503_admin-013）・専用店舗（560013001）は作らず、M05-03試験管理者（既定店舗は本店）で新しいセッションからログインした。" +
    "検索条件を保持しない出力は店舗・注文番号で絞られず、開発環境のすべての受注（購入処理中などを除く）が出るので、確かめるのは3受注の行だけにした");
  const A = 注文番号の読み替え("05030023"), B = 注文番号の読み替え("05030024"), C = 注文番号の読み替え("05030025");
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await loginAdmin(page, M0503_ADMIN);
  await step(1, async () => { await new OrderCsvPage(page).openSearch(); });
  await step(2, async () => {
    // 検索入力画面（初回表示）はセッションの検索条件を消し、一覧が無いのでボタンも出ない。定義のダウンロードURL（/custom_csv/export/定義ID）を直接開く
    const url = adminUrl(`/custom_csv/export/${notes.get("〔定義ID-M0503-共有-基本定義〕")}`);
    note(`検索条件を保持していない状態（検索入力画面の初回表示の直後）で開いたURL: ${new URL(url).pathname}`);
    r = await csv.URLを開いてダウンロードする(url, 900_000);
  });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); note(`データ行の数: ${(r?.行.length ?? 1) - 1}`); });
  await expected(async () => {
    const no = 列(r, "注文番号").値;
    expect.soft(行数(no, A), `購入処理中ではない受注 ${A}（正本 05030023）の行数`).toBe(1);
    expect.soft(行数(no, B), `購入処理中ではない受注 ${B}（正本 05030024）の行数`).toBe(1);
    expect.soft(行数(no, C), `購入処理中の受注 ${C}（正本 05030025）の行数`).toBe(0);
  });
});

caseTest("IT-M05-03-014", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("検索条件「M0503不正対応状況条件」は、画面で注文番号の条件を保存したあと、DBで対応状況ID 999999 を足した（印つきの検索条件。名前は実行の印つき）");
  const csv = new OrderListCustomCsv(page);
  const s = new OrderSearchPage(page);
  const no = 注文番号の読み替え("05030031-014");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await loginAdmin(page, M0503_ADMIN); await s.open(); });
  await step(2, async () => { await s.choosePattern(検索条件名("M0503不正対応状況条件")); });
  await step(3, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await step(4, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(行数(列(r, "注文番号").値, no), `注文番号条件で抽出された受注 ${no}（正本 05030031-014）の行数（対応状況ID 999999 に影響されない）`).toBe(1);
  });
});

caseTest("IT-M05-03-015", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 検索条件「M0503ページ確認」の「注文番号部分一致=-015」は、11受注の注文番号の共通の前半（実行の印つき）の部分一致にした（11受注だけに一致する）");
  const csv = new OrderListCustomCsv(page);
  const s = new OrderSearchPage(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await loginAdmin(page, M0503_ADMIN); await s.open(); });
  await step(2, async () => { await s.choosePattern(検索条件名("M0503ページ確認")); });
  await step(3, async () => { await s.selectPageCount("10件"); });
  await step(4, async () => { await s.goToPage(2); });
  await step(5, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await step(6, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const 期待 = Array.from({ length: 11 }, (_, i) => 注文番号の読み替え(`${String(5030101 + i).padStart(8, "0")}-015`));
    const no = 列(r, "注文番号").値;
    expect.soft(no.length, "データ行の行数（11受注が重複・欠落なく）").toBe(11);
    expect.soft([...no].sort(), "出力された注文番号の組").toEqual([...期待].sort());
  });
});

caseTest("IT-M05-03-017", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("受注明細の2件目は、DBで1件目（印つきの商品）を写して足し、商品名を明細A・明細Bにした（印つきの受注）");
  const csv = new OrderListCustomCsv(page);
  const s = new OrderSearchPage(page);
  const no = 注文番号の読み替え("05030041-017");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await loginAdmin(page, M0503_ADMIN); await s.open(); });
  await step(2, async () => { await s.choosePattern(検索条件名("M0503連続重複")); });
  await step(3, async () => { r = await csv.ダウンロードする(定義名("M0503明細定義")); });
  await step(4, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(列(r, "注文番号").値, `受注 ${no}（正本 05030041-017）の行が2行だけ`).toEqual([no, no]);
    expect.soft(列(r, "商品名").値, "明細A・明細Bに対応する2行").toEqual(["明細A", "明細B"]);
  });
});

caseTest("IT-M05-03-018", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 商品「明細A」「明細B」「明細C」を作って3点注文する代わりに、受注明細の2・3件目をDBで1件目（印つきの商品）から写して足し、商品名を明細A・明細B・明細Cにした（印つきの受注）");
  const csv = new OrderListCustomCsv(page);
  const no = notes.get("〔注文番号-M0503-018〕");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503明細定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(列(r, "注文番号").値, "受注の行が3行").toEqual([no, no, no]);
    expect.soft(列(r, "商品名").値, "明細A・明細B・明細Cに対応する3行").toEqual(["明細A", "明細B", "明細C"]);
    expect.soft(列(r, "注文詳細ID").値, "注文詳細IDが明細A・明細B・明細Cの明細ID").toEqual([
      notes.get("〔受注明細ID-M0503-018A〕"), notes.get("〔受注明細ID-M0503-018B〕"), notes.get("〔受注明細ID-M0503-018C〕"),
    ]);
  });
});

caseTest("IT-M05-03-019", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  const no = 注文番号の読み替え("05030052");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503明細定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(r?.行 ?? [], `受注明細を持たない受注 ${no}（正本 05030052）のデータ行が出ず、見出し行だけ`).toEqual([["注文番号", "注文詳細ID", "商品名"]]);
  });
});

caseTest("IT-M05-03-020", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, "99999999"); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(r?.行 ?? [], "検索条件に一致する受注が0件のため、見出し行だけ").toEqual([["注文番号"]]);
  });
});

caseTest("IT-M05-03-023", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const 日本 = 国の名前("392"), 米国 = 国の名前("840");
  supplement(`読み替え: 期待結果の国の値「日本」「米国」は、国のマスタの名前（国ID 392 = ${日本}・国ID 840 = ${米国}）で比べた。2件目の配送先はDBで1件目を写して足した（印つきの受注）`);
  const csv = new OrderListCustomCsv(page);
  const no = 注文番号の読み替え("05030063");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503配送先定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const v = 列(r, "配送先国");
    expect.soft(v.位置, "見出し行に「配送先国」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, `先頭の配送先の国「${日本}」が出る`).toEqual([日本]);
    expect.soft(v.値.includes(米国), `2件目の配送先の国「${米国}」が出る`).toBe(false);
  });
});

caseTest("IT-M05-03-025", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 定義ID 530002501 の定義は、E2E が画面で作った「M0503受注明細値定義」（ショップ用メモ欄・商品名・会社名）。項目「未取得値」は全員が使う項目表に行を足さないと作れないので、" +
    "受注の値が空で受注明細にも同じ項目が無い「会社名」（受注の注文者会社名を空にした）を「受注・受注明細のどちらからも取れない列」に読み替えた。" +
    "ショップ用メモ欄と明細の商品名はDBで設定した（印つきの受注。正本は商品CSV登録と受注情報編集の画面）");
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-025〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503受注明細値定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(列(r, "ショップ用メモ欄").値, "受注から取得できるショップ用メモ欄に「受注値」").toEqual(["受注値"]);
    expect.soft(列(r, "商品名").値, "受注から取得できず受注明細から取得できる商品名に「明細値」").toEqual(["明細値"]);
    const v = 列(r, "会社名");
    expect.soft(v.位置, "見出し行に（どちらからも取れない列の読み替えの）「会社名」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, "受注・受注明細のどちらからも取れない列は空欄").toEqual([""]);
  });
});

caseTest("IT-M05-03-027", async ({ page, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const no = 注文番号の読み替え("05030066");
  const 参照先の値 = 受注の対応状況の名前(受注ID(no));
  supplement(`読み替え: 単一参照先（590027001・指定項目値「参照先値A」）は全員が使うマスタに行を足さないと作れないので、受注が1件参照する対応状況のマスタの名前を出す項目「対応状況(名称)」に読み替えた。` +
    `期待値「参照先値A」は、その受注が参照する対応状況のマスタの名前（${参照先の値}。DBで読んだ）`);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503単一参照定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const v = 列(r, "対応状況(名称)");
    expect.soft(v.位置, "見出し行に「対応状況(名称)」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, `1件参照する列に、参照先の指定項目値（${参照先の値}）`).toEqual([参照先の値]);
  });
});

caseTest("IT-M05-03-030", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-030〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503スカラ値定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const v = 列(r, "注文備考");
    expect.soft(v.位置, "見出し行に「注文備考」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, "注文備考列に取得元と同じ「原文値123」").toEqual(["原文値123"]);
  });
});

caseTest("IT-M05-03-031", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-031〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503文字コード定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  supplement("読み替え（判断待ち14番・2026-12-07 依頼者「3-aはおすすめ」）: CSV出力の文字コードと変換できない文字の代替文字は開発環境の今の値のまま読む。" +
    "開発環境の出力の文字コードは UTF-8（ec-cube-enterprise app/config/eccube/packages/eccube.yaml:173 eccube_csv_export_encoding: UTF-8）で、" +
    "UTF-8 では「𠮷」も表せるため代替文字に置き換わらない。そのため期待値は、CSVが UTF-8 として読め、会社名が取得元と同じ「晴𠮷屋」で出ることとした（SJIS-win での代替文字「?」の置き換えは開発環境では確かめられない）");
  await expected(async () => {
    const bytes = r?.生のバイト ?? Buffer.alloc(0);
    let utf8 = "";
    let utf8で読める = true;
    try { utf8 = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { utf8で読める = false; }
    note(`CSVのバイト数 ${bytes.length}・UTF-8として読めるか ${utf8で読める}・UTF-8 として読んだ内容: ${utf8.replace(/^\uFEFF/, "").slice(0, 80).replace(/\r?\n/g, "⏎")}`);
    expect.soft(utf8で読める, "CSVが開発環境の出力の文字コード（UTF-8）として読める").toBe(true);
    const 会社名 = utf8.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1).filter((l) => l !== "").map((l) => l.replace(/^"|"$/g, ""));
    expect.soft(会社名, "会社名列が取得元と同じ「晴𠮷屋」（UTF-8 では変換できない文字が無く、代替文字に置き換わらない）").toEqual(["晴𠮷屋"]);
  });
});

caseTest("IT-M05-03-033", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  const no = notes.get("〔注文番号-M0503-033〕");
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, no); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    expect.soft(r?.行[0] ?? [], "ファイルの先頭行が見出し行「注文番号」").toEqual(["注文番号"]);
    expect.soft(r?.行[1] ?? [], "次の行からデータ行として注文番号").toEqual([no]);
    expect.soft(r?.行.length, "見出し行とデータ行の2行（行数）").toBe(2);
  });
});

caseTest("IT-M05-03-034", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  const csv = new OrderListCustomCsv(page);
  const 受注 = notes.get("〔受注ID-M0503-034〕");
  const 定義 = notes.get("〔定義ID-M0503-共有-基本定義〕");
  let 前 = "", 後 = "";
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { 前 = 受注と定義の記録(受注, 定義); expect(前.length, "記録した値").toBeGreaterThan(0); });
  await step(2, async () => { await 検索する(page, notes.get("〔注文番号-M0503-034〕")); });
  await step(3, async () => { r = await csv.ダウンロードする(定義名("M0503基本定義")); expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await step(4, async () => { 後 = 受注と定義の記録(受注, 定義); });
  await expected(async () => {
    expect.soft(後, "受注・受注明細・配送先・カスタムCSV定義の値・件数・更新日時がCSV出力前から変更されない").toBe(前);
  });
});

caseTest("IT-M05-03-038", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000);
  supplement(共通の読み替え);
  supplement("読み替え: 会員は会員登録編集画面で作らず、M05-01 の試験用の会員をDBで写した印つきのメールの会員にした。受注のお名前(姓)は DB で「検証M0503038」にした（印つきの受注）");
  const csv = new OrderListCustomCsv(page);
  let r: 受け取ったCSV | undefined;
  await step(1, async () => { await 検索する(page, notes.get("〔注文番号-M0503-038〕")); });
  await step(2, async () => { r = await csv.ダウンロードする(定義名("M0503非会員定義")); });
  await step(3, async () => { expect(r?.行.length, "CSVを受け取れた（行数）").toBeGreaterThan(0); });
  await expected(async () => {
    const v = 列(r, "お名前(姓)");
    expect.soft(v.位置, "見出し行に「お名前(姓)」の列がある（位置）").toBeGreaterThanOrEqual(0);
    expect.soft(v.値, "会員受注のお名前(姓)列に「検証M0503038」").toEqual(["検証M0503038"]);
    expect.soft(v.値.includes("非会員"), "「非会員」と出力される").toBe(false);
  });
});
