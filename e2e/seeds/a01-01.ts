/**
 * A01-01 スマレジ連携処理のうち、在庫変更CSVの100件ごとの分割（022・023・052）のシード。正本: cases/A01-01_seed_data.tsv
 *
 * - S-A01-01-ENV: スマレジ試験環境との接続（共有の設定）は書き換えない。開発環境がスマレジ試験環境と連携していること
 *   （店舗ID 1 のスマレジ店舗IDの対応付け、直近のスマレジAPIの呼出・Webhookの受信）を DB を読んで確かめる。
 * - S-A01-01-ADM: A01-01試験管理者（a0101_admin）は正本のログインIDのまま、メンバー管理で登録する（あれば使う）。
 *   所属「A01-01試験部署」は所属のマスタに無いので、既存の「試験所属A」で読む（所属は足さない）。権限はシステム管理者（在庫の承認ができる）。
 *   正本の「A01-01試験管理者とは別の管理者」（申請者）は正本に名前が無いので「A01-01在庫申請者」（a0101_applicant）を同じ形で用意する。
 * - S-A01-01-CSVFORM: 画面の入力値の取り決め（投入なし）。
 * - S-A01-01-CSV-FILES-022・023・052: 申請者がグッズ商品CSV登録で 99・101・100 件の商品を登録し、在庫変更CSV登録で店舗ID 1・在庫場所スマレジに
 *   在庫10を入れ、A01-01試験管理者が承認する。試験で使うCSV（+1 を並べたもの）を作る。
 *
 * 読み替え（reportSeedIssue とケースの「正本の外の補い」に残す）:
 * - 商品はスマレジ試験環境へは登録しない（スマレジ連携フラグ 0）。正本は「スマレジ連携フラグ=1 で登録しスマレジ試験環境へ商品を作り、スマレジ側の在庫も10にする」と書くが、
 *   共有のスマレジ試験環境に300件の商品を作ることになる。ケースが確かめるのは EC-CUBE の在庫変更CSV登録履歴の分割だけで、
 *   EC-CUBE からスマレジへの在庫の連携は行わない（ECCUBE_HARERUYA-2473・2474「ECサイトの在庫変動はスマレジへ連携しない（ECCさん合意内容）」）ので、
 *   スマレジ側の商品・在庫は結果に関わらない。EC-CUBE の店舗ID 1・在庫場所スマレジの在庫行は、連携しない商品にもある（2026-11-28 に DB で確かめた）。
 * - 商品コード・CSVのファイル名には実行の印を付ける（案A）。試験のCSVは画面のファイル形式どおり3列（商品コード・在庫増減数・仕入単価）。
 *   変更理由区分の「選択肢の先頭」は「入庫/問屋仕入」で、入庫の区分は仕入単価が必須（画面のファイル形式の説明）なので、仕入単価1を足す。
 */
import fs from "node:fs";
import path from "node:path";
import { expect, Page } from "@playwright/test";
import { SETUP_ADMIN, STATE_DIR } from "../config/env";
import * as a0101 from "../db/a01_01";
import { 所属がある } from "../db/m04_21_x";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { approveOne, searchApprovals } from "../pages/admin/m04_02_rc_stock";
import { expectNoProductCodes, readSupplyGoodsCategoryId, uploadGoodsLines } from "../pages/admin/m04_17_seed_ops";
import { chooseFileAndRegister, downloadBytes, downloadStockChangeTemplate, fillStockChangeCsvForm, openStockChangeCsv } from "../pages/admin/m04_21_stock_change_csv";
import { StockListPage } from "../pages/admin/stock_edit";
import { 人, 人の, 管理者を用意する, 試験所属 } from "./m04-21-q";

export const A0101試験管理者: 人 = 人の("a0101_admin", "A01-01試験管理者", "Passw0rd!A0101");
export const A0101申請者: 人 = 人の("a0101_applicant", "A01-01在庫申請者", "Passw0rd!A0101AP");
/** 正本の「承認部署=A01-01試験部署」の読み替え */
export const A0101の所属 = 試験所属;
export const A0101の在庫変更理由 = "A01-01結合テスト";

// ---------------------------------------------------------------- 共通

defineSeed("S-A01-01-ENV", async ({ seed }) => {
  const s = a0101.連携の様子();
  if (!s.店舗のスマレジ店舗ID) throw new Error("S-A01-01-ENV: 店舗ID 1 にスマレジの店舗IDが対応付けられていない");
  if (s.直近3日のAPI呼出 === 0 || s.直近3日のWebhook受信 === 0) {
    throw new Error(`S-A01-01-ENV: 直近3日のスマレジAPIの呼出 ${s.直近3日のAPI呼出} 件・Webhookの受信 ${s.直近3日のWebhook受信} 件（連携が動いていない可能性）`);
  }
  reportSeedIssue(seed.シードID, `スマレジの接続の設定（共有の設定）は書き換えない。開発環境の DB で、店舗ID 1 のスマレジ店舗ID「${s.店舗のスマレジ店舗ID}」、直近3日のスマレジAPIの呼出 ${s.直近3日のAPI呼出} 件・Webhookの受信 ${s.直近3日のWebhook受信} 件を確かめた（スマレジ試験環境と連携している）`);
});

