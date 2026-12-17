/**
 * M04-28 送り状CSV出力の画面シード。正本: cases/M04-28_seed_data.tsv
 * 店舗・承認する管理者・在庫移動指示の作り方は M04-25 のシード（seeds/m04-25.ts）と同じものを使う。
 *
 * - S-M04-28-STORES: 東京店・大阪店。店舗は作らず（依頼者 2026-11-15 の禁止）、使い回す店舗の表（lib/store_create_ban.ts の 元からある店舗）の
 *   既存の店舗に店舗IDで読み替える（M04-24 と同じ。店舗の設定は書き換えない）。東京店は元からある店舗のうち住所2（番地）が入っている店舗（秋葉原店 ID 8 を先に）、
 *   大阪店は同じく住所2が入っている店舗（大阪の店舗 ID 5 を先に）。選ぶのは店舗の登録値を読んで決める（読むだけ）。
 *   正本の会社名・住所などの値とは違うので、送り状CSVの注文者・配送先の確認（004・005・010・011）は、読み替えた店舗の登録値と比べる（spec の冒頭）。
 * - S-M04-28-ADM: 「M04-28試験管理者」（ログインID m0428_admin）。所属店舗・デフォルト検索表示店舗は東京店、編集可能店舗は東京店・大阪店、
 *   権限は「システム管理者」。管理者ID 42890001 は画面が振るので指定できない（ケースの手順・期待結果には出てこない）。
 * - DATA-001・003〜007: 正本の作り方のとおり、基準価格3500（007 は 4500 も）の商品の東京店・EC-CUBEの在庫行を在庫検索一覧で選んで
 *   「在庫移動登録」→ ピック・出庫承認申請 → 出庫承認 → 在庫移動指示作成 → 移動指示リストIDを控える。在庫が足りないときは在庫編集で入庫して承認する。
 * - DP-DATA-009〜011: グッズ商品CSV登録 → 在庫変更CSV登録と承認 → 在庫移動CSV登録 → 出庫承認 → 在庫移動指示作成。
 * - DP-STORE-010・011、DP-MEMBER-010・011: 住所2が空の店舗（元からある店舗のうち住所2が空の店舗。010 は元店、011 は先店。東京店・大阪店とは別の店舗）と、
 *   その店舗の管理者2人（a は在庫管理を操作でき、b は承認用）。
 *
 * 正本の外で補ったもの（記録 e2e/review/M04-28_progress_2026-10-21.md の「シード・手順の解釈」）:
 * - 基準価格3500・4500の商品: シード表は「無ければ商品規格の登録画面で…登録する」とするが、商品登録画面は権限の設定で開けない（HANDOFF 3章）。
 *   グッズ商品CSV登録で、商品コード M0428-STD3500・M0428-STD4500（基準価格・販売価格 3500・4500）の商品を作る（あれば使う）。
 * - 承認者・承認用管理者（DATA-001〜007・DP-DATA-009）: シード表は「登録者とは別の、東京店を編集可能で承認権限を持つメンバー」を使うが
 *   作り方が無い。「M04-28東京店承認者」（システム管理者・読み替えた東京店に所属）を作る（あれば使う）。M04-25 の承認者とは店舗がずれるので共有しない。HANDOFF 4章の9 と同じ種類の補い。
 * - 007 の在庫: シード表は1件目の前に「在庫数が1未満なら1入庫」とするだけで、2件目（移動点数2）の前の入庫が無い。
 *   各在庫移動の前に、在庫が移動点数に足りなければ、足りない数だけ在庫編集で入庫して承認する。
 * - 在庫移動指示検索で行を見る・在庫移動指示IDを控える検索: 画面が必須にしている出庫元店舗・入庫先店舗も選ぶ（シード表は在庫移動IDだけ）。
 * - グッズ商品CSV登録をする人: シード表に指定の無いところは全権限の管理者（初期管理者）にした。在庫変更CSV・在庫編集の登録は、
 *   指定の無いところは M04-28試験管理者にした。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { InstructionRow } from "../pages/admin/m04_24_move_instruction";
import { openStockApprovalListForStore, searchStock, stockOf } from "../pages/admin/m04_24_stock_move";
import { 元からある店舗 } from "../lib/store_create_ban";
import { 店名を読む, 店舗の値, 読み替えの文 } from "../lib/store_pick";
import { registerStockEdit } from "../pages/admin/stock_edit";
import {
  Actor, buildInstruction, guard, ensureActor, ensureApprover, ensureGoods, Goods, stockInByCsv,
} from "./m04-25";

export const M0428_ADMIN: Account = { loginId: "m0428_admin", password: "Passw0rd!M0428" };
const M0428_ADMIN_ACTOR: Actor = { 名前: "M04-28試験管理者", account: M0428_ADMIN };

/** 承認する管理者（正本の外の補い。読み替えた東京店に所属） */
const M0428_APPROVER: Actor = { 名前: "M04-28東京店承認者", account: { loginId: "m0428-apr-tokyo", password: "Passw0rd!M0428apr" } };

