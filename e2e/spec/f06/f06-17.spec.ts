/**
 * F06-17 大会デッキ登録確認～完了（フロント・マイページ）。正本: cases/F06-17_test_cases.tsv
 * 振り分けと解釈は review/F06-17_progress_2026-11-10.md。
 *
 * - 大会名は、シードが実行の印を付けて作る（seeds/f06-17.ts の 大会名()）。手順・期待結果の大会名は印つきの名前として確かめる。
 *   フォーマット・カード・店舗は名前の決まった共有のマスタ（シード表の名前のまま）。
 * - 実装しないケース: DCIナンバーをDBで設定するもの（002・020）、試験メールの受信箱を使うもの（004）、
 *   DBで選手情報を消す・イベントのフォーマットを0件にする・デッキ登録なしの日程の登録期限を設定するもの（010・011・013・025）。
 */
import { test, Page } from "@playwright/test";
import { CaseCtx, caseTest, expect } from "../../lib/case";
import { 大会デッキ一覧, デッキのカード一覧 } from "../../db/f06_16";
import { 日程のデッキ件数 } from "../../db/f06_17";
import { loginAdmin } from "../../lib/session";
import { デッキ表示を開く, デッキ表示を読む, デッキ表示 } from "../../pages/admin/f06_17_decklist";
import { EntryListPage } from "../../pages/admin/m13_06_entry_list";
import { デッキ一覧 } from "../../pages/admin/m15_deck";
import { デッキ編集画面, 日時の表記 } from "../../pages/admin/m15_05_deck_edit";
import { DeckEntryCheckPage, 送信先のイベント詳細IDを書き換える, 選択フォーマットを設定する, トークンの入力要素を削除する } from "../../pages/front/f06_17_deck_check";
import { DeckEntryEditPage } from "../../pages/front/f06_16_deck_entry";
import { FrontRecommend } from "../../pages/front/f03_05_recommend";
import { rc } from "../../lib/run_marker";
import { PE管理者, カード, 会員, 大会名, 店名, 形式, 画像なしカード, 連携店名, 連携形式 } from "../../seeds/f06-17";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 名日 = { A: カード.通常A.名日, B: カード.通常B.名日 };

/** 事前準備の「〜の会員でログインし」: ケースの会員でフロントにログインする */
async function ログイン(page: Page, key: string): Promise<DeckEntryEditPage> {
  const d = new DeckEntryEditPage(page);
  const m = 会員(key);
  await d.ログインする(m.メール, m.パスワード);
  return d;
}

/** 手順「〜の大会デッキ登録編集画面を開く」 */
async function 編集画面を開く(d: DeckEntryEditPage, イベント詳細ID: string): Promise<void> {
  const status = await d.開く(イベント詳細ID);
  expect(status, "大会デッキ登録編集画面の応答").toBe(200);
  expect(await d.編集画面である(), "大会デッキ登録編集画面が表示される").toBe(true);
}

/** 手順「フォーマットに『…』」。選択エリアが無い（選べるフォーマットが1つ）ときは選べないので注記に残す（フォームは隠し項目でそのフォーマットを送る） */
async function フォーマットを選ぶ(d: DeckEntryEditPage, 名: string): Promise<void> {
  if (await d.フォーマット選択エリア.isVisible()) { await d.フォーマットを選ぶ(名); return; }
  const v = await d.選択フォーマットの送信項目.evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value));
  note(`フォーマット選択エリアは表示されない（大会のフォーマットが「${名}」の1つだけ）。「${名}」を選ぶ操作はできず、フォームは隠し項目でフォーマット（ID ${v.join("、")}）を送る`);
}

/** 手順「メインボードに…、サイドボードに…を入力する」 */
async function 入力する(d: DeckEntryEditPage, メイン: string, サイド: string): Promise<void> {
  await d.メインボード.fill(メイン);
  await d.サイドボード.fill(サイド);
  expect(await d.値(d.メインボード), "メインボードに入れた内容").toBe(メイン);
  expect(await d.値(d.サイドボード), "サイドボードに入れた内容").toBe(サイド);
}

/** 手順「『デッキリストを提出する』を押す」。送信されなかったときは注記に残す */
async function 提出する(d: DeckEntryEditPage): Promise<void> {
  const r = await d.提出する();
  if (!r.sent) note("「デッキリストを提出する」を押しても画面が移らなかった（送信されていない）");
}

const 名英 = (日: string): string => Object.values(カード).find((c) => c.名日 === 日)?.名英 ?? (日 === 画像なしカード.名日 ? 画像なしカード.名英 : 日);

// ---------------------------------------------------------------------------
// 登録・保存（DB確認）
// ---------------------------------------------------------------------------

