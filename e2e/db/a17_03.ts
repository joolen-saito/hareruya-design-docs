/**
 * A17-03 PointGranterAPI連携 のシードと確かめの DB（2026-12-04）。物理名はこのファイルの SQL の中にだけ書く。
 * 書くのは、E2E が登録した試験会員（メール a1703-member-<番号>-e2e@example.test）のプレイヤーとポイント履歴だけ（lib/db_write.ts の持ち主の確かめ）。
 */
import { query } from "../lib/db";
import { deleteOwnRows, Owner, updateOwnRows } from "../lib/db_write";

/** E2E の試験会員のメール（A17-03 のもの）だけを持ち主とする */
const 持ち主の形 = "^a1703-member-[0-9]{3}-e2e@example\\.test$";
const 自分のプレイヤー: Owner = {
  sql: "select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email ~ $1", params: [持ち主の形],
};
const 自分のポイント履歴: Owner = {
  sql: "select h.id from dtb_point_history h join dtb_customer c on c.id = h.customer_id where c.email ~ $1", params: [持ち主の形],
};

export type プレイヤーの値 = { 会員ID: string; プレイヤーID: string; スマレジID: string; 保有ポイント: number; 履歴件数: number };

/** 会員のメールから、会員・プレイヤー（削除されていない1件）・保有ポイント・ポイント履歴の件数を読む（無ければ null） */
export function プレイヤーを読む(メール: string): プレイヤーの値 | null {
  const r = query(
    `select c.id::text as cid, p.id::text as pid, coalesce(p.smaregi_id::text, '') as sm, coalesce(p.point, 0)::text as pt,
       (select count(*) from dtb_point_history h where h.customer_id = c.id)::text as n
     from dtb_customer c join dtb_player p on p.customer_id = c.id and p.deleted_at is null where c.email = $1 order by p.id`, [メール],
  );
  if (r.length > 1) throw new Error(`会員 ${メール} のプレイヤーが ${r.length} 件ある（1件のはず）`);
  return r.length ? { 会員ID: String(r[0].cid), プレイヤーID: String(r[0].pid), スマレジID: String(r[0].sm), 保有ポイント: Number(r[0].pt), 履歴件数: Number(r[0].n) } : null;
}

/** スマレジIDが同じプレイヤーの数（読み替えた customerId がこの会員だけを指すかの確かめ） */
export function スマレジIDのプレイヤーの数(スマレジID: string): number {
  return Number(query("select count(*)::text as n from dtb_player where smaregi_id::text = $1 and deleted_at is null", [スマレジID])[0]?.n ?? 0);
}

/** 保有ポイントとポイント履歴0件を前提の値にする（E2E の会員の行だけ）。書いたことの説明を返す */
export function 前提にする(what: string, メール: string, ポイント: number): string[] {
  const p = プレイヤーを読む(メール);
  if (!p) throw new Error(`${what}: 会員 ${メール} のプレイヤーが無い`);
  const done: string[] = [];
  const h = query(`select h.id::text as id from dtb_point_history h where h.customer_id = $1::int`, [p.会員ID]).map((x) => String(x.id));
  if (h.length) {
    deleteOwnRows(`${what}: ポイント履歴を消す`, { table: "dtb_point_history", key: "id", ids: h, owner: 自分のポイント履歴 });
    done.push(`ポイント履歴 ${h.length} 件を消した`);
  }
  if (p.保有ポイント !== ポイント) {
    updateOwnRows(`${what}: 保有ポイント`, { table: "dtb_player", key: "id", ids: [p.プレイヤーID], set: { point: ポイント }, owner: 自分のプレイヤー });
    done.push(`保有ポイントを ${p.保有ポイント} から ${ポイント} にした`);
  }
  return done;
}

/** ポイント種別ID の名前（無ければ空） */
export function ポイント種別の名前(ID: number): string {
  return String(query("select name from mtb_point_type where id = $1::int", [String(ID)])[0]?.name ?? "");
}
