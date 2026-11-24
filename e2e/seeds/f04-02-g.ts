/**
 * F04-02 の見直しで書くケース（011・013・023・024・039・047・048・060・074〜076・082・086・102・133・137）のシード。正本: cases/F04-02_seed_data.tsv
 *
 * 型は seeds/f04-02.ts・f04-02-branch.ts と同じ（会員登録 → 管理画面で会員IDを控える → お届け先・ポイント・住所3を足す → 商品を作って入庫 →
 * フロントでカートに入れてご注文方法指定画面を開き、配送先・配送方法・支払方法・使用ポイントを選ぶ → 受注情報検索で受注IDを控える）。
 *
 * シードでの解釈:
 * - 配送方法・支払方法の表示・手数料・利用条件は共有の設定。書き換えず、必要な状態が成り立っていることをDBの参照で確かめ、成り立たなければシードを止める
 *   （環境の問題として未判定になる。期待結果を弱めない）。
 * - 011「注文者住所3=Suite 402」は、会員情報編集画面で会員の住所3に入れる。「選択配送先住所3=Dock 7」は、お届け先（海外）の住所3に入れる。
 * - 039「国内住所」「海外住所」は、会員のお届け先の配送先名称として足す（国内は東京都渋谷区、海外はUnited States）。
 * - 133「税込1400円」は、販売価格1273円（税込1400円）の商品で作る。
 * - 074〜076・102 の保有ポイントは、管理画面のポイント付与で作る。使用ポイントは、ご注文方法指定画面で「ポイントを使う」にして入れ、
 *   再読み込み後も入力値が残ることを確かめる。
 * - 決め打ちの商品コード・会員のメール前半には実行ごとの印を付ける（依頼者決定 2026-10-28）。
 */
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { 処理中受注ID一覧, 支払方法の利用条件, 表示中の支払方法名, 表示中の配送方法名 } from "../db/f04_02";
import { 配送方法の支払方法名 } from "../db/f04_02_b";
import { Notes } from "../lib/notes";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import {
  F04大阪承認者, F04大阪登録者, 会員のお届け先を足す, 会員を登録して待つ, 処理中の受注IDを読む, 商品を作って入庫する, 大阪の店名, 大阪の店舗ページ, 大阪の管理者を用意する, 配送先の定め, 本店の店名,
} from "../pages/admin/f04_setup";
import { addToCart, clearCart, frontLogin } from "../pages/admin/m04_19_order_shortage";
import { ポイントを付与する, 会員IDを一覧から読む, 会員の住所3を登録する } from "../pages/admin/m05_11_order_edit";
import { 支払方法を選ぶ, 配送方法を選ぶ, 使用ポイントの値, 使用ポイントを入れる } from "../pages/front/f04_02_choice";
import { ShoppingPage, カートに入れる } from "../pages/front/f04_shopping";
import { FrontMember } from "../pages/front/member_entry";

const PASSWORD = "Passw0rd!F0402";

export type G状態 = { 会員: FrontMember; 会員ID: string; 受注ID: string; 商品ID: string; 商品コード: string; 店舗ページ: string };
const built = new Map<string, G状態>();
export function G状態の(seedId: string): G状態 {
  const s = built.get(seedId);
  if (!s) throw new Error(`${seedId} はまだ作っていない`);
  return s;
}

type 作り方 = {
  メール: string;
  商品コード: string;
  価格?: string;
  店舗?: "本店" | "大阪";
  お届け先?: 配送先の定め[];
  会員住所3?: string;
  ポイント?: number;
  /** カートに入れたあと、ご注文方法指定画面を開く（購入処理中の受注ができる）。開いたあとに選ぶもの */
  開く?: { お届け先?: string; 配送方法?: string; 支払方法?: string; 使用ポイント?: number };
  前提配送?: string[];
  前提支払?: string[];
  前提紐付け?: { 配送方法: string; 支払方法: string[] }[];
  /** 利用条件が下限0・上限なし、手数料0であること（支払方法の名称） */
  前提条件なし?: string[];
};

export const 勤務先の国内 = (配送先名称: string): 配送先の定め => ({
  配送先名称, 国: "Japan", 郵便番号: "1500001", 都道府県: "東京都", 住所1: "渋谷区神宮前", 住所2: "2-2", 住所3: "第3ビル", 姓: "晴", 名: "太郎", 電話: "0311112222",
});
export const 海外のお届け先 = (配送先名称: string, 住所3?: string): 配送先の定め => ({
  配送先名称, 国: "United States", 海外郵便番号: "10001", 住所1: "Main Street 1", 住所2: "New York", 住所3, 姓: "Taro", 名: "Hare", 電話: "0311112222",
});

