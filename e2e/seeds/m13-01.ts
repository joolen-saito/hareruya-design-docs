/**
 * M13-01 イベント一覧 のシード（画面操作）。正本: cases/M13-01_seed_data.tsv
 * - 管理者: 東京店だけに編集権限を持つ。権限は M13-02 と同じ「店舗オーナー」で代える。
 * - 店舗: 東京店は、開発環境に同名の店舗が複数あり画面の選択肢で決められないので、機能専用の試験店舗「M1301東京店」（決まった名前。
 *   無ければ1度だけ登録し、以後は使い回す。依頼者決定 2026-11-11）に読み替える。管理者も決まった印つきのログインID・名前で1度だけ作る。
 *   大阪店・名古屋店は seeds/m13-01-b.ts の「M1301大阪店」「M1301名古屋店」。権限外の「店舗B」は M13 共通の決まった印の店舗B（店舗B-E2E）。
 * - イベント名・検索語には実行の印を付ける（rc。検索語とイベント名の同じ語は同じ印の値になる）。
 *   シード表の「あれば削除」は、今回の実行の印つきの値なので前の実行の分は無く、行わない。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { Account, withAdminSession } from "../lib/session";
import { EventInput, openEventCreate, registerEvent } from "../pages/admin/event";
import { ensureMember } from "../pages/admin/member";
import { ensureFixedTenant } from "../pages/admin/tenant";
import { ensureMarkedTenant, 印店名 } from "../pages/admin/m13_marked_shop";
import { M1301_東京店, 余りを削除する, 日程を足す, 月次イベント } from "../pages/admin/m13_01_event_list";

// 店舗を試験店舗「M1301東京店」にしたので、管理者も決まった印の名前・ログインIDで1度だけ作って使い回す（同名の別の東京店に所属した前の管理者とぶつけない）
export const M1301_ADMIN: Account = { loginId: rcFixed("m1301_admin").toLowerCase(), password: "Passw0rd!M1301" };
const M1301_ADMIN_B: Account = { loginId: rcFixed("m1301_admin_b").toLowerCase(), password: "Passw0rd!M1302B" };

defineSeed("S-M13-01-ADM", async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    void notes;
    // 店名略称「M1T」はほかの店舗（東京店）と重なって登録できなかった（2026-11-12・M13-01-032）。重なれば略称を変えて登録し直す（略称は正本の指定が無い任意の値）
    await ensureFixedTenant(page, { 店名: M1301_東京店, 店名カナ: "エムトウキョウテン", 店名英語: "M Tokyo", 支店URL: "m1301tokyoe2e", 店名略称3文字: "M1T", ショップ名略称: "M1301東京" }, issue, (i) => `Q${i}T`);
    await ensureMember(page, {
      名前: rcFixed("M13-01試験管理者"), 所属店舗: M1301_東京店, ログインID: M1301_ADMIN.loginId, メールアドレス: `${M1301_ADMIN.loginId}@example.test`,
      パスワード: M1301_ADMIN.password, 権限: "店舗オーナー", デフォルト検索表示店舗: M1301_東京店, 編集可能店舗: [M1301_東京店],
    });
    issue(`「東京店」は、開発環境に同名の店舗が複数あって決められないので、機能専用の試験店舗「${M1301_東京店}」（あれば使い、無ければ1度だけ登録）に読み替えた。手順・期待結果の「東京店」はこの店名として読む`);
  });
});

defineSeed("S-M13-01-MASTER", { needs: ["S-M13-01-ADM"] }, async ({ browser, seed }) => {
  await withAdminSession(browser, M1301_ADMIN, async (page) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const form = await openEventCreate(page);
    const 求める: [string, string[], string[]][] = [
      ["店舗", [M1301_東京店], await form.options(form.店舗)],
      ["フォーマット", ["スタンダード", "モダン"], await form.options(form.フォーマット)],
      ["ルール適用度", ["一般", "競技"], await form.options(form.ルール適用度)],
    ];
    for (const [欄, 求める選択肢, ある] of 求める) {
      const 無い = 求める選択肢.filter((x) => !ある.includes(x));
      if (無い.length) issue(`イベント登録画面の${欄}に、シード表の選択肢「${無い.join("」「")}」が無い`);
    }
    issue("大阪店・名古屋店は手元のDBに同名の店舗が複数あるため、登録も確認もしていない（東京店だけを使う）");
  });
});

/** 東京店の管理者で、イベントを登録して番号を返す。日程があれば足す */
export async function 登録(browser: import("@playwright/test").Browser, items: { 名日: string; 名英: string; 日程?: string[]; over?: EventInput }[]): Promise<string[]> {
  const ids: string[] = [];
  await withAdminSession(browser, M1301_ADMIN, async (page) => {
    for (const it of items) {
      const id = await registerEvent(page, 月次イベント(it.名日, it.名英, it.over));
      for (const d of it.日程 ?? []) await 日程を足す(page, id, d);
      ids.push(id);
    }
  });
  return ids;
}
export const en = (s: string) => `${s} ${RUN_MARK}`;

