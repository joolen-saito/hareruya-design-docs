/**
 * A02-05 更新商品規格取得API のシード（2026-12-04 足した）。正本: cases/A02-05_seed_data.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。記録: review/A02-05_progress_2026-12-04.md
 *
 * 作り方: seeds/a02-builder.ts の 商品を作る（グッズ商品CSV登録 → カード指定 → 規格を足す → 入庫して承認 → 画像の行を DB に足す）を使い、
 * 最後に、画面で指定できない商品・商品規格の更新日時を E2E の行だけ DB に書く（依頼者決定 2026-11-10。db/a02_05.ts）。
 *
 * シードでの解釈（記録にも書く）:
 * - S-A02-05-ENV の在庫参照店舗・業務時刻帯は共有の設定なので書き換えない（シード表も共有の開発環境では行わないと定める）。開発環境の値のまま流し、
 *   006 で応答の在庫・更新日時が DB の店舗ID 1 の在庫・日本時間の日時と一致するかで確かめる。
 * - S-A02-05-REF の最上位カテゴリ「A02-05カテゴリ」は作らない（最上位のカテゴリを作るのは判断待ち。2026-11-14）。グッズ商品CSV登録の取込が付ける
 *   グッズのカテゴリ（開発環境の既存のカテゴリ）を〔カテゴリID-A0205-共有〕に読み替える。略称タグ「A02」・カードセット「A205」は、
 *   決まった印（-E2E）を付けて1度だけ作り使い回す（マスタは作ってよい。2026-11-14）。固定のマスタ（店舗ID 1・公開/非公開・言語EN・カード状態NM/SP）は DB で確かめるだけ。
 * - 商品コード・カード名には実行の印を付ける（コードは a02-builder の形「<正本のコード>-<規格の印>-<実行の印>」）。
 * - 件数を見るケース（003・014〜019）の日付は、開発環境にほかの方の商品・商品規格の更新日時が無い日へ読み替える（読み替えた日付は 日付の読み替え）。
 *   シード表の「試験DB内の他の商品・商品規格が…の更新日時を持つ場合は…期間外にし」は、ほかの方の行を書き換えることになるので行わない。
 *   前の実行で作った A02-05 の行（E2E の行）が同じ日にあれば、期間の外（2000-01-01）へ移す。作ったあと、ほかの行が0件であることを DB で確かめる。
 * - 015 の商品ID 905015001 などの決まった番号は、画面が振る番号に読み替える。カテゴリの関連付けと規格の言語・カード状態は、取込と画面では
 *   必須なので、作ったあと E2E の行だけ DB で外す。
 * - 商品画像・規格画像は、決まったファイル名で画面から置けない（グッズ商品CSVの規格画像は日本語の規格だけに付く）ので、画像の行を DB に足す（A02-01 と同じ）。
 */
import { Browser } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import * as db from "../db/a02_05";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { 商品を削除する } from "../pages/admin/a02_setup";
import { カードを登録する, カード詳細IDs } from "../pages/admin/m14_card";
import { カードセットを用意する } from "../pages/admin/m14_05_card_csv_upload";
import { readGoodsRootCategoryId } from "../pages/admin/m03_23_seed_products";
import { ShortTagPage } from "../pages/admin/short_tag";
import { 商品を作る, 商品の定め, 規格の定め } from "./a02-builder";

/** 件数を見るケースの日付の読み替え（正本の日付 → 開発環境で使う日付）。ほかの方の更新日時が無い 2001〜2002 年の同じ月日 */
export const 日付の読み替え: Record<string, string> = {
  "2025-08-01": "2001-08-01", "2025-08-02": "2001-08-02", "2025-08-03": "2001-08-03",
  "2025-11-14": "2001-11-14", "2025-11-15": "2001-11-15", "2025-12-16": "2001-12-16", "2025-12-17": "2001-12-17",
  "2026-02-18": "2002-02-18", "2026-02-19": "2002-02-19",
};
/** 正本の日付を、開発環境で使う日付にする（読み替えの無い日付はそのまま） */
export const 使う日付 = (正本の日付: string): string => 日付の読み替え[正本の日付] ?? 正本の日付;

