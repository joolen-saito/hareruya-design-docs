/**
 * M13-01 イベント一覧 の大量件数のシード（501・2001・10001・12001件）。正本: cases/M13-01_seed_data.tsv
 * 投入方法のとおり、イベント一括登録画面（雛形ファイルダウンロードで得た見出しのCSV）で取り込む。1ファイルは4000行までに分けて1ファイルずつ取り込む
 * （正本は5000行まで・3ファイルに分けると定める。行数の上限に触れないよう4000行にした）。
 *
 * シードでの解釈:
 * - 店舗「東京店」は店舗ID 221（E2E の店舗。M1301_東京店）、フォーマット「スタンダード」、ルール適用度「一般」、公開状態「公開」、定員1、チーム戦0、参加費0。
 *   クレジットカード支払いは正本に無いので「なし」。開始時間から後ろの日程の列は空。取り込む管理者は M1301_ADMIN（東京店の店舗オーナー）。
 * - イベント名(日)・検索語には実行の印を付ける（rc。例: 「M1301-042-COUNT-<印>-00001」。検索語は「M1301-042-COUNT-<印>」）。イベント名(英)は検索語を含まない値。
 * - 件数の選択肢（10・50・100・300・500・1000・2000・10000・12000）は、表示件数のマスタに足りない値を画面で足す（足りているものは触れない）。
 *   既定表示件数10は画面で指定できないので設定に触れない（ケースの確かめは、検索した結果の件数・行数だけ）。
 * - 「この件数だけ」を満たすため、同じ検索語のイベントが取り込み前に0件であることを確かめる（印つきなので前の実行の残りには当たらない）。
 * - 取り込んだイベントは大量に残るので、ケースの終わりに、同じ検索語で始まる実行の印つきのイベントを削除済みにする（lib/shared_restore.ts・db/m13_01_big.ts）。
 * - 控える番号の組は、取り込んだあとのイベント一覧で、最大件数の表示にしてページを送って読み取った（件数どおりであることも確かめる）。
 */
import fs from "node:fs";
import path from "node:path";
import { SETUP_ADMIN, STATE_DIR } from "../config/env";
import { 語で始まるイベントの件数, 語で始まるイベントを削除済みにする } from "../db/m13_01_big";
import { rc } from "../lib/run_marker";
import { registerRestore } from "../lib/shared_restore";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { EventBulkCsvPage, ダウンロードした文字, 雛形の見出し } from "../pages/admin/m13_13_event_bulk_csv";
import { EventListPage, M1301_東京店 } from "../pages/admin/m13_01_event_list";
import { PageCountConfigPage } from "../pages/admin/m03_01_page_count";
import { defineSeed } from "./current_seed";
import { M1301_ADMIN } from "./m13-01";