defineSeed("S-M13-01-SEARCH", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  const [id] = await 登録(browser, [{ 名日: rc("M13-01通常イベント"), 名英: en("M13-01 Normal Event") }]);
  notes.set("〔イベントID-M1301-共有-SEARCH〕", id);
});

defineSeed("S-M13-01-DATE", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  const k = rc("開催日境界");
  const 日時 = ["2026-08-09 23:59", "2026-08-10 00:00", "2026-08-10 23:59", "2026-08-11 00:00"];
  const ids = await 登録(browser, ["A", "B", "C", "D"].map((x, i) => ({ 名日: `${k}${x}`, 名英: en(`M1301 DATE ${x}`), 日程: [日時[i]] })));
  ["A", "B", "C", "D"].forEach((x, i) => notes.set(`〔イベントID-M1301-共有-DATE-${x}〕`, ids[i]));
});

// S-M13-01-FILTER は seeds/m13-01-b.ts（大阪店・名古屋店に当たる機能専用の試験店舗を使う）

defineSeed("S-M13-01-SORT", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  // 検索語「SORT」は英語名に含める（印つき）。登録の順（い→あ→う）でイベントIDが大きくなる
  const k = rc("SORT");
  const ids = await 登録(browser, [
    { 名日: `い大会-${RUN_MARK}`, 名英: `${k} A` },
    { 名日: `あ大会-${RUN_MARK}`, 名英: `${k} B` },
    { 名日: `う大会-${RUN_MARK}`, 名英: `${k} C` },
  ]);
  ["A", "B", "C"].forEach((x, i) => notes.set(`〔イベントID-M1301-共有-SORT-${x}〕`, ids[i]));
});

const ページ語 = () => rc("ページ対象");
async function ページ対象10件(browser: import("@playwright/test").Browser): Promise<string[]> {
  return 登録(browser, Array.from({ length: 10 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return { 名日: `${ページ語()}${n}`, 名英: en(`M1301 PAGING ${n}`) };
  }));
}
defineSeed("S-M13-01-PAGING-COMMON", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  notes.set("〔イベントID-M1301-共有-PAGING〕", (await ページ対象10件(browser)).join(","));
});
function 共通以外を消して1件(seedId: string, 番号: string): void {
  defineSeed(seedId, { needs: ["S-M13-01-PAGING-COMMON"] }, async ({ browser, notes }) => {
    await withAdminSession(browser, M1301_ADMIN, (page) => 余りを削除する(page, ページ語(), notes.get("〔イベントID-M1301-共有-PAGING〕").split(",")));
    const [id] = await 登録(browser, [{ 名日: `${ページ語()}${番号}`, 名英: en(`M1301 PAGING ${番号}`) }]);
    notes.set(`〔イベントID-M1301-${番号}〕`, id);
  });
}
共通以外を消して1件("S-M13-01-PAGING-017", "017");
共通以外を消して1件("S-M13-01-PAGING-019", "019");
// 024: 本シードのイベントを、共通の10件より先に登録する（IDが11件の中で最小）。共通の10件は登録し直して控え直す
defineSeed("S-M13-01-PAGING-024", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  await withAdminSession(browser, M1301_ADMIN, (page) => 余りを削除する(page, ページ語(), []));
  const [id] = await 登録(browser, [{ 名日: `${ページ語()}024`, 名英: en("M1301 PAGING 024") }]);
  notes.set("〔イベントID-M1301-024〕", id);
  // 共通の10件は登録し直す。控えた番号は取り違え防止のため書き直せないので、共有の控えはそのまま残す（ケース024は使わない）
  await ページ対象10件(browser);
});

