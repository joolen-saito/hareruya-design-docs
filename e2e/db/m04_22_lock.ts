/**
 * M04-22-024 の「DBセッションBで在庫を更新ロックし、トランザクションを未確定にする」（2026-12-01）。
 * ロックするのは、この実行の印を含む商品コードの商品規格の在庫の行だけ（lib/db_lock.ts）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { E2Eの行をロックしたまま持つ, 持っているロック } from "../lib/db_lock";
import { RUN_MARK } from "../lib/run_marker";

/** 在庫IDの在庫の行（印つきの商品の在庫に限る）を、別の接続で更新ロックしたまま持つ */
export function 在庫の行をロックしたまま持つ(what: string, 在庫ID: string): Promise<持っているロック> {
  return E2Eの行をロックしたまま持つ(what, {
    table: "dtb_product_stock", key: "id", ids: [在庫ID],
    owner: {
      sql: `select ps.id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id where ps.id = $1::int and position($2 in pc.product_code) > 0`,
      params: [在庫ID, RUN_MARK],
    },
    timeoutSec: 600,
  });
}
