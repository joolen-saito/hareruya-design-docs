/**
 * M04-31 棚卸計画の残りのケース（2026-12-09。前は「シードの投入方法が DB への直接の設定」などで実施不可にしていた37件）のシード。正本: cases/M04-31_seed_data.tsv
 * 作り方は seeds/m04-31-r.ts と同じ（画面で作り、画面で作れない状態だけ E2E の行に DB で書く）。違うところ・足したところ:
 *
 * - 商品はグッズ商品CSV登録で作る（スマレジ連携フラグ0・地域別販売制限0）。在庫は在庫変更CSV登録を試験管理者A（試験支店）が登録し、
 *   試験支店は「M04-31承認者（試験支店）」、本店は試験管理者B（本店）が在庫編集承認一覧で承認して入れる。在庫区分スマレジの在庫も同じ（スマレジ連携フラグ0の商品なのでスマレジへは送られない）。
 *   減らすとき（165）は在庫変動区分「廃棄/廃棄(破損)」で負の数を登録する。
 * - 棚卸計画は棚卸計画新規作成で登録し（店舗Bの計画・在庫区分スマレジの計画も）、棚卸詳細は棚卸商品CSV登録、棚卸数量は棚卸商品数量CSV登録、差異確認済みは「差異確認完了＆更新」で作る。
 * - 「棚卸計画が N 件だけあり（他は0件）」（005・009・010・011・030・157）: 依頼者決定（2026-12-07「3-aはおすすめ」）のとおり、店舗A（試験支店）・EC-CUBE の
 *   棚卸計画のうち E2E が作ったもの（棚卸名が M0431- で始まり、M04-31 の試験管理者が作った行）だけを DB で消し、その店舗・在庫区分が0件であることを確かめる
 *   （E2E のもの以外が残れば止める。db/m04_31_own_plans.ts。026・028・029 と同じ）。ほかの店舗・在庫区分の計画は消さない（検索の条件に入らない）。
 * - 日付: 試験日を 2026/10/19 に固定する前提は作れない。一覧は作成日の既定の範囲（今日から1か月前〜今日）で絞り、棚卸在庫確認の直近の在庫変動履歴は
 *   1週間前の0時から出すので、作成日・在庫反映日・在庫変動履歴の日時を確かめるケース（009・010・011・012・015・157・176・177・110）は、実行日を 2026/10/19 とみなして
 *   正本の日時を同じ日数だけずらした値を E2E の行に DB で書く（ずらした値はケースの注記に出す）。範囲の絞り込みに関わらない日時（054・055・148・150 の棚卸詳細）は正本の値のまま書く。
 * - 店舗TC東京2F は本店（店舗ID 1）、管理者 m0431-gf-tc は試験管理者B（本店）に読み替える（2026-12-08 依頼者「おすすめで」。seeds/m04-31-gf.ts と同じ）。
 *   管理者 m0431-132-adm（編集可能店舗は店舗Aと店舗TC東京2F）は試験管理者A（試験支店。編集可能店舗は試験支店と本店）に読み替える。
 * - 棚卸名・商品コード・商品名・会員のメールアドレスには実行の印を付ける。管理者（139・140・176）は決まった印で1度だけ作り、使い回す。
 */
import { Browser, expect, Page } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { 規格に画像を足す } from "../db/a17_04";
import { 在庫承認の最大ID } from "../db/f03_08";
import { 未承認の行の絞り込みの値 } from "../db/f04_setup";
import { 会員の状態, 規格の入荷通知依頼を足す, 規格の番号, 依頼が通知待ちか } from "../db/m04_09_e";
import { planCountByName, planCountByStore } from "../db/m04_31_inventory_plan";
import { E2Eの棚卸計画を消す } from "../db/m04_31_own_plans";
import {
  計画がある, 計画の値を書く, 在庫の行がある, 在庫の行を消す, 在庫変動履歴の行, 在庫変動履歴の日時を書く, 規格の言語と状態, 規格の商品コードを書く, 規格の状態を書く,
  言語の番号, 明細の値を書く, 明細の番号,
} from "../db/m04_31_x";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, adminUrl, hideDebugToolbar, withAdminSession } from "../lib/session";
import { expectSaved } from "../pages/admin/common";
import { customerStateByEmail } from "../pages/admin/customer";
import { customerIdByEmail, savePublishedClass } from "../pages/admin/f03_07_restock";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { ClassEditPage } from "../pages/admin/m03_09_class_edit";
import { readGoodsRootCategoryId } from "../pages/admin/m04_13_setup";
import { registerStockChangeCsv } from "../pages/admin/m04_19_stock_change_csv";
import { ensureMemberByStoreIdsFix } from "../pages/admin/m04_24_reuse_k";
import { InventoryPlanEditPage, InventoryPlanListPage, InventoryPlanNewPage, pressDiffConfirm, pressReflectExecute, topMessages } from "../pages/admin/m04_31_inventory_plan";
import { StockApprovalListPage } from "../pages/admin/stock_edit";
import { 試験支店ID, 本店ID } from "../pages/admin/test_store";
import { registerFrontMember } from "../pages/front/member_entry";
import { ADMIN_NAME, M0431_ADMIN, M0431_NOEDIT, NOEDIT_NAME, 棚卸名, 表示名 } from "./m04-31";
import { GF依頼者のメール } from "./m04-31-gf";
import { M0431R_APPROVER, コード, 商品名 } from "./m04-31-r";
import { Actor, ensureActor } from "./m04-25";

// ---------------------------------------------------------------- 日時

const 基準日 = Date.UTC(2026, 9, 19);
export type 読み替えた日時 = { 正本: string; DB: string; 日付: string; 日時: string };
const 日時の控え = new Map<string, 読み替えた日時>();

/** 正本の日時（2026-10-12 15:30:00）を、実行日を 2026/10/19 とみなして同じ日数だけずらす。key で控え、ケースが同じ値を読む */
function ずらす(key: string, 正本: string): 読み替えた日時 {
  const [d, t = "00:00:00"] = 正本.split(" ");
  const [y, m, dd] = d.split("-").map(Number);
  const 日数 = Math.round((基準日 - Date.UTC(y, m - 1, dd)) / 86_400_000);
  const now = new Date(Date.now() + 9 * 3600_000);
  const ymd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 日数 * 86_400_000).toISOString().slice(0, 10);
  const v = { 正本, DB: `${ymd} ${t}+09`, 日付: ymd.replace(/-/g, "/"), 日時: `${ymd.replace(/-/g, "/")} ${t}` };
  日時の控え.set(key, v);
  return v;
}
/** 正本の日時をそのまま書く値（日本時間） */
const そのまま = (正本: string): string => `${正本}+09`;

/** シードで書いた（ずらした）日時。key は「番号:何」 */
export function 書いた日時(key: string): 読み替えた日時 {
  const v = 日時の控え.get(key);
  if (!v) throw new Error(`日時 ${key} はシードで書いていない（シードを先に作る）`);
  return v;
}

// ---------------------------------------------------------------- 管理者

const 登録者: Actor = { 名前: ADMIN_NAME, account: M0431_ADMIN };
export const 本店の管理者: Actor = { 名前: NOEDIT_NAME, account: M0431_NOEDIT };

let 支店の承認者がいる = false;
async function 承認者(browser: Browser, 店舗ID: string): Promise<Actor> {
  if (店舗ID === 本店ID) return 本店の管理者;
  if (!支店の承認者がいる) {
    await ensureActor(browser, M0431R_APPROVER, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID], email: "m0431r_apr@example.test" });
    支店の承認者がいる = true;
  }
  return M0431R_APPROVER;
}

