/**
 * F06-12 ネット買取の一括買取確認のうち、まとめて買取の明細を確かめる見送りケース（2026-11-16 に足した）。正本: cases/F06-12_test_cases.tsv
 * 前提は seeds/f06-12-b.ts（末尾）。依頼は会員がフロントで申込んだもの、査定完了の状態と明細は、その依頼の行だけを DB で書いたもの。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { LoginPage } from "../../pages/front/f06_03_login";
import { NetBulkPage } from "../../pages/front/f06_12_net_bulk";
import { markedMail } from "../../seeds/f06-member";
import { 明細つきの依頼 } from "../../seeds/f06-12-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 数 = (s: string): string => s.replace(/[^\d]/g, "");
type 行 = Awaited<ReturnType<NetBulkPage["行"]>>[number];

async function 開く(page: Page, n: string, 何番目 = 0): Promise<{ bulk: NetBulkPage; 依頼ID: string }> {
  const d = 明細つきの依頼.get(n);
  if (!d) throw new Error(`依頼 ${n} が作られていない`);
  const l = new LoginPage(page);
  await l.ログイン画面を開く();
  await l.ログインする(markedMail(d.前半), d.パスワード);
  note(`会員・依頼・明細の固定の番号は、画面と DB が振った番号（依頼 ${d.依頼ID.join("・")}）に読み替えた。商品名は実行の印つき`);
  return { bulk: new NetBulkPage(page), 依頼ID: d.依頼ID[何番目] };
}
const 結果 = (bulk: NetBulkPage, id: string) => bulk.開く(`/mypage/purchase_history/net/${id}/bulk`);

caseTest("IT-F06-12-001", async ({ page, step, expected }) => {
  const { bulk, 依頼ID } = await 開く(page, "001");
  let rows: 行[] = [];
  await step(1, async () => { expect(await 結果(bulk, 依頼ID), "まとめて買取査定結果画面の応答").toBe(200); });
  await step(2, async () => { rows = await bulk.行(); });
  await expected(async () => {
    const r = rows.find((x) => x.商品名 === rc("通常査定商品-001"));
    expect.soft(r?.商品名 ?? "（表示されない）", "商品名").toBe(rc("通常査定商品-001"));
    expect.soft(r?.言語 ?? "", "言語").toBe("JP");
    expect.soft(r?.状態 ?? "", "状態").toBe("NM");
    expect.soft(数(r?.査定価格 ?? ""), "査定価格（1,200円）").toBe("1200");
    expect.soft(数(r?.数量 ?? ""), "数量").toBe("2");
    expect.soft(数(r?.小計 ?? ""), "小計（2,400円）").toBe("2400");
  });
});

function 名前と行数(n: string, 期待: string[], 出ない: string[] = []) {
  return async ({ page, step, expected }: Parameters<Parameters<typeof caseTest>[1]>[0]): Promise<void> => {
    const { bulk, 依頼ID } = await 開く(page, n);
    let rows: 行[] = [];
    await step(1, async () => { expect(await 結果(bulk, 依頼ID), "まとめて買取査定結果画面の応答").toBe(200); });
    await step(2, async () => { rows = await bulk.行(); });
    note(`表示された行: ${rows.map((r) => r.商品名).join(" / ") || "なし"}`);
    await expected(async () => {
      expect.soft([...rows.map((r) => r.商品名)].sort(), "表示された商品名（欠落なし）").toEqual(期待.map(rc).sort());
      expect.soft(rows.length, "表示された行数").toBe(期待.length);
      for (const x of 出ない) expect.soft(rows.some((r) => r.商品名 === rc(x)), `「${x}」が表示されない`).toBe(false);
    });
  };
}
caseTest("IT-F06-12-002", 名前と行数("002", ["通常査定商品-002", "個別入力査定商品-002"]));
caseTest("IT-F06-12-005", 名前と行数("005", ["削除済み査定商品-005", "規格削除済み査定商品-005"]));
caseTest("IT-F06-12-013", 名前と行数("013", ["指定依頼商品-013"], ["別依頼商品-013"]));

caseTest("IT-F06-12-003", async ({ page, step, expected }) => {
  const { bulk, 依頼ID } = await 開く(page, "003");
  let rows: 行[] = [];
  await step(1, async () => { expect(await 結果(bulk, 依頼ID), "まとめて買取査定結果画面の応答").toBe(200); });
  await step(2, async () => { rows = await bulk.行(); });
  note("状態 HP の商品は、作った商品の規格の状態を DB で HP にしたもの");
  await expected(async () => {
    expect.soft(rows.find((x) => x.商品名 === rc("状態NM商品-003"))?.状態 ?? "（表示されない）", "「状態NM商品-003」の状態").toBe("NM");
    expect.soft(rows.find((x) => x.商品名 === rc("状態HP商品-003"))?.状態 ?? "（表示されない）", "「状態HP商品-003」の状態").toBe("HP");
  });
});

caseTest("IT-F06-12-012", async ({ page, step, expected }) => {
  const { bulk, 依頼ID } = await 開く(page, "012");
  let rows: 行[] = [];
  await step(1, async () => { expect(await 結果(bulk, 依頼ID), "まとめて買取査定結果画面の応答").toBe(200); });
  await step(2, async () => { rows = await bulk.行(); });
  await expected(async () => {
    const r = rows.find((x) => x.商品名 === rc("個別入力査定商品-012"));
    expect.soft(r?.商品名 ?? "（表示されない）", "商品名").toBe(rc("個別入力査定商品-012"));
    expect.soft(数(r?.査定価格 ?? ""), "査定価格（300円）").toBe("300");
    expect.soft(数(r?.数量 ?? ""), "数量").toBe("3");
    expect.soft(数(r?.小計 ?? ""), "小計（900円）").toBe("900");
  });
});
