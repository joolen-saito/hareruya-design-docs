/**
 * M07-04 手動メール通知(入力画面)。正本: cases/M07-04_test_cases.tsv
 *
 * 001・002・006・007・008・012 は共有のものを書き換えない。003・005・009・011・013・014・018〜022・024 は、メールテンプレート（E2E が作る行をDBへ足す）と
 * 店舗のメール設定（共有の設定。書き換える前の全項目を控え、基盤がケースの終わりに画面から戻して確かめる）を使う（seeds/m07-04.ts）。
 * 004・023・010・015・016・017・025 は 2026-11-26 に足した。受信箱は開発環境のメールの受け口（E2E_MAIL_URL。pages/mail_inbox.ts。読むだけ）で読み、宛先は実行の印つきの買取依頼者のアドレス（正本の buyer0704-NNN@example.test の代わり）。
 * 004・023 は、共有の既存テンプレートを候補外にしない。候補は名称の昇順で出るので、正本の7件が相対的にこの順で並ぶこと・除外のテンプレートが無いことを確かめる。
 * 026 は RG のシード（seeds/m07-04.ts。買取は M07-03 の defineBuySeed と同じ作り、テンプレートはDBへ足す行）で作った。
 * 026（別機能の画面で新規テンプレートを登録し、メール配信履歴のポップアップを見る。共有の画面の新規登録が前提）。
 * 手順の注記: 02査定テンプレの「選択時のメール本文」は、本文の雛形に差し込まれる本文上部に「刷新本文Ｂ2」を入れて表す（雛形はファイルで決まる）。
 * 手順の注記: 画面の買取番号は7桁表示なので、控えた買取番号を7桁に直して比べる。「買取編集画面へ戻る」は画面では「買取編集画面に戻る」。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { 通知送信履歴を読む, 通知送信履歴の件数, 買取受注レコード } from "../../db/m07_04_mail";
import { mailIds, メールの原文, メールの見出しを読む, 宛先に届いたメール, 待ってから数える } from "../../pages/mail_inbox";
import { mailText } from "../../lib/mail";
import { loginAdmin } from "../../lib/session";
import { ManualMailPage } from "../../pages/admin/m07_04_mail";
import { M0704_ADMIN, M0704RG_ADMIN, RG買取のシードID, 買取依頼者のメール } from "../../seeds/m07-04";
import { 買取の会員, 作った買取番号を引く } from "../../seeds/m07-03-b";
import { M08CustomerListPage } from "../../pages/admin/m08_customer_list";
import { MailHistoryPage, メール履歴のアイコンを押す } from "../../pages/admin/m08_05_07";
import { 一覧から編集を開く } from "../../pages/admin/m07_03_edit";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M07-04-001", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-001〕");
  let 表示 = "";
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { 表示 = await m.買取番号を読む(); });
  await expected(async () => {
    expect.soft(表示, "買取番号").toBe(m.期待の買取番号(番号));
  });
});

caseTest("IT-M07-04-002", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let t = { 値: "", 表示: "" };
  let f = { 件名: "", 本文: "" };
  await step(1, async () => { await m.開く(notes.get("〔買取番号-M0704-002〕")); });
  await step(2, async () => { t = await m.テンプレートの選択状態(); f = await m.件名と本文を読む(); });
  await expected(async () => {
    expect.soft(t.値, "テンプレ選択の値（未選択は空）").toBe("");
    expect.soft(f.件名, "件名").toBe("");
    expect.soft(f.本文, "メール本文").toBe("");
  });
});

caseTest("IT-M07-04-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.URLを開く("/purchase/mail"); });
  await step(2, async () => { status = m.直近のステータス; });
  await expected(async () => {
    expect.soft(status, "買取番号を指定しない要求のHTTPステータス").toBe(404);
  });
});

caseTest("IT-M07-04-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.開く("9999999"); });
  await step(2, async () => { status = m.直近のステータス; });
  await expected(async () => {
    expect.soft(status, "存在しない買取番号9999999を指定した要求のHTTPステータス").toBe(404);
  });
});

caseTest("IT-M07-04-008", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-008〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.買取編集画面へ戻る(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "遷移先のパス").toMatch(new RegExp(`/purchase/${Number(番号)}/edit$`));
  });
});

caseTest("IT-M07-04-012", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-012〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.件名と本文を入れる("テンプレ未選択件名", "テンプレ未選択本文"); });
  await step(3, async () => { await m.テンプレのrequiredを外す(); });
  await step(4, async () => { await m.確認を押す(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "開き直された画面のパス").toMatch(new RegExp(`/purchase/${Number(番号)}/mail$`));
    expect.soft(await m.項目のエラー(), "項目ごとのエラー表示").toEqual([]);
    const f = await m.件名と本文を読む();
    expect.soft(f.件名, "件名（残らない）").toBe("");
    expect.soft(f.本文, "メール本文（残らない）").toBe("");
  });
});

// ---- テンプレートを使うケース（TEMPLATES・SHOP を使う） ----
const 編集のパス = (番号: string) => new RegExp(`/purchase/${Number(番号)}/edit$`);
const 入力のパス = (番号: string) => new RegExp(`/purchase/${Number(番号)}/mail$`);

/** 「確認」を押して、手動メール通知(確認画面)が表示されたことを確かめる（確認画面での操作を行う手順の前提） */
async function 確認画面へ進む(m: ManualMailPage): Promise<void> {
  await m.確認を押す();
  expect(await m.確認画面を表示中か(), "手動メール通知(確認画面)が表示された").toBe(true);
}

