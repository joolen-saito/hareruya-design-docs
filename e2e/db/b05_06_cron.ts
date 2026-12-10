/**
 * B05-06 ポイント重複登録チェックバッチ（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がフロント本店の会員登録で作った印つきの会員の受注と、その会員のポイント履歴の発行日時だけ
 * （db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口。依頼者 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 書く理由（画面だけでは作れないもの）:
 *  - 受注: 管理画面に受注を新規登録する画面が無い（db/m08_04_write.ts と同じ）。フロントの注文は共有の商品の在庫を減らすので、行を足す。
 *  - ポイント発行日時: 管理画面のポイント履歴追加は日付だけで時刻を指定できない（シード表も「DBへ直接設定する」）。
 * ポイント履歴そのもの（キャンペーン・注文番号つきの増減）は、管理画面のポイント履歴追加で作る（seeds/b05-06-cron.ts）。
 * 追加システム設定（スマレジ通信エラー送信メールアドレス）・店舗基本情報・ほかの方の受注とポイント履歴は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { 対応状況のID } from "./m05_01_order_write";
import { writeTestData } from "./write_adapter";

const 会員の確かめ = (会員ID: string, 印: string) => ({
  対象の確かめ: `select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int and c.email like $2`,
  確かめのparams: [会員ID, `%${印}%`] as (string | number)[],
  印,
});

/**
 * 印つきの会員の、本店（店舗ID 1）の受注を1件足す（対応状況は注文受領＝正本の「新規受付」）。受注IDを返す。
 * 注文日時は渡した時刻（過去）にする。注文受領の受注は、メールの送り直しのバッチ（毎分）が「注文日時が直近5分で受注メールの履歴が無い」ものに
 * 受注メールを送るので、それに当たらないよう直近にしない。
 */
export function B0506の受注を足す(会員ID: string, v: { 呼び名: string; 注文番号: string; 注文日時: string; 合計: number }): string {
  writeTestData({
    理由: "B05-06: 印つきの会員の本店の受注を1件足す（受注の新規登録の画面が無い。フロントの注文は共有の商品の在庫を減らす）",
    sql: `insert into dtb_order (customer_id, base_info_id, name01, name02, order_status_id, order_number, total, payment_total, create_date, update_date, order_date)
          select c.id, 1, c.name01, $2::text, $3::smallint, $4::text, $5::numeric, $5::numeric, now(), now(), $6::timestamptz
            from dtb_customer c where c.id = $1::int`,
    params: [会員ID, v.呼び名, 対応状況のID(["注文受領", "新規受付"]), v.注文番号, v.合計, v.注文日時],
    ...会員の確かめ(会員ID, RUN_MARK), 最大行数: 1,
  });
  const found = query(`select o.id from dtb_order o where o.customer_id = $1::int and o.name02 = $2 order by o.id`, [会員ID, v.呼び名]);
  if (found.length !== 1 || !found[0].id) throw new Error(`足した受注（会員ID ${会員ID}・${v.呼び名}）が ${found.length} 件見つかった（1件のはず）`);
  return String(found[0].id);
}

/** 印つきの会員のポイント履歴の発行日時を書き直す（画面は日付だけで時刻を指定できない。シード表「DBへ直接設定する」） */
export function B0506の発行日時を書き直す(会員ID: string, 印: string, 履歴IDs: string[], 発行日時: string): void {
  if (履歴IDs.length === 0) return;
  const n = writeTestData({
    理由: "B05-06: 管理画面で足したポイント履歴の発行日時を、予定の cron の回の12時間前にする（画面は日付だけで時刻を指定できない）",
    sql: `update dtb_point_history set issue_date = $3::timestamptz where customer_id = $1::int and id = any(string_to_array($2, ',')::int[])`,
    params: [会員ID, 履歴IDs.join(","), 発行日時],
    ...会員の確かめ(会員ID, 印), 最大行数: 履歴IDs.length,
  });
  if (n !== 履歴IDs.length) throw new Error(`会員ID ${会員ID} のポイント履歴 ${履歴IDs.join("・")} の発行日時を書き直せなかった（${n} 行）`);
}

export type B0506のポイント履歴 = { 履歴ID: string; 受注ID: string; 増減: string; 種類: string; 備考: string; 発行日時: string; 作成日時: string; 取引ID: string };

