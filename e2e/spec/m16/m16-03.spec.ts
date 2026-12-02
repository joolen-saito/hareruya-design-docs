/** M16-03 祝日追加・削除。正本: cases/M16-03_test_cases.tsv */
import { test } from "@playwright/test";
import { caseTest, CaseBody, expect } from "../../lib/case";
import type { Dialog } from "@playwright/test";
import { loginAdmin } from "../../lib/session";
import { HolidayPage } from "../../pages/admin/m16_03_holiday";
import { D, M1603_ADMIN, イベント名 } from "../../seeds/m16-03";
import { Browser } from "@playwright/test";
import type { Row } from "../../lib/db";
import { 後片付け, 斜線, 印つきの祝日を消す } from "../../pages/admin/m16_03_setup";
import { QN, QNの店舗名 } from "../../seeds/m16-03";
import { withAdminSession } from "../../lib/session";
import { ensureNoEvent } from "../../pages/admin/event";
import { EventTopPage } from "../../pages/front/f07_01_event_top";

// ---------------------------------------------------------------------------
// 祝日の公開側への連携（046・047。2026-11-28 に足した）。店舗は本店の読み替え。祝日は名前に実行の印を付けたものだけを足す・消す。
// ケースの終わりに、印つきの祝日とイベントを消す。
// ---------------------------------------------------------------------------
type 色 = Awaited<ReturnType<EventTopPage["日の文字色"]>>;
const 色の文 = (d: string, c: 色) => `${d}: ${c.色}（${c.赤 ? "赤色" : "赤色でない"}・印 ${c.印}）`;
type 二日 = { 開催: 色; 対照: 色 };

async function QNの片付け(browser: Browser, n: "001" | "002"): Promise<void> {
  const q = QN(n);
  try { await withAdminSession(browser, q.account, async (page) => { note(`後片付け: 印つきの祝日を ${await 印つきの祝日を消す(page, q.祝日名)} 件消した`); }); }
  catch (e) { note(`祝日の後片付けができなかった: ${String(e).slice(0, 200)}`); }
  try { await withAdminSession(browser, q.account, async (page) => { await ensureNoEvent(page, q.イベント名); }); }
  catch (e) { note(`イベントの後片付けができなかった: ${String(e).slice(0, 200)}`); }
}

/** 046・047 の型。変える = 手順5〜7（祝日の追加・削除） */
function 祝日の連携(n: "001" | "002", 変える: (h: HolidayPage, step: (k: number, fn: () => Promise<void>) => Promise<void>, 開催日: string) => Promise<void>,
  確かめ: (前: 二日 | null, 後: 二日 | null, 開催日: string, 対照日: string) => [unknown, string, unknown][]): CaseBody {
  return async ({ page, browser, notes, step, expected }) => {
    const q = QN(n);
    notes.get(q.店舗); notes.get(q.管理者);
    const 開催日 = notes.get(q.開催日), 対照日 = notes.get(q.対照日);
    const 店名 = QNの店舗名(n);
    const top = new EventTopPage(page);
    let 前: 二日 | null = null, 後: 二日 | null = null;
    let 見た時刻 = 0;
    const 読む = async (): Promise<二日> => ({ 開催: await top.日の文字色(開催日), 対照: await top.日の文字色(対照日) });
    try {
      await step(1, async () => { note(`「東京試験店-M1603QN${n}」は本店（${店名}）の読み替え。祝日の名称は実行の印つき（${q.祝日名}）`); await top.open(); await top.一覧の表示を待つ(); });
      await step(2, async () => { await top.店舗を選ぶ(店名); await top.一覧の表示を待つ(); });
      await step(3, async () => { await top.タブを開く("monthly"); await top.後月を押す(); });
      await step(4, async () => { 前 = await 読む(); 見た時刻 = Date.now(); note(`手順4: ${色の文(開催日, 前.開催)} / ${色の文(対照日, 前.対照)}`); });
      const h = new HolidayPage(page);
      await step(5, async () => { await loginAdmin(page, q.account); await h.open(); });
      await 変える(h, step, 開催日);
      await step(8, async () => {
        const 待ち = 61_000 - (Date.now() - 見た時刻);
        if (待ち > 0) await page.waitForTimeout(待ち);
        note("手順4の確認から61秒以上たってから開き直した");
        await top.open(); await top.一覧の表示を待つ();
      });
      await step(9, async () => { await top.店舗を選ぶ(店名); await top.一覧の表示を待つ(); await top.タブを開く("monthly"); await top.後月を押す(); });
      await step(10, async () => { 後 = await 読む(); note(`手順10: ${色の文(開催日, 後.開催)} / ${色の文(対照日, 後.対照)}`); });
      await expected(async () => { for (const [実際, 何, 期待] of 確かめ(前, 後, 開催日, 対照日)) expect.soft(実際, 何).toBe(期待); });
    } finally { await QNの片付け(browser, n); }
  };
}

