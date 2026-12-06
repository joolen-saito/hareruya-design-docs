/**
 * A17-04 商品詳細取得API（商品IDから商品詳細を取得）のシード（2026-12-02）。正本: cases/A17-04_seed_data.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 *
 * 作り方: カード（MTGのマスターは開発環境の既存の行を使い、カードセット「試験セット」だけ決まった印で1度登録）→ グッズ商品CSV登録 → 商品と規格を控える →
 * 商品編集の「カード指定」→ 商品規格登録で規格を足す → 在庫編集で入庫し別の管理者が承認。画面で作れない状態（販売制限数0・販売価格-1・週間販売数・
 * 同じファイル名の商品画像2件の紐付け）は、この実行で作った商品・規格にだけ DB で書く（依頼者決定 2026-11-10。db/a17_04.ts）。
 *
 * 正本の外の補い（読み替え。エビデンスの注記にも出す）:
 * - 商品コード・商品名・カード名・カテゴリ名・カードセット名に実行の印を付ける（期待結果は印つきの値で読む）。
 * - 状態ID 1〜4（NM・SP・MP・HP）は開発環境のマスタのとおり。並び順は全部0で、シード表の1〜4と違うが、全員が使うマスタなので書き換えない。
 * - 状態表示の下限価格（100）・商品画像の配信の基点は、アプリの環境の設定で、変えない（下限価格はアプリの既定値100。配信の基点は開発環境の値で読む）。
 * - 「削除済み」の商品・商品規格: 新しいアプリには削除済みの印の列が無く、削除は行ごと消す。画面で削除した（行が無い）状態で読み替える。
 * - フォーマット「Standard」「Modern」は、開発環境の既存のフォーマット（スタンダード・モダン）をリーガリティ「使用可」で付ける。
 * - 入庫の登録者・承認者は、決まった印の管理者の組を使い回す（実行ごとに管理者を作らない）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 商品と規格の数, 状態のマスタ, 規格に画像を足す, 週間販売数を書く, 販売価格を書く, 販売制限数を書く } from "../db/a17_04";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { adminUrl, withAdminSession } from "../lib/session";
import { カードを紐付ける, 商品を削除する } from "../pages/admin/a02_setup";
import { 規格の高額コードと公開を直す } from "../pages/admin/m03_10_x";
import { カテゴリを用意する04, カードセットを用意する04, 商品を取り込む04, 規格を足す04, 足す規格04 } from "../pages/admin/a17_04_setup";
import { 入庫して承認する, 決まった入庫の管理者, 規格を削除する, 規格を書き換える } from "../pages/admin/a17_05_setup";
import { カード入力, カードを登録する, カード詳細IDs, 詳細入力 } from "../pages/admin/m14_card";

type Issue = (m: string) => void;
const 規格のラベル = (n: string) => `〔商品規格ID-A1704-${n}〕`;

/** カードを1枚登録し（詳細1件・カードセットは試験セット）、カード詳細IDを返す */
async function カードを作る(browser: Browser, seedId: string, v: Omit<カード入力, "詳細"> & { 詳細?: Omit<詳細入力, "ID"> }, セットID: string, issue: Issue): Promise<{ カード詳細ID: string; カード名: string }> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const カードID = await カードを登録する(page, { ...v, 詳細: { ...(v.詳細 ?? {}), ID: { カードセット: セットID } } }, `${seedId}: カードの登録`, issue);
    const ids = await カード詳細IDs(page);
    if (ids.length !== 1) throw new Error(`${seedId}: 登録したカード（${カードID}）のカード詳細が ${ids.length} 件（1件のはず）`);
    issue(`カード「${v.カード名日}」を登録した（カードID ${カードID}・カード詳細ID ${ids[0]}）`);
    return { カード詳細ID: ids[0], カード名: v.カード名日 ?? "" };
  });
}

let セットの控え: string | null = null;
async function 試験セット(browser: Browser, seedId: string, issue: Issue): Promise<string> {
  if (セットの控え) return セットの控え;
  セットの控え = await withAdminSession(browser, SETUP_ADMIN, (page) =>
    カードセットを用意する04(page, { 名日: rcFixed("試験セット"), 名英: rcFixed("Test Set A1704"), 略称: rcFixed("A1704S"), ブロック: "試験ブロック" }, `${seedId}: カードセット`, issue));
  return セットの控え;
}

