/**
 * M13-03 日程登録/編集（-d: 043・044 削除できない日程、054 大会詳細検索への日程追加の反映、062 デッキ表示の Date）。
 * 061 の手順5で控える日程ID（〔日程ID-M1303-RI001〕）は、シードではなくケースの手順で振られる番号なので、テストの中の変数に控えて手順6・期待結果で使う。
 * 正本: cases/M13-03_test_cases.tsv。シード: seeds/m13-03-d.ts（イベント名などに実行の印。連携店舗は店舗ID 6、QK連携店舗は店舗ID 4）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 日程 } from "../../db/m13_03";
import { EventForm } from "../../pages/admin/event";
import { EventListPage } from "../../pages/admin/m13_01_event_list";
import { ScheduleFormPage } from "../../pages/admin/m13_03_schedule";
import { EntryListPage } from "../../pages/admin/m13_06_entry_list";
import { EntrySearchPage } from "../../pages/admin/m13_11_entry_search";
import { デッキ表示を開く, デッキ表示を読む } from "../../pages/admin/m13_08_deck_display";
import { EventSearchPage } from "../../pages/front/f07_02_event_search";
import { EventDetailPage } from "../../pages/front/f07_03_event_detail";
import { M1303_ADMIN } from "../../seeds/m13-03";
import { M1303_RI_ADMIN, M1303RI名, M1303連携店舗, QK日程追加大会, 日程054 } from "../../seeds/m13-03-d";
import { QK1302_ADMIN } from "../../seeds/m13-02-qk";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** 043・044: 日程編集画面の削除→確認画面の削除のあと、DB で日程が残っているか */
function 消えない日程(n: "043" | "044") {
  return async ({ page, notes, step, expected }: import("../../lib/case").CaseCtx): Promise<void> => {
    await loginAdmin(page, M1303_ADMIN);
    const s = new ScheduleFormPage(page);
    const イベントID = notes.get(`〔イベントID-M1303-${n}〕`), 日程ID = notes.get(`〔日程ID-M1303-${n}〕`);
    if (n === "043") notes.get("〔デッキID-M1303-043〕"); else notes.get("〔申込ID-M1303-044〕");
    let r: ReturnType<typeof 日程> = null;
    await step(1, async () => { await s.日程編集画面を開く(イベントID, 日程ID); });
    await step(2, async () => { await s.削除ボタン.click({ timeout: 30_000 }); });
    await step(3, async () => { await s.確認画面の削除を押して待つ(日程ID); note(`確認画面の削除を押したあとの画面: ${new URL(page.url()).pathname}`); });
    await step(4, async () => { r = 日程(日程ID); });
    await expected(async () => {
      expect.soft(r !== null, "日程の行が DB にある").toBe(true);
      expect.soft(r?.削除済み ?? true, "日程に削除の印が付いていない（削除されない）").toBe(false);
    });
  };
}
caseTest("IT-M13-03-043", 消えない日程("043"));
caseTest("IT-M13-03-044", 消えない日程("044"));

caseTest("IT-M13-03-054", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1303-QK001〕");
  const [日17] = 日程054;
  if (!日17) throw new Error("S-M13-03-QK-EVENT-054 の日程IDを持っていない");
  const front = new EventSearchPage(page);
  const s = new ScheduleFormPage(page);
  let 前: string[] = [], 後: string[] = [], 前件数 = "", 後件数 = "", 日16 = "";
  const 検索 = async (): Promise<string[]> => {
    await front.open();
    await front.モーダルを開く();
    await front.条件を入れる({ キーワード: QK日程追加大会() });
    await front.検索する();
    return front.結果の日程ID();
  };
  await step(1, async () => { 前 = await 検索(); 前件数 = await front.総件数の文字(); });
  await step(2, async () => { await loginAdmin(page, QK1302_ADMIN); });
  await step(3, async () => { await s.日程追加画面を開く(id); });
  await step(4, async () => {
    await s.入力する({ 開始時間: "2030-10-16 14:30", 受付あり: false, デッキ登録あり: false });
    const r = await s.押して送信を待つ(s.登録ボタン);
    if (!r.sent) throw new Error(`日程の登録がブラウザの入力チェックで止まった（${r.止めた項目.join("・")}）`);
    日16 = /\/schedule\/(\d+)\/edit/.exec(page.url())?.[1] ?? "";
    note(`登録した日程の日程ID: ${日16 || "（画面のアドレスから読めない）"}`);
  });
  await step(5, async () => { 後 = await 検索(); 後件数 = await front.総件数の文字(); });
  await expected(async () => {
    expect.soft(前, "手順1の検索結果の日程（2030年10月17日10時の1件）").toEqual([日17]);
    expect.soft(前件数.replace(/[^\d]/g, ""), "手順1の検索結果総件数の数（画面の「検索結果: N 件」のNの要素）").toBe("1");
    expect.soft(後, "手順5の検索結果の日程（2030年10月16日14時・17日10時の2件が開催日の昇順）").toEqual([日16, 日17]);
    expect.soft(後件数.replace(/[^\d]/g, ""), "手順5の検索結果総件数の数（画面の「検索結果: N 件」のNの要素）").toBe("2");
  });
});

