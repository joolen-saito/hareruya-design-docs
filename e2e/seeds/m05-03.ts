/**
 * M05-03 受注一覧カスタムCSV出力のシード。正本: cases/M05-03_seed_data.tsv
 *
 * 2026-12-07 判断待ち14番の依頼者決定「3-aはおすすめ」: 全ケースの共通の前提（固定IDのCSV定義・全員が使うCSV出力設定・専用店舗）は作れないので、
 * 読み替えて流す。合格でも条件付き。
 *  - CSV出力設定（文字コード・区切り文字・複数参照値区切り・日時形式・代替文字）は全員が使う設定なので、読むだけにする（書き換えない）。
 *  - 専用店舗（店舗ID 560000001「M05-03共通店舗」・560013001 など）は本店に読み替える。008 の三販路は、M05-01 と同じ試験店舗B・試験スマレジ店舗を使う。
 *  - 固定IDの定義（530000301 など）・画面で作る14定義は、E2E がカスタムCSV出力設定の画面で作った定義（アプリが振った定義ID）に読み替える。
 *    定義の名前には決まった印（-E2E）を付け、1度だけ作って使い回す（実行のたびに作ると、全員の受注一覧カスタムCSVの一覧に定義が増え続けるため。
 *    依頼者決定 2026-11-11「シードの使い回し」。ケースは定義を書き換えない。2回目からは項目の並びを DB で確かめて使う）。
 *  - 受注は M05-01 の部品（seeds/m05-01-db.ts の defineDbOrderSeed）で作る: 画面（フロントの購入）で印つきの商品の受注を1件作り、
 *    その行を DB で写して必要な数の受注を足し、シード表の値に整える（印つきの受注だけに書く）。注文番号は11文字までの列なので、
 *    シード表の決め打ちの注文番号（05030011 など）と画面が振る注文番号は、「E＋実行の印の下5桁＋ケース番号3桁＋2桁」の値になる。
 *  - 注文者情報の住所3・会社名・お問い合わせ（注文備考）は、シード表どおり受注情報編集の画面で入れる。
 *  - 試験用の会員（m0503-001@example.test など）は作らず、M05-01 の試験用の会員の受注を写す（会員IDはその会員の番号。038 は会員を写した印つきの会員）。
 *  - 保存済み検索条件（540000801 など）は、受注一覧の検索条件保存（画面）で、注文番号の条件だけで作る（名前は実行の印つき）。
 * 読み替えられず実施しないケース: 004（出力項目設定で注文IDを無効にする＝全員が使う設定の書き換え）・
 *   026（受注・受注明細以外の種別の項目、両方に無い項目名の項目を作る＝全員が使うCSVの項目表に行を足す）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import {
  受注CSVの定義ID, 受注CSVの項目, 受注の番号, 受注の更新日時を設定する, 受注明細を無くす, 商品の明細の名前を設定する, 定義IDの定義の数, 定義に項目を足す,
  定義の更新日時を設定する, 定義の項目, 注文番号を含む受注の数, 配送先の国を設定する,
} from "../db/m05_03";
import { 店舗ID } from "../db/m05_01_order_write";
import { スマレジの追加項目を設定する, 対応状況が未登録か, 検索パターンID, 検索パターンに存在しない対応状況を足す, 配送先を足す } from "../db/m05_05_write";
import { getCase, getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, rcFixed } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { Account, adminUrl, withAdminSession } from "../lib/session";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { ensureMemberAligned, 本店ID } from "../pages/admin/m05_01_orders";
import { OrderSearchPage } from "../pages/admin/m05_01_order_search_k";
import { OrderEditPage } from "../pages/admin/m05_11_order_edit";
import { createCustomOrderCsv } from "../pages/admin/m05_03_order_custom_csv";
import { defineSeed } from "./current_seed";
import { defineDbOrderSeed, 定義, 後の文脈, 店舗SM } from "./m05-01-db";
import { 店舗Bの店名 } from "./m05-01";

export const M0503_ADMIN: Account = { loginId: rcFixed("m0503_admin").toLowerCase(), password: "Passw0rd!M0503" };
/** 本店・試験店舗B・試験スマレジ店舗の受注を見られる試験管理者（008 専用） */
export const M0503_ADMIN_三販路: Account = { loginId: rcFixed("m0503_adm3").toLowerCase(), password: "Passw0rd!M0503T" };

