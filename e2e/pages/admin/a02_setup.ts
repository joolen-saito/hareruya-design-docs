/**
 * A02-01（ポップアップ用商品情報取得）・A02-03（同・旧商品ID）のシードが使う、管理画面の操作。セレクタはここ（と流用する部品）だけに書く。
 *
 * シード表は「カードセット・カード詳細を画面で登録し、カード商品CSV登録で取り込む」と定めるが、カードのマスタは全員が使うので新しく作らない。
 * 代わりに、グッズ商品CSV登録（スマレジ連携は0。外部のスマレジへ送らない）で商品を作り、商品登録編集の「カード指定」で
 * 開発環境に既にある、商品の付いていないカード詳細を紐付ける（M04-03 と同じ）。商品規格の追加・削除・入庫は A17-05 の部品を使う。
 */
import { expect, Page } from "@playwright/test";
import { 商品があるか } from "../../db/a02_popup";
import { adminUrl } from "../../lib/session";
import { registerGoodsCsv } from "./m03_01_goods_register";
import { downloadGoodsCsvTemplate } from "./m03_01_goods_csv";
import { readGoodsRootCategoryId, readLanguageIds } from "./m03_23_seed_products";
import { assignCardOnProductEdit } from "./product_card_assign";
import { Issue, 取込の商品と規格を読む } from "./a17_05_setup";
import { カードを登録する, カード詳細IDs } from "./m14_card";
import { カードセットを用意する } from "./m14_05_card_csv_upload";
import { rcFixed } from "../../lib/run_marker";

export type 取込の商品 = {
  商品コード: string; 商品名日: string; 商品名英: string; 価格: string;
  /** 取込で作る1件目の商品規格の言語（状態は NM になる） */
  言語: "日本語" | "英語";
  非公開?: boolean;
  /** 取込の行に足す列の値（雛形の見出しの名前。例「商品説明(日)」「略称タグ(ID)」。A02-05 が使う。2026-12-04） */
  値?: Record<string, string>;
};

/**
 * グッズ商品CSV登録で1商品・1商品規格を取り込み、商品IDと取込の商品規格IDを返す。
 * 各行共通の値は A17-05 と同じ（グッズのカテゴリ・購入グループ「通常商品」・買取価格0・原価単価0・地域別販売制限0・スマレジ連携0）。
 */
export async function 商品を取り込む(page: Page, seedId: string, v: 取込の商品, issue: Issue): Promise<{ 商品ID: string; 規格ID: string }> {
  const categoryId = await readGoodsRootCategoryId(page);
  const template = await downloadGoodsCsvTemplate(page);
  const zeros = Object.fromEntries(template.headers.filter((h) => h.includes("地域") || h.includes("スマレジ連携")).map((h) => [h, "0"]));
  const lang: Record<string, string> = v.言語 === "英語" ? { "言語(ID)": (await readLanguageIds(page)).英語 } : {};
  await registerGoodsCsv(page, {
    what: `${seedId} のグッズ商品CSV登録`, fileName: `${seedId.toLowerCase()}-${Date.now()}.csv`, categoryId,
    common: { "購入グループ名称": "通常商品", "買取価格": "0", "原価単価": "0", ...zeros },
    lines: [{
      code: v.商品コード, nameJp: v.商品名日, nameEn: v.商品名英, productStatus: v.非公開 ? "非公開" : undefined,
      values: { "基準価格": v.価格, "販売価格": v.価格, ...lang, ...(v.値 ?? {}) },
    }],
    onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 300_000,
  });
  return 取込の商品と規格を読む(page, v.商品コード, issue);
}

/**
 * 試験用のカードを、カード詳細(登録)画面で1枚登録する（依頼者決定 2026-11-14「マスタは作ってよい」）。
 * カード名には呼ぶ側が実行の印を付ける。詳細情報を 詳細数 件足し、登録後の編集画面に出るカード詳細IDを読む。
 * レアリティ・レイアウト・プロモ種別は選択肢の先頭（m14_card の決まり）。点数で見たマナ・コストは 0。
 */
