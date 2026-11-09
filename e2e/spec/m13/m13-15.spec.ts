/**
 * M13-15 画像設定。正本: cases/M13-15_test_cases.tsv
 *
 * 実装するのは、画面だけで準備できる9件（001〜006・009・032・037）。
 * 実装しないのは、画像の保管先へファイル名を指定して置く・消す準備（試験用画像保管領域の管理画面・試験データ投入スクリプト）が要る20件
 * （007・012〜015・017〜023・030・031・033〜036・039・040）。理由は seeds/m13-15.ts の先頭。
 *
 * 解釈:
 * - 「画像設定画面を開く」は、画面のアドレスで開く（メニューからと決めている 001・037 を除く）。
 * - 「追加された画像」は、アップロードの前の一覧に無く、あとの一覧にあるURL。004〜006・009 は東京店、032 は大阪店の画像を、シードで0件にしてある。
 * - アップロード欄の店舗はふつうの選択欄なので、「選択肢を開く」（003）は欄を押して、並んでいる選択肢を読む。
 */
import fs from "node:fs";
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { BannerImagePage, ファイル名 } from "../../pages/admin/m13_15_banner_image";
import { 大会特設ページ一覧, 大会特設ページ一覧のバナー } from "../../pages/front/event_special_banner";
import { EventTopPage } from "../../pages/front/f07_01_event_top";
import { QK1302_ADMIN, QK連携店舗 } from "../../seeds/m13-02-qk";
import { M1315_ADMIN, 入力ファイル, 大阪店, 名古屋店, 東京店 } from "../../seeds/m13-15";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** アップロードの結果を注記に残す（成功・エラーの表示と、移った先） */
const 結果を残す = (what: string, r: { 送った: boolean; 成功: string[]; エラー: string[]; 行き先: string }) => {
  note(`${what}: ${r.送った ? "送信した" : "送信されなかった"}。成功の表示「${r.成功.join(" / ") || "なし"}」、エラーの表示「${r.エラー.join(" / ") || "なし"}」、移った先 ${new URL(r.行き先).pathname}${new URL(r.行き先).hash}`);
};

/** いまの一覧が 店名 の絞り込みでなければ、選択店舗で選び直す（選び直したことを注記に残す） */
async function 店舗の一覧にする(p: BannerImagePage, 店名: string): Promise<void> {
  const now = await p.選択店舗の表示();
  if (now === 店名) return;
  note(`アップロードのあとの一覧は選択店舗「${now}」だったので、「${店名}」の一覧を見るために選択店舗で「${店名}」を選んだ`);
  await p.選択店舗を選ぶ(店名);
}

// ---- メニューと初期表示 ----

caseTest("IT-M13-15-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("001"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await page.goto(adminUrl("/")); await page.waitForLoadState("load"); });
  await step(2, async () => { await p.イベント管理メニューを展開する(); });
  await step(3, async () => {
    const item = p.メニューの項目("画像設定");
    if ((await item.count()) === 0) {
      const have = await p.イベント管理メニューの項目();
      const 画面へ = (await p.画像設定画面へのメニュー.allInnerTexts()).map((t) => t.trim());
      throw new Error(`「イベント管理」の下に「画像設定」という項目が無く、押せない（ある項目: ${have.join("、")}。画像設定画面へのリンクの表示名: ${画面へ.join("、") || "なし"}）`);
    }
    await p.メニューを押す(item);
  });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先のアドレス（画像設定画面）").toMatch(/\/event\/banner$/);
    await expect.soft(p.アップロードボタン, "画像設定画面のアップロード欄").toBeVisible();
  });
});

caseTest("IT-M13-15-002", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("002"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  let 値 = "";
  await step(2, async () => { 値 = await p.アップロード欄の店舗の値(); });
  await expected(async () => {
    expect(値, "アップロード欄の店舗の初期値").toBe(東京店);
  });
});

caseTest("IT-M13-15-003", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("003"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  let 選択肢: string[] = [];
  await step(2, async () => {
    await p.アップロード欄の店舗.click();
    note("アップロード欄の店舗はブラウザの選択欄で、開いた一覧は画面に撮れないため、欄を押したあと、並んでいる選択肢を読んだ");
    選択肢 = await p.アップロード欄の店舗の選択肢();
    await page.keyboard.press("Escape");
  });
  await expected(async () => {
    expect.soft([...選択肢].sort(), "アップロード欄の店舗の選択肢（東京店と大阪店だけ）").toEqual([東京店, 大阪店].sort());
    expect.soft(選択肢, "アップロード欄の店舗の選択肢に名古屋店が無い").not.toContain(名古屋店);
  });
});

// ---- アップロード ----