/** 取込（1件目の規格）＋足す規格。必要ならカード指定。作った商品IDと規格ID（並べた順）を返す */
async function 商品を作る(browser: Browser, seedId: string, v: {
  取込: Parameters<typeof 商品を取り込む04>[2]; カード?: { カード詳細ID: string; カード名: string }; 足す?: 足す規格04[];
}, issue: Issue): Promise<{ 商品ID: string; 規格: string[] }> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const 取込 = await 商品を取り込む04(page, seedId, v.取込, issue);
    if (v.カード) await カードを紐付ける(page, 取込.商品ID, { 商品名日: v.取込.商品名日, 商品名英: v.取込.商品名英 }, v.カード, issue);
    const 規格 = [取込.規格ID];
    for (const d of v.足す ?? []) 規格.push(await 規格を足す04(page, 取込.商品ID, d, `${seedId}: 規格 ${d.商品コード}`, issue));
    return { 商品ID: 取込.商品ID, 規格 };
  });
}

const JP = (状態: 足す規格04["状態"], コード: string, 価格: string, 他: Partial<足す規格04> = {}): 足す規格04 => ({ 言語: "日本語", 状態, 商品コード: rc(コード), 価格, ...他 });

defineSeed("S-A17-04-STATE", async ({ seed }) => {
  const m = 状態のマスタ();
  const want = [["1", "NM"], ["2", "SP"], ["3", "MP"], ["4", "HP"]];
  const ng = want.filter(([id, code]) => !m.some((x) => x.id === id && x.code === code));
  if (ng.length) throw new Error(`${seed.シードID}: 開発環境の状態のマスタに ${ng.map((x) => x.join("=")).join("・")} が無い`);
  reportSeedIssue(seed.シードID, `状態ID 1〜4 は開発環境のマスタで NM・SP・MP・HP（DB で確かめた）。並び順は ${want.map(([id]) => m.find((x) => x.id === id)?.sort).join("・")} で、シード表の1〜4と違うが、全員が使うマスタなので書き換えていない`);
});
defineSeed("S-A17-04-MINPRICE", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "状態表示の下限価格はアプリの環境の設定（既定値 100。app/config/eccube/packages/eccube.yaml）で、画面から変えられない。変えずに流した");
});
defineSeed("S-A17-04-IMAGEURL", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "商品画像の配信の基点はアプリの環境の設定で、変えない。期待結果の基点 https://stg-files.hareruyamtg.com/img/goods/L/ は、開発環境の基点に読み替えて確かめる（ファイル名の部分は正本のとおり）");
});

