/**
 * エビデンスの赤い枠・文字（lib/annotate.ts）の見本。手元の HTML（file://）だけで作る（アプリ・DB には繋がない）。
 * 使い方は tools/annotate_samples/playwright.config.ts。
 *
 * 見本ごとに、撮ったあとで画面（DOM・スクロールの位置）が撮る前と同じに戻っていることも確かめる。
 */
import fs from "node:fs";
import path from "node:path";
import { Page, test, TestInfo } from "@playwright/test";
import { expect, startRecording, stopRecording } from "../../lib/evidence_expect";
import { EvidenceCamera } from "../../lib/evidence";
import { ANNOTATE } from "../../lib/annotate";
import { お気に入りの件数, 受注の状態 } from "./db/sample_db";

const OUT = process.env.ANNOTATE_SAMPLES_DIR || path.resolve(__dirname, "../../test-results/annotate_samples/out");

const BASE_CSS = `
  body { margin: 0; font-family: "Hiragino Sans", "Noto Sans JP", sans-serif; color: #222; background: #f3f4f6; }
  header.g { position: fixed; top: 0; left: 0; right: 0; height: 52px; background: #1f3a5f; color: #fff; display: flex; align-items: center; padding: 0 20px; z-index: 10; }
  header.g .who { margin-left: auto; font-size: 13px; }
  main { padding: 72px 24px 24px; max-width: 1100px; }
  .card { background: #fff; border: 1px solid #dde1e6; border-radius: 6px; padding: 16px 20px; margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0 0 12px; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { border-bottom: 1px solid #e5e7eb; padding: 8px 10px; text-align: left; }
  th { background: #f8fafc; }
  .msg { background: #e8f5e9; color: #1b5e20; border: 1px solid #a5d6a7; padding: 10px 14px; border-radius: 4px; margin-bottom: 16px; }
  .btn { display: inline-block; background: #2563eb; color: #fff; border: 0; padding: 8px 18px; border-radius: 4px; font-size: 14px; }
  label { display: inline-block; width: 120px; font-size: 14px; }
  input, select { font-size: 14px; padding: 4px 6px; }
  .row { margin: 10px 0; }
`;

async function open(page: Page, info: TestInfo, name: string, body: string, css = ""): Promise<void> {
  const file = info.outputPath(`${name}.html`);
  fs.writeFileSync(file, `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${name}</title><style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`);
  await page.goto(`file://${file}`);
}

/** 画面の状態（撮る前と後で同じであること） */
const snapshot = (page: Page) => page.evaluate(() => ({ html: document.documentElement.outerHTML, x: scrollX, y: scrollY }));

/** 撮って、最後に撮った画像を見本の場所へ写す */
/** sameDom: 撮る前後で画面が同じであることを確かめる（画面が自分で変わる見本では確かめない） */
async function shootAs(camera: EvidenceCamera, page: Page, info: TestInfo, scene: string, out: string, sameDom = true): Promise<void> {
  const before = await snapshot(page);
  await camera.shoot(scene);
  const after = await snapshot(page);
  if (sameDom && before.html !== after.html || before.x !== after.x || before.y !== after.y) throw new Error(`${out}: 撮ったあとに画面が元に戻っていない`);
  const shot = [...info.attachments].reverse().find((a) => a.path && a.contentType.startsWith("image/"));
  if (!shot?.path) throw new Error(`${out}: 撮れていない`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(shot.path, path.join(OUT, `${ANNOTATE ? "" : "注記なし_"}${out}.png`));
  const note = info.attachments.find((a) => a.name === `${shot.name}:注記`)?.body?.toString();
  if (note) console.log(`${out}: 注記 ${note}`);
}

const ADMIN_HEAD = `<header class="g"><b>晴れる屋 管理画面</b><span class="who">試験管理者 様</span></header>`;

test("01 合格: 枠2つと文字", async ({ page }, info) => {
  await open(page, info, "01", `${ADMIN_HEAD}<main>
    <div class="msg">保存しました</div>
    <div class="card"><h1>受注一覧</h1>
      <div class="row">検索結果：<span id="count">3件</span></div>
      <table><tr><th>注文番号</th><th>お名前</th><th>状態</th></tr>
      <tr><td>00001651</td><td>試験 太郎</td><td>新規受付</td></tr>
      <tr><td>00001652</td><td>試験 花子</td><td>入金済み</td></tr>
      <tr><td>00001653</td><td>試験 次郎</td><td>発送済み</td></tr></table>
    </div></main>`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.getByText("保存しました")).toBeVisible();
  await expect(page.locator("#count"), "検索結果の件数").toHaveText("3件");
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "01_合格_枠2つと文字");
});

