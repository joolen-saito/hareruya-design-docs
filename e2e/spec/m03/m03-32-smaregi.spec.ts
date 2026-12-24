/**
 * M03-32 高額商品価格変更CSV登録のうち、スマレジ連携のケース（049〜054・056〜058・060〜062・084〜086。059 は実施不可のまま）。
 * 正本: cases/M03-32_test_cases.tsv。依頼者決定 2026-11-24「スマレジの試験環境を使って流す」。
 * シード（seeds/m03-32-smaregi.ts）は画面で商品・規格を作り、連携する規格はアプリがスマレジの試験環境へ商品を登録する。
 *
 * 読み替え（エビデンスの注記・記録 review/smaregi_rows_2026-12-07.md）:
 * - 「スマレジ試験受信記録」は、開発環境では試験応答でなくスマレジの試験環境なので、アプリのスマレジの呼出の記録（自分の規格の連携の処理がスマレジへ送ったもの）で読む。
 *   取込の前の番号の最大を控え、それより後の呼出だけを見る（ほかの方・ほかのケースの記録が混ざらない。記録は消さない）。
 * - 「要求先が https://api.smaregi.jp/{契約ID}/pos/products/bulk の呼出記録」は、設計（0204 別添資料 スマレジ連携 呼び出しAPIについて 8 高額商品価格変更CSV登録）の
 *   要求先（POST https://api.smaregi.jp/{契約ID}/pos/products・PATCH https://api.smaregi.jp/{契約ID}/pos/products/{id}）で読み、商品の登録・更新の呼出として数える。
 *   要求先そのものを確かめるケース（051・054）は、正本の要求先のまま確かめる（054 は 2026-12-24 に正本を設計どおりの POST …/pos/products へ直した。ECCUBE_HARERUYA-5111）。
 * - 「非同期処理の待機中・実行中のジョブが0件になるまで待つ」は、自分の規格の連携の処理が終わるまで待つ（共有の開発環境ではほかの方の処理がある）。
 */
