/**
 * B02-07 週間在庫履歴更新バッチのシード。正本: cases/B02-07_seed_data.tsv の S-B02-07-BATCH-ENV・S-B02-07-ADM・S-B02-07-LATEST-002・
 * S-B02-07-COMBINED-003・S-B02-07-LATEST-008・S-B02-07-FGSTORE-018・S-B02-07-FGZERO-019・S-B02-07-FGREPLACE-020。
 * 記録 review/B02-07_batch_progress_2026-12-03.md。
 *
 * 読み替え（正本は「DBフィクスチャで指定IDと値で投入」。開発環境は全員の共有で、番号は振られたものを使う）:
 * - 店舗は作らない（依頼者決定 2026-11-13）。正本の店舗「B02-07東京店-0xx」は試験支店（店舗ID 1574）、018 の2店は
 *   「B02-07支店-B0207FG018A」を試験支店・「B02-07支店-B0207FG018B」を本店（店舗ID 1）に読み替える。
 * - 商品はグッズ商品CSV登録で作る（商品コードに実行の印）。商品を作ると、全店舗の EC-CUBE 在庫とスマレジ在庫の商品在庫の行がアプリで作られる。
 * - EC-CUBE の現在庫は、在庫変更CSV登録（入庫/その他）を試験管理者が登録し、別の管理者が承認して入れる（画面）。
 * - 在庫変動履歴の日時は画面では過去にできないので、画面の入庫で作られた1行の日時を過去へ移し、残りの行を DB で足す（E2E の商品の行だけ。lib/db_write.ts）。
 * - スマレジ在庫（003・018）はスマレジとの同期で入るので、E2E の商品のスマレジ在庫の現在庫と履歴を DB で書く。
 * - 020 の前回結果「商品在庫の存在しない商品コード B0207-OLD-FG020 の行」は作れない（週間在庫履歴の2つの表とも、商品在庫の番号に
 *   外部キーがある）。前回結果は、同じ商品 B0207-FG020-NEW の商品在庫の行（1〜11週間前在庫 各999）として2つの表に足す（洗い替えで消えて
 *   今回の結果だけになるかを確かめる）。
 * - 日時の基準「バッチ起動日」は、シードを作った日（日本時間）。手順1でバッチを流す前に、日付が変わっていないことを確かめる。
 *   バッチの基準は起動日の0時（アプリの時刻帯が UTC なら日本時間の9時）。履歴の日時は週の区切りから1日以上離れているので、どちらでも選ばれる行は同じ。
 * - バッチは、このシードを使うケースをまとめて1回だけ流す（spec/b02/b02-07-batch.spec.ts）。全店舗の在庫を読み約45分かかり、共有の DB に重いため。
 * - Playwright はテストが1件落ちるたびにワーカーを起こし直し、モジュールの中の値（実行の印も）が消える（2026-12-03 10:08 の回で、
 *   6件それぞれが商品を作り直した）。そこで、作った商品・在庫と、バッチを流し始めた印・結果を、起動（ワーカーの親のプロセス。
 *   lib/shared_option_marker.ts と同じ）ごとのファイル .runs/b0207_batch/run_<起動のPID>.json に残し、後のワーカーはそれを使う。
 *   作る途中・流す途中で止まった印が残っていれば、作り直さず・流し直さずに止める（商品が重なる・バッチが二重に流れるのを防ぐ）。
 */