/** 定義の名前（正本の名前に決まった印を付ける。1度だけ作って使い回す） */
export const 定義名 = (正本の名前: string): string => rcFixed(正本の名前);
/** 保存済み検索条件の名前（実行の印つき） */
export const 検索条件名 = (正本の名前: string): string => rc(正本の名前);

const 読み替えの決定 = "判断待ち14番・2026-12-07 依頼者「3-aはおすすめ」";

defineSeed("S-M05-03-ADM", async ({ browser, seed }) => {
  await ensureM05Admin(browser, { 名前: "M05-03試験管理者", account: M0503_ADMIN, メール: `${rcFixed("m0503_admin").toLowerCase()}@example.test` });
  reportSeedIssue(seed.シードID, `読み替え（${読み替えの決定}）: 管理者ID 570000001 は画面が振る番号。ログインID m0503_admin には決まった印を付け（${M0503_ADMIN.loginId}）、` +
    "1度だけ作って使い回す。権限は受注情報検索とカスタムCSVダウンロードを操作できる「システム管理者」、既定店舗は本店（店舗ID 560000001 の読み替え）");
});

defineSeed("S-M05-03-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, `読み替え（${読み替えの決定}）: CSV出力文字コード・区切り文字・複数参照値区切り・日時形式・変換不能文字の代替文字は、` +
    "全員が使う設定なので書き換えず、開発環境の今の値のまま読む。店舗ID 560000001「M05-03共通店舗」は本店に読み替えた（店舗は作らない）。" +
    "対応状況（注文受領・購入処理中）・支払方法・配送方法・国・都道府県は、開発環境に既にあるマスタの行を使う（作らない）");
});

// ---------------------------------------------------------------- 定義（画面で作る14定義）

/** 画面で作る14定義（正本の名前 → 出力する項目。項目は「CSV出力しない項目」の画面の名前） */
function 共有の定義(): { キー: string; 名前: string; 項目: string[] }[] {
  const 期待 = /見出し行が(.*?)の52列/.exec(getCase("IT-M05-03-001").期待結果)?.[1] ?? "";
  const 項目表確認 = [...期待.matchAll(/「([^」]+)」/g)].map((m) => m[1]);
  if (項目表確認.length !== 52) throw new Error(`IT-M05-03-001 の期待結果から52列の見出しを読めない（${項目表確認.length}列）`);
  return [
    { キー: "項目表確認", 名前: "M0503項目表確認", 項目: 項目表確認 },
    { キー: "選択定義A", 名前: "M0503選択定義A", 項目: ["注文番号", "注文詳細ID"] },
    { キー: "選択定義B", 名前: "M0503選択定義B", 項目: ["会員ID"] },
    { キー: "基本定義", 名前: "M0503基本定義", 項目: ["注文番号"] },
    { キー: "販路確認定義", 名前: "M0503販路確認定義", 項目: ["注文番号"] },
    { キー: "非会員定義", 名前: "M0503非会員定義", 項目: ["注文番号", "お名前(姓)"] },
    { キー: "住所3定義", 名前: "M0503住所3定義", 項目: ["注文番号", "住所3"] },
    // 正本の「取引ID」「小計値引き・割引区分」「メモ」は、アプリの項目表の名前「スマレジ取引ID」「小計値引き/割引区分」「スマレジメモ」
    { キー: "刷新追加項目定義", 名前: "M0503刷新追加項目定義", 項目: ["店舗ID", "スマレジ取引ID", "小計値引き/割引区分", "クーポン値引き", "スマレジメモ", "免税額"] },
    { キー: "明細定義", 名前: "M0503明細定義", 項目: ["注文番号", "注文詳細ID", "商品名"] },
    { キー: "配送先定義", 名前: "M0503配送先定義", 項目: ["注文番号", "配送先国"] },
    { キー: "日時定義", 名前: "M0503日時定義", 項目: ["受注日"] },
    { キー: "スカラ値定義", 名前: "M0503スカラ値定義", 項目: ["注文備考"] },
    { キー: "文字コード定義", 名前: "M0503文字コード定義", 項目: ["会社名"] },
    { キー: "特殊文字定義", 名前: "M0503特殊文字定義", 項目: ["注文番号", "会社名", "住所2", "注文備考"] },
  ];
}

