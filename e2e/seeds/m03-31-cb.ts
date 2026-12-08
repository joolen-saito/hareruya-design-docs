/**
 * M03-31 セール用価格変更CSV登録の 089〜094（カードの状態ごとの買取価格）の画面シード（2026-12-04 足した。089 は 12-08）。正本: cases/M03-31_seed_data.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。カードのマスタは作ってよい（依頼者決定 2026-11-14）。
 * 記録: review/M03-31_progress_2026-11-11_dev.md
 *
 * 作り方（シード表の投入方法の順）:
 * 1. カード詳細(登録)画面でカードを1枚登録する（詳細情報1件。カードセット・プロモ種別「ノンプロモ」・Foil はシード表の値。レアリティ・レイアウトは選択肢の先頭）。
 * 2. グッズ商品CSV登録で商品を1件登録する（RB-・CB- と同じ。seeds/m03-31-x.ts の RBを定める と同じ値）。
 * 3. 商品登録編集画面で「カード指定 >」でカードを選び、商品名を入れ直し、商品カテゴリを単体カードにし、買取減額率（092 だけ）を選んで登録する（pages/admin/m03_31_cb.ts）。
 * 4. 商品規格一覧の「新規作成」で、言語日本語・状態 MP/SP/HP の規格を足す（基準価格20000・販売価格20000・買取価格500・部門は先頭・公開）。
 * 5. 買取価格表の行（090・093）を DB で確かめる（読むだけ）。
 * 6. セール用価格変更CSVアップロード画面の雛形の見出し行の下に、シード表の1行を書いた取込ファイルを e2e/.state/m03-31-cb/<番号>/ に作る。
 *
 * シードでの解釈（記録にも書く）:
 * - カード名・商品コード・商品名・取込ファイル名には実行の印を付ける（依頼者決定 2026-10-28「案A」）。
 * - 「カードセットに登録済みのカードセットを1つ」は、E2E の試験用カードセット（A02 で登録済み。通常カードセット）を選ぶ。
 * - 「割引率は設定なし」: 商品登録編集画面の割引率は必須の欄で、未選択では登録できない。選択肢の先頭を選ぶ（取込の買取価格の計算は割引率を使わない。
 *   ec-cube-enterprise の ProductPriceImportHandler が割引率を使うのは、セールフラグ1の販売価格の計算だけ）。
 * - 買取価格表（全員が使う既存のマスタ）は書き換えない。シード表の「価格が○○でなければ更新する」は、値を DB で確かめ、違えば止める（2026-12-04 は どちらもシード表の値だった）。
 * - S-M03-31-CBADM の「商品管理とカード管理の権限」は、RB-ADM と同じくシステム管理者で読む。東京本店は開発環境の本店（店舗ID 1）。
 */
import fs from "node:fs";
import path from "node:path";
import { SETUP_ADMIN, STATE_DIR } from "../config/env";
import { getSeed } from "../lib/catalog";
import { csvLine } from "../lib/csv";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { adminUrl, withAdminSession } from "../lib/session";
import * as price from "../db/m03_30_price";
import * as cb from "../db/m03_31_cb";
import { ensureMember } from "../pages/admin/member";
import { GOODS_ROOT_CATEGORY_ID } from "../pages/admin/product_masters";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { PriceCsvUploadPage } from "../pages/admin/m03_30_price_csv";
import { addClass, openClassList } from "../pages/admin/m03_30_products";
import { classRowsFromProductEdit, openProductEditByCode, productIdsByCode } from "../pages/admin/m03_23_seed_products";
import { セール用の雛形の見出し } from "../pages/admin/m03_31_x";
import { 商品をカード商品にする } from "../pages/admin/m03_31_cb";
import { カードを登録する, カード詳細IDs } from "../pages/admin/m14_card";
import { 試験用のカードセットを用意する } from "../pages/admin/a02_setup";
import { 印つきのファイル名, 本店の店名 } from "./m03-31-x";

const DIR = path.join(STATE_DIR, "m03-31-cb");

export const CB_ADMIN = { loginId: "m0331cb", password: "Passw0rd-M0331CB" };
export const CB_ADMIN_NAME = "M03-31組合せ試験管理者";