caseTest("IT-F06-17-001", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "001");
  const ed = notes.get("〔イベント詳細ID-F0617-001〕"), pl = notes.get("〔選手ID-F0617-001〕"), fm = notes.get("〔フォーマットID-F0617-共有A〕");
  let rows: ReturnType<typeof 大会デッキ一覧> = [];
  await step(1, async () => { await 編集画面を開く(d, ed); });
  await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); });
  await step(3, async () => { await 提出する(d); });
  await step(4, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
  await expected(async () => {
    note("シード表の DCIナンバー（DBでの設定）は行っていない。この期待結果は DCIナンバーを確かめない");
    note("デッキ種別「大会」は、デッキ種別の名称「event」（大会のデッキ種別）として確かめた");
    expect(rows.length, "イベント詳細・選手・フォーマットのデッキの件数（シードで0件を確かめた日程）").toBe(1);
    const r = rows[0];
    if (!r) return;
    expect.soft(r.プレイヤー名, "保存されたプレイヤー名（選手の英字姓名）").toBe("TEST TARO");
    expect.soft(r.イベント名日, "保存された大会名").toBe(大会名("F06-17単一形式大会-001"));
    expect.soft(r.開催日時, "保存された大会日").toBe("2099-12-20 10:00");
    expect.soft(r.公開設定, "保存された公開区分").toBe("非公開");
    expect.soft(r.デッキタイプ, "保存されたデッキ種別").toBe("event");
    expect.soft(r.内容メイン.trim(), "保存されたメインボード").toBe(`1 ${名日.A}`);
    expect.soft(r.内容サイド.trim(), "保存されたサイドボード").toBe(`1 ${名日.B}`);
    const cards = デッキのカード一覧(r.デッキID).map((c) => `${c.ボード}:${c.カード名英}×${c.枚数}`).sort();
    expect.soft(cards, "保存されたカード（ボード:カード名(英)×枚数）").toEqual([`サイドボード:${名英(名日.B)}×1`, `メインボード:${名英(名日.A)}×1`].sort());
  });
});

caseTest("IT-F06-17-003", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "003");
  await step(1, async () => { await 編集画面を開く(d, notes.get("〔イベント詳細ID-F0617-003〕")); });
  await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); });
  await step(3, async () => { await 提出する(d); });
  await expected(async () => {
    expect.soft(d.path, "遷移した画面のアドレス（デッキ登録完了画面）").toMatch(/^\/ja\/deckentry\/\d+\/check$/);
    expect.soft(await new DeckEntryCheckPage(page).完了画面である(), "デッキ登録完了画面が表示される").toBe(true);
  });
});

/** 上書き（005・CB045〜048）の確かめ: 控えたデッキが1件のまま、カードが通常カードA×2・通常カードB×1だけ */
function 上書きを確かめる(rows: ReturnType<typeof 大会デッキ一覧>, デッキID: string): ReturnType<typeof 大会デッキ一覧>[number] | undefined {
  expect.soft(rows.map((r) => r.デッキID), "イベント詳細・選手・フォーマットのデッキ（追加されず、控えたデッキの1件だけ）").toEqual([デッキID]);
  const r = rows.find((x) => x.デッキID === デッキID);
  const cards = デッキのカード一覧(デッキID).map((c) => `${c.ボード}:${c.カード名英}×${c.枚数}`).sort();
  expect.soft(cards, "デッキのカード（旧カードの行が無く、通常カードA・2枚と通常カードB・1枚だけ）").toEqual([`サイドボード:${名英(名日.B)}×1`, `メインボード:${名英(名日.A)}×2`].sort());
  expect.soft(r?.内容メイン.trim(), "上書きされたメインボード").toBe(`2 ${名日.A}`);
  expect.soft(r?.内容サイド.trim(), "上書きされたサイドボード").toBe(`1 ${名日.B}`);
  return r;
}

caseTest("IT-F06-17-005", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "005");
  const ed = notes.get("〔イベント詳細ID-F0617-005〕"), pl = notes.get("〔選手ID-F0617-005〕"), fm = notes.get("〔フォーマットID-F0617-共有A〕");
  const id = notes.get("〔デッキID-F0617-005〕");
  let rows: ReturnType<typeof 大会デッキ一覧> = [];
  await step(1, async () => { await 編集画面を開く(d, ed); });
  await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, `2 ${名日.A}`, `1 ${名日.B}`); });
  await step(3, async () => { await 提出する(d); });
  await step(4, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
  await expected(async () => {
    const r = 上書きを確かめる(rows, id);
    expect.soft(r?.デッキ編集者 ?? null, `編集者情報（シードで編集者ID ${notes.get("〔編集者ID-F0617-005〕")} を設定した）`).toBeNull();
  });
});

function プレイヤー名のケース(n: "006" | "007", 期待: string) {
  return async ({ page, notes, step, expected }: CaseCtx) => {
    const d = await ログイン(page, n);
    const ed = notes.get(`〔イベント詳細ID-F0617-${n}〕`), pl = notes.get(`〔選手ID-F0617-${n}〕`), fm = notes.get("〔フォーマットID-F0617-共有A〕");
    let rows: ReturnType<typeof 大会デッキ一覧> = [];
    await step(1, async () => { await 編集画面を開く(d, ed); });
    await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); });
    await step(3, async () => { await 提出する(d); });
    await step(4, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
    await expected(async () => {
      expect(rows.length, "登録されたデッキの件数").toBe(1);
      expect.soft(rows[0]?.プレイヤー名 ?? null, "保存されたプレイヤー名").toBe(期待);
    });
  };
}
caseTest("IT-F06-17-006", プレイヤー名のケース("006", "Alex Smith"));
caseTest("IT-F06-17-007", プレイヤー名のケース("007", "ヤマダ ハナコ"));

