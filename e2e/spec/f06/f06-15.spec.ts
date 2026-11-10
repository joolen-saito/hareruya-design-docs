/**
 * F06-15 買取履歴詳細。正本: cases/F06-15_test_cases.tsv
 * 実装するのは、前提を画面で作れるケース（ネット買取の選んで買取の明細・買取状況・店頭買取のステータスだけで決まるもの）。
 * まとめて買取・個別入力商品・店頭買取の明細・商品規格が特定できない明細・削除済みの商品・決め打ちの日時や金額を確かめるケースは、
 * 前提がDBや外部の連携（査定アプリ・スマレジ）でしか作れないので実装しない（記録 review/F06-15_progress_*.md）。
 * シードの読み替え（会員・商品・店舗・日時）は seeds/f06-15.ts の冒頭とシードの報告にある。
 */
import { Page, test } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { 買取状況 } from "../../db/f06_15";
import { 買取の値を読む, 実在庫を読む, 実在庫履歴を読む, 選んで買取の明細 } from "../../db/m07_03";
import { LoginPage } from "../../pages/front/f06_03_login";
import { NetDetailPage, 数値 } from "../../pages/front/f06_15_net_detail";
import { CBのパスワード, mailOf, PW, 品, 固定の買取番号, 詳細の番号 } from "../../seeds/f06-15";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function ログイン(page: Page, 前半: string, パスワード = PW): Promise<void> {
  const l = new LoginPage(page);
  await l.ログイン画面を開く();
  await l.ログインする(mailOf(前半), パスワード);
  if (await l.ログイン画面である()) throw new Error(`会員 ${mailOf(前半)} でログインできない`);
}

// ---------------------------------------------------------------- 001〜004（遷移・404）

caseTest("IT-F06-15-001", async ({ page, step, expected }) => {
  const d = new NetDetailPage(page);
  const l = new LoginPage(page);
  await step(1, async () => { await d.開く(詳細の番号.get("〔買取番号-F0615-001〕")); });
  await expected(async () => {
    expect.soft(l.path(), "遷移した画面（会員ログイン画面）").toBe("/ja/mypage/login");
    expect.soft(await d.ログイン画面である(), "会員ログイン画面が表示される（買取履歴詳細は表示されない）").toBe(true);
  });
});

function 開いて404(会員の前半: string, 番号: () => string | undefined) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const d = new NetDetailPage(page);
    let status = 0;
    await step(1, async () => { await ログイン(page, 会員の前半); });
    await step(2, async () => { status = await d.開く(番号()); });
    await expected(async () => {
      expect.soft(status, "応答の状態").toBe(404);
      expect.soft(await d.詳細画面である(), "買取履歴詳細は表示されない").toBe(false);
    });
  };
}
caseTest("IT-F06-15-002", 開いて404("f0615-002-a", () => 詳細の番号.get("〔買取番号-F0615-002〕")));
caseTest("IT-F06-15-003", async ({ page, step, expected }) => {
  note("買取番号6150039の買取が無いことはDBで確かめていない（実行区分がブラウザのみ）。他の会員の買取であっても、この会員から見れば存在しない（404）として扱われる");
  const d = new NetDetailPage(page);
  let status = 0;
  await step(1, async () => { await ログイン(page, "f0615-003"); });
  await step(2, async () => { status = await d.開く("6150039"); });
  await expected(async () => { expect.soft(status, "応答の状態").toBe(404); });
});
caseTest("IT-F06-15-004", 開いて404("f0615-004", () => undefined));

// ---------------------------------------------------------------- 一覧から開く・基本情報

