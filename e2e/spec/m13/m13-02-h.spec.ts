/**
 * M13-02 イベント登録/編集（連携: イベントの変更が申込一覧・デッキ表示・申込登録・申込詳細に反映される 086〜089、クレジットカード決済オンのイベントの更新 090・091）。
 * 正本: cases/M13-02_test_cases.tsv。シード: seeds/m13-02-ri.ts（店舗「連携店舗M13-02」は店舗ID 6 に読み替え。イベント名などには実行の印）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 保存されているイベント } from "../../db/event";
import { EventForm, openEventEdit } from "../../pages/admin/event";
import { EventListPage } from "../../pages/admin/m13_01_event_list";
import { EntryListPage } from "../../pages/admin/m13_06_entry_list";
import { デッキ表示を開く, デッキ表示を読む } from "../../pages/admin/m13_08_deck_display";
import { EntryEditPage, 申込一覧の行から開く } from "../../pages/admin/m13_10_entry_edit";
import { EntrySearchPage } from "../../pages/admin/m13_11_entry_search";
import { M1302_ADMIN } from "../../seeds/m13-02";
import { M1302_RI_ADMIN, M1302RI名, M1302連携店舗, QK日程削除大会, QK編集後大会, QK編集前大会, 日程085 } from "../../seeds/m13-02-ri";
import { EventDetailPage } from "../../pages/front/f07_03_event_detail";
import { QK1302_ADMIN } from "../../seeds/m13-02-qk";
import { EventSearchPage } from "../../pages/front/f07_02_event_search";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 送られた = (r: Awaited<ReturnType<EventForm["送信して待つ"]>>): void => { expect(r.応答, "更新の送信が送られた（送信の応答がある）").not.toBeNull(); };

/** イベント一覧でイベント名を検索し、イベントIDの行の操作メニューから「編集」を選んでイベント編集画面を開く */
async function 一覧から編集を開く(page: Page, イベント名: string, イベントID: string): Promise<EventForm> {
  const list = new EventListPage(page);
  await list.開く();
  await list.名前略称で検索する(イベント名);
  await list.編集ボタンを押す(イベントID);
  await Promise.all([page.waitForURL(new RegExp(`/event/${イベントID}/edit$`), { waitUntil: "load", timeout: 120_000 }), list.メニュー項目(イベントID, "編集").click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  const form = new EventForm(page);
  await expect(form.イベント名日, "イベント編集画面のイベント名(日)の欄").toBeVisible();
  return form;
}

/** イベント申込一覧（検索入力）で、検索種別・店舗（連携店舗M13-02）・開始時間(From)を空・イベント詳細IDを指定して検索する */
async function 申込一覧で検索する(list: EntryListPage, 種別: "イベント申込を検索" | "デッキ登録を検索", 日程ID: string): Promise<void> {
  await list.検索種別(種別).check();
  await list.店舗を選ぶ([M1302連携店舗]);
  await list.開始時間を空にする();
  await list.イベント詳細ID.fill(日程ID);
  await list.検索する();
}
async function 申込の行のイベント欄(list: EntryListPage, 申込ID: string): Promise<string> {
  const r = (await list.行を読む()).find((x) => x.申込ID === 申込ID);
  if (!r) throw new Error(`イベント申込一覧の検索結果に、申込ID ${申込ID} の行が無い`);
  await r.行.scrollIntoViewIfNeeded().catch(() => {});
  return r.イベント欄;
}

caseTest("IT-M13-02-086", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1302-RI001〕"), 日程 = notes.get("〔日程ID-M1302-RI001〕"), 申込 = notes.get("〔申込ID-M1302-RI001〕");
  await loginAdmin(page, M1302_RI_ADMIN);
  const list = new EntryListPage(page);
  let form!: EventForm;
  let 前 = "", 後 = "";
  await step(1, async () => { await list.開く(); });
  await step(2, async () => { await 申込一覧で検索する(list, "イベント申込を検索", 日程); });
  await step(3, async () => { 前 = await 申込の行のイベント欄(list, 申込); note(`変更前の申込ID ${申込} の行のイベント欄: ${前}`); });
  await step(4, async () => { form = await 一覧から編集を開く(page, M1302RI名.改名前001, id); });
  await step(5, async () => { await form.fill({ イベント名日: M1302RI名.改名後001 }); 送られた(await form.送信して待つ(form.更新ボタン)); });
  await step(6, async () => { await list.開く(); await 申込一覧で検索する(list, "イベント申込を検索", 日程); });
  await step(7, async () => { 後 = await 申込の行のイベント欄(list, 申込); });
  await expected(async () => {
    expect.soft(前.includes(M1302RI名.改名前001), `手順3の行のイベント名に変更前の「${M1302RI名.改名前001}」（${前}）`).toBe(true);
    expect.soft(後.includes(M1302RI名.改名後001), `手順7の行のイベント名に変更後の「${M1302RI名.改名後001}」（${後}）`).toBe(true);
    expect.soft(後.includes(M1302RI名.改名前001), "手順7の行に変更前のイベント名は表示されない").toBe(false);
  });
});

caseTest("IT-M13-02-087", async ({ page, notes, step, expected, capture }) => {
  const id = notes.get("〔イベントID-M1302-RI002〕"), 日程 = notes.get("〔日程ID-M1302-RI002〕");
  notes.get("〔デッキID-M1302-RI002〕");
  await loginAdmin(page, M1302_RI_ADMIN);
  const list = new EntryListPage(page);
  let form!: EventForm;
  let 前: string[] = [], 後: string[] = [];
  let popup: Page | undefined;
  /** デッキ表示ボタンを押して別の画面に開き、プレイヤー名のページの Event を読む */
  const デッキ表示のEvent = async (ラベル: string): Promise<string[]> => {
    popup = await デッキ表示を開く(page);
    await capture(ラベル);
    const pages = (await デッキ表示を読む(popup)).filter((p) => p.名前欄.startsWith(M1302RI名.デッキのプレイヤー名002));
    if (pages.length === 0) throw new Error(`デッキ表示に、プレイヤー名「${M1302RI名.デッキのプレイヤー名002}」のページが無い`);
    return pages.map((p) => p.イベント);
  };
  await step(1, async () => { await list.開く(); });
  await step(2, async () => { await 申込一覧で検索する(list, "デッキ登録を検索", 日程); });
  await step(3, async () => { 前 = await デッキ表示のEvent("デッキ表示（変更前）"); note(`変更前のデッキ表示の Event: ${前.join(" / ")}`); await popup?.close(); });
  await step(4, async () => { form = await 一覧から編集を開く(page, M1302RI名.表示002, id); });
  await step(5, async () => { await form.fill({ イベント名英: M1302RI名.更新002英 }); 送られた(await form.送信して待つ(form.更新ボタン)); });
  await step(6, async () => { await list.開く(); await 申込一覧で検索する(list, "デッキ登録を検索", 日程); });
  await step(7, async () => { 後 = await デッキ表示のEvent("デッキ表示（変更後）"); });
  await expected(async () => {
    expect.soft(前, "手順3のデッキ表示の Event（変更前）").toContain(M1302RI名.表示002英);
    expect.soft(後.length, "手順7のデッキ表示のプレイヤーのページ数").toBeGreaterThan(0);
    expect.soft(後.every((e) => e === M1302RI名.更新002英), `手順7のデッキ表示の Event が変更後の「${M1302RI名.更新002英}」（${後.join(" / ")}）`).toBe(true);
    expect.soft(後.some((e) => e.includes(M1302RI名.表示002英)), "手順7のデッキ表示の Event に変更前の値は表示されない").toBe(false);
    await capture("デッキ表示（期待結果）");
  });
});

caseTest("IT-M13-02-088", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1302-RI003〕"), A = notes.get("〔日程ID-M1302-RI003A〕"), B = notes.get("〔日程ID-M1302-RI003B〕");
  await loginAdmin(page, M1302_RI_ADMIN);
  const s = new EntrySearchPage(page);
  let form!: EventForm;
  let 前: string[] = [], 後: string[] = [];
  await step(1, async () => { await s.開く(); });
  await step(2, async () => { await s.条件を入れて検索する([M1302連携店舗], M1302RI名.削除003, "", ""); 前 = await s.新規登録ボタンの日程ID(); });
  await step(3, async () => { form = await 一覧から編集を開く(page, M1302RI名.削除003, id); });
  await step(4, async () => {
    await form.日程の編集ボタン(B).click();
    await form.日程メニューの削除(B).click();
    await expect(form.日程削除の確定(B), "日程の削除確認ダイアログ").toBeVisible();
  });
  await step(5, async () => {
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), form.日程削除の確定(B).click({ noWaitAfter: true })]);
  });
  await step(6, async () => { await s.開く(); await s.条件を入れて検索する([M1302連携店舗], M1302RI名.削除003, "", ""); 後 = await s.新規登録ボタンの日程ID(); });
  await expected(async () => {
    expect.soft(前, "手順2の一覧に開始時間2026-12-08 10:00の日程（削除前）").toContain(B);
    expect.soft(後, "手順6の一覧に開始時間2026-12-07 10:00の日程").toContain(A);
    expect.soft(後, "手順6の一覧に削除した開始時間2026-12-08 10:00の日程は表示されない").not.toContain(B);
  });
});

