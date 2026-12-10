/**
 * B05-07 ポイント利用未反映チェックバッチ（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がフロント本店の会員登録で作った印つきの会員の受注と、その受注に付ける決済状態・欠品履歴だけ
 * （db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口。依頼者 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 書く理由（画面だけでは作れないもの）:
 *  - 受注: 管理画面に受注を新規登録する画面が無い（db/m08_04_write.ts と同じ）。フロントの注文は共有の商品の在庫を減らし、支払日時・割引も決められない。
 *  - 決済状態（ソニーペイメントの決済の状態と金額）・支払日時・購入金額割引・欠品履歴: 画面で決められない。
 * 追加システム設定（ポイント利用が反映されない決済の送信先メールアドレス）・店舗基本情報・ほかの方の受注は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { 対応状況のID } from "./m05_01_order_write";
import { writeTestData } from "./write_adapter";

export type B0507の受注の値 = {
  /** 受注の名（名前の後半）に入れて、足した受注を見分ける（例「B0507-507200」） */
  呼び名: string;
  注文番号: string | null;
  購入金額合計: number;
  支払合計: number;
  備考: string | null;
  購入金額割引: number;
  /** 支払日時（ISO 8601。時差つき） */
  支払日時: string;
  欠品履歴: boolean;
  論理削除: boolean;
  決済状態金額: number;
};

const 会員の確かめ = (会員ID: string) => ({
  対象の確かめ: `select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int and c.email like $2`,
  確かめのparams: [会員ID, `%${RUN_MARK}%`] as (string | number)[],
  印: RUN_MARK,
});

const 受注の確かめ = (受注ID: string, 印: string) => ({
  対象の確かめ: `select o.id as 受注ID, c.email as メール from dtb_order o join dtb_customer c on c.id = o.customer_id where o.id = $1::int and c.email like $2`,
  確かめのparams: [受注ID, `%${印}%`] as (string | number)[],
  印,
});

/** 印つきの会員の、本店（店舗ID 1）の入金済みの受注を1件足し、決済状態（と欠品履歴）を付ける。受注IDを返す */
export function B0507の受注を足す(会員ID: string, v: B0507の受注の値): string {
  writeTestData({
    理由: "B05-07: 印つきの会員の本店の入金済みの受注を1件足す（受注の新規登録の画面が無い。支払日時・購入金額割引・備考は画面で決められない）",
    sql: `insert into dtb_order (customer_id, base_info_id, name01, name02, order_status_id, order_number, total, payment_total, discount, note, payment_date, deleted_at, create_date, update_date, order_date)
          select c.id, 1, c.name01, $2::text, $3::smallint, nullif($4::text, ''), $5::numeric, $6::numeric, $7::numeric, nullif($8::text, ''), $9::timestamptz,
                 case when $10::text = '1' then now() else null end, now(), now(), now()
            from dtb_customer c where c.id = $1::int`,
    params: [会員ID, v.呼び名, 対応状況のID(["入金済み"]), v.注文番号 ?? "", v.購入金額合計, v.支払合計, v.購入金額割引, v.備考 ?? "", v.支払日時, v.論理削除 ? "1" : "0"],
    ...会員の確かめ(会員ID), 最大行数: 1,
  });
  const found = query(`select o.id from dtb_order o where o.customer_id = $1::int and o.name02 = $2 order by o.id`, [会員ID, v.呼び名]);
  if (found.length !== 1 || !found[0].id) throw new Error(`足した受注（会員ID ${会員ID}・${v.呼び名}）が ${found.length} 件見つかった（1件のはず）`);
  const 受注ID = String(found[0].id);
  writeTestData({
    理由: "B05-07: 足した受注に、ソニーペイメントの決済状態（金額）を付ける（画面で作れない。単体テスト OrderRepositoryTest と同じ決済状態 1）",
    sql: `insert into plg_sln_order_payment_status (order_id, payment_status, amount, create_date, update_date)
          select o.id, 1, $2::text, now(), now() from dtb_order o where o.id = $1::int`,
    params: [受注ID, String(v.決済状態金額)],
    ...受注の確かめ(受注ID, RUN_MARK), 最大行数: 1,
  });
  if (v.欠品履歴) {
    writeTestData({
      理由: "B05-07: 足した受注に欠品履歴を1件付ける（画面で作れない）",
      sql: `insert into dtb_stockout_history (order_id, base_info_id, stockout, create_date)
            select o.id, o.base_info_id, 1, now() from dtb_order o where o.id = $1::int`,
      params: [受注ID],
      ...受注の確かめ(受注ID, RUN_MARK), 最大行数: 1,
    });
  }
  return 受注ID;
}