/** 決まった印つきの管理者を用意する（店舗だけが違えば付け替える。139・140 のケースが編集可能店舗を変えるので） */
async function 管理者を用意する(browser: Browser, a: Actor, v: { 所属店舗ID: string; 編集可能店舗ID: string[]; email: string }): Promise<string> {
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMemberByStoreIdsFix(page, {
    名前: a.名前, ログインID: a.account.loginId, メールアドレス: v.email, パスワード: a.account.password,
    権限: "システム管理者", 所属店舗ID: v.所属店舗ID, デフォルト検索表示店舗ID: v.所属店舗ID, 編集可能店舗ID: v.編集可能店舗ID,
  }));
  await withAdminSession(browser, a.account, async () => undefined);
  return id;
}

const 管理者 = (名前: string, login: string, pw: string): Actor => ({ 名前: rcFixed(名前), account: { loginId: rcFixed(login).toLowerCase(), password: pw } });
/** 139・140 の管理者（在庫管理を操作でき、編集可能店舗は店舗Aと店舗B）と、メンバー管理を操作できる管理者 */
export const ADM139 = 管理者("M0431管理者139", "m0431_139_adm", "Passw0rd!M0431139a");
export const OP139 = 管理者("M0431メンバー管理者139", "m0431_139_op", "Passw0rd!M0431139o");
export const ADM140 = 管理者("M0431管理者140", "m0431_140_adm", "Passw0rd!M0431140a");
export const OP140 = 管理者("M0431メンバー管理者140", "m0431_140_op", "Passw0rd!M0431140o");
/** 176 の在庫反映を実行する更新者（正本の更新者名「M0431更新者CB176」） */
export const CB176 = 管理者("M0431更新者CB176", "m0431_cb176", "Passw0rd!M0431cb176");
/** 管理者の番号（139・140 のケースがメンバー登録/編集を開くのに使う） */
const 管理者の番号 = new Map<string, string>();
export function 管理者ID(a: Actor): string {
  const id = 管理者の番号.get(a.account.loginId);
  if (!id) throw new Error(`管理者 ${a.名前} の番号が未確定（シードを先に作る）`);
  return id;
}

// ---------------------------------------------------------------- 商品と在庫

type 場所 = "AE" | "AS" | "BE" | "BS";
const 場所の値 = (s: 場所) => ({
  店舗: s[0] === "A" ? "店舗A" : "店舗B", 店舗ID: s[0] === "A" ? 試験支店ID : 本店ID,
  在庫区分: s[1] === "E" ? "EC-CUBE" as const : "スマレジ" as const, 区分番号: s[1] === "E" ? 1 as const : 2 as const,
});

type 商品の定め = {
  p: string;
  /** 商品名の枝（既定は p。062 の「P1-X」など） */
  名前?: string;
  販売価格?: string;
  言語?: "JP" | "EN";
  公開?: { 商品: "公開" | "非公開"; 規格: "公開" | "非公開" };
};

/** グッズ商品CSV登録で商品を作る（1ケースの商品を1つのCSVで）。公開の指定があれば商品規格の公開ステータスを画面で合わせる */
async function 商品を作る(browser: Browser, seedId: string, 番号: string, ps: 商品の定め[], issue: (m: string) => void): Promise<void> {
  const en = ps.some((p) => p.言語 === "EN") ? 言語の番号("EN") : "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    await registerGoodsCsv(page, {
      what: `${seedId}: グッズ商品CSV登録（${ps.length}行）`, fileName: `${seedId.toLowerCase()}-goods-${Date.now()}.csv`,
      categoryId: await readGoodsRootCategoryId(page), onWarning: issue,
      common: { 買取価格: "1", 原価単価: "1", 地域別販売制限: "0", スマレジ連携フラグ: "0" },
      lines: ps.map((p) => ({
        code: コード(番号, p.p), nameJp: 商品名(番号, p.名前 ?? p.p), nameEn: 商品名(番号, p.名前 ?? p.p),
        ...(p.公開 ? { productStatus: p.公開.商品, branchStatus: "公開" as const } : {}),
        values: { 基準価格: p.販売価格 ?? "100", 販売価格: p.販売価格 ?? "100", ...(p.言語 === "EN" ? { "言語(ID)": en } : {}) },
      })),
    });
  });
  for (const p of ps) {
    const code = コード(番号, p.p);
    if (p.公開) {
      const k = 規格の番号(code);
      if (k.商品の公開 !== p.公開.商品) throw new Error(`${seedId}: ${code} の商品公開ステータスが「${k.商品の公開}」（${p.公開.商品}のはず）`);
      if (k.規格の公開 !== p.公開.規格) {
        if (p.公開.規格 === "公開") await withAdminSession(browser, SETUP_ADMIN, (page) => savePublishedClass(page, { productId: k.商品ID, classId: k.商品規格ID }, `${seedId}: ${code}`, issue));
        else await 規格を画面で直す(browser, seedId, code, { 公開: "非公開" }, issue);
        const k2 = 規格の番号(code);
        if (k2.規格の公開 !== p.公開.規格) throw new Error(`${seedId}: ${code} の商品規格を${p.公開.規格}にして保存したが「${k2.規格の公開}」`);
        issue(`${code}: グッズ商品CSVで「${k.規格の公開}」で作られた商品規格を、商品規格登録編集画面で${p.公開.規格}にした`);
      }
      issue(`${code}（${商品名(番号, p.名前 ?? p.p)}）: 商品は${p.公開.商品}・商品規格は${p.公開.規格}`);
    }
    const ls = 規格の言語と状態(code);
    if (ls.length !== 1 || ls[0].言語 !== (p.言語 ?? "JP")) throw new Error(`${seedId}: ${code} の商品規格の言語が ${JSON.stringify(ls)}（${p.言語 ?? "JP"} のはず）`);
  }
}

/** 商品規格登録編集画面で、公開ステータス・状態を変えて「商品規格を登録」する。状態の欄が選べなければ false を返す（呼ぶ側が決める） */
async function 規格を画面で直す(browser: Browser, seedId: string, code: string, v: { 公開?: "公開" | "非公開"; 状態?: string }, issue: (m: string) => void): Promise<boolean> {
  const k = 規格の番号(code);
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const e = new ClassEditPage(page);
    await e.編集で開く(k.商品ID, k.商品規格ID);
    await expect(e.form, `${seedId}: ${code} の商品規格登録編集画面`).toBeVisible();
    if ((await e.スマレジ連携の値()) === "1") throw new Error(`${seedId}: ${code} のスマレジ連携フラグが「連携する」。保存すると外部のスマレジへ送られるので止める`);
    if (v.状態 !== undefined) {
      if ((await e.状態.count()) !== 1 || (await e.状態.isDisabled())) return false;
      const value = await e.状態.locator("option").evaluateAll((os, want) => {
        const o = os.find((x) => { const t = (x.textContent ?? "").trim(); return t === want || t.startsWith(`${want} `) || t.startsWith(`${want}(`) || t.startsWith(`${want}（`); });
        return (o as HTMLOptionElement | undefined)?.value ?? "";
      }, v.状態);
      if (!value) return false;
      await e.状態.selectOption(value);
      await e.状態.dispatchEvent("change");
    }
    if (!(await e.部門.inputValue())) {
      const first = await e.部門.locator("option").evaluateAll((os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, label: (o.textContent ?? "").trim() })).find((o) => o.value !== ""));
      if (!first) throw new Error(`${seedId}: ${code} の部門に選べる値が無い`);
      await e.部門を選ぶ(first.value);
      issue(`${code}: 商品規格の部門は選択肢の先頭の「${first.label}」を選んだ`);
    }
    if (v.公開) await e.公開ステータスを選ぶ(v.公開);
    page.once("dialog", (d) => { issue(`${code}: 確認の表示「${d.message()}」で OK を押した`); d.accept().catch(() => {}); });
    await e.登録を押す();
    for (const w of await expectSaved(page, `${seedId}: ${code} の商品規格の登録`)) issue(`${code}: 警告「${w}」`);
    return true;
  });
}

