/**
 * M13-14 バナー設定（保存を伴うケース。2026-11-16 追加）。正本: cases/M13-14_test_cases.tsv
 *
 * 共有のバナー設定（全15枠）は、シード S-M13-14-BANNERS が画面で元の値を控えて準備の値に書き換え、ケースの終わりに基盤（lib/shared_restore.ts）が
 * 元の値へ戻して確かめる。保存を伴うので、機能ごと1本だけで流す（config/solo_cases.tsv）。
 * 解釈:
 * - 「東京店」「大阪店」は、シードの読み替えの実行の印つき店舗A・B（控えた店舗ID）。
 * - 表示タイプの選択肢の値は、非表示=0・スライド＋特設=1・スライドのみ=2・特設のみ=3（アプリの定め）。言語は日本語=1・英語=2（シード表）。
 * 実装しない: 020・021（QK連携店舗へバナー画像をアップロードし、全15枠の画像URLを空にする。QK連携店舗の画像は共有で、画面から消せない）。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { BannerSettingPage } from "../../pages/admin/m13_14_banner_setting";
import { バナーの件数, バナーの値, バナーのDBの値 } from "../../db/m13_14_banner";
import { M1314_ADMIN } from "../../seeds/m13-14";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const URL先 = "https://replace-dev.hareruyamtg.com:8443/";
const 識別番号 = Array.from({ length: 15 }, (_, i) => i + 1);
const nn = (n: number) => String(n).padStart(2, "0");
const 店舗の注記 = "表示店舗の「東京店」「大阪店」は、シードで読み替えた実行の印つきの店舗A・B（控えた店舗ID）を選んだ";
const 並び順を入れる = async (p: BannerSettingPage, 値: (n: number) => number) => { for (const n of 識別番号) await p.入力する("sort_no", n, String(値(n))); };

/** 「バナー設定」ボタンを押し、保存の完了まで待つ */
async function 保存する(p: BannerSettingPage): Promise<void> { await p.保存する(); }

caseTest("IT-M13-14-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("001"));
  const p = new BannerSettingPage(page);
  let 並び: { 識別番号: number; 並び順: string }[] = [];
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { 並び = (await p.全枠を読む()).map((x) => ({ 識別番号: x.識別番号, 並び順: x.並び順 })); });
  await expected(async () => {
    expect.soft(並び.length, "表示されたイベントバナー設定の件数").toBe(15);
    expect.soft(並び, "識別番号1〜15の並び順欄").toEqual(識別番号.map((n) => ({ 識別番号: n, 並び順: String(n) })));
  });
});

caseTest("IT-M13-14-003", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("003"));
  const p = new BannerSettingPage(page);
  const A = notes.get("〔店舗ID-M1314-共有A〕"), B = notes.get("〔店舗ID-M1314-共有B〕");
  const 後: (バナーのDBの値 | null)[] = [];
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { for (const n of 識別番号) await p.入力する("image_alt", n, `更新後バナー${nn(n)}`); });
  await step(3, async () => { note(店舗の注記); await p.選ぶ(1, { 表示店舗: [A, B], 言語: ["1", "2"], 表示タイプ: "0" }); });
  await step(4, async () => {
    await p.選ぶ(2, { 表示店舗: [A], 言語: ["1"], 表示タイプ: "1" });
    await p.選ぶ(3, { 表示店舗: [B], 言語: ["2"], 表示タイプ: "2" });
    await p.選ぶ(4, { 表示店舗: [A, B], 言語: ["1", "2"], 表示タイプ: "3" });
  });
  await step(5, async () => { await 保存する(p); });
  await step(6, async () => { for (const n of 識別番号) 後.push(バナーの値(n)); });
  await expected(async () => {
    for (const n of 識別番号) expect.soft(後[n - 1]?.画像alt属性, `識別番号${n}の画像alt属性`).toBe(`更新後バナー${nn(n)}`);
    const 期待: [number, string[], string[], string][] = [[1, [A, B], ["1", "2"], "0"], [2, [A], ["1"], "1"], [3, [B], ["2"], "2"], [4, [A, B], ["1", "2"], "3"]];
    for (const [n, 店舗, 言語, 表示] of 期待) {
      expect.soft(後[n - 1]?.表示店舗, `識別番号${n}の表示店舗`).toEqual([...店舗].sort((a, b) => Number(a) - Number(b)));
      expect.soft(後[n - 1]?.言語, `識別番号${n}の言語`).toEqual(言語);
      expect.soft(後[n - 1]?.表示タイプ, `識別番号${n}の表示タイプ`).toBe(表示);
    }
  });
});

