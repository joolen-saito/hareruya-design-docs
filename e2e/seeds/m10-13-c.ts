/**
 * M10-13 カスタムCSV出力設定 の残りのシード（IT-M10-13-006〜015・018・025・026・029・030・034・035・038〜041 が使うもの）。正本: cases/M10-13_seed_data.tsv
 *
 * 読み替え（依頼者方針 2026-11-10: 既存の項目・画面で作ったデータへの読み替えでよい）:
 * - 出力項目の名前: 正本の「CSV商品コード」などは、出力項目をDBで揃えるシード（FIELDS）が付ける名前で、画面には無い。
 *   画面にある同じ位置づけの項目に読み替える（共有のマスタに試験の項目は足さない）。
 *     CSV公開状態 → 公開ステータス名称、CSV商品コード → 商品コード、CSV商品名 → 商品名(日)、CSV商品ID → 商品ID、CSV在庫コード → 商品コード（在庫CSV）、
 *     受注検索CSV の CSV受注番号 → 注文番号（受注CSV）、配送検索CSV の CSV配送番号 → 配送ID（配送CSV。2026-11-17 夜、開発環境の配送CSVの項目名は「出荷ID」でなく「配送ID」で、S-M10-13-FIELDS が止まった）。
 *   BASE-006 だけは、ケースが「有効・無効の両方が含まれる」ことを確かめるので、無効の項目「送料」を CSV公開状態の代わりにする。
 * - 定義の名称・商品コード・商品名は実行の印つき（rc）。流し直しても前の実行の分とぶつからない。
 * - 在庫移動・振替CSV・在庫分割結合CSV には出力項目が1件も無く、試験の項目を共有のマスタへ足さない方針なので、定義の出力項目は0件のまま作る（040・041。036・037 は実装しない）。
 * - 受注・配送の検索対象（受注ID 10139201 など）は、2026-11-30 からフロントの購入で受注を1件作り、振られた番号に読み替える（027・028・031）。
 * - 東京本店・在庫場所EC-CUBEの在庫明細（034・035）: グッズ商品CSV登録で作った印つきの商品の、本店・在庫場所EC-CUBEの在庫の行（在庫0）で代える。
 * - CSV文字コード・区切り文字（APP-CONFIG）: 共有の設定なので書き換えない。ケースがダウンロードしたCSVの実際で確かめる。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 商品IDを読む, 出力項目の有効状態を書く, 出力項目の有効状態を読む, 受注の配送ID, 試験の出力項目を足す, 試験の出力項目を消す, 表示名の出力項目の数 } from "../db/m10_13";
import { 受注を作る } from "./m05-01";
import { registerRestore } from "../lib/shared_restore";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { Account, withAdminSession } from "../lib/session";
import { rc } from "../lib/run_marker";
import { CustomCsvPage } from "../pages/admin/m10_13_custom_csv";
import { readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { readLanguageId, uploadGoods } from "../pages/admin/m04_16_recommend_csv";
import { ensureAnalysisAdmin } from "./m12-common";
import "./m10-13";
import "./m10-13-b";

export const M1013L_ADMIN: Account = { loginId: "m1013l_admin", password: "Passw0rd!M1013L" };
const NEEDS = ["S-M10-13-ADM", "S-M10-13-MASTER"];

export const 既存商品名 = (n: string) => rc(`既存商品CSV-${n}`);
export const 商品検索CSV名 = () => rc("商品検索CSV");
export const 商品コードP = (n: "001" | "002") => rc(`CSV-P-${n}`);
export const 商品コード039 = (x: "A" | "B") => rc(`CSV-P-M1013-039${x}`);
export const 在庫商品コード = (n: "001" | "002") => rc(`M1013L-STK-${n}`);

const 読み替え = "出力項目は、正本の「CSV公開状態」「CSV商品コード」（出力項目をDBで揃えるシードが付ける名前で画面に無い）の代わりに、画面にある「公開ステータス名称」「商品コード」にした";

/** 画面の項目名から、画面の「CSV出力しない項目」に項目があることを確かめる（共有のマスタは触らない） */
async function 項目があることを確かめる(browser: Browser, seedId: string, 種別: string, 項目: string[]): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = new CustomCsvPage(page);
    await p.open(種別);
    const all = [...(await p.出力しない項目名()), ...(await p.出力する項目名())];
    const missing = 項目.filter((x) => !all.includes(x));
    if (missing.length) throw new Error(`${seedId}: カスタムCSV出力設定（CSV種別ID ${種別}）の項目に ${missing.join("・")} が無い（ある項目: ${all.slice(0, 20).join("、")}…）`);
  });
}