test("02 不合格: 期待結果／実行結果", async ({ page }, info) => {
  await open(page, info, "02", `${ADMIN_HEAD}<main><div class="card"><h1>受注詳細</h1>
    <div class="row"><label>注文番号</label><span>00001653</span></div>
    <div class="row"><label>対応状況</label><span id="status">新規受付</span></div>
    <div class="row"><label>お支払方法</label><span>郵便振替</span></div>
    <div class="row"><label>合計</label><span id="total">12,800円</span></div></div></main>`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.locator("#status"), "受注の対応状況").toHaveText("発送済み", { timeout: 500 }).catch(() => {});
  await expect(page.locator("#total"), "受注の合計").toHaveText("12,800円");
  await expect(page.getByText("発送メールを送信しました"), "発送メールの送信完了のメッセージ").toBeVisible({ timeout: 500 }).catch(() => {});
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "02_不合格_期待結果と実行結果");
});

test("03 DB・URL・Cookie・ダイアログの帯", async ({ page, context }, info) => {
  await open(page, info, "03", `${ADMIN_HEAD}<main><div class="card"><h1>受注詳細</h1>
    <div class="row"><label>注文番号</label><span>00001653</span></div>
    <div class="row"><button class="btn" id="del" onclick="if (confirm('この受注を削除してよろしいですか？')) document.getElementById('done').textContent = '削除しました'">削除</button>
    <span id="done"></span></div></div></main>`);
  const camera = new EvidenceCamera(page, info);
  await camera.shoot("開始時"); // ダイアログの文言を知るための準備は、最初の撮影で入る
  await context.addCookies([{ name: "eccube_cart", value: "abc123", url: "https://example.test/" }]);
  page.once("dialog", (d) => d.accept());
  startRecording();
  await page.locator("#del").click();
  await expect(page.locator("#done"), "削除の完了のメッセージ").toHaveText("削除しました");
  expect(受注の状態("00001653"), "受注 00001653 の対応状況").toBe("発送済み");
  expect.soft(お気に入りの件数("taro@example.test", "1234"), "会員のお気に入りの件数").toBe(1);
  expect(new URL(page.url()).pathname.endsWith("03.html"), "受注詳細の画面を開いている").toBe(true);
  const cookies = await context.cookies("https://example.test/");
  expect(cookies.some((c) => c.name === "eccube_cart"), "カートの Cookie が残っている").toBe(true);
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "03_DB確認などの帯とダイアログ");
});

test("04 画面の端の枠", async ({ page }, info) => {
  await page.setViewportSize({ width: 1000, height: 640 });
  await open(page, info, "04", `
    <div id="tl" style="position:absolute;left:0;top:0;width:150px;padding:8px;background:#fde68a">左上の札</div>
    <div id="tr" style="position:absolute;right:0;top:0;width:180px;padding:8px;background:#bfdbfe;text-align:right">右上：ログアウト</div>
    <div id="bl" style="position:absolute;left:0;bottom:0;width:240px;padding:8px;background:#bbf7d0">左下：著作権の表示</div>
    <div id="br" style="position:absolute;right:0;bottom:0;padding:8px 16px;background:#2563eb;color:#fff">右下：次へ進む</div>
    <div style="position:absolute;left:320px;top:240px;width:360px;color:#555">（画面の四隅の要素を確かめる見本）</div>`, "body{height:640px;overflow:hidden}");
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.locator("#tl"), "左上の札").toBeVisible();
  await expect(page.locator("#tr"), "ログアウトのリンク").toContainText("ログアウト");
  await expect(page.locator("#bl"), "著作権の表示").toBeVisible();
  await expect(page.locator("#br"), "次へ進むボタン").toBeEnabled();
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "04_画面の端の枠");
});

