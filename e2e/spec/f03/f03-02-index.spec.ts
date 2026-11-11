/**
 * F03-02 商品詳細のうち、検索サービスの索引に載せた商品で確かめるケース（001・096〜099）。
 * 正本: cases/F03-02_test_cases.tsv。シード: seeds/f03-02.ts の末尾（索引用の組をまとめて作り、フィードを1回送って反映を待つ）。
 *
 * 画面に合わせて読んだこと（手順の注記に残す）:
 * - 正本の商品名には実行の印が付いている。
 * - 「他のバージョンも見る」の欄は、規格（状態）ごとに商品カードが並ぶ。状態EXは手元の環境に無いので SP として扱う（シードと同じ）。
 */
import { Dialog, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { 有効な入荷通知依頼の件数 } from "../../db/f03_01";
import { FrontDetail, 店 } from "../../pages/front/f03_02_detail";
import { FrontProductList, カートの中身 } from "../../pages/front/f03_01_product_list";
import { FrontFavorite } from "../../pages/front/f03_08_favorite";
import { FrontRestock } from "../../pages/front/f03_07_restock_notify";
import { F0302の他版, memberOf } from "../../seeds/f03-02";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-F03-02-001", async ({ page, notes, step, expected }) => {
  const list = new FrontProductList(page);
  const detail = new FrontDetail(page);
  const 商品ID = notes.get("〔商品ID-F0302-共有-BASE-CARD〕");
  const 名 = rc("結合試験カード");
  const 開いた: Record<string, { url: string; 商品名: string }> = {};
  for (const [n, shop, 入口] of [[1, "本店", 店.本店], [2, "TC大阪支店", 店.TC大阪支店]] as const) {
    await step(n, async () => {
      expect(await list.openKeyword(入口, 名), `${shop}の商品一覧の応答`).toBeLessThan(400);
      await list.カードの商品名を押す(商品ID);
      開いた[shop] = { url: page.url(), 商品名: await detail.商品名の文() };
    });
  }
  note(`商品一覧は、商品名（印つきの「${名}」）で検索して開き、一覧の商品カードの商品名を押して商品詳細を開いた`);
  await expected(async () => {
    const host = new URL(BASE_URL).host;
    for (const [shop, 入口] of [["本店", 店.本店], ["TC大阪支店", 店.TC大阪支店]] as const) {
      const u = new URL(開いた[shop].url);
      expect.soft(u.host, `${shop}から開いた商品詳細のドメインが同じ（${host}）`).toBe(host);
      expect.soft(u.pathname, `${shop}から開いた商品詳細のコンテキストルートが ${入口}/ のまま`).toBe(`${入口}/products/detail/${商品ID}`);
      expect.soft(開いた[shop].商品名, `${shop}の商品詳細に「結合試験カード」が表示される`).toContain(名);
    }
  });
});

/** 096・097: 会員でログインし、基準カードの商品詳細の他のバージョンの欄で、お気に入りカードの表示を見る */
function 他版のお気に入り(o: { n: "096" | "097"; 入口: string; 店名: string; お気に入り表示: boolean }) {
  return async ({ page, notes, step, expected }: CaseCtx) => {
    const detail = new FrontDetail(page);
    const m = memberOf(`f0302-member-${o.n}`);
    const B = notes.get(`〔商品ID-F0302-${o.n}B〕`);
    let 読んだ: Awaited<ReturnType<FrontDetail["他のバージョンを読む"]>> = [];
    await step(1, async () => {
      const fav = new FrontFavorite(page, `${BASE_URL}${o.入口}`);
      const 入力した = await fav.login(m.mail, m.password);
      if (!入力した) note(`${o.店名}のログイン画面は、ログイン済みのため出なかった`);
    });
    await step(2, async () => {
      expect((await detail.open(o.入口, notes.get(`〔商品ID-F0302-${o.n}A〕`)))?.status() ?? 0, `${o.店名}の基準カードの商品詳細の応答`).toBeLessThan(400);
    });
    await step(3, async () => {
      await detail.他のバージョンのボタン.first().click({ timeout: 10_000 }).catch(() => undefined);
      await detail.他のバージョンを待つ();
      読んだ = (await detail.他のバージョンを読む()).filter((c) => c.商品ID === B);
    });
    await expected(async () => {
      expect(読んだ.length, "他のバージョンの欄に、お気に入りカード（同じカードの別の商品）が出ている").toBeGreaterThan(0);
      if (o.お気に入り表示) {
        expect.soft(読んだ.every((c) => c.お気に入りボタン && c.お気に入り済み), "お気に入りカードが、お気に入り登録中（お気に入りのボタンが選択済み）として表示される").toBe(true);
      } else {
        expect.soft(読んだ.some((c) => c.お気に入り済み), "お気に入りカードに、お気に入り登録中の表示が出ない").toBe(false);
        note(`お気に入りのボタンそのものは ${読んだ.some((c) => c.お気に入りボタン) ? "表示されていた（登録中の印は無い）" : "表示されていなかった"}`);
      }
    });
  };
}

