/**
 * M06-01 買取一覧(検索入力・検索結果) のシードのうち、シード表の投入方法に「DB」を含むもの（seeds/m06-01.ts の続き）。正本: cases/M06-01_seed_data.tsv
 *
 * 依頼者の方針（2026-11-10「既存データか、画面で作ったデータに読み替えてよい。画面で作れない部分は、E2E が作った実行の印つきのデータに限り DB へ書いてよい」）で、
 * 次のように作る。読み替えと DB への書き込みは、シードの注記（エビデンスの「シード作成時の問題」）に残す。
 * - 買取は、フロントの店頭買取査定申込（会員登録なし）で申込み、申込者の姓に実行の印（rc）を付ける。ステータスは管理画面のステータス変更で変える。
 *   画面が振る査定ID・買取情報内部IDは、正本の決め打ちの値（M0601-MAX-… など）ではなく、画面が振った値に読み替える。
 * - シード表の「査定申込日時=2026-09-20」「棚戻し済み」は、ケースが確かめないものは設定せず、申込で入った値のまま（査定申込日時は申込の日時・棚戻し済みフラグは未完了）にした。
 *   確かめるもの（074 の棚戻し済み）だけ、DB で設定する（db/m06_01.ts。実行の印つきの買取にだけ書く）。
 * - 実在庫情報・買取明細・本人確認・住所3・最終更新者・成立の履歴は画面で作れないので、DB で実行の印つきの買取に足す（db/m06_01.ts）。
 *   商品は、グッズ商品CSV登録で作った実行の印つきのサプライ品（共有のマスタを書き換えない）。
 * - 作らないシード: 共有の他データの削除が要るもの（SEARCH-015・DATE-AMOUNT-020/022/024/025）、
 *   カード・棚番号などの共有のマスタの値が要るもの（RESTOCK-SORT-*・CBPDF*・PRODUCT-CSV-045/047/049・CBPRODCSV-082）、既定表示件数の設定が要るもの（SEARCH-002）。
 * - 2026-11-28 に足したもの: PAGE-MAX-033（12001件。ひな形1件を画面で作り、残りを DB で写して足し、ケースの終わりに消す）、
 *   LIST-HISTORY-039（成立担当者のメンバーを画面で登録・削除する。アプリが削除を拒めば注記に残し、ケースの期待結果で落ちる）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 棚戻し済みにする, 最終更新者を設定する, ステータス変更履歴を足す, 申込者名と買取金額を設定する, 住所3を設定する, 本人確認を設定する, 買取明細を足す, 実在庫を足す } from "../db/m06_01";
import { rc, RUN_MARK } from "../lib/run_marker";
import { 買取を写して足す, 写した買取を消す } from "../db/m06_01_bulk";
import { 商品の規格, 状態違いの規格を足す, 規格の買取明細を足す, 商品の略称タグとカードを設定する, カード詳細のレアリティ } from "../db/m06_01_047";
import { 未登録の個別入力商品を足す } from "../db/m06_03";
import { 受注IDを調べる } from "../db/m06_01";
import { ensureCardset } from "../pages/admin/product_masters";
import { F0504カードを登録する } from "../pages/admin/f05_04_products";
import { MemberListPage } from "../pages/admin/m11_01_member_list";
import { findMemberId } from "../pages/admin/member";
import { ensureMemberByStoreIdsFix as ensureMemberByStoreIds } from "../pages/admin/m04_24_reuse_k";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { サプライ品を登録する } from "../pages/admin/m07_supply";
import { 申込を行う, 査定IDを読む, 申込者の } from "./m06-common";
import { ステータスを変える, 一件ずつ申込む, 支店URL, 試験者 } from "./m06-01";

type 店 = "A" | "B";
const NEEDS = ["S-M06-01-SHOPS", "S-M06-01-ADM-ALL"];
const ALPHA = "ABCDEFGHIJK";
const 呼び名 = (no: string, 枝 = "") => `〔査定ID-M0601-${no}${枝}〕`;

const 申込のまま = "査定申込日時・棚戻し済みフラグは、ケースが確かめないのでDBで設定せず、申込で入った値のまま（棚戻し未完了）にした";

// ---------------------------------------------------------------- 商品（実在庫・買取明細に使う、実行の印つきのサプライ品）

type 品 = { コード: string; 名前: string };

async function 商品を作る(browser: Browser, 商品: 品[], issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await サプライ品を登録する(page, 商品.map((p) => ({ コード: p.コード, 名前: p.名前, 基準価格: "1000", 買取価格: "500" })), issue);
  });
}

/** 名前を問わない実在庫に使う商品。1回の実行で1度だけ作る */
let 共通の商品: Promise<string> | undefined;
function 共通の在庫商品(browser: Browser, issue: (m: string) => void): Promise<string> {
  if (!共通の商品) {
    共通の商品 = (async () => {
      const コード = rc("M0601-STK");
      await 商品を作る(browser, [{ コード, 名前: コード }], issue);
      return コード;
    })();
  }
  return 共通の商品;
}