caseTest("IT-M07-04-003", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let f = { 件名: "", 本文: "" };
  await step(1, async () => { await m.開く(notes.get("〔買取番号-M0704-003〕")); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { f = await m.件名と本文を読む(); });
  await expected(async () => {
    expect.soft(f.件名, "件名に初期セットされる値").toBe("刷新件名Ａ1");
    expect.soft(f.本文.includes("刷新本文Ｂ2"), "メール本文に「刷新本文Ｂ2」が初期セットされる").toBe(true);
  });
});

caseTest("IT-M07-04-005", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.開く(notes.get("〔買取番号-M0704-005〕")); });
  await step(2, async () => { status = await m.選択肢を足して選ぶ("70499"); });
  await step(3, async () => { note(`テンプレート変更要求のHTTPステータス: ${status}`); });
  await expected(async () => { expect.soft(status, "買取向けではないテンプレートID 70499を指定した要求のHTTPステータス").toBe(404); });
});

caseTest("IT-M07-04-009", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-009〕");
  let c = { 買取番号: "", テンプレート: "", 件名: "", 本文: "" };
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.件名と本文を入れる("確認件名Ａ1", "確認本文Ｂ2"); });
  await step(4, async () => { await m.確認を押す(); c = await m.確認画面の内容(); });
  await expected(async () => {
    expect.soft(c.買取番号, "買取番号（7桁表示）").toBe(m.期待の買取番号(番号));
    expect.soft(c.テンプレート, "テンプレート名").toBe("02査定テンプレ");
    expect.soft(c.件名, "件名").toBe("確認件名Ａ1");
    expect.soft(c.本文, "メール本文").toBe("確認本文Ｂ2");
  });
});

caseTest("IT-M07-04-011", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-011〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await 確認画面へ進む(m); });
  await step(4, async () => { await m.買取編集画面へ戻る(); });
  await expected(async () => { expect.soft(m.パス, "遷移先のパス").toMatch(編集のパス(番号)); });
});

caseTest("IT-M07-04-013", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-013〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.件名と本文を入れる("", "件名必須確認本文"); });
  await step(4, async () => { await m.件名のrequiredを外す(); });
  await step(5, async () => { await m.確認を押す(); });
  await expected(async () => {
    expect.soft(m.パス, "手動メール通知(入力画面)が開き直される").toMatch(入力のパス(番号));
    expect.soft(await m.確認画面を表示中か(), "確認画面ではない").toBe(false);
    expect.soft(await m.項目のエラー(), "項目ごとのエラー表示").toEqual([]);
    const f = await m.件名と本文を読む();
    expect.soft(f.件名, "件名（残らない）").toBe("");
    expect.soft(f.本文, "入力したメール本文（残らない）").toBe("");
  });
});

