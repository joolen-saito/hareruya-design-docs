/**
 * M09-10 支店トップページ管理。正本: integration_test/casegen/cases/M09-10_test_cases.tsv
 * 実装した（21件）: 001 003 004 010 011 016 017 018 026 027 028 029 030 031 033 045 046 048 052 058 064。
 * 実装しない（32件。理由は e2e/review/M09-10_progress_2026-11-10.md）:
 *   支店共通（支店ID 1）を書き換えて戻せないシードを使う（判断待ち）: 002 005 006 007 008 047 049 053 054 057 060 061 063 065。
 *   DBへ直接書く作り方のシードを使い、画面で代えられない: 012 014 015 019 020 041 042 050 051 059 062、034 035 036 037 038 040 043。
 * 店名・支店URL・タグの名称・商品コード・商品名には実行の印を付ける（seeds/m09-10.ts）。正本のハイフンを含む「省略名」は、
 * 画面で入れられる半角英数字の支店URL（正本の仮の値＋印）で代える（条件付き。注記に残す）。
 */
import { test, Browser, Locator, Page } from "@playwright/test";
import { expect, caseTest, CaseBody } from "../../lib/case";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { 支店トップページ管理, 新バナー画像, 旧バナー画像, 画像ファイル } from "../../pages/admin/m09_10_branch_toppage";
import { 支店トップ, 商品一覧の商品名, 画像の中身 } from "../../pages/front/m09_10_branch_top";
import { 支店のタイル, 支店のトップページ設定 } from "../../db/m09_10_branch_toppage";
import { LOCALの店名, LOCALの支店URL, M0910_ADMIN, QI管理者, タグ名, 印, 商品の支店のURL, 商品の支店の店名 } from "../../seeds/m09-10";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 東京 = () => LOCALの店名("S-M09-10-LOCAL");
const 省略名の代え = (seedId: string, 正本: string) =>
  note(`正本の省略名「${正本}」はハイフンを含み画面で入れられない（シード表ではDBへ直接設定する）ので、画面で入れた支店URL「${LOCALの支店URL(seedId)}」を省略名として使った（PM 方針 2026-11-10 の条件付き）`);

/** 管理画面にログインして、支店トップページ管理を開いて支店を選ぶ（正本の「支店トップページ管理画面で「X」を選択する」） */
async function 支店を選んだ画面(page: Page, 店名: string): Promise<支店トップページ管理> {
  const p = new 支店トップページ管理(page);
  await p.開いて支店を選ぶ(店名);
  return p;
}

// ---- 表示・入力制御（S-M09-10-LOCAL を見るだけ） ----

caseTest("IT-M09-10-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.支店を選ぶ(東京()); });
  await expected(async () => {
    expect.soft(await p.選択中の支店(), "選んでいる支店").toBe(東京());
    await expect.soft(p.バナー画像欄の画像, "バナー画像欄の画像（登録済みのバナー）").toBeVisible();
    const 中身 = await p.バナー画像欄の画像の中身();
    expect.soft(中身 !== null && 中身.equals(旧バナー画像()), "バナー画像欄の画像の中身が、登録した m0910-old-banner.png と同じ").toBe(true);
    expect.soft(await p.選択中のバナーリンクタグ(), "バナーリンクタグ（M0910バナータグA）").toBe(タグ名("A"));
    const tiles = await p.タイルの表示();
    // 位置は、タイル位置のセレクトボックスの何番目の選択肢か（正本の「セレクトボックスのn番目」）
    expect.soft(tiles.map((t) => [t.位置の番号, t.属性, t.タグ]), "タイル4行（位置のn番目・属性・タグ）").toEqual([
      [1, "フォーマット別特集", タグ名("A")], [2, "最新エキスパンション", タグ名("B")], [3, "ピックアップ商品", ""], [4, "その他", タグ名("その他")],
    ]);
  });
});

