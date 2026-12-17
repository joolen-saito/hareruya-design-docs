/**
 * B02-05 お気に入り商品セール通知（cron の回を待つ形）の DB の読み取り。書くのは E2E の試験会員の退会者フラグだけ（B0205の退会者フラグを立てる）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

export type B0205の会員 = {
  会員ID: string; 姓: string; 名: string; 会員ステータス: string; 都道府県: string; 国外: boolean; 退会: boolean;
  顧客グループID: string; 顧客グループ: string; 店内注文専用: boolean; 支店店内注文専用: boolean;
};
/** 会員の今の値（読むだけ） */
export function B0205の会員(会員ID: string): B0205の会員 | null {
  const r = query(
    `select c.id::text as id, coalesce(c.name01, '') as n1, coalesce(c.name02, '') as n2, coalesce(cs.name, c.customer_status_id::text) as st,
            coalesce(p.name, '') as pref, (c.pref_id = 48)::text as abroad, (coalesce(c.del_flg, 0) = 1)::text as wd,
            coalesce(g.id::text, '') as gid, coalesce(g.name, '') as gn, coalesce(g.shop_front_flg, false)::text as sf, coalesce(g.branch_shop_front_flg, false)::text as bf
       from dtb_customer c left join mtb_customer_status cs on cs.id = c.customer_status_id left join mtb_pref p on p.id = c.pref_id
       left join dtb_player pl on pl.customer_id = c.id left join dtb_customer_group g on g.id = pl.customer_group_id
      where c.id = $1::int order by pl.id limit 1`, [会員ID],
  )[0];
  if (!r) return null;
  return {
    会員ID: r.id ?? "", 姓: r.n1 ?? "", 名: r.n2 ?? "", 会員ステータス: r.st ?? "", 都道府県: r.pref ?? "", 国外: r.abroad === "true", 退会: r.wd === "true",
    顧客グループID: r.gid ?? "", 顧客グループ: r.gn ?? "", 店内注文専用: r.sf === "true", 支店店内注文専用: r.bf === "true",
  };
}

export type B0205のお気に入り = { 商品ID: string; 言語: string; その言語のセール中の規格: number };
/** 会員のお気に入り（商品・登録言語と、その言語の規格でセール中のものの数。読むだけ） */
export function B0205のお気に入り(会員ID: string): B0205のお気に入り[] {
  return query(
    `select fp.product_id::text as pid, l.code as lang,
            (select count(*) from dtb_product_class pc where pc.product_id = fp.product_id and pc.language_id = fp.language_id and pc.sale_flg)::text as n
       from dtb_favorite_product fp join dtb_player pl on pl.id = fp.player_id join mtb_language l on l.id = fp.language_id
      where pl.customer_id = $1::int order by fp.id`, [会員ID],
  ).map((r) => ({ 商品ID: r.pid ?? "", 言語: r.lang ?? "", その言語のセール中の規格: Number(r.n ?? 0) }));
}

export type B0205の規格 = { 規格ID: string; 言語: string; セール: boolean; 商品コード: string };
/** 商品の規格（言語・セールフラグ。読むだけ） */
export function B0205の規格(商品ID: string): B0205の規格[] {
  return query(
    `select pc.id::text as id, coalesce(l.code, '') as lang, pc.sale_flg::text as sale, coalesce(pc.product_code, '') as code
       from dtb_product_class pc left join mtb_language l on l.id = pc.language_id where pc.product_id = $1::int order by pc.id`, [商品ID],
  ).map((r) => ({ 規格ID: r.id ?? "", 言語: r.lang ?? "", セール: r.sale === "true", 商品コード: r.code ?? "" }));
}

/** 商品の名前（日本語・英語。読むだけ） */
export function B0205の商品名(商品ID: string): { 日本語: string; 英語: string } {
  const r = query(`select coalesce(name, '') as n, coalesce(name_en, '') as e from dtb_product where id = $1::int`, [商品ID])[0];
  return { 日本語: r?.n ?? "", 英語: r?.e ?? "" };
}

