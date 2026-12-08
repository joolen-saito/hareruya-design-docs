/**
 * M03-32 高額商品価格変更CSV登録のうち、スマレジ連携のケース（049〜054・056〜058・060〜062・084〜086。059 は実施不可のまま）の画面シード。
 * 正本: cases/M03-32_seed_data.tsv。依頼者決定 2026-11-24「スマレジの試験環境を使って流す」（M03-30 のスマレジのケースと同じ作り方）。
 *
 * 作り方（シード表の投入方法の順。seeds/m03-30-smaregi.ts と同じ）:
 * 1. グッズ商品CSV登録で商品を1件登録する（状態ニアミント・セールフラグ無効・販売価格=基準価格の規格が1件できる）。
 * 2. シングルカードの商品は、商品登録編集画面のカード指定で、カード検索の結果の先頭のカードを指定して「商品を登録」する。
 * 3. 状態ニアミントの規格は、商品規格登録編集画面で高額商品コード・価格・公開を入れて登録する（pages/admin/m03_32_high_price_csv.ts の registerHighPriceClass）。
 *    スマレジ連携「連携する」の規格は、続けて部門にショーケースを入れ、連携フラグを「連携する」にして登録する（保存のときにアプリがスマレジの試験環境へ商品を登録する）。
 *    状態スライトリープレイドの規格は、正本どおり商品を「<商品コード>-CSV」（084〜086 は「M32CB08xC」）で登録し、商品規格一覧の「新規作成」で
 *    正本の商品コード・高額商品コードを入れて登録する（取込でできたニアミントの規格はそのまま残る。高額商品コードが空なので取込の対象にならない）。
 * 4. 取込ファイル（見出し「商品コード,基準価格」・UTF-8・カンマ区切り・LF）を e2e/.state/m03-32-smaregi/<番号>/ に作る。
 *
 * シードでの解釈（エビデンスの注記・記録 review/smaregi_rows_2026-12-07.md にも書く）:
 * - 商品コード・高額商品コード・取込ファイル名には実行の印を付ける（2026-10-28 案A）。取込ファイルの中の商品コードも印つきの値。
 * - 「スマレジ商品ID=SMR-M0332-…」は、アプリがスマレジの試験環境へ商品を登録したときに振られた値で読む。グッズ商品はスマレジ商品コードを自動で振らないので、
 *   実行の印つきの値を入力する。
 * - 084・085（状態ニアミント）は、正本では商品を「M32CB08xC」で登録してから規格の商品コードを「M32CB08xS」に書き換えるが、商品を初めから「M32CB08xS」で
 *   登録した（規格の商品コードの書き換えを省いた。取込が見る規格の商品コード・高額商品コードは正本どおり）。
 * - 割引率は、カード指定の「商品を登録」で画面が先頭の選択肢（販売割引率に登録済みのもの）を入れる（正本どおり）。高額商品価格変更CSVは基準価格と販売価格を
 *   CSVの基準価格にし、スマレジの商品単価には基準価格を送るので、割引率は結果に効かない（SimpleHighPriceImportHandler）。
 * - 部門は、スマレジへ連携される部門（ショーケースシングル）を選ぶ（M03-30 と同じ。084 の正本は「ショーケース品」）。
 * - 「当該規格のスマレジAPI呼出記録は0件」「スマレジAPI呼出記録を全件削除して0件にする」は、記録を消さず、ケースで取込の前の番号の最大を控え、
 *   それより後の呼出だけを見る（前後の差）。
 */
import fs from "node:fs";
import path from "node:path";
import { Page } from "@playwright/test";
import { SETUP_ADMIN, STATE_DIR } from "../config/env";
import { getSeed } from "../lib/catalog";
import { csvLine } from "../lib/csv";
import { count } from "../lib/db";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import * as sm30 from "../db/m03_30_smaregi";
import * as sm from "../db/m03_32_smaregi";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { assignFirstCardAnyName, openClassEdit, openClassList, registerGoodsProduct } from "../pages/admin/m03_30_products";
import { 規格を新規登録する, 連携するにして登録する } from "../pages/admin/m03_30_smaregi";
import { registerHighPriceClass } from "../pages/admin/m03_32_high_price_csv";
import { createTestAdmin } from "./m03-32";

const HEADER = ["商品コード", "基準価格"];
const DIR = path.join(STATE_DIR, "m03-32-smaregi");