/**
 * 在庫変更CSV登録（増やすときは入庫/その他・仕入単価1、減らすときは廃棄/廃棄(破損)）を試験管理者Aが登録し、承認者が在庫編集承認一覧で承認する
 * （pages/admin/m04_33_stock_in.ts の「入庫して承認する」と同じ手順。在庫区分・店舗・在庫変動理由・増減を選べるようにした）
 */
async function 在庫を変える(browser: Browser, seedId: string, 置き場: 場所, 行: { code: string; 数: number }[], 理由: string): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const v = 場所の値(置き場);
  const 増やす = 行.every((r) => r.数 > 0);
  if (!増やす && !行.every((r) => r.数 < 0)) throw new Error(`${seedId}: 増やす行と減らす行を1つの在庫変更CSVに混ぜない`);
  const 区分 = 増やす ? "入庫/その他" : "廃棄/廃棄(破損)";
  const approver = await 承認者(browser, v.店舗ID);
  const baseline = 在庫承認の最大ID();
  await withAdminSession(browser, M0431_ADMIN, (page) => registerStockChangeCsv(page, {
    店舗: 表示名(v.店舗), 店舗ID: v.店舗ID, 在庫区分: v.在庫区分, 在庫変動区分: 区分, 在庫変動理由: 理由, 承認者: approver.名前,
    行: 行.map((r) => ({ 商品コード: r.code, 在庫増減数: String(r.数), 仕入単価: 増やす ? "1" : "" })),
    ファイル名: `${seedId.toLowerCase()}-stock-${Date.now()}.csv`,
  }, `${seedId}: 在庫変更CSV登録（${表示名(v.店舗)}・${v.在庫区分}・${区分}・${行.length}行）`, issue));
  const total = 行.reduce((s, r) => s + r.数, 0);
  let srcs = 未承認の行の絞り込みの値(baseline, ADMIN_NAME, total);
  if (srcs.length === 0 && total < 0) srcs = 未承認の行の絞り込みの値(baseline, ADMIN_NAME, -total);
  if (srcs.length === 0) throw new Error(`${seedId}: 在庫変更CSV登録のあと、${ADMIN_NAME} の未承認の行（合計 ${total}）が DB に無い（店舗ID ${v.店舗ID}）`);
  await withAdminSession(browser, approver.account, async (page) => {
    await page.goto(adminUrl(`/product/stock/approval_list?id=${srcs[0]}`), { timeout: 60_000 });
    await page.waitForLoadState("load");
    const list = new StockApprovalListPage(page);
    const rows = (await list.rowValues()).filter((r) => r.status === "未承認" && r.registrant === ADMIN_NAME && Number(r.id) > baseline
      && r.changeType.endsWith(区分) && (r.quantity === String(total) || r.quantity === String(-total)));
    if (rows.length === 0) throw new Error(`${seedId}: 在庫編集承認一覧（?id=${srcs[0]}）に、${ADMIN_NAME} の在庫変更CSV登録（合計 ${total}）の未承認の行が無い`);
    if (await list.ensureShopChosen(表示名(v.店舗))) issue(`在庫編集承認一覧（?id=${srcs[0]}）の検索欄の店舗が空だったので「${表示名(v.店舗)}」を選んでから一括承認した（検索はしていない）`);
    await list.approve([rows[0].id], `${seedId}: 在庫変更CSV登録の承認`, issue);
  });
  issue(`${行.map((r) => r.code).join("・")}: ${表示名(v.店舗)}・${v.在庫区分}の在庫を ${行.map((r) => (r.数 > 0 ? `+${r.数}` : String(r.数))).join("・")}（在庫変更CSV登録・${区分}・在庫変動理由「${理由}」を${ADMIN_NAME}が登録し、${approver.名前}が承認）`);
}

// ---------------------------------------------------------------- 棚卸計画

type 明細の定め = { p: string; 在庫: number; 棚卸?: number; 確認?: boolean };
type 計画の定め = {
  番号: string;
  枝?: string;
  店舗?: "店舗A" | "店舗B";
  在庫区分?: "EC-CUBE" | "スマレジ";
  登録者?: Account;
  備考?: string;
  明細: 明細の定め[];
  /** 画面で在庫反映を実行する管理者 */
  反映する人?: Account;
};

const 計画IDs = new Map<string, string>();
/** 登録した棚卸計画のID（番号＋枝で引く。同じ実行の中だけ） */
export const X計画ID = (番号: string, 枝 = "A"): string => {
  const id = 計画IDs.get(`${番号}-${枝}`);
  if (!id) throw new Error(`棚卸計画 ${番号}-${枝} のIDが未確定（シードを先に作る）`);
  return id;
};

/** 棚卸計画を登録し、棚卸詳細・棚卸数量・差異確認を入れ、指定があれば在庫反映を実行する */
async function 計画を登録する(browser: Browser, seedId: string, notes: Notes, d: 計画の定め): Promise<string> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 枝 = d.枝 ?? "A";
  const name = 棚卸名(d.番号, 枝);
  const 店舗 = d.店舗 ?? "店舗A";
  const 在庫区分 = d.在庫区分 ?? "EC-CUBE";
  if (planCountByName(name) > 0) throw new Error(`${seedId}: 棚卸名 ${name} の棚卸計画がすでにある（実行の印つきの名前のはず）`);
  let id = "";
  await withAdminSession(browser, d.登録者 ?? M0431_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const list = new InventoryPlanListPage(page);
    await list.open();
    await list.pressNew();
    const form = new InventoryPlanNewPage(page);
    await form.fill({ 棚卸名: name, 店舗, 在庫区分, ...(d.備考 !== undefined ? { 備考: d.備考 } : {}) });
    if ((await form.submit()) !== "送信") throw new Error(`${seedId}: 棚卸計画の登録がブラウザの入力チェックで止まった: ${(await form.invalidFields()).join(" / ")}`);
    const edit = new InventoryPlanEditPage(page);
    id = edit.planIdInUrl() ?? "";
    const m = await topMessages(page);
    if (!id || m.エラー.length) throw new Error(`${seedId}: 棚卸計画を登録できない（${page.url()}・${m.エラー.join(" / ")}）`);
    if (d.明細.length) {
      await edit.uploadCsv("商品登録", { name: `${seedId.toLowerCase()}-${枝.toLowerCase()}-items.csv`, body: ["商品コード", ...d.明細.map((x) => コード(d.番号, x.p))].join("\n") + "\n" }, `${seedId} の棚卸商品CSV登録`, issue);
      const q = d.明細.filter((x) => x.棚卸 !== undefined);
      if (q.length) {
        await edit.uploadCsv("数量登録", { name: `${seedId.toLowerCase()}-${枝.toLowerCase()}-qty.csv`, body: ["商品コード,棚卸数量", ...q.map((x) => `${コード(d.番号, x.p)},${x.棚卸}`)].join("\n") + "\n" }, `${seedId} の棚卸商品数量CSV登録`, issue);
      }
      for (const x of d.明細.filter((y) => y.確認)) {
        await edit.openById(id);
        await edit.openDetail(コード(d.番号, x.p));
        await pressDiffConfirm(page, `${seedId} の ${コード(d.番号, x.p)} の差異確認`);
      }
      await edit.openById(id);
      const got = (await edit.detailRows()).map((r) => ({ 商品コード: r["商品コード"], 在庫数量: r["在庫数量"], 棚卸数量: (r["棚卸数量"] ?? "").trim(), 差異確認: (r["差異確認"] ?? "").trim() }));
      const want = d.明細.map((x) => ({ 商品コード: コード(d.番号, x.p), 在庫数量: String(x.在庫), 棚卸数量: x.棚卸 === undefined ? "" : String(x.棚卸), 差異確認: x.確認 ? "済" : "" }));
      expect(got, `${seedId}: 棚卸詳細（商品コード・在庫数量・棚卸数量・差異確認）`).toEqual(want);
    }
  });
  if (d.反映する人) {
    await withAdminSession(browser, d.反映する人, async (page) => {
      page.setDefaultTimeout(120_000);
      const edit = new InventoryPlanEditPage(page);
      await edit.openById(id);
      await edit.pressReflect();
      const m = await pressReflectExecute(page);
      if (m.エラー.length || !m.成功.length) throw new Error(`${seedId}: 在庫反映ができない（${JSON.stringify(m)}）`);
      issue(`棚卸計画「${name}」の在庫反映を ${d.反映する人!.loginId} が画面で実行した（「${m.成功.join(" / ")}」）`);
    });
  }
  計画IDs.set(`${d.番号}-${枝}`, id);
  const s = getSeed(seedId);
  for (const m of (s["状態・属性"] + s.投入方法).matchAll(/〔棚卸計画ID-M0431-[^〕]+〕/g)) notes.set(m[0], id);
  issue(`棚卸計画「${name}」（棚卸計画ID ${id}・${表示名(店舗)}・${在庫区分}・登録者 ${(d.登録者 ?? M0431_ADMIN).loginId}${d.備考 !== undefined ? `・備考「${d.備考}」` : ""}）を棚卸計画新規作成で登録した。`
    + `棚卸詳細 ${d.明細.length} 件（${d.明細.map((x) => `${コード(d.番号, x.p)}: 在庫数量${x.在庫}・棚卸数量${x.棚卸 ?? "未入力"}${x.確認 ? "・差異確認済み" : ""}`).join("／") || "なし"}）`);
  return id;
}

