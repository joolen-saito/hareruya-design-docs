/**
 * M05-01 012（12001件の受注の件数12000のページ分け）の受注を DB で足す・消す
 * （依頼者の方針 2026-12-01「E2E のコードからの DB 直接書き込みは実装してよい。実行の印つきの行だけ」）。
 *
 * - 基の受注1件は画面（フロントの購入。seeds/m05-01.ts の 受注を作る）で作る。12001件は基の受注を DB の中で連番で写して足す
 *   （db/bulk_rows.ts・lib/db_write.ts の insertMarkedRowsBySelect・insertChildRowsBySelect。db/f06_06_bulk.ts と同じ作り）。
 * - 写した受注のショップ用メモ（note）にこの実行の印つきの目印を入れ、配送先・明細はその目印の受注の子として写す。ケースの終わりに目印の行だけを消す。
 * - 注文番号は11文字までの列なので、正本の「M0501-MAX-012-00001」などは「頭（6文字。実行ごとに変わる）＋5桁の連番」に読み替える。
 *   頭はこの12001件だけの共通の先頭（検索の部分一致で、この12001件だけが出る）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { countMarkedTree, deleteMarkedTreeInChunks, insertChildRowsBySelect, MarkedTreeChild } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";
import { ひな形を写して足す, 表の列 } from "./bulk_rows";

const 親 = { table: "dtb_order", key: "id", markColumn: "note" };

/** 写した受注に付ける目印（実行の印つき） */
export const 十二千件の目印 = (): string => `M0501-MAX-012-${RUN_MARK}`;

/** 12001件の共通の先頭（6文字）。M05-01 のほかのシードの頭（E・Z＋印の下5桁）と重ならないよう X で始める */
export const 十二千件の頭 = (): string => `X${RUN_MARK.slice(-5).toUpperCase().padStart(5, "0")}`;

/** 頭で始まる注文番号の受注の数（参照だけ。写す前に、ほかの行が無いことを確かめる） */
export function 頭で始まる受注の数(頭: string): number {
  return Number(query("select count(*)::text as n from dtb_order where order_number like $1", [`${頭}%`])[0]?.n ?? 0);
}

/** 目印の受注の件数（参照だけ） */
export function 目印の受注の件数(目印: string): number {
  return Number(query("select count(*)::text as n from dtb_order where note = $1", [目印])[0]?.n ?? 0);
}

/**
 * 基の受注を DB の中で (件数) 件写し、配送先と明細も写す。注文番号は「頭＋5桁の連番（00001〜）」。
 * 受注日（作成日時）は連番が大きいほど新しくする。写した受注の件数を返す。
 */
export function 受注を連番で写して足す(基の受注ID: string, 件数: number, 目印: string, 頭: string): number {
  if (!目印.includes(RUN_MARK)) throw new Error(`目印「${目印}」に実行の印が無い`);
  if (頭.length + 5 > 11) throw new Error(`注文番号は11文字まで（頭 ${頭}）`);
  const 基の配送先 = Number(query("select count(*)::text as n from dtb_shipping where order_id = $1::int", [基の受注ID])[0]?.n ?? 0);
  const 基の明細 = Number(query("select count(*)::text as n from dtb_order_item where order_id = $1::int", [基の受注ID])[0]?.n ?? 0);
  if (基の配送先 !== 1) throw new Error(`基の受注（受注ID ${基の受注ID}）の配送先が ${基の配送先} 件（1件のはず）`);
  if (基の明細 < 1) throw new Error(`基の受注（受注ID ${基の受注ID}）に明細が無い`);
  const n = ひな形を写して足す(`M05-01 012: 受注を ${件数} 件足す（基の受注 ${基の受注ID} を写す）`, {
    表: "dtb_order", ひな形ID: 基の受注ID, 件数, 印の列: "note",
    上書き: {
      order_number: "$1 || lpad(g.n::text, 5, '0')", note: "$2", pre_order_id: "null",
      create_date: "t.create_date + (g.n || ' second')::interval", update_date: "now()",
      // 受注日は基の受注より10分前にする。基と同じ直近の受注日のままだと、アプリの購入完了手続き再処理（受注日が1〜6分前・メール未送信の受注が対象）が
      // 写した受注を拾い、1件ずつメールを送って在庫履歴を足す（2026-12-02 に起きた）。ケースは受注日を確かめない
      order_date: "t.order_date - interval '10 minutes'",
    },
    params: [頭, 目印],
  });
  const sc = 表の列("dtb_shipping").filter((c) => c !== "id" && c !== "order_id");
  insertChildRowsBySelect(`M05-01 012: 写した受注 ${件数} 件に配送先を写す`, {
    table: "dtb_shipping", columns: ["order_id", ...sc],
    select: `select o.id, ${sc.map((c) => `s.${c}`).join(", ")} from dtb_shipping s cross join dtb_order o where s.order_id = $1::int and o.note = $2`,
    params: [基の受注ID, 目印], parentColumn: "order_id", parent: 親, expected: 件数,
  });
  const ic = 表の列("dtb_order_item").filter((c) => c !== "id" && c !== "order_id" && c !== "shipping_id");
  insertChildRowsBySelect(`M05-01 012: 写した受注 ${件数} 件に明細を写す`, {
    table: "dtb_order_item", columns: ["order_id", "shipping_id", ...ic],
    select: `select o.id, case when i.shipping_id is null then null else (select sh.id from dtb_shipping sh where sh.order_id = o.id order by sh.id limit 1) end, `
      + `${ic.map((c) => `i.${c}`).join(", ")} from dtb_order_item i cross join dtb_order o where i.order_id = $1::int and o.note = $2`,
    params: [基の受注ID, 目印], parentColumn: "order_id", parent: 親, expected: 件数 * 基の明細,
  });
  return n;
}