/** 手で流すケース（005・006）: 足した受注の支払日時を書く（流す直前に「その時点の30分前」へ、ケースの終わりに抽出の範囲の外へ）。E2E の受注だけ */
export function B0507の手の支払日時を書く(受注ID: string, 印: string, 支払日時: string, 理由: string): void {
  const n = writeTestData({
    理由: `B05-07 手で流すケース: ${理由}`,
    sql: `update dtb_order set payment_date = $2::timestamptz where id = $1::int`,
    params: [受注ID, 支払日時],
    ...受注の確かめ(受注ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`受注ID ${受注ID} の支払日時を書けなかった（${n} 行）`);
}

/** その時刻（ms）に流すとバッチが拾う受注の数（ほかの方の受注を含む。番号は出さず数だけ。読むだけ。ee OrderRepository::getNotReflectedPointsUsage と同じ条件） */
export function B0507の抽出の条件を満たす受注の数(ms: number): number {
  const r = query(
    `select count(*)::text as n
       from dtb_order o
       join plg_sln_order_payment_status sln on sln.order_id = o.id
       left join dtb_stockout_history soh on soh.order_id = o.id
      where o.total != o.payment_total and o.order_number is not null and o.note is null and o.discount > 0 and soh.order_id is null
        and greatest(o.total, o.payment_total) != (o.discount + least(o.total, o.payment_total))
        and sln.amount::numeric = greatest(o.total, o.payment_total)
        and o.payment_date between to_timestamp($1::bigint / 1000.0) - interval '1 hour' and to_timestamp($1::bigint / 1000.0)
        and o.deleted_at is null`, [String(ms)])[0];
  return Number(r?.n ?? "0");
}

/** 016 の2回目のために、足した受注の支払日時を書き直す（2回目の cron の回でも抽出の条件を満たすように。印は準備の回の印） */
export function B0507の支払日時を書き直す(受注ID: string, 印: string, 支払日時: string): void {
  const n = writeTestData({
    理由: "B05-07 016: 2回目の cron の回でも抽出の条件（支払日時が実行の1時間前から実行まで）を満たすよう、足した受注の支払日時を書き直す",
    sql: `update dtb_order set payment_date = $2::timestamptz where id = $1::int`,
    params: [受注ID, 支払日時],
    ...受注の確かめ(受注ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`受注ID ${受注ID} の支払日時を書き直せなかった（${n} 行）`);
}

export type B0507の受注の行 = {
  受注ID: string; 注文番号: string; 対応状況: string; 店舗ID: string; 購入金額合計: string; 支払合計: string; 購入金額割引: string; 備考: string;
  支払日時: string; 支払日時ms: number | null; 削除日時: string; 決済状態金額: string; 欠品履歴: string;
};

/** 足した受注の今の値（読むだけ。日時は日本時間） */
export function B0507の受注の行(受注IDs: string[]): B0507の受注の行[] {
  if (受注IDs.length === 0) return [];
  const rows = query(
    `select o.id::text as id, coalesce(o.order_number, '') as no, coalesce(s.name, '') as st, o.base_info_id::text as bi,
            o.total::text as total, o.payment_total::text as pt, o.discount::text as dc, coalesce(o.note, '（NULL）') as note,
            coalesce(to_char(o.payment_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'), '') as pd,
            coalesce((extract(epoch from o.payment_date) * 1000)::bigint::text, '') as pdms,
            coalesce(to_char(o.deleted_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'), '') as del,
            coalesce((select p.amount from plg_sln_order_payment_status p where p.order_id = o.id), '（なし）') as amt,
            (select count(*) from dtb_stockout_history h where h.order_id = o.id)::text as soh
       from dtb_order o left join mtb_order_status s on s.id = o.order_status_id
      where o.id = any(string_to_array($1, ',')::int[]) order by o.id`, [受注IDs.join(",")]);
  return rows.map((r) => ({
    受注ID: r.id ?? "", 注文番号: r.no ?? "", 対応状況: r.st ?? "", 店舗ID: r.bi ?? "", 購入金額合計: r.total ?? "", 支払合計: r.pt ?? "", 購入金額割引: r.dc ?? "",
    備考: r.note ?? "", 支払日時: r.pd ?? "", 支払日時ms: r.pdms ? Number(r.pdms) : null, 削除日時: r.del ?? "", 決済状態金額: r.amt ?? "", 欠品履歴: r.soh ?? "",
  }));
}

/**
 * 準備の確かめ（読むだけ）: 足した受注のうち、時刻 ms に抽出の条件を満たすもの。
 * 条件はリニューアル後の抽出（OrderRepository::getNotReflectedPointsUsage）の文を、現在日時の代わりに ms を置いて、足した受注だけに当てたもの。
 * シードが正本の状態（載る・載らない）を作れたかを確かめるだけに使い、期待結果の確かめには使わない（期待結果は届いたメールで見る）。
 */
export function B0507の抽出の条件を満たす受注(受注IDs: string[], ms: number): string[] {
  if (受注IDs.length === 0) return [];
  return query(
    `select o.id::text as id
       from dtb_order o
       join plg_sln_order_payment_status sln on sln.order_id = o.id
       left join dtb_stockout_history soh on soh.order_id = o.id
      where o.id = any(string_to_array($1, ',')::int[])
        and o.total != o.payment_total and o.order_number is not null and o.note is null and o.discount > 0 and soh.order_id is null
        and greatest(o.total, o.payment_total) != (o.discount + least(o.total, o.payment_total))
        and sln.amount::numeric = greatest(o.total, o.payment_total)
        and o.payment_date between to_timestamp($2::bigint / 1000.0) - interval '1 hour' and to_timestamp($2::bigint / 1000.0)
        and o.deleted_at is null
      order by o.id`, [受注IDs.join(","), String(ms)]).map((r) => r.id ?? "");
}

/** 追加システム設定「ポイント利用が反映されない決済の送信先メールアドレス」の宛先（カンマで分け、前後の空白を除き、空を除く。アプリと同じ）。画面・記録には出さない */
export function B0507の通知先(): string[] {
  const v = query(`select option_value from mtb_option where option_key = 'check_nrpu_mail_address'`)[0]?.option_value ?? "";
  return v.split(",").map((x) => x.trim()).filter(Boolean);
}
