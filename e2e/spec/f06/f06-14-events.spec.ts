/**
 * F06-14 マイイベント・デッキ登録（イベント一覧のケース）。正本: cases/F06-14_test_cases.tsv
 * 画面遷移・未ログインのケース（021・022・024・025・026）は f06-14.spec.ts。ここは大会・申込・デッキを画面で作るシード（seeds/f06-14-events.ts）を使うケース。
 *
 * - 大会名は、シードが実行の印を付けて作る。手順・期待結果の同じ名前は、印つきの名前として確かめる。
 * - 「デッキ登録状況」「デッキ登録/編集」は、画面では見出し「デッキ登録」の値（登録済み・未登録）と、ボタン（デッキ登録・デッキ編集）。
 *   期待結果の「デッキ登録済み」「デッキ未登録」は、見出し「デッキ登録」＋値「登録済み」「未登録」の意味に読み、値で確かめる。
 * - 「処理状態」は画面の見出し「処理状態」の値。
 * - 実装しないケース: 018（イベント130件・申込130件を残す大量データ）、027（申込状況のマスタへ試験の行を足す必要があり、共有のマスタに試験の値を足さない）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { EventHistoryPage } from "../../pages/front/f06_14_event_history";
import { DeckEntryEditPage } from "../../pages/front/f06_16_deck_entry";
import { 試験会員, 試験大会 } from "../../seeds/f06-14-events";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** ケースの会員でログインする（事前準備の「ブラウザで…としてログインしている」） */
async function ログイン(page: import("@playwright/test").Page, 会員key: string): Promise<EventHistoryPage> {
  const e = new EventHistoryPage(page);
  const m = 試験会員(会員key);
  await e.ログインする(m.メール, m.パスワード);
  return e;
}
const 名 = (key: string): string => 試験大会(key).名;
const 英名 = (key: string): string => 試験大会(key).英名;

// 001 一覧の対象（申込者が試験会員でキャンセルされていないものだけ）
caseTest("IT-F06-14-001", async ({ page, step, expected }) => {
  const e = await ログイン(page, "001A");
  let 一覧: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); note(`表示されたイベント名: ${一覧.join("、") || "（なし）"}`); });
  await expected(async () => {
    expect.soft(一覧, "申込者が試験会員でキャンセルされていない「本人申込大会-001」が表示される").toContain(名("001A"));
    expect.soft(一覧, "他会員が申込者で試験会員が参加者の「他会員申込大会-001」は表示されない").not.toContain(名("001B"));
    expect.soft(一覧, "試験会員が申込後にキャンセルした「キャンセル大会-001」は表示されない").not.toContain(名("001C"));
  });
});

// 002 デッキのみ
caseTest("IT-F06-14-002", async ({ page, step, expected }) => {
  const e = await ログイン(page, "002");
  let 一覧: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); });
  await expected(async () => { expect.soft(一覧, "試験会員のデッキだけが登録された「デッキのみ大会-002」が一覧に表示される").toContain(名("002")); });
});

// 003 開催日時の降順
caseTest("IT-F06-14-003", async ({ page, step, expected }) => {
  const e = await ログイン(page, "003");
  let 一覧: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); });
  await expected(async () => {
    expect.soft(一覧, "「開催日12日大会-003」「開催日11日大会-003」「開催日10日大会-003」の順（開催日時の降順）").toEqual([名("003B"), 名("003C"), 名("003A")]);
  });
});

// 004 当日（開催日の23:59:59以前）の処理状態
caseTest("IT-F06-14-004", async ({ page, step, expected }) => {
  const e = await ログイン(page, "004");
  let 状態 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状態 = await e.処理状態(名("004")); note(`処理状態: 「${状態}」`); });
  await expected(async () => { expect.soft(状態, "「当日開催大会-004」の処理状態（申込状態の名称）").toBe("申込完了"); });
});

// 005 前日の決済中
caseTest("IT-F06-14-005", async ({ page, step, expected }) => {
  const e = await ログイン(page, "005");
  let 状態 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状態 = await e.処理状態(名("005")); note(`処理状態: 「${状態}」`); });
  await expected(async () => { expect.soft(状態, "申込状態が決済中でも開催日の23:59:59を過ぎているため、「前日決済中大会-005」の処理状態").toBe("イベント終了"); });
});

