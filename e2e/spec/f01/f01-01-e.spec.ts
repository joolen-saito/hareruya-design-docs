/**
 * F01-01 本店ECTOP（見送っていたケース: 売れ筋アイテムランキング・デッキ採用枚数ランキング（スタンダード・モダンの読み替え）・タグのキャッシュ・
 * お気に入りの登録日時・本店TOPの静的コンテンツ）。正本: cases/F01-01_test_cases.tsv
 * 前提は seeds/f01-01-x.ts が作る。共有の設定（週間販売数の上位・フォーマットのランキング表示・固定タグの対象・本店TOPのレイアウト）を書き換え、
 * ケースの終わりに必ず元に戻す（lib/shared_restore.ts）。これらのケースは1本だけで流す（config/solo_cases.tsv）。
 * 手順の「DBでタグの対象商品を変更する」は、E2E が作った印つきの商品のタグの行だけを書き換える（db/f01_01_x.ts）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { 商品のタグID, 印つき商品にタグを付ける, 印つき商品のタグを外す } from "../../db/f01_01_x";
import { F0101TopPage } from "../../pages/front/f01_01_top";
import { FrontFavorite } from "../../pages/front/f03_08_favorite";
import { 会員の資格 } from "../../seeds/f01-01";
import { 作った } from "../../seeds/f01-01-case";
import { DECKのカード, DECKのコード, F0101の枠, アイテムを探すの枠の文, おすすめ特集AのURL, 体験会AのURL, 書いた週間販売数, 読み替えのフォーマット } from "../../seeds/f01-01-x";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 名 = (コード: string): string => rc(コード);
const PC = { width: 1280, height: 900 };
const SP = { width: 390, height: 844 };
const 待つ = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nn = (n: number): string => String(n).padStart(2, "0");
/** 本店TOPの欄が使う固定タグのID（pages/admin/f01_01_shared.ts の 欄が使うタグID と同じ。アプリの決め打ち） */
const タグID = { 最新入荷: "1", セール: "8" } as const;

/** 控えた「コード=商品ID …」の並びから、正本の商品コードの商品IDを引く */
function 並びから(控え: string, コード: string): string {
  const hit = 控え.split(/\s+/).map((x) => x.split("=")).find(([k]) => k === コード);
  if (!hit || !hit[1]) throw new Error(`控えた商品IDの並びに ${コード} が無い`);
  return hit[1];
}