function トークンのケース(n: "008" | "009") {
  return async ({ page, notes, step, expected }: CaseCtx) => {
    const d = await ログイン(page, n);
    const ed = notes.get(`〔イベント詳細ID-F0617-${n}〕`), pl = notes.get(`〔選手ID-F0617-${n}〕`), fm = notes.get("〔フォーマットID-F0617-共有A〕");
    let rows: ReturnType<typeof 大会デッキ一覧> = [];
    await step(1, async () => { await 編集画面を開く(d, ed); });
    await step(2, async () => { await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); });
    await step(3, async () => {
      if (n === "008") expect(await トークンの入力要素を削除する(d), "取り除いたなりすまし対策トークンの入力要素の数").toBeGreaterThan(0);
      else {
        await d.トークンを書き換える("invalid-token");
        expect(await d.入力フォーム.locator('input[name="_token"]').inputValue(), "書き換えたなりすまし対策トークン").toBe("invalid-token");
      }
    });
    await step(4, async () => { await 提出する(d); note(`提出後の画面のアドレス: ${d.path}`); });
    await step(5, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
    await expected(async () => {
      expect.soft(rows.length, "イベント詳細・選手・フォーマットのデッキの件数").toBe(0);
    });
  };
}
caseTest("IT-F06-17-008", トークンのケース("008"));
caseTest("IT-F06-17-009", トークンのケース("009"));

caseTest("IT-F06-17-012", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "012");
  let n = -1;
  await step(1, async () => { await 編集画面を開く(d, notes.get("〔イベント詳細ID-F0617-012〕")); });
  await step(2, async () => {
    expect(await 送信先のイベント詳細IDを書き換える(d, "61749012"), "書き換えたフォームの送信先").toBe("/ja/deckentry/61749012/update");
  });
  await step(3, async () => { await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); await 提出する(d); note(`送信後の画面のアドレス: ${d.path}`); });
  await step(4, async () => { n = 日程のデッキ件数("61749012"); });
  await expected(async () => { expect.soft(n, "イベント詳細ID 61749012 のデッキの件数").toBe(0); });
});

caseTest("IT-F06-17-014", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "014");
  const b = notes.get("〔イベント詳細ID-F0617-014B〕"), fD = notes.get("〔フォーマットID-F0617-共有D〕");
  let n = -1;
  await step(1, async () => { await 編集画面を開く(d, notes.get("〔イベント詳細ID-F0617-014A〕")); });
  await step(2, async () => {
    expect(await 送信先のイベント詳細IDを書き換える(d, b), "書き換えたフォームの送信先").toBe(`/ja/deckentry/${b}/update`);
    expect(await 選択フォーマットを設定する(d, fD), "フォームが送る選択フォーマット").toEqual([fD]);
  });
  await step(3, async () => { await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); await 提出する(d); note(`送信後の画面のアドレス: ${d.path}`); });
  await step(4, async () => { n = 日程のデッキ件数(b); });
  await expected(async () => { expect.soft(n, "判定対象のイベント詳細のデッキの件数").toBe(0); });
});

// ---------------------------------------------------------------------------
// 内容エラー（015・016）
// ---------------------------------------------------------------------------

const エラーのメイン = ["1 不明カードX", `1 ${カード.禁止B.名日}`, `2 ${カード.制限R.名日}`, `5 ${名日.A}`].join("\n");
const エラーのサイド = `3 ${カード.範囲外O.名日}`;

caseTest("IT-F06-17-015", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "015");
  const ed = notes.get("〔イベント詳細ID-F0617-015〕"), pl = notes.get("〔選手ID-F0617-015〕"), fm = notes.get("〔フォーマットID-F0617-共有F〕");
  let rows: ReturnType<typeof 大会デッキ一覧> = [];
  await step(1, async () => { await 編集画面を開く(d, ed); });
  await step(2, async () => { await d.メインボード.fill(エラーのメイン); expect(await d.値(d.メインボード), "メインボードに入れた内容").toBe(エラーのメイン); });
  await step(3, async () => { await d.サイドボード.fill(エラーのサイド); expect(await d.値(d.サイドボード), "サイドボードに入れた内容").toBe(エラーのサイド); });
  await step(4, async () => { await 提出する(d); });
  await step(5, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
  await expected(async () => {
    expect(rows.length, "保存されたデッキの件数").toBe(1);
    expect.soft(rows[0]?.内容メイン.trim().split("\n").map((l) => l.trim()), "保存されたメインボード（入力内容のまま）").toEqual(エラーのメイン.split("\n"));
    expect.soft(rows[0]?.内容サイド.trim(), "保存されたサイドボード（入力内容のまま）").toBe(エラーのサイド);
  });
});

