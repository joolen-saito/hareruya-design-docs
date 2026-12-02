/**
 * F01-01 本店ECTOP のシード（2026-11-16 に書いた、見送っていたケースの分: アイテムを探す欄のカテゴリ・カードセットのリンク 045・046、
 * カテゴリ一覧のツリー 047、神話レア・レアの検索パラメータ 048）。正本: cases/F01-01_seed_data.tsv
 *
 * S-F01-01-CATEGORY（カテゴリ・カードセット・商品）の作り方:
 *   - 第一階層「最新セット」は既存のカテゴリ（カテゴリID 1。アプリの決め打ち）なので新しく作らず、その下に実行の印つきの子カテゴリを足す
 *     （シード表は第一階層「最新セット」を登録すると定めるが、画面から決め打ちのカテゴリを作り直せない。読み替え）。
 *   - 第一階層「その他」は、実行の印つきの名前で最上位に作る（同じ名前を印で分ける）。その子に「テストカテゴリA」・「神話レア」・「レア」を作る。
 *     「神話レア」の検索パラメータはレアリティの検索値（神話レア=4・レア=3。F03-04 のカテゴリ「神話レア＆レア」の検索パラメータと同じ値）。
 *     シード表の「MR」「R」はレアリティの略称で、画面の検索の値はレアリティの番号なので、その番号に読み替える。
 *   - カテゴリはカテゴリ登録CSV画面で登録し、カテゴリ一覧の行からカテゴリIDを読む（F03-04 と同じ）。カテゴリ表示のキャッシュは管理画面で削除する。
 *   - 「テストセットA」は通常盤以外のカードセット（特殊セットフラグ）として登録する（F01-02 と同じ）。
 *   - 商品は、グッズ商品CSV登録で「テストカテゴリA」に入れる商品1件と、カードセットに「テストセットA」を入れる商品1件を作る（名前・コードに実行の印）。
 *   控える呼び名（〔カテゴリID-F0101-共有A〕〜〔…共有H〕）は、範囲の両端 A・H だけ控える（最初に作った子カテゴリ・最後に作った子カテゴリ）。
 *   作ったカテゴリ・カードセット・商品は、実行の印つきの名前で残す（ほかの試験の印つきの行と同じ扱い。共有のカテゴリツリーに足すだけで、既存の行は変えない）。
 *
 * S-F01-01-CONTENT は seeds/f01-01-x.ts が作る（本店TOPのレイアウトにブロックを置く）。045・046 の「アイテムを探す欄へリンクを配置する」は、
 * ケースの中で カテゴリリンクのブロックを置く（このファイル）。これもレイアウトを書き換えるので、書き換える前に並びを控え、ケースの終わりに元へ戻す。
 */
import { Browser } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { getSeed } from "../lib/catalog";
import { createByCsv } from "../pages/admin/category";
import { キャッシュを削除する } from "../pages/admin/f03_04_category";
import {
  ブロックが届くのを待つ, ブロックがあるか, ブロックのコードを確かめる, ブロックを作る, ブロックを消す, ページのレイアウト, 共有のレイアウトを書き換える,
  公開側に出るまで待つ, 差し込んだ並び, 通常盤以外のカードセットを登録する,
} from "../pages/admin/f01_02_layout";
import { readExistingGoodsChildCategoryId } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { 静的コンテンツの名前 } from "./f01-01-x";
import { defineSeed } from "./current_seed";

for (const n of ["045", "046", "047", "048"]) {
  defineSeed(`S-F01-01-BROWSER-${n}`, async () => { /* ケースごとの新しいブラウザの画面で、ログアウト・カート0件から始まる */ });
}