/** 店舗A（試験支店）・EC-CUBE の棚卸計画のうち E2E のものを DB で消し、0件であることを確かめる（依頼者決定 2026-12-07「3-aはおすすめ」） */
function 店舗Aの計画を0件にする(seedId: string): void {
  const removed = E2Eの棚卸計画を消す(seedId, 試験支店ID);
  const n = planCountByStore(試験支店ID, 1);
  if (n > 0) throw new Error(`${seedId}: E2E の棚卸計画を消したあとも、店舗A・EC-CUBE の棚卸計画が ${n} 件ある（E2E のものでない行）。0件にできない`);
  reportSeedIssue(seedId, `補い: 全棚卸計画の削除の代わりに、店舗A（${表示名("店舗A")}）・EC-CUBE の棚卸計画のうち E2E が作ったもの（計画 ${removed.計画} 件・明細 ${removed.明細} 件・明細の編集履歴 ${removed.履歴} 件）を DB で消し、`
    + "その店舗・在庫区分の棚卸計画が0件であることを DB の参照で確かめた（ほかの店舗・在庫区分の計画は検索の条件に入らないので消していない。依頼者決定 2026-12-07）");
}

/** シード表に作り方の値が書いてあるか（読み違いの防止） */
function 書いてある(seedId: string, 文: string[]): void {
  const s = getSeed(seedId);
  const text = s["状態・属性"] + s.投入方法;
  const 無い = 文.filter((f) => !text.includes(f));
  if (無い.length) throw new Error(`${seedId}: 作り方の値がシード表に無い: ${無い.join(" / ")}`);
}

type シードの文脈 = { browser: Browser; notes: Notes; seedId: string; issue: (m: string) => void };
function シード(seedId: string, needs: string[], body: (c: シードの文脈) => Promise<void>): void {
  defineSeed(seedId, { needs: ["S-M04-31-BASES", "S-M04-31-ADM", ...needs] }, async ({ browser, notes }) => {
    await body({ browser, notes, seedId, issue: (m: string) => reportSeedIssue(seedId, m) });
  });
}
const NOEDIT = ["S-M04-31-ADM-NOEDIT"];

/** 商品を作り、置き場ごとに入庫する（在庫0の置き場は入庫しない） */
async function 商品と在庫(c: シードの文脈, 番号: string, ps: (商品の定め & { 在庫?: Partial<Record<場所, number>> })[]): Promise<void> {
  await 商品を作る(c.browser, c.seedId, 番号, ps, c.issue);
  for (const s of ["AE", "AS", "BE", "BS"] as 場所[]) {
    const rows = ps.filter((p) => (p.在庫?.[s] ?? 0) > 0).map((p) => ({ code: コード(番号, p.p), 数: p.在庫![s]! }));
    if (rows.length) await 在庫を変える(c.browser, c.seedId, s, rows, `${c.seedId}試験用`);
  }
}

// ---------------------------------------------------------------- 一覧（005・006・009・010・011・012・015・017・018・030・157・176・177）

シード("S-M04-31-SEARCH-005", [], async (c) => {
  書いてある(c.seedId, ["M0431-005-AE", "M0431-005-AS", "M0431-005-BE", "M0431-005-BS"]);
  店舗Aの計画を0件にする(c.seedId);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "005", 枝: "AE", 明細: [] });
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "005", 枝: "AS", 在庫区分: "スマレジ", 明細: [] });
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "005", 枝: "BE", 店舗: "店舗B", 明細: [] });
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "005", 枝: "BS", 店舗: "店舗B", 在庫区分: "スマレジ", 明細: [] });
  c.issue("作成日（2026/10/10）は書き換えていない（実行日。一覧の作成日の既定の範囲に入る。ケースは作成日を確かめない）");
});

シード("S-M04-31-SEARCHNONE-006", [], async (c) => {
  書いてある(c.seedId, ["M0431-006-AE", "M0431-006-BS"]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "006", 枝: "AE", 明細: [] });
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "006", 枝: "BS", 店舗: "店舗B", 在庫区分: "スマレジ", 明細: [] });
  c.issue("補い: 「棚卸計画が2件だけ（他は0件）」は作っていない（期待結果はこの2件が出ないことだけを見る。依頼者決定 2026-12-07「3-a」の、E2E の行が含まれない・出ないことを確かめる形）。作成日は実行日のまま");
});

/** 店舗A・EC-CUBE に番号 01〜n の計画を作り、作成日をずらして書く */
async function 並びの計画(c: シードの文脈, 番号: string, n: number, 作成日: (i: number) => string): Promise<void> {
  店舗Aの計画を0件にする(c.seedId);
  for (let i = 1; i <= n; i++) {
    const 枝 = String(i).padStart(2, "0");
    const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号, 枝, 明細: [] });
    const d = ずらす(`${番号}:作成日:${枝}`, 作成日(i));
    計画の値を書く(c.seedId, id, 棚卸名(番号, 枝), { 作成日時: d.DB });
    c.issue(`棚卸計画「${棚卸名(番号, 枝)}」の作成日を ${d.日時}（正本 ${d.正本}。実行日を 2026/10/19 とみなしてずらした）に DB で書いた`);
  }
}
シード("S-M04-31-LIMIT-009", [], (c) => 並びの計画(c, "009", 12, (i) => `2026-10-${String(i).padStart(2, "0")} 10:00:00`));
シード("S-M04-31-PAGING-010", [], (c) => 並びの計画(c, "010", 12, () => "2026-10-10 10:00:00"));
シード("S-M04-31-PAGEOVER-011", [], (c) => 並びの計画(c, "011", 11, (i) => `2026-10-${String(i).padStart(2, "0")} 10:00:00`));

シード("S-M04-31-ROW-012", [], async (c) => {
  書いてある(c.seedId, ["M0431-012-A", "最終更新日2026/10/11", "備考「M0431-012-備考」"]);
  await 商品と在庫(c, "012", [{ p: "P1", 在庫: { AE: 10 } }, { p: "P2", 在庫: { AE: 10 } }, { p: "P3", 在庫: { AE: 10 } }]);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "012", 備考: "M0431-012-備考", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 10, 棚卸: 10 }, { p: "P3", 在庫: 10, 棚卸: 13 }] });
  const 作成 = ずらす("012:作成日", "2026-10-10 10:00:00");
  const 更新 = ずらす("012:最終更新日", "2026-10-11 10:00:00");
  計画の値を書く(c.seedId, id, 棚卸名("012"), { 作成日時: 作成.DB, 更新日時: 更新.DB });
  c.issue(`作成日を ${作成.日時}・最終更新日を ${更新.日時} に DB で書いた（正本 2026/10/10・2026/10/11。実行日を 2026/10/19 とみなしてずらした）`);
});