// ---------------------------------------------------------------- 1件ずつ作る買取

type 注文 = {
  呼び名: string;
  店?: 店;
  /** 申込者の姓（正本の値。実行の印を付ける） */
  姓: string;
  /** ステータス変更画面で順に変える先 */
  状態?: string[];
  /** 画面のあとにDBで足すもの。査定IDを渡す */
  あと?: (査定ID: string, issue: (m: string) => void, browser: Browser) => Promise<void> | void;
};

/** 買取を1件ずつ作るシード（シード表1行＝1つ） */
function defineOrdersSeed(seedId: string, needs: string[], 注文: 注文[], 読み替え: string[] = [申込のまま]): void {
  defineSeed(seedId, { needs }, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    for (const o of 注文) {
      const t = 試験者(rc(o.姓));
      const id = await 一件ずつ申込む(browser, o.店 ?? "A", t.姓, t.名, t.セイ, t.メイ);
      for (const s of o.状態 ?? []) await ステータスを変える(browser, [id], s);
      if (o.状態?.length) issue(`ステータスはステータス変更画面で「${o.状態.join("」→「")}」と変えた（査定ID ${id}）`);
      await o.あと?.(id, issue, browser);
      notes.set(o.呼び名, id);
    }
    for (const m of 読み替え) issue(m);
  });
}

/** 同じ姓で複数件を申込む（登録の古い順に並ぶ）。letters[i] は i 番目の呼び名の枝。新しい順なら、最後に申込んだものが A */
function defineSameNameSeed(seedId: string, needs: string[], v: {
  no: string; 姓: string; 件数: number; 店?: 店; 新しい順?: boolean; 状態?: string[];
  あと?: (ids: string[], issue: (m: string) => void, browser: Browser) => Promise<void> | void; 読み替え?: string[];
}): void {
  defineSeed(seedId, { needs }, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const 姓 = rc(v.姓);
    await 申込を行う(browser, 支店URL(v.店 ?? "A"), Array.from({ length: v.件数 }, () => 申込者の(姓, "太郎", "カイトリシケン", "タロウ")));
    const 古い順 = await 査定IDを読む(browser, 姓, v.件数);
    const ids = v.新しい順 ? [...古い順].reverse() : 古い順;
    for (const s of v.状態 ?? []) await ステータスを変える(browser, 古い順, s);
    if (v.状態?.length) issue(`ステータスはステータス変更画面で「${v.状態.join("」→「")}」と変えた`);
    await v.あと?.(ids, issue, browser);
    ids.forEach((id, i) => notes.set(呼び名(v.no, ALPHA[i]), id));
    for (const m of v.読み替え ?? [申込のまま]) issue(m);
    if (v.件数 > 1) issue(`同じ姓（実行の印つき）で${v.件数}件を続けて申込んだ。${v.新しい順 ? "最後に申込んだものを A（最も新しい）" : "最初に申込んだものを A（買取情報内部IDが最も小さい）"}とした`);
  });
}

// ---- 検索入力（店舗の初期値）・ステータス・店舗の絞り込み