caseTest("IT-M13-02-089", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1302-RI004〕"), 日程 = notes.get("〔日程ID-M1302-RI004〕"), 申込 = notes.get("〔申込ID-M1302-RI004〕");
  await loginAdmin(page, M1302_RI_ADMIN);
  const list = new EntryListPage(page);
  const e = new EntryEditPage(page);
  let form!: EventForm;
  let 前 = "", 後 = "";
  await step(1, async () => { await list.開く(); await 申込一覧で検索する(list, "イベント申込を検索", 日程); });
  await step(2, async () => { await 申込一覧の行から開く(page, 申込); await e.編集画面の読み込みを待つ(); 前 = await e.欄の表示("イベント名"); note(`変更前のイベント名の表示: ${前}`); });
  await step(3, async () => { form = await 一覧から編集を開く(page, M1302RI名.詳細改名前004, id); });
  await step(4, async () => { await form.fill({ イベント名日: M1302RI名.詳細改名後004 }); 送られた(await form.送信して待つ(form.更新ボタン)); });
  await step(5, async () => { await list.開く(); await 申込一覧で検索する(list, "イベント申込を検索", 日程); await 申込一覧の行から開く(page, 申込); await e.編集画面の読み込みを待つ(); });
  await step(6, async () => { 後 = await e.欄の表示("イベント名"); });
  await expected(async () => {
    expect.soft(前.includes(M1302RI名.詳細改名前004), `手順2のイベント名に変更前の「${M1302RI名.詳細改名前004}」（${前}）`).toBe(true);
    expect.soft(後.includes(M1302RI名.詳細改名後004), `手順6のイベント名に変更後の「${M1302RI名.詳細改名後004}」（${後}）`).toBe(true);
    expect.soft(後.includes(M1302RI名.詳細改名前004), "手順6のイベント名に変更前の値は表示されない").toBe(false);
  });
});