/** 支店共通設定を適用を入れる（外す）と、バナー画像選択・バナーリンクタグ・4行の位置・属性・タグの欄が使えなくなる（使えるようになる） */
function 入力制御(外す: boolean): CaseBody {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, M0910_ADMIN);
    const p = new 支店トップページ管理(page);
    await step(1, async () => { await p.開いて支店を選ぶ(東京()); await expect(p.共通設定を適用, "支店共通設定を適用（未選択）").not.toBeChecked(); });
    await step(2, async () => { await p.共通設定を適用.check({ timeout: 20_000 }); });
    if (外す) await step(3, async () => { await p.共通設定を適用.uncheck({ timeout: 20_000 }); });
    await expected(async () => {
      const 期待 = 外す ? "使える" : "使えない";
      const check = async (l: Locator, what: string) => {
        if (外す) await expect.soft(l, `${what}（${期待}）`).toBeEnabled(); else await expect.soft(l, `${what}（${期待}）`).toBeDisabled();
      };
      await check(p.バナー画像選択, "バナー画像選択");
      await check(p.バナーリンクタグ, "バナーリンクタグ");
      for (let i = 1; i <= 4; i++) {
        await check(p.タイル位置(i), `${i}行目のタイル位置`);
        await check(p.タイル属性(i), `${i}行目のタイル属性`);
        await check(p.タイルタグ(i), `${i}行目のタイルタグ`);
      }
      if (外す) note("シードの3行目はタイル属性「ピックアップ商品」。設計書（識別ID 10）は、ピックアップ商品の行のタイルタグを入力できないと定めている。期待結果の文のとおり4行ともタイルタグが使えることを確かめた");
    });
  };
}
caseTest("IT-M09-10-003", 入力制御(false));
caseTest("IT-M09-10-004", 入力制御(true));

caseTest("IT-M09-10-010", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const 数: Record<string, number> = {};
  await step(1, async () => { await p.開いて支店を選ぶ(東京()); });
  await step(2, async () => {
    // 編集欄が描き終わっている（タイル4行）ことを確かめてから数える
    await expect(p.タイルの行, "タイルの行（4行）").toHaveCount(4);
    for (const t of ["タイル配置のランダム化を適用", "限定品①タグ", "限定品②タグ"]) 数[t] = await p.編集欄.getByText(t).count();
  });
  await expected(async () => {
    for (const t of Object.keys(数)) expect.soft(数[t], `編集欄の「${t}」の表示数`).toBe(0);
  });
});

caseTest("IT-M09-10-011", async ({ page, step, expected }) => {
  const top = new 支店トップ(page);
  const 数: Record<string, number> = {};
  await page.setViewportSize({ width: 1280, height: 900 });
  await step(1, async () => { expect(await top.開く(LOCALの支店URL("S-M09-10-LOCAL")), "支店トップページの応答").toBe(200); await top.開いている(); });
  await step(2, async () => {
    await expect(top.ヘッダー, "画面上部のヘッダー（支店ナビゲーション）").toBeVisible();
    for (const t of ["セール商品", "最新セット"]) 数[t] = await top.ヘッダーの表示数(t);
  });
  await expected(async () => {
    for (const t of Object.keys(数)) expect.soft(数[t], `支店ナビゲーションの「${t}」の表示数`).toBe(0);
  });
  note("「支店ナビゲーション」は、支店トップページの画面上部のヘッダー（支店のカテゴリのナビゲーションを含む）と読み、その中に見えている文字を数えた");
  note(`正本の省略名「tc」は、共有の環境の本物の支店と重ならないよう、印つきの支店URL「${LOCALの支店URL("S-M09-10-LOCAL")}」で作った支店で確かめた`);
});

caseTest("IT-M09-10-016", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  await step(1, async () => { await p.開いて支店を選ぶ(東京()); });
  await step(2, async () => { await p.バナー画像を選ぶ(画像ファイル("m0910-new-banner.png", 新バナー画像())); });
  await expected(async () => {
    await expect.soft(p.バナー画像欄の画像, "バナー画像欄の画像").toBeVisible();
    const 中身 = await p.バナー画像欄の画像の中身();
    expect.soft(中身 !== null && 中身.equals(新バナー画像()), "バナー画像欄の画像の中身が、選んだ m0910-new-banner.png と同じ").toBe(true);
  });
});

