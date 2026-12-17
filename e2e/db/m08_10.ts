/** M08-10 オンライン本人確認のDB確認・書き足し。物理名はこのファイルの SQL の中にだけ書く。 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { deleteOwnRows, updateOwnRows } from "../lib/db_write";
import { writeTestData } from "./write_adapter";

/** 本人確認ステータスの選択肢の名前（番号の順） */
export function 本人確認ステータスの名前(): string[] {
  return query(`select name_jp as v from mtb_identity_confirm_status order by id`).map((r) => String(r.v));
}

/** 会員に紐付く選手情報の番号（無ければ null） */
export function 選手情報の番号(会員ID: string): string | null {
  return query(`select id::text as v from dtb_player where customer_id = $1::int`, [会員ID])[0]?.v ?? null;
}

/** 印つきの会員に紐付く選手情報を消す（ケース028「選手情報が無い状態」。E2E が作った会員の行だけ） */
export function 選手情報を消す(会員ID: string): void {
  const id = 選手情報の番号(会員ID);
  if (!id) throw new Error(`会員ID ${会員ID} に紐付く選手情報が無い`);
  writeTestData({
    理由: "会員に選手情報が無い状態を作る（ケース M08-10-028 の手順3。実行の印つきの会員の選手情報だけ）",
    sql: `delete from dtb_player where id = $1::int`,
    params: [id],
    対象の確かめ: `select c.email as メール from dtb_player p join dtb_customer c on c.id = p.customer_id where p.id = $1::int and c.id = $2::int and c.email like $3`,
    確かめのparams: [id, 会員ID, `%${RUN_MARK}%`],
    印: RUN_MARK,
    最大行数: 1,
  });
}

const 会員の持ち主 = (): { sql: string; params: string[] } => ({
  sql: `select p.id from dtb_player p join dtb_customer c on c.id = p.customer_id where c.email like $1`,
  params: [`%${RUN_MARK}%`],
});

/** 会員の選手情報を「未確認」へ戻す（画面から身分証を申請すると「確認中」になるため。E2E の印つきの会員の選手情報だけ） */
export function 本人確認ステータスを未確認へ戻す(会員ID: string): void {
  const id = 選手情報の番号(会員ID);
  if (!id) throw new Error(`会員ID ${会員ID} に紐付く選手情報が無い`);
  updateOwnRows(`会員ID ${会員ID} の本人確認ステータスを未確認へ戻す（S-M08-10 身分証画像つきの会員）`, {
    table: "dtb_player", key: "id", ids: [id], set: { identity_confirm_status_id: 1 }, owner: 会員の持ち主(),
  });
}

/** 会員の身分証画像（画像種別の順）。種別は 1=本人の顔写真・2=表・3=裏・4=斜め */
export function 身分証画像の記録(会員ID: string): { 画像ID: string; 画像種別: string; キー: string }[] {
  return query(
    `select g.id::text as id, g.identification_image_type_id::text as typ, g.url from dtb_identification_image g
       join dtb_player p on p.id = g.player_id where p.customer_id = $1::int order by g.identification_image_type_id, g.id`, [会員ID],
  ).map((r) => ({ 画像ID: String(r.id), 画像種別: String(r.typ), キー: String(r.url) }));
}

/** 会員の本人の顔写真の画像情報を消す（ケース007・009「顔写真が0件」。E2E の印つきの会員の画像情報だけ。保管先の画像はそのまま） */
export function 顔写真の画像情報を消す(会員ID: string): void {
  const ids = 身分証画像の記録(会員ID).filter((g) => g.画像種別 === "1").map((g) => g.画像ID);
  if (ids.length === 0) throw new Error(`会員ID ${会員ID} に本人の顔写真の画像情報が無い`);
  deleteOwnRows(`会員ID ${会員ID} の本人の顔写真の画像情報を消す（S-M08-10-FACE-MISSING-READ）`, {
    table: "dtb_identification_image", key: "id", ids,
    owner: { sql: `select g.id from dtb_identification_image g join dtb_player p on p.id = g.player_id join dtb_customer c on c.id = p.customer_id where c.email like $1`, params: [`%${RUN_MARK}%`] },
  });
}
