/**
 * F09-02 デッキ検索結果（フロント）。正本: cases/F09-02_test_cases.tsv
 *
 * 実装したのは、検索条件がこのケースのフォーマット・アーキタイプ・デッキタグ・プレイヤー名だけに当たるケースと、
 * 期待結果がほかのデッキの有無に関わらないケース（表示件数の選択肢・HTTP ステータス）。シード表の「既存デッキの全件削除」は
 * 行わない（PM 方針）ので、判定は条件付き。条件を入れずに全件を見るケース・総件数やページ数を見るケースは書いていない。
 */
import { Page, Response, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { DeckSearchModal, DeckTopPage } from "../../pages/front/f09_01_deck_top";
import { DeckResultPage, 結果の応答 } from "../../pages/front/f09_02_deck_result";
import { expectSaved } from "../../pages/admin/common";
import { デッキの編集画面を開く, プレイヤー名で検索する } from "../../pages/admin/f09_02_setup";
import { デッキ編集画面 } from "../../pages/admin/m15_05_deck_edit";
import { F0902_ADMIN, N } from "../../seeds/f09-02";
import "../../seeds/f09-02";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 削除しない注記 = "シード表の既存デッキの全件削除は行っていない（PM 方針）。ほかのデッキが残る状態で、このケースの名前で絞った結果を見た（判定は条件付き）";
const クリアの注記 = "「クリア」と検索条件の入力欄は、画面上部の「詳細検索」で開くモーダル（デッキ詳細検索）の中にある。モーダルを開いてから押した";

/** 手順1・2: デッキ検索TOPを開き、詳細検索のモーダルを開いて「クリア」を押す */
async function 開いてクリアする(page: Page, step: (n: number, b: () => Promise<void>) => Promise<void>): Promise<DeckSearchModal> {
  const top = new DeckTopPage(page);
  const modal = new DeckSearchModal(page);
  await step(1, async () => { await top.開く(); });
  await step(2, async () => {
    await modal.開く();
    note(クリアの注記);
    await modal.クリアする();
    const s = await modal.入力欄の状態();
    expect(s.開催日開始, "「クリア」のあとの開催日時（開始）").toBe("");
  });
  return modal;
}

/** 「検索」を押し、デッキ検索結果の応答を待つ */
async function 検索する(page: Page, modal: DeckSearchModal): Promise<Response> {
  const res = 結果の応答(page);
  await modal.検索する();
  const r = await res;
  await new DeckResultPage(page).読み込みを待つ();
  return r;
}

/** 一覧に載るデッキのプレイヤー名（並べ替えて比べる） */
async function 載るデッキ(page: Page): Promise<string[]> { return [...(await new DeckResultPage(page).プレイヤー名())].sort(); }
const 名前 = (ケース: string, ps: string[]) => ps.map((p) => N(ケース, p)).sort();

// ---------------------------------------------------------------------------
// 検索条件
// ---------------------------------------------------------------------------

caseTest("IT-F09-02-005", async ({ page, step, expected }) => {
  note(削除しない注記);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.フォーマットを選ぶ(N("005", "FMT-A")); await modal.フォーマットを選ぶ(N("005", "FMT-B")); });
  await step(4, async () => { await 検索する(page, modal); });
  await expected(async () => {
    const 載る = await 載るデッキ(page);
    expect.soft(載る, "一覧に載るデッキのプレイヤー名（PA・PB だけ）").toEqual(名前("005", ["PA", "PB"]));
    for (const p of ["PC"]) expect.soft(載る, `一覧に F0902-005-${p} が載らない`).not.toContain(N("005", p));
  });
});

