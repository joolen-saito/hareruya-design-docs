/**
 * M14-04 カード詳細(登録・編集・削除) の S-M14-04-RELATIONS-028（画面に無い7種類の関連を持つカード）の作り方（2026-11-28 追加）。正本: cases/M14-04_seed_data.tsv
 *
 * シード表は固定のID（カードID 140405028・商品規格ID 61404028 など）で DB へ置き換えると定めるが、固定のIDは振れないので、
 * 画面で作ったものの番号を、このファイルの表（関連028）に持つ（シード表は〔…〕の呼び名を定めていないので notes には控えない）。
 * 作り方:
 *  - カード・カード詳細・画像: カードCSV登録で1行（カード名(日)(英)は実行の印つき、レアリティ・レイアウト・カードセット・画像URLは既存のカードの値）。
 *  - 商品・商品規格・商品サブ: グッズ商品CSV登録→商品登録編集の「カード指定 >」でカード詳細を指定（アプリに商品サブの行は無く、商品のカード詳細の指定で紐づく。seeds/m14-04-link.ts と同じ読み替え）。
 *  - アーキタイプ: アーキタイプ登録で、代表カードにこのカードを選ぶ（アーキタイプのカード画像がこのカードの画像になる）。
 *  - デッキ・デッキ明細: デッキ登録でメインボードにこのカードを1枚。
 *  - メイビーカード: 画面に登録の手段が無いので、DBで、この実行の印つきのデッキに足す。
 *  - 買取メインカード: 画面に登録の手段が無いので、フロントで印つきの会員がネット買取を申し込んだ買取に、DBでこの商品の買取メインカードを足す。
 */
import { Browser, Page } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { rc } from "../lib/run_marker";
import { withAdminSession } from "../lib/session";
import { buildCardCsv, downloadCardCsvTemplate, readExistingCardValues, uploadCardCsv } from "../pages/admin/card_csv";
import { カード一覧のカードID, 共通フォーマットを用意する } from "../pages/admin/f09_06_setup";
import { アーキタイプを登録する } from "../pages/admin/f09_01_setup";
import { デッキを登録する } from "../pages/admin/m15_05_deck_edit";
import { CardEditPage } from "../pages/admin/m14_04_card_edit";
import { カード詳細IDs } from "../pages/admin/m14_card";
import { readExistingGoodsChildCategoryId } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { assignCardOnProductEdit } from "../pages/admin/product_card_assign";
import { メイビーカードを足す, 買取メインカードを足す, カードの関連 } from "../db/m14_04_relations";
import { 会員を作る, 申込みを行う } from "./m07-common";

/** 028 で作ったものの番号（同じ実行の中だけ） */
export const 関連028 = { カードID: "", カード詳細ID: "", 商品ID: "", デッキID: "", アーキタイプID: "", 買取ID: "" };
export const 名028 = { 日: () => rc("関連維持カード-028"), 英: () => rc("RelationCard-028"), 更新後: () => rc("関連維持更新カード") };

const 管理画面 = <T>(browser: Browser, fn: (page: Page) => Promise<T>) =>
  withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000); return fn(page); });

