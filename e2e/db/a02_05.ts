/**
 * A02-05 更新商品規格取得API のシードの照会と、画面で作れない状態の書き足し（2026-12-04）。物理名はこのファイルの SQL の中にだけ書く。
 * 書くのは E2E が作った商品・商品規格の行だけ（lib/db_write.ts の持ち主の確かめ）。ほかの方の商品の更新日時は書き換えない
 * （シード表の「試験DB内の他の商品・商品規格が…の更新日時を持つ場合は…期間外にし」は、ほかの方の行が無い日付へ読み替えて代える）。
 */
import { query } from "../lib/db";
import { deleteOwnRows, Owner, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const 印 = (): string => `%-${RUN_MARK}`;
/** この実行で作った商品規格（商品コードの末尾に実行の印） */
const 自分の規格: () => Owner = () => ({ sql: "select pc.id from dtb_product_class pc where pc.product_code like $1", params: [印()] });
/** この実行で作った商品（商品規格の商品コードの末尾に実行の印） */
const 自分の商品: () => Owner = () => ({
  sql: "select p.id from dtb_product p where exists (select 1 from dtb_product_class pc where pc.product_id = p.id and pc.product_code like $1)",
  params: [印()],
});
/** A02-05 の E2E が前の実行までに作った商品規格（商品コードが A0205- で始まり、実行の印で終わる。この実行の分は除く） */
const 前の実行の規格: () => Owner = () => ({
  sql: "select pc.id from dtb_product_class pc where pc.product_code ~ '^A0205-.+-[0-9A-Z]{6,}$' and pc.product_code not like $1",
  params: [印()],
});
const 前の実行の商品: () => Owner = () => ({
  sql: "select p.id from dtb_product p where exists (select 1 from dtb_product_class pc where pc.product_id = p.id and pc.product_code ~ '^A0205-.+-[0-9A-Z]{6,}$' and pc.product_code not like $1)",
  params: [印()],
});

/** 期間（日本時間の日付。両端を含む）に、商品更新日時または商品規格更新日時を持つ商品規格の件数。この実行で作った行は除く */
export function 期間のほかの行の件数(開始日: string, 終了日: string): { 商品: number; 商品規格: number } {
  const from = `${開始日} 00:00:00+09`, to = `${終了日} 23:59:59+09`;
  const p = query(
    `select count(*)::text as n from dtb_product p where p.update_date between $1::timestamptz and $2::timestamptz
       and not exists (select 1 from dtb_product_class pc where pc.product_id = p.id and pc.product_code like $3)`, [from, to, 印()])[0]?.n;
  const c = query(
    `select count(*)::text as n from dtb_product_class pc where pc.update_date between $1::timestamptz and $2::timestamptz and pc.product_code not like $3`,
    [from, to, 印()])[0]?.n;
  return { 商品: Number(p ?? 0), 商品規格: Number(c ?? 0) };
}

/**
 * 前の実行で作った A02-05 の商品・商品規格のうち、期間に更新日時を持つものを期間の外（2000-01-01）へ移す（E2E の行だけ）。
 * 流し直すたびに同じ日付の行が増え、件数を見るケース（003・015〜019）が成り立たなくなるのを防ぐ。移した件数を返す。
 */
export function 前の実行の行を期間外へ(what: string, 開始日: string, 終了日: string): number {
  const from = `${開始日} 00:00:00+09`, to = `${終了日} 23:59:59+09`;
  const own = 前の実行の規格();
  const cls = query(`select pc.id::text as id from dtb_product_class pc where pc.id in (${own.sql}) and pc.update_date between $2::timestamptz and $3::timestamptz`,
    [印(), from, to]).map((r) => String(r.id));
  const ownP = 前の実行の商品();
  const prods = query(`select p.id::text as id from dtb_product p where p.id in (${ownP.sql}) and p.update_date between $2::timestamptz and $3::timestamptz`,
    [印(), from, to]).map((r) => String(r.id));
  const 外 = "2000-01-01 00:00:00+09";
  if (cls.length) updateOwnRows(`${what}: 前の実行の商品規格の更新日時を期間外へ`, { table: "dtb_product_class", key: "id", ids: cls, set: { update_date: 外 }, owner: own });
  if (prods.length) updateOwnRows(`${what}: 前の実行の商品の更新日時を期間外へ`, { table: "dtb_product", key: "id", ids: prods, set: { update_date: 外 }, owner: ownP });
  return cls.length + prods.length;
}

/** 商品の更新日時を書く（画面で指定できない） */
export function 商品の更新日時を書く(what: string, 商品ID: string, 日時: string): void {
  updateOwnRows(what, { table: "dtb_product", key: "id", ids: [商品ID], set: { update_date: 日時 }, owner: 自分の商品() });
}
/** 商品規格の更新日時を書く（画面で指定できない） */
export function 規格の更新日時を書く(what: string, 規格IDs: string[], 日時: string): void {
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: 規格IDs, set: { update_date: 日時 }, owner: 自分の規格() });
}

/** 商品と商品カテゴリの関連付けを全部外す（015。画面では商品カテゴリを1件以上選ばないと登録できない）。外した件数を返す */
export function 商品のカテゴリを外す(what: string, 商品ID: string): number {
  const n = Number(query("select count(*)::text as n from dtb_product_category where product_id = $1::int", [商品ID])[0]?.n ?? 0);
  if (n === 0) return 0;
  // 関連付けの表は商品ID・カテゴリID・店舗IDの組が主キーで、1列の番号が無い。商品IDで消し、件数は関連付けの数と合わせる
  deleteOwnRows(what, { table: "dtb_product_category", key: "product_id", ids: Array.from({ length: n }, () => 商品ID), owner: 自分の商品() });
  return n;
}