caseTest("IT-M07-04-014", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-014〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.件名と本文を入れる("本文必須確認件名", ""); });
  await step(4, async () => { await m.本文のrequiredを外す(); });
  await step(5, async () => { await m.確認を押す(); });
  await expected(async () => {
    expect.soft(m.パス, "手動メール通知(入力画面)が開き直される").toMatch(入力のパス(番号));
    expect.soft(await m.確認画面を表示中か(), "確認画面ではない").toBe(false);
    expect.soft(await m.項目のエラー(), "項目ごとのエラー表示").toEqual([]);
    const f = await m.件名と本文を読む();
    expect.soft(f.件名, "入力した件名（残らない）").toBe("");
    expect.soft(f.本文, "メール本文（残らない）").toBe("");
  });
});

caseTest("IT-M07-04-018", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-018〕");
  const 前 = 通知送信履歴を読む(番号).length;
  let 履歴: ReturnType<typeof 通知送信履歴を読む> = [];
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.件名と本文を入れる("履歴件名Ａ1", "履歴本文Ｂ2"); });
  await step(4, async () => { await 確認画面へ進む(m); });
  await step(5, async () => { await m.送信を押す(); });
  await step(6, async () => { 履歴 = 通知送信履歴を読む(番号); });
  await expected(async () => {
    expect.soft(履歴.length - 前, "通知送信履歴の追加件数").toBe(1);
    const h = 履歴[履歴.length - 1];
    expect.soft(h?.件名, "件名").toBe("履歴件名Ａ1");
    expect.soft((h?.本文 ?? "").trim(), "本文").toBe("履歴本文Ｂ2");
    expect.soft(h?.送信日時あり, "値の入った送信日時").toBe(true);
    expect.soft(h?.テンプレートID, "テンプレートID").toBe("70401");
    expect.soft(h?.買取番号, "買取番号").toBe(String(Number(番号)));
    expect.soft(h?.会員ID, "会員ID").toBe(notes.get("〔会員ID-M0704-018〕"));
  });
});

caseTest("IT-M07-04-019", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-019〕");
  let 前 = ""; let 後 = "";
  await step(1, async () => { 前 = 買取受注レコード(番号); });
  await step(2, async () => { await m.開く(番号); });
  await step(3, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(4, async () => { await 確認画面へ進む(m); });
  await step(5, async () => { await m.送信を押す(); });
  await step(6, async () => { 後 = 買取受注レコード(番号); });
  await expected(async () => { expect.soft(後, "買取受注レコードの全項目が送信前から変更されない").toBe(前); });
});

caseTest("IT-M07-04-020", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-020〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await 確認画面へ進む(m); });
  await step(4, async () => { await m.送信を押す(); });
  await expected(async () => { expect.soft(m.パス, "メール送信完了後の遷移先のパス").toMatch(編集のパス(番号)); });
});

caseTest("IT-M07-04-021", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.開く(notes.get("〔買取番号-M0704-021〕")); });
  await step(2, async () => { status = await m.選択肢を足して選ぶ("70498"); });
  await step(3, async () => { note(`テンプレート変更要求のHTTPステータス: ${status}`); });
  await expected(async () => { expect.soft(status, "自動送信専用のテンプレートID 70498を指定した要求のHTTPステータス").toBe(404); });
});

caseTest("IT-M07-04-022", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-022〕");
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await 確認画面へ進む(m); });
  await step(4, async () => { await m.入力画面へ戻る(); });
  await expected(async () => {
    expect.soft(m.パス, "遷移先のパス").toMatch(入力のパス(番号));
    expect.soft(!(await m.確認画面を表示中か()), "手動メール通知(入力画面)である（確認画面ではない）").toBe(true);
  });
});

caseTest("IT-M07-04-024", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  let status = 0;
  await step(1, async () => { await m.開く(notes.get("〔買取番号-M0704-024〕")); });
  await step(2, async () => { status = await m.選択肢を足して選ぶ("70497"); });
  await step(3, async () => { note(`テンプレート変更要求のHTTPステータス: ${status}`); });
  await expected(async () => { expect.soft(status, "自動送信専用かつ雛形なしのテンプレートID 70497を指定した要求のHTTPステータス").toBe(404); });
});