async function 商品詳細へ移る(page: Page, target: ReturnType<Page["locator"]>): Promise<string> {
  await target.scrollIntoViewIfNeeded();
  await Promise.all([page.waitForURL(/\/products\/detail\//, { timeout: 120_000 }), target.click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  return new URL(page.url()).pathname;
}

// ===========================================================================
// 売れ筋アイテムランキング欄
// ===========================================================================

caseTest("IT-F01-01-061", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 商品: { 順位: string; 商品名: string }[] = [];
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => { await top.売れ筋欄().scrollIntoViewIfNeeded().catch(() => undefined); 商品 = await top.売れ筋の商品(); });
  const 書いた = 書いた週間販売数.get("S-F01-01-SALES");
  note(`週間販売数は、ほかの商品の最大に正本の値（SALES-01=31 … SALES-31=1）を足した値で書いた（${書いた ? [...書いた].map(([k, v]) => `${k}=${v}`).slice(0, 3).join("・") + " …" : "不明"}）。集計バッチは流していない。表示: ${商品.map((x) => `${x.順位}位 ${x.商品名}`).join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(商品.map((x) => x.商品名), "売れ筋アイテムランキング欄の商品（順位の順。週間販売数の多い順の SALES-01〜SALES-30）").toEqual(Array.from({ length: 30 }, (_, i) => 名(`SALES-${nn(i + 1)}`)));
    expect.soft(商品.map((x) => x.順位), "売れ筋アイテムランキング欄の順位（30位まで）").toEqual(Array.from({ length: 30 }, (_, i) => String(i + 1)));
    expect.soft(商品.some((x) => x.商品名 === 名("SALES-31")), "31位の SALES-31 が表示されない").toBe(false);
  });
});

caseTest("IT-F01-01-063", async ({ page, notes, step, expected }) => {
  const top = new F0101TopPage(page);
  const 商品ID = 並びから(notes.get("〔商品ID-F0101-共有-売れ筋〕"), "SALES-01");
  const 行き先: string[] = [];
  const カード = () => top.ランキングの商品のカード(top.売れ筋欄(), 名("SALES-01"));
  await top.本店TOPを開く("ja");
  await step(1, async () => { 行き先.push(await 商品詳細へ移る(page, top.カードのカード言語(カード()).first())); });
  await step(2, async () => { await top.本店TOPを開く("ja"); 行き先.push(await 商品詳細へ移る(page, top.カードの商品名(カード()))); });
  note("事前準備の「日本語版本店TOPを開く」はケースの初めに開いた。「日本語版本店TOPへ戻り」は日本語版本店TOPを開き直して行った");
  await expected(async () => {
    expect.soft(行き先[0] ?? "", "カード言語を押したあとの画面（商品 SALES-01 の商品詳細）").toMatch(new RegExp(`/products/detail/${商品ID}$`));
    expect.soft(行き先[1] ?? "", "商品名を押したあとの画面（商品 SALES-01 の商品詳細）").toMatch(new RegExp(`/products/detail/${商品ID}$`));
  });
});

caseTest("IT-F01-01-098", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 商品: { 順位: string; 商品名: string; SALE: boolean }[] = [];
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => { await top.売れ筋欄().scrollIntoViewIfNeeded().catch(() => undefined); 商品 = await top.売れ筋の商品(); });
  const 書いた = 書いた週間販売数.get("S-F01-01-SALELABEL-098");
  note(`「週間販売数が1以上の商品はこの2商品だけ」は、共有の開発環境のほかの商品を 0 にできないため、ほかの商品の最大に正本の値を足した値（${書いた ? [...書いた].map(([k, v]) => `${k}=${v}`).join("・") : "不明"}）で、2商品を1位・2位に置くことで読み替えた。表示: ${商品.slice(0, 3).map((x) => `${x.順位}位 ${x.商品名}${x.SALE ? "（SALE）" : ""}`).join(" / ") || "なし"}`);
  await expected(async () => {
    const a = 商品.find((x) => x.商品名 === 名("F0101-098-A"));
    const b = 商品.find((x) => x.商品名 === 名("F0101-098-B"));
    expect.soft(a?.順位 ?? "（表示されない）", "商品 F0101-098-A の順位").toBe("1");
    expect.soft(b?.順位 ?? "（表示されない）", "商品 F0101-098-B の順位").toBe("2");
    expect.soft(a?.SALE ?? null, "商品 F0101-098-A（セールフラグ1）にSALEラベルが表示される").toBe(true);
    expect.soft(b?.SALE ?? null, "商品 F0101-098-B（セールフラグ0）にSALEラベルが表示されない").toBe(false);
  });
});

caseTest("IT-F01-01-111", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 商品: { 順位: string; 商品名: string; 言語: string }[] = [];
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => { await top.売れ筋欄().scrollIntoViewIfNeeded().catch(() => undefined); 商品 = await top.売れ筋の商品(); });
  note(`「本店の売れ筋ランキングの対象を3商品だけ」は、ほかの商品の最大に正本の値（A=3・B=2・C=1）を足した値で、3商品を1〜3位に置くことで読み替えた。表示: ${商品.slice(0, 4).map((x) => `${x.順位}位 [${x.言語}] ${x.商品名}`).join(" / ") || "なし"}`);
  await expected(async () => {
    const 見つける = (s: string) => 商品.find((x) => x.商品名.endsWith(名(`F0101-111-${s}`)));
    const [a, b, c] = ["A", "B", "C"].map(見つける);
    expect.soft(a?.商品名 ?? "（表示されない）", "商品 F0101-111-A（Foilあり）の商品名が【Foil】で始まる").toMatch(/^【Foil】/);
    expect.soft(b?.商品名 ?? "（表示されない）", "商品 F0101-111-B（Foilなし）の商品名に【Foil】が付かない").toBe(名("F0101-111-B"));
    expect.soft(c?.商品名 ?? "（表示されない）", "商品 F0101-111-C（カード以外）の商品名に【Foil】が付かない").toBe(名("F0101-111-C"));
    expect.soft(a?.言語 ?? "（表示されない）", "商品 F0101-111-A のカード言語").toBe("JP");
    expect.soft(b?.言語 ?? "（表示されない）", "商品 F0101-111-B のカード言語").toBe("JP");
    expect.soft(c ? c.言語 : "（商品が表示されない）", "商品 F0101-111-C（カード以外）にカード言語が表示されない").toBe("");
  });
});

// ===========================================================================
// デッキ採用枚数ランキング欄（スタンダード・モダンは試験フォーマットで読み替え）
// ===========================================================================

const STD = rc(読み替えのフォーマット.スタンダード);
const MOD = rc(読み替えのフォーマット.モダン);
const 読み替えの注記 = () => note(`スタンダード・モダンは、実行の印つきの試験フォーマット「${STD}」・「${MOD}」で読み替えた（共有のスタンダード・モダンにはほかの方のデッキが入りうる）。ほかのフォーマットの「ランキング表示」はケースのあいだ外した`);

async function ランキングを読む(top: F0101TopPage, フォーマット: string): Promise<{ 順位: string; 商品名: string }[]> {
  await top.フォーマットを選ぶ(フォーマット);
  await top.表示中のランキング().scrollIntoViewIfNeeded();
  return top.表示中のランキングの商品();
}

caseTest("IT-F01-01-057", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 商品: { 順位: string; 商品名: string }[] = [];
  await step(1, async () => { await top.本店TOPを開く("ja"); await top.ランキング欄().scrollIntoViewIfNeeded(); });
  await step(2, async () => { 商品 = await ランキングを読む(top, STD); });
  読み替えの注記();
  await expected(async () => {
    expect.soft(商品.map((x) => x.順位), "デッキ採用枚数ランキングの順位（30位まで）").toEqual(Array.from({ length: 30 }, (_, i) => String(i + 1)));
    expect.soft(商品.map((x) => x.商品名), "デッキ採用枚数ランキングの商品（DECK-01〜DECK-30）").toEqual(Array.from({ length: 30 }, (_, i) => 名(DECKのコード(i + 1))));
    expect.soft(商品.some((x) => x.商品名 === 名(DECKのコード(31))), "31位の DECK-31 が表示されない").toBe(false);
  });
});

caseTest("IT-F01-01-059", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let s: { 順位: string; 商品名: string }[] = [];
  let m: { 順位: string; 商品名: string }[] = [];
  await step(1, async () => { await top.本店TOPを開く("ja"); await top.ランキング欄().scrollIntoViewIfNeeded(); });
  await step(2, async () => { s = await ランキングを読む(top, STD); });
  await step(3, async () => { m = await ランキングを読む(top, MOD); });
  読み替えの注記();
  note("スタンダード（の読み替え）は DECK-01〜31 を採用枚数31〜1、モダン（の読み替え）は DECK-31〜01 を採用枚数31〜1 にした");
  await expected(async () => {
    expect.soft(s.map((x) => `${x.順位}位 ${x.商品名}`), "スタンダードを選んだときの順位と商品").toEqual(Array.from({ length: 30 }, (_, i) => `${i + 1}位 ${名(DECKのコード(i + 1))}`));
    expect.soft(m.map((x) => `${x.順位}位 ${x.商品名}`), "モダンを選んだときの順位と商品").toEqual(Array.from({ length: 30 }, (_, i) => `${i + 1}位 ${名(DECKのコード(31 - i))}`));
  });
});

caseTest("IT-F01-01-060", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  const 商品ID = DECKのカード.get(DECKのコード(1))?.商品ID ?? "";
  const 行き先: string[] = [];
  const カード = () => top.ランキングの商品のカード(top.表示中のランキング(), 名(DECKのコード(1)));
  await top.本店TOPを開く("ja");
  await step(1, async () => { 行き先.push(await 商品詳細へ移る(page, top.カードのカード言語(カード()).first())); });
  await step(2, async () => { await top.本店TOPを開く("ja"); 行き先.push(await 商品詳細へ移る(page, top.カードの商品名(カード()))); });
  読み替えの注記();
  note(`フォーマットは選ばず、開いたときに表示中のもの（先頭の「${STD}」）の欄で押した。「日本語版本店TOPへ戻り」は開き直して行った。DECK-01 の商品ID ${商品ID}`);
  await expected(async () => {
    expect.soft(行き先[0] ?? "", "カード言語を押したあとの画面（商品 DECK-01 の商品詳細）").toMatch(new RegExp(`/products/detail/${商品ID}$`));
    expect.soft(行き先[1] ?? "", "商品名を押したあとの画面（商品 DECK-01 の商品詳細）").toMatch(new RegExp(`/products/detail/${商品ID}$`));
  });
});

caseTest("IT-F01-01-095", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 見た目 = null as Awaited<ReturnType<F0101TopPage["選択中のタブの太さと下線"]>>;
  await step(1, async () => { await top.本店TOPを開く("ja"); await top.ランキング欄().scrollIntoViewIfNeeded(); });
  await step(2, async () => { 見た目 = await top.選択中のタブの太さと下線(); });
  読み替えの注記();
  note(`選ばれているタブ: ${見た目 ? `「${見た目.名前}」文字の太さ ${見た目.太さ}・下の線の高さ ${見た目.下線の高さ}・色 ${見た目.下線の色}` : "なし"}`);
  await expected(async () => {
    expect.soft(見た目?.名前 ?? "（選ばれたタブが無い）", "操作の前から選択中のフォーマット").toBe(STD);
    expect.soft(Number(見た目?.太さ ?? 0), "選択中のフォーマットの文字の太さ（太字＝700）").toBeGreaterThanOrEqual(700);
    expect.soft(parseFloat(見た目?.下線の高さ ?? "0"), "選択中のフォーマットの下に引かれた線の高さ（アンダーライン）").toBeGreaterThan(0);
  });
});

caseTest("IT-F01-01-099", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 商品: { 順位: string; 商品名: string }[] = [];
  await step(1, async () => { await top.本店TOPを開く("ja"); await top.ランキング欄().scrollIntoViewIfNeeded(); });
  await step(2, async () => { await top.表示中のランキング().scrollIntoViewIfNeeded(); 商品 = await top.表示中のランキングの商品(); });
  読み替えの注記();
  await expected(async () => {
    expect.soft(商品[0] ? `${商品[0].順位}位 ${商品[0].商品名}` : "（表示されない）", "フォーマットを選ばずに表示されたデッキ採用枚数ランキングの1位").toBe(`1位 ${名(DECKのコード(1))}`);
  });
});

// ===========================================================================
// 固定タグの欄のキャッシュ（30秒）
// ===========================================================================

async function 欄を読む(top: F0101TopPage, 見出し: string): Promise<string[]> {
  const l = top.欄(見出し);
  if ((await l.count()) === 0) return [];
  await l.scrollIntoViewIfNeeded();
  return top.欄の商品名の並び(l);
}

/** 手順「DBでタグの対象を変更する」: 前の商品からタグを外し、後の商品にタグを付ける（E2E の印つきの商品の行だけ） */
function タグを付け替える(what: string, 外す: { id: string; コード: string } | null, 付ける: { id: string; コード: string }, タグ: string): void {
  if (外す) 印つき商品のタグを外す(what, 外す.id, rc(外す.コード), タグ);
  印つき商品にタグを付ける(what, 付ける.id, rc(付ける.コード), タグ);
}

caseTest("IT-F01-01-071", async ({ page, notes, step, expected }) => {
  const top = new F0101TopPage(page);
  const A = { id: notes.get("〔商品ID-F0101-071A〕"), コード: "CACHE-A-071" };
  const B = { id: notes.get("〔商品ID-F0101-071B〕"), コード: "CACHE-B-071" };
  let pc: string[] = []; let sp: string[] = []; let t0 = 0; let 経過 = 0;
  await step(1, async () => { await page.setViewportSize(PC); t0 = Date.now(); await top.本店TOPを開く("ja"); pc = await 欄を読む(top, "最新入荷アイテム"); });
  await step(2, async () => { タグを付け替える("IT-F01-01-071 手順2", A, B, タグID.最新入荷); });
  await step(3, async () => {
    await page.setViewportSize(SP);
    経過 = (Date.now() - t0) / 1000;
    if (経過 > 30) throw new Error(`手順1の表示から ${経過.toFixed(1)} 秒たっていて、30秒以内に開けない`);
    await top.本店TOPを開く("ja");
    sp = await 欄を読む(top, "最新入荷アイテム");
  });
  note(`PC版で記録した最新入荷アイテム欄: ${pc.join(" / ") || "なし"}。SP版を開いたのは手順1の表示から ${経過.toFixed(1)} 秒後。DB の変更後のタグ: CACHE-A ${商品のタグID(A.id).join(",") || "なし"}・CACHE-B ${商品のタグID(B.id).join(",") || "なし"}`);
  await expected(async () => {
    expect.soft(pc.includes(名(A.コード)), "PC版の最新入荷アイテム欄に CACHE-A-071 が記録されている（キャッシュされた商品）").toBe(true);
    expect.soft(sp.includes(名(A.コード)), "SP版の最新入荷アイテム欄にキャッシュ済みの CACHE-A-071 が表示される").toBe(true);
  });
});

caseTest("IT-F01-01-072", async ({ page, notes, step, expected }) => {
  const top = new F0101TopPage(page);
  const A = { id: notes.get("〔商品ID-F0101-072A〕"), コード: "CACHE-A-072" };
  const B = { id: "", コード: "CACHE-B-072" };
  let sale: string[] = []; let t0 = 0; let 経過 = 0;
  await step(1, async () => { await page.setViewportSize(PC); t0 = Date.now(); await top.本店TOPを開く("ja"); });
  await step(2, async () => {
    B.id = 作った.get(B.コード)?.商品ID ?? "";
    if (!B.id) throw new Error("CACHE-B-072 の商品IDが分からない");
    タグを付け替える("IT-F01-01-072 手順2", A, B, タグID.最新入荷);
  });
  await step(3, async () => {
    await page.setViewportSize(SP);
    経過 = (Date.now() - t0) / 1000;
    if (経過 > 30) throw new Error(`手順1の表示から ${経過.toFixed(1)} 秒たっていて、30秒以内に開けない`);
    await top.本店TOPを開く("ja");
  });
  await step(4, async () => { sale = await 欄を読む(top, "SALE開催中"); });
  note(`SP版を開いたのは手順1の表示から ${経過.toFixed(1)} 秒後。SALE開催中欄: ${sale.join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(sale.includes(名("CACHE-SALE-072")), "SALE開催中欄にセールタグの商品 CACHE-SALE-072 が表示される").toBe(true);
    expect.soft(sale.filter((x) => x === 名(A.コード) || x === 名(B.コード)), "SALE開催中欄に「最新入荷アイテム」タグの商品（CACHE-A-072・CACHE-B-072）が表示されない").toEqual([]);
  });
});

caseTest("IT-F01-01-073", async ({ page, notes, step, expected }) => {
  const top = new F0101TopPage(page);
  const A = { id: notes.get("〔商品ID-F0101-073A〕"), コード: "CACHE-A-073" };
  const B = { id: notes.get("〔商品ID-F0101-073B〕"), コード: "CACHE-B-073" };
  let 後: string[] = [];
  await step(1, async () => { await page.setViewportSize(PC); await top.本店TOPを開く("ja"); });
  await step(2, async () => { タグを付け替える("IT-F01-01-073 手順2", A, B, タグID.最新入荷); });
  await step(3, async () => { await 待つ(31_000); await top.本店TOPを開く("ja"); 後 = await 欄を読む(top, "最新入荷アイテム"); });
  note(`タグの付け替えから31秒待って開き直した。最新入荷アイテム欄: ${後.join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(後.includes(名(B.コード)), "最新入荷アイテム欄に変更後の商品 CACHE-B-073 が表示される").toBe(true);
  });
});

caseTest("IT-F01-01-129", async ({ page, notes, step, expected }) => {
  const top = new F0101TopPage(page);
  const A = { id: notes.get("〔商品ID-F0101-129A〕"), コード: "F0101-CB129-A" };
  const S = { id: notes.get("〔商品ID-F0101-129C〕"), コード: "F0101-CB129-S" };
  const B = { id: "", コード: "F0101-CB129-B" };
  let 新着: string[] = []; let sale: string[] = []; let t0 = 0;
  await step(1, async () => { await page.setViewportSize(PC); t0 = Date.now(); await top.本店TOPを開く("ja"); });
  await step(2, async () => {
    B.id = 作った.get(B.コード)?.商品ID ?? "";
    if (!B.id) throw new Error("F0101-CB129-B の商品IDが分からない");
    タグを付け替える("IT-F01-01-129 手順2 最新入荷", A, B, タグID.最新入荷);
    タグを付け替える("IT-F01-01-129 手順2 セール", null, S, タグID.セール);
  });
  await step(3, async () => { const rest = t0 + 31_000 - Date.now(); if (rest > 0) await 待つ(rest); });
  await step(4, async () => { await page.setViewportSize(SP); await top.本店TOPを開く("ja"); });
  await step(5, async () => { 新着 = await 欄を読む(top, "最新入荷アイテム"); sale = await 欄を読む(top, "SALE開催中"); });
  note(`「セール」タグは SALE開催中欄が使うタグ（ID ${タグID.セール}）で読み替えた。最新入荷アイテム欄: ${新着.join(" / ") || "なし"}。SALE開催中欄: ${sale.join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(新着.includes(名(B.コード)), "SP版の最新入荷アイテム欄に取得し直した商品 F0101-CB129-B が表示される").toBe(true);
    expect.soft(sale.includes(名(S.コード)), "SALE開催中欄にセールタグの商品 F0101-CB129-S が表示される").toBe(true);
  });
});

// ===========================================================================
// あなたのお気に入り（登録日の降順・最大30件）
// ===========================================================================

caseTest("IT-F01-01-030", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let names: string[] = [];
  await step(1, async () => { const { メール, パスワード } = 会員の資格("030"); await new FrontFavorite(page).login(メール, パスワード); });
  await step(2, async () => { await top.本店TOPを開く("ja"); });
  await step(3, async () => { names = await 欄を読む(top, "あなたのお気に入り"); });
  await expected(async () => {
    expect.soft(names, "あなたのお気に入り欄の商品（並びの順。登録日時の新しい FAV-31-030 から FAV-02-030 の30件）").toEqual(Array.from({ length: 30 }, (_, i) => 名(`FAV-${nn(31 - i)}-030`)));
    expect.soft(names.includes(名("FAV-01-030")), "いちばん古い FAV-01-030（31件目）が表示されない").toBe(false);
  });
});