/** 商品規格の言語・カード状態を未設定にする（015。取込と画面では必須） */
export function 規格の言語と状態を外す(what: string, 規格ID: string): void {
  updateOwnRows(what, { table: "dtb_product_class", key: "id", ids: [規格ID], set: { language_id: null, card_condition_id: null }, owner: 自分の規格() });
}

/** 店舗ID 1・在庫場所 EC-CUBE・公開/非公開・言語 EN・カード状態 NM/SP が、シード表の値で開発環境にあるか（読むだけ）。合わないものの説明を返す */
export function 参照マスタの違い(): string[] {
  const out: string[] = [];
  if (query("select count(*)::text as n from dtb_base_info where id = 1")[0]?.n !== "1") out.push("店舗ID 1 が無い");
  const st = Object.fromEntries(query("select id::text as id, name from mtb_product_status where id in (1, 2)").map((r) => [String(r.id), String(r.name)]));
  if (st["1"] !== "公開") out.push(`公開ステータスID 1 が「${st["1"] ?? "なし"}」`);
  if (st["2"] !== "非公開") out.push(`非公開ステータスID 2 が「${st["2"] ?? "なし"}」`);
  const lg = query("select code from mtb_language where id = 2")[0]?.code;
  if (lg !== "EN") out.push(`言語ID 2 のコードが「${lg ?? "なし"}」`);
  const cc = Object.fromEntries(query("select id::text as id, code from mtb_card_condition where id in (1, 2)").map((r) => [String(r.id), String(r.code)]));
  if (cc["1"] !== "NM") out.push(`カード状態ID 1 のコードが「${cc["1"] ?? "なし"}」`);
  if (cc["2"] !== "SP") out.push(`カード状態ID 2 のコードが「${cc["2"] ?? "なし"}」`);
  return out;
}

/** 略称タグ（保管コード）の名称から番号（無ければ空） */
export function 略称タグの番号(名称: string): string[] {
  return query("select id::text as id from mtb_storage_code where name = $1 order by id", [名称]).map((r) => String(r.id));
}
/** カードセットの略称から番号 */
export function カードセットの番号(略称: string): string[] {
  return query("select id::text as id from mtb_cardset where code = $1 order by id", [略称]).map((r) => String(r.id));
}
/** 商品に関連付いたカテゴリ（番号順） */
export function 商品のカテゴリ(商品ID: string): { ID: string; 名称: string }[] {
  return query(`select c.id::text as id, c.category_name as name from dtb_product_category pc join dtb_category c on c.id = pc.category_id
    where pc.product_id = $1::int order by c.id`, [商品ID]).map((r) => ({ ID: String(r.id), 名称: String(r.name) }));
}

/** 006 の「DBで…対応する値を確認する」。表ごとに読んだ値（API の問い合わせとは別に、各表から1つずつ読む） */
export type DBの値 = {
  商品ID: string; 商品コード: string; 商品名: string; 商品名英: string; 商品説明: string; 商品説明英: string;
  公開ステータスID: string; 公開ステータス名: string; 在庫: string; 販売価格: string; 画像: string[]; カテゴリ: { ID: string; 名称: string }[];
  略称タグID: string; 略称タグ名: string; 言語コード: string; カードセット略称: string; カード状態コード: string;
  商品規格更新日時: string; 商品更新日時: string;
};
export function 規格のDBの値(規格ID: string): DBの値 {
  const pc = query(`select product_id::text as pid, product_code, price02::text as price02, language_id::text as lang, card_condition_id::text as cc,
      to_char(update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI:SS') as upd from dtb_product_class where id = $1::int`, [規格ID])[0];
  if (!pc) throw new Error(`商品規格ID ${規格ID} が無い`);
  const pid = String(pc.pid);
  const p = query(`select name, name_en, description_detail, description_detail_en, product_status_id::text as st, storage_code_id::text as sc, card_detail_id::text as cd,
      to_char(update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI:SS') as upd from dtb_product where id = $1::int`, [pid])[0];
  const one = (sql: string, v: string | null) => (v === null || v === undefined ? "" : String(query(sql, [v])[0]?.v ?? ""));
  return {
    商品ID: pid, 商品コード: String(pc.product_code), 商品名: String(p?.name ?? ""), 商品名英: String(p?.name_en ?? ""),
    商品説明: String(p?.description_detail ?? ""), 商品説明英: String(p?.description_detail_en ?? ""),
    公開ステータスID: String(p?.st ?? ""), 公開ステータス名: one("select name as v from mtb_product_status where id = $1::int", p?.st ?? null),
    在庫: String(query(`select stock::text as v from dtb_product_stock where product_class_id = $1::int and base_info_id = 1 and stock_location_id = 1`, [規格ID])[0]?.v ?? ""),
    販売価格: String(pc.price02 ?? ""),
    画像: query(`select pi.file_name from dtb_product_class_image pci join dtb_product_image pi on pi.id = pci.product_image_id where pci.product_class_id = $1::int order by pi.file_name`, [規格ID]).map((r) => String(r.file_name)),
    カテゴリ: 商品のカテゴリ(pid),
    略称タグID: String(p?.sc ?? ""), 略称タグ名: one("select name as v from mtb_storage_code where id = $1::int", p?.sc ?? null),
    言語コード: one("select code as v from mtb_language where id = $1::int", pc.lang),
    カードセット略称: one("select cs.code as v from mtb_card_detail cd join mtb_cardset cs on cs.id = cd.cardset_id where cd.id = $1::int", p?.cd ?? null),
    カード状態コード: one("select code as v from mtb_card_condition where id = $1::int", pc.cc),
    商品規格更新日時: String(pc.upd ?? ""), 商品更新日時: String(p?.upd ?? ""),
  };
}
