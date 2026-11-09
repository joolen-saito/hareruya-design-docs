/**
 * M16-02 画像設定（トップバナー管理）。正本: cases/M16-02_test_cases.tsv
 *
 * テストのあるケース: 001・008・009・010・011・012・015・016・022（店舗と、トップバナー用フォルダを0件にするシードだけで準備できるもの）。
 * 書かないケース（保管先へ名前を決めたファイルを直接置く準備が要る。画面のアップロードは名前を採番し直す）:
 * 002〜007・017〜020・025〜036。振り分けは e2e/review/M16-02_progress_2026-11-09.md。
 */
import { Page, test } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { TopBannerPage, URLのパス, ファイル名, 全て, 画像のURLを開く, 画像の種別, 画像の種別を見る } from "../../pages/admin/m16_02_top_banner";
import { M1602_ADMIN, トーナメントセンター東京, 入力ファイル, 結合試験店舗 } from "../../seeds/m16-02";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 追加分 = (前: string[], 後: string[]) => 後.filter((u) => !前.includes(u));

async function 開く(page: Page): Promise<TopBannerPage> {
  await loginAdmin(page, M1602_ADMIN);
  return new TopBannerPage(page);
}

/** アップロードを押した結果を注記に残す（成功・エラーの表示と、移った先） */
function 結果の注記(何を: string, r: { 送った: boolean; 応答: number | null; 成功: string[]; エラー: string[]; 行き先: string }): void {
  note(`${何を}: 要求を送った=${r.送った ? "はい" : "いいえ"}／応答=${r.応答 ?? "なし"}／成功の表示=${r.成功.join(" / ") || "なし"}／エラーの表示=${r.エラー.join(" / ") || "なし"}／移った先=${r.行き先}`);
}

/** 画像のURLの中身を読み、画像の種別を返す（画面の外の取得。新しいタブを開かない確かめ用） */
async function 中身の種別(page: Page, url: string): Promise<画像の種別 | "読めない"> {
  const res = await page.context().request.get(url).catch(() => null);
  if (!res || !res.ok()) return "読めない";
  return 画像の種別を見る(await res.body());
}

// ---- 001 初期値 ----

caseTest("IT-M16-02-001", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 店舗 = "";
  let 絞り込み = "";
  await step(1, async () => { await p.開く(); });
  await step(2, async () => {
    店舗 = await p.アップロード欄の店舗の値();
    絞り込み = await p.絞り込みの値();
  });
  await expected(async () => {
    expect.soft(店舗, "アップロード欄の「店舗」の初期選択").toBe(トーナメントセンター東京);
    expect.soft(絞り込み, "一覧欄の「アップロードした店舗」の初期選択").toBe(全て);
  });
});

// ---- 008 画像0件 ----

caseTest("IT-M16-02-008", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 行数 = -1;
  let 画像設定画面 = false;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => {
    行数 = await p.画像の行.count();
    画像設定画面 = await p.画像設定画面か();
  });
  await expected(async () => {
    expect.soft(行数, "トップバナー画像一覧のデータ行の数").toBe(0);
    expect.soft(画像設定画面, "画像設定画面に留まっている").toBe(true);
  });
});

// ---- 009・022 アップロードした画像のURL ----