defineOrdersSeed("S-M06-01-SEARCH-003", NEEDS, [{ 呼び名: 呼び名("003"), 姓: "買取試験003" }]);
defineOrdersSeed("S-M06-01-SEARCH-004", NEEDS, [
  { 呼び名: 呼び名("004", "A"), 姓: "買取試験004A", 店: "A" },
  { 呼び名: 呼び名("004", "B"), 姓: "買取試験004B", 店: "B" },
]);
defineOrdersSeed("S-M06-01-SEARCH-005", NEEDS, [{ 呼び名: 呼び名("005"), 姓: "買取試験005", 店: "B" }]);
defineOrdersSeed("S-M06-01-SEARCH-016", NEEDS, [
  { 呼び名: 呼び名("016", "A"), 姓: "買取試験016A", 状態: ["買取キャンセル"] },
  { 呼び名: 呼び名("016", "B"), 姓: "買取試験016B" },
]);
defineOrdersSeed("S-M06-01-SEARCH-017", NEEDS, [{ 呼び名: 呼び名("017"), 姓: "買取試験017", 状態: ["買取キャンセル"] }]);
defineOrdersSeed("S-M06-01-SEARCH-019", NEEDS, [{ 呼び名: 呼び名("019"), 姓: "買取試験019", 店: "B" }]);
defineOrdersSeed("S-M06-01-SEARCH-026", NEEDS, [{ 呼び名: 呼び名("026"), 姓: "買取試験026" }], [
  申込のまま,
  "査定ID M0601-NOT-FOUND は画面が振る形の査定IDではないので、削除はしない（もともと存在しない）。登録していないことは、検索して見つからないことで確かめる",
]);
defineOrdersSeed("S-M06-01-SEARCH-028", NEEDS, [{ 呼び名: 呼び名("028"), 姓: "買取試験028" }]);
defineOrdersSeed("S-M06-01-SEARCH-041", NEEDS, [{ 呼び名: 呼び名("041"), 姓: "買取試験041" }]);
defineOrdersSeed("S-M06-01-SEARCH-055", NEEDS, [{ 呼び名: 呼び名("055"), 姓: "買取試験055" }]);
defineOrdersSeed("S-M06-01-LIST-HISTORY-040", NEEDS, [{ 呼び名: 呼び名("040"), 姓: "買取試験040" }]);

// ---- ページング（11件）。ケース006・030〜034は「A が最も新しい」、029は「A が買取情報内部IDの昇順で先頭」

defineSameNameSeed("S-M06-01-PAGE-11-006", NEEDS, { no: "006", 姓: "境界ページ-006", 件数: 11, 新しい順: true });
defineSameNameSeed("S-M06-01-PAGE-11-030", NEEDS, { no: "030", 姓: "境界ページ-030", 件数: 11, 新しい順: true });
defineSameNameSeed("S-M06-01-PAGE-11-031", NEEDS, { no: "031", 姓: "境界ページ-031", 件数: 11, 新しい順: true });
defineSameNameSeed("S-M06-01-PAGE-11-032", NEEDS, { no: "032", 姓: "境界ページ-032", 件数: 11, 新しい順: true });
defineSameNameSeed("S-M06-01-PAGE-11-034", NEEDS, { no: "034", 姓: "境界ページ-034", 件数: 11, 新しい順: true });
defineSameNameSeed("S-M06-01-PAGE-11-029", NEEDS, { no: "029", 姓: "境界ページ", 件数: 11 });

// ---- 一覧の表示内容（最終更新者・申込者・買取金額・査定担当者）