// 006 翌日の決済中
caseTest("IT-F06-14-006", async ({ page, step, expected }) => {
  const e = await ログイン(page, "006");
  let 状態 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状態 = await e.処理状態(名("006")); });
  await expected(async () => { expect.soft(状態, "「翌日決済中大会-006」の処理状態").toBe("決済中"); });
});

// 007 決済中のヘルプ
caseTest("IT-F06-14-007", async ({ page, step, expected }) => {
  const e = await ログイン(page, "007");
  let 道筋 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => {
    await expect(e.ヘルプ(名("007")), "「翌日決済中大会-007」のヘルプ").toHaveCount(1);
    道筋 = await e.ヘルプを押して道筋を得る(名("007"));
    note(`ヘルプを押した先: ${道筋}`);
  });
  await expected(async () => { expect.soft(道筋, "遷移した画面（ヘルプ画面）").toMatch(/\/help\/guide$/); });
});

// 008 決済中でなければヘルプは出ない
caseTest("IT-F06-14-008", async ({ page, step, expected }) => {
  const e = await ログイン(page, "008");
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { await expect(e.行(名("008")), "「翌日申込完了大会-008」の行").toHaveCount(1); });
  await expected(async () => { expect.soft(await e.ヘルプ(名("008")).count(), "処理状態が決済中ではない「翌日申込完了大会-008」のヘルプの数").toBe(0); });
});

// 009 デッキのみ → 未登録
caseTest("IT-F06-14-009", async ({ page, step, expected }) => {
  const e = await ログイン(page, "009");
  let 状態 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状態 = await e.処理状態(名("009")); });
  await expected(async () => { expect.soft(状態, "申込がなくデッキだけが登録された「デッキのみ大会-009」の処理状態").toBe("未登録"); });
});

// 010 デッキ登録済み
caseTest("IT-F06-14-010", async ({ page, step, expected }) => {
  const e = await ログイン(page, "010");
  let 状況: string | null = null;
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状況 = await e.デッキ登録の状況(名("010")); note(`見出し「デッキ登録」の値: 「${状況}」`); });
  await expected(async () => { expect.soft(状況, "「デッキのみ大会-010」のデッキ登録状況（見出し「デッキ登録」の値）が「デッキ登録済み」の意味の「登録済み」").toBe("登録済み"); });
});

// 012 デッキ編集
caseTest("IT-F06-14-012", async ({ page, step, expected }) => {
  const e = await ログイン(page, "012");
  const d = new DeckEntryEditPage(page);
  await step(1, async () => { await e.開く(); });
  await step(2, async () => {
    const b = e.デッキのボタン(名("012"));
    await expect(b, "「デッキのみ大会-012」の「デッキ編集」").toHaveText("デッキ編集");
    await e.押して遷移する(b);
  });
  await expected(async () => {
    expect.soft(e.path, "遷移した画面（大会デッキ登録編集画面）").toBe(`/ja/deckentry/${試験大会("012").日程ID}/edit`);
    expect.soft(await d.大会名.first().innerText().catch(() => ""), "大会デッキ登録編集画面の大会名").toContain(名("012"));
  });
});

// 013 デッキ登録
caseTest("IT-F06-14-013", async ({ page, step, expected }) => {
  const e = await ログイン(page, "013");
  const d = new DeckEntryEditPage(page);
  await step(1, async () => { await e.開く(); });
  await step(2, async () => {
    const b = e.デッキのボタン(名("013"));
    await expect(b, "「翌日申込完了大会-013」の「デッキ登録」").toHaveText("デッキ登録");
    await e.押して遷移する(b);
  });
  await expected(async () => {
    expect.soft(e.path, "遷移した画面（大会デッキ登録編集画面）").toBe(`/ja/deckentry/${試験大会("013").日程ID}/edit`);
    expect.soft(await d.大会名.first().innerText().catch(() => ""), "大会デッキ登録編集画面の大会名").toContain(名("013"));
  });
});

