/**
 * A15-09 デッキ情報登録（デッキビルダーの API の POST /api/deck）の DB の参照と、E2E が作った行への書き足し。
 * 前半は spec/a15/a15-09.spec.ts、後半（「ここから」以降）は spec/a15/a15-09-r.spec.ts とシードの参照。
 * 参照は lib/db.ts（読み取り専用）。書き足しは lib/db_write.ts を通し、持ち主（E2E が作ったアーキタイプ）を確かめてから書く。
 * 物理名はこのファイルの SQL の中にだけ書き、呼び出す側には業務の言葉の関数名で見せる。A15-17・A15-18 と同じ参照は、そのまま読み替えて使う。
 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

export {
  アーキタイプの番号, カード画像の数, カードの番号, キャンペーンタグの番号, デッキのキャンペーンタグ, デッキの採用カード, デッキ画像のカード名, デッキを読む, フォーマットを探す,
  公開区分の番号, 名前のカードの数, 参照マスタの不足, 採用カード,
} from "./a15_17";
export { カードの最新の画像の番号, デッキの内容を読む, 区分別に読む, 区分別の文字列 } from "./a15_18";

const 真 = (v: unknown): boolean => v === true || v === "t" || v === "true";

export type デッキの詳細 = { 番号: string; 違反: boolean; 閲覧用トークン: string; 名前: string; プレイヤー: string; 公開区分: string };

/** デッキの詳細（削除されていないもの。無ければ null）。違反＝レギュレーション違反フラグ */
export function デッキの詳細を読む(デッキID: string): デッキの詳細 | null {
  const r = query(
    `select id::text as id, regulation_violation_flg::text as v, coalesce(display_token, '') as tok, coalesce(deck_name, '') as n,
            coalesce(player_id::text, '') as p, coalesce(disp_id::text, '') as d
       from dtb_deck where id = $1::int and deleted_at is null`, [デッキID]);
  if (!r.length) return null;
  return { 番号: String(r[0].id), 違反: 真(r[0].v), 閲覧用トークン: String(r[0].tok), 名前: String(r[0].n), プレイヤー: String(r[0].p), 公開区分: String(r[0].d) };
}

/** デッキ名のデッキ（削除されていないもの）の番号の一覧（古い順） */
export function 名前のデッキの番号(名: string): string[] {
  return query(`select id::text as id from dtb_deck where deck_name = $1 and deleted_at is null order by id`, [名]).map((r) => String(r.id));
}

/** デッキ名のデッキに紐づく採用カードの行数（メイン・サイド・統率・メイビー・アトラクション・ステッカーの全部） */
export function 名前のデッキの採用カード行数(名: string): number {
  const n = (t: string) => Number(query(`select count(*)::text as n from ${t} x join dtb_deck d on d.id = x.deck_id where d.deck_name = $1`, [名])[0]?.n ?? "0");
  return n("dtb_deck_card") + n("dtb_maybe_card") + n("dtb_attraction_card") + n("dtb_sticker_card");
}

