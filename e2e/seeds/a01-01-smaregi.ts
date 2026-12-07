/**
 * A01-01 スマレジ連携処理のうち、スマレジの取引（販売・全キャンセル）から EC-CUBE のスマレジ在庫・在庫変動履歴への反映のケースのシード。
 * 正本: cases/A01-01_seed_data.tsv（003・037〜041・047〜049・054・057・063〜066 が使うもの）。依頼者決定 2026-12-07「スマレジの行はおすすめで進める」。
 *
 * - 商品: 申請者（S-A01-01-ADM の A01-01在庫申請者。群AAは S-A01-01-AA-DASH）がグッズ商品CSV登録で登録し、ニアミントの規格を
 *   スマレジ連携フラグ「連携する」・スマレジ商品コードを入れて登録する。アプリがスマレジ試験環境へ商品を登録し、スマレジの商品ID が規格に入るまで待つ。
 * - EC-CUBE の店舗ID 1・在庫場所スマレジの在庫10: 正本どおり、在庫編集（入庫/その他・在庫増減数10・仕入単価1000）を申請者が登録し、
 *   A01-01試験管理者（群AAは S-A01-01-AA-ADM）が承認する。037・038 は正本が「在庫変動履歴を作らずに DB へ直接設定する」と定めるので、
 *   E2E の在庫の行だけ DB で設定する（lib/db_write.ts）。
 * - 「事前準備でスマレジから販売した取引」（039・040・041・048・064）: スマレジの API で取引を登録し、EC-CUBE の在庫が減るまで待って、取引ID を控える。
 *
 * 読み替え（reportSeedIssue とケースの「正本の外の補い」に残す）:
 * - 商品コード・スマレジ商品コードには実行の印を付ける（案A）。正本の「90100001」などの決まった値は、スマレジの商品コードが契約の中で重ならないように
 *   印を付けた値で作り、ケースの文の値も同じく読む。
 * - 「スマレジ試験環境の管理画面で、店舗の在庫数を10に設定する」は行わない。E2E の資格情報には在庫を書き換える範囲が無く、アプリはスマレジへ
 *   商品を「在庫管理対象外」で登録する（SmaregiProductClassUpsertAction の在庫管理区分 1 固定）。ケースが確かめるのは EC-CUBE 側の在庫・履歴だけ。
 *   スマレジ側の在庫は、取引の前後の在庫変動（API）で読んで注記に残す。
 * - 部門は、スマレジへ連携される部門の「ショーケースシングル」を選ぶ（M03-30 と同じ。正本は選択肢の先頭）。
 * - 承認部署「A01-01AA試験部署」は所属のマスタに無いので、既存の「試験所属A」で読む（S-A01-01-ADM と同じ）。
 */