caseTest("IT-M16-03-046", 祝日の連携("001", async (h, step, 開催日) => {
  const q = QN("001");
  await step(6, async () => { await h.新規登録を押す(); });
  await step(7, async () => {
    await h.名称欄.fill(q.祝日名); await h.日付欄.fill(開催日);
    await Promise.all([h.page.waitForLoadState("load"), h.追加ボタン.click({ timeout: 30_000 })]);
  });
}, (前, 後, 開催日, 対照日) => [
  [前?.開催.赤, `手順4の ${開催日} の文字色（赤色でない）`, false],
  [前?.対照.赤, `手順4の ${対照日} の文字色（赤色でない）`, false],
  [後?.開催.赤, `手順10の ${開催日}（祝日を登録した平日）の文字色（赤色）`, true],
  [後?.対照.赤, `手順10の ${対照日}（登録していない平日）の文字色（赤色でない）`, false],
]));

caseTest("IT-M16-03-047", 祝日の連携("002", async (h, step) => {
  const q = QN("002");
  const row = h.一覧の行.filter({ hasText: q.祝日名 });
  let dialog: Dialog | null = null;
  let click: Promise<unknown> = Promise.resolve();
  await step(6, async () => {
    await expect(row, `祝日一覧の名称「${q.祝日名}」の行`).toHaveCount(1);
    // 確認ダイアログが開いている間はクリックが終わらないので、クリックは待たずにダイアログが出るのを待つ
    const wait = h.page.waitForEvent("dialog", { timeout: 20_000 });
    click = row.first().locator("a", { hasText: "削除" }).first().click({ timeout: 30_000, noWaitAfter: true }).catch(() => undefined);
    dialog = await wait;
    note(`削除確認のダイアログ: ${dialog.message()}`);
  });
  await step(7, async () => {
    if (!dialog) throw new Error("削除確認のダイアログが出なかった");
    await (dialog as Dialog).accept(); await click; await h.page.waitForLoadState("load");
  });
}, (前, 後, 開催日, 対照日) => [
  [前?.開催.赤, `手順4の ${開催日}（祝日）の文字色（赤色）`, true],
  [前?.対照.赤, `手順4の ${対照日} の文字色（赤色でない）`, false],
  [後?.開催.赤, `手順10の ${開催日}（祝日を削除した日）の文字色（赤色でない）`, false],
  [後?.開催.色, `手順10の ${開催日} の文字色（祝日でない平日 ${対照日} と同じ）`, 後?.対照.色 ?? ""],
]));

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const ここ = /\/data\/holiday\/?$/;
/** ケースの終わりに、専用の日付に足した祝日と、このケースが登録したイベントを消す（消せなかったら注記に残す） */
async function 片付け(browser: Browser, 期間: [string, string][], イベント?: string[]): Promise<void> {
  for (const m of await 後片付け(browser, { 期間, イベント名: イベント, 管理者: M1603_ADMIN })) note(m);
}
/** 「祝日追加・削除画面へ遷移」を、アドレスだけでなく画面の見出し（祝日管理）と祝日の一覧の表で確かめる（確かめた要素に赤枠が付く） */
async function 祝日追加削除画面である(h: HolidayPage, 画面名 = "表示された画面"): Promise<void> {
  expect.soft(new URL(h.page.url()).pathname, `${画面名}のアドレス（祝日追加・削除画面）`).toMatch(ここ);
  await expect.soft(h.画面の見出し, `${画面名}の見出し（祝日追加・削除画面＝「祝日管理」）`).toHaveText("祝日管理");
  await expect.soft(h.一覧の表, `${画面名}の祝日の一覧の表（祝日追加・削除画面の部品）`).toBeVisible();
}
const 同日 = (d: string): [string, string] => [d, d];

caseTest("IT-M16-03-002", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.新規登録を押す(); });
  await expected(async () => {
    expect.soft(await h.追加枠が表示されている(), "祝日の新規登録枠が表示されている").toBe(true);
  });
});

caseTest("IT-M16-03-003", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.新規登録を押す(); });
  await step(3, async () => { await h.戻るを押す(); });
  await expected(async () => {
    expect.soft(await h.追加枠が表示されている(), "祝日の新規登録枠が表示されている").toBe(false);
  });
});

caseTest("IT-M16-03-008", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.新規登録を押す(); });
  await step(3, async () => { await h.属性を消す(h.名称欄, "maxlength"); });
  await step(4, async () => { await h.名称欄.fill("あ".repeat(65)); await h.日付欄.fill("2025-04-17"); });
  let r = { sent: false, status: 0, path: "" };
  await step(5, async () => { r = await h.送信する(h.追加ボタン); if (!r.sent) note("ブラウザの入力チェックが送信を止めた"); });
  await expected(async () => {
    expect.soft(r.sent, "追加の要求が送られた").toBe(true);
    expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
  });
});

