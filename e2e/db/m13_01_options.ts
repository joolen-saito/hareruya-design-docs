/** M13-01 イベント一覧の選択肢と比べる、登録済みのマスタ（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 削除されていないフォーマットのフォーマット名(日)（IDの順） */
export function 登録済みのフォーマット名(): string[] {
  return query(`select name_jp from mtb_format where deleted_at is null order by id`).map((r) => String(r.name_jp));
}

/** 登録済みの店舗の店名（IDの順） */
export function 登録済みの店名(): string[] {
  return query(`select coalesce(shop_name, '') as n from dtb_base_info order by id`).map((r) => String(r.n));
}
