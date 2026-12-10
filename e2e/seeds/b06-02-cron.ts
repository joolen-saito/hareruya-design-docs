/**
 * B06-02 買取集計バッチのシード（cron の回を待つ形）。正本: cases/B06-02_seed_data.tsv
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:otc-buy-order:aggregate-summary。引数なし＝前日を集計）は、バッチサーバーの cron が毎日 3:00 に流す。E2E からは流さない。
 * - 準備の回: その日（日本時間の今日＝対象日 D）を買取成立日に持つ買取を作り、作ったものを .runs/b0602_cron/<ケース>_<D>_<時刻>.json に残す。
 *   spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: D の翌日 3:00 の cron（D を集計する回）のあとに流す。記録（作り終えてから14日以内の、いちばん新しいもの）を使い回す。
 * - 作り直すときは、記録のファイルを別の名前へ移す（手で。ファイルは消さない）。
 *
 * 読み替え（共有の開発環境。正本の「専用テスト環境で退避・DBフィクスチャ」はできない）:
 * - 店舗: 東京店・リンク試験東京店 → 試験支店（店舗ID 1574）、大阪店 → 本店（店舗ID 1）。店舗は作らない（依頼者 2026-11-13）。
 *   端数のケースが同じ日・同じ店舗で重ならないよう、ケースを「組」に分けて店舗を決める（下の 割り当て）。1日に準備できるのは1つの組だけ。
 * - 部門: ケースごとに決まった名前（-E2E）の部門を1度だけ作って使い回す（ほかのケースの買取と同じ行に合算されないため）。
 *   端数調整部門は、追加システム設定の今の値（共有の設定。書き換えない）。買取集計通知先も今の値（書き換えない。画面・記録に出さない）。
 * - 買取: 試験支店のフロントで1件申し込み（申込者の名に実行の印）、その申込者情報を写して、ケースの買取を DB で足す（db/m06_04_prep.ts）。
 *   明細・個別入力商品・既存の集計も、その印つきの買取に紐づけて DB で足す（依頼者 2026-11-10「E2E が作った行だけ DB に書いてよい」）。
 * - 「その日のほかの買取0件・集計データ0件」は作らない（共有のデータは消さない）。確かめはケースの部門（と端数調整部門）の行だけで行い、
 *   ほかの方の買取が結果に混ざるとき（同じ店舗・同じ日に端数が正の買取がある、cron の前に集計が作り直された など）は未判定で止める（spec）。
 *
 * 1件ずつ流す: 部門の呼び名（〔部門ID-B0602-共有A〕など）はケースごとに違う部門を指す。共有可のシード（MASTERS・L-MASTERS）は
 * ワーカーの中で使い回されるので、同じワーカーで2件目を流すと前のケースの部門のままになる。そのときはデータのシードが止める。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { 個別入力商品を足す, 集計IDを引く, 端数調整部門ID, 部門をIDで, 部門を名前で, 部門コードの数, 買取集計通知先, 明細を足す, 名で買取を引く } from "../db/b06_02_cron";
import * as prep from "../db/m06_04_prep";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の今日, 日本時間の文, 日をずらす } from "../lib/cron_wait";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { DepartmentPage } from "../pages/admin/m03_18_department";
import { ensureMemberFixed } from "../pages/admin/member";
import { 試験支店 } from "../pages/admin/reuse_store";
import { 試験支店ID, 本店ID, 試験店舗の名前を読む } from "../pages/admin/test_store";
import { createProducts } from "./f03-07";
import { 申込を行う, 申込者の } from "./m06-common";

export const B0602_COMMAND = "eccube:otc-buy-order:aggregate-summary";
const 置き場 = 記録の場所("b0602_cron");
const 使い回す日数 = 14;
/** E2E が DB で足す買取の名の先頭（実行の印の前） */
export const B0602_名の先頭 = "B0602CRON-";

/** 画面のケース（020〜022・027）でログインする管理者（正本 linkb0602admin。決まった印を付けて1度だけ作る） */
export const B0602_L_ADM: Account & { 名前: string } = { loginId: rcFixed("linkb0602admin").toLowerCase(), password: "LinkB0602Adm!1", 名前: rcFixed("B06-02リンク試験管理者") };

type 店 = "試験支店" | "本店";
const 店舗ID = (s: 店) => (s === "試験支店" ? 試験支店ID : 本店ID);
const 相手 = (s: 店): 店 => (s === "試験支店" ? "本店" : "試験支店");

/**
 * ケースの組と店舗。同じ日・同じ店舗で、端数が正の買取は1ケースだけ（端数調整部門の行は店舗ごとに1行に合算される）。
 * 組1: 試験支店に端数が正の 006 と、端数0のケース。本店に端数が0以下の 007・031。
 * 組2: 試験支店に端数が正の 021 と、部門未設定の商品の無い日が要る 035。本店に端数が正の 030。
 * 組0: バッチを手で流すケース（002・028。依頼者 2026-12-10「良い」。013・014。2026-12-11「すべておすすめで」）。cron の組に入らず、
 *   ほかの方の買取・集計の無い日（002・028 は過去の日、013・014 は 2100 年の日）を対象日にする（seeds/b06-02-hand.ts）。
 */
