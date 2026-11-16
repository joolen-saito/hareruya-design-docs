/** M03-01 のグッズ商品 CSV を、管理画面で取得した雛形と選択値から組み立てる。 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectOnGoodsRootCategoryPage, goodsRootCategoryLink } from "./product_masters";

type CsvColumn = { label: string; description: string; required: boolean };
export type GoodsCsvTemplate = { headers: string[]; columns: CsvColumn[] };

/** CSV の先頭1行を、引用符と BOM を考慮して読み取る。 */
function readHeader(csv: string): { headers: string[]; rest: string } {
  const text = csv.replace(/^\uFEFF/, "");
  const headers: string[] = [];
  let cell = "", quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else cell += ch;
    } else if (ch === "," || ch === "\r" || ch === "\n") {
      headers.push(cell);
      const end = ch === "\r" && text[i + 1] === "\n" ? i + 2 : i + 1;
      return ch === "," ? readNext(text, end, headers) : { headers, rest: text.slice(end) };
    } else if (ch === '"' && cell === "" && !closed) {
      quoted = true;
    } else if (closed || ch === '"') {
      throw new Error("グッズ商品 CSV 雛形の見出しが CSV 形式ではない");
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error("グッズ商品 CSV 雛形の引用符が閉じていない");
  headers.push(cell);
  return { headers, rest: "" };
}

/** 先頭セル以降を同じ CSV 規則で読む。 */
function readNext(text: string, start: number, headers: string[]): { headers: string[]; rest: string } {
  let cell = "", quoted = false, closed = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else cell += ch;
    } else if (ch === ",") {
      headers.push(cell); cell = ""; closed = false;
    } else if (ch === "\r" || ch === "\n") {
      headers.push(cell);
      const end = ch === "\r" && text[i + 1] === "\n" ? i + 2 : i + 1;
      return { headers, rest: text.slice(end) };
    } else if (ch === '"' && cell === "" && !closed) {
      quoted = true;
    } else if (closed || ch === '"') {
      throw new Error("グッズ商品 CSV 雛形の見出しが CSV 形式ではない");
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error("グッズ商品 CSV 雛形の引用符が閉じていない");
  headers.push(cell);
  return { headers, rest: "" };
}

/** 読めなかった雛形の中身を、エビデンスで切り分けられるよう1行に縮めて返す（大きさ・先頭・見出しのあとの残り）。 */
function describeBody(bytes: Buffer): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  const sjis = (() => { try { return new TextDecoder("shift_jis", { fatal: true }).decode(bytes); } catch { return ""; } })();
  const shown = (sjis && !text.includes("商品ID") ? sjis : text).replace(/\s+/g, " ");
  const head = shown.slice(0, 160);
  const nl = shown.length > 160 ? `…（全体の末尾: ${shown.slice(-200)}）` : "";
  return `${bytes.length} バイト。先頭: ${head}${nl}`;
}

function decodeTemplate(bytes: Buffer): string[] | null {
  for (const encoding of ["utf-8", "shift_jis"]) {
    try {
      const decoded = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      const parsed = readHeader(decoded);
      // 雛形は見出しの1行だけ。開発環境（デバッグモード）では、見出しを出したあとに画面の側が自分のエラー画面（HTML）を同じ応答の末尾へ足すことがある
      // （2026-11-16 の取り直し2回も同じ中身。雛形の見出しは欠けていない）。見出しのあとの残りが HTML のエラー画面だけなら、見出しは読む
      const 残りがエラー画面だけ = /<html[\s\S]*<\/html>/i.test(parsed.rest);
      if ((parsed.rest.trim() === "" || 残りがエラー画面だけ) && parsed.headers.includes("商品ID") && parsed.headers.includes("商品コード"))
        return parsed.headers;
    } catch { /* UTF-8 でなければ画面の SJIS-win 雛形を試す */ }
  }
  return null;
}

