/**
 * M03-41 カテゴリCSV登録の、フロントに出すケース（046・047・055）・英語版TOPのケース（056）・画像のパスのケース（048・050）。
 * 正本: cases/M03-41_test_cases.tsv
 * 048・050 は 2026-12-07 依頼者了承の読み替え: CSVの画像のパスは、正本のパス（img/category/…/m0341-…-0xx.png）でなく、シードがカテゴリ登録・編集画面で
 * 上げた画像の保存名（seeds/m03-41-r.ts の 上げた画像）。合格でも条件付き。
 * 2026-12-07 判断待ち10番の依頼者決定「3-aはおすすめ」: キャッシュ削除は1本だけで流す回で押してよい（シード・056 の手順5）。
 * - カテゴリ名(日/英)には実行の印が付く（seeds/m03-41-r.ts）。管理者 m0341qd-admin は M03-41試験管理者で読み替えた。
 * - 「フロントの親カテゴリIDのカテゴリページ」は、フロントの商品一覧（/products/search/cate/{カテゴリID}）の左メニューのカテゴリのリンクで確かめた。
 */
import { Browser, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { expect, caseTest } from "../../lib/case";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { scene, 別のブラウザの画面を撮る } from "../../lib/evidence_other";
import { カテゴリの祖先, カテゴリの名前 } from "../../db/m03_41_r";
import { CategoryPage } from "../../pages/admin/category";
import { キャッシュを削除する } from "../../pages/admin/f03_04_category";
import { CategoryCsvUploadPage, describeUpload, UploadResult } from "../../pages/admin/m03_41_category_csv";
import { CategoryImageFields, 欄の表示 } from "../../pages/admin/m03_41_category_image";
import { FrontCategoryList } from "../../pages/front/f03_04_category_list";
import { FrontProductList } from "../../pages/front/f03_01_product_list";
import { caseCsvFile, M0341_ADMIN } from "../../seeds/m03-41";
import { 上げた画像, 名41 } from "../../seeds/m03-41-r";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 読み替え = "カテゴリ名(日/英)には実行の印が付く（開発環境に手動テストの準備で同じ名前のカテゴリがあるため）。キャッシュ削除は判断待ち10番の依頼者決定（2026-12-07「3-aはおすすめ」）により1本だけで流す回で押した。「フロントのカテゴリページ」は、フロントの商品一覧（カテゴリ指定）の左メニューのカテゴリのリンクで確かめた（左メニューは閉じた階層の中の子を開くまで作らないので、最上位から親カテゴリまでの開閉のボタンを押して開いてから読んだ）";

async function アップロード(csv: CategoryCsvUploadPage, name: string): Promise<UploadResult> {
  const file = caseCsvFile(name);
  await test.info().attach(`アップロードしたファイル ${name}`, { body: file.bytes, contentType: "text/csv" });
  note(`${name}（${file.文字コード}・改行${file.改行}）の内容: ${JSON.stringify(file.内容)}`);
  const r = await csv.upload(file);
  note(`${name} のアップロードの結果: ${describeUpload(r)}`);
  return r;
}
type リンク = { id: string; name: string; href: string; query: string };
/**
 * フロントの親カテゴリIDのカテゴリページの左メニューのカテゴリのリンク。左メニューは閉じた階層の中の子カテゴリを開くまで画面に作らない
 * （開閉のボタンを押すと作る）ので、最上位から親カテゴリまでの開閉のボタンを順に押して開いてから読む。
 */
async function カテゴリページの左メニュー(list: FrontProductList, 親ID: string): Promise<リンク[]> {
  const s = await list.openCategory("/ja", 親ID);
  await list.左メニューのカテゴリ(false);
  const 開いた: string[] = [];
  for (const id of カテゴリの祖先(親ID)) {
    const toggle = list.page.locator(`.p-hareruya-category-sidebar [data-category-toggle][data-category-id="${id}"]`).filter({ visible: true }).first();
    if ((await toggle.count()) === 0) continue;
    if ((await toggle.getAttribute("aria-expanded")) !== "true") {
      await toggle.scrollIntoViewIfNeeded();
      await toggle.click();
      await expect(toggle, `カテゴリID ${id} の開閉のボタンが開いた`).toHaveAttribute("aria-expanded", "true");
      await list.page.waitForTimeout(1_000);
      開いた.push(id);
    }
  }
  const links = await list.左メニューのカテゴリ(false);
  note(`フロントの親カテゴリID ${親ID} のカテゴリページ（応答 ${s}）・左メニューで開いた階層 ${JSON.stringify(開いた)}・左メニューのカテゴリ ${links.length} 件: ${JSON.stringify(links.filter((l) => /M0341|コモン|専用/.test(l.name)))}`);
  return links;
}

function 正規表現の文字(v: string): string { return v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
/**
 * 親カテゴリの子の一覧（左メニューで、その親の開閉のボタンが開く欄）の中のカテゴリのリンク。
 * 最上位の下の階層は、開閉のボタンにカテゴリIDが付かず、ボタンの文（カテゴリ名）と、ボタンが開く欄（aria-controls）で結ばれる。
 * 左メニュー全体には別の親の子も並ぶので、「親カテゴリのカテゴリページに表示される」はこの欄の中で読む。
 */
async function 親の欄の中のリンク(list: FrontProductList, 親ID: string): Promise<リンク[]> {
  const 名 = カテゴリの名前(親ID);
  const 文 = new RegExp(`^\\s*${正規表現の文字(名)}\\s*$`);
  const toggle = list.page.locator(".p-hareruya-category-sidebar [data-category-toggle]")
    .filter({ has: list.page.locator(".p-hareruya-category-accordion__text, .p-hareruya-category-button__text").filter({ hasText: 文 }) })
    .filter({ visible: true }).first();
  if ((await toggle.count()) === 0) { note(`左メニューに親カテゴリ「${名}」（ID ${親ID}）の開閉のボタンが無い（子が1件も表示されていない）`); return []; }
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await expect(toggle, `親カテゴリ「${名}」の開閉のボタンが開いた`).toHaveAttribute("aria-expanded", "true");
    await list.page.waitForTimeout(1_000);
  }
  const 欄 = await toggle.getAttribute("aria-controls");
  if (!欄) { note(`親カテゴリ「${名}」の開閉のボタンに、開く欄（aria-controls）が無い`); return []; }
  const links = await list.page.locator(`.p-hareruya-category-sidebar [id="${欄}"] a[href*="/products/search/cate/"]`).evaluateAll((as) => as.map((a) => {
    const u = new URL((a as HTMLAnchorElement).href);
    return { id: /\/products\/search\/cate\/(\d+)/.exec(u.pathname)?.[1] ?? "", name: (a.textContent ?? "").replace(/\s+/g, " ").trim(), href: a.getAttribute("href") ?? "", query: u.search };
  }));
  note(`左メニューの親カテゴリ「${名}」（ID ${親ID}）の開閉のボタンが開く欄の中のカテゴリ ${links.length} 件: ${JSON.stringify(links)}`);
  return links;
}

// ---- 046・047 ----
caseTest("IT-M03-41-046", async ({ page, notes, step, expected }) => {
  supplement(読み替え);
  await loginAdmin(page, M0341_ADMIN);
  const csv = new CategoryCsvUploadPage(page);
  const b = notes.get("〔カテゴリID-M0341-046B〕");
  const 名 = 名41("アンコモン-046");
  let links: リンク[] = [];
  await step(1, () => csv.open());
  await step(2, async () => { await アップロード(csv, "search_child-046.csv"); });
  await step(3, async () => { links = await カテゴリページの左メニュー(new FrontProductList(page), b); });
  const 該当 = () => links.filter((l) => l.name === 名);
  await expected(async () => {
    expect.soft(該当().length > 0, `親カテゴリID ${b} のカテゴリページに「${名}」が表示される`).toBe(true);
    expect.soft(該当().some((l) => new URLSearchParams(l.query).get("rarity") === "2"), `「${名}」が検索パラメータ rarity=2 を持つ（リンク先 ${JSON.stringify(該当().map((l) => l.href))}）`).toBe(true);
  });
});

caseTest("IT-M03-41-047", async ({ page, notes, step, expected }) => {
  supplement(読み替え);
  await loginAdmin(page, M0341_ADMIN);
  const csv = new CategoryCsvUploadPage(page);
  const b = notes.get("〔カテゴリID-M0341-047B〕");
  const 名 = 名41("アンコモン-047");
  const list = new FrontProductList(page);
  let 移った = "";
  await step(1, () => csv.open());
  await step(2, async () => { await アップロード(csv, "search_child-047.csv"); });
  await step(3, async () => { await カテゴリページの左メニュー(list, b); });
  await step(4, async () => {
    const 開いた = await list.左メニューのカテゴリを名前で押す(名);
    await page.waitForLoadState("load");
    移った = page.url();
    note(`「${名}」を押した（開いた階層 ${JSON.stringify(開いた)}）。移った画面: ${移った}`);
  });
  await expected(async () => {
    const u = new URL(移った || "about:blank");
    expect.soft(u.pathname.endsWith(`/products/search/cate/${b}`), `親カテゴリID ${b} のカテゴリページへ遷移する（${u.pathname}）`).toBe(true);
    expect.soft(u.searchParams.get("rarity"), "検索パラメータ rarity=2 を指定したカテゴリページへ遷移する").toBe("2");
  });
});

// ---- 055 ----
caseTest("IT-M03-41-055", async ({ page, notes, step, expected }) => {
  supplement(読み替え);
  await loginAdmin(page, M0341_ADMIN);
  const csv = new CategoryCsvUploadPage(page);
  const b = notes.get("〔カテゴリID-M0341-055B〕"), c = notes.get("〔カテゴリID-M0341-055C〕");
  const コモン = 名41("コモン-055"), アンコモン = 名41("アンコモン-055");
  let cの下: string[] = [];
  let links: リンク[] = [];
  await step(1, () => csv.open());
  await step(2, async () => { await アップロード(csv, "other_parent-055.csv"); });
  await step(3, async () => {
    const cp = new CategoryPage(page);
    await cp.openChildrenOf(c);
    cの下 = (await cp.rowValues()).map((r) => r.nameJp);
    note(`管理画面のカテゴリ一覧で親カテゴリID ${c} の下: ${JSON.stringify(cの下)}`);
  });
  await step(4, async () => {
    const list = new FrontProductList(page);
    await カテゴリページの左メニュー(list, b);
    links = await 親の欄の中のリンク(list, b);
  });
  const 名前 = () => links.map((l) => l.name);
  await expected(async () => {
    expect.soft(cの下, `「${アンコモン}」が親カテゴリID ${c} の下に登録されている`).toContain(アンコモン);
    expect.soft(名前().filter((n) => n === コモン || n === アンコモン), `親カテゴリID ${b} のカテゴリページにレアリティのカテゴリとして「${コモン}」だけが表示され、「${アンコモン}」は表示されない`).toEqual([コモン]);
  });
});

// ---- 056 ----
async function 英語版TOPの子(browser: Browser, 親: string, 手順: number): Promise<string[]> {
  const when = `手順${手順}`;
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "en-US", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  try {
    await hideDebugToolbar(ctx);
    const top = new FrontCategoryList(await ctx.newPage());
    const st = await top.ECTOPを開く("/en");
    const 数 = await top.項目(親).count();
    if (数 !== 1) { note(`${when}: 英語版の本店TOP（応答 ${st}）のカテゴリ一覧に「${親}」が ${数} 件`); return [`（「${親}」がカテゴリ一覧に ${数} 件）`]; }
    await top.展開する(親);
    const 子 = await top.子の名称(親);
    await 別のブラウザの画面を撮る(top.page, scene.stepLabel(手順, "英語版の本店TOP（カテゴリ一覧を展開した画面）"));
    note(`${when}: 「${親}」の子カテゴリの名称 ${JSON.stringify(子)}`);
    return 子;
  } finally { await ctx.close(); }
}
caseTest("IT-M03-41-056", async ({ page, browser, step, expected }) => {
  supplement(読み替え + "。管理者 m0341qd-admin は M03-41試験管理者で読み替えた");
  const 親 = 名41("QDEnRoot001"), 旧 = 名41("QDEnOld001"), 新 = 名41("QDEnNew001"), 日 = 名41("QD英語名子001");
  let 前: string[] = [], 後: string[] = [];
  const csv = new CategoryCsvUploadPage(page);
  await step(1, async () => { 前 = await 英語版TOPの子(browser, 親, 1); });
  await step(2, async () => { await loginAdmin(page, M0341_ADMIN); });
  await step(3, () => csv.open());
  await step(4, async () => { await アップロード(csv, "english-update-001.csv"); });
  await step(5, async () => { await キャッシュを削除する(page, "IT-M03-41-056 手順5", note); });
  await step(6, async () => { 後 = await 英語版TOPの子(browser, 親, 6); });
  await expected(async () => {
    expect.soft(前, `手順1では子カテゴリの名称として英語名「${旧}」が表示される`).toContain(旧);
    expect.soft(後, `手順6では子カテゴリの名称として英語名「${新}」が表示される`).toContain(新);
    expect.soft(後.filter((n) => n === 旧 || n === 日), `手順6では「${旧}」と日本語名「${日}」は表示されない`).toEqual([]);
  });
});

// ---- 048・050: CSVで指定した画像 ----
function 画像の読み替え(n: string): { バナー: string; アイコン: string } {
  const g = 上げた画像.get(n);
  if (!g) throw new Error(`${n}: シードが画像を上げていない`);
  supplement(`読み替え（2026-12-07 依頼者了承）: image_update-${n}.csv の画像のパスは、正本のパス img/category/setbanner/${g.ファイル名.バナー}・img/category/icon/${g.ファイル名.アイコン} ` +
    `でなく、ケース専用の画像（E2Eで作った単色のPNG。ファイル名は正本の名前）をシードが親カテゴリ ${g.上げた先} の編集画面で上げたときにアプリが付けた保存名 ` +
    `バナー=${g.バナー}・アイコン=${g.アイコン} にした。正本のパスに画像を置くには保存先（S3）へ直接書くしかなく、AWS は読むだけのため置けない。` +
    "親からはCSVで画像の欄を空にして外し、その保存名を持つカテゴリが無いことを確かめた（管理画面は保存名からカテゴリを1件だけ引いて画像を読むため）。" +
    "削除フラグの列はカテゴリCSV登録画面の雛形に無いので入れていない。カテゴリ名(日/英)には実行の印が付く");
  return g;
}
const 末尾の名前 = (k: string): string => k.split("/").pop() ?? k;

caseTest("IT-M03-41-048", async ({ page, notes, step, expected }) => {
  const 画 = 画像の読み替え("048");
  await loginAdmin(page, M0341_ADMIN);
  const csv = new CategoryCsvUploadPage(page);
  const b = notes.get("〔カテゴリID-M0341-048B〕");
  const 読み込み: string[] = [];
  let バナー: 欄の表示 = { ファイル名: [], 状態: [], プレビュー: 0 }, アイコン: 欄の表示 = { ファイル名: [], 状態: [], プレビュー: 0 };
  await step(1, () => csv.open());
  await step(2, async () => { await アップロード(csv, "image_update-048.csv"); });
  await step(3, async () => {
    page.on("response", (r) => { if (/\/product\/category\/(banner|icon)\/image\/load/.test(r.url())) 読み込み.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await new CategoryPage(page).openEdit(b);
    const f = new CategoryImageFields(page);
    バナー = await f.表示を読む("最新セット用バナー画像");
    アイコン = await f.表示を読む("カテゴリアイコン画像");
    await f.欄("最新セット用バナー画像").scrollIntoViewIfNeeded();
    await test.info().attach("カテゴリID " + b + " のカテゴリ登録・編集画面の画像の欄", { body: await page.screenshot({ fullPage: false }), contentType: "image/png" });
    note(`カテゴリID ${b} のカテゴリ登録・編集画面: 最新セット用バナー画像の欄 ${JSON.stringify(バナー)}・カテゴリアイコン画像の欄 ${JSON.stringify(アイコン)}・画像の読み込みの応答 ${JSON.stringify(読み込み)}`);
  });
  await expected(async () => {
    expect.soft(バナー.ファイル名, `最新セット用バナー画像の欄に、CSVで指定した画像（保存名 ${画.バナー}）が表示される`).toEqual([末尾の名前(画.バナー)]);
    expect.soft(バナー.プレビュー, "最新セット用バナー画像の欄に、画像のプレビューが描かれる").toBe(1);
    expect.soft(アイコン.ファイル名, `カテゴリアイコン画像の欄に、CSVで指定した画像（保存名 ${画.アイコン}）が表示される`).toEqual([末尾の名前(画.アイコン)]);
    expect.soft(アイコン.プレビュー, "カテゴリアイコン画像の欄に、画像のプレビューが描かれる").toBe(1);
  });
});

type 子の画像 = { 件数: number; クラス: string; 画像: { 枠: string; src: string; 読めた: boolean; 名前より左: boolean }[] };
caseTest("IT-M03-41-050", async ({ page, notes, step, expected }) => {
  const 画 = 画像の読み替え("050");
  await loginAdmin(page, M0341_ADMIN);
  const csv = new CategoryCsvUploadPage(page);
  const b = notes.get("〔カテゴリID-M0341-050B〕");
  const 親名 = 名41("専用親カテゴリ-050"), 子名 = 名41("専用カテゴリ-050B");
  let 子: 子の画像 = { 件数: 0, クラス: "", 画像: [] };
  await step(1, () => csv.open());
  await step(2, async () => { await アップロード(csv, "image_update-050.csv"); });
  await step(3, async () => {
    const top = new FrontCategoryList(page);
    const st = await top.ECTOPを開く("/ja");
    const 親の数 = await top.項目(親名).count();
    note(`本店TOP（店舗指定の無いURL。応答 ${st}）のカテゴリ一覧に、カテゴリID ${b} の親「${親名}」が ${親の数} 件`);
    if (親の数 !== 1) return;
    await top.展開する(親名);
    const root = top.項目(親名).locator(":scope > .p-hareruya-category-accordion");
    const item = root.locator(":scope > ul > .p-hareruya-category-accordion__item").filter({ has: page.locator(":scope > :first-child [class$='__text']", { hasText: new RegExp(`^\\s*${子名.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }) });
    const 件数 = await item.count();
    if (件数 === 1) {
      await item.scrollIntoViewIfNeeded();
      await page.waitForFunction((el) => Array.from((el as Element).querySelectorAll("img")).every((i) => (i as HTMLImageElement).complete), await item.elementHandle(), { timeout: 15_000 }).catch(() => undefined);
      子 = await item.evaluate((el) => {
        const link = el.firstElementChild as HTMLElement;
        const text = link.querySelector("[class$='__text']") as HTMLElement | null;
        const tr = text?.getBoundingClientRect();
        return {
          件数: 1, クラス: link.className,
          画像: Array.from(link.querySelectorAll("img")).map((i) => {
            const im = i as HTMLImageElement; const r = im.getBoundingClientRect();
            return { 枠: im.parentElement?.className ?? "", src: im.src, 読めた: im.complete && im.naturalWidth > 0, 名前より左: !!tr && r.right <= tr.left + 1 };
          }),
        };
      });
    } else 子 = { 件数, クラス: "", 画像: [] };
    await test.info().attach("本店TOPのカテゴリ一覧（「" + 親名 + "」を展開）", { body: await page.screenshot({ fullPage: false }), contentType: "image/png" });
    note(`「${親名}」を展開した子カテゴリ「${子名}」（カテゴリID ${b}）: ${JSON.stringify(子)}`);
  });
  await expected(async () => {
    const アイコン = 子.画像.filter((i) => i.src.endsWith(`/${画.アイコン}`));
    expect.soft(子.件数, `カテゴリID ${b}（「${子名}」）がカテゴリ一覧に1件表示される`).toBe(1);
    expect.soft(アイコン.length, `カテゴリID ${b} の行に、CSVで指定したカテゴリアイコン画像（保存名 ${画.アイコン}）が表示される（行の画像 ${JSON.stringify(子.画像.map((i) => i.src))}）`).toBe(1);
    expect.soft(アイコン.every((i) => i.読めた), "カテゴリアイコン画像が読み込めている").toBe(true);
    expect.soft(アイコン.every((i) => i.名前より左), "カテゴリアイコン画像がカテゴリ名の左側にある").toBe(true);
  });
});
