/**
 * F05-04 ネット買取商品詳細（フロント）。正本: cases/F05-04_test_cases.tsv
 *
 * 実装しなかったケース（理由は PM への報告に書く）:
 * - 外部の商品検索サービスの索引から出る一覧を確かめる 004・021・022・024〜030・042・050・051・054・062・065（055・060・061・063 は、索引を使わない部分だけを確かめるので実装した）
 * - 販売側の販促バナーを DB へ直接設定する 056
 * - 共有のマスタ（カードセット・ブロック・イラストレーター）の値を使う 019
 * - DB での準備が要る 017（販売数量）・044〜046（旧商品コード対応。アプリに旧商品コードから転送する入口が無い）
 * 002・003（SP版のパンくずリスト）は f05-04-sp.spec.ts。
 *
 * 画面の作り（アプリの Purchase/detail.twig で確かめた）:
 * - 言語・商品クラスはアドレスの lang（言語のコード JP・EN）・class（商品規格ID）で指定する。正本の「言語EN」「商品クラスEN-EX」はそれに当てた。
 * - 正本の状態「EX」は、アプリの状態のマスタ（NM・SP・MP・HP・OT）に無いので SP に読み替える（シードの注記に出る）。
 * - 価格の表は、言語ごとにその言語の先頭の商品規格の1行だけを出す。
 * - 金額は「1,200」のように桁区切りで出る。
 * ネット買取カートはブラウザのセッションに持つ（ログインは要らない）。ケースごとに新しいブラウザで始まるので、開始時のカートは空。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { NetBuyCartPage, NetBuyDetailPage, カテゴリ一覧の全体, カテゴリ一覧の全体を読む, カテゴリ一覧の描画を待つ, 販売側の商品一覧を開く } from "../../pages/front/f05_04_net_detail";
import { F0504カテゴリ, f0504カートのCookie, f0504商品 } from "../../seeds/f05-04";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const ファイル名 = (src: string) => src.split("?")[0].split("/").pop() ?? "";

/** 開いて、応答が400未満で商品名の見出しが見えることを確かめる */
async function 詳細を開く(page: Page, 商品ID: string, 指定?: { 言語?: string; 商品クラス?: string }): Promise<NetBuyDetailPage> {
  const d = new NetBuyDetailPage(page);
  const status = await d.開く(商品ID, 指定);
  expect(status, `商品ID ${商品ID} のネット買取商品詳細の応答`).toBeLessThan(400);
  await expect(d.商品名, "ネット買取商品詳細の商品名の見出し").toBeVisible();
  return d;
}

/**
 * 正本の手順「ネット買取カート画面を開く」。開いたときに出る「ご案内」のモーダル（まとめて買取の案内）は明細の行を覆うので、閉じてから確かめる
 * （閉じる操作は正本の外の補い。カートの中身は変えない）
 */
async function カートを開く(cart: NetBuyCartPage): Promise<void> {
  await cart.開く();
  if (await cart.ご案内を閉じる()) note("ネット買取カートを開いたときに出た「ご案内」のモーダル（まとめて買取の案内）は、明細の行を覆うので「閉じる」で閉じてから確かめた（正本の外の補い）");
}

/** 開始時のネット買取カートが空であること（新しいブラウザで始める） */
async function カートを空で始める(page: Page): Promise<void> {
  await page.context().clearCookies();
  note("開始前にブラウザのCookie（サイトデータ）を消し、新しいセッションで始めた");
}

// ---- 001 ----
caseTest("IT-F05-04-001", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-001〕")); await expect(d.カード説明, "カード説明の領域（読み込みの済んだ画面）").toBeVisible(); });
  await expected(async () => {
    expect(await d.文の数("このカードはこんなデッキで使われています"), "「このカードはこんなデッキで使われています」の領域の数").toBe(0);
  });
});

// ---- 007 ----
caseTest("IT-F05-04-007", async ({ page, notes, step, expected }) => {
  const 見る = async (d: NetBuyDetailPage) => ({
    言語切替: await d.言語切替.count(), 状態: await d.状態の列.count(), 他のバージョン: await d.他のバージョンボタン.count(),
    査定例: await d.査定例はこちら.count(), カード説明: await d.カード説明.count(),
  });
  // カード商品の側は「表示されている」ことを確かめるので、見えている要素だけを数える（count() は見えない要素も数える）。
  // サプライ商品の側は「表示されない」ことなので、見えない要素も含めて数える（今までどおり）
  const 見えている数 = async (l: import("@playwright/test").Locator) => (await l.all()).length === 0 ? 0
    : (await Promise.all((await l.all()).map((e) => e.isVisible().catch(() => false)))).filter(Boolean).length;
  const 見えているものを見る = async (d: NetBuyDetailPage) => ({
    言語切替: await 見えている数(d.言語切替), 状態: await 見えている数(d.状態の列), 他のバージョン: await 見えている数(d.他のバージョンボタン),
    査定例: await 見えている数(d.査定例はこちら), カード説明: await 見えている数(d.カード説明),
  });
  let カード!: Awaited<ReturnType<typeof 見る>>;
  let サプライ!: Awaited<ReturnType<typeof 見る>>;
  // カード商品の側の確かめは、カード商品の画面を撮る手順1の中で行う（サプライ商品の画面の帯にカードの項目が並ばないように）
  await step(1, async () => {
    const d = await 詳細を開く(page, notes.get("〔商品ID-F0504-007A〕")); カード = await 見えているものを見る(d);
    expect.soft(カード.言語切替, "カード商品の言語切替のボタンの数（見えているもの）").toBeGreaterThan(0);
    expect.soft(カード.状態, "カード商品の状態の列の数（見えているもの）").toBeGreaterThan(0);
    expect.soft(カード.他のバージョン, "カード商品の「他のバージョン」の数（見えているもの）").toBeGreaterThan(0);
    expect.soft(カード.査定例, "カード商品の「査定例はこちら」の数（見えているもの）").toBeGreaterThan(0);
    expect.soft(カード.カード説明, "カード商品のカード説明の数（見えているもの）").toBeGreaterThan(0);
  });
  await step(2, async () => { const d = await 詳細を開く(page, notes.get("〔商品ID-F0504-007B〕")); サプライ = await 見る(d); });
  await expected(async () => {
    expect.soft(サプライ.言語切替, "サプライ商品の言語切替のボタンの数").toBe(0);
    expect.soft(サプライ.状態, "サプライ商品の状態の列の数").toBe(0);
    expect.soft(サプライ.他のバージョン, "サプライ商品の「他のバージョン」の数").toBe(0);
    expect.soft(サプライ.査定例, "サプライ商品の「査定例はこちら」の数").toBe(0);
    expect.soft(サプライ.カード説明, "サプライ商品のカード説明の数").toBe(0);
  });
});

