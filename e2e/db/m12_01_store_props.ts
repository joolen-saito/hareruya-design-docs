/**
 * M12-01・M12-02 の E2E の店舗の性質（公開・開店・売上集計の検索項目・表示順）を、ケースの間だけ DB で書き換えて元へ戻す（物理名はこのファイルの中だけ）。
 *
 * 画面（店舗登録）で書き換えると、E2E の店舗はショップカラーが空で、ブラウザの入力チェック（ショップカラー 必須）で送信できない
 * （2026-12-10 M12-01 009 で、書き換えも戻しも止まった）。親の決定 B（2026-12-10）で DB に切り替えた:
 * - 書き換えてよいのは lib/store_create_ban.ts の「E2E の店舗」の表にある店舗だけ（無ければ止める）。列は公開・開店・売上集計の検索項目・表示順だけ。
 *   ショップカラー・名前・更新日時などには触らない。
 * - 書き換える前の行（全部の列）を読んで控え、戻したあと読み直して全部の列（更新日時を含む）が控えと同じことを照合する。
 * - 書き込みは lib/db_write.ts の updateOwnRows（持ち主の確かめ＝E2E の店舗の店舗IDの並び）だけを通す。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";
import { E2Eの店舗 } from "../lib/store_create_ban";

export type 店舗の性質 = { 公開: boolean; 開店: boolean; 売上集計: boolean; 表示順: number };
/** 書き換える前の行（全部の列の JSON）と、そのうちの性質 */
export type 店舗の控え = { 店舗ID: string; 行: string; 性質: 店舗の性質 };

function E2Eの店舗か(店舗ID: string): void {
  if (!/^\d+$/.test(店舗ID) || !E2Eの店舗.some((s) => s.id === 店舗ID)) {
    throw new Error(`店舗ID ${店舗ID} は E2E の店舗の表（lib/store_create_ban.ts）に無い。性質を DB で書き換えない`);
  }
}

/** 店舗の行（全部の列）を読む（読むだけ） */
export function 店舗の行を読む(店舗ID: string): 店舗の控え {
  E2Eの店舗か(店舗ID);
  const r = query(
    `select row_to_json(b)::text as j, b.is_public_shop, b.is_open_shop, b.is_summary_target, b.rank from dtb_base_info b where b.id = $1::int`, [店舗ID]);
  if (r.length !== 1) throw new Error(`店舗ID ${店舗ID} の店舗が ${r.length} 件`);
  const t = (v: unknown) => v === true || v === "t" || v === "true";
  return {
    店舗ID, 行: String(r[0].j),
    性質: { 公開: t(r[0].is_public_shop), 開店: t(r[0].is_open_shop), 売上集計: t(r[0].is_summary_target), 表示順: Number(r[0].rank) },
  };
}

const 列: Record<keyof 店舗の性質, string> = { 公開: "is_public_shop", 開店: "is_open_shop", 売上集計: "is_summary_target", 表示順: "rank" };

/** E2E の店舗の性質（公開・開店・売上集計の検索項目・表示順）のうち、渡したものだけを書き換える */
export function 店舗の性質を書き換える(店舗ID: string, v: Partial<店舗の性質>, 何のため: string): void {
  E2Eの店舗か(店舗ID);
  const set: Record<string, string | number> = {};
  for (const [k, val] of Object.entries(v) as [keyof 店舗の性質, boolean | number][]) {
    if (!(k in 列)) throw new Error(`店舗の性質「${k}」は書き換えない（公開・開店・売上集計の検索項目・表示順だけ）`);
    if (k === "表示順") { if (!Number.isInteger(val)) throw new Error(`表示順「${val}」が整数でない`); set[列[k]] = val as number; }
    else set[列[k]] = val ? "true" : "false";
  }
  if (Object.keys(set).length === 0) return;
  updateOwnRows(何のため, {
    table: "dtb_base_info", key: "id", ids: [店舗ID], set,
    owner: { sql: "select b.id from dtb_base_info b where b.id = any (string_to_array($1, ',')::int[])", params: [E2Eの店舗.map((s) => s.id).join(",")] },
  });
}

/** 控えた性質へ戻す（4つの列をすべて控えの値にする） */
export function 店舗の性質を戻す(控え: 店舗の控え, 何のため: string): void {
  店舗の性質を書き換える(控え.店舗ID, 控え.性質, 何のため);
}

/** 今の行（全部の列）が控えと同じか */
export function 控えと同じか(控え: 店舗の控え): boolean {
  return 店舗の行を読む(控え.店舗ID).行 === 控え.行;
}
