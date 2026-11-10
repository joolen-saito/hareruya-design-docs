/**
 * M09-10 支店トップページ管理 のシード（実装したケースが使うもの）。正本: cases/M09-10_seed_data.tsv
 *
 * - 店名・支店URL・タグの名称・商品コード・商品名は決め打ちの識別の値なので、実行の印を付ける（依頼者決定 2026-10-28）。
 *   共有の環境には本物の「トーナメントセンター 東京」（支店URL tc）があるので、正本の名前のままでは作れない。
 * - 正本の「省略名」は、画面では支店URL（店舗登録の支店URL）。ハイフンを含む省略名はDBへ直接設定する作り方なので、
 *   画面で入れられる半角英数字（正本の仮の値＋印）をそのまま省略名として使う（PM 方針 2026-11-10「画面で作れるものは印つきの名前で代える」。条件付き）。
 * - タイルIDは画面に出ないので、シード表のとおり登録後に登録内容を参照して控える。DB確認の接続が無い環境では、
 *   「どの支店の何行目のタイルか」を文で控え、そのことをシードの問題として報告する（タイルIDそのものを使うのはDB確認のケースだけ）。
 * - 支店共通（支店ID 1）を書き換えるシード（COMMON・CBCOMMON…・CB…COM）と、DBへ直接書く作り方のシード（バナー画像を空にする・タイルを消す・
 *   タイルタグを空にする・ピックアップ対象にする）は書かない。それらを使うケースは実装しない（記録の振り分け）。
 * - 支店の登録と、支店トップページの設定（LOCAL 系）は全権限の管理者（SETUP_ADMIN）で行う（F01-02 と同じ）。
 *   商品の在庫を入れる支店（033・048・052・058・064）は、在庫編集の登録者と承認者を別のメンバーにする。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { available as DBがある } from "../lib/db";
import { RUN_MARK, rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Notes } from "../lib/notes";
import { Account, withAdminSession } from "../lib/session";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { ensureMember } from "../pages/admin/member";
import { タグを付けて商品を登録する, タグを用意する } from "../pages/admin/f01_02_setup";
import { downloadGoodsCsvTemplate } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { openProductEditByCode, publishImportedClass, readGoodsRootCategoryId } from "../pages/admin/m03_23_seed_products";
import { searchStockByCode } from "../pages/admin/m04_02_rc_stock";
import { loggedInMemberName, registerStockEdit, StockApprovalListPage } from "../pages/admin/stock_edit";
import {
  タイル入力, 支店トップページ管理, 支店トップページを設定する, 支店を用意する, 新バナー画像, 旧バナー画像, 画像ファイル, 編集可能店舗に加える,
} from "../pages/admin/m09_10_branch_toppage";
import { 支店のタイル } from "../db/m09_10_branch_toppage";
import { ensureAnalysisAdmin } from "./m12-common";

export const M0910_ADMIN: Account = { loginId: "m0910_admin", password: "Passw0rd!M0910" };

/** 正本の店名・タグの名称・商品コードなどに実行の印を付けた値 */
export const 印 = (正本: string): string => rc(正本);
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

const issueOf = (seedId: string) => (m: string) => reportSeedIssue(seedId, m);

// ---- 管理者・タグ・画像・ブラウザ ----

defineSeed("S-M09-10-ADM", async ({ browser }) => {
  // 権限はコンテンツ管理を操作できる「システム管理者」（メンバー管理に、コンテンツ管理だけの権限が無い。M09-04 と同じ）
  await ensureAnalysisAdmin(browser, { 名前: "M09-10試験管理者", account: M0910_ADMIN, メール: "m0910_admin@example.test" });
});

defineSeed("S-M09-10-TAGS", async ({ browser, notes }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const keys = ["共通", "A", "B", "その他"] as const;
    for (let i = 0; i < keys.length; i++) notes.set(`〔タグID-M0910-共有${i + 1}〕`, await タグを用意する(page, タグ名(keys[i]), "S-M09-10-TAGS"));
  });
});