caseTest("IT-M13-15-004", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("004"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { 結果を残す("valid.gif", await p.アップロードする(東京店, 入力ファイル("valid.gif"))); });
  await step(3, async () => { 結果を残す("valid.jpg", await p.アップロードする(東京店, 入力ファイル("valid.jpg"))); });
  await step(4, async () => { 結果を残す("valid.png", await p.アップロードする(東京店, 入力ファイル("valid.png"))); });
  await expected(async () => {
    await 店舗の一覧にする(p, 東京店);
    const urls = await p.画像のURL();
    const 拡張子 = urls.map((u) => ファイル名(u).split(".").pop() ?? "").sort();
    expect.soft(urls.length, "東京店の画像一覧の件数（0件から3件追加）").toBe(3);
    expect.soft(拡張子.filter((e) => e === "gif").length, "GIF画像（拡張子 gif）が1件").toBe(1);
    expect.soft(拡張子.filter((e) => e === "jpg" || e === "jpeg").length, "JPEG画像（拡張子 jpg・jpeg）が1件").toBe(1);
    expect.soft(拡張子.filter((e) => e === "png").length, "PNG画像（拡張子 png）が1件").toBe(1);
  });
});

caseTest("IT-M13-15-005", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("005"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { 結果を残す("valid.png", await p.アップロードする(東京店, 入力ファイル("valid.png"))); });
  let url = ""; let 状態 = 0; let 種類 = ""; let 中身: Buffer = Buffer.alloc(0);
  await step(3, async () => {
    await 店舗の一覧にする(p, 東京店);
    const urls = await p.画像のURL();
    if (urls.length !== 1) throw new Error(`東京店の画像一覧（アップロードの前は0件）が ${urls.length} 件で、追加された画像を1つに決められない（${urls.join("、")}）`);
    url = urls[0];
    note(`追加された画像のURL: ${url}`);
    const res = await page.goto(new URL(url, page.url()).toString());
    状態 = res?.status() ?? 0; 種類 = res ? (await res.allHeaders())["content-type"] ?? "" : ""; 中身 = res ? await res.body() : Buffer.alloc(0);
  });
  await expected(async () => {
    expect.soft(url, "追加された画像のURL（/banner/tc/ 配下）").toContain("/banner/tc/");
    expect.soft(状態, "画像のURLを開いた応答").toBe(200);
    expect.soft(種類, "画像のURLの応答の種類（画像）").toMatch(/^image\//);
    expect.soft(中身.equals(fs.readFileSync(入力ファイル("valid.png"))), "画像のURLで表示された内容がアップロードした valid.png と同じ").toBe(true);
  });
});

caseTest("IT-M13-15-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("006"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { 結果を残す("original-name.JPG（1回目）", await p.アップロードする(東京店, 入力ファイル("original-name.JPG"))); });
  await step(3, async () => { 結果を残す("original-name.JPG（2回目）", await p.アップロードする(東京店, 入力ファイル("original-name.JPG"))); });
  let names: string[] = [];
  await step(4, async () => {
    await 店舗の一覧にする(p, 東京店);
    const urls = await p.画像のURL();
    note(`東京店の画像一覧（アップロードの前は0件）のURL: ${urls.join("、") || "なし"}`);
    names = urls.map(ファイル名);
  });
  await expected(async () => {
    expect.soft(names.length, "追加された画像の数").toBe(2);
    expect.soft(new Set(names).size, "2画像のファイル名が互いに異なる").toBe(names.length);
    for (const n of names) {
      expect.soft(n.toLowerCase(), `ファイル名「${n}」に original-name を含まない`).not.toContain("original-name");
      expect.soft(n, `ファイル名「${n}」が小文字の .png で終わる`).toMatch(/\.png$/);
    }
  });
});

caseTest("IT-M13-15-009", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("009"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  let 前 = -1;
  await step(2, async () => {
    note("東京店の画像件数は、選択店舗で「東京店」を選んだ一覧の行の数で数えた");
    await p.選択店舗を選ぶ(東京店);
    前 = (await p.画像のURL()).length;
    note(`送信前の東京店の画像件数: ${前}`);
  });
  await step(3, async () => { 結果を残す("size-520000.png", await p.アップロードする(東京店, 入力ファイル("size-520000.png"))); });
  await expected(async () => {
    await 店舗の一覧にする(p, 東京店);
    expect((await p.画像のURL()).length, `東京店の画像一覧の件数（送信前 ${前} 件から1件増える）`).toBe(前 + 1);
  });
});

caseTest("IT-M13-15-032", async ({ page, step, expected }) => {
  await loginAdmin(page, M1315_ADMIN("032"));
  const p = new BannerImagePage(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { 結果を残す("valid.png", await p.アップロードする(大阪店, 入力ファイル("valid.png"))); });
  let urls: string[] = [];
  await step(3, async () => {
    await 店舗の一覧にする(p, 大阪店);
    urls = await p.画像のURL();
    note(`大阪店の画像一覧（アップロードの前は0件）のURL: ${urls.join("、") || "なし"}`);
  });
  await expected(async () => {
    expect.soft(urls.length, "追加された画像の数").toBe(1);
    for (const u of urls) expect.soft(u, "追加された画像のURL（/banner/event/os/ 配下）").toContain("/banner/event/os/");
  });
});