/**
 * 006 が使う、商品CSVの無効の項目2つ（正本の無効の項目「CSV公開状態」「CSV商品名」に当たる、画面の「公開ステータス名称」「商品名(日)」）。
 * 有効の項目は「商品コード」「商品ID」（CSV商品コード・CSV商品ID に当たる）。共有のマスタの有効・無効は、006 の前提として BASE-006 が書き換え、終わりに戻す。
 */
const 無効にする項目 = ["公開ステータス名称", "商品名(日)"];
const 有効にする項目 = ["商品コード", "商品ID"];
let 無効の項目006: [string, string] | null = null;
export function 無効の項目(): [string, string] {
  if (!無効の項目006) throw new Error("S-M10-13-BASE-006 がまだ006の無効の項目を決めていない");
  return 無効の項目006;
}

/**
 * 商品CSVの出力項目の有効・無効を、正本の事前準備（公開状態・商品名が無効、商品コード・商品IDが有効）にそろえる。
 * 共有のマスタを書き換えるので、書き換える前に元の値を控えて registerRestore に登録し、ケースの終わりに元へ戻して確かめる（依頼者 OK 2026-11-16）。
 * 書き換えるので 006 は solo_cases.tsv の一人で流す回で流す。
 */
function 商品CSVの有効無効を整える(seedId: string): void {
  const 全部 = [...無効にする項目, ...有効にする項目];
  const 前 = 出力項目の有効状態を読む("1", 全部);
  const 求める = (x: { 名: string }) => 有効にする項目.includes(x.名);
  const 戻す = async (): Promise<void> => {
    for (const 有効 of [true, false]) 出力項目の有効状態を書く(`${seedId}（元へ戻す）`, "1", 前.filter((x) => x.有効 === 有効), 有効);
  };
  registerRestore("商品CSVの出力項目の有効・無効（公開ステータス名称・商品名(日)・商品コード・商品ID）", 前, 戻す,
    async () => JSON.stringify(出力項目の有効状態を読む("1", 全部)) === JSON.stringify(前));
  const 変える = 前.filter((x) => x.有効 !== 求める(x));
  for (const 有効 of [true, false]) 出力項目の有効状態を書く(seedId, "1", 変える.filter((x) => 求める(x) === 有効), 有効);
  const 後 = 出力項目の有効状態を読む("1", 全部);
  if (!後.every((x) => x.有効 === 求める(x))) throw new Error(`${seedId}: 商品CSVの出力項目の有効・無効を、公開ステータス名称・商品名(日)が無効、商品コード・商品IDが有効にそろえられない（いま: ${後.map((x) => `${x.名}=${x.有効 ? "有効" : "無効"}`).join("、")}）`);
  無効の項目006 = [無効にする項目[0], 無効にする項目[1]];
  reportSeedIssue(seedId, `共有のマスタの商品CSVの出力項目の有効・無効を、DBで書き換えた（元: ${前.map((x) => `${x.名}=${x.有効 ? "有効" : "無効"}`).join("、")}。正本の事前準備の、公開状態（公開ステータス名称）・商品名（商品名(日)）が無効、商品コード・商品IDが有効にそろえた）。ケースの終わりに、元の有効・無効へ戻して確かめる（lib/shared_restore.ts）。書き換えるので一人で流す回で流す（依頼者 OK 2026-11-16）`);
}

defineSeed("S-M10-13-FIELDS", async ({ browser, seed }) => {
  await 項目があることを確かめる(browser, seed.シードID, "1", ["公開ステータス名称", "商品コード", "商品名(日)", "商品ID"]);
  await 項目があることを確かめる(browser, seed.シードID, "10", ["商品コード", "商品ID", "商品名"]);
  await 項目があることを確かめる(browser, seed.シードID, "3", ["注文番号"]);
  await 項目があることを確かめる(browser, seed.シードID, "4", ["配送ID"]);
  reportSeedIssue(seed.シードID, "出力項目はDBで揃える作り方だが、共有のマスタに試験の項目は足さず、画面にある項目（商品CSV: 公開ステータス名称・商品コード・商品名(日)・商品ID、在庫CSV: 商品コード・商品ID・商品名、受注CSV: 注文番号、配送CSV: 配送ID）があることを確かめて読み替えた");
});