/** 正本どおり、管理画面の雛形を毎回ダウンロードして全列・列順を確定する。 */
export async function downloadGoodsCsvTemplate(page: Page): Promise<GoodsCsvTemplate> {
  await page.goto(adminUrl("/product/product_goods_csv_upload"));
  const button = page.locator("#download-template-button");
  let body: Buffer;
  try {
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      button.click({ timeout: 30_000 }),
    ]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    body = Buffer.concat(chunks);
  } catch (e) {
    // 開発環境では、取込履歴の表が長い画面で「雛形ファイルダウンロード」の上にほかの要素が重なり続け、押せないことがあった（2026-11-12・F02-02 7件）。
    // そのときは、同じリンク先（画面に出ている href）を、同じログインのまま取りに行く（雛形を毎回画面から取ることは変えない）
    const href = await button.getAttribute("href");
    if (!href) throw e;
    const res = await page.request.get(href, { timeout: 60_000 });
    if (!res.ok()) throw new Error(`グッズ商品 CSV 雛形を、画面のリンク先から取れない（応答 ${res.status()}。押せなかった理由: ${(e as Error).message.split("\n")[0]}）`);
    body = await res.body();
  }
  // 2026-11-13 14:16〜14:24 に、雛形が「応答 200・application/octet-stream・product_goods.csv」で届いたのに読めない回が続いた（M07-03・M05-01 で約30件。
  // 14:25 からは開発環境が応答 500 を返した）。アプリの雛形の作り（GoodsCsvController::csvTemplate）は変わっていない。
  // 中身を残していなかったので切り分けられなかった。読めなければ同じリンク先を同じログインのまま取り直し（最大2回、間に10秒）、
  // それでも読めなければ、届いた中身の大きさ・先頭・末尾をエラーに書いて止める（雛形を毎回画面から取ることは変えない）。
  let headers = decodeTemplate(body);
  const 試した: string[] = [`画面のボタン: ${describeBody(body)}`];
  for (let k = 0; !headers && k < 2; k++) {
    await page.waitForTimeout(10_000);
    const href = await button.getAttribute("href");
    if (!href) break;
    const res = await page.request.get(href, { timeout: 60_000 });
    body = await res.body();
    試した.push(`取り直し${k + 1}: 応答 ${res.status()}・${res.headers()["content-type"] ?? "形式なし"}・${describeBody(body)}`);
    if (res.ok()) headers = decodeTemplate(body);
  }
  if (!headers) throw new Error(`画面からダウンロードしたグッズ商品 CSV 雛形を読み取れない（${試した.join("／")}）`);
  const columns = await page.locator("table.table-striped.table-bordered:not(#csv_import_history_table) tbody tr").evaluateAll((rows) => rows.map((row) => {
    const cells = row.querySelectorAll("td");
    if (cells.length !== 2) throw new Error("グッズ商品 CSV の画面列定義を読めない");
    return {
      label: [...cells[0].childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? "").join("").trim(),
      description: cells[1].textContent?.trim() ?? "",
      required: cells[0].querySelector(".badge") !== null,
    };
  }));
  expect(headers, "ダウンロードした雛形の列名と画面のCSV形式・列順が一致").toEqual(columns.map((c) => c.label));
  if (headers.length !== new Set(headers).size) throw new Error("グッズ商品 CSV 雛形に重複列がある");
  return { headers, columns };
}

/** 日本語の言語 ID を商品検索画面の選択肢から読む。 */
export async function readJapaneseLanguageId(page: Page): Promise<string> {
  await page.goto(adminUrl("/product"));
  const choices = await page.locator('input[name^="admin_search_product[language]"]').evaluateAll((inputs) => inputs.map((node) => {
    const input = node as HTMLInputElement;
    return { id: input.value, label: input.labels?.item(0)?.textContent?.trim() ?? "" };
  }));
  const matches = choices.filter((choice) => choice.label === "日本語" && /^\d+$/.test(choice.id));
  if (matches.length !== 1) throw new Error(`日本語の言語 ID を画面から一意に読めない: ${JSON.stringify(choices)}`);
  return matches[0].id;
}