export type B0205のテンプレート = { テンプレートID: string; 名称: string; 件名: string; ヘッダー: string; フッター: string; ファイル名: string };
/** お気に入り商品セール通知のメールテンプレート（日本語 44・英語 45。読むだけ。共有の設定なので書き換えない） */
export function B0205のテンプレート(): { 日本語: B0205のテンプレート | null; 英語: B0205のテンプレート | null } {
  const rows = query(`select id::text as id, coalesce(name, '') as n, coalesce(mail_subject, '') as s, coalesce(header, '') as h, coalesce(footer, '') as f, coalesce(file_name, '') as fn
      from dtb_mail_template where file_name in ('Mail/Mall/sale_notification.twig', 'Mail/Mall/sale_notification.en.twig') order by id`);
  const m = (fn: string) => rows.filter((r) => r.fn === fn).map((r) => ({ テンプレートID: r.id ?? "", 名称: r.n ?? "", 件名: r.s ?? "", ヘッダー: r.h ?? "", フッター: r.f ?? "", ファイル名: r.fn ?? "" }));
  const jp = m("Mail/Mall/sale_notification.twig"), en = m("Mail/Mall/sale_notification.en.twig");
  return { 日本語: jp.length === 1 ? jp[0] : null, 英語: en.length === 1 ? en[0] : null };
}

/** メールの差出人などに使う、ルートの店舗の基本情報（読むだけ。共有の設定なので書き換えない。アドレスは画面・記録に出さない） */
export function B0205の基本情報(): { 店名: string; 代表: string; 返信先: string; 戻り先: string } | null {
  const r = query(`select coalesce(shop_name, '') as n, coalesce(email01, '') as e1, coalesce(email03, '') as e3, coalesce(email04, '') as e4 from dtb_base_info where id = 1`)[0];
  return r ? { 店名: r.n ?? "", 代表: (r.e1 ?? "").trim().toLowerCase(), 返信先: (r.e3 ?? "").trim().toLowerCase(), 戻り先: (r.e4 ?? "").trim().toLowerCase() } : null;
}

export type B0205の送信履歴 = {
  履歴ID: string; 会員ID: string; 送信日時: string; 送信日時ms: number; 件名: string; 本文: string; テンプレートID: string; テンプレート名: string;
};
/** 会員のメール送信履歴（ID の順。読むだけ） */
export function B0205の送信履歴(会員IDs: string[]): B0205の送信履歴[] {
  if (!会員IDs.length) return [];
  return query(
    `select h.id::text as id, coalesce(h.customer_id::text, '') as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd,
            (extract(epoch from h.send_date) * 1000)::bigint::text as sdms, coalesce(h.mail_subject, '') as subj, coalesce(h.mail_body, '') as body,
            coalesce(h.template_id::text, '') as tid, coalesce(t.name, '') as tn
       from dtb_mail_history h left join dtb_mail_template t on t.id = h.template_id
      where h.customer_id = any(string_to_array($1, ',')::int[]) order by h.id`, [会員IDs.join(",")],
  ).map((r) => ({ 履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "", 送信日時ms: Number(r.sdms ?? 0), 件名: r.subj ?? "", 本文: r.body ?? "", テンプレートID: r.tid ?? "", テンプレート名: r.tn ?? "" }));
}

/** 送信日時が [fromMs, toMs] で、テンプレートがお気に入り商品セール通知（日本語・英語）のメール送信履歴（会員を問わない。読むだけ。本文は返さない） */
export function B0205の回の送信履歴(テンプレートIDs: string[], fromMs: number, toMs: number): { 履歴ID: string; 会員ID: string; 送信日時: string; テンプレートID: string; 件名: string }[] {
  if (!テンプレートIDs.length) return [];
  return query(
    `select h.id::text as id, coalesce(h.customer_id::text, '') as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd,
            coalesce(h.template_id::text, '') as tid, coalesce(h.mail_subject, '') as subj
       from dtb_mail_history h
      where h.template_id = any(string_to_array($1, ',')::int[]) and h.send_date >= to_timestamp($2::bigint / 1000.0) and h.send_date <= to_timestamp($3::bigint / 1000.0) order by h.id`,
    [テンプレートIDs.join(","), String(Math.floor(fromMs)), String(Math.ceil(toMs))],
  ).map((r) => ({ 履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "", テンプレートID: r.tid ?? "", 件名: r.subj ?? "" }));
}