defineSeed("S-M10-13-APP-CONFIG", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "CSV文字コード・区切り文字は共有の設定なので書き換えない。ケースが、ダウンロードしたCSVの実際の文字コードと区切り文字で確かめる");
});

/** 定義を実行の印つきで作る（出力項目は渡した順） */
async function 定義を作る(browser: Browser, csvTypeId: string, 名前: string, 項目: string[], what: string): Promise<string> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    return new CustomCsvPage(page).新規作成して設定する(csvTypeId, 名前, 項目, what);
  });
}

async function 商品を作る(browser: Browser, seedId: string, lines: { code: string; name: string }[]): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const categoryId = await readSupplyGoodsCategoryId(page);
    const 言語ID = await readLanguageId(page, "日本語");
    await uploadGoods(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: `${seedId}-goods.csv`, categoryId, onIssue: (m) => reportSeedIssue(seedId, m),
      lines: lines.map((l) => ({ 商品コード: l.code, 商品名: l.name, 言語ID })),
    });
  });
}

// ---- 既存の定義（商品CSV）----
for (const n of ["006", "007", "008", "010", "011", "012", "013", "014", "015", "018", "025"]) {
  defineSeed(`S-M10-13-BASE-${n}`, { needs: NEEDS }, async ({ browser, notes, seed }) => {
    // 006 は「有効・無効の両方が出力する項目に含まれる」ことを確かめる。正本の事前準備のとおり、共有のマスタの有効・無効を整えて（終わりに戻す）から定義を作る
    if (n === "006") 商品CSVの有効無効を整える(seed.シードID);
    const 項目 = ["公開ステータス名称", "商品コード"];
    notes.set(`〔カスタム定義ID-M1013-${n}${n === "008" ? "A" : ""}〕`, await 定義を作る(browser, "1", 既存商品名(n), 項目, `${seed.シードID} の定義「${既存商品名(n)}」`));
    if (n === "008") {
      notes.set("〔カスタム定義ID-M1013-008B〕", await 定義を作る(browser, "1", rc("商品CSV予備-008"), [], `${seed.シードID} の定義「商品CSV予備-008」`));
    }
    reportSeedIssue(seed.シードID, n === "006"
      ? "出力順は、正本の「CSV公開状態」「CSV商品コード」の代わりに、画面の「公開ステータス名称」（無効にそろえた）と「商品コード」（有効）にした"
      : 読み替え);
  });
}

// ---- 事前に定義が要らないもの（名称は実行の印つきで、前の実行の分と重ならない）----
defineSeed("S-M10-13-BASE-009", { needs: NEEDS }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "在庫CSVの出力項目 CSV在庫コード（DBで設定）は、共有のマスタに足さず、画面にある在庫CSVの項目「商品コード」で代える。定義の名称「在庫CSV設定A1」は実行の印つきにするので、存在しない状態は作らなくてよい");
});
defineSeed("S-M10-13-RESAVE-038", { needs: NEEDS }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "定義の名称「再保存CSV-M1013-038」は実行の印つきにするので、存在しない状態は作らなくてよい。出力項目は画面にある「商品コード」「商品ID」で代える");
});