const カードセット名 = rcFixed("A02-05 Cardset");
const カードセット略称 = rcFixed("A205");
const 略称タグ名 = rcFixed("A02");

/** シードが作った商品（ケースから引く）。商品コードは実際の値（実行の印つき） */
export type A0205で作った = { 商品ID: string; 規格: Record<string, { 規格ID: string; 商品コード: string }> };
const 作った = new Map<string, A0205で作った>();
export function A0205の(seedId: string): A0205で作った {
  const v = 作った.get(seedId);
  if (!v) throw new Error(`${seedId} はまだ作っていない`);
  return v;
}
/** a02-builder の商品コードの形（<呼び名の頭><商品の印>-<規格の印 または 1>-<実行の印>） */
const 実際のコード = (頭: string, 規格の印: string) => rc(`${頭}-${規格の印 || "1"}`);

defineSeed("S-A02-05-ENV", async ({ browser }) => {
  const issue = (m: string) => reportSeedIssue("S-A02-05-ENV", m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const r = await page.goto(`${BASE_URL}/`, { timeout: 120_000 });
    if (!r || r.status() !== 200) throw new Error(`S-A02-05-ENV: 結合試験環境のトップ画面が開けない（状態 ${r?.status()}）`);
  });
  issue("在庫参照店舗（店舗ID 1）・業務時刻帯（日本時間）は共有のアプリケーション設定なので書き換えず、開発環境の値のまま流した（シード表も共有の開発環境では行わないと定める）。" +
    "トップ画面が開けることで、アプリが起動していることを確かめた。在庫と更新日時の扱いは 006 で DB と比べる");
});

defineSeed("S-A02-05-REF", async ({ browser, notes }) => {
  const issue = (m: string) => reportSeedIssue("S-A02-05-REF", m);
  const 違い = db.参照マスタの違い();
  if (違い.length) throw new Error(`S-A02-05-REF: 固定のマスタがシード表の値と違う: ${違い.join("・")}`);
  const カテゴリ = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const id = await readGoodsRootCategoryId(page);
    // 略称タグ（あれば使い、無ければ登録）
    if (db.略称タグの番号(略称タグ名).length === 0) {
      const p = new ShortTagPage(page);
      await p.openNew();
      await p.register({ 名称: 略称タグ名, 並び順: "1", アルファベット順: false }, `S-A02-05-REF: 略称タグ「${略称タグ名}」の登録`);
      issue(`略称タグ「${略称タグ名}」を登録した（並び順は正本が「任意」なので 1。決まった印を付けて1度だけ作る）`);
    }
    // カードセット（あれば使い、無ければ登録）
    const made = await カードセットを用意する(page, カードセット名, カードセット略称, "S-A02-05-REF");
    if (made.length || db.カードセットの番号(カードセット略称).length === 1) issue(`カードセット「${カードセット名}」（略称 ${カードセット略称}・リリース日 2026-01-01）を使う（決まった印を付けて1度だけ作る）`);
    return id;
  });
  const 略称タグ = db.略称タグの番号(略称タグ名);
  const セット = db.カードセットの番号(カードセット略称);
  if (略称タグ.length !== 1) throw new Error(`S-A02-05-REF: 略称タグ「${略称タグ名}」が ${略称タグ.length} 件（1件のはず）`);
  if (セット.length !== 1) throw new Error(`S-A02-05-REF: 略称 ${カードセット略称} のカードセットが ${セット.length} 件（1件のはず）`);
  notes.set("〔カテゴリID-A0205-共有〕", カテゴリ);
  notes.set("〔保管コードID-A0205-共有〕", 略称タグ[0]);
  notes.set("〔カードセットID-A0205-共有〕", セット[0]);
  issue(`カテゴリ「A02-05カテゴリ」は最上位のカテゴリになるので作らず（判断待ち 2026-11-14）、グッズ商品CSV登録が付けるグッズのカテゴリ（カテゴリID ${カテゴリ}）に読み替えた。` +
    "店舗ID 1・公開/非公開ステータス・言語EN・カード状態NM/SP は DB で確かめた（書き換えない）");
});