test("05 画面を整える: 固定の表示・検索パネル・デバッグの表示（全体を撮る）", async ({ page }, info) => {
  const rows = Array.from({ length: 30 }, (_, i) => `<tr><td>EV-${1001 + i}</td><td>試験大会 ${i + 1}</td><td>${i === 17 ? "88,888,888円" : `${(i + 1) * 500}円`}</td></tr>`).join("");
  await open(page, info, "05", `
    <div class="alert alert-danger" style="margin:60px 24px 0;padding:10px;background:#fde2e2;color:#b91c1c;border:1px solid #f5b5b5">デバッグモードが有効になっています。</div>
    <header class="g"><b>晴れる屋 フロント</b><span class="who">ようこそ 試験 太郎 様</span></header>
    <main><div class="card"><h1>イベント一覧</h1><table><tr><th>イベントID</th><th>イベント名</th><th>参加費</th></tr>${rows}</table></div></main>
    <div class="bar" style="position:fixed;left:0;right:0;bottom:0;height:56px;background:#111827;color:#fff;display:flex;align-items:center;justify-content:center">画面下の操作バー：<button class="btn">登録する</button></div>
    <div class="p-hareruya-search-modal" data-modal="event-search">イベント検索（開いていないパネル）</div>
    <div class="p-hareruya-search-modal__overlay"></div>
    <div id="sfwdt1a2b3c" class="sf-toolbar">Loading… Loading the web debug toolbar… Attempt #1 Cancel</div>`, `
    .p-hareruya-search-modal { position: fixed; bottom: 0; left: 0; right: 0; height: 300px; background: rgba(30,64,175,.85); color: #fff; padding: 20px; transform: translateY(100%); transition: transform .3s; }
    .p-hareruya-search-modal__overlay { position: fixed; inset: 0; background: rgba(0,0,0,.5); opacity: 0; visibility: hidden; transition: opacity .3s, visibility .3s; }
    @media screen and (min-width: 1024px) {
      .p-hareruya-search-modal { top: 50%; left: 50%; right: auto; bottom: auto; width: 640px; height: 90vh; transform: translate(-50%,-50%); opacity: 0; visibility: hidden; transition: opacity .3s, visibility .3s; }
      .p-hareruya-search-modal.is-visible { opacity: 1; visibility: visible; }
    }`);
  await page.evaluate(() => window.scrollTo(0, 520));
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.getByRole("cell", { name: "88,888,888円" }), "試験大会 18 の参加費").toHaveText("88,888,888円");
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "05_画面を整える_固定の表示と検索パネルとデバッグ");
});

test("06 選択欄の選択肢", async ({ page }, info) => {
  await open(page, info, "06", `${ADMIN_HEAD}<main><div class="card"><h1>受注検索</h1>
    <div class="row"><label for="st">対応状況</label><select id="st"><option value="">選択してください</option><option value="1">新規受付</option><option value="4" selected>入金済み</option><option value="5">発送済み</option><option value="3">キャンセル</option></select></div>
    <div class="row"><label for="pay">お支払方法</label><select id="pay"><option>郵便振替</option><option>クレジットカード</option><option>代金引換</option></select></div>
    </div></main>`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.locator("#st"), "対応状況の選択欄").toHaveValue("4");
  const 支払の選択肢 = await page.locator("#pay option").allInnerTexts();
  expect(支払の選択肢, "お支払方法の選択肢").toEqual(["郵便振替", "クレジットカード", "代金引換"]);
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "06_選択欄の選択肢");
});

test("07 読み込み中の表示が消えるのを待つ", async ({ page }, info) => {
  await open(page, info, "07", `${ADMIN_HEAD}<main><div class="card"><h1>支払方法登録</h1>
    <div class="row"><label>ロゴ画像</label><span id="logo" style="display:inline-block;width:220px;padding:10px;background:#374151;color:#fff;border-radius:6px">読込中...</span></div></div></main>
    <script>setTimeout(() => { const l = document.getElementById('logo'); l.textContent = 'logo_m10.png アップロード完了'; l.style.background = '#16a34a'; }, 1500);</script>`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.locator("#logo"), "ロゴ画像の欄").toBeVisible();
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "07_読み込み中が消えてから撮る", false);
});