/** 店内注文専用・支店店内注文専用の、名前に印の無い（初めからある）顧客グループ（読むだけ。会員の所属を変えるだけで、グループは書き換えない） */
export function B0205の店内グループ(): { 店内: { id: string; 名称: string }[]; 支店店内: { id: string; 名称: string }[] } {
  // 並びは番号の順（id::text の別名で並べると「20」が「5」より前になる。12/03 の準備の回で、ほかの方の「test」（20）を選んでしまった）
  const rows = query(`select g.id::text as id, coalesce(g.name, '') as n, g.shop_front_flg::text as sf, g.branch_shop_front_flg::text as bf from dtb_customer_group g
      where (g.shop_front_flg or g.branch_shop_front_flg) and g.id < 100 order by g.id`);
  return {
    店内: rows.filter((r) => r.sf === "true" && r.bf !== "true").map((r) => ({ id: r.id ?? "", 名称: r.n ?? "" })),
    支店店内: rows.filter((r) => r.bf === "true" && r.sf !== "true").map((r) => ({ id: r.id ?? "", 名称: r.n ?? "" })),
  };
}

/**
 * 印つきの試験会員（@example.test）の退会者フラグを立てる（シード表の「管理画面の会員一覧で削除ボタンを押し退会済みにする」の代わり。
 * 管理画面の削除はスマレジの会員削除ジョブも登録するので、E2E の会員の行だけを DB で書く。B08-04・A15-01 と同じ。依頼者 2026-11-10・11-20）
 */
export function B0205の退会者フラグを立てる(what: string, 会員ID: string, メール: string): void {
  updateOwnRows(what, {
    table: "dtb_customer", key: "id", ids: [会員ID], set: { del_flg: 1 },
    owner: { sql: `select c.id from dtb_customer c where c.id = $1::int and c.email = $2 and c.email like '%@example.test'`, params: [会員ID, メール] },
  });
}

/** 会員の退会者フラグ（読むだけ。"1"/"0"） */
export function B0205の退会者フラグ(会員ID: string): string {
  return query(`select coalesce(del_flg::text, '') as d from dtb_customer where id = $1::int`, [会員ID])[0]?.d ?? "";
}

/**
 * 送信日時が [fromMs, toMs] で、テンプレートがお気に入り商品セール通知のメール送信履歴のうち、本文にその文字（印つきの商品名など）を含むもの
 * （会員の指定が空の履歴も拾うため、会員ではなく本文で引く。読むだけ）
 */
export function B0205の本文で引く送信履歴(テンプレートIDs: string[], 文字: string, fromMs: number, toMs: number): B0205の送信履歴[] {
  if (!テンプレートIDs.length) return [];
  return query(
    `select h.id::text as id, coalesce(h.customer_id::text, '') as cid, to_char(h.send_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as sd,
            (extract(epoch from h.send_date) * 1000)::bigint::text as sdms, coalesce(h.mail_subject, '') as subj, coalesce(h.mail_body, '') as body,
            coalesce(h.template_id::text, '') as tid, coalesce(t.name, '') as tn
       from dtb_mail_history h left join dtb_mail_template t on t.id = h.template_id
      where h.template_id = any(string_to_array($1, ',')::int[]) and position($2 in coalesce(h.mail_body, '')) > 0
        and h.send_date >= to_timestamp($3::bigint / 1000.0) and h.send_date <= to_timestamp($4::bigint / 1000.0) order by h.id`,
    [テンプレートIDs.join(","), 文字, String(Math.floor(fromMs)), String(Math.ceil(toMs))],
  ).map((r) => ({ 履歴ID: r.id ?? "", 会員ID: r.cid ?? "", 送信日時: r.sd ?? "", 送信日時ms: Number(r.sdms ?? 0), 件名: r.subj ?? "", 本文: r.body ?? "", テンプレートID: r.tid ?? "", テンプレート名: r.tn ?? "" }));
}
