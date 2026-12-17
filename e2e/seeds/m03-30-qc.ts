/**
 * 群QC（価格の取込が公開側の表示へ届くこと。M03-31・M03-33 の QC のケース）の共通のシードと、QC の商品の作り方。
 * 正本: cases/M03-30_seed_data.tsv（S-M03-30-QC-ADM・QC-MASTERS・QC-ENV）。商品のシードは seeds/m03-31-qc.ts・seeds/m03-33-qc.ts。
 *
 * - QC-ADM: 操作者（m0330qc-admin）と承認者（m0330qc-approver）を、メンバー管理で正本のログインIDのまま登録する（あれば使う。M04-32 103 と同じ部品）。
 *   名前は正本に無いので「M03-30QC連携操作者」「M03-30QC連携承認者」。権限はシステム管理者（商品管理・在庫の入庫・在庫編集の承認ができる）、
 *   所属は所属のマスタの既存の「試験所属A」、所属店舗・編集可能店舗は本店（店舗ID 1）。
 * - QC-MASTERS: カテゴリ「QC連携カテゴリ」（サプライ・グッズ＝開発環境のグッズの最上位のカテゴリ 2 の子）と購入グループ「QC連携購入グループ」（予約商品でない）を
 *   画面で作る。実行をまたいで使い回す決まった印（rcFixed）を付けた名前で1度だけ作り、2回目からは一覧で見つけて使う（依頼者決定 2026-11-11・11/14）。
 *   部門「ショーケース」・割引率「割引率A」は開発環境に無い（2026-11-28 に DB を読んで確かめた。部門は「ショーケースシングル」など、
 *   割引率は名前「1」〜の番号だけ）。作らずに、使う所で読み替える（報告に残す）。販売種別「販売種別A」はある（販売種別の ID 1）。
 * - QC-ENV: ユニサーチの接続の設定（共有の設定）は書き換えない。ユニサーチフィード作成の画面が開けることと、本店の公開側のキーワード検索が開けることを確かめる。
 *
 * 商品の作り方（シード表の投入方法の順）: グッズ商品CSV登録で1行を取り込み（カテゴリ・購入グループは QC-MASTERS のもの）→ 商品登録編集で割引率・買取減額率を確かめる
 * （M03-33 は割引率を選んで登録）→ 取込でできたニアミントの規格を開き、セール・高額商品コード・公開を入れて「商品規格を登録」→ 在庫が要る商品は、操作者が本店の EC-CUBE の在庫に
 * 「入庫/その他」5 を登録し、承認者が承認する。検索の索引に載せる商品は、組をまとめて作り、フィードを1回だけ送って公開側の検索に出るまで待つ（seeds/f03_index_common.ts）。
 * 商品コード・商品名・高額商品コード・取込ファイル名には実行の印（rc）を付ける（依頼者決定 2026-10-28「案A」）。ケースも同じ印の値で検索し、取込ファイルにも同じ値を書く。
 */
import fs from "node:fs";
import path from "node:path";
import { Browser, expect, Page } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN, STATE_DIR } from "../config/env";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { adminUrl, hideDebugToolbar, withAdminSession } from "../lib/session";
import { CategoryPage } from "../pages/admin/category";
import { chooseByLabel, expectSaved } from "../pages/admin/common";
import { Issue, 作った索引の商品 } from "../pages/admin/f03_index_seed";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { readLanguageChoicesFromClassForm } from "../pages/admin/m03_01_product_class";
import { ProductEditForm } from "../pages/admin/m03_02_product";
import { PurchaseGroupPage } from "../pages/admin/m03_22_purchase_group";
import { classRowsFromProductEdit, openProductEditByCode, readGoodsRootCategoryId } from "../pages/admin/m03_23_seed_products";
import { storeNameById } from "../pages/admin/m04_19_masters";
import { expectNoProductCodes } from "../pages/admin/m04_17_seed_ops";
import { FrontProductList } from "../pages/front/f03_01_product_list";
import { 索引のまとめ, 索引の組 } from "./f03_index_common";
import { 人, 人の, 入庫して承認する, 管理者を用意する } from "./m04-21-q";

