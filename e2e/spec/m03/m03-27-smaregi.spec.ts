/**
 * M03-27 グッズ商品CSV登録のうち、スマレジ連携フラグ=1 の行のケース（スマレジの行の見直し 2026-12-07）。
 * 正本: cases/M03-27_test_cases.tsv。シードでの解釈は seeds/m03-27-smaregi.ts の冒頭と記録 review/smaregi_rows_2026-12-07.md。
 *
 * - グッズ商品CSVには確認モーダルが無く、「CSVファイルをアップロード」を押すと取り込まれる（M03-27 のほかのケースと同じ。モーダル省略の扱い）。
 * - 商品コード・商品名・ファイル名・スマレジ商品コードは実行の印つき。取込履歴の件数は、この回のファイル名の件数で読む。
 * - 価格履歴の「0件にしてから」は行わず、取込の前後の差で読む。
 * - 非同期処理の「待機中・実行中が0件」は、共有の開発環境では全体を0件にできない（ほかの方の処理がある）。そのケースの規格の処理が終わるまで待つ。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { topMessages } from "../../pages/admin/m03_21_shelf_number";
import { CsvUploadPage, SubmitResult } from "../../pages/admin/m03_26_card_csv_upload";
import { M0327_ADMIN } from "../../seeds/m03-27";
import { ファイル名, ファイルの場所 } from "../../seeds/m03-27-b";
import { 作った商品の, 取込前の価格履歴, 変更先のスマレジ商品コード } from "../../seeds/m03-27-smaregi";
import { グッズの取込履歴, 規格コードのグッズ, 商品IDのグッズ } from "../../db/m03_27_b";
import * as db from "../../db/m03_27_smaregi";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 印の補い = "商品コード・スマレジ商品コード・ファイル名は、前の回やスマレジの契約の中の商品と重ならないよう実行の印つきで作り、ケースの文の値も同じく読んだ";
const 履歴の補い = "取込履歴の件数は、ほかの方の取込を数えないよう、この回の印つきのファイル名の件数で読んだ（正本は取込履歴を0件にしてから見る）";
const 価格履歴の補い = "価格履歴は「0件にしてから」（DB で削除）を行わず、取込の前後の件数の差で読んだ";
const 部門の補い = "部門ID（正本 123456789012）は開発環境に無いので、スマレジ試験環境に部門がある「ショーケースシングル」に読み替えた";
const スマレジ在庫の補い = "スマレジ試験環境の在庫を1にする手順は行えない（E2E の資格情報に在庫を書き換える範囲が無く、アプリは商品を在庫管理対象外でスマレジへ登録する）。取込が見る EC-CUBE 側の店舗ID 1・在庫区分スマレジの在庫を、在庫編集と承認で1にした";

async function signIn(page: Page): Promise<CsvUploadPage> {
  await loginAdmin(page, M0327_ADMIN);
  return new CsvUploadPage(page, "グッズ商品");
}
type 取込の結果 = { r: SubmitResult | null; 成功: string[]; エラー: string[] };
async function 選んで押す(page: Page, up: CsvUploadPage, 正本のファイル名: string): Promise<取込の結果> {
  await up.choose(ファイルの場所(正本のファイル名));
  const r = await up.pressUpload();
  const m = await topMessages(page);
  note(`${ファイル名(正本のファイル名)} を選んで「CSVファイルをアップロード」を押した: 要求 ${r && r.sent ? `送った（応答 ${r.status}）` : "送っていない"}・画面上部 ${[...m.成功.map((t) => `成功「${t}」`), ...m.エラー.map((t) => `エラー「${t}」`)].join(" / ") || "なし"}`);
  return { r, 成功: m.成功, エラー: m.エラー };
}
async function モーダルを確かめる(page: Page): Promise<void> {
  note(`確認モーダル: ${(await page.locator(".modal.show").isVisible().catch(() => false)) ? "開いている" : "無い（「CSVファイルをアップロード」で取り込まれた。モーダル省略の扱い）"}`);
}
/** 規格の非同期処理（スマレジ連携など）が待機中・実行中でなくなるまで待つ（最長5分） */
async function 規格の処理を待つ(規格ID: string): Promise<string> {
  await sleep(10_000);
  const start = Date.now();
  for (;;) {
    const j = db.規格の処理(規格ID);
    const 途中 = j.filter((x) => x.状態 === "pending" || x.状態 === "processing");
    const 様子 = j.map((x) => `${x.種類}:${x.状態}${x.失敗の理由 ? `（${x.失敗の理由.slice(0, 80)}）` : ""}`).join("、") || "なし";
    if (!途中.length) return 様子;
    if (Date.now() - start > 300_000) throw new Error(`規格ID ${規格ID} の非同期処理が5分たっても終わらない: ${様子}`);
    await sleep(5000);
  }
}
const 規格の = (号: string) => 商品IDのグッズ(作った商品の(号).商品ID)[0];

