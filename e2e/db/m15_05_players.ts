/**
 * M15-05 デッキ編集のプレイヤー検索（200件）のシードが、プレイヤーを足す・片付ける DB 書き込み（依頼者決定 2026-11-10「足してよい」）。
 * 物理名はこのファイルの SQL の中にだけ書く。プレイヤーは管理画面に登録する画面が無く、フロントの会員情報登録を200回くり返すことになるため DB へ直接足す
 * （シード表も同じ定め）。足す行の名字(日)に実行の印を付ける。ケースの終わりに、同じ印の行だけを削除する。
 */
import { query } from "../lib/db";
import { deleteOwnRows, insertMarkedRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 名字(日)が 名字 で、メールアドレスが1件ずつ違うプレイヤーを n 件足し、振られたプレイヤーIDを返す */
export function プレイヤーを足す(理由: string, 名字: string, n: number): string[] {
  if (!名字.includes(RUN_MARK)) throw new Error(`${理由}: 名字「${名字}」に実行の印が無い`);
  const now = new Date().toISOString();
  const rows = Array.from({ length: n }, (_, i) => ({
    email: `m1505-124-${String(i + 1).padStart(3, "0")}-${RUN_MARK.toLowerCase()}@example.test`, last_name_jp: 名字,
    customer_group_id: 1, identity_confirm_status_id: 1, mail_magazine_flg: "false", point: 0, create_date: now, update_date: now,
  }));
  return insertMarkedRows(理由, { table: "dtb_player", key: "id", markColumn: "last_name_jp", rows });
}

/** 名字(日)が 名字 の（実行の印つきの）プレイヤーの数 */
export function プレイヤーの数(名字: string): number {
  return Number(query("select count(*) as n from dtb_player where last_name_jp = $1", [名字])[0].n);
}

/** 名字(日)が 名字 の（実行の印つきの）プレイヤーを削除する */
export function プレイヤーを削除する(理由: string, 名字: string): void {
  if (!名字.includes(RUN_MARK)) throw new Error(`${理由}: 名字「${名字}」に実行の印が無い`);
  const ids = query("select id::text as id from dtb_player where last_name_jp = $1 order by id", [名字]).map((r) => String(r.id));
  for (let i = 0; i < ids.length; i += 200) {
    deleteOwnRows(理由, { table: "dtb_player", key: "id", ids: ids.slice(i, i + 200), owner: { sql: "select id from dtb_player where last_name_jp = $1", params: [名字] } });
  }
}