シード("S-M04-31-RFERR-015", [], async (c) => {
  書いてある(c.seedId, ["M0431-015-A", "M0431-015-B"]);
  await 商品と在庫(c, "015", [{ p: "P1", 在庫: { AE: 10 } }, { p: "P2", 在庫: { AE: 10 } }, { p: "P3", 在庫: { AE: 10 } }]);
  const a = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "015", 枝: "A", 明細: [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }] });
  const b = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "015", 枝: "B", 明細: [{ p: "P3", 在庫: 10 }] });
  const d = ずらす("015:明細の在庫反映日", "2026-10-12 15:30:00");
  明細の値を書く(c.seedId, a, 棚卸名("015", "A"), 明細の番号(a, コード("015", "P1")), { 在庫反映日時: d.DB });
  c.issue(`「${棚卸名("015", "A")}」の棚卸詳細 ${コード("015", "P1")} だけを在庫反映済み（在庫反映日 ${d.日時}）に DB で書いた（棚卸計画の在庫反映日は空・在庫反映中の印は立てない）。`
    + `「${棚卸名("015", "B")}」（ID ${b}）は棚卸詳細1件（${コード("015", "P3")}）で在庫反映済みの棚卸詳細は0件。画面では一部の棚卸詳細だけが反映済みの状態（反映の途中の失敗）を作れない`);
});

シード("S-M04-31-NAVLINK-017", [], async (c) => {
  書いてある(c.seedId, ["M0431-017-備考A", "M0431-017-備考B"]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "017", 枝: "A", 備考: "M0431-017-備考A", 明細: [] });
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "017", 枝: "B", 備考: "M0431-017-備考B", 明細: [] });
});

シード("S-M04-31-NOTFOUND-018", [], async (c) => {
  書いてある(c.seedId, ["棚卸計画ID 4319018"]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "018", 明細: [] });
  if (計画がある("4319018")) throw new Error(`${c.seedId}: 棚卸計画ID 4319018 の棚卸計画がある（存在しない前提）。E2E の行でないので消さない`);
  c.issue("棚卸計画ID 4319018 の棚卸計画が無いことを DB の参照で確かめた");
});

シード("S-M04-31-REGDUP-030", [], async (c) => {
  店舗Aの計画を0件にする(c.seedId);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "030", 明細: [] });
});

シード("S-M04-31-RFMIX-157", [], async (c) => {
  書いてある(c.seedId, ["M0431-157-A", "M0431-157-B", "2026/10/12 15:30:00"]);
  店舗Aの計画を0件にする(c.seedId);
  await 商品と在庫(c, "157", [{ p: "P1", 在庫: { AE: 10 } }, { p: "P2", 在庫: { AE: 10 } }]);
  const a = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "157", 枝: "A", 明細: [{ p: "P1", 在庫: 10, 棚卸: 10 }], 反映する人: M0431_ADMIN });
  const b = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "157", 枝: "B", 明細: [{ p: "P2", 在庫: 10, 棚卸: 10 }] });
  const 作成 = ずらす("157:作成日", "2026-10-10 10:00:00");
  const 反映 = ずらす("157:在庫反映日", "2026-10-12 15:30:00");
  計画の値を書く(c.seedId, a, 棚卸名("157", "A"), { 作成日時: 作成.DB, 在庫反映日時: 反映.DB });
  計画の値を書く(c.seedId, b, 棚卸名("157", "B"), { 作成日時: 作成.DB });
  c.issue(`「${棚卸名("157", "A")}」の在庫反映は ${ADMIN_NAME} が画面で実行し、在庫反映日を ${反映.日時}・作成日を ${作成.日時} に DB で書いた。`
    + `「${棚卸名("157", "B")}」は作成日だけ ${作成.日時} に書いた（正本 2026/10/12 15:30:00・2026/10/10。実行日を 2026/10/19 とみなしてずらした）`);
});

シード("S-M04-31-CBRFDONE-176", [], async (c) => {
  書いてある(c.seedId, ["M0431-CB176-A", "M0431更新者CB176", "2026/10/12 15:30:00"]);
  管理者の番号.set(CB176.account.loginId, await 管理者を用意する(c.browser, CB176, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID], email: "m0431_cb176@example.test" }));
  await 商品と在庫(c, "CB176", [{ p: "P1", 在庫: { AE: 10 } }]);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB176", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }], 反映する人: CB176.account });
  const 作成 = ずらす("CB176:作成日", "2026-10-10 10:00:00");
  const 反映 = ずらす("CB176:在庫反映日", "2026-10-12 15:30:00");
  計画の値を書く(c.seedId, id, 棚卸名("CB176"), { 作成日時: 作成.DB, 在庫反映日時: 反映.DB });
  c.issue(`更新者「M0431更新者CB176」は、決まった印つきの管理者「${CB176.名前}」（${CB176.account.loginId}・試験支店）で作り、この管理者が画面で在庫反映を実行した（アプリは在庫反映の実行者を計画の作業者にする）。`
    + `在庫反映日を ${反映.日時}・作成日を ${作成.日時} に DB で書いた（正本 2026/10/12 15:30:00・2026/10/10。実行日を 2026/10/19 とみなしてずらした）`);
});

シード("S-M04-31-CBRFRUN-177", [], async (c) => {
  書いてある(c.seedId, ["M0431-CB177-A", "M0431-CB177-B"]);
  await 商品と在庫(c, "CB177", [{ p: "P1", 在庫: { AE: 10 } }, { p: "P2", 在庫: { AE: 10 } }]);
  const 明細 = [{ p: "P1", 在庫: 10 }, { p: "P2", 在庫: 10 }];
  const a = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB177", 枝: "A", 明細 });
  const b = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB177", 枝: "B", 明細 });
  const d = ずらす("CB177:明細の在庫反映日", "2026-10-12 15:30:00");
  明細の値を書く(c.seedId, a, 棚卸名("CB177", "A"), 明細の番号(a, コード("CB177", "P1")), { 在庫反映日時: d.DB });
  明細の値を書く(c.seedId, b, 棚卸名("CB177", "B"), 明細の番号(b, コード("CB177", "P1")), { 在庫反映日時: d.DB });
  計画の値を書く(c.seedId, a, 棚卸名("CB177", "A"), { 在庫反映中: true });
  c.issue(`両方の計画の棚卸詳細 ${コード("CB177", "P1")} を在庫反映済み（在庫反映日 ${d.日時}）に、「${棚卸名("CB177", "A")}」だけ在庫反映中の印を立てて DB で書いた（画面では反映の途中の状態を作れない）。`
    + "在庫反映中の印を立てた計画は、この実行の E2E の計画なので戻さない");
});

// ---------------------------------------------------------------- CSV出力（054・055）

シード("S-M04-31-CSVCOLS-054", [], async (c) => {
  書いてある(c.seedId, ["M0431054P1", "販売価格1200", "2026-10-12 09:30:00"]);
  await 商品と在庫(c, "054", [{ p: "P1", 販売価格: "1200", 在庫: { AE: 10 } }]);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "054", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }] });
  明細の値を書く(c.seedId, id, 棚卸名("054"), 明細の番号(id, コード("054", "P1")), { 更新日時: そのまま("2026-10-12 09:30:00") });
  c.issue(`棚卸詳細の最終更新日を 2026-10-12 09:30:00 に DB で書いた（画面では過去の日時にできない）。作業者は棚卸商品数量CSV登録をした ${ADMIN_NAME}。言語は日本語・状態はグッズ商品の NM`);
});