/** 本店（店舗ID 1。メモリ store-name-two-labels: 本店=TC東京=ID 1） */
const 本店ID = "1";

// ---------------------------------------------------------------- QC-ADM

export const QC操作者: 人 = 人の("m0330qc-admin", "M03-30QC連携操作者", "Passw0rd-M0330QC");
export const QC承認者: 人 = 人の("m0330qc-approver", "M03-30QC連携承認者", "Passw0rd-M0330QCA");

defineSeed("S-M03-30-QC-ADM", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const p of [QC操作者, QC承認者]) await 管理者を用意する(page, p, 本店ID);
  });
  // ログインできる（稼働中・ロックなし）ことを、それぞれのセッションで確かめる
  for (const p of [QC操作者, QC承認者]) await withAdminSession(browser, p.account, async () => undefined);
  reportSeedIssue(seed.シードID, "操作者・承認者は正本のログインID（m0330qc-admin・m0330qc-approver）のまま、メンバー管理で登録した（あれば使う）。名前は正本に無いので「M03-30QC連携操作者」「M03-30QC連携承認者」にした");
  reportSeedIssue(seed.シードID, "「商品管理を操作でき、在庫の入庫登録ができる」「在庫編集の承認ができる」は、どちらも権限「システム管理者」で読んだ。所属は所属のマスタの既存の「試験所属A」、所属店舗・編集可能店舗は本店（店舗ID 1）");
});

// ---------------------------------------------------------------- QC-MASTERS

export type QCのマスタ = { カテゴリID: string; カテゴリ名: string; 購入グループ名: string };
let マスタ: QCのマスタ | null = null;
export function QCのマスタ(): QCのマスタ {
  if (!マスタ) throw new Error("S-M03-30-QC-MASTERS をまだ作っていない");
  return マスタ;
}

defineSeed("S-M03-30-QC-MASTERS", async ({ browser, seed, notes }) => {
  const id = seed.シードID;
  const issue = (m: string) => reportSeedIssue(id, m);
  const カテゴリ名 = rcFixed("QC連携カテゴリ");
  const 購入グループ名 = rcFixed("QC連携購入グループ");
  const カテゴリID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const goods = await readGoodsRootCategoryId(page);
    const cat = new CategoryPage(page);
    await cat.openChildrenOf(goods);
    const same = (await cat.rowValues()).filter((r) => r.nameJp === カテゴリ名);
    if (same.length > 1) throw new Error(`${id}: カテゴリ ${goods} の下に「${カテゴリ名}」が ${same.length} 件ある（どれを使うか決められない）`);
    let cid = same[0]?.id ?? "";
    if (cid) issue(`カテゴリ「${カテゴリ名}」（カテゴリID ${cid}）は前の実行で作ったものを使った（決まった印。1度だけ作り使い回す）`);
    else {
      cid = await cat.createChild(goods, { nameJp: カテゴリ名, nameEn: "QC Category E2E", frontHide: false }, (w) => issue(`カテゴリの登録の警告「${w}」`));
      issue(`カテゴリ「${カテゴリ名}」を、グッズの最上位のカテゴリ（カテゴリID ${goods}。正本の「サプライ・グッズ」）の子として画面で作り、一覧の行のID ${cid} を控えた`);
    }
    // 購入グループ（予約商品でない）
    const pg = new PurchaseGroupPage(page);
    await pg.openNew();
    const ids = await pg.idsOfName(購入グループ名);
    if (ids.length > 1) throw new Error(`${id}: 購入グループ「${購入グループ名}」が ${ids.length} 件ある（どれを使うか決められない）`);
    if (ids.length === 1) issue(`購入グループ「${購入グループ名}」（購入グループID ${ids[0]}）は前の実行で作ったものを使った（決まった印）`);
    else {
      const gid = await pg.register({ 名称日: 購入グループ名, 名称英: "QC Group E2E", 予約商品フラグ: false, メモ: "" }, `${id}: 購入グループ「${購入グループ名}」の登録`);
      issue(`購入グループ「${購入グループ名}」（予約商品でない）を購入グループ管理で登録した（購入グループID ${gid}）`);
    }
    // 言語ID=1（日本語）が有効
    const languages = await readLanguageChoicesFromClassForm(page);
    const one = languages.filter((l) => l.id === "1");
    if (one.length !== 1 || one[0].label !== "日本語") throw new Error(`${id}: 商品規格の登録画面の言語の欄に、値1の「日本語」が無い: ${JSON.stringify(languages)}`);
    return cid;
  });
  notes.set("〔カテゴリID-M0330-QC共有〕", カテゴリID);
  マスタ = { カテゴリID, カテゴリ名, 購入グループ名 };
  issue("カテゴリ名・購入グループ名には、実行をまたいで使い回す決まった印「-E2E」を付けた（ケースは名前を見ない）");
  issue("部門「ショーケース」・割引率「割引率A」は開発環境に無い（部門は「ショーケースシングル」など、割引率は名前「1」〜の番号だけ。2026-11-28 に DB を読んで確かめた）。作らず、使う所で読み替えた（M03-33 の QC の商品の注記）。販売種別「販売種別A」は開発環境にある");
});

