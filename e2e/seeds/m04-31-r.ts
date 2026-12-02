/**
 * M04-31 棚卸計画の見直し分（2026-12-02 依頼者「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」）のシード。正本: cases/M04-31_seed_data.tsv
 * 前は「シードの投入方法がDBへの直接の設定」で実施不可にしていたケース。共有の設定・人の行を書き換えずに、次のとおり画面で作る（E2E の行だけ DB に書く）。
 *
 * シードでの解釈（正本の外の補い。エビデンスの注記に出す）:
 * - 店舗A・店舗B は試験支店（1574）・本店（1）に読み替える（依頼者決定 2026-11-13。seeds/m04-31.ts の S-M04-31-BASES）。
 * - 商品は、標準の商品CSV登録が開発環境で新しい商品の行を HTTP 500 で断る（2026-12-02 に確かめた）ので、グッズ商品CSV登録で作る
 *   （1ケースの商品を1つのCSVで。商品公開ステータスは画面の説明の「公開」。カテゴリはグッズ）。グッズ商品CSV登録は全店舗・両在庫区分に在庫0の在庫の行を作る。
 * - 在庫数は、在庫変更CSV登録（入庫/その他・仕入単価1）を試験管理者A（m0431_admin_t）が登録し、別のメンバー「M04-31承認者（試験支店）」が承認して入れる
 *   （シード表は商品CSV登録の在庫数の列で入れる）。
 * - 棚卸計画は試験管理者Aが棚卸計画新規作成で登録し、棚卸詳細は棚卸商品CSV登録、棚卸数量は棚卸商品数量CSV登録、差異確認済みは棚卸在庫確認の差異確認のボタンで作る。
 * - 棚卸名・商品コード・商品名には実行の印を付ける（決め打ちの値は前の実行の残りに当たるため。lib/run_marker.ts）。
 * - 作成日（2026/10/10）は、試験環境の日付を2026/10/19 に固定する前提（S-M04-31-BASES）とあわせて、一覧の作成日の既定の範囲に入れるための値。
 *   日付を固定できないので作成日は書き換えず、実行日のまま（既定の範囲に入る）にする。作成日・更新日時そのものを確かめるケースだけ DB で書く。
 * - 在庫反映日（2026/10/12 15:30:00）: 在庫反映済みの状態は、差異確認がそろっていれば画面の在庫反映（実行）で作る（在庫反映日は実行日になる）。
 *   差異未確認のまま在庫反映済みの計画（114）は画面で作れないので、E2E の棚卸計画の在庫反映日だけ DB で入れる。
 */
import { Browser, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 計画を在庫反映済みにする } from "../db/m04_31_r";
import { planCountByName } from "../db/m04_31_inventory_plan";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { readGoodsRootCategoryId } from "../pages/admin/m04_13_setup";
import { 入庫して承認する } from "../pages/admin/m04_33_stock_in";
import {
  InventoryPlanEditPage, InventoryPlanListPage, InventoryPlanNewPage, pressDiffConfirm, pressReflectExecute, topMessages,
} from "../pages/admin/m04_31_inventory_plan";
import { 試験支店ID } from "../pages/admin/test_store";
import { Account } from "../lib/session";
import { ADMIN_NAME, M0431_ADMIN, M0431_NOEDIT, 棚卸名, 表示名 } from "./m04-31";
import { Actor, ensureActor } from "./m04-25";

/** 在庫の入庫を承認する別のメンバー（正本の外の補い。シード表は承認の手順を持たない） */
export const M0431R_APPROVER: Actor = { 名前: rcFixed("M04-31承認者（試験支店）"), account: { loginId: rcFixed("m0431r_apr").toLowerCase(), password: "Passw0rd!M0431apr" } };
const M0431_REGISTRANT: Actor = { 名前: ADMIN_NAME, account: M0431_ADMIN };
let approverReady = false;
async function 承認者を用意する(browser: Browser): Promise<void> {
  if (approverReady) return;
  await ensureActor(browser, M0431R_APPROVER, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID], email: "m0431r_apr@example.test" });
  approverReady = true;
}

/** 商品コード（M0431<番号><枝> に実行の印） */
export const コード = (番号: string, p: string): string => rc(`M0431${番号}${p}`);
/** 商品名（商品M0431<番号><枝> に実行の印） */
export const 商品名 = (番号: string, p: string): string => rc(`商品M0431${番号}${p}`);

