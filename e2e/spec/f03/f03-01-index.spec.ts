/**
 * F03-01 商品一覧のうち、検索サービスの索引に載せた商品で一覧の結果を確かめるケース（001・014・089〜104）。
 * 正本: cases/F03-01_test_cases.tsv。シード: seeds/f03-01-index.ts（索引用の商品をまとめて作り、フィードを1回送って反映を待つ）。
 *
 * 画面に合わせて読んだこと（手順の注記に残す）:
 * - 正本の検索語（検索ワード）・商品コードには実行の印が付いている。検索に入れる語も印つきの値。
 * - 「TOP画面から商品一覧画面を開き、キーワード欄に入れて検索する」は、店のTOP画面を開き、画面上部の検索欄に入れて検索ボタンを押す（商品一覧が開く）。
 * - 「在庫ありのみを選択して指定する」は、商品一覧の絞り込みの並びの「在庫ありのみ」を押す。
 */
import { test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { FrontProductList, 店舗の入口 } from "../../pages/front/f03_01_product_list";
import { FrontFavorite } from "../../pages/front/f03_08_favorite";
import { FrontDetailSearch } from "../../pages/front/f03_03_detail_search";
import { 会員のパスワード } from "../../seeds/f03-01";
import { F0301の商品ID, F0301の前の準備 } from "../../seeds/f03-01-index";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 並べる = (ids: string[]) => [...ids].sort();
type 店 = keyof typeof 店舗の入口;

/** 店のTOP画面を開く */
async function TOPを開く(page: CaseCtx["page"], shop: 店): Promise<void> {
  const res = await page.goto(`${BASE_URL}${店舗の入口[shop]}/`, { waitUntil: "domcontentloaded" });
  expect(res?.status() ?? 0, `${shop}のTOP画面の応答`).toBeLessThan(400);
  await page.waitForLoadState("load");
}

/** 店のTOP画面から、画面上部の検索欄に検索語を入れて商品一覧を開く。一覧の商品カードの商品IDとリンク先を返す */
async function TOPから検索する(list: FrontProductList, shop: 店, 検索語: string): Promise<void> {
  await TOPを開く(list.page, shop);
  await list.ヘッダーで検索する(検索語);
  expect(new URL(list.page.url()).pathname, `${shop}の商品一覧が開いた`).toBe(`${店舗の入口[shop]}/products/search`);
}

/** TOP画面から商品一覧を開く（画面上部の検索欄を空のまま検索ボタンを押す。一覧へ移らなければ、商品一覧のアドレスを開いて注記に残す） */
async function TOPから一覧を開く(list: FrontProductList, shop: 店): Promise<void> {
  await TOPを開く(list.page, shop);
  try {
    await list.ヘッダーで検索する("");
    note(`${shop}: TOP画面から商品一覧は、画面上部の検索欄を空のまま検索ボタンを押して開いた`);
  } catch (e) {
    note(`${shop}: TOP画面の検索欄を空のまま押しても商品一覧へ移らなかった（${String(e).slice(0, 120)}）ので、商品一覧のアドレスを開いた`);
    await list.open(店舗の入口[shop]);
    await list.結果を待つ();
  }
  expect(new URL(list.page.url()).pathname, `${shop}の商品一覧が開いた`).toBe(`${店舗の入口[shop]}/products/search`);
}

const 商品IDの = (list: FrontProductList) => list.カードのリンク先().then((xs) => 並べる(xs.map((x) => x.商品ID)));

caseTest("IT-F03-01-001", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const 語 = rc("店舗確認商品-001");
  const 結果: Record<string, { 商品ID: string; href: string }[]> = {};
  await step(1, async () => { await TOPから一覧を開く(list, "本店"); });
  await step(2, async () => { await list.ヘッダーで検索する(語); 結果["本店"] = await list.カードのリンク先(); });
  await step(3, async () => { await TOPから一覧を開く(list, "TC大阪支店"); });
  await step(4, async () => { await list.ヘッダーで検索する(語); 結果["TC大阪支店"] = await list.カードのリンク先(); });
  await expected(async () => {
    const host = new URL(BASE_URL).host;
    note(`正本のドメイン www.hareruyamtg.com は、この試験環境の公開側のドメイン（${host}）として確かめた`);
    const at = (xs: { href: string }[]) => xs.map((x) => `${new URL(x.href).host}${new URL(x.href).pathname}`);
    expect.soft(結果["本店"].map((x) => x.商品ID), "本店の検索結果は本店公開の商品HQ-001-F0301-001だけ").toEqual([notes.get("〔商品レコードID-F0301-001A〕")]);
    expect.soft(at(結果["本店"]).every((h) => h.startsWith(`${host}/ja/products/detail/`)), `本店の商品のリンク先が ${host} の /ja/ 配下`).toBe(true);
    expect.soft(結果["TC大阪支店"].map((x) => x.商品ID), "TC大阪支店の検索結果は大阪公開の商品OSA-001-001だけ").toEqual([notes.get("〔商品レコードID-F0301-001B〕")]);
    expect.soft(at(結果["TC大阪支店"]).every((h) => h.startsWith(`${host}/ja/osaka/products/detail/`)), "TC大阪支店の商品のリンク先が同じドメインの /ja/osaka/ 配下").toBe(true);
  });
});