defineSeed("S-A01-01-ADM", async ({ browser, seed }) => {
  if (!所属がある(A0101の所属)) throw new Error(`所属のマスタに「${A0101の所属}」が無い（所属は足さない）`);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const p of [A0101試験管理者, A0101申請者]) await 管理者を用意する(page, p, "1");
  });
  for (const p of [A0101試験管理者, A0101申請者]) await withAdminSession(browser, p.account, async () => undefined);
  reportSeedIssue(seed.シードID, `A01-01試験管理者は正本のログインID（${A0101試験管理者.account.loginId}）のまま登録した（あれば使う）。所属「A01-01試験部署」は所属のマスタに無いので既存の「${A0101の所属}」で読んだ（所属は足さない）。権限はシステム管理者（在庫の承認ができる）、所属店舗・編集可能店舗は店舗ID 1`);
  reportSeedIssue(seed.シードID, `正本の「A01-01試験管理者とは別の管理者」（申請者）は名前が無いので「${A0101申請者.名前}」（${A0101申請者.account.loginId}）を同じ形で用意した`);
});

defineSeed("S-A01-01-CSVFORM", async ({ seed }) => {
  reportSeedIssue(seed.シードID, `入力値の取り決め（投入なし）。承認部署「A01-01試験部署」は「${A0101の所属}」で読む。変更理由区分は画面の選択肢の先頭を選ぶ`);
});

// ---------------------------------------------------------------- 022・023・052

export type A0101分割 = { 商品コード: string[]; ファイル: string; ファイル名: string; 本店名: string };
const 作った = new Map<string, A0101分割>();
/** ケースから: シードが作った商品と試験のCSV（ケース番号で引く） */
export function a0101分割(ケース: string): A0101分割 {
  const v = 作った.get(ケース);
  if (!v) throw new Error(`A01-01 ${ケース} のシードをまだ作っていない`);
  return v;
}

/** 在庫変更CSVを、画面の雛形の見出し行（文字コード・改行のまま）の下に行を並べて書く */
async function 在庫変更CSVを書く(page: Page, 置き場所: string, 行: string[]): Promise<void> {
  await openStockChangeCsv(page);
  const template = await downloadBytes(await downloadStockChangeTemplate(page));
  const text = template.toString("latin1");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const head = text.replace(/(\r\n|\n)+$/, "");
  if (/\r|\n/.test(head)) throw new Error("在庫変更CSVの雛形が見出しの1行だけではない");
  fs.mkdirSync(path.dirname(置き場所), { recursive: true });
  fs.writeFileSync(置き場所, Buffer.concat([template.subarray(0, Buffer.byteLength(head, "latin1")), Buffer.from(`${eol}${行.join(eol)}${eol}`, "ascii")]));
}

type 定め = { ケース: string; 件数: number; コード: (i: number) => string; 正本のファイル名: string };
const 定めの一覧: 定め[] = [
  { ケース: "022", 件数: 99, コード: (i) => `SMA-A01-K099-${String(i).padStart(2, "0")}`, 正本のファイル名: "A01-stock-099.csv" },
  { ケース: "023", 件数: 101, コード: (i) => `SMA-A01-K101-${String(i).padStart(3, "0")}`, 正本のファイル名: "A01-stock-101.csv" },
  { ケース: "052", 件数: 100, コード: (i) => `SMA-A0101-052-${String(i).padStart(3, "0")}`, 正本のファイル名: "A0101-052-stock.csv" },
];