type 日時の定め = { 商品: string; 規格: string };
type A0205の定め = {
  /** 正本の商品規格コード（例 A0205-BASE-001） */
  コード: string;
  /** 商品の定め（a02-builder）。印は "" */
  商品: Omit<商品の定め, "印">;
  /** 更新日時（+09:00 の日時の文字。読み替え後の値） */
  日時: 日時の定め | ((規格の印: string) => 日時の定め);
  /** 呼び名の番号（〔商品ID-A0205-{番号}〕〔商品規格ID-A0205-{番号}{規格の印}〕） */
  番号: string;
  /** 件数を確かめる期間（読み替え後の日付。両端を含む） */
  期間?: [string, string];
  /** 作ったあと（日時を書く前）にすること */
  あと?: (x: A0205で作った, issue: (m: string) => void) => void;
  /** 日時を書いたあと、商品を画面で削除する（018） */
  削除?: boolean;
};

async function 作る(browser: Browser, seedId: string, d: A0205の定め, notes: Notes): Promise<A0205で作った> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  if (d.期間) {
    const n = db.前の実行の行を期間外へ(seedId, d.期間[0], d.期間[1]);
    if (n) issue(`前の実行で作った A02-05 の商品・商品規格 ${n} 件の更新日時が ${d.期間[0]}〜${d.期間[1]} にあったので、期間の外（2000-01-01）へ移した（E2E の行だけ）`);
  }
  const r = await 商品を作る(browser, seedId, d.コード, { 印: "", ...d.商品 }, notes);
  const x: A0205で作った = { 商品ID: r.商品ID, 規格: {} };
  for (const k of d.商品.規格) x.規格[k.印] = { 規格ID: r.規格ID[k.印], 商品コード: 実際のコード(d.コード, k.印) };
  d.あと?.(x, issue);
  // 更新日時（画面で指定できない。E2E の行だけ）
  const 日時 = (印: string) => (typeof d.日時 === "function" ? d.日時(印) : d.日時);
  const 商品の日時 = 日時(d.商品.規格[0].印).商品;
  for (const k of d.商品.規格) db.規格の更新日時を書く(`${seedId}: ${x.規格[k.印].商品コード} の商品規格更新日時`, [x.規格[k.印].規格ID], 日時(k.印).規格);
  db.商品の更新日時を書く(`${seedId}: 商品ID ${x.商品ID} の商品更新日時`, x.商品ID, 商品の日時);
  issue(`商品規格更新日時・商品更新日時は画面で指定できないので、E2E の行だけ DB で書いた（${d.商品.規格.map((k) => `${x.規格[k.印].商品コード}: 規格 ${日時(k.印).規格}`).join("・")}・商品 ${商品の日時}）`);
  if (d.削除) {
    await withAdminSession(browser, SETUP_ADMIN, (page) => 商品を削除する(page, x.商品ID, `${seedId}: 商品ID ${x.商品ID} の削除`));
    issue(`商品ID ${x.商品ID} は、更新日時を書いたあと、商品登録編集の「削除」で削除した（シード表の「完全に削除」。商品と商品規格が DB から無くなったことを確かめた）`);
  }
  if (d.期間) {
    const n = db.期間のほかの行の件数(d.期間[0], d.期間[1]);
    if (n.商品 || n.商品規格) throw new Error(`${seedId}: ${d.期間[0]}〜${d.期間[1]} に、このシードのほかに更新日時を持つ商品 ${n.商品} 件・商品規格 ${n.商品規格} 件がある（0件のはず）`);
    issue(`${d.期間[0]}〜${d.期間[1]} に更新日時を持つ商品・商品規格は、この実行で作った行のほかに無いことを DB で確かめた`);
  }
  // 呼び名（シード表が定めるものだけ）
  const 文 = getSeed(seedId)["状態・属性"] + getSeed(seedId).投入方法;
  const 控える = (l: string, v: string) => { if (文.includes(l)) notes.set(l, v); };
  控える(`〔商品ID-A0205-${d.番号}〕`, x.商品ID);
  for (const k of d.商品.規格) 控える(`〔商品規格ID-A0205-${d.番号}${k.印}〕`, x.規格[k.印].規格ID);
  if (d.商品.カード) 控える(`〔カード詳細ID-A0205-${d.番号}〕`, d.商品.カード.カード詳細ID);
  作った.set(seedId, x);
  return x;
}