caseTest("IT-M13-02-085", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1302-QK002〕");
  const [日18, 日19] = 日程085;
  if (!日18 || !日19) throw new Error("S-M13-02-QK-EVENT-085 の日程IDを持っていない");
  const front = new EventSearchPage(page);
  let form!: EventForm;
  let 前: string[] = [], 後: string[] = [];
  const 検索 = async (): Promise<string[]> => {
    await front.open();
    await front.モーダルを開く();
    await front.条件を入れる({ キーワード: QK日程削除大会() });
    await front.検索する();
    return front.結果の日程ID();
  };
  await step(1, async () => { 前 = await 検索(); });
  await step(2, async () => { await loginAdmin(page, QK1302_ADMIN); });
  await step(3, async () => { form = await openEventEdit(page, id); });
  await step(4, async () => {
    await form.日程チェック(日19).check();
    await form.チェックした日程削除ボタン.click();
    await expect(form.一括削除の確定, "チェックした日程削除の確認ダイアログ").toBeVisible();
    note("「チェックした日程削除」を押すと削除の確認ダイアログが出る。ダイアログの「削除」を押して削除を確定した");
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), form.一括削除の確定.click({ noWaitAfter: true })]);
  });
  await step(5, async () => { 後 = await 検索(); });
  await expected(async () => {
    expect.soft([...前].sort(), "手順1の検索結果の日程（2030年10月18日10時・19日10時の2件）").toEqual([日18, 日19].sort());
    expect.soft(後, "手順5の検索結果の日程（2030年10月18日10時の1件だけ）").toEqual([日18]);
    expect.soft(await front.カードの文字(日18), "手順5の結果の日程の開催日時").toMatch(/2030.*10.*18/);
  });
});