defineSeed("S-M09-10-IMAGES", async () => {
  // e2e/fixtures/m09-10 の2つのPNG（新＝青の縦縞、旧＝赤の横縞）。5MB以下で、中身が違うことを確かめる
  const 新 = 新バナー画像(); const 旧 = 旧バナー画像();
  if (新.length > 5 * 1024 * 1024 || 新.subarray(1, 4).toString() !== "PNG") throw new Error("S-M09-10-IMAGES: m0910-new-banner.png が5MB以下のPNGでない");
  if (新.equals(旧)) throw new Error("S-M09-10-IMAGES: m0910-new-banner.png と m0910-old-banner.png の中身が同じ");
});

defineSeed("S-M09-10-QI-BROWSER", async () => { /* 公開側は、ケースのページ（管理画面とは別の、ログインしていない新しいブラウザの状態）を日本語のURL /ja/ で、幅1280pxで開く */ });

/** 連携試験の管理者（登録者）と承認者。支店ごとに編集可能店舗を足していくので、実行の印つきのメンバーにする（前の実行の編集可能店舗と食い違わないように） */
export const QI管理者 = { 名前: () => 印("M09-10連携試験管理者"), account: (): Account => ({ loginId: `m0910qi${RUN_MARK.toLowerCase()}`, password: "Passw0rd-M0910QI" }) };
export const QI承認者 = { 名前: () => 印("M09-10連携試験承認者"), account: (): Account => ({ loginId: `m0910qiap${RUN_MARK.toLowerCase()}`, password: "Passw0rd-M0910QIAP" }) };
const QIのID = new Map<string, string>();

async function QIメンバーを用意する(browser: Browser, who: typeof QI管理者, key: string): Promise<void> {
  const shop = await 本店の店名(browser);
  const a = who.account();
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMember(page, {
    名前: who.名前(), 所属店舗: shop, ログインID: a.loginId, メールアドレス: `${a.loginId}@example.test`, パスワード: a.password,
    権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
  }));
  QIのID.set(key, id);
}
defineSeed("S-M09-10-QI-ADM", async ({ browser }) => { await QIメンバーを用意する(browser, QI管理者, "ADM"); });
defineSeed("S-M09-10-QI-APPROVER", async ({ browser }) => { await QIメンバーを用意する(browser, QI承認者, "APPROVER"); });

// ---- 支店トップページ設定だけの支店（LOCAL 系） ----

