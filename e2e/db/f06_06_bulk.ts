/**
 * F06-06 購入履歴一覧の、注文の件数が多い会員（11件・51件・12001件）の注文を DB で足す・消す
 * （依頼者の方針 2026-12-01「E2E のコードからの DB 直接書き込みは実装してよい。実行の印つきの行だけ」）。
 *
 * - 基の注文1件は画面（会員がフロントで注文し、管理画面で入金済みにする）で作る。残りは基の注文を写して足す。
 * - 11件・51件: db/m05_01_order_write.ts の 受注を複製する（基の注文の明細の商品コードの実行の印で持ち主を確かめる）で1件ずつ写す。
 *   注文番号は基の注文番号に「-01」などを付けた値（11文字まで）。写した注文は基の注文より注文IDが大きい（基が最小）。
 * - 12001件: 基の注文を DB の中で連番で写す（db/bulk_rows.ts・lib/db_write.ts の insertMarkedRowsBySelect・insertChildRowsBySelect）。
 *   写した注文のショップ用メモにこの実行の印つきの目印を入れ、配送先・明細はその目印の注文の子として写す。ケースの終わりに目印の行だけを消す。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { deleteMarkedTreeInChunks, insertChildRowsBySelect } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { ひな形を写して足す, 表の列 } from "./bulk_rows";
import { 写した受注の子 } from "./m05_01_max012";
import { 受注を複製する } from "./m05_01_order_write";

/** 基の注文を (件数) 件写す。注文番号は「基の注文番号の末尾8文字-2桁の連番」。写した注文の (注文番号, 注文ID) を写した順に返す */
export function 注文を写して足す(基の受注ID: string, 基の注文番号: string, 件数: number): { 番号: string; ID: string }[] {
  if (件数 > 99) throw new Error(`1件ずつ写すのは99件まで（${件数}）`);
  const 頭 = 基の注文番号.slice(-8);
  const out: { 番号: string; ID: string }[] = [];
  for (let i = 1; i <= 件数; i++) {
    const 番号 = `${頭}-${String(i).padStart(2, "0")}`;
    out.push({ 番号, ID: 受注を複製する(基の受注ID, 番号) });
  }
  return out;
}

const 親 = { table: "dtb_order", key: "id", markColumn: "note" };

/** 写した注文に付ける目印（実行の印つき） */
export const 大量の注文の目印 = (n: string): string => `F0606-${n}-${RUN_MARK}`;

/**
 * 基の注文を DB の中で (件数) 件写し、配送先と明細も写す。注文番号は「Q＋5桁の連番＋実行の印の末尾5文字」（11文字）。
 * 写した注文の件数を返す。
 */
export function 注文を連番で写して足す(基の受注ID: string, 件数: number, 目印: string): number {
  if (!目印.includes(RUN_MARK)) throw new Error(`目印「${目印}」に実行の印が無い`);
  const 尾 = RUN_MARK.slice(-5);
  const 基の配送先 = Number(query("select count(*)::text as n from dtb_shipping where order_id = $1::int", [基の受注ID])[0]?.n ?? 0);
  const 基の明細 = Number(query("select count(*)::text as n from dtb_order_item where order_id = $1::int", [基の受注ID])[0]?.n ?? 0);
  if (基の配送先 !== 1) throw new Error(`基の注文（受注ID ${基の受注ID}）の配送先が ${基の配送先} 件（1件のはず）`);
  if (基の明細 < 1) throw new Error(`基の注文（受注ID ${基の受注ID}）に明細が無い`);
  const n = ひな形を写して足す(`F06-06: 注文を ${件数} 件足す（基の注文 ${基の受注ID} を写す）`, {
    表: "dtb_order", ひな形ID: 基の受注ID, 件数, 印の列: "note",
    上書き: { order_number: "'Q' || lpad(g.n::text, 5, '0') || $1", note: "$2", create_date: "t.create_date + (g.n || ' second')::interval", update_date: "now()" },
    params: [尾, 目印],
  });
  const sc = 表の列("dtb_shipping").filter((c) => c !== "id" && c !== "order_id");
  insertChildRowsBySelect(`F06-06: 写した注文 ${件数} 件に配送先を写す`, {
    table: "dtb_shipping", columns: ["order_id", ...sc],
    select: `select o.id, ${sc.map((c) => `s.${c}`).join(", ")} from dtb_shipping s cross join dtb_order o where s.order_id = $1::int and o.note = $2`,
    params: [基の受注ID, 目印], parentColumn: "order_id", parent: 親, expected: 件数,
  });
  const ic = 表の列("dtb_order_item").filter((c) => c !== "id" && c !== "order_id" && c !== "shipping_id");
  insertChildRowsBySelect(`F06-06: 写した注文 ${件数} 件に明細を写す`, {
    table: "dtb_order_item", columns: ["order_id", "shipping_id", ...ic],
    select: `select o.id, case when i.shipping_id is null then null else (select sh.id from dtb_shipping sh where sh.order_id = o.id order by sh.id limit 1) end, `
      + `${ic.map((c) => `i.${c}`).join(", ")} from dtb_order_item i cross join dtb_order o where i.order_id = $1::int and o.note = $2`,
    params: [基の受注ID, 目印], parentColumn: "order_id", parent: 親, expected: 件数 * 基の明細,
  });
  return n;
}

/** 目印の注文の件数（参照だけ） */
export function 目印の注文の件数(目印: string): number {
  return Number(query("select count(*)::text as n from dtb_order where note = $1", [目印])[0]?.n ?? 0);
}

/**
 * 写した注文（目印の行だけ）と、その子の行（明細・配送先・アプリが足したメール履歴・在庫履歴など。db/m05_01_max012.ts の 写した受注の子）を、
 * 5000件ずつ消す。消した注文の件数を返す（2026-12-02 M05-01 012 の後片付けの失敗を受け、同じ形にそろえた）。
 */
export function 写した注文を消す(目印: string, 上限: number): number {
  const 数 = 目印の注文の件数(目印);
  if (数 === 0) return 0;
  if (数 > 上限) throw new Error(`F06-06: 目印の注文が ${数} 件（上限 ${上限} 件を超える）。消さずに止める`);
  return deleteMarkedTreeInChunks("F06-06: 写した注文と子の行を消す", { parent: 親, value: 目印, children: 写した受注の子(), total: 数, chunk: 5000 }).parents;
}