import { Browser, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import * as sm from "../db/a01_01_smaregi";
import * as a0101 from "../db/a01_01";
import { 所属がある } from "../db/m04_21_x";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import * as api from "../lib/smaregi_api";
import { withAdminSession } from "../lib/session";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { openClassEdit, openClassList } from "../pages/admin/m03_30_products";
import { 連携するにして登録する } from "../pages/admin/m03_30_smaregi";
import { approveOne, fillStockEdit, searchApprovals, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { StockListPage } from "../pages/admin/stock_edit";
import { A0101試験管理者, A0101申請者 } from "./a01-01";
import { 人, 人の, 管理者を用意する, 試験所属 } from "./m04-21-q";

/** スマレジ試験環境の、店舗ID 1 に対応する店舗の端末（2026-12-07 にスマレジの取引の一覧で、この店舗の取引に使われている端末を確かめた） */
export const 本店の端末ID = "7";
/** 取引のメモ（スマレジ側で E2E の取引と分かるように） */
export const 取引のメモ = (what: string) => `E2E 結合テスト ${what} ${RUN_MARK}`;
/** 販売価格（グッズ商品CSV登録の販売価格。取引の単価に使う） */
export const 販売価格 = 1000;

export const 群AA試験管理者: 人 = 人の("a0101aa_admin", "A01-01群AA試験管理者", "Passw0rd-A0101AA");
export const 群AA状態確認者: 人 = 人の("a0101aa_dash", "A01-01群AA状態確認者", "Passw0rd-A0101AAD");

export type 作った商品 = {
  記号: string; 正本のコード: string; 商品コード: string; 商品ID: string; 商品規格ID: string;
  スマレジ商品コード: string; スマレジ商品ID: string; スマレジ在庫番号: string;
};
export type 作ったもの = { 本店名: string; スマレジ店舗ID: string; 商品: 作った商品[]; 先の取引ID: string; 先の販売数: number };

const 作った = new Map<string, 作ったもの>();
/** ケースから: シードが作った商品（ケース番号で引く） */
export function 作ったものの(号: string): 作ったもの {
  const v = 作った.get(号);
  if (!v) throw new Error(`A01-01 ${号} のシードをまだ作っていない`);
  return v;
}

type 定め = {
  seedId: string; 号: string;
  商品: { 記号: string; 正本のコード: string }[];
  在庫の入れ方: "在庫編集" | "DB";
  /** DB で入れるときの総原価（在庫編集は仕入単価1000で入れるので総原価10000） */
  DBの総原価?: number;
  先の販売?: number;
  群AA?: boolean;
};

const 待ち上限ms = 300_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function スマレジの商品IDを待つ(seedId: string, 商品コード: string): Promise<sm.規格> {
  const start = Date.now();
  for (;;) {
    const k = sm.規格の(商品コード);
    if (k.スマレジ商品ID) return k;
    const 失敗 = sm.商品の連携の処理(k.商品規格ID).filter((j) => j.状態 === "failed");
    if (失敗.length) throw new Error(`${seedId}: ${商品コード} のスマレジへの商品の登録が失敗した: ${JSON.stringify(失敗)}`);
    if (Date.now() - start > 180_000) throw new Error(`${seedId}: ${商品コード} のスマレジ商品ID が 180 秒たっても入らない（処理: ${JSON.stringify(sm.商品の連携の処理(k.商品規格ID))}）`);
    await sleep(3000);
  }
}

async function 在庫編集で入れて承認する(browser: Browser, seedId: string, a: { 本店名: string; 商品コード: string; 申請者: 人; 承認者: 人 }, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, a.申請者.account, async (page) => {
    page.setDefaultTimeout(120_000);
    const list = await searchStockByCode(page, { 商品コード: a.商品コード, 店舗: a.本店名, 在庫区分: "スマレジ" });
    const row = list.row(a.商品コード, a.本店名, "スマレジ");
    expect(await stockInRow(row), `${seedId}: 入庫の前の ${a.本店名}・スマレジの在庫`).toBe(0);
    await row.locator("td.col-name a").click();
    await expect(page.locator("form#stock_approval_form"), `${seedId}: 在庫編集の画面`).toBeVisible({ timeout: 90_000 });
    await page.waitForLoadState("load");
    await fillStockEdit(page, { 在庫変動区分: "入庫/その他", 在庫変動理由: "A01-01結合テスト", 在庫増減数: "10", 仕入単価: "1000", 承認通知先: a.承認者.名前 });
    await submitStockEdit(page, `${seedId} の ${a.商品コード} の在庫編集（入庫10・仕入単価1000）`, issue);
  });
  await withAdminSession(browser, a.承認者.account, async (page) => {
    page.setDefaultTimeout(180_000);
    await searchApprovals(page, { 店舗: a.本店名, 登録者: a.申請者.名前 });
    await approveOne(page, "在庫編集", `${seedId} の ${a.商品コード} の在庫編集の承認`, issue);
  });
}

/** EC-CUBE の店舗ID 1・在庫場所スマレジの在庫が、want になるまで待つ（取引の処理が失敗したら投げる） */
export async function EC側の在庫を待つ(what: string, 商品規格ID: string, want: number, 取引ID: string): Promise<sm.在庫> {
  const start = Date.now();
  for (;;) {
    const s = sm.本店の在庫(商品規格ID, "スマレジ");
    if (s.在庫 === want) return s;
    const 失敗 = sm.取引の処理(取引ID).filter((j) => j.状態 === "failed");
    if (失敗.length) throw new Error(`${what}: スマレジの取引 ${取引ID} の処理が失敗した: ${JSON.stringify(失敗)}`);
    if (Date.now() - start > 待ち上限ms) throw new Error(`${what}: EC-CUBE の店舗ID 1・在庫場所スマレジの在庫が ${待ち上限ms / 1000} 秒たっても ${want} にならない（いま ${s.在庫}。取引の処理 ${JSON.stringify(sm.取引の処理(取引ID))}）`);
    await sleep(5000);
  }
}

function 控える(notes: Notes, seedId: string, 呼び名: string, 値: string): void {
  const 定め文 = getSeed(seedId)["状態・属性"] + getSeed(seedId).投入方法;
  if (定め文.includes(呼び名) && 値) notes.set(呼び名, 値);
}

function 定める(d: 定め): void {
  const needs = d.群AA ? ["S-A01-01-AA-ADM", "S-A01-01-AA-DASH"] : ["S-A01-01-ADM"];
  defineSeed(d.seedId, { needs }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(d.seedId, m);
    const 申請者 = d.群AA ? 群AA状態確認者 : A0101申請者;
    const 承認者 = d.群AA ? 群AA試験管理者 : A0101試験管理者;
    const スマレジ店舗ID = sm.本店のスマレジ店舗ID();
    if (!スマレジ店舗ID) throw new Error(`${d.seedId}: 店舗ID 1 にスマレジの店舗ID が対応付けられていない`);
    const 商品: 作った商品[] = [];
    let 本店名 = "";
    await withAdminSession(browser, 申請者.account, async (page) => {
      page.setDefaultTimeout(120_000);
      本店名 = await new StockListPage(page).shopNameById("1");
      const categoryId = await readSupplyGoodsCategoryId(page);
      const codes = d.商品.map((p) => ({ ...p, 商品コード: rc(p.正本のコード) }));
      await registerGoodsCsv(page, {
        what: `${d.seedId}: グッズ商品CSV登録`, fileName: `${rc(`a0101-${d.号}-goods`)}.csv`, categoryId,
        lines: codes.map((p) => ({
          code: p.商品コード, nameJp: p.商品コード, nameEn: p.商品コード,
          values: { "基準価格": String(販売価格), "販売価格": String(販売価格), "買取価格": "100", "原価単価": "0", "地域別販売制限": "0", "スマレジ連携フラグ": "0", "スマレジ商品コード": "", "部門ID": "" },
        })),
        onWarning: (w) => issue(`${d.seedId}: グッズ商品CSV登録の警告「${w}」`),
      });
      for (const p of codes) {
        const 商品ID = await openProductEditByCode(page, p.商品コード);
        const rows = await classRowsFromProductEdit(page, 商品ID);
        if (rows.length !== 1 || rows[0].商品コード !== p.商品コード || rows[0].状態 !== "NM") {
          throw new Error(`${d.seedId}: 取込直後の商品規格が、商品コード ${p.商品コード}・NM の1件でない: ${JSON.stringify(rows)}`);
        }
        await openClassList(page, 商品ID);
        await openClassEdit(page, 商品ID, rows[0].商品規格ID);
        const 入力 = `A0101${d.号}${p.記号}${RUN_MARK}`.slice(0, 20);
        const 表示 = await 連携するにして登録する(page, { 商品コード: 入力 }, `${d.seedId}: ${p.商品コード} のスマレジ連携`, issue);
        if (表示 !== 入力) throw new Error(`${d.seedId}: 登録後のスマレジ商品コードが「${表示}」（入れた値「${入力}」）`);
        商品.push({ 記号: p.記号, 正本のコード: p.正本のコード, 商品コード: p.商品コード, 商品ID, 商品規格ID: rows[0].商品規格ID, スマレジ商品コード: 入力, スマレジ商品ID: "", スマレジ在庫番号: "" });
      }
    });
    for (const p of 商品) {
      const k = await スマレジの商品IDを待つ(d.seedId, p.商品コード);
      p.スマレジ商品ID = k.スマレジ商品ID;
      const s = sm.本店の在庫(p.商品規格ID, "スマレジ");
      if (s.店頭受取分) throw new Error(`${d.seedId}: ${p.商品コード} の店舗ID 1・在庫場所スマレジの在庫が店頭受取分になっている`);
      p.スマレジ在庫番号 = s.在庫番号;
      const sp = await api.商品(p.スマレジ商品ID);
      issue(`${d.seedId}: ${p.商品コード} を、スマレジ連携フラグ「連携する」・スマレジ商品コード「${p.スマレジ商品コード}」（実行の印つき）で登録し、アプリがスマレジ試験環境へ商品を登録した（スマレジの商品ID ${p.スマレジ商品ID}・商品コード ${sp.商品コード}・在庫管理区分 ${sp.在庫管理区分}）`);
      控える(notes, d.seedId, `〔商品ID-${p.正本のコード}〕`, p.商品ID);
    }
    // EC-CUBE の店舗ID 1・在庫場所スマレジの在庫10
    for (const p of 商品) {
      if (d.在庫の入れ方 === "DB") {
        const 前 = sm.在庫変動履歴(p.スマレジ在庫番号);
        if (前.length !== 0) throw new Error(`${d.seedId}: ${p.商品コード} の在庫変動履歴が既に ${前.length} 件ある`);
        sm.本店のスマレジ在庫を直接設定する(`${d.seedId}: ${p.商品コード} の在庫10`, p.商品コード, p.スマレジ在庫番号, 10, d.DBの総原価 ?? 0);
        issue(`${d.seedId}: ${p.商品コード} の店舗ID 1・在庫場所スマレジの在庫10・総原価${d.DBの総原価 ?? 0}は、正本どおり在庫変動履歴を作らずに DB で設定した（E2E の在庫の行だけ）`);
      } else {
        await 在庫編集で入れて承認する(browser, d.seedId, { 本店名, 商品コード: p.商品コード, 申請者, 承認者 }, issue);
        issue(`${d.seedId}: ${p.商品コード} の店舗ID 1・在庫場所スマレジの在庫10は、${申請者.名前} が在庫編集（入庫/その他・在庫増減数10・仕入単価1000）を登録し、${承認者.名前} が承認した`);
      }
      const s = sm.本店の在庫(p.商品規格ID, "スマレジ");
      const 総原価 = d.在庫の入れ方 === "DB" ? d.DBの総原価 ?? 0 : 10000;
      if (s.在庫 !== 10 || s.総原価 !== 総原価) throw new Error(`${d.seedId}: ${p.商品コード} の店舗ID 1・在庫場所スマレジが 在庫${s.在庫}・総原価${s.総原価}（在庫10・総原価${総原価} のはず）`);
    }
    issue(`${d.seedId}: スマレジ試験環境の在庫数を10に設定する手順は行っていない（E2E の資格情報に在庫を書き換える範囲が無く、アプリは商品を在庫管理対象外でスマレジへ登録する）。ケースが確かめるのは EC-CUBE 側の在庫・履歴`);
    let 先の取引ID = "";
    if (d.先の販売) {
      const p = 商品[0];
      先の取引ID = await api.取引を登録する({
        店舗ID: スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: [{ 商品ID: p.スマレジ商品ID, 単価: 販売価格, 数: d.先の販売 }], メモ: 取引のメモ(`${d.seedId} 事前の販売`),
      });
      const s = await EC側の在庫を待つ(`${d.seedId}: 事前の販売（取引 ${先の取引ID}）`, p.商品規格ID, 10 - d.先の販売, 先の取引ID);
      const 総原価の期待 = 1000 * (10 - d.先の販売);
      if (s.総原価 !== 総原価の期待) throw new Error(`${d.seedId}: 事前の販売のあとの総原価が ${s.総原価}（${総原価の期待} のはず）。前提不成立`);
      const 変動 = (await api.在庫変動の一覧(p.スマレジ商品ID, スマレジ店舗ID, 5)).map((v) => `${v.番号}:${v.区分}:${v.数}→${v.変動後の在庫}`);
      issue(`${d.seedId}: 事前の販売は、スマレジの API で取引（店舗ID ${スマレジ店舗ID}・端末ID ${本店の端末ID}・${p.スマレジ商品コード} を ${d.先の販売} 個・単価${販売価格}）を登録して行った（取引ID ${先の取引ID}。レジの操作は E2E からできない）。EC-CUBE の店舗ID 1・在庫場所スマレジの在庫 ${s.在庫}・総原価 ${s.総原価} になったことを DB で確かめた。スマレジ側の在庫変動（新しい順）: ${変動.join("、")}`);
      控える(notes, d.seedId, `〔取引ID-A0101-${d.号}〕`, 先の取引ID);
    }
    作った.set(d.号, { 本店名, スマレジ店舗ID, 商品, 先の取引ID, 先の販売数: d.先の販売 ?? 0 });
  });
}