/**
 * 写した受注にぶら下がる行（消す順。子から先）。明細・配送先のほか、写した受注が「注文受領・受注日が直近」だと
 * アプリの購入完了手続き再処理（メール未送信の受注へ、在庫履歴を足してメールを送る）が拾い、メール履歴と在庫履歴（受注完了）を足す
 * （2026-12-02 の M05-01 012 で、写した受注に1件ずつ足されていた）。それらも写した受注の行として一緒に消す。
 */
export const 写した受注の子 = (): MarkedTreeChild[] => [
  { table: "dtb_order_item_tag_sales_analysis", column: "order_item_id", via: { table: "dtb_order_item", key: "id", column: "order_id" }, maxPerParent: 100 },
  { table: "dtb_stock_history", column: "history_source_id", eq: { history_source_type: 8 }, maxPerParent: 100 },
  { table: "dtb_mail_history", column: "order_id", maxPerParent: 10 },
  { table: "dtb_user_mail_history", column: "order_id", maxPerParent: 10 },
  { table: "dtb_stockout_history", column: "order_id", maxPerParent: 100 },
  { table: "dtb_order_shipping_standby", column: "order_id", maxPerParent: 10 },
  { table: "dtb_point_history", column: "order_id", maxPerParent: 10 },
  { table: "dtb_order_history", column: "order_id", maxPerParent: 100 },
  { table: "dtb_order_item", column: "order_id", maxPerParent: 100 },
  { table: "dtb_shipping", column: "order_id", maxPerParent: 10 },
];
/** 写した受注の子の表の呼び名（件数の表示用。写した受注の子 と同じ順） */
export const 写した受注の子の呼び名 = ["明細の集計", "在庫履歴（受注完了）", "メール履歴", "会員向けメール履歴", "欠品履歴", "出荷待ち", "ポイント履歴", "受注履歴", "明細", "配送先"];

/** 目印の写した受注と、その子の行の件数（参照だけ。後片付けの予行） */
export function 写した受注と子の件数(目印: string): { 受注: number; 子: Record<string, number> } {
  const r = countMarkedTree({ parent: 親, value: 目印, children: 写した受注の子() });
  return { 受注: r.parents, 子: Object.fromEntries(写した受注の子の呼び名.map((n, i) => [n, r.children[i]])) };
}

/**
 * 写した受注（目印の行だけ）と、その子の行を、5000受注ずつ消す。消した受注の件数を返す。
 * 以前は明細を1回でまとめて消し、上限（受注数×10＝120010）が db_write の上限 1〜100000 を超えて、何も消さずに止まった（2026-12-02）。
 * 件数は目印で数えた値を使う（上限は呼ぶ側の想定件数。数えた件数がそれを超えたら消さずに止める）。
 */
export function 写した受注を消す(目印: string, 上限: number): number {
  const 数 = 目印の受注の件数(目印);
  if (数 === 0) return 0;
  if (数 > 上限) throw new Error(`M05-01 012: 目印の受注が ${数} 件（上限 ${上限} 件を超える）。消さずに止める`);
  const r = deleteMarkedTreeInChunks("M05-01 012: 写した受注と子の行を消す", { parent: 親, value: 目印, children: 写した受注の子(), total: 数, chunk: 5000 });
  return r.parents;
}
