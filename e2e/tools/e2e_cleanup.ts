/**
 * E2E が開発環境に溜めた「実行の印つき」のデータを片付ける道具（依頼者の承認 2026-11-30）。説明書: review/データ片付け手順_20261130.md
 *
 *   tools/dev_env.sh npx tsx tools/e2e_cleanup.ts <表> [--execute [--yes]] [--with-own-links] [--limit N]
 *   <表>: member / cardset / format / tag / category / card（この順に流す）
 *   tools/dev_env.sh npx tsx tools/e2e_cleanup.ts authority [--members stop|login-history|clear] [--backup <控え>] [--execute [--yes]]
 *   （権限の片付け。依頼者の承認 2026-12-01。下の「権限（権限管理の行）の片付け」）
 *
 * - 既定は数えるだけ（SELECT のみ。lib/db.ts の読み取り専用のトランザクション）。--execute を付けたときだけ消す。
 * - 消すのは lib/db_write.ts の窓口（E2E_DB_WRITE=1・持ち主の確かめ・件数の確かめ・.runs/db_writes.log）だけ。
 *   1つのバッチ（既定 1000件・メンバーは200件）を、子の行から先に1つのトランザクションで消す。件数が1つでも違えば取り消して止める。
 * - 「実行の印」は lib/run_marker.ts の RUN_MARK（Date.now() の36進・大文字8桁。2026-10〜12 は M で始まる）。
 *   値の中の「-<印>」（後ろは終わりか英数字以外）を印とみなし、さらに印を時刻に戻して 2026-10-01 から今までのものだけに絞る。
 *   決まった印（-E2E。使い回す試験管理者など）は対象にしない。
 * - 印の無い行・SETUP_ADMIN・ほかの表から外部キーで参照されている行は消さない（参照の一覧は実行のたびに DB のカタログから読む）。
 *   消してよい参照は、各表の「子」として下の PLANS に書いたものだけ（子も同じトランザクションで先に消す）。
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { DB_MODE, ENV_NAME, SETUP_ADMIN } from "../config/env";
import { query, Row } from "../lib/db";
import { deleteOwnRowsSteps, DeleteStep } from "../lib/db_write";

const IDENT = /^[a-z_][a-z0-9_]*$/;
function ident(s: string): string {
  if (!IDENT.test(s)) throw new Error(`名前「${s}」は使えない（英小文字・数字・下線だけ）`);
  return s;
}

// ---- 実行の印 ----
const MARK_FROM = "2026-10-01T00:00:00+09:00"; // 実行の印を入れたのは 2026-10-28（lib/run_marker.ts）。余裕を見て 10/01 から
const toMark = (ms: number): string => ms.toString(36).toUpperCase();
const MARK_LO = toMark(Date.parse(MARK_FROM));
const MARK_HI = toMark(Date.now() + 3_600_000);
/** 名前などの値の中の「-<印>」。印は M＋英大文字・数字7桁。後ろは値の終わりか英数字以外 */
const RE_UPPER = "-(M[0-9A-Z]{7})(?:$|[^0-9A-Za-z])";
/** メンバーのログインID（小文字にして）の末尾の印。例: f04reg + mx2i4g00 */
const RE_LOGIN = "(m[0-9a-z]{7})$";
if (!/^M[0-9A-Z]{7}$/.test(MARK_LO) || !/^M[0-9A-Z]{7}$/.test(MARK_HI)) throw new Error(`印の範囲が想定外（${MARK_LO}〜${MARK_HI}）`);

type MarkCol = { col: string; login?: boolean };
type Node = { table: string; fk: string; key?: string; mark?: MarkCol[]; own?: boolean; children?: Node[] };
type Plan = {
  name: string; label: string; table: string; key: string; mark: MarkCol[]; batch: number;
  blockers: { label: string; sql: (c: Ctx) => string }[]; children: Node[]; note?: string;
};

/** SQL の値（$1…）を積む */
class Ctx {
  params: string[] = [];
  private memo = new Map<string, string>();
  add(v: string): string { this.params.push(v); return `$${this.params.length}`; }
  once(k: string, v: string): string { if (!this.memo.has(k)) this.memo.set(k, this.add(v)); return this.memo.get(k)!; }
  get reUp() { return this.once("reUp", RE_UPPER); }
  get reLogin() { return this.once("reLogin", RE_LOGIN); }
  get lo() { return this.once("lo", MARK_LO); }
  get hi() { return this.once("hi", MARK_HI); }
}

function markedSql(alias: string, cols: MarkCol[], c: Ctx): string {
  return "(" + cols.map((m) => m.login
    ? `(upper(coalesce(substring(lower(${alias}.${ident(m.col)}) from ${c.reLogin}), '')) collate "C" between ${c.lo} and ${c.hi})`
    : `(coalesce(substring(${alias}.${ident(m.col)} from ${c.reUp}), '') collate "C" between ${c.lo} and ${c.hi})`).join(" or ") + ")";
}

// ---- 表ごとの片付け方 ----
const DECK_OWN: Node[] = [
  { table: "dtb_deck_card", fk: "deck_id", key: "id", own: true },
  { table: "dtb_maybe_card", fk: "deck_id", key: "id", own: true },
  { table: "dtb_deck_deck_tag", fk: "deck_id", own: true },
  { table: "dtb_deck_campaign_tag", fk: "deck_id", own: true },
];
const ARCHETYPE_OWN: Node[] = [
  { table: "dtb_archetype_color", fk: "archetype_id", own: true },
  { table: "dtb_archetype_deck_tag", fk: "archetype_id", own: true },
];
const CARD_OWN: Node[] = ["dtb_card_cardtag", "dtb_card_cardtype", "dtb_card_color", "dtb_card_color_identity", "dtb_card_keyword_ability",
  "dtb_card_specialtype", "dtb_card_subtype"].map((t) => ({ table: t, fk: "card_id", own: true } as Node))
  .concat([{ table: "dtb_card_format", fk: "card_id", key: "id", own: true }, { table: "dtb_card_use", fk: "card_id", key: "id", own: true }]);