defineSeed("S-A17-04-BASE", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const セット = await 試験セット(browser, seed.シードID, issue);
  const カテゴリ = await withAdminSession(browser, SETUP_ADMIN, (page) => カテゴリを用意する04(page, rcFixed("A17-04試験カテゴリ"), `${seed.シードID}: カテゴリ`, issue));
  notes.set("〔カテゴリID-A1704-共有BASE〕", カテゴリ);
  const カード = await カードを作る(browser, seed.シードID, {
    カード名日: rc("結合試験カード"), カード名英: rc("Integration Test Card"), 点数で見たマナ: "4", マナ・コスト: "(3)(R)",
    パワー: "6", タフネス: "5", 忠誠度: "4", カラー: ["赤"], カードタイプ: ["エンチャント", "クリーチャー"],
    リーガリティ: [{ フォーマット: "スタンダード", リーガリティ: "使用可" }, { フォーマット: "モダン", リーガリティ: "使用可" }],
    詳細: { レアリティ: "神話レア", イラストレーター: "Test Illustrator", 効果テキスト日: "結合試験ルール", フレーバー日: "結合試験フレーバー" },
  }, セット, issue);
  notes.set("〔カード情報ID-A1704-共有BASE〕", カード.カード詳細ID);
  const 作った = await 商品を作る(browser, seed.シードID, {
    取込: { 商品コード: rc("A1704-NM-410"), 商品名日: rc("A17-04結合試験商品"), 商品名英: rc("A17-04 Test Product"), 価格: "120", 商品説明日: "結合試験説明", 販売制限数: "1", カテゴリID: カテゴリ },
    カード,
    足す: [
      JP("NM", "A1704-NM-411", "1801", { 販売制限数: "7", 高額商品コード: "71" }),
      JP("SP", "A1704-SP-412", "100", { 状態別称: "状態備考SP" }),
      JP("SP", "A1704-SP-413", "99"),
      JP("MP", "A1704-MP-414", "101"),
      JP("HP", "A1704-HP-415", "0"),
      JP("NM", "A1704-NM-416", "500"),
    ],
  }, issue);
  notes.set("〔商品ID-A1704-共有BASE〕", 作った.商品ID);
  ["410", "411", "412", "413", "414", "415", "416"].forEach((n, i) => notes.set(`〔商品規格ID-A1704-共有${n}〕`, 作った.規格[i]));
  const [c410, c411, c412, c413, c414, c415, c416] = 作った.規格;
  await withAdminSession(browser, SETUP_ADMIN, (page) => 規格を削除する(page, 作った.商品ID, c416, `${seed.シードID}: 規格 416 の削除`, issue));
  await 入庫して承認する(browser, seed.シードID, [{ 商品コード: rc("A1704-NM-411"), 数量: 9 }], issue, 決まった入庫の管理者);
  販売制限数を書く(`${seed.シードID}: 規格 412 の販売制限数0`, c412, 0);
  for (const [id, n] of [[c410, 1], [c411, 2], [c412, 3], [c413, 5], [c414, 7], [c415, 0]] as [string, number][]) 週間販売数を書く(`${seed.シードID}: 週間販売数`, id, n);
  規格に画像を足す(`${seed.シードID}: 規格 411 の画像1`, 作った.商品ID, c411, "373556_jp.jpg", 1);
  規格に画像を足す(`${seed.シードID}: 規格 411 の画像2`, 作った.商品ID, c411, "373556_jp.jpg", 2);
  issue(`商品 ${作った.商品ID}・規格 410〜415 = ${[c410, c411, c412, c413, c414, c415].join("・")}（416 = ${c416} は画面で削除した。新しいアプリは行ごと消す）。411 に本店・EC-CUBE の在庫9を入庫・承認した。412 の販売制限数0、週間販売数（410〜416 の順に1・2・3・5・7・0・0。416 は行が無いので書いていない）、411 の商品画像（ファイル名 373556_jp.jpg を2行）は DB で書いた。商品の画像ファイルは配信領域に置いていない（応答は登録値から URL を組み立てるだけ）`);
});

/** カード付き・無しの小さい商品のシード（023〜031・CARDNULL） */
function 商品のシード(seedId: string, 番号: string, v: {
  カード?: Omit<カード入力, "詳細">; 取込: Parameters<typeof 商品を取り込む04>[2]; 足す?: 足す規格04[]; 取込の規格の状態別称?: string;
  ラベル: { 商品: string; 規格: string[]; カード?: string };
  画像?: string[];
}): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    let カード: { カード詳細ID: string; カード名: string } | undefined;
    if (v.カード) {
      const セット = await 試験セット(browser, seed.シードID, issue);
      カード = await カードを作る(browser, seed.シードID, v.カード, セット, issue);
      if (v.ラベル.カード) notes.set(v.ラベル.カード, カード.カード詳細ID);
    }
    const 作った = await 商品を作る(browser, seed.シードID, { 取込: v.取込, カード, 足す: v.足す }, issue);
    if (v.取込の規格の状態別称 !== undefined) {
      await withAdminSession(browser, SETUP_ADMIN, (page) => 規格を書き換える(page, 作った.商品ID, 作った.規格[0], { 状態別称: v.取込の規格の状態別称 }, `${seed.シードID}: 状態別称`, issue));
    }
    v.画像?.forEach((f, i) => 規格に画像を足す(`${seed.シードID}: 画像 ${f}`, 作った.商品ID, 作った.規格[0], f, i + 1));
    notes.set(v.ラベル.商品, 作った.商品ID);
    v.ラベル.規格.forEach((l, i) => notes.set(l, 作った.規格[i]));
    issue(`商品 ${作った.商品ID}・規格 ${作った.規格.join("・")} を作った（番号 ${番号}）${v.画像?.length ? `。商品画像（${v.画像.join("・")}）は DB で規格に紐付けた（ファイルは配信領域に置いていない）` : ""}`);
  });
}