caseTest("IT-F09-02-006", async ({ page, step, expected }) => {
  note(削除しない注記);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => {
    await modal.選択画面を開く();
    let tab = await modal.候補を選ぶ(N("006", "ARC-A"), N("006", "FMT"));
    tab = (await modal.候補を選ぶ(N("006", "ARC-B"), N("006", "FMT"))) || tab;
    if (tab) note("アーキタイプの選択画面で、アーキタイプのフォーマットのタブを押してから選んだ");
    await modal.選択を押す();
  });
  await step(4, async () => { await 検索する(page, modal); });
  await expected(async () => {
    const 載る = await 載るデッキ(page);
    expect.soft(載る, "一覧に載るデッキのプレイヤー名（PA・PB だけ）").toEqual(名前("006", ["PA", "PB"]));
    for (const p of ["PC"]) expect.soft(載る, `一覧に F0902-006-${p} が載らない`).not.toContain(N("006", p));
  });
});

caseTest("IT-F09-02-009", async ({ page, step, expected }) => {
  note(削除しない注記);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.タグを選ぶ(N("009", "TAGX")); await modal.タグを選ぶ(N("009", "TAGY")); });
  await step(4, async () => { await 検索する(page, modal); });
  await expected(async () => {
    const 載る = await 載るデッキ(page);
    expect.soft(載る, "一覧に載るデッキのプレイヤー名（PA・PB だけ）").toEqual(名前("009", ["PA", "PB"]));
    for (const p of ["PC", "PD"]) expect.soft(載る, `一覧に F0902-009-${p} が載らない`).not.toContain(N("009", p));
  });
});

caseTest("IT-F09-02-010", async ({ page, step, expected }) => {
  note(削除しない注記);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.タグを選ぶ(N("010", "TAGX")); await modal.タグを選ぶ(N("010", "TAGY")); });
  await step(4, async () => { await 検索する(page, modal); });
  await expected(async () => {
    const r = new DeckResultPage(page);
    expect.soft(await r.総件数(), "総件数の表示").toBe("2");
    await expect.soft(r.一覧の項目, "一覧の行の数").toHaveCount(2);
  });
});

caseTest("IT-F09-02-021", async ({ page, step, expected }) => {
  note(削除しない注記);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.フォーマットを選ぶ(N("021", "FMT-A")); });
  await step(4, async () => { await modal.入れる("player", N("021", "山田")); });
  await step(5, async () => { await modal.入れる("capacityFrom", "8"); });
  await step(6, async () => { await 検索する(page, modal); });
  await expected(async () => {
    const 載る = await 載るデッキ(page);
    expect.soft(載る, "一覧に載るデッキのプレイヤー名（山田A だけ）").toEqual(名前("021", ["山田A"]));
    for (const p of ["山田B", "鈴木", "山田D"]) expect.soft(載る, `一覧に F0902-021-${p} が載らない`).not.toContain(N("021", p));
  });
});

// ---------------------------------------------------------------------------
// 表示件数
// ---------------------------------------------------------------------------

caseTest("IT-F09-02-030", async ({ page, step, expected }) => {
  note(削除しない注記.replace("このケースの名前で絞った結果を見た", "表示件数の選択肢を見た"));
  const r = new DeckResultPage(page);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await 検索する(page, modal); });
  await step(4, async () => {
    await r.表示件数の選択欄を開く();
    note("ブラウザの選択の一覧は画面の外に開くので、表示件数の選択欄に手を置いて、欄の選択肢を読んだ");
  });
  await expected(async () => {
    expect.soft((await r.表示件数の選択肢()).選択肢, "表示件数の選択肢").toEqual(["20件", "40件", "60件", "80件", "100件"]);
  });
});

caseTest("IT-F09-02-031", async ({ page, step, expected }) => {
  note(削除しない注記.replace("このケースの名前で絞った結果を見た", "表示件数の選択欄を見た"));
  const r = new DeckResultPage(page);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await 検索する(page, modal); });
  await expected(async () => {
    expect.soft((await r.表示件数の選択肢()).選択中, "表示件数の選択欄で選ばれている選択肢").toBe("20件");
  });
});