export type 明細 = { p: string; 在庫: number; 棚卸?: number; 確認?: boolean; 販売価格?: string };
export type 計画定義 = {
  番号: string;
  枝?: string;
  /** 計画の店舗（既定は店舗A）。店舗Bの計画は詳細なし（137）だけ */
  店舗?: "店舗A" | "店舗B";
  /** 計画を登録する管理者（既定は試験管理者A） */
  登録者?: Account;
  備考?: string;
  明細: 明細[];
  /** 計画に入れない商品（店舗A・EC-CUBE の在庫） */
  計画外?: { p: string; 在庫: number }[];
  /** 在庫反映済みにする: 画面（在庫反映の実行）／DB（在庫反映日だけ入れる） */
  反映?: "画面" | "DB";
  /** 計画の登録のあとに、さらに入庫する数（現在庫を変える） */
  後の入庫?: Record<string, number>;
};

/** 登録した棚卸計画のID（番号＋枝で引く。同じ実行の中だけ） */
const 計画IDs = new Map<string, string>();
export const 計画ID = (番号: string, 枝 = "A"): string => {
  const id = 計画IDs.get(`${番号}-${枝}`);
  if (!id) throw new Error(`棚卸計画 ${番号}-${枝} のIDが未確定（シードを先に作る）`);
  return id;
};

/** シード表の控えの呼び名（〔棚卸計画ID-M0431-NNN〕など）に、登録した計画のIDを入れる */
function 呼び名を控える(seedId: string, notes: Notes, id: string): void {
  const s = getSeed(seedId);
  for (const m of (s["状態・属性"] + s.投入方法).matchAll(/〔棚卸計画ID-M0431-[^〕]+〕/g)) notes.set(m[0], id);
}

async function 商品を作る(browser: Browser, seedId: string, 番号: string, 行: { p: string; 販売価格?: string }[], issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await registerGoodsCsv(page, {
      what: `${seedId}: グッズ商品CSV登録（${行.length}行）`, fileName: `${seedId.toLowerCase()}-goods-${Date.now()}.csv`,
      categoryId: await readGoodsRootCategoryId(page), onWarning: issue,
      lines: 行.map((r) => ({
        code: コード(番号, r.p), nameJp: 商品名(番号, r.p), nameEn: 商品名(番号, r.p),
        values: { 基準価格: r.販売価格 ?? "100", 販売価格: r.販売価格 ?? "100", 買取価格: "1", 原価単価: "1" },
      })),
    });
  });
}

async function 入庫する(browser: Browser, seedId: string, 番号: string, 行: { p: string; 数: number }[]): Promise<void> {
  const rows = 行.filter((r) => r.数 > 0);
  if (rows.length === 0) return;
  await 承認者を用意する(browser);
  await 入庫して承認する(browser, seedId, {
    registrant: M0431_REGISTRANT, approver: M0431R_APPROVER, 店舗ID: 試験支店ID, 店名: 表示名("店舗A"),
    行: rows.map((r) => ({ 商品コード: コード(番号, r.p), 在庫増減数: r.数, 仕入単価: 1 })),
  });
}

/**
 * 棚卸計画を作る。商品（グッズ商品CSV登録）→ 在庫（在庫変更CSV登録と承認）→ 計画の登録 → 棚卸商品CSV登録 → 棚卸商品数量CSV登録 → 差異確認 → 在庫反映。
 */
