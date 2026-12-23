/** M14-06 カードセット管理(一覧) の 027（課題 ECCUBE_HARERUYA-4929 の確かめ）。正本: cases/M14-06_test_cases.tsv */
import { test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { カード名英の詳細IDs } from "../../db/m14_07";
import { CardsetListPage } from "../../pages/admin/m14_06_cardset_list";
import { ZIPを展開する, 展開結果 } from "../../pages/admin/m14_07_zip";
import { M1406_ADMIN } from "../../seeds/m14-06";
import { カード名 } from "../../seeds/m14-07";
import { 収録027, 略称027 } from "../../seeds/m14-06-r";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 内容 = (z: 展開結果, f: string): string => createHash("sha256").update(readFileSync(join(z.dir, f))).digest("hex");

caseTest("IT-M14-06-027", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const a = 略称027();
  const 詳細 = (番号: string): string => {
    const d = カード名英の詳細IDs(カード名(番号));
    if (d.length !== 1) throw new Error(`カード「${番号}」の詳細が ${d.length} 件（1件のはず）`);
    return d[0];
  };
  const 日英 = 詳細(収録027.日英), ホイル英 = 詳細(収録027.ホイル英);
  const 画像なし = notes.get("〔カード詳細ID-M1406-027〕");
  const 選ぶ = async () => {
    if ((await L.行を探す(() => L.略称の行(a), "最後から")) === null) throw new Error(`略称 ${a} の行が一覧に見つからない`);
    await L.略称の行(a).locator('input[name="cardsetIds[]"]').check();
  };
  const 受け取る = async (種類: "セット別" | "言語別"): Promise<展開結果> => {
    const d = await L.画像ダウンロードを押す(種類);
    if (!d.ダウンロードした || !d.ダウンロード) throw new Error(`card_image.zip がダウンロードされなかった（エラー: ${d.エラー.join(" ")}）`);
    return ZIPを展開する(d.ダウンロード);
  };
  let z: 展開結果 = { ファイル: [], dir: "" };
  await step(1, async () => { await L.open(); });
  await step(2, async () => {
    note(`カードセットは古いリリース日にしてあるので、一覧の最後のページからさかのぼって選んだ。カード詳細IDは画面が振った番号（6101027→${日英}・6102027→${ホイル英}・画像0件→${画像なし}）。取得できる画像は既存のカードの画像URLへの読み替え`);
    await 選ぶ();
  });
  await step(3, async () => { z = await 受け取る("セット別"); });
  await step(4, async () => { expect(z.dir, "ZIPファイルを展開した場所").not.toBe(""); });
  // 日本語・英語の画像の見分けは、同じカードセットの言語別のZIPの内容と比べる（IT-M14-07-011 と同じ方法）
  await L.open(); await 選ぶ();
  const 言語別 = await 受け取る("言語別");
  await expected(async () => {
    const フォルダ = `download/${a}`;
    expect.soft(z.ファイル, "展開したファイル（6101027.jpg と F6102027.jpg に当たる2つだけ）").toEqual([`${フォルダ}/${日英}.jpg`, `${フォルダ}/F${ホイル英}.jpg`].sort());
    const 日 = 内容(言語別, `download/JP/${日英}.jpg`), 英 = 内容(言語別, `download/EN/${日英}.jpg`);
    expect.soft(日 !== 英, "日本語画像と英語画像の内容が違う（照らし合わせの前提）").toBe(true);
    if (z.ファイル.includes(`${フォルダ}/${日英}.jpg`)) expect.soft(内容(z, `${フォルダ}/${日英}.jpg`) === 日, "6101027.jpg に当たるファイルが日本語画像の内容").toBe(true);
    if (z.ファイル.includes(`${フォルダ}/F${ホイル英}.jpg`)) expect.soft(内容(z, `${フォルダ}/F${ホイル英}.jpg`) === 内容(言語別, `download/EN/F${ホイル英}.jpg`), "F6102027.jpg に当たるファイルが英語画像の内容").toBe(true);
    note(`展開したファイル: ${z.ファイル.join("、") || "なし"}／言語別のZIP: ${言語別.ファイル.join("、")}`);
  });
});