// ---- 023: スマレジ試験環境に無いスマレジ商品コードへ変える更新（4つの手順。2026-12-10 依頼者「残りの19件を進めて」） ----
caseTest("IT-M03-27-023", async (ctx) => {
  supplement(印の補い); supplement(部門の補い); supplement(履歴の補い);
  supplement("「スマレジ試験環境の管理画面で変更先コードの商品を検索し、あれば削除する」は行わず、実行の印つきの変更先のスマレジ商品コードの商品がスマレジ試験環境に無いことを API（pos.products）で確かめた（シードの注記）");
  const up = await signIn(ctx.page);
  const p = 作った商品の("023");
  const 変更先 = 変更先のスマレジ商品コード("023");
  const 見る = (g: ReturnType<typeof 規格の>) => g && { 商品名日: g.商品名日, 規格コード: g.規格コード, 基準価格: g.基準価格, 販売価格: g.販売価格, 買取価格: g.買取価格, スマレジ連携: g.スマレジ連携, スマレジ商品コード: g.スマレジ商品コード, 部門: g.部門 };
  const 前 = 見る(規格の("023"));
  note(`取込の前（DB）: 商品ID ${p.商品ID} の規格 ${JSON.stringify(前)}。変更先のスマレジ商品コード「${変更先}」（正本 900000000003）`);
  let x!: 取込の結果; let 後: ReturnType<typeof 見る> | undefined; let 履歴 = -1;
  await ctx.step(1, async () => { await up.open(); });
  await ctx.step(2, async () => { x = await 選んで押す(ctx.page, up, "smart-update-missing-023.csv"); });
  await ctx.step(3, async () => { await モーダルを確かめる(ctx.page); });
  await ctx.step(4, async () => {
    note(`スマレジ連携の非同期処理: ${await 規格の処理を待つ(p.規格ID)}`);
    後 = 見る(規格の("023"));
    履歴 = グッズの取込履歴(ファイル名("smart-update-missing-023.csv"));
    note(`DB: 商品ID ${p.商品ID} の規格 ${JSON.stringify(後)}・${ファイル名("smart-update-missing-023.csv")} の取込履歴 ${履歴} 件`);
  });
  await ctx.expected(async () => {
    expect.soft(x.r !== null && x.r.sent, "取込の要求が送られた").toBe(true);
    expect.soft(後?.スマレジ商品コード ?? null, `スマレジ商品コード（${p.スマレジ商品コード} のまま。${変更先} にならない）`).toBe(p.スマレジ商品コード);
    expect.soft(後, "商品・規格が更新されない（取込の前と同じ）").toEqual(前);
    expect.soft(履歴, "この回のファイルの取込履歴の件数（増えない）").toBe(0);
  });
});