/** カードを1枚（詳細情報1件・カードセット A205）登録して、紐付けに渡す形で返す */
async function A205のカード(browser: Browser, seedId: string, 英名: string): Promise<{ カードID: string; カード詳細ID: string; カード名: string }> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const カード名 = rc(英名);
    const カードID = await カードを登録する(page, { カード名英: カード名, 点数で見たマナ: "0", 詳細: { カードセット: カードセット名 } }, `${seedId}: カードの登録`, issue);
    const ids = await カード詳細IDs(page);
    if (ids.length !== 1) throw new Error(`${seedId}: 登録したカード（カードID ${カードID}）のカード詳細が ${ids.length} 件（1件のはず）`);
    issue(`カード「${カード名}」（詳細情報1件・カードセット「${カードセット名}」・レアリティ等は選択肢の先頭）をカード詳細(登録)画面で登録した`);
    return { カードID, カード詳細ID: ids[0], カード名 };
  });
}

const 規格 = (印: string, o: Partial<規格の定め> = {}): 規格の定め => ({ 印, 言語: "日本語", 状態: "NM", 価格: "6000", 在庫: 0, ...o });

// ---- 001・002・005・006（基本の商品。2025-07-15。件数は見ないので読み替えない） ----
for (const no of ["001", "002", "005", "006"]) {
  const seedId = `S-A02-05-BASE-${no}`;
  defineSeed(seedId, { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
    const s = getSeed(seedId);
    for (const w of [`A0205-BASE-${no}`, "A02-05商品", "A02-05 Product", "A02-05説明", "A02-05 Description", `img/goods/L/a0205-base-${no}.jpg`, "在庫=7", "言語ID=2",
      "商品規格更新日時=2025-07-15 12:00:00+09:00", "商品更新日時=2024-01-01 12:00:00+09:00"]) {
      if (!(s["状態・属性"] + s.投入方法).includes(w)) throw new Error(`${seedId}: シード表に「${w}」が無い`);
    }
    const カード = await A205のカード(browser, seedId, `A0205-BASE-${no} Card`);
    await 作る(browser, seedId, {
      コード: `A0205-BASE-${no}`, 番号: no,
      商品: {
        商品名日: "A02-05商品", 商品名英: "A02-05 Product", カード,
        取込の値: { "商品説明(日)": "A02-05説明", "商品説明(英)": "A02-05 Description", "略称タグ(ID)": notes.get("〔保管コードID-A0205-共有〕") },
        規格: [規格("", { 言語: "英語", 在庫: 7, 規格画像: [{ ファイル名: `img/goods/L/a0205-base-${no}.jpg`, 順位: 1 }] })],
      },
      日時: { 商品: "2024-01-01 12:00:00+09", 規格: "2025-07-15 12:00:00+09" },
    }, notes);
  });
}

// ---- 003（境界。2025-08-02 → 2001-08-02） ----
defineSeed("S-A02-05-BOUNDARY-003", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const seedId = "S-A02-05-BOUNDARY-003";
  const D = 使う日付("2025-08-02"), 前 = 使う日付("2025-08-01"), 後 = 使う日付("2025-08-03");
  const 組: [string, string, 日時の定め][] = [
    ["A0205-PSTART-003", "A", { 商品: `${D} 00:00:00+09`, 規格: "2024-01-01 00:00:00+09" }],
    ["A0205-CEND-003", "B", { 商品: "2024-01-01 00:00:00+09", 規格: `${D} 23:59:59+09` }],
    ["A0205-BEFORE-003", "C", { 商品: `${前} 23:59:59+09`, 規格: `${前} 23:59:59+09` }],
    ["A0205-AFTER-003", "D", { 商品: `${後} 00:00:00+09`, 規格: `${後} 00:00:00+09` }],
  ];
  const s = getSeed(seedId);
  for (const [c] of 組) if (!(s["状態・属性"] + s.投入方法).includes(c)) throw new Error(`${seedId}: シード表に「${c}」が無い`);
  for (const [i, [コード, 印, 日時]] of 組.entries()) {
    const x = await 作る(browser, seedId, {
      コード, 番号: `003${印}`, 商品: { 商品名日: `A0205-003${印}商品`, 商品名英: `A0205-003${印} Item`, カード: null, 規格: [規格("")] }, 日時,
      期間: i === 組.length - 1 ? [前, 後] : undefined,
    }, notes);
    作った.set(`${seedId}#${印}`, x);
  }
  reportSeedIssue(seedId, `日付 2025-08-01〜03 は、開発環境にほかの方の更新日時がある日なので ${前}〜${後} に読み替えた。商品名は正本が「任意」なので A0205-003A商品 などにした`);
});

