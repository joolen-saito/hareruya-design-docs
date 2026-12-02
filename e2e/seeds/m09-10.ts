/**
 * M09-10 支店トップページ管理 のシード（実装したケースが使うもの）。正本: cases/M09-10_seed_data.tsv
 *
 * - タグの名称・商品コード・商品名は決め打ちの識別の値なので、実行の印を付ける（依頼者決定 2026-10-28）。
 * - 店舗は作らない（依頼者決定 2026-11-15「店舗は作るのもう禁止」「元々ある店舗を使うのはだめなの？」）。使い回す店舗の表（lib/store_create_ban.ts）の E2E の店舗を、店舗IDで選ぶ。
 *   正本の店名・省略名・支店URLは、選んだ店舗の店名・支店URLに読み替える（読み替えは reportSeedIssue に残す）。画面でも DB でも店舗登録画面は開かない。
 *   店舗の割り当て（店舗ID）: 221＝公開側反映確認データ（S-M09-10-PUBLIC。商品と在庫を足す共有のシード。ほかのシードの店舗と分ける）、
 *   4973＝タイルが0件の支店（S-M09-10-ZERO-TILES。同じ店舗に未登録位置用の商品 S-M09-10-FORMAT-PRODUCTS を足す共有のシード）、
 *   5006＝商品を足さない支店トップページ設定のシード（LOCAL 系・COMMON-APPLY・NO-BANNER・PARTIAL・LEGACY-NOTAG・INITIAL・DP-NOBANNER）、
 *   5007＝商品と在庫を足すケース専用のシード（033・048・051・052・058・059・062・064）。
 *   5006・5007 を使うシードは、ケースごとに前提の状態へ入れ直すので、シードを使い回さない（元に戻すことを登録する。lib/shared_restore.ts）。ケースは直列で流す（workers=1）。
 *   元からある店舗（ID 1〜31）は使わない（支店トップページの設定の書き換え・DBの準備をしないので、店舗が足りた）。DB で書くのは E2E の店舗だけ。
 *   在庫・ピックアップ設定を空に戻すのは、この機能のシードが作った商品（実行の印つきの商品コード）の、その店舗の分だけ。
 * - 正本の「省略名」は、画面では支店URL（店舗登録の支店URL）。ハイフンを含む省略名はDBへ直接設定する作り方なので、
 *   選んだ店舗の支店URLをそのまま省略名として使う（PM 方針 2026-11-10「画面で作れるものは代える」。条件付き）。
 * - タイルIDは画面に出ないので、シード表のとおり登録後に登録内容を参照して控える。DB確認の接続が無い環境では、
 *   「どの支店の何行目のタイルか」を文で控え、そのことをシードの問題として報告する（タイルIDそのものを使うのはDB確認のケースだけ）。
 * - 依頼者の方針（2026-11-30）で、支店共通（支店ID 1）は「書き換える前に控え、ケースの終わりに画面で元へ戻す」なら書き換えてよくなった。
 *   CBCOMMONKEEP-053（バナーリンクタグ）・CBLATESTCOM-060・CBOTHERCOM-063・CBPICKCOM-061（タイル4行）は、控えて戻す作りで書く（支店共通を控えて戻すことを登録する）。
 *   CBNOTILECOM-065（支店共通のタイル0件）は、画面でタイルを0件にできず、支店共通の行を DB で消すことになる（E2E の行でない）ので書かない。
 *   バナー画像は差し替えると元の画像が消え、上げ直すと保管名が変わる。053・060・063 ではバナー画像は書き換えない。
 *   CBCOMMONNEW-054（バナー画像の差し替え）は、依頼者の判断（2026-11-30「中身が同じなら戻ったとみなす」）で、元の画像の中身とURLを控え、
 *   ケースの終わりに元の中身の画像を上げ直し、中身のハッシュが元と同じことで戻った扱いにする（保管名・URLは戻らない）。
 *   タイルタグ未登録のタイル（057）は画面で作れず、支店共通を DB で書けないので書かない。
 *   以下は 2026-11-10 の方針のときの記述（053・060・063 以外は今もこのとおり）。
 * - 依頼者の方針（2026-11-10）: 支店共通（支店ID 1）・既存の支店のバナー画像・リンクタグ・タイルは書き換えない・消さない。
 *   S-M09-10-COMMON（支店共通へ書く）は、書き換えず、いまの内容を読むだけにする。支店共通の内容そのものを前提にするシード
 *   （CBCOMMONKEEP-053・CBCOMMONNEW-054・CBFMTNONE-057・CBLATESTCOM-060・CBPICKCOM-061・CBOTHERCOM-063・CBNOTILECOM-065）は書かない。
 *   DP-APPLIED/UNAPPLIED-049 は E2E の店舗だけを書き、支店共通はいまの内容を読んで比べる（2026-11-28 追加。IT-M09-10-007 と同じ扱い）。
 * - 画面で作れない準備（バナー画像を空にする・タイルを消す・タイルタグを空にする・ピックアップ対象にする）は、この実行で画面から作った
 *   E2E の店舗と「実行の印つき」の商品に限り、db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口を通す） でDBへ書く（注記に「DBで〜した」を残す）。
 * - 支店の登録と、支店トップページの設定（LOCAL 系）は全権限の管理者（SETUP_ADMIN）で行う（F01-02 と同じ）。
 *   商品の在庫を入れる支店（033・048・052・058・064）は、在庫編集の登録者と承認者を別のメンバーにする。
 */
import { Browser, Page, test } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { フィードを送って反映を待つ } from "../pages/admin/unisearch_feed";
import { writeTestData } from "../db/write_adapter";
import { available as DBがある } from "../lib/db";
import { FIXED_MARK, RUN_MARK, rc, rcFixed } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { Notes } from "../lib/notes";
import { Account, withAdminSession } from "../lib/session";
import { registerRestore } from "../lib/shared_restore";
import { getSeed } from "../lib/catalog";
import { E2Eの店舗 } from "../lib/store_create_ban";
import { 店舗の実際を読む } from "../lib/store_pick";
import { 店舗IDで選ぶ } from "../pages/admin/store_pick";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { ensureMember, ensureMemberFixed } from "../pages/admin/member";
import { タグを付けて商品を登録する, タグを用意する } from "../pages/admin/f01_02_setup";
import { downloadGoodsCsvTemplate } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { openProductEditByCode, publishImportedClass, readGoodsRootCategoryId } from "../pages/admin/m03_23_seed_products";
import { searchStockByCode } from "../pages/admin/m04_02_rc_stock";
import { loggedInMemberName, registerStockEdit, StockApprovalListPage } from "../pages/admin/stock_edit";
import {
  タイル入力, タイルの選択値, 支店トップページ管理, 支店トップページを設定する, 新バナー画像, 旧バナー画像, 画像ファイル, 編集可能店舗に加える,
} from "../pages/admin/m09_10_branch_toppage";
import { 支店トップ, 写しを避けて画像の中身 } from "../pages/front/m09_10_branch_top";
import { 支店のタイル, 支店のトップページ設定 } from "../db/m09_10_branch_toppage";
import { ensureAnalysisAdmin } from "./m12-common";

export const M0910_ADMIN: Account = { loginId: "m0910_admin", password: "Passw0rd!M0910" };

/** 正本の店名・タグの名称・商品コードなどに実行の印を付けた値 */
export const 印 = (正本: string): string => rc(正本);
/** タグの英語名。タグ管理の英語名は半角の英数字・記号・スペースだけなので、日本語の名称には使えない。正本の名称から決まる短い符号に印を付ける */
export const タグ英名 = (正本: string): string => {
  let h = 0;
  for (const ch of 正本) h = (h * 31 + ch.codePointAt(0)!) % 1_000_003;
  return `M0910 Tag ${h.toString(36).toUpperCase()} ${RUN_MARK}`;
};
/** 正本の支店URL（省略名）から、画面で入れられる支店URL（半角英数字＋印の小文字）を作る */
export const 支店URL = (正本: string): string => `${正本.replace(/[^0-9A-Za-z]/g, "").toLowerCase()}${RUN_MARK.toLowerCase()}`;

/** S-M09-10-TAGS の4つのタグ（正本の名称） */
export const 共有タグ = { 共通: "M0910共通バナータグ", A: "M0910バナータグA", B: "M0910バナータグB", その他: "M0910その他タグ" } as const;
export const タグ名 = (k: keyof typeof 共有タグ): string => 印(共有タグ[k]);

/** タイル（正本の「1行目=セレクトボックス1番目・フォーマット別特集・タグA、2行目=2番目・最新エキスパンション・タグB、3行目=3番目・ピックアップ商品、4行目=4番目・その他・その他タグ」） */
export const 標準のタイル = (): タイル入力[] => [
  { 位置: 1, 属性: "フォーマット別特集", タグ: タグ名("A") },
  { 位置: 2, 属性: "最新エキスパンション", タグ: タグ名("B") },
  { 位置: 3, 属性: "ピックアップ商品", タグ: null },
  { 位置: 4, 属性: "その他", タグ: タグ名("その他") },
];
/** 正本の例「4行とも『ピックアップ商品』でタイルタグは選ばない」 */
const 全部ピックアップ = (): タイル入力[] => ([1, 2, 3, 4] as const).map((位置) => ({ 位置, 属性: "ピックアップ商品", タグ: null }));

/** タイルが2行だけの状態（正本）を作る。画面は、足りない行（3・4行目）を「ピックアップ商品以外・タグ無し」で足して送り、保存できないので、3・4行目はピックアップ商品で登録し、あとで DB で消す */
const 二行と仮のピックアップ2行 = (): タイル入力[] => [...標準のタイル().slice(0, 2), { 位置: 3, 属性: "ピックアップ商品", タグ: null }, { 位置: 4, 属性: "ピックアップ商品", タグ: null }];

const issueOf = (seedId: string) => (m: string) => reportSeedIssue(seedId, m);

// ---- 使い回す店舗（店舗は作らない。店舗IDで選ぶ） ----