// ---- 2026-11-26 に足した 004・023・010・015・016・017・025 ----

const 七件 = ["01買取受付", "02査定テンプレ", "03送料込み", "04買取受付旧版", "05査定旧版", "06送料込み旧版", "07雛形なし"];

/** 候補（先頭の「選択してください」を除く）の中の、正本の7件の位置（無ければ -1） */
function 七件の位置(候補: string[]): number[] { return 七件.map((n) => 候補.indexOf(n)); }

type 本体 = Parameters<typeof caseTest>[1];

function 候補のケース(番号の末尾: string, 除く: string[]): 本体 {
  return async ({ page, notes, step, expected }) => {
    await loginAdmin(page, M0704_ADMIN);
    const m = new ManualMailPage(page);
    let 候補: string[] = [];
    await step(1, async () => { await m.開く(notes.get(`〔買取番号-M0704-${番号の末尾}〕`)); });
    await step(2, async () => { 候補 = await m.選択肢(); });
    await expected(async () => {
      const 位置 = 七件の位置(候補);
      expect.soft(位置.filter((p) => p < 0), "候補に無い正本のテンプレート（01〜07）の位置").toEqual([]);
      expect.soft(位置.every((p, i) => i === 0 || p > 位置[i - 1]), "01買取受付〜07雛形なしが、この順で並ぶ").toBe(true);
      expect.soft(除く.filter((n) => 候補.includes(n)), "候補に含まれてはいけないテンプレート").toEqual([]);
    });
    if (候補.length !== 七件.length) note(`候補は全部で ${候補.length} 件。正本の7件のほかに、共有の既存テンプレート（${候補.filter((n) => !七件.includes(n)).join("、")}）が候補にある。共有の既存テンプレートは候補外にしないので、7件が相対的にこの順で並ぶことを確かめた`);
  };
}
caseTest("IT-M07-04-004", 候補のケース("004", ["00自動送信専用", "08受注向け"]));
caseTest("IT-M07-04-023", 候補のケース("023", ["09自動送信専用雛形なし"]));

caseTest("IT-M07-04-010", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-010〕");
  const 宛先 = 買取依頼者のメール(番号);
  const 控え = await mailIds();
  let 届いた: Awaited<ReturnType<typeof 待ってから数える>> = [];
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.確認を押す(); expect(await m.確認画面を表示中か(), "手動メール通知(確認画面)が表示された").toBe(true); });
  await step(4, async () => { 届いた = await 待ってから数える(宛先, 控え, 5_000); });
  await expected(async () => {
    expect.soft(届いた.length, "確認画面を出した後に受信箱へ届いたメールの件数").toBe(0);
    expect.soft(通知送信履歴の件数(番号), "通知送信履歴の件数").toBe(0);
  });
  note("受信箱は開発環境のメールの受け口。宛先は実行の印つきの買取依頼者のアドレス（正本の buyer0704-010@example.test の代わり）。操作の前に控えたメールの番号より後に届いたものを数えた");
});

function トークンのケース(番号の末尾: string, 細工: "削除" | "書換"): 本体 {
  return async ({ page, notes, step, expected }) => {
    await loginAdmin(page, M0704_ADMIN);
    const m = new ManualMailPage(page);
    const 番号 = notes.get(`〔買取番号-M0704-${番号の末尾}〕`);
    const 宛先 = 買取依頼者のメール(番号);
    const 控え = await mailIds();
    let 届いた: Awaited<ReturnType<typeof 待ってから数える>> = [];
    let 見つけた = 0;
    await step(1, async () => { await m.開く(番号); });
    await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
    await step(3, async () => { await m.確認を押す(); expect(await m.確認画面を表示中か(), "手動メール通知(確認画面)が表示された").toBe(true); });
    await step(4, async () => { 見つけた = 細工 === "削除" ? await m.トークンの入力要素を削除する() : await m.トークンの値を書き換える("invalid-token"); });
    await step(5, async () => { await m.送信を押す(); });
    await step(6, async () => { 届いた = await 待ってから数える(宛先, 控え, 5_000); });
    await expected(async () => {
      expect.soft(届いた.length, "受信箱へ届いたメールの件数").toBe(0);
      expect.soft(通知送信履歴の件数(番号), "通知送信履歴の件数").toBe(0);
    });
    note(`なりすまし対策トークンの入力要素は ${見つけた} 個あった。送信のあとの画面: ${m.パス}`);
  };
}
caseTest("IT-M07-04-015", トークンのケース("015", "削除"));
caseTest("IT-M07-04-016", トークンのケース("016", "書換"));

