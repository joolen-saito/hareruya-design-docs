/**
 * M11-03 010・011 のシード（-s。2026-12-01）。正本: cases/M11-03_seed_data.tsv
 * 依頼者決定（判断待ち7番・2026-12-01）: 権限URLのマスターを全部置き換える手順は省く（S-M11-03-URL-CATEGORY・URL-010・URL-011 は何もしない。マスターの中身に依らない期待）。
 * 権限管理の画面の「登録」は押さない（押すと全員の権限の拒否設定が作り直される）。
 * 正本の外の補い（記録にも書く）:
 * - 管理者（S-M11-03-MATRIX-010・COPY-011）は、権限（マスターへ画面で足す）と管理者（メンバー登録画面）を、実行の印つきの名前で足して作る（足すだけ）。
 *   拒否URLは持たせず（すべて許可）、権限管理・マスターデータを操作できる。「一覧に表示しない」の設定は DB の書き込みをせず、行わない（一覧に出ていても 010・011 の期待に関わらない）。
 *   正本の権限グループID（25810・25811・26041〜26043）は、画面が振る番号に読み替える。26041〜26043（010 で使わない）は足さない。
 * - 010 の「試験新規権限」は、実行の印を付けた名前でケースが足す。シードは、その名前が未登録であることだけ確かめる。
 * - 011 の複製元「TC東京社員」は、E2E が足した権限「TC東京社員-実行の印」（拒否URLを1つだけ DB で足して、チェックの付き方が混在する）に読み替える（E2E が作った権限だけに書く）。
 */
import { SETUP_ADMIN } from "../config/env";
import { 拒否の例にできるURL, 権限の全行 } from "../db/m11_03_s";
import { 権限に拒否URLを足す } from "../db/m11_03";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { ensureAuthorityMasterRow } from "../pages/admin/m04_22_move_transfer_csv";
import { ensureMember } from "../pages/admin/member";
import { 試験支店 } from "../pages/admin/reuse_store";

const 省く = "権限URLのマスターを全部置き換える手順は省いた（依頼者決定 2026-12-01・判断待ち7番。ほかの方の権限の拒否設定・権限URLのマスターは変えない。期待結果はマスターの中身に依らない）";
for (const id of ["S-M11-03-URL-CATEGORY", "S-M11-03-URL-010", "S-M11-03-URL-011"]) {
  defineSeed(id, async ({ seed }) => { reportSeedIssue(seed.シードID, 省く); });
}

const アカウント = new Map<string, Account>();
export function M1103Sのアカウント(seedId: string): Account {
  const a = アカウント.get(seedId);
  if (!a) throw new Error(`${seedId} のシードがまだ作られていない（管理者のログイン情報が無い）`);
  return a;
}
export const 新規権限の名前 = `試験新規権限-${RUN_MARK}`;
export const 複製元の名前 = `TC東京社員-${RUN_MARK}`;

function 管理者を作る(seedId: string, d: { 控え: string; 権限名: string; 名前: string; ログインID: string; パスワード: string }): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const 権限名 = `${d.権限名}-${RUN_MARK}`;
    const account: Account = { loginId: `${d.ログインID}-${RUN_MARK}`.toLowerCase(), password: d.パスワード };
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(120_000);
      const 権限ID = await ensureAuthorityMasterRow(page, 権限名);
      if (seedId === "S-M11-03-MATRIX-010" && 権限の全行().some((r) => r.名前 === 新規権限の名前)) throw new Error(`${seedId}: 権限「${新規権限の名前}」が既に登録されている（未登録のはず）`);
      const メンバーID = await ensureMember(page, {
        名前: `${d.名前}-${RUN_MARK}`, 所属店舗: 試験支店.店名, ログインID: account.loginId, メールアドレス: `${account.loginId}@example.test`,
        パスワード: account.password, 権限: 権限名, デフォルト検索表示店舗: 試験支店.店名, 編集可能店舗: [試験支店.店名],
      });
      const s = getSeed(seed.シードID);
      if (Notes.labelsIn(s["状態・属性"] + s.投入方法).includes(d.控え)) notes.set(d.控え, メンバーID);
      reportSeedIssue(seedId, `権限「${d.権限名}」は、実行の印を付けた「${権限名}」（権限ID ${権限ID}・拒否URLなし）を権限のマスターへ足し、管理者（ログインID ${account.loginId}）をその権限・試験支店で作った（足すだけ。正本の権限グループIDは画面が振った番号に読み替え）。「一覧に表示しない」の設定は行っていない。${省く}`);
    });
    await withAdminSession(browser, account, async () => undefined); // 作った管理者でログインできること
    アカウント.set(seedId, account);
  });
}

管理者を作る("S-M11-03-MATRIX-010", { 控え: "〔管理者ID-M1103-010〕", 権限名: "権限管理操作権限-M1103-010", 名前: "権限管理試験管理者010", ログインID: "m1103_admin-010", パスワード: "Passw0rd-ADM-010!" });
管理者を作る("S-M11-03-COPY-011", { 控え: "〔管理者ID-M1103-011〕", 権限名: "権限管理操作権限-M1103-011", 名前: "権限管理試験管理者011", ログインID: "m1103_admin-011", パスワード: "Passw0rd-ADM-011!" });

defineSeed("S-M11-03-COPY-SOURCE", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    const id = await ensureAuthorityMasterRow(page, 複製元の名前);
    const url = 拒否の例にできるURL();
    if (!url) throw new Error(`${seed.シードID}: 権限URL「データ管理 全権」が1件に決まらない`);
    権限に拒否URLを足す(複製元の名前, [url]);
    reportSeedIssue(seed.シードID, `複製元「TC東京社員」は、E2E が足した権限「${複製元の名前}」（権限ID ${id}）に読み替えた（権限管理の「登録」は押さず、拒否URL「${url}」を1つだけ E2E の権限へ DB で足して、チェックの付き方を混在させた）。正本の権限グループID 26040 は画面が振った番号に読み替え。${省く}`);
  });
});