/** グッズ直下の既存カテゴリだけを選ぶ。無い場合に推測 ID や新規カテゴリは補わない。 */
export async function readExistingGoodsChildCategoryId(page: Page): Promise<string> {
  await page.goto(adminUrl("/product/category"));
  const goods = goodsRootCategoryLink(page);
  await expect(goods, "グッズ親カテゴリ（番号2）が画面に1件ある").toHaveCount(1);
  const goodsName = /^ID:\d+\s+(.+)\s+\(\d+\)$/.exec(((await goods.innerText()) ?? "").replace(/\s+/g, " ").trim())?.[1];
  if (!goodsName) throw new Error("グッズ親カテゴリの名前を画面から読めない");
  await goods.click();
  await expectOnGoodsRootCategoryPage(page, goodsName);
  const children = page.locator('li.sortable-item[data-id][id^="ex-category-"]');
  if (await children.count() === 0) throw new Error("グッズ配下の既存カテゴリが画面に無い");
  // 一覧は並び順の降順で、先頭はいちばん新しく足されたカテゴリになる。開発環境では、ほかの試験（M03-11 の削除の試験）が
  // 番号2の下に作った「削除試験親-036」（ID 3259。英語名を空にしたもの）が先頭になり、そのカテゴリを指定したグッズ商品CSV登録が
  // システムエラー（応答 500）になった（2026-11-12〜13 の F06-06・F02-01・F02-03 ほか。同じ時間帯に番号2そのものを指定した取込は通っている）。
  // そこで、試験が足したカテゴリではなく、もとから登録されているカテゴリ（番号のいちばん小さいもの。編集中の印の無いもの）を使う。
  const rows = await children.evaluateAll((items) => items.map((li) => ({
    id: (li as HTMLElement).dataset.id ?? "",
    editing: li.querySelector(".badge") !== null, // 編集中の印（pages/admin/category.ts の rowValues と同じ読み方）
  })));
  const usable = rows.filter((r) => /^\d+$/.test(r.id) && !r.editing).sort((a, b) => Number(a.id) - Number(b.id));
  if (usable.length === 0) throw new Error(`グッズ子カテゴリの ID を画面から読めない（${JSON.stringify(rows.slice(0, 5))}）`);
  return usable[0].id;
}

/** 購入グループは CSV 取込の照合キーである日本語名称を画面から読む。 */
export async function readExistingSellGroupName(page: Page): Promise<string> {
  await page.goto(adminUrl("/product/sell_group"));
  const names = (await page.locator(".sell-group-master-list tbody tr td:first-child a").allInnerTexts())
    .map((name) => name.trim()).filter(Boolean);
  if (names.length === 0) throw new Error("既存の購入グループ名称を管理画面から読めない");
  return names[0];
}

/** CSV形式欄の「1:公開」等を読み、公開に対応する値を決める。 */
export function publishedValue(template: GoodsCsvTemplate, columnName: string): string {
  const description = template.columns.find((column) => column.label === columnName)?.description;
  if (!description) throw new Error(`${columnName} の公開状態の説明が画面に無い`);
  const entries = [...description.matchAll(/(\d+)\s*:\s*([^\d:]+)/g)]
    .map((match) => ({ value: match[1], label: match[2].trim() }));
  const matches = entries.filter((entry) => entry.label === "公開");
  if (matches.length !== 1) throw new Error(`${columnName} の公開値を画面から一意に読めない: ${description}`);
  return matches[0].value;
}

function csvLine(values: string[]): string {
  return values.map((value) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value).join(",");
}