export const 割り当て: Readonly<Record<string, { 組: 0 | 1 | 2; 店: 店; L: boolean }>> = {
  "001": { 組: 1, 店: "試験支店", L: false }, "003": { 組: 1, 店: "試験支店", L: false }, "004": { 組: 1, 店: "試験支店", L: false },
  "006": { 組: 1, 店: "試験支店", L: false }, "008": { 組: 1, 店: "試験支店", L: false }, "011": { 組: 1, 店: "試験支店", L: false },
  "012": { 組: 1, 店: "試験支店", L: false }, "023": { 組: 1, 店: "試験支店", L: false }, "026": { 組: 1, 店: "試験支店", L: false },
  "020": { 組: 1, 店: "試験支店", L: true }, "022": { 組: 1, 店: "試験支店", L: true }, "027": { 組: 1, 店: "試験支店", L: true },
  "007": { 組: 1, 店: "本店", L: false }, "031": { 組: 1, 店: "本店", L: false },
  "021": { 組: 2, 店: "試験支店", L: true }, "035": { 組: 2, 店: "試験支店", L: false }, "030": { 組: 2, 店: "本店", L: false },
  "002": { 組: 0, 店: "試験支店", L: false }, "028": { 組: 0, 店: "試験支店", L: true },
  "013": { 組: 0, 店: "試験支店", L: false }, "014": { 組: 0, 店: "試験支店", L: false },
};

/** バッチを手で流すケース（組0）か */
export const 手で流すケースか = (no: string): boolean => 割り当て[no]?.組 === 0;

// ---------------------------------------------------------------- 部門

export type 部門 = { 部門ID: string; 名前: string; コード: string };
type 部門の種類 = "カード" | "サプライ" | "LD01" | "LD02";

/** ケースの部門の決まった名前とコード（コードは数字だけ。アプリの入力チェック） */
function 部門の定め(no: string, 種類: 部門の種類): { 名前: string; コード: string } {
  switch (種類) {
    case "カード": return { 名前: rcFixed(`B0602カード部門-${no}`), コード: `906029${no}1` };
    case "サプライ": return { 名前: rcFixed("B0602サプライ部門"), コード: "9060290002" };
    case "LD01": return { 名前: rcFixed(`リンク試験カード部門-${no}`), コード: `906029${no}3` };
    case "LD02": return { 名前: rcFixed(`リンク試験サプライ部門-${no}`), コード: `906029${no}4` };
  }
}

/** 決まった名前の部門を、無ければ管理画面の部門管理で登録する（あればコードを確かめて使う） */
async function 部門を揃える(browser: Browser, 定め: { 名前: string; コード: string }[], issue: (m: string) => void): Promise<部門[]> {
  const out: 部門[] = [];
  const 足りない = 定め.filter((d) => !部門を名前で(d.名前));
  if (足りない.length) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const dept = new DepartmentPage(page);
      await dept.openNew();
      for (const d of 足りない) {
        if (部門コードの数(d.コード) !== 0) throw new Error(`部門コード ${d.コード} をほかの部門が使っている（部門「${d.名前}」を作れない）`);
        await dept.register({ 部門名: d.名前, 部門コード: d.コード, 免税区分: "対象外", MTGBuyer表示フラグ: false }, `部門「${d.名前}」の登録`);
        issue(`部門「${d.名前}」（コード ${d.コード}）を管理画面の部門管理で登録した（MTGBuyer表示フラグはオフ。ほかの方の MTGバイヤーの部門の一覧に出さない）`);
      }
    });
  }
  for (const d of 定め) {
    const s = 部門を名前で(d.名前);
    if (!s) throw new Error(`部門「${d.名前}」を登録したが、DB に無い`);
    if (s.コード !== d.コード) throw new Error(`部門「${d.名前}」のコードが ${s.コード}（${d.コード} のはず）`);
    out.push(s);
  }
  return out;
}

/** 追加システム設定の端数調整部門（今の値。書き換えない） */
export function 端数調整部門(): 部門 {
  const id = 端数調整部門ID();
  if (!/^\d+$/.test(id)) throw new Error(`追加システム設定の端数調整部門が設定されていない（「${id}」）。共有の設定なので書き換えない`);
  const s = 部門をIDで(id);
  if (!s) throw new Error(`追加システム設定の端数調整部門 ${id} の部門が無い`);
  return s;
}

// ---------------------------------------------------------------- ケースの部門（MASTERS が控え、データのシードが確かめる）

export type ケースの部門 = { ケース: string; 店舗ID: string; 相手の店舗ID: string; カード?: 部門; サプライ?: 部門; LD01?: 部門; LD02?: 部門; 端数: 部門 };
let 控えた部門: ケースの部門 | null = null;

/** 今流しているケースの番号（テストの題の先頭 IT-B06-02-NNN） */
export function 今のケース(): string {
  const m = /^IT-B06-02-(\d{3}) /.exec(test.info().title);
  if (!m) throw new Error(`B06-02 のケースの中で呼ばれていない（${test.info().title}）`);
  return m[1];
}

