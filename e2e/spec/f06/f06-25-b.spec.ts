/**
 * F06-25 店頭モニターのうち、数字札（ピック完了の受注の番号）を使う見送りケース（2026-11-16 に足した）。正本: cases/F06-25_test_cases.tsv
 * 前提は seeds/f06-25.ts（末尾）。既存の 008〜013・017 と同じく、本店の役＝E2E の店舗 221・大阪の役＝E2E の店舗 5006 の店頭モニターで確かめる（正本の外の補い）。
 */
import { test as 準備の時間 } from "@playwright/test";
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { WaitingPage } from "../../pages/front/f06_25_waiting";
import { モニターのパス, 支店, 本店 } from "../../seeds/f06-25";

const 補い = () => test.info().annotations.push({
  type: "正本の外の補い",
  description: "正本のアドレス（本番の /ja/waiting_number_1・/ja/osaka/waiting_number）と店舗ID 1・5（共有の店舗）は、E2E の店舗の店頭モニター（本店の役＝店舗 221・大阪の役＝店舗 5006）で読み替えた。"
    + "数字札はピック完了などの状態にした E2E の受注を親に DB で足したもの（同じ状態の番号は同じ受注に付けた）",
});
const 前 = (list: string[], a: string, b: string): boolean => list.includes(a) && list.includes(b) && list.indexOf(a) < list.indexOf(b);

caseTest("IT-F06-25-001", async ({ page, step, expected }) => {
  補い();
  const w = new WaitingPage(page);
  let list: string[] = [];
  await step(1, async () => { await w.開いて初回取得を待つ(モニターのパス(本店)); });
  await step(2, async () => { list = await w.表示中の番号札(); });
  test.info().annotations.push({ type: "手順の注記", description: `表示された番号札: ${list.join(" / ") || "なし"}` });
  await expected(async () => {
    expect.soft(前(list, "101", "TCA"), "本店の番号札 101・TCA が、数字・アルファベットの順に表示される").toBe(true);
    expect.soft(list.filter((x) => x === "201" || x === "OSA"), "大阪の番号札 201・OSA が表示されない").toEqual([]);
  });
});

caseTest("IT-F06-25-002", async ({ page, step, expected }) => {
  補い();
  const w = new WaitingPage(page);
  let list: string[] = [];
  await step(1, async () => { await w.開いて初回取得を待つ(モニターのパス(支店)); });
  await step(2, async () => { list = await w.表示中の番号札(); });
  test.info().annotations.push({ type: "手順の注記", description: `表示された番号札: ${list.join(" / ") || "なし"}` });
  await expected(async () => {
    expect.soft(前(list, "201", "OSA"), "大阪の番号札 201・OSA が、数字・アルファベットの順に表示される").toBe(true);
    expect.soft(list.filter((x) => x === "101" || x === "TCA"), "本店の番号札 101・TCA が表示されない").toEqual([]);
  });
});

caseTest("IT-F06-25-007", async ({ page, step, expected }) => {
  補い();
  const w = new WaitingPage(page);
  let 回数 = -1; let list: string[] = [];
  await step(1, async () => { await w.音声を数える(); list = (await w.開いて初回取得を待つ(モニターのパス(本店))).map(String); });
  await step(2, async () => { 回数 = await w.音声の再生回数(); });
  test.info().annotations.push({ type: "手順の注記", description: `音は聞けないので、画面が音声を鳴らす呼び出しの回数を数えた。初回取得の番号札: ${list.join(" / ") || "なし"}` });
  await expected(async () => {
    expect.soft(list.length > 0, "今回の取得結果が空でない（前提）").toBe(true);
    expect.soft(回数, "画面を開いた直後の番号札取得で鳴った音の回数（SE音が鳴る）").toBe(1);
  });
});

function 本店のモニター(n: string, 確かめ: (list: string[]) => { 値: unknown; 項目: string; 期待: unknown }[]) {
  return async ({ page, step, expected }: Parameters<Parameters<typeof caseTest>[1]>[0]): Promise<void> => {
    補い();
    const w = new WaitingPage(page);
    let list: string[] = [];
    await step(1, async () => { await w.開いて初回取得を待つ(モニターのパス(本店)); });
    await step(2, async () => { list = await w.表示中の番号札(); });
    test.info().annotations.push({ type: "手順の注記", description: `表示された番号札（${n}）: ${list.join(" / ") || "なし"}` });
    await expected(async () => { for (const c of 確かめ(list)) expect.soft(c.値, c.項目).toEqual(c.期待); });
  };
}
const 一から = (n: number): string[] => Array.from({ length: n }, (_, i) => String(i + 1));
caseTest("IT-F06-25-014", 本店のモニター("014", (list) => [
  { 値: list.filter((x) => /^\d+$/.test(x)), 項目: "表示された数字の番号札（ピック完了の番号1〜25の25件）", 期待: 一から(25) },
]));
// 表示上限を超えると、連続する数字は「開始〜終了」の1枠にまとめて出る（設計書 0306 店頭注文呼び出し番号表示 業務ロジック）。
// 015・016 はまとめた枠を番号に展開してから比べる（2026-11-30 の実施は「1〜 25」の枠を1件として読み、2・3 が無いと誤って判定していた。2026-12-02）
const 枠を展開 = (list: string[]): string[] => list.flatMap((x) => {
  const m = /^(\d+)\s*[〜~～]\s*(\d+)$/.exec(x);
  if (!m) return [x];
  const [a, b] = [Number(m[1]), Number(m[2])];
  return b >= a ? Array.from({ length: b - a + 1 }, (_, i) => String(a + i)) : [x];
});
caseTest("IT-F06-25-015", 本店のモニター("015", (raw) => { const list = 枠を展開(raw); return [
  { 値: ["2", "3"].filter((x) => list.includes(x)), 項目: "出荷完了の番号 2・3 が数字の番号札として表示される（「開始〜終了」の枠は展開して比べた）", 期待: ["2", "3"] },
  { 値: list.slice(0, Math.max(0, list.indexOf("3"))).filter((x) => /^[A-Z]$/.test(x)), 項目: "番号 2・3 より前にアルファベット（A・B・C）が表示されない（数字が先）", 期待: [] },
]; }));
caseTest("IT-F06-25-016", 本店のモニター("016", (raw) => { const list = 枠を展開(raw); return [
  { 値: list.filter((x) => x === "2" || x === "3"), 項目: "区間内の番号 2（出荷完了）・3（対応中）が表示されない（「開始〜終了」の枠は展開して比べた）", 期待: [] },
  { 値: list.includes("1") && list.includes("4"), 項目: "ピック完了の番号 1・4 は表示される（確かめの前提）", 期待: true },
]; }));
caseTest("IT-F06-25-019", 本店のモニター("019", (list) => [
  { 値: list, 項目: "表示された番号札（番号 1・4・5・A の4件）", 期待: ["1", "4", "5", "A"] },
]));

// 受注と店舗のシードが10分の制限を超えていた（2026-11-30 の 001・002・015・016・019）。
// これらのケースだけ、制限を30分にする（beforeEach はケースの事前準備より先に動く。spec/m07/m07-11.spec.ts と同じやり方。2026-12-01）
const 準備が長いケース = ["IT-F06-25-001", "IT-F06-25-002", "IT-F06-25-015", "IT-F06-25-016", "IT-F06-25-019"];
準備の時間.beforeEach(async ({}, testInfo) => {
  if (準備が長いケース.some((id) => testInfo.title.startsWith(`${id} `))) testInfo.setTimeout(Math.max(testInfo.timeout, 1_800_000));
});