defineOrdersSeed("S-M06-01-LIST-HISTORY-035", [...NEEDS, "S-M06-01-ADM-A"], [{
  呼び名: 呼び名("035"), 姓: "買取試験035",
  あと: (id, issue) => { 最終更新者を設定する(id, "M06-01試験管理者A"); issue("DBで最終更新者を、既存のメンバー「M06-01試験管理者A」（正本の最終更新者Aに読み替え）に設定した"); },
}]);
defineOrdersSeed("S-M06-01-LIST-HISTORY-036", NEEDS, [{
  呼び名: 呼び名("036"), 姓: "買取試験036",
  あと: (id, issue) => {
    申込者名と買取金額を設定する(id, "山田", "太郎", 123456);
    issue("DBで申込者を「山田 太郎」・買取金額を 123456 円に設定した（金額の列は整数なので、正本の 123456.75 円は小数部を入れられない。ケースは小数部が表示されないことを見る）");
  },
}]);
defineOrdersSeed("S-M06-01-LIST-HISTORY-037", [...NEEDS, "S-M06-01-ADM-A"], [{
  呼び名: 呼び名("037"), 姓: "買取試験037", 状態: ["買取成立"],
  あと: (id, issue) => {
    ステータス変更履歴を足す(id, 1, "M06-01試験管理者A", 2);
    issue("買取成立への変更は、ステータス変更画面で全店管理者（成立担当者B-037に読み替え）が行い、DBで既存のメンバー「M06-01試験管理者A」（成立担当者Aに読み替え）による2日前の買取成立の変更履歴を足した。最も新しい担当者は全店管理者");
  },
}], []);
defineOrdersSeed("S-M06-01-LIST-HISTORY-038", NEEDS, [{
  呼び名: 呼び名("038"), 姓: "買取試験038",
  あと: (id, issue) => { 最終更新者を設定する(id, "M06-01試験全店管理者"); issue("DBで最終更新者を、既存のメンバー「M06-01試験全店管理者」（最終更新者C-038に読み替え）に設定した。買取成立の履歴は作っていない"); },
}]);

// ---- 古物台帳入力用CSV

const 古物の準備 = (住所3?: string) => (id: string, issue: (m: string) => void): void => {
  本人確認を設定する(id);
  if (住所3) 住所3を設定する(id, 住所3);
  issue(`DBで本人確認の種類（既存のマスタの先頭）${住所3 ? `と住所3「${住所3}」` : ""}を設定した`);
};
defineOrdersSeed("S-M06-01-OLDGOODS-042", NEEDS, [
  { 呼び名: 呼び名("042", "A"), 姓: "買取試験042A", あと: 古物の準備("丸の内1-1") },
  { 呼び名: 呼び名("042", "B"), 姓: "買取試験042B", あと: 古物の準備("梅田2-2") },
  { 呼び名: 呼び名("042", "C"), 姓: "買取試験042C", あと: 古物の準備() },
]);
defineOrdersSeed("S-M06-01-OLDGOODS-043", NEEDS, [{ 呼び名: 呼び名("043"), 姓: "買取試験043", あと: 古物の準備("丸の内1-1") }]);
defineOrdersSeed("S-M06-01-OLDGOODS-044", NEEDS, [
  { 呼び名: 呼び名("044", "A"), 姓: "買取試験044A", あと: 古物の準備() },
  { 呼び名: 呼び名("044", "B"), 姓: "買取試験044B", あと: 古物の準備() },
]);

// ---- 戻しリスト（実在庫情報）

const 入庫待ち = ["入庫待ち"];

/** 共通の商品の実在庫（数量1・小計500）を足す */
const 在庫を足す = (数量 = 1) => async (id: string, issue: (m: string) => void, browser: Browser): Promise<void> => {
  const コード = await 共通の在庫商品(browser, issue);
  実在庫を足す(id, コード, 数量, 500 * 数量);
  issue(`DBで実在庫情報（実行の印つきのサプライ品 ${コード}・数量${数量}）を足した`);
};