// ---- 008・009（買取価格の境界） ----
caseTest("IT-F05-04-008", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-008〕")); await expect(d.見えている価格の表, "価格の表").toBeVisible(); });
  await expected(async () => {
    expect.soft(await d.数量.count(), "商品数の欄の数").toBe(0);
    expect.soft(await d.マイナス.count(), "マイナスボタンの数").toBe(0);
    expect.soft(await d.プラス.count(), "プラスボタンの数").toBe(0);
    expect.soft(await d.カートに追加ボタン.count(), "カートに入れるボタンの数").toBe(0);
  });
});

caseTest("IT-F05-04-009", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-009〕")); await expect(d.見えている価格の表, "価格の表").toBeVisible(); });
  await expected(async () => {
    await expect.soft(d.数量, "商品数の欄").toBeVisible();
    await expect.soft(d.数量, "商品数の初期値").toHaveValue("1");
    await expect.soft(d.マイナス, "マイナスボタン").toBeVisible();
    await expect.soft(d.プラス, "プラスボタン").toBeVisible();
    await expect.soft(d.カートに追加ボタン, "カートに入れるボタン").toBeVisible();
  });
});

// ---- 010〜012（SNS） ----
caseTest("IT-F05-04-010", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-010〕")); });
  await expected(async () => {
    await expect.soft(d.シェアの領域, "SNSでシェアする領域").toBeVisible();
    await expect.soft(d.Xのアイコン, "SNSでシェアする領域のXのアイコン").toBeVisible();
    await expect.soft(d.LINEのアイコン, "SNSでシェアする領域のLINEのアイコン").toBeVisible();
  });
});

/** 共有の文から取り出したアドレス */
const 文の中のアドレス = (text: string): string[] => text.match(/https?:\/\/\S+/g) ?? [];
/**
 * 共有の文のアドレスを、同じ画面を指すかで比べられる形にする（2026-12-02 IT-F05-04-011・012）。
 * アプリは開いている画面の言語・商品クラスの指定（lang・class）をアドレスに足して共有する。同じ画面のアドレスなので、その2つの指定だけを外して比べる
 */
const 画面のアドレス = (u: string): string => {
  try { const x = new URL(u); x.searchParams.delete("lang"); x.searchParams.delete("class"); return x.toString().replace(/\?$/, ""); } catch { return u; }
};

caseTest("IT-F05-04-011", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  let 記録したURL = "";
  let 共有の文 = "";
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-011〕")); 記録したURL = page.url(); note(`記録した画面のURL: ${記録したURL}`); });
  await step(2, async () => {
    const opened = await d.SNSのアイコンを押す(d.Xのアイコン, page.context());
    共有の文 = new URL(opened).searchParams.get("text") ?? "";
    note(`Xのアイコンで開いた共有の画面: ${opened}（外部のXへは繋がず、開いたアドレスだけを読んだ）。共有の文: ${共有の文}`);
  });
  await expected(async () => {
    note(`共有の文のアドレス: ${文の中のアドレス(共有の文).join(" ")}（言語・商品クラスの指定 lang・class を外して、記録した画面のURLと比べた）`);
    expect(文の中のアドレス(共有の文).map(画面のアドレス), "Xで共有する対象のページURL（言語・商品クラスの指定を除く）").toContain(画面のアドレス(記録したURL));
  });
});

caseTest("IT-F05-04-012", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  let 記録したURL = "";
  let 共有の文 = "";
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-012〕")); 記録したURL = page.url(); note(`記録した画面のURL: ${記録したURL}`); });
  await step(2, async () => {
    const opened = await d.SNSのアイコンを押す(d.LINEのアイコン, page.context());
    const m = /\/R\/msg\/text\/(.*)$/.exec(new URL(opened).pathname + new URL(opened).search);
    共有の文 = m ? decodeURIComponent(m[1]) : "";
    note(`LINEのアイコンで開いた共有の画面: ${opened}（外部のLINEへは繋がず、開いたアドレスだけを読んだ）。共有の文: ${共有の文}`);
  });
  await expected(async () => {
    note(`共有の文のアドレス: ${文の中のアドレス(共有の文).join(" ")}（言語・商品クラスの指定 lang・class を外して、記録した画面のURLと比べた）`);
    expect(文の中のアドレス(共有の文).map(画面のアドレス), "LINEで共有する対象のページURL（言語・商品クラスの指定を除く）").toContain(画面のアドレス(記録したURL));
  });
});