defineSeed("S-M13-01-DISPLAY", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  const [id] = await 登録(browser, [{ 名日: rc("表示確認大会"), 名英: en("Display Event"), 日程: ["2026-09-02 10:00", "2026-09-01 09:00"] }]);
  notes.set("〔イベントID-M1301-共有-DISPLAY〕", id);
});

// B（権限外）は大阪店でなく、東京店の管理者が編集権限を持たない別の店舗（店舗B）のイベントで代える（027〜029・031・035 は B を使わない）
defineSeed("S-M13-01-DELETE-READ", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes, seed }) => {
  const [a, c] = await 登録(browser, [
    { 名日: rc("権限内編集確認"), 名英: en("M1301 DELETE A") },
    { 名日: rc("日程登録済削除確認"), 名英: en("M1301 DELETE C"), 日程: ["2026-09-10 10:00"] },
  ]);
  let b = "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await ensureMarkedTenant(page, "B", (m) => reportSeedIssue(seed.シードID, m));
    await ensureMember(page, {
      名前: rcFixed("M13-01 店舗B管理者"), 所属店舗: 印店名.B, ログインID: M1301_ADMIN_B.loginId, メールアドレス: `${M1301_ADMIN_B.loginId}@example.test`,
      パスワード: M1301_ADMIN_B.password, 権限: "店舗オーナー", デフォルト検索表示店舗: 印店名.B, 編集可能店舗: [印店名.B],
    });
  });
  await withAdminSession(browser, M1301_ADMIN_B, async (page) => {
    b = await registerEvent(page, 月次イベント(rc("権限外削除確認"), en("M1301 DELETE B"), { 店舗: 印店名.B }));
  });
  notes.set("〔イベントID-M1301-共有-DELETE-A〕", a);
  notes.set("〔イベントID-M1301-共有-DELETE-B〕", b);
  notes.set("〔イベントID-M1301-共有-DELETE-C〕", c);
});

function 単独1件(seedId: string, label: string, 語: string, 英: string): void {
  defineSeed(seedId, { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
    const [id] = await 登録(browser, [{ 名日: rc(語), 名英: en(英) }]);
    notes.set(label, id);
  });
}
単独1件("S-M13-01-DELETE-030", "〔イベントID-M1301-030〕", "削除実行確認", "M1301 DELETE 030");
単独1件("S-M13-01-DELETE-031", "〔イベントID-M1301-031〕", "削除遷移確認", "M1301 DELETE 031");
単独1件("S-M13-01-RESETCOND-040", "〔イベントID-M1301-040〕", "M1301-040-DISCARD", "M1301 RESET 040");
単独1件("S-M13-01-RESETCOUNT-041", "〔イベントID-M1301-041〕", "M1301-041-DISCARD", "M1301 RESET 041");

defineSeed("S-M13-01-RESETPAGE-046", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  const ids = await 登録(browser, Array.from({ length: 11 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return { 名日: `${rc("M1301-046")}-${n}`, 名英: en(`M1301-046-EN-${n}`) };
  }));
  notes.set("〔イベントID-M1301-046A〕", ids[0]);
});

defineSeed("S-M13-01-PAGEKEEP-047", { needs: ["S-M13-01-MASTER"] }, async ({ browser, notes }) => {
  const ids = await 登録(browser, Array.from({ length: 12 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return { 名日: `${rc("M1301-047")}-${n}`, 名英: en(`M1301-047-EN-${n}`) };
  }));
  notes.set("〔イベントID-M1301-047A〕", ids[0]);
  notes.set("〔イベントID-M1301-047B〕", ids[1]);
});
