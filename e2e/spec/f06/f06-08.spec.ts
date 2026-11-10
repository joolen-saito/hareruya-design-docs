/**
 * F06-08 入荷待ち商品一覧。正本: cases/F06-08_test_cases.tsv
 * 全32ケースを実装する。入荷通知登録上限数（共有の設定）は書き換えない。S-F06-08-LIMIT がいまの値が20であることを画面で読んで確かめる（20でなければシードで止まる）。
 * 記録 review/F06-08_progress_2026-11-04.md（002〜004・009〜011・024・030〜032）、005〜008・012〜023・025〜027・034〜037 は 2026-11-11 に追加。
 *
 * 読み替え: 件数の表示は画面では「商品数: N点」で、正本は「N件」と書く。数字と「件」で比べる（032 と同じ。「点」と「件」の違いは判断待ち）。
 * 入荷待ち商品の1表示は、商品と言語の組（カード商品）。高額商品コードで束ねる作りは画面に無い（013 はその差で不合格になりうる）。
 */
import { Locator, test } from "@playwright/test";
import { 商品単位の依頼件数, 有効な依頼件数 } from "../../db/f03_07";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { FrontRestock } from "../../pages/front/f03_07_restock_notify";
import { NotifyListPage, 言語 } from "../../pages/front/f06_08_notifylist";
import { mailOf, passwordOf } from "../../seeds/f06-08";

const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

caseTest("IT-F06-08-002", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  await n.ログインする(mailOf("f0608_auth-002"), passwordOf("002"));
  await step(1, async () => { await n.ログアウトする(); });
  await step(2, async () => { await n.開く(); });
  await expected(async () => {
    expect.soft(n.path, "遷移した画面（会員ログイン画面）").toBe("/ja/mypage/login");
    expect.soft(await n.ログイン画面である(), "会員ログイン画面が表示される").toBe(true);
  });
});

function 零件(番号: string, 前半: string, 言: 言語) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const n = new NotifyListPage(page, 言);
    await n.ログインする(mailOf(前半), passwordOf(番号));
    await step(1, async () => { await n.開く(); });
    await expected(async () => {
      expect.soft(n.path, "入荷待ち商品一覧画面に留まる").toBe(`/${言}/mypage/notifylist`);
      expect.soft(await n.商品カード.count(), "入荷待ち商品がない").toBe(0);
      expect.soft(await n.見出し.isVisible(), "一覧の見出しが表示される").toBe(true);
      expect.soft(await n.マイページボタン.isVisible(), "マイページへのリンクが表示される").toBe(true);
      expect.soft(await n.案内文.count(), "入荷通知の案内（商品がある場合の説明文）が表示されない").toBe(0);
    });
  };
}
caseTest("IT-F06-08-003", 零件("003", "f0608_empty-003", "ja"));
caseTest("IT-F06-08-004", 零件("004", "f0608_empty-004", "en"));

function 空の案内(番号: string, 前半: string, 言: 言語, 文: string) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const n = new NotifyListPage(page, 言);
    await n.ログインする(mailOf(前半), passwordOf(番号));
    await step(1, async () => { await n.開く(); });
    await expected(async () => {
      expect.soft(await n.商品なしの案内.innerText().catch(() => ""), "画面上部の案内の文").toContain(文);
    });
  };
}
caseTest("IT-F06-08-030", 空の案内("030", "f0608_gfjp-030", "ja", "入荷待ち商品はありません。"));
caseTest("IT-F06-08-031", 空の案内("031", "f0608_gfen-031", "en", "No items waiting for restock."));

caseTest("IT-F06-08-024", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  await n.ログインする(mailOf("f0608_empty-024"), passwordOf("024"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.マイページボタン); });
  await expected(async () => { expect.soft(n.path, "遷移した画面（マイページ）").toMatch(/^\/ja\/mypage\/?$/); });
});

