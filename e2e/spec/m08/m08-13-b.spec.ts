/**
 * M08-13 ブラックリスト登録/編集/削除（共有のブラックリストへ、電話番号と実在の形の氏名・住所を足すケース）。正本: cases/M08-13_test_cases.tsv
 * 対象: IT-M08-13-001 013 014 022 029 030 031 032 033 034 035 036 037 038 039 042（依頼者決定 2026-12-01「おすすめどおり」）。
 *
 * - 共有の開発環境のブラックリストには、ほかの方の行がある。足した行は、控えた ID の行だけを、ケースの終わりに画面の削除ボタンで消す（seeds/m08-13-b.ts）。
 *   正本の「既存の行をすべて削除する」「N件だけにする」「0件にする」は行わず、期待結果は自分の行・自分の入力で読む。
 * - 氏名・住所のキーワードは正本の値の末尾に実行の印を付け、会員登録で入れる値の同じ位置にも同じ印を付ける（完全一致は保たれる）。電話番号は印を付けられず、正本の値のまま。
 * - 029〜039 の会員登録のメールアドレスは、正本の @ の前に実行の印を付けた値。登録された会員は E2E の試験会員として残る（店舗は作らない）。
 * - 登録ボタンの前後で、自分の行以外（ID・項目・キーワード）が変わっていないことを DB の読み取りで確かめる（変わっていれば落とす）。
 * - 共有のブラックリストを書き換えるので、1本だけの回で流す（シードの≪共有の設定≫の印で自動で単独になる）。
 */
