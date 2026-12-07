/**
 * M03-38 商品公開CSV登録の追加のシード（2026-12-07。判断待ち4番・30番の依頼者決定「3-aはおすすめ」）。正本: cases/M03-38_seed_data.tsv
 *
 * 4番（006・007・045）: 正本の「商品公開CSV履歴0件」は全員の取込履歴を全件削除することになるので行わない（何も消さない）。
 *   ケースの中で、取込の前後の履歴（このファイル名のもの）を比べる（005・008 などと同じ読み替え。条件付き）。
 *   006 の「更新日時 2026-08-01 10:00」は画面で指定できないので、取込の前の値を控えて、取込の後と比べる。
 * 30番（041・042）: 正本の「「最新入荷アイテム」タグの商品はこの商品を除いて0件」は、ほかの方の商品のタグを外すことになるので行わない。
 *   代わりに、ケースのあいだだけ、タグID 1（本店TOPの最新入荷アイテム欄が使う固定のタグ）の「優先表示商品」にこの商品の商品コードを入れ、
 *   ケースの終わりに元の値へ戻して確かめる（lib/shared_restore.ts。1本だけで流す回）。
 *   管理者 m0338qb-admin は連携試験の管理者（S-M03-38-L-ADM）、支店の在庫は扱わない。本店の EC-CUBE 在庫2は、本店に所属する申請者・承認者で入庫して承認する。
 * 商品名・商品コードには実行の印を付ける。
 */
import { Browser, chromium, Page } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { タグの優先表示商品 } from "../db/m03_38_r";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { Notes } from "../lib/notes";
import { downloadGoodsCsvTemplate } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { findProductIdByName, goodsStatusValue, savePublishState, CsvFile } from "../pages/admin/m03_38_product_status_csv";
import { TagPage } from "../pages/admin/m03_13_tag";
import { タグを付けて商品を登録する } from "../pages/admin/f01_02_setup";
import { savePublishedClass } from "../pages/admin/f03_07_restock";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { expectNoProductCodes, readSupplyGoodsCategoryId, uploadGoodsLines } from "../pages/admin/m04_17_seed_ops";
import { StockListPage } from "../pages/admin/stock_edit";
import { 管理者を用意する, 人の, 入庫して承認する } from "./m04-21-q";
import { 単独の回か } from "./solo_guard";
import "./m03-38";
import "./m03-38-q";

// ---- 4番: 取込のシード（006・007・045） ----

const ファイル = new Map<string, CsvFile & { 内容: string }>();
/** シードが作った取込ファイルを、正本のファイル名で引く */
export function 追加の取込ファイル(name: string): CsvFile & { 内容: string } {
  const f = ファイル.get(name);
  if (!f) throw new Error(`${name} はシードがまだ作っていない`);
  return f;
}

type 品 = { 呼び名: string; 商品名: string; 価格: string; 状態: "公開" | "非公開"; コード?: string };