defineOrdersSeed("S-M06-01-RESTOCK-050", [...NEEDS, "S-M06-01-ADM-A"], [{ 呼び名: 呼び名("050"), 姓: "買取試験050", 状態: 入庫待ち, あと: 在庫を足す() }]);
defineOrdersSeed("S-M06-01-RESTOCK-051", [...NEEDS, "S-M06-01-ADM-A"], [{ 呼び名: 呼び名("051"), 姓: "買取試験051", 状態: 入庫待ち, あと: 在庫を足す() }]);
defineOrdersSeed("S-M06-01-RESTOCK-DONE-072", [...NEEDS, "S-M06-01-ADM-A"], [{ 呼び名: 呼び名("072"), 姓: "買取試験072", 状態: ["入庫済み"], あと: 在庫を足す() }]);
defineOrdersSeed("S-M06-01-RESTOCK-KEEP-073", [...NEEDS, "S-M06-01-ADM-A"], [{ 呼び名: 呼び名("073"), 姓: "買取試験073", 状態: 入庫待ち, あと: 在庫を足す() }]);
defineOrdersSeed("S-M06-01-RESTOCK-065", [...NEEDS, "S-M06-01-ADM-A"], [{ 呼び名: 呼び名("065"), 姓: "買取試験065", 状態: 入庫待ち, あと: 在庫を足す() }]);
defineOrdersSeed("S-M06-01-DPAGAIN-079", [...NEEDS, "S-M06-01-ADM-A"], [{ 呼び名: 呼び名("079"), 姓: "買取試験079", 状態: 入庫待ち, あと: 在庫を足す() }]);
defineOrdersSeed("S-M06-01-RESTOCK-ERROR-056", NEEDS, [{ 呼び名: 呼び名("056"), 姓: "買取試験056", 状態: 入庫待ち }], [
  申込のまま,
  "内部ID 999999 の買取情報は、削除せず、もともと存在しないことを前提にした（ケースはチェックボックスの値を 999999 に差し替えて確かめる）",
]);
defineOrdersSeed("S-M06-01-RESTOCK-ERROR-063", NEEDS, [{ 呼び名: 呼び名("063"), 姓: "買取試験063", 状態: 入庫待ち }], [
  申込のまま,
  "内部ID 999999 の買取情報は、削除せず、もともと存在しないことを前提にした（ケースはチェックボックスの値を 999999 に差し替えて確かめる）",
]);

/** 名前つきの商品を作り、実在庫を足す */
const 名前つきの在庫 = (商品: 品, 数量: number) => async (id: string, issue: (m: string) => void, browser: Browser): Promise<void> => {
  await 商品を作る(browser, [商品], issue);
  実在庫を足す(id, 商品.コード, 数量, 500 * 数量);
  issue(`DBで実在庫情報（実行の印つきのサプライ品「${商品.名前}」・数量${数量}）を足した`);
};

// 052: 買取明細（明細商品-052・数量9）と実在庫情報（実在庫商品-052・数量2）
defineSeed("S-M06-01-RESTOCK-052", { needs: [...NEEDS, "S-M06-01-ADM-A"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const t = 試験者(rc("買取試験052"));
  const id = await 一件ずつ申込む(browser, "A", t.姓, t.名, t.セイ, t.メイ);
  await ステータスを変える(browser, [id], "入庫待ち");
  const 明細 = { コード: rc("M0601-052-D"), 名前: rc("明細商品-052") };
  const 実在庫 = { コード: rc("M0601-052-S"), 名前: rc("実在庫商品-052") };
  await 商品を作る(browser, [明細, 実在庫], issue);
  買取明細を足す(id, 明細.コード, 9, 500);
  実在庫を足す(id, 実在庫.コード, 2, 1000);
  issue(`ステータスはステータス変更画面で「入庫待ち」にした。DBで買取明細（「${明細.名前}」・数量9）と実在庫情報（「${実在庫.名前}」・数量2）を足した（商品は実行の印つきのサプライ品）。${申込のまま}`);
  notes.set(呼び名("052"), id);
});

// ---- 複数件の選択

defineSameNameSeed("S-M06-01-DPFLAG-074", NEEDS, {
  no: "074", 姓: "買取試験M0601-074", 件数: 2, 状態: 入庫待ち,
  あと: (ids, issue) => { 棚戻し済みにする(ids[1]); issue("DBで B を棚戻し済みに設定した"); },
  読み替え: [],
});

defineSeed("S-M06-01-DPCSV-075", { needs: NEEDS }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 姓 = rc("買取試験M0601-075");
  await 申込を行う(browser, 支店URL("A"), [申込者の(姓, "太郎", "カイトリシケン", "タロウ"), 申込者の(姓, "太郎", "カイトリシケン", "タロウ")]);
  const [a, b] = await 査定IDを読む(browser, 姓, 2);
  const 商品A = { コード: rc("M0601-075-A"), 名前: rc("商品M0601-075A") };
  const 商品B = { コード: rc("M0601-075-B"), 名前: rc("商品M0601-075B") };
  await 商品を作る(browser, [商品A, 商品B], issue);
  買取明細を足す(a, 商品A.コード, 1, 500);
  買取明細を足す(b, 商品B.コード, 1, 500);
  issue(`DBで通常明細を足した（A=「${商品A.名前}」・B=「${商品B.名前}」・各1件。実行の印つきのサプライ品）`);
  notes.set(呼び名("075", "A"), a);
  notes.set(呼び名("075", "B"), b);
});

