/**
 * M05-09 納品書印刷 の 032（2026-12-04 足した。支店の受注は棚番で並べ替えない）。正本: cases/M05-09_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。記録: review/M05-09_progress_2026-11-11_dev.md の 12/04 の節。
 * 判定済みのケースの spec（m05-09.spec.ts・m05-09-b.spec.ts）の指紋を変えないよう、別のファイルにした。
 * 受注を選んで納品書を開く部品は m05-09-b.spec.ts の写し（店舗の欄を選べる）、行の位置の部品は m05-09.spec.ts の写し。
 * 支店の受注は、本店のフロントで注文した受注の店舗（受注と配送先）を試験支店（1574）に DB で書いて読み替える（seeds/m05-09.ts の SORT-SHELF-BR-032。001・015・045 と同じ）。
 * 新しいアプリの納品書（受注一覧から）は、受注の店舗が本店でないときに棚番の並べ替えをしない（DtbShippingStandbyRepository::generateDeliverySlips・SortProductTrait）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { SlipOrderListPage, 納品書のページ, 納品書を読む } from "../../pages/admin/m05_09_delivery_slips";
import { M0509_ADMIN, 作ったものの, 会員のメール } from "../../seeds/m05-09";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 受注のページ = (pages: 納品書のページ[], 注文番号: string) => pages.filter((p) => p.注文番号 === 注文番号);
const 全部の行 = (pages: 納品書のページ[]) => pages.flatMap((p) => p.明細);
const 本店 = "1", 試験支店 = "1574";

const 支店の補い = "シード表の「支店の受注」は、試験会員が本店のフロントで注文した受注の、受注と配送先の店舗を DB で試験支店（1574）にして読み替えた（E2E の行だけ）。手順1の検索では店舗の欄で本店と試験支店を選んだ";
const スマレジの補い = (名: string, 番号: string) => `シード表のスマレジの受注（${名}）は、試験会員がフロントで注文した受注のスマレジ取引IDを DB で印つきの値にして読み替えた（スマレジの取引通知で作られる受注は画面で作れない）。注文番号は画面が振った ${番号}（注文番号の欄は11文字までで「${名}」は入らない）`;
const ゲストの補い = (名: string, 番号: string) => `シード表のゲスト受注（${名}）は、試験会員がフロントで注文した受注から、DB で会員の紐付けを外して読み替えた（E2E の行だけ）。注文番号は画面が振った ${番号}`;

type 選び方 = (ctx: CaseCtx) => string[];
/** 呼び名（〔注文番号-…〕）か、シードが作った何件目の受注か */
const 呼び名で = (...names: string[]): 選び方 => (ctx) => names.map((n) => ctx.notes.get(n));
const 何件目 = (seed: string, ...i: number[]): 選び方 => () => i.map((k) => 作ったものの(seed).注文番号[k]);

/** 受注情報検索 一覧(検索結果)で受注を選んで納品書を開き、読む（手順1〜3） */
function 一覧から(検索語: string, 選ぶ: 選び方, check: (pages: 納品書のページ[], ctx: CaseCtx, 選んだ: string[]) => void | Promise<void>,
  opt: { 店舗?: string[]; 補い?: (string | (() => string))[]; 開始時?: (ctx: CaseCtx) => Promise<void>; 終了時?: (ctx: CaseCtx) => Promise<void> } = {}) {
  return async (ctx: CaseCtx): Promise<void> => {
    try { await 本体(ctx); } finally { if (opt.終了時) await opt.終了時(ctx); }
  };
  async function 本体(ctx: CaseCtx): Promise<void> {
    const { page, step, expected } = ctx;
    if (opt.開始時) await opt.開始時(ctx);
    await loginAdmin(page, M0509_ADMIN);
    const l = new SlipOrderListPage(page);
    let popup!: Page; let pages: 納品書のページ[] = [];
    const 選んだ = 選ぶ(ctx);
    await step(1, async () => {
      await l.会員の受注を出す(検索語, opt.店舗);
      note(`受注情報検索を、ケースの試験会員のメールアドレス（${検索語}）で絞り、全ての対応状況を選んで検索した${opt.店舗 ? `（店舗の欄は店舗ID ${opt.店舗.join("・")}）` : ""}（検索結果: ${(await l.結果の注文番号()).join("・")}）`);
    });
    await step(2, async () => { for (const n of 選んだ) await l.受注を選ぶ(n); });
    await step(3, async () => { popup = await l.納品書印刷を押す(); pages = await 納品書を読む(popup); note(`納品書の注文番号（ページごと）: ${pages.map((p) => `${p.注文番号}(${p.ページ})`).join("・") || "なし"}`); });
    await expected(async () => {
      for (const m of opt.補い ?? []) supplement(typeof m === "function" ? m() : m);
      expect.soft(popup.url(), "納品書印刷（日本語）の窓が開いた").toMatch(/\/order\/print\/delivery_slips\/ja/);
      await check(pages, ctx, 選んだ);
    });
  }
}

function 行の位置(pages: 納品書のページ[], コード: string[]): number[] {
  const names = 全部の行(pages).map((r) => r.商品名);
  note(`納品書の商品情報の行: ${names.join("・")}`);
  supplement("試験用のカードは印つきでカード詳細(登録)画面から作り、商品登録編集の「カード指定」で紐づけた。商品カテゴリの付け替えはしていない（並びはカード詳細で決まる。実ソース SortProductTrait）");
  return コード.map((c) => names.findIndex((n) => n.includes(rc(c))));
}

caseTest("IT-M05-09-032", 一覧から(会員のメール("032"), 呼び名で("〔注文番号-M0509-032〕"), (pages) => {
  supplement("棚番号は印つきで登録し、名前は入力チェックを通らないので DB で正本の名前（印つき）に書き換えた（031 と同じ）");
  const 位置 = 行の位置(pages, ["M0509-032-JP", "M0509-032-EN"]);
  expect.soft(pages.length, "納品書が出た").toBe(1);
  expect.soft(位置.every((i) => i >= 0), "商品情報の行に M0509-032-JP・M0509-032-EN がある").toBe(true);
  expect.soft(位置, "商品情報の行が棚番で並べ替えられず、言語日本語の M0509-032-JP→言語英語の M0509-032-EN の順").toEqual([...位置].sort((a, b) => a - b));
}, { 店舗: [試験支店], 補い: [支店の補い.replace("本店と試験支店", "試験支店")] }));