// ---- 024・025: 連携フラグを0にする取込（4つの手順） ----
function 連携解除のケース(号: string, ファイル: string, 確かめる: (x: 取込の結果) => void, 補い: string[]) {
  return async (ctx: CaseCtx): Promise<void> => {
    for (const m of 補い) supplement(m);
    const up = await signIn(ctx.page);
    let x!: 取込の結果;
    await ctx.step(1, async () => { await up.open(); });
    await ctx.step(2, async () => { x = await 選んで押す(ctx.page, up, ファイル); });
    await ctx.step(3, async () => { await モーダルを確かめる(ctx.page); });
    await ctx.step(4, async () => { const g = 規格の(号); note(`DB: 商品ID ${作った商品の(号).商品ID} の規格のスマレジ連携フラグ ${g?.スマレジ連携 ?? "（規格が無い）"}`); });
    await ctx.expected(async () => {
      expect.soft(x.r !== null && x.r.sent, "取込の要求が送られた").toBe(true);
      確かめる(x);
    });
  };
}
caseTest("IT-M03-27-024", 連携解除のケース("024", "flag-off-stock-024.csv", () => {
  expect.soft(規格の("024")?.スマレジ連携 ?? null, "スマレジ在庫が1件ある商品のスマレジ連携フラグ（1 から更新されない）").toBe(1);
}, [印の補い, 部門の補い, スマレジ在庫の補い]));
caseTest("IT-M03-27-025", 連携解除のケース("025", "flag-off-025.csv", () => {
  expect.soft(規格の("025")?.スマレジ連携 ?? null, "スマレジ在庫が0件の商品のスマレジ連携フラグ（0 に更新される）").toBe(0);
}, [印の補い, 部門の補い]));

// ---- 033・034: 価格履歴（5つの手順。手順1で件数を記録） ----
function 価格履歴のケース(号: string, ファイル: string, 確かめる: (前: number, 後: number) => void) {
  return async (ctx: CaseCtx): Promise<void> => {
    supplement(印の補い); supplement(部門の補い); supplement(価格履歴の補い);
    const up = await signIn(ctx.page);
    const 規格ID = 作った商品の(号).規格ID;
    let 前 = 0; let 後 = 0;
    await ctx.step(1, async () => { 前 = 取込前の価格履歴(ctx.notes, 号); note(`DB: 規格の価格履歴の件数 ${前}`); });
    await ctx.step(2, async () => { await up.open(); });
    let x!: 取込の結果;
    await ctx.step(3, async () => { x = await 選んで押す(ctx.page, up, ファイル); });
    await ctx.step(4, async () => { await モーダルを確かめる(ctx.page); });
    await ctx.step(5, async () => {
      後 = db.価格履歴の件数(規格ID);
      const g = 規格の(号);
      note(`DB: 規格の価格履歴の件数 ${後}（取込の前 ${前}）・基準価格 ${g?.基準価格}・販売価格 ${g?.販売価格}・買取価格 ${g?.買取価格}・最後の履歴 ${JSON.stringify(db.価格履歴(規格ID).at(-1) ?? null)}`);
    });
    await ctx.expected(async () => {
      expect.soft(x.r !== null && x.r.sent, "取込の要求が送られた").toBe(true);
      確かめる(前, 後);
    });
  };
}
caseTest("IT-M03-27-033", 価格履歴のケース("033", "update-full-033.csv", (前, 後) => {
  expect.soft(後 - 前, "価格が変更された商品の価格履歴の増えた件数（登録される）").toBeGreaterThanOrEqual(1);
}));
caseTest("IT-M03-27-034", 価格履歴のケース("034", "unchanged-price-034.csv", (前, 後) => {
  expect.soft(後, `価格が変更されていない商品の価格履歴の件数（取込の前の ${前} 件から増えない）`).toBe(前);
}));