const 取込 = (コード: string, 名: string, 価格: string, 他: Partial<Parameters<typeof 商品を取り込む04>[2]> = {}) =>
  ({ 商品コード: rc(コード), 商品名日: rc(名), 商品名英: rc(`${名} EN`), 価格, ...他 });

商品のシード("S-A17-04-CARD-NULL", "CARDNULL", {
  カード: { カード名日: rc("能力値未設定カード"), カード名英: rc("No Stats Card"), 点数で見たマナ: "0" },
  取込: 取込("A1704-CARDNULL", "A17-04能力値未設定カード商品", "1"),
  ラベル: { 商品: "〔商品ID-A1704-共有CARDNULL〕", 規格: ["〔商品規格ID-A1704-共有CARDNULL〕"], カード: "〔カード情報ID-A1704-共有CARDNULL〕" },
});
商品のシード("S-A17-04-LANGORDER-023", "023", {
  取込: 取込("A1704-023-EN-NM", "A1704-023商品", "300", { 言語: "英語" }),
  足す: [JP("HP", "A1704-023-JP-HP", "200")],
  ラベル: { 商品: "〔商品ID-A1704-023〕", 規格: [規格のラベル("023A"), 規格のラベル("023B")] },
});
商品のシード("S-A17-04-NMLOW-024", "024", {
  取込: 取込("A1704-024-NM", "A1704-024商品", "99"), 足す: [JP("SP", "A1704-024-SP", "99")],
  ラベル: { 商品: "〔商品ID-A1704-024〕", 規格: [規格のラベル("024A"), 規格のラベル("024B")] },
});
商品のシード("S-A17-04-IMGTWO-025", "025", {
  取込: 取込("A1704-025-NM", "A1704-025商品", "120"), 画像: ["A1704-025-front.jpg", "A1704-025-back.jpg"],
  ラベル: { 商品: "〔商品ID-A1704-025〕", 規格: [規格のラベル("025")] },
});
商品のシード("S-A17-04-CBNOTE-026", "026", {
  取込: 取込("A1704-CB026-NM", "A1704-CB026商品", "99"), 取込の規格の状態別称: "備考A1704-CB026",
  ラベル: { 商品: "〔商品ID-A1704-026〕", 規格: [規格のラベル("026A")] },
});
商品のシード("S-A17-04-CBSP-027", "027", {
  取込: 取込("A1704-CB027-NM", "A1704-CB027商品", "150"), 足す: [JP("SP", "A1704-CB027-SP", "150")],
  ラベル: { 商品: "〔商品ID-A1704-027〕", 規格: [規格のラベル("027A"), 規格のラベル("027B")] },
});
for (const [n, 能力, 足す価格, 別称] of [["028", true, "150", true], ["029", false, "150", true], ["030", true, "99", false]] as const) {
  商品のシード(`S-A17-04-${n === "028" ? "CBCARDV" : n === "029" ? "CBCARDN" : "CBSPLOW"}-${n}`, n, {
    カード: { カード名日: rc(`A1704-CB${n}カード`), カード名英: rc(`A1704-CB${n} Card`), 点数で見たマナ: "0", ...(能力 ? { パワー: "6", タフネス: "5", 忠誠度: "4" } : {}) },
    取込: 取込(`A1704-CB${n}-NM`, `A1704-CB${n}商品`, "150"),
    足す: [JP("SP", `A1704-CB${n}-SP`, 足す価格, 別称 ? { 状態別称: `備考A1704-CB${n}` } : {})],
    ラベル: { 商品: `〔商品ID-A1704-${n}〕`, 規格: [規格のラベル(`${n}A`), 規格のラベル(`${n}B`)], カード: `〔カード情報ID-A1704-${n}〕` },
  });
}
商品のシード("S-A17-04-CBNMLOW-031", "031", {
  カード: { カード名日: rc("A1704-CB031カード"), カード名英: rc("A1704-CB031 Card"), 点数で見たマナ: "0" },
  取込: 取込("A1704-CB031-NM", "A1704-CB031商品", "99"),
  ラベル: { 商品: "〔商品ID-A1704-031〕", 規格: [規格のラベル("031A")], カード: "〔カード情報ID-A1704-031〕" },
});

