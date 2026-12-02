/**
 * F06-04 パスワード再発行のシードの、画面で作れない部分を DB で整える書き込み（依頼者の承認 2026-11-10「印つきデータは何でも」）。
 * 物理名はこのファイルの SQL の中にだけ書く。書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口を通す） を通す（1文・印の確かめ・行数の上限・ログ）。
 * 書く先は、E2E が画面で作った「実行の印つき」の会員（メールアドレスに実行の印が入っている）だけ。
 */
import { writeTestData } from "./write_adapter";
import { RUN_MARK } from "../lib/run_marker";

function 確かめ(メール: string) {
  return {
    対象の確かめ: "select id, email from dtb_customer where email = $1 and email like $2",
    確かめのparams: [メール, `%${RUN_MARK}%`],
    印: RUN_MARK,
  };
}

function 一行(n: number, 何: string): void {
  if (n !== 1) throw new Error(`${何}: 書き換えた行が ${n} 行（1行のはず）`);
}

/** リセットキーの有効期限を書き換える（画面では、発行時刻の24時間後より前にできない） */
export function 有効期限を設定する(メール: string, 日時: string): void {
  一行(writeTestData({
    理由: `会員 ${メール} のリセットキーの有効期限を ${日時} に設定する`,
    sql: "update dtb_customer set reset_expire = $2 where email = $1",
    params: [メール, 日時], ...確かめ(メール), 最大行数: 1,
  }), "有効期限の設定");
}

/**
 * 会員を退会済みにする（画面の退会はメールアドレスをダミーに替えるので、元のメールアドレスのまま退会済みの会員は画面で作れない）。
 * ステータスを「退会」（ID 3）にして削除フラグを有効にする。開発環境のステータスのマスタに「退会」の行が無いときは（2026-11-27 の流しで、
 * 参照先の行が無いという誤りで止まった）、ステータスは変えず削除フラグだけを有効にする（退会は削除フラグで表す）。どちらにしたかを返す。
 */
export function 退会済みにする(メール: string): "ステータスと削除フラグ" | "削除フラグだけ" {
  try {
    一行(writeTestData({
      理由: `会員 ${メール} を退会済みにする`,
      sql: "update dtb_customer set customer_status_id = 3, del_flg = 1 where email = $1",
      params: [メール], ...確かめ(メール), 最大行数: 1,
    }), "退会済みの設定");
    return "ステータスと削除フラグ";
  } catch (e) {
    if (!/mtb_customer_status|customer_status_id|外部キー|foreign key/i.test(String((e as Error)?.message ?? e))) throw e;
  }
  一行(writeTestData({
    理由: `会員 ${メール} を退会済みにする（ステータスのマスタに「退会」の行が無いので、削除フラグだけ）`,
    sql: "update dtb_customer set del_flg = 1 where email = $1",
    params: [メール], ...確かめ(メール), 最大行数: 1,
  }), "退会済みの設定（削除フラグだけ）");
  return "削除フラグだけ";
}

/** 仮会員にリセットキーと有効期限を設定する（画面の再発行は、仮会員にはリセットキーを発行しない） */
export function リセットキーを設定する(メール: string, キー: string, 有効期限: string): void {
  一行(writeTestData({
    理由: `会員 ${メール} にリセットキーと有効期限 ${有効期限} を設定する`,
    sql: "update dtb_customer set reset_key = $2, reset_expire = $3 where email = $1",
    params: [メール, キー, 有効期限], ...確かめ(メール), 最大行数: 1,
  }), "リセットキーの設定");
}

/** 会員のメールアドレスを書き換える（@ の無い形式不正のメールアドレスは画面で登録できない）。書き換え後の値にも実行の印が入る */
export function メールアドレスを替える(メール: string, 新しいメール: string): void {
  if (!新しいメール.includes(RUN_MARK)) throw new Error(`書き換え後のメールアドレス ${新しいメール} に実行の印が無い`);
  一行(writeTestData({
    理由: `会員 ${メール} のメールアドレスを ${新しいメール} に書き換える`,
    sql: "update dtb_customer set email = $2 where email = $1",
    params: [メール, 新しいメール], ...確かめ(メール), 最大行数: 1,
  }), "メールアドレスの書き換え");
}