/** 採用カードを配置ボードの番号（1〜6）ごとに「カード名×枚数」で読む（1〜3 はデッキカード、4・5・6 はメイビー・アトラクション・ステッカー。ステッカーの表にはカードの列が無いので、枚数だけ） */
export function 配置ボード別の採用カード(デッキID: string): Record<number, string[]> {
  const out: Record<number, string[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  for (const r of query(`select dc.board_id::text as b, c.name_jp as n, dc.count::text as k from dtb_deck_card dc join mtb_card c on c.id = dc.card_id where dc.deck_id = $1::int order by c.name_jp`, [デッキID])) {
    (out[Number(r.b)] ??= []).push(`${r.n}×${r.k}`);
  }
  const 他: [number, string][] = [[4, "dtb_maybe_card"], [5, "dtb_attraction_card"]];
  for (const [b, t] of 他) {
    for (const r of query(`select c.name_jp as n, x.count::text as k from ${t} x join mtb_card c on c.id = x.card_id where x.deck_id = $1::int order by c.name_jp`, [デッキID])) out[b].push(`${r.n}×${r.k}`);
  }
  // ステッカーの表にはカードの列が無い（デッキと枚数だけ）ので、カード名は読めない。行の枚数だけ読む
  for (const r of query(`select x.count::text as k from dtb_sticker_card x where x.deck_id = $1::int order by x.id`, [デッキID])) out[6].push(`（カード列なし）×${r.k}`);
  return out;
}

/** 公開範囲の番号が登録されているか（シード表の「公開範囲ID 4 は未登録」の確かめ） */
export function 公開範囲がある(番号: number): boolean {
  return Number(query(`select count(*)::text as n from mtb_disp where id = $1::int`, [番号])[0]?.n ?? "0") > 0;
}

/** 配置ボードの番号が登録されているか（シード表の「配置ボードID 7 は未登録」の確かめ） */
export function 配置ボードがある(番号: number): boolean {
  return Number(query(`select count(*)::text as n from mtb_board where id = $1::int`, [番号])[0]?.n ?? "0") > 0;
}

/** カードの特殊制限の登録数（同じカードに行があるか） */
export function 特殊制限の数(カードID: string): number {
  return Number(query(`select count(*)::text as n from mtb_special_restriction where card_id = $1::int`, [カードID])[0]?.n ?? "0");
}

/** アーキタイプの代表画像のカード名(日)（無ければ空） */
export function アーキタイプ画像のカード名(アーキタイプID: string): string {
  const r = query(
    `select c.name_jp as name from dtb_archetype a join mtb_card_image i on i.id = a.card_image_id
       join mtb_card_detail cd on cd.id = i.card_detail_id join mtb_card c on c.id = cd.card_id where a.id = $1::int`, [アーキタイプID]);
  return r.length ? String(r[0].name) : "";
}

/** カードの画像（表面）の番号の一覧（新しい順） */
export function カードの画像の番号一覧(カードID: string): string[] {
  return query(`select i.id::text as id from mtb_card_image i join mtb_card_detail d on d.id = i.card_detail_id where d.card_id = $1::int order by i.id desc`, [カードID]).map((r) => String(r.id));
}

/**
 * E2E が作ったアーキタイプの代表画像に、カード画像（番号）を設定する。シード表の「アーキタイプの代表画像を DB へ直接設定する」の作り
 * （画面の代表カード選択は、カード画像の番号を指定できないため）。持ち主の確かめは、アーキタイプ名が E2E の名前（結合試験アーキタイプA1509 で始まる）であること。
 */
export function アーキタイプの代表画像を設定する(what: string, アーキタイプID: string, カード画像ID: string): void {
  updateOwnRows(what, {
    table: "dtb_archetype", key: "id", ids: [アーキタイプID], set: { card_image_id: カード画像ID },
    owner: { sql: `select id from dtb_archetype where id = $1::int and name_jp like '結合試験アーキタイプA1509%'`, params: [アーキタイプID] },
  });
}

// ---- ここから: spec/a15/a15-09-r.spec.ts とシードの参照 ----

const 数 = (sql: string, p: (string | number)[] = []): number => Number(query(sql, p)[0]?.n ?? "0");

/** デッキ本体の件数（削除済みも含む全件。追加されないことの確かめ） */
export function デッキ本体の件数(): number { return 数(`select count(*)::text as n from dtb_deck`); }

/** 採用カードの件数（メイン・サイド・統率・メイビー・アトラクション・ステッカーの全件） */
export function 採用カードの件数(): number {
  return 数(`select ((select count(*) from dtb_deck_card) + (select count(*) from dtb_maybe_card) + (select count(*) from dtb_attraction_card) + (select count(*) from dtb_sticker_card))::text as n`);
}

/** プレイヤーが持つデッキの件数（削除済みも含む） */
export function プレイヤーのデッキ件数(プレイヤーID: string): number {
  return 数(`select count(*)::text as n from dtb_deck where player_id = $1::int`, [プレイヤーID]);
}

export type 保存されたデッキ = { 存在: boolean; 名前なし: boolean; 持ち主: string; 閲覧用トークン: string; レギュレーション違反: boolean };

/** デッキ本体の保存内容（持ち主・閲覧用トークン・レギュレーション違反フラグ・デッキ名が空か） */
export function 保存されたデッキを読む(デッキID: string): 保存されたデッキ {
  const r = query(
    `select (deck_name is null or deck_name = '') as noname, coalesce(player_id::text, '') as pid, coalesce(display_token, '') as tok,
            regulation_violation_flg as v from dtb_deck where id = $1::int`, [デッキID]);
  if (!r.length) return { 存在: false, 名前なし: false, 持ち主: "", 閲覧用トークン: "", レギュレーション違反: false };
  const t = (v: unknown) => v === true || v === "true" || v === "t" || v === "1";
  return { 存在: true, 名前なし: t(r[0].noname), 持ち主: String(r[0].pid), 閲覧用トークン: String(r[0].tok), レギュレーション違反: t(r[0].v) };
}

/** デッキのカードの採用枚数（カードの番号で。メイン・サイド・統率の領域） */
export function カードの採用枚数(デッキID: string, カードID: string): number[] {
  return query(`select count::text as n from dtb_deck_card where deck_id = $1::int and card_id = $2::int order by board_id`, [デッキID, カードID]).map((r) => Number(r.n));
}

/** カードの番号が登録されていないこと（0件の数。あれば呼び出し側で止める） */
export function カード番号の数(カードID: string | number): number { return 数(`select count(*)::text as n from mtb_card where id = $1::int`, [カードID]); }

/** 公開範囲の番号の数 */
export function 公開範囲の数(番号: string): number { return 数(`select count(*)::text as n from mtb_disp where id = $1::int`, [番号]); }

/** 配置ボードの番号の数 */
export function 配置ボードの数(番号: string): number { return 数(`select count(*)::text as n from mtb_board where id = $1::int`, [番号]); }