// ---- 054: 買取価格の境界（7つの手順） ----
caseTest("IT-M03-27-054", async (ctx) => {
  supplement(印の補い); supplement(部門の補い); supplement(履歴の補い);
  const up = await signIn(ctx.page);
  let x1!: 取込の結果; let x2!: 取込の結果;
  let 超過の履歴 = -1; let 超過のあとの買取価格: number | null = null; let 同額の履歴 = -1; let 同額のあとの買取価格: number | null = null;
  await ctx.step(1, async () => { await up.open(); });
  await ctx.step(2, async () => { x1 = await 選んで押す(ctx.page, up, "price-over-054.csv"); });
  await ctx.step(3, async () => { await モーダルを確かめる(ctx.page); });
  await ctx.step(4, async () => {
    超過の履歴 = グッズの取込履歴(ファイル名("price-over-054.csv"));
    超過のあとの買取価格 = 規格の("054")?.買取価格 ?? null;
    note(`取込履歴（${ファイル名("price-over-054.csv")}）${超過の履歴} 件・DB の買取価格 ${超過のあとの買取価格}`);
  });
  await ctx.step(5, async () => { await up.open(); x2 = await 選んで押す(ctx.page, up, "price-equal-054.csv"); });
  await ctx.step(6, async () => { await モーダルを確かめる(ctx.page); });
  await ctx.step(7, async () => {
    同額の履歴 = グッズの取込履歴(ファイル名("price-equal-054.csv"));
    同額のあとの買取価格 = 規格の("054")?.買取価格 ?? null;
    note(`取込履歴（${ファイル名("price-equal-054.csv")}）${同額の履歴} 件・DB の買取価格 ${同額のあとの買取価格}`);
  });
  await ctx.expected(async () => {
    expect.soft(x1.r !== null && x1.r.sent && x2.r !== null && x2.r.sent, "2つの取込の要求が送られた").toBe(true);
    expect.soft(超過の履歴, "買取価格が販売価格を1上回るファイルの取込履歴（増えない）").toBe(0);
    expect.soft(超過のあとの買取価格, "買取価格が販売価格を1上回るファイルのあとの買取価格（40 のまま）").toBe(40);
    expect.soft(同額の履歴, "買取価格と販売価格が同額のファイルの取込履歴（1件増える）").toBe(1);
    expect.soft(同額のあとの買取価格, "買取価格と販売価格が同額のファイルのあとの買取価格（100）").toBe(100);
  });
});

// ---- 067: 連携フラグ0の新規登録は送信されない（5つの手順） ----
caseTest("IT-M03-27-067", async (ctx) => {
  supplement(印の補い); supplement(履歴の補い);
  const up = await signIn(ctx.page);
  const コード = rc("M0327-067-CODE");
  let x!: 取込の結果; let 件数 = -1;
  await ctx.step(1, async () => {
    const 前 = db.送信記録の件数(コード);
    note(`取込の前に、スマレジへの送信記録のうち商品コード ${コード} に係るものが ${前} 件であることを確かめた`);
    if (前 !== 0) throw new Error(`取込の前に、商品コード ${コード} に係るスマレジへの送信記録が ${前} 件ある（0件のはず。前提不成立）`);
    await up.open();
  });
  await ctx.step(2, async () => { x = await 選んで押す(ctx.page, up, "m0327-067-linkoff.csv"); });
  await ctx.step(3, async () => { await モーダルを確かめる(ctx.page); });
  await ctx.step(4, async () => { await sleep(300_000); note("スマレジ連携の非同期処理のため5分待った"); });
  await ctx.step(5, async () => {
    件数 = db.送信記録の件数(コード);
    const g = 規格コードのグッズ(コード)[0];
    note(`スマレジへの送信記録のうち商品コード ${コード} に係るもの ${件数} 件（要求の本文に商品コードを含む API の呼出履歴）。登録された規格 ${g ? `規格ID ${g.規格ID}・スマレジ連携フラグ ${g.スマレジ連携}・基準価格 ${g.基準価格}・この規格のスマレジ連携の処理 ${db.商品の連携の処理の件数(g.規格ID)} 件` : "無い"}`);
  });
  await ctx.expected(async () => {
    expect.soft(x.r !== null && x.r.sent, "取込の要求が送られた").toBe(true);
    expect.soft(件数, `スマレジへの送信記録のうち商品コード ${コード} に係るもの`).toBe(0);
  });
});