type 支店の定め = {
  店名: string; url: string; 支店ID呼び名: string;
  画像名: string; タイル: () => タイル入力[];
  /** 1行目から順に控えるタイルIDの呼び名（シード表が控えると定めたものだけ） */
  タイルID呼び名?: string[];
  /** 登録後に、バナー画像欄の画像のURLの末尾のファイル名を控える呼び名 */
  ファイル名呼び名?: string;
};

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
  const 店名 = 印(d.店名);
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => 支店を用意する(page, 店名, 支店URL(d.url), issue));
  notes.set(d.支店ID呼び名, id);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await 支店トップページを設定する(page, {
      支店名: 店名, 共通設定: false, 画像: 画像ファイル(d.画像名, 旧バナー画像()), バナーリンクタグ: タグ名("A"), タイル: d.タイル(),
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
}

const LOCAL: Record<string, 支店の定め> = {
  "S-M09-10-LOCAL": {
    店名: "トーナメントセンター 東京", url: "tc", 支店ID呼び名: "〔支店ID-M0910-共有東京〕", 画像名: "m0910-old-banner.png", タイル: 標準のタイル,
    タイルID呼び名: [1, 2, 3, 4].map((i) => `〔タイルID-M0910-共有東京${i}〕`),
  },
  "S-M09-10-LOCAL-017": {
    店名: "トーナメントセンター 東京-017", url: "tc017", 支店ID呼び名: "〔支店ID-M0910-017〕", 画像名: "m0910-old-banner-017.png", タイル: 標準のタイル,
    タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-017${x}〕`),
  },
  "S-M09-10-LOCAL-018": { 店名: "トーナメントセンター 東京-018", url: "tc018", 支店ID呼び名: "〔支店ID-M0910-018〕", 画像名: "m0910-old-banner-018.png", タイル: 標準のタイル },
  "S-M09-10-LOCAL-027": {
    店名: "トーナメントセンター 東京-027", url: "tc027", 支店ID呼び名: "〔支店ID-M0910-027〕", 画像名: "m0910-old-banner-027.png", タイル: 標準のタイル,
    タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-027${x}〕`),
  },
  "S-M09-10-LOCAL-028": {
    店名: "トーナメントセンター 東京-028", url: "tc028", 支店ID呼び名: "〔支店ID-M0910-028〕", 画像名: "m0910-old-banner-028.png", タイル: 全部ピックアップ,
    タイルID呼び名: ["A", "B", "C", "D"].map((x) => `〔タイルID-M0910-028${x}〕`),
  },
  "S-M09-10-LOCAL-029": {
    店名: "トーナメントセンター 東京-029", url: "tc029", 支店ID呼び名: "〔支店ID-M0910-029〕", 画像名: "m0910-old-banner-029.png", タイル: 全部ピックアップ,
    ファイル名呼び名: "〔バナー画像ファイル名-M0910-029〕",
  },
  "S-M09-10-LOCAL-031": { 店名: "トーナメントセンター 東京-031", url: "tc031", 支店ID呼び名: "〔支店ID-M0910-031〕", 画像名: "m0910-old-banner-031.png", タイル: 全部ピックアップ },
  "S-M09-10-LOCAL-033": { 店名: "トーナメントセンター 東京-033", url: "tc033", 支店ID呼び名: "〔支店ID-M0910-033〕", 画像名: "m0910-old-banner-033.png", タイル: 全部ピックアップ },
};
for (const [seedId, d] of Object.entries(LOCAL)) {
  defineSeed(seedId, { needs: ["S-M09-10-TAGS"] }, async ({ browser, notes }) => { await 支店トップの支店を作る(browser, seedId, notes, d); });
}
/** LOCAL 系の支店の、印つきの店名と支店URL（ケースが使う） */
export const LOCALの店名 = (seedId: string): string => 印(LOCAL[seedId].店名);
export const LOCALの支店URL = (seedId: string): string => 支店URL(LOCAL[seedId].url);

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
      // 新しく登録した支店なので、この登録者の未承認の申請は、いま入れた分だけ
      const rows = (await list.rowValues()).filter((r) => r.status === "未承認" && r.registrant === registrant);
      if (rows.length !== a.商品.length) throw new Error(`${seedId}: 在庫編集の未承認の行が ${rows.length} 件（${a.商品.length} 件のはず）`);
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
});

// ---- タイルに商品を載せる支店（048・052・058・064） ----

type 商品の支店 = {
  店名: string; url: string; 支店ID呼び名: string;
  /** 作るタグ（正本の名称） */
  タグ: string[];
  商品: { code: string; name: string; タグ: string; 商品ID呼び名?: string }[];
  /** タイル（作ったタグは正本の名称で、共有のタグは S-M09-10-TAGS の鍵で書く） */
  タイル: (作ったタグ: (正本: string) => string) => タイル入力[];
  /** バナー画像のファイル名とバナーリンクタグ（正本が任意の画像・未指定とするものは null） */
  画像名: string; 新しい画像: boolean; バナーリンクタグ: string | null;
};

async function 商品の支店を作る(browser: Browser, seedId: string, notes: Notes, d: 商品の支店): Promise<void> {
  const issue = issueOf(seedId);
  const 店名 = 印(d.店名);
  const id = await withAdminSession(browser, SETUP_ADMIN, (page) => 支店を用意する(page, 店名, 支店URL(d.url), issue));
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
    for (const t of d.タグ) タグID.set(t, await タグを用意する(page, 印(t), seedId));
  });
  const ids = await 商品と在庫を用意する(browser, seedId, {
    支店名: 店名, 登録者: QI管理者.account(), 承認者: QI承認者.account(), 承認者名: QI承認者.名前(), 在庫: 1,
    価格: { 基準価格: "500", 販売価格: "500", 買取価格: "300", 原価単価: "10" },
    商品: d.商品.map((p) => ({ code: 印(p.code), name: 印(p.name), タグID: タグID.get(p.タグ)! })),
  });
  for (const p of d.商品) if (p.商品ID呼び名) notes.set(p.商品ID呼び名, ids.get(印(p.code))!);
  await withAdminSession(browser, QI管理者.account(), async (page) => {
    await 支店トップページを設定する(page, {
      支店名: 店名, 共通設定: false, 画像: 画像ファイル(d.画像名, d.新しい画像 ? 新バナー画像() : 旧バナー画像()),
      バナーリンクタグ: d.バナーリンクタグ, タイル: d.タイル((t) => 印(t)),
    }, seedId, issue);
  });
}