caseTest("IT-F06-17-016", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "016");
  const c = new DeckEntryCheckPage(page);
  await step(1, async () => { await 編集画面を開く(d, notes.get("〔イベント詳細ID-F0617-016〕")); });
  await step(2, async () => { await d.メインボード.fill(エラーのメイン); expect(await d.値(d.メインボード), "メインボードに入れた内容").toBe(エラーのメイン); });
  await step(3, async () => { await d.サイドボード.fill(エラーのサイド); expect(await d.値(d.サイドボード), "サイドボードに入れた内容").toBe(エラーのサイド); });
  await step(4, async () => { await 提出する(d); });
  await expected(async () => {
    note("「デッキ登録完了画面に留まり」は、提出後にデッキ登録完了画面が表示され、その画面にボードごとのエラーが出ることとして確かめた。エラーの文は画面の文言（「N 行目の カード名 は…」「ボード内のカード枚数が N 枚を上回っています」）で照らした");
    expect(await c.完了画面である(), "デッキ登録完了画面が表示されている").toBe(true);
    const main = (await c.エラー("メインボード")).join(" / "), side = (await c.エラー("サイドボード")).join(" / ");
    expect.soft(main, "メインボードの最大枚数のエラー（上限3枚）").toMatch(/ボード内のカード枚数が\s*3\s*枚を上回っています/);
    expect.soft(main, "メインボードの不明カードのエラー（1行目・不明カードX）").toMatch(/1\s*行目の\s*不明カードX\s*は存在しません/);
    expect.soft(main, "メインボードの禁止カードのエラー（2行目・禁止カードB）").toMatch(new RegExp(`2\\s*行目の\\s*${カード.禁止B.名日}\\s*は禁止カードです`));
    expect.soft(main, "メインボードの制限カードのエラー（3行目・制限カードR）").toMatch(new RegExp(`3\\s*行目の\\s*${カード.制限R.名日}\\s*は制限カードです`));
    expect.soft(main, "メインボードの投入枚数超過のエラー（4行目・通常カードA）").toMatch(new RegExp(`4\\s*行目の\\s*${名日.A}\\s*が\\s*\\d+\\s*枚以上登録されています`));
    expect.soft(side, "サイドボードの最大枚数のエラー（上限2枚）").toMatch(/ボード内のカード枚数が\s*2\s*枚を上回っています/);
    expect.soft(side, "サイドボードのフォーマット範囲外のエラー（1行目・範囲外カードO）").toMatch(new RegExp(`1\\s*行目の\\s*${カード.範囲外O.名日}\\s*はフォーマットの範囲から外れています`));
  });
});

// ---------------------------------------------------------------------------
// デッキ登録完了画面
// ---------------------------------------------------------------------------

/** 手順「デッキID 〔…〕の大会デッキ登録完了画面を開く」 */
async function 完了画面を開く(c: DeckEntryCheckPage, デッキID: string): Promise<void> {
  const status = await c.開く(デッキID);
  expect(status, "デッキ登録完了画面の応答").toBe(200);
  expect(await c.完了画面である(), "デッキ登録完了画面が表示される").toBe(true);
}

caseTest("IT-F06-17-017", async ({ page, notes, step, expected }) => {
  await ログイン(page, "017");
  const c = new DeckEntryCheckPage(page);
  let 名 = "", 情報: Record<string, string> = {};
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-017〕")); });
  await step(2, async () => { 名 = ((await c.大会名.innerText()) ?? "").trim(); 情報 = await c.大会情報(); });
  await expected(async () => {
    note("括弧は全角・半角のどちらでも合格とした。プレイヤー情報（選手の英字姓名）は「お名前」の欄で確かめた");
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect.soft(名, "大会名（大会の全フォーマットが括弧付きで添えられる）").toMatch(new RegExp(`^${esc(大会名("F06-17単一形式大会-017"))}\\s*[（(]\\s*${形式.A.名日}\\s*[）)]$`));
    expect.soft(情報["開催店舗"] ?? "", "開催店舗").toBe(店名);
    expect.soft(情報["お名前"] ?? "", "選手の英字姓名").toBe("TEST TARO");
    expect.soft(await c.登録内容("メインボード"), "メインボードの登録内容").toEqual([`1 ${名日.A}`]);
    expect.soft(await c.登録内容("サイドボード"), "サイドボードの登録内容").toEqual([`1 ${名日.B}`]);
    expect.soft(await c.合計枚数("メインボード"), "メインボードの合計枚数").toBe("1");
    expect.soft(await c.合計枚数("サイドボード"), "サイドボードの合計枚数").toBe("1");
    const main = await c.画像のカード("メインボード"), side = await c.画像のカード("サイドボード");
    await c.画像の欄("メインボード").scrollIntoViewIfNeeded().catch(() => {});
    expect.soft(main.map((x) => `${x.名前}×${x.枚数}:${x.読み込めた ? "画像あり" : "画像なし"}`), "メインボードのカード画像とカード枚数").toEqual([`${名日.A}×1:画像あり`]);
    expect.soft(side.map((x) => `${x.名前}×${x.枚数}:${x.読み込めた ? "画像あり" : "画像なし"}`), "サイドボードのカード画像とカード枚数").toEqual([`${名日.B}×1:画像あり`]);
    expect.soft(await c.フォーマット項目.count(), "フォーマットの単独項目の数").toBe(0);
  });
});