/** デッキ登録状況（見出し「デッキ登録」の行）とデッキ登録/編集（ボタン）が表示されない */
function デッキの項目が出ない(会員: string, 大会: string, 対象: string, 前に確かめる?: (e: EventHistoryPage) => Promise<void>) {
  return async ({ page, step, expected }: Parameters<Parameters<typeof caseTest>[1]>[0]) => {
    const e = await ログイン(page, 会員);
    await step(1, async () => { await e.開く(); });
    await step(2, async () => {
      await expect(e.行(名(大会)), `「${対象}」の行`).toHaveCount(1);
      if (前に確かめる) await 前に確かめる(e);
    });
    await expected(async () => {
      expect.soft(await e.デッキ登録の状況(名(大会)), `「${対象}」のデッキ登録状況`).toBeNull();
      expect.soft(await e.デッキのボタン(名(大会)).count(), `「${対象}」のデッキ登録/編集（ボタン）の数`).toBe(0);
    });
  };
}
caseTest("IT-F06-14-014", デッキの項目が出ない("014", "014", "前日決済中大会-014"));
caseTest("IT-F06-14-015", デッキの項目が出ない("015", "015", "締切超過大会-015"));
caseTest("IT-F06-14-016", デッキの項目が出ない("016", "016", "登録終了大会-016"));
caseTest("IT-F06-14-017", デッキの項目が出ない("017", "017", "デッキ対象外大会-017"));

// 019 申込もデッキも無い
caseTest("IT-F06-14-019", async ({ page, step, expected }) => {
  const e = await ログイン(page, "019");
  await step(1, async () => { await e.開く(); });
  await expected(async () => {
    expect.soft(e.path, "留まっている画面（マイイベント・デッキ登録画面）").toBe("/ja/mypage/event_history");
    expect.soft(await e.一覧の見出し行.count(), "一覧の見出し行の数").toBe(0);
    expect.soft(await e.カード.count(), "イベント行の数").toBe(0);
    expect.soft((await e.案内.first().innerText().catch(() => "")).trim(), "0件案内").not.toBe("");
  });
});

// 020 フォーマットの略称
caseTest("IT-F06-14-020", async ({ page, step, expected }) => {
  const e = await ログイン(page, "020");
  let 表示: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => {
    表示 = (await e.フォーマットの表示(名("020")).allInnerTexts()).map((s) => s.trim());
    note(`フォーマットの表示: ${表示.join("、")}`);
  });
  await expected(async () => { expect.soft(表示, "フォーマットのアイコン（略称）").toEqual(expect.arrayContaining(["STD", "MOD"])); });
});

// 023 イベント名からイベント詳細へ
caseTest("IT-F06-14-023", async ({ page, step, expected }) => {
  const e = await ログイン(page, "023");
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { await e.押して遷移する(e.行(名("023")).locator(".p-hareruya-deckentry-list__card-title-link")); });
  await expected(async () => {
    expect.soft(e.path, "遷移した画面（イベント詳細画面）").toBe(`/ja/events/${試験大会("023").日程ID}/detail`);
    expect.soft(await page.locator(".p-hareruya-event-detail h1").first().innerText().catch(() => ""), "イベント詳細画面のイベント名").toContain(名("023"));
  });
});

// 031 申込あり・デッキのみの混在の並び
caseTest("IT-F06-14-031", async ({ page, step, expected }) => {
  const e = await ログイン(page, "031");
  let 一覧: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); });
  await expected(async () => { expect.soft(一覧, "「申込大会F0614-031C」「デッキのみ大会F0614-031B」「申込大会F0614-031A」の順（開催日時の降順）の3件").toEqual([名("031C"), 名("031B"), 名("031A")]); });
});

// 032 件数
caseTest("IT-F06-14-032", async ({ page, step, expected }) => {
  const e = await ログイン(page, "032");
  let 一覧: string[] = [];
  let ラベル = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); ラベル = ((await e.件数.innerText().catch(() => "")) ?? "").trim(); note(`行数 ${一覧.length}・件数ラベル「${ラベル}」`); });
  await expected(async () => {
    expect.soft([...一覧].sort(), "一覧の行（件数確認大会F0614-032A・032B の2行。キャンセル大会は出ない）").toEqual([名("032A"), 名("032B")].sort());
    expect.soft(Number(/\d+/.exec(ラベル)?.[0] ?? NaN), "件数ラベルの件数").toBe(2);
  });
});

// 033 前日の申込完了
caseTest("IT-F06-14-033", async ({ page, step, expected }) => {
  const e = await ログイン(page, "033");
  let 状態 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状態 = await e.処理状態(名("033")); });
  await expected(async () => { expect.soft(状態, "「前日申込完了大会-033」の処理状態").toBe("イベント終了"); });
});

