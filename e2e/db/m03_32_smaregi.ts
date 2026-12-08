/**
 * M03-32 高額商品価格変更CSV登録のスマレジ連携のケース（spec/m03/m03-32-smaregi.spec.ts）の DB 確認（参照だけ）。
 * 規格の連携の処理（非同期処理）と、その処理がスマレジへ送った呼出の記録（アプリの API 呼出の記録）を読む。
 * 物理名（テーブル・カラム）はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

/** アプリのスマレジの呼出の記録の、いまの番号の最大 */
export function 呼出の番号の最大(): number {
  const r = query(`select coalesce(max(id), 0) as m from dtb_smaregi_platform_api_call_log`);
  return Number(r[0]?.m ?? 0);
}

export type 呼出 = { 番号: string; 処理: string; 送り方: string; 要求先: string; 中身: string; 応答: string };

/**
 * 商品規格の連携の処理（スマレジへの商品の登録・更新）がスマレジへ送った呼出（番号が「より後」のもの。古い順）。
 * 要求先は、開発環境のスマレジ（試験環境の契約）の URL の頭を、正本の書き方「https://api.smaregi.jp/{契約ID}」に置き換えて返す。
 */
export function 規格の呼出(商品規格ID: string, より後: number): 呼出[] {
  return query(
    `select l.id, l.operation, l.method, l.request_url, l.request_body, l.response_status
       from dtb_smaregi_platform_api_call_log l join dtb_messenger_job j on j.id = l.messenger_job_id
      where l.id > $2::bigint and j.message_class like '%SmaregiProductClassUpsertMessage' and j.payload_summary like $1 order by l.id`,
    [`productClassId=${商品規格ID} %`, String(より後)],
  ).map((r) => ({
    番号: String(r.id), 処理: r.operation ?? "", 送り方: r.method ?? "",
    要求先: (r.request_url ?? "").replace(/^https?:\/\/[^/]+\/[^/]+/, "https://api.smaregi.jp/{契約ID}"),
    中身: r.request_body ?? "", 応答: r.response_status ?? "",
  }));
}

/** 商品規格の、スマレジへの商品の登録・更新の非同期処理のうち、番号が「より後」のもの（古い順） */
export function 規格の連携ジョブ(商品規格ID: string, より後: number): { 番号: string; 状態: string; 失敗の理由: string }[] {
  return query(
    `select j.id, j.status, j.error_message from dtb_messenger_job j
      where j.id > $2::bigint and j.message_class like '%SmaregiProductClassUpsertMessage' and j.payload_summary like $1 order by j.id`,
    [`productClassId=${商品規格ID} %`, String(より後)],
  ).map((r) => ({ 番号: String(r.id), 状態: r.status ?? "", 失敗の理由: r.error_message ?? "" }));
}

/** 非同期処理の番号の、いまの最大 */
export function ジョブの番号の最大(): number {
  const r = query(`select coalesce(max(id), 0) as m from dtb_messenger_job`);
  return Number(r[0]?.m ?? 0);
}

/** 商品規格の高額商品コード・状態（カードの状態）・公開状態・廃止 */
export function 規格の属性(商品規格ID: string): { 高額商品コード: string; 状態: string; セール: boolean; 商品コード: string } {
  const r = query(
    `select pc.high_price_code, cc.code as condition_name, pc.sale_flg, pc.product_code
       from dtb_product_class pc left join mtb_card_condition cc on cc.id = pc.card_condition_id where pc.id = $1::int`, [商品規格ID]);
  if (r.length !== 1) throw new Error(`商品規格ID ${商品規格ID} が無い`);
  return { 高額商品コード: r[0].high_price_code ?? "", 状態: r[0].condition_name ?? "", セール: r[0].sale_flg === "true", 商品コード: r[0].product_code ?? "" };
}