シード("S-M04-31-CSVROW-055", [], async (c) => {
  書いてある(c.seedId, ["M0431055P1", "M0431055P2", "言語EN・状態SP・販売価格3400", "2026-10-13 10:45:10", "現在庫は15"]);
  await 商品を作る(c.browser, c.seedId, "055", [{ p: "P1", 販売価格: "1200" }, { p: "P2", 販売価格: "3400", 言語: "EN" }], c.issue);
  const p2 = コード("055", "P2");
  if (await 規格を画面で直す(c.browser, c.seedId, p2, { 状態: "SP" }, c.issue)) c.issue(`${p2}: 商品規格登録編集画面で状態を SP にした（グッズ商品CSV登録は状態を NM で作る）`);
  else {
    規格の状態を書く(c.seedId, p2, "SP");
    c.issue(`${p2}: 商品規格登録編集画面の状態の欄で SP を選べないので、状態を SP に DB で書いた（グッズ商品CSV登録は状態を NM で作る）`);
  }
  const ls = 規格の言語と状態(p2);
  if (ls[0]?.言語 !== "EN" || ls[0]?.状態 !== "SP") throw new Error(`${c.seedId}: ${p2} の言語・状態が ${JSON.stringify(ls)}（EN・SP のはず）`);
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code: コード("055", "P1"), 数: 10 }, { code: p2, 数: 5 }], `${c.seedId}試験用`);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "055", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }, { p: "P2", 在庫: 5, 棚卸: 9 }] });
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code: コード("055", "P1"), 数: 5 }], `${c.seedId}試験用（計画の登録のあと）`);
  明細の値を書く(c.seedId, id, 棚卸名("055"), 明細の番号(id, コード("055", "P1")), { 更新日時: そのまま("2026-10-12 09:30:00") });
  明細の値を書く(c.seedId, id, 棚卸名("055"), 明細の番号(id, p2), { 更新日時: そのまま("2026-10-13 10:45:10") });
  c.issue(`計画の登録のあとに ${コード("055", "P1")} を5入庫して現在庫を15にした。棚卸詳細の最終更新日を 2026-10-12 09:30:00・2026-10-13 10:45:10 に DB で書いた（画面では過去の日時にできない）。作業者は ${ADMIN_NAME}`);
});

// ---------------------------------------------------------------- 棚卸商品CSV登録（061・062・170・171・172）

シード("S-M04-31-IMPNOSTOCK-061", NOEDIT, async (c) => {
  書いてある(c.seedId, ["店舗B・EC-CUBEの在庫5だけがあり、店舗A・EC-CUBEの在庫は無い"]);
  await 商品と在庫(c, "061", [{ p: "P1", 在庫: { BE: 5 } }]);
  const code = コード("061", "P1");
  在庫の行を消す(c.seedId, code, 試験支店ID, 1);
  if (在庫の行がある(code, 試験支店ID, 1)) throw new Error(`${c.seedId}: ${code} の店舗A・EC-CUBE の在庫の行が残っている`);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "061", 明細: [] });
  c.issue(`${code}: グッズ商品CSV登録が全店舗・両在庫区分に作る在庫0の行のうち、店舗A（${表示名("店舗A")}）・EC-CUBE の行（在庫0・在庫変動履歴なし）を DB で消した（「店舗A・EC-CUBEの在庫は無い」状態は画面で作れない。E2E の商品の行だけ）`);
});

シード("S-M04-31-IMPMULTI-062", [], async (c) => {
  書いてある(c.seedId, ["商品M0431062P1-X", "商品M0431062P1-Y", "2つの商品規格"]);
  await 商品を作る(c.browser, c.seedId, "062", [{ p: "P1", 名前: "P1-X" }, { p: "P1Y", 名前: "P1-Y" }], c.issue);
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code: コード("062", "P1"), 数: 10 }, { code: コード("062", "P1Y"), 数: 10 }], `${c.seedId}試験用`);
  規格の商品コードを書く(c.seedId, コード("062", "P1Y"), コード("062", "P1"));
  c.issue(`商品「${商品名("062", "P1-X")}」「${商品名("062", "P1-Y")}」をグッズ商品CSVで別の商品コードで作り、どちらも店舗A・EC-CUBE に10入庫したあと、`
    + `「${商品名("062", "P1-Y")}」の商品規格の商品コードを ${コード("062", "P1")} に DB で書き換えた（画面とCSVは同じ商品コードを断るので、2つの商品規格に同じ商品コードの状態は画面で作れない。E2E の商品の行だけ）`);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "062", 明細: [] });
});

シード("S-M04-31-CBIMPASM-170", [], async (c) => {
  await 商品と在庫(c, "CB170", [{ p: "P1", 在庫: { AS: 7, AE: 10 } }]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB170", 在庫区分: "スマレジ", 明細: [] });
});
シード("S-M04-31-CBIMPBE-171", NOEDIT, async (c) => {
  await 商品と在庫(c, "CB171", [{ p: "P1", 在庫: { BE: 10 } }]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB171", 店舗: "店舗B", 明細: [] });
});
シード("S-M04-31-CBIMPBSM-172", NOEDIT, async (c) => {
  await 商品と在庫(c, "CB172", [{ p: "P1", 在庫: { BS: 6, BE: 10 } }]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB172", 店舗: "店舗B", 在庫区分: "スマレジ", 明細: [] });
});

// ---------------------------------------------------------------- 棚卸在庫確認（101・108・109・110・148・150）

シード("S-M04-31-HISTUPD-101", [], async (c) => {
  await 商品と在庫(c, "101", [{ p: "P1", 在庫: { AE: 10 } }]);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "101", 明細: [{ p: "P1", 在庫: 10 }] });
  await withAdminSession(c.browser, M0431_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const edit = new InventoryPlanEditPage(page);
    await edit.openById(id);
    await edit.openDetail(コード("101", "P1"));
    await 棚卸数量を入れて登録する(page, "8", `${c.seedId} の ${コード("101", "P1")} の在庫確認の登録`);
  });
  c.issue(`在庫確認登録履歴の1行（理論在庫数10・実在庫数8・登録者 ${ADMIN_NAME}）は、棚卸在庫確認で棚卸数量8を入れて登録して作った。登録日時は実行日時のまま（正本 2026/10/17 10:00:00。ケースは前の行の日時を確かめない）`);
});

/** 棚卸在庫確認で棚卸数量を入れて登録／更新のボタンを押す */
async function 棚卸数量を入れて登録する(page: Page, 数: string, what: string): Promise<void> {
  await page.locator("#admin_stock_inventory_plan_detail_actualStock").fill(数);
  const b = page.locator("form#inventory_plan_form .c-conversionArea button.px-5[type=submit]");
  await expect(b, `${what}: 登録／更新のボタン`).toHaveCount(1);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), b.click()]);
  const m = await topMessages(page);
  if (m.エラー.length && !m.成功.length) throw new Error(`${what}: ${m.エラー.join(" / ")}`);
}