caseTest("IT-M16-03-014", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.取得開始日.fill(""); await h.取得終了日.fill("2025-01-13"); });
  await step(3, async () => { await h.属性を消す(h.取得開始日, "required"); });
  let r = { sent: false, status: 0, path: "" };
  await step(4, async () => { r = await h.送信する(h.決定ボタン); if (!r.sent) note("ブラウザの入力チェックが送信を止めた"); });
  await expected(async () => {
    expect.soft(r.sent, "決定の要求が送られた").toBe(true);
    expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
  });
});

caseTest("IT-M16-03-016", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.取得開始日.fill("2025-01-01"); await h.取得終了日.fill(""); });
  await step(3, async () => { await h.属性を消す(h.取得終了日, "required"); });
  let r = { sent: false, status: 0, path: "" };
  await step(4, async () => { r = await h.送信する(h.決定ボタン); if (!r.sent) note("ブラウザの入力チェックが送信を止めた"); });
  await expected(async () => {
    expect.soft(r.sent, "決定の要求が送られた").toBe(true);
    expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
  });
});

caseTest("IT-M16-03-018", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.取得開始日.fill("2025-05-02"); await h.取得終了日.fill("2025-05-01"); });
  let r = { sent: false, status: 0, path: "" };
  await step(3, async () => { r = await h.送信する(h.決定ボタン); if (!r.sent) note("ブラウザの入力チェックが送信を止めた"); });
  await expected(async () => {
    expect.soft(r.sent, "決定の要求が送られた").toBe(true);
    expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
  });
});

caseTest("IT-M16-03-020", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.属性を書き換える(h.取得開始日, "type", "text"); });
  await step(3, async () => { await h.取得開始日.fill("2025-02-30"); await h.取得終了日.fill("2025-03-01"); });
  let r = { sent: false, status: 0, path: "" };
  await step(4, async () => { r = await h.送信する(h.決定ボタン); if (!r.sent) note("ブラウザの入力チェックが送信を止めた"); });
  await expected(async () => {
    expect.soft(r.sent, "決定の要求が送られた").toBe(true);
    expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
  });
});

caseTest("IT-M16-03-034", async ({ page, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  await step(1, async () => { await h.open(); });
  await step(2, async () => { await h.新規登録を押す(); });
  await step(3, async () => { await h.名称欄.fill("期限不正祝日"); await h.日付欄.fill("2025-04-18"); });
  await step(4, async () => { await h.追加のトークン.evaluate((e) => { (e as HTMLInputElement).value = "invalid-token"; }); });
  let r = { sent: false, status: 0, path: "" };
  await step(5, async () => { r = await h.送信する(h.追加ボタン); });
  await expected(async () => {
    expect.soft(r.status, "追加の要求の応答（アクセス拒否）").toBe(403);
  });
});


// ---- ここから下は、専用の日付（seeds/m16-03.ts の D）に読み替えて実装したケース。読み替えはシードの注記に残してある ----

type 送信結果 = { sent: boolean; status: number; path: string };
const 未送信: 送信結果 = { sent: false, status: 0, path: "" };

caseTest("IT-M16-03-001", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let 一覧: { 名称: string; 日付: string }[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { 一覧 = await h.一覧の内容(); });
    await expected(async () => {
      const [a, b, c] = D.c001.map(斜線);
      const 位置 = (d: string) => 一覧.findIndex((r) => r.日付 === d);
      expect.soft(一覧.find((r) => r.日付 === a)?.名称, `${a} の行の名称`).toBe("元日");
      expect.soft(一覧.find((r) => r.日付 === b)?.名称, `${b} の行の名称`).toBe("建国記念の日");
      expect.soft(一覧.find((r) => r.日付 === c)?.名称, `${c} の行の名称`).toBe("こどもの日");
      expect.soft(位置(a) >= 0 && 位置(a) < 位置(b) && 位置(b) < 位置(c), "3件が日付の昇順に並んでいる").toBe(true);
      const 日付の並び = 一覧.map((r) => r.日付);
      expect.soft(日付の並び, "一覧全体が日付の昇順").toEqual([...日付の並び].sort());
      expect.soft(一覧.every((r) => /^\d{4}\/\d{2}\/\d{2}$/.test(r.日付)), "日付がすべて「2025/01/01」の形式").toBe(true);
    });
  } finally { await 片付け(browser, [[D.c001[0], D.c001[2]]]); }
});