// ---- 通知が1件ある会員（グッズ商品の規格単位の通知。上限は書き換えない） ----
caseTest("IT-F06-08-009", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  await n.ログインする(mailOf("f0608_name-009"), passwordOf("009"));
  await step(1, async () => { await n.開く(); });
  let 上部 = "";
  await step(2, async () => { 上部 = await n.画面上部の文(); });
  await expected(async () => {
    expect.soft(await n.一覧画面である(), "入荷待ち商品一覧画面が表示される").toBe(true);
    expect.soft(上部, "画面上部に会員の氏名「晴屋太郎-009」が表示されない").not.toMatch(/晴屋|太郎-009/);
  });
});
caseTest("IT-F06-08-010", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  await n.ログインする(mailOf("f0608_breadcrumb-010"), passwordOf("010"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.現在地を押す(); });
  await expected(async () => {
    expect.soft(await n.現在地がリンクか(), "現在表示中ページが押下可能なリンクになっている").toBe(false);
    expect.soft(n.path, "入荷待ち商品一覧画面に留まる").toBe("/ja/mypage/notifylist");
  });
});
caseTest("IT-F06-08-011", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  await n.ログインする(mailOf("f0608_home-011"), passwordOf("011"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.パンくずホーム); });
  await expected(async () => { expect.soft(n.path, "遷移した画面（本店ECTOP）").toMatch(/^\/(ja\/?)?$/); });
});
caseTest("IT-F06-08-032", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  await n.ログインする(mailOf("f0608_single-032"), "Passw0rd-F0608032");
  await step(1, async () => { await n.開く(); });
  let 件数 = "";
  let 名前: string[] = [];
  await step(2, async () => { 件数 = await n.商品件数の表示(); 名前 = await n.商品名一覧(); });
  await expected(async () => {
    expect.soft(件数, "商品件数の表示").toMatch(/1\s*件/);
    expect.soft(名前, "表示された商品名（1商品だけ）").toEqual([rc("テスト単品通知-032")]);
  });
});

// ---- 一覧の件数・表示（カード商品・まとめて入荷通知を含む） ----
const 表示会員 = (番号: string) => ({ mail: mailOf(`f0608_display-${番号}`), pw: passwordOf(番号) });
const 並べる = (a: string[]): string[] => [...a].sort();
const 英字 = (i: number): string => String.fromCharCode(65 + i);

function 一覧の件数(番号: string, 前半: string, 商品コード: string[], 件数: number) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const n = new NotifyListPage(page);
    await n.ログインする(mailOf(前半), passwordOf(番号));
    await step(1, async () => { await n.開く(); });
    let 表示 = "";
    let 名前: string[] = [];
    await step(2, async () => { 表示 = await n.商品件数の表示(); 名前 = await n.商品名一覧(); });
    await expected(async () => {
      expect.soft(並べる(名前), `表示された商品名（${商品コード.length}商品）`).toEqual(並べる(商品コード.map(rc)));
      expect.soft(表示, "商品件数の表示").toMatch(new RegExp(`(^|\\D)${件数}\\s*件`));
      expect.soft(await n.案内文.count(), "入荷通知の案内が表示される").toBe(1);
    });
  };
}
caseTest("IT-F06-08-005", 一覧の件数("005", "f0608_basic-005", ["F0608-005A", "F0608-005B", "F0608-005C"], 3));
caseTest("IT-F06-08-006", 一覧の件数("006", "f0608_max20-006", Array.from({ length: 20 }, (_, i) => `F0608-006${英字(i)}`), 20));