// ---------------------------------------------------------------- QC-ENV

defineSeed("S-M03-30-QC-ENV", async ({ browser, seed }) => {
  const id = seed.シードID;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await page.goto(adminUrl("/product/unisearch/feed"));
    await expect(page.getByRole("button", { name: "フィードファイルを更新する" }), `${id}: ユニサーチフィード作成の画面の「フィードファイルを更新する」`).toBeVisible({ timeout: 60_000 });
  });
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    const list = new FrontProductList(await ctx.newPage());
    expect(await list.openKeyword("/ja", "QC連携"), `${id}: 本店（/ja/）のキーワード検索の応答`).toBeLessThan(400);
  } finally { await ctx.close(); }
  reportSeedIssue(id, "ユニサーチの接続先（追加システム設定。共有の設定）は書き換えず、ユニサーチフィード作成の画面が開けることと、本店（/ja/）のキーワード検索が開けることを確かめた");
});

// ---------------------------------------------------------------- QC の商品

export type QC商品の定め = {
  seedId: string;
  /** 正本の値（印はここで付ける） */
  商品コード: string; 商品名: string;
  買取価格: string; 原価単価: string;
  /** セールフラグ有効にして、販売価格をこの値にする（無ければセールフラグ無効・販売価格は基準価格と同じ1000） */
  セール販売価格?: string;
  高額商品コード?: string;
  /** M03-33: 商品登録編集で割引率を選んで登録する（正本の「割引率A」の読み替え） */
  割引率を選ぶ?: boolean;
  販売制限数?: string;
  /** 本店の EC 在庫 5 を入庫して承認する */
  在庫: boolean;
};
export type QC作った商品 = { 商品ID: string; 商品規格ID: string; 商品コード: string; 商品名: string; 高額商品コード?: string };

/** 割引率の読み替え: ニアミントの率が 1 の割引率（DB で確かめた番号 1）を、選択肢の表示名で選ぶ */
const 読み替える割引率 = "1";