const 店 = { PUBLIC: "221", ZERO: "4973", 軽い: "5006", 商品: "5007" } as const;
/** シードごとの店舗ID。共有のシード（PUBLIC・ZERO-TILES）は専用の店舗。ほかは、ケースごとに入れ直す店舗（軽い＝商品なし、商品＝商品と在庫あり） */
const 店の割当: Record<string, string> = {
  "S-M09-10-PUBLIC": 店.PUBLIC, "S-M09-10-ZERO-TILES": 店.ZERO,
  "S-M09-10-LOCAL": 店.軽い, "S-M09-10-NO-BANNER": 店.軽い, "S-M09-10-PARTIAL": 店.軽い, "S-M09-10-LEGACY-NOTAG": 店.軽い,
  "S-M09-10-COMMON-APPLY-006": 店.軽い, "S-M09-10-COMMON-APPLY-007": 店.軽い, "S-M09-10-COMMON-APPLY-008": 店.軽い,
  "S-M09-10-LOCAL-017": 店.軽い, "S-M09-10-LOCAL-018": 店.軽い, "S-M09-10-LOCAL-027": 店.軽い, "S-M09-10-LOCAL-028": 店.軽い, "S-M09-10-LOCAL-029": 店.軽い, "S-M09-10-LOCAL-031": 店.軽い,
  "S-M09-10-PARTIAL-015": 店.軽い, "S-M09-10-INITIAL-047": 店.軽い, "S-M09-10-DP-NOBANNER-050": 店.軽い,
  // 049 は適用中の支店Pと未適用の支店Qを同時に要るので、P＝商品なしの店舗、Q＝商品ありの店舗（Q には商品を足さない）
  "S-M09-10-DP-APPLIED-049": 店.軽い, "S-M09-10-DP-UNAPPLIED-049": 店.商品,
  // 054 の公開確認用の支店（支店共通設定を適用。商品は足さない）
  "S-M09-10-CBCOMMONNEW-054": 店.軽い,
  "S-M09-10-LOCAL-033": 店.商品,
  "S-M09-10-QI-TILE-048": 店.商品, "S-M09-10-DP-ONEPROD-052": 店.商品, "S-M09-10-DP-MIXTILE-051": 店.商品,
  "S-M09-10-CBFMTOWN-058": 店.商品, "S-M09-10-CBLATESTNONE-059": 店.商品, "S-M09-10-CBOTHEROWN-064": 店.商品, "S-M09-10-CBPICKOWN-062": 店.商品,
  "S-M09-10-CBLATESTCOM-060": 店.商品, "S-M09-10-CBOTHERCOM-063": 店.商品, "S-M09-10-CBPICKCOM-061": 店.商品,
};
const 店の定め = (seedId: string): string => {
  const id = 店の割当[seedId];
  if (!id) throw new Error(`${seedId} に店舗を割り当てていない`);
  return id;
};
/** シードの店舗の、いまの店名と支店URL（ケースが使う。店舗の登録内容を読む） */
export const 試験店舗の店名 = (seedId: string): string => 店舗の実際を読む(店の定め(seedId)).店名;
export const 試験店舗の支店URL = (seedId: string): string => {
  const id = 店の定め(seedId);
  const u = 店舗の実際を読む(id).支店URL;
  if (!u) throw new Error(`店舗ID ${id}（${店舗の実際を読む(id).店名}）に支店URLが無く、支店トップページを開けない`);
  return u;
};
/** 店舗ID → 書き込みの持ち主の確かめ。DB に書いてよいのは E2E の店舗だけ（元からある店舗の設定は書かない） */
function E2Eの店舗の確かめ(支店ID: string): { 対象の確かめ: string; 確かめのparams: string[]; 印: string } {
  if (!E2Eの店舗.some((s) => s.id === 支店ID)) throw new Error(`店舗ID ${支店ID} は E2E の店舗ではない。元からある店舗の設定は DB で書かない（依頼者 2026-11-15）`);
  return { 対象の確かめ: "select shop_name from dtb_base_info where id = $1", 確かめのparams: [支店ID], 印: 店舗の実際を読む(支店ID).店名 };
}
/** この機能のシードが作る商品の商品コード（実行の印つき）。在庫・ピックアップ設定を空に戻す相手を、この商品だけに絞る */
const この機能の商品コード = "^(BAN-001-033|BAN-002-033|EXCLUDED-001-033|(FMT|LATEST|PICK|OTHER)-00[1-9]|EXCLUDED-001|M0910-[0-9A-Z-]+)-[0-9A-Z]+$";

/** 使い回す E2E の店舗を、前の実行の状態から、ケースの前提（タイル・ピックアップが空）へ戻す。この機能のシードが作った商品の、その店舗の分だけ DB で消す */
function 試験店舗を前提の状態に戻す(seedId: string, 支店ID: string, 商品あり: boolean): void {
  const 確かめ = { ...E2Eの店舗の確かめ(支店ID), 最大行数: 50 };
  const t = writeTestData({
    理由: `${seedId}: 使い回す E2E の店舗の、前の実行で残ったタイルを消す（設定は前提どおりに画面で入れ直す）`,
    sql: "delete from dtb_tile where base_info_id = $1", params: [支店ID], ...確かめ,
  });
  let n = 0;
  if (商品あり) {
    n = writeTestData({
      理由: `${seedId}: 使い回す E2E の店舗に前の実行の商品の在庫・ピックアップ設定が残ると、タイルの商品が前提と食い違うので、この機能のシードが作った商品の、その店舗の分だけ空に戻す`,
      sql: "update dtb_product_stock set stock = 0, pick_up_flg = false where base_info_id = $1 and (stock > 0 or pick_up_flg = true) and product_class_id in (select id from dtb_product_class where product_code ~ $2)",
      params: [支店ID, この機能の商品コード], ...確かめ, 最大行数: 500,
    });
  }
  reportSeedIssue(seedId, `使い回す E2E の店舗（店舗ID ${支店ID}）の前の実行の状態を、DBでこの機能の分だけ戻した（タイル ${t}行を削除${商品あり ? `・この機能の商品の在庫またはピックアップ設定が残った ${n}行を空に` : ""}）`);
}

/**
 * 店舗を、店舗IDで選び（店舗は作らない）、前提の状態へ戻して、店舗IDを返す。
 * ケースごとに入れ直す店舗（共有でない店舗の割り当て）は、シードを使い回さないよう、元に戻すことを登録する
 * （E2E の店舗の支店トップページの設定は、次のケースの前に入れ直すので、ケースの終わりには戻さない。戻したかの照合も、入れ直した設定を読むだけ）。
 */
async function 試験店舗を用意する(browser: Browser, seedId: string, 商品あり: boolean): Promise<string> {
  const id = 店の定め(seedId);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await 店舗IDで選ぶ(page, id, getSeed(seedId).論理名, issueOf(seedId), "支店トップページ設定の店舗");
  });
  試験店舗を前提の状態に戻す(seedId, id, 商品あり);
  if (id === 店.軽い || id === 店.商品) {
    registerRestore(`店舗ID ${id} の支店トップページ設定（${seedId}。ケースごとに入れ直す E2E の店舗なので戻さない）`, { 店舗ID: id, シード: seedId }, async () => { /* 次のケースの前に、前提へ入れ直す */ }, async () => true);
  }
  return id;
}

// ---- 管理者・タグ・画像・ブラウザ ----

defineSeed("S-M09-10-ADM", async ({ browser }) => {
  // 権限はコンテンツ管理を操作できる「システム管理者」（メンバー管理に、コンテンツ管理だけの権限が無い。M09-04 と同じ）
  await ensureAnalysisAdmin(browser, { 名前: "M09-10試験管理者", account: M0910_ADMIN, メール: "m0910_admin@example.test" });
});

defineSeed("S-M09-10-TAGS", async ({ browser, notes }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const keys = ["共通", "A", "B", "その他"] as const;
    for (let i = 0; i < keys.length; i++) notes.set(`〔タグID-M0910-共有${i + 1}〕`, await タグを用意する(page, タグ名(keys[i]), "S-M09-10-TAGS", タグ英名(共有タグ[keys[i]])));
  });
});

/**
 * S-M09-10-COMMON: 支店共通（支店ID 1）の設定。依頼者の方針により支店共通は書き換えない。
 * 支店共通のいまの内容を読むだけ（タイルIDは、DB確認の接続があれば参照、無ければ文で控える）。ケースは支店共通のいまの内容と比べる・表示を確かめる。
 */
defineSeed("S-M09-10-COMMON", { needs: ["S-M09-10-TAGS"] }, async ({ notes, seed }) => {
  const labels = [1, 2, 3, 4].map((i) => `〔タイルID-M0910-共有共通${i}〕`);
  if (DBがある) {
    const tiles = 支店のタイル("1");
    labels.forEach((l, i) => notes.set(l, tiles[i]?.タイルID ?? `支店共通の${i + 1}行目のタイル（登録なし）`));
  } else {
    labels.forEach((l, i) => notes.set(l, `支店共通の${i + 1}行目のタイル（番号は画面に出ず、DB確認の接続が無いので参照できない）`));
  }
  reportSeedIssue(seed.シードID, "支店共通（支店ID 1）は書き換えない方針のため、シード表の「バナー画像 common-banner.png・M0910共通バナータグ・タイル4件」は作らず、支店共通のいまの登録内容を読むだけにした。"
    + "ケースは支店共通のいまの内容と比べる（シード表の値そのものは確かめない）");
});

defineSeed("S-M09-10-IMAGES", async () => {
  // e2e/fixtures/m09-10 の2つのPNG（新＝青の縦縞、旧＝赤の横縞）。5MB以下で、中身が違うことを確かめる
  const 新 = 新バナー画像(); const 旧 = 旧バナー画像();
  if (新.length > 5 * 1024 * 1024 || 新.subarray(1, 4).toString() !== "PNG") throw new Error("S-M09-10-IMAGES: m0910-new-banner.png が5MB以下のPNGでない");
  if (新.equals(旧)) throw new Error("S-M09-10-IMAGES: m0910-new-banner.png と m0910-old-banner.png の中身が同じ");
});

defineSeed("S-M09-10-QI-BROWSER", async () => { /* 公開側は、ケースのページ（管理画面とは別の、ログインしていない新しいブラウザの状態）を日本語のURL /ja/ で、幅1280pxで開く */ });

/** 連携試験の管理者（登録者）と承認者。支店ごとに編集可能店舗を足していくので、実行の印つきのメンバーにする（前の実行の編集可能店舗と食い違わないように） */
// 連携試験の管理者・承認者は決まった印で1度だけ作り、実行をまたいで使い回す（依頼者の指示 2026-11-12「毎回作らずに1個でいけるやつは使い回す」。シード表も「共有可」）
export const QI管理者 = { 名前: () => rcFixed("M09-10連携試験管理者"), account: (): Account => ({ loginId: `m0910qi${FIXED_MARK.toLowerCase()}`, password: "Passw0rd-M0910QI" }) };
export const QI承認者 = { 名前: () => rcFixed("M09-10連携試験承認者"), account: (): Account => ({ loginId: `m0910qiap${FIXED_MARK.toLowerCase()}`, password: "Passw0rd-M0910QIAP" }) };
const QIのID = new Map<string, string>();