/**
 * 受注CSVの定義を、決まった印つきの名前で1度だけ作る。既にあれば、項目の並び（並びの値の順）が指定と同じかを DB で確かめて使う。
 * 同じ名前の定義が2つ以上ある・項目が違うときは止める（消さない）。
 */
export async function 定義を用意する(browser: Browser, what: string, 正本の名前: string, 項目: string[], issue: (m: string) => void): Promise<string> {
  const 名 = 定義名(正本の名前);
  const 既存 = 受注CSVの定義ID(名);
  if (既存.length > 1) throw new Error(`${what}: 受注CSVの定義「${名}」が ${既存.length} 件ある（${既存.join("・")}）。消さずに止める`);
  if (既存.length === 1) {
    const 今 = 定義の項目(既存[0]).map((x) => x.項目);
    if (JSON.stringify(今) !== JSON.stringify(項目)) throw new Error(`${what}: 使い回す定義「${名}」（${既存[0]}）の項目が指定と違う（${今.join("・")}）。消さずに止める`);
    issue(`定義「${名}」は前の実行で画面で作ったもの（定義ID ${既存[0]}）を使い回した。項目の並び（${項目.length <= 8 ? 項目.join("・") : `${項目.length}項目`}）が指定どおりであることを DB で確かめた`);
    return 既存[0];
  }
  const id = await withAdminSession(browser, M0503_ADMIN, (page) => createCustomOrderCsv(page, 名, 項目, `${what} の定義「${名}」`));
  issue(`定義「${名}」をカスタムCSV出力設定（受注CSV）の画面で作った（定義ID ${id}。項目 ${項目.length <= 8 ? 項目.join("・") : `${項目.length}項目`} を指定の順に移した）`);
  return id;
}