// ---- 081: 連携フラグ1の新規登録（5つの手順） ----
caseTest("IT-M03-27-081", async (ctx) => {
  supplement(印の補い); supplement(部門の補い);
  supplement("「公開中の店舗と在庫場所の2組」は、開発環境では店舗が多数ある。在庫を作る店舗の範囲は ECCUBE_HARERUYA-3896 で 2026-11-12 に「開店店舗での作成で問題ない」と決まった"
    + "（カード商品CSV登録の IT-M03-26-014 も開店店舗で合格）ので、開店中の店舗それぞれ × 在庫場所2つ（EC-CUBE・スマレジ）に数量0の在庫があり、開店中でない店舗には在庫が無いことで読んだ");
  const up = await signIn(ctx.page);
  const コード = rc("M0327-CB081");
  let x!: 取込の結果;
  await ctx.step(1, async () => { await up.open(); });
  await ctx.step(2, async () => { x = await 選んで押す(ctx.page, up, "m0327-081-new.csv"); });
  await ctx.step(3, async () => { await モーダルを確かめる(ctx.page); });
  await ctx.step(4, async () => {
    const g = 規格コードのグッズ(コード);
    note(g.length ? `スマレジ連携の非同期処理: ${await 規格の処理を待つ(g[0].規格ID)}` : "規格が登録されていないので待たない");
  });
  let 規格: ReturnType<typeof 規格コードのグッズ> = []; let 在庫: db.在庫の行[] = []; let 履歴 = -1; let 開店中: string[] = [];
  await ctx.step(5, async () => {
    規格 = 規格コードのグッズ(コード);
    開店中 = db.開店中の店舗();
    if (規格[0]) { 在庫 = db.在庫の行(規格[0].規格ID); 履歴 = db.価格履歴の件数(規格[0].規格ID); }
    const 公開中 = db.公開中の店舗();
    note(`DB: 規格 ${規格.length} 件・基準価格 ${規格[0]?.基準価格}・販売価格 ${規格[0]?.販売価格}・買取価格 ${規格[0]?.買取価格}・スマレジ連携フラグ ${規格[0]?.スマレジ連携}・在庫の行 ${在庫.length} 行（数量0以外 ${在庫.filter((s) => s.在庫 !== 0).length} 行）・価格履歴 ${履歴} 件。公開中の店舗 ${公開中.length}・開店中の店舗 ${開店中.length}（公開中で開店中でない店舗 ${公開中.filter((s) => !開店中.includes(s)).join("・") || "なし"}／開店中で公開中でない店舗 ${開店中.filter((s) => !公開中.includes(s)).join("・") || "なし"}）`);
  });
  await ctx.expected(async () => {
    expect.soft(x.r !== null && x.r.sent, "取込の要求が送られた").toBe(true);
    expect.soft(規格.length, `商品コード ${コード} の規格の件数（1件登録される）`).toBe(1);
    expect.soft([規格[0]?.基準価格 ?? null, 規格[0]?.販売価格 ?? null, 規格[0]?.買取価格 ?? null], "基準価格・販売価格・買取価格（600・600・50）").toEqual([600, 600, 50]);
    expect.soft(規格[0]?.スマレジ連携 ?? null, "スマレジ連携フラグ（有効のまま）").toBe(1);
    const 足りない = 開店中.flatMap((s) => ["1", "2"].filter((l) => !在庫.some((r) => r.店舗ID === s && r.在庫場所 === l && r.在庫 === 0)).map((l) => `${s}-${l}`));
    expect.soft(足りない, "開店中の店舗（公開中の店舗の読み替え）と在庫場所の組のうち、数量0の在庫が作られていない組（無い）").toEqual([]);
    expect.soft([...new Set(在庫.map((r) => r.店舗ID).filter((s) => !開店中.includes(s)))], "開店中でない店舗に作られた在庫の店舗（無い）").toEqual([]);
    expect.soft(履歴, "価格履歴の件数（1件登録される）").toBe(1);
  });
});