/** 108・109: 在庫変動履歴（入庫）と計画の順で作る。日時は書き換えず、実際の順（計画の前・後）で作る */
シード("S-M04-31-ALERTON-108", [], async (c) => {
  書いてある(c.seedId, ["M0431-108-理由1", "M0431-108-理由2"]);
  const code = コード("108", "P1");
  await 商品を作る(c.browser, c.seedId, "108", [{ p: "P1" }], c.issue);
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 8 }], "M0431-108-入庫");
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 2 }], "M0431-108-理由1");
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "108", 明細: [{ p: "P1", 在庫: 10 }] });
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 2 }], "M0431-108-理由2");
  c.issue("在庫変動履歴は入庫（在庫変更CSV登録と承認）で作り、日時は書き換えていない。「M0431-108-理由1」（8→10）は計画の作成の前、「M0431-108-理由2」（10→12）は計画の作成の後に作った（正本の 2026/10/14・計画 2026/10/16・2026/10/17 と同じ前後）。"
    + "在庫8は、その前の入庫（0→8・在庫変動理由「M0431-108-入庫」）で作った");
});
シード("S-M04-31-ALERTOFF-109", [], async (c) => {
  書いてある(c.seedId, ["M0431-109-理由1"]);
  const code = コード("109", "P1");
  await 商品を作る(c.browser, c.seedId, "109", [{ p: "P1" }], c.issue);
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 8 }], "M0431-109-入庫");
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 2 }], "M0431-109-理由1");
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "109", 明細: [{ p: "P1", 在庫: 10 }] });
  c.issue("在庫変動履歴は入庫で作り、日時は書き換えていない。「M0431-109-理由1」（8→10）は計画の作成の前に作った（正本の 2026/10/14・計画 2026/10/16 と同じ前後）。在庫8は、その前の入庫（0→8・在庫変動理由「M0431-109-入庫」）で作った");
});

シード("S-M04-31-HISTLIST-110", NOEDIT, async (c) => {
  書いてある(c.seedId, ["M0431-110-理由1", "M0431-110-理由2", "M0431-110-理由3", "M0431-110-理由4", "M0431-110-区分"]);
  const code = コード("110", "P1");
  await 商品を作る(c.browser, c.seedId, "110", [{ p: "P1" }], c.issue);
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 6 }], "M0431-110-入庫");
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 2 }], "M0431-110-理由3");
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 2 }], "M0431-110-理由1");
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "110", 明細: [{ p: "P1", 在庫: 10 }] });
  await 在庫を変える(c.browser, c.seedId, "AE", [{ code, 数: 2 }], "M0431-110-理由2");
  await 在庫を変える(c.browser, c.seedId, "BE", [{ code, 数: 20 }], "M0431-110-入庫B");
  await 在庫を変える(c.browser, c.seedId, "BE", [{ code, 数: 5 }], "M0431-110-理由4");
  const 日時: Record<string, string> = {
    "M0431-110-入庫": "2026-10-04 09:00:00", "M0431-110-理由3": "2026-10-05 09:00:00", "M0431-110-理由1": "2026-10-14 09:00:00", "M0431-110-理由2": "2026-10-17 15:00:00",
    "M0431-110-入庫B": "2026-10-04 09:00:00", "M0431-110-理由4": "2026-10-17 16:00:00",
  };
  const 書いた: string[] = [];
  for (const [店舗ID, 区分] of [[試験支店ID, 1], [本店ID, 1]] as const) {
    for (const r of 在庫変動履歴の行(code, 店舗ID, 区分)) {
      const 正本 = 日時[r.理由];
      if (!正本) throw new Error(`${c.seedId}: ${code} の在庫変動履歴に、作っていない在庫変動理由「${r.理由}」の行がある`);
      const d = ずらす(`110:履歴:${r.理由}`, 正本);
      在庫変動履歴の日時を書く(c.seedId, code, r.id, d.DB);
      書いた.push(`${r.理由}（${r.前}→${r.後}）: ${d.日時}`);
    }
  }
  const 計画 = ずらす("110:作成日", "2026-10-16 10:00:00");
  計画の値を書く(c.seedId, id, 棚卸名("110"), { 作成日時: 計画.DB });
  c.issue(`在庫変動履歴は入庫（在庫変更CSV登録と承認）で作り、登録日時を DB で書いた（実行日を 2026/10/19 とみなしてずらした。棚卸在庫確認は実行日の1週間前の0時からの履歴を出す）: ${書いた.join("／")}。計画の作成日時 ${計画.日時}。`
    + "在庫6・在庫20は、その前の入庫（在庫変動理由「M0431-110-入庫」「M0431-110-入庫B」・1週間より前の日時）で作った。"
    + "補い: 在庫変動理由区分「M0431-110-区分」は作っていない（在庫変動区分のマスタはアプリが決めた値で、画面から足せない）。入庫/その他（区分の表示は「その他」）で作った");
});

シード("S-M04-31-LISTATTR-148", [], async (c) => {
  書いてある(c.seedId, ["最終更新日2026/10/11"]);
  await 商品と在庫(c, "148", [{ p: "P1", 在庫: { AE: 10 } }]);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "148", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8 }] });
  明細の値を書く(c.seedId, id, 棚卸名("148"), 明細の番号(id, コード("148", "P1")), { 更新日時: そのまま("2026-10-11 10:00:00") });
  c.issue("棚卸詳細の最終更新日を 2026-10-11 10:00:00 に DB で書いた（正本は日付だけ。画面では過去の日時にできない）。言語は日本語・状態はグッズ商品の NM");
});

シード("S-M04-31-DETATTR-150", [], async (c) => {
  書いてある(c.seedId, ["m0431-150-img.png", "2026/10/10 09:30"]);
  await 商品と在庫(c, "150", [{ p: "P1", 在庫: { AE: 12 } }]);
  const code = コード("150", "P1");
  const k = 規格の番号(code);
  const img = 規格に画像を足す(c.seedId, k.商品ID, k.商品規格ID, "m0431-150-img.png", 1);
  const id = await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "150", 明細: [{ p: "P1", 在庫: 12 }] });
  明細の値を書く(c.seedId, id, 棚卸名("150"), 明細の番号(id, code), { 作成日時: そのまま("2026-10-10 09:30:00") });
  c.issue(`商品画像: いまのアプリの商品登録編集画面には画像ファイルを選ぶ欄が無い（画像はカード詳細の画像を写す形でしか足せない。2026-11-19 の判断待ち6）ので、`
    + `E2E の商品（商品ID ${k.商品ID}）に商品画像の行（ファイル名「m0431-150-img.png」・商品画像ID ${img}）を足し、商品規格（${k.商品規格ID}）へ紐付けて DB で書いた。画像ファイルそのものはサーバーに置けない。`
    + "棚卸詳細の作成日時を 2026-10-10 09:30:00 に DB で書いた（画面では過去の日時にできない）");
});

// ---------------------------------------------------------------- 在庫反映（120・139・140・166・167）

シード("S-M04-31-RFNONIMP-120", NOEDIT, async (c) => {
  await 商品と在庫(c, "120", [{ p: "P1", 在庫: { AE: 10, AS: 7, BE: 99 } }, { p: "P2", 在庫: { AE: 20 } }]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "120", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }, { p: "P2", 在庫: 20, 棚卸: 20 }] });
});

function 権限のシード(seedId: string, 番号: "139" | "140", adm: Actor, op: Actor): void {
  シード(seedId, [], async (c) => {
    書いてある(seedId, [`m0431-${番号}-adm`, `m0431-${番号}-op`]);
    管理者の番号.set(adm.account.loginId, await 管理者を用意する(c.browser, adm, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID, 本店ID], email: `m0431_${番号}_adm@example.test` }));
    管理者の番号.set(op.account.loginId, await 管理者を用意する(c.browser, op, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID], email: `m0431_${番号}_op@example.test` }));
    c.issue(`管理者 m0431-${番号}-adm は「${adm.名前}」（${adm.account.loginId}・システム管理者・所属は試験支店・編集可能店舗は試験支店と本店）、`
      + `m0431-${番号}-op は「${op.名前}」（${op.account.loginId}・システム管理者。メンバー管理を操作できる）で、決まった印で1度だけ作って使い回す（前の実行で編集可能店舗が変わっていれば試験支店と本店へ戻す）`);
    await 商品と在庫(c, 番号, [{ p: "P1", 在庫: { AE: 10 } }]);
    await 計画を登録する(c.browser, seedId, c.notes, { 番号, 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
  });
}
権限のシード("S-M04-31-RFPERM-139", "139", ADM139, OP139);
権限のシード("S-M04-31-RFPERM-140", "140", ADM140, OP140);

