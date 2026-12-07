/**
 * M03-30 基準価格変更CSV登録のうち、スマレジ連携のケース（スマレジの試験環境を使う。依頼者決定 2026-11-24）の DB 確認と、
 * E2E が作った行への書き足し（lib/db_write.ts。E2E の行だけ）。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 書き足すのは、画面で作れない状態だけ:
 * - 商品の割引率・買取減額率を未設定にする（カード指定の「商品を登録」で割引率が必須のため、画面では「割引率設定なし」にできない。
 *   開発環境の割引率は、どれも SP・MP・HP の率が 1 未満）
 * - スマレジ連携フラグが無効で、基準価格が閾値（300円）以上の規格（画面で保存すると、シングルカードは閾値以上でフラグが自動で有効になり、
 *   手動で無効にしても保存のたびに有効に戻る）
 * 持ち主の確かめは「商品コード（実行の印つき）が当たる商品規格・商品」。
 */
import { count, query } from "../lib/db";
import { deleteOwnRows, Owner, updateOwnRows } from "../lib/db_write";

function 規格の持ち主(商品コード: string[]): Owner {
  return { sql: `select pc.id from dtb_product_class pc where pc.product_code = any(string_to_array($1, ','))`, params: [商品コード.join(",")] };
}
function 商品の持ち主(商品コード: string[]): Owner {
  return { sql: `select distinct pc.product_id from dtb_product_class pc where pc.product_code = any(string_to_array($1, ','))`, params: [商品コード.join(",")] };
}

// ---- 書き足し（E2E の行だけ） ----

/** 商品の割引率・買取減額率を未設定にする */
export function 割引率と買取減額率を外す(what: string, 商品ID: string, 商品コード: string[]): void {
  updateOwnRows(what, { table: "dtb_product", key: "id", ids: [商品ID], set: { discount_id: null, buy_discount_id: null }, owner: 商品の持ち主(商品コード) });
}

/** 商品規格の基準価格・販売価格を書き換える（スマレジ連携フラグは触らない） */
export function 基準価格と販売価格を書き足す(what: string, 規格: { 商品規格ID: string; 商品コード: string }, 基準価格: number): void {
  updateOwnRows(what, {
    table: "dtb_product_class", key: "id", ids: [規格.商品規格ID], set: { standard_price: 基準価格, price02: 基準価格 }, owner: 規格の持ち主([規格.商品コード]),
  });
}

/** 商品規格のスマレジ連携の呼出履歴を消す（準備で記録された分。E2E の規格の連携ジョブにぶら下がるものだけ） */
export function 呼出履歴を消す(what: string, 規格: { 商品規格ID: string; 商品コード: string }): number {
  const ids = query(
    `select l.id from dtb_smaregi_platform_api_call_log l join dtb_messenger_job j on j.id = l.messenger_job_id
      where j.message_class like '%SmaregiProductClassUpsertMessage' and j.payload_summary like $1`, [`productClassId=${規格.商品規格ID} %`]).map((r) => String(r.id));
  if (ids.length === 0) return 0;
  deleteOwnRows(what, {
    table: "dtb_smaregi_platform_api_call_log", key: "id", ids,
    owner: {
      sql: `select l.id from dtb_smaregi_platform_api_call_log l join dtb_messenger_job j on j.id = l.messenger_job_id
             join dtb_product_class pc on j.payload_summary like 'productClassId=' || pc.id || ' %' where pc.product_code = $1`,
      params: [規格.商品コード],
    },
  });
  return ids.length;
}

// ---- 確かめ（参照だけ） ----

export type 連携の状態 = { 基準価格: string; スマレジ連携フラグ: boolean; スマレジ商品コード: string; スマレジ商品ID: string; 部門: string };

/** 商品規格のスマレジ連携の状態 */
export function 連携の状態(商品規格ID: string): 連携の状態 {
  const r = query(
    `select pc.standard_price, pc.smaregi_alignment_flg, pc.smaregi_product_code, pc.smaregi_product_id, s.name as section_name
       from dtb_product_class pc left join mtb_section s on s.id = pc.section_id where pc.id = $1`, [商品規格ID]);
  if (r.length === 0) throw new Error(`商品規格ID ${商品規格ID} が無い`);
  return {
    基準価格: String(Number(r[0].standard_price)), スマレジ連携フラグ: r[0].smaregi_alignment_flg === "true",
    スマレジ商品コード: r[0].smaregi_product_code ?? "", スマレジ商品ID: r[0].smaregi_product_id ?? "", 部門: r[0].section_name ?? "",
  };
}

export type 連携ジョブ = { 番号: string; 状態: string; 失敗の理由: string };

/** 商品規格の、スマレジへの商品の登録・更新の非同期処理（古い順） */
export function 連携ジョブ(商品規格ID: string): 連携ジョブ[] {
  return query(
    `select j.id, j.status, j.error_message from dtb_messenger_job j
      where j.message_class like '%SmaregiProductClassUpsertMessage' and j.payload_summary like $1 order by j.id`, [`productClassId=${商品規格ID} %`],
  ).map((r) => ({ 番号: String(r.id), 状態: r.status ?? "", 失敗の理由: r.error_message ?? "" }));
}

export type 呼出 = { 番号: string; 処理: string; 応答: string };

/** 商品規格の連携ジョブにぶら下がる、スマレジ連携のAPI呼出履歴（古い順） */
export function 呼出履歴(商品規格ID: string): 呼出[] {
  return query(
    `select l.id, l.operation, l.response_status from dtb_smaregi_platform_api_call_log l join dtb_messenger_job j on j.id = l.messenger_job_id
      where j.message_class like '%SmaregiProductClassUpsertMessage' and j.payload_summary like $1 order by l.id`, [`productClassId=${商品規格ID} %`],
  ).map((r) => ({ 番号: String(r.id), 処理: r.operation ?? "", 応答: r.response_status ?? "" }));
}

/** 環境全体の、待機中・実行中の非同期処理の件数（ほかの人の処理も含む。参考） */
export function 待機中と実行中の件数(): number {
  return count(`select id from dtb_messenger_job where status in ('pending','processing')`);
}

/** 商品の割引率・買取減額率の設定（空なら未設定） */
export function 割引率の設定(商品ID: string): { 割引率: string; 買取減額率: string } {
  const r = query(`select p.discount_id, p.buy_discount_id from dtb_product p where p.id = $1`, [商品ID]);
  return { 割引率: r[0]?.discount_id ?? "", 買取減額率: r[0]?.buy_discount_id ?? "" };
}