caseTest("IT-F06-15-005", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const A = notes.get("〔買取番号-F0615-005A〕"), B = notes.get("〔買取番号-F0615-005B〕");
  await step(1, async () => { await ログイン(page, "f0615-005"); });
  await step(2, async () => { await d.一覧を開く(); });
  await step(3, async () => { await d.一覧の番号を押す(A); });
  await expected(async () => {
    expect.soft(await d.詳細画面である(), "買取履歴詳細画面").toBe(true);
    expect.soft(await d.値("買取番号"), "基本情報の買取番号").toBe(A);
    expect.soft(await page.locator("body").innerText(), `画面に買取番号 ${B} が出ない`).not.toContain(B);
  });
});

caseTest("IT-F06-15-006", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  await step(1, async () => { await ログイン(page, "f0615-006"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-006〕")); });
  await step(3, async () => { await d.マイページへ戻るを押す(); });
  await expected(async () => {
    expect.soft(d.path, "遷移した画面（マイページ）").toMatch(/^\/ja\/mypage\/?$/);
  });
});

caseTest("IT-F06-15-007", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let 会員名 = "";
  await step(1, async () => { await ログイン(page, "f0615-007"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-007〕")); });
  await step(3, async () => { 会員名 = await d.会員名(); });
  await expected(async () => {
    expect.soft(会員名, "会員名の項目（会員のお名前）").toContain("F0615-007-会員");
  });
});

/** 一覧から番号を順に開き、処理状態を読む（手順2から） */
function 処理状態を順に読む(前半: string, 呼び名: string[], 期待: string[]) {
  return async ({ page, notes, step, expected }: CaseCtx): Promise<void> => {
    const d = new NetDetailPage(page);
    const 状態: (string | null)[] = [];
    await step(1, async () => { await ログイン(page, 前半); });
    for (let i = 0; i < 呼び名.length; i++) {
      await step(i + 2, async () => { await d.一覧から開く(notes.get(呼び名[i])); 状態.push(await d.値("処理状態")); });
    }
    await expected(async () => {
      for (let i = 0; i < 呼び名.length; i++) expect.soft(状態[i], `買取番号 ${notes.get(呼び名[i])} の処理状態`).toBe(期待[i]);
    });
  };
}
caseTest("IT-F06-15-008", 処理状態を順に読む("f0615-008",
  ["〔買取番号-F0615-008A〕", "〔買取番号-F0615-008B〕", "〔買取番号-F0615-008C〕", "〔買取番号-F0615-008D〕"], ["受付完了", "査定中", "査定完了", "振込待ち"]));
caseTest("IT-F06-15-009", 処理状態を順に読む("f0615-009",
  ["〔買取番号-F0615-009A〕", "〔買取番号-F0615-009B〕", "〔買取番号-F0615-009C〕"], ["受付完了", "査定中", "振込待ち"]));

/** 正本の項目名 → 画面の見出し（翻訳ファイルで確かめた表示名） */
const 見出しの対応: Record<string, string> = { 買取番号: "買取番号", 買取店舗: "店舗", 買取依頼日: "依頼日", 査定日: "査定日", 承諾日: "承諾日", 振込日: "振込日", 買取の承諾方法: "買取の承諾方法", 処理状態: "処理状態", 査定金額合計: "査定金額合計", 査定承諾金額合計: "査定承諾金額合計", 成立日: "成立日" };

caseTest("IT-F06-15-010", async ({ page, notes, step, expected }) => {
  note("正本の項目名と画面の見出しの対応: 買取店舗＝「店舗」、買取依頼日＝「依頼日」（ほかは同じ名前）");
  const d = new NetDetailPage(page);
  const 番号 = notes.get("〔買取番号-F0615-010〕");
  let 見出し: string[] = [];
  let 買取番号 = "";
  await step(1, async () => { await ログイン(page, "f0615-010"); });
  await step(2, async () => { await d.一覧から開く(番号); });
  await step(3, async () => { 見出し = await d.見出し(); 買取番号 = (await d.値("買取番号")) ?? ""; });
  await expected(async () => {
    for (const k of ["買取番号", "買取店舗", "買取依頼日", "査定日", "承諾日", "振込日", "買取の承諾方法", "処理状態", "査定金額合計", "査定承諾金額合計"]) {
      expect.soft(見出し, `基本情報に「${k}」の項目（見出し「${見出しの対応[k]}」）`).toContain(見出しの対応[k]);
    }
    expect.soft(買取番号, "買取番号の値").toBe(番号);
    expect.soft(見出し, "「オーダーID」の項目は表示されない").not.toContain("オーダーID");
  });
});

caseTest("IT-F06-15-012", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const v: Record<string, string | null> = {};
  await step(1, async () => { await ログイン(page, "f0615-012"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-012〕")); });
  await step(3, async () => { for (const k of ["査定日", "承諾日", "振込日"]) v[k] = await d.値(k); });
  await expected(async () => {
    for (const k of ["査定日", "承諾日", "振込日"]) expect.soft(v[k], `${k}（項目があり、値は空欄）`).toBe("");
  });
});

caseTest("IT-F06-15-015", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let 合計 = "", 承諾合計 = "";
  await step(1, async () => { await ログイン(page, "f0615-015"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-015〕")); });
  await step(3, async () => { 合計 = 数値((await d.値("査定金額合計")) ?? ""); 承諾合計 = 数値((await d.値("査定承諾金額合計")) ?? ""); });
  await expected(async () => {
    expect.soft(合計, "査定金額合計の数値").toBe("25000");
    expect.soft(承諾合計, "査定承諾金額合計の数値").toBe("18000");
  });
});

caseTest("IT-F06-15-016", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let 見出し: string[] = [];
  await step(1, async () => { await ログイン(page, "f0615-016"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-016〕")); });
  await step(3, async () => { 見出し = await d.見出し(); });
  await expected(async () => {
    expect.soft(見出し, "基本情報が表示されている（買取番号の項目がある）").toContain("買取番号");
    expect.soft(見出し, "成立日の項目は表示されない").not.toContain("成立日");
  });
});

caseTest("IT-F06-15-017", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  await step(1, async () => { await ログイン(page, "f0615-017"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-017〕")); });
  await expected(async () => {
    await expect.soft(d.承諾ボタン.first(), "承諾確定ボタン（「承諾する」）").toBeVisible();
  });
});

caseTest("IT-F06-15-020", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let 見出し: string[] = [];
  let ボタン = -1;
  await step(1, async () => { await ログイン(page, "f0615-020"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-020〕")); });
  await step(3, async () => { 見出し = await d.見出し(); ボタン = await d.承諾ボタンの数(); });
  await expected(async () => {
    expect.soft(見出し, "基本情報が表示されている（買取番号の項目がある）").toContain("買取番号");
    for (const k of ["査定日", "承諾日", "振込日", "買取の承諾方法", "査定承諾金額合計"]) expect.soft(見出し, `「${k}」の項目は表示されない`).not.toContain(k);
    expect.soft(ボタン, "承諾確定ボタン（「承諾する」）の数").toBe(0);
  });
});

// ---------------------------------------------------------------- 明細

caseTest("IT-F06-15-021", async ({ page, notes, step, expected }) => {
  note("言語は明細の言語の欄の表示を、正本の「日本語」とそのまま比べる。金額は桁区切りと通貨記号を除いた数値で比べる");
  const d = new NetDetailPage(page);
  const 名 = 品("F0615-021-商品A");
  let 件数 = "", 売却しない: string | null = null;
  let m: Awaited<ReturnType<NetDetailPage["明細"]>> | null = null;
  await step(1, async () => { await ログイン(page, "f0615-021"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-021〕")); });
  await step(3, async () => { 件数 = await d.件数の表示(); 売却しない = await d.売却しない件数(); m = await d.明細(名); });
  await expected(async () => {
    expect.soft(件数, "表示件数の項目").toMatch(/件数\s*\d+\s*件/);
    expect.soft(売却しない, "売却しない件数の項目").not.toBeNull();
    const r = m!;
    expect.soft(r.商品名, "明細の商品名").toBe(名);
    expect.soft(r.言語, "明細の言語").toBe("日本語");
    expect.soft(r.状態, "明細の状態").toBe("NM");
    expect.soft(数値(r.申込時買取価格), "申込時買取価格の数値").toBe("1000");
    expect.soft(数値(r.査定価格), "査定価格の数値").toBe("1200");
    expect.soft(r.数量, "数量").toBe("3");
    expect.soft(r.小計, "小計の項目（値がある）").not.toBe("");
    expect.soft(r.売却, "売却する/しないの選択").toBe("売却する");
  });
});

caseTest("IT-F06-15-031", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const c = { 一覧: -1, 欄: -1, チェック: -1, 明細: -1 };
  await step(1, async () => { await ログイン(page, "f0615-031"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-031〕")); });
  await step(3, async () => {
    c.明細 = await d.明細の数(品("F0615-031-商品A"));
    c.一覧 = await d.まとめて買取の一覧.count(); c.欄 = await d.少額カードの欄.count(); c.チェック = await d.少額カードをすべて売却するチェック.count();
  });
  await expected(async () => {
    expect.soft(c.明細, "商品情報が表示されている（えらんで買取の明細）").toBe(1);
    expect.soft(c.一覧, "まとめて買取の一覧").toBe(0);
    expect.soft(c.欄, "500円未満カードの一覧").toBe(0);
    expect.soft(c.チェック, "500円未満のカードをすべて売却するかどうかの選択").toBe(0);
  });
});

caseTest("IT-F06-15-033", async ({ page, notes, step, expected, capture }) => {
  const d = new NetDetailPage(page);
  let r = { 選択肢: [] as string[], 操作できる: false };
  await step(1, async () => { await ログイン(page, "f0615-033"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-033〕")); });
  await step(3, async () => { r = await d.売却の選択を開く(品("F0615-033-商品A")); await capture("売却する/しないの選択を開いたところ"); });
  await expected(async () => {
    expect.soft(r.操作できる, "売却する/しないの選択が操作できる").toBe(true);
    expect.soft(r.選択肢, "選択肢").toEqual(["売却する", "売却しない"]);
  });
});

caseTest("IT-F06-15-034", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const 名 = 品("F0615-034-商品A");
  let r = { 切り替えた: false, 選択: "" };
  let 変更できる = true;
  await step(1, async () => { await ログイン(page, "f0615-034"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-034〕")); });
  await step(3, async () => { r = await d.売却を切り替える(名, "売却する"); 変更できる = (await d.明細(名)).売却を変更できる; });
  await expected(async () => {
    expect.soft(変更できる, "売却する/しないの選択を変更できない").toBe(false);
    expect.soft(r.選択, "現在の選択内容").toBe("売却しない");
  });
});

caseTest("IT-F06-15-037", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let A = "", B = "";
  await step(1, async () => { await ログイン(page, "f0615-037"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-037〕")); });
  await step(3, async () => { A = (await d.明細(品("F0615-037-A"))).査定価格; B = (await d.明細(品("F0615-037-B"))).査定価格; });
  await expected(async () => {
    expect.soft(A, "F0615-037-A の査定価格欄").toBe("査定中");
    expect.soft(B, "F0615-037-B の査定価格欄は「査定中」でない").not.toBe("査定中");
    expect.soft(数値(B), "F0615-037-B の査定価格の数値").toBe("800");
  });
});

caseTest("IT-F06-15-038", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let popup: Page | null = null;
  let 元: string = "";
  await step(1, async () => { await ログイン(page, "f0615-038"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-038〕")); 元 = d.path; });
  await step(3, async () => { popup = await d.商品名を押す(品("F0615-038-商品A")); });
  await expected(async () => {
    const p = popup as Page | null;
    expect.soft(p !== null, "別ウィンドウが開く").toBe(true);
    if (p) {
      expect.soft(new URL(p.url()).pathname, "別ウィンドウの画面（ネット買取商品詳細）").toMatch(/\/purchase\/detail\/\d+/);
      await p.bringToFront().catch(() => undefined);
    }
    expect.soft(d.path, "元のウィンドウは買取履歴詳細のまま").toBe(元);
    expect.soft(await d.詳細画面である(), "元のウィンドウに買取履歴詳細画面が残る").toBe(true);
    await page.bringToFront().catch(() => undefined);
  });
});

caseTest("IT-F06-15-041", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const 番号 = notes.get("〔買取番号-F0615-041〕");
  let v = { 状況: "", 合計: "", 売却: [] as string[] };
  await step(1, async () => { await ログイン(page, "f0615-041"); });
  await step(2, async () => { await d.一覧から開く(番号); });
  await step(3, async () => { await d.再読み込みする(); });
  await step(4, async () => {
    const b = 買取の値を読む(番号);
    v = { 状況: b.買取状況, 合計: b.査定金額合計, 売却: 選んで買取の明細(番号).map((m) => m.売却) };
  });
  await expected(async () => {
    expect.soft(v.状況, "処理状態（買取状況）").toBe("査定内容連絡済み");
    expect.soft(v.合計, "査定金額合計（円）").toBe("1000");
    expect.soft(v.売却, "明細の売却する/しない").toEqual(["する"]);
  });
});

/** 承諾確定のあと、商品コードごとに実在庫と実在庫履歴の件数をDBで読む */
function 承諾して実在庫を見る(前半: string, 呼び名: string, コード: string[], 作られる: boolean[]) {
  return async ({ page, notes, step, expected }: CaseCtx): Promise<void> => {
    const d = new NetDetailPage(page);
    const 番号 = notes.get(呼び名);
    const n: Record<string, { 実在庫: number; 履歴: number }> = {};
    await step(1, async () => { await ログイン(page, 前半); });
    await step(2, async () => { await d.一覧から開く(番号); });
    await step(3, async () => { await d.承諾する(); });
    await step(4, async () => {
      const s = 実在庫を読む(番号), h = 実在庫履歴を読む(番号);
      for (const c of コード) n[c] = { 実在庫: s.filter((x) => x.商品コード === 品(c)).length, 履歴: h.filter((x) => x.商品コード === 品(c)).length };
    });
    await expected(async () => {
      for (let i = 0; i < コード.length; i++) {
        const c = コード[i];
        if (作られる[i]) {
          expect.soft(n[c].実在庫, `${c} の実在庫が作成される（件数）`).toBeGreaterThan(0);
          expect.soft(n[c].履歴, `${c} の実在庫履歴が作成される（件数）`).toBeGreaterThan(0);
        } else {
          expect.soft(n[c].実在庫, `${c} の実在庫は作成されない（件数）`).toBe(0);
          expect.soft(n[c].履歴, `${c} の実在庫履歴は作成されない（件数）`).toBe(0);
        }
      }
    });
  };
}
caseTest("IT-F06-15-042", 承諾して実在庫を見る("f0615-042", "〔買取番号-F0615-042〕", ["F0615-042-A", "F0615-042-B"], [true, false]));
caseTest("IT-F06-15-053", 承諾して実在庫を見る("f0615-053", "〔買取番号-F0615-053〕", ["F0615-053-A", "F0615-053-B"], [true, true]));

caseTest("IT-F06-15-046", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const 呼び名 = "〔買取番号-F0615-046〕";
  await step(1, async () => { await ログイン(page, "f0615-046"); });
  await step(2, async () => { await d.一覧から開く(notes.get(呼び名)); });
  await step(3, async () => { await d.承諾する(); });
  await expected(async () => {
    expect.soft(d.path, "遷移した画面（同じ買取の買取履歴詳細）").toBe(`/ja/mypage/purchase_history/net/${詳細の番号.get(呼び名)}`);
    expect.soft(await d.値("買取番号"), "買取履歴詳細の買取番号").toBe(notes.get(呼び名));
  });
});

caseTest("IT-F06-15-047", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  let 前: string | null = null, 後: string | null = null;
  await step(1, async () => { await ログイン(page, "f0615-047"); });
  await step(2, async () => { await d.一覧から開く(notes.get("〔買取番号-F0615-047〕")); });
  await step(3, async () => { 前 = await d.値("処理状態"); });
  await step(4, async () => { await d.承諾する(); });
  await step(5, async () => { 後 = await d.値("処理状態"); });
  await expected(async () => {
    expect.soft(前, "手順3の処理状態の表示").toContain("査定が完了しました。");
    expect.soft(後, "手順5の処理状態の表示").toContain("買取査定を承諾しました。");
  });
});

/** 売却しない件数を読み、明細の売却を切り替えて、もう一度読む */
function 売却を切り替える(前半: string, 呼び名: string, 商品名: string, 表示: "売却する" | "売却しない", 前の期待: string, 後の期待: string) {
  return async ({ page, notes, step, expected }: CaseCtx): Promise<void> => {
    const d = new NetDetailPage(page);
    let 前: string | null = null, 後: string | null = null;
    let 切り替えた = false;
    await step(1, async () => { await ログイン(page, 前半); });
    await step(2, async () => { await d.一覧から開く(notes.get(呼び名)); });
    await step(3, async () => { 前 = await d.売却しない件数(); });
    await step(4, async () => { 切り替えた = (await d.売却を切り替える(品(商品名), 表示)).切り替えた; });
    await step(5, async () => { 後 = await d.売却しない件数(); });
    await expected(async () => {
      expect.soft(切り替えた, `${商品名} の売却する/しないを「${表示}」に切り替えられた`).toBe(true);
      expect.soft(前, "手順3の売却しない件数").toBe(前の期待);
      expect.soft(後, "手順5の売却しない件数").toBe(後の期待);
    });
  };
}
caseTest("IT-F06-15-048", 売却を切り替える("f0615-048", "〔買取番号-F0615-048〕", "F0615-048-B", "売却しない", "0", "1"));
caseTest("IT-F06-15-050", 売却を切り替える("f0615-050", "〔買取番号-F0615-050〕", "F0615-050-B", "売却する", "1", "0"));

caseTest("IT-F06-15-051", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const 番号 = notes.get("〔買取番号-F0615-051〕");
  let 前 = { ID: "", 名前: "" }, 後 = { ID: "", 名前: "" };
  await step(1, async () => { await ログイン(page, "f0615-051"); });
  await step(2, async () => { await d.一覧から開く(番号); });
  await step(3, async () => {
    前 = 買取状況(番号);
    note(`手順3: 画面の処理状態の表示は「${(await d.値("処理状態")) ?? ""}」。買取状況（査定内容連絡済み）はDBで確かめた（フロントの表示名は複数の状況で同じになるため）`);
  });
  await step(4, async () => { await d.承諾する(); });
  await step(5, async () => {
    後 = 買取状況(番号);
    note(`手順5: 画面の処理状態の表示は「${(await d.値("処理状態")) ?? ""}」。買取状況はDBで確かめた`);
  });
  await expected(async () => {
    expect.soft(前.名前, "手順3の買取状況").toBe("査定内容連絡済み");
    expect.soft(後.名前, "手順5の買取状況").toBe("査定内容承諾");
    expect.soft(後.ID, "手順5の買取状況のステータスID").toBe("4");
  });
});

caseTest("IT-F06-15-055", async ({ page, notes, step, expected }) => {
  const d = new NetDetailPage(page);
  const 番号 = notes.get("〔買取番号-F0615-055〕");
  let ボタン = -1, 開いた = false;
  await step(1, async () => { await ログイン(page, "f0615-055"); });
  await step(2, async () => { await d.一覧から開く(番号); });
  await step(3, async () => { await d.承諾する(); });
  await step(4, async () => { await d.一覧から開く(番号); 開いた = (await d.値("買取番号")) === 番号; });
  await step(5, async () => { ボタン = await d.承諾ボタンの数(); });
  await expected(async () => {
    expect.soft(開いた, `買取番号 ${番号} の買取履歴詳細を開き直した`).toBe(true);
    expect.soft(ボタン, "承諾確定ボタン（「承諾する」）の数").toBe(0);
  });
});

// ---------------------------------------------------------------- CB（決め打ちの番号は画面が振った番号に読み替える）

caseTest("IT-F06-15-069", async ({ page, step, expected }) => {
  note("決め打ちの買取番号6150691は、シードが画面で作った買取の買取番号に読み替えた");
  const d = new NetDetailPage(page);
  const 名 = 品("F0615-CB069-E");
  let m: Awaited<ReturnType<NetDetailPage["明細"]>> | null = null;
  let リンク = false;
  let 申込時 = "", 売却 = "", 変更できる = true;
  await step(1, async () => { await ログイン(page, "cbf0615-069", CBのパスワード("069")); });
  await step(2, async () => { await d.一覧から開く(固定の買取番号.get("6150691") ?? "（シードが作っていない）"); });
  await step(3, async () => { m = await d.明細(名); });
  await step(4, async () => { リンク = (await d.明細(名)).リンク; });
  await step(5, async () => { const r = await d.明細(名); 申込時 = 数値(r.申込時買取価格); 売却 = r.売却; 変更できる = r.売却を変更できる; });
  await expected(async () => {
    expect.soft(m!.査定価格, `${名} の査定価格欄`).toBe("査定中");
    expect.soft(リンク, "商品名が押せるリンクとして表示される").toBe(true);
    expect.soft(申込時, "申込時買取価格の数値").toBe("1000");
    expect.soft(売却, "売却する/しないの選択").toBe("売却する");
    expect.soft(変更できる, "売却する/しないの選択は変更できない").toBe(false);
  });
});

caseTest("IT-F06-15-071", async ({ page, step, expected }) => {
  note("決め打ちの買取番号6150711は、シードが画面で作った買取の買取番号に読み替えた");
  const d = new NetDetailPage(page);
  const 名 = 品("F0615-CB071-E");
  const c = { ボタン: -1, 一覧: -1, 欄: -1, チェック: -1, 明細: -1 };
  let r = { 切り替えた: true, 選択: "" };
  let 変更できる = true;
  await step(1, async () => { await ログイン(page, "cbf0615-071", CBのパスワード("071")); });
  await step(2, async () => { await d.一覧から開く(固定の買取番号.get("6150711") ?? "（シードが作っていない）"); });
  await step(3, async () => { c.ボタン = await d.承諾ボタンの数(); });
  await step(4, async () => {
    c.明細 = await d.明細の数(名);
    c.一覧 = await d.まとめて買取の一覧.count(); c.欄 = await d.少額カードの欄.count(); c.チェック = await d.少額カードをすべて売却するチェック.count();
  });
  await step(5, async () => { r = await d.売却を切り替える(名, "売却しない"); 変更できる = (await d.明細(名)).売却を変更できる; });
  await expected(async () => {
    expect.soft(c.明細, "えらんで買取の明細が表示されている").toBe(1);
    expect.soft(c.ボタン, "承諾確定ボタン（「承諾する」）の数").toBe(0);
    expect.soft(c.一覧, "まとめて買取の一覧").toBe(0);
    expect.soft(c.欄, "500円未満カードの欄").toBe(0);
    expect.soft(c.チェック, "500円未満のカードをすべて売却するチェック").toBe(0);
    expect.soft(変更できる, `${名} の売却する/しないの選択は操作できない`).toBe(false);
    expect.soft(r.選択, "選択は「売却する」のまま").toBe("売却する");
  });
});