// ---------------------------------------------------------------- 共通（群AA と状態確認者）

defineSeed("S-A01-01-DASH", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "非同期処理の状態確認者（別のブラウザでジョブの状態を見る人）は作っていない。ケースの中で、そのケースの取引・在庫変動の非同期処理と、元になった Webhook の受信の状態を DB で確かめる（共有の開発環境では、ほかの方の処理があり、環境全体の待機中・実行中を0件にして待つことはできない）");
});

defineSeed("S-A01-01-AA-ENV", async ({ seed }) => {
  const s = a0101.連携の様子();
  if (!s.店舗のスマレジ店舗ID) throw new Error("S-A01-01-AA-ENV: 店舗ID 1 にスマレジの店舗IDが対応付けられていない");
  if (s.直近3日のAPI呼出 === 0 || s.直近3日のWebhook受信 === 0) {
    throw new Error(`S-A01-01-AA-ENV: 直近3日のスマレジAPIの呼出 ${s.直近3日のAPI呼出} 件・Webhookの受信 ${s.直近3日のWebhook受信} 件（連携が動いていない可能性）`);
  }
  reportSeedIssue(seed.シードID, `スマレジの接続の設定（共有の設定）は書き換えない。開発環境の DB で、店舗ID 1 のスマレジ店舗ID「${s.店舗のスマレジ店舗ID}」、直近3日のスマレジAPIの呼出 ${s.直近3日のAPI呼出} 件・Webhookの受信 ${s.直近3日のWebhook受信} 件を確かめた（スマレジ試験環境と連携している）`);
});

