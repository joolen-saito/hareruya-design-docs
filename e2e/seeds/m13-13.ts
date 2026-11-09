/**
 * M13-13 イベント一括登録のシード（画面操作）。正本: cases/M13-13_seed_data.tsv
 *
 * 作るシード:
 * - S-M13-13-ADM: 「M13-13試験管理者」（ログインID m1313_admin）。所属店舗・デフォルト検索表示店舗・編集可能店舗はトーナメントセンター 東京だけ
 *   （大阪店は編集可能店舗に入れない）。権限は「店舗オーナー」で代える（シード表は「イベント管理を操作できる」とだけ書く。
 *   この権限で見えるのは所属店舗の店舗だけだが、扱う店舗はトーナメントセンター 東京だけなので足りる）。
 *   トーナメントセンター 東京は S-M13-13-MASTER（DBシード）が登録する店舗で、このシードは店舗を作らない。無ければ止める。
 * - S-M13-13-CSV-SETTING・S-M13-13-RI-CSVSET: CSV取込の区切り文字は管理画面に設定項目が無いアプリの設定。書き換えず、カンマであることを確かめる（違えば止める）。
 * - S-M13-13-HEADER-ONLY-025: 設計書のイベント一括登録CSVシートの44項目を見出しにした1行だけのファイル。
 * - S-M13-13-QK-FILE-039・S-M13-13-RI-CSV-043: 取込画面の「雛形ファイルダウンロード」で得た見出し行を1行目に使い、2行目に値を入れたファイル。
 * - S-M13-13-RI-ADM・S-M13-13-RI-MASTER: 連携店舗M1313と、その店舗だけを編集できる管理者（m1313_ri_admin）。選択肢は確かめるだけ。
 *
 * 作らないシード（それを使うケースは実装しない）:
 * - S-M13-13-MASTER（DBシードで店舗・会場・フォーマットなどのマスタとクレジットカード支払方法を登録する）。
 *   これを使うケース（002〜011・013・020〜022・026〜028・030〜032・036〜038・040・042・044〜049）の取込ファイルのシードも作らない。
 *
 * 取込ファイルは e2e/.state/m13-13/ に毎回書き出す（文字コードは UTF-8、改行は LF）。
 * イベント名(日)は決め打ちの識別の値なので、実行の印を付けた値で作る（依頼者決定 2026-10-28）。
 */
import fs from "node:fs";
import path from "node:path";
import { SETUP_ADMIN, STATE_DIR } from "../config/env";
import { CSV入出力設定 } from "../lib/app_config";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { ensureNoEvent, openEventCreate, searchEventIds } from "../pages/admin/event";
import { EventBulkCsvPage, ダウンロードした文字, 雛形の見出し } from "../pages/admin/m13_13_event_bulk_csv";
import { ensureMember } from "../pages/admin/member";
import { ensureTenant } from "../pages/admin/tenant";
import { QK1302_ADMIN, QK連携店舗 } from "./m13-02-qk";

export const M1313_ADMIN: Account = { loginId: "m1313_admin", password: "Passw0rd!M1313" };
export const M1313_RI_ADMIN: Account = { loginId: "m1313_ri_admin", password: "Passw0rd-M1313RI" };
export const TC東京 = "トーナメントセンター 東京";
export const 連携店舗 = "連携店舗M1313";
/** 取込で登録するイベントのイベント名(日)（実行の印つき） */
export const QK大会名 = rc("QK取込大会-1313-001");
export const RI大会名 = rc("RI取込大会-001");

// ---- 取込ファイル ----

const RUNTIME_DIR = path.join(STATE_DIR, "m13-13");
/** シードが用意したファイルの名前（ケースが選んでよいもの） */
const PREPARED = new Set<string>();

/** ケースが選ぶ取込ファイルの場所（シードが用意したもの） */
export function m1313File(name: string): string {
  if (!PREPARED.has(name)) throw new Error(`${name} は M13-13 のシードが用意した取込ファイルでない（シードを作っていないか、名前の誤り）`);
  return path.join(RUNTIME_DIR, name);
}