const PLANS: Record<string, Plan> = {
  member: {
    name: "member", label: "メンバー", table: "dtb_member", key: "id", batch: 200,
    mark: [{ col: "name" }, { col: "login_id", login: true }],
    blockers: [
      { label: "メールアドレスが @example.test でない（E2E の作り方と違う）", sql: () => `lower(r.email) not like '%@example.test'` },
      { label: "シードを作る管理者（SETUP_ADMIN）", sql: (c) => `lower(r.login_id) = lower(${c.add(SETUP_ADMIN.loginId || "-")})` },
    ],
    children: [{ table: "dtb_member_base_info", fk: "member_id" }], // 編集可能店舗
  },
  cardset: {
    name: "cardset", label: "カードセット", table: "mtb_cardset", key: "id", batch: 1000,
    mark: [{ col: "name_jp" }, { col: "name_en" }, { col: "code" }],
    blockers: [], children: [{ table: "dtb_format_cardset", fk: "cardset_id", own: true }],
    note: "カード詳細（mtb_card_detail.cardset_id）から参照されているカードセットは残る",
  },
  format: {
    name: "format", label: "フォーマット", table: "mtb_format", key: "id", batch: 1000,
    mark: [{ col: "name_jp" }, { col: "name_en" }],
    blockers: [],
    children: [
      { table: "dtb_deck", fk: "format_id", key: "id", mark: [{ col: "deck_name" }], children: DECK_OWN },
      { table: "dtb_archetype", fk: "format_id", key: "id", mark: [{ col: "name_jp" }, { col: "name_en" }], children: ARCHETYPE_OWN },
      { table: "dtb_format_cardset", fk: "format_id", own: true },
      { table: "dtb_format_board", fk: "format_id", key: "id", own: true },
    ],
    note: "ぶら下がるデッキ・アーキタイプは、印つきのときだけ先に消す（印の無いものが1つでもぶら下がるフォーマットは残す）",
  },
  tag: {
    name: "tag", label: "タグ", table: "dtb_tag", key: "id", batch: 1000,
    mark: [{ col: "name" }, { col: "name_en" }],
    blockers: [], children: [{ table: "dtb_product_tag", fk: "tag_id", key: "id" }],
    note: "店舗の設定（dtb_base_info のバナー・限定品タグなど）から参照されているタグは残る",
  },
  category: {
    name: "category", label: "カテゴリ", table: "dtb_category", key: "id", batch: 1000,
    mark: [{ col: "category_name" }, { col: "category_name_en" }],
    blockers: [], children: [{ table: "dtb_category_sort", fk: "category_id", key: "id", own: true }],
    note: "子のカテゴリ・商品・カードセットから参照されているカテゴリは残る（子のカテゴリが先に消えれば、次の回で消える）",
  },
  card: {
    name: "card", label: "カード", table: "mtb_card", key: "id", batch: 1000,
    mark: [{ col: "name_jp" }, { col: "name_en" }],
    blockers: [{ label: "カード詳細にカードセットがある（対象外）", sql: () => `exists (select 1 from mtb_card_detail d where d.card_id = r.id and d.cardset_id is not null)` }],
    children: [
      { table: "mtb_card_detail", fk: "card_id", key: "id", children: [{ table: "mtb_card_image", fk: "card_detail_id", key: "id" }] },
      ...CARD_OWN,
    ],
  },
};
const ORDER = ["member", "cardset", "format", "tag", "category", "card"];

type Flat = Node & { i: number; parent: number };
function flatten(plan: Plan, withOwn: boolean): Flat[] {
  const out: Flat[] = [{ table: plan.table, fk: plan.key, key: plan.key, i: 0, parent: -1 }];
  const walk = (ns: Node[] | undefined, parent: number) => {
    for (const n of ns ?? []) {
      if (n.own && !withOwn) continue;
      const f: Flat = { ...n, i: out.length, parent };
      out.push(f);
      walk(n.children, f.i);
    }
  };
  walk(plan.children, 0);
  return out;
}
/** 消す順（子から先。兄弟は書いた順） */
function postOrder(nodes: Flat[]): Flat[] {
  const res: Flat[] = [];
  const visit = (n: Flat) => { for (const c of nodes.filter((m) => m.parent === n.i)) visit(c); res.push(n); };
  visit(nodes[0]);
  return res;
}

type Fk = { src: string; col: string; dst: string; dstcol: string; ncols: number; del: string; same_schema: boolean };
function loadFks(tables: string[]): Fk[] {
  const rows = query(`select src.relname as src, sa.attname as col, dst.relname as dst, da.attname as dstcol,
      array_length(c.conkey, 1) as ncols, c.confdeltype::text as del, (sn.nspname = dn.nspname) as same_schema
    from pg_constraint c
    join pg_class src on src.oid = c.conrelid join pg_namespace sn on sn.oid = src.relnamespace
    join pg_class dst on dst.oid = c.confrelid join pg_namespace dn on dn.oid = dst.relnamespace
    join pg_attribute sa on sa.attrelid = c.conrelid and sa.attnum = c.conkey[1]
    join pg_attribute da on da.attrelid = c.confrelid and da.attnum = c.confkey[1]
    where c.contype = 'f' and dn.nspname = current_schema() and dst.relname = any(string_to_array($1, ','))
    order by 3, 1, 2`, [tables.join(",")]);
  return rows.map((r) => ({ src: r.src!, col: r.col!, dst: r.dst!, dstcol: r.dstcol!, ncols: Number(r.ncols), del: r.del!, same_schema: r.same_schema === "true" }));
}

