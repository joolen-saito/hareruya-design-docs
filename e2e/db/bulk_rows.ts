/**
 * 大量の行（1万件を超えるものなど）を、画面で作った E2E の行（ひな形）を写して DB の中で一度に足す・後で消すための共通の下ごしらえ
 * （依頼者の指示 2026-11-28「大量データは CSV の一括取込・DB の連番登録で作れるなら作る。印つきの行だけ・ケースの終わりに印つきで消す」）。
 *
 * - ひな形の行は画面で作った E2E の行（実行の印つきの名前を持つ）。写した行は、印の列（markColumn）にこの実行の印を含む値を必ず入れる。
 * - 書き込みは lib/db_write.ts の insertMarkedRowsBySelect・deleteMarkedRows だけを通す（件数と印を DB の中で確かめ、外れたら取り消す）。
 * - 表の列は、DB の列の一覧（参照だけ）から読み、主キーと上書きする列のほかは、ひな形の値をそのまま写す。
 * - 物理名は、このファイルと呼び出す db/<機能>.ts の SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { deleteMarkedRows, insertMarkedRowsBySelect } from "../lib/db_write";

const IDENT = /^[a-z_][a-z0-9_]*$/;

/** 表の列の名前（並び順）。参照だけ */
export function 表の列(表: string): string[] {
  if (!IDENT.test(表)) throw new Error(`表の名前「${表}」は使えない`);
  return query(
    "select column_name as c from information_schema.columns where table_schema = current_schema() and table_name = $1 order by ordinal_position",
    [表],
  ).map((r) => String(r.c));
}

/**
 * ひな形の行（主キー＝ひな形ID）を写して、件数だけ足す。上書きは「列 → SQL の式」（g.n が 1〜件数の連番。t. がひな形の行）。
 * 追加の結合（from に足す表と条件）を渡すと、連番の代わりにその行ごとに写す（例: アーキタイプごとにデッキを写す）。
 */
export function ひな形を写して足す(理由: string, a: {
  表: string; 主キー?: string; ひな形ID: string; 件数: number; 上書き: Record<string, string>; 印の列: string;
  /** 連番の代わりの行の出どころ（「cross join (...) x」など）。指定したときは件数と一致する行を返すこと */
  行の出どころ?: string; params?: (string | number)[];
}): number {
  const key = a.主キー ?? "id";
  const cols = 表の列(a.表).filter((c) => c !== key);
  for (const c of Object.keys(a.上書き)) if (!cols.includes(c)) throw new Error(`${理由}: 表 ${a.表} に列 ${c} が無い`);
  if (!(a.印の列 in a.上書き)) throw new Error(`${理由}: 印の列 ${a.印の列} を上書きしていない（写した行に実行の印が入らない）`);
  if (!/^\d+$/.test(a.ひな形ID)) throw new Error(`${理由}: ひな形の番号が数字でない（${a.ひな形ID}）`);
  const extra = a.params ?? [];
  const n1 = extra.length + 1, n2 = extra.length + 2;
  const sel = `select ${cols.map((c) => a.上書き[c] ?? `t.${c}`).join(", ")} from ${a.表} t `
    + (a.行の出どころ ?? `cross join generate_series(1, $${n2}::int) as g(n)`)
    + ` where t.${key} = $${n1}::int`;
  return insertMarkedRowsBySelect(理由, {
    table: a.表, columns: cols, select: sel, params: [...extra, a.ひな形ID, a.件数], markColumn: a.印の列, expected: a.件数,
  });
}

/** 印の列に、この実行の印を含む値（値）を持つ行を消す。消した件数を返す */
export function 印の行を消す(理由: string, 表: string, 印の列: string, 値: string, 上限: number): number {
  return deleteMarkedRows(理由, { table: 表, markColumn: 印の列, value: 値, max: 上限 });
}