caseTest("IT-F09-02-033", async ({ page, step, expected }) => {
  note(削除しない注記);
  const r = new DeckResultPage(page);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.フォーマットを選ぶ(N("033", "FMT-A")); });
  await step(4, async () => { await modal.入れる("player", N("033", "山田")); });
  await step(5, async () => { await modal.入れる("eventName", N("033", "TA")); });
  await step(6, async () => { await modal.タグを選ぶ(N("033", "TAGX")); });
  await step(7, async () => { await 検索する(page, modal); });
  await step(8, async () => {
    await r.表示件数を選ぶ("40");
    note(`表示件数を変えたあとのアドレス: ${decodeURIComponent(page.url())}`);
  });
  await expected(async () => {
    const 載る = await 載るデッキ(page);
    expect.soft(載る, "一覧に載るデッキのプレイヤー名（山田A・山田B だけ）").toEqual(名前("033", ["山田A", "山田B"]));
    for (const p of ["山田C", "山田D", "山田E", "鈴木"]) expect.soft(載る, `一覧に F0902-033-${p} が載らない`).not.toContain(N("033", p));
  });
});

// ---------------------------------------------------------------------------
// 該当0件・HTTP ステータス
// ---------------------------------------------------------------------------

caseTest("IT-F09-02-035", async ({ page, step, expected }) => {
  note(削除しない注記);
  let status = 0;
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.入れる("player", N("035", "NONE")); });
  await step(4, async () => { status = (await 検索する(page, modal)).status(); });
  await step(5, async () => { note(`開発者ツールのネットワークの表示の代わりに、手順4の検索結果の画面の応答を控えた（HTTP ${status}）`); });
  await expected(async () => { expect.soft(status, "検索結果画面の応答の HTTP ステータス").toBe(404); });
});

caseTest("IT-F09-02-036", async ({ page, step, expected }) => {
  note(削除しない注記);
  const r = new DeckResultPage(page);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.入れる("player", N("036", "NONE")); });
  await step(4, async () => { await 検索する(page, modal); });
  await expected(async () => {
    await expect.soft(r.一覧の項目, "一覧の領域に並ぶデッキの行の数").toHaveCount(0);
    await expect.soft(r.該当なしの案内, "一覧の領域の該当なしの案内").toHaveCount(1);
    await expect.soft(r.該当なしの案内, "該当なしの案内の文").toHaveText(/^\s*ご指定の条件に一致するデッキが見つかりませんでした。\s*$/);
  });
});

caseTest("IT-F09-02-037", async ({ page, step, expected }) => {
  note(削除しない注記);
  const r = new DeckResultPage(page);
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.入れる("player", N("037", "NONE")); });
  await step(4, async () => { await 検索する(page, modal); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "表示された画面のアドレス（デッキ検索結果）").toBe("/ja/deck/result/");
    await expect.soft(r.見出し, "画面上部の見出し").toHaveText(/^\s*デッキ検索結果\s*$/);
    // 検索条件の入力欄は、結果の画面にも同じモーダルの形で載る
    await expect.soft(modal.欄("player"), "検索条件の入力欄（プレイヤー名）").toHaveCount(1);
    await expect.soft(modal.欄("player"), "検索条件の入力欄（プレイヤー名）に入れた値が載る").toHaveValue(N("037", "NONE"));
    await expect.soft(modal.検索ボタン, "検索条件の「検索」ボタン").toHaveCount(1);
  });
});

caseTest("IT-F09-02-038", async ({ page, step, expected }) => {
  note(削除しない注記.replace("このケースの名前で絞った結果を見た", "応答の HTTP ステータスを見た"));
  let status = 0;
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { status = (await 検索する(page, modal)).status(); });
  await step(4, async () => { note(`開発者ツールのネットワークの表示の代わりに、手順3の検索結果の画面の応答を控えた（HTTP ${status}）`); });
  await expected(async () => { expect.soft(status, "検索結果画面の応答の HTTP ステータス").toBe(200); });
});

// ---------------------------------------------------------------------------
// 管理画面での更新のあとの検索
// ---------------------------------------------------------------------------