type Built = { cte: string; ctx: Ctx; blockers: { label: string; sql: string }[] };
/** 印つきの行と子の行（n0…）、消せない理由（blk）、消せる親（ok）を組み立てる。batch を与えると、その番号の親だけに絞る */
function build(plan: Plan, nodes: Flat[], fks: Fk[], batch?: string[]): Built {
  const c = new Ctx();
  const parts: string[] = [];
  const blockers: { label: string; sql: string }[] = [];
  const t = ident(plan.table), k = ident(plan.key);
  let n0 = `select r.${k} as root, r.${k} as k from ${t} r where ${markedSql("r", plan.mark, c)}`;
  if (batch) n0 += ` and r.${k}::text = any(string_to_array(${c.add(batch.join(","))}, ','))`;
  parts.push(`n0 as (${n0})`);
  for (const b of plan.blockers) blockers.push({ label: b.label, sql: `select n.root from n0 n join ${t} r on r.${k} = n.root where ${b.sql(c)}` });
  for (const n of nodes.slice(1)) {
    const base = `from ${ident(n.table)} c join n${n.parent} p on c.${ident(n.fk)} = p.k`;
    parts.push(`n${n.i} as (select p.root${n.key ? `, c.${ident(n.key)} as k` : ""} ${base}${n.mark ? ` where ${markedSql("c", n.mark, c)}` : ""})`);
    if (n.mark) blockers.push({ label: `印の無い ${n.table} がぶら下がる`, sql: `select p.root ${base} where not ${markedSql("c", n.mark, c)}` });
  }
  for (const n of nodes) {
    if (!n.key) continue;
    for (const f of fks.filter((x) => x.dst === n.table)) {
      if (nodes.some((m) => m.parent === n.i && m.table === f.src && m.fk === f.col)) continue; // 子として一緒に消す参照
      const y = nodes.find((m) => m.table === f.src && m.key);
      const inner = y ? ` and not exists (select 1 from n${y.i} y where y.root = x.root and y.k = s.${ident(y.key!)})` : "";
      blockers.push({ label: `${f.src}.${f.col} から参照されている（${n.table}）`, sql: `select x.root from n${n.i} x where exists (select 1 from ${ident(f.src)} s where s.${ident(f.col)} = x.k${inner})` });
    }
  }
  parts.push(`blk as (${blockers.length ? blockers.map((b) => b.sql).join(" union ") : "select n0.root from n0 where false"})`);
  parts.push(`ok as (select root from n0 except select root from blk)`);
  return { cte: `with ${parts.join(",\n")}`, ctx: c, blockers };
}

function checkFks(nodes: Flat[], fks: Fk[]): void {
  for (const f of fks) {
    const n = nodes.find((m) => m.table === f.dst);
    if (!n) continue;
    if (f.ncols !== 1) throw new Error(`${f.src} → ${f.dst} は複数の列の外部キー。この道具は扱えないので止める`);
    if (!f.same_schema) throw new Error(`${f.src} → ${f.dst} はほかのスキーマからの外部キー。この道具は扱えないので止める`);
    if (!n.key) throw new Error(`${f.dst}（主キーを持たない子の表）を ${f.src}.${f.col} が参照している。想定外なので止める`);
    if (f.dstcol !== n.key) throw new Error(`${f.src}.${f.col} は ${f.dst}.${f.dstcol} を参照している（${n.key} でない）。想定外なので止める`);
    ident(f.src); ident(f.col);
  }
}

type Stats = { total: number[]; scope: number[]; ok: number; blocked: number[] };
function stats(plan: Plan, nodes: Flat[], fks: Fk[], withBlockers: boolean): Stats {
  const b = build(plan, nodes, fks);
  const cols = nodes.map((n) => `(select count(*) from ${ident(n.table)}) as t${n.i}, (select count(*) from n${n.i}) as s${n.i}`);
  cols.push(`(select count(*) from ok) as ok_n`);
  if (withBlockers) b.blockers.forEach((x, i) => cols.push(`(select count(distinct root) from (${x.sql}) b${i}) as b${i}`));
  const r = query(`${b.cte}\nselect ${cols.join(", ")}`, b.ctx.params)[0] as Row;
  return {
    total: nodes.map((n) => Number(r[`t${n.i}`])), scope: nodes.map((n) => Number(r[`s${n.i}`])), ok: Number(r.ok_n),
    blocked: withBlockers ? b.blockers.map((_, i) => Number(r[`b${i}`])) : [],
  };
}

function okIds(plan: Plan, nodes: Flat[], fks: Fk[]): string[] {
  const b = build(plan, nodes, fks);
  return query(`${b.cte}\nselect root::text as id from ok order by root`, b.ctx.params).map((r) => r.id!);
}