/** イベント一覧でイベント名を検索し、イベントIDの行の操作メニューから「編集」を選んでイベント編集画面を開く */
async function 一覧から編集を開く(page: Page, イベント名: string, イベントID: string): Promise<EventForm> {
  const list = new EventListPage(page);
  await list.開く();
  await list.名前略称で検索する(イベント名);
  await list.編集ボタンを押す(イベントID);
  await Promise.all([page.waitForURL(new RegExp(`/event/${イベントID}/edit$`), { waitUntil: "load", timeout: 120_000 }), list.メニュー項目(イベントID, "編集").click({ noWaitAfter: true })]);
  const form = new EventForm(page);
  await expect(form.イベント名日, "イベント編集画面のイベント名(日)の欄").toBeVisible();
  return form;
}

caseTest("IT-M13-03-062", async ({ page, notes, step, expected, capture }) => {
  const id = notes.get("〔イベントID-M1303-RI002〕"), 日程ID = notes.get("〔日程ID-M1303-RI002〕");
  notes.get("〔デッキID-M1303-RI002〕");
  await loginAdmin(page, M1303_RI_ADMIN);
  const list = new EntryListPage(page);
  const s = new ScheduleFormPage(page);
  let form!: EventForm;
  let 前: string[] = [], 後: string[] = [];
  let popup: Page | undefined;
  const 検索 = async () => {
    await list.検索種別("デッキ登録を検索").check();
    await list.店舗を選ぶ([M1303連携店舗]);
    await list.開始時間を空にする();
    await list.イベント詳細ID.fill(日程ID);
    await list.検索する();
  };
  const Date欄 = async (ラベル: string): Promise<string[]> => {
    popup = await デッキ表示を開く(page);
    await capture(ラベル);
    const pages = (await デッキ表示を読む(popup)).filter((p) => p.名前欄.startsWith(M1303RI名.デッキのプレイヤー名002));
    if (pages.length === 0) throw new Error(`デッキ表示に、プレイヤー名「${M1303RI名.デッキのプレイヤー名002}」のページが無い`);
    return pages.map((p) => p.日付);
  };
  await step(1, async () => { await list.開く(); });
  await step(2, async () => { await 検索(); });
  await step(3, async () => { 前 = await Date欄("デッキ表示（変更前）"); note(`変更前の Date: ${前.join(" / ")}`); await popup?.close(); });
  await step(4, async () => {
    form = await 一覧から編集を開く(page, M1303RI名.日付002, id);
    await form.日程の編集ボタン(日程ID).click();
    await Promise.all([page.waitForURL(new RegExp(`/schedule/${日程ID}/edit$`), { waitUntil: "load", timeout: 120_000 }), form.日程メニューの編集(日程ID).click({ noWaitAfter: true })]);
  });
  await step(5, async () => {
    await s.入力する({ 開始時間: "2026-12-27 10:00" });
    const r = await s.押して送信を待つ(s.更新ボタン);
    if (!r.sent) throw new Error(`日程の更新がブラウザの入力チェックで止まった（${r.止めた項目.join("・")}）`);
  });
  await step(6, async () => { await list.開く(); await 検索(); });
  await step(7, async () => { 後 = await Date欄("デッキ表示（変更後）"); });
  await expected(async () => {
    const 日 = (v: string, y: string, m: string, d: string) => new RegExp(`${y}\\D*0?${m}\\D*0?${d}`).test(v);
    expect.soft(前.every((v) => 日(v, "2026", "12", "20")), `手順3のデッキ表示の Date（変更前の 2026-12-20。${前.join(" / ")}）`).toBe(true);
    expect.soft(後.length, "手順7のデッキ表示のプレイヤーのページ数").toBeGreaterThan(0);
    expect.soft(後.every((v) => 日(v, "2026", "12", "27")), `手順7のデッキ表示の Date が変更後の 2026-12-27（${後.join(" / ")}）`).toBe(true);
    await capture("デッキ表示（期待結果）");
  });
});