defineSameNameSeed("S-M06-01-DPRESTOCK-076", [...NEEDS, "S-M06-01-ADM-A"], {
  no: "076", 姓: "買取試験M0601-076", 件数: 2, 状態: 入庫待ち,
  あと: async (ids, issue, browser) => { for (const id of ids) await 在庫を足す()(id, issue, browser); },
  読み替え: [申込のまま],
});

defineSeed("S-M06-01-DPRESTOCK-077", { needs: [...NEEDS, "S-M06-01-ADM-A"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 姓 = rc("買取試験M0601-077");
  await 申込を行う(browser, 支店URL("A"), [申込者の(姓, "太郎", "カイトリシケン", "タロウ"), 申込者の(姓, "太郎", "カイトリシケン", "タロウ")]);
  const [a, b] = await 査定IDを読む(browser, 姓, 2);
  await ステータスを変える(browser, [a, b], "入庫待ち");
  const 商品A = { コード: rc("M0601-077-A"), 名前: rc("在庫商品M0601-077A") };
  const 商品B = { コード: rc("M0601-077-B"), 名前: rc("在庫商品M0601-077B") };
  await 商品を作る(browser, [商品A, 商品B], issue);
  実在庫を足す(a, 商品A.コード, 1, 500);
  実在庫を足す(b, 商品B.コード, 1, 500);
  issue(`ステータスはステータス変更画面で「入庫待ち」にした。DBで実在庫情報（A=「${商品A.名前}」・B=「${商品B.名前}」。実行の印つきのサプライ品）を足した。${申込のまま}`);
  notes.set(呼び名("077", "A"), a);
  notes.set(呼び名("077", "B"), b);
});

defineSeed("S-M06-01-DPMIX-078", { needs: [...NEEDS, "S-M06-01-ADM-A"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 姓 = rc("買取試験M0601-078");
  await 申込を行う(browser, 支店URL("A"), [申込者の(姓, "太郎", "カイトリシケン", "タロウ"), 申込者の(姓, "太郎", "カイトリシケン", "タロウ")]);
  const [a, b] = await 査定IDを読む(browser, 姓, 2);
  await ステータスを変える(browser, [a], "入庫待ち");
  await 在庫を足す()(a, issue, browser);
  issue(`A はステータス変更画面で「入庫待ち」にした。B は査定前のまま。${申込のまま}`);
  notes.set(呼び名("078", "A"), a);
  notes.set(呼び名("078", "B"), b);
});

// ---- 買取商品一覧CSV（047・049。2026-11-28 に足した）
// 商品は実行の印つきのサプライ品（グッズ商品CSV登録。状態NMの規格が1件できる）。同じ商品の状態違い・状態なしの規格、規格を指定した買取明細、
// 個別入力商品、商品の略称タグ（既存の先頭）とカード詳細（画面で作った印つきのカード）は、実行の印つきの商品・買取にだけ DB で書く（db/m06_01_047.ts）。
export const 品047 = { X: { コード: rc("M0601-047-X"), 名前: rc("通常10-047") }, Y: { コード: rc("M0601-047-Y"), 名前: rc("通常20-047") }, 個別: [rc("個別5有-047"), rc("個別10有-047")] };
defineSeed("S-M06-01-PRODUCT-CSV-047", { needs: NEEDS }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const t = 試験者(rc("買取試験047"));
  const id = await 一件ずつ申込む(browser, "A", t.姓, t.名, t.セイ, t.メイ);
  await 商品を作る(browser, [品047.X], issue);
  await 商品を作る(browser, [品047.Y], issue);
  const xNM = 商品の規格(品047.X.コード)[0].規格ID;
  const xSP = 状態違いの規格を足す(品047.X.コード, { 状態のコード: "SP" });
  const x無 = 状態違いの規格を足す(品047.X.コード, { 状態なし: true });
  const yNM = 商品の規格(品047.Y.コード)[0].規格ID;
  for (const k of [xNM, xSP, x無, yNM]) 規格の買取明細を足す(id, k, 1, 500);
  未登録の個別入力商品を足す(受注IDを調べる(id), 品047.個別[0], 5, 500, 1500);
  未登録の個別入力商品を足す(受注IDを調べる(id), 品047.個別[1], 10, 500, 1500);
  棚戻し済みにする(id);
  issue("並び順判定用の商品: 商品X（商品名「通常10-047」・先に作り商品IDが小さい）に状態NM（画面）・SP・状態なし（DBで規格を写して足した）の3規格、"
    + "商品Y（「通常20-047」・商品IDが大きい）に状態NMの1規格。正本の「通常10有状態A・通常10有状態B・通常10無-047・通常20有-047」は、順に X/NM・X/SP・X/状態なし・Y/NM と読んだ"
    + "（CSVの商品名は商品の名前なので、X の3行は同じ商品名）。個別入力商品「個別5有-047」（数量5）・「個別10有-047」（数量10）を、この順にDBで足した。"
    + "買取明細（各数量1・買取金額500円）はDBで規格を指定して足した。棚戻し済みはDBで設定した。商品名・申込者名は実行の印つき");
  notes.set(呼び名("047"), id);
});

export const 品049 = { コード: rc("M0601-049-Z"), 名前: rc("通常商品-049"), 個別: rc("状態なし個別商品-049"), 数量: 2, 買取価格: 700 };
export const 控え049 = { 略称タグ: "", レアリティ: "" };
defineSeed("S-M06-01-PRODUCT-CSV-049", { needs: NEEDS }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const t = 試験者(rc("買取試験049"));
  const id = await 一件ずつ申込む(browser, "A", t.姓, t.名, t.セイ, t.メイ);
  await 商品を作る(browser, [品049], issue);
  const 詳細ID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const set = await ensureCardset(page, rc("M0601試験カードセット"), `M0601 Test Set ${RUN_MARK}`, `M61${RUN_MARK}`.slice(0, 16), issue);
    const reg = await F0504カードを登録する(page, { カード名英: rc("M0601 CARD 049"), 詳細: [{ カードセットID: set, カード番号: String(Date.now()).slice(-9) }] }, `${seed.シードID}: カード`, issue);
    return reg.カード詳細IDs[0];
  });
  控え049.略称タグ = 商品の略称タグとカードを設定する(品049.コード, 詳細ID);
  控え049.レアリティ = カード詳細のレアリティ(詳細ID);
  規格の買取明細を足す(id, 商品の規格(品049.コード)[0].規格ID, 品049.数量, 品049.買取価格);
  未登録の個別入力商品を足す(受注IDを調べる(id), 品049.個別, 1, 300, 900);
  棚戻し済みにする(id);
  issue(`通常商品（実行の印つきのサプライ品・状態NM・基準価格1000円）に、略称タグ（既存の先頭「${控え049.略称タグ}」）と、画面で作った印つきのカードの詳細（レアリティ ${控え049.レアリティ}）を DBで設定した。`
    + `買取明細（数量${品049.数量}・買取金額${品049.買取価格}円。シード表に値が無いので決めた）と、個別入力商品「状態なし個別商品-049」（数量1・買取価格300円・商品規格なし）をDBで足した。棚戻し済みはDBで設定した`);
  notes.set(呼び名("049"), id);
});

