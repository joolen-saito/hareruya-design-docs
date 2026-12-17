/**
 * M14-08 カードセット詳細(登録・編集・削除) のシードの作り方（画面操作）その6（2026-11-28 追加。IT-M14-08-054 の分）。正本: cases/M14-08_seed_data.tsv
 * 作りは F09-06 デッキリスト詳細の画像の候補つきのカード（seeds/f09-06.ts の 画像つきのカードを登録する）と同じ部品を使う。
 *
 * 読み替え（シードの注記に残す）:
 *  - フォーマット・カードセット・カード・アーキタイプ・デッキ・大会・選手の名前は、正本の値に実行の印を付けた（前の実行の残りと取り違えないため）。
 *  - カード詳細ID（591408001・591408002）: 固定の番号は前の実行のカードの詳細に当たって取り込みが止まるので、CSVでは空欄にして取込の自動採番にした。
 *    行は候補X・候補Wの順に並べたので、番号の大小は正本と同じ（X が小さい）。
 *  - 画像URL(英語): 既存のカードの画像URLの最後のファイル名だけを f1408ql001-x・f1408ql001-w に替えたもの（拡張子は元のまま）。画像のファイル自体は置かない。
 *    ケースは画面の画像の取得元のファイル名で確かめる。
 *  - QL-ENV（DBシードのマスタ値）: 画面の既存の選択肢と既存のカードのレアリティ・レイアウトを使う（DBへは書かない）。
 *  - フォーマットのメタゲーム分析日数は、フォーマット登録の部品の既定（30）。デッキリスト詳細の画像の選択には関わらない。
 */
import { Browser, Page } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { rc, RUN_MARK } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { buildCardCsv, downloadCardCsvTemplate, readExistingCardValues, uploadCardCsv } from "../pages/admin/card_csv";
import { アーキタイプを用意する, デッキを登録する } from "../pages/admin/m15_05_deck_edit";
import { カードセットを登録する, カード一覧のカードID, 共通フォーマットを用意する } from "../pages/admin/f09_06_setup";
import { ensureAnalysisAdmin } from "./m12-common";
import { CardEditPage } from "../pages/admin/m14_04_card_edit";
import { カード詳細IDs } from "../pages/admin/m14_card";
import { readExistingGoodsChildCategoryId } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { assignCardOnProductEdit } from "../pages/admin/product_card_assign";
import { publishClass } from "../pages/admin/f03_06_products";
import { フォーマットを用意する } from "../pages/admin/m15_05_deck_edit";

export const M1408QL_ADMIN: Account = { loginId: "m1408ql_admin", password: "Passw0rd-M1408QL" };
/** 054 の名前（正本の値に実行の印） */
export const QL名 = { カード: () => rc("M1408QL001-術"), カード英: () => rc("M1408QL001-術EN") };

const 管理画面 = <T>(browser: Browser, fn: (page: Page) => Promise<T>) =>
  withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000); return fn(page); });