function show(plan: Plan, nodes: Flat[], s: Stats, blockerLabels: string[]): void {
  console.log(`\n■ ${plan.label}（${plan.table}）`);
  console.log(`  ${"表".padEnd(28)}${"全件".padStart(9)}${"印つき(対象)".padStart(14)}${"印の無い(残す)".padStart(14)}`);
  for (const n of nodes) {
    console.log(`  ${(n.i === 0 ? n.table : `└ ${n.table}`).padEnd(28)}${String(s.total[n.i]).padStart(9)}${String(s.scope[n.i]).padStart(14)}${String(s.total[n.i] - s.scope[n.i]).padStart(14)}`);
  }
  console.log(`  印つきの ${plan.label}: ${s.scope[0]} 件 → 消せる: ${s.ok} 件／残る（参照などで消さない）: ${s.scope[0] - s.ok} 件`);
  if (blockerLabels.length) {
    const rows = blockerLabels.map((l, i) => [l, s.blocked[i]] as const).filter(([, n]) => n > 0);
    if (rows.length) {
      console.log("  残る理由（1件が複数に当たることがある）:");
      for (const [l, n] of rows) console.log(`    - ${l}: ${n} 件`);
    }
  }
}

// ---- 権限（権限管理の行）の片付け（依頼者の承認 2026-12-01）----
// E2E が流すたびに足した試験権限が溜まり、権限管理の画面のチェック欄が送信の上限（10,000）を超えて保存が壊れた。それを片付ける。
//   段1: 名前に実行の印（-M＋7桁。2026-10-01〜今）を含む権限。使うメンバーも印つき・@example.test のときだけ消す。
//   段2: 名前が下の3つと完全に一致し、拒否URLの設定がすべてシードを作る管理者の作ったもの。使うメンバーは @example.test のときだけ消す。
// 消す順（1つのトランザクション）: メンバーの編集可能店舗 →（選んだとき）ログイン履歴 → メンバー →（選んだとき）権限の欄を空にするメンバー → 拒否URLの設定 → 権限。
// メンバーがほかの表から参照されているとき（ログイン履歴など）の扱いは --members で選ぶ:
//   stop（既定）: その権限は消さない（残る）／ login-history: そのメンバーのログイン履歴も一緒に消す／ clear: そのメンバーは消さず、権限の欄を空にする
// 印の無い権限・顧客・ゲスト・アクセスURLの一覧には触れない（下の確かめで、消す前と後の件数と中身が同じことを見る）。
const AUTH_FIXED_NAMES = ["M06-03試験権限（IT・経理・買取管理なし）", "M06-04試験権限（ITチームなし）", "M06-04試験権限（経理・買取管理なし）"];
type MemberMode = "stop" | "login-history" | "clear";
const AUTH_CHILD_OK = new Set(["dtb_authority_role.authority_id", "dtb_member.authority_id"]);
const MEMBER_CHILD_OK = new Set(["dtb_member_base_info.member_id"]);

type AuthBuilt = { cte: string; ctx: Ctx; refLabels: string[] };
/** 対象の権限（cand）・そのメンバー（mem）・消せない理由・消す権限（ok）・消すメンバー（delmem）・権限の欄を空にするメンバー（clrmem） */
let AUTH_RANGE: [number, number] | null = null; // --id-range（承認された権限IDの範囲だけに絞る）
function authBuild(fks: Fk[], mode: MemberMode, requireRoles: boolean, ids?: string[]): AuthBuilt {
  const c = new Ctx();
  const setup = c.add(SETUP_ADMIN.loginId || "-");
  const names = c.add(AUTH_FIXED_NAMES.join(","));
  let only = ids ? ` and a.id::text = any(string_to_array(${c.add(ids.join(",") || "-")}, ','))` : "";
  if (AUTH_RANGE) only += ` and a.id between ${c.add(String(AUTH_RANGE[0]))}::int and ${c.add(String(AUTH_RANGE[1]))}::int`;
  const parts: string[] = [];
  parts.push(`adm as (select id from dtb_member where lower(login_id) = lower(${setup}))`);
  parts.push(`a1 as (select a.id from mtb_authority a where a.role_key = 'system' and ${markedSql("a", [{ col: "name" }], c)}${only})`);
  parts.push(`a2 as (select a.id from mtb_authority a where a.role_key = 'system' and a.name = any(string_to_array(${names}, ',')) and a.id not in (select id from a1)${only}` +
    (requireRoles ? ` and exists (select 1 from dtb_authority_role r where r.authority_id = a.id)` : "") +
    ` and not exists (select 1 from dtb_authority_role r where r.authority_id = a.id and r.creator_id is distinct from (select id from adm)))`);
  parts.push(`cand as (select id, 1 as stage from a1 union all select id, 2 as stage from a2)`);
  parts.push(`mem as (select m.id, m.authority_id as aid from dtb_member m join cand x on m.authority_id = x.id)`);
  parts.push(`mbad as (select m.aid from mem m join dtb_member r on r.id = m.id join cand x on x.id = m.aid where lower(r.email) not like '%@example.test'` +
    ` or r.id in (select id from adm) or (x.stage = 1 and not ${markedSql("r", [{ col: "name" }, { col: "login_id", login: true }], c)}))`);
  const refLabels: string[] = [];
  const mrefs: string[] = [];
  for (const f of fks.filter((x) => x.dst === "dtb_member")) {
    const k = `${f.src}.${f.col}`;
    if (MEMBER_CHILD_OK.has(k)) continue;
    if (k === "dtb_login_history.member_id" && mode === "login-history") continue;
    let cond = `s.${ident(f.col)} = m.id`;
    if (f.src === "dtb_member") cond += ` and s.id not in (select id from mem)`;
    if (f.src === "dtb_authority_role") cond += ` and (s.authority_id is null or s.authority_id not in (select id from cand))`;
    mrefs.push(`select m.id, ${c.add(k)}::text as why from mem m where exists (select 1 from ${ident(f.src)} s where ${cond})`);
    refLabels.push(k);
  }
  parts.push(`mref as (${mrefs.length ? mrefs.join(" union ") : "select id, ''::text as why from mem where false"})`);
  const arefs: string[] = [];
  for (const f of fks.filter((x) => x.dst === "mtb_authority")) {
    if (AUTH_CHILD_OK.has(`${f.src}.${f.col}`)) continue;
    arefs.push(`select x.id as aid from cand x where exists (select 1 from ${ident(f.src)} s where s.${ident(f.col)} = x.id)`);
  }
  const ablk = ["select aid from mbad", ...arefs];
  if (mode !== "clear") ablk.push(`select m.aid from mem m where m.id in (select id from mref)`);
  parts.push(`ablk as (${ablk.join(" union ")})`);
  parts.push(`ok as (select id, stage from cand where id not in (select aid from ablk))`);
  parts.push(`okmem as (select id from mem where aid in (select id from ok))`);
  parts.push(`delmem as (select id from okmem${mode === "clear" ? " where id not in (select id from mref)" : ""})`);
  parts.push(`clrmem as (select id from okmem where ${mode === "clear" ? "id in (select id from mref)" : "false"})`);
  return { cte: `with ${parts.join(",\n")}`, ctx: c, refLabels };
}