import { test, Page } from "@playwright/test";
import { expect, CaseCtx, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import * as sm30 from "../../db/m03_30_smaregi";
import * as sm from "../../db/m03_32_smaregi";
import { openClassEdit } from "../../pages/admin/m03_30_products";
import { classRowsFromProductEdit } from "../../pages/admin/m03_23_seed_products";
import { ProductSearchPage } from "../../pages/admin/product_search";
import { HighPriceCsvUploadPage, pathOf } from "../../pages/admin/m03_32_high_price_csv";
import { M0332_ADMIN } from "../../seeds/m03-32";
import { 作ったものの } from "../../seeds/m03-32-smaregi";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const list = (xs: string[]) => xs.join(" / ") || "なし";

const 受信記録の読み替え = "「スマレジ試験受信記録」「スマレジAPI呼出記録」は、開発環境ではスマレジの試験環境へ送るので、アプリのスマレジの呼出の記録のうち、"
  + "この規格の連携の処理（スマレジへの商品の登録・更新）が取込のあとに送ったもので読む（取込の前の番号の最大より後。ほかの方の記録は消さない）";
const 要求先の読み替え = "正本の要求先「https://api.smaregi.jp/{契約ID}/pos/products/bulk」は、設計（0204 別添資料 スマレジ連携 呼び出しAPIについて 8 高額商品価格変更CSV登録）の要求先"
  + "（POST https://api.smaregi.jp/{契約ID}/pos/products・PATCH https://api.smaregi.jp/{契約ID}/pos/products/{id}）で読み、商品の登録・更新の呼出として数える";
const 待ちの読み替え = "「非同期処理の待機中・実行中のジョブが0件になるまで待つ」は、共有の開発環境ではほかの方の処理があるので、この規格の連携の処理が終わるまで待った"
  + "（処理ができなければ、取込から20秒見て処理が無いと確かめた。最長5分）";
const 正本の要求先 = "https://api.smaregi.jp/{契約ID}/pos/products/bulk";

const 待ち上限ms = 300_000;
const 処理が無いと見るまでms = 20_000;

/** 取込の後にできた、この規格の連携の処理が終わるまで待つ（できなければ20秒見て「無い」とする） */
async function 連携の処理が終わるまで待つ(規格ID: string, より後: number): Promise<{ 番号: string; 状態: string; 失敗の理由: string }[]> {
  const start = Date.now();
  for (;;) {
    const jobs = sm.規格の連携ジョブ(規格ID, より後);
    const open = jobs.filter((j) => j.状態 !== "completed" && j.状態 !== "failed");
    if (jobs.length > 0 && open.length === 0) return jobs;
    if (jobs.length === 0 && Date.now() - start >= 処理が無いと見るまでms) return jobs;
    if (Date.now() - start >= 待ち上限ms) throw new Error(`規格 ${規格ID} の連携の処理が ${待ち上限ms / 1000} 秒たっても終わらない: ${JSON.stringify(jobs)}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

/** 商品の登録・更新の呼出（設計の要求先: POST …/pos/products・PATCH …/pos/products/{id}） */
const 商品の書き込み = (cs: sm.呼出[]) => cs.filter((c) => c.送り方 !== "GET" && /\/pos\/products(\/\d+)?$/.test(c.要求先));
const 正本の要求先の呼出 = (cs: sm.呼出[]) => cs.filter((c) => c.要求先 === 正本の要求先);
const 単価 = (c: sm.呼出): string => { try { return String((JSON.parse(c.中身) as { price?: unknown }).price ?? ""); } catch { return ""; } };
const 呼出の文 = (c: sm.呼出) => `${c.番号} ${c.処理} ${c.送り方} ${c.要求先} 応答${c.応答} 単価${単価(c) || "なし"}`;

/**
 * 手順4「商品マスター(検索結果)で商品コードを検索し、商品登録編集画面の「規格設定」ボタンから商品規格一覧を開き」の商品マスターの検索。
 * 商品マスターの既定の絞り込み（公開状態=公開・状態=NM・高額商品を除外する）のままでは、高額商品の規格（084・085）や状態SPの規格（086）の
 * 商品が検索結果に出ない（2026-12-08 の回で 0 件になった）。既定の絞り込みを外し、商品コードだけで検索する（正本の手順は商品コードだけを指定する）。
 * 検索結果は商品ごとの行で、規格が複数ある商品は2つ目以降の規格が続きの行になる。商品コードがちょうど code の規格の行を持つ商品が、準備した商品だけであることを確かめて開く。
 */
async function 規格のコードで商品を開く(page: Page, code: string, 準備した商品ID: string): Promise<string> {
  const search = new ProductSearchPage(page);
  await search.open();
  await search.ensureDetailVisible();
  for (const field of ["status", "card_condition", "expensive"]) {
    for (const option of await search.choiceOptions(field)) {
      if (option.checked) await search.setChecked(field, option.value, false);
    }
    await expect.poll(() => search.checkedValues(field), "商品マスターの既定の絞り込みを外す").toEqual([]);
  }
  await search.field("product_code").fill(code);
  await search.submitAndWaitForResult();
  const ids = new Set<string>();
  let 今の商品 = "";
  for (const tr of await page.locator("table tbody tr").all()) {
    const id = (await tr.getAttribute("id")) ?? "";
    if (id.startsWith("ex-product-")) 今の商品 = id.replace("ex-product-", "");
    else if (!今の商品) continue;
    const cells = (await tr.locator("td").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
    if (cells.includes(code)) ids.add(今の商品);
  }
  const found = [...ids];
  if (found.length !== 1 || found[0] !== 準備した商品ID) {
    throw new Error(`商品マスター(検索結果)で、商品コード ${code} の規格を持つ商品が ${JSON.stringify(found)}（準備した商品 ${準備した商品ID} の1件のはず）`);
  }
  const link = page.locator(`tr#ex-product-${found[0]} td:nth-child(3) a`);
  await Promise.all([page.waitForURL((u) => u.pathname.endsWith(`/product/product/${found[0]}/edit`), { timeout: 120_000 }), link.click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  await expect(page.locator("form#form1"), `商品コード ${code} の商品登録編集画面`).toBeVisible();
  note(`商品マスターの既定の絞り込み（公開状態・状態・高額商品を除外する）を外し、商品コード ${code} で検索した（既定のままでは高額商品・状態NM以外の規格の商品が出ない）`);
  return found[0];
}

type 結果 = { 後: sm30.連携の状態; 呼出: sm.呼出[]; 画面の連携フラグ?: string; メッセージ: { 成功: string[]; 警告: string[]; エラー: string[] } };

/**
 * 取り込んで、規格の連携の状態と呼出を読む。
 * 呼出を見る: 手順3で連携の処理を待ち、手順4（または5）で呼出を読む。画面: 手順4で商品規格登録編集画面を開いて連携フラグを読む（084〜086）。
 */
async function 取り込む(ctx: CaseCtx, seedId: string, o: { 呼出を見る: boolean; 画面?: boolean }): Promise<結果> {
  const { page, step } = ctx;
  const s = 作ったものの(seedId);
  if (o.呼出を見る) { supplement(受信記録の読み替え); supplement(待ちの読み替え); }
  note(`準備した規格（取込の前）: 商品ID ${s.商品ID}・商品規格ID ${s.商品規格ID}・商品コード ${s.商品コード}・高額商品コード ${s.高額商品コード}・${JSON.stringify(s.連携前)}・取込ファイル ${s.ファイル名}`);
  await loginAdmin(page, M0332_ADMIN);
  const upload = new HighPriceCsvUploadPage(page, "高額商品価格変更");
  const より後 = sm.呼出の番号の最大();
  const ジョブより後 = sm.ジョブの番号の最大();
  let メッセージ = { 成功: [] as string[], 警告: [] as string[], エラー: [] as string[] };
  await step(1, async () => { await upload.open(); });
  await step(2, async () => {
    await upload.choose(s.ファイル);
    const r = await upload.submit();
    if (!r.sent) throw new Error(`「CSVファイルをアップロード」で取込の要求が送られない（${JSON.stringify(r)}）`);
    メッセージ = await upload.messages();
    note(`取込ファイル ${s.ファイル名}・取込の要求の応答 ${r.status}・移った画面 ${pathOf(page.url())}・成功「${list(メッセージ.成功)}」・警告「${list(メッセージ.警告)}」・エラー「${list(メッセージ.エラー)}」`);
  });
  let 画面の連携フラグ: string | undefined;
  let n = 3;
  if (o.呼出を見る) {
    await step(n++, async () => {
      const jobs = await 連携の処理が終わるまで待つ(s.商品規格ID, ジョブより後);
      note(`取込のあとの、この規格の連携の処理: ${JSON.stringify(jobs)}。環境全体の待機中・実行中は ${sm30.待機中と実行中の件数()} 件（ほかの方の処理を含む。参考）`);
    });
  }
  if (o.画面) {
    await step(n++, async () => {
      const productId = await 規格のコードで商品を開く(page, s.商品コード, s.商品ID);
      const rows = await classRowsFromProductEdit(page, productId);
      const row = rows.find((r) => r.商品規格ID === s.商品規格ID);
      if (!row) throw new Error(`商品規格一覧に商品規格ID ${s.商品規格ID} の行が無い: ${JSON.stringify(rows)}`);
      await openClassEdit(page, productId, s.商品規格ID);
      const checked = page.locator('form#form input[name="admin_product_class[smaregi_alignment_flg]"]:checked');
      const v = (await checked.count()) === 1 ? await checked.getAttribute("value") : null;
      画面の連携フラグ = v === "1" ? "連携する" : v === "0" ? "連携しない" : `読めない（${v}）`;
      note(`商品マスターで商品コード ${s.商品コード} を検索し、商品規格一覧の状態 ${row.状態} の行（商品規格ID ${s.商品規格ID}）を開いた。スマレジ連携フラグ「${画面の連携フラグ}」`);
    });
  }
  let r!: 結果;
  await step(n, async () => {
    const 後 = sm30.連携の状態(s.商品規格ID);
    const 呼出 = sm.規格の呼出(s.商品規格ID, より後);
    r = { 後, 呼出, 画面の連携フラグ, メッセージ };
    note(`DB: 取込のあとの規格 ${JSON.stringify(後)}。この規格の連携の処理が取込のあとにスマレジへ送った呼出 ${呼出.length} 件: ${list(呼出.map(呼出の文))}。`
      + `うち正本の要求先（${正本の要求先}）の呼出 ${正本の要求先の呼出(呼出).length} 件`);
  });
  return r;
}

const 取込エラーなし = (r: 結果) => expect.soft(r.メッセージ.エラー, "取込のエラーメッセージ（取込が受け付けられた）").toEqual([]);

// ---- 価格の送信（049・052）: 呼出に含まれる単価 ----
function 価格の送信(no: string, seedId: string) {
  return async (ctx: CaseCtx): Promise<void> => {
    const r = await 取り込む(ctx, seedId, { 呼出を見る: true });
    supplement(要求先の読み替え);
    await ctx.expected(async () => {
      取込エラーなし(r);
      expect.soft(商品の書き込み(r.呼出).map(単価), `スマレジへの商品の登録・更新の呼出に含まれる商品コード HIGH-M0332-${no}-A の商品単価が、CSVの基準価格と同じ1500`).toEqual(["1500"]);
    });
  };
}
caseTest("IT-M03-32-049", 価格の送信("049", "S-M03-32-LINKONP-049"));
caseTest("IT-M03-32-052", 価格の送信("052", "S-M03-32-NEWREGP-052"));

// ---- 送信の件数（050・053・062） ----
function 送信の件数(no: string, seedId: string) {
  return async (ctx: CaseCtx): Promise<void> => {
    const r = await 取り込む(ctx, seedId, { 呼出を見る: true });
    supplement(要求先の読み替え);
    await ctx.expected(async () => {
      取込エラーなし(r);
      expect.soft(商品の書き込み(r.呼出).length, `商品コード HIGH-M0332-${no}-A の規格に係るスマレジへの商品の登録・更新の呼出が1件`).toBe(1);
    });
  };
}
caseTest("IT-M03-32-050", 送信の件数("050", "S-M03-32-LINKONC-050"));
caseTest("IT-M03-32-053", 送信の件数("053", "S-M03-32-NEWREGC-053"));
caseTest("IT-M03-32-062", 送信の件数("062", "S-M03-32-GOODSON-062"));

// ---- 送り方と要求先（051・054）: 正本の要求先のまま確かめる ----
function 送り方と要求先(no: string, seedId: string, method: "PATCH" | "POST", 要求先: string) {
  return async (ctx: CaseCtx): Promise<void> => {
    const r = await 取り込む(ctx, seedId, { 呼出を見る: true });
    note("要求先は正本の書き方のまま確かめる。設計（0204 呼び出しAPIについて 8）の要求先は POST https://api.smaregi.jp/{契約ID}/pos/products・PATCH https://api.smaregi.jp/{契約ID}/pos/products/{id}");
    await ctx.expected(async () => {
      取込エラーなし(r);
      expect.soft(商品の書き込み(r.呼出).map((c) => `${c.送り方} ${c.要求先}`), `商品コード HIGH-M0332-${no}-A の規格に係る呼出のHTTPメソッドが${method}、要求先が「${要求先}」`)
        .toEqual([`${method} ${要求先}`]);
    });
  };
}
caseTest("IT-M03-32-051", 送り方と要求先("051", "S-M03-32-LINKOND-051", "PATCH", 正本の要求先));
caseTest("IT-M03-32-054", 送り方と要求先("054", "S-M03-32-NEWREGD-054", "POST", "https://api.smaregi.jp/{契約ID}/pos/products"));

// ---- 連携フラグの自動判定（056・057・060・061）: DB確認だけ（3手順） ----
function 自動判定(no: string, seedId: string, 基準: string, フラグ: boolean, 説明: string) {
  return async (ctx: CaseCtx): Promise<void> => {
    const r = await 取り込む(ctx, seedId, { 呼出を見る: false });
    await ctx.expected(async () => {
      取込エラーなし(r);
      expect.soft(r.後.基準価格, `商品コード HIGH-M0332-${no}-A の${説明}の規格の基準価格が200から${基準}に更新された`).toBe(基準);
      expect.soft(r.後.スマレジ連携フラグ, `スマレジ連携フラグが${フラグ ? "OFFからONになる" : "OFFのまま変わらない"}`).toBe(フラグ);
    });
  };
}
caseTest("IT-M03-32-056", 自動判定("056", "S-M03-32-NMOFF-056", "1500", false, "シングルカード（NM）"));
caseTest("IT-M03-32-057", 自動判定("057", "S-M03-32-GOODS-057", "1500", false, "シングルカード以外"));
caseTest("IT-M03-32-060", 自動判定("060", "S-M03-32-BELOW-060", "299", false, "シングルカード（SP）"));
caseTest("IT-M03-32-061", 自動判定("061", "S-M03-32-EDGE-061", "300", true, "シングルカード（SP）"));

// ---- 送らない（058） ----
caseTest("IT-M03-32-058", async (ctx) => {
  const r = await 取り込む(ctx, "S-M03-32-NOSEND-058", { 呼出を見る: true });
  supplement(要求先の読み替え);
  await ctx.expected(async () => {
    取込エラーなし(r);
    expect.soft(r.後.スマレジ連携フラグ, "取込のあとも規格のスマレジ連携フラグがOFF").toBe(false);
    expect.soft(商品の書き込み(r.呼出).length, "スマレジ連携フラグがOFFの商品コード HIGH-M0332-058-A の規格について、スマレジへの商品の登録・更新の呼出が0件のまま").toBe(0);
  });
});

// ---- 組合せ（084〜086）: 画面の連携フラグと呼出 ----
function 組合せ(no: string, seedId: string, フラグ: "連携する" | "連携しない") {
  return async (ctx: CaseCtx): Promise<void> => {
    const r = await 取り込む(ctx, seedId, { 呼出を見る: true, 画面: true });
    supplement(要求先の読み替え);
    await ctx.expected(async () => {
      取込エラーなし(r);
      expect.soft(r.画面の連携フラグ, `商品規格登録編集画面で、商品コード M32CB${no}S の規格のスマレジ連携フラグが「${フラグ}」のまま`).toBe(フラグ);
      expect.soft(商品の書き込み(r.呼出).length, `商品コード M32CB${no}S の規格に係るスマレジへの商品の登録・更新の呼出が0件のまま`).toBe(0);
    });
  };
}
caseTest("IT-M03-32-084", 組合せ("084", "S-M03-32-CBSMA-084", "連携する"));
caseTest("IT-M03-32-085", 組合せ("085", "S-M03-32-CBSMA-085", "連携する"));
caseTest("IT-M03-32-086", 組合せ("086", "S-M03-32-CBSMA-086", "連携しない"));