caseTest("IT-F06-17-018", async ({ page, notes, step, expected }) => {
  await ログイン(page, "018");
  const c = new DeckEntryCheckPage(page);
  let 名 = "";
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-018〕")); });
  await step(2, async () => { 名 = ((await c.大会名.innerText()) ?? "").trim(); });
  await expected(async () => {
    note("「全フォーマットが括弧付きで添えられ」は、大会名の後ろが括弧で始まり括弧で終わり、その中に「スタンダード試験」と「モダン試験」の両方があることとして確かめた（並び・区切りは問わない）");
    const 大 = 大会名("F06-17複数形式大会-018");
    expect.soft(名.startsWith(大), "大会名の先頭が大会名").toBe(true);
    const 後 = 名.slice(大.length).trim();
    expect.soft(後, "大会名の後ろ（括弧付きのフォーマット）").toMatch(/^[（(].*[）)]$/);
    expect.soft(後.includes(形式.A.名日), "大会名の後ろに「スタンダード試験」がある").toBe(true);
    expect.soft(後.includes(形式.B.名日), "大会名の後ろに「モダン試験」がある").toBe(true);
    await expect.soft(c.フォーマット項目の値, "フォーマットの単独項目").toHaveText(形式.B.名日);
  });
});

caseTest("IT-F06-17-019", async ({ page, notes, step, expected }) => {
  await ログイン(page, "019");
  const c = new DeckEntryCheckPage(page);
  let main: Awaited<ReturnType<DeckEntryCheckPage["画像のカード"]>> = [];
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-019〕")); });
  await step(2, async () => { main = await c.画像のカード("メインボード"); await c.画像の欄("メインボード").scrollIntoViewIfNeeded().catch(() => {}); });
  await expected(async () => {
    note("「代替画像」は、画像を持たないカードに画面が出す画像なしの既定の画像が読み込まれて表示されることとして確かめた");
    const x = main.find((m) => m.名前 === 画像なしカード.名日);
    expect(x, "メインボードのカード画像に「画像なしカード」がある").toBeTruthy();
    expect.soft(x?.画像 ?? "", "画像なしカードの画像の参照先（代替画像）").toMatch(/noimg/);
    expect.soft(x?.読み込めた ?? false, "代替画像が読み込まれて表示される").toBe(true);
    expect.soft(x?.枚数 ?? "", "登録枚数").toBe("1");
  });
});

caseTest("IT-F06-17-021", async ({ page, notes, step, expected }) => {
  await ログイン(page, "021");
  const c = new DeckEntryCheckPage(page);
  let 前 = "", 移った = true, リンク = true;
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-021〕")); 前 = c.path; });
  await step(2, async () => {
    await expect(c.パンくず現在地, "パンくずリストの現在表示中ページ").toBeVisible();
    リンク = await c.パンくず現在地.evaluate((e) => !!e.closest("a") || !!e.querySelector("a"));
    移った = await c.押す_移るかもしれない(c.パンくず現在地);
  });
  await expected(async () => {
    expect.soft(リンク, "現在表示中ページがリンクになっているか").toBe(false);
    expect.soft(移った, "押したあと別の画面へ移ったか").toBe(false);
    expect.soft(c.path, "表示中の画面のアドレス").toBe(前);
  });
});

caseTest("IT-F06-17-022", async ({ page, notes, step, expected }) => {
  await ログイン(page, "022");
  const c = new DeckEntryCheckPage(page);
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-022〕")); });
  await step(2, async () => { await c.押して遷移する(c.パンくずホーム); });
  await expected(async () => { expect.soft(c.path, "遷移した画面（本店ECTOP）").toMatch(/^\/(ja\/?)?$/); });
});

caseTest("IT-F06-17-023", async ({ page, notes, step, expected }) => {
  await ログイン(page, "023");
  const c = new DeckEntryCheckPage(page);
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-023〕")); });
  await step(2, async () => { await c.押して遷移する(c.大会一覧に戻る); });
  await expected(async () => { expect.soft(c.path, "遷移した画面（イベント・大会のトップページ）").toMatch(/^\/ja\/events\/?$/); });
});

caseTest("IT-F06-17-024", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "024");
  const c = new DeckEntryCheckPage(page);
  const ed = notes.get("〔イベント詳細ID-F0617-024〕"), fm = notes.get("〔フォーマットID-F0617-共有A〕");
  await step(1, async () => { await 完了画面を開く(c, notes.get("〔デッキID-F0617-024〕")); });
  await step(2, async () => { await c.押して遷移する(c.デッキ編集に戻る); });
  await expected(async () => {
    expect.soft(c.path, "遷移した画面のアドレス（イベント詳細のデッキ編集画面）").toBe(`/ja/deckentry/${ed}/edit`);
    expect.soft(await d.編集画面である(), "大会デッキ登録編集画面が表示される").toBe(true);
    const v = await d.選択フォーマットの送信項目.evaluateAll((es) => es.filter((e) => (e as HTMLInputElement).type !== "radio" || (e as HTMLInputElement).checked).map((e) => (e as HTMLInputElement).value));
    expect.soft(v, "編集画面のフォーマット（スタンダード試験）").toEqual([fm]);
  });
});


