/**
 * グッズ商品CSVの商品カテゴリ(ID)を、アプリが受け付けるカテゴリで送り、登録後にDBで本物の「サプライ・グッズ」のカテゴリへ付け替える。
 *
 * なぜ要るか:
 *  アプリはグッズ商品CSVの商品カテゴリ(ID)を、決め打ちのカテゴリID 2・4・5 とその配下しか受け付けない。
 *  手元の環境（docker）では ID 2 が「サプライ・グッズ」だが、開発環境（共有の環境）では ID 2・4・5 はカードのカテゴリで、
 *  本物の「サプライ・グッズ」は別のIDにある。そのため、シードが画面で読んだ「サプライ・グッズ」（またはその配下）のIDを
 *  CSVに入れると、開発環境では取込が拒まれる。
 *
 * どうするか（依頼者の承認 2026-11-10「印つきデータは何でも」の範囲。lib/db_write.ts の writeTestData を使う）:
 *  - 環境変数 E2E_DB_WRITE=1 の環境で、最上位の「サプライ・グッズ」のIDが 2 でないときだけ動く（手元の環境では何もしない）。
 *  - CSVの行の商品カテゴリ(ID)が「サプライ・グッズ」の木のカテゴリ（アプリが受け付けないもの）、または決め打ちの 2
 *    （アプリの決め打ちの「サプライ・グッズ」の意味）なら、CSVには 2 を入れて送り、その行の商品コードと本来のカテゴリを控える。
 *  - 取込のあと、控えた商品コードのうち実行の印を含むものだけ、商品カテゴリの紐づけを本来のカテゴリ（とその親）へ付け替える。
 *    印の無い商品コードは書き換えず、シードの注記に残す。
 *  - 読み替えたことは、シードの注記（reportCurrentSeedIssue）に残す。
 *
 * 物理名（テーブル・カラム）は SQL の中にだけ書く。
 */
import { query } from "../../lib/db";
import { writeTestData } from "../../lib/db_write";
import { RUN_MARK } from "../../lib/run_marker";
import { reportCurrentSeedIssue } from "../../lib/seeds";

/** アプリがグッズ商品CSVで受け付けるカテゴリの根（アプリの決め打ちのID。サプライ・グッズ・予約グッズ・情報商材） */
const APP_GOODS_ROOT_IDS = ["2", "4", "5"];
/** CSVに入れる、アプリが受け付けるカテゴリ（アプリの決め打ちの「サプライ・グッズ」のID） */
const PLACEHOLDER_ID = "2";

type Plan = { realRoot: string; realTree: Set<string>; accepted: Set<string> };
let cached: Plan | null | undefined;

/** DBの書き込みが許された環境か（tools/dev_env.sh が E2E_DB_WRITE=1 を立てる） */
export function goodsCategoryRelinkAvailable(): boolean {
  return process.env.E2E_DB_WRITE === "1";
}

function descendantsAndSelf(ids: string[]): Set<string> {
  if (ids.length === 0) return new Set();
  const rows = query(
    `with recursive t(id) as (
       select id from dtb_category where id = any(string_to_array($1, ',')::int[])
       union
       select c.id from dtb_category c join t on c.parent_category_id = t.id
     ) select id::text as id from t`, [ids.join(",")]);
  return new Set(rows.map((r) => String(r.id)));
}

function ancestorsAndSelf(id: string): string[] {
  const rows = query(
    `with recursive t(id, parent) as (
       select id, parent_category_id from dtb_category where id = $1::int
       union
       select c.id, c.parent_category_id from dtb_category c join t on c.id = t.parent
     ) select id::text as id from t`, [id]);
  return rows.map((r) => String(r.id));
}

/** 付け替えが要る環境なら、その材料（本物のサプライ・グッズのIDと木・アプリが受け付けるIDの集合）。要らなければ null */
function plan(): Plan | null {
  if (!goodsCategoryRelinkAvailable()) return null;
  if (cached !== undefined) return cached;
  const roots = query(
    "select id::text as id from dtb_category where parent_category_id is null and category_name = $1", ["サプライ・グッズ"]);
  if (roots.length !== 1) throw new Error(`最上位の「サプライ・グッズ」のカテゴリがDBに1件でない（${roots.length}件）。グッズ商品CSVのカテゴリを決められない`);
  const realRoot = String(roots[0].id);
  if (realRoot === PLACEHOLDER_ID) {
    cached = null;
    return null;
  }
  cached = { realRoot, realTree: descendantsAndSelf([realRoot]), accepted: descendantsAndSelf(APP_GOODS_ROOT_IDS) };
  return cached;
}

type Pending = { code: string; wanted: string };
const pendingByCsv = new WeakMap<Buffer, Pending[]>();

/**
 * グッズ商品CSVの1行の商品カテゴリ(ID)を、アプリが受け付けるIDに読み替える（読み替えが要らなければそのまま返す）。
 * 読み替えたら、付け替えの控え（商品コードと本来のカテゴリ）を pending に足す。
 */
export function goodsCsvCategoryForApp(categoryId: string, productCode: string, pending: Pending[]): string {
  const p = plan();
  if (!p) return categoryId;
  if (categoryId === PLACEHOLDER_ID) {
    pending.push({ code: productCode, wanted: p.realRoot });
    return PLACEHOLDER_ID;
  }
  if (p.realTree.has(categoryId) && !p.accepted.has(categoryId)) {
    pending.push({ code: productCode, wanted: categoryId });
    return PLACEHOLDER_ID;
  }
  return categoryId;
}

