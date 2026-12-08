/**
 * A01-01 スマレジ連携処理のうち、店頭受取の受注をスマレジで決済・全キャンセルしたときの在庫のケース（043・044・045・068）のシード。
 * 正本: cases/A01-01_seed_data.tsv（S-A01-01-PICKRET-043・S-A01-01-PICKMIX-044/045・S-A01-01-CBPICKUP-068）。
 * 依頼者決定 2026-11-24「スマレジの試験環境を使って流す」・2026-12-07「スマレジの行はおすすめで進める」。
 *
 * 作り方（投入方法の順）:
 * - 商品: A01-01在庫申請者がグッズ商品CSV登録で登録し、ニアミントの規格をスマレジ連携フラグ「連携する」・スマレジ商品コードを入れて登録する
 *   （アプリがスマレジ試験環境へ商品を登録し、スマレジの商品ID が規格に入るまで待つ。seeds/a01-01-smaregi.ts と同じ）。
 * - 在庫: 在庫検索一覧の店舗ID 1・在庫場所の行から在庫編集（入庫/その他・理由「A01-01結合テスト」・仕入単価1000）を A01-01在庫申請者が登録し、
 *   A01-01試験管理者が承認する（1件ずつ登録して承認する）。
 * - 会員: フロントで会員を登録して本会員にする（seeds/f06-member.ts の 本会員を作る）。
 * - 店頭受取の受注: 会員がフロントで店頭受取の商品を3個、配送方法「店頭受取」・支払方法「店頭支払」で注文する。
 * - スマレジへの受注の登録: アプリの cron（10分ごと）が受注をスマレジの商品として載せるまで待つ（最長25分）。
 * - スマレジでの決済（043・044・045）: スマレジ試験環境の API で取引を登録し、取引の処理が終わって受注が「引渡し済み」になるまで待つ。
 *
 * 読み替え（reportSeedIssue・ケースの「正本の外の補い」・記録 review/smaregi_rows_2026-12-07.md）:
 * - 商品コードには実行の印を付ける（案A）。スマレジ商品コードは、正本の「商品コードと同じ値」でなく、20文字に収まる印つきの値にする（A01-01 の
 *   ほかのスマレジのシードと同じ。スマレジの商品コードが契約の中で重ならないように）。
 * - 「店頭受取注文のスマレジ連携バッチ（管理コマンド）をアプリケーションサーバーで1回実行」は行わない（依頼者 2026-11-20「バッチは流さない」・
 *   12/03「cron のバッチは流さず cron 後に確かめる」）。アプリの cron が受注をスマレジへ載せるまで待つ。
 * - 「スマレジ試験環境の管理画面で在庫数を10（5）に設定する」は行わない。E2E の資格情報には在庫を書き換える範囲が無く、アプリは商品を
 *   在庫管理対象外で登録する。ケースが確かめるのは EC-CUBE 側の在庫だけ。
 * - 「レジで決済」は、スマレジ試験環境の API の取引の登録で行う。受注の商品（スマレジの商品）の単価は受注の商品の合計（1000円×3個）にする。
 */