// ---- 013（EN・EN-EX を指定して開く） ----
caseTest("IT-F05-04-013", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔商品ID-F0504-013〕");
  const p = f0504商品("F0504-CARD-001-013");
  const enEx = p.規格["EN-EX"];
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, id, { 言語: "EN", 商品クラス: enEx }); });
  await expected(async () => {
    expect.soft(await d.言語ボタンは選択状態("EN"), "言語ENが選択状態").toBe(true);
    expect.soft(await d.選ばれている商品クラス(), "選択状態の商品クラス（EN-EXの商品規格ID）").toBe(enEx);
    expect.soft(await d.言語ボタンは非活性("EN"), "ENの言語切替が非活性").toBe(true);
    await expect.soft(d.言語ラベル, "商品名の先頭の言語").toHaveText("EN");
    expect.soft(await d.言語ラベルは商品名の前にある(), "言語のラベルが商品名の先頭にある").toBe(true);
    expect.soft((await d.見えている商品画像()).map(ファイル名), "表示されている商品画像（EN-EX用の画像）").toContain(ファイル名(p.画像["EN-EX"]));
    expect.soft(d.url.searchParams.get("lang"), "URLの言語の指定").toBe("EN");
    expect.soft(d.url.searchParams.get("class"), "URLの商品クラスの指定（EN-EX）").toBe(enEx);
  });
});

// ---- 014（言語切替） ----
caseTest("IT-F05-04-014", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔商品ID-F0504-014〕");
  const p = f0504商品("F0504-CARD-001-014");
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, id, { 言語: "JP", 商品クラス: p.規格["JP-NM"] }); });
  await step(2, async () => { await d.言語ボタンを押す("EN"); });
  await expected(async () => {
    expect.soft(d.url.pathname, "表示している商品の詳細画面").toMatch(new RegExp(`/purchase/detail/${id}$`));
    expect.soft(await d.言語ボタンは選択状態("EN"), "言語ENの詳細（ENが選択状態）").toBe(true);
    expect.soft(d.url.searchParams.get("lang"), "URLの言語").toBe("EN");
    expect.soft(d.url.searchParams.get("class"), "URLの商品クラス（ENの先頭の商品クラスEN-NM）").toBe(p.規格["EN-NM"]);
  });
});

// ---- 015（商品クラス切替） ----
caseTest("IT-F05-04-015", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔商品ID-F0504-015〕");
  const p = f0504商品("F0504-CARD-001-015");
  const jpEx = p.規格["JP-EX"];
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, id, { 言語: "JP", 商品クラス: p.規格["JP-NM"] }); });
  await step(2, async () => {
    const link = d.商品クラスのリンク(jpEx);
    if ((await link.count()) === 0) throw new Error(`状態の欄に商品クラスJP-EX（商品規格ID ${jpEx}）を選ぶリンクが無い。表示されている行: ${(await d.見えている価格の行()).join(" / ")}`);
    await link.click();
  });
  await expected(async () => {
    expect.soft(await d.選ばれている商品クラス(), "選択状態の商品クラス（JP-EX）").toBe(jpEx);
    expect.soft((await d.見えている商品画像()).map(ファイル名), "表示されている商品画像（JP-EX用の画像）").toContain(ファイル名(p.画像["JP-EX"]));
    expect.soft(d.url.searchParams.get("lang"), "URLの言語").toBe("JP");
    expect.soft(d.url.searchParams.get("class"), "URLの商品クラス（JP-EX）").toBe(jpEx);
  });
});

// ---- 016（画像の拡大） ----
caseTest("IT-F05-04-016", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-CARD-001-016");
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-016〕")); });
  await step(2, async () => { await d.画像拡大ボタン.click(); });
  await expected(async () => {
    await expect.soft(d.拡大表示, "商品画像の拡大表示").toBeVisible();
    expect.soft(ファイル名((await d.拡大画像.getAttribute("src")) ?? ""), "拡大画像（商品の画像）").toBe(ファイル名(p.画像["JP-NM"]));
  });
});

// ---- 020（パワー・タフネス・忠誠度なし） ----
caseTest("IT-F05-04-020", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  let 項目: string[] = [];
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-020〕"));
    await expect(d.カード説明, "カード説明の領域").toBeVisible();
    項目 = await d.カード説明の項目名();
    note(`カード説明の項目: ${項目.join("、")}`);
  });
  await expected(async () => {
    expect.soft(項目, "カード説明の項目（パワー・タフネス）").not.toContain("パワー・タフネス");
    expect.soft(項目, "カード説明の項目（忠誠度）").not.toContain("忠誠度");
  });
});

// ---- 033・034（数量の増減） ----
caseTest("IT-F05-04-033", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-033〕")); await expect(d.数量, "商品数").toHaveValue("1"); });
  await step(2, async () => { await d.プラスを押す(1); });
  await expected(async () => { await expect(d.数量, "商品数").toHaveValue("2"); });
});

caseTest("IT-F05-04-034", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-034〕")); await expect(d.数量, "商品数").toHaveValue("1"); });
  await step(2, async () => { await d.プラスを押す(1); await expect(d.数量, "プラスのあとの商品数").toHaveValue("2"); });
  await step(3, async () => { await d.マイナスを押す(1); });
  await expected(async () => { await expect(d.数量, "商品数").toHaveValue("1"); });
});

// ---- 035・036（カートへ追加） ----
function カートへ追加して確かめる(id: string, label: string, プラス: number, 期待の数量: string) {
  return async ({ page, notes, step, expected }: CaseCtx) => {
    await カートを空で始める(page);
    const 商品ID = notes.get(label);
    let d!: NetBuyDetailPage;
    const cart = new NetBuyCartPage(page);
    await step(1, async () => { d = await 詳細を開く(page, 商品ID); });
    await step(2, async () => { await d.プラスを押す(プラス); note(`プラスを${プラス}回押したあとの商品数: ${await d.数量.inputValue()}`); });
    await step(3, async () => { const r = await d.カートに追加を押す(); note(`「カートに追加」の応答 ${r.応答}・知らせ「${r.知らせ}」`); });
    await step(4, async () => { await カートを開く(cart); });
    await expected(async () => {
      await expect.soft(cart.行(商品ID), `ネット買取カートの商品ID ${商品ID} の行が1行であること`).toHaveCount(1);
      await expect.soft(cart.数量欄(商品ID), `ネット買取カートの商品ID ${商品ID} の行の商品数（${id}）`).toHaveValue(期待の数量);
    });
  };
}
caseTest("IT-F05-04-035", カートへ追加して確かめる("035", "〔商品ID-F0504-035〕", 1, "2"));
caseTest("IT-F05-04-036", カートへ追加して確かめる("036", "〔商品ID-F0504-036〕", 19, "20"));