caseTest("IT-M16-03-004", async ({ page, browser, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let 行: Row[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill("手動祝日"); await h.日付欄.fill(D.c004); });
    await step(4, async () => { const r = await h.送信する(h.追加ボタン); if (!r.sent) note("ブラウザの入力チェックが送信を止めた"); });
    await step(5, async () => { 行 = db.query("select name, date from mtb_holiday where date = $1", [D.c004]); });
    await expected(async () => {
      expect.soft(行.length, "その日付の祝日の件数").toBe(1);
      expect.soft(行[0]?.name, "名称").toBe("手動祝日");
      expect.soft(行[0]?.date, "日付").toBe(D.c004);
    });
  } finally { await 片付け(browser, [同日(D.c004)]); }
});

caseTest("IT-M16-03-005", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let r = 未送信;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill("手動祝日"); await h.日付欄.fill(D.c005); });
    await step(4, async () => { r = await h.送信する(h.追加ボタン); });
    await expected(async () => {
      expect.soft(r.sent, "追加の要求が送られた").toBe(true);
      expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
      // 追加に失敗しても同じ画面へ戻る作りなので、追加できたうえでの遷移であることを、登録できた知らせで確かめる
      await expect.soft(page.locator(".alert-success"), "祝日を登録できた知らせ（追加に失敗して戻ったのではない）").toBeVisible();
    });
  } finally { await 片付け(browser, [同日(D.c005)]); }
});

caseTest("IT-M16-03-006", async ({ page, browser, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const 名称 = "あ".repeat(64);
  let 行: Row[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill(名称); await h.日付欄.fill(D.c006); });
    await step(4, async () => { await h.送信する(h.追加ボタン); });
    await step(5, async () => { 行 = db.query("select name, date from mtb_holiday where date = $1", [D.c006]); });
    await expected(async () => {
      expect.soft(行.length, "その日付の祝日の件数").toBe(1);
      expect.soft(行[0]?.name, "名称（「あ」64文字）").toBe(名称);
      expect.soft(行[0]?.date, "日付").toBe(D.c006);
    });
  } finally { await 片付け(browser, [同日(D.c006)]); }
});

caseTest("IT-M16-03-010", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let 行: Row[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill("重複祝日"); await h.日付欄.fill(D.c010); });
    await step(4, async () => {
      // 送られなければ「追加されない」は何もしなくても成り立つので、追加の要求が送られたことを確かめる
      expect((await h.送信する(h.追加ボタン)).sent, "追加の要求が送られた").toBe(true);
    });
    await step(5, async () => { 行 = db.query("select id, name from mtb_holiday where date = $1", [D.c010]); });
    await expected(async () => {
      expect.soft(行.length, "その日付の祝日の件数（シードの1件だけ）").toBe(1);
      expect.soft(行[0]?.id, "残っている1件の祝日ID").toBe(notes.get("〔祝日ID-M1603-010〕"));
      expect.soft(行.some((r) => r.name === "重複祝日"), "「重複祝日」が追加されている").toBe(false);
    });
  } finally { await 片付け(browser, [同日(D.c010)]); }
});

caseTest("IT-M16-03-011", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let r = 未送信;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill("重複祝日"); await h.日付欄.fill(D.c011); });
    await step(4, async () => { r = await h.送信する(h.追加ボタン); });
    await expected(async () => {
      expect.soft(r.sent, "追加の要求が送られた").toBe(true);
      await 祝日追加削除画面である(h);
      await expect.soft(page.getByText("入力した日付が、登録済みの祝日と重複しています。"), "重複の誤りの表示（追加されずに、この画面へ戻った）").toBeVisible();
    });
  } finally { await 片付け(browser, [同日(D.c011)]); }
});

/** イベント詳細の祝日フラグ（イベント詳細ID → 「true」「false」） */
function 祝日フラグ(db: { query: (sql: string, p?: (string | number)[]) => Record<string, string | null>[] }, ids: string[]): Record<string, string | null> {
  const rows = db.query(`select id, holiday_flg from dtb_event_detail where id in (${ids.map((_, i) => `$${i + 1}`).join(", ")})`, ids);
  return Object.fromEntries(rows.map((r) => [r.id as string, r.holiday_flg]));
}

caseTest("IT-M16-03-012", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const [a, b, c] = ["A", "B", "C"].map((x) => notes.get(`〔イベント詳細ID-M1603-012${x}〕`));
  let フラグ: Record<string, string | null> = {};
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill("イベント反映祝日"); await h.日付欄.fill(D.c012[0]); });
    await step(4, async () => { await h.送信する(h.追加ボタン); });
    await step(5, async () => { フラグ = 祝日フラグ(db, [a, b, c]); });
    await expected(async () => {
      expect.soft(フラグ[a], `${D.c012[0]} 開始の日程（ID ${a}）の祝日フラグ`).toBe("true");
      expect.soft(フラグ[b], `${D.c012[0]} 開始の日程（ID ${b}）の祝日フラグ`).toBe("true");
      expect.soft(フラグ[c], `${D.c012[1]} 開始の日程（ID ${c}）の祝日フラグ`).toBe("false");
    });
  } finally { await 片付け(browser, [[D.c012[0], D.c012[1]]], [イベント名.c012]); }
});