async function QIメンバーを用意する(browser: Browser, who: typeof QI管理者, key: string): Promise<void> {
  const shop = await 本店の店名(browser);
  const a = who.account();
  // 前の実行・前のケースで支店ごとに編集可能店舗を足してあるので、本店だけの前提へ直して使う（直すのは編集可能店舗だけ。支店は各ケースのシードが足す）
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMemberFixed(page, {
    名前: who.名前(), 所属店舗: shop, ログインID: a.loginId, メールアドレス: `${a.loginId}@example.test`, パスワード: a.password,
    権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
  }, (m) => reportSeedIssue(`S-M09-10-QI-${key}`, m)));
  QIのID.set(key, id);
}
defineSeed("S-M09-10-QI-ADM", async ({ browser }) => { await QIメンバーを用意する(browser, QI管理者, "ADM"); });
defineSeed("S-M09-10-QI-APPROVER", async ({ browser }) => { await QIメンバーを用意する(browser, QI承認者, "APPROVER"); });

// ---- 支店トップページ設定だけの支店（LOCAL 系） ----

type 支店の定め = {
  支店ID呼び名: string;
  画像名: string; タイル: () => タイル入力[];
  /** 1行目から順に控えるタイルIDの呼び名（シード表が控えると定めたものだけ） */
  タイルID呼び名?: string[];
  /** 登録後に、バナー画像欄の画像のURLの末尾のファイル名を控える呼び名 */
  ファイル名呼び名?: string;
  /** バナーリンクタグ（省略すると M0910バナータグA。null は未選択） */
  バナーリンクタグ?: keyof typeof 共有タグ | null;
  /** 画面で作れない準備を、試験店舗にDBで行う（タイルIDを控えたあとに呼ぶ） */
  後処理?: (c: { seedId: string; 支店ID: string }) => void;
};

/** DBで、E2E の店舗のバナー画像を空にする */
function バナー画像を空にする(c: { seedId: string; 支店ID: string }): void {
  const n = writeTestData({
    理由: `${c.seedId}: バナー画像未設定は画面で指定できないため、E2E の店舗のバナー画像を空にする`,
    sql: "update dtb_base_info set banner_image = null where id = $1",
    params: [c.支店ID], ...E2Eの店舗の確かめ(c.支店ID), 最大行数: 1,
  });
  reportSeedIssue(c.seedId, `バナー画像未設定は画面で指定できないため、DBで、E2E の店舗（店舗ID ${c.支店ID}）のバナー画像を空にした（${n}行）`);
}
/** DBで、試験店舗のタイルを消す（タイル属性がピックアップ商品のものだけ、または全部） */
function タイルを消す(c: { seedId: string; 支店ID: string }, 範囲: "全部" | "ピックアップ商品"): void {
  const n = writeTestData({
    理由: `${c.seedId}: タイルが少ない状態は画面で指定できない（画面は4行そろえて登録する）ため、E2E の店舗の仮のタイル（${範囲}）を削除する`,
    sql: 範囲 === "全部" ? "delete from dtb_tile where base_info_id = $1" : "delete from dtb_tile where base_info_id = $1 and tile_type_id = 4",
    params: [c.支店ID], ...E2Eの店舗の確かめ(c.支店ID), 最大行数: 4,
  });
  reportSeedIssue(c.seedId, `画面は4行そろえて登録するため、DBで、E2E の店舗（店舗ID ${c.支店ID}）の仮のタイル（${範囲}）を削除した（${n}行）`);
}
/** DBで、試験店舗のタイルのうち、タイル属性が 属性 のもののタイルタグを空にする */
function タイルタグを空にする(c: { seedId: string; 支店ID: string }, 属性: string): void {
  const n = writeTestData({
    理由: `${c.seedId}: ピックアップ商品以外のタイルタグ未選択は画面で保存できないため、E2E の店舗の「${属性}」のタイルのタイルタグを空にする`,
    sql: "update dtb_tile set tag_id = null where base_info_id = $1 and tile_type_id in (select id from mtb_tile_type where name = $2)",
    params: [c.支店ID, 属性], ...E2Eの店舗の確かめ(c.支店ID), 最大行数: 4,
  });
  reportSeedIssue(c.seedId, `ピックアップ商品以外のタイルタグ未選択は画面で保存できないため、DBで、E2E の店舗（店舗ID ${c.支店ID}）の「${属性}」のタイルのタイルタグを空にした（${n}行）`);
}
/** DBで、印つきの商品の、支店の在庫のピックアップ設定を有効にする */
function ピックアップにする(seedId: string, 支店ID: string, 商品コード: string[]): void {
  for (const code of 商品コード) {
    const n = writeTestData({
      理由: `${seedId}: ピックアップ対象は画面で指定できないため、この実行で作った印つきの商品（${code}）の、支店の在庫のピックアップ設定を有効にする`,
      sql: "update dtb_product_stock set pick_up_flg = true where base_info_id = $1 and stock_location_id = 1 and product_class_id in (select id from dtb_product_class where product_code = $2)",
      params: [支店ID, code], 対象の確かめ: "select product_code from dtb_product_class where product_code = $1", 確かめのparams: [code], 印: RUN_MARK, 最大行数: 5,
    });
    if (n < 1) throw new Error(`${seedId}: 商品 ${code} の支店 ${支店ID} の在庫が見つからず、ピックアップ設定を有効にできない`);
  }
  reportSeedIssue(seedId, `ピックアップ対象は画面で指定できないため、DBで、画面で作った印つきの商品（${商品コード.join("・")}）の、支店ID ${支店ID} の在庫のピックアップ設定を有効にした`);
}

/** タイルIDを控える。DB確認の接続があれば登録内容を参照し、無ければ「どの支店の何行目か」を文で控える */
function タイルIDを控える(seedId: string, notes: Notes, 支店ID: string, labels: string[]): void {
  if (!DBがある) {
    labels.forEach((l, i) => notes.set(l, `支店ID ${支店ID} の${i + 1}行目のタイル（番号は画面に出ず、DB確認の接続が無いので参照できない）`));
    reportSeedIssue(seedId, "DB確認の接続が無いので、タイルIDを参照できず、どの支店の何行目のタイルかを文で控えた");
    return;
  }
  const tiles = 支店のタイル(支店ID);
  if (tiles.length < labels.length) throw new Error(`${seedId}: 支店ID ${支店ID} のタイルが ${tiles.length} 件（${labels.length} 件のはず）`);
  labels.forEach((l, i) => notes.set(l, tiles[i].タイルID));
}

async function 支店トップの支店を作る(browser: Browser, seedId: string, notes: Notes, d: 支店の定め): Promise<void> {
  const issue = issueOf(seedId);
  const 店名 = 試験店舗の店名(seedId);
  const id = await 試験店舗を用意する(browser, seedId, seedId === "S-M09-10-LOCAL-033" || seedId === "S-M09-10-ZERO-TILES");
  notes.set(d.支店ID呼び名, id);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await 支店トップページを設定する(page, {
      支店名: 店名, 共通設定: false, 画像: 画像ファイル(d.画像名, 旧バナー画像()),
      バナーリンクタグ: d.バナーリンクタグ === null ? null : タグ名(d.バナーリンクタグ ?? "A"), タイル: d.タイル(),
    }, seedId, issue);
    if (d.ファイル名呼び名) {
      const p = new 支店トップページ管理(page);
      await p.開いて支店を選ぶ(店名);
      const url = await p.バナー画像欄のURL();
      const name = url.split("?")[0].split("/").pop() ?? "";
      if (!name) throw new Error(`${seedId}: 登録後のバナー画像欄に画像のURLが無い`);
      notes.set(d.ファイル名呼び名, name);
    }
  });
  if (d.タイルID呼び名) タイルIDを控える(seedId, notes, id, d.タイルID呼び名);
  d.後処理?.({ seedId, 支店ID: id });
}