async function 作る({ browser, seed, notes }: SeedCtx, a: 作り方): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 配送 = 表示中の配送方法名(); const 支払 = 表示中の支払方法名();
  for (const n of a.前提配送 ?? []) if (!配送.includes(n)) throw new Error(`配送方法「${n}」が表示中でない。シード表は表示にする（共有の設定の書き換え）と定めるが、書き換えていない`);
  for (const n of a.前提支払 ?? []) if (!支払.includes(n)) throw new Error(`支払方法「${n}」が表示中でない。シード表は表示にする（共有の設定の書き換え）と定めるが、書き換えていない`);
  for (const k of a.前提紐付け ?? []) {
    const have = 配送方法の支払方法名(k.配送方法);
    for (const p of k.支払方法) if (!have.includes(p)) throw new Error(`配送方法「${k.配送方法}」に支払方法「${p}」が紐付いていない。シード表は紐付けると定めるが、書き換えていない`);
  }
  for (const n of a.前提条件なし ?? []) {
    const rows = 支払方法の利用条件(n);
    if (rows.length === 0) throw new Error(`支払方法「${n}」が表示中でない`);
    if (!rows.some((r) => (r.下限 === "" || Number(r.下限) === 0) && r.上限 === "" )) {
      throw new Error(`支払方法「${n}」の利用条件が下限0・上限なしでない（${rows.map((r) => `${r.下限 || "なし"}〜${r.上限 || "なし"}`).join("、")}）。シード表は条件を揃える（共有の設定の書き換え）と定めるが、書き換えていない`);
    }
  }
  if ((a.前提配送?.length ?? 0) + (a.前提支払?.length ?? 0) + (a.前提紐付け?.length ?? 0) + (a.前提条件なし?.length ?? 0) > 0) {
    issue("共有の設定（配送方法・支払方法の表示・紐付け・利用条件）は、必要な状態がすでに成り立っていることをDBの参照で確かめ、書き換えていない");
  }
  const 支店 = a.店舗 === "大阪";
  const base = 支店 ? 大阪の店舗ページ : "";
  const shop = 支店 ? 大阪の店名 : await 本店の店名(browser);
  if (支店) await 大阪の管理者を用意する(browser);
  const m: FrontMember = { 姓: "試験", 名: "太郎", セイ: "シケン", メイ: "タロウ", メール: `${rc(a.メール)}@example.com`, パスワード: PASSWORD };
  await 会員を登録して待つ(browser, m);
  const 会員ID = await withAdminSession(browser, SETUP_ADMIN, (page) => 会員IDを一覧から読む(page, m.メール));
  if (a.ポイント) await withAdminSession(browser, SETUP_ADMIN, (page) => ポイントを付与する(page, 会員ID, a.ポイント!));
  if (a.会員住所3) await withAdminSession(browser, SETUP_ADMIN, (page) => 会員の住所3を登録する(page, 会員ID, a.会員住所3!));
  if (a.お届け先?.length) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      for (const d of a.お届け先!) await 会員のお届け先を足す(page, 会員ID, d, seed.シードID);
    });
  }
  const [商品] = await 商品を作って入庫する(browser, seed.シードID, [{ 商品コード: rc(a.商品コード), 商品名: rc(`${a.商品コード}-商品`), 価格: a.価格 ?? "1000" }], issue,
    支店 ? { 店舗名: 大阪の店名, 登録者: F04大阪登録者, 承認者: F04大阪承認者 } : {});
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  let 受注ID = "";
  try {
    await hideDebugToolbar(context);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await frontLogin(page, m);
    await clearCart(page, () => undefined);
    if (base === "") await addToCart(page, 商品.productId, 1, `${seed.シードID}: 商品をカートに入れる`);
    else await カートに入れる(page, base, 商品.productId, 1, `${seed.シードID}: 商品をカートに入れる`);
    if (a.開く) {
      const sp = new ShoppingPage(page);
      await sp.買い物かごから開く(base);
      if (a.開く.お届け先) await sp.お届け先を選ぶ(a.開く.お届け先);
      if (a.開く.配送方法) await 配送方法を選ぶ(page, a.開く.配送方法);
      if (a.開く.支払方法) await 支払方法を選ぶ(page, a.開く.支払方法);
      if (a.開く.使用ポイント !== undefined) {
        await 使用ポイントを入れる(page, a.開く.使用ポイント);
        const v = await 使用ポイントの値(page);
        if (Number(v) !== a.開く.使用ポイント) throw new Error(`${seed.シードID}: 使用ポイント ${a.開く.使用ポイント} を入れたが、再読み込み後の入力値が ${v}`);
      }
    }
  } finally {
    await context.close();
  }
  if (a.開く) {
    受注ID = await withAdminSession(browser, SETUP_ADMIN, (page) => 処理中の受注IDを読む(page, m.メール, shop, seed.シードID));
    if (!処理中受注ID一覧(会員ID).includes(受注ID)) throw new Error(`${seed.シードID}: 見つけた受注 ${受注ID} が会員の購入処理中の受注に無い`);
  }
  for (const l of Notes.labelsIn(seed["状態・属性"] + seed.投入方法)) {
    if (l.includes("…")) continue;
    if (l.includes("会員ID")) notes.set(l, 会員ID);
    else if (l.includes("受注ID")) {
      if (!受注ID) throw new Error(`${l} を控える受注が無い`);
      notes.set(l, 受注ID);
    }
  }
  built.set(seed.シードID, { 会員: m, 会員ID, 受注ID, 商品ID: 商品.productId, 商品コード: 商品.商品コード, 店舗ページ: base });
}

