/**
 * M03-45 カテゴリ一覧の、キャッシュ削除を含むシード（039・040・046〜050）。正本: cases/M03-45_seed_data.tsv
 * 2026-12-07 判断待ち10番の依頼者決定「3-aはおすすめ」: 管理画面のキャッシュ管理の「キャッシュ削除」は、1本だけで流す回で押してよい。
 * 読み替え:
 * - カテゴリ名には実行の印を付ける（開発環境には、手動テストの準備で同じ名前のカテゴリが既にある。2026-12-07 に DB で確かめた）。
 * - 管理者 m0345qd-admin は作らず、M03-45試験管理者（S-M03-45-ADM）で読み替える（同じログインIDのメンバーは、ほかの方が手動テストの準備で作った）。
 * - 支店（支店URL m0345cb047・m0345cb048）は、店舗を作らない決まりのため試験支店に読み替える。
 * - 「名称のカテゴリは存在しない」「あれば削除」は、実行の印つきの名前が新しいので、無いことを確かめるだけにする（何も消さない）。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { CategoryPage, createByCsv, createTopByCsv, uploadCategoryRows } from "../pages/admin/category";
import { キャッシュを削除する } from "../pages/admin/f03_04_category";
import { 試験支店 } from "../pages/admin/reuse_store";
import { 店舗読み替えの注記, 試験支店ID, 試験店舗の名前を読む } from "../pages/admin/test_store";
import { 単独の回か } from "./solo_guard";
import "./m03-45";

/** 正本のカテゴリ名に実行の印を付けた名前（ケースも同じ名前で探す） */
export const 名 = (正本: string): string => rc(正本);
const 英 = (正本: string): string => rc(正本);

defineSeed("S-M03-45-QD-ADM", { needs: ["S-M03-45-ADM"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "管理者 m0345qd-admin は作らず、M03-45試験管理者（S-M03-45-ADM。商品管理のカテゴリ一覧を開ける）で読み替えた（同じログインIDのメンバーは、ほかの方が手動テストの準備で作ったもので使わない）");
});

async function 無いことを確かめる(page: import("@playwright/test").Page, 親ID: string, 名前: string, what: string): Promise<void> {
  const c = new CategoryPage(page);
  await c.openChildrenOf(親ID);
  const n = (await c.rowValues()).filter((r) => r.nameJp === 名前).length;
  if (n !== 0) throw new Error(`${what}: 「${名前}」のカテゴリが既に ${n} 件ある（実行の印つきの名前なのに）`);
}

// ---- 039・040: 親と子を CSV で作り、表示ランクを CSV の更新で設定してから、キャッシュ削除 ----
type QD = { n: string; 親: { 日: string; 英: string; rank: string; 印: string }; 子: { 日: string; 英: string; rank: string; 印: string }[]; 無い?: string };
const QD群: QD[] = [
  { n: "039", 親: { 日: "QD親001", 英: "QDParent001", rank: "40", 印: "〔カテゴリID-M0345-QD001〕" }, 子: [{ 日: "QD既存子001", 英: "QDChild001", rank: "39", 印: "〔カテゴリID-M0345-QD001A〕" }], 無い: "QD新規子001" },
  { n: "040", 親: { 日: "QD親002", 英: "QDParent002", rank: "40", 印: "〔カテゴリID-M0345-QD002〕" }, 子: [
    { 日: "QD子QDA002", 英: "QDChildA002", rank: "30", 印: "〔カテゴリID-M0345-QD002A〕" },
    { 日: "QD子QDB002", 英: "QDChildB002", rank: "20", 印: "〔カテゴリID-M0345-QD002B〕" }] },
];
for (const q of QD群) {
  defineSeed(`S-M03-45-QD-${q.n === "039" ? "CREATE" : "MOVE"}-${q.n}`, { needs: ["S-M03-45-QD-ADM"] }, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const t = Date.now();
      const 親ID = await createTopByCsv(page, { nameJp: 名(q.親.日), nameEn: 英(q.親.英), frontHide: "0", branchHide: "0" }, `m0345-qd${q.n}-p-${t}.csv`, issue);
      const 子のID: string[] = [];
      if (q.子.length === 1) {
        子のID.push(await createByCsv(page, { nameJp: 名(q.子[0].日), nameEn: 英(q.子[0].英), parentId: 親ID, frontHide: "0", branchHide: "0" }, `m0345-qd${q.n}-c-${t}.csv`, issue));
      } else {
        // 2行を1つのCSVで登録し、直下の一覧から名前でIDを読む
        await uploadCategoryRows(page, q.子.map((c) => ({ nameJp: 名(c.日), nameEn: 英(c.英), parentId: 親ID, frontHide: "0" as const, branchHide: "0" as const })), `m0345-qd${q.n}-c-${t}.csv`, `${seed.シードID} の子カテゴリのCSV登録`, issue);
        const c = new CategoryPage(page);
        await c.openChildrenOf(親ID);
        const rows = await c.rowValues();
        for (const k of q.子) {
          const hit = rows.filter((r) => r.nameJp === 名(k.日));
          if (hit.length !== 1) throw new Error(`${seed.シードID}: 子カテゴリ「${名(k.日)}」が直下の一覧に ${hit.length} 件`);
          子のID.push(hit[0].id);
        }
      }
      // 表示ランクの設定（更新用CSV。ほかの列は登録時と同じ値）
      await uploadCategoryRows(page, [
        { id: 親ID, rank: q.親.rank, nameJp: 名(q.親.日), nameEn: 英(q.親.英), parentId: "0", frontHide: "0", branchHide: "0" },
        ...q.子.map((k, i) => ({ id: 子のID[i], rank: k.rank, nameJp: 名(k.日), nameEn: 英(k.英), parentId: 親ID, frontHide: "0" as const, branchHide: "0" as const })),
      ], `m0345-qd${q.n}-rank-${t}.csv`, `${seed.シードID} の表示ランクの設定`, issue);
      if (q.無い) await 無いことを確かめる(page, 親ID, 名(q.無い), seed.シードID);
      単独の回か(`${seed.シードID}（キャッシュ削除）`);
      await キャッシュを削除する(page, seed.シードID, issue);
      notes.set(q.親.印, 親ID);
      q.子.forEach((k, i) => notes.set(k.印, 子のID[i]));
      issue(`親「${名(q.親.日)}」（ID ${親ID}・表示ランク${q.親.rank}）と子 ${q.子.map((k, i) => `「${名(k.日)}」（ID ${子のID[i]}・表示ランク${k.rank}）`).join("・")} をカテゴリ登録CSVで作り、更新用CSVで表示ランクを設定した。カテゴリ名(日/英)は正本の値に実行の印を付けた。最後にキャッシュ管理で「キャッシュ削除」を押した（判断待ち10番・2026-12-07 依頼者「3-aはおすすめ」。1本だけで流す回）`);
    });
  });
}