/** 090・091: クレジットカード決済オンのイベントの名前を変えて更新し、DB でイベント名(日)と支払方法を確かめる */
function クレカのイベントの更新(n: "CB090" | "CB091") {
  return async ({ page, notes, step, expected }: import("../../lib/case").CaseCtx): Promise<void> => {
    const id = notes.get(`〔イベントID-M1302-${n}〕`);
    await loginAdmin(page, M1302_ADMIN);
    let form!: EventForm;
    let オンのまま = false;
    const 前 = 保存されているイベント(id);
    await step(1, async () => { form = await openEventEdit(page, id); });
    await step(2, async () => {
      await form.fill({ イベント名日: `更新後イベントM1302-${n}` });
      オンのまま = await form.支払方法("クレジットカード決済").isChecked();
      if (!オンのまま) throw new Error("イベント編集画面の支払方法のクレジットカード決済がオンになっていない（オンのままにできない）");
    });
    await step(3, async () => { 送られた(await form.送信して待つ(form.更新ボタン)); });
    let got = 前;
    await step(4, async () => { got = 保存されているイベント(id); });
    await expected(async () => {
      expect.soft(前?.["イベント名(日)"], "操作前のイベント名(日)").toBe(`更新前イベントM1302-${n}`);
      expect.soft(got?.["イベント名(日)"], "DB のイベント名(日)").toBe(`更新後イベントM1302-${n}`);
      expect.soft(got?.支払方法 ?? [], "DB の支払方法（クレジットカード決済オンのまま）").toContain("クレジットカード決済");
    });
  };
}
caseTest("IT-M13-02-090", クレカのイベントの更新("CB090"));
caseTest("IT-M13-02-091", クレカのイベントの更新("CB091"));

// 084: QK連携店舗のイベントの編集が、公開側の大会詳細画面に反映される
caseTest("IT-M13-02-084", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔イベントID-M1302-QK001〕"), 日程 = notes.get("〔日程ID-M1302-QK001〕"), 画像 = notes.get("〔画像URL-M1302-QK001〕");
  const d = new EventDetailPage(page);
  type 表示 = { 名: string; バナー: number; バナーの元: string; 札: string[]; 基本: string };
  const 読む = async (): Promise<表示> => ({
    名: (await d.イベント名.innerText()).trim(), バナー: await d.バナー画像.count(), バナーの元: (await d.バナー画像.first().getAttribute("src").catch(() => null)) ?? "",
    札: await d.参加対象者層の札(), 基本: Object.values(await d.基本情報()).join(" "),
  });
  let 前!: 表示, 後!: 表示;
  let form!: EventForm;
  await step(1, async () => { await d.開く(日程); 前 = await 読む(); });
  await step(2, async () => { await loginAdmin(page, QK1302_ADMIN); });
  await step(3, async () => { form = await openEventEdit(page, id); });
  await step(4, async () => {
    await form.fill({ イベント名日: QK編集後大会(), バナーURL日: 画像, フォーマット: ["モダン"], ルール適用度: "カジュアル対戦" });
    送られた(await form.送信して待つ(form.更新ボタン));
  });
  await step(5, async () => { await d.開く(日程); 後 = await 読む(); });
  await expected(async () => {
    expect.soft(前.バナー, "手順1の大会詳細画面のバナー画像の数（表示されない）").toBe(0);
    expect.soft(前.名, "手順1のイベント名").toContain(QK編集前大会());
    expect.soft(前.札.join(" "), "手順1のルール適用度").toContain("初心者歓迎");
    expect.soft(前.基本, "手順1のフォーマット（スタンダード）").toContain("スタンダード");
    expect.soft(後.バナー, "手順5の大会詳細画面のバナー画像の数").toBeGreaterThan(0);
    expect.soft(後.バナーの元, "手順5のバナー画像の元（手順4で入れた画像のURL）").toContain(画像.split("/").pop() ?? 画像);
    expect.soft(後.名, "手順5のイベント名").toContain(QK編集後大会());
    expect.soft(後.札.join(" "), "手順5のルール適用度").toContain("カジュアル対戦");
    expect.soft(後.基本, "手順5のフォーマット（モダン）").toContain("モダン");
    expect.soft(後.基本, "手順5のフォーマットにスタンダードは表示されない").not.toContain("スタンダード");
  });
  note("画像「QK-1302-001.png」は名前を決めて置けないので、QK連携店舗に画面から画像をアップロードして画面が採番した名前のURLを使った。イベント名には実行の印が付く");
});