/** 今のケースの部門。共有可のシードが同じワーカーの前のケースのまま使い回されていたら止める */
export function ケースの部門(): ケースの部門 {
  const no = 今のケース();
  if (!控えた部門) throw new Error("S-B06-02-MASTERS（または L-MASTERS）をまだ作っていない");
  if (控えた部門.ケース !== no) {
    throw new Error(`B06-02 は1件ずつ流す（ケースごとに部門が違う）。同じワーカーで前に IT-B06-02-${控えた部門.ケース} を流したので、`
      + `共有可のシード（MASTERS・L-MASTERS）の部門の控えが前のケースのまま。IT-B06-02-${no} だけを流し直す`);
  }
  return 控えた部門;
}

function マスタのシード(L: boolean, 名: "MASTERS"): string {
  return L ? `S-B06-02-L-${名}` : `S-B06-02-${名}`;
}

defineSeed("S-B06-02-MASTERS", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const no = 今のケース();
  const a = 割り当て[no];
  if (!a || a.L) throw new Error(`IT-B06-02-${no} は S-B06-02-MASTERS を使うケースとして割り当てていない`);
  const [カード, サプライ] = await 部門を揃える(browser, [部門の定め(no, "カード"), 部門の定め(no, "サプライ")], issue);
  const 端数 = 端数調整部門();
  控えた部門 = { ケース: no, 店舗ID: 店舗ID(a.店), 相手の店舗ID: 店舗ID(相手(a.店)), カード, サプライ, 端数 };
  notes.set("〔店舗ID-B0602-共有A〕", 店舗ID(a.店));
  notes.set("〔店舗ID-B0602-共有B〕", 店舗ID(相手(a.店)));
  notes.set("〔部門ID-B0602-共有A〕", カード.部門ID);
  notes.set("〔部門ID-B0602-共有B〕", サプライ.部門ID);
  notes.set("〔部門ID-B0602-共有C〕", 端数.部門ID);
  issue(`店舗は作らない（依頼者 2026-11-13）。東京店は${a.店}（店舗ID ${店舗ID(a.店)}）、大阪店は${相手(a.店)}（店舗ID ${店舗ID(相手(a.店))}）に読み替えた`
    + `（端数のケースが同じ日・同じ店舗で重ならないよう、ケースごとに店舗を決めた）`);
  issue(`カード部門は、このケースだけが使う部門「${カード.名前}」（コード ${カード.コード}・部門ID ${カード.部門ID}）、サプライ部門は「${サプライ.名前}」（コード ${サプライ.コード}・部門ID ${サプライ.部門ID}）に読み替えた`
    + `（決まった印を付けて1度だけ作り使い回す。ほかのケースの買取と同じ集計の行に合算されないよう、カード部門はケースごとに分けた）`);
  issue(`端数調整部門は作らず、追加システム設定の今の端数調整部門（部門ID ${端数.部門ID}・コード ${端数.コード}・${端数.名前}）に読み替えた（共有の設定は書き換えない）`);
});

defineSeed("S-B06-02-L-MASTERS", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const no = 今のケース();
  const a = 割り当て[no];
  if (!a || !a.L) throw new Error(`IT-B06-02-${no} は S-B06-02-L-MASTERS を使うケースとして割り当てていない`);
  const [LD01, LD02] = await 部門を揃える(browser, [部門の定め(no, "LD01"), 部門の定め(no, "LD02")], issue);
  const 端数 = 端数調整部門();
  控えた部門 = { ケース: no, 店舗ID: 店舗ID(a.店), 相手の店舗ID: 店舗ID(相手(a.店)), LD01, LD02, 端数 };
  notes.set("〔店舗ID-B0602-L共有〕", 店舗ID(a.店));
  notes.set("〔部門ID-B0602-L共有A〕", LD01.部門ID);
  notes.set("〔部門ID-B0602-L共有B〕", LD02.部門ID);
  notes.set("〔部門ID-B0602-L共有C〕", 端数.部門ID);
  issue(`店舗は作らない（依頼者 2026-11-13）。リンク試験東京店は${a.店}（店舗ID ${店舗ID(a.店)}）に読み替えた`);
  issue(`コード LD01・リンク試験カード部門は「${LD01.名前}」（コード ${LD01.コード}・部門ID ${LD01.部門ID}）、コード LD02・リンク試験サプライ部門は「${LD02.名前}」（コード ${LD02.コード}・部門ID ${LD02.部門ID}）に読み替えた`
    + "（部門コードは数字だけしか登録できない。決まった印を付けて1度だけ作り使い回す。ほかのケースと合算されないよう、ケースごとに分けた）");
  issue(`コード LD03・リンク端数調整部門は作らず、追加システム設定の今の端数調整部門（部門ID ${端数.部門ID}・コード ${端数.コード}・${端数.名前}）に読み替えた（共有の設定は書き換えない）`);
});