defineSeed("S-A17-04-NOTFOUND", async ({ seed }) => {
  const n = 商品と規格の数("170499");
  if (n.商品 || n.規格) throw new Error(`${seed.シードID}: 商品ID 170499 の商品 ${n.商品} 件・商品規格 ${n.規格} 件がある（0件のはず。ほかの方の行かもしれないので消さない）`);
  reportSeedIssue(seed.シードID, "商品ID 170499 の商品・商品規格が0件であることを DB で数えて確かめた（消すものは無かった）");
});

defineSeed("S-A17-04-EXCLUDED-PRODUCT", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const a = await 商品を作る(browser, seed.シードID, { 取込: 取込("A1704-EXCL-491", "A1704-491商品", "1", { 非公開: true }) }, issue);
  const b = await 商品を作る(browser, seed.シードID, { 取込: 取込("A1704-EXCL-492", "A1704-492商品", "1") }, issue);
  notes.set("〔商品ID-A1704-共有非公開〕", a.商品ID); notes.set("〔商品規格ID-A1704-共有非公開〕", a.規格[0]);
  notes.set("〔商品ID-A1704-共有削除済み〕", b.商品ID); notes.set("〔商品規格ID-A1704-共有削除済み〕", b.規格[0]);
  await withAdminSession(browser, SETUP_ADMIN, (page) => 商品を削除する(page, b.商品ID, `${seed.シードID}: 商品 ${b.商品ID} の削除`));
  issue(`非公開の商品 ${a.商品ID}（規格 ${a.規格[0]}）を取込で作った。「公開・削除済み」の商品は、新しいアプリに削除済みの印の列が無く削除は行ごと消すので、公開で取り込んだ商品 ${b.商品ID} を商品登録編集の「削除」で消した（読み替え）`);
});

defineSeed("S-A17-04-EXCLUDED-CLASS", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const a = await 商品を作る(browser, seed.シードID, { 取込: 取込("A1704-EXCL-493", "A1704-493商品", "500") }, issue);
  const b = await 商品を作る(browser, seed.シードID, { 取込: 取込("A1704-EXCL-494", "A1704-494商品", "0") }, issue);
  const c = await 商品を作る(browser, seed.シードID, { 取込: 取込("A1704-EXCL-495", "A1704-495商品", "1") }, issue);
  notes.set("〔商品ID-A1704-共有規格削除〕", a.商品ID); notes.set("〔商品規格ID-A1704-共有規格削除〕", a.規格[0]);
  notes.set("〔商品ID-A1704-共有価格0〕", b.商品ID); notes.set("〔商品規格ID-A1704-共有価格0〕", b.規格[0]);
  notes.set("〔商品ID-A1704-共有価格負〕", c.商品ID); notes.set("〔商品規格ID-A1704-共有価格負〕", c.規格[0]);
  // 削除済みの規格は、画面の「廃止」で作る。新しいアプリは、廃止でない規格が2件以上あるときだけ「商品規格を削除」を出す（ProductClassRepository::isDeletable。11/19 の変更）ので、
  // ただ1つの規格は画面で消せない（12/04 19:10 の回でリンクが無く止まった）。廃止はアプリ自身が「論理削除」と呼ぶ状態で、在庫が無くスマレジ商品IDが空なのでスマレジへは送られない。
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const res = await page.goto(adminUrl(`/product/product/class/${a.商品ID}/edit/${a.規格[0]}`), { timeout: 60_000 });
    if (res?.status() !== 200) throw new Error(`${seed.シードID}: 規格 ${a.規格[0]} の商品規格登録編集画面の応答が ${res?.status()}`);
    await page.waitForLoadState("load");
    await 規格の高額コードと公開を直す(page, { 高額商品コード: null, 公開ステータス: "廃止" }, `${seed.シードID}: 規格 ${a.規格[0]} の廃止`, issue);
  });
  販売価格を書く(`${seed.シードID}: 規格 ${c.規格[0]} の販売価格-1`, c.規格[0], -1);
  issue(`商品 ${a.商品ID} のただ1つの規格 ${a.規格[0]} を、商品規格登録編集の公開ステータス「廃止」にした（シード表の「削除済みの商品規格」の読み替え。新しいアプリは廃止でない規格が1件だけのとき「商品規格を削除」を出さず、廃止がアプリの論理削除）。規格 ${c.規格[0]} の販売価格-1 は画面で入れられないので DB で書いた（E2E の規格だけ）`);
});

