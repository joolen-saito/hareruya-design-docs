/**
 * M06-01 買取一覧(検索入力・検索結果)（2026-11-26 に足した分）。正本: cases/M06-01_test_cases.tsv の 045・082
 *
 * 「部分キャンセルされた明細」は、アプリに買取明細の部分キャンセルの項目・画面が無く、作れない（通常の明細として足した。seeds/m06-01-i.ts）。
 * そのため、部分キャンセルされた商品が出力されないことを確かめる期待は、アプリにその機能が無いことで落ちる見込み（不合格の見込み）。
 * 商品名・申込者名は実行の印つきの値。
 */
import { Download, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { csvRecords, decodeCsvBytes } from "../../lib/csv";
import { rc } from "../../lib/run_marker";
import { loginAdmin } from "../../lib/session";
import { OtcListPage } from "../../pages/admin/m06_otc_list";
import { M0601_ADMIN_ALL } from "../../seeds/m06-01";
import "../../seeds/m06-01-i";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function csvを読む(file: Download): Promise<Record<string, string>[]> {
  const chunks: Buffer[] = [];
  for await (const c of await file.createReadStream()) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return csvRecords(decodeCsvBytes(Buffer.concat(chunks)));
}

const 注記 = "「部分キャンセルされた明細」は、アプリに部分キャンセルの項目が無く作れないので、通常の明細として足した。その商品が出力されないことを確かめる期待は、この機能が無いことで落ちる見込み";

caseTest("IT-M06-01-082", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0601_ADMIN_ALL);
  const list = new OtcListPage(page);
  const id = notes.get("〔査定ID-M0601-082〕");
  let r: Awaited<ReturnType<OtcListPage["ダウンロードを押す"]>> | undefined;
  let records: Record<string, string>[] = [];
  await step(1, async () => { await list.open(); });
  await step(2, async () => { await list.日時を空にする(); await list.検索する(); await list.表示件数を最大にする(); });
  await step(3, async () => { await list.対象にする(id); });
  await step(4, async () => { r = await list.ダウンロードを押す("買取商品一覧CSV"); });
  await step(5, async () => { expect(r!.file, "買取商品一覧CSVがダウンロードされる").not.toBeNull(); records = await csvを読む(r!.file!); });
  await expected(async () => {
    const 名 = records.map((x) => x["商品名"]);
    expect.soft(名, "CSVに出力された商品（M0601-CB082-A）").toContain(rc("M0601-CB082-A"));
    expect.soft(名, "部分キャンセルされた商品（M0601-CB082-B）はCSVに出力されない").not.toContain(rc("M0601-CB082-B"));
  });
  note(注記);
});

caseTest("IT-M06-01-045", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0601_ADMIN_ALL);
  const list = new OtcListPage(page);
  const a = notes.get("〔査定ID-M0601-045A〕");
  const b = notes.get("〔査定ID-M0601-045B〕");
  let r: Awaited<ReturnType<OtcListPage["ダウンロードを押す"]>> | undefined;
  let records: Record<string, string>[] = [];
  await step(1, async () => { await list.open(); });
  await step(2, async () => { await list.日時を空にする(); await list.検索する(); await list.表示件数を最大にする(); });
  await step(3, async () => { await list.対象にする(a); });
  await step(4, async () => { r = await list.ダウンロードを押す("買取商品一覧CSV"); });
  await step(5, async () => { expect(r!.file, "買取商品一覧CSVがダウンロードされる").not.toBeNull(); records = await csvを読む(r!.file!); });
  await expected(async () => {
    const 名 = records.map((x) => x["商品名"]);
    expect.soft(名, "査定ID Aの通常明細の商品が出力される").toContain(rc("通常商品M0601-045"));
    expect.soft(名, "査定ID Aの個別入力明細の商品が出力される").toContain(rc("個別入力商品M0601-045"));
    expect.soft(名, "部分キャンセルされた商品は出力されない").not.toContain(rc("部分キャンセル商品M0601-045"));
    expect.soft(名, `未選択の査定ID B（${b}）の商品は出力されない`).not.toContain(rc("非選択商品M0601-045"));
  });
  note(注記);
});