for (const t of 定めの一覧) {
  const seedId = `S-A01-01-CSV-FILES-${t.ケース}`;
  defineSeed(seedId, { needs: ["S-A01-01-ADM"] }, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const codes = Array.from({ length: t.件数 }, (_, k) => rc(t.コード(k + 1)));
    const dir = path.join(STATE_DIR, "a01-01", t.ケース);
    const 在庫のファイル名 = `${rc(`a0101-${t.ケース}-stock10`)}.csv`;
    const ファイル名 = `${rc(t.正本のファイル名.replace(/\.csv$/, ""))}.csv`;
    const ファイル = path.join(dir, ファイル名);
    let 本店名 = "";
    // 申請者: 商品の登録と、店舗ID 1・在庫場所スマレジへの在庫10の在庫変更CSV登録
    await withAdminSession(browser, A0101申請者.account, async (page) => {
      page.setDefaultTimeout(120_000);
      本店名 = await new StockListPage(page).shopNameById("1");
      await expectNoProductCodes(page, codes.slice(0, 1).concat(codes.slice(-1)), seedId);
      await uploadGoodsLines(page, {
        what: `${seedId} のグッズ商品CSV登録（${t.件数}件）`, fileName: `${seedId.toLowerCase()}-${Date.now()}.csv`, categoryId: await readSupplyGoodsCategoryId(page), onIssue: issue,
        lines: codes.map((c) => ({ 商品コード: c, 商品名: c, 基準価格: "100", 販売価格: "100", 買取価格: "1" })),
      });
      const 在庫 = a0101.スマレジ在庫(codes);
      if (在庫.size !== t.件数) throw new Error(`${seedId}: 登録した ${t.件数} 件のうち、店舗ID 1・在庫場所スマレジの在庫行があるのは ${在庫.size} 件`);
      const 在庫のファイル = path.join(dir, 在庫のファイル名);
      await 在庫変更CSVを書く(page, 在庫のファイル, codes.map((c) => `${c},10,1`));
      await openStockChangeCsv(page);
      await fillStockChangeCsvForm(page, {
        店舗ID: "1", 店名: 本店名, 在庫区分: "スマレジ", 在庫変動区分: "入庫/その他", 在庫変動理由: A0101の在庫変更理由, 所属: A0101の所属, 承認者: A0101試験管理者.名前,
      });
      const r = await chooseFileAndRegister(page, 在庫のファイル);
      if (r.結果 !== "送信") throw new Error(`${seedId}: 在庫10の在庫変更CSV登録が送信されなかった: ${JSON.stringify(r)}`);
      for (const w of r.警告) issue(`${seedId}: 在庫10の在庫変更CSV登録の警告「${w}」`);
    });
    // A01-01試験管理者: 申請の承認（申請した本人は承認できない）
    await withAdminSession(browser, A0101試験管理者.account, async (page) => {
      page.setDefaultTimeout(180_000);
      await searchApprovals(page, { 店舗: 本店名, 登録者: A0101申請者.名前 });
      await approveOne(page, "在庫変更CSV登録", `${seedId} の在庫10の承認`, issue);
    });
    const 後 = a0101.スマレジ在庫(codes);
    const 違う = codes.filter((c) => 後.get(c) !== 10);
    expect(違う, `${seedId}: 承認のあと、${t.件数} 件の店舗ID 1・在庫場所スマレジの在庫が10`).toEqual([]);
    // 試験で使うCSV（+1 を並べたもの）
    await withAdminSession(browser, A0101申請者.account, (page) => 在庫変更CSVを書く(page, ファイル, codes.map((c) => `${c},1,1`)));
    const 同名 = a0101.CSV履歴の数(ファイル名);
    if (同名 !== 0) throw new Error(`${seedId}: ファイル名 ${ファイル名} の在庫変更CSV登録履歴が既に ${同名} 件ある`);
    if (a0101.連携する規格の数(codes) !== 0) throw new Error(`${seedId}: 登録した商品にスマレジ連携フラグが有効の規格がある`);
    issue(`${seedId}: 商品 ${t.件数} 件（${codes[0]}〜${codes[codes.length - 1]}）を申請者がグッズ商品CSV登録で登録し、在庫変更CSV登録（店舗ID 1・在庫場所スマレジ・入庫/その他・在庫増減数10・仕入単価1。ファイル ${在庫のファイル名}）をA01-01試験管理者が承認した。承認のあと全件の店舗ID 1・在庫場所スマレジの在庫が10であることを DB で確かめた`);
    issue(`${seedId}: 商品はスマレジ連携フラグ0で登録し、スマレジ試験環境へは登録していない（スマレジ側の在庫10も作っていない）。正本はスマレジ連携フラグ1でスマレジ試験環境へ登録すると書くが、共有のスマレジ試験環境に商品を ${t.件数} 件作ることになる。ケースが確かめるのは EC-CUBE の在庫変更CSV登録履歴の分割だけで、EC-CUBE からスマレジへの在庫の連携は行わない合意（ECCUBE_HARERUYA-2473・2474）なので、スマレジ側の商品・在庫は結果に関わらない`);
    issue(`${seedId}: 試験のCSV ${t.正本のファイル名} は、実行の印を付けた ${ファイル名} で、画面のファイル形式どおり3列（商品コード・在庫増減数+1・仕入単価1）で作った（入庫の区分は仕入単価が必須）。同じファイル名の在庫変更CSV登録履歴が0件であることを DB を読んで確かめた`);
    作った.set(t.ケース, { 商品コード: codes, ファイル, ファイル名, 本店名 });
  });
}