/** 既存の画像URLの最後のファイル名だけを替える（拡張子は元のまま） */
function 画像URL(元: string, ファイル名: string): string {
  const u = 元.split(/[?#]/)[0];
  const i = u.lastIndexOf("/");
  const ext = /\.[A-Za-z0-9]+$/.exec(u.slice(i + 1))?.[0] ?? ".jpg";
  return `${u.slice(0, i + 1)}${ファイル名}${ext}`;
}

defineSeed("S-M14-08-QL-ADM", async ({ browser, seed }) => {
  await ensureAnalysisAdmin(browser, { 名前: "M14-08QL試験管理者", account: M1408QL_ADMIN, メール: "m1408ql_admin@example.test" });
  reportSeedIssue(seed.シードID, "カード管理・デッキ管理の権限は、それを含む「システム管理者」の権限で付けた");
});

defineSeed("S-M14-08-QL-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "マスタ値は DB シードで用意せず、画面の既存の選択肢（Foil・フレーム・表示面・カードの言語）と、既存のカードのレアリティ・レイアウトを使う。本店の日本語ページは環境の標準設定のまま");
});

defineSeed("S-M14-08-QL-IMGDATE-054", { needs: ["S-M14-08-QL-ENV"] }, async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 末尾 = RUN_MARK.slice(-6).toUpperCase();
  await 管理画面(browser, async (page) => {
    const fmt = rc("M1408QL001-フォーマット");
    notes.set("〔フォーマットID-M1408-001〕", await 共通フォーマットを用意する(page, { 名: fmt, 名英: rc("M1408QL001-Fmt"), 並び順: "5201", アリーナ対応: false }, issue));
    const setX = rc("M1408QL001-SET-X"), setW = rc("M1408QL001-SET-W");
    notes.set("〔カードセットID-M1408-001X〕", await カードセットを登録する(page, { 名: setX, 略称: `M1408QL001X${末尾}`, リリース日: "2026-01-01", 特殊: false }, issue));
    notes.set("〔カードセットID-M1408-001W〕", await カードセットを登録する(page, { 名: setW, 略称: `M1408QL001W${末尾}`, リリース日: "2024-01-01", 特殊: false }, issue));
    const 既存 = await readExistingCardValues(page);
    const headers = await downloadCardCsvTemplate(page);
    const 行 = (set: string, foil: string, ファイル名: string) => ({
      name_jp: QL名.カード(), name_en: QL名.カード英(), cmc: "0", cardtype: "", set, rarity: 既存.rarity, layout: 既存.layout,
      promotion_type: "", foil, image_en: 画像URL(既存.imageEn, ファイル名), card_detail_id: "",
    });
    await uploadCardCsv(page, buildCardCsv(headers, [行(setX, "0", "f1408ql001-x"), 行(setW, "1", "f1408ql001-w")]), "m1408ql001_cards.csv", `${seedId}: カードCSVアップロード`, (w) => issue(`カードCSVの警告「${w}」`));
    notes.set("〔カードID-M1408-001〕", await カード一覧のカードID(page, QL名.カード()));
    const arch = rc("M1408QL001-アーキ");
    await アーキタイプを用意する(page, { 名日: arch, 名英: rc("M1408QL001-ARCH"), フォーマット: fmt }, issue);
    notes.set("〔デッキID-M1408-001〕", await デッキを登録する(page, {
      デッキ名: rc("M1408QL001-デッキ"), デッキリスト非公開: false, デッキ種別: "event", フォーマット: fmt, アーキタイプ: arch, 公開状態: "公開",
      プレイヤー名: rc("M1408QL001-選手"), イベント名日: rc("M1408QL001-大会"), イベント名英: rc("M1408QL001-EVENT"),
      開催日: "2026/03/05 00:00", 参加人数: "64", メイン: `2 ${QL名.カード()}`,
    }, issue));
  });
  issue("フォーマット・カードセット・カード・アーキタイプ・デッキ・大会・選手の名前は、正本の値に実行の印を付けた");
  issue("カード詳細ID（591408001・591408002）は、CSVでは空欄にして取込の自動採番にした（行は候補X・候補Wの順。番号の大小は正本と同じ）。画像URL(英語)は既存のカードの画像URLのファイル名だけを f1408ql001-x・f1408ql001-w に替えた（画像のファイル自体は置かない）");
  issue("フォーマットのメタゲーム分析日数は部品の既定（30。正本は14）。デッキリスト詳細の画像の選択には関わらない");
});

// ---------------------------------------------------------------------------
// 042・058・059・060: 特殊セットフラグと、デッキ検索・採用枚数ランキングの画像（2026-11-28 追加）
// ---------------------------------------------------------------------------
//
// 読み替え（シードの注記に残す）:
//  - 画像の実ファイル（special-042.png・cb058-a.png など）は置かない。画像URL(英語)は、既存のカードの画像URLの最後のファイル名だけを
//    正本のファイル名（拡張子を除いた部分）に替えたもの。ケースは画面の画像の取得元のファイル名で確かめる。
//  - 「カード検索と採用枚数ランキングの表示キャッシュを消去する」は行わない（消す画面が無い）。フォーマット・カードはこの実行で新しく作るので、
//    そのフォーマット・カードの表示キャッシュは初めから無い。
//  - 商品の「公開中で表示可能・販売価格100円」は、グッズ商品CSV登録（公開・支店公開）→「カード指定 >」→商品規格を販売価格100で公開、で作る（DBへは書かない）。
//    042 の商品はシード表のとおり 042A・042B のどちらかに紐付ける（042B にした）。割引率は「カード指定」の部品の既定のまま。
//  - フォーマットのメタゲーム分析日数は、開催日 2026/09/29 が入る 365 日にした（シード表は「集計期間に入る日数」）。並び順は 5301〜。
//  - 名前（カードセット・カード・フォーマット・アーキタイプ・デッキ・商品コード）は正本の値に実行の印を付けた。