type 割り当て = { 東京店: string; 大阪店: string; 元店010: string; 先店011: string };
let 割り当て済み: 割り当て | null = null;

/**
 * 使い回す店舗の表（元からある店舗）から、4つの役割（東京店・大阪店・住所2が空の元店・住所2が空の先店）に別々の店舗を当てる。
 * 店舗の登録値（住所2＝番地）を読んで決める（読むだけ。実行の中で1回）。合う店舗が無ければ、店舗を作らずに止める。
 */
function 店舗を割り当てる(): 割り当て {
  if (割り当て済み) return 割り当て済み;
  const ids = 元からある店舗.filter((s) => !s.本店).map((s) => s.id);
  const 住所2あり = (id: string) => ((店舗の値(id)["番地"] ?? "").trim() !== "");
  const pick = (役割: string, 先に: string[], 条件: (id: string) => boolean, 除く: string[]): string => {
    const found = [...先に, ...ids.filter((i) => !先に.includes(i))].find((i) => ids.includes(i) && !除く.includes(i) && 条件(i));
    if (!found) throw new Error(`店舗を作らない（依頼者 2026-11-15）: ${役割}に合う店舗が使い回す店舗の表に無い`);
    return found;
  };
  const 東京店 = pick("東京店（住所2が入っている店舗）", ["8"], 住所2あり, []);
  const 大阪店 = pick("大阪店（住所2が入っている店舗）", ["5"], 住所2あり, [東京店]);
  const 元店010 = pick("元店（住所2が空の店舗）", [], (i) => !住所2あり(i), [東京店, 大阪店]);
  const 先店011 = pick("先店（住所2が空の店舗）", ["6"], (i) => !住所2あり(i), [東京店, 大阪店, 元店010]);
  割り当て済み = { 東京店, 大阪店, 元店010, 先店011 };
  return 割り当て済み;
}

const 店名Of = (id: string): string => 店名を読む(id);

defineSeed("S-M04-28-STORES", async ({ notes, seed }) => {
  const a = 店舗を割り当てる();
  notes.set("〔店舗ID-M0428-共有A〕", a.東京店);
  notes.set("〔店舗ID-M0428-共有B〕", a.大阪店);
  reportSeedIssue(seed.シードID, 読み替えの文("東京店", { id: a.東京店, 店名: 店名Of(a.東京店) }, "会社名・住所などの値は読み替えた店舗の登録値になる（送り状CSVの確認は登録値と比べる）"));
  reportSeedIssue(seed.シードID, 読み替えの文("大阪店", { id: a.大阪店, 店名: 店名Of(a.大阪店) }, "会社名・住所などの値は読み替えた店舗の登録値になる（送り状CSVの確認は登録値と比べる）"));
});

defineSeed("S-M04-28-ADM", { needs: ["S-M04-28-STORES"] }, async ({ browser, notes }) => {
  const a = notes.get("〔店舗ID-M0428-共有A〕");
  const b = notes.get("〔店舗ID-M0428-共有B〕");
  await ensureActor(browser, M0428_ADMIN_ACTOR, { 所属店舗ID: a, 編集可能店舗ID: [a, b], email: "m0428_admin@example.test" });
});

// ---------------------------------------------------------------- DATA-001・003〜007

const STD: Record<"3500" | "4500", Goods> = {
  "3500": { 商品コード: "M0428-STD3500", 基準価格: 3500, 販売価格: 3500 },
  "4500": { 商品コード: "M0428-STD4500", 基準価格: 4500, 販売価格: 4500 },
};