caseTest("IT-F06-17-026", async ({ page, step, expected }) => {
  await ログイン(page, "026");
  const c = new DeckEntryCheckPage(page);
  let status = 0;
  await step(1, async () => { status = await c.開く("61759026"); });
  await expected(async () => {
    note(`開いたときの応答は ${status}`);
    expect.soft(await c.完了画面である(), "デッキ登録完了画面が表示されているか").toBe(false);
    expect.soft(await c.見出し.count(), "デッキ登録完了画面の見出しの数").toBe(0);
  });
});

caseTest("IT-F06-17-027", async ({ page, notes, step, expected }) => {
  await ログイン(page, "027A");
  const c = new DeckEntryCheckPage(page);
  let status = 0;
  await step(1, async () => { status = await c.開く(notes.get("〔デッキID-F0617-027〕")); });
  await expected(async () => {
    note(`開いたときの応答は ${status}`);
    expect.soft(await c.完了画面である(), "デッキ登録完了画面が表示されているか").toBe(false);
    expect.soft(await c.見出し.count(), "デッキ登録完了画面の見出しの数").toBe(0);
  });
});

caseTest("IT-F06-17-028", async ({ page, notes, step, expected }) => {
  await ログイン(page, "028");
  const c = new DeckEntryCheckPage(page);
  let status = 0;
  await step(1, async () => { status = await c.開く(notes.get("〔デッキID-F0617-028〕")); });
  await expected(async () => {
    note(`開いたときの応答は ${status}`);
    expect.soft(await c.完了画面である(), "デッキ登録完了画面が表示されているか").toBe(false);
    expect.soft(await c.見出し.count(), "デッキ登録完了画面の見出しの数").toBe(0);
  });
});

caseTest("IT-F06-17-029", async ({ page, notes, step, expected }) => {
  await ログイン(page, "029");
  const c = new DeckEntryCheckPage(page);
  const r = new FrontRecommend(page);
  const id = notes.get("〔デッキID-F0617-029〕");
  await step(1, async () => { await 完了画面を開く(c, id); expect(await r.表示言語(), "日本語表示").toMatch(/^ja/); });
  await step(2, async () => { await r.言語を切り替える(); });
  await expected(async () => {
    expect.soft(c.path, "遷移した画面のアドレス（英語表示のデッキ登録完了画面）").toBe(`/en/deckentry/${id}/check`);
    expect.soft(await r.表示言語(), "表示言語").toMatch(/^en/);
    expect.soft(await c.本体.count(), "デッキ登録完了画面の本体").toBeGreaterThan(0);
  });
});

caseTest("IT-F06-17-030", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "030");
  const メイン = `1 ${名日.A}\n${名日.B}`, サイド = `1 ${名日.B}`;
  await step(1, async () => { await 編集画面を開く(d, notes.get("〔イベント詳細ID-F0617-030〕")); });
  await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, メイン, サイド); });
  await step(3, async () => { await 提出する(d); });
  await expected(async () => {
    note(`提出後の画面のアドレスは ${d.path}（編集画面の送信先のまま、編集画面の内容を返す）。入力形式の誤りの表示: ${(await d.入力形式の誤りの表示()).join(" / ") || "なし"}`);
    await expect.soft(d.入力フォーム, "デッキ編集画面（入力フォーム）").toBeVisible();
    await expect.soft(d.提出ボタン, "デッキ編集画面（「デッキリストを提出する」）").toBeVisible();
    expect.soft(await d.値(d.メインボード), "メインボードに保持された内容").toBe(メイン);
    expect.soft(await d.値(d.サイドボード), "サイドボードに保持された内容").toBe(サイド);
  });
});

// ---------------------------------------------------------------------------
// 連携（PE）
// ---------------------------------------------------------------------------

const 連携のメイン = "4 連携稲妻\n20 連携島", 連携のサイド = "3 連携否認";
const PE大会名 = (番号: string, M15 = false) => 大会名(M15 ? `連携デッキ大会M15-F0617-PE${番号}` : `連携デッキ大会-F0617-PE${番号}`);

/** 手順1〜4（フロントでログインし、デッキを提出して、デッキ登録完了画面が表示されることを確かめる） */
async function PEの提出(page: Page, step: (n: number, f: () => Promise<void>) => Promise<void>, ed: string, key: string): Promise<DeckEntryEditPage> {
  const d = new DeckEntryEditPage(page);
  await step(1, async () => { const m = 会員(key); await d.ログインする(m.メール, m.パスワード); });
  await step(2, async () => { await 編集画面を開く(d, ed); });
  await step(3, async () => { await フォーマットを選ぶ(d, 連携形式.名日); await 入力する(d, 連携のメイン, 連携のサイド); await 提出する(d); });
  await step(4, async () => {
    expect(d.完了画面のデッキID(), "デッキ登録完了画面のアドレス").not.toBeNull();
    expect(await new DeckEntryCheckPage(page).完了画面である(), "デッキ登録完了画面が表示される").toBe(true);
  });
  return d;
}

/** 手順5・6（イベント申込一覧でデッキ登録を検索） */
async function 申込一覧で検索する(page: Page, step: (n: number, f: () => Promise<void>) => Promise<void>, 大会名: string): Promise<EntryListPage> {
  const l = new EntryListPage(page);
  await step(5, async () => { await loginAdmin(page, PE管理者); await l.開く(); });
  await step(6, async () => {
    await l.検索種別("デッキ登録を検索").check();
    await l.イベント名.fill(大会名);
    await l.開始時間を空にする();
    note(`店舗は既定表示のまま（${(await l.選ばれている店舗()).join("、") || "指定なし"}）`);
    await l.検索する();
  });
  return l;
}