// ---- 商品検索CSV・商品（共有）----
defineSeed("S-M10-13-EXPORT", { needs: [...NEEDS, "S-M05-01-ADM"] }, async ({ browser, notes, seed }) => {
  notes.set("〔カスタム定義ID-M1013-共有A〕", await 定義を作る(browser, "1", 商品検索CSV名(), ["商品コード", "商品名(日)"], `${seed.シードID} の商品検索CSV`));
  notes.set("〔カスタム定義ID-M1013-共有B〕", await 定義を作る(browser, "3", rc("受注検索CSV"), ["注文番号"], `${seed.シードID} の受注検索CSV`));
  notes.set("〔カスタム定義ID-M1013-共有C〕", await 定義を作る(browser, "4", rc("配送検索CSV"), ["配送ID"], `${seed.シードID} の配送検索CSV`));
  await 商品を作る(browser, seed.シードID, [
    { code: 商品コードP("001"), name: "CSV出力確認商品A" },
    { code: 商品コードP("002"), name: "CSV出力確認商品B" },
  ]);
  notes.set("〔商品ID-M1013-共有A〕", 商品IDを読む(商品コードP("001")));
  notes.set("〔商品ID-M1013-共有B〕", 商品IDを読む(商品コードP("002")));
  reportSeedIssue(seed.シードID, "出力項目は、商品検索CSVは「商品コード」「商品名(日)」、受注検索CSVは「注文番号」、配送検索CSVは「配送ID」にした。商品の規格の部門・公開ステータスの個別の設定はしていない（取り込みの結果のまま）");
  // 受注（2026-11-30 依頼者「画面で作れない状態だけDBで」）: 受注ID・受注番号・配送IDを決め打ちにする代わりに、フロントの購入で受注を1件作り、振られた番号を控える（DBには書かない）
  const o = await 受注を作る(browser, seed.シードID, "注文受領", (m) => reportSeedIssue(seed.シードID, m));
  const 配送 = 受注の配送ID(o.受注ID);
  if (配送.length !== 1) throw new Error(`${seed.シードID}: 作った受注 ${o.注文番号} の配送が ${配送.length} 件（1件のはず）`);
  notes.setExtra("〔受注ID-M1013-共有〕", o.受注ID);
  notes.setExtra("〔注文番号-M1013-共有〕", o.注文番号);
  notes.setExtra("〔配送ID-M1013-共有〕", 配送[0]);
  reportSeedIssue(seed.シードID, `読み替え: 受注ID 10139201・受注番号 CSV-O-001 の受注と配送ID 10139301・配送番号 CSV-S-001 の配送は、DBで決め打ちの番号を入れる代わりに、フロントの購入（M05-01 の試験会員・実行の印つきの試験商品）で受注を1件作り、振られた番号（注文番号 ${o.注文番号}・受注ID ${o.受注ID}・配送ID ${配送[0]}）に読み替えた。` +
    "CSV-O-002・CSV-S-002（検索に掛からない側）は作っていない（注文番号で検索した結果が自分の受注だけであることは、ケースが確かめる）");
});

defineSeed("S-M10-13-MULTI-039", { needs: NEEDS }, async ({ browser, seed }) => {
  await 定義を作る(browser, "1", rc("複数件CSV-M1013-039"), ["商品コード"], `${seed.シードID} の定義`);
  await 商品を作る(browser, seed.シードID, [
    { code: 商品コード039("A"), name: "CSV出力複数件確認商品A" },
    { code: 商品コード039("B"), name: "CSV出力複数件確認商品B" },
  ]);
  reportSeedIssue(seed.シードID, "出力項目は、正本の「CSV商品コード」の代わりに、画面にある「商品コード」にした。商品の規格の部門・公開ステータスの個別の設定はしていない");
});

// ---- 在庫CSV（034・035）----
defineSeed("S-M10-13-L-ADM", async ({ browser, seed }) => {
  await ensureAnalysisAdmin(browser, { 名前: "M10-13連携試験管理者", account: M1013L_ADMIN, メール: "m1013l_admin@example.test" });
  reportSeedIssue(seed.シードID, "権限はシステム管理者、所属店舗は本店にした（正本の「東京本店」は店舗の名前を書き換えないので本店で代える）");
});
defineSeed("S-M10-13-L-MASTER", async ({ browser, seed }) => {
  await 項目があることを確かめる(browser, seed.シードID, "10", ["商品ID", "商品名"]);
  reportSeedIssue(seed.シードID, "CSV種別の6種と在庫CSVの出力項目「商品ID」「商品名」は、共有のマスタを書き換えず、画面にあることを確かめた。東京本店は本店、在庫場所EC-CUBEは在庫の行の場所で代える");
});
defineSeed("S-M10-13-L-STOCK-034", { needs: ["S-M10-13-L-ADM", "S-M10-13-L-MASTER"] }, async ({ browser, seed }) => {
  await 商品を作る(browser, seed.シードID, [{ code: 在庫商品コード("001"), name: "連携在庫商品-001" }]);
  reportSeedIssue(seed.シードID, "在庫明細は、DBで商品ID 913001001 を作る代わりに、グッズ商品CSV登録で作った印つきの商品（商品コード・規格）の在庫の行（在庫0）で代えた");
});
defineSeed("S-M10-13-L-STOCK-035", { needs: ["S-M10-13-L-ADM", "S-M10-13-L-MASTER"] }, async ({ browser, notes, seed }) => {
  await 商品を作る(browser, seed.シードID, [{ code: 在庫商品コード("002"), name: "連携在庫商品-002" }]);
  notes.set("〔カスタム定義ID-M1013-035〕", await 定義を作る(browser, "10", rc("連携削除在庫CSV-002"), ["商品ID", "商品名"], `${seed.シードID} の定義`));
  reportSeedIssue(seed.シードID, "在庫明細は、DBで商品ID 913002001 を作る代わりに、グッズ商品CSV登録で作った印つきの商品の在庫の行（在庫0）で代えた");
});