// ---- 007（画像3件。2025-10-01。件数は見ないので読み替えない） ----
defineSeed("S-A02-05-IMAGE-007", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  await 作る(browser, "S-A02-05-IMAGE-007", {
    コード: "A0205-IMAGE-007", 番号: "007",
    商品: {
      商品名日: "A0205-007商品", 商品名英: "A0205-007 Item", カード: null,
      規格: [規格("", { 規格画像: [
        { ファイル名: "img/goods/L/a0205-1-007.jpg", 順位: 1 }, { ファイル名: "img/goods/L/a0205-1-007.jpg", 順位: 2 }, { ファイル名: "img/goods/L/a0205-2-007.jpg", 順位: 3 },
      ] })],
    },
    日時: { 商品: "2024-01-01 12:00:00+09", 規格: "2025-10-01 12:00:00+09" },
  }, notes);
  reportSeedIssue("S-A02-05-IMAGE-007", "商品画像3件（a0205-1-007.jpg を2件・a0205-2-007.jpg を1件）と規格への関連付けは、画像の行を DB に足した（画面とCSVは同じファイル名の画像を1件にまとめる。シード表のとおり）");
});

// ---- 008（期間の外。2098-12-31。2099年1月は0件） ----
defineSeed("S-A02-05-EMPTY-008", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  await 作る(browser, "S-A02-05-EMPTY-008", {
    コード: "A0205-EMPTY-008", 番号: "008", 商品: { 商品名日: "A0205-008商品", 商品名英: "A0205-008 Item", カード: null, 規格: [規格("")] },
    日時: { 商品: "2098-12-31 23:59:59+09", 規格: "2098-12-31 23:59:59+09" }, 期間: ["2099-01-01", "2099-01-31"],
  }, notes);
});

// ---- 014（カテゴリ。2025-11-14 → 2001-11-14） ----
defineSeed("S-A02-05-CATEGORY-014", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const D = 使う日付("2025-11-14");
  await 作る(browser, "S-A02-05-CATEGORY-014", {
    コード: "A0205-CATEGORY-014", 番号: "014", 商品: { 商品名日: "A0205-014商品", 商品名英: "A0205-014 Item", カード: null, 規格: [規格("")] },
    日時: { 商品: "2024-01-01 12:00:00+09", 規格: `${D} 12:00:00+09` }, 期間: [D, D],
    あと: (x) => {
      const c = db.商品のカテゴリ(x.商品ID);
      if (c.length !== 1 || c[0].ID !== notes.get("〔カテゴリID-A0205-共有〕")) throw new Error(`S-A02-05-CATEGORY-014: 商品 ${x.商品ID} のカテゴリが ${JSON.stringify(c)}（〔カテゴリID-A0205-共有〕の1件のはず）`);
    },
  }, notes);
  reportSeedIssue("S-A02-05-CATEGORY-014", `日付 2025-11-14 は、開発環境にほかの方の更新日時がある日なので ${D} に読み替えた`);
});

// ---- 015（未設定ばかり。2025-11-15 → 2001-11-15） ----
defineSeed("S-A02-05-NOSET-015", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const seedId = "S-A02-05-NOSET-015";
  const D = 使う日付("2025-11-15");
  await 作る(browser, seedId, {
    コード: "A0205-NOSET-015", 番号: "015", 商品: { 商品名日: "A0205-015商品", 商品名英: "A0205-015 Item", カード: null, 規格: [規格("")] },
    日時: { 商品: "2024-01-01 12:00:00+09", 規格: `${D} 12:00:00+09` }, 期間: [D, D],
    あと: (x, issue) => {
      const n = db.商品のカテゴリを外す(`${seedId}: カテゴリの関連付けを外す`, x.商品ID);
      db.規格の言語と状態を外す(`${seedId}: 言語・カード状態を外す`, x.規格[""].規格ID);
      issue(`商品ID 905015001 などの決まった番号は、画面が振る番号（商品ID ${x.商品ID}・商品規格ID ${x.規格[""].規格ID}）に読み替えた。` +
        `商品カテゴリ（${n} 件）と規格の言語・カード状態は取込と画面では必須なので、作ったあと E2E の行だけ DB で外した（シード表は DB シードで作らないと定める）。保管コード・カード・画像は付けていない`);
    },
  }, notes);
});