function 共通適用の支店(n: string): Record<string, 支店の定め> {
  return {
    [`S-M09-10-COMMON-APPLY-${n}`]: {
      支店ID呼び名: `〔支店ID-M0910-${n}〕`, 画像名: `m0910-b-banner-${n}.png`, タイル: 標準のタイル,
      タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-${n}${x}〕`),
    },
  };
}

const LOCAL: Record<string, 支店の定め> = {
  "S-M09-10-LOCAL": {
    支店ID呼び名: "〔支店ID-M0910-共有東京〕", 画像名: "m0910-old-banner.png", タイル: 標準のタイル,
    タイルID呼び名: [1, 2, 3, 4].map((i) => `〔タイルID-M0910-共有東京${i}〕`),
  },
  "S-M09-10-LOCAL-017": {
    支店ID呼び名: "〔支店ID-M0910-017〕", 画像名: "m0910-old-banner-017.png", タイル: 標準のタイル,
    タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-017${x}〕`),
  },
  "S-M09-10-LOCAL-018": { 支店ID呼び名: "〔支店ID-M0910-018〕", 画像名: "m0910-old-banner-018.png", タイル: 標準のタイル },
  "S-M09-10-LOCAL-027": {
    支店ID呼び名: "〔支店ID-M0910-027〕", 画像名: "m0910-old-banner-027.png", タイル: 標準のタイル,
    タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-027${x}〕`),
  },
  "S-M09-10-LOCAL-028": {
    支店ID呼び名: "〔支店ID-M0910-028〕", 画像名: "m0910-old-banner-028.png", タイル: 全部ピックアップ,
    タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-028${x}〕`),
  },
  "S-M09-10-LOCAL-029": {
    支店ID呼び名: "〔支店ID-M0910-029〕", 画像名: "m0910-old-banner-029.png", タイル: 全部ピックアップ,
    ファイル名呼び名: "〔バナー画像ファイル名-M0910-029〕",
  },
  "S-M09-10-LOCAL-031": { 支店ID呼び名: "〔支店ID-M0910-031〕", 画像名: "m0910-old-banner-031.png", タイル: 全部ピックアップ },
  ...共通適用の支店("006"), ...共通適用の支店("007"), ...共通適用の支店("008"),
  "S-M09-10-PARTIAL": {
    支店ID呼び名: "〔支店ID-M0910-共有D〕", 画像名: "m0910-d-banner.png", タイル: 二行と仮のピックアップ2行,
    タイルID呼び名: ["〔タイルID-M0910-共有D1〕", "〔タイルID-M0910-共有D2〕"], 後処理: (c) => タイルを消す(c, "ピックアップ商品"),
  },
  "S-M09-10-PARTIAL-015": {
    支店ID呼び名: "〔支店ID-M0910-015〕", 画像名: "m0910-d-banner-015.png", タイル: 二行と仮のピックアップ2行,
    タイルID呼び名: ["〔タイルID-M0910-015A〕", "〔タイルID-M0910-015B〕"], 後処理: (c) => タイルを消す(c, "ピックアップ商品"),
  },
  "S-M09-10-NO-BANNER": {
    支店ID呼び名: "〔支店ID-M0910-共有C〕", 画像名: "m0910-c-banner.png", タイル: 標準のタイル,
    タイルID呼び名: [1, 2, 3, 4].map((i) => `〔タイルID-M0910-共有C${i}〕`), 後処理: バナー画像を空にする,
  },
  "S-M09-10-ZERO-TILES": {
    支店ID呼び名: "〔支店ID-M0910-共有E〕", 画像名: "m0910-e-banner.png", タイル: 全部ピックアップ, バナーリンクタグ: null,
    後処理: (c) => タイルを消す(c, "全部"),
  },
  "S-M09-10-LEGACY-NOTAG": {
    支店ID呼び名: "〔支店ID-M0910-共有G〕", 画像名: "m0910-g-banner.png", バナーリンクタグ: null,
    タイル: () => [{ 位置: 1, 属性: "その他", タグ: タグ名("その他") }, ...([2, 3, 4] as const).map((位置) => ({ 位置, 属性: "ピックアップ商品", タグ: null }))],
    タイルID呼び名: ["〔タイルID-M0910-共有G1〕"],
    後処理: (c) => { タイルタグを空にする(c, "その他"); タイルを消す(c, "ピックアップ商品"); },
  },
  "S-M09-10-INITIAL-047": { 支店ID呼び名: "〔支店ID-M0910-047〕", 画像名: "m0910-047-banner.png", タイル: 標準のタイル },
  "S-M09-10-DP-NOBANNER-050": {
    支店ID呼び名: "〔支店ID-M0910-050〕", 画像名: "m0910-050-banner.png", タイル: 標準のタイル, 後処理: バナー画像を空にする,
  },
  "S-M09-10-LOCAL-033": { 支店ID呼び名: "〔支店ID-M0910-033〕", 画像名: "m0910-old-banner-033.png", タイル: 全部ピックアップ },
  // 049 の未適用の支店Q（支店共通の内容とすべて異なる個別設定）
  "S-M09-10-DP-UNAPPLIED-049": {
    支店ID呼び名: "〔支店ID-M0910-049-Q〕", 画像名: "m0910-049-q-banner.png", バナーリンクタグ: "B",
    タイル: () => [
      { 位置: 1, 属性: "その他", タグ: タグ名("その他") }, { 位置: 2, 属性: "フォーマット別特集", タグ: タグ名("B") },
      { 位置: 3, 属性: "ピックアップ商品", タグ: null }, { 位置: 4, 属性: "最新エキスパンション", タグ: タグ名("A") },
    ],
  },
};
for (const [seedId, d] of Object.entries(LOCAL)) {
  defineSeed(seedId, { needs: ["S-M09-10-TAGS"] }, async ({ browser, notes }) => { await 支店トップの支店を作る(browser, seedId, notes, d); });
}
/**
 * S-M09-10-DP-APPLIED-049: 支店共通設定を適用中の支店P。店舗は作らず使い回す E2E の店舗を選び（前の実行のタイルは消す）、
 * 支店トップページ管理で支店共通設定を適用を選択のまま登録する（支店共通設定の区分だけを保存した状態）。
 */
defineSeed("S-M09-10-DP-APPLIED-049", { needs: ["S-M09-10-TAGS"] }, async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = issueOf(seedId);
  const 店名 = 試験店舗の店名(seedId);
  notes.set("〔支店ID-M0910-049-P〕", await 試験店舗を用意する(browser, seedId, false));
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const p = new 支店トップページ管理(page);
    await p.開いて支店を選ぶ(店名);
    if (!(await p.共通設定を適用.isChecked())) {
      issue("使い回す E2E の店舗のため、支店共通設定を適用が未選択だった（新しい支店の既定はチェックあり）。選択にしてから登録した");
      await p.共通設定を適用.check({ timeout: 20_000 });
    }
    await p.登録して保存を確かめる(`${seedId}: 支店トップページ管理の登録（${店名}・支店共通設定を適用）`, issue);
  });
});

/** LOCAL 系の支店の、試験店舗の店名と支店URL（ケースが使う） */
export const LOCALの店名 = (seedId: string): string => { if (!LOCAL[seedId]) throw new Error(`${seedId} は LOCAL 系でない`); return 試験店舗の店名(seedId); };
export const LOCALの支店URL = (seedId: string): string => { if (!LOCAL[seedId]) throw new Error(`${seedId} は LOCAL 系でない`); return 試験店舗の支店URL(seedId); };

// ---- 商品と支店の在庫 ----

type 作る商品 = { code: string; name: string; タグID: string | null };
type 価格 = { 基準価格: string; 販売価格: string; 買取価格: string; 原価単価: string };

/**
 * グッズ商品CSV登録で商品を作り、取込の規格を公開にし、タグを付け、支店の在庫を入庫・承認する。商品IDを返す（商品コード→商品ID）。
 * 登録者・承認者は、その支店を編集できる別々のメンバー。
 */
async function 商品と在庫を用意する(browser: Browser, seedId: string, a: {
  支店名: string; 登録者: Account; 承認者: Account; 承認者名: string; 商品: 作る商品[]; 価格: 価格; 在庫: number;
}): Promise<Map<string, string>> {
  const issue = issueOf(seedId);
  const ids = new Map<string, string>();
  await withAdminSession(browser, a.登録者, async (page) => {
    const categoryId = await readGoodsRootCategoryId(page);
    const region = Object.fromEntries((await downloadGoodsCsvTemplate(page)).headers.filter((h) => h.includes("地域") || h.includes("スマレジ連携")).map((h) => [h, "0"]));
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: `${seedId.toLowerCase()}-${Date.now()}.csv`, categoryId,
      common: { "購入グループ名称": "通常商品", ...region },
      lines: a.商品.map((p) => ({ code: p.code, nameJp: p.name, nameEn: p.name, branchStatus: "公開", values: { ...a.価格 } })),
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 180_000,
    });
    for (const p of a.商品) {
      const productId = await openProductEditByCode(page, p.code);
      await publishImportedClass(page, productId, { 商品コード: p.code, 言語: "日本語" }, `${seedId}: ${p.code}`, issue);
      await タグを付けて商品を登録する(page, productId, p.タグID, null, `${seedId}: ${p.code}`, issue);
      ids.set(p.code, productId);
    }
    for (const p of a.商品) {
      const stock = await searchStockByCode(page, { 商品コード: p.code, 店舗: a.支店名, 在庫区分: "EC-CUBE" });
      await stock.openEdit(stock.row(p.code, a.支店名, "EC-CUBE"));
      await registerStockEdit(page, { changeType: "入庫/その他", reason: "M09-10試験データ", quantity: String(a.在庫), purchasePrice: "10", approverName: a.承認者名 }, `${seedId}: ${p.code} の在庫編集`, issue);
    }
    const registrant = await loggedInMemberName(page);
    await withAdminSession(browser, a.承認者, async (ap) => {
      const list = new StockApprovalListPage(ap);
      await list.open(a.支店名);
      // 登録者は E2E の決まった管理者なので、前の回に承認されずに残った行（どれも E2E の印つきの商品）があれば合わせて承認する
      const rows = (await list.rowValues()).filter((r) => r.status === "未承認" && r.registrant === registrant);
      if (rows.length < a.商品.length) throw new Error(`${seedId}: 在庫編集の未承認の行が ${rows.length} 件（${a.商品.length} 件はあるはず）`);
      if (rows.length > a.商品.length) issue(`在庫編集承認一覧に、同じ登録者の前の回の未承認の行が ${rows.length - a.商品.length} 件あり、合わせて承認した（どれも E2E の印つきの商品）`);
      await list.approve(rows.map((r) => r.id), `${seedId}: 在庫編集の承認`, issue);
      await list.open(a.支店名);
      const after = (await list.rowValues()).filter((r) => rows.some((x) => x.id === r.id));
      if (after.some((r) => r.status === "未承認")) throw new Error(`${seedId}: 承認のあとも未承認のまま: ${after.map((r) => `${r.id}:${r.status}`).join(",")}`);
    });
    for (const p of a.商品) {
      const stock = await searchStockByCode(page, { 商品コード: p.code, 店舗: a.支店名, 在庫区分: "EC-CUBE" });
      const text = (await stock.row(p.code, a.支店名, "EC-CUBE").innerText()).replace(/\s+/g, " ");
      if (!new RegExp(`(^|\\D)${a.在庫}(\\D|$)`).test(text)) issue(`${p.code} の在庫一覧の行に在庫 ${a.在庫} が読み取れなかった（「${text.slice(0, 120)}」）`);
    }
  });
  return ids;
}

/** S-M09-10-LINK-PRODUCTS-033: BAN-001-033・BAN-002-033（バナータグA）と EXCLUDED-001-033（タグなし）。登録者・承認者はこのシード専用 */
defineSeed("S-M09-10-LINK-PRODUCTS-033", { needs: ["S-M09-10-LOCAL-033", "S-M09-10-TAGS"] }, async ({ browser, notes }) => {
  const seedId = "S-M09-10-LINK-PRODUCTS-033";
  const 支店名 = LOCALの店名("S-M09-10-LOCAL-033");
  const shop = await 本店の店名(browser);
  const 作る = async (役: string, 表示: string): Promise<{ 名前: string; account: Account }> => {
    const id = `m0910${役}033${RUN_MARK}`.toLowerCase();
    const 名前 = 印(`M0910${表示}-033`);
    const pass = "Passw0rd!M0910";
    await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMember(page, {
      名前, 所属店舗: shop, ログインID: id, メールアドレス: `${id}@example.test`, パスワード: pass, 権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [支店名, shop],
    }));
    return { 名前, account: { loginId: id, password: pass } };
  };
  const 登録者 = await 作る("r", "登録者"); const 承認者 = await 作る("a", "承認者");
  const tagA = notes.get("〔タグID-M0910-共有2〕");
  await 商品と在庫を用意する(browser, seedId, {
    支店名, 登録者: 登録者.account, 承認者: 承認者.account, 承認者名: 承認者.名前, 在庫: 10,
    価格: { 基準価格: "100", 販売価格: "100", 買取価格: "100", 原価単価: "10" },
    商品: [
      { code: 印("BAN-001-033"), name: 印("BAN-001-033"), タグID: tagA },
      { code: 印("BAN-002-033"), name: 印("BAN-002-033"), タグID: tagA },
      { code: 印("EXCLUDED-001-033"), name: 印("EXCLUDED-001-033"), タグID: null },
    ],
  });
  // 支店の商品一覧は検索サービス（ユニサーチ）の索引から描くので、フィードを送り、バナータグAの一覧に BAN-001-033 が出るまで待つ
  // （送っていなかったため、一覧が「0点」になり、EXCLUDED が出ないことの確かめが無意味に合格していた。2026-11-16 検証で指摘）
  const url = `${BASE_URL}/ja/${LOCALの支店URL("S-M09-10-LOCAL-033")}/products/search/tags/${tagA}`;
  const 待つ商品 = 印("BAN-001-033");
  await フィードを送って反映を待つ(browser, async (ctx) => {
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: "load", timeout: 120_000 });
    const card = page.locator(".p-hareruya-product-card").filter({ hasText: 待つ商品 });
    await card.first().waitFor({ state: "visible", timeout: 20_000 }).catch(() => undefined);
    const k = await card.count();
    return { ok: k > 0, 様子: `${url} の「${待つ商品}」のカード ${k} 件` };
  }, `${seedId}: 支店の商品一覧への反映`);
  reportSeedIssue(seedId, `作った商品を検索サービスの索引へ載せるため、ユニサーチフィードを送り、バナータグAの商品一覧（${url}）に「${待つ商品}」が出るまで待った`);
});

