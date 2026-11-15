/**
 * 店舗を作らずに、使い回す店舗の表（lib/store_create_ban.ts）から、ケースが求める属性に合う店舗を選ぶ（依頼者 2026-11-15「店舗は作るのもう禁止」）。
 * - 選ぶのは店舗IDで決める（店名では決めない。名前は変えてよいと言われている）。
 * - 店名・支店URLは、選んだ店舗の「いまの値」を店舗の情報（DB の参照）から読む（表の店名は DB に届かないときの代わり）。
 * - 1つのケースの中で、別々の役割の店舗に同じ店舗を当てない（除く に、すでに当てた店舗IDを渡す）。
 * - 元からある店舗（ID 1〜31）は読むだけ。印つきのデータ（受注・在庫・買取）を足すのはよいが、店舗の設定は書き換えない。
 */
import { E2Eの店舗, 元からある店舗, 使い回す店舗 } from "./store_create_ban";
import { available, query } from "./db";

export type 店舗の要求 = {
  本店?: boolean; 公開?: boolean; 開店?: boolean; 売上集計?: boolean;
  /** すでに当てた店舗ID（同じ店舗を別の役割に当てない） */
  除く?: string[];
  /** 区分を指定する（既定は E2E の店舗を先に、足りなければ元からある店舗） */
  区分?: "E2E" | "元から";
};

/** 要求に合う店舗を、E2E の店舗（売上集計の対象外を先に）→元からある店舗の順で、先頭から選ぶ。合うものが無ければ undefined */
export function 店舗を探す(要求: 店舗の要求 = {}): 使い回す店舗 | undefined {
  const 並び: 使い回す店舗[] = [
    ...E2Eの店舗.filter((s) => s.売上集計 === false), ...E2Eの店舗.filter((s) => s.売上集計 === true),
    ...元からある店舗,
  ];
  const 除く = new Set(要求.除く ?? []);
  return 並び.find((s) =>
    !除く.has(s.id)
    && (要求.区分 === undefined || s.区分 === 要求.区分)
    && (要求.本店 === undefined || s.本店 === 要求.本店)
    && (要求.公開 === undefined || s.公開 === 要求.公開)
    && (要求.開店 === undefined || s.開店 === 要求.開店)
    && (要求.売上集計 === undefined || s.売上集計 === 要求.売上集計));
}

/** 要求に合う店舗を選ぶ。無ければ、店舗を作らずに止める（未判定になる） */
export function 店舗を選ぶ(要求: 店舗の要求 = {}, 役割 = "店舗"): 使い回す店舗 {
  const s = 店舗を探す(要求);
  if (!s) throw new Error(`店舗を作らない（依頼者 2026-11-15）: ${役割}に合う店舗が使い回す店舗の表に無い（要求 ${JSON.stringify(要求)}）`);
  return s;
}

/** 店舗IDを指定して取り出す（表に無い店舗は使わない） */
export function 店舗ID(id: string): 使い回す店舗 {
  const s = [...E2Eの店舗, ...元からある店舗].find((x) => x.id === id);
  if (!s) throw new Error(`店舗ID ${id} は使い回す店舗の表に無い（使ってよい店舗ではない）`);
  return s;
}

export type 店舗の実際 = { id: string; 店名: string; 支店URL: string; 本店: boolean };
const 控え = new Map<string, 店舗の実際>();

/** 選んだ店舗のいまの店名・支店URL を読む（参照だけ。実行の中で1回だけ読み、控える） */
export function 店舗の実際を読む(id: string): 店舗の実際 {
  const c = 控え.get(id);
  if (c) return c;
  const t = 店舗ID(id);
  if (!available) throw new Error(`店舗ID ${id}（${t.店名}）の支店URLを読めない（DB の参照ができない）`);
  const r = query(`select shop_name, html_class_name, is_main_shop from dtb_base_info where id = $1`, [id])[0];
  if (!r) throw new Error(`店舗ID ${id} が店舗の情報に無い`);
  const v: 店舗の実際 = { id, 店名: r.shop_name ?? t.店名, 支店URL: r.html_class_name ?? "", 本店: r.is_main_shop === "true" || r.is_main_shop === "t" };
  控え.set(id, v);
  return v;
}

/** 読み替えの文（reportSeedIssue に渡す） */
export function 読み替えの文(正本の店名: string, s: { id: string; 店名: string }, 理由 = ""): string {
  return `読み替え: 正本の店舗「${正本の店名}」は店舗「${s.店名}」（店舗ID ${s.id}）で表した（依頼者 2026-11-15「店舗は作るのもう禁止」${理由 ? `。${理由}` : ""}）`;
}
