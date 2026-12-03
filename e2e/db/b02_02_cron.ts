/**
 * B02-02 入荷通知キャンセルの DB 確認（参照だけ。書き込みはしない）。物理名はこのファイルの SQL の中にだけ書く。
 * 入荷通知依頼・商品・商品規格は、シードが画面で作った E2E の行（会員のメールアドレス・商品コードに実行の印）だけを読む。
 */
import { query } from "../lib/db";

export type 依頼の行 = {
  依頼ID: string; 商品規格ID: string; 商品ID: string; 言語ID: string; 会員ID: string;
  /** 削除日時（日本時間の文。空なら未設定） */
  削除日時: string;
  /** 削除日時のミリ秒（空なら null） */
  削除日時ms: number | null;
};

/** 入荷通知依頼の行（依頼IDの順） */
export function 依頼の行(依頼ID: string[]): 依頼の行[] {
  if (依頼ID.some((id) => !/^\d+$/.test(id))) throw new Error(`入荷通知依頼IDが数字でない: ${依頼ID.join(",")}`);
  return query(
    `select r.id, coalesce(r.product_class_id::text, '') as product_class_id, coalesce(r.product_id::text, '') as product_id,
            coalesce(r.language_id::text, '') as language_id, coalesce(p.customer_id::text, '') as customer_id,
            coalesce(to_char(r.deleted_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS.US'), '') as deleted_at,
            coalesce((extract(epoch from r.deleted_at) * 1000)::bigint::text, '') as deleted_ms
       from dtb_product_request r left join dtb_player p on p.id = r.player_id
      where r.id = any (string_to_array($1, ',')::int[]) order by r.id`, [依頼ID.join(",")],
  ).map((r) => ({
    依頼ID: r.id ?? "", 商品規格ID: r.product_class_id ?? "", 商品ID: r.product_id ?? "", 言語ID: r.language_id ?? "", 会員ID: r.customer_id ?? "",
    削除日時: r.deleted_at ?? "", 削除日時ms: r.deleted_ms ? Number(r.deleted_ms) : null,
  }));
}

/** 商品と商品規格の公開ステータス（1:公開 2:非公開 3:廃止 の名前）。行が無ければ null（削除された） */
export function 公開ステータス(商品ID: string, 商品規格ID: string): { 商品: string | null; 商品規格: string | null; 規格の商品ID: string | null } {
  const p = query(`select s.name from dtb_product p join mtb_product_status s on s.id = p.product_status_id where p.id = $1::int`, [商品ID])[0];
  const c = query(`select s.name, pc.product_id from dtb_product_class pc join mtb_product_status s on s.id = pc.product_status_id where pc.id = $1::int`, [商品規格ID])[0];
  return { 商品: p?.name ?? null, 商品規格: c?.name ?? null, 規格の商品ID: c?.product_id ?? null };
}

/** 言語「日本語」の言語ID（参照だけ） */
export function 日本語の言語ID(): string {
  const r = query(`select id from mtb_language where name_jp = '日本語' order by id`);
  if (r.length !== 1) throw new Error(`言語「日本語」が言語のマスタに ${r.length} 件`);
  return r[0].id ?? "";
}