// ---- タイルに商品を載せる支店（048・052・058・064） ----

type 商品の支店 = {
  支店ID呼び名: string;
  /** 作るタグ（正本の名称） */
  タグ: string[];
  商品: { code: string; name: string; タグ: string | null; 商品ID呼び名?: string; 既存タグID?: string }[];
  /** タイル（作ったタグは正本の名称で、共有のタグは S-M09-10-TAGS の鍵で書く） */
  タイル: (作ったタグ: (正本: string) => string) => タイル入力[];
  /** バナー画像のファイル名とバナーリンクタグ（正本が任意の画像・未指定とするものは null） */
  画像名: string; 新しい画像: boolean; バナーリンクタグ: string | null;
  価格?: 価格; 在庫?: number;
  /** 作ったタグの名称（正本）→控える呼び名 */
  タグID呼び名?: Record<string, string>;
  タイルID呼び名?: string[];
  /** 画面で作れない準備を、試験店舗・この実行の印つきの商品にDBで行う */
  後処理?: (c: { seedId: string; 支店ID: string; browser: Browser }) => void | Promise<void>;
  /**
   * 支店共通設定を適用する支店（060・063）。支店の側は「支店共通設定を適用」を選んだまま登録し、支店共通（支店ID 1）のタイル4行をこの値に書き換える
   * （書き換える前に元の値を控え、ケースの終わりに画面で元へ戻す。支店共通のバナー画像・バナーリンクタグは書き換えない）。
   * 支店の側の画像名・バナーリンクタグ・タイルは使わない。
   */
  支店共通のタイル?: (作ったタグ: (正本: string) => string) => タイル入力[];
  /** 支店共通のタイルで、商品を確かめるタイルの見出し（もっと見るの一覧が検索サービスの索引に載るのを待つ） */
  待つタイルの見出し?: (作ったタグ: (正本: string) => string) => string;
};

async function 商品の支店を作る(browser: Browser, seedId: string, notes: Notes, d: 商品の支店): Promise<void> {
  const issue = issueOf(seedId);
  const 店名 = 試験店舗の店名(seedId);
  const id = await 試験店舗を用意する(browser, seedId, true);
  notes.set(d.支店ID呼び名, id);
  // 管理画面のメンバー管理で、連携試験の管理者と承認者の編集可能店舗にこの支店を加える
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const k of ["ADM", "APPROVER"]) {
      const mid = QIのID.get(k);
      if (!mid) throw new Error(`${seedId}: 連携試験の${k === "ADM" ? "管理者" : "承認者"}の管理者IDを控えていない`);
      await 編集可能店舗に加える(page, mid, 店名, seedId, issue);
    }
  });
  const タグID = new Map<string, string>();
  await withAdminSession(browser, QI管理者.account(), async (page) => {
    for (const t of d.タグ) タグID.set(t, await タグを用意する(page, 印(t), seedId, タグ英名(t)));
  });
  const ids = await 商品と在庫を用意する(browser, seedId, {
    支店名: 店名, 登録者: QI管理者.account(), 承認者: QI承認者.account(), 承認者名: QI承認者.名前(), 在庫: d.在庫 ?? 1,
    価格: d.価格 ?? { 基準価格: "500", 販売価格: "500", 買取価格: "300", 原価単価: "10" },
    商品: d.商品.map((p) => ({ code: 印(p.code), name: 印(p.name), タグID: p.既存タグID ?? (p.タグ === null ? null : タグID.get(p.タグ)!) })),
  });
  for (const [t, l] of Object.entries(d.タグID呼び名 ?? {})) notes.set(l, タグID.get(t)!);
  for (const p of d.商品) if (p.商品ID呼び名) notes.set(p.商品ID呼び名, ids.get(印(p.code))!);
  if (d.支店共通のタイル) {
    await 支店共通を適用する支店にする(browser, seedId, 店名, issue);
    await 支店共通のタイルを書き換える(browser, seedId, d.支店共通のタイル((t) => 印(t)), issue);
    if (d.待つタイルの見出し) await もっと見るの一覧への反映を待つ(browser, seedId, 試験店舗の支店URL(seedId), d.待つタイルの見出し((t) => 印(t)), d.商品.map((p) => 印(p.code)), issue);
    await d.後処理?.({ seedId, 支店ID: id, browser });
    return;
  }
  await withAdminSession(browser, QI管理者.account(), async (page) => {
    await 支店トップページを設定する(page, {
      支店名: 店名, 共通設定: false, 画像: 画像ファイル(d.画像名, d.新しい画像 ? 新バナー画像() : 旧バナー画像()),
      バナーリンクタグ: d.バナーリンクタグ, タイル: d.タイル((t) => 印(t)),
    }, seedId, issue);
  });
  if (d.タイルID呼び名) タイルIDを控える(seedId, notes, id, d.タイルID呼び名);
  await d.後処理?.({ seedId, 支店ID: id, browser });
}

/** 試験店舗の、この実行の印つきの商品にピックアップ指定を DB で足し、ピックアップ指定の商品一覧（検索サービスの索引から描く）に出るまで待つ（061。062 と同じ作り） */
async function ピックアップを足して一覧への反映を待つ(c: { seedId: string; 支店ID: string; browser: Browser }, 正本の商品コード: string): Promise<void> {
  const 待つ商品 = 印(正本の商品コード);
  ピックアップにする(c.seedId, c.支店ID, [待つ商品]);
  const url = `${BASE_URL}/ja/${試験店舗の支店URL(c.seedId)}/products/search?pick_up=1`;
  await フィードを送って反映を待つ(c.browser, async (ctx) => {
    const page = await ctx.newPage();
    try {
      await page.goto(url, { waitUntil: "load", timeout: 120_000 });
      const card = page.locator(".p-hareruya-product-card").filter({ hasText: 待つ商品 });
      await card.first().waitFor({ state: "visible", timeout: 20_000 }).catch(() => undefined);
      const k = await card.count();
      return { ok: k > 0, 様子: `${url} の「${待つ商品}」のカード ${k} 件` };
    } finally { await page.close(); }
  }, `${c.seedId}: ピックアップ指定の商品一覧への反映`);
  reportSeedIssue(c.seedId, `ピックアップ指定をDBで足したあと、ユニサーチフィードを送り、ピックアップ指定の商品一覧（${url}）に「${待つ商品}」が出るまで待った`);
}

// ---- 支店共通（支店ID 1）を書き換えるシード（053・054・060・063。依頼者の方針 2026-11-30: もともとあるものは控えて、ケースの終わりに元へ戻す） ----

const 支店共通の選択肢 = "支店共通";
const 支店共通の支店ID = "1";

type 支店共通の控え = {
  バナー画像のURL: string; バナーの保管先: string;
  バナーリンクタグ: string; タイル: タイルの選択値[]; タイルのDB: [number, string, string][] | null;
};

/** 支店共通の、いまの登録内容を画面（と、DB確認の接続があれば DB）で読む */
async function 支店共通を読む(page: Page): Promise<支店共通の控え> {
  const p = new 支店トップページ管理(page);
  await p.開いて支店を選ぶ(支店共通の選択肢);
  return {
    バナー画像のURL: await p.バナー画像欄のURL(),
    バナーの保管先: DBがある ? 支店のトップページ設定(支店共通の支店ID).バナー画像 : "",
    バナーリンクタグ: await p.バナーリンクタグの選択値(), タイル: await p.タイルの選択値(),
    タイルのDB: DBがある ? 支店のタイル(支店共通の支店ID).map((t) => [t.位置, t.属性, t.タグID] as [number, string, string]) : null,
  };
}

/**
 * 支店共通のバナーリンクタグ・タイル4行を、書き換える前に控え、ケースの終わりに画面（支店トップページ管理の登録）で元へ戻すことを登録する。
 * バナー画像は書き換えない（差し替えるとアプリが元の画像を消し、画面で戻すと保管名が変わって元の値に戻らない）。登録の送信はバナー画像を選ばずに行うので、保管先はそのまま残る。
 * 画面で元へ戻せない形（バナー画像が無い・登録済みのタイルが4件でない・ピックアップ商品以外でタイルタグが無い行がある）なら、書き換えずに止める。
 */
