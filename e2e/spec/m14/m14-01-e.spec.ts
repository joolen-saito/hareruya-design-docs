/**
 * M14-01 カード検索（一覧・条件抽出）の続き（カード情報CSV出力の全項目）。正本: cases/M14-01_test_cases.tsv
 * 実装: 045（カードセットで2件に絞り、カード情報CSV出力の項目順と値を確かめる。seeds/m14-01-045.ts）。
 * 実行の印: カード名（日本語・英語）とカードセット名は、前の実行のカードと混ざらないよう実行の印つきの値で作り、同じ値で確かめる。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { csvRecords, parseCsv } from "../../lib/csv";
import { scene, ダウンロードしたCSVの内容を撮る } from "../../lib/evidence_other";
import { loginAdmin } from "../../lib/session";
import { CardSearchPage, downloadedText, select2に入れる, 検索欄 } from "../../pages/admin/m14_card";
import { カードCSVの列 } from "../../pages/admin/m14_05_card_csv_upload";
import { M1401_ADMIN } from "../../seeds/m14-01";
import { csv045の出力値, セットCSVの名前 } from "../../seeds/m14-01-045";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M14-01-045", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1401_ADMIN);
  const l = new CardSearchPage(page);
  const A = notes.get("〔カードID-M1401-045A〕");
  const B = notes.get("〔カードID-M1401-045B〕");
  const 期待 = csv045の出力値();
  let 生: string[][] = [];
  let rows: Record<string, string>[] = [];
  note(`カード名（日本語・英語）とカードセット名「SET-CSV」は、前の実行のカードと混ざらないよう、シードが実行の印を付けた値（${期待.A.name_jp}・${期待.A.name_en}・${セットCSVの名前()} など）で作ったので、出力も同じ値で確かめる`);
  await l.open();
  await step(1, async () => {
    await l.検索条件を展開する();
    await select2に入れる(page, 検索欄.カードセット, セットCSVの名前(), true);
    await l.検索する();
  });
  await step(2, async () => { await l.カードを選択する([A, B]); });
  await step(3, async () => {
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.locator("#form_bulk button.action-submit").filter({ hasText: /^\s*CSV出力\s*$/ }).click()]);
    const text = await downloadedText(d);
    rows = csvRecords(text);
    生 = parseCsv(text);
  });
  await step(4, async () => { await ダウンロードしたCSVの内容を撮る(page, 生, scene.stepLabel(4, "ダウンロードしたCSVの内容")); });
  await expected(async () => {
    expect.soft(rows.length, "CSVのデータ行数（選択した2件だけ）").toBe(2);
    expect.soft((生[0] ?? []).join(","), "CSVの見出しの並び（カード情報CSV出力項目の項目順）").toBe(Object.values(カードCSVの列).join(","));
    for (const [名, 値] of [["CSVA", 期待.A], ["CSVB", 期待.B]] as const) {
      const row = rows.filter((r) => r["name_en"] === 値.name_en);
      expect.soft(row.length, `カード名(英語)が${名}の行の数`).toBe(1);
      for (const [列, 項目] of Object.entries(カードCSVの列)) {
        expect.soft(row[0]?.[項目], `${名}の行の「${列}」`).toBe(値[項目]);
      }
    }
  });
});