// ---- 046〜050: 親は CSV、子は画面の「子カテゴリ作成」、最後にキャッシュ削除 ----
type 形 = { 親: string; 親の英: string; 親非表示: "0" | "1"; 子: string; 子の英: string; 子の前面非表示: boolean; 子の支店非表示: boolean; 支店: boolean };
const 子の表示の群: [string, string, 形][] = [
  ["046", "CBFRONTMAIN", { 親: "表示親M0345-CB046P", 親の英: "M0345 Category-CB046P", 親非表示: "0", 子: "表示子M0345-CB046C", 子の英: "M0345 Category-CB046C", 子の前面非表示: false, 子の支店非表示: false, 支店: false }],
  ["047", "CBFRONTBRANCH", { 親: "表示親M0345-CB047P", 親の英: "M0345 Category-CB047P", 親非表示: "0", 子: "表示子M0345-CB047C", 子の英: "M0345 Category-CB047C", 子の前面非表示: false, 子の支店非表示: false, 支店: true }],
  ["048", "CBFRONTBRHIDE", { 親: "表示親M0345-CB048P", 親の英: "M0345 Category-CB048P", 親非表示: "0", 子: "支店非表示子M0345-CB048C", 子の英: "M0345 Category-CB048C", 子の前面非表示: false, 子の支店非表示: true, 支店: true }],
  ["049", "CBFRONTHIDE", { 親: "表示親M0345-CB049P", 親の英: "M0345 Category-CB049P", 親非表示: "0", 子: "フロント非表示子M0345-CB049C", 子の英: "M0345 Category-CB049C", 子の前面非表示: true, 子の支店非表示: false, 支店: false }],
  ["050", "CBFRONTPARENT", { 親: "非表示親M0345-CB050P", 親の英: "M0345 Category-CB050P", 親非表示: "1", 子: "表示子M0345-CB050C", 子の英: "M0345 Category-CB050C", 子の前面非表示: false, 子の支店非表示: false, 支店: false }],
];
export const 子の表示の名前 = (番号: string): { 親: string; 子: string } => {
  const f = 子の表示の群.find(([n]) => n === 番号)?.[2];
  if (!f) throw new Error(`${番号} の定めが無い`);
  return { 親: 名(f.親), 子: 名(f.子) };
};
for (const [番号, 種類, f] of 子の表示の群) {
  defineSeed(`S-M03-45-${種類}-${番号}`, { needs: ["S-M03-45-ADM"] }, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      if (f.支店) {
        const 店名 = (await 試験店舗の名前を読む(page)).試験支店;
        issue(店舗読み替えの注記(`支店（支店URL m0345cb${番号}）`, 店名, 試験支店ID));
      }
      const 親 = await createTopByCsv(page, { nameJp: 名(f.親), nameEn: 英(f.親の英), frontHide: f.親非表示, branchHide: "0" }, `m0345-${番号}-p-${Date.now()}.csv`, issue);
      const 子 = await new CategoryPage(page).createChild(親, { nameJp: 名(f.子), nameEn: 英(f.子の英), frontHide: f.子の前面非表示, branchHide: f.子の支店非表示 }, issue);
      単独の回か(`${seed.シードID}（キャッシュ削除）`);
      await キャッシュを削除する(page, seed.シードID, issue);
      notes.set(`〔カテゴリID-M0345-${番号}P〕`, 親);
      notes.set(`〔カテゴリID-M0345-${番号}C〕`, 子);
      issue(`親「${名(f.親)}」（ID ${親}・最上位・フロント非表示フラグ${f.親非表示}）をカテゴリ登録CSVで、子「${名(f.子)}」（ID ${子}・フロント非表示フラグ${f.子の前面非表示 ? "あり" : "なし"}・支店非表示フラグ${f.子の支店非表示 ? "あり" : "なし"}）を親の直下の一覧の「子カテゴリ作成」で作り、キャッシュ管理で「キャッシュ削除」を押した（判断待ち10番・2026-12-07 依頼者「3-aはおすすめ」）。カテゴリ名(日/英)は正本の値に実行の印を付けた`);
    });
  });
}
export const 試験支店のページ = (): string => `/ja${試験支店.ページ}`;