test("08 確かめの無い手順（正本の手順の文）と日付の表示", { tag: ["@IT-M12-09-015"] }, async ({ page }, info) => {
  await open(page, info, "08", `${ADMIN_HEAD}<main><div class="card"><h1>特集タグ編集CSVダウンロード</h1>
    <div class="row"><label>集計日(From)</label><input type="date" value="2026-10-27"> 〜 <input type="date"></div>
    <div class="row"><button class="btn">CSVダウンロード</button></div></div></main>`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  stopRecording();
  await shootAs(camera, page, info, "手順1", "08_確かめの無い手順と日付の表示");
});

test("09 多数の枠（文字が重ならない）", async ({ page }, info) => {
  const cells = ["商品コード", "商品名", "販売価格", "在庫数", "状態", "言語"];
  const vals = ["M0707-001", "稲妻の一撃", "1,200円", "15", "NM", "日本語"];
  await open(page, info, "09", `${ADMIN_HEAD}<main><div class="card"><h1>商品登録の確認</h1><table>
    ${cells.map((c, i) => `<tr><th style="width:160px">${c}</th><td id="v${i}">${vals[i]}</td></tr>`).join("")}</table></div></main>`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  for (const [i, c] of cells.entries()) await expect(page.locator(`#v${i}`), c).toHaveText(vals[i]);
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "09_多数の枠");
});

const EXCEPTION_TAIL = `
  <div id="sfwdt9f8e7d" class="sf-toolbar"><div>Loading…</div><div>Loading the web debug toolbar…</div><div>Attempt #1</div><button>Cancel</button></div>
  <style>.exception-summary { background: #b0413e; color: #fff; padding: 20px; } .trace { font-family: monospace; }</style>
  <div style="margin:40px auto;width:480px;background:#fff;padding:24px;text-align:center"><h2>システムエラーが発生しました。</h2><p>大変お手数ですが、サイト管理者までご連絡ください。</p></div>
  <div class="exception-summary"><h1>Symfony Exception</h1><p>HTTP 500 Internal Server Error</p><p>Symfony\\Component\\VarDumper\\Cloner\\Data objects are immutable.</p></div>
  <div class="trace">in /var/ec-cube/vendor/symfony/var-dumper/Cloner/Data.php (line 152)</div>`;

test("10 ページの後ろに書き足された例外の画面を隠す", async ({ page }, info) => {
  await open(page, info, "10", `${ADMIN_HEAD}<main><div class="card"><h1>ホーム</h1>
    <div class="row"><label>注文受付</label><span id="n">19</span></div></div></main>${EXCEPTION_TAIL}`);
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.locator("#n"), "注文受付の件数").toHaveText("19");
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "10_書き足された例外の画面を隠す");
});

test("11 サーバーの内部の情報が見えたままなら撮らない", async ({ page }, info) => {
  await open(page, info, "11", `<div class="exception-summary"><h1>Symfony Exception</h1></div><div>in /var/ec-cube/src/Eccube/Controller/Admin/IndexController.php (line 10)</div>`);
  const camera = new EvidenceCamera(page, info);
  const before = await snapshot(page);
  await camera.shoot("期待結果");
  const after = await snapshot(page);
  if (before.html !== after.html) throw new Error("撮ったあとに画面が元に戻っていない");
  const why = info.attachments.find((a) => a.name === "証跡:期待結果:撮れなかった")?.body?.toString();
  const img = info.attachments.find((a) => a.name === "証跡:期待結果");
  if (ANNOTATE) {
    if (!why || img) throw new Error("サーバーの内部の情報が見えている画面を撮ってしまった");
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, "11_内部の情報が見えたら撮らない.txt"), `撮れなかった: ${why}\n`);
  }
});

test("12 要素から読んだ値の確かめ（inputValue・textContent・count）", async ({ page }, info) => {
  await open(page, info, "12", `${ADMIN_HEAD}<main><div class="card"><h1>会員詳細</h1>
    <div class="row"><label for="nm">お名前</label><input id="nm" value="試験 太郎" style="width:240px"></div>
    <div class="row"><label>対応状況</label><span id="st">入金済み</span></div>
    <table><tr><th>注文番号</th><th>金額</th></tr><tr class="o"><td>00001651</td><td>1,200円</td></tr><tr class="o"><td>00001652</td><td>3,400円</td></tr><tr class="o"><td>00001653</td><td>500円</td></tr></table>
    </div></main>`);
  const camera = new EvidenceCamera(page, info);
  await camera.shoot("開始時");
  startRecording();
  const 対応状況 = (await page.locator("#st").textContent())?.trim();
  expect(await page.locator("#nm").inputValue(), "会員のお名前").toBe("試験 太郎");
  expect(await page.locator("tr.o").count(), "注文の行の数").toBe(3);
  expect(対応状況, "対応状況").toBe("入金済み");
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "12_要素から読んだ値の確かめ");
});