/** 会員のポイント履歴（ID の順。読むだけ。日時は日本時間） */
export function B0506のポイント履歴(会員ID: string): B0506のポイント履歴[] {
  return query(
    `select h.id::text as id, coalesce(h.order_id::text, '') as oid, coalesce(h.point_change::text, '') as pc, coalesce(h.point_type_id::text, '') as pt,
            coalesce(h.note, '') as note,
            to_char(h.issue_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as d,
            coalesce(to_char(h.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'), '') as cd, coalesce(h.transaction_id::text, '') as tx
       from dtb_point_history h where h.customer_id = $1::int order by h.id`, [会員ID],
  ).map((r) => ({ 履歴ID: r.id ?? "", 受注ID: r.oid ?? "", 増減: r.pc ?? "", 種類: r.pt ?? "", 備考: r.note ?? "", 発行日時: r.d ?? "", 作成日時: r.cd ?? "", 取引ID: r.tx ?? "" }));
}

/** 会員のポイント残高（プレイヤーの保有ポイントと、会員の保有ポイント。読むだけ） */
export function B0506の残高(会員ID: string): { プレイヤー: string; 会員: string; プレイヤーの数: number } {
  const p = query(`select coalesce(p.point::text, '') as pt from dtb_player p where p.customer_id = $1::int order by p.id`, [会員ID]);
  const c = query(`select coalesce(c.point::text, '') as pt from dtb_customer c where c.id = $1::int`, [会員ID])[0];
  return { プレイヤー: p.map((r) => r.pt ?? "").join("・"), 会員: c?.pt ?? "", プレイヤーの数: p.length };
}

/** 受注の行（読むだけ。比べるための主な列） */
export function B0506の受注の行(受注ID: string): Record<string, string> | null {
  const r = query(
    `select o.id::text as 受注ID, coalesce(o.order_number, '') as 注文番号, coalesce(s.name, '') as 対応状況, o.total::text as 合計, o.payment_total::text as 支払合計,
            o.use_point::text as 利用ポイント, o.add_point::text as 加算ポイント, coalesce(o.note, '') as 備考,
            to_char(o.update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as 更新日時, coalesce(to_char(o.deleted_at, 'YYYY-MM-DD HH24:MI:SS'), '') as 削除日時
       from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.id = $1::int`, [受注ID])[0];
  return r ? Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ""])) : null;
}

/**
 * 準備の確かめ（読むだけ）: 渡した受注のうち、時刻 ms に重複の条件を満たすもの。
 * 条件はリニューアル後の抽出（DtbPointHistoryRepository::findDuplicatePoint）を、実行の時刻の代わりに ms を置いて、渡した受注だけに当てたもの。
 * シードが正本の状態を作れたかを確かめるだけに使い、期待結果の確かめには使わない（期待結果は届いたメールで見る）。
 */
export function B0506の重複の条件を満たす受注(受注IDs: string[], ms: number): string[] {
  if (受注IDs.length === 0) return [];
  return query(
    `select distinct h.order_id::text as id
       from dtb_point_history h
      where h.order_id = any(string_to_array($1, ',')::int[]) and h.point_change < 0
        and h.issue_date >= to_timestamp($2::bigint / 1000.0) - interval '1 day' and h.issue_date < to_timestamp($2::bigint / 1000.0)
      group by h.order_id, h.point_change having count(distinct h.id) > 1
      order by 1`, [受注IDs.join(","), String(ms)]).map((r) => r.id ?? "");
}

/**
 * その時刻（ms）に流すとバッチが重複として拾う受注の数（ほかの方の受注を含む。番号は出さず数だけ。読むだけ）。
 * ee DtbPointHistoryRepository::findDuplicatePoint と同じ条件（発行日時が1日前から実行まで・増減量がマイナス・受注と増減量ごとに2件以上）
 */
export function B0506の重複の受注の数(ms: number): number {
  const r = query(
    `select count(distinct x.order_id)::text as n from (
       select h.order_id from dtb_point_history h
        where h.order_id is not null and h.point_change < 0
          and h.issue_date >= to_timestamp($1::bigint / 1000.0) - interval '1 day' and h.issue_date < to_timestamp($1::bigint / 1000.0)
        group by h.order_id, h.point_change having count(distinct h.id) > 1) x`, [String(ms)])[0];
  return Number(r?.n ?? "0");
}

/** 追加システム設定「スマレジ通信エラー送信メールアドレス」（アプリは値をそのまま1つの宛先にする）。画面・記録には出さない */
export function B0506の通知先(): string {
  return (query(`select option_value from mtb_option where option_key = 'smaregi_error_mail_address'`)[0]?.option_value ?? "").trim();
}