const 海外EMS = [{ 配送方法: "EMS", 支払方法: ["銀行振込"] }];
const 支店店頭 = ["店頭支払"];

defineSeed("S-F04-02-OVERSEAS-011", (c) => 作る(c, {
  メール: "f0402-011", 商品コード: "F0402-OVERSEAS-P-011", 会員住所3: "Suite 402", お届け先: [海外のお届け先("海外倉庫", "Dock 7")],
  開く: { お届け先: "海外倉庫", 配送方法: "EMS", 支払方法: "銀行振込" }, 前提紐付け: 海外EMS,
}));
defineSeed("S-F04-02-OVERSEAS-024", (c) => 作る(c, {
  メール: "f0402-024", 商品コード: "F0402-OVERSEAS-P-024", お届け先: [海外のお届け先("海外倉庫")], 開く: { お届け先: "海外倉庫" },
}));
defineSeed("S-F04-02-AUTO-ADDRESS-039", (c) => 作る(c, {
  メール: "f0402-039", 商品コード: "F0402-AUTO-ADDRESS-P-039", お届け先: [勤務先の国内("国内住所"), 海外のお届け先("海外住所")],
  開く: { お届け先: "海外住所", 配送方法: "EMS" }, 前提配送: ["EMS", "ゆうパック"],
}));
for (const n of ["013", "023", "047"]) {
  defineSeed(`S-F04-02-BRANCH-${n}`, (c) => 作る(c, { メール: `f0402-${n}`, 商品コード: `F0402-BRANCH-P-${n}`, 店舗: "大阪", 開く: {}, 前提支払: 支店店頭 }));
}
defineSeed("S-F04-02-EC-048", (c) => 作る(c, {
  メール: "f0402-048", 商品コード: "F0402-A-048", 開く: {},
  前提支払: ["コンビニ決済", "クレジットカード決済", "郵便振替", "銀行振込", "店頭支払", "代金引換"],
}));
defineSeed("S-F04-02-EC-060", async (c) => {
  const 郵便 = 支払方法の利用条件("郵便振替");
  if (!郵便.some((r) => Number(r.手数料) === 100)) throw new Error(`郵便振替の手数料が100円でない（${郵便.map((r) => r.手数料).join("、") || "表示中でない"}）。シード表は100円にする（共有の設定の書き換え）と定めるが、書き換えていない`);
  await 作る(c, { メール: "f0402-060", 商品コード: "F0402-A-060", 開く: { 支払方法: "銀行振込" }, 前提支払: ["銀行振込", "郵便振替"] });
});
for (const n of ["074", "075", "076"]) {
  defineSeed(`S-F04-02-SUCCESS-${n}`, (c) => 作る(c, {
    メール: `f0402-${n}`, 商品コード: `F0402-SUCCESS-${n}`, ポイント: 1000, 開く: { 支払方法: "銀行振込", 使用ポイント: 100 }, 前提支払: ["銀行振込"],
  }));
}
defineSeed("S-F04-02-POINT-ALL-102", (c) => 作る(c, {
  メール: "f0402-102", 商品コード: "F0402-102-PROD", 価格: "1500", ポイント: 1000, 開く: { 支払方法: "銀行振込", 使用ポイント: 1000 }, 前提支払: ["銀行振込"],
}));
defineSeed("S-F04-02-PICKUP-HIDE-082", (c) => 作る(c, {
  メール: "f0402-082", 商品コード: "F0402-082-PROD", お届け先: [勤務先の国内("勤務先")], 開く: { お届け先: "勤務先", 配送方法: "ゆうパケット" },
  前提配送: ["ゆうパケット", "店頭受取", "スムーズ店頭受取"],
}));
defineSeed("S-F04-02-SAMEDAY-HIDE-086", (c) => 作る(c, {
  メール: "f0402-086", 商品コード: "F0402-086-PROD", 開く: { 配送方法: "ゆうパケット" }, 前提配送: ["ゆうパケット", "ゆうパック"],
}));
defineSeed("S-F04-02-CBPAYIN-133", (c) => 作る(c, {
  メール: "f0402-133", 商品コード: "F0402-CB133-P", 価格: "1273",
  前提支払: ["コンビニ決済", "クレジットカード決済", "郵便振替", "銀行振込", "店頭支払", "代金引換"],
  前提条件なし: ["コンビニ決済", "クレジットカード決済", "郵便振替", "銀行振込", "店頭支払", "代金引換"],
  前提紐付け: [{ 配送方法: "ゆうパック", 支払方法: ["コンビニ決済", "クレジットカード決済", "郵便振替", "銀行振込", "店頭支払", "代金引換"] }],
}));
defineSeed("S-F04-02-CBBRANCHRNG-137", (c) => 作る(c, {
  メール: "f0402-137", 商品コード: "F0402-CB137-P", 店舗: "大阪", ポイント: 1000, 前提支払: 支店店頭, 前提条件なし: 支店店頭,
}));