import { Browser } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { RUN_MARK, rc, rcFixed } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { バッチが動いているか, バッチの結果 } from "../lib/batch_server";
import { readLanguageId, uploadGoods } from "../pages/admin/m04_16_recommend_csv";
import { expectNoProductCodes, readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { 入庫して承認する } from "../pages/admin/m04_33_stock_in";
import { 本店の店名DB, 試験支店 } from "../pages/admin/reuse_store";
import { 試験支店ID, 本店ID } from "../pages/admin/test_store";
import {
  商品在庫ID, 在庫変動履歴, 前回結果の行を足す, 履歴の日時を移す, 履歴を足す, スマレジ在庫を書く, 在庫区分,
} from "../db/b02_07_batch";
import { defineSeed } from "./current_seed";
import { Actor, ensureActor } from "./m04-25";

export const B0207_ADM: Actor = { 名前: rcFixed("B02-07試験管理者"), account: { loginId: rcFixed("b0207_admin").toLowerCase(), password: "Passw0rd!B0207adm" } };
const B0207_APPROVER: Actor = { 名前: rcFixed("B02-07承認者"), account: { loginId: rcFixed("b0207_apr").toLowerCase(), password: "Passw0rd!B0207apr" } };
export const B0207_COMMAND = "eccube:update-weekly-stock-history";

type 店 = "試験支店" | "本店";
const 店舗ID: Record<店, string> = { 試験支店: 試験支店ID, 本店: 本店ID };

/** 1つの商品在庫に置く在庫変動履歴（起動日の何日前の0時に、いくつ） */
type 履歴の定め = { 日前: number; 在庫数: number }[];
type 在庫の定め = { 店: 店; 区分: 在庫区分; 現在庫: number; 履歴: 履歴の定め };
type 組の定め = { シードID: string; 正本の商品コード: string; 正本の店名: Partial<Record<店, string>>; 在庫: 在庫の定め[]; 前回結果?: number };

const 七日おき = (在庫数: number[]): 履歴の定め => 在庫数.map((n, i) => ({ 日前: 1 + 7 * i, 在庫数: n }));
const 最新002 = 七日おき([999, 1, 30, 50, 60, 70, 80, 85, 90, 95, 98, 100]);

const 定め: 組の定め[] = [
  { シードID: "S-B02-07-LATEST-002", 正本の商品コード: "WWK00031ENNM-002", 正本の店名: { 試験支店: "B02-07東京店-002" },
    在庫: [{ 店: "試験支店", 区分: "ECCUBE", 現在庫: 999, 履歴: 最新002 }] },
  { シードID: "S-B02-07-COMBINED-003", 正本の商品コード: "B0207-C-003", 正本の店名: { 試験支店: "B02-07東京店-003" },
    在庫: [{ 店: "試験支店", 区分: "ECCUBE", 現在庫: 40, 履歴: [{ 日前: 84, 在庫数: 40 }] }, { 店: "試験支店", 区分: "スマレジ", 現在庫: 60, 履歴: [{ 日前: 84, 在庫数: 60 }] }] },
  { シードID: "S-B02-07-LATEST-008", 正本の商品コード: "WWK00031ENNM-008", 正本の店名: { 試験支店: "B02-07東京店-008" },
    在庫: [{ 店: "試験支店", 区分: "ECCUBE", 現在庫: 999, 履歴: 最新002 }] },
  { シードID: "S-B02-07-FGSTORE-018", 正本の商品コード: "B0207-FG018-A", 正本の店名: { 試験支店: "B02-07支店-B0207FG018A", 本店: "B02-07支店-B0207FG018B" },
    在庫: [
      { 店: "試験支店", 区分: "ECCUBE", 現在庫: 10, 履歴: [{ 日前: 84, 在庫数: 10 }] },
      { 店: "試験支店", 区分: "スマレジ", 現在庫: 30, 履歴: [{ 日前: 84, 在庫数: 30 }] },
      { 店: "本店", 区分: "ECCUBE", 現在庫: 20, 履歴: [{ 日前: 84, 在庫数: 20 }] },
    ] },
  { シードID: "S-B02-07-FGZERO-019", 正本の商品コード: "B0207-FG019-A", 正本の店名: { 試験支店: "B02-07東京店-019" },
    在庫: [{ 店: "試験支店", 区分: "ECCUBE", 現在庫: 7, 履歴: [{ 日前: 36, 在庫数: 7 }] }] },
  { シードID: "S-B02-07-FGREPLACE-020", 正本の商品コード: "B0207-FG020-NEW", 正本の店名: { 試験支店: "B02-07東京店-020" },
    在庫: [{ 店: "試験支店", 区分: "ECCUBE", 現在庫: 5, 履歴: [{ 日前: 84, 在庫数: 5 }] }], 前回結果: 999 },
];

/** 商品コード（正本の値に実行の印） */
export const B0207の商品コード = (正本の商品コード: string): string => rc(正本の商品コード);
const 商品名 = (正本の商品コード: string): string => rc(`B02-07週間在庫 ${正本の商品コード}`);

/** 日本時間の今日（YYYY-MM-DD） */
export function 日本時間の今日(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}
/** 起動日の n 日前の0時（日本時間の「YYYY-MM-DD 00:00:00」） */
function 日前の0時(起動日: string, n: number): string {
  const d = new Date(`${起動日}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return `${d.toISOString().slice(0, 10)} 00:00:00`;
}

export type 作った在庫 = { 店: 店; 店舗ID: string; 区分: 在庫区分; 商品在庫ID: string; 現在庫: number; 履歴: { 日時: string; 在庫数: number }[] };
export type 作った組 = { シードID: string; 商品コード: string; 正本の店名: Partial<Record<店, string>>; 在庫: 作った在庫[]; 前回結果?: number };
type まとめの結果 = { 起動日: string; 組: Map<string, 作った組>; 誤り?: string };

let 作成: Promise<まとめの結果> | null = null;
let 済み: まとめの結果 | null = null;

// ---- 起動（ワーカーの親のプロセス）ごとの記録。ワーカーが起こし直されても引き継ぐ ----
export type バッチの記録 = { 段階: "流し中" | "流し済み"; 流したケース: string; 開始: string; 結果?: バッチの結果; 誤り?: string };
type 起動の記録 = { 起動のPID: number; 作成: string; 段階: "作成中" | "作成済み"; 起動日: string; 組: 作った組[]; バッチ?: バッチの記録 };
const 記録の場所 = path.resolve(__dirname, "..", ".runs", "b0207_batch");
const 記録のファイル = (): string => path.join(記録の場所, `run_${process.ppid}.json`);

/**
 * 使い回す記録（記録のファイル名 run_<起動のPID>.json）。環境変数 B0207_REUSE か、ファイル .runs/b0207_batch/REUSE（列から流すとき。列は環境変数を渡せない）で指定する。
 * 前の実行でバッチが流れ終わったあと、画面の操作だけで止まったケースを流し直すときに使う（バッチを流し直さない。約45分かかり共有の DB に重いため）。
 * 使えるのは、商品・在庫を作り終え、バッチが成功で終わっていて、作った日が今日（日本時間）の記録だけ。合わなければ投げる（新しく作る・流すことはしない）。
 * ファイルでの指定は、記録を作った日が今日のときだけ効く（前の日の指定は、3時の cron で週間在庫履歴が作り直されているので効かず、ふつうに作って流す）。
 */
const 使い回しの指定 = path.join(記録の場所, "REUSE");
function 使い回すファイルを決める(): string {
  const env = (process.env.B0207_REUSE ?? "").trim();
  if (env) return env;
  try {
    const name = fs.readFileSync(使い回しの指定, "utf-8").trim();
    if (!/^run_\d+\.json$/.test(name)) return "";
    const r = JSON.parse(fs.readFileSync(path.join(記録の場所, name), "utf-8")) as 起動の記録;
    return r.起動日 === 日本時間の今日() ? name : "";
  } catch { return ""; }
}
const 使い回すファイル = 使い回すファイルを決める();
export function B0207の使い回し(): string | null {
  return 使い回すファイル || null;
}
function 使い回す記録(): 起動の記録 {
  if (!/^run_\d+\.json$/.test(使い回すファイル)) throw new Error(`B0207_REUSE は記録のファイル名（run_<数字>.json）で指定する: ${使い回すファイル}`);
  const f = path.join(記録の場所, 使い回すファイル);
  const r = JSON.parse(fs.readFileSync(f, "utf-8")) as 起動の記録;
  if (r.段階 !== "作成済み") throw new Error(`使い回す記録 ${使い回すファイル} は商品・在庫を作り終えていない（${r.段階}）`);
  if (r.起動日 !== 日本時間の今日()) throw new Error(`使い回す記録 ${使い回すファイル} は ${r.起動日} に作ったもの（今日 ${日本時間の今日()}）。3時の cron で週間在庫履歴が作り直されているので使わない`);
  if (Date.now() - Date.parse(r.作成) > 12 * 3600_000) throw new Error(`使い回す記録 ${使い回すファイル} は12時間より前のもの（${r.作成}）`);
  if (r.バッチ?.段階 !== "流し済み" || !r.バッチ.結果) throw new Error(`使い回す記録 ${使い回すファイル} のバッチは成功で終わっていない（${JSON.stringify(r.バッチ ?? null).slice(0, 300)}）`);
  return r;
}

/** 同じ起動の記録（別の起動・12時間より古いものは無いものとする）。B0207_REUSE があればその記録 */
function 記録を読む(): 起動の記録 | null {
  if (使い回すファイル) return 使い回す記録();
  try {
    const r = JSON.parse(fs.readFileSync(記録のファイル(), "utf-8")) as 起動の記録;
    if (r.起動のPID !== process.ppid || Date.now() - Date.parse(r.作成) > 12 * 3600_000) return null;
    return r;
  } catch { return null; }
}
function 記録を書く(r: 起動の記録): void {
  if (使い回すファイル) throw new Error(`前の実行の記録 ${使い回すファイル} を使い回しているので、記録は書かない（作り直し・流し直しはしない）`);
  fs.mkdirSync(記録の場所, { recursive: true });
  const tmp = `${記録のファイル()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(r, null, 1));
  fs.renameSync(tmp, 記録のファイル());
}
/** バッチの記録（同じ起動の前のワーカーのものを含む） */
export function B0207のバッチの記録(): バッチの記録 | undefined {
  return 記録を読む()?.バッチ;
}
/** バッチを流し始める印を残す（流す直前）。すでに印があれば投げる */
export function B0207のバッチを流し始める(ケース: string): void {
  const r = 記録を読む();
  if (!r || r.段階 !== "作成済み") throw new Error("B02-07 のバッチのシードの記録が無い（同じ起動で作り終えていない）");
  if (r.バッチ) throw new Error(`B02-07 のバッチは、同じ起動の ${r.バッチ.流したケース} ですでに流し始めている（${r.バッチ.段階}）。二重に流さない`);
  r.バッチ = { 段階: "流し中", 流したケース: ケース, 開始: new Date().toISOString() };
  記録を書く(r);
}
/** バッチの結果（終わった・失敗した）を残す */
export function B0207のバッチの結果を残す(結果: バッチの結果 | null, 誤り?: string): void {
  const r = 記録を読む();
  if (!r?.バッチ) throw new Error("B02-07 のバッチを流し始めた印が無い");
  r.バッチ = { ...r.バッチ, 段階: "流し済み", ...(結果 ? { 結果 } : {}), ...(誤り ? { 誤り } : {}) };
  記録を書く(r);
}

/** 起動日（シードを作った日。日本時間）。シードが済んでいなければ投げる */
export function B0207の起動日(): string {
  if (!済み) throw new Error("B02-07 のバッチのシードがまだ済んでいない");
  return 済み.起動日;
}
/** ケースから: そのシードで作った商品と在庫 */
export function B0207の組(シードID: string): 作った組 {
  const g = 済み?.組.get(シードID);
  if (!g) throw new Error(`B02-07 のバッチのシード ${シードID} はまだ作っていない`);
  return g;
}
/** この実行で作った組の全部（バッチを流す前の確かめに使う） */
export function B0207の組の全部(): 作った組[] {
  return [...(済み?.組.values() ?? [])];
}

/** 試験管理者と承認する管理者（ワーカーの中で1回だけ用意する） */
let 管理者の用意: Promise<void> | null = null;
function 管理者を用意する(browser: Browser): Promise<void> {
  if (!管理者の用意) {
    管理者の用意 = (async () => {
      await ensureActor(browser, B0207_ADM, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID, 本店ID], email: "b0207_admin@example.test" });
      await ensureActor(browser, B0207_APPROVER, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID, 本店ID], email: "b0207_apr@example.test" });
    })();
  }
  return 管理者の用意;
}

