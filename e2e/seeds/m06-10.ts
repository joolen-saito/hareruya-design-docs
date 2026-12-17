/**
 * M06-10 戻しリストCSV出力（店頭買取）の画面シード。正本: cases/M06-10_seed_data.tsv
 *
 * 部品と考え方は seeds/m06-11.ts（戻しリストPDF）と同じ。印つきのデータは画面で作り、共有の設定・マスタは書き換えない。
 *
 * シード表からの読み替え（各シードの報告にも出る）:
 * - 店舗: 「本店（店舗ID 1）」の閾値 100/500/1000 は共有の設定なので書き換えない。印のある試験用の店舗「M06-10試験店舗（本店相当）」を画面（店舗登録）で作り、
 *   閾値を 100/500/1000 にして代わりに使う。「支店A（店舗ID 13）」は、閾値 200/700/1200 の試験用の店舗「M06-10試験支店A」で代える。
 *   棚番号は本店（店舗ID 1）の買取だけ出る仕様のため、棚番号を確かめるケースは実装していない。
 * - 商品: カード商品CSV登録（カード詳細を指定）で作る（グッズ商品CSV登録は使わない: ECCUBE_HARERUYA-3966）。サプライ品は作らない。
 *   商品名・カード名・略称タグは実行の印つき。
 * - 買取: フロントの店頭買取査定申込 → 管理画面で入庫待ち → 実在庫情報の編集から商品を足す。査定IDは申込完了画面の値を控える
 *   （シード表の「M0610-001-002」などの決め打ちの査定IDは画面が振るので使えない。呼び名〔査定ID-M0610-001-002〕で控える）。
 *   買取申込日時は設定しない。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { reportSeedIssue } from "../lib/seeds";
import { rc } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { defineSeed } from "./current_seed";
import { 申込を行う, 査定IDを読む, 申込者の } from "./m06-common";
import { サプライ品を登録する } from "../pages/admin/m07_supply";
import { 規格を整える, カードを登録する, 実在庫に商品を追加する, 略称タグを登録する } from "../pages/admin/m06_11_setup";
import { カード商品CSVの公開の値, カード商品CSVの見出し, カード商品CSVを登録する, 商品名で商品IDを読む, 商品規格一覧を読む, 単体カード配下のカテゴリID, 登録済みの割引率ID } from "../pages/admin/f05_04_products";
import { readExistingSellGroupName } from "../pages/admin/m03_01_goods_csv";
import { readLanguageIds } from "../pages/admin/m03_23_seed_products";
import { 商品をカードにする, マスタを読む, 棚番号を読む } from "../pages/admin/m07_09_card";
import { 本店の基本設定を控えて書き換える } from "./shop-restore";
import { 査定申込日時を設定する, 申込者を覚える } from "../db/m06_01";
import { ensureMemberByStoreIdsFix as ensureMemberByStoreIds } from "../pages/admin/m04_24_member";
import { ensureStoreWithThresholds } from "../pages/admin/m04_25_move_chain";
import { 使い回す店舗の入力 } from "../pages/admin/m04_24_store";
import { OtcDetailPage, OtcListPage } from "../pages/admin/m06_otc_list";
import { ensureCardset } from "../pages/admin/product_masters";

export const M0610_ADMIN: Account = { loginId: "m0610_admin", password: "Passw0rd!M0610" };

export type 店キー = "main" | "branch" | "honten";
/** 本店（店舗ID 1）を操作できる管理者（005・014・015・017 が使う。棚番号は本店の買取だけに出る仕様。2026-11-26 に足した） */
export const M0610_HONTEN_ADMIN: Account = { loginId: "m0610_honten_admin", password: "Passw0rd!M0610H" };
/**
 * 店舗は作らない（依頼者 2026-11-15「店舗は作るのもう禁止」）。本店相当・支店Aは、使い回す E2E の店舗（本店相当=店舗ID 5006・支店A=店舗ID 5007）で表し、
 * 高額商品閾値は、ケースの間だけ求める値に書き換えて、ケースの終わりに元へ戻す（pages/admin/store_setting_restore.ts）。書き換えるので、このシードを使うケースは solo_cases.tsv の一人で流す回に回す。
 */