/** 検索条件の欄の入力値（画面の部品の関数の形。locator.evaluate で読む） */
async function 検索条件の入力値(page: Page): Promise<string[]> {
  return page.locator("#search").evaluate((form) => Array.from(form.querySelectorAll("input")).filter((i) => i.value !== "").map((i) => `${i.name}=${i.value}`));
}

test("13 関数の中で読んだ値の確かめ（locator.evaluate）", async ({ page }, info) => {
  await open(page, info, "13", `${ADMIN_HEAD}<main><div class="card"><h1>カード検索</h1>
    <form id="search"><div class="row"><label>キーワード</label><input name="keyword" value=""></div>
    <div class="row"><label>カード名</label><input name="name" value=""></div>
    <div class="row"><button type="button" class="btn">検索条件をクリア</button></div></form></div></main>`);
  const camera = new EvidenceCamera(page, info);
  await camera.shoot("開始時");
  startRecording();
  expect.soft(await 検索条件の入力値(page), "クリア後に入力・選択が残っている検索条件").toEqual([]);
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "13_関数の中で読んだ値の確かめ");
});

/**
 * 縦に長すぎる画面（E2E_EVIDENCE_MAX_HEIGHT 既定 8000px 超）は、見えている範囲を撮る。
 * 確かめた要素が画面の下にあるときも写ること（F03-06 の「最近チェックした商品」の見出しが写らなかった）。
 */
const LONG_LIST = (n: number) => `<table><tr><th>商品名</th><th>価格</th></tr>${Array.from({ length: n }, (_, i) => `<tr><td>試験商品 ${String(i + 1).padStart(4, "0")}</td><td>${(i + 1) * 10}円</td></tr>`).join("")}</table>`;
const FRONT_HEAD = `<header class="g"><b>HARERUYA（見本）</b><span class="who">ログイン</span></header>`;

/** ブロックの中の文（画面の部品の関数の形。page.evaluate で読む） */
async function 最近チェックした商品の見出し(page: Page): Promise<string> {
  return page.evaluate(() => (document.querySelector("#recent h2")?.textContent ?? "").trim());
}

test("14 確かめた要素が画面の下にある（縦に長い画面・画面を動かして撮る）", async ({ page }, info) => {
  await open(page, info, "14", `${FRONT_HEAD}<main>
    <div class="card"><h1>詳細検索</h1><div class="row">商品数：<b>240点</b></div>${LONG_LIST(240)}</div>
    <div class="card" id="recent"><h2>最近チェックした商品</h2><p id="none">最近見た商品はありません。</p></div>
    <div class="card" style="height:400px">フッター</div></main>`);
  if ((await page.evaluate(() => document.documentElement.scrollHeight)) <= 8000) throw new Error("14: 画面が 8000px 以下（見えている範囲を撮る形にならない）");
  await page.evaluate(() => window.scrollTo(0, 300)); // 撮ったあと、この位置に戻ることを確かめる
  const camera = new EvidenceCamera(page, info);
  startRecording();
  expect.soft(await 最近チェックした商品の見出し(page), "最近チェックした商品の見出しが表示される").toBe("最近チェックした商品");
  await expect(page.locator("#none"), "履歴が無い旨の表示").toHaveText("最近見た商品はありません。");
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "14_確かめた要素が画面の下にある_画面を動かす");
  if ((await page.evaluate(() => scrollY)) !== 300) throw new Error("14: スクロールの位置が戻っていない");
});

test("15 確かめた要素が縦に散らばっている（縦に長い画面・全部が入る範囲を撮る）", async ({ page }, info) => {
  await open(page, info, "15", `${FRONT_HEAD}<main>
    <div class="card"><h1>詳細検索</h1><div class="row">商品数：<b id="cnt">240点</b></div>${LONG_LIST(60)}</div>
    <div class="card" id="recent"><h2>最近チェックした商品</h2><p id="none">最近見た商品はありません。</p></div>
    ${LONG_LIST(180)}
    <div class="card" style="height:400px">フッター</div></main>`);
  if ((await page.evaluate(() => document.documentElement.scrollHeight)) <= 8000) throw new Error("15: 画面が 8000px 以下（見えている範囲を撮る形にならない）");
  const camera = new EvidenceCamera(page, info);
  startRecording();
  await expect(page.locator("#cnt"), "商品数").toHaveText("240点");
  await expect(page.locator("#recent h2"), "最近チェックした商品の見出し").toBeVisible();
  stopRecording();
  await shootAs(camera, page, info, "期待結果", "15_確かめた要素が縦に散らばっている_範囲を撮る");
});