caseTest("IT-M16-03-022", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let r = 未送信;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(D.c022[0]); await h.取得終了日.fill(D.c022[1]); });
    await step(3, async () => { r = await h.送信する(h.決定ボタン); });
    await expected(async () => {
      expect.soft(r.sent, "決定の要求が送られた").toBe(true);
      expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
      // 取得・登録に失敗しても同じ画面へ戻る作りなので、登録できたうえでの遷移であることを、登録できた知らせで確かめる
      await expect.soft(page.locator(".alert-success"), "祝日を登録できた知らせ（失敗して戻ったのではない）").toBeVisible();
    });
  } finally { await 片付け(browser, [[D.c022[0], D.c022[1]]]); }
});

caseTest("IT-M16-03-024", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let r = 未送信;
  let 上部: string[] = [];
  let 追加された行 = 0;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(D.c024[0]); await h.取得終了日.fill(D.c024[1]); });
    await step(3, async () => { r = await h.送信する(h.決定ボタン); 上部 = await h.画面上部のメッセージ(); 追加された行 = await h.日付の行("2032/02/23").count(); });
    await expected(async () => {
      expect.soft(r.sent, "決定の要求が送られた").toBe(true);
      expect.soft(r.path, "表示された画面（祝日追加・削除画面）").toMatch(ここ);
      note("「残りの祝日登録を続行」は、登録済みの日（2032/02/11）をスキップしたうえで、ほかの祝日（2032/02/23 天皇誕生日）が追加されたこと、で確かめた");
      expect.soft(上部.some((t) => t.includes("2032/02/11は、既に祝日が登録されているのでスキップします。")), "登録済みの日をスキップした旨のメッセージ").toBe(true);
      expect.soft(追加された行, "続行して追加された祝日（2032/02/23）の行数").toBe(1);
    });
  } finally { await 片付け(browser, [[D.c024[0], D.c024[1]]]); }
});

caseTest("IT-M16-03-025", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let 行: Row[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(D.c025); await h.取得終了日.fill(D.c025); });
    await step(3, async () => {
      // 送られなければ「追加されない」は何もしなくても成り立つので、決定の要求が送られたことを確かめる
      expect((await h.送信する(h.決定ボタン)).sent, "決定の要求が送られた").toBe(true);
    });
    await step(4, async () => { 行 = db.query("select id, name from mtb_holiday where date = $1", [D.c025]); });
    await expected(async () => {
      expect.soft(行.length, "その日付の祝日の件数（シードの1件だけ）").toBe(1);
      expect.soft(行[0]?.id, "残っている1件の祝日ID").toBe(notes.get("〔祝日ID-M1603-025〕"));
    });
  } finally { await 片付け(browser, [同日(D.c025)]); }
});

caseTest("IT-M16-03-026", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let r = 未送信;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(D.c026); await h.取得終了日.fill(D.c026); });
    await step(3, async () => { r = await h.送信する(h.決定ボタン); });
    await expected(async () => {
      expect.soft(r.sent, "決定の要求が送られた").toBe(true);
      await 祝日追加削除画面である(h);
      await expect.soft(page.locator(".alert", { hasText: "指定された期間に、登録可能な祝日がありませんでした。" }).first(), "「登録可能な祝日がありませんでした」の表示").toBeVisible();
      await expect.soft(page.locator(".alert", { hasText: `${斜線(D.c026)}は、既に祝日が登録されているのでスキップします。` }).first(), `「${斜線(D.c026)}は、既に…スキップします」の表示`).toBeVisible();
    });
  } finally { await 片付け(browser, [同日(D.c026)]); }
});

caseTest("IT-M16-03-027", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const [a, b, c] = ["A", "B", "C"].map((x) => notes.get(`〔イベント詳細ID-M1603-027${x}〕`));
  let フラグ: Record<string, string | null> = {};
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(D.c027[0]); await h.取得終了日.fill(D.c027[0]); });
    await step(3, async () => { await h.送信する(h.決定ボタン); });
    await step(4, async () => { フラグ = 祝日フラグ(db, [a, b, c]); });
    await expected(async () => {
      expect.soft(フラグ[a], `${D.c027[0]} 開始の日程（ID ${a}）の祝日フラグ`).toBe("true");
      expect.soft(フラグ[b], `${D.c027[0]} 開始の日程（ID ${b}）の祝日フラグ`).toBe("true");
      expect.soft(フラグ[c], `${D.c027[1]} 開始の日程（ID ${c}）の祝日フラグ`).toBe("false");
    });
  } finally { await 片付け(browser, [[D.c027[0], D.c027[1]]], [イベント名.c027]); }
});