// ---- 037（上限超過と規格の指定なし） ----
// 正本の期待結果「手順2では上限超過のダイアログ、手順3では『カートに追加』付近の追加失敗の通知」は、表示の形と位置も確かめる。
// - 上限超過のダイアログ: ブラウザのダイアログ、または画面の上に開いたダイアログ（モーダル）に上限超過の文が出ること（設計 0305 F05-04 の画面のふるまい
//   「上限超過のダイアログを表示する」、F05-05 の表示メッセージ F05-05-MSG-001「ブラウザダイアログまたはモーダル内」）。
// - 「カートに追加」付近の追加失敗の通知: 追加失敗の文の知らせが、押した「カートに追加」ボタンの付近に出ること（設計 0305 F05-04「押した『カートに追加』の付近に
//   追加失敗を通知する」）。付近は、知らせとボタンの間が画面の上で縦・横とも 付近の幅 ピクセル以内とした。
const 付近の幅 = 100;
const 上限超過の文 = "同一商品をカートに追加できるのは20点までです。";
const 追加失敗の文 = "カートへの追加に失敗しました。しばらくしてから再度お試しください。";
caseTest("IT-F05-04-037", async ({ page, notes, step, expected }) => {
  await カートを空で始める(page);
  const 商品ID = notes.get("〔商品ID-F0504-037〕");
  let d!: NetBuyDetailPage;
  const cart = new NetBuyCartPage(page);
  let 手順2 = { 応答: 0, 知らせ: "" };
  let 手順3 = { 応答: 0, 知らせ: "" };
  // ブラウザのダイアログ（alert など）の文を控える（出たら OK で閉じる）
  const ブラウザのダイアログ: string[] = [];
  page.on("dialog", (dlg) => { ブラウザのダイアログ.push(dlg.message()); dlg.accept().catch(() => undefined); });
  note(`「カートに追加」付近は、知らせと「カートに追加」ボタンの間が画面の上で縦・横とも ${付近の幅} ピクセル以内とした`);
  await step(1, async () => {
    d = await 詳細を開く(page, 商品ID);
    await d.数量を入れる("20");
    await expect(d.数量, "買取数量").toHaveValue("20");
    const r = await d.カートに追加を押す();
    note(`手順1の「カートに追加」: 応答 ${r.応答}・知らせ「${r.知らせ}」`);
  });
  await step(2, async () => {
    await d.再読み込み();
    await expect(d.数量, "再読み込み後の買取数量").toHaveValue("1");
    const 前 = ブラウザのダイアログ.length;
    手順2 = await d.カートに追加を押す();
    const ダイアログの文 = ブラウザのダイアログ.slice(前);
    note(`手順2の「カートに追加」: 応答 ${手順2.応答}・知らせ「${手順2.知らせ}」・ブラウザのダイアログ ${ダイアログの文.length ? ダイアログの文.map((m) => `「${m}」`).join("") : "無し"}`);
    await expect.soft(d.出ている知らせ, "手順2の知らせに上限超過の文が出ること").toContainText(上限超過の文);
    const モーダル = await d.開いたダイアログ(上限超過の文).count();
    const 形 = ダイアログの文.some((m) => m.includes(上限超過の文)) ? "ブラウザのダイアログ" : モーダル > 0 ? "画面の上に開いたダイアログ" : "ダイアログでない知らせ（画面共通の知らせ）";
    note(`手順2の上限超過の文の出方: ${形}`);
    expect.soft(形 !== "ダイアログでない知らせ（画面共通の知らせ）", "手順2の上限超過の文が、ダイアログ（ブラウザのダイアログ、または画面の上に開いたダイアログ）で表示されること").toBe(true);
  });
  await step(3, async () => {
    await d.再読み込み();
    await d.カートに追加の規格の指定を空にする();
    note("開発者ツールでの書き換えの代わりに、画面のスクリプトで「カートに追加」の規格の指定（data-productclass）を空にした");
    手順3 = await d.カートに追加を押す();
    note(`手順3の「カートに追加」: 応答 ${手順3.応答}・知らせ「${手順3.知らせ}」`);
    await expect.soft(d.出ている知らせ, "手順3の知らせに追加失敗の文が出ること").toContainText(追加失敗の文);
    const 間 = await d.知らせとカートに追加の間();
    note(`手順3の知らせと「カートに追加」ボタンの位置（画面の上）: 知らせ ${間?.知らせ ?? "見えない"} ／ ボタン ${間?.ボタン ?? "見えない"} ／ 間 横 ${間?.横 ?? "-"}・縦 ${間?.縦 ?? "-"} ピクセル`);
    expect.soft(!!間 && 間.横 <= 付近の幅 && 間.縦 <= 付近の幅, `手順3の追加失敗の知らせが「カートに追加」ボタンの付近（縦・横とも ${付近の幅} ピクセル以内）に表示されること`).toBe(true);
  });
  await step(4, async () => { await カートを開く(cart); });
  await expected(async () => {
    expect.soft(手順2.知らせ, "手順2の上限超過の知らせの文").toBe(上限超過の文);
    expect.soft(手順3.知らせ, "手順3の追加失敗の知らせの文").toBe(追加失敗の文);
    await expect.soft(cart.行(商品ID), `ネット買取カートの商品ID ${商品ID} の行が1行であること`).toHaveCount(1);
    await expect.soft(cart.数量欄(商品ID), `ネット買取カートの商品ID ${商品ID} の行の商品数（20のまま）`).toHaveValue("20");
  });
});