// ---- 085・088・092: 連携フラグ1の既存商品の更新（5つの手順） ----
function 更新のケース(号: string, ファイル: string, 確かめる: (前: number, 後: number) => void, 補い: string[] = []) {
  return async (ctx: CaseCtx): Promise<void> => {
    supplement(印の補い); supplement(部門の補い); supplement(価格履歴の補い);
    for (const m of 補い) supplement(m);
    const up = await signIn(ctx.page);
    const 規格ID = 作った商品の(号).規格ID;
    const 前 = 取込前の価格履歴(ctx.notes, 号);
    note(`取込の前の価格履歴の件数 ${前}`);
    let x!: 取込の結果; let 後 = -1;
    await ctx.step(1, async () => { await up.open(); });
    await ctx.step(2, async () => { x = await 選んで押す(ctx.page, up, ファイル); });
    await ctx.step(3, async () => { await モーダルを確かめる(ctx.page); });
    await ctx.step(4, async () => { note(`スマレジ連携の非同期処理: ${await 規格の処理を待つ(規格ID)}`); });
    await ctx.step(5, async () => {
      後 = db.価格履歴の件数(規格ID);
      const g = 規格の(号);
      note(`DB: スマレジ連携フラグ ${g?.スマレジ連携}・セール ${g?.セール}・基準価格 ${g?.基準価格}・販売価格 ${g?.販売価格}・買取価格 ${g?.買取価格}・商品の公開状態 ${db.商品の公開状態(作った商品の(号).商品ID)}・価格履歴 ${後} 件（取込の前 ${前}）・店舗ID 1 の在庫 ${JSON.stringify(db.在庫の行(規格ID).filter((s) => s.店舗ID === "1"))}`);
    });
    await ctx.expected(async () => {
      expect.soft(x.r !== null && x.r.sent, "取込の要求が送られた").toBe(true);
      確かめる(前, 後);
    });
  };
}
caseTest("IT-M03-27-085", 更新のケース("085", "m0327-085-update.csv", (前, 後) => {
  const g = 規格の("085");
  expect.soft(g?.スマレジ連携 ?? null, "セール中で非公開に更新された規格のスマレジ連携フラグ（無効になる）").toBe(0);
  expect.soft([g?.基準価格 ?? null, g?.販売価格 ?? null, g?.買取価格 ?? null], "基準価格・販売価格・買取価格（200・150・40 のまま）").toEqual([200, 150, 40]);
  expect.soft(後, `価格履歴の件数（取込の前の ${前} 件から増えない）`).toBe(前);
}));
caseTest("IT-M03-27-088", 更新のケース("088", "m0327-088-update.csv", (前, 後) => {
  const g = 規格の("088");
  expect.soft(g?.スマレジ連携 ?? null, "スマレジに在庫がある規格のスマレジ連携フラグ（有効のまま）").toBe(1);
  expect.soft([g?.基準価格 ?? null, g?.販売価格 ?? null, g?.買取価格 ?? null], "基準価格・販売価格・買取価格（200・200・40 のまま）").toEqual([200, 200, 40]);
  expect.soft(後, `価格履歴の件数（取込の前の ${前} 件から増えない）`).toBe(前);
}, [スマレジ在庫の補い]));
caseTest("IT-M03-27-092", 更新のケース("092", "m0327-092-update.csv", (前, 後) => {
  const g = 規格の("092");
  expect.soft([g?.基準価格 ?? null, g?.販売価格 ?? null], "基準価格・販売価格（300 から 500 に更新される）").toEqual([500, 500]);
  expect.soft(g?.買取価格 ?? null, "買取価格（50 のまま）").toBe(50);
  expect.soft(g?.スマレジ連携 ?? null, "スマレジ連携フラグ（有効のまま）").toBe(1);
  const ec = db.在庫の行(作った商品の("092").規格ID).find((s) => s.店舗ID === "1" && s.在庫場所 === "1");
  expect.soft(ec?.在庫 ?? null, "EC-CUBE の在庫（店舗ID 1・在庫場所 EC-CUBE。2 のまま）").toBe(2);
  expect.soft(後 - 前, "価格履歴の増えた件数（1件登録される）").toBe(1);
}));