/** 触れない行の件数と中身（md5）。消す前と後で同じかを見る */
function authSnapshot(targetIds: string[]): Record<string, string> {
  const ids = targetIds.join(",") || "-";
  const r = query(`select
      (select count(*) from mtb_authority a where a.id::text <> all(string_to_array($1, ','))) as auth_keep_n,
      (select md5(coalesce(string_agg(row_to_json(a)::text, '|' order by a.id), '')) from mtb_authority a where a.id::text <> all(string_to_array($1, ','))) as auth_keep_md5,
      (select count(*) from dtb_authority_role r where r.authority_id is null or r.authority_id::text <> all(string_to_array($1, ','))) as role_keep_n,
      (select md5(coalesce(string_agg(row_to_json(r)::text, '|' order by r.id), '')) from dtb_authority_role r where r.authority_id is null or r.authority_id::text <> all(string_to_array($1, ','))) as role_keep_md5,
      (select count(*) from mtb_permission_access_url) as url_n,
      (select md5(coalesce(string_agg(row_to_json(u)::text, '|' order by u.id), '')) from mtb_permission_access_url u) as url_md5,
      (select count(*) from dtb_authority_shop) as shop_n,
      (select count(*) from mtb_authority) as auth_all,
      (select count(*) from mtb_authority where is_viewable) as auth_view,
      (select count(*) from mtb_authority where is_viewable) * (select count(*) from mtb_permission_access_url) as checkbox,
      (select count(*) from mtb_authority a where a.id::text = any(string_to_array($1, ','))) as target_auth,
      (select count(*) from dtb_authority_role r where r.authority_id::text = any(string_to_array($1, ','))) as target_role,
      (select count(*) from dtb_member m where m.authority_id::text = any(string_to_array($1, ','))) as target_member,
      (select count(*) from dtb_member m where m.authority_id is null) as member_auth_null,
      (select count(*) from dtb_member m where m.authority_id is not null and m.authority_id::text <> all(string_to_array($1, ','))) as member_keep_n`, [ids])[0] as Row;
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]));
}