/** 004・022 の識別番号1・2への入力（並び順の入れ替え） */
type 入れる値 = { 画像URL: string; リンク先URL: string; 表示店舗: string; 言語: string; 表示タイプ: string; alt: string; 並び順: string };
async function 枠へ入れる(p: BannerSettingPage, n: number, v: 入れる値): Promise<void> {
  await p.入力する("image_url", n, v.画像URL);
  await p.入力する("link", n, v.リンク先URL);
  await p.選ぶ(n, { 表示店舗: [v.表示店舗], 言語: [v.言語], 表示タイプ: v.表示タイプ });
  await p.入力する("image_alt", n, v.alt);
  await p.入力する("sort_no", n, v.並び順);
}
function 保存された(db: バナーのDBの値 | null, v: 入れる値): unknown {
  return db && { 画像URL: db.画像URL, リンク先URL: db.リンク先URL, 表示店舗: db.表示店舗, 言語: db.言語, 表示タイプ: db.表示タイプ, alt: db.画像alt属性 };
}
const 期待の形 = (v: 入れる値) => ({ 画像URL: v.画像URL, リンク先URL: v.リンク先URL, 表示店舗: [v.表示店舗], 言語: [v.言語], 表示タイプ: v.表示タイプ, alt: v.alt });

caseTest("IT-M13-14-004", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("004"));
  const p = new BannerSettingPage(page);
  const A = notes.get("〔店舗ID-M1314-共有A〕"), B = notes.get("〔店舗ID-M1314-共有B〕");
  const a: 入れる値 = { 画像URL: `${URL先}order-a.png`, リンク先URL: `${URL先}order-a`, 表示店舗: A, 言語: "1", 表示タイプ: "1", alt: "並び替えA", 並び順: "2" };
  const b: 入れる値 = { 画像URL: `${URL先}order-b.png`, リンク先URL: `${URL先}order-b`, 表示店舗: B, 言語: "2", 表示タイプ: "3", alt: "並び替えB", 並び順: "1" };
  let 一: バナーのDBの値 | null = null, 二: バナーのDBの値 | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { note(店舗の注記); await 枠へ入れる(p, 1, a); });
  await step(3, async () => { await 枠へ入れる(p, 2, b); });
  await step(4, async () => { for (const n of 識別番号.filter((x) => x >= 3)) await p.入力する("sort_no", n, String(n)); });
  await step(5, async () => { await 保存する(p); });
  await step(6, async () => { 一 = バナーの値(1); 二 = バナーの値(2); });
  await expected(async () => {
    expect.soft(保存された(一, b), "識別番号1の保存内容（「並び替えB」の入力内容）").toEqual(期待の形(b));
    expect.soft(保存された(二, a), "識別番号2の保存内容（「並び替えA」の入力内容）").toEqual(期待の形(a));
  });
});

caseTest("IT-M13-14-005", async ({ page, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("005"));
  const p = new BannerSettingPage(page);
  let 並び: { 識別番号: number; 並び順: string }[] = [];
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await 並び順を入れる(p, (n) => (n === 1 ? 2 : n === 2 ? 1 : n)); });
  await step(3, async () => { await 保存する(p); });
  await step(4, async () => { 並び = (await p.全枠を読む()).map((x) => ({ 識別番号: x.識別番号, 並び順: x.並び順 })); });
  await expected(async () => {
    expect.soft(並び, "遷移後の識別番号1〜15の並び順欄").toEqual(識別番号.map((n) => ({ 識別番号: n, 並び順: String(n) })));
  });
});

caseTest("IT-M13-14-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("006"));
  const p = new BannerSettingPage(page);
  let 値: バナーのDBの値 | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.入力する("link", 1, ""); });
  await step(3, async () => { await 保存する(p); });
  await step(4, async () => { 値 = バナーの値(1); });
  await expected(async () => { expect.soft(値?.リンク先URL, "識別番号1のリンク先URL（空文字）").toBe(""); });
});