export async function 試験用のカードを作る(page: Page, v: { カード名日: string; カード名英: string; 詳細数: number }, what: string, issue: Issue):
  Promise<{ カードID: string; カード詳細IDs: string[]; カード名: string }> {
  // カード詳細にはカードセットを付ける。旧商品IDのポップアップ（A02-03）はカードセットの無いカード詳細を対象にしない
  // （アプリの問い合わせがカードセットを内部結合する）。シード表の大半は「通常カードセット・リリース日2026-01-01」なので、
  // その条件の試験用カードセットを決まった印で1つだけ用意して使い回す（依頼者決定 2026-11-14「マスタは作ってよい」）
  const セット名 = await 試験用のカードセットを用意する(page, what, issue);
  const カードID = await カードを登録する(page, {
    カード名日: v.カード名日, カード名英: v.カード名英, 点数で見たマナ: "0",
    詳細: Array.from({ length: v.詳細数 }, () => ({ カードセット: セット名 })),
  }, what, issue);
  const ids = await カード詳細IDs(page);
  if (ids.length !== v.詳細数) throw new Error(`${what}: 登録したカード（カードID ${カードID}）のカード詳細が ${ids.length} 件（${v.詳細数} 件のはず）`);
  return { カードID, カード詳細IDs: ids, カード名: v.カード名日 };
}

/** A02 の試験用カードセット（通常カードセット・リリース日2026-01-01・特殊セットフラグなし）を、決まった印で1度だけ用意する。カードセット名（日本語）を返す */
let 用意したセット: string | null = null;
export async function 試験用のカードセットを用意する(page: Page, what: string, issue: Issue): Promise<string> {
  const 名 = rcFixed("A02 Test Cardset");
  if (用意したセット === 名) return 名;
  const 作った = await カードセットを用意する(page, 名, rcFixed("A02S"), `${what}: 試験用のカードセット`);
  if (作った.length) issue(`試験用のカードセット「${名}」（通常カードセット・リリース日2026-01-01）を、カードセット詳細(登録)画面で1度だけ登録した`);
  else issue(`試験用のカードセット「${名}」（通常カードセット・リリース日2026-01-01）を使い回した（シード表はシードごとにカードセットを登録すると定めるが、ケースが使う条件は同じ）`);
  用意したセット = 名;
  return 名;
}

/** 商品登録編集の「カード指定」で、既にあるカード詳細を商品に紐付けて「商品を登録」する（商品名は取込の値に入れ直す） */
export async function カードを紐付ける(page: Page, 商品ID: string, v: { 商品名日: string; 商品名英: string }, カード: { カード詳細ID: string; カード名: string }, issue: Issue): Promise<void> {
  await assignCardOnProductEdit(page, {
    productId: 商品ID, cardNameJp: カード.カード名, cardDetailId: カード.カード詳細ID, productNameJp: v.商品名日, productNameEn: v.商品名英,
  }, issue);
}

/** 商品登録編集の「削除」→ 確認の「削除」で商品を消し（E2E がこの実行で作った商品だけ）、DB から無くなったことを確かめる */
export async function 商品を削除する(page: Page, 商品ID: string, what: string): Promise<void> {
  await page.goto(adminUrl(`/product/product/${商品ID}/edit`));
  await page.waitForLoadState("load");
  await page.locator('button[data-bs-target="#deleteModal"]').first().click();
  const modal = page.locator("#deleteModal");
  await expect(modal, `${what}: 削除の確認`).toBeVisible();
  const res = page.waitForResponse((r) => r.request().method() === "DELETE" && new URL(r.url()).pathname.endsWith(`/product/product/${商品ID}/delete`), { timeout: 120_000 });
  await modal.locator("#delete").click();
  const r = await res;
  const body = await r.json().catch(() => null) as { success?: boolean; message?: string } | null;
  if (r.status() !== 200 || body?.success === false) throw new Error(`${what}: 商品の削除の応答 ${r.status()}・${JSON.stringify(body)}`);
  await expect.poll(() => 商品があるか(商品ID), `${what}: 商品ID ${商品ID} が DB から無くなった`).toBe(false);
}