/** 全部の組の商品・在庫・履歴をまとめて作る（商品はグッズ商品CSV登録1回、入庫は店舗ごとに1回） */
async function まとめて作る(browser: Browser, issue: (m: string) => void): Promise<まとめの結果> {
  const 前 = 記録を読む();
  if (前?.段階 === "作成済み") {
    issue(使い回すファイル
      ? `商品・在庫・履歴は、前の実行で作ったもの（記録 ${使い回すファイル}・${前.作成}）を使う（バッチもその実行で流した1回の結果を使い、流し直さない）`
      : `商品・在庫・履歴は、同じ起動の前のワーカーで作ったもの（${前.作成}）を使う（ワーカーが起こし直されたため。作り直さない）`);
    return { 起動日: 前.起動日, 組: new Map(前.組.map((g) => [g.シードID, g])) };
  }
  if (前?.段階 === "作成中") {
    throw new Error(`同じ起動の前のワーカーが、B02-07 のバッチのシードを作る途中で止まった（${前.作成}）。作り直すと商品・在庫が重なるので止める（記録 ${記録のファイル()}）`);
  }
  const 起動日 = 日本時間の今日();
  const out: まとめの結果 = { 起動日, 組: new Map() };
  記録を書く({ 起動のPID: process.ppid, 作成: new Date().toISOString(), 段階: "作成中", 起動日, 組: [] });
  await 管理者を用意する(browser);
  const codes = 定め.map((g) => B0207の商品コード(g.正本の商品コード));
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await expectNoProductCodes(page, codes, "B02-07 のバッチのシード");
    const categoryId = await readSupplyGoodsCategoryId(page);
    const 日本語 = await readLanguageId(page, "日本語");
    await uploadGoods(page, {
      what: "B02-07 のバッチのシードのグッズ商品CSV登録", fileName: `b0207-batch-${RUN_MARK}-${Date.now()}.csv`, categoryId, onIssue: issue,
      lines: 定め.map((g) => ({ 商品コード: B0207の商品コード(g.正本の商品コード), 商品名: 商品名(g.正本の商品コード), 言語ID: 日本語 })),
    });
  });
  // EC-CUBE の現在庫を画面で入れる（店舗ごとに在庫変更CSV登録1回と承認）
  for (const 店 of ["試験支店", "本店"] as 店[]) {
    const 行 = 定め.flatMap((g) => g.在庫.filter((s) => s.店 === 店 && s.区分 === "ECCUBE")
      .map((s) => ({ 商品コード: B0207の商品コード(g.正本の商品コード), 在庫増減数: s.現在庫, 仕入単価: 0 })));
    if (行.length === 0) continue;
    await 入庫して承認する(browser, "S-B02-07-BATCH", {
      registrant: B0207_ADM, approver: B0207_APPROVER, 店舗ID: 店舗ID[店], 店名: 店 === "本店" ? 本店の店名DB() : 試験支店.店名, 行,
    });
  }
  // 履歴の日時と数（DB。E2E の商品の行だけ）
  for (const g of 定め) {
    const コード = B0207の商品コード(g.正本の商品コード);
    const 在庫: 作った在庫[] = [];
    for (const s of g.在庫) {
      const id = 商品在庫ID(コード, 店舗ID[s.店], s.区分);
      const 並び = [...s.履歴].sort((a, b) => a.日前 - b.日前); // 新しい順
      const 日時 = (n: number) => 日前の0時(起動日, n);
      if (s.区分 === "ECCUBE") {
        const 画面の行 = 在庫変動履歴(id);
        if (画面の行.length !== 1 || 画面の行[0].在庫数 !== s.現在庫) {
          throw new Error(`${g.シードID}: ${コード}（${s.店}・EC-CUBE）の入庫の履歴が ${JSON.stringify(画面の行)}（在庫数 ${s.現在庫} の1行のはず）`);
        }
        // いちばん新しい履歴（在庫数＝現在庫）に、画面の入庫の行を使う。残りは古い順に、前の在庫数をつないで足す
        if (並び[0].在庫数 !== s.現在庫) throw new Error(`${g.シードID}: いちばん新しい履歴の在庫数 ${並び[0].在庫数} が現在庫 ${s.現在庫} と違う`);
        履歴の日時を移す(`${g.シードID}: 入庫の履歴の日時を起動日の${並び[0].日前}日前へ`, 画面の行[0].id, 日時(並び[0].日前));
        const 古い順 = 並び.slice(1).reverse();
        if (古い順.length) {
          履歴を足す(`${g.シードID}: ${コード}（${s.店}・EC-CUBE）の過去の履歴`, 画面の行[0].id, id,
            古い順.map((h, i) => ({ 在庫数: h.在庫数, 前の在庫数: i === 0 ? 0 : 古い順[i - 1].在庫数, 日時: 日時(h.日前) })));
        }
        if (古い順.length) {
          // 画面の入庫の行の「前の在庫数」は0のまま（入庫の前は0）。足した行の最後とはつながらないが、バッチは在庫数だけを読む
          issue(`${g.シードID}: 画面の入庫の履歴（前の在庫数0）の前に、過去の履歴 ${古い順.length} 行を足した`);
        }
      } else {
        // スマレジ在庫: 現在庫と履歴を DB で書く（同じ店舗の EC-CUBE の入庫の行を見本に、登録者・承認者などを写す）
        const 見本 = 在庫変動履歴(商品在庫ID(コード, 店舗ID[s.店], "ECCUBE"))[0];
        if (!見本) throw new Error(`${g.シードID}: スマレジ在庫の履歴の見本にする EC-CUBE の入庫の履歴が無い`);
        スマレジ在庫を書く(`${g.シードID}: ${コード}（${s.店}・スマレジ）の現在庫`, id, s.現在庫);
        const 古い順 = [...並び].reverse();
        履歴を足す(`${g.シードID}: ${コード}（${s.店}・スマレジ）の履歴`, 見本.id, id,
          古い順.map((h, i) => ({ 在庫数: h.在庫数, 前の在庫数: i === 0 ? 0 : 古い順[i - 1].在庫数, 日時: 日時(h.日前) })));
      }
      const 結果 = 在庫変動履歴(id);
      在庫.push({ 店: s.店, 店舗ID: 店舗ID[s.店], 区分: s.区分, 商品在庫ID: id, 現在庫: s.現在庫, 履歴: 結果.map((h) => ({ 日時: h.日時, 在庫数: h.在庫数 })) });
    }
    if (g.前回結果 !== undefined) {
      const id = 在庫[0].商品在庫ID;
      前回結果の行を足す(`${g.シードID}: 週間在庫履歴一時テーブルの前回結果`, "一時テーブル", id, g.前回結果);
      前回結果の行を足す(`${g.シードID}: 週間在庫履歴テーブルの前回結果`, "本テーブル", id, g.前回結果);
    }
    out.組.set(g.シードID, { シードID: g.シードID, 商品コード: コード, 正本の店名: g.正本の店名, 在庫, 前回結果: g.前回結果 });
  }
  const 記録 = 記録を読む();
  記録を書く({ 起動のPID: process.ppid, 作成: 記録?.作成 ?? new Date().toISOString(), 段階: "作成済み", 起動日, 組: [...out.組.values()] });
  return out;
}