async function 規格を登録する(page: Page, productId: string, classId: string, d: QC商品の定め, hp: string | undefined, what: string, issue: Issue): Promise<void> {
  await page.goto(adminUrl(`/product/product/class/${productId}/edit/${classId}`));
  await page.waitForLoadState("load");
  const form = page.locator("form#form");
  await expect(form, `${what}: 商品規格登録編集画面`).toBeVisible();
  const smaregi = form.locator('input[name="admin_product_class[smaregi_alignment_flg]"]:checked');
  if ((await smaregi.count()) === 1 && (await smaregi.getAttribute("value")) !== "0") {
    throw new Error(`${what}: スマレジ連携フラグが「連携する」になっている。保存すると外部のスマレジへ送られるので止める`);
  }
  const section = form.locator("#admin_product_class_Section");
  const opts = await section.locator("option").evaluateAll((ns) => ns.map((n) => ({ value: (n as HTMLOptionElement).value, label: (n.textContent ?? "").trim() })).filter((o) => o.value !== ""));
  if (opts.length === 0) throw new Error(`${what}: 部門に選べる値が無い`);
  if (hp !== undefined) {
    // M03-33 の正本は部門「ショーケース」を選ぶ。開発環境に無いので、名前に「ショーケース」を含む選択肢（「使用しない」の付いたものを除く）の先頭で読む
    const pick = opts.find((o) => o.label.includes("ショーケース") && !o.label.includes("使用しない"));
    if (!pick) throw new Error(`${what}: 部門の選択肢に「ショーケース」を含むものが無い（${opts.map((o) => o.label).join("、")}）`);
    await section.selectOption(pick.value);
    issue(`${what}: 部門は、正本の「ショーケース」が開発環境に無いので「${pick.label}」を選んだ`);
    await chooseByLabel(form.locator("#admin_product_class_sale_type"), "販売種別A");
  } else if (!(await section.inputValue())) {
    await section.selectOption(opts[0].value);
    issue(`${what}: 部門は正本に無く、未選択では登録できないので選択肢の先頭の「${opts[0].label}」を選んだ`);
  }
  if (hp !== undefined) await form.locator("#admin_product_class_high_price_code").fill(hp);
  if (d.セール販売価格 !== undefined) {
    await form.locator("#admin_product_class_sale_flg").check();
    await form.locator("#admin_product_class_price02").fill(d.セール販売価格);
  }
  await chooseByLabel(form.locator("#admin_product_class_Status"), "公開");
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.getByRole("button", { name: "商品規格を登録", exact: true }).click({ noWaitAfter: true })]);
  for (const w of await expectSaved(page, `${what}: 商品規格の登録`)) issue(`${what}: 商品規格の登録の警告「${w}」`);
  await expect(form.locator("#admin_product_class_Status option:checked"), `${what}: 登録後の公開ステータス`).toHaveText(/^\s*公開\s*$/);
  await expect(form.locator("#admin_product_class_sale_flg"), `${what}: 登録後のセールフラグ`).toBeChecked({ checked: d.セール販売価格 !== undefined });
  const p02 = (await form.locator("#admin_product_class_price02").inputValue()).replace(/,/g, "");
  expect(p02, `${what}: 登録後の販売価格`).toBe(d.セール販売価格 ?? "1000");
  if (hp !== undefined) await expect(form.locator("#admin_product_class_high_price_code"), `${what}: 登録後の高額商品コード`).toHaveValue(hp);
}