/** 組み立てたCSVに、取込後の付け替えの控えを結びつける（buildGoodsCsv が使う） */
export function rememberGoodsCategoryRelink(csv: Buffer, pending: Pending[]): void {
  if (pending.length) pendingByCsv.set(csv, pending);
}

/** このCSVの取込のあとに付け替えが要るか */
export function needsGoodsCategoryRelink(csv: Buffer): boolean {
  return (pendingByCsv.get(csv)?.length ?? 0) > 0;
}

const NOTE = "グッズ商品CSVはアプリが受け付けるカテゴリ（アプリの決め打ちのカテゴリID 2）で登録し、DBでサプライ・グッズのカテゴリへ付け替えた"
  + "（開発環境ではアプリの決め打ちのカテゴリIDがサプライ・グッズでないため）";

/**
 * CSVの取込が終わった（結果の画面へ移った）あとに呼ぶ。読み替えた行の商品の、商品カテゴリの紐づけを本来のカテゴリへ付け替える。
 * 読み替えの無いCSV・付け替えの要らない環境では何もしない。同じCSVで2回呼んでも1回だけ行う。
 */
export function relinkGoodsCategories(csv: Buffer, what: string): void {
  const pending = pendingByCsv.get(csv);
  if (!pending?.length) return;
  pendingByCsv.delete(csv);
  const unmarked = pending.filter((x) => !x.code.includes(RUN_MARK));
  if (unmarked.length) {
    reportCurrentSeedIssue(`${what}: 商品コード ${unmarked.map((x) => x.code).join("・")} は実行の印が無いので、DBでのカテゴリの付け替えをしなかった`
      + `（開発環境ではアプリの決め打ちのカテゴリID ${PLACEHOLDER_ID} がサプライ・グッズでないため、その商品のカテゴリはサプライ・グッズでない）`);
  }
  const byWanted = new Map<string, string[]>();
  for (const x of pending.filter((y) => y.code.includes(RUN_MARK))) byWanted.set(x.wanted, [...(byWanted.get(x.wanted) ?? []), x.code]);
  let relinked = 0;
  for (const [wanted, codes] of byWanted) {
    const targets = ancestorsAndSelf(wanted);
    if (targets.includes(PLACEHOLDER_ID)) throw new Error(`${what}: 付け替え先のカテゴリ ${wanted} の親にカテゴリID ${PLACEHOLDER_ID} がある（付け替えの前提に合わない）`);
    const size = Math.max(1, Math.min(100, Math.floor(500 / targets.length)));
    for (let i = 0; i < codes.length; i += size) {
      const chunk = [...new Set(codes.slice(i, i + size))];
      const codesJson = JSON.stringify(chunk);
      const check = `select distinct x.product_id, x.base_info_id, pc.product_code
        from dtb_product_category x join dtb_product_class pc on pc.product_id = x.product_id
        where x.category_id = $2::int and pc.product_code in (select jsonb_array_elements_text($1::jsonb))`;
      const found = query(check, [codesJson, PLACEHOLDER_ID]);
      const foundCodes = new Set(found.map((r) => String(r.product_code)));
      const missing = chunk.filter((c) => !foundCodes.has(c));
      if (missing.length) {
        reportCurrentSeedIssue(`${what}: 商品コード ${missing.join("・")} の商品が、カテゴリID ${PLACEHOLDER_ID} の紐づけでDBに見つからない（取込に失敗した行か）。カテゴリの付け替えをしなかった`);
      }
      if (found.length === 0) continue;
      const productLinks = new Set(found.map((r) => `${r.product_id}/${r.base_info_id}`)).size;
      writeTestData({
        理由: `${what}: グッズ商品CSVで登録した印つきの商品を、サプライ・グッズのカテゴリ ${wanted}（と親 ${targets.filter((t) => t !== wanted).join("・") || "なし"}）に紐づける`,
        sql: `insert into dtb_product_category (product_id, category_id, base_info_id)
          select distinct x.product_id, w.id, x.base_info_id
          from dtb_product_category x
          join dtb_product_class pc on pc.product_id = x.product_id
          cross join (select unnest(string_to_array($3, ',')::int[]) as id) w
          where x.category_id = $2::int
            and pc.product_code in (select jsonb_array_elements_text($1::jsonb))
            and not exists (select 1 from dtb_product_category y
              where y.product_id = x.product_id and y.category_id = w.id and y.base_info_id = x.base_info_id)`,
        params: [codesJson, PLACEHOLDER_ID, targets.join(",")],
        対象の確かめ: check, 確かめのparams: [codesJson, PLACEHOLDER_ID],
        印: RUN_MARK, 最大行数: Math.min(500, productLinks * targets.length),
      });
      writeTestData({
        理由: `${what}: グッズ商品CSVの取込のためにアプリが受け付けるカテゴリ ${PLACEHOLDER_ID} で登録した印つきの商品から、その紐づけを外す`,
        sql: `delete from dtb_product_category x using dtb_product_class pc
          where pc.product_id = x.product_id and x.category_id = $2::int
            and pc.product_code in (select jsonb_array_elements_text($1::jsonb))`,
        params: [codesJson, PLACEHOLDER_ID],
        対象の確かめ: check, 確かめのparams: [codesJson, PLACEHOLDER_ID],
        印: RUN_MARK, 最大行数: Math.min(500, productLinks),
      });
      relinked += new Set(found.map((r) => String(r.product_id))).size;
    }
  }
  if (relinked > 0) reportCurrentSeedIssue(NOTE);
}