/** 東京店・EC-CUBE の在庫が need 点以上あるようにする（足りなければ在庫編集で入庫し、承認者が承認する） */
async function ensureStockByEdit(browser: Browser, seedId: string, tokyo: string, code: string, need: number, approver: Actor): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const read = () => withAdminSession(browser, M0428_ADMIN, async (page) => {
    guard(page);
    const list = await searchStock(page, code, tokyo);
    return stockOf(list.row(code, 店名Of(tokyo), "EC-CUBE"));
  });
  const stock = await read();
  if (stock >= need) return;
  const add = need - stock;
  await withAdminSession(browser, M0428_ADMIN, async (page) => {
    guard(page);
    const list = await searchStock(page, code, tokyo);
    await list.openEdit(list.row(code, 店名Of(tokyo), "EC-CUBE"));
    await registerStockEdit(page, { changeType: "入庫/その他", reason: "M04-28試験用", quantity: String(add), purchasePrice: "100", approverName: approver.名前 },
      `${seedId}: 東京店の ${code} の在庫編集（入庫 ${add}）`, issue);
  });
  await withAdminSession(browser, approver.account, async (page) => {
    guard(page);
    const approvals = await openStockApprovalListForStore(page, tokyo);
    const rows = (await approvals.rowValues()).filter((r) => r.status === "未承認" && r.registrant === M0428_ADMIN_ACTOR.名前
      && r.shop.startsWith(店名Of(tokyo)) && r.changeType.endsWith("入庫/その他") && r.quantity === String(add));
    if (rows.length === 0) throw new Error(`${seedId}: 東京店の在庫編集（入庫 ${add}）の未承認の行が在庫編集承認一覧に無い`);
    if (rows.length > 1) issue(`東京店の在庫編集（入庫 ${add}）の未承認の行が${rows.length}件あり、一覧の先頭を承認した`);
    await approvals.approve([rows[0].id], `${seedId}: 東京店の在庫編集の承認`, issue);
  });
  const after = await read();
  if (after < need) throw new Error(`${seedId}: 入庫を承認したあとも東京店の ${code} の在庫が ${after}（${need} 点以上が要る）`);
}

/** 在庫移動指示検索の行がシード表の「…であることを見る」と合うか（違う点を返す） */
const rowCheck = (基準価格合計: number) => (row: InstructionRow): string[] => {
  const diff: string[] = [];
  if (Number(row.基準価格合計.replace(/[¥,\s]/g, "")) !== 基準価格合計) diff.push(`基準価格合計「${row.基準価格合計}」（シード表は ${基準価格合計}）`);
  if (row.送り状No !== "") diff.push(`送状No.「${row.送り状No}」（シード表は空）`);
  if (row.発送状況 !== "未") diff.push(`発送状況「${row.発送状況}」（シード表は「未」）`);
  return diff;
};

/** 基準価格 std の商品を東京店→大阪店へ qty 点移動する在庫移動指示を1件作る（在庫検索一覧から） */
async function stdInstruction(ctx: SeedCtx, std: "3500" | "4500", qty: number, k: string): Promise<void> {
  const { browser, notes, seed } = ctx;
  const seedId = seed.シードID;
  if (!seed.投入方法.includes(`基準価格(円)が${std}の商品を用意する`)) throw new Error(`${seedId}: シード表に「基準価格(円)が${std}の商品」が無い`);
  const tokyo = notes.get("〔店舗ID-M0428-共有A〕");
  const osaka = notes.get("〔店舗ID-M0428-共有B〕");
  const approver = await ensureApprover(browser, M0428_APPROVER, tokyo);
  reportSeedIssue(seedId, `基準価格${std}の商品は、商品登録画面が開けないので、グッズ商品CSV登録で商品コード ${STD[std].商品コード} の商品を作って（あれば使って）用意した`);
  await ensureGoods(browser, SETUP_ADMIN, seedId, [STD[std]]);
  await ensureStockByEdit(browser, seedId, tokyo, STD[std].商品コード, qty, approver);
  await buildInstruction(ctx, {
    出庫元: { 店舗ID: tokyo, 店名: 店名Of(tokyo) }, 入庫先: { 店舗ID: osaka }, operator: M0428_ADMIN_ACTOR, approver,
    moves: [{ 方法: "list", 行: [{ 商品コード: STD[std].商品コード, 移動点数: qty }], 呼び名: `〔在庫移動ID-M0428-${k}〕` }],
    呼び名: `〔移動指示ID-M0428-${k}〕`, 確かめる行: rowCheck(Number(std) * qty),
  });
}