caseTest("IT-M16-03-029", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-029〕");
  let 削除要求 = 0;
  page.on("request", (q) => { if (q.method() === "POST" && /\/data\/holiday\/\d+\/delete/.test(q.url())) 削除要求 += 1; });
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { dlg = await h.削除を選ぶ(id); });
    await step(3, async () => { await h.ダイアログに答える(dlg, false); });
    await expected(async () => {
      expect.soft(new URL(page.url()).pathname, "表示されている画面（祝日追加・削除画面のまま）").toMatch(ここ);
      expect.soft(削除要求, "削除の要求が送られた回数").toBe(0);
      expect.soft(await h.削除リンク(id).count(), "祝日の行（削除リンク）が残っている").toBe(1);
    });
  } finally { await 片付け(browser, [同日(D.c029)]); }
});

caseTest("IT-M16-03-030", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-030〕");
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  let 行: unknown[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { dlg = await h.削除を選ぶ(id); });
    await step(3, async () => { await h.ダイアログに答える(dlg, false); });
    await step(4, async () => { 行 = db.query("select id from mtb_holiday where id = $1", [id]); });
    await expected(async () => {
      expect.soft(行.length, `祝日ID ${id} の祝日の件数（残っている）`).toBe(1);
      await expect.soft(h.削除リンク(id), `祝日ID ${id} の祝日の行（削除リンク）が一覧に残っている`).toBeVisible();
    });
  } finally { await 片付け(browser, [同日(D.c030)]); }
});

caseTest("IT-M16-03-031", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-031〕");
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  let 行: unknown[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { dlg = await h.削除を選ぶ(id); });
    await step(3, async () => { await h.ダイアログに答える(dlg, true); });
    await step(4, async () => { 行 = db.query("select id from mtb_holiday where id = $1", [id]); });
    await expected(async () => {
      expect.soft(行.length, `祝日ID ${id} の祝日の件数（削除されている）`).toBe(0);
      await expect.soft(page.locator(".alert-success", { hasText: "削除しました" }).first(), "削除の完了の表示（「削除しました」）").toBeVisible();
    });
  } finally { await 片付け(browser, [同日(D.c031)]); }
});

caseTest("IT-M16-03-032", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-032〕");
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  let 応答: Awaited<ReturnType<HolidayPage["ダイアログに答える"]>> = null;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { dlg = await h.削除を選ぶ(id); });
    await step(3, async () => { 応答 = await h.ダイアログに答える(dlg, true); });
    await expected(async () => {
      expect.soft(応答 !== null, "確認でOKを押したあと、削除の要求が送られた（確認が閉じた）").toBe(true);
      // 確認はブラウザの確認ダイアログ。OK を押すと閉じ、画面が移る（開いたままなら要求は送られない）
      await 祝日追加削除画面である(h);
      await expect.soft(page.locator(".alert-success", { hasText: "削除しました" }).first(), "削除の完了の表示（「削除しました」）").toBeVisible();
      await expect.soft(h.削除リンク(id), `祝日ID ${id} の行（削除リンク）が一覧に無い`).toHaveCount(0);
    });
  } finally { await 片付け(browser, [同日(D.c032)]); }
});

caseTest("IT-M16-03-033", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-033〕");
  const [a, b, c] = ["A", "B", "C"].map((x) => notes.get(`〔イベント詳細ID-M1603-033${x}〕`));
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  let フラグ: Record<string, string | null> = {};
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { dlg = await h.削除を選ぶ(id); });
    await step(3, async () => { await h.ダイアログに答える(dlg, true); });
    await step(4, async () => { フラグ = 祝日フラグ(db, [a, b, c]); });
    await expected(async () => {
      expect.soft(フラグ[a], `${D.c033[0]} 開始の日程（ID ${a}）の祝日フラグ`).toBe("false");
      expect.soft(フラグ[b], `${D.c033[0]} 開始の日程（ID ${b}）の祝日フラグ`).toBe("false");
      expect.soft(フラグ[c], `${D.c033[1]} 開始の日程（ID ${c}）の祝日フラグ`).toBe("true");
    });
  } finally { await 片付け(browser, [[D.c033[0], D.c033[1]]], [イベント名.c033]); }
});