caseTest("IT-M09-10-026", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  await step(1, async () => { await p.開いて支店を選ぶ(東京()); });
  await step(2, async () => { await p.タイル属性(1).selectOption({ label: "ピックアップ商品" }, { timeout: 20_000 }); });
  await expected(async () => {
    await expect.soft(p.タイルタグ(1), "1行目のタイルタグ（入力できない）").toBeDisabled();
  });
});

caseTest("IT-M09-10-030", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  await step(1, async () => { await p.開いて支店を選ぶ(東京()); await expect(p.バナー画像欄の画像, "登録済みのバナー画像").toBeVisible(); });
  await step(2, async () => { await p.バナー画像削除ボタン.click({ timeout: 20_000 }); });
  await expected(async () => {
    await expect.soft(p.バナー画像欄の画像, "バナー画像欄の画像").toHaveCount(0);
    expect.soft(await p.バナー画像選択.evaluate((e) => (e as HTMLInputElement).files?.length ?? 0), "バナー画像選択で選んだファイルの数").toBe(0);
    await expect.soft(p.登録済みバナー画像, "登録済みのバナー画像の値（送る値）").toHaveValue("");
  });
});

/** なりすまし対策トークンを消す・書き換えて登録しても、バナーリンクタグが更新されない */
function トークン(書き換え: "削除" | "invalid-token"): CaseBody {
  return async ({ page, notes, step, expected }) => {
    await loginAdmin(page, M0910_ADMIN);
    const p = new 支店トップページ管理(page);
    const 支店ID = notes.get("〔支店ID-M0910-共有東京〕");
    await step(1, async () => { await p.開いて支店を選ぶ(東京()); });
    await step(2, async () => { await p.バナーリンクタグを選ぶ(タグ名("B")); });
    await step(3, async () => {
      await expect(p.トークン, "なりすまし対策トークンの入力要素").toHaveCount(1);
      if (書き換え === "削除") await p.トークン.evaluate((e) => e.remove());
      else await p.トークン.evaluate((e, v) => { (e as HTMLInputElement).value = v; }, 書き換え);
    });
    await step(4, async () => { await p.登録ボタンを押す(); });
    let 値 = { バナーリンクタグID: "" };
    await step(5, async () => { 値 = 支店のトップページ設定(支店ID); });
    await expected(async () => {
      expect.soft(値.バナーリンクタグID, "DBのバナーリンクタグ（M0910バナータグAのまま）").toBe(notes.get("〔タグID-M0910-共有2〕"));
      expect.soft(await p.成功の表示.count(), "保存の成功の表示").toBe(0);
    });
  };
}
caseTest("IT-M09-10-045", トークン("削除"));
caseTest("IT-M09-10-046", トークン("invalid-token"));

// ---- 登録（ケース専用の支店） ----

caseTest("IT-M09-10-017", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const 支店ID = notes.get("〔支店ID-M0910-017〕");
  let 設定 = { 共通設定を適用: false, バナー画像: "", バナーリンクタグID: "" };
  let tiles: ReturnType<typeof 支店のタイル> = [];
  await step(1, async () => { await p.開いて支店を選ぶ(LOCALの店名("S-M09-10-LOCAL-017")); });
  await step(2, async () => { await p.バナーリンクタグを選ぶ(タグ名("B")); });
  await step(3, async () => {
    await p.タイル属性(1).selectOption({ label: "その他" }, { timeout: 20_000 });
    await p.タイルタグ(1).selectOption({ label: タグ名("その他") }, { timeout: 20_000 });
  });
  await step(4, async () => { await p.登録ボタンを押す(); });
  await step(5, async () => { 設定 = 支店のトップページ設定(支店ID); tiles = 支店のタイル(支店ID); });
  await expected(async () => {
    expect.soft(設定.バナーリンクタグID, "DBのバナーリンクタグ（M0910バナータグB）").toBe(notes.get("〔タグID-M0910-共有3〕"));
    const t1 = tiles.find((t) => t.位置 === 1);
    expect.soft(t1?.属性 ?? "（無い）", "DBの1行目（上段右）のタイル属性").toBe("その他");
    expect.soft(t1?.タグID ?? "（無い）", "DBの1行目（上段右）のタイルタグ（M0910その他タグ）").toBe(notes.get("〔タグID-M0910-共有4〕"));
    if (t1 && t1.タイルID !== notes.get("〔タイルID-M0910-017A〕")) note(`1行目のタイルID が登録前の ${notes.get("〔タイルID-M0910-017A〕")} から ${t1.タイルID} に変わった（期待結果は値の更新だけを定める）`);
  });
});