/** QC の商品を1件作る（グッズ商品CSV登録・商品登録編集・商品規格の登録・在庫の入庫と承認） */
export async function QC商品を作る(browser: Browser, d: QC商品の定め, issue: Issue): Promise<QC作った商品> {
  const m = QCのマスタ();
  const code = rc(d.商品コード), name = rc(d.商品名);
  const hp = d.高額商品コード !== undefined ? rc(d.高額商品コード) : undefined;
  const what = `${d.seedId}: ${code}`;
  const made = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await expectNoProductCodes(page, [code], d.seedId);
    await registerGoodsCsv(page, {
      what: `${what} のグッズ商品CSV登録`, fileName: `${d.seedId.toLowerCase()}-${Date.now()}.csv`, categoryId: m.カテゴリID,
      common: {
        "購入グループ名称": m.購入グループ名, "基準価格": "1000", "販売価格": "1000", "買取価格": d.買取価格, "原価単価": d.原価単価,
        "スマレジ連携フラグ": "0", "地域別販売制限": "0", ...(d.販売制限数 ? { "販売制限数": d.販売制限数 } : {}),
      },
      lines: [{ code, nameJp: name, nameEn: name, values: { "タグ(ID)": "" } }],
      onWarning: (w) => issue(`${what}: グッズ商品CSV登録の警告「${w}」`),
    });
    const 商品ID = await openProductEditByCode(page, code);
    const edit = new ProductEditForm(page);
    await edit.open(商品ID);
    if (d.割引率を選ぶ) {
      // 割引率の選択肢の表示は「1 【NM】1【SP】0.95…」（番号と状態ごとの率）。番号 1 の選択肢を値で選び、表示がニアミントの率 1 で始まることを確かめる
      const opt = edit.割引率.locator(`option[value="${読み替える割引率}"]`);
      await expect(opt, `${what}: 割引率の選択肢に番号 ${読み替える割引率} がある`).toHaveCount(1);
      const label = ((await opt.textContent()) ?? "").replace(/\s+/g, " ").trim();
      if (!new RegExp(`^${読み替える割引率} ?【NM】1(【|$)`).test(label)) throw new Error(`${what}: 割引率 ${読み替える割引率} の表示が「${label}」（ニアミントの率 1 で始まらない）`);
      await edit.割引率.selectOption({ value: 読み替える割引率 });
      if (!(await edit.販売制限の選択())) {
        await edit.販売制限を選ぶ("制限なし");
        issue(`${what}: 商品登録編集の販売制限（必須）が未選択で保存できないので「制限なし」を選んだ（グッズ商品CSVの地域別販売制限0に当たる）`);
      }
      for (const w of await edit.登録(`${what}: 割引率を選んで「商品を登録」`)) issue(`${what}: 商品の登録の警告「${w}」`);
      await edit.open(商品ID);
      await expect(edit.割引率, `${what}: 登録後の割引率`).toHaveValue(読み替える割引率);
      issue(`${what}: 割引率は、正本の「割引率A」（開発環境に無い）でなく、番号 ${読み替える割引率} の「${label}」を選んだ（ニアミントの率が 1。DB でも割引率 ${読み替える割引率} のニアミント〔状態 1〕の率が 1 であることを確かめた。商品はニアミントだけなので、販売価格は割引率A と同じく変わらない）`);
    } else {
      // シード表: 割引率と買取減額率が選ばれていないことを確かめる
      await expect(edit.割引率, `${what}: 割引率が選ばれていない`).toHaveValue("");
      await expect(edit.form.locator('select[name="admin_product[BuyDiscount]"]'), `${what}: 買取減額率が選ばれていない`).toHaveValue("");
    }
    const rows = await classRowsFromProductEdit(page, 商品ID);
    if (rows.length !== 1 || rows[0].商品コード !== code || rows[0].状態 !== "NM") throw new Error(`${what}: 取込直後の商品規格が、商品コード ${code}・NM の1件でない: ${JSON.stringify(rows)}`);
    // シード表: 通常の商品は規格の公開ステータスが公開であることを確かめるだけ。セール・高額商品コードを入れる商品と、公開でない規格は「商品規格を登録」する
    if (d.セール販売価格 !== undefined || hp !== undefined || rows[0].公開状態 !== "公開") await 規格を登録する(page, 商品ID, rows[0].商品規格ID, d, hp, what, issue);
    return { 商品ID, 商品規格ID: rows[0].商品規格ID };
  });
  if (d.在庫) {
    const 本店名 = await withAdminSession(browser, SETUP_ADMIN, (page) => storeNameById(page, 本店ID));
    await 入庫して承認する(browser, d.seedId, { 店名: 本店名, code, 数: 5, 単価: 0, 申請者: QC操作者, 承認者: QC承認者 }, issue);
    issue(`${what}: 本店（${本店名}）の EC-CUBE の在庫に、操作者が在庫編集で「入庫/その他」5（在庫変動理由「試験データ」・仕入単価は正本に無いので0）を登録し、承認者が承認した`);
  }
  issue(`${what}: 商品コード・商品名${hp ? "・高額商品コード" : ""}には実行の印を付けた（正本 ${d.商品コード}・${d.商品名}${d.高額商品コード ? `・${d.高額商品コード}` : ""}）`);
  return { ...made, 商品コード: code, 商品名: name, ...(hp ? { 高額商品コード: hp } : {}) };
}