caseTest("IT-M16-03-035", async ({ page, browser, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  let 行: unknown[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.新規登録を押す(); });
    await step(3, async () => { await h.名称欄.fill("期限不正祝日"); await h.日付欄.fill(D.c035); });
    await step(4, async () => { await h.追加のトークン.evaluate((e) => { (e as HTMLInputElement).value = "invalid-token"; }); });
    await step(5, async () => {
      // 送られなければ「追加されない」は何もしなくても成り立つので、追加の要求が送られたことを確かめる
      expect((await h.送信する(h.追加ボタン)).sent, "追加の要求が送られた").toBe(true);
    });
    await step(6, async () => { 行 = db.query("select id from mtb_holiday where name = $1", ["期限不正祝日"]); });
    await expected(async () => {
      expect.soft(行.length, "名称が「期限不正祝日」の祝日の件数").toBe(0);
    });
  } finally { await 片付け(browser, [同日(D.c035)]); }
});

caseTest("IT-M16-03-036", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-036〕");
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  let 応答: Awaited<ReturnType<HolidayPage["ダイアログに答える"]>> = null;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.削除要求のトークンを書き換える(id, "invalid-token"); });
    await step(3, async () => { dlg = await h.削除を選ぶ(id); });
    await step(4, async () => { 応答 = await h.ダイアログに答える(dlg, true); });
    await expected(async () => {
      expect.soft(応答?.status() ?? 0, "削除の要求の応答（アクセス拒否）").toBe(403);
      await expect.soft(page.getByText("アクセスできません。"), "アクセス拒否の画面の表示（「アクセスできません。」）").toBeVisible();
    });
  } finally { await 片付け(browser, [同日(D.c036)]); }
});

caseTest("IT-M16-03-037", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const id = notes.get("〔祝日ID-M1603-037〕");
  let dlg: Awaited<ReturnType<HolidayPage["削除を選ぶ"]>>;
  let 行: unknown[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.削除要求のトークンを書き換える(id, "invalid-token"); });
    await step(3, async () => { dlg = await h.削除を選ぶ(id); });
    await step(4, async () => {
      // 送られなければ「削除されない」は何もしなくても成り立つので、削除の要求が送られたことを確かめる
      expect(await h.ダイアログに答える(dlg, true), "確認でOKを押したあと、削除の要求が送られた（応答がある）").not.toBeNull();
    });
    await step(5, async () => { 行 = db.query("select id from mtb_holiday where id = $1", [id]); });
    await expected(async () => {
      expect.soft(行.length, `祝日ID ${id} の祝日の件数（残っている）`).toBe(1);
    });
  } finally { await 片付け(browser, [同日(D.c037)]); }
});

caseTest("IT-M16-03-042", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M1603_ADMIN);
  const idA = notes.get("〔祝日ID-M1603-042A〕");
  // 「1つ目のタブ」で先に削除し、「2つ目のタブ」（削除前の一覧を表示したまま）で同じ祝日の削除をやり直す。
  // 期待結果の帯と赤枠は、ケースの画面（page）に付くので、エラーになる側の「2つ目のタブ」を page にした（開いた順は結果に関係しない。どちらも同じ管理者の同じ一覧）
  const h = new HolidayPage(page);
  const 一つ目 = await page.context().newPage();
  const h1 = new HolidayPage(一つ目);
  let 応答2: Awaited<ReturnType<HolidayPage["ダイアログに答える"]>> = null;
  try {
    await step(1, async () => {
      await h1.open(); await h.open();
      note("画像の「タブ1」はエラーになる側（2つ目のタブ。削除前の一覧を表示したまま）、「タブ2」は先に削除した側（1つ目のタブ）。期待結果の帯と赤枠は、エラーになる側の画像に付く");
    });
    await step(2, async () => { const d = await h1.削除を選ぶ(idA); await h1.ダイアログに答える(d, true); });
    await step(3, async () => { const d = await h.削除を選ぶ(idA); 応答2 = await h.ダイアログに答える(d, true); });
    await expected(async () => {
      expect.soft(応答2?.status() ?? 0, "2つ目のタブの削除の要求の応答（エラー応答）").toBeGreaterThanOrEqual(400);
      await expect.soft(page.getByText("404 Page Not Found"), "2つ目のタブの画面（エラーの画面）").toBeVisible();
      expect.soft(await page.getByText("削除しました").count(), "2つ目のタブの「削除しました」の表示数").toBe(0);
    });
  } finally { await 一つ目.close().catch(() => {}); await 片付け(browser, [[D.c042[0], D.c042[1]]]); }
});