// ---- 在庫移動・振替CSV／在庫分割結合CSV の選択肢（040・041）----
function 在庫系の定義(seedId: string, csvTypeId: string, base: string): void {
  defineSeed(seedId, { needs: NEEDS }, async ({ browser, seed }) => {
    const 名 = rc(base);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const p = new CustomCsvPage(page);
      // 前の実行の同じ試験の印つきの定義だけを消す。ほかの定義が1件でもあれば止める（他の人の定義は消さない・正本の「2つだけ」の前提が崩れる）
      const mine = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-[0-9A-Z]+$`);
      await p.open(csvTypeId);
      for (let i = 0; i < 20; i++) {
        const names = (await p.定義名の一覧()).filter((x) => x !== "新規作成");
        const foreign = names.filter((x) => !mine.test(x));
        if (foreign.length) throw new Error(`${seed.シードID}: CSV種別ID ${csvTypeId} に試験の印の無い定義がある（${foreign.join("、")}）。他の人の定義は消さないので止めた`);
        if (names.length === 0) break;
        await p.定義を選ぶ(names[0]);
        await p.削除する();
      }
    });
    await 定義を作る(browser, csvTypeId, 名, [], `${seed.シードID} の定義「${名}」`);
    reportSeedIssue(seed.シードID, "この種別には出力項目が1件も無く、試験の項目を共有のマスタに足さないので、定義の出力項目は0件のまま作った。前の実行の印つきの同じ名前の定義があれば画面から消した");
  });
}
/** 036・037 の試験の出力項目の表示名（実行の印つき） */
export const 試験の出力項目名 = (n: "036" | "037") => rc(n === "036" ? "移動項目-M1013-036" : "分割項目-M1013-037");
/** 036・037: 在庫移動・振替CSV／在庫分割結合CSV に、実行の印つきの表示名の出力項目を1件足す（2026-11-30）。ケースの終わりに関連ごと消して確かめる */
function 試験の出力項目のシード(seedId: string, csvTypeId: "11" | "12", n: "036" | "037"): void {
  defineSeed(seedId, { needs: NEEDS }, async ({ seed }) => {
    const 名 = 試験の出力項目名(n);
    if (表示名の出力項目の数(名) !== 0) throw new Error(`${seedId}: 出力項目「${名}」が既にある`);
    registerRestore(`${seedId}: CSV種別ID ${csvTypeId} の試験の出力項目「${名}」`, { 足す出力項目: 名, 元の数: 0 },
      async () => { 試験の出力項目を消す(`${seedId}（元へ戻す）`, 名); },
      async () => 表示名の出力項目の数(名) === 0, { 足した印つきの行: true });
    const id = 試験の出力項目を足す(seedId, csvTypeId, 名);
    reportSeedIssue(seed.シードID, `読み替え: 出力項目（ID ${n === "036" ? "10133601" : "10133701"}・表示名「${n === "036" ? "移動項目-M1013-036" : "分割項目-M1013-037"}」）は、IDを決め打ちにせず、` +
      `表示名に実行の印を付けた「${名}」（ID ${id}・並び順10・有効）としてDBで1件足した（この種別には出力項目が1件も無く、画面に足す手段が無い）。ケースの終わりに、この出力項目と定義の出力項目の関連を消して、元の0件へ戻す（lib/shared_restore.ts）。` +
      "共有のマスタに行を足すので一人で流す回で流す。定義の名称は実行の印つきなので、同じ名前の定義を消す操作は要らない");
  });
}
試験の出力項目のシード("S-M10-13-INVMOVE-036", "11", "036");
試験の出力項目のシード("S-M10-13-INVSPLIT-037", "12", "037");

在庫系の定義("S-M10-13-INVMOVE-040", "11", "在庫移動・振替CSV選択確認-M1013-040");
在庫系の定義("S-M10-13-INVSPLIT-041", "12", "在庫分割結合CSV選択確認-M1013-041");