caseTest("IT-M13-14-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("007"));
  const p = new BannerSettingPage(page);
  const 長い = URL先 + "a".repeat(214);
  let 値: バナーのDBの値 | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => {
    expect(長い.length, "入力する値の文字数").toBe(255);
    await p.入力する("image_url", 1, 長い);
    await p.入力する("link", 1, 長い);
  });
  await step(3, async () => { await 保存する(p); });
  await step(4, async () => { 値 = バナーの値(1); });
  await expected(async () => {
    expect.soft(値?.画像URL, "識別番号1の画像URL（255文字の入力値）").toBe(長い);
    expect.soft(値?.リンク先URL, "識別番号1のリンク先URL（255文字の入力値）").toBe(長い);
  });
});

caseTest("IT-M13-14-016", async ({ page, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("016"));
  const p = new BannerSettingPage(page);
  let 並び: string[] = [];
  await step(1, async () => { await p.開く(); });
  await step(2, async () => {
    並び = (await p.全枠を読む()).map((x) => x.並び順);
    expect(並び, "識別番号1〜15の並び順（1〜15）").toEqual(識別番号.map(String));
  });
  await step(3, async () => {
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), p.バナー設定ボタン.click({ noWaitAfter: true })]);
  });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname.replace(/\/$/, "").endsWith("/event/banner"), "遷移先がイベント管理 — バナー設定画面").toBe(true);
    await expect.soft(p.バナー設定ボタン, "バナー設定画面の「バナー設定」ボタン").toBeVisible();
  });
});

caseTest("IT-M13-14-019", async ({ page, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("019"));
  const p = new BannerSettingPage(page);
  let 値: バナーのDBの値 | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.入力する("image_url", 1, ""); });
  await step(3, async () => { await 保存する(p); });
  await step(4, async () => { 値 = バナーの値(1); });
  await expected(async () => { expect.soft(値?.画像URL, "識別番号1の画像URL（空欄）").toBe(""); });
});

caseTest("IT-M13-14-022", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1314_ADMIN("022"));
  const p = new BannerSettingPage(page);
  const A = notes.get("〔店舗ID-M1314-共有A〕"), B = notes.get("〔店舗ID-M1314-共有B〕");
  const a: 入れる値 = { 画像URL: `${URL先}dpm1314-022-a.png`, リンク先URL: `${URL先}dpm1314-022-a`, 表示店舗: A, 言語: "1", 表示タイプ: "1", alt: "重ねA-M1314-022", 並び順: "2" };
  const b: 入れる値 = { 画像URL: `${URL先}dpm1314-022-b.png`, リンク先URL: `${URL先}dpm1314-022-b`, 表示店舗: B, 言語: "2", 表示タイプ: "3", alt: "重ねB-M1314-022", 並び順: "1" };
  let 件数 = 0, 一: バナーのDBの値 | null = null, 二: バナーのDBの値 | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { note(店舗の注記); await 枠へ入れる(p, 1, a); });
  await step(3, async () => { await 枠へ入れる(p, 2, b); });
  await step(4, async () => { for (const n of 識別番号.filter((x) => x >= 3)) await p.入力する("sort_no", n, String(n)); });
  await step(5, async () => { await 保存する(p); });
  await step(6, async () => {
    const 全 = await p.全枠を読む();
    expect(全.find((x) => x.識別番号 === 1)?.画像alt属性, "識別番号1の画像alt属性").toBe("重ねB-M1314-022");
    expect(全.find((x) => x.識別番号 === 2)?.画像alt属性, "識別番号2の画像alt属性").toBe("重ねA-M1314-022");
    expect(全.map((x) => x.並び順), "識別番号1〜15の並び順欄").toEqual(識別番号.map(String));
  });
  await step(7, async () => { await p.入力する("sort_no", 1, "2"); await p.入力する("sort_no", 2, "1"); });
  await step(8, async () => { await 保存する(p); });
  await step(9, async () => { 件数 = バナーの件数(); 一 = バナーの値(1); 二 = バナーの値(2); });
  await expected(async () => {
    expect.soft(件数, "イベントバナー設定の件数").toBe(15);
    expect.soft(保存された(一, a), "識別番号1の保存内容（「重ねA-M1314-022」の入力内容）").toEqual(期待の形(a));
    expect.soft(保存された(二, b), "識別番号2の保存内容（「重ねB-M1314-022」の入力内容）").toEqual(期待の形(b));
  });
});