const 店の定義 = {
  main: { 入力: 使い回す店舗の入力("5006", "M06-10試験店舗（本店相当）"), 閾値: ["100", "500", "1000"] as [string, string, string] },
  branch: { 入力: 使い回す店舗の入力("5007", "M06-10試験支店A"), 閾値: ["200", "700", "1200"] as [string, string, string] },
  // 本店（店舗ID 1）。棚番号を出すのは本店の買取だけなので、005・014・015・017 は本店そのもので確かめる。高額商品閾値は店舗基本設定にあり、ケースの間だけ 100/500/1000 にして、ケースの終わりに基盤が元へ戻す
  honten: { 入力: 使い回す店舗の入力("1", "本店"), 閾値: ["100", "500", "1000"] as [string, string, string] },
};
const 支店URLの = (k: 店キー): string => 店の定義[k].入力.支店URL;

async function 店舗を用意する(browser: Browser, k: 店キー, issue: (m: string) => void, 閾値を書き換える = true, 本店の閾値?: [string, string, string]): Promise<string> {
  if (k === "honten") {
    // 本店（店舗ID 1）の高額商品閾値は店舗基本設定の項目。書き換える前の全項目を控え、基盤がケースの終わりに画面で元へ戻して確かめる（共有の設定の書き換え。1本だけで流す回に回す）
    if (閾値を書き換える) {
      const t = 本店の閾値 ?? 店の定義.honten.閾値;
      await 本店の基本設定を控えて書き換える(browser, "S-M06-10-HONTEN", { 高額商品閾値1: t[0], 高額商品閾値2: t[1], 高額商品閾値3: t[2] }, false);
      issue(`本店（店舗ID 1）の高額商品閾値1〜3を、店舗基本設定で ${t.join("・")} にした。書き換える前の全項目の値を控えてあり、ケースの終わりに基盤が画面で元の値へ戻して確かめる`);
    }
    return "1";
  }
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    return ensureStoreWithThresholds(page, { ...店の定義[k].入力, 高額商品閾値: 店の定義[k].閾値 }, issue);
  });
}

defineSeed("S-M06-10-ADM", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const main = await 店舗を用意する(browser, "main", issue);
  const branch = await 店舗を用意する(browser, "branch", issue);
  await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMemberByStoreIds(page, {
    名前: "M06-10試験管理者", ログインID: M0610_ADMIN.loginId, メールアドレス: "m0610_admin@example.test", パスワード: M0610_ADMIN.password,
    権限: "システム管理者", 所属店舗ID: main, デフォルト検索表示店舗ID: "", 編集可能店舗ID: [main, branch],
  }));
  issue("管理者ID 610100000 は指定できない（画面が振る）。権限は「システム管理者」。編集できる店舗は、本店・支店Aの代わりに作った試験用の店舗2つ（店舗は画面で登録）");
});

defineSeed("S-M06-10-STORE-MAIN", { needs: ["S-M06-10-ADM"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "本店（店舗ID 1）の高額商品閾値1〜3は共有の設定なので書き換えない（控えて戻す運用もしない）。代わりに、閾値 100/500/1000 の試験用の店舗「M06-10試験店舗（本店相当）」を画面で作って使った");
});

defineSeed("S-M06-10-STORE-BRANCH", { needs: ["S-M06-10-ADM"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "店舗ID 13の支店Aは作れない（店舗IDは画面で指定できない）ので、閾値 200/700/1200 の試験用の店舗「M06-10試験支店A」を画面で作って使った");
});

type 前提 = { 言語JP: string; 言語EN: string; 言語OTHER: string; レア: { C: string; M?: string }; 割引率: string; カテゴリ: string; 購入グループ: string; カードセット: string; 棚: { 名称: string; 並び順: number }[] };
let 前提の控え: 前提 | null = null;