function アップロードして開く(店名: string, 略称: string) {
  return async ({ page, step, expected }: CaseCtx) => {
    const p = await 開く(page);
    let 前: string[] = [];
    let 追加: string[] = [];
    let 開いた: { 応答: number | null; 種類: string; 種別: 画像の種別 } | null = null;
    await step(1, async () => { await p.開く(); 前 = await p.画像のURL(); });
    await step(2, async () => { await p.アップロード欄の店舗を選ぶ(店名); });
    await step(3, async () => { await p.ファイルを選ぶ(入力ファイル("m1602-valid.png")); });
    await step(4, async () => { 結果の注記("アップロード", await p.アップロードを押す()); });
    await step(5, async () => {
      追加 = 追加分(前, await p.画像のURL());
      note(`アップロードの前の一覧（全て）にあった画像: ${前.length}件。アップロードのあとの一覧（「アップロードした店舗」は${await p.絞り込みの値()}）に増えた画像: ${追加.join("、") || "なし"}`);
      if (追加.length === 0) throw new Error("アップロードのあとの画像一覧に、追加された画像が無い");
      const r = await 画像のURLを開く(page, 追加[0]);
      開いた = r;
      await test.info().attach("新しいタブで開いた画像", { body: await r.開いたタブ.screenshot(), contentType: "image/png" }).catch(() => {});
      await r.開いたタブ.close();
    });
    await expected(async () => {
      const r = 開いた as { 応答: number | null; 種類: string; 種別: 画像の種別 } | null;
      expect.soft(r?.応答 ?? null, "追加された画像のURLを開いた応答").toBe(200);
      expect.soft(r?.種別 ?? "開けない", "追加された画像のURLの中身（画像として参照できる）").toBe("PNG");
      const パス = 追加[0] ? URLのパス(追加[0]) : "";
      note(`追加された画像のURLのパス: ${パス}（保管先の公開アドレスの前置き（手元では保管先の入れ物の名前）のあとが「/banner/top/${略称}/ファイル名」であるかで確かめた）`);
      expect.soft(パス, `追加された画像のURLのパスが「/banner/top/${略称}/」配下`).toMatch(new RegExp(`/banner/top/${略称}/[^/]+$`));
    });
  };
}

caseTest("IT-M16-02-009", アップロードして開く(トーナメントセンター東京, "tc"));
caseTest("IT-M16-02-022", アップロードして開く(結合試験店舗, "zz"));

// ---- 010 GIF・JPEG・PNG ----

caseTest("IT-M16-02-010", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 前: string[] = [];
  let 後: string[] = [];
  const 種別: string[] = [];
  const 送る = async (name: string) => {
    note(`「${name}」を選んだときのアップロード欄の「店舗」: ${await p.アップロード欄の店舗の値()}`);
    await p.ファイルを選ぶ(入力ファイル(name));
    結果の注記(`「${name}」のアップロード`, await p.アップロードを押す());
  };
  await step(1, async () => { await p.開く(); 前 = await p.画像のURL(); });
  await step(2, async () => { await p.アップロード欄の店舗を選ぶ(トーナメントセンター東京); });
  await step(3, async () => { await 送る("m1602-valid.gif"); });
  await step(4, async () => { await 送る("m1602-valid.jpeg"); });
  await step(5, async () => { await 送る("m1602-valid.png"); });
  await step(6, async () => {
    後 = await p.画像のURL();
    for (const u of 追加分(前, 後)) 種別.push(await 中身の種別(page, u));
    note(`アップロードの前の一覧（全て）: ${前.length}件／あとの一覧（「アップロードした店舗」は${await p.絞り込みの値()}）: ${後.length}件。増えた画像と中身の種別: ${追加分(前, 後).map((u, i) => `${u}（${種別[i]}）`).join("、") || "なし"}`);
  });
  await expected(async () => {
    const 追加 = 追加分(前, 後);
    expect.soft(追加.length, "トップバナー用フォルダの画像一覧に追加された画像の数").toBe(3);
    expect.soft([...種別].sort().join("・"), "追加された画像の中身の種別").toBe("GIF・JPEG・PNG");
    expect.soft(追加.every((u) => URLのパス(u).includes("/banner/top/")), "追加された画像がトップバナー用フォルダにある").toBe(true);
  });
});

// ---- 011 ファイル名の採番 ----

caseTest("IT-M16-02-011", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 前: string[] = [];
  let 追加: string[] = [];
  await step(1, async () => { await p.開く(); 前 = await p.画像のURL(); });
  await step(2, async () => { await p.アップロード欄の店舗を選ぶ(トーナメントセンター東京); });
  await step(3, async () => {
    await p.ファイルを選ぶ(入力ファイル("OriginalBanner.PNG"));
    結果の注記("1回目のアップロード", await p.アップロードを押す());
  });
  await step(4, async () => {
    note(`2回目に選んだときのアップロード欄の「店舗」: ${await p.アップロード欄の店舗の値()}`);
    await p.ファイルを選ぶ(入力ファイル("OriginalBanner.PNG"));
    結果の注記("2回目のアップロード", await p.アップロードを押す());
  });
  await step(5, async () => {
    追加 = 追加分(前, await p.画像のURL());
    note(`あとの一覧（「アップロードした店舗」は${await p.絞り込みの値()}）に追加された画像のURL: ${追加.join("、") || "なし"}`);
  });
  await expected(async () => {
    const 名前 = 追加.map(ファイル名);
    expect.soft(追加.length, "追加された画像の数").toBe(2);
    expect.soft(new Set(名前).size, "2件のファイル名が互いに異なる（異なる名前の数）").toBe(2);
    expect.soft(名前.filter((n) => n.includes("OriginalBanner")), "元のファイル名「OriginalBanner」を引き継いだファイル名").toEqual([]);
    expect.soft(名前.filter((n) => !n.endsWith(".png")), "小文字の「.png」で終わらないファイル名").toEqual([]);
  });
});