/** 指定値以外の列は空にする。商品IDは新規行では空、明示した更新行では採番済みIDを要求する。 */
export function buildGoodsCsv(template: GoodsCsvTemplate, values: Record<string, string>, mode?: "create" | "update"): Buffer;
export function buildGoodsCsv(template: GoodsCsvTemplate, values: Record<string, string>[], mode?: "create" | "update"): Buffer;
export function buildGoodsCsv(
  template: GoodsCsvTemplate,
  values: Record<string, string> | Record<string, string>[],
  mode: "create" | "update" = "create",
): Buffer {
  const rows = Array.isArray(values) ? values : [values];
  if (rows.length === 0) throw new Error("グッズ商品 CSV のデータ行が無い");
  const labels = new Set(template.headers);
  const csvRows: string[] = [];
  for (const values of rows) {
    for (const key of Object.keys(values)) if (!labels.has(key)) throw new Error(`雛形に正本指定列「${key}」が無い`);
    for (const column of template.columns) {
      if (column.required && !values[column.label]) throw new Error(`正本に値がない必須列「${column.label}」を推測できない`);
    }
    for (const key of ["言語(ID)", "商品公開ステータス", "支店の商品公開ステータス", "サイズ", "重量", "基準価格", "販売価格", "買取価格", "原価単価"])
      if (!/^\d+$/.test(values[key] ?? "")) throw new Error(`${key} は正本指定の非負整数か画面で得た数値 ID でなければならない`);
    // 商品カテゴリ(ID) はカンマ区切りで複数指定できる（アプリ: ColumnDefinitions::productCategoryIdList が複数値の列。BaseCsvColumn が「,」で分ける）。
    // F05-03 の121商品を5つのカテゴリに入れる取込が、ここで「非負整数でない」と止まっていた（2026-11-13 の開発環境の流し）
    if (!/^\d+(,\d+)*$/.test(values["商品カテゴリ(ID)"] ?? "")) throw new Error("商品カテゴリ(ID) は正本指定の非負整数か画面で得た数値 ID（カンマ区切りで複数可）でなければならない");
    if (mode === "create" && values["商品ID"] !== "") throw new Error("新規行の商品IDは正本どおり空にする");
    if (mode === "update" && !/^\d+$/.test(values["商品ID"] ?? ""))
      throw new Error("更新行の商品IDは画面で控えた数値IDでなければならない");
    if (values["部門ID"] !== "" && !/^\d+$/.test(values["部門ID"] ?? ""))
      throw new Error("部門IDは正本指定の空欄か画面で控えた数値 ID でなければならない");
    csvRows.push(csvLine(template.headers.map((header) => values[header] ?? "")));
  }
  return Buffer.from(`${csvLine(template.headers)}\n${csvRows.join("\n")}\n`, "utf8");
}

/**
 * waitMs を渡すと、取込の結果の画面へ移るまで最大その時間待つ（数千行の取込は保存の結果の既定の待ち時間を超えるため）。
 */
export async function uploadGoodsCsv(page: Page, csv: Buffer, name: string, waitMs = 180_000): Promise<void> {
  await page.goto(adminUrl("/product/product_goods_csv_upload"));
  await page.waitForLoadState("load");
  await page.locator("#upload-form input[type=file]").setInputFiles({ name, mimeType: "text/csv", buffer: csv });
  // アプリの 7197222c86（2026-11-11「確認モーダルを追加」）から、「CSVファイルをアップロード」は確認モーダル
  // （#goodsProductCsvUploadConfirmModal）を出し、モーダルの「確定」（#goods-product-csv-upload-confirm）でフォームを送る。
  // 以前は「アップロード」を押すだけで送られる前提で、モーダルが出たまま送られず「保存の結果が表示されない」で止まっていた
  // （2026-11-12 開発環境の M07-03 のサプライ品の登録 27件ほか）。モーダルが出ない版（古い環境）でもそのまま進める。
  const modal = page.locator("#goodsProductCsvUploadConfirmModal");
  const navigated = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: waitMs }).then(() => "結果" as const);
  const confirmShown = modal.waitFor({ state: "visible", timeout: waitMs }).then(() => "確認" as const);
  navigated.catch(() => undefined);
  confirmShown.catch(() => undefined);
  await page.locator("#upload-button").click();
  if ((await Promise.race([navigated, confirmShown])) === "確認") {
    await page.locator("#goods-product-csv-upload-confirm").click();
    await navigated;
  }
  await page.waitForLoadState("load");
}