async function 前提を読む(browser: Browser, issue: (m: string) => void): Promise<前提> {
  if (前提の控え) return 前提の控え;
  const v = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const lang = await readLanguageIds(page);
    const rare = await マスタを読む(page, "レアリティ");
    const C = rare.find((r) => r.コード === "C");
    if (!C) throw new Error("レアリティ C が無い");
    const M = rare.find((r) => r.コード === "M");
    const cat = await 単体カード配下のカテゴリID(page);
    const disc = await 登録済みの割引率ID(page);
    const group = await readExistingSellGroupName(page);
    const set = await ensureCardset(page, "M06-10試験カードセット", "M0610 Test Set", "M0610S", issue);
    const 棚 = (await 棚番号を読む(page)).sort((a, b) => a.並び順 - b.並び順).map((s) => ({ 名称: s.名称, 並び順: s.並び順 }));
    return { 言語JP: lang.日本語, 言語EN: lang.英語, 言語OTHER: lang.その他言語.id, レア: { C: C.名称, M: M?.名称 }, 割引率: disc.id, カテゴリ: cat.id, 購入グループ: group, カードセット: set, 棚 };
  });
  前提の控え = v;
  return v;
}

defineSeed("S-M06-10-REF", async ({ browser, seed }) => {
  await 前提を読む(browser, (m) => reportSeedIssue(seed.シードID, m));
  reportSeedIssue(seed.シードID, "参照マスタ（店頭買取ステータス・言語JP・状態NM）は書き換えず、既存のものを使った。略称ABCは、印つきの名称の略称タグを画面で登録して使う（013）");
});

/** 棚: 既存の棚番号（並び順の昇順）の何番目か（0 が先頭）。共有のマスタに行を足さず、既存の棚番号を使う */
export type 品 = {
  名: string; 価格: number; 販売価格?: number; 数?: number; タグ?: string; Foil?: boolean; サプライ?: boolean; 棚?: number; 言語?: "EN" | "OTHER";
  /** 2026-12-01 に足した（M06-01 053）。省略時はこれまでどおり（状態NM・レアリティC・カラー白・色順は選択肢の先頭・カード番号は連番・カード名(英)は商品名） */
  状態?: "HP"; レア?: "M"; 色順?: "白" | "青"; カード番号?: string; 英語名?: string;
};
type 買取 = { ラベル: string; 品: 品[]; 店?: 店キー; 姓?: string };
export type 定義 = {
  店: 店キー; 買取: 買取[]; 読み替え?: string[]; 閾値を書き換えない?: boolean; 本店の閾値?: [string, string, string];
  /** 略称タグのうち、ソート設定をアルファベット順にするもの（2026-12-01 M06-01 053。省略時はすべてアルファベット順にしない） */
  アルファベット順のタグ?: string[];
};

let 連番 = 0;
const 番号の基 = String(Date.now()).slice(-9);
const 次の番号 = (): string => `${番号の基}${String(++連番).padStart(2, "0")}`;
let タグ並び = 9500;

/** 前提の控え（言語の番号など）。053 のシードが言語の並びを確かめる */
export const 読んだ言語 = (): { JP: string; EN: string; OTHER: string } | null => (前提の控え ? { JP: 前提の控え.言語JP, EN: 前提の控え.言語EN, OTHER: 前提の控え.言語OTHER } : null);