type 定め = {
  seedId: string;
  /** 状態SPの規格の商品で、グッズ商品CSV登録に使う商品コード（取込でできるニアミントの規格の商品コード） */
  CSVのコード?: string;
  /** 控えの番号（"049"・"CB084"） */
  号: string;
  /** 正本の商品コード */
  商品コード: string;
  /** 正本の高額商品コード */
  高額商品コード: string;
  種別: "カード" | "グッズ";
  状態: "NM" | "SP";
  基準価格: number;
  連携: boolean;
  /** 取込ファイル（正本の名前）と、ファイルの基準価格 */
  ファイル名: string;
  取込の基準価格: number;
};

export type 作ったもの = {
  商品ID: string; 商品規格ID: string; 商品コード: string; スマレジ商品コード: string; 高額商品コード: string;
  ファイル: string; ファイル名: string; 連携前: sm30.連携の状態;
};
const 作った = new Map<string, 作ったもの>();
export function 作ったものの(seedId: string): 作ったもの {
  const v = 作った.get(seedId);
  if (!v) throw new Error(`${seedId} はまだ作っていない`);
  return v;
}

function 取込ファイルを書く(d: 定め, 商品コード: string): { ファイル: string; ファイル名: string } {
  const dir = path.join(DIR, d.号);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(d.ファイル名);
  const ファイル名 = `${rc(path.basename(d.ファイル名, ext))}${ext}`;
  const ファイル = path.join(dir, ファイル名);
  fs.writeFileSync(ファイル, [HEADER, [商品コード, String(d.取込の基準価格)]].map((r) => csvLine(r)).join("\n") + "\n", "utf-8");
  return { ファイル, ファイル名 };
}