async function authorityMain(execute: boolean, yes: boolean, mode: MemberMode, backup: string | undefined): Promise<void> {
  console.log(`環境: ${ENV_NAME}（DB: ${DB_MODE}）／対象: 権限／${execute ? "消す（--execute）" : "数えるだけ"}／参照のあるメンバーの扱い: ${mode}`);
  console.log(`段1: 名前の実行の印 ${RE_UPPER}（${MARK_LO}〜${MARK_HI}）。段2: 名前が「${AUTH_FIXED_NAMES.join("」「")}」で、拒否URLの設定がすべてシードを作る管理者のもの`);
  const fks = loadFks(["mtb_authority", "dtb_member", "dtb_authority_role", "dtb_member_base_info"]);
  for (const f of fks) {
    if (f.ncols !== 1 || !f.same_schema) throw new Error(`${f.src} → ${f.dst} は複数の列またはほかのスキーマの外部キー。この道具は扱えないので止める`);
    if (f.dst === "dtb_authority_role" || f.dst === "dtb_member_base_info") throw new Error(`${f.src}.${f.col} が ${f.dst} を参照している。想定外なので止める`);
    if ((f.dst === "mtb_authority" || f.dst === "dtb_member") && f.dstcol !== "id") throw new Error(`${f.src}.${f.col} は ${f.dst}.${f.dstcol} を参照している。想定外なので止める`);
    ident(f.src); ident(f.col);
  }
  const b = authBuild(fks, mode, true);
  const list = query(`${b.cte}
    select x.id::text as id, x.stage::text as stage, a.name,
      (select count(*) from dtb_authority_role r where r.authority_id = x.id) as roles,
      (select string_agg(m.id::text, ',' order by m.id) from mem m where m.aid = x.id) as members,
      (x.id in (select id from ok)) as ok,
      (select string_agg(distinct w.why, ',') from mref w join mem m on m.id = w.id where m.aid = x.id) as refs,
      (x.id in (select aid from mbad)) as bad
    from cand x join mtb_authority a on a.id = x.id order by x.id`, b.ctx.params);
  const cnt = query(`${b.cte}
    select (select count(*) from cand where stage = 1) as c1, (select count(*) from cand where stage = 2) as c2,
      (select count(*) from dtb_authority_role r where r.authority_id in (select id from cand where stage = 1)) as r1,
      (select count(*) from dtb_authority_role r where r.authority_id in (select id from cand where stage = 2)) as r2,
      (select count(*) from mem where aid in (select id from cand where stage = 1)) as m1,
      (select count(*) from mem where aid in (select id from cand where stage = 2)) as m2,
      (select count(*) from ok) as ok_n,
      (select count(*) from dtb_authority_role r where r.authority_id in (select id from ok)) as ok_roles,
      (select count(*) from delmem) as del_m, (select count(*) from clrmem) as clr_m,
      (select count(*) from dtb_member_base_info i where i.member_id in (select id from delmem)) as del_bi,
      (select count(*) from dtb_login_history h where h.member_id in (select id from delmem)) as del_lh,
      (select count(*) from dtb_login_history h where h.member_id in (select id from mem)) as all_lh`, b.ctx.params)[0] as Row;
  console.log(`\n${"ID".padStart(4)} 段 ${"拒否URL".padStart(7)} 消す  メンバーID（参照）  名前`);
  for (const r of list) {
    console.log(`${r.id!.padStart(4)}  ${r.stage} ${String(r.roles).padStart(7)} ${r.ok === "true" ? "はい" : "いいえ"}  ${r.members ?? "-"}${r.refs ? `（${r.refs}）` : ""}${r.bad === "true" ? "（E2E のメンバーと確かめられない）" : ""}  ${r.name}`);
  }
  console.log(`\n段1: 権限 ${cnt.c1}・拒否URLの設定 ${cnt.r1}・メンバー ${cnt.m1}／段2: 権限 ${cnt.c2}・拒否URLの設定 ${cnt.r2}・メンバー ${cnt.m2}`);
  console.log(`対象のメンバーのログイン履歴: ${cnt.all_lh} 件`);
  console.log(`消す: 権限 ${cnt.ok_n}・拒否URLの設定 ${cnt.ok_roles}・メンバー ${cnt.del_m}（編集可能店舗 ${cnt.del_bi}${mode === "login-history" ? `・ログイン履歴 ${cnt.del_lh}` : ""}）・権限の欄を空にするメンバー ${cnt.clr_m}`);
  const okIdsA = list.filter((r) => r.ok === "true").map((r) => r.id!);
  const before = authSnapshot(okIdsA);
  console.log(`今: 権限 ${before.auth_all}（画面に出る ${before.auth_view}）・アクセスURL ${before.url_n}・チェック欄 ${before.checkbox}`);
  if (backup) {
    const lines = ["権限ID\t段\t権限の名前\t拒否URLの設定の件数\tメンバーID\t消す"];
    for (const r of list) lines.push([r.id, r.stage, r.name, r.roles, r.members ?? "", r.ok === "true" ? "消す" : "残す"].join("\t"));
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.writeFileSync(backup, lines.join("\n") + "\n");
    console.log(`控え: ${backup}`);
  }
  if (!execute) { console.log("\n数えるだけで終わった（消すときは --execute）"); return; }
  if (okIdsA.length === 0) { console.log("\n消せる権限が無い"); return; }
  if (!backup) throw new Error("--execute のときは --backup <控えのファイル> を付ける（消す前に権限の名前・ID・メンバーIDを控える）");
  if (!yes && !(await confirm("本当に消すなら「消す」と入力する: "))) { console.log("やめた（何も消していない）"); return; }

  // 消す相手を番号で固める（このあと DB が変わっていれば、件数が合わずに取り消される）
  const pb = authBuild(fks, mode, true, okIdsA);
  const fixed = query(`${pb.cte}
    select (select string_agg(id::text, ',' order by id) from ok) as ok, (select string_agg(id::text, ',' order by id) from delmem) as del,
      (select string_agg(id::text, ',' order by id) from clrmem) as clr,
      (select count(*) from dtb_authority_role r where r.authority_id in (select id from ok)) as roles,
      (select count(*) from dtb_member_base_info i where i.member_id in (select id from delmem)) as bi,
      (select count(*) from dtb_login_history h where h.member_id in (select id from delmem)) as lh`, pb.ctx.params)[0] as Row;
  if (fixed.ok !== okIdsA.join(",")) throw new Error(`止めた: 消す権限が数えたときと違う（${fixed.ok}）。E2E を同時に流していないか確かめる`);
  const del = String(fixed.del ?? "").split(",").filter(Boolean), clr = String(fixed.clr ?? "").split(",").filter(Boolean);
  const owner = (sel: string, requireRoles: boolean) => {
    const ob = authBuild(fks, mode, requireRoles, okIdsA);
    return { sql: `${ob.cte}\nselect id from ${sel}`, params: ob.ctx.params };
  };
  const steps: DeleteStep[] = [];
  if (Number(fixed.bi) > 0) steps.push({ table: "dtb_member_base_info", column: "member_id", ids: del, owner: owner("delmem", true), expected: Number(fixed.bi) });
  if (mode === "login-history" && Number(fixed.lh) > 0) steps.push({ table: "dtb_login_history", column: "member_id", ids: del, owner: owner("delmem", true), expected: Number(fixed.lh) });
  if (del.length) steps.push({ table: "dtb_member", column: "id", ids: del, owner: owner("delmem", true), expected: del.length });
  if (clr.length) steps.push({ table: "dtb_member", column: "id", ids: clr, owner: owner("clrmem", true), expected: clr.length, setNull: ["authority_id"] });
  if (Number(fixed.roles) > 0) steps.push({ table: "dtb_authority_role", column: "authority_id", ids: okIdsA, owner: owner("ok", true), expected: Number(fixed.roles) });
  // 拒否URLの設定を消した後は「設定がある」の条件が外れるので、最後の段だけ「シードの管理者以外の設定が無い」で確かめる
  steps.push({ table: "mtb_authority", column: "id", ids: okIdsA, owner: owner("ok", false), expected: okIdsA.length });
  const got = deleteOwnRowsSteps(`e2e_cleanup authority（権限 ${okIdsA.length} 件・${mode}）`, steps);
  console.log(`\n消した: ${steps.map((s, i) => `${s.table}${s.setNull ? "（空にした）" : ""} ${got[i]}`).join("・")}`);

  const after = authSnapshot(okIdsA);
  console.log(`\n確かめ（消す前 → 消した後）:`);
  let same = true;
  for (const k of ["auth_keep_n", "auth_keep_md5", "role_keep_n", "role_keep_md5", "url_n", "url_md5", "shop_n"]) {
    const eq = before[k] === after[k];
    if (!eq) same = false;
    console.log(`  触れない ${k.padEnd(14)} ${before[k]} → ${after[k]}  ${eq ? "同じ" : "違う"}`);
  }
  for (const k of ["auth_all", "auth_view", "checkbox", "target_auth", "target_role", "target_member", "member_auth_null", "member_keep_n"]) console.log(`  ${k.padEnd(23)} ${before[k]} → ${after[k]}`);
  if (Number(after.target_auth) !== 0 || Number(after.target_role) !== 0 || Number(after.target_member) !== 0) same = false;
  console.log(same ? "触れない行は変わっていない。対象の権限・拒否URLの設定・メンバーは残っていない" : "想定と違う（上の表を確かめる）");
  if (!same) process.exitCode = 1;
}