export async function 作る(browser: Browser, seedId: string, 申込者の姓: string, d: 定義): Promise<string[]> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const p = await 前提を読む(browser, issue);
  const 全品 = d.買取.flatMap((b) => b.品).filter((x) => !x.サプライ);
  const サプライ品 = d.買取.flatMap((b) => b.品).filter((x) => x.サプライ);
  const タグ = [...new Set(全品.map((x) => x.タグ).filter((t): t is string => !!t))];

  const 店々 = [...new Set(d.買取.map((b) => b.店 ?? d.店))];
  const 店ID = new Map<店キー, string>();
  for (const k of 店々) 店ID.set(k, await 店舗を用意する(browser, k, issue, !d.閾値を書き換えない, d.本店の閾値));
  // 本店（店舗ID 1）の買取は、本店を操作できる管理者で扱う（M0610_ADMIN の編集可能店舗は試験用の店舗2つだけ）
  const 本店あり = 店々.includes("honten");
  if (本店あり) {
    await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMemberByStoreIds(page, {
      名前: "M06-10本店管理者", ログインID: M0610_HONTEN_ADMIN.loginId, メールアドレス: "m0610_honten_admin@example.test", パスワード: M0610_HONTEN_ADMIN.password,
      権限: "システム管理者", 所属店舗ID: "1", デフォルト検索表示店舗ID: "", 編集可能店舗ID: ["1", ...店々.filter((k) => k !== "honten").map((k) => 店ID.get(k)!)],
    }));
    issue(`本店（店舗ID 1）を操作できる管理者「${M0610_HONTEN_ADMIN.loginId}」（権限はシステム管理者・編集可能店舗は本店と試験用の店舗）を画面のメンバー管理で用意した。M0610_ADMIN の編集可能店舗は試験用の店舗2つだけで、本店の買取が見えないため`);
  }
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const t of タグ) await 略称タグを登録する(page, { 名称: rc(`${t}-${seedId}`), 並び順: String(++タグ並び), アルファベット順: (d.アルファベット順のタグ ?? []).includes(t) }, seedId);
    if (タグ.length) issue(`略称タグ「${タグ.map((t) => rc(`${t}-${seedId}`)).join("」「")}」を、略称タグ登録で登録した（共有の略称タグには足さず、印つきの名称）`);

    const カード = new Map<品, string>();
    for (const x of 全品) {
      if (x.レア === "M" && !p.レア.M) throw new Error(`${seedId}: レアリティ M が無い（共有のマスタは書き換えない）`);
      const c = await カードを登録する(page, {
        カード名英: rc(x.英語名 ?? x.名), カラー: x.色順 ?? "白", ...(x.色順 ? { 色順: x.色順 } : {}),
        詳細: { カードセットID: p.カードセット, カード番号: x.カード番号 ?? 次の番号(), レアリティ名: x.レア === "M" ? p.レア.M! : p.レア.C, Foil: !!x.Foil },
      }, `${seedId}: カード ${x.名}`, issue);
      カード.set(x, c.カード詳細ID);
    }
    const 見出し = await カード商品CSVの見出し(page);
    const 公開 = await カード商品CSVの公開の値(page);
    issue(`カード商品CSVの商品公開ステータスは、「2」（公開のつもり）でなく、画面のCSVの形式の説明で「公開」に当たる値 ${公開.商品公開ステータス} を入れた（説明では 1:公開 2:非公開 3:廃止。2 を入れると非公開になる）。支店の商品公開ステータスは ${公開.支店の商品公開ステータス}（公開）`);
    // 買取価格はシード表に無い値（基準価格と同じにしていた）。カード商品CSV登録は「販売価格は買取価格より大きい」を求めるので、
    // 販売価格（シード表のセール価格）が基準価格より安い品は、買取価格を販売価格より1円安くする（2026-11-30 IT-M06-10-002 で CSV 登録が止まった）
    const 買取価格 = (x: 品): string => (x.販売価格 !== undefined && x.販売価格 <= x.価格 ? String(Math.max(0, x.販売価格 - 1)) : String(x.価格));
    for (const x of 全品) if (x.販売価格 !== undefined && x.販売価格 <= x.価格) issue(`商品「${rc(x.名)}」の買取価格（シード表に無い値）は、販売価格 ${x.販売価格} 円より安い ${買取価格(x)} 円にした（CSV登録の入力チェック: 販売価格は買取価格より大きい）`);
    const row = (x: 品): Record<string, string> => ({
      "商品ID": "", "言語(ID)": x.言語 === "EN" ? p.言語EN : x.言語 === "OTHER" ? p.言語OTHER : p.言語JP, "商品公開ステータス": 公開.商品公開ステータス, "支店の商品公開ステータス": 公開.支店の商品公開ステータス,
      "商品名(日)": rc(x.名), "商品名(英)": rc(x.名), "サイズ": "1", "重量": "1", "商品カテゴリ(ID)": p.カテゴリ,
      "購入グループ名称": p.購入グループ, "割引率(ID)": p.割引率, "基準価格": String(x.価格), "販売価格": String(x.販売価格 ?? x.価格), "買取価格": 買取価格(x),
      "カード詳細(ID)": カード.get(x)!,
    });
    await カード商品CSVを登録する(page, 見出し, 全品.map(row), `${seedId}-card.csv`.toLowerCase(), `${seedId}: カード商品CSV登録`, issue);
    for (const x of 全品) {
      const id = await 商品名で商品IDを読む(page, rc(x.名));
      if (x.タグ) await 商品をカードにする(page, id, { 商品名: rc(x.名), 略称タグ: rc(`${x.タグ}-${seedId}`) }, issue);
      const 状態 = x.状態 ?? "NM";
      const 規格 = (await 商品規格一覧を読む(page, id)).filter((r) => r.状態 === 状態);
      if (規格.length !== 1) throw new Error(`${seedId}: 商品「${rc(x.名)}」の規格（${状態}）が ${規格.length} 件ある（1件のはず）`);
      const 棚番号 = x.棚 === undefined ? undefined : p.棚[x.棚]?.名称;
      if (x.棚 !== undefined && !棚番号) throw new Error(`${seedId}: 既存の棚番号が ${x.棚 + 1} 件に足りない（${p.棚.length}件）`);
      await 規格を整える(page, id, 規格[0].商品規格ID, 棚番号 ? { 棚番号 } : {}, `${seedId}: 商品「${rc(x.名)}」の規格`, issue);
    }
  });
  if (サプライ品.length) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      await サプライ品を登録する(page, サプライ品.map((x) => ({ コード: rc(`${x.名}-${seedId}`), 名前: rc(x.名), 基準価格: String(x.価格), 買取価格: String(x.価格 - 1) })), issue);
      for (const x of サプライ品) {
        const id = await 商品名で商品IDを読む(page, rc(x.名));
        const 規格 = await 商品規格一覧を読む(page, id);
        if (規格.length !== 1) throw new Error(`${seedId}: サプライ品「${rc(x.名)}」の規格が ${規格.length} 件ある（1件のはず）`);
        await 規格を整える(page, id, 規格[0].商品規格ID, {}, `${seedId}: サプライ品「${rc(x.名)}」の規格`, issue);
      }
    });
    issue("サプライ品は、グッズ商品CSV登録（サプライ・グッズのカテゴリは画面の部品が読む）で作り、商品規格を連携しない・公開にして登録した。買取価格は基準価格より1円低い値（取込の入力チェックのため。正本は買取価格を定めない）。商品コードは正本の値に実行の印を付けた値");
  }
  issue("商品は、カード商品CSV登録（カード詳細を指定）で作った。商品名・カード名は実行の印つき。商品規格は、スマレジ連携を「連携しない」・公開にして登録した。言語は日本語・状態はNM・非Foil。棚番号は、指定のある商品だけ、共有のマスタに行を足さず既存の棚番号（並び順の昇順で先頭から）を商品規格に設定した（指定のない商品は設定しない。本店以外の買取では出ない）");
  for (const m of d.読み替え ?? []) issue(m);

  const ids: string[] = [];
  for (const [i, b] of d.買取.entries()) {
    const 姓 = rc(`${申込者の姓}${d.買取.length > 1 ? String.fromCharCode(65 + i) : ""}`);
    const 店 = b.店 ?? d.店;
    await 申込を行う(browser, 支店URLの(店), [申込者の(姓, "一郎", "カイトリシケン", "イチロウ")]);
    const [id] = await 査定IDを読む(browser, 姓, 1);
    ids.push(id);
    await withAdminSession(browser, 本店あり ? M0610_HONTEN_ADMIN : M0610_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const open = async () => {
        const list = new OtcListPage(page);
        await list.open();
        await list.日時を空にする();
        await list.買取店舗を選ぶ("");
        await list.査定IDを入れる(id);
        await list.検索する();
        await list.詳細を開く(id);
      };
      await open();
      await new OtcDetailPage(page).ステータスを変える("入庫待ち");
      await open();
      await 実在庫に商品を追加する(page, b.品.map((x) => ({ 商品名: rc(x.名), 状態: x.状態 ?? "NM", 増減数: String(x.数 ?? 1) })), `${seedId}: 買取 ${id} の実在庫の追加`);
    });
  }
  return ids;
}

