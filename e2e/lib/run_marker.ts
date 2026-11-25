/**
 * 決め打ちの識別の値（商品コード・商品名など）に付ける「実行ごとの印」（依頼者決定 2026-10-28「案Aで進めて」）。
 *
 * - 正本（シード表・ケース）が決め打ちにしている値で商品などを作ると、同じDBで流し直したときに前の実行の残りに当たり、
 *   シードが止まる（商品は在庫の記録が付くと画面から消せない）。E2E では、値の末尾に実行ごとの印を付けて作り、
 *   ケースの事前準備・手順・期待結果の同じ値も、同じ印を付けた値として読む。正本の文は変えない。
 * - 印は1回の実行（Playwright のプロセス）の中では同じ。共有シードの控えた番号もプロセスの中だけで持ち回すので食い違わない。
 *   （プロセスをまたいで使い回す共有シード（lib/seeds.ts の「回の中の使い回し」）は、実行ごとの印を使わないものだけ。印はプロセスごとに変わるため）
 * - ケースが値そのものの書式・文字数・重複を確かめるときは使わない（そのケースは正本の値のまま）。
 * - どの値にどの印を付けたかは、エビデンスの「控えた番号」に「実行の印: 正本の値」→ 実際の値 として残す（lib/case.ts）。
 * - 案と範囲: e2e/review/proposal_fixed_codes_2026-10-28.md
 */

/** この実行の印（E2E_RUN_MARK で与えれば、それを使う。調べるときに同じ値で流し直すため） */
export const RUN_MARK = (process.env.E2E_RUN_MARK || Date.now().toString(36).toUpperCase()).replace(/[^0-9A-Z]/gi, "");

const used = new Map<string, string>();

/** 正本の値に実行の印を付けた値（同じ正本の値には、いつも同じ値を返す） */
export function rc(value: string): string {
  const actual = `${value}-${RUN_MARK}`;
  used.set(value, actual);
  return actual;
}

/**
 * 実行をまたいで使い回す値に付ける、決まった印（依頼者決定 2026-11-11「シードの使い回しを進めて」）。
 * 試験管理者のように、作ると残り続け、毎回作ると一覧が膨らんで遅くなるもの（開発環境のメンバーは2日で約660人増え、メンバー一覧を開くのに1回30秒）に使う。
 * 実行ごとの印と同じく、開発環境にある手動テスト用の同じ値とは重ならない。1度だけ作り、2回目からは「あれば確かめて使う」作り方で使い回す。
 */
export const FIXED_MARK = "E2E";

/** 正本の値に、実行をまたいで使い回す決まった印を付けた値 */
export function rcFixed(value: string): string {
  const actual = `${value}-${FIXED_MARK}`;
  used.set(value, actual);
  return actual;
}

/** 実際の値から印（実行ごとの印・決まった印）を外して正本の値に戻す（印の無い値はそのまま） */
export function unrc(value: string): string {
  if (value.endsWith(`-${RUN_MARK}`)) return value.slice(0, -(RUN_MARK.length + 1));
  if (value.toUpperCase().endsWith(`-${FIXED_MARK}`)) return value.slice(0, -(FIXED_MARK.length + 1));
  return value;
}

/** 文の中の印つきの値を、正本の値に戻す（画面の文と、正本の文を並べて見せるため） */
export function unrcText(text: string): string {
  return text.split(`-${RUN_MARK}`).join("").replace(new RegExp(`-${FIXED_MARK}(?![0-9A-Za-z])`, "gi"), "");
}

/** 印を付けた値のうち、文 text に正本の値が出てくるもの（エビデンスに残す対応） */
export function markedIn(text: string): [string, string][] {
  return [...used.entries()].filter(([v]) => text.includes(v));
}

/** 印を付けた値の対応のすべて（共有シードをプロセスをまたいで使い回すとき、作り方が付けた分を控えるため。lib/seeds.ts） */
export function markedAll(): [string, string][] {
  return [...used.entries()];
}

/** 前のプロセスが控えた対応を戻す（エビデンスの「実行の印」が欠けないように。このプロセスで付けたものは上書きしない） */
export function restoreMarked(entries: Iterable<[string, string]>): void {
  for (const [v, a] of entries) if (!used.has(v)) used.set(v, a);
}