// 007 登録上限の直前（19件）でまとめて入荷通知を押すと20件になる
caseTest("IT-F06-08-007", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const front = new FrontRestock(page);
  await n.ログインする(mailOf("f0608_limit19-007"), passwordOf("007"));
  const 会員ID = notes.get("〔会員ID-F0608-007〕");
  const 商品ID = notes.get("〔商品ID-F0608-007A〕");
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.商品名のリンク(n.商品の表示(rc("CARD-LIMIT19-007"))).first()); });
  let 結果 = { 通知が出た: false, 通知の文: "" };
  await step(3, async () => { 結果 = await front.press(front.bulkButton); });
  let 総数 = -1;
  let まとめて = { 有効: -1, 削除済み: -1 };
  await step(4, async () => { 総数 = 有効な依頼件数(会員ID); まとめて = 商品単位の依頼件数(会員ID, 商品ID); });
  await expected(async () => {
    expect.soft(結果.通知が出た && /設定/.test(結果.通知の文), "まとめて入荷通知の登録の完了が通知される").toBe(true);
    expect.soft(まとめて.有効, "CARD-LIMIT19-007の商品・JPに対するまとめて入荷通知の有効な件数").toBe(1);
    expect.soft(総数, "当該会員の有効な入荷通知の件数").toBe(20);
  });
});

// 008 登録上限（20件）に達していると、未登録の規格の入荷通知は上限超過のエラーになる
caseTest("IT-F06-08-008", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const front = new FrontRestock(page);
  await n.ログインする(mailOf("f0608_limit20-008"), passwordOf("008"));
  const SP規格 = notes.get("〔商品規格ID-F0608-008B〕");
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.商品名のリンク(n.商品の表示(rc("CARD-LIMIT20-008"))).first()); });
  let 結果 = { 通知が出た: false, 通知の文: "" };
  await step(3, async () => { 結果 = await front.press(front.classButton(SP規格)); });
  await expected(async () => {
    expect.soft(結果.通知の文, "上限超過のエラーの文").toMatch(/上限/);
  });
});

// 012 商品言語（JP・EN）ごとに別の表示になり、通知の状態と言語コードが出る
caseTest("IT-F06-08-012", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("012");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-LANG-012"));
  await step(1, async () => { await n.開く(); });
  const 言語ラベル: string[] = [];
  const 解除: number[] = [];
  const 選択: boolean[] = [];
  await step(2, async () => {
    for (const c of await 表示.all()) {
      言語ラベル.push((await n.言語ラベル(c).first().innerText().catch(() => "")).trim());
      解除.push(await n.規格の解除ボタン(c).count());
      選択.push(((await n.規格の解除ボタン(c).first().getAttribute("class").catch(() => "")) ?? "").includes("is-selected"));
    }
  });
  await expected(async () => {
    expect.soft(await 表示.count(), "CARD-LANG-012の表示の数（言語ごとに分かれる）").toBe(2);
    expect.soft(並べる(言語ラベル), "各表示に出る言語コード").toEqual(["EN", "JP"]);
    expect.soft(解除, "各表示に出る登録済みの入荷通知（解除ボタン）の数").toEqual([1, 1]);
    expect.soft(選択, "各表示の通知の状態が登録済み（選択中）").toEqual([true, true]);
  });
});

// 013 高額商品コードが同じ規格は1つの商品表示に束ねられ、別の高額商品コードは別の表示になる
caseTest("IT-F06-08-013", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("013");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-GROUP-013"));
  await step(1, async () => { await n.開く(); });
  const 行数: number[] = [];
  await step(2, async () => { for (const c of await 表示.all()) 行数.push(await n.条件の行(c).count()); });
  await expected(async () => {
    expect.soft(行数.length, "CARD-GROUP-013の商品表示の数（HP-A-013の束とHP-B-013で2つ）").toBe(2);
    expect.soft([...行数].sort(), "各商品表示に束ねられた規格の数（HP-A-013はNMとSPの2、HP-B-013は1）").toEqual([1, 2]);
  });
});