// ---------------------------------------------------------------- 取込ファイル

const DIR = path.join(STATE_DIR, "m03-qc");
/** 取込ファイル（UTF-8・タブ区切り・2行。シード表のとおり）を .state/m03-qc/<シードの番号>/ に作る。ファイル名に実行の印を付ける */
export function 取込ファイルを書く(seedId: string, 正本のファイル名: string, 見出し: string[], 値: string[]): { ファイル: string; ファイル名: string } {
  if (見出し.length !== 値.length) throw new Error(`${seedId}: 取込ファイルの見出し ${見出し.length} 列と値 ${値.length} 個が合わない`);
  if (値.some((v) => v.includes("\t") || v.includes("\n"))) throw new Error(`${seedId}: 取込ファイルの値にタブか改行がある`);
  const ext = path.extname(正本のファイル名);
  const ファイル名 = `${rc(path.basename(正本のファイル名, ext))}${ext}`;
  const dir = path.join(DIR, seedId.replace(/^.*-/, ""));
  fs.mkdirSync(dir, { recursive: true });
  const ファイル = path.join(dir, ファイル名);
  fs.writeFileSync(ファイル, `${見出し.join("\t")}\n${値.join("\t")}\n`, "utf-8");
  return { ファイル, ファイル名 };
}

// ---------------------------------------------------------------- 索引（検索の索引に反映済みの商品）

/** 索引に載せる QC の商品の定め（シードID → 定め）。M03-31・M03-33 のシードのファイルが足す（1回の起動は1つの機能だけを流すので、読み込んだ機能の組だけが入る） */
const 索引の定め = new Map<string, QC商品の定め>();
export function 索引に載せる(d: QC商品の定め): void { 索引の定め.set(d.seedId, d); }

const 索引で作った = new Map<string, QC作った商品>();
let まとめ: 索引のまとめ | null = null;

/** 索引に載せる商品のシードから呼ぶ: 全部の組をまとめて作り、フィードを1回送り、公開側の検索に出るまで待つ（1回の起動で1度だけ） */
export async function 索引の商品を用意する(browser: Browser, seedId: string): Promise<QC作った商品> {
  if (!まとめ) {
    const 組: 索引の組[] = [...索引の定め.values()].map((d) => ({
      名前: d.seedId,
      作る: async (b, issue) => {
        const p = await QC商品を作る(b, d, issue);
        索引で作った.set(d.seedId, p);
        return new Map<string, 作った索引の商品>([[p.商品コード, { 商品ID: p.商品ID, 商品規格ID: p.商品規格ID }]]);
      },
      // 反映の目印: 本店（/ja）の商品名の検索に、この商品が出る（作る前は名前が決まらないので、作ったあとに引く）
      確かめ: () => {
        const p = 索引で作った.get(d.seedId);
        return p ? [{ 店: "/ja", 検索語: p.商品名, 商品コード: [p.商品コード] }] : [];
      },
    }));
    まとめ = new 索引のまとめ(`QC（${[...索引の定め.keys()].join("・")}）`, 組);
  }
  await まとめ.用意する(browser, seedId);
  const p = 索引で作った.get(seedId);
  if (!p) throw new Error(`${seedId} の商品を作っていない`);
  reportSeedIssue(seedId, `検索の索引への反映は、この起動で流す機能の QC の索引用の商品（${[...索引の定め.keys()].join("・")}）をまとめて作り、ユニサーチフィードを1回だけ送って、本店（/ja/）のキーワード検索に商品名で出るまで待った`);
  return p;
}