caseTest("IT-F03-01-014", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const 語 = rc("店舗確認商品-014");
  const 結果: Record<string, string[]> = {};
  for (const [n, shop] of [[1, "本店"], [2, "TC大阪支店"]] as const) {
    await step(n, async () => {
      expect(await list.openKeyword(店舗の入口[shop], 語), `${shop}の商品一覧の応答`).toBeLessThan(400);
      await list.在庫ありのみを選ぶ();
      expect(await list.在庫ありのみが選ばれている(), `${shop}で「在庫ありのみ」が選ばれた`).toBe(true);
      結果[shop] = await 商品IDの(list);
    });
  }
  note("正本の手順は検索語を入れないが、事前準備の「店舗確認商品-014の検索結果はこの2件だけ」に合わせ、各店の商品一覧は検索語（印つき）で絞り込んで開いてから「在庫ありのみ」を押した（店の全商品の中から2件を見分けるため）");
  await expected(async () => {
    expect.soft(結果["本店"], "本店では本店在庫がある HQ-001-014 だけ").toEqual([notes.get("〔商品レコードID-F0301-014A〕")]);
    expect.soft(結果["TC大阪支店"], "TC大阪支店では大阪支店在庫がある OSA-001-014 だけ").toEqual([notes.get("〔商品レコードID-F0301-014B〕")]);
  });
});

/**
 * 089〜103: 店のTOPから検索語で商品一覧を開き、「在庫ありのみ」を選ぶ（または選ばない）。出る商品・出ない商品を確かめる。
 * 103 は本店とTC大阪支店で同じことを2回する。
 */
function 組合せ(o: { n: string; 店: 店[]; 在庫ありのみ: boolean; 出る: string[]; 出ない: string[] }) {
  return async ({ page, step, expected }: CaseCtx) => {
    const list = new FrontProductList(page);
    const seedId = `S-F03-01-CBSTORE-${o.n}`;
    const 語 = rc(`組合せ確認商品-F0301-CB${o.n}`);
    const 結果: Record<string, string[]> = {};
    let k = 0;
    for (const shop of o.店) {
      await step(++k, async () => { await TOPから検索する(list, shop, 語); });
      await step(++k, async () => {
        if (o.在庫ありのみ) {
          await list.在庫ありのみを選ぶ();
          expect(await list.在庫ありのみが選ばれている(), `${shop}で「在庫ありのみ」が選ばれた`).toBe(true);
        } else {
          await list.描画を待つ();
          expect(await list.在庫ありのみが選ばれている(), `${shop}で「在庫ありのみ」は選ばれていない（指定しない）`).toBe(false);
        }
        結果[shop] = await 商品IDの(list);
      });
    }
    await expected(async () => {
      for (const shop of o.店) {
        const id = (c: string) => F0301の商品ID(seedId, `F0301-CB${o.n}-${c}`);
        expect.soft(結果[shop], `${shop}の商品一覧に出るのは ${o.出る.map((c) => `F0301-CB${o.n}-${c}`).join("・")} だけ`).toEqual(並べる(o.出る.map(id)));
        for (const c of o.出ない) expect.soft(結果[shop], `${shop}の商品一覧に F0301-CB${o.n}-${c} は出ない`).not.toContain(id(c));
      }
    });
  };
}

