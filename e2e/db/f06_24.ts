/** F06-24 お問い合わせ履歴詳細のDB確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

/** お問い合わせ番号の記録（全項目を1つの文にしたもの）。無ければ null */
export function お問い合わせの記録(番号: string): string | null {
  const rows = query(`select row_to_json(c)::text as rec from dtb_contact c where c.id = $1::int`, [番号]);
  return rows.length === 0 ? null : rows[0].rec ?? null;
}

/** お問い合わせ番号のお問い合わせがあるか（参照だけ） */
export function お問い合わせがあるか(番号: string): boolean {
  return query("select 1 from dtb_contact where id = $1::int", [番号]).length > 0;
}

/**
 * 2026-11-30 追加: E2E が画面で送ったお問い合わせ（問い合わせメールが実行の印つきの試験会員のもの）の、画面で指定できない値を正本の値にする。
 * お問い合わせ日時（日本時間）と、電話番号・お問い合わせ詳細の未設定。lib/db_write.ts の窓口だけを通す（持ち主の確かめ: 番号と印つきのメールが両方当たる行）。
 */
export function お問い合わせの日時と未設定の項目を整える(番号: string, 印つきのメール: string, 日本時間: string): void {
  updateOwnRows("F06-24 お問い合わせ日時・電話番号・お問い合わせ詳細をシード表の値にする（画面で指定できない）", {
    table: "dtb_contact", key: "id", ids: [番号],
    set: { create_date: `${日本時間}:00+09`, phone_number: null, sub_subject_id: null },
    owner: { sql: "select id from dtb_contact where id = $1::int and email = $2", params: [番号, 印つきのメール] },
  });
}

/** お問い合わせの種別（件名）の日本語名・英語名（読むだけ） */
export function お問い合わせの種別名(番号: string): { 日本語: string; 英語: string } {
  const r = query(`select s.subject as ja, s.subject_en as en from dtb_contact c join mtb_contact_subject s on s.id = c.subject_id where c.id = $1::int`, [番号]);
  if (!r.length) throw new Error(`お問い合わせ番号 ${番号} の種別が読めない`);
  return { 日本語: String(r[0].ja ?? ""), 英語: String(r[0].en ?? "") };
}