/** 日本語の一覧を開いてから、言語切替で英語にする（手順 1・2）。英語の一覧のイベント名は英語名 */
async function 英語にする(e: EventHistoryPage, step: (n: number, body: () => Promise<void>) => Promise<void>): Promise<void> {
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { await e.押して遷移する(e.日英切替); });
}
caseTest("IT-F06-14-034", async ({ page, step, expected }) => {
  const e = await ログイン(page, "034");
  let 状態 = "";
  await 英語にする(e, step);
  await step(3, async () => { 状態 = await e.処理状態(英名("034"), "Status"); note(`英語の処理状態: 「${状態}」（画面は ${e.path}）`); });
  await expected(async () => { expect.soft(状態, "英語表示の一覧の「English Paying Event-F0614-034」の処理状態").toBe("Proceeding Payment"); });
});
caseTest("IT-F06-14-035", async ({ page, step, expected }) => {
  const e = await ログイン(page, "035");
  let つぶやき = "";
  await 英語にする(e, step);
  await step(3, async () => {
    await e.ヘルプ(英名("035")).hover();
    await expect(e.ヘルプのつぶやき(英名("035")), "ヘルプアイコンのツールチップ").toBeVisible({ timeout: 10_000 }).catch(() => undefined);
    つぶやき = ((await e.ヘルプのつぶやき(英名("035")).innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
    note(`ツールチップ: 「${つぶやき}」`);
  });
  await expected(async () => {
    expect.soft(つぶやき, "ヘルプアイコンのツールチップ").toBe("Your payment procedure has been interrupted or suspended. Please try your registration 30 minutes after.");
  });
});
caseTest("IT-F06-14-036", async ({ page, step, expected }) => {
  const e = await ログイン(page, "036");
  let 状態 = "";
  await 英語にする(e, step);
  await step(3, async () => { 状態 = await e.処理状態(英名("036"), "Status"); note(`英語の処理状態: 「${状態}」（画面は ${e.path}）`); });
  await expected(async () => { expect.soft(状態, "英語表示の一覧の「English Finished Event-F0614-036」の処理状態").toBe("Event Finished"); });
});

// 037・038 表示されるイベント
caseTest("IT-F06-14-037", async ({ page, step, expected }) => {
  const e = await ログイン(page, "037");
  let 一覧: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); });
  await expected(async () => { expect.soft(一覧, "申込と試験会員のデッキ登録の両方がある「申込デッキ大会F0614-CB037」が一覧に表示される").toContain(名("037")); });
});
caseTest("IT-F06-14-038", async ({ page, step, expected }) => {
  const e = await ログイン(page, "038");
  let 一覧: string[] = [];
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 一覧 = await e.イベント名一覧(); });
  await expected(async () => { expect.soft(一覧, "申込があり試験会員のデッキ登録がない「申込のみ大会F0614-CB038」が一覧に表示される").toContain(名("038")); });
});

// 039 デッキのみ・前日
caseTest("IT-F06-14-039", async ({ page, step, expected }) => {
  const e = await ログイン(page, "039");
  let 状態 = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => { 状態 = await e.処理状態(名("039")); });
  await expected(async () => { expect.soft(状態, "「デッキのみ前日大会F0614-CB039」の処理状態").toBe("イベント終了"); });
});

// 041 デッキ項目の表示
caseTest("IT-F06-14-041", async ({ page, step, expected }) => {
  const e = await ログイン(page, "041");
  let 状況: string | null = null;
  let ボタン = "";
  await step(1, async () => { await e.開く(); });
  await step(2, async () => {
    状況 = await e.デッキ登録の状況(名("041"));
    ボタン = ((await e.デッキのボタン(名("041")).first().innerText().catch(() => "")) ?? "").trim();
    note(`見出し「デッキ登録」の値: 「${状況}」・ボタン: 「${ボタン}」`);
  });
  await expected(async () => {
    expect.soft(状況, "「デッキ項目表示大会F0614-CB041」のデッキ登録状況（見出し「デッキ登録」の値が「デッキ未登録」の意味の「未登録」）").toBe("未登録");
    expect.soft(ボタン, "デッキ登録/編集（ボタン）").toBe("デッキ登録");
  });
});

// 042 デッキ項目の非表示（終了）
caseTest("IT-F06-14-042", デッキの項目が出ない("042", "042", "デッキ項目非表示終了大会F0614-CB042", async (e) => {
  expect.soft(await e.処理状態(名("042")), "処理状態（イベント終了）").toBe("イベント終了");
}));