// 061: 日程0件のイベントに日程を追加すると、イベント申込登録の検索の結果に出る
caseTest("IT-M13-03-061", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1303-RI001〕");
  await loginAdmin(page, M1303_RI_ADMIN);
  const e = new EntrySearchPage(page);
  const s = new ScheduleFormPage(page);
  const 検索 = async () => { await e.開く(); await e.条件を入れて検索する([M1303連携店舗], M1303RI名.追加001); };
  let 前の日程: string[] = [], 後の日程: string[] = [], 後のイベント: string[] = [], 日程ID = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { await e.条件を入れて検索する([M1303連携店舗], M1303RI名.追加001); 前の日程 = await e.新規登録ボタンの日程ID(); });
  await step(3, async () => { await s.日程追加画面を開く(id); });
  await step(4, async () => {
    await s.入力する({ 開始時間: "2026-12-10 10:00", 受付あり: true, 受付時間: { 開始: "09:00", 終了: "09:30" }, デッキ登録あり: false, オンライン受付あり: true, オンライン受付: { 開始: "2026-10-01 00:00", 終了: "2026-11-30 00:00" } });
    const r = await s.押して送信を待つ(s.登録ボタン);
    if (!r.sent) throw new Error(`日程の登録がブラウザの入力チェックで止まった（${r.止めた項目.join("・")}）`);
  });
  await step(5, async () => {
    日程ID = await s.ラベルの値("イベント詳細ID");
    note(`日程編集画面のイベント詳細ID欄に表示された番号（日程ID）: ${日程ID}`);
  });
  await step(6, async () => {
    // 共有の開発環境では、登録した直後の日程が検索結果にすぐ出ないことがあるので、0件のときは間をおいて検索し直す（最大で約1分）
    for (let i = 0; i < 6; i++) {
      await 検索();
      後の日程 = await e.新規登録ボタンの日程ID();
      if (後の日程.includes(日程ID)) break;
      await page.waitForTimeout(10_000);
    }
    後のイベント = await e.表示されたイベントID();
  });
  await expected(async () => {
    expect.soft(前の日程, "手順2の一覧に表示された日程（追加前は表示されない）").toEqual([]);
    expect.soft(後のイベント, `手順6の一覧のイベントID（${id}）`).toContain(id);
    expect.soft(後の日程, `手順6の一覧の日程ID（手順5で控えた ${日程ID}）`).toContain(日程ID);
    const 行 = e.日程の行(日程ID);
    await expect.soft(行, "手順6の一覧の、日程の行の開始時間（2026-12-10 10:00）").toContainText(/2026\D*12\D*10\D*10\D*00/);
    await expect.soft(行, `手順6の一覧の、イベント名「${M1303RI名.追加001}」の行`).toContainText(M1303RI名.追加001);
  });
});

// 055: QK連携店舗の日程の編集（開催日時・定員・参加費）が、公開側の大会詳細画面に反映される
caseTest("IT-M13-03-055", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1303-QK002〕"), 日程 = notes.get("〔日程ID-M1303-QK002〕");
  const d = new EventDetailPage(page);
  const s = new ScheduleFormPage(page);
  let 前 = "", 後 = "";
  await step(1, async () => { await d.開く(日程); 前 = await d.本文(); });
  await step(2, async () => { await loginAdmin(page, QK1302_ADMIN); });
  await step(3, async () => { await s.日程編集画面を開く(id, 日程); });
  await step(4, async () => {
    await s.入力する({ 開始時間: "2030-10-18 14:30", 定員: "32", 参加費: "0" });
    const r = await s.押して送信を待つ(s.更新ボタン);
    expect(r.sent, "更新の送信が送られた（ブラウザの入力チェックが止めていない）").toBe(true);
  });
  await step(5, async () => { await d.開く(日程); 後 = await d.本文(); });
  await expected(async () => {
    expect.soft(前, "手順1の開催日時（2030年10月17日 10時00分）").toContain("2030年10月17日 10時00分");
    expect.soft(前, "手順1の定員（16人）").toContain("16人");
    expect.soft(前, "手順1の参加費（500円）").toContain("500円");
    expect.soft(後, "手順5の開催日時（2030年10月18日 14時30分）").toContain("2030年10月18日 14時30分");
    expect.soft(後, "手順5の定員（32人）").toContain("32人");
    expect.soft(後, "手順5の参加費（無料）").toContain("無料");
  });
});