// ---- 016（NM・SP の2規格。2025-12-16 → 2001-12-16） ----
defineSeed("S-A02-05-TWOCLASS-016", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const D = 使う日付("2025-12-16");
  const カード = await A205のカード(browser, "S-A02-05-TWOCLASS-016", "A0205-TWOCLASS-016 Card");
  await 作る(browser, "S-A02-05-TWOCLASS-016", {
    コード: "A0205-TWOCLASS-016", 番号: "016",
    商品: { 商品名日: "A0205-016商品", 商品名英: "A0205-016 Item", カード, 規格: [規格("NM", { 言語: "英語" }), 規格("SP", { 言語: "英語", 状態: "SP" })] },
    日時: { 商品: "2024-01-01 12:00:00+09", 規格: `${D} 12:00:00+09` }, 期間: [D, D],
  }, notes);
  reportSeedIssue("S-A02-05-TWOCLASS-016", `日付 2025-12-16 は、開発環境にほかの方の更新日時がある日なので ${D} に読み替えた`);
});

// ---- 017（在庫0。2025-12-17 → 2001-12-17） ----
defineSeed("S-A02-05-STOCK0-017", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const D = 使う日付("2025-12-17");
  await 作る(browser, "S-A02-05-STOCK0-017", {
    コード: "A0205-STOCK0-017", 番号: "017", 商品: { 商品名日: "A0205-017商品", 商品名英: "A0205-017 Item", カード: null, 規格: [規格("")] },
    日時: { 商品: "2024-01-01 12:00:00+09", 規格: `${D} 12:00:00+09` }, 期間: [D, D],
  }, notes);
  reportSeedIssue("S-A02-05-STOCK0-017", `日付 2025-12-17 は、開発環境にほかの方の更新日時がある日なので ${D} に読み替えた`);
});

// ---- 018（商品を削除。2026-02-18 → 2002-02-18） ----
defineSeed("S-A02-05-CBPRODDEL-018", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const D = 使う日付("2026-02-18");
  await 作る(browser, "S-A02-05-CBPRODDEL-018", {
    コード: "A0205-CB018", 番号: "018", 商品: { 商品名日: "A0205-CB018商品", 商品名英: "A0205-CB018 Item", カード: null, 規格: [規格("")] },
    日時: { 商品: `${D} 12:30:00+09`, 規格: `${D} 12:00:00+09` }, 期間: [D, D], 削除: true,
  }, notes);
  reportSeedIssue("S-A02-05-CBPRODDEL-018", `日付 2026-02-18 は、開発環境にほかの方の更新日時がある日なので ${D} に読み替えた`);
});

// ---- 019（商品規格を削除済み。2026-02-19 → 2002-02-19） ----
defineSeed("S-A02-05-CBCLASSDEL-019", { needs: ["S-A02-05-ENV", "S-A02-05-REF"] }, async ({ browser, notes }) => {
  const D = 使う日付("2026-02-19");
  await 作る(browser, "S-A02-05-CBCLASSDEL-019", {
    コード: "A0205-CB019", 番号: "019",
    商品: { 商品名日: "A0205-CB019商品", 商品名英: "A0205-CB019 Item", カード: null, 規格: [規格("", { DBで削除済み: true })] },
    日時: { 商品: `${D} 12:30:00+09`, 規格: `${D} 12:00:00+09` }, 期間: [D, D],
  }, notes);
  reportSeedIssue("S-A02-05-CBCLASSDEL-019", `日付 2026-02-19 は、開発環境にほかの方の更新日時がある日なので ${D} に読み替えた`);
});