function 買取シード(seedId: string, 申込者の姓: string, d: 定義): void {
  defineSeed(seedId, { needs: ["S-M06-10-ADM", "S-M06-10-REF"] }, async ({ browser, notes }) => {
    const ids = await 作る(browser, seedId, 申込者の姓, d);
    // シード表は査定IDを決め打ちの値（M0610-002-003 など）で書き、呼び名で「控える」とは定めていない。画面が振った査定IDへの読み替えなので、
    // シード表の呼び名との突き合わせに入らない控え（setExtra）にする（2026-11-30 IT-M06-10-003:「シード表に無い呼び名を控えた」で止まった）
    d.買取.forEach((b, i) => notes.setExtra(b.ラベル, ids[i]));
  });
}

/** 呼び名（正本の決め打ちの査定ID）。実際の査定IDは画面が振る */
export const 査定の呼び名 = (正本の査定ID: string): string => `〔査定ID-${正本の査定ID}〕`;
const L = 査定の呼び名;
/** 実行の印つきの商品名 */
export const 品名 = (正本: string): string => rc(正本);
/** 略称ABCの略称タグの名称（シードごとに印つきの名称で登録する） */
export const 略称ABC = (シードID: string): string => rc(`ABC-${シードID}`);

買取シード("S-M06-10-PICK-MAIN-002", "戻しCSV002", { 店: "main", 買取: [{ ラベル: L("M0610-001-002"), 品: [{ 名: "基準価格判定カード-002", 価格: 1200, 販売価格: 50 }] }] });
買取シード("S-M06-10-PICK-BRANCH-003", "戻しCSV003", { 店: "branch", 買取: [{ ラベル: L("M0610-002-003"), 品: [{ 名: "支店閾値判定カード-003", 価格: 1900 }] }] });
for (const n of ["008", "009"]) {
  買取シード(`S-M06-10-FIELDS-${n}`, `戻しCSV${n}`, {
    店: "main", 買取: [{ ラベル: L(`M0610-006-${n}`), 品: [{ 名: `通常カード-${n}`, 価格: 600, 数: n === "008" ? 2 : 1 }] }],
    読み替え: ["シード表のFoilカード・サプライ品・略称ABCは、この番号のケースが確かめないので作らない（サプライ品はグッズ商品CSV登録が要るため作れない）"],
  });
}
買取シード("S-M06-10-ABBR-013", "戻しCSV013", {
  店: "main", 買取: [{ ラベル: L("M0610-013-A"), 品: [{ 名: "略称確認カード-013", 価格: 600, タグ: "ABC" }] }],
  読み替え: ["シード表のサプライ品「略称確認サプライ-013」は作らない（ケースが確かめるのは、サプライ品でない商品の略称だけ。サプライ品はグッズ商品CSV登録が要るため作れない）。略称ABCは印つきの名称の略称タグ（CSVの略称も印つきの名称で出る）"],
});
買取シード("S-M06-10-CBLOWBR-016", "戻しCSV016", { 店: "branch", 買取: [{ ラベル: L("M0610-016"), 品: [{ 名: "支店最低閾値カード-016", 価格: 150 }] }] });