const DATA_NEEDS = ["S-M04-28-ADM", "S-M04-28-STORES"];
defineSeed("S-M04-28-DATA-001", { needs: DATA_NEEDS }, (ctx) => stdInstruction(ctx, "3500", 1, "001"));
defineSeed("S-M04-28-DATA-003", { needs: DATA_NEEDS }, (ctx) => stdInstruction(ctx, "3500", 1, "003"));
defineSeed("S-M04-28-DATA-004", { needs: DATA_NEEDS }, (ctx) => stdInstruction(ctx, "3500", 1, "004"));
defineSeed("S-M04-28-DATA-005", { needs: DATA_NEEDS }, (ctx) => stdInstruction(ctx, "3500", 1, "005"));
defineSeed("S-M04-28-DATA-006", { needs: DATA_NEEDS }, (ctx) => stdInstruction(ctx, "3500", 1, "006"));
defineSeed("S-M04-28-DATA-007", { needs: DATA_NEEDS }, async (ctx) => {
  // 在庫移動指示は在庫移動1件ごとに別々に作る（A: 3500×1、B: 3500×2、C: 4500×2）
  await stdInstruction(ctx, "3500", 1, "007A");
  await stdInstruction(ctx, "3500", 2, "007B");
  await stdInstruction(ctx, "4500", 2, "007C");
});

// ---------------------------------------------------------------- DP-DATA-009

defineSeed("S-M04-28-DP-DATA-009", { needs: DATA_NEEDS }, async (ctx) => {
  const { browser, notes, seed } = ctx;
  const tokyo = notes.get("〔店舗ID-M0428-共有A〕");
  const osaka = notes.get("〔店舗ID-M0428-共有B〕");
  const goods: Goods[] = [
    { 商品コード: "M0428-009-G1", 基準価格: 3500, 販売価格: 3500 },
    { 商品コード: "M0428-009-G2", 基準価格: 1200, 販売価格: 1200 },
    { 商品コード: "M0428-009-G3", 基準価格: 800, 販売価格: 800 },
    { 商品コード: "M0428-009-G4", 基準価格: 2500, 販売価格: 2500 },
  ];
  for (const g of goods) if (!seed.投入方法.includes(`「${g.商品コード}」は基準価格${g.基準価格}`)) throw new Error(`${seed.シードID}: シード表の ${g.商品コード} の基準価格がテストの値と違う`);
  const approver = await ensureApprover(browser, M0428_APPROVER, tokyo);
  await ensureGoods(browser, M0428_ADMIN, seed.シードID, goods);
  await stockInByCsv(browser, seed.シードID, { registrant: M0428_ADMIN_ACTOR, approver, 店舗ID: tokyo, 店名: 店名Of(tokyo), 行: goods.map((g) => ({ 商品コード: g.商品コード, 在庫増減数: 1, 仕入単価: 100 })) });
  await buildInstruction(ctx, {
    出庫元: { 店舗ID: tokyo, 店名: 店名Of(tokyo) }, 入庫先: { 店舗ID: osaka }, operator: M0428_ADMIN_ACTOR, approver,
    moves: [
      { 方法: "csv", 行: [{ 商品コード: goods[0].商品コード, 移動点数: 1 }, { 商品コード: goods[1].商品コード, 移動点数: 1 }], 呼び名: "〔在庫移動ID-M0428-009A〕" },
      { 方法: "csv", 行: [{ 商品コード: goods[2].商品コード, 移動点数: 1 }, { 商品コード: goods[3].商品コード, 移動点数: 1 }], 呼び名: "〔在庫移動ID-M0428-009B〕" },
    ],
    呼び名: "〔移動指示ID-M0428-009〕",
  });
});

// ---------------------------------------------------------------- 010・011（店舗を足すケース）

export const M0428_010_A: Actor = { 名前: "m0428-010-a", account: { loginId: "m0428-010-a", password: "Passw0rd-M0428010" } };
const M0428_010_B: Actor = { 名前: "m0428-010-b", account: { loginId: "m0428-010-b", password: "Passw0rd-M0428010" } };
export const M0428_011_A: Actor = { 名前: "m0428-011-a", account: { loginId: "m0428-011-a", password: "Passw0rd-M0428011" } };
const M0428_011_B: Actor = { 名前: "m0428-011-b", account: { loginId: "m0428-011-b", password: "Passw0rd-M0428011" } };

defineSeed("S-M04-28-DP-STORE-010", async ({ notes, seed }) => {
  const id = 店舗を割り当てる().元店010;
  notes.set("〔店舗ID-M0428-010〕", id);
  reportSeedIssue(seed.シードID, 読み替えの文("元店M0428-010", { id, 店名: 店名Of(id) }, "住所2が空の店舗として、元からある店舗のうち住所2が空の店舗を使った（会社名・住所などは読み替えた店舗の登録値）"));
});
defineSeed("S-M04-28-DP-STORE-011", async ({ notes, seed }) => {
  const id = 店舗を割り当てる().先店011;
  notes.set("〔店舗ID-M0428-011〕", id);
  reportSeedIssue(seed.シードID, 読み替えの文("先店M0428-011", { id, 店名: 店名Of(id) }, "住所2が空の店舗として、元からある店舗のうち住所2が空の店舗を使った（会社名・住所などは読み替えた店舗の登録値）"));
});

