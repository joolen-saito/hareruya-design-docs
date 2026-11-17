/**
 * F07-03 大会詳細（フロント）のうち、見送っていたケース（2026-11-16 に足した）。正本: cases/F07-03_test_cases.tsv
 * 前提は seeds/f07-03.ts（後半）。受付期間・作成更新日時は、画面で作った大会の行だけを DB で書いてある。
 */
import { test } from "@playwright/test";
import { caseTest, CaseBody, expect } from "../../lib/case";
import { 大会詳細の記録 } from "../../db/f07_03_x";
import { EventDetailPage } from "../../pages/front/f07_03_event_detail";
import { 開催店舗, 開催店舗を読む } from "../../pages/admin/f07_03_setup";
import { F0703_011の画像alt, F0703_011の見出し, F0703_011の段落, 大会名一覧 } from "../../seeds/f07-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 詳細ID = (notes: { get(l: string): string }, n: string) => notes.get(`〔イベント詳細ID-F0703-${n}〕`);
const 大会名 = (n: string) => { const v = 大会名一覧.get(n); if (!v) throw new Error(`大会 ${n} が作られていない`); return v; };
/** 「2026/10/10 09:00」「2026年10月10日 09時00分」を「2026-10-10 09:00」にそろえる */
const 日時 = (s: string): string => {
  const m = /(\d{4})\s*[/\-年]\s*(\d{1,2})\s*[/\-月]\s*(\d{1,2})日?\s*(\d{1,2})\s*[:時]\s*(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")} ${m[4].padStart(2, "0")}:${m[5]}` : s;
};

async function 開く(d: EventDetailPage, id: string): Promise<void> {
  const res = await d.開く(id);
  expect(res?.status(), `大会詳細画面（イベント詳細ID ${id}）の応答`).toBe(200);
  await expect(d.イベント名, "大会名の見出し").toBeVisible();
}

caseTest("IT-F07-03-003", async ({ page, browser, notes, step, expected }) => {
  await 開催店舗を読む(browser); // 店舗ID 1 の店名は環境で違う（管理画面の店舗の選択肢から読む）
  const d = new EventDetailPage(page);
  let パンくず: string[] = []; let 情報: Record<string, string> = {}; let 札: string[] = []; let 名 = "";
  await step(1, async () => { await 開く(d, 詳細ID(notes, "003")); });
  await step(2, async () => { パンくず = await d.パンくずの文字(); 情報 = await d.基本情報(); 札 = await d.参加対象者層の札(); 名 = (await d.イベント名.innerText()).trim(); });
  note(`パンくず: ${パンくず.join(" > ")}。基本情報: ${Object.entries(情報).map(([k, v]) => `${k}=${v}`).join(" / ")}。参加対象者層: ${札.join("・") || "なし"}`);
  note(`開催店舗は店舗ID 1 の画面の店名「${開催店舗}」（正本の「トーナメントセンター東京」は環境で店名が違う）で比べた。日時は画面の書式（年/月/日 時:分）を年月日・時分の値にそろえて比べ、参加費は数字の部分で比べた。受付期間の見出しは画面では「受付時間」。イベント名は実行の印つき`);
  await expected(async () => {
    expect.soft(パンくず.includes(開催店舗), `パンくずに開催店舗「${開催店舗}」が表示される`).toBe(true);
    expect.soft(パンくず.includes("スタンダード"), "パンくずに「スタンダード」が表示される").toBe(true);
    expect.soft(パンくず.map(日時).includes("2026-10-10 09:00"), "パンくずに開催日時 2026年10月10日 09時00分 が表示される").toBe(true);
    expect.soft(名, "イベント名").toBe(大会名("003").日);
    expect.soft(札, "参加対象者層").toEqual(["初心者向け"]);
    expect.soft(情報["開催店舗"] ?? "（表示されない）", "開催店舗").toBe(開催店舗);
    expect.soft(日時(情報["開催日時"] ?? ""), "開催日時").toBe("2026-10-10 09:00");
    expect.soft((情報["受付時間"] ?? "").split(/[～~]/).map((x) => 日時(x.trim())), "受付期間（開始・終了）").toEqual(["2026-10-01 00:00", "2026-10-09 23:59"]);
    expect.soft(情報["フォーマット"] ?? "（表示されない）", "フォーマット").toBe("スタンダード");
    expect.soft(情報["定員"] ?? "（表示されない）", "定員").toBe("12人");
    expect.soft((情報["参加費"] ?? "").replace(/[^\d]/g, ""), "参加費（1,000円）").toBe("1000");
  });
});

caseTest("IT-F07-03-010", async ({ page, notes, step, expected }) => {
  const d = new EventDetailPage(page);
  let 文 = ""; let 画像 = 0;
  await step(1, async () => { await 開く(d, 詳細ID(notes, "010")); });
  await step(2, async () => {
    await d.賞品の欄.first().scrollIntoViewIfNeeded().catch(() => undefined);
    文 = (await d.賞品の欄.allInnerTexts()).join(" ").replace(/\s+/g, " ").trim();
    画像 = await d.賞品の欄.locator('img[alt="賞品画像"]').count();
  });
  note(`賞品情報の文: ${文 || "なし"}。試験画像は実行の印つきの名前でファイル管理に上げたもの`);
  await expected(async () => {
    expect.soft(文.includes("優勝賞品"), "賞品情報に段落「優勝賞品」が表示される").toBe(true);
    expect.soft(画像, "賞品情報に代替文「賞品画像」の画像が表示される（数）").toBe(1);
    if (画像) await expect.soft(d.賞品の欄.locator('img[alt="賞品画像"]').first(), "代替文「賞品画像」の画像が見える").toBeVisible();
  });
});

caseTest("IT-F07-03-011", async ({ page, notes, step, expected }) => {
  const d = new EventDetailPage(page);
  const 読んだ: { 見出し: string; 文: string; 画像: number }[] = [];
  await step(1, async () => { await 開く(d, 詳細ID(notes, "011")); });
  await step(2, async () => {
    for (const i of [1, 2, 3] as const) {
      const h = d.フリー入力エリアの見出し(i);
      await h.scrollIntoViewIfNeeded().catch(() => undefined);
      const p = d.フリー入力エリアの内容(i);
      読んだ.push({ 見出し: ((await h.innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim(), 文: ((await p.innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim(), 画像: await p.locator(`img[alt="${F0703_011の画像alt(i)}"]:visible`).count() });
    }
  });
  note(`フリーエリア: ${読んだ.map((r, i) => `${i + 1}「${r.見出し}」${r.文}（画像 ${r.画像}）`).join(" / ")}`);
  await expected(async () => {
    for (const i of [1, 2, 3]) {
      const r = 読んだ[i - 1];
      expect.soft(r?.見出し ?? "", `フリーエリア${i}のタイトル`).toContain(F0703_011の見出し[i - 1]);
      expect.soft(r?.文 ?? "", `フリーエリア${i}の段落`).toContain(F0703_011の段落(i));
      expect.soft(r?.画像 ?? 0, `フリーエリア${i}の画像（見えている数）`).toBe(1);
    }
  });
});

function 受付期間なし(n: string): CaseBody {
  return async ({ page, notes, step, expected }) => {
    const d = new EventDetailPage(page);
    let 情報: Record<string, string> = {};
    await step(1, async () => { await 開く(d, 詳細ID(notes, n)); });
    await step(2, async () => { 情報 = await d.基本情報(); });
    note(`基本情報: ${Object.entries(情報).map(([k, v]) => `${k}=${v}`).join(" / ")}（受付期間の見出しは画面では「受付時間」）`);
    await expected(async () => {
      expect.soft("開催日時" in 情報, "基本情報が表示されている（開催日時の行がある）").toBe(true);
      expect.soft(情報["受付時間"] ?? "（表示されない）", "受付期間の表示").toBe("（表示されない）");
    });
  };
}
caseTest("IT-F07-03-017", 受付期間なし("017"));
caseTest("IT-F07-03-046", 受付期間なし("046"));

caseTest("IT-F07-03-037", async ({ page, notes, step, expected }) => {
  const d = new EventDetailPage(page);
  const id = 詳細ID(notes, "037");
  let 前: Record<string, string> = {}; let 後: Record<string, string> = {};
  await step(1, async () => { 前 = 大会詳細の記録(id); });
  await step(2, async () => { await 開く(d, id); });
  await step(3, async () => { 後 = 大会詳細の記録(id); });
  note(`表示の前: ${Object.entries(前).map(([k, v]) => `${k}=${v || "なし"}`).join(" / ")}`);
  await expected(async () => {
    expect.soft(前["大会の件数"], "DB: 対象の大会が1件ある（記録できている）").toBe("1");
    expect.soft(後, "DB: 表示の後の大会・日程・申込・デッキの件数・状態・更新日時（表示の前と同じ）").toEqual(前);
  });
});