caseTest("IT-F06-17-037", async ({ page, notes, step, expected }) => {
  await PEの提出(page, step, notes.get("〔イベント詳細ID-F0617-001〕"), "PE001");
  const 名 = PE大会名("001");
  const l = await 申込一覧で検索する(page, step, 名);
  let 件数: number | null = null, rows: Awaited<ReturnType<EntryListPage["行を読む"]>> = [];
  await step(7, async () => { 件数 = await l.該当件数(); rows = await l.行を読む(); });
  await expected(async () => {
    expect.soft(件数, "検索結果の該当件数").toBe(1);
    expect.soft(rows.length, "検索結果の行の数").toBe(1);
    expect.soft(rows[0]?.イベント欄.split("\n")[0] ?? "", "行のイベント名").toContain(名);
  });
});

caseTest("IT-F06-17-039", async ({ page, notes, step, expected }) => {
  await PEの提出(page, step, notes.get("〔イベント詳細ID-F0617-003〕"), "PE003");
  await 申込一覧で検索する(page, step, PE大会名("003"));
  let v: デッキ表示 | null = null;
  await step(7, async () => {
    const p = await デッキ表示を開く(page);
    v = await デッキ表示を読む(p);
    const url = p.url();
    await p.close();
    // 別に開いた窓は自動の画面に写らないので、同じアドレスを元の画面で開いてエビデンスに残す
    await page.goto(url);
    await page.waitForLoadState("load");
    note("デッキ表示は別の窓に開く。読んだあと、同じアドレスを元の画面で開いてエビデンスの画面に残した");
  });
  await expected(async () => {
    const x = v!;
    const 行 = (rs: デッキ表示["メインの行"]) => rs.map((r) => `${r.枚数} ${r.名日}「${r.名英}」`);
    expect.soft(x.Name, "Name欄（英字姓名）").toMatch(/^CHARLIE TARO(\s|$)/);
    expect.soft(x.Event, "Event欄（イベント名(英)）").toBe(rc("Link Deck Cup F06-17 F0617PE003"));
    expect.soft(x.Date, "Date欄（開催日）").toBe("2099/12/20");
    expect.soft(行(x.メインの行).sort(), "メインのカード一覧（枚数・カード名・英語名）").toEqual(["4 連携稲妻「Link Bolt」", "20 連携島「Link Island」"].sort());
    expect.soft(行(x.サイドの行), "サイドのカード一覧（枚数・カード名・英語名）").toEqual(["3 連携否認「Link Negate」"]);
    expect.soft(x.メイン見出し, "メイン枚数").toMatch(/\(\s*24\s*\)/);
    expect.soft(x.サイド見出し, "サイド枚数").toMatch(/\(\s*3\s*\)/);
  });
});

caseTest("IT-F06-17-040", async ({ page, notes, step, expected }) => {
  await PEの提出(page, step, notes.get("〔イベント詳細ID-F0617-004〕"), "PE004");
  const 名 = PE大会名("004");
  const l = await 申込一覧で検索する(page, step, 名);
  let rows: Awaited<ReturnType<EntryListPage["行を読む"]>> = [];
  await step(7, async () => { rows = await l.行を読む(); });
  await expected(async () => {
    note("開催日は画面の表記（年/月/日 時:分）の日付の部分を「年-月-日」にそろえて比べた");
    expect(rows.length, "検索結果の行の数").toBe(1);
    const 欄 = (rows[0]?.イベント欄 ?? "").split("\n");
    expect.soft(欄[0] ?? "", "行のイベント名").toContain(名);
    expect.soft(欄[1] ?? "", "行の店舗").toBe(連携店名);
    expect.soft((欄[2] ?? "").slice(0, 10).replace(/\//g, "-"), "行の開催日").toBe("2099-12-20");
  });
});

/** 手順5〜7（デッキ一覧で、日付クリアのあとイベント名で検索） */
async function デッキ一覧で検索する(page: Page, step: (n: number, f: () => Promise<void>) => Promise<void>, 大会名: string): Promise<デッキ一覧> {
  const l = new デッキ一覧(page);
  await step(5, async () => { await loginAdmin(page, PE管理者); await l.開く(); });
  await step(6, async () => {
    await l.日付クリア.click();
    await expect(l.f("event_date_from"), "イベント開催日(From)が空").toHaveValue("");
    await expect(l.f("event_date_to"), "イベント開催日(To)が空").toHaveValue("");
  });
  await step(7, async () => { await l.f("event_name").fill(大会名); await l.検索する(); });
  return l;
}

caseTest("IT-F06-17-041", async ({ page, notes, step, expected }) => {
  await PEの提出(page, step, notes.get("〔イベント詳細ID-F0617-005〕"), "PE005");
  const l = await デッキ一覧で検索する(page, step, PE大会名("005", true));
  let 件数 = -1, ids: string[] = [];
  await step(8, async () => { 件数 = await l.件数(); ids = await l.表示されたID(); });
  await expected(async () => {
    expect.soft(件数, "検索結果の該当件数").toBe(1);
    expect.soft(ids.length, "表示されたデッキ情報の数").toBe(1);
  });
});

/** 手順8（検索結果のデッキ情報を押す） */
async function デッキ情報を押す(page: Page, l: デッキ一覧): Promise<デッキ編集画面> {
  const ids = await l.表示されたID();
  expect(ids.length, "検索結果のデッキ情報の数").toBe(1);
  const link = l.行(ids[0]).locator("td").nth(1).locator("a").first();
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), link.click()]);
  const e = new デッキ編集画面(page);
  await e.読み込みを待つ();
  return e;
}