/** 組のシード（名前は coverage.mjs が define…Seed の第1引数の文字列でシードの作り方を数えるため） */
function defineB0207Seed(シードID: string): void {
  if (!定め.some((d) => d.シードID === シードID)) throw new Error(`B02-07 のバッチのシード ${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B02-07-BATCH-ENV"] }, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    if (!作成) 作成 = まとめて作る(browser, issue);
    済み = await 作成;
    const g = B0207の組(シードID);
    const 店名 = Object.entries(g.正本の店名).map(([店, 正本]) => `「${正本}」→${店}（店舗ID ${店舗ID[店 as 店]}）`).join("・");
    issue(`店舗は作らない決まり（2026-11-13）で、正本の店舗を読み替えた: ${店名}`);
    issue(`商品コード ${g.商品コード}（正本 ${定め.find((d) => d.シードID === シードID)!.正本の商品コード} に実行の印）をグッズ商品CSV登録で作った（B02-07 のバッチのシードの商品をまとめて1回）`);
    for (const s of g.在庫) {
      issue(`${s.店}・${s.区分}（商品在庫ID ${s.商品在庫ID}）: 現在庫 ${s.現在庫}${s.区分 === "ECCUBE" ? "（在庫変更CSV登録の入庫を別の管理者が承認）" : "（スマレジとの同期の代わりに DB で書いた）"}。在庫変動履歴 ${s.履歴.map((h) => `${h.日時} 在庫数${h.在庫数}`).join("／")}`);
    }
    issue(`在庫変動履歴の日時は、起動日 ${済み.起動日}（シードを作った日。日本時間）からの日数で置いた。画面の入庫の行の日時を過去へ移し、残りは同じ商品の入庫の行の登録者・承認者などを写して DB で足した（E2E の商品の行だけ）`);
    if (g.前回結果 !== undefined) {
      issue(`前回結果: 正本の「商品在庫の存在しない商品コード B0207-OLD-FG020 の行」は作れない（週間在庫履歴の2つの表とも商品在庫の番号に外部キーがある）。同じ商品の商品在庫ID ${g.在庫[0].商品在庫ID} の行（1〜11週間前在庫 各${g.前回結果}）として、一時テーブルと週間在庫履歴テーブルに1行ずつ DB で足した`);
    }
  });
}

defineSeed("S-B02-07-BATCH-ENV", async ({ seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 動いている = バッチが動いているか(B0207_COMMAND);
  if (動いている.length) throw new Error(`バッチサーバーで週間在庫履歴更新バッチが動いている（cron の回かほかの方の回）: ${動いている.join(" / ")}`);
  issue("正本の「参照先を専用試験DB・業務時刻帯をJST・B02-07の実行中件数を0に設定」は、共有の開発環境（バッチサーバーの DB は開発環境と同じ）で設定を書き換えず、バッチサーバーで週間在庫履歴更新バッチが動いていないこと（プロセスの一覧。読むだけ）を確かめることに読み替えた");
});

defineSeed("S-B02-07-ADM", async ({ browser, seed }) => {
  await 管理者を用意する(browser);
  reportSeedIssue(seed.シードID, `試験管理者は ${B0207_ADM.名前}（ログインID ${B0207_ADM.account.loginId}・システム管理者・所属は試験支店・編集できる店舗は試験支店と本店）。正本の管理者ID 20700001・ログインID b0207_admin は、共有の開発環境で決まった印つきの値に読み替えた。ログイン失敗回数・ロックは変えない`);
});

defineB0207Seed("S-B02-07-LATEST-002");
defineB0207Seed("S-B02-07-COMBINED-003");
defineB0207Seed("S-B02-07-LATEST-008");
defineB0207Seed("S-B02-07-FGSTORE-018");
defineB0207Seed("S-B02-07-FGZERO-019");
defineB0207Seed("S-B02-07-FGREPLACE-020");