defineSeed("S-M03-31-CBADM", { needs: ["S-M03-31-RB-MASTER"] }, async ({ browser }) => {
  const s = getSeed("S-M03-31-CBADM");
  for (const w of [CB_ADMIN.loginId, CB_ADMIN.password, CB_ADMIN_NAME]) if (!s["状態・属性"].includes(w)) throw new Error(`S-M03-31-CBADM: シード表に「${w}」が無い`);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const 店 = await 本店の店名(page);
    await ensureMember(page, {
      名前: CB_ADMIN_NAME, 所属店舗: 店, ログインID: CB_ADMIN.loginId, メールアドレス: "m0331cb@example.test",
      パスワード: CB_ADMIN.password, 権限: "システム管理者", デフォルト検索表示店舗: 店, 編集可能店舗: [店],
    });
  });
  reportSeedIssue("S-M03-31-CBADM", "「商品管理とカード管理の権限」は、システム管理者で読んだ（RB-ADM と同じ）。デフォルト検索表示店舗は開発環境の本店（店舗ID 1）");
});

type 状態コード = "SP" | "MP" | "HP";
const 状態の名前: Record<状態コード, string> = { SP: "スライトリープレイド", MP: "モデレトリープレイド", HP: "ヘビープレイド" };

type CBの定め = {
  状態: 状態コード;
  Foil: "なし" | "通常";
  /** 買取減額率の選択肢（表示に含まれる文）。無ければ未設定 */
  買取減額率?: string;
  /** CSV の買取価格 */
  買取価格: string;
  /** 確かめる買取価格表の行（NM価格3000・この状態・箔押しの有無の価格） */
  買取価格表?: { NM価格: number; 価格: string };
};
export type CBで作ったもの = { 商品ID: string; 商品コード: string; 規格の商品コード: string; 商品規格ID: string; 状態: 状態コード; ファイル: string; ファイル名: string };
const 作ったもの = new Map<string, CBで作ったもの>();
export function CBの(seedId: string): CBで作ったもの {
  const v = 作ったもの.get(seedId);
  if (!v) throw new Error(`${seedId} はまだ作っていない`);
  return v;
}

/** 雛形の見出し（アプリの名前）を、シード表の列の名前に合わせて読む（「言語(ID)」→「言語ID」） */
const 列の名前 = (h: string) => h.replace(/[()（）]/g, "").replace(/^タグID$/, "タグ(ID)");