// ===========================================================================
// 本店TOPの静的コンテンツ（ブロック）
// ===========================================================================

caseTest("IT-F01-01-042", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 並び: { 一段: number; 二段: number; 一段が先: boolean } = { 一段: 0, 二段: 0, 一段が先: false };
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => {
    const r1 = page.locator(`#${F0101の枠("row1")}`); const r2 = page.locator(`#${F0101の枠("row2")}`);
    const 一段 = await r1.count(); const 二段 = await r2.count();
    let 先 = false;
    if (一段 === 1 && 二段 === 1) {
      await r1.scrollIntoViewIfNeeded();
      先 = await r1.evaluate((a, id) => { const b = document.getElementById(id); return !!b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0; }, F0101の枠("row2"));
    }
    並び = { 一段, 二段, 一段が先: 先 };
  });
  await expected(async () => {
    expect.soft(並び.一段, "1段表示ブロックが表示されている数").toBe(1);
    expect.soft(並び.二段, "2段表示ブロックが表示されている数").toBe(1);
    expect.soft(並び.一段が先, "レイアウト管理で設定した順（1段表示ブロック → 2段表示ブロック）で表示される").toBe(true);
  });
});

caseTest("IT-F01-01-043", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  let 枠: string[] = []; let 上に = false; let 位置 = "";
  await step(1, async () => { await top.本店TOPを開く("ja"); });
  await step(2, async () => {
    const block = page.locator(`#${F0101の枠("search")}`);
    await block.scrollIntoViewIfNeeded();
    枠 = (await block.locator("li.p-hareruya-feature-card").allInnerTexts()).map((t) => t.trim());
    const latest = page.locator(".p-hareruya-top__category-list .p-hareruya-category-group").first();
    const a = await block.boundingBox(); const b = await latest.boundingBox();
    上に = !!a && !!b && a.y + a.height <= b.y;
    位置 = `アイテムを探す欄の下端 ${a ? Math.round(a.y + a.height) : "なし"}・最新セットのカテゴリの上端 ${b ? Math.round(b.y) : "なし"}`;
  });
  note(`本店用のアイテムを探す3枠は、E2E が作ったブロック（実行の印つき）を本店TOPのレイアウトの「アイテムを探す」の位置に置いたもの。${位置}`);
  await expected(async () => {
    expect.soft(枠, "アイテムを探す欄の本店用の静的コンテンツ（3つ）").toEqual([1, 2, 3].map(アイテムを探すの枠の文));
    expect.soft(上に, "アイテムを探す欄が最新セットのカテゴリの上部に表示される").toBe(true);
  });
});

function バナーを押す(枠: string, alt: string, url: string) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const top = new F0101TopPage(page);
    let 行き先 = "";
    await step(1, async () => { await top.本店TOPを開く("ja"); });
    await step(2, async () => {
      const img = page.locator(`#${F0101の枠(枠)} img[alt="${alt}"]`).first();
      await img.scrollIntoViewIfNeeded();
      await Promise.all([page.waitForURL((u) => u.pathname !== "/ja/" && u.pathname !== "/ja", { timeout: 120_000 }), img.click({ noWaitAfter: true })]);
      await page.waitForLoadState("load");
      行き先 = new URL(page.url()).pathname;
    });
    note(`バナー「${alt}」は、E2E が作ったブロック（リンク先 ${url}）を本店TOPのレイアウトに置いたもの`);
    await expected(async () => {
      expect.soft(行き先, `バナー「${alt}」を押したあとに表示されたURL（ブロックのHTMLで設定したもの）`).toBe(url);
    });
  };
}
caseTest("IT-F01-01-049", バナーを押す("recommend", "おすすめ特集A", おすすめ特集AのURL));
caseTest("IT-F01-01-064", バナーを押す("event", "体験会A", 体験会AのURL));