import { Browser, expect } from "@playwright/test";
import * as sm from "../db/a01_01_smaregi";
import * as a5 from "../db/a05_04_smaregi";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import * as api from "../lib/smaregi_api";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { openClassEdit, openClassList } from "../pages/admin/m03_30_products";
import { 連携するにして登録する } from "../pages/admin/m03_30_smaregi";
import { approveOne, fillStockEdit, searchApprovals, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { StockListPage } from "../pages/admin/stock_edit";
import { 会員が注文する } from "../pages/front/m05_11_order";
import { FrontMember } from "../pages/front/member_entry";
import { A0101試験管理者, A0101申請者 } from "./a01-01";
import { EC側の在庫を待つ, 本店の端末ID, 取引のメモ, 販売価格 } from "./a01-01-smaregi";
import { markedMail, 本会員を作る } from "./f06-member";

export type 受取の商品 = {
  記号: string; 正本のコード: string; 商品コード: string; 商品ID: string; 商品規格ID: string; スマレジ商品コード: string; スマレジ商品ID: string;
  EC在庫番号: string; スマレジ在庫番号: string;
};
export type 受取の作ったもの = {
  スマレジ店舗ID: string; 受取: 受取の商品; ついで?: 受取の商品; ついでの数: number;
  受注ID: string; 注文番号: string; 受注のスマレジコード: string; 受注のスマレジ商品ID: string;
  /** スマレジで決済した取引（043〜045） */
  取引ID: string;
};

const 作った = new Map<string, 受取の作ったもの>();
/** ケースから: シードが作ったもの（ケース番号で引く） */
export function 受取の作ったものの(号: string): 受取の作ったもの {
  const v = 作った.get(号);
  if (!v) throw new Error(`A01-01 ${号} の店頭受取のシードをまだ作っていない`);
  return v;
}

type 定め = {
  号: string;
  受取: { 正本のコード: string; 数: number; スマレジ在庫?: number };
  ついで?: { 正本のコード: string; 数: number };
  決済: boolean;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function 控える(notes: Notes, seedId: string, 呼び名: string, 値: string): void {
  const 文 = getSeed(seedId)["状態・属性"] + getSeed(seedId).投入方法;
  if (文.includes(呼び名) && 値) notes.set(呼び名, 値);
}

async function スマレジの商品IDを待つ(seedId: string, 商品コード: string): Promise<sm.規格> {
  const start = Date.now();
  for (;;) {
    const k = sm.規格の(商品コード);
    if (k.スマレジ商品ID) return k;
    const 失敗 = sm.商品の連携の処理(k.商品規格ID).filter((j) => j.状態 === "failed");
    if (失敗.length) throw new Error(`${seedId}: ${商品コード} のスマレジへの商品の登録が失敗した: ${JSON.stringify(失敗)}`);
    if (Date.now() - start > 180_000) throw new Error(`${seedId}: ${商品コード} のスマレジ商品ID が 180 秒たっても入らない`);
    await sleep(3000);
  }
}

/** 店舗ID 1・在庫場所の行から在庫編集（入庫/その他）を登録し、A01-01試験管理者が承認する */
async function 在庫を入れる(browser: Browser, seedId: string, a: { 本店名: string; p: 受取の商品; 場所: sm.在庫場所; 数: number }, issue: (m: string) => void): Promise<void> {
  const 在庫区分 = a.場所 === "EC-CUBE" ? "EC-CUBE" : "スマレジ";
  await withAdminSession(browser, A0101申請者.account, async (page) => {
    page.setDefaultTimeout(120_000);
    const list = await searchStockByCode(page, { 商品コード: a.p.商品コード, 店舗: a.本店名, 在庫区分 });
    const row = list.row(a.p.商品コード, a.本店名, 在庫区分);
    expect(await stockInRow(row), `${seedId}: 入庫の前の ${a.本店名}・${在庫区分}の在庫`).toBe(0);
    await row.locator("td.col-name a").click();
    await expect(page.locator("form#stock_approval_form"), `${seedId}: 在庫編集の画面`).toBeVisible({ timeout: 90_000 });
    await page.waitForLoadState("load");
    await fillStockEdit(page, { 在庫変動区分: "入庫/その他", 在庫変動理由: "A01-01結合テスト", 在庫増減数: String(a.数), 仕入単価: "1000", 承認通知先: A0101試験管理者.名前 });
    await submitStockEdit(page, `${seedId} の ${a.p.商品コード} の${在庫区分}の在庫編集（入庫${a.数}・仕入単価1000）`, issue);
  });
  await withAdminSession(browser, A0101試験管理者.account, async (page) => {
    page.setDefaultTimeout(180_000);
    await searchApprovals(page, { 店舗: a.本店名, 登録者: A0101申請者.名前 });
    await approveOne(page, "在庫編集", `${seedId} の ${a.p.商品コード} の${在庫区分}の在庫編集の承認`, issue);
  });
  const s = sm.本店の在庫(a.p.商品規格ID, a.場所);
  if (s.在庫 !== a.数) throw new Error(`${seedId}: ${a.p.商品コード} の店舗ID 1・在庫場所${在庫区分}の在庫が ${s.在庫}（${a.数} のはず）`);
  issue(`${seedId}: ${a.p.商品コード} の店舗ID 1・在庫場所${在庫区分}の在庫${a.数}は、${A0101申請者.名前} が在庫編集（入庫/その他・理由「A01-01結合テスト」・`
    + `在庫増減数${a.数}・仕入単価1000）を登録し、${A0101試験管理者.名前} が承認した`);
}

/** アプリ（cron。10分ごと）が店頭受取の受注をスマレジへ商品・在庫として載せるまで待つ（最長25分） */
async function スマレジに載るのを待つ(seedId: string, 受注ID: string): Promise<a5.受注> {
  const start = Date.now();
  for (;;) {
    const o = a5.受注の(受注ID);
    if (o.スマレジコード && o.スマレジ商品登録済み && o.スマレジ在庫登録済み) return o;
    if (o.スマレジ連携エラー) throw new Error(`${seedId}: 受注ID ${受注ID} のスマレジへの登録がエラー（${JSON.stringify(o)}）`);
    if (Date.now() - start > 1_500_000) throw new Error(`${seedId}: 受注ID ${受注ID} が 25 分たってもスマレジに載らない（${JSON.stringify(o)}）`);
    await sleep(15_000);
  }
}

/** 取引の処理が終わり、店頭受取の受注が「引渡し済み」になるまで待つ（最長5分） */
async function 引渡しを待つ(seedId: string, 取引ID: string, 受注ID: string): Promise<a5.受注> {
  const start = Date.now();
  for (;;) {
    const tx = sm.取引の処理(取引ID);
    const o = a5.受注の(受注ID);
    const 終わった = tx.length > 0 && tx.every((j) => j.状態 === "completed" || j.状態 === "failed");
    if (終わった && tx.some((j) => j.状態 === "failed")) throw new Error(`${seedId}: スマレジの取引 ${取引ID} の処理が失敗した: ${JSON.stringify(tx)}`);
    if (終わった && o.状態 === "引渡し済み") return o;
    if (Date.now() - start > 300_000) throw new Error(`${seedId}: 取引 ${取引ID} のあと 300 秒たっても受注 ${受注ID} が引渡し済みにならない（ステータス ${o.状態}・処理 ${JSON.stringify(tx)}）。前提不成立`);
    await sleep(5000);
  }
}

function defineA0101PickupSeed(seedId: string, d: 定め): void {
  defineSeed(seedId, { needs: ["S-A01-01-ADM"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const スマレジ店舗ID = sm.本店のスマレジ店舗ID();
    if (!スマレジ店舗ID) throw new Error(`${seedId}: 店舗ID 1 にスマレジの店舗ID が対応付けられていない`);
    // 商品（連携する）
    const defs = [{ 記号: "A", ...d.受取 }, ...(d.ついで ? [{ 記号: "B", ...d.ついで }] : [])];
    const 商品: 受取の商品[] = [];
    let 本店名 = "";
    await withAdminSession(browser, A0101申請者.account, async (page) => {
      page.setDefaultTimeout(120_000);
      本店名 = await new StockListPage(page).shopNameById("1");
      const categoryId = await readSupplyGoodsCategoryId(page);
      const codes = defs.map((p) => ({ ...p, 商品コード: rc(p.正本のコード) }));
      await registerGoodsCsv(page, {
        what: `${seedId}: グッズ商品CSV登録`, fileName: `${rc(`a0101-${d.号}-pickup`)}.csv`, categoryId,
        lines: codes.map((p) => ({
          code: p.商品コード, nameJp: p.商品コード, nameEn: p.商品コード,
          values: { "基準価格": String(販売価格), "販売価格": String(販売価格), "買取価格": "100", "原価単価": "0", "地域別販売制限": "0", "スマレジ連携フラグ": "0", "スマレジ商品コード": "", "部門ID": "" },
        })),
        onWarning: (w) => issue(`${seedId}: グッズ商品CSV登録の警告「${w}」`),
      });
      for (const p of codes) {
        const 商品ID = await openProductEditByCode(page, p.商品コード);
        const rows = await classRowsFromProductEdit(page, 商品ID);
        if (rows.length !== 1 || rows[0].商品コード !== p.商品コード || rows[0].状態 !== "NM") {
          throw new Error(`${seedId}: 取込直後の商品規格が、商品コード ${p.商品コード}・NM の1件でない: ${JSON.stringify(rows)}`);
        }
        await openClassList(page, 商品ID);
        await openClassEdit(page, 商品ID, rows[0].商品規格ID);
        const 入力 = `A0101P${d.号}${p.記号}${RUN_MARK}`.slice(0, 20);
        const 表示 = await 連携するにして登録する(page, { 商品コード: 入力 }, `${seedId}: ${p.商品コード} のスマレジ連携`, issue);
        if (表示 !== 入力) throw new Error(`${seedId}: 登録後のスマレジ商品コードが「${表示}」（入れた値「${入力}」）`);
        商品.push({ 記号: p.記号, 正本のコード: p.正本のコード, 商品コード: p.商品コード, 商品ID, 商品規格ID: rows[0].商品規格ID, スマレジ商品コード: 入力, スマレジ商品ID: "", EC在庫番号: "", スマレジ在庫番号: "" });
      }
    });
    for (const p of 商品) {
      p.スマレジ商品ID = (await スマレジの商品IDを待つ(seedId, p.商品コード)).スマレジ商品ID;
      p.EC在庫番号 = sm.本店の在庫(p.商品規格ID, "EC-CUBE").在庫番号;
      p.スマレジ在庫番号 = sm.本店の在庫(p.商品規格ID, "スマレジ").在庫番号;
      const sp = await api.商品(p.スマレジ商品ID);
      issue(`${seedId}: ${p.商品コード} を、スマレジ連携フラグ「連携する」・スマレジ商品コード「${p.スマレジ商品コード}」（実行の印つき。正本は商品コードと同じ値）で登録し、`
        + `アプリがスマレジ試験環境へ商品を登録した（スマレジの商品ID ${p.スマレジ商品ID}・商品コード ${sp.商品コード}・在庫管理区分 ${sp.在庫管理区分}）`);
    }
    const [A, B] = 商品;
    // 在庫
    await 在庫を入れる(browser, seedId, { 本店名, p: A, 場所: "EC-CUBE", 数: 10 }, issue);
    if (d.受取.スマレジ在庫 !== undefined) await 在庫を入れる(browser, seedId, { 本店名, p: A, 場所: "スマレジ", 数: d.受取.スマレジ在庫 }, issue);
    if (B) await 在庫を入れる(browser, seedId, { 本店名, p: B, 場所: "スマレジ", 数: 10 }, issue);
    issue(`${seedId}: スマレジ試験環境の在庫数の設定は行っていない（E2E の資格情報に在庫を書き換える範囲が無く、アプリは商品を在庫管理対象外でスマレジへ登録する）。ケースが確かめるのは EC-CUBE 側の在庫`);
    // 会員と店頭受取の受注
    const 前半 = `a0101p-${d.号}`;
    const パスワード = `Passw0rd-A0101P${d.号}`;
    const 会員ID = await 本会員を作る(browser, { 姓: "試験", 名: `A0101P${d.号}`, セイ: "シケン", メイ: "カイイン", 前半, パスワード, 電話番号: "0312345678" });
    const m: FrontMember = { 姓: "試験", 名: `A0101P${d.号}`, セイ: "シケン", メイ: "カイイン", メール: markedMail(前半), パスワード };
    issue(`${seedId}: 会員（会員ID ${会員ID}）をフロントの新規会員登録で登録して本会員にした（店頭販売の顧客グループには入れていない）`);
    const 結果 = await 会員が注文する(browser, m, [{ 商品ID: A.商品ID, 数量: d.受取.数 }], `${seedId}: 店頭受取の注文`, { 配送: "店頭受取", 支払候補: ["店頭支払"] });
    if (結果.配送方法 !== "店頭受取") throw new Error(`${seedId}: 配送方法「店頭受取」を選べなかった（選んだのは「${結果.配送方法}」）`);
    const 受注ID = a5.注文番号の受注ID(結果.注文番号);
    const 注文後 = sm.本店の在庫(A.商品規格ID, "EC-CUBE").在庫;
    if (注文後 !== 10 - d.受取.数) throw new Error(`${seedId}: 注文のあとの ${A.商品コード} の店舗ID 1・在庫場所EC-CUBEの在庫が ${注文後}（${10 - d.受取.数} のはず）`);
    issue(`${seedId}: 会員がフロントで ${A.商品コード} を ${d.受取.数} 個、配送方法「${結果.配送方法}」・支払方法「${結果.支払方法}」で注文した`
      + `（注文番号 ${結果.注文番号}・受注ID ${受注ID}）。店舗ID 1・在庫場所EC-CUBEの在庫が 10→${注文後} になった`);
    // スマレジへの受注の登録（cron）
    const start = Date.now();
    const o = await スマレジに載るのを待つ(seedId, 受注ID);
    const 受注のスマレジ商品ID = await api.商品IDの(o.スマレジコード);
    if (!受注のスマレジ商品ID) throw new Error(`${seedId}: スマレジ試験環境に商品コード ${o.スマレジコード} の商品が無い（1件で見つからない）`);
    issue(`${seedId}: 受注を、アプリ（10分ごとの cron）がスマレジ試験環境へ商品として載せた（商品コード ${o.スマレジコード}・スマレジの商品ID ${受注のスマレジ商品ID}・`
      + `待った時間 ${Math.round((Date.now() - start) / 1000)} 秒）。正本の「店頭受取注文のスマレジ連携バッチを1回実行」は行わず cron を待った（バッチは流さない）`);
    控える(notes, seedId, `〔スマレジ商品コード-A0101-${d.号}〕`, o.スマレジコード);
    // スマレジでの決済
    let 取引ID = "";
    const ついでの数 = d.ついで?.数 ?? 0;
    if (d.決済) {
      const 明細: api.明細[] = [{ 商品ID: 受注のスマレジ商品ID, 単価: 販売価格 * d.受取.数, 数: 1 }];
      if (B) 明細.push({ 商品ID: B.スマレジ商品ID, 単価: 販売価格, 数: ついでの数 });
      取引ID = await api.取引を登録する({ 店舗ID: スマレジ店舗ID, 端末ID: 本店の端末ID, 明細, メモ: 取引のメモ(`${seedId} 店頭受取の決済`) });
      const 後 = await 引渡しを待つ(seedId, 取引ID, 受注ID);
      if (B) await EC側の在庫を待つ(`${seedId}: ついで買いの ${B.商品コード}（取引 ${取引ID}）`, B.商品規格ID, 10 - ついでの数, 取引ID);
      const AのEC = sm.本店の在庫(A.商品規格ID, "EC-CUBE").在庫;
      if (AのEC !== 10 - d.受取.数) throw new Error(`${seedId}: 決済のあとの ${A.商品コード} の店舗ID 1・在庫場所EC-CUBEの在庫が ${AのEC}（${10 - d.受取.数} のまま のはず）。前提不成立`);
      const BのS = B ? sm.本店の在庫(B.商品規格ID, "スマレジ").在庫 : undefined;
      issue(`${seedId}: スマレジでの決済は、スマレジの API で取引（店舗ID ${スマレジ店舗ID}・端末ID ${本店の端末ID}・受注の商品 ${o.スマレジコード} を1点・単価 ${販売価格 * d.受取.数}`
        + `${B ? `、ついで買いの ${B.スマレジ商品コード} を ${ついでの数} 点・単価 ${販売価格}` : ""}）を登録して行った（取引ID ${取引ID}。レジの操作は E2E からできない）。`
        + `取引の処理のあと、受注のステータスが「${後.状態}」、${A.商品コード} の在庫場所EC-CUBEの在庫が ${AのEC} のまま`
        + `${B ? `、${B.商品コード} の在庫場所スマレジの在庫が ${BのS}` : ""} になったことを DB で確かめた`);
      控える(notes, seedId, `〔取引ID-A0101-${d.号}〕`, 取引ID);
    }
    if (!d.決済) {
      // 決済しないケース（068）の手順1は「履歴の件数を確認し、〔履歴件数-A0101-068〕として控える」と書く。
      // ハーネスは「以下〔…〕」の形だけを手順で控える呼び名として扱い、ほかの呼び名はケースを始める前に控えてあることを求めるので、
      // 手順1と同じ数え方（店舗ID 1 の在庫場所EC-CUBE・スマレジの在庫変動履歴の件数の合計）でシードの最後に控える。手順1は数え直して控えるので、判定のときに両方の値が同じかを確かめる
      const 件数 = sm.在庫変動履歴(A.EC在庫番号).length + sm.在庫変動履歴(A.スマレジ在庫番号).length;
      notes.setExtra(`〔履歴件数-A0101-${d.号}〕`, 件数);
      issue(`${seedId}: 〔履歴件数-A0101-${d.号}〕は手順1で控える呼び名だが、ハーネスが手順で控える呼び名を「以下〔…〕」の形でしか見分けないので、`
        + `シードの最後に手順1と同じ数え方（${A.商品コード} の店舗ID 1 の在庫場所EC-CUBE・スマレジの在庫変動履歴の件数の合計）で ${件数} 件を控えた。判定のときに手順1の数え直しの値と比べる`);
    }
    作った.set(d.号, { スマレジ店舗ID, 受取: A, ついで: B, ついでの数, 受注ID, 注文番号: 結果.注文番号, 受注のスマレジコード: o.スマレジコード, 受注のスマレジ商品ID, 取引ID });
  });
}

defineA0101PickupSeed("S-A01-01-PICKRET-043", { 号: "043", 受取: { 正本のコード: "SMA-A01-043-A", 数: 3 }, 決済: true });
defineA0101PickupSeed("S-A01-01-PICKMIX-044", { 号: "044", 受取: { 正本のコード: "SMA-A01-044-A", 数: 3 }, ついで: { 正本のコード: "SMA-A01-044-B", 数: 2 }, 決済: true });
defineA0101PickupSeed("S-A01-01-PICKMIX-045", { 号: "045", 受取: { 正本のコード: "SMA-A01-045-A", 数: 3 }, ついで: { 正本のコード: "SMA-A01-045-B", 数: 2 }, 決済: true });
defineA0101PickupSeed("S-A01-01-CBPICKUP-068", { 号: "068", 受取: { 正本のコード: "SMA-A0101-CB068", 数: 3, スマレジ在庫: 5 }, 決済: false });