caseTest("IT-F06-17-042", async ({ page, notes, step, expected }) => {
  await PEの提出(page, step, notes.get("〔イベント詳細ID-F0617-006〕"), "PE006");
  const l = await デッキ一覧で検索する(page, step, PE大会名("006", true));
  let e: デッキ編集画面 | null = null;
  await step(8, async () => { e = await デッキ情報を押す(page, l); });
  await expected(async () => {
    expect.soft(page.url(), "開いた画面のアドレス（デッキ編集画面）").toMatch(/\/deck\/\d+\/edit$/);
    await expect.soft(e!.更新ボタン, "「更新」ボタン").toBeVisible();
    await expect.soft(e!.イベント名日, "イベント名(日)").toHaveValue(PE大会名("006", true));
  });
});

caseTest("IT-F06-17-043", async ({ page, notes, step, expected }) => {
  await PEの提出(page, step, notes.get("〔イベント詳細ID-F0617-007〕"), "PE007");
  const l = await デッキ一覧で検索する(page, step, PE大会名("007", true));
  let e: デッキ編集画面 | null = null;
  await step(8, async () => { e = await デッキ情報を押す(page, l); });
  await expected(async () => {
    const x = e!;
    const 行 = async (欄: typeof x.メイン) => (await 欄.inputValue()).replace(/\r\n/g, "\n").split("\n").map((s) => s.trim()).filter(Boolean);
    expect.soft(await x.イベント名日.inputValue(), "イベント名(日)").toBe(PE大会名("007", true));
    expect.soft(await x.イベント名英.inputValue(), "イベント名(英)").toBe(rc("Link Deck Cup M15 F06-17 F0617PE007"));
    expect.soft(日時の表記(await x.開催日.inputValue()), "イベント開催日").toBe("2026/01/01 10:00");
    expect.soft((await 行(x.メイン)).sort(), "メインボード").toEqual(["4 連携稲妻", "20 連携島"].sort());
    expect.soft(await 行(x.サイド), "サイドボード").toEqual(["3 連携否認"]);
  });
});

// ---------------------------------------------------------------------------
// 組合せ（CB）
// ---------------------------------------------------------------------------

caseTest("IT-F06-17-044", async ({ page, notes, step, expected }) => {
  const d = await ログイン(page, "CB044");
  const ed = notes.get("〔イベント詳細ID-F0617-CB044〕"), pl = notes.get("〔選手ID-F0617-CB044〕"), fm = notes.get("〔フォーマットID-F0617-共有A〕");
  let rows: ReturnType<typeof 大会デッキ一覧> = [];
  await step(1, async () => { await 編集画面を開く(d, ed); });
  await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, `1 ${名日.A}`, `1 ${名日.B}`); });
  await step(3, async () => { await 提出する(d); });
  await step(4, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
  await expected(async () => {
    expect.soft(rows.length, "新規作成されたデッキの件数（シードで0件を確かめた日程）").toBe(1);
    expect.soft(rows[0]?.プレイヤー名 ?? null, "保存されたプレイヤー名").toBe("TEST TARO");
  });
});

function CB上書きのケース(n: "045" | "046" | "047" | "048") {
  return async ({ page, notes, step, expected }: CaseCtx) => {
    const d = await ログイン(page, `CB${n}`);
    const ed = notes.get(`〔イベント詳細ID-F0617-CB${n}〕`), pl = notes.get(`〔選手ID-F0617-CB${n}〕`), fm = notes.get("〔フォーマットID-F0617-共有A〕");
    const id = notes.get(`〔デッキID-F0617-CB${n}〕`);
    let rows: ReturnType<typeof 大会デッキ一覧> = [];
    await step(1, async () => { await 編集画面を開く(d, ed); });
    await step(2, async () => { await フォーマットを選ぶ(d, 形式.A.名日); await 入力する(d, `2 ${名日.A}`, `1 ${名日.B}`); });
    await step(3, async () => { await 提出する(d); });
    await step(4, async () => { rows = 大会デッキ一覧(ed, pl, fm); });
    await expected(async () => {
      const r = 上書きを確かめる(rows, id);
      expect.soft(r?.プレイヤー名 ?? null, "プレイヤー名（変わらない）").toBe(`F0617-CB${n}-KEEP`);
    });
  };
}
caseTest("IT-F06-17-045", CB上書きのケース("045"));
caseTest("IT-F06-17-046", CB上書きのケース("046"));
caseTest("IT-F06-17-047", CB上書きのケース("047"));
caseTest("IT-F06-17-048", CB上書きのケース("048"));