export async function 棚卸計画を作る(browser: Browser, seedId: string, notes: Notes, d: 計画定義): Promise<string> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 枝 = d.枝 ?? "A";
  const name = 棚卸名(d.番号, 枝);
  if (planCountByName(name) > 0) throw new Error(`${seedId}: 棚卸名 ${name} の棚卸計画がすでにある（実行の印つきの名前のはず）`);
  const 商品 = [...d.明細.map((m) => ({ p: m.p, 在庫: m.在庫, 販売価格: m.販売価格 })), ...(d.計画外 ?? []).map((m) => ({ p: m.p, 在庫: m.在庫, 販売価格: undefined }))];
  if (商品.length) {
    await 商品を作る(browser, seedId, d.番号, 商品, issue);
    await 入庫する(browser, seedId, d.番号, 商品.map((m) => ({ p: m.p, 数: m.在庫 })));
  }
  let id = "";
  const 店舗 = d.店舗 ?? "店舗A";
  if (店舗 !== "店舗A" && (d.明細.length || d.計画外?.length)) throw new Error(`${seedId}: 店舗A以外の計画に商品を入れる作り方は無い`);
  await withAdminSession(browser, d.登録者 ?? M0431_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const list = new InventoryPlanListPage(page);
    await list.open();
    await list.pressNew();
    const form = new InventoryPlanNewPage(page);
    await form.fill({ 棚卸名: name, 店舗, 在庫区分: "EC-CUBE", ...(d.備考 !== undefined ? { 備考: d.備考 } : {}) });
    if ((await form.submit()) !== "送信") throw new Error(`${seedId}: 棚卸計画の登録がブラウザの入力チェックで止まった: ${(await form.invalidFields()).join(" / ")}`);
    const edit = new InventoryPlanEditPage(page);
    id = edit.planIdInUrl() ?? "";
    const m = await topMessages(page);
    if (!id || m.エラー.length) throw new Error(`${seedId}: 棚卸計画を登録できない（${page.url()}・${m.エラー.join(" / ")}）`);
    if (d.明細.length) {
      await edit.uploadCsv("商品登録", { name: `${seedId.toLowerCase()}-items.csv`, body: ["商品コード", ...d.明細.map((x) => コード(d.番号, x.p))].join("\n") + "\n" }, `${seedId} の棚卸商品CSV登録`, issue);
      const q = d.明細.filter((x) => x.棚卸 !== undefined);
      if (q.length) {
        await edit.uploadCsv("数量登録", { name: `${seedId.toLowerCase()}-qty.csv`, body: ["商品コード,棚卸数量", ...q.map((x) => `${コード(d.番号, x.p)},${x.棚卸}`)].join("\n") + "\n" }, `${seedId} の棚卸商品数量CSV登録`, issue);
      }
      for (const x of d.明細.filter((y) => y.確認)) {
        await edit.openById(id);
        await edit.openDetail(コード(d.番号, x.p));
        await pressDiffConfirm(page, `${seedId} の ${コード(d.番号, x.p)} の差異確認`);
      }
      await edit.openById(id);
      const rows = await edit.detailRows();
      const got = rows.map((r) => ({ 商品コード: r["商品コード"], 在庫数量: r["在庫数量"], 棚卸数量: (r["棚卸数量"] ?? "").trim(), 差異確認: (r["差異確認"] ?? "").trim() }));
      const want = d.明細.map((x) => ({ 商品コード: コード(d.番号, x.p), 在庫数量: String(x.在庫), 棚卸数量: x.棚卸 === undefined ? "" : String(x.棚卸), 差異確認: x.確認 ? "済" : "" }));
      expect(got, `${seedId}: 棚卸詳細（商品コード・在庫数量・棚卸数量・差異確認）`).toEqual(want);
    }
    if (d.反映 === "画面") {
      await edit.pressReflect();
      const m2 = await pressReflectExecute(page);
      if (m2.エラー.length || !m2.成功.length) throw new Error(`${seedId}: 在庫反映ができない（${JSON.stringify(m2)}）`);
      issue(`在庫反映済みの状態は、画面の在庫反映（実行）で作った（在庫反映日は実行日。シード表は 2026/10/12 15:30:00）。「${m2.成功.join(" / ")}」`);
    }
  });
  if (d.反映 === "DB") {
    const 日時 = new Date().toISOString();
    計画を在庫反映済みにする(seedId, id, name, 日時);
    issue(`差異確認のないまま在庫反映済みの状態は画面で作れないので、E2E の棚卸計画（ID ${id}）の在庫反映日だけを DB で入れた（${日時}。シード表は 2026/10/12 15:30:00）`);
  }
  if (d.後の入庫) {
    await 入庫する(browser, seedId, d.番号, Object.entries(d.後の入庫).map(([p, 数]) => ({ p, 数 })));
    issue(`計画の登録のあとに、${Object.entries(d.後の入庫).map(([p, n]) => `${コード(d.番号, p)} を ${n} 入庫`).join("・")}（在庫変更CSV登録と承認）して現在庫を変えた`);
  }
  計画IDs.set(`${d.番号}-${枝}`, id);
  呼び名を控える(seedId, notes, id);
  issue(`棚卸計画「${name}」（棚卸計画ID ${id}・${表示名(店舗)}・EC-CUBE${d.登録者 ? `・登録者 ${d.登録者.loginId}` : ""}${d.備考 !== undefined ? `・備考「${d.備考}」` : ""}）を登録した。棚卸詳細 ${d.明細.length} 件（${d.明細.map((x) => `${コード(d.番号, x.p)}: 在庫数量${x.在庫}・棚卸数量${x.棚卸 ?? "未入力"}${x.確認 ? "・差異確認済み" : ""}`).join("／") || "なし"}）`
    + `${d.計画外?.length ? `。計画に入れない商品 ${d.計画外.map((x) => `${コード(d.番号, x.p)}（在庫${x.在庫}）`).join("・")}` : ""}。商品はグッズ商品CSV登録、在庫は在庫変更CSV登録と承認で作った。作成日は書き換えていない（実行日）`);
  return id;
}