// 014 通知を設定した規格の状態・価格・解除ボタンだけが出る
caseTest("IT-F06-08-014", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("014");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-FILTER-014"));
  await step(1, async () => { await n.開く(); });
  let 状態: string[] = [];
  let 価格: string[] = [];
  let 解除 = -1;
  let ボタン = -1;
  await step(2, async () => {
    状態 = await n.状態の文(表示);
    価格 = await n.価格の文(表示);
    解除 = await n.規格の解除ボタン(表示).count();
    ボタン = await n.通知のボタン(表示).count();
  });
  await expected(async () => {
    expect.soft(状態, "表示された状態（通知を設定したNMだけ）").toEqual(["NM"]);
    expect.soft(価格.join(" "), "表示された価格（NMの1,111だけ。SPの2,222は出ない）").toMatch(/^¥?\s*1,111$/);
    expect.soft(解除, "解除ボタンの数（通知を設定したNMの1つ）").toBe(1);
    expect.soft(ボタン, "入荷通知のボタンの数（通知なしのSPのボタンが出ない）").toBe(1);
  });
});

// 015 個別メモがあればそれを、無ければカードの状態を表示する
caseTest("IT-F06-08-015", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("015");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-GROUP-015"));
  await step(1, async () => { await n.開く(); });
  let 状態: string[] = [];
  await step(2, async () => { 状態 = await n.状態の文(表示); });
  await expected(async () => {
    expect.soft(並べる(状態), "HP-A-015に属する状態欄（個別メモ「特記A」とカードの状態「SP」）").toEqual(["SP", "特記A"]);
  });
});

// 016 販売価格は桁区切りで表示される
caseTest("IT-F06-08-016", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("016");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-GROUP-016"));
  await step(1, async () => { await n.開く(); });
  let 価格: string[] = [];
  await step(2, async () => { 価格 = await n.価格の文(表示); });
  await expected(async () => {
    expect.soft(価格.length, "NM規格の価格の表示の数").toBe(1);
    expect.soft(価格.join(" "), "価格（123456が桁区切りの123,456。集計・再計算されない）").toMatch(/^¥?\s*123,456$/);
  });
});

// 017 商品画像がなければ代替画像
caseTest("IT-F06-08-017", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("017");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("NOIMAGE-PRODUCT-017"));
  await step(1, async () => { await n.開く(); });
  let src = "";
  let 読めた = false;
  await step(2, async () => {
    const img = n.商品画像(表示).first();
    src = (await img.getAttribute("src")) ?? "";
    読めた = await img.evaluate((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).catch(() => false);
  });
  await expected(async () => {
    expect.soft(src, "商品画像の表示（画像がないことを示す代替画像）").toMatch(/noimg/);
    expect.soft(読めた, "代替画像が読み込まれて表示されている").toBe(true);
  });
});

// ---- 商品画像・商品名・同名カード検索の遷移 ----
caseTest("IT-F06-08-019", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("019");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-LANG-019"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.商品画像のリンク(表示).first()); });
  await expected(async () => {
    supplement("「JPを指定した状態で開く」は、遷移先のアドレスの言語の指定（lang=JP）と、商品詳細画面で選ばれている言語で確かめた");
    expect.soft(n.path, "遷移した画面（商品詳細画面）").toBe(`/ja/products/detail/${notes.get("〔商品ID-F0608-019〕")}`);
    expect.soft(n.現在のURL.searchParams.get("lang"), "遷移先のアドレスの言語の指定").toBe("JP");
    expect.soft(await n.詳細の選択中の言語(), "商品詳細画面で選ばれている言語").toBe("JP");
  });
});
caseTest("IT-F06-08-020", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("020");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("HIGH-PRODUCT-020"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.商品画像のリンク(表示).first()); });
  await expected(async () => {
    supplement("「JPと高額商品コードHP-Z-020の規格を指定した状態で開く」は、遷移先のアドレスの言語（lang=JP）・規格（class=規格ID）の指定で確かめた");
    expect.soft(n.path, "遷移した画面（商品詳細画面）").toBe(`/ja/products/detail/${notes.get("〔商品ID-F0608-020〕")}`);
    expect.soft(n.現在のURL.searchParams.get("lang"), "遷移先のアドレスの言語の指定").toBe("JP");
    expect.soft(n.現在のURL.searchParams.get("class"), "遷移先のアドレスの規格の指定（高額商品コードHP-Z-020の規格）").toBe(notes.get("〔商品規格ID-F0608-020〕"));
  });
});
caseTest("IT-F06-08-021", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("021");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-LANG-021"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.商品名のリンク(表示).first()); });
  await expected(async () => {
    supplement("「ENを指定した状態で開く」は、遷移先のアドレスの言語の指定（lang=EN）と、商品詳細画面で選ばれている言語で確かめた");
    expect.soft(n.path, "遷移した画面（商品詳細画面）").toBe(`/ja/products/detail/${notes.get("〔商品ID-F0608-021〕")}`);
    expect.soft(n.現在のURL.searchParams.get("lang"), "遷移先のアドレスの言語の指定").toBe("EN");
    expect.soft(await n.詳細の選択中の言語(), "商品詳細画面で選ばれている言語").toBe("EN");
  });
});
caseTest("IT-F06-08-022", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("022");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-LANG-022"));
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { await n.押して遷移する(n.同名カード検索(表示).first()); });
  await expected(async () => {
    expect.soft(n.path, "遷移した画面（商品一覧画面）").toBe("/ja/products/search");
    expect.soft(n.現在のURL.searchParams.get("cardId"), "検索に使われたカードID").toBe(notes.get("〔カードID-F0608-022〕"));
  });
});