caseTest("IT-M07-04-017", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-017〕");
  const 宛先 = 買取依頼者のメール(番号);
  const 控え = await mailIds();
  let 届いた: Awaited<ReturnType<typeof 宛先に届いたメール>> = [];
  let 本文 = "";
  let 原文 = { 見出し: "", 本文の種類: [] as string[], 入れ子あり: false };
  let 見出し = { 送信元の表示名: "", 送信元のアドレス: "", 返信先: "", 戻り先: "", 封筒の送信元: "" };
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.件名と本文を入れる("送信件名Ａ1", "送信本文Ｂ2"); });
  await step(4, async () => { await m.確認を押す(); expect(await m.確認画面を表示中か(), "手動メール通知(確認画面)が表示された").toBe(true); });
  await step(5, async () => { await m.送信を押す(); });
  await step(6, async () => {
    await expect.poll(async () => (await 宛先に届いたメール(宛先, 控え)).length, { timeout: 90_000, message: "宛先にメールが届く" }).toBeGreaterThan(0);
    届いた = await 待ってから数える(宛先, 控え, 3_000);
    if (届いた[0]) { 本文 = await mailText(届いた[0].番号); 原文 = await メールの原文(届いた[0].番号); 見出し = await メールの見出しを読む(届いた[0].番号); }
  });
  await expected(async () => {
    expect.soft(届いた.length, "宛先に届いたメールの通数").toBe(1);
    expect.soft(届いた[0]?.件名, "件名").toBe("送信件名Ａ1");
    expect.soft(本文.trim(), "本文").toBe("送信本文Ｂ2");
    expect.soft(原文.見出し.toLowerCase(), "宛先（To）に買取依頼者のアドレス").toContain(宛先.toLowerCase());
    expect.soft(原文.本文の種類, "本文パートの種類（text/plain だけ）").toEqual(["text/plain"]);
    expect.soft(見出し.送信元のアドレス, "送信元のアドレス").toBe("purchase-mail@example.test");
    expect.soft(見出し.送信元の表示名, "送信元の店舗名").toBe("晴れる屋テスト店");
    expect.soft(見出し.返信先, "返信先").toBe("purchase-mail@example.test");
    expect.soft(届いた[0]?.宛先 ?? [], "Bcc（受け口の宛先一覧に買取用メール送信元が含まれる）").toContain("purchase-mail@example.test");
    expect.soft(見出し.戻り先, "差し戻し先").toBe("purchase-error@example.test");
  });
  note("受信箱は開発環境のメールの受け口。宛先は実行の印つきの買取依頼者のアドレス（正本の buyer0704-017@example.test の代わり）。Bcc は見出しに現れないので、受け口が持つ宛先の一覧（封筒の宛先）で確かめた");
});