caseTest("IT-M09-10-018", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const 店名 = LOCALの店名("S-M09-10-LOCAL-018");
  await step(1, async () => { await p.開いて支店を選ぶ(店名); });
  await step(2, async () => { await p.バナーリンクタグを選ぶ(タグ名("B")); });
  await step(3, async () => { await p.登録ボタンを押す(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "登録後の画面（支店トップページ管理）").toContain("/content/branch_toppage");
    await expect.soft(p.支店の選択, "支店トップページ管理の支店の選択").toBeVisible();
    expect.soft(await p.選択中の支店(), "選ばれている支店").toBe(店名);
  });
});

caseTest("IT-M09-10-027", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const 支店ID = notes.get("〔支店ID-M0910-027〕");
  let tiles: ReturnType<typeof 支店のタイル> = [];
  await step(1, async () => { await p.開いて支店を選ぶ(LOCALの店名("S-M09-10-LOCAL-027")); });
  await step(2, async () => { await p.タイル属性(1).selectOption({ label: "ピックアップ商品" }, { timeout: 20_000 }); });
  await step(3, async () => { await p.登録ボタンを押す(); });
  await step(4, async () => { tiles = 支店のタイル(支店ID); });
  await expected(async () => {
    const t1 = tiles.find((t) => t.位置 === 1);
    expect.soft(t1?.属性 ?? "（無い）", "DBの1行目（上段右）のタイル属性").toBe("ピックアップ商品");
    expect.soft(t1?.タグID ?? "（無い）", "DBの1行目（上段右）のタイルタグ（未設定）").toBe("");
    if (t1 && t1.タイルID !== notes.get("〔タイルID-M0910-027A〕")) note(`1行目のタイルID が登録前の ${notes.get("〔タイルID-M0910-027A〕")} から ${t1.タイルID} に変わった（期待結果は値の更新だけを定める）`);
  });
});