function defineB0602FixedSeed(シードID: string): void {
  defineSeed(シードID, async ({ seed }) => {
    const 端数 = 端数調整部門();
    reportSeedIssue(seed.シードID, `共有の設定（追加システム設定の端数調整部門）は書き換えない。今の値（部門ID ${端数.部門ID}・コード ${端数.コード}・${端数.名前}）を端数調整先として使う。`
      + (手で流すケースか(今のケース()) ? "バッチを手で流す直前ごとに、この値から変わっていないことを確かめる" : "確かめの回で、準備の回に控えた値から変わっていないことを確かめる"));
  });
}
defineB0602FixedSeed("S-B06-02-FIXED-SECTION");
defineB0602FixedSeed("S-B06-02-L-FIXED-SECTION");

function defineB0602ExecSeed(シードID: string): void {
  defineSeed(シードID, async ({ seed }) => {
    const 予定 = cronの予定(B0602_COMMAND);
    if (予定.length !== 1) throw new Error(`バッチサーバーの crontab に買取集計バッチ（${B0602_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
    if (手で流すケースか(今のケース())) {
      reportSeedIssue(seed.シードID, `正本の「対象日を指定して手動実行でき、実行履歴を確認できる」は、バッチサーバー（開発環境と同じ DB）で bin/console ${B0602_COMMAND} <対象日> を手で流せること`
        + `（e2e/lib/batch_server.ts の許すコマンド。依頼者 2026-12-10「良い」）に読み替えた。実行の結果は、流したときの終了コードと出力で見る（実行履歴の画面は無い）。cron の行「${予定[0]}」は読むだけ`);
      return;
    }
    reportSeedIssue(seed.シードID, `正本の「手動で起動できるようにし、実行履歴を確認できる」は、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が引数なし（前日を集計）で流すのを待ち、`
      + "その回の開始・終了を /var/log/cron（読むだけ）で見ることに読み替えた（依頼者 2026-12-03）。E2E からはバッチを流さない。実行履歴の画面は無い");
  });
}
defineB0602ExecSeed("S-B06-02-EXEC");
defineB0602ExecSeed("S-B06-02-L-EXEC");

defineSeed("S-B06-02-MAIL-SETTING", async ({ seed }) => {
  if (手で流すケースか(今のケース())) {
    reportSeedIssue(seed.シードID, "≪共有の設定≫ 正本の「開始時に買取集計通知先を設定する（013 はカンマ区切りの2件・014 は未設定）」は、手順1でバッチを手で流す直前に、"
      + "追加システム設定の買取集計通知先の1行の値だけを DB で書き換え、流し終えたらすぐ元の値へ戻すことに読み替えた（依頼者 2026-12-10「DB直接操作…実行可能」・12/11「すべておすすめで」。"
      + "e2e/db/option_rewrite.ts）。画面の入力欄はメールアドレス1件の形しか受け付けないので、カンマ区切りの2件は画面では入れられない。013 の2件の宛先は、正本のアドレスに実行の印を付けた example.test のアドレスにした");
    return;
  }
  const n = 買取集計通知先().length;
  if (n === 0) throw new Error("追加システム設定の買取集計通知先が空（通知のケースは確かめられない）。共有の設定なので書き換えない");
  reportSeedIssue(seed.シードID, `共有の設定（追加システム設定の買取集計通知先）は書き換えない。今の通知先（${n} 件。アドレスは記録に出さない）に届くメールを見る`);
});

function defineB0602InboxSeed(シードID: string): void {
  defineSeed(シードID, async ({ seed }) => {
    reportSeedIssue(seed.シードID, "メールの受け口（mailcatcher）は全員の共有なので、受信箱を作らず、既存のメールも消さない。正本の宛先は、追加システム設定の今の買取集計通知先に読み替え、"
      + "cron の回の開始の5秒前から終了の60秒後までに届いたメールだけを見る");
  });
}
defineB0602InboxSeed("S-B06-02-MAIL-SINGLE-011");
defineB0602InboxSeed("S-B06-02-MAIL-SINGLE-012");
defineB0602InboxSeed("S-B06-02-MAIL-SINGLE-026");
defineB0602InboxSeed("S-B06-02-CBMAIL-035");

defineSeed("S-B06-02-L-ADM", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const 名 = await 試験店舗の名前を読む(page);
    await ensureMemberFixed(page, {
      名前: B0602_L_ADM.名前, 所属店舗: 名.試験支店, ログインID: B0602_L_ADM.loginId, メールアドレス: `${B0602_L_ADM.loginId}@example.test`, パスワード: B0602_L_ADM.password,
      権限: "システム管理者", デフォルト検索表示店舗: 名.試験支店, 編集可能店舗: [名.試験支店, 名.本店],
    }, issue);
  });
  issue(`管理者は決まった印（-E2E。ログインIDは小文字 ${B0602_L_ADM.loginId}）を付けて1度だけ作る。権限はシステム管理者（買取集計データ画面を使える）。`
    + "デフォルト検索表示店舗の「全店」は、試験支店に読み替えた（検索では買取店舗を選ぶ）");
});

// ---------------------------------------------------------------- ケースのデータ

type 部門の指定 = 部門の種類 | "なし";
type 明細 = { 部門: 部門の指定; 単価: number; 数量: number; 売価単価: number; 商品?: string };
type 個別 = { 名前?: string; 部門: 部門の指定; 単価: number; 数量: number; 売価単価: number };
type 買取 = { 呼び名: string; 状態: string; 日のずれ?: number; 時刻?: string; 合計: number; 明細?: 明細[]; 個別?: 個別[] };
type 既存集計 = { 呼び名: string; 日のずれ: 0 | -1; 相手の店舗?: boolean; 部門: 部門の種類; 買取: number; 販売: number };
type 商品 = { 呼び名: string; 名前: string; コード: string };
type データの定め = { 買取: 買取[]; 既存集計?: 既存集計[]; 商品?: 商品[] };

const カード1 = (単価: number, 数量: number, 売価単価: number): 明細 => ({ 部門: "カード", 単価, 数量, 売価単価 });
const 部門なし商品 = (no: string, 呼び名: string, 名前: string, コード: string): 商品 => ({ 呼び名, 名前, コード: no === "011" ? コード : `${コード}-${no}` });

/** ケースごとのデータ（正本のシード表の値。対象日 D は準備の日） */
const データ: Readonly<Record<string, データの定め>> = {
  "001": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 350,
    明細: [カード1(100, 2, 300), カード1(999, 0, 999)],
    個別: [{ 部門: "カード", 単価: 50, 数量: 3, 売価単価: 80 }, { 部門: "カード", 単価: 999, 数量: 0, 売価単価: 999 }] }] },
  "003": { 買取: [
    { 呼び名: "成立", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 110)] },
    { 呼び名: "入庫済み", 状態: "入庫済み", 合計: 200, 明細: [カード1(200, 1, 210)] },
    { 呼び名: "未登録在庫あり", 状態: "未登録在庫あり", 合計: 300, 明細: [カード1(300, 1, 310)] },
    { 呼び名: "入庫待ち", 状態: "入庫待ち", 合計: 400, 明細: [カード1(400, 1, 410)] },
  ] },
  "004": { 買取: [
    { 呼び名: "D0時", 状態: "買取成立", 時刻: "00:00:00", 合計: 100, 明細: [カード1(100, 1, 100)] },
    { 呼び名: "D23時59分59秒", 状態: "買取成立", 時刻: "23:59:59", 合計: 200, 明細: [カード1(200, 1, 200)] },
    { 呼び名: "前日23時59分59秒", 状態: "買取成立", 日のずれ: -1, 時刻: "23:59:59", 合計: 400, 明細: [カード1(400, 1, 400)] },
    { 呼び名: "翌日0時", 状態: "買取成立", 日のずれ: 1, 時刻: "00:00:00", 合計: 800, 明細: [カード1(800, 1, 800)] },
  ] },
  "006": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 100, 明細: [カード1(95, 1, 150)] }] },
  "007": { 買取: [
    { 呼び名: "端数0", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 150)] },
    { 呼び名: "端数-10", 状態: "買取成立", 合計: 100, 明細: [カード1(110, 1, 160)] },
  ] },
  "008": {
    買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 200)] }],
    既存集計: [
      { 呼び名: "D・東京店・カード", 日のずれ: 0, 部門: "カード", 買取: 999, 販売: 999 },
      { 呼び名: "D・東京店・サプライ", 日のずれ: 0, 部門: "サプライ", 買取: 888, 販売: 888 },
      { 呼び名: "前日・大阪店・カード", 日のずれ: -1, 相手の店舗: true, 部門: "カード", 買取: 777, 販売: 777 },
    ] },
  "011": 部門未設定のデータ("011"),
  "012": 部門未設定のデータ("012"),
  "023": { 買取: [
    { 呼び名: "成立", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 110)] },
    { 呼び名: "経理払い出し待ち", 状態: "経理払い出し待ち", 合計: 200, 明細: [カード1(200, 1, 210)] },
    { 呼び名: "管理者取消", 状態: "管理者取消", 合計: 400, 明細: [カード1(400, 1, 410)] },
  ] },
  "026": {
    商品: [部門なし商品("026", "F", "部門未設定商品F", "B0602-NS-001")],
    買取: [
      { 呼び名: "管理者取消", 状態: "管理者取消", 合計: 10, 明細: [{ 部門: "なし", 単価: 10, 数量: 1, 売価単価: 20, 商品: "F" }] },
      { 呼び名: "成立", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 150)] },
    ] },
  "020": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 900,
    明細: [{ 部門: "LD01", 単価: 100, 数量: 2, 売価単価: 300 }, { 部門: "LD02", 単価: 50, 数量: 4, 売価単価: 120 }],
    個別: [{ 部門: "LD01", 単価: 500, 数量: 1, 売価単価: 900 }] }] },
  "021": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 1000,
    明細: [{ 部門: "LD01", 単価: 100, 数量: 3, 売価単価: 250 }],
    個別: [{ 部門: "LD01", 単価: 200, 数量: 2, 売価単価: 500 }] }] },
  "022": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 1200,
    明細: [{ 部門: "LD01", 単価: 200, 数量: 3, 売価単価: 500 }],
    個別: [{ 部門: "LD02", 単価: 300, 数量: 2, 売価単価: 800 }] }] },
  "027": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 700,
    明細: [{ 部門: "LD01", 単価: 100, 数量: 2, 売価単価: 300 }, { 部門: "LD02", 単価: 50, 数量: 0, 売価単価: 120 }],
    個別: [{ 部門: "LD01", 単価: 500, 数量: 1, 売価単価: 900 }, { 部門: "LD02", 単価: 70, 数量: 0, 売価単価: 200 }] }] },
  "030": {
    買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 100, 明細: [カード1(95, 1, 150)] }],
    既存集計: [{ 呼び名: "D・東京店・カード", 日のずれ: 0, 部門: "カード", 買取: 999, 販売: 999 }] },
  "031": {
    買取: [
      { 呼び名: "端数0", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 150)] },
      { 呼び名: "端数-10", 状態: "買取成立", 合計: 100, 明細: [カード1(110, 1, 160)] },
    ],
    既存集計: [{ 呼び名: "D・東京店・カード", 日のずれ: 0, 部門: "カード", 買取: 999, 販売: 999 }] },
  "035": { 買取: [{ 呼び名: "A", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 150)] }] },
};

/** 011・012: 部門未設定の商品 A〜D（明細・ステータス違い）と個別入力商品 E、カード部門の明細の、6件の買取 */
function 部門未設定のデータ(no: "011" | "012"): データの定め {
  const 商品: 商品[] = ["A", "B", "C", "D"].map((x, i) => 部門なし商品(no, x, `部門未設定商品${x}`, `B0602-NS-00${i + 1}`));
  const 状態 = ["買取成立", "入庫済み", "未登録在庫あり", "入庫待ち"];
  return {
    商品,
    買取: [
      ...商品.map((p, i) => ({ 呼び名: p.呼び名, 状態: 状態[i], 合計: 10, 明細: [{ 部門: "なし" as const, 単価: 10, 数量: 1, 売価単価: 20, 商品: p.呼び名 }] })),
      { 呼び名: "E", 状態: "買取成立", 合計: 10, 個別: [{ 名前: "部門未設定個別商品E", 部門: "なし", 単価: 10, 数量: 1, 売価単価: 20 }] },
      { 呼び名: "カード", 状態: "買取成立", 合計: 100, 明細: [カード1(100, 1, 150)] },
    ],
  };
}

// ---------------------------------------------------------------- 記録

export type 作った買取 = { 呼び名: string; 受注ID: string; 査定ID: string; 名: string; 店舗ID: string; 状態: string; 成立日時: string; 合計: number };
export type 足した集計 = { 呼び名: string; 集計ID: string[]; 日: string; 店舗ID: string; 部門ID: string; 買取: number; 販売: number };
export type 作った商品 = { 呼び名: string; 商品ID: string; 商品規格ID: string; 商品名: string; 商品コード: string };
export type B0602の記録 = {
  ケース: string; シードID: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string; 組: 1 | 2;
  日: string; 作成開始: string; 作成完了?: string; 作成完了ms?: number;
  部門: ケースの部門; ひな形?: { 受注ID: string; 名: string };
  買取: 作った買取[]; 既存集計: 足した集計[]; 商品: 作った商品[]; 個別入力商品の名前: string[];
};
export type B0602の状態 = { 今回作った: boolean; 記録: B0602の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0602の状態>();

/** ケースから: そのケースの記録（シードを作っていなければ投げる） */
export function B0602の準備(no: string): B0602の状態 {
  const s = 状態.get(no);
  if (!s) throw new Error(`IT-B06-02-${no} のデータのシードをまだ作っていない`);
  return s;
}

type 日の記録 = { 日: string; 組: 1 | 2; 作成: string; ケース: string[] };

/** 準備の日に、その日の組を決める（1日に準備できるのは1つの組だけ）。最初のケースが日の記録を作る */
function 日の組を確かめる(日: string, 組: 1 | 2, no: string): void {
  const file = path.join(置き場, `日_${日}.json`);
  if (!記録を新しく作る(file, { 日, 組, 作成: new Date().toISOString(), ケース: [no] } satisfies 日の記録)) {
    const r = 記録を読む<日の記録>(file);
    if (!r) throw new Error(`日の記録 ${file} が読めない`);
    if (r.組 !== 組) {
      throw new Error(`${日} はもう組${r.組}（${r.ケース.join("・")}）を準備した日。IT-B06-02-${no} は組${組}なので、ほかの日に準備する`
        + "（同じ日・同じ店舗で端数が正の買取が重なると、端数調整部門の行が合算されて確かめられない）");
    }
    if (!r.ケース.includes(no)) { r.ケース.push(no); 記録を書く(file, r); }
  }
}

function 使える記録(no: string, issue: (m: string) => void): { ファイル: string; 記録: B0602の記録 & { 作成完了ms: number } } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${no}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0602の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0602の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`IT-B06-02-${no}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの買取は、同じ日に作り直すときに集計から外す）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() - x.記録.作成完了ms < 使い回す日数 * 86_400_000)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  const top = 済み[0];
  return top ? { ファイル: top.ファイル, 記録: top.記録 as B0602の記録 & { 作成完了ms: number } } : null;
}

// ---------------------------------------------------------------- 準備の回

let 連番 = 0;

async function 作る(browser: Browser, シードID: string, no: string, 部門: ケースの部門, ファイル: string, issue: (m: string) => void): Promise<B0602の記録 & { 作成完了ms: number }> {
  const a = 割り当て[no];
  const d = データ[no];
  const 日 = 日本時間の今日();
  if (a.組 === 0) throw new Error(`IT-B06-02-${no} はバッチを手で流すケース（cron の準備の回では作らない。seeds/b06-02-hand.ts）`);
  日の組を確かめる(日, a.組, no);
  const r: B0602の記録 = {
    ケース: no, シードID, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 組: a.組, 日, 作成開始: new Date().toISOString(),
    部門, 買取: [], 既存集計: [], 商品: [], 個別入力商品の名前: [],
  };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`IT-B06-02-${no}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  const 部門ID = (x: 部門の指定): string | null => {
    if (x === "なし") return null;
    const s = { カード: 部門.カード, サプライ: 部門.サプライ, LD01: 部門.LD01, LD02: 部門.LD02 }[x];
    if (!s) throw new Error(`IT-B06-02-${no}: 部門「${x}」を控えていない`);
    return s.部門ID;
  };
  // 部門未設定の商品（グッズ商品CSV登録。商品名・商品コードに実行の印）
  if (d.商品?.length) {
    const made = await createProducts(browser, `B0602-${no}-${RUN_MARK}`, d.商品.map((p) => ({ name: p.名前, classes: [{ code: p.コード }] })), issue);
    d.商品.forEach((p, i) => r.商品.push({ 呼び名: p.呼び名, 商品ID: made[i].productId, 商品規格ID: made[i].classIds[0], 商品名: rc(p.名前), 商品コード: rc(p.コード) }));
    記録を書く(ファイル, r);
  }
  // ひな形の買取（試験支店のフロントで申込む。申込者の名に実行の印。査定前のまま・買取成立日は空なので集計に入らない）
  const 印 = rc(`${B0602_名の先頭}${no}`);
  await 申込を行う(browser, 試験支店.支店URL, [申込者の("B0602集計", 印, "シケン", "シュウケイ")]);
  const ひな形 = 名で買取を引く(印, 試験支店ID);
  r.ひな形 = { 受注ID: ひな形.受注ID, 名: 印 };
  記録を書く(ファイル, r);
  // 同じ日に、このケースの前の準備で足した買取があれば集計から外す（買取成立日を空にする。消さない）
  const 日々 = [...new Set([0, ...d.買取.map((x) => x.日のずれ ?? 0), ...(d.既存集計 ?? []).map((x) => x.日のずれ)])].map((n) => 日をずらす(日, n));
  for (const day of 日々) {
    const n = prep.前の買取を集計から外す(day, [`${B0602_名の先頭}${no}-`], [ひな形.受注ID]);
    if (n) issue(`${day} を買取成立日に持つ、このケースの前の準備の印つきの買取 ${n} 件を、DB で買取成立日を空にして集計から外した`);
  }
  // 買取（ひな形の申込者情報を写して DB で足す）
  let k = 0;
  for (const b of d.買取) {
    k += 1;
    連番 += 1;
    const 査定ID = `B0602${RUN_MARK}${Date.now().toString(36)}${連番}`.slice(0, 32).toUpperCase();
    const 名 = `${印}-${k}`;
    const 成立日時 = `${日をずらす(日, b.日のずれ ?? 0)} ${b.時刻 ?? "12:00:00"}`;
    const id = prep.買取を写して足す(ひな形.受注ID, 印, { 査定ID, 名, 状態: b.状態, 成立日: 成立日時, 合計金額: b.合計, 店舗ID: 部門.店舗ID });
    r.買取.push({ 呼び名: b.呼び名, 受注ID: id, 査定ID, 名, 店舗ID: 部門.店舗ID, 状態: b.状態, 成立日時, 合計: b.合計 });
    for (const m of b.明細 ?? []) {
      const 商品コード = m.商品 ? r.商品.find((p) => p.呼び名 === m.商品)?.商品コード : undefined;
      if (m.商品 && !商品コード) throw new Error(`IT-B06-02-${no}: 商品 ${m.商品} を作っていない`);
      明細を足す(id, 印, { 部門ID: 部門ID(m.部門), 単価: m.単価, 数量: m.数量, 売価単価: m.売価単価, 商品コード });
    }
    let j = 0;
    for (const v of b.個別 ?? []) {
      j += 1;
      const 名前 = rc(v.名前 ?? `B0602個別商品-${no}-${b.呼び名}-${j}`);
      個別入力商品を足す(id, 印, { 名前, 部門ID: 部門ID(v.部門), 単価: v.単価, 数量: v.数量, 売価単価: v.売価単価 });
      r.個別入力商品の名前.push(名前);
    }
    記録を書く(ファイル, r);
  }
  // 既存の集計（印つきのひな形の買取に紐づけて DB で足す）
  for (const c of d.既存集計 ?? []) {
    const day = 日をずらす(日, c.日のずれ);
    const 店 = c.相手の店舗 ? 部門.相手の店舗ID : 部門.店舗ID;
    const s = 部門ID(c.部門)!;
    const 前 = new Set(集計IDを引く(day, 店, s));
    prep.集計を足す(ひな形.受注ID, 印, day, 店, s, c.買取, c.販売);
    const 足した = 集計IDを引く(day, 店, s).filter((x) => !前.has(x));
    if (足した.length !== 1) throw new Error(`IT-B06-02-${no}: 既存の集計（${c.呼び名}）を足したが、新しい集計IDが ${足した.length} 件`);
    r.既存集計.push({ 呼び名: c.呼び名, 集計ID: 足した, 日: day, 店舗ID: 店, 部門ID: s, 買取: c.買取, 販売: c.販売 });
    記録を書く(ファイル, r);
  }
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0602の記録 & { 作成完了ms: number };
}

/** ケースのデータのシード（名前は coverage.mjs が define…Seed の第1引数の文字列で数えるため） */
function defineB0602DataSeed(シードID: string, no: string): void {
  const a = 割り当て[no];
  if (!a) throw new Error(`IT-B06-02-${no} を割り当てていない`);
  defineSeed(シードID, { needs: [マスタのシード(a.L, "MASTERS")] }, async ({ browser, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    if (今のケース() !== no) throw new Error(`${シードID} は IT-B06-02-${no} のシード（今は IT-B06-02-${今のケース()}）`);
    const 部門 = ケースの部門();
    test.info().setTimeout(Math.max(test.info().timeout, 30 * 60_000));
    const 前 = 使える記録(no, issue);
    if (前) {
      状態.set(no, { 今回作った: false, 記録: 前.記録, ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。対象日 ${前.記録.日}。記録 ${path.basename(前.ファイル)}）で作った買取・集計を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${no}_${日本時間の今日()}_${stamp}.json`);
      const r = await 作る(browser, シードID, no, 部門, ファイル, issue);
      状態.set(no, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 対象日 ${r.日}（今日）を買取成立日に持つ買取 ${r.買取.length} 件を作り、記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。${日をずらす(r.日, 1)} 3:00 の cron のあとに流し直す`);
    }
    const r = 状態.get(no)!.記録;
    issue(`対象日「2026-09-xx」は、準備の日 ${r.日} に読み替えた（cron は引数なしで前日を集計する）。店頭買取ID・明細ID・集計IDなどの決め打ちの番号は、DB が振った番号に読み替えた`);
    issue(`店頭買取は、試験支店のフロントで1件申し込み（申込者の名「${r.ひな形?.名}」。査定前のまま）、その申込者情報を写して DB で足した（${r.買取.map((x) => `${x.呼び名}=受注ID ${x.受注ID}・${x.状態}・成立 ${x.成立日時}・合計 ${x.合計}`).join("／")}）。`
      + `明細・個別入力商品${r.既存集計.length ? "・既存の集計" : ""}も DB で足した（画面で作れない）`);
    if (r.商品.length) issue(`部門未設定の商品は、グッズ商品CSV登録で作った（商品名・商品コードに実行の印）: ${r.商品.map((p) => `${p.呼び名}=${p.商品名}（${p.商品コード}）`).join("・")}`);
    issue("正本の「その日の既存の店頭買取と集計データを退避して0件にし、終了後に戻す」は行わない（共有のデータは消さない）。確かめは、このケースの部門と端数調整部門の行だけで行う");
  });
}

defineB0602DataSeed("S-B06-02-BASIC-001", "001");
defineB0602DataSeed("S-B06-02-STATUSES-003", "003");
defineB0602DataSeed("S-B06-02-DATE-BOUNDARY-004", "004");
defineB0602DataSeed("S-B06-02-ROUNDING-POSITIVE-006", "006");
defineB0602DataSeed("S-B06-02-ROUNDING-NONPOSITIVE-007", "007");
defineB0602DataSeed("S-B06-02-REPLACE-008", "008");
defineB0602DataSeed("S-B06-02-NO-SECTION-011", "011");
defineB0602DataSeed("S-B06-02-NO-SECTION-012", "012");
defineB0602DataSeed("S-B06-02-L-DATA-020", "020");
defineB0602DataSeed("S-B06-02-L-DATA-021", "021");
defineB0602DataSeed("S-B06-02-L-DATA-022", "022");
defineB0602DataSeed("S-B06-02-STATUSES-023", "023");
defineB0602DataSeed("S-B06-02-NO-SECTION-026", "026");
defineB0602DataSeed("S-B06-02-DP-ZERO-027", "027");
defineB0602DataSeed("S-B06-02-CBROUNDREP-030", "030");
defineB0602DataSeed("S-B06-02-CBROUNDREP-031", "031");
defineB0602DataSeed("S-B06-02-CBDATA-035", "035");