defineSeed("S-M14-04-RELATIONS-028", { needs: ["S-M14-04-MASTER"] }, async ({ browser, seed }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  await 管理画面(browser, async (page) => {
    // カード・カード詳細・画像
    const 既存 = await readExistingCardValues(page);
    const headers = await downloadCardCsvTemplate(page);
    await uploadCardCsv(page, buildCardCsv(headers, [{
      name_jp: 名028.日(), name_en: 名028.英(), cmc: "0", cardtype: "", set: 既存.set, rarity: 既存.rarity, layout: 既存.layout,
      promotion_type: "", foil: "0", image_en: 既存.imageEn, card_detail_id: String(既存.nextUnusedDetailId),
    }]), "m1404_028_card.csv", `${seedId}: カードCSVアップロード`, (w) => issue(`カードCSVの警告「${w}」`),
    // 開発環境では1行の取込でも応答に60秒を超えることがある（2026-11-29 028: 「CSVファイルをアップロード」を押す操作が60秒で切れた）。応答を5分まで待つ
    300_000);
    // カード詳細IDを空で取り込むと、開発環境では3回続けて「CSVファイルのアップロードに失敗しました」で止まった（2026-11-28〜29。
    // ほかの試験がカード詳細IDを指定して取り込むので、自動の採番がすでに使われた番号に当たるとみられる）。F09-01 などと同じく未使用の番号を指定する
    issue(`カード詳細IDは、カード一覧のCSV出力で読んだいちばん大きい番号の次（${既存.nextUnusedDetailId}）を指定して取り込んだ（空で取り込むと開発環境で取込が失敗した）`);
    関連028.カードID = await カード一覧のカードID(page, 名028.日());
    await new CardEditPage(page).open(関連028.カードID);
    const ids = await カード詳細IDs(page);
    if (ids.length !== 1) throw new Error(`${seedId}: カード（ID ${関連028.カードID}）のカード詳細が ${ids.length} 件（1件のはず）`);
    関連028.カード詳細ID = ids[0];
    // 商品・商品規格・商品サブ
    const code = rc("M1404-REL-028");
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: "m1404_028_goods.csv", categoryId: await readExistingGoodsChildCategoryId(page),
      lines: [{ code, nameJp: rc("関連維持商品-028"), nameEn: rc("RelationProduct-028"), values: { "基準価格": "100", "販売価格": "100", "買取価格": "10", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0" } }],
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 120_000,
    });
    関連028.商品ID = await openProductEditByCode(page, code);
    await assignCardOnProductEdit(page, { productId: 関連028.商品ID, cardNameJp: 名028.日(), cardDetailId: 関連028.カード詳細ID, productNameJp: rc("関連維持商品-028"), productNameEn: rc("RelationProduct-028") }, issue);
    // アーキタイプ（代表カード）・デッキ・デッキ明細
    const fmt = rc("M1404-028-フォーマット");
    await 共通フォーマットを用意する(page, { 名: fmt, 名英: rc("M1404-028-Format"), 並び順: "5401", アリーナ対応: false }, issue);
    const arch = rc("M1404-028-アーキタイプ");
    関連028.アーキタイプID = await アーキタイプを登録する(page, { 名: arch, フォーマット: fmt, 代表カード名英: 名028.英() }, issue);
    関連028.デッキID = await デッキを登録する(page, {
      デッキ名: rc("M1404-028-デッキ"), デッキリスト非公開: false, デッキ種別: "event", フォーマット: fmt, アーキタイプ: arch, 公開状態: "非公開",
      イベント名日: rc("M1404-028-大会"), イベント名英: rc("M1404-028-EVENT"), 開催日: "2026/01/01 00:00", メイン: `1 ${名028.日()}`,
    }, issue);
  });
  // メイビーカード（DB）
  メイビーカードを足す(`${seedId}: メイビーカード`, 関連028.デッキID, 関連028.カードID);
  // 買取メインカード（フロントでネット買取を申し込んだ買取に DB で足す）
  const m = await 会員を作る(browser, rc("M1404関連028"), "1404rel028");
  const [買取ID] = await 申込みを行う(browser, m, 1);
  関連028.買取ID = 買取ID;
  買取メインカードを足す(`${seedId}: 買取メインカード`, 買取ID, m.メール, 関連028.商品ID);
  const r = カードの関連(関連028.カードID);
  const 空 = Object.entries(r).filter(([, v]) => v.length !== 1).map(([k, v]) => `${k}=${v.length}件`);
  if (空.length) throw new Error(`${seedId}: 7種類の関連が各1件にならない（${空.join("・")}）`);
  issue(`固定のID（140405028 など）は振れないので、画面が振った番号を使った（カードID ${関連028.カードID}・カード詳細ID ${関連028.カード詳細ID}・商品ID ${関連028.商品ID}・デッキID ${関連028.デッキID}・アーキタイプID ${関連028.アーキタイプID}・買取ID ${関連028.買取ID}）。名前・商品コードは実行の印つき`);
  issue("カード・カード詳細・画像はカードCSV登録、商品はグッズ商品CSV登録と「カード指定 >」、アーキタイプは代表カードにこのカードを選んで登録、デッキはデッキ登録（メインボード1枚）で作った。メイビーカードと買取メインカードは画面に登録の手段が無いので、DBで、印つきのデッキと、印つきの会員がフロントで申し込んだ買取に足した");
  issue("商品サブは、アプリに商品サブの行が無く、商品のカード詳細の指定で紐づく（seeds/m14-04-link.ts と同じ読み替え）。ケースは商品とカード詳細の紐づきとして確かめる");
});
