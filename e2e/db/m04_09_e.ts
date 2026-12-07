/**
 * M04-09 の TC東京2F のケース（171〜177・180〜194）の DB の参照と、画面で作れない入荷通知依頼の書き足し。物理名はこのファイルの SQL の中にだけ書く。
 * - 書き足すのは、この実行の印つきのメールアドレスの会員（E2E がフロントで登録した会員）の入荷通知依頼だけ（db/m12_05.ts の窓口を通す。依頼者決定 2026-11-10）。
 */
import { query } from "../lib/db";
import { プレイヤーIDを引く, 依頼を足す, 依頼IDを引く } from "./m12_05";

/** 商品コードの商品規格（1件であること）。商品ID・商品規格ID・商品と商品規格の公開状態 */
export function 規格の番号(code: string): { 商品ID: string; 商品規格ID: string; 商品の公開: string; 規格の公開: string } {
  const rows = query(
    `select pc.product_id::text as product_id, pc.id::text as class_id, ps.name as product_status, cs.name as class_status
       from dtb_product_class pc join dtb_product p on p.id = pc.product_id
       left join mtb_product_status ps on ps.id = p.product_status_id
       left join mtb_product_status cs on cs.id = pc.product_status_id
      where pc.product_code = $1`, [code]);
  if (rows.length !== 1) throw new Error(`商品コード ${code} の商品規格が ${rows.length} 件（1件のはず）`);
  const r = rows[0];
  return { 商品ID: r.product_id ?? "", 商品規格ID: r.class_id ?? "", 商品の公開: r.product_status ?? "", 規格の公開: r.class_status ?? "" };
}

/** 追加システム設定の入荷通知メールの許可の、DB の値（1=送信する・0=送信しない。行が無ければ null） */
export function 入荷通知メールの許可のDBの値(): string | null {
  return query(`select option_value from mtb_option where option_key = 'send_notification_arrival_mail'`)[0]?.option_value ?? null;
}

/** 【販売】在庫入荷通知のメールテンプレートの件数 */
export function 入荷通知のテンプレートの件数(): number {
  return Number(query(`select count(*) as n from dtb_mail_template where mail_key = 'eccube.mail.notification_of_arrival'`)[0].n);
}

/** 会員の状態（仮会員・本会員）の名前 */
export function 会員の状態(会員ID: string): string {
  return query(`select s.name from dtb_customer c join mtb_customer_status s on s.id = c.customer_status_id where c.id = $1::int`, [会員ID])[0]?.name ?? "";
}

/** いまの日本時間（「2026-12-07 17:00:00」の形） */
function いま(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
}

/**
 * 印つきの会員の、商品規格への入荷通知依頼を1件足す。通知済み（通知待ちでない）は削除日時のある依頼として足す
 * （入荷通知依頼一覧の「通知待ち」は削除日時の無い依頼の数・削除日時のある依頼は別の数。アプリの一覧と入荷通知の送信は削除日時の無い依頼だけを見る）。
 */
export function 規格の入荷通知依頼を足す(会員ID: string, 商品規格ID: string, 通知済み: boolean): { 依頼ID: string; プレイヤーID: string } {
  const プレイヤーID = プレイヤーIDを引く(会員ID);
  const t = いま();
  const n = 依頼を足す({ プレイヤーID, 商品規格ID, 依頼日時: t, 削除日時: 通知済み ? t : null });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の入荷通知依頼を足すはずが ${n} 行だった`);
  return { 依頼ID: 依頼IDを引く(プレイヤーID, { 商品規格ID }), プレイヤーID };
}

/** 依頼の削除日時（通知済み）の有無 */
export function 依頼が通知待ちか(依頼ID: string): boolean {
  return query(`select case when deleted_at is null then '1' else '0' end as pending from dtb_product_request where id = $1::int`, [依頼ID])[0]?.pending === "1";
}