シード("S-M04-31-CBSMPLUS-166", [], async (c) => {
  await 商品と在庫(c, "CB166", [{ p: "P1", 在庫: { AS: 10, AE: 10 } }]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB166", 在庫区分: "スマレジ", 明細: [{ p: "P1", 在庫: 10, 棚卸: 13, 確認: true }] });
  await 在庫を変える(c.browser, c.seedId, "AS", [{ code: コード("CB166", "P1"), 数: 2 }], `${c.seedId}試験用（計画の登録のあと）`);
  c.issue("店舗A・スマレジの在庫変動履歴は0件ではない（在庫10・12は入庫で作ったので、入庫の履歴がある）。ケースは在庫反映の前後の件数の差で確かめる");
});
シード("S-M04-31-CBSMMINUS-167", [], async (c) => {
  await 商品と在庫(c, "CB167", [{ p: "P1", 在庫: { AS: 10, AE: 10 } }]);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB167", 在庫区分: "スマレジ", 明細: [{ p: "P1", 在庫: 10, 棚卸: 8, 確認: true }] });
  c.issue("店舗A・スマレジの在庫変動履歴は0件ではない（在庫10は入庫で作ったので、入庫の履歴がある）。ケースは在庫反映の前後の件数の差で確かめる");
});

// ---------------------------------------------------------------- 入荷通知メール（132・133・134・156・165・168）

/** フロントの会員登録で本会員を作り、商品規格への入荷通知依頼（通知待ち）を DB で足す（seeds/m04-31-gf.ts と同じ） */
async function 本会員と依頼を作る(c: シードの文脈, 番号: string, 枝: string, code: string): Promise<void> {
  書いてある(c.seedId, [`m0431-${番号.toLowerCase()}-${枝}@example.test`]);
  const mail = GF依頼者のメール(番号, 枝);
  const ctx = await c.browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    await registerFrontMember(await ctx.newPage(), { 姓: "試験会員", 名: "入荷通知", セイ: "シケンカイイン", メイ: "ニュウカツウチ", メール: mail, パスワード: `Passw0rd!m0431${番号}${枝}` });
  } finally { await ctx.close(); }
  const 会員ID = await withAdminSession(c.browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`${c.seedId}: 会員 ${mail} を登録したが、会員一覧で ${st ?? "見つからない"}（本会員のはず）`);
    return customerIdByEmail(page, mail);
  });
  if (会員の状態(会員ID) !== "本会員") throw new Error(`${c.seedId}: 会員ID ${会員ID} の会員種別が「${会員の状態(会員ID)}」`);
  const k = 規格の番号(code);
  const r = 規格の入荷通知依頼を足す(会員ID, k.商品規格ID, false);
  if (!依頼が通知待ちか(r.依頼ID)) throw new Error(`${c.seedId}: 足した入荷通知依頼 ${r.依頼ID} が通知待ちでない`);
  c.issue(`会員 ${mail}（会員ID ${会員ID}）をフロントの会員登録で作り（本会員）、商品規格 ${k.商品規格ID}（${code}）への入荷通知依頼（依頼ID ${r.依頼ID}・通知待ち）を DB で足した（シード表のとおり DB へ直接登録。E2E の会員の行だけ）`);
}

const 公開 = { 商品: "公開", 規格: "公開" } as const;
const TC = "S-M04-31-ADM-NOEDIT";

シード("S-M04-31-NOTIFYSHOP-132", [TC], async (c) => {
  c.issue("管理者 m0431-132-adm（編集可能店舗は店舗Aと店舗TC東京2F）は、同じ条件の試験管理者A（試験支店。編集可能店舗は試験支店と本店）で読み替えた。店舗TC東京2F は本店（2026-12-08 依頼者「おすすめで」）");
  await 商品を作る(c.browser, c.seedId, "132", [{ p: "P1", 公開 }, { p: "P2", 公開 }], c.issue);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "132", 枝: "A", 明細: [{ p: "P1", 在庫: 0, 棚卸: 1, 確認: true }] });
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "132", 枝: "B", 店舗: "店舗B", 明細: [{ p: "P2", 在庫: 0, 棚卸: 1, 確認: true }] });
  await 本会員と依頼を作る(c, "132", "a", コード("132", "P1"));
  await 本会員と依頼を作る(c, "132", "b", コード("132", "P2"));
});

シード("S-M04-31-NOTIFYINC-133", [TC], async (c) => {
  await 商品を作る(c.browser, c.seedId, "133", [{ p: "P1", 公開 }, { p: "P2", 公開 }], c.issue);
  await 在庫を変える(c.browser, c.seedId, "BE", [{ code: コード("133", "P1"), 数: 3 }], `${c.seedId}試験用`);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "133", 店舗: "店舗B", 登録者: M0431_NOEDIT, 明細: [{ p: "P1", 在庫: 3, 棚卸: 5, 確認: true }, { p: "P2", 在庫: 0, 棚卸: 1, 確認: true }] });
  await 本会員と依頼を作る(c, "133", "a", コード("133", "P1"));
  await 本会員と依頼を作る(c, "133", "b", コード("133", "P2"));
});

シード("S-M04-31-NOTIFYPUB-134", [TC], async (c) => {
  await 商品を作る(c.browser, c.seedId, "134", [
    { p: "P1", 公開: { 商品: "非公開", 規格: "公開" } }, { p: "P2", 公開: { 商品: "公開", 規格: "非公開" } }, { p: "P3", 公開 },
  ], c.issue);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "134", 店舗: "店舗B", 登録者: M0431_NOEDIT, 明細: ["P1", "P2", "P3"].map((p) => ({ p, 在庫: 0, 棚卸: 1, 確認: true })) });
  await 本会員と依頼を作る(c, "134", "a", コード("134", "P1"));
  await 本会員と依頼を作る(c, "134", "b", コード("134", "P2"));
  await 本会員と依頼を作る(c, "134", "c", コード("134", "P3"));
});

シード("S-M04-31-NOTIFY2-156", [TC], async (c) => {
  await 商品を作る(c.browser, c.seedId, "156", [{ p: "P1", 公開 }], c.issue);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "156", 店舗: "店舗B", 登録者: M0431_NOEDIT, 明細: [{ p: "P1", 在庫: 0, 棚卸: 2, 確認: true }] });
  await 本会員と依頼を作る(c, "156", "a", コード("156", "P1"));
  await 本会員と依頼を作る(c, "156", "b", コード("156", "P1"));
});

シード("S-M04-31-CBNTFCHG-165", [TC], async (c) => {
  const code = コード("CB165", "P1");
  await 商品を作る(c.browser, c.seedId, "CB165", [{ p: "P1", 公開 }], c.issue);
  await 在庫を変える(c.browser, c.seedId, "BE", [{ code, 数: 2 }], `${c.seedId}試験用`);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB165", 店舗: "店舗B", 登録者: M0431_NOEDIT, 明細: [{ p: "P1", 在庫: 2, 棚卸: 5, 確認: true }] });
  await 在庫を変える(c.browser, c.seedId, "BE", [{ code, 数: -2 }], `${c.seedId}試験用（計画の登録のあと）`);
  c.issue("計画の登録のあとに、在庫変更CSV登録（廃棄/廃棄(破損)・-2）と承認で本店・EC-CUBE の現在庫を2から0にした");
  await 本会員と依頼を作る(c, "CB165", "a", code);
});

シード("S-M04-31-CBNTFNOCHG-168", [TC], async (c) => {
  await 商品を作る(c.browser, c.seedId, "CB168", [{ p: "P1", 公開 }], c.issue);
  await 計画を登録する(c.browser, c.seedId, c.notes, { 番号: "CB168", 店舗: "店舗B", 登録者: M0431_NOEDIT, 明細: [{ p: "P1", 在庫: 0, 棚卸: 3, 確認: true }] });
  await 本会員と依頼を作る(c, "CB168", "a", コード("CB168", "P1"));
});