// ---- 039（言語・商品クラス未指定） ----
caseTest("IT-F05-04-039", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-CARD-001-039");
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-039〕")); });
  await expected(async () => {
    expect.soft(await d.言語ボタンは選択状態("JP"), "先頭言語JPが選択状態").toBe(true);
    await expect.soft(d.価格の表("JP"), "JPの価格の表").toBeVisible();
    expect.soft(await d.選ばれている商品クラス(), "初期表示の商品クラス（JPの先頭JP-NM）").toBe(p.規格["JP-NM"]);
  });
});

// ---- 041（状態別の買取価格） ----
caseTest("IT-F05-04-041", async ({ page, notes, step, expected }) => {
  let 行: string[] = [];
  await step(1, async () => {
    const d = await 詳細を開く(page, notes.get("〔商品ID-F0504-041〕"), { 言語: "JP" });
    行 = await d.見えている価格の行();
    note(`価格の表の行: ${行.join(" / ")}（金額は桁区切りで比べた）`);
  });
  await expected(async () => {
    expect.soft(行.some((r) => /NM/.test(r) && /1,200/.test(r)), "状態JP-NMの行に買取価格1,200円").toBe(true);
    // 正本の状態EXは、アプリの状態のマスタに無く SP に読み替えた（pages/admin/f05_04_products.ts の 画面の状態）
    expect.soft(行.some((r) => /SP/.test(r) && /(^|[^\d,])800/.test(r)), "状態JP-EX（画面ではSPに読み替え）の行に買取価格800円").toBe(true);
  });
});

// ---- 043（未登録の商品ID） ----
caseTest("IT-F05-04-043", async ({ page, step, expected }) => {
  const 記録: { url: string; status: number }[] = [];
  await step(1, async () => {
    page.on("response", (r) => { if (r.request().resourceType() === "document") 記録.push({ url: r.url(), status: r.status() }); });
    note("開発者ツールの代わりに、ブラウザの画面の要求の応答を記録した");
  });
  await step(2, async () => { await new NetBuyDetailPage(page).開く("999999"); });
  await expected(async () => {
    const hit = 記録.filter((r) => new URL(r.url).pathname.endsWith("/purchase/detail/999999"));
    expect(hit.map((r) => r.status), "商品ID 999999 への要求の応答").toEqual([404]);
  });
});

// ---- 047・048（カード言語ラベル） ----
caseTest("IT-F05-04-047", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-047-A");
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-047〕"), { 言語: "EN", 商品クラス: p.規格["EN-NM"] }); });
  await step(2, async () => { note(`商品名「${await d.商品名.innerText()}」・カード言語ラベル「${(await d.言語ラベル.allInnerTexts()).join(",")}」`); });
  await expected(async () => {
    await expect.soft(d.言語ラベル, "商品名とは別のカード言語ラベル").toHaveText("EN");
    await expect.soft(d.商品名, "商品名（言語ラベルを含まない）").toHaveText(rc("F0504-047-A"));
  });
});

caseTest("IT-F05-04-048", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  let n = -1;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-048〕")); });
  await step(2, async () => { n = await d.言語ラベル.count(); });
  await expected(async () => { expect(n, "サプライ商品のカード言語ラベルの数").toBe(0); });
});

// ---- 049（査定例はこちら） ----
caseTest("IT-F05-04-049", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-049-A");
  let d!: NetBuyDetailPage;
  let モーダル = -1;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-049〕"), { 言語: "JP", 商品クラス: p.規格["JP-NM"] }); });
  await step(2, async () => {
    const before = page.url();
    await d.査定例はこちら.click();
    await page.waitForURL((u) => u.toString() !== before, { timeout: 15_000 }).catch(() => undefined);
    await page.waitForLoadState("load");
    モーダル = await d.開いているモーダルの数();
  });
  await expected(async () => {
    expect.soft(モーダル, "商品詳細画面上の開いているモーダルの数").toBe(0);
    expect.soft(new URL(page.url()).pathname, "遷移先（査定例ページ）").toMatch(/\/user_data\/purchase_example$/);
  });
});

// ---- 052・053（数量の上限・下限） ----
caseTest("IT-F05-04-052", async ({ page, notes, step, expected }) => {
  await カートを空で始める(page);
  const 商品ID = notes.get("〔商品ID-F0504-052〕");
  let d!: NetBuyDetailPage;
  const cart = new NetBuyCartPage(page);
  let 最大 = 0;
  await step(1, async () => { d = await 詳細を開く(page, 商品ID); });
  await step(2, async () => {
    for (let i = 0; i < 22; i++) { await d.プラスを押す(1); 最大 = Math.max(最大, Number(await d.数量.inputValue())); }
    note(`プラスを22回押す間の商品数の最大: ${最大}`);
  });
  await step(3, async () => { const r = await d.カートに追加を押す(); note(`「カートに追加」の応答 ${r.応答}・知らせ「${r.知らせ}」`); });
  await step(4, async () => { await カートを開く(cart); });
  await expected(async () => {
    expect.soft(最大, "プラスを押す間の商品数の最大（21以上にならない）").toBeLessThanOrEqual(20);
    await expect.soft(cart.行(商品ID), `ネット買取カートの商品ID ${商品ID} の行が1行であること`).toHaveCount(1);
    await expect.soft(cart.数量欄(商品ID), `ネット買取カートの商品ID ${商品ID} の行の商品数`).toHaveValue("20");
  });
});

