/**
 * A01-01 スマレジ連携処理のうち、在庫変更CSVの100件ごとの分割（3-1 スマレジ側の在庫のCSVによる登録処理）。正本: cases/A01-01_test_cases.tsv の 022・023・052
 *
 * - 管理画面に A01-01試験管理者でログインし、在庫変更CSV登録画面で、店舗=店舗ID 1・在庫場所=スマレジ・変更理由区分=選択肢の先頭・承認部署・在庫変更理由・承認通知先を入れて
 *   試験のCSV（シード seeds/a01-01.ts が作った、+1 を並べた 99・101・100 行）を登録し、画面の「在庫変更CSV登録履歴」のこのファイルの行を読む。
 * - 履歴は、100件ごとに分割されると1件の小データごとに1行になり、ファイル名の後ろに「 (分割番号/分割数)」が付く。対象商品規格数はその小データの件数。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSV履歴の行 } from "../../pages/admin/a01_01_csv_history";
import { chooseFileAndRegister, fillStockChangeCsvForm, openStockChangeCsv } from "../../pages/admin/m04_21_stock_change_csv";
import { A0101の在庫変更理由, A0101の所属, A0101試験管理者, a0101分割 } from "../../seeds/a01-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 期待する履歴の行（画面の並びの順ではなく、分割番号の順） */
type 期待 = { 分割数: number | null; 件数: number[] };

function 分割を見る(ケース: string, 期待: 期待) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const d = a0101分割(ケース);
    supplement("商品はスマレジ試験環境へ登録していない（シードの注記。EC-CUBE からスマレジへの在庫の連携は行わない合意〔ECCUBE_HARERUYA-2473・2474〕で、ケースが確かめる在庫変更CSV登録履歴の分割はスマレジ側に関わらない）");
    supplement(`承認部署「A01-01試験部署」は所属のマスタに無いので「${A0101の所属}」で読んだ。試験のCSVは画面のファイル形式どおり仕入単価の列（1）を足した3列（入庫の区分は仕入単価が必須）`);
    let 行: CSV履歴の行[] = [];
    await step(1, async () => {
      await loginAdmin(page, A0101試験管理者.account);
      await openStockChangeCsv(page);
    });
    await step(2, async () => {
      const 先頭 = await page.locator("form#upload-form #admin_stock_change_csv_list_stock_change_type_detail option")
        .evaluateAll((ns) => ns.map((n) => ({ v: (n as HTMLOptionElement).value, t: (n.textContent ?? "").trim() })).filter((o) => o.v)[0]?.t ?? "");
      const 区分 = 先頭.replace(/^[^\p{L}\p{N}]+/u, "").trim();
      if (!区分) throw new Error("変更理由区分（在庫変動区分）の選択肢が無い");
      await fillStockChangeCsvForm(page, {
        店舗ID: "1", 店名: d.本店名, 在庫区分: "スマレジ", 在庫変動区分: 区分, 在庫変動理由: A0101の在庫変更理由, 所属: A0101の所属, 承認者: A0101試験管理者.名前,
      });
      const r = await chooseFileAndRegister(page, d.ファイル);
      note(`手順2: 店舗「${d.本店名}」（店舗ID 1）・在庫場所スマレジ・変更理由区分「${区分}」（選択肢の先頭）・承認部署「${A0101の所属}」・在庫変更理由「${A0101の在庫変更理由}」・承認通知先「${A0101試験管理者.名前}」で、ファイル ${d.ファイル名}（${d.商品コード.length} 行）を登録した。結果 ${JSON.stringify(r)}`);
      expect(r.結果, "「一括登録を実行」で登録が送られた（送られないと手順を実行できない）").toBe("送信");
    });
    await step(3, async () => {
      await openStockChangeCsv(page);
      行 = await CSV履歴の行(page, d.ファイル名);
      note(`手順3: 在庫変更CSV登録履歴のファイル ${d.ファイル名} の行 ${行.length} 件（${行.map((r) => `「${r.ファイル名}」対象商品規格数 ${r.対象商品規格数}・合計在庫増減数 ${r.合計在庫増減数}・${r.店舗}・${r.承認状態}`).join(" / ") || "なし"}）`);
    });
    await expected(async () => {
      const 並べた = [...行].sort((a, b) => (a.分割番号 ?? 0) - (b.分割番号 ?? 0));
      expect.soft(行.length, `このファイルに対応するCSV履歴が${期待.件数.length}件表示される`).toBe(期待.件数.length);
      if (期待.分割数 === null) {
        expect.soft(行.map((r) => r.分割数), "分割されない（ファイル名に分割の印が付かない）").toEqual(期待.件数.map(() => null));
      } else {
        expect.soft(並べた.map((r) => `${r.分割番号}/${r.分割数}`), `${期待.分割数}つの小データに分割される`).toEqual(期待.件数.map((_, i) => `${i + 1}/${期待.分割数}`));
      }
      expect.soft(並べた.map((r) => r.対象商品規格数), `小データごとの件数が ${期待.件数.join("件と")}件`).toEqual(期待.件数);
    });
  };
}

caseTest("IT-A01-01-022", 分割を見る("022", { 分割数: null, 件数: [99] }));
caseTest("IT-A01-01-052", 分割を見る("052", { 分割数: null, 件数: [100] }));
caseTest("IT-A01-01-023", 分割を見る("023", { 分割数: 2, 件数: [100, 1] }));