// 023 カード情報のない商品には、カード言語・同名カード検索・まとめて入荷通知の部品が出ない
caseTest("IT-F06-08-023", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("023");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("NONCARD-PRODUCT-023"));
  await step(1, async () => { await n.開く(); });
  let 数 = { 表示: -1, 言語: -1, 同名: -1, まとめて: -1, まとめて枠: -1 };
  await step(2, async () => {
    数 = {
      表示: await 表示.count(), 言語: await n.言語ラベル(表示).count(), 同名: await n.同名カード検索(表示).count(),
      まとめて: await n.まとめての解除ボタン(表示).count(), まとめて枠: await 表示.locator(".p-hareruya-product-card__notify-all").count(),
    };
  });
  await expected(async () => {
    expect.soft(数.表示, "NONCARD-PRODUCT-023が一覧に表示される").toBe(1);
    expect.soft(数.言語, "カード言語の表示").toBe(0);
    expect.soft(数.同名, "同名カード検索のリンク").toBe(0);
    expect.soft(数.まとめて + 数.まとめて枠, "まとめて入荷通知の操作部品").toBe(0);
  });
});

// 025 規格単位・商品単位の通知それぞれに解除ボタン
caseTest("IT-F06-08-025", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("025");
  await n.ログインする(会員.mail, 会員.pw);
  const 規格の表示: Locator = n.商品の表示(rc("CARD-LANG-025"));
  const まとめて表示: Locator = n.商品の表示(rc("CARD-BULK-025"));
  await step(1, async () => { await n.開く(); });
  let 規格の解除 = -1;
  let まとめての解除 = -1;
  await step(2, async () => {
    規格の解除 = await n.規格の解除ボタン(規格の表示).count();
    まとめての解除 = await n.まとめての解除ボタン(まとめて表示).count();
  });
  await expected(async () => {
    expect.soft(規格の解除, "CARD-LANG-025・JP規格の解除ボタンの数").toBe(1);
    expect.soft(まとめての解除, "CARD-BULK-025・JPのまとめて入荷通知の解除ボタンの数").toBe(1);
    expect.soft(await n.まとめての解除ボタン(まとめて表示).first().isVisible().catch(() => false), "まとめて入荷通知の解除ボタンが表示される").toBe(true);
  });
});