caseTest("IT-F05-04-053", async ({ page, notes, step, expected }) => {
  await カートを空で始める(page);
  const 商品ID = notes.get("〔商品ID-F0504-053〕");
  let d!: NetBuyDetailPage;
  const cart = new NetBuyCartPage(page);
  let 最小 = Infinity;
  await step(1, async () => { d = await 詳細を開く(page, 商品ID); await expect(d.数量, "商品数").toHaveValue("1"); });
  await step(2, async () => {
    let 無効 = 0;
    for (let i = 0; i < 3; i++) { 無効 += await d.マイナスを押す(1); 最小 = Math.min(最小, Number(await d.数量.inputValue())); }
    note(`マイナスを3回押した（うち${無効}回は、画面がマイナスを無効にしていたので、その位置を押した）。押す間の商品数の最小: ${最小}`);
  });
  await step(3, async () => { const r = await d.カートに追加を押す(); note(`「カートに追加」の応答 ${r.応答}・知らせ「${r.知らせ}」`); });
  await step(4, async () => { await カートを開く(cart); });
  await expected(async () => {
    expect.soft(最小, "マイナスを押す間、商品数が0以下にならない（最小値が1以上）").toBeGreaterThanOrEqual(1);
    await expect.soft(cart.行(商品ID), `ネット買取カートの商品ID ${商品ID} の行が1行であること`).toHaveCount(1);
    await expect.soft(cart.数量欄(商品ID), `ネット買取カートの商品ID ${商品ID} の行の商品数`).toHaveValue("1");
  });
});

// ---- 057（カートに19点あるところへ1点） ----
caseTest("IT-F05-04-057", async ({ page, notes, step, expected }) => {
  const cookies = f0504カートのCookie.get("S-F05-04-LIMIT19-057");
  if (!cookies) throw new Error("シードがカートに19点入れたブラウザのCookieが無い");
  await page.context().clearCookies();
  await page.context().addCookies(cookies);
  note("シードでネット買取カートに同じ規格を19点入れたブラウザのCookieを、このケースのブラウザへ移して始めた");
  const 商品ID = notes.get("〔商品ID-F0504-057〕");
  let d!: NetBuyDetailPage;
  const cart = new NetBuyCartPage(page);
  let 追加 = { 応答: 0, 知らせ: "" };
  await step(1, async () => { d = await 詳細を開く(page, 商品ID); await expect(d.数量, "買取数量").toHaveValue("1"); });
  await step(2, async () => { 追加 = await d.カートに追加を押す(); note(`「カートに追加」の応答 ${追加.応答}・知らせ「${追加.知らせ}」`); });
  await step(3, async () => { await カートを開く(cart); });
  await expected(async () => {
    await expect.soft(cart.行(商品ID), `ネット買取カートの商品ID ${商品ID} の行が1行であること`).toHaveCount(1);
    await expect.soft(cart.数量欄(商品ID), `ネット買取カートの商品ID ${商品ID} の行の商品数（合計ちょうど20点）`).toHaveValue("20");
    expect.soft(追加.知らせ, "「カートに追加」のあとの知らせ（上限超過のダイアログでない）").not.toMatch(/までです/);
  });
});

// ---- 058（同じ規格を2回追加） ----
caseTest("IT-F05-04-058", async ({ page, notes, step, expected }) => {
  await カートを空で始める(page);
  const 商品ID = notes.get("〔商品ID-F0504-058〕");
  let d!: NetBuyDetailPage;
  const cart = new NetBuyCartPage(page);
  await step(1, async () => { d = await 詳細を開く(page, 商品ID); });
  await step(2, async () => {
    await d.プラスを押す(1);
    await expect(d.数量, "買取数量").toHaveValue("2");
    const r = await d.カートに追加を押す();
    note(`1回目の「カートに追加」: 応答 ${r.応答}・知らせ「${r.知らせ}」`);
  });
  await step(3, async () => {
    await d.再読み込み();
    await d.プラスを押す(2);
    await expect(d.数量, "買取数量").toHaveValue("3");
    const r = await d.カートに追加を押す();
    note(`2回目の「カートに追加」: 応答 ${r.応答}・知らせ「${r.知らせ}」`);
  });
  await step(4, async () => { await カートを開く(cart); });
  await expected(async () => {
    await expect.soft(cart.行(商品ID), `ネット買取カートの商品ID ${商品ID} の行が1行であること`).toHaveCount(1);
    await expect.soft(cart.数量欄(商品ID), `ネット買取カートの商品ID ${商品ID} の行の商品数（2回の追加の合計）`).toHaveValue("5");
  });
});

// ---- 059（状態ごとに買取価格が違う） ----
caseTest("IT-F05-04-059", async ({ page, notes, step, expected }) => {
  const id = notes.get("〔商品ID-F0504-059〕");
  const p = f0504商品("F0504-MIXPRICE-059");
  const 見る = async (d: NetBuyDetailPage) => ({
    数量: await d.数量.count(), マイナス: await d.マイナス.count(), プラス: await d.プラス.count(), カート: await d.カートに追加ボタン.count(),
    選択: await d.選ばれている商品クラス(),
  });
  let nm!: Awaited<ReturnType<typeof 見る>>;
  let ex!: Awaited<ReturnType<typeof 見る>>;
  await step(1, async () => { nm = await 見る(await 詳細を開く(page, id, { 言語: "JP", 商品クラス: p.規格["JP-NM"] })); note(`JP-NM: ${JSON.stringify(nm)}`); });
  await step(2, async () => { ex = await 見る(await 詳細を開く(page, id, { 言語: "JP", 商品クラス: p.規格["JP-EX"] })); note(`JP-EX: ${JSON.stringify(ex)}`); });
  await expected(async () => {
    expect.soft(nm.選択, "手順1で選ばれている商品クラス（JP-NM）").toBe(p.規格["JP-NM"]);
    expect.soft(nm.数量, "JP-NMの商品数の欄の数").toBe(1);
    expect.soft(nm.マイナス, "JP-NMのマイナスボタンの数").toBe(1);
    expect.soft(nm.プラス, "JP-NMのプラスボタンの数").toBe(1);
    expect.soft(nm.カート, "JP-NMのカートに入れるボタンの数").toBe(1);
    expect.soft(ex.選択, "手順2で選ばれている商品クラス（JP-EX）").toBe(p.規格["JP-EX"]);
    expect.soft(ex.数量, "JP-EXの商品数の欄の数").toBe(0);
    expect.soft(ex.マイナス, "JP-EXのマイナスボタンの数").toBe(0);
    expect.soft(ex.プラス, "JP-EXのプラスボタンの数").toBe(0);
    expect.soft(ex.カート, "JP-EXのカートに入れるボタンの数").toBe(0);
  });
});