defineSeed("S-M04-28-DP-MEMBER-010", { needs: ["S-M04-28-DP-STORE-010", "S-M04-28-STORES"] }, async ({ browser, notes }) => {
  const s = notes.get("〔店舗ID-M0428-010〕");
  const b = notes.get("〔店舗ID-M0428-共有B〕");
  await ensureActor(browser, M0428_010_A, { 所属店舗ID: s, 編集可能店舗ID: [s, b], email: "dpm0428-010-a@example.test" });
  await ensureActor(browser, M0428_010_B, { 所属店舗ID: s, 編集可能店舗ID: [s], email: "dpm0428-010-b@example.test" });
});
defineSeed("S-M04-28-DP-MEMBER-011", { needs: ["S-M04-28-DP-STORE-011", "S-M04-28-STORES"] }, async ({ browser, notes }) => {
  const s = notes.get("〔店舗ID-M0428-011〕");
  const a = notes.get("〔店舗ID-M0428-共有A〕");
  await ensureActor(browser, M0428_011_A, { 所属店舗ID: a, 編集可能店舗ID: [s, a], email: "dpm0428-011-a@example.test" });
  await ensureActor(browser, M0428_011_B, { 所属店舗ID: a, 編集可能店舗ID: [a], email: "dpm0428-011-b@example.test" });
});

defineSeed("S-M04-28-DP-DATA-010", { needs: ["S-M04-28-DP-MEMBER-010", "S-M04-28-DP-STORE-010", "S-M04-28-STORES"] }, async (ctx) => {
  const { browser, notes, seed } = ctx;
  const from = notes.get("〔店舗ID-M0428-010〕");
  const to = notes.get("〔店舗ID-M0428-共有B〕");
  const g: Goods = { 商品コード: "M0428-010-G1", 基準価格: 3500, 販売価格: 3500 };
  if (!seed.投入方法.includes("商品コード「M0428-010-G1」・基準価格3500")) throw new Error(`${seed.シードID}: シード表の商品・基準価格がテストの値と違う`);
  await ensureGoods(browser, M0428_010_A.account, seed.シードID, [g]);
  await stockInByCsv(browser, seed.シードID, { registrant: M0428_010_A, approver: M0428_010_B, 店舗ID: from, 店名: 店名Of(from), 行: [{ 商品コード: g.商品コード, 在庫増減数: 1, 仕入単価: 100 }] });
  await buildInstruction(ctx, {
    出庫元: { 店舗ID: from, 店名: 店名Of(from) }, 入庫先: { 店舗ID: to }, operator: M0428_010_A, approver: M0428_010_B,
    moves: [{ 方法: "csv", 行: [{ 商品コード: g.商品コード, 移動点数: 1 }], 呼び名: "〔在庫移動ID-M0428-010〕" }],
    呼び名: "〔移動指示ID-M0428-010〕",
  });
});

defineSeed("S-M04-28-DP-DATA-011", { needs: ["S-M04-28-DP-MEMBER-011", "S-M04-28-DP-STORE-011", "S-M04-28-STORES"] }, async (ctx) => {
  const { browser, notes, seed } = ctx;
  const from = notes.get("〔店舗ID-M0428-共有A〕");
  const to = notes.get("〔店舗ID-M0428-011〕");
  const g: Goods = { 商品コード: "M0428-011-G1", 基準価格: 3500, 販売価格: 3500 };
  if (!seed.投入方法.includes("商品コード「M0428-011-G1」・基準価格3500")) throw new Error(`${seed.シードID}: シード表の商品・基準価格がテストの値と違う`);
  await ensureGoods(browser, M0428_011_A.account, seed.シードID, [g]);
  await stockInByCsv(browser, seed.シードID, { registrant: M0428_011_A, approver: M0428_011_B, 店舗ID: from, 店名: 店名Of(from), 行: [{ 商品コード: g.商品コード, 在庫増減数: 1, 仕入単価: 100 }] });
  await buildInstruction(ctx, {
    出庫元: { 店舗ID: from, 店名: 店名Of(from) }, 入庫先: { 店舗ID: to }, operator: M0428_011_A, approver: M0428_011_B,
    moves: [{ 方法: "csv", 行: [{ 商品コード: g.商品コード, 移動点数: 1 }], 呼び名: "〔在庫移動ID-M0428-011〕" }],
    呼び名: "〔移動指示ID-M0428-011〕",
  });
});