const 件数の選択肢 = ["10", "50", "100", "300", "500", "1000", "2000", "10000", "12000"];
const 一度に取り込む行数 = 4000;
const 連番 = (k: number) => String(k).padStart(5, "0");

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** 大量のイベントを取り込み、控える番号の組（カンマ区切り）を返す */
async function 取り込む(browser: import("@playwright/test").Browser, seedId: string, a: { 語: string; 英: string; 件数: number; 登録の名: string }): Promise<string> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 前 = 語で始まるイベントの件数(a.語);
  if (前 !== 0) throw new Error(`${seedId}: 名前が「${a.語}」で始まるイベントが取り込み前に ${前} 件ある（0件のはず）`);
  registerRestore(a.登録の名, { 語: a.語 }, async () => { 語で始まるイベントを削除済みにする(`${seedId}: 試験のイベントの片付け`, a.語); }, async () => 語で始まるイベントの件数(a.語) === 0);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await new PageCountConfigPage(page).ensureAtLeastOptions(件数の選択肢, issue);
  });
  const ids = await withAdminSession(browser, M1301_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    page.setDefaultNavigationTimeout(300_000);
    const bulk = new EventBulkCsvPage(page);
    await bulk.開く();
    const headers = 雛形の見出し(await ダウンロードした文字(await bulk.雛形をダウンロードする()));
    const dir = path.join(STATE_DIR, "m13-01");
    fs.mkdirSync(dir, { recursive: true });
    for (let from = 1, k = 1; from <= a.件数; from += 一度に取り込む行数, k++) {
      const to = Math.min(a.件数, from + 一度に取り込む行数 - 1);
      const rows: Record<string, string>[] = [];
      for (let i = from; i <= to; i++) {
        rows.push({
          "イベント名(日)": `${a.語}-${連番(i)}`, "イベント名(英)": `${a.英} ${連番(i)}`, 店舗: M1301_東京店, フォーマット: "スタンダード", ルール適用度: "一般",
          公開状態: "公開", 定員: "1", チーム戦: "0", クレジットカード支払い: "なし", 参加費: "0",
        });
      }
      const unknown = Object.keys(rows[0]).filter((h) => !headers.includes(h));
      if (unknown.length) throw new Error(`${seedId}: 雛形の見出しに無い項目: ${unknown.join("、")}（見出し: ${headers.join("、")}）`);
      const text = [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ""))].map((cols) => cols.map(cell).join(",")).join("\n") + "\n";
      const file = path.join(dir, `${seedId.toLowerCase()}-${k}.csv`);
      fs.writeFileSync(file, Buffer.from(text, "utf-8"));
      await bulk.開く();
      await bulk.ファイルを選ぶ(file);
      await bulk.アップロードする();
      const err = await bulk.エラーの文();
      if (err.length) throw new Error(`${seedId}: イベント一括登録（${from}〜${to}行）で誤り: ${err.slice(0, 3).join(" / ")}`);
      issue(`イベント一括登録で ${from}〜${to} 件目を取り込んだ（${(await bulk.成功の文()).join(" / ") || "成功の帯なし"}）`);
    }
    // 取り込んだイベントの番号を、イベント一覧で読み取る
    const list = new EventListPage(page);
    await list.開く();
    await list.クリアを押す();
    await list.名前略称で検索する(a.語);
    const total = await list.該当件数();
    if (total !== a.件数) throw new Error(`${seedId}: 取り込み後の該当件数が ${total} 件（${a.件数} 件のはず）`);
    const 一頁 = a.件数 > 10000 ? 12000 : a.件数 > 2000 ? 10000 : a.件数 > 1000 ? 2000 : a.件数 > 500 ? 1000 : 500;
    await list.件数を選ぶ(一頁);
    const all: string[] = [];
    for (let n = 1; all.length < a.件数; n++) {
      if (n > 1) await list.ページを選んで待つ(n);
      const got = await list.結果のID();
      if (got.length === 0) throw new Error(`${seedId}: ${n}ページ目にイベントが出ない`);
      all.push(...got);
    }
    if (new Set(all).size !== a.件数) throw new Error(`${seedId}: 読み取った番号が ${all.length} 件・重複を除くと ${new Set(all).size} 件（${a.件数} 件のはず）`);
    return all;
  });
  issue(`イベント ${a.件数} 件（名前は「${a.語}-00001」から連番）を一括登録で取り込んだ。表示件数のマスタに ${件数の選択肢.join("・")} を揃えた`);
  return ids.join(",");
}

export const 大量の語 = {
  "042": () => rc("M1301-042-COUNT"), "043": () => rc("M1301-043-COUNT"), "044": () => rc("M1301-044-COUNT"), MAX: () => rc("上限確認"),
};

function define(seedId: string, 呼び名: string, 語: () => string, 英: string, 件数: number): void {
  defineSeed(seedId, { needs: ["S-M13-01-ADM", "S-M13-01-MASTER"] }, async ({ browser, notes }) => {
    notes.set(呼び名, await 取り込む(browser, seedId, { 語: 語(), 英, 件数, 登録の名: `${seedId} の試験イベント` }));
  });
}
define("S-M13-01-COUNTSEL-042", "〔イベントID-M1301-042〕", 大量の語["042"], "M1301 COUNT 042", 501);
define("S-M13-01-COUNTSEL-043", "〔イベントID-M1301-043〕", 大量の語["043"], "M1301 COUNT 043", 2001);
define("S-M13-01-COUNTSEL-044", "〔イベントID-M1301-044〕", 大量の語["044"], "M1301 COUNT 044", 10001);
define("S-M13-01-MAX", "〔イベントID-M1301-共有-MAX〕", 大量の語.MAX, "M1301 MAX", 12001);