// ---- 最大表示件数（033。2026-11-28 に足した）
// 12001件のうち1件（ひな形）をフロントの店頭買取査定申込で作り、残り12000件を DB でひな形から写して足す（db/m06_01_bulk.ts）。
// 写した買取は、ケースの終わりに目印（フリーコメントの実行の印つきの値）で消す（大量の買取を消す()）。ひな形は残す（ほかのケースと同じ）。
const 大量の目印 = rc("M0601-MAX-COPY");
let 大量の件数 = 0;
export const 大量の申込者名 = rc("最大件数");
/** ケースの終わりに、写した買取を消す。消した件数・消せなかった理由を返す */
export function 大量の買取を消す(): string {
  if (大量の件数 === 0) return "写した買取は無い";
  try {
    const n = 写した買取を消す("S-M06-01-PAGE-MAX-033", 大量の目印, 大量の件数);
    大量の件数 = 0;
    return `写した買取 ${n} 件を、目印（実行の印つきのフリーコメント）で消した`;
  } catch (e) {
    return `写した買取を消せなかった（${String(e).slice(0, 300)}）`;
  }
}
defineSeed("S-M06-01-PAGE-MAX-033", { needs: NEEDS }, async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const t = 試験者(大量の申込者名);
  const id = await 一件ずつ申込む(browser, "A", t.姓, t.名, t.セイ, t.メイ);
  棚戻し済みにする(id);
  大量の件数 = 買取を写して足す(seed.シードID, id, 12000, "M0601-MAX-", 大量の目印);
  issue(`ひな形の買取1件（査定ID ${id}・姓「最大件数」に実行の印）をフロントの店頭買取査定申込で作り、DBで棚戻し済みにした。残り ${大量の件数} 件は、DBでひな形を写して足した`
    + "（査定ID M0601-MAX-00002〜M0601-MAX-12001。正本の M0601-MAX-00001 はひな形の画面が振った査定IDに読み替えた。店舗・ステータス（査定前）はひな形のまま）。"
    + "買取情報内部IDは正本の決め打ちの値ではなく、DBが振った値。写した買取はケースの終わりに消す。");
});