caseTest("IT-M16-03-043", async ({ page, browser, notes, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const idA = notes.get("〔祝日ID-M1603-043A〕");
  const idB = notes.get("〔祝日ID-M1603-043B〕");
  const page2 = await page.context().newPage();
  const h2 = new HolidayPage(page2);
  let 行: Row[] = [];
  try {
    await step(1, async () => { await h.open(); await h2.open(); });
    await step(2, async () => { const d = await h.削除を選ぶ(idA); await h.ダイアログに答える(d, true); });
    await step(3, async () => {
      const d = await h2.削除を選ぶ(idA);
      // 2つ目のタブの削除の要求が送られなければ、何もしなくても B は残るので、要求が送られたことを確かめる
      expect(await h2.ダイアログに答える(d, true), "2つ目のタブで、削除の要求が送られた（応答がある）").not.toBeNull();
    });
    await step(4, async () => { 行 = db.query("select id, name, date from mtb_holiday where id = $1", [idB]); });
    await expected(async () => {
      expect.soft(行.length, `祝日ID ${idB} の祝日の件数（残っている）`).toBe(1);
      expect.soft(行[0]?.name, "名称").toBe("祝日M1603-043-B");
      expect.soft(行[0]?.date, "日付").toBe(D.c043[1]);
    });
  } finally { await page2.close().catch(() => {}); await 片付け(browser, [[D.c043[0], D.c043[1]]]); }
});

caseTest("IT-M16-03-048", async ({ page, browser, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const 件数 = () => db.query("select id from mtb_holiday where date = $1", [D.c048]).length;
  let 上部: string[] = [];
  let 一回目 = -1;
  let 二回目 = -1;
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(D.c048); await h.取得終了日.fill(D.c048); });
    await step(3, async () => { await h.送信する(h.決定ボタン); });
    await step(4, async () => { 一回目 = 件数(); expect.soft(一回目, "1回目の実行後の、その日付の祝日の件数").toBe(1); });
    await step(5, async () => { await h.取得開始日.fill(D.c048); await h.取得終了日.fill(D.c048); });
    await step(6, async () => { await h.送信する(h.決定ボタン); });
    await step(7, async () => { 上部 = await h.画面上部のメッセージ(); 二回目 = 件数(); });
    await expected(async () => {
      expect.soft(上部.some((t) => t.includes("指定された期間に、登録可能な祝日がありませんでした。")), "管理画面上部のメッセージ").toBe(true);
      expect.soft(二回目, "2回目の実行後の、その日付の祝日の件数（1回目と同じ）").toBe(一回目);
    });
  } finally { await 片付け(browser, [同日(D.c048)]); }
});

caseTest("IT-M16-03-049", async ({ page, browser, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const [始, 終] = D.c049;
  let 上部: string[] = [];
  let 始の行: Row[] = [];
  let 終の行: unknown[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(始); await h.取得終了日.fill(終); });
    await step(3, async () => { await h.送信する(h.決定ボタン); });
    await step(4, async () => { 上部 = await h.画面上部のメッセージ(); });
    await step(5, async () => {
      始の行 = db.query("select name from mtb_holiday where date = $1", [始]);
      終の行 = db.query("select id from mtb_holiday where date = $1", [終]);
    });
    await expected(async () => {
      expect.soft(上部.some((t) => t.includes(`${斜線(始)}は、既に祝日が登録されているのでスキップします。`)), "スキップのメッセージ（日付は登録済みの日）").toBe(true);
      expect.soft(上部.some((t) => t.includes("1件の祝日が登録されました。")), "登録件数のメッセージ（1件）").toBe(true);
      expect.soft(始の行.length, `${始} の祝日の件数`).toBe(1);
      expect.soft(始の行[0]?.name, `${始} の祝日の名称（シードのまま）`).toBe("既存祝日M1603-CB049");
      expect.soft(終の行.length, `${終} の祝日の件数（追加された）`).toBe(1);
    });
  } finally { await 片付け(browser, [[始, 終]]); }
});

caseTest("IT-M16-03-050", async ({ page, browser, step, expected, db }) => {
  await loginAdmin(page, M1603_ADMIN);
  const h = new HolidayPage(page);
  const [始, 終] = D.c050;
  let 上部: string[] = [];
  let 行: unknown[] = [];
  try {
    await step(1, async () => { await h.open(); });
    await step(2, async () => { await h.取得開始日.fill(始); await h.取得終了日.fill(終); });
    await step(3, async () => { await h.送信する(h.決定ボタン); });
    await step(4, async () => { 上部 = await h.画面上部のメッセージ(); });
    await step(5, async () => { 行 = db.query("select id from mtb_holiday where date between $1 and $2", [始, 終]); });
    await expected(async () => {
      expect.soft(上部.some((t) => t.includes("指定された期間に、登録可能な祝日がありませんでした。")), "管理画面上部のメッセージ").toBe(true);
      expect.soft(行.length, `${始} から ${終} までの祝日の件数`).toBe(0);
    });
  } finally { await 片付け(browser, [[始, 終]]); }
});