// ---- 004・006・007: サプライ品を含む買取（サプライ品はグッズ商品CSV登録の部品で作る） ----
買取シード("S-M06-10-SUPPLY-004", "戻しCSV004", { 店: "main", 買取: [{ ラベル: L("M0610-003-004"), 品: [{ 名: "戻し確認サプライ-004", 価格: 800, サプライ: true }] }] });
for (const n of ["006", "007"]) {
  買取シード(`S-M06-10-FIELDS-${n}`, `戻しCSV${n}`, {
    店: "main",
    買取: [{
      ラベル: L(`M0610-006-${n}`),
      品: [
        { 名: `通常カード-${n}`, 価格: 600, 数: 2, タグ: "ABC" },
        { 名: `Foilカード-${n}`, 価格: 700, Foil: true },
        { 名: `項目確認サプライ-${n}`, 価格: 800, サプライ: true },
      ],
    }],
    読み替え: ["略称ABCは印つきの名称の略称タグ（CSVの略称も印つきの名称で出る）。Foilカードは、カード詳細のFoilを選んだカードの商品で作った"],
  });
}

// ---- 2026-11-26 に足した 005・014・015・017（本店＝店舗ID 1 の買取。棚番号は本店の買取だけに出る） ----
// 読み替え: 棚番号「A01」「B02」は、棚番登録の入力チェックを通らず画面で登録できない（シード表はDBで設定する定め）。共有のマスタに行を足さず、既存の棚番号（並び順の昇順で先頭＝本店側、2番目＝支店側）を使う。
// 査定ID（M0610-004-005 など）は画面が振るので、作った買取の査定IDを作ったシードの表（作った査定ID）で引く（シード表が呼び名で控えると定めたものだけ、控えた番号にも入れる）。
export const 作った査定ID = new Map<string, string[]>();
export const 既存の棚の名称 = (番目: number): string => {
  const s = 前提の控え?.棚[番目]?.名称;
  if (!s) throw new Error(`既存の棚番号の ${番目 + 1} 番目を読んでいない（シードを作っていないか、棚番号が足りない）`);
  return s;
};