async function 作る(page: Page, d: 定め, issue: (m: string) => void): Promise<Omit<作ったもの, "ファイル" | "ファイル名" | "連携前">> {
  const 規格のコード = rc(d.商品コード);
  const 商品のコード = d.状態 === "NM" ? 規格のコード : rc(d.CSVのコード ?? `${d.商品コード}-CSV`);
  const 高額 = rc(d.高額商品コード);
  const 価格 = String(d.基準価格);
  await registerGoodsProduct(page, {
    what: d.seedId, code: 商品のコード, nameJp: 商品のコード, nameEn: 商品のコード, onIssue: issue,
    values: { "基準価格": 価格, "販売価格": 価格, "買取価格": "100", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0", "スマレジ商品コード": "", "部門ID": "" },
  });
  const 商品ID = await openProductEditByCode(page, 商品のコード);
  const rows = await classRowsFromProductEdit(page, 商品ID);
  if (rows.length !== 1 || rows[0].商品コード !== 商品のコード || rows[0].状態 !== "NM") {
    throw new Error(`${d.seedId}: 取込直後の商品規格が、商品コード ${商品のコード}・NM の1件でない: ${JSON.stringify(rows)}`);
  }
  const NM規格ID = rows[0].商品規格ID;
  if (d.種別 === "カード") await assignFirstCardAnyName(page, { productId: 商品ID, productNameJp: 商品のコード, productNameEn: 商品のコード }, d.seedId, issue);
  // グッズはカードの指定（商品登録編集画面へ戻る）が無いので、規格の一覧を見たあと商品登録編集画面へ開き直す
  // （規格の登録の部品は商品登録編集画面から始める。2026-12-08 の 057 で規格の一覧のまま始めて止まった）
  else await openProductEditByCode(page, 商品のコード);
  let 規格ID = NM規格ID;
  let スマレジ商品コード = "";
  // グッズ商品はスマレジ商品コードを自動で振らない（入力が要る。20文字まで）
  const 入力のコード = d.種別 === "グッズ" ? `M0332${d.号}${RUN_MARK}`.slice(0, 20) : undefined;
  if (d.状態 === "NM") {
    await registerHighPriceClass(page, 商品ID, 規格のコード, { 高額商品コード: 高額, セール: false, 基準価格: 価格, 販売価格: 価格, 買取価格: "100" }, `${d.seedId}: 商品コード ${規格のコード}`, issue);
    if (d.連携) {
      await openClassList(page, 商品ID);
      await openClassEdit(page, 商品ID, NM規格ID);
      スマレジ商品コード = await 連携するにして登録する(page, { 商品コード: 入力のコード }, `${d.seedId}: ニアミント規格のスマレジ連携`, issue);
    }
  } else {
    await openClassList(page, 商品ID);
    const r = await 規格を新規登録する(page, 商品ID, {
      言語: "日本語", 状態: "スライトリープレイド", 商品コード: 規格のコード, 基準価格: 価格, 販売価格: 価格, 買取価格: "100", 連携する: d.連携, 高額商品コード: 高額,
    }, `${d.seedId}: スライトリープレイドの規格`, issue);
    規格ID = r.商品規格ID;
    スマレジ商品コード = r.スマレジ商品コード;
    if (d.連携 && 入力のコード) issue(`${d.seedId}: グッズ商品の連携する規格の新規作成では、スマレジ商品コードの入力欄に値を入れていない（画面が振った値: ${スマレジ商品コード || "空"}）`);
    issue(`${d.seedId}: 取込でできたニアミントの規格（商品コード ${商品のコード}・高額商品コード空）はそのまま残した（正本どおり）。スライトリープレイドの規格を正本の商品コード（印つき ${規格のコード}）で作った`);
  }
  if (入力のコード && d.連携 && d.状態 === "NM") issue(`${d.seedId}: グッズ商品なのでスマレジ商品コードは自動で振られない。実行の印つきの値「${入力のコード}」を入力した（正本の「スマレジ商品ID=SMR-M0332-…」はこの商品で読む）`);
  if (d.連携 && !スマレジ商品コード) throw new Error(`${d.seedId}: 連携する規格にスマレジ商品コードが振られていない`);
  return { 商品ID, 商品規格ID: 規格ID, 商品コード: 規格のコード, スマレジ商品コード, 高額商品コード: 高額 };
}

/** 連携する規格は、保存のときの連携の処理（スマレジへの商品の登録）が終わるまで待つ（最長5分） */
async function 登録の連携を待つ(d: 定め, 規格ID: string): Promise<sm30.連携ジョブ[]> {
  const start = Date.now();
  for (;;) {
    const jobs = sm30.連携ジョブ(規格ID);
    const open = jobs.filter((j) => j.状態 !== "completed" && j.状態 !== "failed");
    const s = sm30.連携の状態(規格ID);
    if (jobs.length > 0 && open.length === 0 && s.スマレジ商品ID) return jobs;
    // カードの規格の新規作成では、保存の中でスマレジの商品IDが振られ、非同期処理の記録が作られないことがある（2026-12-08 の 049〜051。
    // 規格は保存の1秒後にスマレジの商品IDを持ち、20分たっても連携の処理の記録が無かった）。商品IDが振られて30秒たっても記録が無ければ、登録は済んだとみる
    if (jobs.length === 0 && s.スマレジ商品ID && Date.now() - start > 30_000) return jobs;
    if (Date.now() - start > 300_000) throw new Error(`${d.seedId}: 規格 ${規格ID} のスマレジへの登録が5分たっても終わらない: ${JSON.stringify(jobs)}・${JSON.stringify(s)}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}

/** ケース専用のシード。名前は coverage が作り方として数える形（define…Seed・第1引数がシードID） */
function defineM0332SmaregiSeed(seedId: string, x: Omit<定め, "seedId">): void {
  const d: 定め = { ...x, seedId };
  defineSeed(seedId, { needs: ["S-M03-32-ADM"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const 文 = getSeed(d.seedId)["状態・属性"];
    for (const p of [d.商品コード, d.高額商品コード, `基準価格${d.基準価格}`, d.ファイル名, `「${d.商品コード},${d.取込の基準価格}」`, `スマレジ連携フラグ=${d.連携 ? "ON" : "OFF"}`]) {
      if (!文.includes(p)) throw new Error(`${d.seedId}: シード表に「${p}」が無い`);
    }
    if (!文.includes(d.種別 === "カード" ? "シングルカード" : "シングルカード以外のグッズ商品")) throw new Error(`${d.seedId}: シード表の商品の種別が ${d.種別} でない`);
    const got = await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(120_000); return 作る(page, d, issue); });
    let 連携の処理 = "";
    if (d.連携) {
      const jobs = await 登録の連携を待つ(d, got.商品規格ID);
      連携の処理 = jobs.length ? `。保存のときの連携の処理: ${JSON.stringify(jobs)}` : "。保存のときにスマレジの商品IDが振られた（連携の非同期処理の記録は作られなかった）";
    }
    const 前 = sm30.連携の状態(got.商品規格ID);
    const 属性 = sm.規格の属性(got.商品規格ID);
    if (前.スマレジ連携フラグ !== d.連携) throw new Error(`${d.seedId}: 規格のスマレジ連携フラグが ${前.スマレジ連携フラグ ? "有効" : "無効"}（${d.連携 ? "ON" : "OFF"} のはず）`);
    if (前.基準価格 !== String(d.基準価格)) throw new Error(`${d.seedId}: 規格の基準価格が ${前.基準価格}（${d.基準価格} のはず）`);
    if (属性.状態 !== d.状態 || 属性.高額商品コード !== got.高額商品コード || 属性.セール) throw new Error(`${d.seedId}: 規格の状態・高額商品コード・セールフラグが ${JSON.stringify(属性)}`);
    const { ファイル, ファイル名 } = 取込ファイルを書く(d, got.商品コード);
    issue(`${d.seedId}: 規格（商品ID ${got.商品ID}・商品規格ID ${got.商品規格ID}・商品コード ${got.商品コード}・${d.種別 === "カード" ? "シングルカード" : "グッズ商品"}・状態 ${属性.状態}・`
      + `高額商品コード ${属性.高額商品コード}・基準価格 ${前.基準価格}・スマレジ連携フラグ ${前.スマレジ連携フラグ ? "ON" : "OFF"}・スマレジ商品コード ${前.スマレジ商品コード || "なし"}・`
      + `スマレジ商品ID ${前.スマレジ商品ID || "なし"}・部門 ${前.部門 || "なし"}）${連携の処理}。取込ファイル ${ファイル名}（見出し「${HEADER.join(",")}」・データ「${got.商品コード},${d.取込の基準価格}」・UTF-8・LF）`);
    控える(notes, d, got);
    作った.set(d.seedId, { ...got, ファイル, ファイル名, 連携前: 前 });
  });
}

function 控える(notes: { set: (k: string, v: string) => void }, d: 定め, got: { 商品ID: string; 商品規格ID: string }): void {
  const 文 = getSeed(d.seedId)["状態・属性"];
  const 呼び = d.号.startsWith("CB") ? d.号.slice(2) : d.号;
  for (const [k, v] of [[`〔商品ID-M0332-${呼び}〕`, got.商品ID], [`〔商品規格ID-M0332-${呼び}〕`, got.商品規格ID]] as const) {
    if (文.includes(k)) notes.set(k, v);
  }
}

// ---- 共有の準備 ----

/** 非同期処理の状態確認者（S-M03-32-DASH）。実行をまたいで使い回す（決まった印） */
export const M0332_DASH: Account = { loginId: rcFixed("m0332_dash").toLowerCase(), password: "Passw0rd!M0332DASH" };

defineSeed("S-M03-32-DASH", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, (page) => createTestAdmin(page, seed.シードID, rcFixed("M03-32状態確認者"), M0332_DASH));
  reportSeedIssue(seed.シードID, "非同期処理の状態確認者は、メンバー管理でシステム管理者の権限で登録した（実行をまたいで使い回す。ログインIDは決まった印つき）。"
    + "ケースでは、自分の規格の連携の処理の状態を DB で確かめる（共有の開発環境では、非同期処理の状態確認画面にほかの方の処理が混ざる）");
});

/** スマレジ連携を自動で有効にする基準価格の閾値（アプリの設定ファイルの値。画面での設定は無い）。書き換えない */
const 設定ファイル = "/home/y-saito/Developments/ec-cube-enterprise/app/config/eccube/packages/eccube.yaml";

defineSeed("S-M03-32-THRESH", async ({ seed }) => {
  const m = /eccube_smaregi_alignment_standard_price_threshold:\s*(\d+)/.exec(fs.readFileSync(設定ファイル, "utf-8"));
  if (!m) throw new Error(`${seed.シードID}: アプリの設定ファイルに、スマレジ連携を自動で有効にする基準価格の閾値が見つからない`);
  if (Number(m[1]) !== 300) throw new Error(`${seed.シードID}: 閾値が ${m[1]} 円（300円のはず）`);
  reportSeedIssue(seed.シードID, "閾値300円は、管理画面で設定するものではなく、アプリの設定ファイル（ec-cube-enterprise の eccube.yaml）で300に固定されている。"
    + "「設定の確認」として満たしたことにした（書き換えていない。S-M03-30-THRESH と同じ）");
});

defineSeed("S-M03-32-SMAREGI", async ({ seed }) => {
  const 直近の完了 = count(`select id from dtb_messenger_job where status = 'completed' and completed_at > now() - interval '3 days'`);
  if (直近の完了 === 0) throw new Error(`${seed.シードID}: 直近3日に完了した非同期処理が無い（処理の基盤が動いていない可能性）`);
  reportSeedIssue(seed.シードID, `スマレジは試験応答でなく、開発環境のスマレジの試験環境（依頼者決定 2026-11-24）。非同期処理の基盤は動いている（直近3日の完了 ${直近の完了} 件・`
    + `いまの待機中・実行中 ${sm30.待機中と実行中の件数()} 件。ほかの方の処理を含む）。「待機中・実行中を0件にする」「スマレジAPI呼出記録を全件削除して0件にする」は、`
    + "共有の開発環境ではほかの方の処理と記録を消せないので行わない。ケースで取込の前の番号の最大を控え、自分の規格の連携の処理と、それより後の呼出だけを見る");
});

// ---- ケース専用 ----

const カード = (no: string, 状態: "NM" | "SP", 基準価格: number, 連携: boolean, 取込: number): Omit<定め, "seedId"> => ({
  号: no, 商品コード: `HIGH-M0332-${no}-A`, 高額商品コード: `HP-M0332-${no}`, 種別: "カード", 状態, 基準価格, 連携, ファイル名: `m0332-${no}.csv`, 取込の基準価格: 取込,
});
const グッズ = (no: string, 状態: "NM" | "SP", 基準価格: number, 連携: boolean, 取込: number): Omit<定め, "seedId"> => ({ ...カード(no, 状態, 基準価格, 連携, 取込), 種別: "グッズ" });

defineM0332SmaregiSeed("S-M03-32-LINKONP-049", カード("049", "SP", 1000, true, 1500));
defineM0332SmaregiSeed("S-M03-32-LINKONC-050", カード("050", "SP", 1000, true, 1500));
defineM0332SmaregiSeed("S-M03-32-LINKOND-051", カード("051", "SP", 1000, true, 1500));
defineM0332SmaregiSeed("S-M03-32-NEWREGP-052", カード("052", "SP", 200, false, 1500));
defineM0332SmaregiSeed("S-M03-32-NEWREGC-053", カード("053", "SP", 200, false, 1500));
defineM0332SmaregiSeed("S-M03-32-NEWREGD-054", カード("054", "SP", 200, false, 1500));
defineM0332SmaregiSeed("S-M03-32-NMOFF-056", カード("056", "NM", 200, false, 1500));
defineM0332SmaregiSeed("S-M03-32-GOODS-057", グッズ("057", "NM", 200, false, 1500));
defineM0332SmaregiSeed("S-M03-32-NOSEND-058", カード("058", "NM", 200, false, 1500));
defineM0332SmaregiSeed("S-M03-32-BELOW-060", カード("060", "SP", 200, false, 299));
defineM0332SmaregiSeed("S-M03-32-EDGE-061", カード("061", "SP", 200, false, 300));
defineM0332SmaregiSeed("S-M03-32-GOODSON-062", グッズ("062", "NM", 1000, true, 1500));
defineM0332SmaregiSeed("S-M03-32-CBSMA-084", { 号: "CB084", 商品コード: "M32CB084S", 高額商品コード: "HPM0332-CB084-A", 種別: "カード", 状態: "NM", 基準価格: 250, 連携: true, ファイル名: "cb-m0332-084.csv", 取込の基準価格: 250 });
defineM0332SmaregiSeed("S-M03-32-CBSMA-085", { 号: "CB085", 商品コード: "M32CB085S", 高額商品コード: "HPM0332-CB085-A", 種別: "グッズ", 状態: "NM", 基準価格: 250, 連携: true, ファイル名: "cb-m0332-085.csv", 取込の基準価格: 250 });
defineM0332SmaregiSeed("S-M03-32-CBSMA-086", { 号: "CB086", 商品コード: "M32CB086S", 高額商品コード: "HPM0332-CB086-A", CSVのコード: "M32CB086C", 種別: "グッズ", 状態: "SP", 基準価格: 1500, 連携: false, ファイル名: "cb-m0332-086.csv", 取込の基準価格: 1500 });