/** 見出しの並びと、各行の「見出し→値」から、区切り文字で区切った文字にする（書いていない見出しの欄は空） */
function 組み立てる(headers: string[], rows: Record<string, string>[], sep: string): string {
  const cell = (v: string) => (v.includes(sep) || v.includes('"') || /[\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  for (const r of rows) {
    const unknown = Object.keys(r).filter((k) => !headers.includes(k));
    if (unknown.length) throw new Error(`見出しに無い項目の値がある: ${unknown.join("、")}（見出し: ${headers.join("、")}）`);
  }
  const lines = [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ""))].map((cols) => cols.map(cell).join(sep));
  return lines.join("\n") + "\n";
}

function 書き出す(name: string, text: string): void {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  fs.writeFileSync(path.join(RUNTIME_DIR, name), Buffer.from(text, "utf-8"));
  PREPARED.add(name);
}

/** 取込画面の「雛形ファイルダウンロード」で雛形を受け取り、1行目の見出しの並びを返す */
async function 雛形の見出しを得る(page: import("@playwright/test").Page): Promise<string[]> {
  const bulk = new EventBulkCsvPage(page);
  await bulk.開く();
  return 雛形の見出し(await ダウンロードした文字(await bulk.雛形をダウンロードする()));
}

/**
 * 設計書のイベント一括登録CSVシート（0214 sheet-20）の44項目（識別ID 1〜44 の順）。
 * 設計書の表で2行に分かれて書かれた項目名（「フリー入力エリア1」と「項目名(日)」など）は、間に何も挟まずにつないだ。
 * 括弧の全角・半角は設計書の書き方のまま（「賞品（日）」は全角、「イベント名(日)」は半角）。
 */
const 設計書の44項目 = [
  "イベント名(日)", "イベント名(英)", "店舗", "会場", "フォーマット", "ルール適用度", "公開状態", "バナーURL(日)", "バナーURL(英)", "定員",
  "チーム戦", "クレジットカード支払い", "参加費", "賞品（日）", "賞品（英）",
  ...[1, 2, 3].flatMap((n) => ["項目名(日)", "項目名(英)", "内容(日)", "内容(英)", "アコーディオン表示"].map((x) => `フリー入力エリア${n}${x}`)),
  "開始時間", "受付", "受付時間From", "受付時間To", "デッキ登録", "デッキ登録締切", "オンライン受付", "オンライン受付時間From", "オンライン受付時間To",
  "定員_日程", "参加費_日程", "公開状態_日程", "賞品_日程（日）", "賞品_日程（英）",
];

// ---- 管理者・設定 ----

defineSeed("S-M13-13-ADM", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    try {
      await ensureMember(page, {
        名前: "M13-13試験管理者", 所属店舗: TC東京, ログインID: M1313_ADMIN.loginId, メールアドレス: "m1313_admin@example.test",
        パスワード: M1313_ADMIN.password, 権限: "店舗オーナー", デフォルト検索表示店舗: TC東京, 編集可能店舗: [TC東京],
      });
    } catch (e) {
      const m = (e as Error).message.split("\n")[0];
      if (m.includes(`「${TC東京}」が無い`)) {
        throw new Error(`${seed.シードID}: 店舗「${TC東京}」がメンバー登録画面の選択肢に無い。この店舗は S-M13-13-MASTER（DBシード）が登録する店舗で、E2E では作らない（${m}）`);
      }
      throw e;
    }
  });
  // ログインでき（稼働中）、イベント一括登録画面を開けることを、別のセッションで確かめる
  await withAdminSession(browser, M1313_ADMIN, async (page) => { await new EventBulkCsvPage(page).開く(); });
});

function 区切り文字はカンマ(seedId: string): void {
  defineSeed(seedId, async () => {
    // 管理画面に設定項目が無い。設定を書き換えず、取込の区切り文字がカンマであることだけを確かめる（違えば止める）
    const got = CSV入出力設定().取込区切り文字;
    if (got !== ",") throw new Error(`${seedId}: CSV取込の区切り文字が「${got}」（シード表はカンマ）。設定ファイルは書き換えない決まりなので止める`);
  });
}
区切り文字はカンマ("S-M13-13-CSV-SETTING");
区切り文字はカンマ("S-M13-13-RI-CSVSET");

// ---- 取込ファイル（M13-13-ADM を使うケース） ----

defineSeed("S-M13-13-HEADER-ONLY-025", async ({ seed }) => {
  if (設計書の44項目.length !== 44) throw new Error(`${seed.シードID}: 見出しの項目数が ${設計書の44項目.length}（44のはず）`);
  書き出す("M13-13-HEADER-ONLY-025.csv", 組み立てる(設計書の44項目, [], ","));
});