// ==== 読み替えで実装したケース（005・006・055・060・061・063。依頼者の方針 2026-11-10） ====

// ---- 005（PC版） ----
caseTest("IT-F05-04-005", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-005〕"));
    await カテゴリ一覧の描画を待つ(page);
    note("カテゴリ「タルキール：龍嵐録」・販促バナーは、共有のカテゴリを書き換えないため、シード表どおりには用意していない。このケースが確かめる『PC版ではカテゴリ一覧が出て、パンくずリストが出ない』は、商品のカテゴリに依らない画面の作りで確かめた");
  });
  await expected(async () => {
    await expect.soft(d.カテゴリ一覧, "カテゴリ一覧").toBeVisible();
    expect.soft(await d.カテゴリ一覧の第一階層.count(), "カテゴリ一覧の第一階層の項目の数").toBeGreaterThan(0);
    await expect.soft(d.パンくず, "パンくずリスト（PC版では表示されない）").toBeHidden();
  });
});

// ---- 006（販売側のカテゴリ一覧との比較） ----
/** 販売側と買取側の画像が同じ部分（最新セットの枠の先頭）を写すよう、展開で伸びた画面を先頭へ戻してから、最新セットの枠の先頭に合わせる */
async function 最新セットの先頭を見せる(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.p-hareruya-category-sidebar [data-category-level1-container="latest-set"]').first().evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollBy(0, -60));
}

caseTest("IT-F05-04-006", async ({ page, notes, step, expected }) => {
  test.setTimeout(15 * 60_000); // 子を持つ項目をすべて展開して読む（販売側と買取側の両方）
  let 販売側!: カテゴリ一覧の全体;
  let 買取側!: カテゴリ一覧の全体;
  const 項目の数 = (x: カテゴリ一覧の全体) => x.reduce((a, g) => a + g.項目.length + g.項目.reduce((b, it) => b + it.子.length, 0), 0);
  await step(1, async () => {
    expect(await 販売側の商品一覧を開く(page), "販売側の商品一覧の応答").toBeLessThan(400);
    販売側 = await カテゴリ一覧の全体を読む(page);
    note(`販売側のカテゴリ一覧（枠ごとのすべての第一階層の名称・画像・子を持つか、子を持つ項目を展開したときの子）: ${項目の数(販売側)}項目 ${JSON.stringify(販売側)}`);
    await 最新セットの先頭を見せる(page);
  });
  await step(2, async () => {
    await 詳細を開く(page, notes.get("〔商品ID-F0504-006〕"));
    買取側 = await カテゴリ一覧の全体を読む(page);
    note(`ネット買取商品詳細のカテゴリ一覧: ${項目の数(買取側)}項目 ${JSON.stringify(買取側)}`);
    await 最新セットの先頭を見せる(page);
  });
  await expected(async () => {
    note("ツリーの構成と表示項目は、3つの枠（最新セット・フォーマット別・その他）のすべての第一階層の項目の名称・画像（カテゴリのバナー画像かアイコン画像の場所）・子を持つかと、"
      + "子を持つ項目をすべて展開したときの子（第二階層）の名称・画像・子を持つかで比べた。販促バナー（設計書の「販売側だけが表示する決済・受取・発送・ポイントの販促バナー」）はカテゴリ一覧の外の表示なので、比べる対象に入らない");
    await 最新セットの先頭を見せる(page);
    const latest = 買取側.find((g) => g.枠 === "latest-set");
    const others = 買取側.find((g) => g.枠 === "others");
    expect.soft(latest?.項目.length ?? 0, "最新セットの枠の第一階層の数（最新セットのカテゴリが1件以上）").toBeGreaterThan(0);
    expect.soft(others?.項目.length ?? 0, "その他の枠の第一階層の数（最新セット以外のカテゴリが1件以上）").toBeGreaterThan(0);
    for (const 枠 of 販売側.map((g) => g.枠)) {
      const a = 販売側.find((g) => g.枠 === 枠)!, b = 買取側.find((g) => g.枠 === 枠);
      expect.soft(b?.項目.map((x) => x.名前) ?? [], `枠「${枠}」の第一階層の名称の並びが販売側と同じ`).toEqual(a.項目.map((x) => x.名前));
      expect.soft(b?.項目 ?? [], `枠「${枠}」の各カテゴリの表示項目（名称・画像・子を持つか・子の表示）が販売側と同じ`).toEqual(a.項目);
    }
  });
});

