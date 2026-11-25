/**
 * F06-17 大会デッキ登録の、画面で作れない前提・手順を DB で整える（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）と確かめの照会。物理名は SQL の中だけ。
 * - 選手の DCI ナンバー: 会員の画面に欄が無い。E2E が作った会員（実行の印つきのメール）の選手の行だけに書く。
 * - 選手情報を持たない会員・手順の「DBでログイン会員に紐づく選手情報を削除する」: E2E の会員の選手の行から、会員との紐づけを外す（行は消さない）。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

const 選手の持ち主 = (メール: string) => ({ sql: "select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", params: [メール] });
const 選手 = (メール: string): string[] => query("select p.id::text as id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email = $1", [メール]).map((r) => String(r.id));

export function 選手のDCIナンバーを書く(what: string, メール: string, 値: string): void {
  const ids = 選手(メール);
  if (ids.length !== 1) throw new Error(`${what}: 会員 ${メール} の選手が ${ids.length} 人（1人のはず）`);
  updateOwnRows(what, { table: "dtb_player", key: "id", ids, set: { dci_no: 値 }, owner: 選手の持ち主(メール) });
}

export function 会員から選手を外す(what: string, メール: string): void {
  const ids = 選手(メール);
  if (ids.length === 0) throw new Error(`${what}: 会員 ${メール} の選手が無い`);
  updateOwnRows(what, { table: "dtb_player", key: "id", ids, set: { customer_id: null }, owner: 選手の持ち主(メール) });
}

/** デッキの DCI ナンバー（無ければ空） */
export function デッキのDCIナンバー(デッキID: string): string {
  return String(query("select coalesce(dci_no, '') as d from dtb_deck where id = $1::int", [デッキID])[0]?.d ?? "");
}

/** 日程（イベント詳細）のデッキの件数（削除済みを除く） */
export function 日程のデッキの件数(日程ID: string): number {
  return Number(query("select count(*)::text as n from dtb_deck where event_detail_id = $1::int and deleted_at is null", [日程ID])[0]?.n ?? 0);
}

// ---- 2026-11-16 追加（011・013）。E2E が作った大会（実行の印つきのイベント名）の行だけ ----
import { deleteOwnRows } from "../lib/db_write";

const イベントの持ち主 = (イベント名: string) => ({ sql: "select e.id from dtb_event e where e.name_jp = $1", params: [イベント名] });

/** 大会（イベント）の利用可能フォーマットの関連を、全部外す（0件にする）。1件だけ関連づけた大会に使う */
export function イベントの利用可能フォーマットを外す(what: string, イベントID: string, イベント名: string): void {
  const n = Number(query("select count(*)::text as n from dtb_event_format where event_id = $1::int", [イベントID])[0]?.n ?? 0);
  if (n !== 1) throw new Error(`${what}: イベント ${イベントID} の利用可能フォーマットの関連が ${n} 件（1件のはず）`);
  deleteOwnRows(what, { table: "dtb_event_format", key: "event_id", ids: [イベントID], owner: イベントの持ち主(イベント名) });
}

/** 日程（イベント詳細）のデッキ登録期限を書く（デッキ登録なしの日程にも期限を入れる）。値は「2099-12-31 23:59:00+09」の形 */
export function 日程のデッキ登録期限を書く(what: string, 日程ID: string, イベント名: string, 値: string): void {
  updateOwnRows(what, {
    table: "dtb_event_detail", key: "id", ids: [日程ID], set: { deck_regist_deadline: 値 },
    owner: { sql: "select d.id from dtb_event_detail d join dtb_event e on e.id = d.event_id where e.name_jp = $1", params: [イベント名] },
  });
}

/** 日程のデッキ登録フラグと期限（確認用） */
export function 日程のデッキ登録の設定(日程ID: string): { フラグ: string; 期限: string } {
  const r = query(`select deck_regist_flg::text as f, to_char(deck_regist_deadline at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') as d from dtb_event_detail where id = $1::int`, [日程ID])[0];
  return { フラグ: String(r?.f ?? ""), 期限: String(r?.d ?? "") };
}