import { Browser, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { BASE_URL } from "../../config/env";
import { 別のブラウザの画面を撮る, scene } from "../../lib/evidence_other";
import { rc } from "../../lib/run_marker";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { 会員 } from "../../db/f06_01";
import { IDの行, 項目とキーワードの行, ブラックリストの行 } from "../../db/m08_13_b";
import { M0813BlacklistPage } from "../../pages/admin/m08_13_blacklist";
import { ブラックリストの案内文, 会員登録の入力, 会員登録を送信する, 送信の結果, 買取時の会員登録を送信する } from "../../pages/front/m08_13_b_register";
import { 申込入力 } from "../../pages/front/f08_05_confirm";
import { M0813_ADMIN } from "../../seeds/m08-13";
import { PD_STORE } from "../../seeds/f08-05";
import { 値, 印の部分, 他の行の変化, 他の行を確かめて終える, 足した行を控える } from "../../seeds/m08-13-b";

/** 別のブラウザの画面を撮る場面（手順3。ケースの本体に書くと、手順の書き方の検査が手順と読み違えるのでここに置く） */
const 手順3の場面 = () => scene.step(3);
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** ケースの終わり（足した行を消したあと）に、自分の行以外が足す前と同じかを確かめる。違えば落とす */
test.afterEach(() => { 他の行を確かめて終える(); });

// ---- 共通の読み替え（注記） ----
const 全削除の読み替え = "正本の事前準備の「既存の行をすべて削除する」「N件だけにする」「0件にする」は、共有のブラックリストには行わず、このケースが足した行（控えたブラックリストID）だけを見た。足した行はケースの終わりに画面の削除ボタンで消す";
const 印の読み替え = "氏名・住所のキーワードは正本の値の末尾に実行の印を付け、会員登録で入れる値の同じ位置にも同じ印を付けた（完全一致は保たれる）。電話番号は印を付けられないので正本の値のまま";
const パスワードの補い = "シード表のパスワードは11文字で、画面の規則（12〜50文字）に満たず登録できないため、末尾に「01」を足して13文字にした";

/** 会員登録のメールアドレス（正本の @ の前に実行の印を付けた値） */
const 印つきメール = (前半: string): string => `${rc(前半)}@example.test`;
const 前提 = (番号: string) => ({ メール: 印つきメール(`m0813-${番号}`), パスワード: `M0813p${番号}A!01` });

async function 別のブラウザを開く(browser: Browser) {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  await hideDebugToolbar(context);
  return { context, page: await context.newPage() };
}

async function 画面を開く(page: import("@playwright/test").Page): Promise<M0813BlacklistPage> {
  const bl = new M0813BlacklistPage(page);
  expect(await bl.開く(), "ブラックリスト登録/編集/削除画面の応答").toBe(200);
  return bl;
}

/** 登録ボタンを押し、受け付けられなかったときは注記に残す。足された行を控えに書き足す */
async function 登録して控える(bl: M0813BlacklistPage): Promise<void> {
  const status = await bl.登録する();
  const msg = await bl.メッセージ();
  if (status >= 400 || !bl.一覧の画面か() || msg.エラー.length) note(`登録ボタンのあと、保存済み一覧へ戻らなかった（応答 ${status}・画面 ${bl.いまのパス}・エラー: ${msg.エラー.join(" / ") || "なし"}）`);
  足した行を控える();
}

/** 登録ボタンの前後で、自分の行以外が変わっていないこと（変わっていれば落とす） */
function 他の行が変わっていない(): void {
  expect(他の行の変化(), "ほかの方の行（自分の行以外のID・項目・キーワード）が、登録の前後で変わっていない").toEqual([]);
}

function 一覧の行(行: ブラックリストの行 | null | undefined): { 項目: string; キーワード: string } | null { return 行 ? { 項目: 行.項目, キーワード: 行.キーワード } : null; }

// ================= 管理画面だけのケース =================

caseTest("IT-M08-13-001", async ({ page, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え);
  const 期待 = [
    { id: notes.get("〔ブラックリストID-M0813-001A〕"), 項目: "氏名", キーワード: 値.氏名001() },
    { id: notes.get("〔ブラックリストID-M0813-001B〕"), 項目: "電話番号", キーワード: 値.電話03 },
    { id: notes.get("〔ブラックリストID-M0813-001C〕"), 項目: "住所", キーワード: 値.住所001() },
  ];
  await loginAdmin(page, M0813_ADMIN);
  let bl!: M0813BlacklistPage;
  let 画面の行: ブラックリストの行[] = [];
  await step(1, async () => { bl = await 画面を開く(page); });
  await step(2, async () => { 画面の行 = (await bl.行の一覧()).map((r) => ({ ...r })); });
  await expected(async () => {
    for (const e of 期待) {
      const r = 画面の行.find((x) => x.ブラックリストID === e.id);
      expect.soft(r ? { 項目: r.項目, キーワード: r.キーワード } : null, `保存済み一覧に、ブラックリストID ${e.id} の${e.項目}「${e.キーワード}」が表示される`).toEqual({ 項目: e.項目, キーワード: e.キーワード });
    }
  });
});

caseTest("IT-M08-13-013", async ({ page, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え);
  note("基準の氏名の行は、正本どおりシードで足した。0件にする電話番号「09012345678」は、足す前に無いことを確かめた（あれば止める）");
  notes.get("〔ブラックリストID-M0813-013〕");
  await loginAdmin(page, M0813_ADMIN);
  let bl!: M0813BlacklistPage;
  let 追加: ブラックリストの行[] = [];
  await step(1, async () => { bl = await 画面を開く(page); });
  await step(2, async () => { await bl.新規登録行で項目を選ぶ("電話番号"); await bl.新規登録行のキーワードを入れる("090-1234-5678"); });
  await step(3, async () => { await 登録して控える(bl); });
  await step(4, async () => { 追加 = 項目とキーワードの行("電話番号", 値.電話090); });
  await expected(async () => {
    expect.soft(追加.length, "電話番号「09012345678」（ハイフンが除かれた値）の行の数（1件追加される）").toBe(1);
    他の行が変わっていない();
  });
});

caseTest("IT-M08-13-014", async ({ page, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え);
  note("変更後の電話番号「0698765432」は、足す前に無いことを確かめた（あれば止める）");
  const id = notes.get("〔ブラックリストID-M0813-014〕");
  await loginAdmin(page, M0813_ADMIN);
  let bl!: M0813BlacklistPage;
  let 更新後: ブラックリストの行 | null = null;
  await step(1, async () => { bl = await 画面を開く(page); });
  await step(2, async () => { await bl.行のキーワードを入れる(id, "06-9876-5432"); });
  await step(3, async () => { await 登録して控える(bl); });
  await step(4, async () => { 更新後 = IDの行(id); });
  await expected(async () => {
    expect.soft(一覧の行(更新後), `保存前にキーワードが「${値.電話03}」だったブラックリスト（ID ${id}）が、電話番号「${値.電話0698765432}」（ハイフンが除かれた値）に更新される`).toEqual({ 項目: "電話番号", キーワード: 値.電話0698765432 });
    他の行が変わっていない();
  });
});

caseTest("IT-M08-13-022", async ({ page, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え);
  note("住所「09012345678」の行は、正本どおりシードで足した。同じキーワードの電話番号は、足す前に無いことを確かめた（あれば止める）。住所の行は数字だけの値で、会員の住所にはならない");
  const id = notes.get("〔ブラックリストID-M0813-022〕");
  await loginAdmin(page, M0813_ADMIN);
  let bl!: M0813BlacklistPage;
  let 電話: ブラックリストの行[] = [];
  let 住所: ブラックリストの行 | null = null;
  await step(1, async () => { bl = await 画面を開く(page); });
  await step(2, async () => { await bl.新規登録行で項目を選ぶ("電話番号"); await bl.新規登録行のキーワードを入れる(値.電話090); });
  await step(3, async () => { await 登録して控える(bl); });
  await step(4, async () => { 電話 = 項目とキーワードの行("電話番号", 値.電話090); 住所 = IDの行(id); });
  await expected(async () => {
    expect.soft(電話.length, "住所「09012345678」が存在していても、項目が異なる電話番号「09012345678」の行の数（1件追加される）").toBe(1);
    expect.soft(一覧の行(住所), "もとの住所「09012345678」の行が残っている").toEqual({ 項目: "住所", キーワード: 値.住所の数字 });
    他の行が変わっていない();
  });
});

caseTest("IT-M08-13-042", async ({ page, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え);
  note("変更後の電話番号「0398765042」は、足す前に無いことを確かめた（あれば止める）。氏名「0398765042」の行は数字だけの値で、会員の氏名にはならない");
  const id = notes.get("〔ブラックリストID-M0813-042〕");
  await loginAdmin(page, M0813_ADMIN);
  let bl!: M0813BlacklistPage;
  let 更新後: ブラックリストの行 | null = null;
  await step(1, async () => { bl = await 画面を開く(page); });
  await step(2, async () => { await bl.行の項目を選ぶ(id, "電話番号"); });
  await step(3, async () => { await 登録して控える(bl); });
  await step(4, async () => { 更新後 = IDの行(id); });
  await expected(async () => {
    expect.soft(一覧の行(更新後), `ブラックリストID ${id} の項目が氏名から電話番号に更新され、キーワードが「${値.電話0398765042}」のまま`).toEqual({ 項目: "電話番号", キーワード: 値.電話0398765042 });
    他の行が変わっていない();
  });
});

// ================= 管理画面（ブラウザA）と会員登録（ブラウザB） =================

const 氏名の入力 = {
  黒田: (): Pick<会員登録の入力, "姓" | "名" | "セイ" | "メイ" | "性別"> => ({ 姓: "黒 田", 名: `太　郎${印の部分("黒田太郎")}`, セイ: "クロダ", メイ: "タロウ", 性別: "男性" }),
  佐藤: (): Pick<会員登録の入力, "姓" | "名" | "セイ" | "メイ" | "性別"> => ({ 姓: "佐藤", 名: "花子", セイ: "サトウ", メイ: "ハナコ", 性別: "女性" }),
};
const 住所の入力 = {
  神奈川: { 都道府県: "神奈川県", 住所1: "横浜市", 住所2: "2" },
  千代田: (末尾: string) => ({ 都道府県: "東京都", 住所1: "千代田区一丁目", 住所2: `${末尾}${印の部分("東京都千代田区一丁目1")}` }),
  大阪: () => ({ 都道府県: "大阪府", 住所1: "大阪市北区一丁目", 住所2: `1${印の部分("大阪府大阪市北区一丁目1")}` }),
};

function 拒否の画面を確かめる(r: 送信の結果, 何: string, 表示される: boolean): void {
  if (r.進めなかった理由) note(r.進めなかった理由);
  note(`${何}の送信後に開いていた画面: ${r.パス}`);
  if (表示される) {
    expect.soft(r.登録エラー画面か, "登録エラー(ブラックリスト)画面（登録エラーの画面のアドレス）が表示される").toBe(true);
    expect.soft(r.本文.includes(ブラックリストの案内文), `画面に「${ブラックリストの案内文}」の案内が出ている`).toBe(true);
  } else {
    expect.soft(r.登録エラー画面か, "登録エラー(ブラックリスト)画面が表示されない").toBe(false);
    expect.soft(r.本文.includes(ブラックリストの案内文), `画面に「${ブラックリストの案内文}」の案内が出ていない`).toBe(false);
    expect.soft(r.完了画面か, "会員登録の送信が受け付けられ、完了画面へ進んだ（入力エラーで止まって「表示されない」だけになっていない）").toBe(true);
  }
}

caseTest("IT-M08-13-029", async ({ page, browser, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え); note(パスワードの補い);
  note("ブラックリストの氏名「黒田太郎」は、手順の氏名の行として足した（足す前に無いことを確かめた）。会員登録の氏名は、姓「黒 田」・名「太　郎」の末尾に同じ印を付けた（空白を除いて「黒田太郎」の印つきになる）");
  const 入力 = { ...前提("029"), ...氏名の入力.黒田(), ...住所の入力.神奈川, 職業: "会社員", 電話: ["090", "1111", "2222"] as [string, string, string] };
  await loginAdmin(page, M0813_ADMIN);
  const B = await 別のブラウザを開く(browser);
  try {
    let bl!: M0813BlacklistPage;
    let r!: 送信の結果;
    await step(1, async () => { bl = await 画面を開く(page); });
    await step(2, async () => { await bl.新規登録行で項目を選ぶ("氏名"); await bl.新規登録行のキーワードを入れる(値.黒田太郎()); await 登録して控える(bl); });
    await step(3, async () => { r = await 会員登録を送信する(B.page, 入力); await 別のブラウザの画面を撮る(B.page, 手順3の場面()); });
    await expected(async () => {
      拒否の画面を確かめる(r, "ブラウザBの会員登録", true);
      await 別のブラウザの画面を撮る(B.page, scene.expectedLabel("ブラウザBの会員登録の結果"));
      expect.soft(会員(入力.メール).length, `メールアドレス ${入力.メール} の会員の数（登録されない）`).toBe(0);
      他の行が変わっていない();
    });
  } finally { await B.context.close(); }
});

caseTest("IT-M08-13-030", async ({ page, browser, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え); note(パスワードの補い);
  note("変更後の電話番号「09087654321」は、足す前に無いことを確かめた（あれば止める）。電話番号は印を付けられず、正本の値のまま");
  const id = notes.get("〔ブラックリストID-M0813-030〕");
  const 入力 = { ...前提("030"), ...氏名の入力.佐藤(), ...住所の入力.神奈川, 職業: "会社員", 電話: ["090", "8765", "4321"] as [string, string, string] };
  await loginAdmin(page, M0813_ADMIN);
  const B = await 別のブラウザを開く(browser);
  try {
    let bl!: M0813BlacklistPage;
    let r!: 送信の結果;
    await step(1, async () => { bl = await 画面を開く(page); });
    await step(2, async () => { await bl.行のキーワードを入れる(id, 値.電話09087654321); await 登録して控える(bl); });
    await step(3, async () => { r = await 会員登録を送信する(B.page, 入力); await 別のブラウザの画面を撮る(B.page, 手順3の場面()); });
    await expected(async () => {
      拒否の画面を確かめる(r, "ブラウザBの会員登録", true);
      await 別のブラウザの画面を撮る(B.page, scene.expectedLabel("ブラウザBの会員登録の結果"));
      expect.soft(一覧の行(IDの行(id)), `ブラックリスト（ID ${id}）が、更新後の電話番号「${値.電話09087654321}」になっている`).toEqual({ 項目: "電話番号", キーワード: 値.電話09087654321 });
      expect.soft(会員(入力.メール).length, `メールアドレス ${入力.メール} の会員の数（登録されない）`).toBe(0);
      他の行が変わっていない();
    });
  } finally { await B.context.close(); }
});

caseTest("IT-M08-13-039", async ({ page, browser, notes, step, expected }) => {
  note(全削除の読み替え); note(印の読み替え); note(パスワードの補い);
  note("住所「大阪府大阪市北区一丁目1」は末尾に実行の印を付け、手順の削除ボタンで消す行はこのケースが足した行（控えたブラックリストID）。ブラウザBの住所2にも同じ印を付けた");
  const id = notes.get("〔ブラックリストID-M0813-039〕");
  const 入力 = { ...前提("039"), ...氏名の入力.佐藤(), ...住所の入力.大阪(), 職業: "会社員", 電話: ["090", "1111", "2222"] as [string, string, string] };
  await loginAdmin(page, M0813_ADMIN);
  const B = await 別のブラウザを開く(browser);
  try {
    let bl!: M0813BlacklistPage;
    let r!: 送信の結果;
    await step(1, async () => { bl = await 画面を開く(page); });
    await step(2, async () => {
      const status = await bl.削除する(id);
      if (status >= 400) note(`削除ボタンの応答が ${status}`);
    });
    await step(3, async () => { r = await 会員登録を送信する(B.page, 入力); await 別のブラウザの画面を撮る(B.page, 手順3の場面()); });
    await expected(async () => {
      拒否の画面を確かめる(r, "ブラウザBの会員登録", false);
      await 別のブラウザの画面を撮る(B.page, scene.expectedLabel("ブラウザBの会員登録の結果"));
      expect.soft(IDの行(id), `手順で削除したブラックリスト（ID ${id}）が残っていない`).toBeNull();
      他の行が変わっていない();
    });
  } finally { await B.context.close(); }
});

// ================= 会員登録だけのケース（ブラウザはログアウト状態） =================

type 登録のケース = { 番号: string; 氏名: ReturnType<typeof 氏名の入力.佐藤>; 住所: { 都道府県: string; 住所1: string; 住所2: string }; 電話: [string, string, string]; 拒否される: boolean; 注記: string };

function 会員登録のケース(c: 登録のケース) {
  return async ({ page, step, expected }: import("../../lib/case").CaseCtx): Promise<void> => {
    note(全削除の読み替え); note(印の読み替え); note(パスワードの補い); note(c.注記);
    const 入力 = { ...前提(c.番号), ...c.氏名, ...c.住所, 職業: "会社員", 電話: c.電話 };
    let r!: 送信の結果;
    await step(1, async () => { r = await 会員登録を送信する(page, 入力); });
    await expected(async () => {
      拒否の画面を確かめる(r, "会員登録", c.拒否される);
      if (c.拒否される) expect.soft(会員(入力.メール).length, `メールアドレス ${入力.メール} の会員の数（登録されない）`).toBe(0);
    });
  };
}

caseTest("IT-M08-13-031", 会員登録のケース({
  番号: "031", 氏名: 氏名の入力.佐藤(), 住所: 住所の入力.千代田("1"), 電話: ["090", "1111", "2222"], 拒否される: true,
  注記: "住所のキーワードと会員登録の住所2には同じ実行の印を付けた（都道府県+住所1+住所2が「東京都千代田区一丁目1」の印つきと完全一致する）",
}));
caseTest("IT-M08-13-032", 会員登録のケース({
  番号: "032", 氏名: { 姓: "黒田", 名: `太郎様${印の部分("黒田太郎")}`, セイ: "クロダ", メイ: "タロウサマ", 性別: "男性" }, 住所: 住所の入力.神奈川, 電話: ["090", "1111", "2222"], 拒否される: false,
  注記: "ブラックリストの氏名「黒田太郎」には実行の印を付け、会員登録の名「太郎様」の末尾にも同じ印を付けた（「黒田太郎様」+印で、完全一致しない）",
}));
caseTest("IT-M08-13-033", 会員登録のケース({
  番号: "033", 氏名: 氏名の入力.佐藤(), 住所: 住所の入力.神奈川, 電話: ["03", "1234", "56789"], 拒否される: false,
  注記: "電話番号の3つの欄は、正本どおり「03」「1234」「56789」（11桁。ブラックリストの電話番号「0312345678」と一致しない）を入れた",
}));
caseTest("IT-M08-13-034", 会員登録のケース({
  番号: "034", 氏名: 氏名の入力.佐藤(), 住所: 住所の入力.千代田("1号"), 電話: ["090", "1111", "2222"], 拒否される: false,
  注記: "ブラックリストの住所には実行の印を付け、会員登録の住所2「1号」の末尾にも同じ印を付けた（「東京都千代田区一丁目1号」+印で、完全一致しない）",
}));
caseTest("IT-M08-13-035", 会員登録のケース({
  番号: "035", 氏名: 氏名の入力.佐藤(), 住所: 住所の入力.神奈川, 電話: ["090", "1234", "5678"], 拒否される: false,
  注記: "住所「09012345678」の行は、同じ値の電話番号と別の項目として扱われることを確かめるため、印を付けずに足した（同じキーワードの電話番号は、足す前に無いことを確かめた）",
}));

// ================= 買取時の会員登録 =================

const 買取の申込 = (住所: { 都道府県: string; 住所1: string; 住所2: string }, 電話: [string, string, string]): 申込入力 => ({
  言語: "JP", 国: "日本", 郵便番号: ["100", "0001"], 都道府県: 住所.都道府県, 住所1: 住所.住所1, 住所2: 住所.住所2,
  生年月日: ["1990", "1", "2"], 電話, 職業: "会社員", サプライ: [], 電話連絡: "不必要", 大会参加: "いいえ", 適格請求書発行事業者: "いいえ", 利用規約同意: true,
});

function 買取時の会員登録のケース(c: { 番号: string; 氏名: ReturnType<typeof 氏名の入力.佐藤>; 住所: { 都道府県: string; 住所1: string; 住所2: string }; 電話: [string, string, string] }) {
  return async ({ page, step, expected }: import("../../lib/case").CaseCtx): Promise<void> => {
    note(全削除の読み替え); note(印の読み替え); note(パスワードの補い);
    note(`買取時の会員登録の画面は、店頭買取査定申込（会員登録フォーム）。店舗は作らず、F08-05 と共通の試験店舗（店舗ID ${PD_STORE.店舗ID}・支店URL ${PD_STORE.支店URL}）の申込画面を使った。` +
      "ほかの入力（言語=日本語・国=日本・郵便番号=100-0001・生年月日=1990年1月2日・職業=会社員・返却希望サプライなし・電話連絡=不必要・大会参加予定=いいえ・適格請求書発行事業者=いいえ・規約同意=あり）は正本のとおり。" +
      "同じ申込で査定申込みが1件、この店舗に残る");
    const メール = 前提(c.番号).メール;
    const 申込者 = { 姓: c.氏名.姓, 名: c.氏名.名, セイ: c.氏名.セイ, メイ: c.氏名.メイ };
    let r!: 送信の結果;
    await step(1, async () => { r = await 買取時の会員登録を送信する(page, PD_STORE.支店URL, 買取の申込(c.住所, c.電話), 申込者, メール, 前提(c.番号).パスワード); });
    await expected(async () => {
      if (r.進めなかった理由) note(r.進めなかった理由);
      note(`会員登録を送信したあとに開いていた画面: ${r.パス}。会員の数: ${会員(メール).length}。画面の文（先頭）: ${r.本文.slice(0, 200)}`);
      expect.soft(r.登録エラー画面か, "登録エラー(ブラックリスト)画面（登録エラーの画面のアドレス）が表示される").toBe(true);
      expect.soft(r.本文.includes(ブラックリストの案内文), `画面に「${ブラックリストの案内文}」の案内が出ている`).toBe(true);
      expect.soft(会員(メール).length, `メールアドレス ${メール} の会員の数（登録されない）`).toBe(0);
    });
  };
}

caseTest("IT-M08-13-036", 買取時の会員登録のケース({ 番号: "036", 氏名: 氏名の入力.黒田(), 住所: 住所の入力.神奈川, 電話: ["090", "1111", "2222"] }));
caseTest("IT-M08-13-037", 買取時の会員登録のケース({ 番号: "037", 氏名: 氏名の入力.佐藤(), 住所: 住所の入力.神奈川, 電話: ["03", "1234", "5678"] }));
caseTest("IT-M08-13-038", 買取時の会員登録のケース({ 番号: "038", 氏名: 氏名の入力.佐藤(), 住所: 住所の入力.千代田("1"), 電話: ["090", "1111", "2222"] }));
