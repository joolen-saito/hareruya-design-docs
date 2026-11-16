/** M13-01 イベント一覧の選択肢の過不足（037・038。2026-11-16 追加）。正本: cases/M13-01_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { EventListPage } from "../../pages/admin/m13_01_event_list";
import { 登録済みのフォーマット名, 登録済みの店名 } from "../../db/m13_01_options";
import { M1301_ADMIN } from "../../seeds/m13-01";
import { 足したフォーマット } from "../../seeds/m13-01-c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 選択肢 = (l: import("@playwright/test").Locator) => l.locator("option").evaluateAll((os) => os.filter((o) => (o as HTMLOptionElement).value !== "").map((o) => (o.textContent ?? "").trim()));
const 並べる = (a: string[]) => [...a].sort();

caseTest("IT-M13-01-037", async ({ page, step, expected }) => {
  await loginAdmin(page, M1301_ADMIN);
  const L = new EventListPage(page);
  let 並び: string[] = [], 登録済み: string[] = [];
  await step(1, async () => { await L.開く(); });
  await step(2, async () => {
    note("「登録済みのフォーマットを3種だけ」は、共有のフォーマットを消さないので、選択肢が登録済みの全種（削除されていないフォーマット。DBで読む）と過不足なく一致し、足した M1301-037-FMT（実行の印つき）を含むことで確かめる形に読み替えた");
    並び = await 選択肢(L.フォーマット);
    登録済み = 登録済みのフォーマット名();
  });
  await expected(async () => {
    expect.soft(並び.includes(足したフォーマット().日), "選択肢に M1301-037-FMT（実行の印つき）").toBe(true);
    expect.soft(並べる(並び), "フォーマットの選択肢（登録済みの全種と過不足なく一致）").toEqual(並べる(登録済み));
  });
});

caseTest("IT-M13-01-038", async ({ page, step, expected }) => {
  await loginAdmin(page, M1301_ADMIN);
  const L = new EventListPage(page);
  let 並び: string[] = [], 登録済み: string[] = [];
  await step(1, async () => { await L.開く(); });
  await step(2, async () => {
    note("店舗は作らない。「4店舗だけ」は、登録済みの全店舗（DBで読む）が、ログインした管理者の編集権限の有無によらず選択肢に並ぶかで確かめる形に読み替えた（ログインした管理者の編集可能店舗は東京店＝店舗ID 221 だけ）");
    並び = await 選択肢(L.店舗);
    登録済み = 登録済みの店名();
  });
  await expected(async () => {
    expect.soft(並べる(並び), "店舗の選択肢（登録済みの全店舗と過不足なく一致）").toEqual(並べる(登録済み));
  });
});