caseTest("IT-M09-10-028", async ({ page, notes, browser, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const 支店ID = notes.get("〔支店ID-M0910-028〕");
  let 旧URL = ""; let 旧の保管先 = ""; let 新の保管先 = "";
  const 公開 = { バナーURL: "", 新URLの中身: null as Buffer | null, 旧URLの状態: 0, 旧URLの中身: null as Buffer | null };
  await step(1, async () => {
    await p.開いて支店を選ぶ(LOCALの店名("S-M09-10-LOCAL-028"));
    旧URL = await p.バナー画像欄のURL();
    旧の保管先 = await p.登録済みバナー画像.inputValue();
    expect(旧URL, "差し替え前のバナー画像のURL").not.toBe("");
  });
  await step(2, async () => { await p.バナー画像を選ぶ(画像ファイル("m0910-new-banner.png", 新バナー画像())); });
  await step(3, async () => { await p.登録ボタンを押す(); });
  await step(4, async () => { 新の保管先 = 支店のトップページ設定(支店ID).バナー画像; });
  await step(5, async () => {
    await 公開側で(browser, async (front) => {
      const top = new 支店トップ(front);
      await top.開く(LOCALの支店URL("S-M09-10-LOCAL-028"));
      公開.バナーURL = await top.バナー画像のURL();
      公開.新URLの中身 = 公開.バナーURL ? (await 画像の中身(front, 公開.バナーURL)).body : null;
      const old = await 画像の中身(front, 旧URL);
      公開.旧URLの状態 = old.status; 公開.旧URLの中身 = old.body;
    });
  });
  await expected(async () => {
    expect.soft(新の保管先, "DBのバナー画像（差し替え前と違う保管先）").not.toBe(旧の保管先);
    expect.soft(新の保管先, "DBのバナー画像（空でない）").not.toBe("");
    expect.soft(公開.バナーURL.endsWith(新の保管先), "支店トップページのバナー画像のURLが、DBの新しいバナー画像を指す").toBe(true);
    expect.soft(公開.新URLの中身 !== null && 公開.新URLの中身.equals(新バナー画像()), "支店トップページのバナー画像の中身が m0910-new-banner.png と同じ").toBe(true);
    expect.soft(公開.旧URLの中身 !== null && 公開.旧URLの中身.equals(旧バナー画像()), `差し替え前のURLで以前の画像が表示される（応答 ${公開.旧URLの状態}）`).toBe(false);
  });
});

caseTest("IT-M09-10-029", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const 支店ID = notes.get("〔支店ID-M0910-029〕");
  const ファイル名 = notes.get("〔バナー画像ファイル名-M0910-029〕");
  let 保管先 = ""; let 公開のURL = ""; let 公開の画像 = 0;
  await step(1, async () => { await p.開いて支店を選ぶ(LOCALの店名("S-M09-10-LOCAL-029")); });
  await step(2, async () => { await p.バナーリンクタグを選ぶ(タグ名("B")); });
  await step(3, async () => { await p.登録ボタンを押す(); });
  await step(4, async () => { 保管先 = 支店のトップページ設定(支店ID).バナー画像; });
  await step(5, async () => {
    const top = new 支店トップ(page);
    await top.開く(LOCALの支店URL("S-M09-10-LOCAL-029"));
    await top.開いている();
    公開のURL = await top.バナー画像のURL();
    await top.バナー画像.first().scrollIntoViewIfNeeded().catch(() => {});
    公開の画像 = await top.バナー画像.first().evaluate((e) => (e as HTMLImageElement).complete ? (e as HTMLImageElement).naturalWidth : -1).catch(() => 0);
  });
  await expected(async () => {
    expect.soft(保管先.split("/").pop() ?? "", "DBのバナー画像のファイル名（保存前のまま）").toBe(ファイル名);
    expect.soft(公開のURL.split("?")[0].split("/").pop() ?? "", "支店トップページのバナー画像のファイル名").toBe(ファイル名);
    expect.soft(公開の画像 > 0, "支店トップページのバナー画像が読み込まれて表示される").toBe(true);
  });
});

caseTest("IT-M09-10-031", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  const url = LOCALの支店URL("S-M09-10-LOCAL-031");
  let バナーURL = "";
  await step(1, async () => { await p.開いて支店を選ぶ(LOCALの店名("S-M09-10-LOCAL-031")); });
  await step(2, async () => { await p.バナー画像を選ぶ(画像ファイル("m0910-new-banner.png", 新バナー画像())); });
  await step(3, async () => { await p.登録ボタンを押す(); });
  await step(4, async () => {
    const top = new 支店トップ(page);
    await top.開く(url);
    await top.開いている();
    バナーURL = await top.バナー画像のURL();
  });
  await expected(async () => {
    expect.soft(/^https?:\/\//.test(バナーURL), "バナー画像のURLが外部の保管場所（S3）のホストを指す").toBe(true);
    expect.soft(new URL(バナーURL, "http://x").pathname.includes(`/banner/top/${url}/`), `バナー画像のURLのパスに「/banner/top/${url}/」が含まれる（${バナーURL}）`).toBe(true);
  });
  省略名の代え("S-M09-10-LOCAL-031", "tc-031");
  note("画像のURLは「S3のホスト/保管の入れ物の名前/banner/top/<省略名>/…」の形。ホストのあとの最初の区切りが保管の入れ物の名前なので、パスの中に「/banner/top/<省略名>/」があることを確かめた");
});