async function confirm(msg: string): Promise<boolean> {
  if (!process.stdin.isTTY) { console.error("確認の入力ができない（端末でない）。確かめたうえで --yes を付ける"); return false; }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = await new Promise<string>((res) => rl.question(msg, res));
  rl.close();
  return ans.trim() === "消す";
}

function usage(): never {
  console.error(`使い方: tools/dev_env.sh npx tsx tools/e2e_cleanup.ts <${ORDER.join("|")}> [--execute [--yes]] [--with-own-links] [--limit N]`);
  console.error(`        tools/dev_env.sh npx tsx tools/e2e_cleanup.ts authority [--members stop|login-history|clear] [--backup <控えのファイル>] [--id-range 15-48] [--execute [--yes]]`);
  process.exit(2);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const name = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a));
  if (!name || (!PLANS[name] && name !== "authority")) usage();
  const known = new Set(["--execute", "--yes", "--with-own-links", "--limit", "--members", "--backup", "--id-range"]);
  for (const a of args) if (a.startsWith("--") && !known.has(a)) usage();
  const execute = args.includes("--execute");
  const yes = args.includes("--yes");
  if (name === "authority") {
    if (DB_MODE === "none") throw new Error(`E2E_ENV=${ENV_NAME} は DB の接続先が無い（トンネルを開いて tools/dev_env.sh から流す）`);
    if (execute && process.env.E2E_DB_WRITE !== "1") throw new Error("--execute は E2E_DB_WRITE=1 のときだけ（tools/dev_env.sh が立てる）");
    const mi = args.indexOf("--members"), bi = args.indexOf("--backup");
    const mode = (mi >= 0 ? args[mi + 1] : "stop") as MemberMode;
    if (!["stop", "login-history", "clear"].includes(mode)) usage();
    if (bi >= 0 && !args[bi + 1]) usage();
    const ri = args.indexOf("--id-range");
    if (ri >= 0) {
      const m = /^(\d+)-(\d+)$/.exec(args[ri + 1] ?? "");
      if (!m || Number(m[1]) > Number(m[2])) usage();
      AUTH_RANGE = [Number(m[1]), Number(m[2])];
      console.log(`権限IDの範囲: ${AUTH_RANGE[0]}〜${AUTH_RANGE[1]}（この外の権限は対象にしない）`);
    }
    return authorityMain(execute, yes, mode, bi >= 0 ? path.resolve(args[bi + 1]) : undefined);
  }
  const withOwn = args.includes("--with-own-links");
  const li = args.indexOf("--limit");
  const limit = li >= 0 ? Number(args[li + 1]) : Infinity;
  if (li >= 0 && !(limit >= 1)) usage();
  if (DB_MODE === "none") throw new Error(`E2E_ENV=${ENV_NAME} は DB の接続先が無い（トンネルを開いて tools/dev_env.sh から流す）`);
  if (execute && process.env.E2E_DB_WRITE !== "1") throw new Error("--execute は E2E_DB_WRITE=1 のときだけ（tools/dev_env.sh が立てる）");

  const plan = PLANS[name];
  const nodes = flatten(plan, withOwn);
  console.log(`環境: ${ENV_NAME}（DB: ${DB_MODE}）／対象: ${plan.label}／${execute ? "消す（--execute）" : "数えるだけ"}${withOwn ? "／--with-own-links" : ""}`);
  console.log(`実行の印: 正規表現 ${RE_UPPER}${plan.mark.some((m) => m.login) ? `（ログインIDは小文字にして ${RE_LOGIN}）` : ""}、印の範囲 ${MARK_LO}〜${MARK_HI}（${MARK_FROM} 〜 今）`);
  console.log(`印を見る列: ${plan.table}.${plan.mark.map((m) => m.col).join(" / ")}${nodes.filter((n) => n.mark).map((n) => `、${n.table}.${n.mark!.map((m) => m.col).join(" / ")}`).join("")}`);
  if (plan.note) console.log(`注: ${plan.note}`);
  const skippedOwn = flatten(plan, true).filter((n) => n.own).map((n) => n.table);
  if (!withOwn && skippedOwn.length) console.log(`注: 子の付属の行（${skippedOwn.join("・")}）は消さない。これらから参照されている行は残る。一緒に消すなら --with-own-links`);

  const fks = loadFks([...new Set(nodes.filter((n) => n.key).map((n) => n.table))]);
  checkFks(nodes, fks);
  const labels = build(plan, nodes, fks).blockers.map((b) => b.label);
  const before = stats(plan, nodes, fks, true);
  show(plan, nodes, before, labels);
  if (!execute) { console.log("\n数えるだけで終わった（消すときは --execute）"); return; }
  if (before.ok === 0) { console.log("\n消せる行が無い"); return; }
  const n = Math.min(before.ok, limit);
  console.log(`\n${plan.label} ${n} 件（と子の行）を、${plan.batch} 件ずつ消す。印の無い行は消さない`);
  if (!yes && !(await confirm("本当に消すなら「消す」と入力する: "))) { console.log("やめた（何も消していない）"); return; }

  let done = 0;
  let prev = before;
  const order = postOrder(nodes);
  for (let pass = 1; pass <= 10 && done < limit; pass++) {
    const ids = okIds(plan, nodes, fks).slice(0, limit - done);
    if (ids.length === 0) break;
    if (pass > 1) console.log(`\n${pass} 回目: 前の回で参照が外れた ${ids.length} 件`);
    const doneBefore = done;
    for (let s = 0; s < ids.length; s += plan.batch) {
      const batch = ids.slice(s, s + plan.batch);
      const pb = build(plan, nodes, fks, batch);
      const cols = [`(select count(*) from ok) as ok_n`];
      for (const x of nodes.slice(1)) cols.push(`(select count(*) from n${x.i} where root in (select root from ok)) as c${x.i}`);
      for (const x of nodes) if (x.i > 0 && x.key && nodes.some((m) => m.parent === x.i)) cols.push(`(select string_agg(k::text, ',' order by k) from n${x.i} where root in (select root from ok)) as k${x.i}`);
      const r = query(`${pb.cte}\nselect ${cols.join(", ")}`, pb.ctx.params)[0] as Row;
      if (Number(r.ok_n) !== batch.length) throw new Error(`止めた: 消せるはずの ${batch.length} 件のうち ${r.ok_n} 件しか確かめられない（途中で DB が変わった）`);
      const keysOf = (i: number): string[] => (i === 0 ? batch : String(r[`k${i}`] ?? "").split(",").filter(Boolean));
      const steps: DeleteStep[] = [];
      const expectDel = nodes.map(() => 0);
      for (const x of order) {
        const owner = (i: number) => {
          const ob = build(plan, nodes, fks, batch);
          return { sql: `${ob.cte}\nselect ${i === 0 ? "root" : `p.k from n${i} p where p.root in (select root from ok)`}${i === 0 ? " from ok" : ""}`, params: ob.ctx.params };
        };
        if (x.i === 0) { steps.push({ table: x.table, column: plan.key, ids: batch, owner: owner(0), expected: batch.length }); expectDel[0] = batch.length; continue; }
        const cnt = Number(r[`c${x.i}`]);
        if (cnt === 0) continue;
        steps.push({ table: x.table, column: x.fk, ids: keysOf(x.parent), owner: owner(x.parent), expected: cnt });
        expectDel[x.i] = cnt;
      }
      const got = deleteOwnRowsSteps(`e2e_cleanup ${plan.name}（${done + 1}〜${done + batch.length} 件目）`, steps);
      done += batch.length;
      const now = stats(plan, nodes, fks, false);
      const line = nodes.map((x) => `${x.table} ${prev.total[x.i] - now.total[x.i]}`).join("・");
      console.log(`  ${done}/${n} 件: 消した ${got.reduce((a, b) => a + b, 0)} 行（${line}）／残りの印つき ${now.scope[0]} 件／印の無い ${plan.table} ${now.total[0] - now.scope[0]} 件`);
      for (const x of nodes) {
        const pk = before.total[x.i] - before.scope[x.i], nk = now.total[x.i] - now.scope[x.i];
        if (nk < pk) throw new Error(`止めた: 印の無い ${x.table} が ${pk} → ${nk} 件に減った`);
        if (nk > pk) console.log(`  （注: 印の無い ${x.table} が ${pk} → ${nk} 件に増えた。ほかの方の操作とみられる）`);
        if (now.scope[x.i] !== prev.scope[x.i] - expectDel[x.i]) throw new Error(`止めた: 印つきの ${x.table} が ${prev.scope[x.i]} → ${now.scope[x.i]} 件（${expectDel[x.i]} 件減るはず）。E2E を同時に流していないか確かめる`);
      }
      prev = now;
    }
    if (done === doneBefore) break;
  }

  const after = stats(plan, nodes, fks, true);
  show(plan, nodes, after, labels);
  console.log(`\n確かめ（印の無い行の件数・消す前 → 消した後）:`);
  let same = true;
  for (const x of nodes) {
    const a = before.total[x.i] - before.scope[x.i], b = after.total[x.i] - after.scope[x.i];
    if (a !== b) same = false;
    console.log(`  ${x.table.padEnd(26)} ${a} → ${b}  ${a === b ? "同じ" : "違う"}`);
  }
  console.log(same ? `印の無い行は変わっていない。${plan.label} を ${done} 件消した` : "印の無い行の件数が変わった（上の「違う」の表を確かめる）");
  if (!same) process.exitCode = 1;
}

main().catch((e) => { console.error(String((e as Error).message ?? e)); process.exit(1); });