/** ケースのシードを定義する（S-M04-31-ADM・BASES のあと） */
export function 計画のシード(seedId: string, d: 計画定義 | 計画定義[]): void {
  defineSeed(seedId, { needs: ["S-M04-31-BASES", "S-M04-31-ADM"] }, async ({ browser, notes }) => {
    for (const x of Array.isArray(d) ? d : [d]) await 棚卸計画を作る(browser, seedId, notes, x);
  });
}

// ---- 編集画面の表示 ----
計画のシード("S-M04-31-EDITINIT-032", { 番号: "032", 備考: "M0431-032-備考", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }] });
計画のシード("S-M04-31-EDITPAGEOPT-033", { 番号: "033", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }] });
計画のシード("S-M04-31-EDITCOUNT-034", { 番号: "034", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }, { p: "P3", 在庫: 10, 棚卸: 13 }, { p: "P4", 在庫: 0 }, { p: "P5", 在庫: 0 }] });
計画のシード("S-M04-31-EDITROWS-035", { 番号: "035", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 5, 棚卸: 5 }, { p: "P3", 在庫: 3, 棚卸: 6 }] });
計画のシード("S-M04-31-DIFFONLY-036", { 番号: "036", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 5, 棚卸: 5 }, { p: "P3", 在庫: 3, 棚卸: 6 }] });
計画のシード("S-M04-31-EDITPAGE-037", { 番号: "037", 明細: Array.from({ length: 12 }, (_, i) => ({ p: `P${i + 1}`, 在庫: 10, 棚卸: 10 })) });
// ---- 編集画面の更新 ----
計画のシード("S-M04-31-UPDOK-038", { 番号: "038", 備考: "M0431-038-備考A", 明細: [] });
計画のシード("S-M04-31-UPDBLANK-039", { 番号: "039", 明細: [] });
計画のシード("S-M04-31-UPD256-040", { 番号: "040", 明細: [] });
計画のシード("S-M04-31-UPDMAX-041", { 番号: "041", 明細: [] });
計画のシード("S-M04-31-UPDMEMO1025-042", { 番号: "042", 備考: "M0431-042-備考", 明細: [] });
計画のシード("S-M04-31-UPDDUP-043", [{ 番号: "043", 枝: "A", 明細: [] }, { 番号: "043", 枝: "B", 明細: [] }]);
計画のシード("S-M04-31-UPDNOEDIT-044", { 番号: "044", 明細: [] });
計画のシード("S-M04-31-UPDREFL-045", { 番号: "045", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }], 反映: "画面" });
計画のシード("S-M04-31-BACKLIST-046", { 番号: "046", 明細: [] });
計画のシード("S-M04-31-PRODLINK-047", { 番号: "047", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }] });
// ---- 在庫反映のボタン ----
計画のシード("S-M04-31-RFBTNOK-048", { 番号: "048", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 5, 棚卸: 5 }] });
計画のシード("S-M04-31-RFBTN0-049", { 番号: "049", 明細: [] });
計画のシード("S-M04-31-RFBTNNOCNT-050", { 番号: "050", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-RFBTNMIS-051", { 番号: "051", 明細: [{ p: "P1", 在庫: 10, 棚卸: 10 }, { p: "P2", 在庫: 10, 棚卸: 10 }, { p: "P3", 在庫: 10 }] });
計画のシード("S-M04-31-RFBTNUNC-052", { 番号: "052", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 5, 棚卸: 5 }] });
// ---- CSV出力 ----
計画のシード("S-M04-31-CSVNAME-053", { 番号: "053", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }] });
計画のシード("S-M04-31-CSVCOUNT-056", { 番号: "056", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }, { p: "P3", 在庫: 10, 棚卸: 13 }, { p: "P4", 在庫: 0 }, { p: "P5", 在庫: 0 }] });
計画のシード("S-M04-31-CSVDIFF-058", { 番号: "058", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 5, 棚卸: 5 }, { p: "P3", 在庫: 3, 棚卸: 6 }] });
// ---- 棚卸商品CSV登録 ----
計画のシード("S-M04-31-IMPDUPFILE-059", { 番号: "059", 明細: [], 計画外: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-IMPDUPEXIST-060", { 番号: "060", 明細: [{ p: "P1", 在庫: 10 }], 計画外: [{ p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-IMPBLANK-063", { 番号: "063", 明細: [], 計画外: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-IMPFULL-064", { 番号: "064", 明細: [], 計画外: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-IMPREFL-069", { 番号: "069", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }], 計画外: [{ p: "P2", 在庫: 10 }], 反映: "画面" });
計画のシード("S-M04-31-IMPNOEDIT-070", { 番号: "070", 明細: [], 計画外: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-IMP20001-071", { 番号: "071", 明細: [] });
// ---- 棚卸商品数量CSV登録 ----
計画のシード("S-M04-31-QTYDUP-072", { 番号: "072", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-QTYNOTPLAN-073", { 番号: "073", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }], 計画外: [{ p: "P9", 在庫: 0 }] });
計画のシード("S-M04-31-QTYREFL-080", { 番号: "080", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }], 反映: "画面" });
計画のシード("S-M04-31-QTYNOEDIT-081", { 番号: "081", 明細: [{ p: "P1", 在庫: 10 }] });
// ---- モーダル ----
計画のシード("S-M04-31-MODALP-083", { 番号: "083", 明細: [] });
計画のシード("S-M04-31-MODALQ-084", { 番号: "084", 明細: [] });
// ---- 棚卸在庫確認 ----
計画のシード("S-M04-31-DETINIT-085", { 番号: "085", 明細: [{ p: "P1", 在庫: 12 }] });
計画のシード("S-M04-31-DETSHOW-086", { 番号: "086", 明細: [{ p: "P1", 在庫: 12 }] });
計画のシード("S-M04-31-DIFFHIDE-087", { 番号: "087", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-SYNC-088", { 番号: "088", 明細: [{ p: "P1", 在庫: 10 }], 後の入庫: { P1: 5 } });
計画のシード("S-M04-31-SYNCCONF-089", { 番号: "089", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-REGLAST-090", { 番号: "090", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-REGNEXT-091", { 番号: "091", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }, { p: "P3", 在庫: 10 }] });
計画のシード("S-M04-31-REGSAVED-092", { 番号: "092", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-HISTADD-093", { 番号: "093", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-LABELUPD-094", { 番号: "094", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-UPDPAGE-095", { 番号: "095", 明細: Array.from({ length: 12 }, (_, i) => ({ p: `P${i + 1}`, 在庫: 10, 棚卸: 10 })) });
計画のシード("S-M04-31-REGBLANK-096", { 番号: "096", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-REGNONNUM-097", { 番号: "097", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-REGBLANKQTY-098", { 番号: "098", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-REGNONNUMSTOCK-099", { 番号: "099", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-MEMO-100", { 番号: "100", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-CONFSHOW-102", { 番号: "102", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }] });
計画のシード("S-M04-31-CONFHIDE-103", { 番号: "103", 明細: [{ p: "P1", 在庫: 10, 棚卸: 10 }] });
計画のシード("S-M04-31-CONFNEXT-104", { 番号: "104", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 7 }, { p: "P3", 在庫: 10, 棚卸: 6 }] });
計画のシード("S-M04-31-CONFFLAG-105", { 番号: "105", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }] });
計画のシード("S-M04-31-CONFLOCK-106", { 番号: "106", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-CONFLOCKSTOCK-107", { 番号: "107", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-DETNOEDIT-111", { 番号: "111", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-SYNCNOEDIT-112", { 番号: "112", 明細: [{ p: "P1", 在庫: 10 }], 後の入庫: { P1: 5 } });
計画のシード("S-M04-31-DETREFL-113", { 番号: "113", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }], 反映: "画面" });
計画のシード("S-M04-31-SYNCREFL-114", { 番号: "114", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }], 反映: "DB", 後の入庫: { P1: 5 } });
計画のシード("S-M04-31-BACKPAGE-115", { 番号: "115", 明細: Array.from({ length: 12 }, (_, i) => ({ p: `P${i + 1}`, 在庫: 10, 棚卸: 10 })) });
計画のシード("S-M04-31-PREVHIDE-116", { 番号: "116", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-PREVSHOW-117", { 番号: "117", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-RFINIT-118", { 番号: "118", 備考: "M0431-118-備考", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 5, 棚卸: 5 }, { p: "P3", 在庫: 3, 棚卸: 3 }] });

// ---- 在庫反映（2026-12-02 の2回目） ----
計画のシード("S-M04-31-RFSTOCK-119", { 番号: "119", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 5, 棚卸: 8, 確認: true }], 後の入庫: { P1: 2 } });
計画のシード("S-M04-31-RFHISTP-121", { 番号: "121", 明細: [{ p: "P1", 在庫: 5, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFHISTM-122", { 番号: "122", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFPLAN-123", { 番号: "123", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFDONE-124", { 番号: "124", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFRERUN-126", { 番号: "126", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFUNCONF-127", { 番号: "127", 明細: [{ p: "P1", 在庫: 10, 棚卸: 10 }, { p: "P2", 在庫: 5, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFMISMATCH-128", { 番号: "128", 明細: [{ p: "P1", 在庫: 10, 棚卸: 10 }, { p: "P2", 在庫: 5, 棚卸: 5 }], 計画外: [{ p: "P3", 在庫: 10 }] });
計画のシード("S-M04-31-RFCONFREFL-129", { 番号: "129", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFNOEDIT-130", { 番号: "130", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-RFBACK-131", { 番号: "131", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-CONFCNT-136", { 番号: "136", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 10, 棚卸: 7, 確認: true }, { p: "P3", 在庫: 10 }] });
計画のシード("S-M04-31-UPDWORKER-137", { 番号: "137", 店舗: "店舗B", 登録者: M0431_NOEDIT, 備考: "M0431-137-備考", 明細: [] });
計画のシード("S-M04-31-IMPOKMSG-142", { 番号: "142", 明細: [], 計画外: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-IMPOKROWS-143", { 番号: "143", 明細: [{ p: "P0", 在庫: 10 }], 計画外: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-QTYOKMSG-144", { 番号: "144", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-QTYOKROWS-145", { 番号: "145", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-CONFSKIP-149", { 番号: "149", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }, { p: "P3", 在庫: 10, 棚卸: 7, 確認: true }, { p: "P4", 在庫: 10, 棚卸: 6 }] });
計画のシード("S-M04-31-PREVREG-151", { 番号: "151", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-IMP1ROW-153", { 番号: "153", 明細: [], 計画外: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-QTY1ROW-154", { 番号: "154", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-RFHIST2-155", { 番号: "155", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 5, 棚卸: 8, 確認: true }] });
計画のシード("S-M04-31-QTYZERO-158", { 番号: "158", 明細: [{ p: "P1", 在庫: 10 }] });
計画のシード("S-M04-31-RFZERO-159", { 番号: "159", 明細: [{ p: "P1", 在庫: 10, 棚卸: 0, 確認: true }] });
計画のシード("S-M04-31-CBNODIFF-169", { 番号: "CB169", 明細: [{ p: "P1", 在庫: 10, 棚卸: 10 }] });
計画のシード("S-M04-31-CBUPDNEXT-173", { 番号: "CB173", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-CBCONFNEXT-174", { 番号: "CB174", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 10 }] });
計画のシード("S-M04-31-CBCONFLAST-175", { 番号: "CB175", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