caseTest("IT-M09-10-033", async ({ page, step, expected }) => {
  await loginAdmin(page, M0910_ADMIN);
  const p = new 支店トップページ管理(page);
  let 名前: string[] = [];
  await step(1, async () => { await p.開いて支店を選ぶ(LOCALの店名("S-M09-10-LOCAL-033")); });
  await step(2, async () => {
    await p.バナーリンクタグを選ぶ(タグ名("A"));
    await p.登録ボタンを押す();
    await expect(p.成功の表示, "登録の成功の表示").toBeVisible();
  });
  const top = new 支店トップ(page);
  await step(3, async () => { await top.開く(LOCALの支店URL("S-M09-10-LOCAL-033")); await top.開いている(); });
  await step(4, async () => {
    await expect(top.バナーのリンク, "リンクつきのバナー画像").toHaveCount(1);
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), top.バナーのリンク.click({ timeout: 20_000 })]);
    名前 = await 商品一覧の商品名(page);
  });
  await expected(async () => {
    expect.soft(名前.some((n) => n.includes(印("BAN-001-033"))), "商品一覧のBAN-001-033").toBe(true);
    expect.soft(名前.some((n) => n.includes(印("BAN-002-033"))), "商品一覧のBAN-002-033").toBe(true);
    expect.soft(名前.filter((n) => n.includes(印("EXCLUDED-001-033"))).length, "商品一覧のEXCLUDED-001-033の表示数").toBe(0);
  });
});

// ---- 公開側のタイル（商品の支店） ----

/** 管理画面とは別のブラウザの状態（ログインしていない・日本語・幅1280px）で公開側を開く */
async function 公開側で<T>(browser: Browser, fn: (page: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "ja-JP" });
  await hideDebugToolbar(ctx);
  try { return await fn(await ctx.newPage()); } finally { await ctx.close(); }
}

caseTest("IT-M09-10-048", async ({ page, browser, notes, step, expected, capture }) => {
  // 公開側＝ケースのページ（ログインしていない）。管理画面は別のブラウザの状態で開く
  await page.setViewportSize({ width: 1280, height: 900 });
  const 店名 = 商品の支店の店名("S-M09-10-QI-TILE-048");
  const url = 商品の支店のURL("S-M09-10-QI-TILE-048");
  const 甲 = 印("QIタグ甲-001") + "のカード"; const 乙 = 印("QIタグ乙-001") + "のカード";
  const 商品甲 = 印("QIタイル商品甲-001"); const 商品乙 = 印("QIタイル商品乙-001");
  const top = new 支店トップ(page);
  const actx = await browser.newContext();
  await hideDebugToolbar(actx);
  const admin = await actx.newPage();
  const p = new 支店トップページ管理(admin);
  try {
    await loginAdmin(admin, QI管理者.account());
    await step(1, async () => {
      expect(await top.開く(url), `支店ID ${notes.get("〔支店ID-M0910-QI001〕")} の支店ECTOPの応答`).toBe(200);
      await expect(top.タイル見出し(甲), "タイル「QIタグ甲-001のカード」").toHaveCount(1);
      expect((await top.タイルの商品名(top.タイル見出し(甲))).some((n) => n.includes(商品甲)), "タイル「QIタグ甲-001のカード」の「QIタイル商品甲-001」").toBe(true);
      await expect(top.タイル見出し(乙), "タイル「QIタグ乙-001のカード」（無い）").toHaveCount(0);
    });
    await step(2, async () => { await p.開いて支店を選ぶ(店名); });
    await step(3, async () => {
      await expect(p.タイル属性(1).locator("option:checked"), "1行目のタイル属性（その他のまま）").toHaveText(/^\s*その他\s*$/);
      await p.タイルタグ(1).selectOption({ label: 印("QIタグ乙-001") }, { timeout: 20_000 });
    });
    await step(4, async () => {
      await p.登録ボタンを押す();
      await expect(p.成功の表示, "「保存しました」").toContainText("保存しました");
      await admin.screenshot().then((b) => test.info().attach("手順4の管理画面", { body: b, contentType: "image/png" })).catch(() => {});
    });
    await step(5, async () => { await top.開く(url); await top.開いている(); });
    await expected(async () => {
      await expect.soft(top.タイル見出し(乙), "タイル「QIタグ乙-001のカード」").toHaveCount(1);
      expect.soft((await top.タイルの商品名(top.タイル見出し(乙))).some((n) => n.includes(商品乙)), "タイル「QIタグ乙-001のカード」の「QIタイル商品乙-001」").toBe(true);
      await expect.soft(top.タイル見出し(甲), "タイル「QIタグ甲-001のカード」の表示数").toHaveCount(0);
      expect.soft(await top.商品の区画.locator(".p-hareruya-product-card__name-text", { hasText: 商品甲 }).count(), "「QIタイル商品甲-001」の表示数").toBe(0);
      await capture("手順5の支店ECTOP");
    });
  } finally { await actx.close(); }
  note("手順2〜4は管理画面用の別のブラウザの状態で操作したので、自動の画面（公開側）には映らない。手順4の管理画面は添付「手順4の管理画面」に残した");
});