// ---- 055（PC版。カテゴリ一覧のカテゴリを押す） ----
caseTest("IT-F05-04-055", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  let 移った先!: URL;
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-055A〕"));
    await カテゴリ一覧の描画を待つ(page);
  });
  await step(2, async () => {
    note("カテゴリ「タルキール：龍嵐録」は、実行の印つきのカテゴリ（最新セットの下の親と子）に代えた。子のカテゴリを押した");
    await d.サイドバーの子カテゴリを押す(rc(F0504カテゴリ.最新セットの親), rc(F0504カテゴリ.最新セットの子));
  });
  await step(3, async () => { 移った先 = new URL(page.url()); note(`遷移後の画面のURL: ${移った先.href}`); });
  await expected(async () => {
    note("並び順の指定は、アドレスの中の並び順を指定する項目と読んだ。商品A・Bが一覧に出ることは、検索サービスの索引を使うので確かめていない");
    await expect.soft(page.locator("body.purchase_search"), "ネット買取商品一覧の画面").toHaveCount(1);
    expect.soft(移った先.pathname, "遷移先のアドレス").toMatch(/\/purchase\/search\/cate\/\d+/);
    expect.soft([...移った先.searchParams.keys()].filter((k) => /orderby|sort/i.test(k)), "遷移先のアドレスにある並び順の指定").toEqual([]);
  });
});

// ---- 060・061・063（基本土地の組合せ） ----
/** パワー・タフネスの文「3 / 4」を、スラッシュの前後の空白を除いて比べる */
const 詰める = (s: string | undefined) => (s ?? "").replace(/\s+/g, "");

caseTest("IT-F05-04-060", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-CB060-A");
  let d!: NetBuyDetailPage;
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-060A〕"), { 言語: "EN", 商品クラス: p.規格["EN-EX"] });
    await expect(d.カード説明, "カード説明").toBeVisible();
    note("共通の検索結果が2件の比較商品Bは作っていない（基本土地は同名カードの一覧を出さない作りなので、期待結果の確かめに使わない）");
  });
  await expected(async () => {
    const 説明 = await d.カード説明の値();
    expect.soft(await d.言語ボタンは選択状態("EN"), "言語ENが選択状態").toBe(true);
    expect.soft(await d.選ばれている商品クラス(), "選択状態の商品クラス（EN-EXの商品規格ID）").toBe(p.規格["EN-EX"]);
    expect.soft(詰める(説明["パワー・タフネス"]), "カード説明のパワー・タフネス").toBe("3/4");
    expect.soft(Object.keys(説明), "カード説明の項目名").not.toContain("忠誠度");
    expect.soft(await d.数量.count(), "商品数の欄の数").toBe(0);
    expect.soft(await d.マイナス.count(), "マイナスボタンの数").toBe(0);
    expect.soft(await d.プラス.count(), "プラスボタンの数").toBe(0);
    expect.soft(await d.カートに追加ボタン.count(), "カートに入れるボタンの数").toBe(0);
    expect.soft(await d.同名カードの一覧.count(), "同名カードの一覧の区画の数").toBe(0);
  });
});

caseTest("IT-F05-04-061", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-CB061-A");
  let d!: NetBuyDetailPage;
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-061A〕"), { 言語: "JP", 商品クラス: p.規格["JP-EX"] });
    await expect(d.カード説明, "カード説明").toBeVisible();
    note("共通の検索結果が2件の比較商品Bは作っていない（基本土地は同名カードの一覧を出さない作りなので、期待結果の確かめに使わない）");
  });
  await expected(async () => {
    const 説明 = await d.カード説明の値();
    expect.soft(await d.言語ボタンは選択状態("JP"), "言語JPが選択状態").toBe(true);
    expect.soft(await d.選ばれている商品クラス(), "選択状態の商品クラス（JP-EXの商品規格ID）").toBe(p.規格["JP-EX"]);
    expect.soft(説明["忠誠度"], "カード説明の忠誠度").toBe("5");
    expect.soft(Object.keys(説明), "カード説明の項目名").not.toContain("パワー・タフネス");
    await expect.soft(d.数量, "商品数の欄").toBeVisible();
    await expect.soft(d.数量, "商品数の初期値").toHaveValue("1");
    await expect.soft(d.マイナス, "マイナスボタン").toBeVisible();
    await expect.soft(d.プラス, "プラスボタン").toBeVisible();
    await expect.soft(d.カートに追加ボタン, "カートに入れるボタン").toBeVisible();
    expect.soft(await d.同名カードの一覧.count(), "同名カードの一覧の区画の数").toBe(0);
  });
});

caseTest("IT-F05-04-063", async ({ page, notes, step, expected }) => {
  const p = f0504商品("F0504-CB063-A");
  let d!: NetBuyDetailPage;
  await step(1, async () => {
    d = await 詳細を開く(page, notes.get("〔商品ID-F0504-063A〕"), { 言語: "ZZ", 商品クラス: "UNKNOWN-CLASS" });
    await expect(d.カード説明, "カード説明").toBeVisible();
    note("共通の検索結果が2件の比較商品Bは作っていない（基本土地は同名カードの一覧を出さない作りなので、期待結果の確かめに使わない）");
  });
  await expected(async () => {
    const 説明 = await d.カード説明の値();
    expect.soft(await d.言語ボタンは選択状態("JP"), "先頭言語JPが選択状態").toBe(true);
    expect.soft(await d.選ばれている商品クラス(), "選択状態の商品クラス（JPの先頭の商品クラスJP-NMの商品規格ID）").toBe(p.規格["JP-NM"]);
    expect.soft(詰める(説明["パワー・タフネス"]), "カード説明のパワー・タフネス").toBe("3/4");
    expect.soft(Object.keys(説明), "カード説明の項目名").not.toContain("忠誠度");
    await expect.soft(d.数量, "商品数の欄").toBeVisible();
    await expect.soft(d.数量, "商品数の初期値").toHaveValue("1");
    await expect.soft(d.マイナス, "マイナスボタン").toBeVisible();
    await expect.soft(d.プラス, "プラスボタン").toBeVisible();
    await expect.soft(d.カートに追加ボタン, "カートに入れるボタン").toBeVisible();
    expect.soft(await d.同名カードの一覧.count(), "同名カードの一覧の区画の数").toBe(0);
  });
});