defineSeed("S-M05-03-DEFS", { needs: ["S-M05-03-ADM"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const ids = new Map<string, string>();
  for (const d of 共有の定義()) ids.set(d.キー, await 定義を用意する(browser, seed.シードID, d.名前, d.項目, issue));
  // 基本定義の更新日時（画面で指定できない）
  定義の更新日時を設定する(ids.get("基本定義")!, 定義名("M0503基本定義"), "2026-09-01 10:05:00");
  issue("DBで、定義「M0503基本定義」の更新日時を 2026-09-01 10:05:00 に設定した（印つきの名前の定義）");
  issue("読み替え: 選択定義A・Bの表示順の値（注文番号10・注文詳細ID20、会員ID10）は設定していない。定義の項目の並びの表は番号の列を持たず（定義IDと項目の組が鍵）、" +
    "DBの書き込みの窓口では書き換えられないため。画面は移した順に並びの値を保存する（注文番号が先・注文詳細IDが後の並びは同じ）");
  issue("読み替え: 固定IDの7定義（同順位・無効項目・受注サブ情報・受注明細値・不一致項目・単一参照・複数参照）と保存済み検索条件5件は、使うケースのシードで作る" +
    "（同順位・受注明細値・単一参照は画面で作った定義。無効項目・不一致項目は作れないので、使う 004・026 は実施しない）");
  // 呼び名: 〔定義ID-M0503-共有-基本定義〕・〔紐付けID-M0503-共有-基本定義〕
  for (const label of Notes.labelsIn(getSeed(seed.シードID)["状態・属性"] + getSeed(seed.シードID).投入方法)) {
    const m = /^〔(定義ID|紐付けID)-M0503-共有-(.+)〕$/.exec(label);
    if (!m) throw new Error(`${seed.シードID}: 呼び名 ${label} の形が読めない`);
    const id = ids.get(m[2]);
    if (!id) throw new Error(`${seed.シードID}: 呼び名 ${label} に当たる定義が無い`);
    notes.set(label, m[1] === "定義ID" ? id : `定義ID ${id} の項目の行（${定義の項目(id).map((x) => x.項目).slice(0, 6).join("・")}${定義の項目(id).length > 6 ? "…" : ""}）`);
  }
});

// ---------------------------------------------------------------- 受注

const 文字 = (i: number): string => String.fromCharCode(65 + i);

type ctx = 後の文脈 & { seedId: string; ids: { 受注ID: string; 注文番号: string }[] };

/** シード表の呼び名（〔注文番号-M0503-001〕など）を、控えた値から埋める。キーは「種別＋末尾の英字」（例: 注文番号A・受注明細IDB） */
function noteLabels(seedId: string, notes: Notes, values: Record<string, string>): void {
  const seed = getSeed(seedId);
  for (const label of Notes.labelsIn(seed["状態・属性"] + seed.投入方法)) {
    const m = /^〔(.+?)-M0503-\d+([A-Z]?)〕$/.exec(label);
    if (!m) throw new Error(`${seedId}: 呼び名 ${label} の形が読めない`);
    const v = values[`${m[1]}${m[2]}`];
    if (!v) throw new Error(`${seedId}: 呼び名 ${label} に当たる値が無い`);
    notes.set(label, v);
  }
}

/** M05-01 の部品で受注を作り、シード表の呼び名を埋める */
function defineM0503Seed(seedId: string, o: { 受注: 定義[]; 後?: (c: ctx) => Promise<Record<string, string> | void>; 注記?: string[] }): void {
  defineDbOrderSeed(seedId, {
    組: {},
    受注: o.受注,
    注記: [
      `読み替え（${読み替えの決定}）: 受注の店舗ID 560000001 は本店。試験用の会員は作らず、M05-01 の試験用の会員の受注を写した（会員IDはその会員の番号）`,
      ...(o.注記 ?? []),
    ],
    後: async (c) => {
      const ids = o.受注.map((d) => c.作った.get(d.正本)!);
      const extra = (await o.後?.({ ...c, seedId, ids })) ?? {};
      const values: Record<string, string> = {};
      const multi = ids.length > 1;
      ids.forEach((m, i) => {
        const L = multi ? 文字(i) : "";
        const n = 受注の番号(m.受注ID);
        values[`注文番号${L}`] = m.注文番号;
        values[`受注ID${L}`] = m.受注ID;
        if (n.会員ID) values[`会員ID${L}`] = n.会員ID;
        if (n.明細ID[0]) values[`受注明細ID${L}`] = n.明細ID[0];
        if (n.配送ID[0]) values[`配送先ID${L}`] = n.配送ID[0];
      });
      Object.assign(values, extra);
      noteLabels(seedId, c.notes, values);
    },
  });
}

/** 受注一覧の検索条件保存（画面）。注文番号の条件だけ。名前は実行の印つき */
async function 検索条件を保存する(browser: Browser, account: Account, 名前: string, 注文番号: string): Promise<string> {
  await withAdminSession(browser, account, async (page) => {
    const p = new OrderSearchPage(page);
    await p.removePatternIfExists(名前);
    await p.savePattern({ 注文番号, パターン名: 名前 });
  });
  return 検索パターンID(名前);
}

/** 受注情報編集の画面で注文者情報の欄に値を入れて登録する */
async function 注文者情報を入れる(c: ctx, 受注ID: string, 欄: "住所3" | "会社名" | "お問い合わせ", 値: string): Promise<void> {
  await withAdminSession(c.browser, M0503_ADMIN, async (page) => {
    await page.goto(adminUrl(`/order/${受注ID}/edit`));
    await page.waitForLoadState("load");
    const e = new OrderEditPage(page);
    await e.注文者情報を開く();
    const input = 欄 === "住所3" ? e.注文者住所3 : 欄 === "会社名" ? page.locator("#order_company_name") : e.問い合わせ;
    await input.fill(値);
    await e.受注情報を登録する((m) => c.issue(`受注の登録で出た表示: ${m}`));
  });
}

// 001〜007・012・033 など、受注が1件で値を整えないもの
const 一件 = (n: string, 整え?: 定義["整え"]): 定義[] => [{ 正本: `M0503-${n}`, ...(整え ? { 整え } : {}) }];

defineM0503Seed("S-M05-03-CASE-001", { 受注: 一件("001", { 受注日: "2026-09-01 10:00:00" }), 注記: ["DBで注文日（受注日）を 2026-09-01 10:00:00 に設定した（印つきの受注）"] });
for (const n of ["002", "004", "006", "007", "033"]) defineM0503Seed(`S-M05-03-CASE-${n}`, { 受注: 一件(n) });

defineM0503Seed("S-M05-03-CASE-003", {
  受注: 一件("003"),
  後: async (c) => {
    // 同順位定義: 画面で「会員ID」だけの定義を作り、DBで「注文ID」を同じ並びの値で足す（画面は移した順に違う値で並べるので、同じ値は画面で作れない）
    const 注文ID = 受注CSVの項目("注文ID")[0], 会員ID = 受注CSVの項目("会員ID")[0];
    if (!注文ID || !会員ID) throw new Error(`${c.seedId}: 受注CSVの項目表に「注文ID」「会員ID」が無い`);
    if (Number(注文ID.表示順) >= Number(会員ID.表示順)) throw new Error(`${c.seedId}: 項目表の表示順が「注文ID」${注文ID.表示順}・「会員ID」${会員ID.表示順} で、注文IDが先でない（前提を満たさない。共有の項目表は書き換えない）`);
    const 名 = 定義名("M0503同順位定義");
    let id = 受注CSVの定義ID(名)[0];
    if (!id) {
      id = await withAdminSession(c.browser, M0503_ADMIN, (page) => createCustomOrderCsv(page, 名, ["会員ID"], `${c.seedId} の定義「${名}」`));
      c.issue(`定義「${名}」をカスタムCSV出力設定（受注CSV）の画面で「会員ID」だけで作った（定義ID ${id}）`);
    }
    let 項目 = 定義の項目(id);
    if (!項目.some((x) => x.項目 === "注文ID")) {
      const 並び = 項目.find((x) => x.項目 === "会員ID")?.並び;
      if (!並び) throw new Error(`${c.seedId}: 定義「${名}」に「会員ID」が無い`);
      定義に項目を足す(id, 名, "注文ID", Number(並び));
      c.issue(`DBで、定義「${名}」に「注文ID」を、「会員ID」と同じ並びの値 ${並び} で足した（印つきの名前の定義）`);
      項目 = 定義の項目(id);
    }
    const 並び = new Set(項目.map((x) => x.並び));
    if (項目.length !== 2 || 並び.size !== 1) throw new Error(`${c.seedId}: 定義「${名}」の項目が「注文ID」「会員ID」の同じ並びの値の2件でない（${JSON.stringify(項目)}）`);
    c.issue(`読み替え: 定義ID 530000301・紐付けID 531003001〜531003002 は、アプリが振った定義ID ${id} と、その項目の行。登録表示順の値は10でなく ${[...並び][0]}（2項目とも同じ値）。` +
      `出力項目自体の表示順は、全員が使う項目表のまま（注文ID ${注文ID.表示順}・会員ID ${会員ID.表示順}。注文IDが先であることを DB で確かめた）`);
  },
});

defineM0503Seed("S-M05-03-CASE-005", {
  受注: 一件("005"),
  後: async (c) => {
    const n = 定義IDの定義の数("999999");
    if (n !== 0) throw new Error(`${c.seedId}: カスタムCSV定義ID 999999 の定義が ${n} 件ある（未登録のはず）。共有のデータは消さない`);
    c.issue("カスタムCSV定義ID 999999 の定義が無いことを DB で確かめた（あれば削除、の手順は行っていない）");
  },
});

// 008 三販路
defineM0503Seed("S-M05-03-CASE-008", {
  受注: [{ 正本: "05030011" }, { 正本: "05030012", 店舗: "店舗B" }, { 正本: "05030013", 店舗: "スマレジ" }],
  後: async (c) => {
    const 支店 = 店舗ID(店舗Bの店名);
    const sm = 店舗ID(店舗SM.店名);
    await withAdminSession(c.browser, SETUP_ADMIN, (page) => ensureMemberAligned(page, {
      名前: "M05-03試験管理者（三販路）", ログインID: M0503_ADMIN_三販路.loginId, メールアドレス: `${M0503_ADMIN_三販路.loginId}@example.test`, パスワード: M0503_ADMIN_三販路.password,
      権限: "システム管理者", 所属店舗ID: 本店ID, デフォルト検索表示店舗ID: 本店ID, 編集可能店舗ID: [本店ID, 支店, sm],
    }, c.issue));
    const 名前 = 検索条件名("M0503三販路");
    const id = await 検索条件を保存する(c.browser, M0503_ADMIN_三販路, 名前, c.接頭辞);
    c.issue(`読み替え: 3店舗（店舗ID 560008001〜560008003）は、本店・試験店舗B（M05-01。店舗ID ${支店}）・試験スマレジ店舗（M05-01。店舗ID ${sm}）。` +
      `「3店舗にはこの3受注以外を登録しない」は、検索条件「${名前}」（検索パターンID ${id}）を注文番号の共通の前半 ${c.接頭辞} だけの条件にして、3受注だけに一致させた。` +
      "3店舗の受注を一覧に出すため、編集可能店舗に3店舗を持つ試験管理者「M05-03試験管理者（三販路）」で検索条件を保存し、ケースを行う");
  },
});

// 009 非会員
defineM0503Seed("S-M05-03-CASE-009", {
  受注: [{ 正本: "05030014-009", 整え: { 会員ID: null } }],
  注記: ["DBで受注を会員に紐づかない状態（会員なし）にした（印つきの受注）。受注のお名前(姓)は写した値のまま（アプリは会員の紐づきの有無で非会員を判断する。正本の「お名前(姓)の会員値なし」）"],
});

// 010 住所3（画面）
defineM0503Seed("S-M05-03-CASE-010", {
  受注: 一件("010"),
  後: async (c) => { await 注文者情報を入れる(c, c.ids[0].受注ID, "住所3", "Building 3, Floor 2"); c.issue("住所3は、受注情報編集画面の注文者情報の住所3の欄に入れて登録した（正本どおり画面）"); },
});

// 011 スマレジの追加項目
defineM0503Seed("S-M05-03-CASE-011", {
  受注: [{ 正本: "05030016-011", 整え: { スマレジ取引ID: rc("TRX-05030016-011") } }],
  後: async (c) => {
    スマレジの追加項目を設定する(c.ids[0].受注ID, { 小計値引き区分: "クーポン", クーポン値引き: 500, メモ: "店頭取引メモ", 免税額: 800 });
    c.issue(`DBで、スマレジ取引ID=${rc("TRX-05030016-011")}（正本の値に実行の印）・小計値引き/割引区分=クーポン・クーポン値引き=500・スマレジメモ=店頭取引メモ・免税額=800 を設定した（印つきの受注）。` +
      "読み替え: スマレジ店舗ID「ST-03-011」は作れない（店舗は作らない）。受注の店舗は本店のまま（店舗IDの列にはアプリが振った店舗の番号が出る）");
  },
});

// 012 2受注
defineM0503Seed("S-M05-03-CASE-012", { 受注: [{ 正本: "M0503-012A" }, { 正本: "M0503-012B" }] });

// 013 購入処理中を含む3受注
defineM0503Seed("S-M05-03-CASE-013", {
  受注: [{ 正本: "05030023" }, { 正本: "05030024" }, { 正本: "05030025", 整え: { 対応状況: ["購入処理中"] } }],
  注記: [
    "DBで3件目の受注の対応状況を購入処理中にした（印つきの受注。画面では購入処理中にできない）",
    "読み替え: 専用管理者（ID 570013001・m0503_admin-013）と専用店舗（560013001）は作らず、M05-03試験管理者（既定店舗は本店）で行う。" +
    "検索条件を保持しない出力は店舗で絞られず、開発環境のすべての受注が出るので、確かめるのは印つきの3受注の行だけにする",
  ],
});

// 014 存在しない対応状況の検索条件
defineM0503Seed("S-M05-03-CASE-014", {
  受注: [{ 正本: "05030031-014" }],
  後: async (c) => {
    if (!対応状況が未登録か("999999")) throw new Error(`${c.seedId}: 対応状況ID 999999 が対応状況マスタにある（未登録のはず）。共有のマスタは書き換えない`);
    const 名前 = 検索条件名("M0503不正対応状況条件");
    const m = c.ids[0];
    await 検索条件を保存する(c.browser, M0503_ADMIN, 名前, m.注文番号);
    const id = 検索パターンに存在しない対応状況を足す(名前, m.注文番号, "999999");
    c.issue(`検索条件「${名前}」（検索パターンID ${id}）は、画面で注文番号の条件を保存したあと、DBで条件を「注文番号 ${m.注文番号} と存在しない対応状況ID 999999」の組に書き換えた（印つきの検索条件）。` +
      "対応状況ID 999999 が対応状況マスタに無いことを確かめた（あれば削除、の手順は行っていない）");
  },
});

// 015 11受注・ページ
defineM0503Seed("S-M05-03-CASE-015", {
  受注: Array.from({ length: 11 }, (_, i) => ({ 正本: `${String(5030101 + i).padStart(8, "0")}-015` })),
  後: async (c) => {
    const 名前 = 検索条件名("M0503ページ確認");
    const id = await 検索条件を保存する(c.browser, M0503_ADMIN, 名前, c.接頭辞);
    c.issue(`検索条件「${名前}」（検索パターンID ${id}）は、注文番号に共通の前半 ${c.接頭辞} を含む条件（正本の「注文番号部分一致=-015」の読み替え。11受注だけに一致する）`);
  },
});

// 017 連続重複（明細2件）
defineM0503Seed("S-M05-03-CASE-017", {
  受注: [{ 正本: "05030041-017", 整え: { 明細数: 2 } }],
  後: async (c) => {
    const m = c.ids[0];
    const ids = 商品の明細の名前を設定する(m.受注ID, ["明細A", "明細B"]);
    const 名前 = 検索条件名("M0503連続重複");
    const id = await 検索条件を保存する(c.browser, M0503_ADMIN, 名前, m.注文番号);
    c.issue(`受注明細の2件目は、DBで1件目（印つきの商品）を写して足し、商品名を明細A（${ids[0]}）・明細B（${ids[1]}）に設定した。検索条件「${名前}」（検索パターンID ${id}）は注文番号 ${m.注文番号} だけの条件`);
  },
});

// 018 明細3件
defineM0503Seed("S-M05-03-CASE-018", {
  受注: [{ 正本: "M0503-018", 整え: { 明細数: 3 } }],
  後: async (c) => {
    const ids = 商品の明細の名前を設定する(c.ids[0].受注ID, ["明細A", "明細B", "明細C"]);
    c.issue("読み替え: 商品「明細A」「明細B」「明細C」をグッズ商品CSV登録で作って3点を注文する代わりに、受注明細の2・3件目をDBで1件目（印つきの商品）を写して足し、" +
      `3件の商品名を明細A（${ids[0]}）・明細B（${ids[1]}）・明細C（${ids[2]}）に設定した（印つきの受注）`);
    return { 受注明細IDA: ids[0], 受注明細IDB: ids[1], 受注明細IDC: ids[2] };
  },
});

// 019 明細0件
defineM0503Seed("S-M05-03-CASE-019", {
  受注: [{ 正本: "05030052" }],
  後: async (c) => {
    const n = 受注明細を無くす(c.ids[0].受注ID);
    c.issue(`DBで、受注の受注明細 ${n} 件を消し、受注明細0件・配送先1件の受注にした（印つきの受注）`);
  },
});

// 020 注文番号 99999999 の受注が無い
defineSeed("S-M05-03-CASE-020", async ({ seed }) => {
  const n = 注文番号を含む受注の数("99999999");
  if (n !== 0) throw new Error(`${seed.シードID}: 注文番号に 99999999 を含む受注が ${n} 件ある（無いはず）。共有のデータは消さない`);
  reportSeedIssue(seed.シードID, "注文番号に 99999999 を含む受注が無いことを DB で確かめた（受注一覧の注文番号の検索は部分一致。あれば削除、の手順は行っていない）");
});

// 023 配送先2件（日本・米国）
defineM0503Seed("S-M05-03-CASE-023", {
  受注: [{ 正本: "05030063" }],
  後: async (c) => {
    const 受注ID = c.ids[0].受注ID;
    const 二 = 配送先を足す(受注ID, "第二配送先");
    const 一 = 受注の番号(受注ID).配送ID[0];
    配送先の国を設定する(受注ID, 一, "392");
    配送先の国を設定する(受注ID, 二, "840");
    c.issue(`DBで、1件目の配送先（${一}）を写して2件目の配送先（${二}）を足し、国を1件目=国ID 392（日本）・2件目=国ID 840（米国）に設定した（印つきの受注）`);
  },
});

// 025 受注・受注明細の値
defineM0503Seed("S-M05-03-CASE-025", {
  受注: [{ 正本: "M0503-025", 整え: { ショップ用メモ: "受注値", 注文者会社名: null } }],
  後: async (c) => {
    const ids = 商品の明細の名前を設定する(c.ids[0].受注ID, ["明細値"]);
    const id = await 定義を用意する(c.browser, c.seedId, "M0503受注明細値定義", ["ショップ用メモ欄", "商品名", "会社名"], c.issue);
    c.issue(`DBで受注のショップ用メモを「受注値」に・注文者会社名を空に、受注明細（${ids[0]}）の商品名を「明細値」に設定した（印つきの受注）。` +
      `読み替え: 定義ID 530002501 は、アプリが振った定義ID ${id}。正本の項目「未取得値」（受注・受注明細のどちらにも無い項目）は、全員が使う項目表に行を足さないと作れないので、` +
      "受注の値が空で受注明細にも同じ項目が無い「会社名」に読み替えた（受注からも受注明細からも値を取れない列）。受注の商品名は、受注に商品名の項目が無いので空");
  },
});

// 026 不一致項目（作らない）
// 027 単一参照
defineM0503Seed("S-M05-03-CASE-027", {
  受注: [{ 正本: "05030066" }],
  後: async (c) => {
    const id = await 定義を用意する(c.browser, c.seedId, "M0503単一参照定義", ["対応状況(名称)"], c.issue);
    c.issue(`読み替え: 定義ID 530002701 は、アプリが振った定義ID ${id}。単一参照先（ID 590027001・指定項目値「参照先値A」）は、全員が使うマスタに行を足さないと作れないので、` +
      "受注が1件参照する対応状況のマスタの名前を出す項目「対応状況(名称)」に読み替えた（参照先の指定項目値は、受注の対応状況のマスタの名前）");
  },
});

// 030 注文備考（画面）
defineM0503Seed("S-M05-03-CASE-030", {
  受注: 一件("030"),
  後: async (c) => { await 注文者情報を入れる(c, c.ids[0].受注ID, "お問い合わせ", "原文値123"); c.issue("受注情報編集画面の注文者情報のお問い合わせ欄（注文備考）に「原文値123」を入れて登録した（正本どおり画面）"); },
});

// 031 会社名（画面）
defineM0503Seed("S-M05-03-CASE-031", {
  受注: 一件("031"),
  後: async (c) => { await 注文者情報を入れる(c, c.ids[0].受注ID, "会社名", "晴𠮷屋"); c.issue("受注情報編集画面の注文者情報の会社名に「晴𠮷屋」を入れて登録した（正本どおり画面）"); },
});

// 034 更新日時
defineM0503Seed("S-M05-03-CASE-034", {
  受注: 一件("034"),
  後: async (c) => {
    受注の更新日時を設定する(c.ids[0].受注ID, "2026-09-01 10:05:00");
    c.issue("DBで、受注・受注明細・配送先の更新日時を 2026-09-01 10:05:00 に設定した（印つきの受注。画面で指定できない）");
  },
});

// 038 会員の受注
defineM0503Seed("S-M05-03-MEMBER-038", {
  受注: [{ 正本: "M0503-038", 会員: "038", 整え: { 氏名: ["検証M0503038", "受注管理会員"] } }],
  注記: [
    "読み替え: 会員（メール dpm0503-038@example.test）は、M05-01 の試験用の会員をDBで写した印つきのメールの会員にした（会員登録編集画面では作っていない）。" +
    "DBで受注のお名前を「検証M0503038 受注管理会員」に設定した（CSVのお名前(姓)は受注のお名前の値。会員の名前は写した値のまま）",
  ],
});