caseTest("IT-M09-10-052", async ({ page, notes, step, expected }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const top = new 支店トップ(page);
  const 見出し = 印("タグ丙M0910-052") + "のカード";
  let 名前: string[] = [];
  await step(1, async () => { expect(await top.開く(商品の支店のURL("S-M09-10-DP-ONEPROD-052")), `支店ID ${notes.get("〔支店ID-M0910-052〕")} の支店ECTOPの応答`).toBe(200); await top.開いている(); });
  await step(2, async () => {
    await expect(top.タイル見出し(見出し), `タイル「タグ丙M0910-052のカード」`).toHaveCount(1);
    名前 = await top.タイルの商品名(top.タイル見出し(見出し));
  });
  await expected(async () => {
    expect.soft(名前.length, "タイル「タグ丙M0910-052のカード」の商品の数").toBe(1);
    expect.soft(名前.every((n) => n.includes(印("M0910-052-Z1"))), `タイルの商品がM0910-052-Z1（${名前.join("、")}）`).toBe(true);
  });
});

/** タイル1つの商品と、その「もっと見る」の商品一覧が、ちょうど1商品だけ */
function 一件だけのタイル(seedId: string, 支店ID呼び名: string, 見出し正本: string, code: string): CaseBody {
  return async ({ page, notes, step, expected }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const top = new 支店トップ(page);
    const 見出し = 印(見出し正本) + "のカード";
    let タイル: string[] = []; let 一覧: string[] = [];
    await step(1, async () => { expect(await top.開く(商品の支店のURL(seedId)), `支店ID ${notes.get(支店ID呼び名)} の支店ECTOPの応答`).toBe(200); await top.開いている(); });
    await step(2, async () => {
      await expect(top.タイル見出し(見出し), `タイル「${見出し正本}のカード」`).toHaveCount(1);
      タイル = await top.タイルの商品名(top.タイル見出し(見出し));
    });
    await step(3, async () => {
      await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), top.もっと見る(top.タイル見出し(見出し)).click({ timeout: 20_000 })]);
      一覧 = await 商品一覧の商品名(page);
    });
    await expected(async () => {
      expect.soft(タイル.length, `タイル「${見出し正本}のカード」の商品の数`).toBe(1);
      expect.soft(タイル.every((n) => n.includes(印(code))), `タイルの商品が${code}（${タイル.join("、")}）`).toBe(true);
      expect.soft(一覧.length, "「もっと見る」で開いた商品一覧の商品の数").toBe(1);
      expect.soft(一覧.every((n) => n.includes(印(code))), `商品一覧の商品が${code}（${一覧.join("、")}）`).toBe(true);
    });
  };
}
caseTest("IT-M09-10-058", 一件だけのタイル("S-M09-10-CBFMTOWN-058", "〔支店ID-M0910-058〕", "CB-M0910-058", "M0910-058-Z1"));
caseTest("IT-M09-10-064", 一件だけのタイル("S-M09-10-CBOTHEROWN-064", "〔支店ID-M0910-064〕", "タグM0910-CB064", "M0910-064-Z1"));