caseTest("IT-M07-04-025", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M0704_ADMIN);
  const m = new ManualMailPage(page);
  const 番号 = notes.get("〔買取番号-M0704-025〕");
  const 宛先 = 買取依頼者のメール(番号);
  let 受信: Awaited<ReturnType<typeof 宛先に届いたメール>> = [];
  let 履歴数 = -1;
  await step(1, async () => { await m.開く(番号); });
  await step(2, async () => { await m.テンプレを選ぶ("02査定テンプレ"); });
  await step(3, async () => { await m.件名と本文を入れる("重ね件名Ａ1", "重ね本文Ｂ2"); });
  await step(4, async () => { await m.確認を押す(); expect(await m.確認画面を表示中か(), "手動メール通知(確認画面)が表示された").toBe(true); });
  await step(5, async () => { await m.送信を押す(); });
  await step(6, async () => {
    await expect.poll(async () => (await 宛先に届いたメール(宛先, new Set())).filter((x) => x.件名 === "重ね件名Ａ1").length, { timeout: 90_000, message: "2通目が届く" }).toBeGreaterThanOrEqual(2);
    受信 = (await 待ってから数える(宛先, new Set(), 3_000)).filter((x) => x.件名 === "重ね件名Ａ1");
  });
  await step(7, async () => { 履歴数 = 通知送信履歴の件数(番号); });
  await expected(async () => {
    expect.soft(受信.length, "宛先に届いた件名「重ね件名Ａ1」のメールの通数（シードの1通を含む）").toBe(2);
    for (const x of 受信) expect.soft((await mailText(x.番号)).trim(), "本文").toBe("重ね本文Ｂ2");
    expect.soft(履歴数, "通知送信履歴の件数（シードの1件を含む）").toBe(2);
  });
  note("宛先は実行の印つきの買取依頼者のアドレス。受け口は共有なので受信メールの削除は行わず、件名「重ね件名Ａ1」のメールだけを数えた（買取申込・会員登録のメールは別の件名）");
});

// 026: 手動メール通知を送ると、会員のメール配信履歴に行が加わる（ほかの機能の画面で確かめる）
caseTest("IT-M07-04-026", async ({ page, step, expected, capture }) => {
  await loginAdmin(page, M0704RG_ADMIN);
  const 買取 = 作った買取番号を引く(RG買取のシードID);
  const 会員 = 買取の会員.get(RG買取のシードID);
  if (!会員) throw new Error("RG の買取の会員をシードが控えていない");
  const 一覧 = new M08CustomerListPage(page);
  const 履歴 = new MailHistoryPage(page);
  const m = new ManualMailPage(page);
  const 件名 = "RG件名M0704-001";
  let 前: { 処理日: string; 通知メール: string; 件名: string }[] = [];
  let 後: { 処理日: string; 通知メール: string; 件名: string }[] = [];
  let ポップアップ = { 件名: "", 本文: "" };
  await step(1, async () => { await 一覧.open(); await 一覧.searchMulti(会員.メール); });
  await step(2, async () => { await メール履歴のアイコンを押す(page, 会員.会員ID); });
  await step(3, async () => { 前 = await 履歴.一覧(); expect(前.filter((r) => r.件名 === 件名).length, "手順前に件名「RG件名M0704-001」の行は無い").toBe(0); });
  await step(4, async () => {
    await 一覧から編集を開く(page, 買取);
    await m.編集画面から手動メール通知を押す();
  });
  await step(5, async () => { await m.テンプレを選ぶ("RG査定通知"); });
  await step(6, async () => { await m.件名と本文を入れる(件名, "RG本文M0704-001"); });
  await step(7, async () => { await m.確認を押す(); expect(await m.確認画面を表示中か(), "手動メール通知(確認画面)が表示された").toBe(true); });
  await step(8, async () => { await m.送信を押す(); });
  await step(9, async () => { await 一覧.open(); await 一覧.searchMulti(会員.メール); await メール履歴のアイコンを押す(page, 会員.会員ID); });
  await step(10, async () => { 後 = await 履歴.一覧(); ポップアップ = await 履歴.件名を押す(件名); await capture("メール配信履歴のポップアップ"); });
  await expected(async () => {
    const 行 = 後.filter((r) => r.件名 === 件名);
    expect.soft(行.length, "件名「RG件名M0704-001」の行が加わった").toBe(1);
    expect.soft(行[0]?.通知メール, "通知メール欄").toBe("RGテンプレ件名");
    expect.soft(ポップアップ.件名, "ポップアップの件名").toBe(件名);
    expect.soft(ポップアップ.本文, "ポップアップの本文").toBe("RG本文M0704-001");
  });
  note("会員・買取の宛先メールアドレスは実行の印つき（正本の buyer-m0704-rg001@example.test の代わり）。メールテンプレート「RG査定通知」は、ほかのテンプレートと同じく E2E が作る行としてDBへ足した（メール種別は画面の項目でなく雛形ファイル（買取査定）で表す）");
});
