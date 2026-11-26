/**
 * F07-02 大会詳細検索の大量データのシード（ページング・件数上限）。正本: cases/F07-02_seed_data.tsv
 * 投入方法のとおり、管理画面の「イベント一括登録」（雛形ファイルを取得して作ったCSVを取り込む）で作る。
 * - 検索語（「ページング対象」など）には、実行の印とシード表の番号を付ける（前の実行の残りと他のシードのデータに当たらないため）。
 *   シード表の始めの手順（検索語を含む既存データの削除）は行わない（ほかの人・前の実行のデータは消さない。印つきの検索語で区別する）。
 * - 1ファイルの行数上限（5010行）を超える分は、ファイルを分けて取り込む。
 * - イベントID・イベント詳細IDは、1001組・9999組を1つずつ控えられないので、イベントIDは取込後のイベント一覧の先頭（最大）のIDと件数を控え、
 *   イベント詳細IDは（ケースが使わないので）日程の呼び名だけを残す。
 */
import fs from "node:fs";
import path from "node:path";
import { STATE_DIR } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { openEventSearchPage } from "../pages/admin/event";
import { EventBulkCsvPage, ダウンロードした文字, 雛形の見出し } from "../pages/admin/m13_13_event_bulk_csv";
import { F0702_ADMIN } from "./f07-02";

const 行の上限 = 5000;
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** 開始日時（UTC の計算で、時刻帯の影響を受けない文字として作る）: 基準から 間隔分 × 番号 */
function 開始(基準: string, 間隔分: number, i: number): string {
  const d = new Date(`${基準.replace(" ", "T")}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + 間隔分 * i);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function cell(v: string): string { return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }

/** 検索語に実行の印と番号を付けた値（イベント名の頭） */
export const 大量の語 = (検索語: string, 番号: string): string => `${rc(検索語)}${番号}`;
/** i 番目（1始まり）のイベント名(日) */
export const 大量のイベント名 = (検索語: string, 番号: string, i: number): string => `${大量の語(検索語, 番号)}-${pad(i, 4)}`;

type 大量 = {
  検索語: string; 英名: (i: number) => string; 件数: number; 基準: string; 間隔分: number;
};

function defineBulkSeed(seedId: string, d: 大量): void {
  const 番号 = seedId.slice(-3);
  defineSeed(seedId, { needs: ["S-F07-02-OPTIONS"] }, async ({ browser, notes }) => {
    const 形式 = notes.get("〔フォーマット名-F0702-共有A〕");
    const 店舗 = notes.get("〔会場名-F0702-共有A〕");
    const dir = path.join(STATE_DIR, "f07-02");
    fs.mkdirSync(dir, { recursive: true });
    await withAdminSession(browser, F0702_ADMIN, async (page) => {
      const bulk = new EventBulkCsvPage(page);
      await bulk.開く();
      const headers = 雛形の見出し(await ダウンロードした文字(await bulk.雛形をダウンロードする()));
      const files: string[] = [];
      for (let from = 1, k = 1; from <= d.件数; from += 行の上限, k++) {
        const to = Math.min(d.件数, from + 行の上限 - 1);
        const lines = [headers.map(cell).join(",")];
        for (let i = from; i <= to; i++) {
          const row: Record<string, string> = {
            "イベント名(日)": 大量のイベント名(d.検索語, 番号, i), "イベント名(英)": d.英名(i), 店舗, フォーマット: 形式, ルール適用度: "初心者歓迎",
            公開状態: "公開", 定員: "16", チーム戦: "0", クレジットカード支払い: "なし", 参加費: "0", 開始時間: 開始(d.基準, d.間隔分, i - 1),
            受付: "なし", デッキ登録: "なし", オンライン受付: "なし", 公開状態_日程: "公開",
          };
          const unknown = Object.keys(row).filter((x) => !headers.includes(x));
          if (unknown.length) throw new Error(`${seedId}: 雛形の見出しに無い項目: ${unknown.join("、")}`);
          lines.push(headers.map((h) => cell(row[h] ?? "")).join(","));
        }
        const f = path.join(dir, `${seedId}-${RUN_MARK}-${k}.csv`);
        fs.writeFileSync(f, lines.join("\n") + "\n", "utf-8");
        files.push(f);
      }
      for (const [k, f] of files.entries()) {
        console.log(`[${seedId}] 取込 ${k + 1}/${files.length}`);
        await bulk.開く();
        await bulk.ファイルを選ぶ(f);
        await bulk.アップロードする();
        const 赤 = await bulk.エラーの文();
        if (赤.length) throw new Error(`${seedId}: イベント一括登録でエラー: ${赤.slice(0, 3).join(" / ")}`);
      }
      // 取込後、イベント一覧を検索語で絞り、件数を確かめ、一覧の先頭（ID・降順）のイベントIDを控える
      const 語 = 大量の語(d.検索語, 番号);
      const first = await openEventSearchPage(page, 語, 10, 1);
      if (first.件数 !== d.件数) throw new Error(`${seedId}: 取込後のイベント一覧の件数が ${first.件数} 件（${d.件数} 件のはず）`);
      notes.set(`〔イベントID-F0702-${番号}〕`, `最大のイベントID ${first.ids[0]}（全${d.件数}組）`);
      notes.set(`〔イベント詳細ID-F0702-${番号}〕`, `イベント1件につき日程1件（${d.件数}組。このケースは日程の番号を使わない）`);
    });
    reportSeedIssue(seedId, `シード表の始めの手順（検索語を含む既存データのDBでの削除）は行わず、検索語に実行の印と番号を付けて他のデータに当たらないようにした。イベント名(英)は識別子に実行の印を付けた。店舗・フォーマットは共有の選択肢のA（${店舗}・${形式}）。イベントID・イベント詳細IDは1件ずつ控えず、イベントIDは最大のIDと件数を控えた`);
  });
}

for (const n of ["029", "030", "031", "032"]) {
  defineBulkSeed(`S-F07-02-PAGING-${n}`, { 検索語: "ページング対象", 英名: (i) => `PAGING-${pad(i, 4)}-${n}-${RUN_MARK}`, 件数: 1001, 基準: "2031-01-01 00:00", 間隔分: 60 });
}
for (const n of ["047", "048"]) {
  defineBulkSeed(`S-F07-02-PAGEEDGE-${n}`, { 検索語: "ページ端確認", 英名: (i) => `PAGEEDGE-${pad(i, 4)}-${n}-${RUN_MARK}`, 件数: 1001, 基準: "2031-01-01 00:00", 間隔分: 60 });
}
defineBulkSeed("S-F07-02-LIMIT-038", { 検索語: "上限内", 英名: (i) => `LIMIT-IN-${pad(i, 4)}-${RUN_MARK}`, 件数: 9999, 基準: "2032-01-01 00:00", 間隔分: 30 });