// ---- アップロードした画像をバナー設定に使い、公開側に届く ----

caseTest("IT-M13-15-037", async ({ page, notes, step, expected, capture }) => {
  const 店舗ID = notes.get("〔店舗ID-M1302-QK共有〕");
  const top = new EventTopPage(page);
  const p = new BannerImagePage(page);
  const ALT = "QK特設バナー-1315-001";
  let 前のバナー: { alt: string; src: string }[] = [];
  await step(1, async () => {
    await top.open(店舗ID);
    前のバナー = await 大会特設ページ一覧のバナー(page);
    note(`手順1の大会特設ページ一覧のバナー: ${前のバナー.map((b) => b.alt || "（alt なし）").join("、") || "なし（一覧が出ていない）"}`);
  });
  await step(2, async () => { await loginAdmin(page, QK1302_ADMIN); });
  let 前のURL: string[] = [];
  await step(3, async () => {
    await p.イベント管理メニューを展開する();
    const item = p.メニューの項目("画像設定");
    if ((await item.count()) === 0) {
      const 画面へ = (await p.画像設定画面へのメニュー.allInnerTexts()).map((t) => t.trim());
      if (画面へ.length === 0) throw new Error(`「イベント管理」の下に画像設定画面を開く項目が無い（ある項目: ${(await p.イベント管理メニューの項目()).join("、")}）`);
      note(`「イベント管理」の下に「画像設定」という名前の項目が無いので、画像設定画面を開く項目「${画面へ.join("、")}」を押した（期待結果は公開側のバナーを見るもので、メニューの名前によらない）`);
      await p.メニューを押す(p.画像設定画面へのメニュー.first());
    } else {
      await p.メニューを押す(item);
    }
    await p.読み込みを待つ();
    前のURL = await p.画像のURL();
    await p.アップロード欄の店舗を選ぶ(QK連携店舗);
    await p.ファイルを選ぶ(入力ファイル("QK-1315-001.png"));
    結果を残す("QK-1315-001.png", await p.アップロードを押す());
  });
  let 控えたURL = "";
  await step(4, async () => {
    const added = (await p.画像のURL()).filter((u) => !前のURL.includes(u));
    if (added.length !== 1) throw new Error(`アップロードのあとの一覧に新しく出た画像が ${added.length} 件で、アップロードした画像の行を1つに決められない（${added.join("、")}）`);
    控えたURL = added[0];
    const row = p.行(控えたURL);
    const copied = await p.画像URLをコピーする(row);
    note(`画像の下段に表示されたURL（控えた）: ${控えたURL}。「画像URLコピー」で写された文字（${copied.方法}）: ${copied.写した文字}`);
    await capture("画像URLコピーを押した行");
  });
  await step(5, async () => {
    await p.イベント管理メニューを展開する();
    await p.メニューを押す(p.メニューの項目("バナー設定"));
    await p.読み込みを待つ();
    await p.バナー設定を入れる(1, {
      画像URL: 控えたURL, リンク先URL: "https://replace-dev.hareruyamtg.com:8443/qk1315-001-link", 表示店舗: [QK連携店舗], 言語: ["日本語"],
      表示タイプ: "特設のみ", 画像alt属性: ALT,
    });
    await p.バナー設定を押す("識別番号1のバナー設定");
  });
  let 後のバナー: { alt: string; src: string }[] = [];
  await step(6, async () => {
    await top.open(店舗ID);
    後のバナー = await 大会特設ページ一覧のバナー(page);
    note(`手順6の大会特設ページ一覧のバナー: ${後のバナー.map((b) => `${b.alt || "（alt なし）"}＝${b.src}`).join("、") || "なし（一覧が出ていない）"}`);
  });
  await expected(async () => {
    expect.soft(前のバナー.filter((b) => b.alt === ALT).length, `手順1の大会特設ページ一覧に alt「${ALT}」のバナーが無い`).toBe(0);
    const hit = 後のバナー.filter((b) => b.alt === ALT);
    expect.soft(hit.length, `手順6の大会特設ページ一覧に alt「${ALT}」のバナーが1件ある`).toBe(1);
    expect.soft(hit.map((b) => b.src), "そのバナーの画像が手順4で控えたURL").toContain(控えたURL);
    if ((await 大会特設ページ一覧(page).count()) > 0) {
      await 大会特設ページ一覧(page).first().scrollIntoViewIfNeeded();
      await capture("手順6の大会特設ページ一覧");
    }
  });
});
