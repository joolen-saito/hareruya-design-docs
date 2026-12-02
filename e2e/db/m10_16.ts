/**
 * M10-16 追加システム設定 の DB 確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く。
 * 実行区分が「ブラウザ+DB確認」のケースだけが使う。項目は正本の項目名で引く（画面の部品の対応表を使う）。
 */
import { query } from "../lib/db";
import { deleteMarkedRows, deleteOwnRows, insertMarkedRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { 追加システム設定の項目 } from "../pages/admin/m10_16_add_system";

export type 設定の行 = { 値: string; 更新者ID: string; 更新日時: string };

function キー(項目: string): string {
  const k = 追加システム設定の項目[項目];
  if (k === undefined) throw new Error(`追加システム設定に「${項目}」という正本の項目は無い`);
  if (k === null) throw new Error(`「${項目}」は画面に入力欄が無く、設定の行の名前が分からない`);
  return k;
}

/** 正本の項目名ごとの設定の行（値・更新した管理者の管理者ID・更新日時）。行が無い項目は null */
export function 設定の行を読む(項目: string[]): Record<string, 設定の行 | null> {
  const keys = 項目.map(キー);
  const rows = query(
    `select option_key, option_value, coalesce(member_id::text, '') as member_id, to_char(update_date, 'YYYY-MM-DD HH24:MI:SS.US') as update_date
       from mtb_option where option_key = any(string_to_array($1, ','))`,
    [keys.join(",")],
  );
  const out: Record<string, 設定の行 | null> = {};
  項目.forEach((name, i) => {
    const hit = rows.filter((r) => r.option_key === keys[i]);
    if (hit.length > 1) throw new Error(`「${name}」の設定の行が ${hit.length} 行ある`);
    out[name] = hit.length ? { 値: hit[0].option_value ?? "", 更新者ID: hit[0].member_id ?? "", 更新日時: hit[0].update_date ?? "" } : null;
  });
  return out;
}

/** 設定の行の総数（行が新しく足されていないことを確かめるため） */
export function 設定の行の数(): number {
  return Number(query(`select count(*) as n from mtb_option`)[0].n);
}

/** 全部の設定の行（行の名前 → 値・更新者・更新日時）。全設定行の監査情報が変わっていないかを比べるため */
export function 全部の設定の行(): Record<string, 設定の行> {
  const out: Record<string, 設定の行> = {};
  for (const r of query(`select option_key, option_value, coalesce(member_id::text, '') as member_id, to_char(update_date, 'YYYY-MM-DD HH24:MI:SS.US') as update_date from mtb_option`)) {
    out[String(r.option_key)] = { 値: r.option_value ?? "", 更新者ID: r.member_id ?? "", 更新日時: r.update_date ?? "" };
  }
  return out;
}

/** 本店（店舗ID 1）の店舗基本設定の基本情報 */
export function 本店の基本情報(): { 店名: string; 郵便番号: string; 都道府県: string; 市区町村名: string; 番地: string; 電話番号: string } {
  const r = query(
    `select b.shop_name, b.postal_code, coalesce(p.name, '') as pref, b.addr01, b.addr02, b.phone_number
       from dtb_base_info b left join mtb_pref p on p.id = b.pref_id where b.id = 1`,
  )[0];
  if (!r) throw new Error("本店（店舗ID 1）の店舗基本設定が無い");
  return { 店名: r.shop_name ?? "", 郵便番号: r.postal_code ?? "", 都道府県: r.pref ?? "", 市区町村名: r.addr01 ?? "", 番地: r.addr02 ?? "", 電話番号: r.phone_number ?? "" };
}

// ---- IT-M10-16-001: 刷新で画面から外した9項目の設定の行（2026-11-30） ----
/** 足す行の値の末尾に付ける印（この実行・このケースの行だけを消すため） */
const 外した項目の印 = () => ` M1016-001-${RUN_MARK}`;
/** 正本の項目名 → 刷新前（pf-eccube3 の MtbOption）の設定の行の名前。刷新後の画面には入力欄が無い */
export const 外した項目の行の名前: Record<string, string> = {
  "店頭用アカウントIPアドレス( , 区切り)": "otc_account_ip",
  スマレジ店舗ID: "smaregi_store_id",
  スマレジ部門ID: "smaregi_category_id",
  "注文詳細商品一覧分割しきい値価格(1)": "order_list_threshold_price_1",
  "注文詳細商品一覧分割しきい値価格(2)": "order_list_threshold_price_2",
  スタック用紙高額商品判定価格: "stack_paper_judgment_price",
  スタック用紙高額商品しきい値価格: "stack_paper_threshold_price",
  レシートプリンタIPアドレス: "receipt_printer_ip_address",
  支店システム連携エラー通知先メールアドレス: "branch_error_mail_address",
};

/** 行の名前ごとに、設定の行があるか（参照だけ） */
export function 行の名前の有無(名前: string[]): Record<string, boolean> {
  const rows = query(`select option_key from mtb_option where option_key = any(string_to_array($1, ','))`, [名前.join(",")]);
  return Object.fromEntries(名前.map((k) => [k, rows.some((r) => r.option_key === k)]));
}

/** 無い行だけを、値の末尾に実行の印を付けて足す（ほかの方の行・元からある行は書き換えない）。足した行の名前を返す */
export function 外した項目の行を足す(what: string, 行: { 名前: string; 値: string }[]): string[] {
  if (行.length === 0) return [];
  insertMarkedRows(what, {
    table: "mtb_option", key: "id", markColumn: "option_value",
    rows: 行.map((r) => ({ option_key: r.名前, option_value: `${r.値}${外した項目の印()}`, update_date: "now" })),
  });
  return 行.map((r) => r.名前);
}

/** 外した項目の行のうち、この実行の印つきの値の行を消す（元へ戻す）。消した数を返す */
export function 外した項目の印つきの行を消す(what: string): number {
  return deleteMarkedRows(what, { table: "mtb_option", markColumn: "option_value", value: 外した項目の印(), max: 9 });
}

/** この実行の印つきの値の設定の行の数（戻したことの確かめ） */
export function 印つきの設定の行の数(): number {
  return Number(query(`select count(*) as n from mtb_option where position($1 in option_value) > 0`, [外した項目の印()])[0].n);
}

// ---- IT-M10-16-005・013: 設定の行が無い状態（2026-11-30） ----
// 共有の設定の行は消さず、行の名前だけを退避の名前（実行の印つき）に変えて「その名前の行が無い」状態を作り、ケースの終わりに名前を戻す。
// 行の値・更新した管理者・更新日時はそのまま残るので、名前を戻せば元どおりになる（lib/shared_restore.ts で戻して確かめる）。
export type 退避した行 = { id: string; 名前: string; 退避の名前: string };
const 退避の名前 = (名前: string) => `${名前}__E2E退避_${RUN_MARK}`;

/** 正本の項目名の設定の行を、行の名前を変えて退避する（行が無い項目は何もしない）。退避した行を返す */
export function 設定の行を退避する(what: string, 項目: string[]): 退避した行[] {
  const 名前 = 項目.map((k) => {
    const v = 追加システム設定の項目[k];
    if (!v) throw new Error(`${what}: 「${k}」は画面に入力欄が無く、設定の行の名前が分からない`);
    return v;
  });
  const rows = query(`select id::text as id, option_key from mtb_option where option_key = any(string_to_array($1, ','))`, [名前.join(",")]);
  const out: 退避した行[] = [];
  for (const r of rows) {
    const id = String(r.id), k = String(r.option_key);
    updateOwnRows(`${what}: 設定の行「${k}」の名前を退避の名前にする`, {
      table: "mtb_option", key: "id", ids: [id], set: { option_key: 退避の名前(k) },
      owner: { sql: "select id from mtb_option where id = $1::int and option_key = $2", params: [id, k] },
    });
    out.push({ id, 名前: k, 退避の名前: 退避の名前(k) });
  }
  return out;
}

/** 退避した行の名前を元へ戻す。ケースの間にアプリが同じ名前の行を新しく足していたら、その行（退避した行より後の番号）を消してから戻す */
export function 退避した行を戻す(what: string, 行: 退避した行[]): void {
  for (const r of 行) {
    const 新 = query(`select id::text as id from mtb_option where option_key = $1 and id > $2::int`, [r.名前, r.id]).map((x) => String(x.id));
    if (新.length) {
      deleteOwnRows(`${what}: ケースの間に足された設定の行「${r.名前}」`, {
        table: "mtb_option", key: "id", ids: 新,
        owner: { sql: "select id from mtb_option where option_key = $1 and id > $2::int", params: [r.名前, r.id] },
      });
    }
    if (query(`select 1 from mtb_option where id = $1::int and option_key = $2`, [r.id, r.退避の名前]).length === 0) continue;
    updateOwnRows(`${what}: 設定の行「${r.名前}」の名前を戻す`, {
      table: "mtb_option", key: "id", ids: [r.id], set: { option_key: r.名前 },
      owner: { sql: "select id from mtb_option where id = $1::int and option_key = $2", params: [r.id, r.退避の名前] },
    });
  }
}

/** 退避した行がすべて元の名前に戻り、同じ名前の行が1行ずつであること（戻したことの確かめ） */
export function 退避した行が戻ったか(行: 退避した行[]): boolean {
  return 行.every((r) => query(`select id::text as id from mtb_option where option_key = $1`, [r.名前]).map((x) => String(x.id)).join(",") === r.id);
}