for (const [seedId, p] of [["S-A01-01-AA-ADM", 群AA試験管理者], ["S-A01-01-AA-DASH", 群AA状態確認者]] as const) {
  defineSeed(seedId, async ({ browser, seed }) => {
    if (!所属がある(試験所属)) throw new Error(`所属のマスタに「${試験所属}」が無い（所属は足さない）`);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => { await 管理者を用意する(page, p, "1"); });
    await withAdminSession(browser, p.account, async () => undefined);
    reportSeedIssue(seed.シードID, `${p.名前}（${p.account.loginId}）をメンバー管理で登録した（あれば使う）。権限はシステム管理者（在庫の承認ができる）、所属店舗・デフォルト検索表示店舗・編集可能店舗は店舗ID 1。所属「A01-01AA試験部署」は所属のマスタに無いので既存の「${試験所属}」で読んだ（所属は足さない）`);
    if (seedId === "S-A01-01-AA-DASH") reportSeedIssue(seed.シードID, "非同期処理の状態は、ケースの中で画面（在庫検索一覧・在庫変動履歴）に結果が出るまで待って確かめる。この管理者は、群AA の商品の登録と在庫編集の申請に使う（正本どおり）");
  });
}

// ---------------------------------------------------------------- 商品

定める({ seedId: "S-A01-01-SALE-003", 号: "003", 商品: [{ 記号: "", 正本のコード: "SMA-A01-001-003" }], 在庫の入れ方: "在庫編集" });
定める({ seedId: "S-A01-01-HISTSALE-037", 号: "037", 商品: [{ 記号: "", 正本のコード: "SMA-A01-037-001" }], 在庫の入れ方: "DB", DBの総原価: 0 });
定める({ seedId: "S-A01-01-HISTCOSTSALE-038", 号: "038", 商品: [{ 記号: "", 正本のコード: "SMA-A01-038-001" }], 在庫の入れ方: "DB", DBの総原価: 10000 });
定める({ seedId: "S-A01-01-HISTRET-039", 号: "039", 商品: [{ 記号: "", 正本のコード: "SMA-A01-039-001" }], 在庫の入れ方: "在庫編集", 先の販売: 3 });
定める({ seedId: "S-A01-01-HISTRETCOST-040", 号: "040", 商品: [{ 記号: "", 正本のコード: "SMA-A01-040-001" }], 在庫の入れ方: "在庫編集", 先の販売: 3 });
定める({ seedId: "S-A01-01-HISTRETPRICE-041", 号: "041", 商品: [{ 記号: "", 正本のコード: "SMA-A01-041-001" }], 在庫の入れ方: "在庫編集", 先の販売: 3 });
定める({ seedId: "S-A01-01-SALE-047", 号: "047", 商品: [{ 記号: "", 正本のコード: "SMA-A0101-047" }], 在庫の入れ方: "在庫編集" });
定める({ seedId: "S-A01-01-RETURN-048", 号: "048", 商品: [{ 記号: "", 正本のコード: "SMA-A0101-048" }], 在庫の入れ方: "在庫編集", 先の販売: 1 });
定める({
  seedId: "S-A01-01-SALEMULTI-049", 号: "049",
  商品: [{ 記号: "A", 正本のコード: "SMA-A0101-049-A" }, { 記号: "B", 正本のコード: "SMA-A0101-049-B" }], 在庫の入れ方: "在庫編集",
});
定める({ seedId: "S-A01-01-SALEALL-054", 号: "054", 商品: [{ 記号: "", 正本のコード: "SMA-A0101-054" }], 在庫の入れ方: "在庫編集" });
定める({ seedId: "S-A01-01-SALETWICE-057", 号: "057", 商品: [{ 記号: "", 正本のコード: "SMA-A0101-057" }], 在庫の入れ方: "在庫編集" });
定める({ seedId: "S-A01-01-AA-SALE-063", 号: "063", 商品: [{ 記号: "", 正本のコード: "90100001" }], 在庫の入れ方: "在庫編集", 群AA: true });
定める({ seedId: "S-A01-01-AA-RETURN-064", 号: "064", 商品: [{ 記号: "", 正本のコード: "90100002" }], 在庫の入れ方: "在庫編集", 先の販売: 2, 群AA: true });
定める({ seedId: "S-A01-01-AA-SALE-065", 号: "065", 商品: [{ 記号: "", 正本のコード: "90100003" }], 在庫の入れ方: "在庫編集", 群AA: true });
定める({ seedId: "S-A01-01-AA-SALE-066", 号: "066", 商品: [{ 記号: "", 正本のコード: "90100004" }], 在庫の入れ方: "在庫編集", 群AA: true });