caseTest("IT-F03-02-096", 他版のお気に入り({ n: "096", 入口: 店.本店, 店名: "本店", お気に入り表示: true }));
caseTest("IT-F03-02-097", 他版のお気に入り({ n: "097", 入口: 店.TC大阪支店, 店名: "TC大阪支店", お気に入り表示: false }));

caseTest("IT-F03-02-098", async ({ page, notes, step, expected }) => {
  const detail = new FrontDetail(page);
  const B = notes.get("〔商品ID-F0302-098B〕");
  const 規格: Record<"NM" | "SP", string> = { NM: "", SP: "" };
  const 警告: string[] = [];
  page.on("dialog", (d: Dialog) => { 警告.push(d.message()); d.accept().catch(() => {}); });
  let カート: { 規格ID: string; 数量: number; 名前: string }[] = [];
  await step(1, async () => {
    expect((await detail.open(店.本店, notes.get("〔商品ID-F0302-098A〕")))?.status() ?? 0, "一括基準カードの商品詳細の応答").toBeLessThan(400);
  });
  await step(2, async () => {
    await detail.他のバージョンを待つ();
    for (const [状態, 数] of [["NM", "1"], ["SP", "2"]] as const) {
      const card = detail.他のバージョンの商品(B, 状態);
      await expect(card, `他のバージョンの欄に一括他版カードの ${状態} がある`).toHaveCount(1);
      規格[状態] = (await detail.カードのカートに追加(card).getAttribute("data-productclass")) ?? "";
      await detail.カードの数量(card).fill(数);
    }
    note("EX は手元の環境に無い状態なので、シードで作った SP（2番目の状態）の商品数を2にした");
  });
  await step(3, async () => {
    for (const 状態 of ["NM", "SP"] as const) {
      const card = detail.他のバージョンの商品(B, 状態);
      await Promise.all([
        page.waitForResponse((r) => /\/products\/add_cart\//.test(r.url()), { timeout: 30_000 }),
        detail.カードのカートに追加(card).click(),
      ]);
    }
    note("他のバージョンの欄の「カートに追加」は状態ごとのカードにあるので、NM と SP のカードの「カートに追加」をそれぞれ押した");
    if (警告.length) note(`押したあとに出た警告: ${警告.join(" / ")}`);
  });
  await step(4, async () => { カート = await カートの中身(page, 店.本店); });
  await expected(async () => {
    expect.soft(カート.find((x) => x.規格ID === 規格.NM)?.数量 ?? 0, "一括他版カードの NM が1点カートに入っている").toBe(1);
    expect.soft(カート.find((x) => x.規格ID === 規格.SP)?.数量 ?? 0, "一括他版カードの EX（SP）が2点カートに入っている").toBe(2);
  });
});

caseTest("IT-F03-02-099", async ({ page, notes, step, expected }) => {
  const detail = new FrontDetail(page);
  const front = new FrontRestock(page);
  const m = memberOf("f0302-member-099");
  const B = notes.get("〔商品ID-F0302-099B〕");
  const NM規格 = F0302の他版("S-F03-02-NOTIFYVER-099", "通知他版カード F0302-099-B").商品規格ID;
  const dialogs: Dialog[] = [];
  page.on("dialog", (d: Dialog) => { dialogs.push(d); });
  let 件数 = -1;
  await step(1, async () => { await front.login(m.mail, m.password); });
  await step(2, async () => {
    expect((await detail.open(店.本店, notes.get("〔商品ID-F0302-099A〕")))?.status() ?? 0, "通知基準カードの商品詳細の応答").toBeLessThan(400);
  });
  await step(3, async () => {
    await detail.他のバージョンを待つ();
    const card = detail.他のバージョンの商品(B).first();
    await expect(card, "他のバージョンの欄に通知他版カードがある").toHaveCount(1);
    const button = detail.カードの通知ボタン(card);
    expect(await button.getAttribute("data-productclass"), "押す通知ボタンは、通知他版カードの先頭の商品規格（NM）のもの").toBe(NM規格);
    const r = await front.press(button);
    note(`通知ボタンを押した結果: 画面右下の通知 ${r.通知が出た ? `「${r.通知の文}」` : "なし"}・確認のモーダル ${r.確認のモーダルが開いた ? "あり" : "なし"}・ログインモーダル ${r.ログインモーダルが開いた ? "あり" : "なし"}`);
  });
  await step(4, async () => {
    if (dialogs.length) {
      for (const d of dialogs) await d.accept().catch(() => {});
      note(`確認のポップアップ（${dialogs.map((d) => d.message()).join(" / ")}）で了承した`);
    } else if (await front.通知が出ているか()) {
      await front.通知の閉じるボタン.click().catch(() => {});
      note("通知ボタンを押すと依頼が送られ、確認のポップアップは出ず画面右下に完了の通知が出たので、その通知を閉じた（了承の操作に当たるものはこれだけ）");
    } else {
      note("確認のポップアップも完了の通知も出なかった");
    }
  });
  await step(5, async () => { 件数 = 有効な入荷通知依頼の件数(m.mail, NM規格); });
  await expected(async () => {
    expect(件数, "会員F0302-MEMBER-099に、通知他版カードの先頭の商品規格（NM）の入荷通知依頼が1件登録されている").toBe(1);
  });
});
