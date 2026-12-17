/**
 * M14-04 カード詳細(登録・編集・削除) の IT-M14-04-028（画面に無い7種類の関連の維持。2026-11-28 追加）。正本: cases/M14-04_test_cases.tsv
 * シードは seeds/m14-04-rel.ts。正本の固定のID（140405028 など）は、シードが画面で作ったものの番号に読み替える（シードの注記）。
 * カード名(日)の変更後の値「関連維持更新カード」は、同じ名前のカードと取り違えないよう実行の印を付けた。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CardEditPage } from "../../pages/admin/m14_04_card_edit";
import { expectSaved } from "../../pages/admin/common";
import { カードの関連, カード名日, 関連 } from "../../db/m14_04_relations";
import { M1404_ADMIN } from "../../seeds/m14-04";
import { 名028, 関連028 } from "../../seeds/m14-04-rel";
import "../../seeds/m14-04-rel";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M14-04-028", async ({ page, step, expected }) => {
  await loginAdmin(page, M1404_ADMIN);
  const e = new CardEditPage(page);
  const id = 関連028.カードID;
  if (!id) throw new Error("シード S-M14-04-RELATIONS-028 のカードIDが無い（同じ実行の中でシードが作ったもの）");
  const 前: 関連 = カードの関連(id);
  let 後: 関連 = 前; let 名 = "";
  note(`正本のカードID 140405028 は、シードが作ったカード（ID ${id}）に読み替えた`);
  await step(1, async () => { const r = await e.open(id); expect(r?.ok() ?? false, "カード詳細(編集・削除)画面の応答").toBe(true); });
  await step(2, async () => { await e.基本情報を入れる({ カード名日: 名028.更新後() }); });
  await step(3, async () => {
    const r = await e.登録を押す();
    expect(r.sent, "登録の送信").toBe(true);
    await expectSaved(page, "カード名(日)の変更");
  });
  await step(4, async () => { 後 = カードの関連(id); 名 = カード名日(id) ?? ""; });
  await expected(async () => {
    expect.soft(名, "保存後のカード名(日)（変更が保存された）").toBe(名028.更新後());
    for (const k of ["商品規格", "買取メインカード", "デッキ", "デッキ明細", "メイビーカード", "アーキタイプ", "商品サブ"] as (keyof 関連)[]) {
      expect.soft(前[k].length, `保存前の${k}の紐づき（1件）`).toBe(1);
      expect.soft(後[k], `保存後の${k}の紐づき（保存前のまま: ${前[k].join("、")}）`).toEqual(前[k]);
    }
  });
});