type セットの定め = { 名: string; 略称: string; 日: string; 特殊: boolean; 画像: string };
type 特殊の定め = {
  n: string; A: セットの定め; B: セットの定め;
  カード: string; フォーマット: string; 商品コード: string; 商品名: string;
  /** 商品を紐付けるカード詳細（A か B） */
  商品の詳細: "A" | "B";
  /** 商品IDを控えるか（シード表が〔商品ID-…〕を定めるときだけ） */
  商品IDを控える: boolean;
};

/** 正本の名前に実行の印を付けた値（ケースも同じ値で引く） */
export const 特殊の名 = (正本: string): string => rc(正本);

function 特殊のシード(seedId: string, d: 特殊の定め, 並び順: string): void {
  defineSeed(seedId, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const 末尾 = RUN_MARK.slice(-6).toUpperCase();
    await 管理画面(browser, async (page) => {
      const fmt = 特殊の名(d.フォーマット);
      notes.set(`〔フォーマットID-M1408-${d.n}〕`, await フォーマットを用意する(page, {
        名: fmt, 名英: 特殊の名(`Format M1408 ${d.n}`), 並び順, 統率を使う: false, ハイランダー: false, メタ日数: "365", ランキング表示: true,
      }, issue));
      const set = (s: セットの定め) => カードセットを登録する(page, { 名: 特殊の名(s.名), 略称: `${s.略称}${末尾}`, リリース日: s.日, 特殊: s.特殊 }, issue);
      notes.set(`〔カードセットID-M1408-${d.n}A〕`, await set(d.A));
      notes.set(`〔カードセットID-M1408-${d.n}B〕`, await set(d.B));
      const 既存 = await readExistingCardValues(page);
      const headers = await downloadCardCsvTemplate(page);
      const 名日 = 特殊の名(d.カード), 名英 = 特殊の名(`${d.カード}EN`);
      const 行 = (s: セットの定め) => ({
        name_jp: 名日, name_en: 名英, cmc: "0", cardtype: "", set: 特殊の名(s.名), rarity: 既存.rarity, layout: 既存.layout,
        promotion_type: "", foil: "0", image_en: 画像URL(既存.imageEn, s.画像), card_detail_id: "",
      });
      await uploadCardCsv(page, buildCardCsv(headers, [行(d.A), 行(d.B)]), `m1408_${d.n}_cards.csv`, `${seedId}: カードCSVアップロード`, (w) => issue(`カードCSVの警告「${w}」`));
      const カードID = await カード一覧のカードID(page, 名日);
      notes.set(`〔カードID-M1408-${d.n}〕`, カードID);
      await new CardEditPage(page).open(カードID);
      const ids = (await カード詳細IDs(page)).sort((a, b) => Number(a) - Number(b));
      if (ids.length !== 2) throw new Error(`${seedId}: カード（ID ${カードID}）のカード詳細IDが ${ids.length} 件（2件のはず）`);
      notes.set(`〔カード詳細ID-M1408-${d.n}A〕`, ids[0]);
      notes.set(`〔カード詳細ID-M1408-${d.n}B〕`, ids[1]);
      issue(`カード詳細IDはCSVでは空欄にして取込の自動採番にした。行はA・Bの順に並べたので、番号の小さい方をA（${ids[0]}）、大きい方をB（${ids[1]}）として控えた`);
      // 商品（公開・販売価格100円）をカード詳細に紐付ける
      const code = 特殊の名(d.商品コード);
      await registerGoodsCsv(page, {
        what: `${seedId} のグッズ商品CSV登録`, fileName: `m1408_${d.n}_goods.csv`, categoryId: await readExistingGoodsChildCategoryId(page),
        lines: [{ code, nameJp: 特殊の名(d.商品名), nameEn: 特殊の名(d.商品名), values: { "基準価格": "100", "販売価格": "100", "買取価格": "10", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0" } }],
        onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 120_000,
      });
      const 商品ID = await openProductEditByCode(page, code);
      await assignCardOnProductEdit(page, { productId: 商品ID, cardNameJp: 名日, cardDetailId: d.商品の詳細 === "A" ? ids[0] : ids[1], productNameJp: 特殊の名(d.商品名), productNameEn: 特殊の名(d.商品名) }, issue);
      await publishClass(page, 商品ID, { sale: "100" }, `${seedId}: 商品規格`, issue);
      if (d.商品IDを控える) notes.set(`〔商品ID-M1408-${d.n}〕`, 商品ID);
      const arch = 特殊の名(`アーキタイプM1408-${d.n}`);
      await アーキタイプを用意する(page, { 名日: arch, 名英: 特殊の名(`Archetype M1408 ${d.n}`), フォーマット: fmt }, issue);
      notes.set(`〔デッキID-M1408-${d.n}〕`, await デッキを登録する(page, {
        デッキ名: 特殊の名(`デッキM1408-${d.n}`), デッキリスト非公開: false, デッキ種別: "event", フォーマット: fmt, アーキタイプ: arch, 公開状態: "公開",
        プレイヤー名: 特殊の名(`選手M1408-${d.n}`), イベント名日: 特殊の名(`大会M1408-${d.n}`), イベント名英: 特殊の名(`Event M1408 ${d.n}`),
        開催日: "2026/09/29 00:00", 参加人数: "64", メイン: `4 ${名日}`,
      }, issue));
    });
    issue("画像の実ファイルは置かず、画像URLの最後のファイル名だけを正本のファイル名に替えた（ケースは画像の取得元のファイル名で確かめる）。カード検索・採用枚数ランキングの表示キャッシュは消していない（この実行で新しく作ったフォーマット・カードなので、初めから無い）");
    issue("フォーマットのメタゲーム分析日数は、開催日 2026/09/29 が入る 365 日にした。名前と商品コードは正本の値に実行の印を付けた。商品はグッズ商品CSV登録→カード指定→商品規格を販売価格100で公開して作った");
  });
}

特殊のシード("S-M14-08-SPECIAL-042", {
  n: "042", カード: "表示優先確認カード-042", フォーマット: "フォーマットM1408-042", 商品コード: "M1408-042-P", 商品名: "商品-M1408-042", 商品の詳細: "B", 商品IDを控える: false,
  A: { 名: "特殊版セット-042", 略称: "M8042A", 日: "2025-09-18", 特殊: false, 画像: "special-042" },
  B: { 名: "通常版セット-042", 略称: "M8042B", 日: "2025-09-18", 特殊: false, 画像: "normal-042" },
}, "5301");
特殊のシード("S-M14-08-CBSPECIAL-058", {
  n: "058", カード: "表示確認カード-M1408CB058", フォーマット: "フォーマットM1408CB058", 商品コード: "M1408CB058-P", 商品名: "商品-M1408CB058", 商品の詳細: "A", 商品IDを控える: true,
  A: { 名: "特殊確認A-M1408CB058", 略称: "M8C58A", 日: "2025-09-18", 特殊: false, 画像: "cb058-a" },
  B: { 名: "特殊確認B-M1408CB058", 略称: "M8C58B", 日: "2025-09-19", 特殊: true, 画像: "cb058-b" },
}, "5302");
特殊のシード("S-M14-08-CBSPECIAL-059", {
  n: "059", カード: "表示確認カード-M1408CB059", フォーマット: "フォーマットM1408CB059", 商品コード: "M1408CB059-P", 商品名: "商品-M1408CB059", 商品の詳細: "A", 商品IDを控える: true,
  A: { 名: "特殊確認A-M1408CB059", 略称: "M8C59A", 日: "2025-09-18", 特殊: true, 画像: "cb059-a" },
  B: { 名: "特殊確認B-M1408CB059", 略称: "M8C59B", 日: "2025-09-19", 特殊: true, 画像: "cb059-b" },
}, "5303");
特殊のシード("S-M14-08-CBSPECIAL-060", {
  n: "060", カード: "表示確認カード-M1408CB060", フォーマット: "フォーマットM1408CB060", 商品コード: "M1408CB060-P", 商品名: "商品-M1408CB060", 商品の詳細: "A", 商品IDを控える: true,
  A: { 名: "特殊確認A-M1408CB060", 略称: "M8C60A", 日: "2025-09-19", 特殊: true, 画像: "cb060-a" },
  B: { 名: "特殊確認B-M1408CB060", 略称: "M8C60B", 日: "2025-09-18", 特殊: false, 画像: "cb060-b" },
}, "5304");