// ---- QK連携（039） ----

defineSeed("S-M13-13-QK-FILE-039", { needs: ["S-M13-02-QK-ADM"] }, async ({ browser }) => {
  await withAdminSession(browser, QK1302_ADMIN, async (page) => {
    // 同じイベント名のイベントがあれば消す（実行の印つきの名前なので、ふつうは無い）
    await ensureNoEvent(page, QK大会名);
    const headers = await 雛形の見出しを得る(page);
    書き出す("QK-1313-001.tsv", 組み立てる(headers, [{
      "イベント名(日)": QK大会名, "イベント名(英)": "QK Import Event 1313-001", 店舗: QK連携店舗, フォーマット: "スタンダード", ルール適用度: "初心者歓迎",
      公開状態: "公開", 定員: "16", チーム戦: "0", 参加費: "500", 開始時間: "2030-10-21 10:00", 受付: "なし", デッキ登録: "なし", オンライン受付: "なし",
      公開状態_日程: "公開",
    }], "\t"));
  });
});

// ---- 連携（043） ----

defineSeed("S-M13-13-RI-ADM", async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    notes.set("〔店舗ID-M1313-RI共有〕", await ensureTenant(page, {
      店名: 連携店舗, 店名カナ: "レンケイテンポエムイチサンイチサン", 店名英語: "Link Shop M1313", 支店URL: "m1313ri", 店名略称3文字: "R13", ショップ名略称: 連携店舗,
    }, (m) => reportSeedIssue(seed.シードID, m)));
    await ensureMember(page, {
      名前: "M13-13連携試験管理者", 所属店舗: 連携店舗, ログインID: M1313_RI_ADMIN.loginId, メールアドレス: "m1313_ri_admin@example.test",
      パスワード: M1313_RI_ADMIN.password, 権限: "店舗オーナー", デフォルト検索表示店舗: 連携店舗, 編集可能店舗: [連携店舗],
    });
  });
  // ログインでき（有効・ロックなし）、イベント一括登録画面を開けることを、別のセッションで確かめる
  await withAdminSession(browser, M1313_RI_ADMIN, async (page) => { await new EventBulkCsvPage(page).開く(); });
});

defineSeed("S-M13-13-RI-MASTER", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const form = await openEventCreate(page);
    const missing: string[] = [];
    for (const [名, sel, n] of [["フォーマット", form.フォーマット, "スタンダード"], ["ルール適用度", form.ルール適用度, "初心者歓迎"], ["公開状態", form.公開状態, "公開"]] as const) {
      const have = await form.options(sel);
      if (!have.includes(n)) missing.push(`${名}「${n}」（ある選択肢: ${have.join("、")}）`);
    }
    // 「スタンダード」が無いときのフォーマット登録は、手元の環境では要らない（初期データにある）ので作り方を書いていない。無ければ止める
    if (missing.length) throw new Error(`${seed.シードID}: イベント登録画面の選択肢に無い: ${missing.join(" / ")}`);
  });
});

defineSeed("S-M13-13-RI-CSV-043", { needs: ["S-M13-13-RI-ADM"] }, async ({ browser, seed }) => {
  await withAdminSession(browser, M1313_RI_ADMIN, async (page) => {
    const left = await searchEventIds(page, RI大会名);
    if (left.length) throw new Error(`${seed.シードID}: イベント名「${RI大会名}」のイベントがすでにある（イベントID ${left.join("、")}）`);
    const headers = await 雛形の見出しを得る(page);
    書き出す("M13-13-RI-001.csv", 組み立てる(headers, [{
      "イベント名(日)": RI大会名, "イベント名(英)": "RI Import Cup 001", 店舗: 連携店舗, フォーマット: "スタンダード", ルール適用度: "初心者歓迎", 公開状態: "公開",
      定員: "16", チーム戦: "0", クレジットカード支払い: "なし", 参加費: "0", 開始時間: "2026-12-18 10:00", 受付: "なし", デッキ登録: "なし",
      オンライン受付: "あり", オンライン受付時間From: "2026-10-20 12:00", オンライン受付時間To: "2026-12-17 12:00", 公開状態_日程: "公開",
    }], ","));
  });
});