/** カテゴリ・カードセットの名前（正本の名前に実行の印） */
export const 名前 = {
  最新子: rc("F0101-最新セットの子"), その他: rc("F0101-その他"), テストカテゴリA: rc("テストカテゴリA"), テストセットA: rc("テストセットA"),
  神話レア: rc("神話レア"), レア: rc("レア"),
} as const;
/** 作ったカテゴリ・カードセットのID（同じ実行の中だけ） */
export const 作ったID: { 最新子?: string; その他?: string; テストカテゴリA?: string; テストセットA?: string; 神話レア?: string; レア?: string } = {};
export const 商品コード = { カテゴリ: rc("F0101-CAT-A"), セット: rc("F0101-SET-A") };
/** 神話レア・レアの検索パラメータの値（レアリティの番号） */
export const レアリティの値 = { 神話レア: "4", レア: "3" } as const;
export const リンクの枠 = "f0101-e2e-catlink";

defineSeed("S-F01-01-CATEGORY", async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const en = (s: string) => `${s} ${RUN_MARK}`;
  const ids = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const stamp = Date.now();
    const out: Record<string, string> = {};
    out.最新子 = await createByCsv(page, { nameJp: 名前.最新子, nameEn: en("F0101 latest child"), parentId: "1" }, `f0101z-latest-${stamp}.csv`, issue);
    out.その他 = await createByCsv(page, { nameJp: 名前.その他, nameEn: en("F0101 others"), parentId: "0" }, `f0101z-others-${stamp}.csv`, issue);
    out.テストカテゴリA = await createByCsv(page, { nameJp: 名前.テストカテゴリA, nameEn: en("Test Category A"), parentId: out.その他 }, `f0101z-cata-${stamp}.csv`, issue);
    out.神話レア = await createByCsv(page, { nameJp: 名前.神話レア, nameEn: en("Mythic Rare"), parentId: out.その他, searchParameters: `rarity=${レアリティの値.神話レア}` }, `f0101z-mr-${stamp}.csv`, issue);
    out.レア = await createByCsv(page, { nameJp: 名前.レア, nameEn: en("Rare"), parentId: out.その他, searchParameters: `rarity=${レアリティの値.レア}` }, `f0101z-r-${stamp}.csv`, issue);
    out.テストセットA = await 通常盤以外のカードセットを登録する(page, { 名称: 名前.テストセットA, 略称: `T${RUN_MARK}`.slice(0, 10) }, seedId, issue);
    // 商品: テストカテゴリAに入れる商品と、テストセットAに入れる商品を1行ずつ（カテゴリは、セットの商品は既存のグッズ配下のカテゴリ）
    const 既存 = await readExistingGoodsChildCategoryId(page);
    out.既存のグッズ配下のカテゴリ = 既存;
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: `f0101z-goods-${stamp}.csv`, categoryId: 既存, // グッズ商品CSVの商品カテゴリは、グッズ（2・4・5）の配下に限る。最上位「その他」の下のテストカテゴリAは「値が異常です」で弾かれる（2026-11-18 047）
      lines: [
        { code: 商品コード.カテゴリ, nameJp: 商品コード.カテゴリ, nameEn: 商品コード.カテゴリ },
        { code: 商品コード.セット, nameJp: 商品コード.セット, nameEn: 商品コード.セット, values: { "商品カテゴリ(ID)": 既存, "カードセット(ID)": out.テストセットA } },
      ],
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`),
    });
    await キャッシュを削除する(page, seedId, issue);
    return out;
  });
  Object.assign(作ったID, ids);
  for (const label of Notes.labelsIn(getSeed(seedId)["状態・属性"] + getSeed(seedId).投入方法)) {
    if (label === "〔カテゴリID-F0101-共有A〕") notes.set(label, ids.最新子);
    else if (label === "〔カテゴリID-F0101-共有H〕") notes.set(label, ids.レア);
    else throw new Error(`${seedId}: 呼び名 ${label} は控えない定め（範囲の両端 A・H だけ）`);
  }
  issue(`カテゴリは「最新セット」（既存のカテゴリID 1）の下に「${名前.最新子}」（ID ${ids.最新子}）、最上位に「${名前.その他}」（ID ${ids.その他}）を作り、その子に「${名前.テストカテゴリA}」（ID ${ids.テストカテゴリA}）・「${名前.神話レア}」（ID ${ids.神話レア}・検索パラメータ rarity=${レアリティの値.神話レア}）・「${名前.レア}」（ID ${ids.レア}・検索パラメータ rarity=${レアリティの値.レア}）を作った。第一階層「最新セット」は既存のカテゴリのため作り直していない`);
  issue(`通常盤以外のカードセット「${名前.テストセットA}」（ID ${ids.テストセットA}）を登録し、商品 ${商品コード.カテゴリ}（グッズ商品CSVはグッズ配下のカテゴリしか受け付けないため、テストカテゴリAではなく既存のグッズ配下のカテゴリ ID ${ids.既存のグッズ配下のカテゴリ}）・${商品コード.セット}（カードセット テストセットA）をグッズ商品CSVで作った。商品の一覧は検索サービスの索引から出るので、ケースは商品の表示そのものは確かめない（正本の期待結果も遷移先の画面だけ）`);
});

/**
 * 本店TOPのレイアウトの「アイテムを探す」の次に、テストカテゴリA・テストセットAへのリンクのブロックを置く（S-F01-01-CONTENT のあとに呼ぶ）。
 * ブロックは終わりに消し、レイアウトは控えた並びへ戻す（lib/shared_restore.ts）。
 */
export async function カテゴリリンクのブロックを置く(browser: Browser, what: string, issue: (m: string) => void): Promise<void> {
  const カテゴリ = 作ったID.テストカテゴリA;
  const セット = 作ったID.テストセットA;
  if (!カテゴリ || !セット) throw new Error(`${what}: S-F01-01-CATEGORY が作られていない（カテゴリ・カードセットのIDが無い）`);
  const ブロック名 = rc("F0101-カテゴリリンク");
  const コード = [
    `<section class="p-hareruya-section" id="${リンクの枠}">`, `  <div class="l-hareruya-container">`,
    `    <h2 class="c-hareruya-heading--lev2 p-hareruya-section__heading">アイテムを探す</h2>`,
    `    <ul class="p-hareruya-feature-card-list">`,
    `      <li class="p-hareruya-feature-card"><a class="c-hareruya-tag" id="f0101-e2e-link-cate" href="/ja/products/search/cate/${カテゴリ}">${名前.テストカテゴリA}</a></li>`,
    `      <li class="p-hareruya-feature-card"><a class="c-hareruya-tag" id="f0101-e2e-link-set" href="/ja/products/search?cardset=${セット}">${名前.テストセットA}</a></li>`,
    `    </ul>`, `  </div>`, `</section>`,
  ].join("\n");
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックを作る(page, { ブロック名, ファイル名: `f0101zlink${RUN_MARK.toLowerCase()}`, コード }));
  const 作った時刻 = Date.now();
  registerRestore(`E2E が作ったブロック「${ブロック名}」（ID ${id}）`, { ブロックID: id },
    async () => { await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックを消す(page, id)); },
    async () => withAdminSession(browser, SETUP_ADMIN, async (page) => !(await ブロックがあるか(page, id))));
  await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックのコードを確かめる(page, id, コード, what));
  await ブロックが届くのを待つ(作った時刻);
  const top = await withAdminSession(browser, SETUP_ADMIN, (page) => ページのレイアウト(page, "TOPページ"));
  await 共有のレイアウトを書き換える(browser, top, (元) => 差し込んだ並び(元, { id, 名前: ブロック名 }, 静的コンテンツの名前.アイテムを探す, "後ろに"), what, issue, registerRestore);
  issue(`本店のトップページのレイアウト「${top.名前}」の「アイテムを探す」（E2E が作った3枠のブロック）のすぐ後ろに、テストカテゴリA（カテゴリID ${カテゴリ}）・テストセットA（カードセットID ${セット}）へのリンクのブロックを置いた`);
  await 公開側に出るまで待つ(browser, `${BASE_URL}/ja/`, async (page) => {
    const n = await page.locator(`#${リンクの枠}`).count();
    return { ok: n === 1, 様子: `リンクのブロックの枠が ${n} 件` };
  }, `${what}: 本店TOPにリンクのブロックが出る`);
}