// ---- 012 520000バイト ----

caseTest("IT-M16-02-012", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 前: string[] = [];
  let 後: string[] = [];
  await step(1, async () => { await p.開く(); 前 = await p.画像のURL(); });
  await step(2, async () => { await p.アップロード欄の店舗を選ぶ(トーナメントセンター東京); });
  await step(3, async () => { await p.ファイルを選ぶ(入力ファイル("m1602-520000.png")); });
  await step(4, async () => { 結果の注記("アップロード", await p.アップロードを押す()); });
  await step(5, async () => {
    後 = await p.画像のURL();
    note(`アップロードの前の一覧（全て）: ${前.length}件／あとの一覧（「アップロードした店舗」は${await p.絞り込みの値()}）: ${後.length}件。増えた画像: ${追加分(前, 後).join("、") || "なし"}`);
  });
  await expected(async () => {
    const 追加 = 追加分(前, 後);
    expect.soft(追加.length, "トップバナー用フォルダの画像一覧に追加された画像の数").toBe(1);
    expect.soft(追加.every((u) => URLのパス(u).includes("/banner/top/")), "追加された画像がトップバナー用フォルダにある").toBe(true);
  });
});

// ---- 015 アップロードのあとの戻り ----

caseTest("IT-M16-02-015", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 絞り込み = "";
  let 印 = "";
  let 見えている = false;
  let 画像設定画面 = false;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.絞り込みを選ぶ(トーナメントセンター東京); });
  await step(3, async () => { await p.アップロード欄の店舗を選ぶ(トーナメントセンター東京); });
  await step(4, async () => { await p.ファイルを選ぶ(入力ファイル("m1602-valid.png")); });
  await step(5, async () => { 結果の注記("アップロード", await p.アップロードを押す()); });
  await step(6, async () => {
    画像設定画面 = await p.画像設定画面か();
    絞り込み = await p.絞り込みの値();
    印 = p.位置の印();
    見えている = await p.アップロード欄が見えている();
  });
  await expected(async () => {
    expect.soft(画像設定画面, "戻った画面が画像設定画面").toBe(true);
    expect.soft(絞り込み, "戻った画面の「アップロードした店舗」").toBe(トーナメントセンター東京);
    expect.soft(印, "戻った画面のアドレスの位置の印（アップロード欄）").toBe("#upload_wrap");
    expect.soft(見えている, "アップロード欄が画面の見えている範囲にある").toBe(true);
  });
});

// ---- 016 なりすまし対策トークンが不正なアップロード ----

caseTest("IT-M16-02-016", async ({ page, step, expected }) => {
  const p = await 開く(page);
  let 応答: number | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.アップロード欄の店舗を選ぶ(トーナメントセンター東京); });
  await step(3, async () => { await p.ファイルを選ぶ(入力ファイル("m1602-valid.png")); });
  await step(4, async () => {
    await p.アップロードのトークンを変える("invalid-token");
    note("アップロードのフォームのなりすまし対策トークンの値を、画面の中で「invalid-token」に書き換えた（開発者ツールで書き換えるのにあたる）");
  });
  await step(5, async () => {
    const r = await p.アップロードを押す();
    結果の注記("アップロード", r);
    if (!r.送った) throw new Error("「アップロード」を押しても要求が送られない");
    応答 = r.応答;
  });
  await step(6, async () => { note(`アップロードの要求への応答のHTTPステータス: ${応答 ?? "なし"}（ブラウザの通信の記録から読んだ）`); });
  await expected(async () => {
    expect(応答, "アップロードの要求への応答のHTTPステータス").toBe(403);
  });
});