function CBを定める(no: string, d: CBの定め): void {
  const seedId = `S-M03-31-CBPRC-${no}`;
  defineSeed(seedId, { needs: ["S-M03-31-RB-MASTER"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const s = getSeed(seedId);
    const 文 = s["状態・属性"] + s.投入方法;
    const 正本 = {
      商品コード: `M0331-CB${no}-A`, 商品名: `M0331-CB${no}-A商品`, 商品名英: `M0331-CB${no}-AItem`,
      カード名: `M0331-CB${no}-カード`, カード名英: `M0331-CB${no}-Card`, 規格の商品コード: `M0331-CB${no}-A-${d.状態}`, ファイル名: `cb-m0331-${no}.csv`,
    };
    for (const w of [...Object.values(正本), `状態に${d.状態}`, `Foilに「${d.Foil}」`, "プロモ種別に「ノンプロモ」", `買取価格=${d.買取価格}`, "基準価格=20000", "買取価格=500", "セールフラグ=1",
      ...(d.買取減額率 ? [d.買取減額率] : ["買取減額率は設定なし"]), ...(d.買取価格表 ? [`価格が${d.買取価格表.価格}でなければ`] : [])]) {
      if (!文.includes(w)) throw new Error(`${seedId}: シード表に「${w}」が無い`);
    }
    // 買取価格表（全員が使う既存のマスタ。読むだけ）
    if (d.買取価格表) {
      const 箔押し = d.Foil === "通常";
      const got = cb.買取価格表の価格(d.買取価格表.NM価格, d.状態, 箔押し);
      if (got.length !== 1 || got[0] !== d.買取価格表.価格) {
        throw new Error(`${seedId}: 買取価格表の NM価格${d.買取価格表.NM価格}・状態${d.状態}・箔押し${箔押し ? "あり" : "なし"} の行の価格が ${JSON.stringify(got)}（${d.買取価格表.価格} の1行のはず）。全員が使うマスタなので書き換えずに止める`);
      }
      issue(`買取価格表の NM価格${d.買取価格表.NM価格}・状態${d.状態}・箔押し${箔押し ? "あり" : "なし"} の行が価格 ${d.買取価格表.価格} であることを DB で確かめた（シード表の値どおりなので更新しない。全員が使うマスタは書き換えない）`);
    }
    const code = rc(正本.商品コード);
    const name = rc(正本.商品名);
    const nameEn = rc(正本.商品名英);
    const cardName = rc(正本.カード名);
    const classCode = rc(正本.規格の商品コード);
    const got = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      // 1. カード
      const セット名 = await 試験用のカードセットを用意する(page, seedId, () => {});
      issue(`カードセットは、E2E の試験用カードセット「${セット名}」（通常カードセット・登録済み）を選んだ（シード表: 登録済みのカードセットを1つ）`);
      if (rcFixed("A02 Test Cardset") !== セット名) throw new Error(`${seedId}: 試験用カードセットの名前が想定と違う（${セット名}）`);
      const カードID = await カードを登録する(page, {
        カード名日: cardName, カード名英: rc(正本.カード名英), 点数で見たマナ: "1",
        詳細: { カードセット: セット名, プロモ種別: "ノンプロモ", Foil: d.Foil },
      }, `${seedId}: カードの登録`, issue);
      const 詳細IDs = await カード詳細IDs(page);
      if (詳細IDs.length !== 1) throw new Error(`${seedId}: 登録したカード（カードID ${カードID}）のカード詳細が ${詳細IDs.length} 件（1件のはず）`);
      // 2. 商品（グッズ商品CSV登録）
      const before = await productIdsByCode(page, code);
      if (before.length) throw new Error(`${seedId}: 商品コード ${code} の商品が既にある（${before.join("、")}）`);
      await registerGoodsCsv(page, {
        what: `${seedId}: グッズ商品CSV登録`, fileName: `${code}-base.csv`, categoryId: GOODS_ROOT_CATEGORY_ID,
        common: { "購入グループ名称": "通常商品" },
        lines: [{ code, nameJp: name, nameEn, values: {
          "言語(ID)": "1", "サイズ": "200", "重量": "148", "基準価格": "20000", "販売価格": "20000", "買取価格": "500", "原価単価": "300", "スマレジ連携フラグ": "0",
        } }],
        onWarning: (m) => issue(`グッズ商品CSV登録の警告「${m}」`),
      });
      const 商品ID = await openProductEditByCode(page, code);
      const rows0 = await classRowsFromProductEdit(page, 商品ID);
      if (rows0.length !== 1 || rows0[0].状態 !== "NM") throw new Error(`${seedId}: 取込直後の商品規格が NM の1件でない: ${JSON.stringify(rows0)}`);
      // 3. カード指定・商品名・単体カード・買取減額率
      await 商品をカード商品にする(page, 商品ID, { カード名: cardName, カード詳細ID: 詳細IDs[0], 商品名日: name, 商品名英: nameEn, 買取減額率: d.買取減額率 }, seedId, issue);
      const 設定 = cb.商品のカードと割引(商品ID);
      if (設定.カード詳細ID !== 詳細IDs[0]) throw new Error(`${seedId}: 商品 ${商品ID} のカード詳細が ${設定.カード詳細ID}（${詳細IDs[0]} のはず）`);
      if (設定.Foil !== (d.Foil === "通常" ? "1" : "0") || 設定.プロモ) throw new Error(`${seedId}: カード詳細 ${設定.カード詳細ID} の Foil・プロモが ${設定.Foil}・${設定.プロモ}（Foil ${d.Foil}・プロモでない のはず）`);
      if (Boolean(d.買取減額率) !== Boolean(設定.買取減額率)) throw new Error(`${seedId}: 商品 ${商品ID} の買取減額率が「${設定.買取減額率}」（${d.買取減額率 ?? "設定なし"} のはず）`);
      // 4. 状態 MP/SP/HP の規格
      await openClassList(page, 商品ID);
      const 商品規格ID = await addClass(page, 商品ID, {
        言語: "日本語", 状態: 状態の名前[d.状態], 商品コード: classCode, 基準価格: "20000", 販売価格: "20000", 買取価格: "500",
      }, `${seedId}: ${classCode}`, issue);
      // 規格を足したあとは商品規格登録編集画面にいるので、商品登録編集画面を開き直してから規格一覧を読む（12/04 11:46 の回で止まった）
      await page.goto(adminUrl(`/product/product/${商品ID}/edit`));
      await page.waitForLoadState("load");
      const rows = await classRowsFromProductEdit(page, 商品ID);
      const hit = rows.filter((r) => r.言語 === "日本語" && r.状態 === d.状態);
      if (hit.length !== 1 || hit[0].商品規格ID !== 商品規格ID) throw new Error(`${seedId}: 商品規格一覧の言語日本語・状態${d.状態}の行が、足した規格 ${商品規格ID} の1件でない: ${JSON.stringify(rows)}`);
      // 6. 雛形の見出し
      const upload = new PriceCsvUploadPage(page, "セール用価格変更");
      await upload.open();
      const 見出し = await セール用の雛形の見出し(page, path.join(DIR, no));
      return { 商品ID, 商品規格ID, 見出し };
    });
    const 値: Record<string, string> = {
      "商品ID": got.商品ID, "言語ID": "1", "販売価格": "20000", "買取価格": d.買取価格, "セールフラグ": "1", "帯URL": "", "タグ(ID)": "",
    };
    const 列 = got.見出し.map(列の名前);
    const 書けない = Object.keys(値).filter((k) => !列.includes(k));
    if (書けない.length) issue(`画面の雛形の見出しに無い列（${書けない.join("・")}）の値は書けないので書かない（見出し: ${got.見出し.join("・")}）`);
    const 余り = 列.filter((k) => !(k in 値));
    if (余り.length) issue(`画面の雛形の見出しにある、シード表が書かない列（${余り.join("・")}）は空にした`);
    const ファイル名 = 印つきのファイル名(正本.ファイル名);
    if (price.取込履歴の件数("セール用価格変更", ファイル名) !== 0) throw new Error(`${seedId}: ファイル名 ${ファイル名} の取込履歴が既にある`);
    const dir = path.join(DIR, no);
    fs.mkdirSync(dir, { recursive: true });
    const ファイル = path.join(dir, ファイル名);
    fs.writeFileSync(ファイル, [csvLine(got.見出し), csvLine(列.map((h) => 値[h] ?? ""))].join("\n") + "\n", "utf-8");
    for (const [l, v] of [[`〔商品ID-M0331-${no}〕`, got.商品ID], [`〔商品規格ID-M0331-${no}〕`, got.商品規格ID]] as const) if (文.includes(l)) notes.set(l, v);
    作ったもの.set(seedId, { 商品ID: got.商品ID, 商品コード: code, 規格の商品コード: classCode, 商品規格ID: got.商品規格ID, 状態: d.状態, ファイル, ファイル名 });
  });
}

// 089 は 2026-12-08 に足した（SP の規格は基準価格20000でスマレジ連携が自動で有効になり、保存のときにスマレジの試験環境へ送られる。依頼者決定 2026-11-24）
CBを定める("089", { 状態: "SP", Foil: "通常", 買取価格: "1234", 買取減額率: "【NM】1.00【SP】0.90【MP】0.85【HP】0.80" });
CBを定める("090", { 状態: "MP", Foil: "なし", 買取価格: "3000", 買取価格表: { NM価格: 3000, 価格: "2000" } });
CBを定める("091", { 状態: "SP", Foil: "通常", 買取価格: "12345" });
CBを定める("092", { 状態: "HP", Foil: "なし", 買取価格: "2345", 買取減額率: "【NM】1.00【SP】0.90【MP】0.85【HP】0.80" });
CBを定める("093", { 状態: "HP", Foil: "通常", 買取価格: "3000", 買取価格表: { NM価格: 3000, 価格: "900" } });
CBを定める("094", { 状態: "HP", Foil: "なし", 買取価格: "12345" });