async function 支店共通を控えて戻すことを登録する(browser: Browser, seedId: string, issue: (m: string) => void): Promise<支店共通の控え> {
  const 元 = await withAdminSession(browser, M0910_ADMIN, async (page) => {
    const v = await 支店共通を読む(page);
    const 表示 = await new 支店トップページ管理(page).タイルの表示();
    if (!v.バナー画像のURL) throw new Error(`${seedId}: 支店共通にバナー画像が無い。画面で元へ戻せないので書き換えない`);
    const 戻せない行 = 表示.filter((t) => t.属性 !== "ピックアップ商品" && t.タグ === "");
    if (表示.length !== 4 || 戻せない行.length) throw new Error(`${seedId}: 支店共通のタイルに、画面で元へ戻せない行がある（ピックアップ商品以外でタイルタグが無い行 ${戻せない行.length} 件／${表示.length} 行）。書き換えない`);
    if (v.タイルのDB && v.タイルのDB.length !== 4) throw new Error(`${seedId}: 支店共通の登録済みのタイルが ${v.タイルのDB.length} 件（画面は4行そろえて登録するので、4件でないと元へ戻せない）。書き換えない`);
    return v;
  });
  const 同じ = (a: 支店共通の控え): boolean =>
    a.バナー画像のURL === 元.バナー画像のURL && a.バナーの保管先 === 元.バナーの保管先
    && a.バナーリンクタグ === 元.バナーリンクタグ && JSON.stringify(a.タイル) === JSON.stringify(元.タイル)
    && JSON.stringify(a.タイルのDB) === JSON.stringify(元.タイルのDB);
  registerRestore(`支店共通（支店ID ${支店共通の支店ID}）のバナーリンクタグ・タイル4行（${seedId}）`,
    { バナー画像のURL: 元.バナー画像のURL, バナーの保管先: 元.バナーの保管先, バナーリンクタグ: 元.バナーリンクタグ, タイル: 元.タイル, タイルのDB: 元.タイルのDB },
    async () => {
      await withAdminSession(browser, M0910_ADMIN, async (page) => {
        const p = new 支店トップページ管理(page);
        await p.開いて支店を選ぶ(支店共通の選択肢);
        await p.バナーリンクタグ.selectOption(元.バナーリンクタグ, { timeout: 20_000 });
        for (let i = 0; i < 元.タイル.length; i++) await p.タイルを選択値で入れる(i + 1, 元.タイル[i]);
        await p.登録して保存を確かめる(`${seedId}: 支店共通を元へ戻す`, issue);
      });
    },
    async () => withAdminSession(browser, M0910_ADMIN, async (page) => 同じ(await 支店共通を読む(page))));
  // 戻しが時間切れでも動くよう、書き換えのあとのケースの制限時間を足す
  try { test.info().setTimeout(test.info().timeout + 900_000); } catch { /* テストの外では変えない */ }
  issue("支店共通（支店ID 1）は全員で使う設定のため、書き換える前にバナーリンクタグ・タイル4行の値を控え（.runs/shared_restore/journal.tsv）、ケースの終わりに支店トップページ管理の画面で元へ戻す（バナー画像は書き換えない）");
  return 元;
}

/** 支店共通のタイル4行を書き換える（バナー画像は選ばず、バナーリンクタグは元のまま） */
async function 支店共通のタイルを書き換える(browser: Browser, seedId: string, タイル: タイル入力[], issue: (m: string) => void): Promise<void> {
  await 支店共通を控えて戻すことを登録する(browser, seedId, issue);
  await withAdminSession(browser, M0910_ADMIN, async (page) => {
    const p = new 支店トップページ管理(page);
    await p.開いて支店を選ぶ(支店共通の選択肢);
    for (let i = 0; i < タイル.length; i++) await p.タイルを入れる(i + 1, タイル[i]);
    await p.登録して保存を確かめる(`${seedId}: 支店共通のタイルの登録`, issue);
  });
  issue("読み替え: シード表は支店共通にバナー画像 m0910-new-banner.png・バナーリンクタグ「M0910バナータグA」も登録するが、ケースはタイルの商品だけを確かめるので、支店共通のバナー画像・バナーリンクタグは書き換えず（元のまま）、タイル4行だけを書き換えた");
}

/** E2E の店舗を、支店トップページ管理で「支店共通設定を適用」を選んだまま登録する */
async function 支店共通を適用する支店にする(browser: Browser, seedId: string, 店名: string, issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, QI管理者.account(), async (page) => {
    const p = new 支店トップページ管理(page);
    await p.開いて支店を選ぶ(店名);
    if (!(await p.共通設定を適用.isChecked())) {
      issue("使い回す E2E の店舗のため、支店共通設定を適用が未選択だった（新しい支店の既定はチェックあり）。選択にしてから登録した");
      await p.共通設定を適用.check({ timeout: 20_000 });
    }
    await p.登録して保存を確かめる(`${seedId}: 支店トップページ管理の登録（${店名}・支店共通設定を適用）`, issue);
  });
}

/** 支店ECTOPのタイルの「もっと見る」で開く商品一覧（検索サービスの索引から描く）に、作った商品が出るまで、フィードを送って待つ */
async function もっと見るの一覧への反映を待つ(browser: Browser, seedId: string, 支店URL: string, 見出し: string, 商品コード: string[], issue: (m: string) => void): Promise<void> {
  let 一覧のURL = "";
  await フィードを送って反映を待つ(browser, async (ctx) => {
    const page = await ctx.newPage();
    try {
      const top = new 支店トップ(page);
      await top.開く(支店URL);
      const tile = top.タイル見出し(見出し);
      if ((await tile.count()) !== 1) return { ok: false, 様子: `支店ECTOP（${支店URL}）にタイル「${見出し}」が ${await tile.count()} 件` };
      一覧のURL = (await top.もっと見る(tile).first().getAttribute("href")) ?? "";
      if (!一覧のURL) return { ok: false, 様子: `タイル「${見出し}」に「もっと見る」のリンクが無い` };
      await page.goto(new URL(一覧のURL, page.url()).toString(), { waitUntil: "load", timeout: 120_000 });
      const card = page.locator(".p-hareruya-product-card").filter({ hasText: 商品コード[0] });
      await card.first().waitFor({ state: "visible", timeout: 20_000 }).catch(() => undefined);
      const k = await card.count();
      return { ok: k > 0, 様子: `${一覧のURL} の「${商品コード[0]}」のカード ${k} 件` };
    } finally { await page.close(); }
  }, `${seedId}: 「もっと見る」の商品一覧への反映`);
  issue(`作った商品を検索サービスの索引へ載せるため、ユニサーチフィードを送り、タイル「${見出し}」の「もっと見る」の商品一覧（${一覧のURL}）に「${商品コード[0]}」が出るまで待った`);
}

/**
 * S-M09-10-CBCOMMONKEEP-053: 支店共通のバナーリンクタグを M0910共通バナータグ（〔タグID-M0910-共有1〕）にする。書き換える前に控え、ケースの終わりに元へ戻す。
 * バナー画像は、シード表の m0910-cb053-banner.png をアップロードせず、支店共通のいまの画像をそのまま使う（差し替えると元の画像が消え、元へ戻せない）。
 * ケースが確かめるのは「登録の前後でファイル名が変わらないこと」なので、いまの保管名を〔バナー画像ファイル名-M0910-053〕として控える。
 * タイルは、いま登録済みの4件（入力チェックを通る組み合わせであることを確かめてから）のまま送る。
 */
defineSeed("S-M09-10-CBCOMMONKEEP-053", { needs: ["S-M09-10-ADM", "S-M09-10-TAGS"] }, async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = issueOf(seedId);
  await 支店共通を控えて戻すことを登録する(browser, seedId, issue);
  await withAdminSession(browser, M0910_ADMIN, async (page) => {
    const p = new 支店トップページ管理(page);
    await p.開いて支店を選ぶ(支店共通の選択肢);
    await p.バナーリンクタグを選ぶ(タグ名("共通"));
    await p.登録して保存を確かめる(`${seedId}: 支店共通のバナーリンクタグの登録`, issue);
    await p.開いて支店を選ぶ(支店共通の選択肢);
    if ((await p.選択中のバナーリンクタグ()) !== タグ名("共通")) throw new Error(`${seedId}: 支店共通のバナーリンクタグが「${タグ名("共通")}」にならない（${await p.選択中のバナーリンクタグ()}）`);
    const 保管先 = DBがある ? 支店のトップページ設定(支店共通の支店ID).バナー画像 : (await p.バナー画像欄のURL()).split("?")[0];
    const name = 保管先.split("/").pop() ?? "";
    if (!name) throw new Error(`${seedId}: 支店共通のバナー画像のファイル名を読めない`);
    notes.set("〔バナー画像ファイル名-M0910-053〕", name);
  });
  issue("読み替え: バナー画像はシード表の m0910-cb053-banner.png をアップロードせず、支店共通のいまのバナー画像をそのまま使い、その保管時のファイル名を〔バナー画像ファイル名-M0910-053〕として控えた"
    + "（差し替えるとアプリが元の画像ファイルを消し、元へ戻せない。ケースは登録の前後でファイル名が変わらないことを確かめる）。タイルは支店共通にいま登録済みの4件（入力チェックを通る組み合わせ）のまま送った");
});

/** 画像の中身の先頭の数バイトから、アップロードで渡す種類を決める（画面が受け付けるのは jpeg・png・gif・webp） */
function 画像の種類(b: Buffer): string | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(0, 3).toString("latin1") === "GIF") return "image/gif";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
const ハッシュ = (b: Buffer): string => createHash("sha256").update(b).digest("hex");

/** 支店共通のバナー画像欄の画像を、配信網の写しを避けて読む（読めなければ null） */
async function 支店共通のバナー画像の中身(page: Page, url: string): Promise<Buffer | null> {
  if (!url) return null;
  return (await 写しを避けて画像の中身(page, new URL(url, page.url()).toString())).body;
}

/**
 * 054（依頼者の判断 2026-11-30「中身が同じなら戻ったとみなす」）: 支店共通のバナー画像・バナーリンクタグ・タイル4行を控え、
 * ケースの終わりに、控えた元の画像の中身をバナー画像として上げ直し、バナーリンクタグ・タイル4行も元の値で登録する。
 * 差し替えるとアプリが元の画像ファイルを消し、上げ直すと保管名が変わるので、戻ったかは「画像の中身のハッシュが元と同じ」と
 * バナーリンクタグ・タイルが元と同じことで確かめる（画像のURL・保管名は戻らない）。
 * 元の画像の中身は .runs/shared_restore/ にファイルで残す（戻せなかったときに手で上げ直せるように）。
 */