caseTest("IT-F09-02-047", async ({ page, step, expected }) => {
  note(削除しない注記);
  const r = new DeckResultPage(page);
  const 自分の行 = async () => (await r.行()).filter((x) => x.プレイヤー === N("047", "P"));
  const top = new DeckTopPage(page);
  const modal = new DeckSearchModal(page);
  await step(1, async () => { await top.開く(); });
  await step(2, async () => { await modal.開く(); note(クリアの注記); await modal.クリアする(); });
  await step(3, async () => { await modal.入れる("player", N("047", "P")); });
  await step(4, async () => { await 検索する(page, modal); });
  await step(5, async () => {
    const rows = await 自分の行();
    expect(rows.length, "一覧の F0902-047-P のデッキの行の数").toBe(1);
    expect(rows[0].成績, "一覧の行の成績の表示（更新前）").toBe("F0902-047-OLD");
  });
  await step(6, async () => {
    await loginAdmin(page, F0902_ADMIN);
    const ids = await プレイヤー名で検索する(page, N("047", "P"));
    expect(ids.length, "管理画面のデッキ一覧で、プレイヤー名 F0902-047-P のデッキの数").toBe(1);
    const e = await デッキの編集画面を開く(page, ids[0]);
    await expect(e.成績, "開いた編集画面のデッキの成績").toHaveValue("F0902-047-OLD");
    note("デッキ一覧は成績で絞れないので、プレイヤー名で検索した1件の編集画面を開き、成績が F0902-047-OLD であることを確かめた");
  });
  await step(7, async () => {
    const e = new デッキ編集画面(page);
    await e.成績.fill("F0902-047-NEW");
    await e.送信する(e.更新ボタン);
    for (const w of await expectSaved(page, "デッキの成績の更新")) note(`更新の警告: ${w}`);
  });
  await step(8, async () => { await top.開く(); });
  await step(9, async () => { await modal.開く(); note(クリアの注記); await modal.クリアする(); });
  await step(10, async () => { await modal.入れる("player", N("047", "P")); });
  await step(11, async () => { await 検索する(page, modal); });
  await expected(async () => {
    const rows = await 自分の行();
    expect.soft(rows.length, "一覧の F0902-047-P のデッキの行の数").toBe(1);
    expect.soft(rows[0]?.成績, "一覧の行の成績の表示").toBe("F0902-047-NEW");
  });
});

// ---------------------------------------------------------------------------
// 画面の題名
// ---------------------------------------------------------------------------

caseTest("IT-F09-02-049", async ({ page, step, expected }) => {
  note(削除しない注記);
  const r = new DeckResultPage(page);
  let 題名 = "";
  const modal = await 開いてクリアする(page, step);
  await step(3, async () => { await modal.フォーマットを選ぶ(N("049", "FMT")); });
  await step(4, async () => {
    await modal.選択画面を開く();
    if (await modal.候補を選ぶ(N("049", "ARC"), N("049", "FMT"))) note("アーキタイプの選択画面で、アーキタイプのフォーマットのタブを押してから選んだ");
    await modal.選択を押す();
  });
  await step(5, async () => { await modal.入れる("card", N("049", "カードX")); });
  await step(6, async () => { await modal.入れる("player", N("049", "P")); });
  await step(7, async () => { await modal.入れる("eventName", N("049", "T")); });
  await step(8, async () => { await modal.タグを選ぶ(N("049", "TAG")); });
  await step(9, async () => {
    await 検索する(page, modal);
    題名 = await r.題名();
    note(`画面の題名は、ブラウザのタブに出る題名（文書の題名）を読んだ: 「${題名}」`);
  });
  await expected(async () => {
    // 大会名「…-T」はタグ名「…-TAG」の前半と同じ文字なので、文字の有無ではなく、題名の「/」で区切った語として確かめる
    const 語の並び = 題名.split("のデッキ検索一覧")[0].split("/").map((x) => x.trim());
    for (const [語, 名] of [["フォーマット名", "FMT"], ["アーキタイプ名", "ARC"], ["カード名", "カードX"], ["プレイヤー名", "P"], ["大会名", "T"], ["タグ名", "TAG"]] as const) {
      expect.soft(語の並び, `画面の題名に${語} F0902-049-${名} が語として含まれる`).toContain(N("049", 名));
    }
    expect.soft(題名.endsWith("のデッキ検索一覧"), `画面の題名が「のデッキ検索一覧」で終わる（題名: ${題名}）`).toBe(true);
  });
});
