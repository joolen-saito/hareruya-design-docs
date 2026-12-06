/**
 * B08-04 必須項目が空欄の会員発生通知（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E がフロント本店の会員登録で作った印つきの会員の都道府県・電話番号・住所1・住所2の列だけ
 * （db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口。依頼者 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 書く理由（画面だけでは作れないもの）: 都道府県・電話番号・住所1・住所2は、会員登録・会員編集の画面で必須のため空にして保存できない
 * （シード表「画面で指定できないためDBへ直接設定する」。住所3・国・郵便番号は画面＝管理画面の会員編集で作る）。
 * 追加システム設定（必須項目が空欄である会員送信メールアドレス）・店舗基本情報・ほかの方の会員は読むだけ。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

/** 空にできる項目（会員の列）。名前・メールアドレスは DB で必須なので空にしない */
export type B0804の項目 = "国" | "都道府県" | "電話番号1" | "電話番号2" | "電話番号3" | "住所1" | "住所2" | "住所3" | "郵便番号";
const 列: Record<B0804の項目, string> = {
  国: "country_id", 都道府県: "pref_id", 電話番号1: "tel01", 電話番号2: "tel02", 電話番号3: "tel03",
  住所1: "addr01", 住所2: "addr02", 住所3: "addr03", 郵便番号: "postal_code",
};

const 会員の確かめ = (会員ID: string, 印: string) => ({
  対象の確かめ: `select c.id as 会員ID, c.email as メール from dtb_customer c where c.id = $1::int and c.email like $2`,
  確かめのparams: [会員ID, `%${印}%`] as (string | number)[],
  印,
});

/** 印つきの会員の項目を未設定（NULL）にする（画面は必須項目を空にして保存できない） */
export function B0804の項目を空にする(会員ID: string, 印: string, 項目: B0804の項目[]): void {
  if (項目.length === 0) return;
  const set = 項目.map((k) => `${列[k]} = null`).join(", ");
  const n = writeTestData({
    理由: `B08-04: 印つきの会員の ${項目.join("・")} を未設定（NULL）にする（画面は必須項目を空にして保存できない）`,
    sql: `update dtb_customer set ${set} where id = $1::int`,
    params: [会員ID],
    ...会員の確かめ(会員ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`会員ID ${会員ID} の ${項目.join("・")} を空にできなかった（${n} 行）`);
}

export type B0804の会員の行 = {
  会員ID: string; 国: string; 都道府県: string; 姓: string; 名: string; 電話番号1: string; 電話番号2: string; 電話番号3: string;
  メール: string; 住所1: string; 住所2: string; 住所3: string; 郵便番号: string; 削除フラグ: string; 更新日時: string;
};

/** 会員の今の値（読むだけ。未設定は「（NULL）」） */
export function B0804の会員の行(会員IDs: string[]): B0804の会員の行[] {
  if (会員IDs.length === 0) return [];
  const N = (c: string) => `coalesce(${c}::text, '（NULL）')`;
  return query(
    `select c.id::text as id, ${N("co.name")} as co, ${N("p.name")} as pref, ${N("c.name01")} as n1, ${N("c.name02")} as n2,
            ${N("c.tel01")} as t1, ${N("c.tel02")} as t2, ${N("c.tel03")} as t3, ${N("c.email")} as em,
            ${N("c.addr01")} as a1, ${N("c.addr02")} as a2, ${N("c.addr03")} as a3, ${N("c.postal_code")} as pc, c.del_flg::text as del,
            to_char(c.update_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as ud
       from dtb_customer c left join mtb_country co on co.id = c.country_id left join mtb_pref p on p.id = c.pref_id
      where c.id = any(string_to_array($1, ',')::int[]) order by c.id`, [会員IDs.join(",")],
  ).map((r) => ({
    会員ID: r.id ?? "", 国: r.co ?? "", 都道府県: r.pref ?? "", 姓: r.n1 ?? "", 名: r.n2 ?? "", 電話番号1: r.t1 ?? "", 電話番号2: r.t2 ?? "", 電話番号3: r.t3 ?? "",
    メール: r.em ?? "", 住所1: r.a1 ?? "", 住所2: r.a2 ?? "", 住所3: r.a3 ?? "", 郵便番号: r.pc ?? "", 削除フラグ: r.del ?? "", 更新日時: r.ud ?? "",
  }));
}

/** 追加システム設定「必須項目が空欄である会員送信メールアドレス」（アプリは値をそのまま1つの宛先にする）。画面・記録には出さない */
export function B0804の通知先(): string {
  return (query(`select option_value from mtb_option where option_key = 'check_bric_mail_address'`)[0]?.option_value ?? "").trim();
}