// ---- 削除済みの成立担当者（039。2026-11-28 に足した）
// 成立担当者のメンバーを画面で登録し、そのメンバーでステータス変更画面から買取成立にしたあと、メンバー管理一覧の削除で消す。
// アプリがメンバーを消せない（買取の変更履歴に紐づくため。spec/m06/m06-01-db.spec.ts の以前の記録）ときは、シードの注記に残し、
// ケースは期待結果で「担当者が削除済みであること」も確かめる（削除済みでないメンバーの名前が出ても合格にしない）。
export const 削除済み担当者名 = rc("削除済成立担当者-039");
/** メンバー管理一覧の「削除」の結果（ケースが前提の「削除済み」を確かめる） */
export const 削除の結果 = new Map<string, { 削除済み: boolean; 画面の表示: string }>();
defineSeed("S-M06-01-LIST-HISTORY-039", { needs: NEEDS }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const t = 試験者(rc("買取試験039"));
  const id = await 一件ずつ申込む(browser, "A", t.姓, t.名, t.セイ, t.メイ);
  const a = notes.get("〔店舗ID-M0601-共有A〕");
  const account = { loginId: `m0601del039${RUN_MARK.toLowerCase()}`, password: "Passw0rd!M0601Del039" };
  const メンバーID = await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMemberByStoreIds(page, {
    名前: 削除済み担当者名, ログインID: account.loginId, メールアドレス: `${account.loginId}@example.test`, パスワード: account.password,
    権限: "システム管理者", 所属店舗ID: a, デフォルト検索表示店舗ID: a, 編集可能店舗ID: [a],
  }));
  await ステータスを変える(browser, [id], "買取成立", account);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const L = new MemberListPage(page);
    await L.開く();
    await L.確認を開く(メンバーID, "削除");
    await L.実行する(メンバーID, "削除");
    const 帯 = await L.帯();
    const 残る = (await findMemberId(page, 削除済み担当者名)) !== null;
    削除の結果.set("039", { 削除済み: !残る, 画面の表示: [...帯.誤り, ...帯.警告].join(" / ") });
    if (残る) {
      issue(`メンバー管理一覧の「削除」で、成立担当者のメンバー（${削除済み担当者名}）を消せなかった（画面の表示: ${[...帯.誤り, ...帯.警告].join(" / ") || "なし"}）。`
        + "正本の前提「担当者は削除済み」をアプリが作らせない。ケースは期待結果で「削除済みであること」も確かめる（満たさなければ不合格）");
    }
  });
  棚戻し済みにする(id);
  issue(`成立担当者のメンバー（名前に実行の印）を画面で登録し、そのメンバーでステータス変更画面から「買取成立」にしたあと、メンバー管理一覧の「削除」を押した。棚戻し済みはDBで設定した。ステータスは画面の変更のまま（買取成立）。`);
  notes.set(呼び名("039"), id);
});