function 本店の買取シード(seedId: string, 申込者の姓: string, d: 定義, 呼び名: string[] = [], 申込日: string | null = null): void {
  defineSeed(seedId, { needs: ["S-M06-10-ADM", "S-M06-10-REF"] }, async ({ browser, notes }) => {
    const ids = await 作る(browser, seedId, 申込者の姓, d);
    作った査定ID.set(seedId, ids);
    呼び名.forEach((l, i) => notes.set(l, ids[i]));
    if (申込日) {
      d.買取.forEach((_b, i) => {
        申込者を覚える(ids[i], rc(`${申込者の姓}${d.買取.length > 1 ? String.fromCharCode(65 + i) : ""}`));
        査定申込日時を設定する(ids[i], 申込日);
      });
      reportSeedIssue(seedId, `買取の査定申込日時は画面で指定できないので、実行の印つきの買取に限りDBで ${申込日} にした（シード表は 2026-10-14 10:00:00。買取一覧の日時の欄に日付だけを入れると 00:00 になるので、00:00 で代えた）。ほかの方の買取は消していない（正本の「買取申込日時2026-10-14の他の買取情報を除去」は行わない。ケースは2件にチェックを付けるだけで、ほかの買取の有無に依らない）`);
    }
  });
}

本店の買取シード("S-M06-10-SHELF-005", "戻しCSV005", {
  店: "honten", 閾値を書き換えない: true,
  買取: [
    { ラベル: "", 店: "honten", 品: [{ 名: "本店棚確認カード-005", 価格: 600, 棚: 0 }] },
    { ラベル: "", 店: "branch", 品: [{ 名: "支店棚確認カード-005", 価格: 600, 棚: 1 }] },
  ],
  読み替え: ["本店の買取は店舗ID 1（本店）で申し込んだ。支店Aは試験用の店舗（店舗ID 5007）で代えた。支店側の商品にも棚番号を設定した（出力で空になることを確かめるため）"],
});
本店の買取シード("S-M06-10-MIXED-014", "戻しCSV014", {
  店: "honten",
  買取: [
    { ラベル: "", 店: "honten", 品: [{ 名: "混在本店カード-014", 価格: 1900, 棚: 0 }] },
    { ラベル: "", 店: "branch", 品: [{ 名: "混在支店カード-014", 価格: 1900, 棚: 1 }] },
  ],
  読み替え: ["本店の高額商品閾値は 100・500・1000 にした（店舗基本設定。ケースの終わりに基盤が戻す）。支店Aは閾値 200・700・1200 の試験用の店舗（店舗ID 5007）で代えた"],
}, [], "2026-10-14 00:00");
本店の買取シード("S-M06-10-CBLOW-015", "戻しCSV015", { 店: "honten", 買取: [{ ラベル: L("M0610-015"), 品: [{ 名: "最低閾値カード-015", 価格: 50, 棚: 0 }] }] }, [L("M0610-015")]);
本店の買取シード("S-M06-10-CBHIGH-017", "戻しCSV017", { 店: "honten", 買取: [{ ラベル: L("M0610-017"), 品: [{ 名: "最高閾値カード-017", 価格: 1500, 棚: 0 }] }] }, [L("M0610-017")]);