async function 支店共通をバナー画像ごと控えて戻すことを登録する(browser: Browser, seedId: string, issue: (m: string) => void): Promise<支店共通の控え> {
  const { 元, 中身 } = await withAdminSession(browser, M0910_ADMIN, async (page) => {
    const v = await 支店共通を読む(page);
    const 表示 = await new 支店トップページ管理(page).タイルの表示();
    if (!v.バナー画像のURL) throw new Error(`${seedId}: 支店共通にバナー画像が無い。画面で元へ戻せないので書き換えない`);
    const 戻せない行 = 表示.filter((t) => t.属性 !== "ピックアップ商品" && t.タグ === "");
    if (表示.length !== 4 || 戻せない行.length) throw new Error(`${seedId}: 支店共通のタイルに、画面で元へ戻せない行がある（ピックアップ商品以外でタイルタグが無い行 ${戻せない行.length} 件／${表示.length} 行）。書き換えない`);
    if (v.タイルのDB && v.タイルのDB.length !== 4) throw new Error(`${seedId}: 支店共通の登録済みのタイルが ${v.タイルのDB.length} 件（画面は4行そろえて登録するので、4件でないと元へ戻せない）。書き換えない`);
    const b = await 支店共通のバナー画像の中身(page, v.バナー画像のURL);
    if (!b || b.length === 0) throw new Error(`${seedId}: 支店共通のいまのバナー画像（${v.バナー画像のURL}）の中身を読めない。上げ直して戻せないので書き換えない`);
    if (!画像の種類(b)) throw new Error(`${seedId}: 支店共通のいまのバナー画像が jpeg・png・gif・webp のどれでもない。上げ直せないので書き換えない`);
    if (b.length > 5 * 1024 * 1024) throw new Error(`${seedId}: 支店共通のいまのバナー画像が5MBを超える（${b.length}バイト）。画面で上げ直せないので書き換えない`);
    return { 元: v, 中身: b };
  });
  const 種類 = 画像の種類(中身)!;
  const 元の名前 = (元.バナー画像のURL.split("?")[0].split("/").pop() ?? "") || `common-banner.${種類.split("/")[1]}`;
  const 元のハッシュ = ハッシュ(中身);
  const 控えのファイル = path.resolve(__dirname, "..", ".runs", "shared_restore", `m0910-054-${RUN_MARK}-${元の名前}`);
  fs.mkdirSync(path.dirname(控えのファイル), { recursive: true });
  fs.writeFileSync(控えのファイル, 中身);
  const 同じ = async (page: Page): Promise<boolean> => {
    const a = await 支店共通を読む(page);
    const b = await 支店共通のバナー画像の中身(page, a.バナー画像のURL);
    return b !== null && ハッシュ(b) === 元のハッシュ
      && a.バナーリンクタグ === 元.バナーリンクタグ && JSON.stringify(a.タイル) === JSON.stringify(元.タイル)
      && JSON.stringify(a.タイルのDB) === JSON.stringify(元.タイルのDB);
  };
  registerRestore(`支店共通（支店ID ${支店共通の支店ID}）のバナー画像（中身）・バナーリンクタグ・タイル4行（${seedId}）`,
    { バナー画像のURL: 元.バナー画像のURL, バナーの保管先: 元.バナーの保管先, バナー画像のハッシュ: 元のハッシュ, 元の画像の控え: 控えのファイル, バナーリンクタグ: 元.バナーリンクタグ, タイル: 元.タイル, タイルのDB: 元.タイルのDB },
    async () => {
      await withAdminSession(browser, M0910_ADMIN, async (page) => {
        const p = new 支店トップページ管理(page);
        await p.開いて支店を選ぶ(支店共通の選択肢);
        // 戻すのは、画像の中身がまだ元と違うときだけ上げ直す（同じなら上げ直さない。上げ直すたびに保管名が変わる）
        const いま = await 支店共通のバナー画像の中身(page, await p.バナー画像欄のURL());
        if (!いま || ハッシュ(いま) !== 元のハッシュ) await p.バナー画像を選ぶ({ name: 元の名前, mimeType: 種類, buffer: fs.readFileSync(控えのファイル) });
        await p.バナーリンクタグ.selectOption(元.バナーリンクタグ, { timeout: 20_000 });
        for (let i = 0; i < 元.タイル.length; i++) await p.タイルを選択値で入れる(i + 1, 元.タイル[i]);
        await p.登録して保存を確かめる(`${seedId}: 支店共通を元へ戻す（元の画像の中身を上げ直す）`, issue);
      });
    },
    async () => withAdminSession(browser, M0910_ADMIN, async (page) => 同じ(page)));
  // 戻しが時間切れでも動くよう、書き換えのあとのケースの制限時間を足す
  try { test.info().setTimeout(test.info().timeout + 900_000); } catch { /* テストの外では変えない */ }
  issue(`支店共通（支店ID 1）は全員で使う設定のため、書き換える前にバナー画像の中身（ハッシュ ${元のハッシュ.slice(0, 16)}…・URL ${元.バナー画像のURL}）・バナーリンクタグ・タイル4行を控え（.runs/shared_restore/journal.tsv と ${path.basename(控えのファイル)}）、`
    + "ケースの終わりに、元の画像の中身を上げ直し、バナーリンクタグ・タイル4行も元の値で登録する。画像の保管名・URLは元に戻らないので、中身のハッシュが同じことで戻ったとみなす（依頼者の判断 2026-11-30）");
  return 元;
}

/**
 * S-M09-10-CBCOMMONNEW-054: 支店共通のバナー画像を m0910-old-banner-cb054.png（中身は fixtures の旧バナー画像）、バナーリンクタグを M0910共通バナータグにする。
 * 書き換える前に、支店共通のいまのバナー画像の中身などを控え、ケースの終わりに上げ直して戻す（上の関数）。タイルはいま登録済みの4件のまま送る。
 * 登録後の編集画面のバナー画像のURLを〔バナー画像URL-M0910-054〕として控える。
 * 公開確認用の支店は店舗を作らず、使い回す E2E の店舗を選び（前の実行のタイルは消す）、支店共通設定を適用を選択のまま登録する（DP-APPLIED-049 と同じ）。
 */
defineSeed("S-M09-10-CBCOMMONNEW-054", { needs: ["S-M09-10-ADM", "S-M09-10-TAGS"] }, async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = issueOf(seedId);
  const 店名 = 試験店舗の店名(seedId);
  notes.set("〔支店ID-M0910-054〕", await 試験店舗を用意する(browser, seedId, false));
  await 支店共通をバナー画像ごと控えて戻すことを登録する(browser, seedId, issue);
  await withAdminSession(browser, M0910_ADMIN, async (page) => {
    const p = new 支店トップページ管理(page);
    await p.開いて支店を選ぶ(支店共通の選択肢);
    await p.バナー画像を選ぶ(画像ファイル("m0910-old-banner-cb054.png", 旧バナー画像()));
    await p.バナーリンクタグを選ぶ(タグ名("共通"));
    await p.登録して保存を確かめる(`${seedId}: 支店共通のバナー画像・バナーリンクタグの登録`, issue);
    await p.開いて支店を選ぶ(支店共通の選択肢);
    const url = await p.バナー画像欄のURL();
    const b = await 支店共通のバナー画像の中身(page, url);
    if (!b || !b.equals(旧バナー画像())) throw new Error(`${seedId}: 登録後の支店共通のバナー画像（${url}）の中身が m0910-old-banner-cb054.png と違う`);
    notes.set("〔バナー画像URL-M0910-054〕", url);
  });
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const p = new 支店トップページ管理(page);
    await p.開いて支店を選ぶ(店名);
    if (!(await p.共通設定を適用.isChecked())) {
      issue("使い回す E2E の店舗のため、支店共通設定を適用が未選択だった（新しい支店の既定はチェックあり）。選択にしてから登録した");
      await p.共通設定を適用.check({ timeout: 20_000 });
    }
    await p.登録して保存を確かめる(`${seedId}: 支店トップページ管理の登録（${店名}・支店共通設定を適用）`, issue);
  });
  issue(`読み替え: 公開確認用の支店「試験支店CB-M0910-054」は店舗を作らず、使い回す E2E の店舗「${店名}」（店舗ID ${notes.get("〔支店ID-M0910-054〕")}）を使った。タイルは支店共通にいま登録済みの4件（入力チェックを通る組み合わせ）のまま送った`);
});

const 埋め草 = (): タイル入力[] => ([2, 3, 4] as const).map((位置) => ({ 位置, 属性: "その他", タグ: タグ名("その他") }));
const ピックアップ3 = (): タイル入力[] => ([2, 3, 4] as const).map((位置) => ({ 位置, 属性: "ピックアップ商品", タグ: null }));