const 埋め草 = (): タイル入力[] => ([2, 3, 4] as const).map((位置) => ({ 位置, 属性: "その他", タグ: タグ名("その他") }));
const ピックアップ3 = (): タイル入力[] => ([2, 3, 4] as const).map((位置) => ({ 位置, 属性: "ピックアップ商品", タグ: null }));

export const 商品の支店の定め: Record<string, 商品の支店> = {
  "S-M09-10-QI-TILE-048": {
    店名: "QI支店-001", url: "qib002", 支店ID呼び名: "〔支店ID-M0910-QI001〕", タグ: ["QIタグ甲-001", "QIタグ乙-001"],
    商品: [
      { code: "M0910-QI001-A", name: "QIタイル商品甲-001", タグ: "QIタグ甲-001", 商品ID呼び名: "〔商品ID-M0910-QI001甲〕" },
      { code: "M0910-QI001-B", name: "QIタイル商品乙-001", タグ: "QIタグ乙-001", 商品ID呼び名: "〔商品ID-M0910-QI001乙〕" },
    ],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("QIタグ甲-001") }, ...ピックアップ3()],
    画像名: "qi-banner-001.png", 新しい画像: false, バナーリンクタグ: null,
  },
  "S-M09-10-DP-ONEPROD-052": {
    店名: "試験支店T-M0910-052", url: "m0910dp052", 支店ID呼び名: "〔支店ID-M0910-052〕", タグ: ["タグ丙M0910-052"],
    商品: [{ code: "M0910-052-Z1", name: "M0910-052-Z1", タグ: "タグ丙M0910-052" }],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("タグ丙M0910-052") }, ...ピックアップ3()],
    画像名: "m0910-052-banner.png", 新しい画像: false, バナーリンクタグ: null,
  },
  "S-M09-10-CBFMTOWN-058": {
    店名: "試験支店CB-M0910-058", url: "m0910cb058", 支店ID呼び名: "〔支店ID-M0910-058〕", タグ: ["特集CB-M0910-058"],
    商品: [{ code: "M0910-058-Z1", name: "M0910-058-Z1", タグ: "特集CB-M0910-058" }],
    タイル: (t) => [{ 位置: 1, 属性: "フォーマット別特集", タグ: t("特集CB-M0910-058") }, ...埋め草()],
    画像名: "m0910-new-banner.png", 新しい画像: true, バナーリンクタグ: "A",
  },
  "S-M09-10-CBOTHEROWN-064": {
    店名: "試験支店CB-M0910-064", url: "m0910cb064", 支店ID呼び名: "〔支店ID-M0910-064〕", タグ: ["タグM0910-CB064"],
    商品: [{ code: "M0910-064-Z1", name: "M0910-064-Z1", タグ: "タグM0910-CB064" }],
    タイル: (t) => [{ 位置: 1, 属性: "その他", タグ: t("タグM0910-CB064") }, ...埋め草()],
    画像名: "m0910-new-banner.png", 新しい画像: true, バナーリンクタグ: "A",
  },
};
for (const [seedId, d] of Object.entries(商品の支店の定め)) {
  const needs = ["S-M09-10-QI-ADM", "S-M09-10-QI-APPROVER", ...(d.バナーリンクタグ || seedId.includes("CB") ? ["S-M09-10-TAGS"] : [])];
  defineSeed(seedId, { needs }, async ({ browser, notes }) => {
    await 商品の支店を作る(browser, seedId, notes, { ...d, バナーリンクタグ: d.バナーリンクタグ ? タグ名(d.バナーリンクタグ as keyof typeof 共有タグ) : null });
  });
}
export const 商品の支店の店名 = (seedId: string): string => 印(商品の支店の定め[seedId].店名);
export const 商品の支店のURL = (seedId: string): string => 支店URL(商品の支店の定め[seedId].url);