caseTest("IT-F03-01-089", 組合せ({ n: "089", 店: ["本店"], 在庫ありのみ: true, 出る: ["B"], 出ない: ["A"] }));
caseTest("IT-F03-01-090", 組合せ({ n: "090", 店: ["TC大阪支店"], 在庫ありのみ: true, 出る: ["B"], 出ない: ["A"] }));
caseTest("IT-F03-01-091", 組合せ({ n: "091", 店: ["本店"], 在庫ありのみ: true, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-092", 組合せ({ n: "092", 店: ["本店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-093", 組合せ({ n: "093", 店: ["本店"], 在庫ありのみ: true, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-094", 組合せ({ n: "094", 店: ["本店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-095", 組合せ({ n: "095", 店: ["TC大阪支店"], 在庫ありのみ: true, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-096", 組合せ({ n: "096", 店: ["TC大阪支店"], 在庫ありのみ: false, 出る: ["B"], 出ない: ["A"] }));
caseTest("IT-F03-01-097", 組合せ({ n: "097", 店: ["TC大阪支店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-098", 組合せ({ n: "098", 店: ["TC大阪支店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-099", 組合せ({ n: "099", 店: ["TC大阪支店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-100", 組合せ({ n: "100", 店: ["本店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-101", 組合せ({ n: "101", 店: ["本店"], 在庫ありのみ: true, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-102", 組合せ({ n: "102", 店: ["本店"], 在庫ありのみ: false, 出る: ["A"], 出ない: [] }));
caseTest("IT-F03-01-103", 組合せ({ n: "103", 店: ["本店", "TC大阪支店"], 在庫ありのみ: true, 出る: ["B"], 出ない: ["A"] }));

caseTest("IT-F03-01-104", async ({ page, step, expected }) => {
  const list = new FrontProductList(page);
  const seedId = "S-F03-01-CBCATEGORY-104";
  let 結果: string[] = [];
  let 開いた: string[] = [];
  await step(1, async () => { await TOPを開く(page, "本店"); });
  await step(2, async () => {
    開いた = await list.左メニューのカテゴリを名前で押す(rc("組合せ確認カテゴリ-F0301-CB104"));
    if (開いた.length) note(`左メニューで「${開いた.join("」「")}」の階層を開いてからカテゴリを押した（カテゴリはサプライ・グッズの下に作った）`);
    結果 = await 商品IDの(list);
  });
  await expected(async () => {
    expect.soft(結果, "商品一覧に出るのは F0301-CB104-A だけ").toEqual([F0301の商品ID(seedId, "F0301-CB104-A")]);
    expect.soft(結果, "カテゴリに属さない F0301-CB104-B は出ない").not.toContain(F0301の商品ID(seedId, "F0301-CB104-B"));
  });
});

caseTest("IT-F03-01-013", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  let 結果: string[] = [];
  await step(1, async () => {
    expect(await list.openCategory(店舗の入口.本店, notes.get("〔カテゴリレコードID-F0301-013〕")), "絞り込み確認カテゴリ-013の商品一覧の応答").toBeLessThan(400);
  });
  await step(2, async () => {
    for (const [row, label, 正本] of [["language", "JP", "JP"], ["foilFlg", "特殊Foil", "特殊"], ["rarity", "神話レア", "神話レア"], ["colors", "赤", "赤"], ["cardtypes", "クリーチャー", "クリーチャー"]] as const) {
      await list.絞り込みを押す(list.絞り込みボタン(row, label));
      if (label !== 正本) note(`Foilの「${正本}」は、絞り込みの並びのボタン「${label}」を押した`);
    }
    結果 = await 商品IDの(list);
  });
  await expected(async () => {
    expect(結果, "指定した5条件をすべて持つ FILTER-ALL-013 だけが出る（1条件だけ違う比較商品5件は出ない）").toEqual([notes.get("〔商品レコードID-F0301-013〕")]);
  });
});

caseTest("IT-F03-01-009", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const search = new FrontDetailSearch(page);
  let 結果: string[] = [];
  await step(1, async () => {
    await search.openProductList(店舗の入口.本店);
    const 押したもの = await search.詳細検索を押す();
    if (押したもの !== "商品一覧の詳細検索ボタン") note("固定のヘッダーが商品一覧の中の「詳細検索」ボタンを覆って押せなかったため、画面上部の「詳細検索」ボタンを押した");
    await expect(search.モーダル, "商品詳細検索モーダル（開いた状態）").toHaveClass(/is-visible/);
  });
  await step(2, async () => {
    const 欄 = search.項目("カードセット");
    if ((await 欄.count()) === 0) {
      throw new Error("商品詳細検索のモーダルにカードセットの入力欄が無く、カードセット「SET-F0301-009」を指定できない（手順を画面で行えない）");
    }
    await search.選択欄で選ぶ(欄.locator("select").first(), rc("SET-F0301-009"), "カードセット");
    await search.選択肢を選ぶ("レアリティ", "神話レア");
    await search.検索する();
    await list.結果を待つ();
    結果 = await 商品IDの(list);
  });
  await expected(async () => {
    expect(結果, "カードセット SET-F0301-009 かつ神話レアの商品 FILTER-ALL-009 だけが出る").toEqual([notes.get("〔商品レコードID-F0301-009〕")]);
  });
});

caseTest("IT-F03-01-016", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const search = new FrontDetailSearch(page);
  let 結果: string[] = [];
  await step(1, async () => {
    await search.openProductList(店舗の入口.本店);
    const 押したもの = await search.詳細検索を押す();
    if (押したもの !== "商品一覧の詳細検索ボタン") note("固定のヘッダーが商品一覧の中の「詳細検索」ボタンを覆って押せなかったため、画面上部の「詳細検索」ボタンを押した");
    await expect(search.モーダル, "商品詳細検索モーダル（開いた状態）").toHaveClass(/is-visible/);
    // カテゴリ「絞り込み確認カテゴリ-016」は、サプライ・グッズの下に作った（共有の左メニューの最上位に増やさないため）。階層ごとに選ぶ
    await search.カテゴリを選ぶ(0, "サプライ・グッズ");
    await search.カテゴリを選ぶ(1, rc("絞り込み確認カテゴリ-016"));
    await search.選択肢を選ぶ("フレーム", "特殊");
    note("シード表のフレーム「ボーダーレス」は、アプリのフレームの選択肢（通常・特殊）の「特殊」に当たるとして指定した");
    await search.検索する();
    await list.結果を待つ();
    結果 = await 商品IDの(list);
  });
  await expected(async () => {
    expect.soft(結果, "フレームがボーダーレスの FILTER-ALL-016 だけが商品一覧に表示される").toEqual([notes.get("〔商品レコードID-F0301-016〕")]);
  });
});

caseTest("IT-F03-01-036", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const cardId = F0301の商品ID("S-F03-01-STATES-036", "CARD-STATE-036"), goodsId = F0301の商品ID("S-F03-01-STATES-036", "GOODS-STATE-036");
  type 見え方 = { 他の状態: { 状態: string; 価格: number | null; 見えている: boolean }[]; ボタン: boolean; 注意: boolean; カード商品: boolean };
  let card: 見え方 = { 他の状態: [], ボタン: false, 注意: false, カード商品: false };
  let goods: 見え方 = { 他の状態: [], ボタン: false, 注意: false, カード商品: false };
  await step(1, async () => { expect(await list.openCategory(店舗の入口.本店, notes.get("〔カテゴリレコードID-F0301-036〕")), "状態確認カテゴリの商品一覧の応答").toBeLessThan(400); });
  await step(2, async () => {
    const c = await list.カード1枚を読む(cardId);
    if (c?.他の状態ボタン) { await list.カードの他の状態ボタン(list.カード(cardId)).click({ timeout: 30_000 }); await page.waitForTimeout(800); }
    const c2 = await list.カード1枚を読む(cardId);
    card = { 他の状態: (c2?.行 ?? []).map((r) => ({ 状態: r.状態, 価格: r.価格, 見えている: r.見えている })), ボタン: !!c2?.他の状態ボタン, 注意: !!c2?.他の状態があります, カード商品: !!c2?.カード商品 };
    note(`CARD-STATE-036 の行: ${card.他の状態.map((r) => `${r.状態}${r.価格}円${r.見えている ? "" : "（隠れている）"}`).join("、")}。正本の EX は SP、GD は MP に読み替えた`);
  });
  await step(3, async () => {
    const g = await list.カード1枚を読む(goodsId);
    goods = { 他の状態: (g?.行 ?? []).map((r) => ({ 状態: r.状態, 価格: r.価格, 見えている: r.見えている })), ボタン: !!g?.他の状態ボタン, 注意: !!g?.他の状態があります, カード商品: !!g?.カード商品 };
  });
  await expected(async () => {
    const 見える = card.他の状態.filter((r) => r.見えている);
    expect.soft(見える.some((r) => r.状態 === "SP" && r.価格 === 100), "CARD-STATE-036 では販売価格100円の状態（正本のEX）が他の状態に表示される").toBe(true);
    expect.soft(card.他の状態.some((r) => r.価格 === 99 && r.見えている), "CARD-STATE-036 では販売価格99円の状態（正本のGD）は表示されない").toBe(false);
    expect.soft(goods.カード商品, "GOODS-STATE-036 にはカード用の状態が表示されない").toBe(false);
    expect.soft(goods.ボタン, "GOODS-STATE-036 には他の状態のボタンが表示されない").toBe(false);
    expect.soft(goods.注意, "GOODS-STATE-036 には「他の状態があります」が表示されない").toBe(false);
  });
});

caseTest("IT-F03-01-015", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  let 結果: string[] = [];
  await step(1, async () => {
    expect(await list.openCategory(店舗の入口.本店, notes.get("〔カテゴリレコードID-F0301-015B〕")), "レアリティカテゴリ「神話レア」の商品一覧の応答").toBeLessThan(400);
    結果 = await 商品IDの(list);
  });
  await expected(async () => {
    expect.soft(結果, "親カテゴリ SET-F0301-015 と神話レアの両方に当たる FILTER-ALL-015 だけが出る").toEqual([notes.get("〔商品レコードID-F0301-015〕")]);
    expect.soft(結果, "親カテゴリの神話レアでない FILTER-ALL-015-C1 は出ない").not.toContain(F0301の商品ID("S-F03-01-FILTER-015", "FILTER-ALL-015-C1"));
    expect.soft(結果, "親カテゴリに属さない神話レアの FILTER-ALL-015-C2 は出ない").not.toContain(F0301の商品ID("S-F03-01-FILTER-015", "FILTER-ALL-015-C2"));
  });
});

caseTest("IT-F03-01-030", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const seedId = "S-F03-01-SORT-030";
  let 並び: string[] = [];
  await step(1, async () => {
    expect(await list.openCategory(店舗の入口.本店, notes.get("〔カテゴリレコードID-F0301-030〕")), "発売日順確認カテゴリの商品一覧の応答").toBeLessThan(400);
    await list.並び順を選ぶ("発売日順");
    await list.描画を待つ();
    await list.結果を待つ();
    expect(await list.選ばれている並び順(), "選ばれている並び順").toContain("発売日順");
    const OLD1 = F0301の商品ID(seedId, "F0301-030-OLD1");
    並び = (await list.カードを読む()).map((c) => (c.商品ID === OLD1 ? `${c.商品ID}:${c.言語 || "JP"}` : c.商品ID));
    note("カテゴリの商品一覧を開いてから、並び順のタブの「発売日順」を押した");
  });
  await expected(async () => {
    const id = (c: string) => F0301の商品ID(seedId, c);
    const 旧 = [{ c: "F0301-030-OLD1", id: id("F0301-030-OLD1") }, { c: "F0301-030-OLD2", id: id("F0301-030-OLD2") }].sort((a, b) => Number(b.id) - Number(a.id));
    const 期待 = [id("F0301-030-NEW"), ...旧.flatMap((o) => (o.c === "F0301-030-OLD1" ? [`${o.id}:JP`, `${o.id}:EN`] : [o.id])), id("F0301-030-NONE")];
    expect(並び, "リリース日の新しいカードセットの商品が先、同じリリース日は商品IDの降順で同じ商品はJP・ENの順、カードセット未指定の商品が最後").toEqual(期待);
  });
});

caseTest("IT-F03-01-049", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const seedId = "S-F03-01-GROUP-049";
  let グループ: string[] = [];
  await step(1, async () => {
    expect(await list.openCategory(店舗の入口.本店, notes.get("〔カテゴリレコードID-F0301-049〕")), "グルーピング確認カテゴリの商品一覧の応答").toBeLessThan(400);
  });
  await step(2, async () => {
    グループ = (await list.カードを読む()).map((c) => `${c.商品ID}:${c.言語}:${c.行.map((r) => r.状態).join("/")}`);
    note(`表示された商品グループ（商品ID:言語:状態）: ${グループ.join("、")}`);
  });
  await expected(async () => {
    const p1 = F0301の商品ID(seedId, "F0301-049-P1-NM");
    const p2 = F0301の商品ID(seedId, "F0301-049-P2-NM");
    expect.soft(グループ.length, "商品グループは合計4組").toBe(4);
    expect.soft(グループ.filter((g) => g.startsWith(`${p1}:`)).length, "F0301-049-P1 は、同じ組の2規格が1つにまとまり、言語だけ・高額商品コードだけが違う規格が別の組で、合計3組").toBe(3);
    expect.soft(グループ.filter((g) => g.startsWith(`${p2}:`)).length, "商品IDだけが違う F0301-049-P2 は別の1組").toBe(1);
  });
});

/** 商品IDのカードの「週間販売数」の文（無ければ ""）と、画像の上のセールの表示 */
async function 週間販売数の文(list: FrontProductList, 商品ID: string): Promise<string> {
  const c = list.カード(商品ID);
  await expect(c, `商品ID ${商品ID} のカード`).toBeVisible({ timeout: 30_000 });
  const l = c.locator(".p-hareruya-product-card__sales");
  return (await l.count()) ? ((await l.first().innerText()) ?? "").replace(/\s+/g, " ").trim() : "";
}
const 売数 = (文: string) => (/(\d[\d,]*)/.exec(文)?.[1] ?? "").replace(/,/g, "");

caseTest("IT-F03-01-032", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  let 売 = { 文: "", セール: false };
  let 無 = { 文: "", セール: false };
  await step(1, async () => {
    expect(await list.openCategory(店舗の入口.本店, notes.get("〔カテゴリレコードID-F0301-032〕")), "表示属性確認カテゴリの商品一覧の応答").toBeLessThan(400);
    note("週間販売数は画面で注文日時を指定できないため、シードが集計の値（VIEW-SALE-032=3）を直接書いた（試験開始日時の3日前の注文の行は作っていない）");
  });
  await step(2, async () => {
    const 読む = async (code: string) => ({ 文: await 週間販売数の文(list, notes.get(`〔商品レコードID-F0301-${code}〕`)), セール: (await list.カードを読む()).find((c) => c.商品ID === notes.get(`〔商品レコードID-F0301-${code}〕`))?.セール ?? false });
    売 = await 読む("032A");
    無 = await 読む("032B");
  });
  await expected(async () => {
    expect.soft(売.セール, "VIEW-SALE-032 にセール対象の表示（Sale）が出る").toBe(true);
    expect.soft(売数(売.文), `VIEW-SALE-032 の週間販売数（表示「${売.文}」）`).toBe("3");
    expect.soft(無.文, "VIEW-NOORDER-032 には週間販売数が表示されない").toBe("");
  });
});

function 週間販売数のケース(n: "082" | "083", code: string, 期待: string) {
  return async ({ page, notes, step, expected }: CaseCtx) => {
    const list = new FrontProductList(page);
    let 文 = "";
    await step(1, async () => {
      expect(await list.openCategory(店舗の入口.本店, notes.get(`〔カテゴリレコードID-F0301-${n}〕`)), "週間販売数カテゴリの商品一覧の応答").toBeLessThan(400);
      note("週間販売数は画面で注文日時を指定できないため、シードが集計の値を直接書いた（注文の行は作っていない。集計が期間で足し分ける仕組みそのものは確かめられない）");
    });
    await step(2, async () => { 文 = await 週間販売数の文(list, notes.get(`〔商品レコードID-F0301-${n}〕`)); });
    await expected(async () => {
      expect.soft(売数(文), `${code} の週間販売数（表示「${文}」）`).toBe(期待);
    });
  };
}
caseTest("IT-F03-01-082", 週間販売数のケース("082", "F0301-082-A", "3"));
caseTest("IT-F03-01-083", 週間販売数のケース("083", "F0301-083-A", "3"));

caseTest("IT-F03-01-006", async ({ page, step, expected }) => {
  const list = new FrontProductList(page);
  const 前 = F0301の前の準備("S-F03-01-HTML-006");
  let 帯文 = 0;
  let 上 = { バナー: null as number | null, 一覧: null as number | null };
  await step(1, async () => {
    const st = await list.open(店舗の入口.本店, `/products/search?cardset=${前.カードセットID}`);
    expect(st, "カードセットを指定した商品一覧の応答").toBeLessThan(400);
    await list.結果を待つ();
    note(`カードセットを検索条件に指定する操作は、商品一覧のアドレスにカードセットのIDを付けて開いた（カードセットID ${前.カードセットID}）`);
  });
  await step(2, async () => {
    const b = page.getByText(前.表示, { exact: false });
    帯文 = await b.count();
    上 = { バナー: 帯文 ? await list.上端の位置(b.first()) : null, 一覧: await list.上端の位置(list.結果領域) };
  });
  await expected(async () => {
    expect.soft(帯文, "カードセットの表示用HTML（SET-BANNER）が商品一覧の画面に表示されている数").toBeGreaterThan(0);
    expect.soft(上.バナー !== null && 上.一覧 !== null && 上.バナー < 上.一覧, `SET-BANNER が商品一覧より上にある（バナーの上端 ${上.バナー}・商品一覧の上端 ${上.一覧}）`).toBe(true);
  });
});

caseTest("IT-F03-01-023", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const 語 = rc("F0301-NORMAL-023");
  const メール = `${rc("f0301_023")}@example.test`;
  const ids = { u: notes.get("〔商品レコードID-F0301-023〕"), k: F0301の商品ID("S-F03-01-UNISEARCH-NORMAL-023", "UNKNOWN-001-023") };
  let 一覧: Awaited<ReturnType<FrontProductList["カードを読む"]>> = [];
  await step(1, async () => { await new FrontFavorite(page).login(メール, 会員のパスワード); });
  await step(2, async () => { expect(await list.openKeyword(店舗の入口.本店, 語), "商品名での検索結果の応答").toBeLessThan(400); });
  await step(3, async () => { 一覧 = await list.カードを読む(); });
  await expected(async () => {
    const u = 一覧.find((c) => c.商品ID === ids.u);
    expect.soft(u !== undefined, "U-001-023 が商品一覧に表示される").toBe(true);
    expect.soft(u?.行.some((r) => r.価格 === 1200), `販売価格1200円が表示される（表示された価格: ${u?.行.map((r) => r.価格).join("・")}）`).toBe(true);
    expect.soft(u?.行.some((r) => r.在庫 === 4), `在庫4が表示される（表示された在庫: ${u?.行.map((r) => r.在庫).join("・")}）`).toBe(true);
    expect.soft(u?.行.some((r) => !/^(NM|ニアミント)/.test(r.状態) && r.状態 !== ""), `NM以外の状態が表示される（表示された状態: ${u?.行.map((r) => r.状態).join("・")}）`).toBe(true);
    expect.soft(u?.お気に入り済み, "お気に入りの状態（登録済み）").toBe(true);
    expect.soft(u?.通知ボタン.some((b) => b.依頼済み), "入荷通知の状態（依頼済み）").toBe(true);
    expect.soft(一覧.some((c) => c.商品ID === ids.k), "ECCUBEで引き当てられない UNKNOWN-001-023 は表示されない").toBe(false);
  });
});