export const 連番 = (接頭: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${接頭}-${String(i + 1).padStart(3, "0")}`);

/** 開発環境のタグ「スタンダード」「レガシー」「統率者」のタグID（シード表 S-M09-10-FORMAT-PRODUCTS が定めた値。共有のタグなので書き換えない・商品に付けるだけ） */
export const フォーマットタグID = { スタンダード: "9", レガシー: "11", 統率者: "14" } as const;

export const 商品の支店の定め: Record<string, 商品の支店> = {
  "S-M09-10-PUBLIC": {
    支店ID呼び名: "〔支店ID-M0910-共有F〕", タグ: ["モダン特集", "M0910最新タグ", "統率者"],
    タグID呼び名: { "モダン特集": "〔タグID-M0910-共有F1〕", "M0910最新タグ": "〔タグID-M0910-共有F2〕", "統率者": "〔タグID-M0910-共有F3〕" },
    商品: [
      ...連番("FMT", 4).map((c) => ({ code: c, name: c, タグ: "モダン特集" })),
      ...連番("LATEST", 4).map((c) => ({ code: c, name: c, タグ: "M0910最新タグ" })),
      ...連番("PICK", 4).map((c) => ({ code: c, name: c, タグ: null })),
      ...連番("OTHER", 4).map((c) => ({ code: c, name: c, タグ: "統率者" })),
      { code: "EXCLUDED-001", name: "EXCLUDED-001", タグ: null },
    ],
    価格: { 基準価格: "100", 販売価格: "100", 買取価格: "100", 原価単価: "10" }, 在庫: 10,
    タイル: (t) => [
      { 位置: 1, 属性: "フォーマット別特集", タグ: t("モダン特集") }, { 位置: 2, 属性: "最新エキスパンション", タグ: t("M0910最新タグ") },
      { 位置: 3, 属性: "ピックアップ商品", タグ: null }, { 位置: 4, 属性: "その他", タグ: t("統率者") },
    ],
    タイルID呼び名: [1, 2, 3, 4].map((i) => `〔タイルID-M0910-共有F${i}〕`),
    画像名: "m0910-f-banner.png", 新しい画像: false, バナーリンクタグ: "A",
    後処理: (c) => ピックアップにする(c.seedId, c.支店ID, 連番("PICK", 4).map(印)),
  },
  "S-M09-10-DP-MIXTILE-051": {
    支店ID呼び名: "〔支店ID-M0910-051〕", タグ: ["タグ甲M0910-051", "タグ乙M0910-051"],
    商品: [
      { code: "M0910-051-K1", name: "M0910-051-K1", タグ: "タグ甲M0910-051" },
      { code: "M0910-051-O1", name: "M0910-051-O1", タグ: "タグ乙M0910-051" },
      { code: "M0910-051-S1", name: "M0910-051-S1", タグ: null, 既存タグID: フォーマットタグID.スタンダード },
      { code: "M0910-051-L1", name: "M0910-051-L1", タグ: null, 既存タグID: フォーマットタグID.レガシー },
      { code: "M0910-051-C1", name: "M0910-051-C1", タグ: null, 既存タグID: フォーマットタグID.統率者 },
    ],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("タグ甲M0910-051") }, { 位置: 2, 属性: "その他", タグ: t("タグ乙M0910-051") }, { 位置: 3, 属性: "ピックアップ商品", タグ: null }, { 位置: 4, 属性: "ピックアップ商品", タグ: null }],
    画像名: "m0910-051-banner.png", 新しい画像: false, バナーリンクタグ: null,
    後処理: (c) => タイルを消す(c, "ピックアップ商品"),
  },
  "S-M09-10-CBLATESTNONE-059": {
    支店ID呼び名: "〔支店ID-M0910-059〕", タグ: ["タグM0910-CB059"],
    商品: [{ code: "M0910-059-Z1", name: "M0910-059-Z1", タグ: "タグM0910-CB059" }],
    タイル: () => [{ 位置: 1, 属性: "最新エキスパンション", タグ: タグ名("その他") }, ...埋め草()],
    画像名: "m0910-new-banner.png", 新しい画像: true, バナーリンクタグ: "A",
    後処理: (c) => タイルタグを空にする(c, "最新エキスパンション"),
  },
  "S-M09-10-CBPICKOWN-062": {
    支店ID呼び名: "〔支店ID-M0910-062〕", タグ: [],
    商品: [{ code: "M0910-062-Z1", name: "M0910-062-Z1", タグ: null }],
    タイル: () => [{ 位置: 1, 属性: "ピックアップ商品", タグ: null }, ...埋め草()],
    画像名: "m0910-new-banner.png", 新しい画像: true, バナーリンクタグ: "A",
    後処理: async (c) => {
      ピックアップにする(c.seedId, c.支店ID, [印("M0910-062-Z1")]);
      // 「もっと見る」（ピックアップ指定の商品一覧）は検索サービス（ユニサーチ）の索引から描くので、DBでピックアップ指定を足したあとにフィードを送り、一覧に出るまで待つ
      const url = `${BASE_URL}/ja/${試験店舗の支店URL(c.seedId)}/products/search?pick_up=1`;
      const 待つ商品 = 印("M0910-062-Z1");
      await フィードを送って反映を待つ(c.browser, async (ctx) => {
        const page = await ctx.newPage();
        try {
          await page.goto(url, { waitUntil: "load", timeout: 120_000 });
          const card = page.locator(".p-hareruya-product-card").filter({ hasText: 待つ商品 });
          await card.first().waitFor({ state: "visible", timeout: 20_000 }).catch(() => undefined);
          const k = await card.count();
          return { ok: k > 0, 様子: `${url} の「${待つ商品}」のカード ${k} 件` };
        } finally { await page.close(); }
      }, `${c.seedId}: ピックアップ指定の商品一覧への反映`);
      reportSeedIssue(c.seedId, `ピックアップ指定をDBで足したあと、ユニサーチフィードを送り、ピックアップ指定の商品一覧（${url}）に「${待つ商品}」が出るまで待った`);
    },
  },
  "S-M09-10-QI-TILE-048": {
    支店ID呼び名: "〔支店ID-M0910-QI001〕", タグ: ["QIタグ甲-001", "QIタグ乙-001"],
    商品: [
      { code: "M0910-QI001-A", name: "QIタイル商品甲-001", タグ: "QIタグ甲-001", 商品ID呼び名: "〔商品ID-M0910-QI001甲〕" },
      { code: "M0910-QI001-B", name: "QIタイル商品乙-001", タグ: "QIタグ乙-001", 商品ID呼び名: "〔商品ID-M0910-QI001乙〕" },
    ],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("QIタグ甲-001") }, ...ピックアップ3()],
    画像名: "qi-banner-001.png", 新しい画像: false, バナーリンクタグ: null,
  },
  "S-M09-10-DP-ONEPROD-052": {
    支店ID呼び名: "〔支店ID-M0910-052〕", タグ: ["タグ丙M0910-052"],
    商品: [{ code: "M0910-052-Z1", name: "M0910-052-Z1", タグ: "タグ丙M0910-052" }],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("タグ丙M0910-052") }, ...ピックアップ3()],
    画像名: "m0910-052-banner.png", 新しい画像: false, バナーリンクタグ: null,
  },
  "S-M09-10-CBFMTOWN-058": {
    支店ID呼び名: "〔支店ID-M0910-058〕", タグ: ["特集CB-M0910-058"],
    商品: [{ code: "M0910-058-Z1", name: "M0910-058-Z1", タグ: "特集CB-M0910-058" }],
    タイル: (t) => [{ 位置: 1, 属性: "フォーマット別特集", タグ: t("特集CB-M0910-058") }, ...埋め草()],
    画像名: "m0910-new-banner.png", 新しい画像: true, バナーリンクタグ: "A",
  },
  "S-M09-10-CBOTHEROWN-064": {
    支店ID呼び名: "〔支店ID-M0910-064〕", タグ: ["タグM0910-CB064"],
    商品: [{ code: "M0910-064-Z1", name: "M0910-064-Z1", タグ: "タグM0910-CB064" }],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("タグM0910-CB064") }, ...埋め草()],
    画像名: "m0910-new-banner.png", 新しい画像: true, バナーリンクタグ: "A",
  },
  // 支店共通設定を適用する支店（支店共通のタイル4行を書き換え、ケースの終わりに元へ戻す）
  "S-M09-10-CBLATESTCOM-060": {
    支店ID呼び名: "〔支店ID-M0910-060〕", タグ: ["タグM0910-CB060"],
    商品: [{ code: "M0910-060-Z1", name: "M0910-060-Z1", タグ: "タグM0910-CB060" }],
    タイル: () => [], 画像名: "", 新しい画像: false, バナーリンクタグ: null,
    支店共通のタイル: (t) => [{ 位置: 1, 属性: "最新エキスパンション", タグ: t("タグM0910-CB060") }, ...埋め草()],
    待つタイルの見出し: () => "最新エキスパンション",
  },
  "S-M09-10-CBOTHERCOM-063": {
    支店ID呼び名: "〔支店ID-M0910-063〕", タグ: ["タグM0910-CB063"],
    商品: [{ code: "M0910-063-Z1", name: "M0910-063-Z1", タグ: "タグM0910-CB063" }],
    タイル: () => [], 画像名: "", 新しい画像: false, バナーリンクタグ: null,
    支店共通のタイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("タグM0910-CB063") }, ...埋め草()],
    待つタイルの見出し: (t) => `${t("タグM0910-CB063")}のカード`,
  },
  // 061（2026-11-30 追加）: 支店共通のタイル1番目をピックアップ商品（タイルタグ未登録）、2〜4番目を埋め草にし（控えて戻す）、
  // ピックアップ指定は 062 と同じく、E2E の店舗・この実行の印つきの商品にだけ DB で足す
  "S-M09-10-CBPICKCOM-061": {
    支店ID呼び名: "〔支店ID-M0910-061〕", タグ: [],
    商品: [{ code: "M0910-061-Z1", name: "M0910-061-Z1", タグ: null }],
    タイル: () => [], 画像名: "", 新しい画像: false, バナーリンクタグ: null,
    支店共通のタイル: () => [{ 位置: 1, 属性: "ピックアップ商品", タグ: null }, ...埋め草()],
    後処理: (c) => ピックアップを足して一覧への反映を待つ(c, "M0910-061-Z1"),
  },
};
for (const [seedId, d] of Object.entries(商品の支店の定め)) {
  const needs = ["S-M09-10-QI-ADM", "S-M09-10-QI-APPROVER", ...(d.バナーリンクタグ || seedId.includes("CB") ? ["S-M09-10-TAGS"] : []), ...(d.支店共通のタイル ? ["S-M09-10-ADM"] : [])];
  defineSeed(seedId, { needs }, async ({ browser, notes }) => {
    await 商品の支店を作る(browser, seedId, notes, { ...d, バナーリンクタグ: d.バナーリンクタグ ? タグ名(d.バナーリンクタグ as keyof typeof 共有タグ) : null });
  });
}
export const 商品の支店の店名 = (seedId: string): string => { if (!商品の支店の定め[seedId]) throw new Error(`${seedId} は商品の支店でない`); return 試験店舗の店名(seedId); };
export const 商品の支店のURL = (seedId: string): string => { if (!商品の支店の定め[seedId]) throw new Error(`${seedId} は商品の支店でない`); return 試験店舗の支店URL(seedId); };

/**
 * S-M09-10-FORMAT-PRODUCTS: タイルが0件の支店E（S-M09-10-ZERO-TILES）に、共有のタグ「スタンダード」「レガシー」「統率者」に紐づく6商品を作る。
 * 共有のタグは書き換えない（商品にタグを付けるだけ。タグIDはシード表の値）。
 * 「この3タグに紐づく他の商品を非公開にする」準備は、ほかの人の商品を書き換えるので行わない（ケースは表示された商品が6商品のものかを見る）。
 */
defineSeed("S-M09-10-FORMAT-PRODUCTS", { needs: ["S-M09-10-ZERO-TILES", "S-M09-10-QI-ADM", "S-M09-10-QI-APPROVER"] }, async ({ browser, seed }) => {
  const seedId = seed.シードID;
  const issue = issueOf(seedId);
  const 店名 = LOCALの店名("S-M09-10-ZERO-TILES");
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const k of ["ADM", "APPROVER"]) {
      const mid = QIのID.get(k);
      if (!mid) throw new Error(`${seedId}: 連携試験の${k === "ADM" ? "管理者" : "承認者"}の管理者IDを控えていない`);
      await 編集可能店舗に加える(page, mid, 店名, seedId, issue);
    }
  });
  const 商品 = [
    ...["M0910-STD-001", "M0910-STD-002"].map((c) => ({ code: 印(c), name: 印(c), タグID: フォーマットタグID.スタンダード as string })),
    ...["M0910-LEG-001", "M0910-LEG-002"].map((c) => ({ code: 印(c), name: 印(c), タグID: フォーマットタグID.レガシー as string })),
    ...["M0910-CMD-001", "M0910-CMD-002"].map((c) => ({ code: 印(c), name: 印(c), タグID: フォーマットタグID.統率者 as string })),
  ];
  await 商品と在庫を用意する(browser, seedId, {
    支店名: 店名, 登録者: QI管理者.account(), 承認者: QI承認者.account(), 承認者名: QI承認者.名前(), 在庫: 10,
    価格: { 基準価格: "100", 販売価格: "100", 買取価格: "100", 原価単価: "10" }, 商品,
  });
  issue("共有のタグ「スタンダード」「レガシー」「統率者」（タグID 9・11・14）は書き換えず、印つきの6商品に付けただけ。この3タグに紐づくほかの商品を非公開にする準備は、ほかの人の商品を書き換えるので行っていない");
});