async function 取込用の商品を作る(browser: Browser, notes: Notes, seedId: string, p: 品): Promise<string> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const key = p.呼び名.replace(/^〔商品ID-M0338-|〕$/g, "");
  const code = rc(p.コード ?? `M0338-${key}`), name = rc(p.商品名);
  const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const template = await downloadGoodsCsvTemplate(page);
    const hide: Record<string, string> = p.状態 === "公開" ? {} : {
      "商品公開ステータス": goodsStatusValue(template, "商品公開ステータス", "非公開"),
      "支店の商品公開ステータス": goodsStatusValue(template, "支店の商品公開ステータス", "非公開"),
    };
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録（${code}）`, fileName: `${code}.csv`, categoryId: await readSupplyGoodsCategoryId(page),
      lines: [{ code, nameJp: name, nameEn: name }],
      common: { ...hide, "基準価格": p.価格, "販売価格": p.価格, "買取価格": p.価格, "原価単価": p.価格, "地域別販売制限": "0" },
      onWarning: issue,
    });
    return findProductIdByName(page, name, code);
  });
  notes.set(p.呼び名, id);
  issue(`${p.呼び名}（商品ID ${id}）: グッズ商品CSV登録で、商品名「${name}」・商品コード ${code}・基準/販売/買取/原価 ${p.価格}・${p.状態 === "公開" ? "全体1・支店1（公開・公開）" : "全体0・支店0（非公開・非公開）"}の商品を作った（商品名・商品コードは正本の値に実行の印を付けた）`);
  return id;
}

function 取込のシード(seedId: string, 品々: 品[], file: string, 行: [string, string, string][]): void {
  defineSeed(seedId, { needs: ["S-M03-38-ADM", "S-M03-38-CONFIG"] }, async ({ browser, notes, seed }) => {
    const ids: Record<string, string> = {};
    for (const p of 品々) ids[p.呼び名] = await 取込用の商品を作る(browser, notes, seed.シードID, p);
    const text = ["商品ID,商品公開ステータス,支店の商品公開ステータス", ...行.map(([l, a, b]) => `${ids[l]},${a},${b}`)].join("\n") + "\n";
    ファイル.set(file, { name: file, bytes: Buffer.from(text, "utf-8"), 内容: text });
    reportSeedIssue(seed.シードID, `${file} の内容（UTF-8・カンマ区切り・LF・BOM なし）: ${JSON.stringify(text)}`);
    reportSeedIssue(seed.シードID, "商品公開CSV履歴0件は、全員の取込履歴を全件削除することになるので行わない（何も消さない）。ケースの中で、取込の前後の履歴（このファイル名のもの）を比べる（判断待ち4番・2026-12-07 依頼者「3-aはおすすめ」）");
  });
}
const L = (s: string) => `〔商品ID-M0338-${s}〕`;
取込のシード("S-M03-38-IMPORT-006", [
  { 呼び名: L("006A"), 商品名: "公開CSV対象A", 価格: "1000", 状態: "非公開" },
  { 呼び名: L("006B"), 商品名: "公開CSV対象B", 価格: "2000", 状態: "公開" },
], "m03-38-valid-006.csv", [[L("006A"), "1", "1"], [L("006B"), "0", "0"]]);
取込のシード("S-M03-38-IMPORT-007", [
  { 呼び名: L("007A"), 商品名: "M03-38取込商品-007A", 価格: "100", 状態: "非公開" },
  { 呼び名: L("007B"), 商品名: "M03-38取込商品-007B", 価格: "100", 状態: "公開" },
], "m03-38-valid-007.csv", [[L("007A"), "1", "1"], [L("007B"), "0", "0"]]);
取込のシード("S-M03-38-DP-REPEAT-045", [
  { 呼び名: L("045"), 商品名: "DP-REPEAT-M0338-045-A", 価格: "100", 状態: "非公開", コード: "M0338-045-A" },
], "dp-m0338-045-repeat.csv", [[L("045"), "1", "1"]]);

// ---- 30番: 本店TOPの「最新入荷アイテム」（041・042） ----

/** 本店TOPの「最新入荷アイテム」欄が商品を取る固定のタグ */
export const 最新入荷のタグID = "1";

type 最新入荷の定め = { n: string; 呼び名: string; 商品名の正本: string; 英名の正本: string; 本店: "公開" | "非公開"; csv: { file: string; 値: [string, string] } };
const 最新入荷の定め群: 最新入荷の定め[] = [
  { n: "041", 呼び名: "001", 商品名の正本: "公開更新連携商品-M0338QB001", 英名の正本: "Publish Link M0338QB001", 本店: "非公開", csv: { file: "publish-update-qb001.csv", 値: ["1", "1"] } },
  { n: "042", 呼び名: "002", 商品名の正本: "公開更新連携商品-M0338QB002", 英名の正本: "Publish Link M0338QB002", 本店: "公開", csv: { file: "publish-update-qb002.csv", 値: ["0", "1"] } },
];
export type 最新入荷の商品 = { 商品ID: string; 商品コード: string; 商品名: string; csv: CsvFile & { 内容: string } };
const 最新入荷の控え = new Map<string, 最新入荷の商品>();
export function 最新入荷の商品(n: string): 最新入荷の商品 {
  const v = 最新入荷の控え.get(n);
  if (!v) throw new Error(`S-M03-38-QB-PROD-${n} をまだ作っていない`);
  return v;
}

async function タグの編集を開く(page: Page, タグID: string): Promise<TagPage> {
  const t = new TagPage(page);
  await t.openEdit(タグID);
  await t.openOtherSettings();
  return t;
}

let 戻し専用: Browser | null = null;
async function 戻し用のブラウザ(browser: Browser): Promise<Browser> {
  if (browser.isConnected()) return browser;
  if (!戻し専用 || !戻し専用.isConnected()) 戻し専用 = await chromium.launch();
  return 戻し専用;
}

/**
 * タグID 1 の「優先表示商品」の先頭に、ケースのあいだだけ 商品コード を置く（元の値は戻すために控え、lib/shared_restore.ts に登録する）。
 * 元の行は後ろに残す（ほかの方の設定を消さない）。戻したかは DB で、元の値と同じかを確かめる。
 */
export async function 優先表示商品にケースの間だけ置く(browser: Browser, 商品コード: string, what: string, note: (m: string) => void): Promise<void> {
  単独の回か(`${what}（タグID ${最新入荷のタグID} の優先表示商品の書き換え）`);
  const そろえ = (s: string) => s.replace(/\r\n?/g, "\n").trim();
  const 元のDB = タグの優先表示商品(最新入荷のタグID);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const t = await タグの編集を開く(page, 最新入荷のタグID);
    const 元 = (await t.inputValues()).優先表示商品;
    if (そろえ(元) !== そろえ(元のDB)) throw new Error(`${what}: 画面の優先表示商品と DB の値が違う（画面 ${そろえ(元).split("\n").length} 行・DB ${そろえ(元のDB).split("\n").length} 行）。書き換えない`);
    registerRestore(`タグID ${最新入荷のタグID} の優先表示商品`, { 元の行数: そろえ(元).split("\n").length },
      async () => withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => {
        p.setDefaultTimeout(60_000);
        await (await タグの編集を開く(p, 最新入荷のタグID)).register({ 優先表示商品: 元 }, `${what}（タグID ${最新入荷のタグID} の優先表示商品を元へ戻す）`);
      }),
      async () => そろえ(タグの優先表示商品(最新入荷のタグID)) === そろえ(元のDB));
    await t.register({ 優先表示商品: [商品コード, ...(そろえ(元) ? [元] : [])].join("\n") }, `${what}: タグID ${最新入荷のタグID} の優先表示商品の先頭に ${商品コード} を置く`);
  });
  const 後 = そろえ(タグの優先表示商品(最新入荷のタグID));
  if (後.split("\n")[0]?.trim() !== 商品コード) throw new Error(`${what}: 保存後の優先表示商品の先頭が ${商品コード} でない`);
  if (後 !== そろえ([商品コード, 元のDB].filter((x) => そろえ(x)).join("\n"))) throw new Error(`${what}: 保存後の優先表示商品の2行目以降が元の値と違う`);
  note(`タグID ${最新入荷のタグID}（最新入荷アイテム）の優先表示商品（元の値 ${そろえ(元のDB) ? `${そろえ(元のDB).split("\n").length} 行` : "空"}）の先頭に ${商品コード} を置いた（元の行は後ろに残した）。ケースの終わりに元の値へ戻し、DB で元の値と同じになったことを確かめる（判断待ち30番・2026-12-07 依頼者「3-aはおすすめ」）`);
}

for (const d of 最新入荷の定め群) {
  defineSeed(`S-M03-38-QB-PROD-${d.n}`, { needs: ["S-M03-38-L-ADM", "S-M03-38-QB-MASTER"] }, async ({ browser, seed, notes }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const code = rc(`M0338QB-${d.呼び名}`), name = rc(d.商品名の正本);
    const ap = 人の(`qm0338-${d.n}-ap`, `QM0338-${d.n}申請者`, `Passw0rd-QM0338${d.n}`);
    const ar = 人の(`qm0338-${d.n}-ar`, `QM0338-${d.n}承認者`, `Passw0rd-QM0338${d.n}`);
    let 商品ID = "", 本店名 = "";
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      本店名 = await new StockListPage(page).shopNameById("1");
      for (const p of [ap, ar]) await 管理者を用意する(page, p, "1");
      await expectNoProductCodes(page, [code], seed.シードID);
      await uploadGoodsLines(page, {
        what: `${seed.シードID} のグッズ商品CSV登録`, fileName: `${seed.シードID.toLowerCase()}-${Date.now()}.csv`, categoryId: notes.get("〔カテゴリID-M0338-QB〕"), onIssue: issue,
        lines: [{ 商品コード: code, 商品名: name, 基準価格: "1200", 販売価格: "1200", 買取価格: "500" }],
      });
      商品ID = await openProductEditByCode(page, code);
      const rows = await classRowsFromProductEdit(page, 商品ID);
      if (rows.length !== 1) throw new Error(`${code} の取込直後の商品規格が1件でない`);
      await savePublishedClass(page, { productId: 商品ID, classId: rows[0].商品規格ID }, `${name} の取り込みで作られた規格`, issue);
      await タグを付けて商品を登録する(page, 商品ID, notes.get("〔タグID-M0338-最新入荷〕"), null, `${seed.シードID}: ${code} に最新入荷アイテムのタグ`, issue);
    });
    notes.set(`〔商品ID-M0338-${d.呼び名}〕`, 商品ID);
    for (const p of [ap, ar]) await withAdminSession(browser, p.account, async () => undefined);
    await 入庫して承認する(browser, seed.シードID, { 店名: 本店名, code, 数: 2, 単価: 600, 申請者: ap, 承認者: ar }, issue);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      const found = await findProductIdByName(page, name, code);
      if (found !== 商品ID) throw new Error(`${seed.シードID}: 商品マスターの検索で見つかった商品ID ${found} が、登録した商品ID ${商品ID} と違う`);
      await savePublishState(page, 商品ID, { 商品公開ステータス: d.本店, 支店の商品公開ステータス: "公開" }, issue);
    });
    const text = `商品ID,商品公開ステータス,支店の商品公開ステータス\n${商品ID},${d.csv.値[0]},${d.csv.値[1]}\n`;
    最新入荷の控え.set(d.n, { 商品ID, 商品コード: code, 商品名: name, csv: { name: d.csv.file, bytes: Buffer.from(text, "utf-8"), 内容: text } });
    issue(`商品名「${name}」・商品コード ${code} は正本の値に実行の印を付けた（英名は正本の「${d.英名の正本}」でなく商品名と同じ値。ケースは英名を見ない）。グッズ・日本語・規格1件（公開）・タグは「最新入荷アイテム」のみ・基準/販売 1200・買取 500（原価単価はグッズCSVの部品の決まった値。ケースは見ない）。本店（${本店名}）の EC-CUBE 在庫2（仕入単価600。本店に所属する申請者が入庫し、別の承認者が承認）。本店=${d.本店}・支店=公開`);
    issue(`「最新入荷アイテム」タグの商品をこの商品だけにするのは、ほかの方の商品のタグを外すことになるので行わない。ケースのあいだだけ、タグID 1 の優先表示商品の先頭にこの商品を置く（ケースの中で行い、終わりに戻す）`);
    issue(`商品公開CSV「${d.csv.file}」は、見出し行と1行（商品ID ${商品ID}・商品公開ステータス=${d.csv.値[0]}・支店の商品公開ステータス=${d.csv.値[1]}）の UTF-8・LF・BOM なしで作った`);
  });
  defineSeed(`S-M03-38-QB-CSV-${d.n}`, { needs: [`S-M03-38-QB-PROD-${d.n}`] }, async ({ seed }) => {
    reportSeedIssue(seed.シードID, `商品公開CSV「${d.csv.file}」は、対応する商品のシード（S-M03-38-QB-PROD-${d.n}）が商品IDを控えたあとに作った`);
  });
}