// 026 未登録の規格の入荷通知ボタンは、開いたときも再読み込みのあとも出ない
caseTest("IT-F06-08-026", async ({ page, notes, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("026");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-FILTER-026"));
  const SP規格 = notes.get("〔商品規格ID-F0608-026B〕");
  const 数える = async () => ({ SP: await n.規格のボタン(SP規格).count(), 全ボタン: await n.通知のボタン(表示).count() });
  let 前 = { SP: -1, 全ボタン: -1 };
  let 後 = { SP: -1, 全ボタン: -1 };
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { 前 = await 数える(); });
  await step(3, async () => { await n.再読み込みする(); });
  await step(4, async () => { 後 = await 数える(); });
  await expected(async () => {
    expect.soft(前.SP, "開いたときの、未登録SP規格の入荷通知ボタンの数").toBe(0);
    expect.soft(前.全ボタン, "開いたときの、CARD-FILTER-026の入荷通知ボタンの数（登録済みNMの解除だけ）").toBe(1);
    expect.soft(後.SP, "再読み込み後の、未登録SP規格の入荷通知ボタンの数").toBe(0);
    expect.soft(後.全ボタン, "再読み込み後の、CARD-FILTER-026の入荷通知ボタンの数（登録済みNMの解除だけ）").toBe(1);
  });
});

// 027 まとめて入荷通知が未登録なら、ボタンは開いたときも再読み込みのあとも出ない
caseTest("IT-F06-08-027", async ({ page, step, expected }) => {
  const n = new NotifyListPage(page);
  const 会員 = 表示会員("027");
  await n.ログインする(会員.mail, 会員.pw);
  const 表示 = n.商品の表示(rc("CARD-LANG-027"));
  const 数える = async () => (await n.まとめての解除ボタン(表示).count()) + (await 表示.locator(".p-hareruya-product-card__notify-all").count());
  let 前 = -1;
  let 後 = -1;
  await step(1, async () => { await n.開く(); });
  await step(2, async () => { 前 = await 数える(); });
  await step(3, async () => { await n.再読み込みする(); });
  await step(4, async () => { 後 = await 数える(); });
  await expected(async () => {
    expect.soft(前, "開いたときの、CARD-LANG-027・JPのまとめて入荷通知のボタンの数").toBe(0);
    expect.soft(後, "再読み込み後の、CARD-LANG-027・JPのまとめて入荷通知のボタンの数").toBe(0);
  });
});

// ---- 034〜037 Foil の有無 × まとめて入荷通知の有無 ----
function 組合せ(番号: string, Foil: boolean, まとめて: boolean) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const n = new NotifyListPage(page);
    await n.ログインする(mailOf(`cbf0608-${番号}`), `Passw0rd-CBF0608${番号}`);
    const コード = `CARD-F0608-CB${番号}`;
    const 表示 = n.商品の表示(rc(コード));
    await step(1, async () => { await n.開く(); });
    let 名前 = "";
    await step(2, async () => { 名前 = await n.商品名の文(表示.first()); });
    let 解除 = -1;
    let 追加ボタン = -1;
    let 枠 = -1;
    await step(3, async () => {
      解除 = await n.まとめての解除ボタン(表示).count();
      追加ボタン = await 表示.locator("button.p-hareruya-product-card__notify-btn:not(.notifyme-cancel):not(.is-selected)").count();
      枠 = await 表示.locator(".p-hareruya-product-card__notify-all").count();
    });
    await expected(async () => {
      supplement("商品名は「【Foil】」と商品名の間の空白・改行を除いて比べた（画面は改行をはさんで並べる）");
      expect.soft(名前, "行の商品名").toBe(`${Foil ? "【Foil】" : ""}${rc(コード)}`);
      if (まとめて) {
        expect.soft(解除, "まとめて入荷通知の解除ボタンの数").toBe(1);
      } else {
        expect.soft(解除, "まとめて入荷通知の解除ボタンの数").toBe(0);
        expect.soft(追加ボタン + 枠, "まとめて入荷通知のボタン・操作部品の数").toBe(0);
      }
    });
  };
}
caseTest("IT-F06-08-034", 組合せ("034", true, true));
caseTest("IT-F06-08-035", 組合せ("035", true, false));
caseTest("IT-F06-08-036", 組合せ("036", false, true));
caseTest("IT-F06-08-037", 組合せ("037", false, false));
