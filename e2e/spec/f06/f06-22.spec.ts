/**
 * F06-22 お問い合わせ。正本: cases/F06-22_test_cases.tsv
 * 013・014・015・016・048 はシード無し（2026-11-04）。残りは依頼者の方針（2026-11-10）で、既存のデータ・画面から作るデータに読み替えて書いた
 * （読み替えは seeds/f06-22.ts の先頭と、各シードの注記）。
 * 書かないケース: 012（事前予約期間の終了を DB で設定するイベント）・040（同じメールアドレスの会員3件を DB で設定）・
 * 042〜045・059（メールの宛先を確かめる。メール試験設備が無く、共有の受付アドレスの書き換え・件名の追加が要る）。
 */
import { Locator, test } from "@playwright/test";
import { お問い合わせ } from "../../db/f06_22";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { 会員としてログインする, 自動ログイン用Cookie } from "../../pages/front/f06_18_change";
import { ContactPage } from "../../pages/front/f06_22_contact";
import { 件名, 会員, 印つきメール, 店舗, 使う店舗 } from "../../seeds/f06-22";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-F06-22-013", async ({ page, step, expected }) => {
  const c = new ContactPage(page);
  let 遷移した = true;
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { 遷移した = await c.現在地を押そうとする(); });
  await expected(async () => {
    expect.soft(await c.現在地がリンクか(), "現在表示中の「お問い合わせ」が押下可能なリンクになっている").toBe(false);
    expect.soft(遷移した, "押して遷移した").toBe(false);
  });
});
caseTest("IT-F06-22-014", async ({ page, step, expected }) => {
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.押して遷移する(c.パンくずホーム); });
  await expected(async () => { expect.soft(c.path, "遷移した画面（本店ECTOP）").toMatch(/^\/(ja\/?)?$/); });
});
caseTest("IT-F06-22-015", async ({ page, step, expected }) => {
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.押して遷移する(c.ご利用案内); });
  await expected(async () => { expect.soft(c.path, "遷移した画面（ヘルプ）").toMatch(/\/help/); });
});
caseTest("IT-F06-22-016", async ({ page, step, expected }) => {
  const c = new ContactPage(page);
  await step(1, async () => { await c.トップを開く(); });
  await step(2, async () => { await c.開く(); });
  await step(3, async () => { await c.押して遷移する(c.戻る); });
  await expected(async () => { expect.soft(c.path, "遷移した画面（ブラウザ履歴の1つ前の本店ECTOP）").toMatch(/^\/(ja\/?)?$/); });
});
caseTest("IT-F06-22-048", async ({ page, step, expected }) => {
  const ja = new ContactPage(page, "ja");
  const en = new ContactPage(page, "en");
  let jaN3 = -1, jaN1 = -1, enN3 = -1, enN1 = -1;
  let enType: string | null = null;
  await step(1, async () => { await ja.開く(); jaN3 = await ja.表示されている数(ja.電話番号の3分割欄); jaN1 = await ja.表示されている数(ja.電話番号の1欄); });
  await step(2, async () => { await en.開く(); enN3 = await en.表示されている数(en.電話番号の3分割欄); enN1 = await en.表示されている数(en.電話番号の1欄); enType = await en.電話番号欄の種類(); });
  await expected(async () => {
    expect.soft(jaN3, "日本語ページの電話番号の3分割欄の数").toBe(3);
    expect.soft(jaN1, "日本語ページの電話番号の1欄の数").toBe(0);
    expect.soft(enN3, "英語ページの電話番号の3分割欄の数").toBe(0);
    expect.soft(enN1, "英語ページの電話番号の1欄の数").toBe(1);
    expect.soft(enType, "英語ページの電話番号欄の入力の種類（数値）").toBe("number");
  });
});

// ---------------------------------------------------------------------------
// 共通の操作（2026-11-10 追加分）
// ---------------------------------------------------------------------------

const 店舗でのお買い物 = "店舗でのお買い物について";
const イベントについて = "イベントについて";
const キャンセル申込 = "イベントのキャンセル申込";
const キャンセル期限の文 = "イベントのキャンセル期限はイベント開催日の前日23時59分までになります。";

/** 公開営業店10（S-F06-22-STORES が選んだ既存の店舗） */
function 店舗A(): 使う店舗 {
  const a = 店舗("A");
  if (!a) throw new Error("公開営業店10 に当たる店舗が無い");
  return a;
}

type 入力 = {
  件名?: string; 詳細?: string; 店舗?: 使う店舗; 付帯?: string;
  イベント名?: string; 実施店舗?: 使う店舗; 開催日?: string; 開始時間?: string; キャンセル理由?: string; その他キャンセル理由?: string; アンケート?: string;
  姓?: string; 名?: string; 電話?: [string, string, string]; メール?: string; 内容?: string;
};

/**
 * 入力画面へ入れる。選択欄（件名→お問い合わせ詳細→店舗→キャンセル理由）を先に選び、そのあとで文字の欄を入れる
 * （件名を「店舗でのお買い物・イベント…」にすると、画面の仕掛けが内容の欄を空白にするため）。
 * 表示されていない欄（イベントのキャンセル申込のときの内容など）は入れず、手順の注記に残す。
 */
async function 入力する(c: ContactPage, v: 入力): Promise<void> {
  const 注記: string[] = [];
  const 入れる = async (項目: string, l: Locator, 値: string | undefined) => {
    if (値 === undefined) return;
    const r = await c.入れる(項目, l, 値);
    if (r) 注記.push(r);
  };
  if (v.件名 !== undefined) await c.選ぶ(c.件名, v.件名);
  if (v.詳細 !== undefined) await c.選ぶ(c.お問い合わせ詳細, v.詳細);
  if (v.店舗) await c.値で選ぶ(c.お問い合わせ店舗, v.店舗.店舗ID);
  if (v.実施店舗) await c.値で選ぶ(c.イベント実施店舗, v.実施店舗.店舗ID);
  if (v.キャンセル理由 !== undefined) await c.選ぶ(c.キャンセル理由, v.キャンセル理由);
  await 入れる("注文番号・買取番号などの付帯情報", c.付帯情報, v.付帯);
  await 入れる("イベント名", c.イベント名, v.イベント名);
  await 入れる("イベント開催日", c.開催日, v.開催日);
  await 入れる("イベント開始時間", c.開始時間, v.開始時間);
  await 入れる("その他キャンセル理由", c.その他キャンセル理由, v.その他キャンセル理由);
  await 入れる("アンケート", c.アンケート, v.アンケート);
  await 入れる("氏名(姓)", c.姓, v.姓);
  await 入れる("氏名(名)", c.名, v.名);
  if (v.電話) { const r = await c.電話番号を入れる(v.電話); if (r) 注記.push(r); }
  await 入れる("メールアドレス", c.メール, v.メール);
  await 入れる("内容", c.内容, v.内容);
  if (注記.length) note(`${注記.join("。")}（お問い合わせ詳細が「イベントのキャンセル申込」のとき、内容の欄は画面に出ず、送信時に画面の仕掛けがイベントの入力を内容へ転記する）`);
}

/** 「確認画面へ」を押す。アラートが出たら手順の注記に残す */
async function 確認画面へ(c: ContactPage): Promise<{ 移った: boolean; アラート: string | null }> {
  const r = await c.確認画面へを押す();
  if (r.アラート !== null) note(`「確認画面へ」を押すとアラート「${r.アラート}」が出た（閉じた）`);
  return r;
}

/** 入力して「確認画面へ」→「送信をする」（正本の手順3つ）。確認画面にならなければ止める */
async function 送信まで(c: ContactPage, step: CaseCtx["step"], 手順: { 入力: number; 確認: number; 送信: number }, v: 入力, 開く = false): Promise<void> {
  await step(手順.入力, async () => { if (開く) await c.開く(); await 入力する(c, v); });
  await step(手順.確認, async () => {
    await 確認画面へ(c);
    if (!(await c.確認画面か())) throw new Error("「確認画面へ」を押しても確認画面にならない");
  });
  await step(手順.送信, async () => { await c.送信するを押す(); });
}

const 共通の氏名: Pick<入力, "姓" | "名" | "電話"> = { 姓: "試験", 名: "太郎", 電話: ["03", "1234", "5678"] };

/** 事前準備の「ブラウザを新規セッションのログアウト状態にする」: ケースは新しいブラウザで始まるので、自動ログインのCookieが無いことを確かめるだけ */
async function ログアウト状態である({ page }: CaseCtx): Promise<void> {
  const cookies = await page.context().cookies();
  if (自動ログイン用Cookie(cookies).length) throw new Error("新しいブラウザに自動ログインのCookieがある");
}

type 保存 = ReturnType<typeof お問い合わせ>;

// ---------------------------------------------------------------------------
// 001 会員の初期表示
// ---------------------------------------------------------------------------

caseTest("IT-F06-22-001", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 会員("A");
  await step(1, async () => { await 会員としてログインする(page, A.メール, A.パスワード); });
  await step(2, async () => { await c.マイページを開く(); });
  await step(3, async () => { await c.押して遷移する(c.マイページのお問い合わせ); await c.入力画面の準備を待つ(); });
  await expected(async () => {
    expect.soft(await c.お問い合わせ画面である(), "お問い合わせ画面へ遷移した").toBe(true);
    expect.soft(await c.姓.inputValue(), "お問い合わせ時氏名(姓)の初期表示").toBe("晴屋");
    expect.soft([await c.電話(1).inputValue(), await c.電話(2).inputValue(), await c.電話(3).inputValue()], "電話番号の初期表示（3つの欄）").toEqual(["03", "1234", "5678"]);
    expect.soft(await c.メール.inputValue(), "メールアドレスの初期表示（会員Aの実行の印つきのメールアドレス）").toBe(A.メール);
  });
});

// ---------------------------------------------------------------------------
// 003〜011 件名・選択肢・表示の切り替え
// ---------------------------------------------------------------------------

caseTest("IT-F06-22-003", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page, "ja");
  let 初期値 = "";
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { 初期値 = (await c.選択中(c.件名)).表示; });
  await expected(async () => { expect.soft(初期値, "件名（タイトル）の初期値").toBe(件名[0]); });
});

caseTest("IT-F06-22-004", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page, "ja");
  let 選択肢: string[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { 選択肢 = await c.選択肢の表示名(c.件名); });
  await expected(async () => { expect.soft(選択肢, "件名（タイトル）の選択肢（表示の順）").toEqual([...件名]); });
});

caseTest("IT-F06-22-005", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page, "en");
  let 値: string[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { 値 = (await c.選択肢(c.件名)).filter((o) => o.値 !== "").map((o) => o.値); });
  await expected(async () => {
    for (const id of ["1", "2", "3", "4", "5", "6", "7"]) expect.soft(値.includes(id), `英語ページの件名の選択肢に件名ID ${id}（英語名称あり）がある`).toBe(true);
    expect.soft(値.includes("8"), "英語ページの件名の選択肢に件名ID 8（英語名称が空）がある").toBe(false);
  });
});

caseTest("IT-F06-22-006", async (ctx) => {
  const { page, step, expected, capture } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const 状態: Record<string, { 付帯: boolean; 付帯の見出し: string; 詳細: boolean; 店舗: boolean }> = {};
  await step(1, async () => { await c.開く(); });
  await step(2, async () => {
    for (const 名 of [件名[0], 件名[1], 件名[2], 件名[6]]) {
      await c.選ぶ(c.件名, 名);
      状態[名] = {
        付帯: await c.行("付帯情報").isVisible(), 付帯の見出し: ((await c.付帯情報の見出し.textContent()) ?? "").trim(),
        詳細: await c.行("お問い合わせ詳細").isVisible(), 店舗: await c.行("お問い合わせ店舗").isVisible(),
      };
      await capture(`件名「${名}」を選んだあと`);
    }
  });
  await expected(async () => {
    const s1 = 状態[件名[0]], s2 = 状態[件名[1]], s3 = 状態[件名[2]], s7 = 状態[件名[6]];
    expect.soft(s1.付帯, "「通販に関するお問い合わせ」のとき付帯情報の欄が表示される").toBe(true);
    expect.soft(s1.付帯の見出し, "「通販に関するお問い合わせ」のときの付帯情報の欄の見出し").toBe("注文番号");
    expect.soft(s2.付帯, "「ネット買取に関するお問い合わせ」のとき付帯情報の欄が表示される").toBe(true);
    expect.soft(s2.付帯の見出し, "「ネット買取に関するお問い合わせ」のときの付帯情報の欄の見出し").toBe("買取番号");
    expect.soft(s3.詳細, "「店舗でのお買い物・イベント…」のときお問い合わせ詳細の欄が表示される").toBe(true);
    expect.soft(s3.店舗, "「店舗でのお買い物・イベント…」のときお問い合わせ店舗選択の欄が表示される").toBe(true);
    expect.soft(s7.付帯, "「その他のお問い合わせ」のとき付帯情報の欄が表示される").toBe(true);
    expect.soft(s7.付帯の見出し, "「その他のお問い合わせ」のときの付帯情報の欄の見出し").toBe("注文番号または買取番号");
    expect.soft(s1.詳細 || s1.店舗 || s2.詳細 || s2.店舗 || s7.詳細 || s7.店舗, "通販・ネット買取・その他のときに、お問い合わせ詳細・店舗選択の欄が残っている").toBe(false);
  });
});

caseTest("IT-F06-22-007", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  let 選択肢: string[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); });
  await step(3, async () => { 選択肢 = await c.選択肢の表示名(c.お問い合わせ詳細); });
  await expected(async () => { expect.soft(選択肢, "お問い合わせ詳細の選択肢（表示の順）").toEqual([店舗でのお買い物, イベントについて, キャンセル申込]); });
});

caseTest("IT-F06-22-008", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  let 選択肢: string[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); });
  await step(3, async () => { await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(4, async () => { 選択肢 = await c.選択肢の表示名(c.キャンセル理由); });
  await expected(async () => {
    expect.soft(選択肢, "キャンセル理由の選択肢（空の選択肢を除く。表示の順）").toEqual(["都合が悪くなったため", "他のイベントに参加するため", "体調不良のため", "同種の予選等を既に通過したため", "その他"]);
  });
});

caseTest("IT-F06-22-009", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  let 選択中に入力できる = true, その他で入力できる = false;
  await step(1, async () => { await c.開く(); await c.選ぶ(c.件名, 件名[2]); await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(2, async () => { await c.選ぶ(c.キャンセル理由, "都合が悪くなったため"); });
  await step(3, async () => { 選択中に入力できる = await c.入力できるか(c.その他キャンセル理由); });
  await step(4, async () => { await c.選ぶ(c.キャンセル理由, "その他"); その他で入力できる = await c.入力できるか(c.その他キャンセル理由); });
  await expected(async () => {
    expect.soft(選択中に入力できる, "「都合が悪くなったため」の選択中に、その他キャンセル理由が入力できる（非活性でない）").toBe(false);
    expect.soft(その他で入力できる, "「その他」の選択後に、その他キャンセル理由が入力できる").toBe(true);
  });
});

/** 選択肢の中での店舗の位置（無ければ -1） */
const 位置 = (opts: { 値: string }[], s: 使う店舗) => opts.findIndex((o) => o.値 === s.店舗ID);
const 店舗の呼び名 = ["公開営業店10", "公開営業店20", "閉店店舗30", "非公開店舗40"];

/** 010・011: 4店舗（閉店・非公開に当たる既存の店舗が無ければ、手順の前で止める） */
function 四店舗(): 使う店舗[] {
  const four = (["A", "B", "C", "D"] as const).map((k) => 店舗(k));
  if (four.some((s) => !s)) throw new Error("閉店店舗30・非公開店舗40 に当たる既存の店舗が無いので、このケースは確かめられない（シードの注記）");
  const out = four as 使う店舗[];
  note(`4店舗は既存の店舗: ${out.map((s, i) => `${店舗の呼び名[i]}＝「${s.表示}」（表示順 ${s.表示順}）`).join("、")}。登録済み店舗はこの4件だけではないので、ほかの店舗も選択肢に並ぶ`);
  return out;
}

caseTest("IT-F06-22-010", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const [A, B, C, D] = 四店舗();
  const c = new ContactPage(page);
  let opts: { 値: string; 表示: string }[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); });
  await step(3, async () => { await c.選ぶ(c.お問い合わせ詳細, 店舗でのお買い物); });
  await step(4, async () => { opts = (await c.選択肢(c.お問い合わせ店舗)).filter((o) => o.値 !== ""); });
  await expected(async () => {
    expect.soft(位置(opts, A) >= 0, "お問い合わせ店舗選択に公開営業店10がある").toBe(true);
    expect.soft(位置(opts, B) >= 0, "お問い合わせ店舗選択に公開営業店20がある").toBe(true);
    expect.soft(位置(opts, A) < 位置(opts, B), "公開営業店10が公開営業店20より前（表示順の順）").toBe(true);
    expect.soft(位置(opts, C), "お問い合わせ店舗選択での閉店店舗の位置（無い＝-1）").toBe(-1);
    expect.soft(位置(opts, D), "お問い合わせ店舗選択での非公開店舗の位置（無い＝-1）").toBe(-1);
  });
});

caseTest("IT-F06-22-011", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const 店 = 四店舗();
  const c = new ContactPage(page);
  let opts: { 値: string; 表示: string }[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); });
  await step(3, async () => { await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(4, async () => { opts = (await c.選択肢(c.イベント実施店舗)).filter((o) => o.値 !== ""); });
  await expected(async () => {
    店.forEach((s, i) => expect.soft(位置(opts, s) >= 0, `イベント実施店舗に「${店舗の呼び名[i]}」がある`).toBe(true));
    const 表示順の順 = [...店].sort((a, b) => a.表示順 - b.表示順 || Number(a.店舗ID) - Number(b.店舗ID)).map((s) => s.店舗ID);
    const 画面の順 = [...店].sort((a, b) => 位置(opts, a) - 位置(opts, b)).map((s) => s.店舗ID);
    expect.soft(画面の順, "イベント実施店舗での4店舗の並び（店舗ID。表示順の昇順であること）").toEqual(表示順の順);
  });
});

// ---------------------------------------------------------------------------
// 017〜024 確認画面
// ---------------------------------------------------------------------------

caseTest("IT-F06-22-017", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const mail = "confirm-commerce@example.test";
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[0], ...共通の氏名, メール: mail, 内容: "通販確認本文", 付帯: "ORDER-F0622-001" }); });
  await step(3, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面へ遷移した").toBe(true);
    expect.soft(await c.確認画面の値("件名（タイトル）"), "確認画面の件名").toBe(件名[0]);
    expect.soft(await c.確認画面の値("氏名"), "確認画面の氏名").toBe("試験 太郎");
    expect.soft(await c.確認画面の値("電話番号"), "確認画面の電話番号").toBe("03-1234-5678");
    expect.soft(await c.確認画面の値("メールアドレス"), "確認画面のメールアドレス").toBe(mail);
    expect.soft(await c.確認画面の値("内容"), "確認画面の内容").toBe("通販確認本文");
    expect.soft(await c.確認画面の値("注文番号"), "確認画面の注文番号").toBe("ORDER-F0622-001");
  });
});

caseTest("IT-F06-22-018", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[1], ...共通の氏名, メール: "confirm-buy@example.test", 内容: "買取確認本文", 付帯: "BUY-F0622-001" }); });
  await step(3, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面である").toBe(true);
    expect.soft(await c.確認画面の値("買取番号"), "確認画面の買取番号").toBe("BUY-F0622-001");
  });
});

caseTest("IT-F06-22-019", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[2], 詳細: 店舗でのお買い物, 店舗: 店舗A(), ...共通の氏名, メール: "confirm-shop@example.test", 内容: "店舗確認本文" }); });
  await step(3, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面である").toBe(true);
    expect.soft(await c.確認画面の値("お問い合わせ詳細"), "確認画面のお問い合わせ詳細").toBe(店舗でのお買い物);
  });
});

caseTest("IT-F06-22-020", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 店舗A();
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[2], 詳細: 店舗でのお買い物, 店舗: A, ...共通の氏名, メール: "confirm-shop-hidden@example.test", 内容: "店舗非表示確認本文" }); });
  await step(3, async () => { await 確認画面へ(c); });
  await expected(async () => {
    const 項目 = await c.確認画面の項目();
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面である").toBe(true);
    expect.soft(項目.map((r) => r.見出し), "確認画面の項目の見出し（店舗の項目が無いこと）").not.toContain("店舗");
    expect.soft(項目.some((r) => r.値 === A.表示), `確認画面に選んだ店舗「${A.表示}」が値として出ている`).toBe(false);
  });
});

caseTest("IT-F06-22-021", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 店舗A();
  await step(1, async () => { await c.開く(); });
  await step(2, async () => {
    await 入力する(c, {
      件名: 件名[2], 詳細: キャンセル申込, イベント名: "確認イベント", 実施店舗: A, 開催日: "2026/09/15", 開始時間: "10:30",
      キャンセル理由: "その他", その他キャンセル理由: "確認用理由", アンケート: "確認用回答", ...共通の氏名, メール: "confirm-cancel@example.test", 内容: "キャンセル確認本文",
    });
  });
  await step(3, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面である").toBe(true);
    expect.soft(await c.確認画面の値("お問い合わせ詳細"), "確認画面のお問い合わせ詳細").toBe(キャンセル申込);
    expect.soft(await c.確認画面の値("イベント名"), "確認画面のイベント名").toBe("確認イベント");
    expect.soft(await c.確認画面の値("イベント実施店舗"), "確認画面のイベント実施店舗").toBe(A.表示);
    expect.soft(await c.確認画面の値("イベント開催日"), "確認画面の日付（イベント開催日）").toBe("2026/09/15");
    expect.soft(await c.確認画面の値("キャンセル理由"), "確認画面のキャンセル理由").toBe("その他");
    expect.soft(await c.確認画面の値("その他キャンセル理由"), "確認画面のその他キャンセル理由").toBe("確認用理由");
    expect.soft(await c.確認画面の値("アンケート"), "確認画面のアンケート").toBe("確認用回答");
  });
});

caseTest("IT-F06-22-023", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[6], 付帯: "OTHER-F0622-001", ...共通の氏名, メール: "confirm-other@example.test", 内容: "その他確認本文" }); });
  await step(3, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面である").toBe(true);
    expect.soft(await c.確認画面の値("注文番号または買取番号"), "確認画面の注文番号または買取番号").toBe("OTHER-F0622-001");
  });
});

caseTest("IT-F06-22-024", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  let 確認画面だった = false;
  await step(1, async () => { await c.開く(); await 入力する(c, { ...共通の氏名, メール: "confirm-back@example.test", 内容: "戻る確認本文" }); });
  await step(2, async () => { await 確認画面へ(c); 確認画面だった = await c.確認画面か(); });
  await step(3, async () => {
    if (!確認画面だった) throw new Error("「確認画面へ」を押しても確認画面にならなかったので、確認画面の「戻る」を押せない");
    await c.確認画面の戻るを押す();
  });
  await expected(async () => {
    expect.soft(await c.入力画面か(), "お問い合わせ画面（入力画面）へ遷移した").toBe(true);
    expect.soft(await c.確認画面か(), "確認画面のまま").toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 026〜041 送信して保存（DB確認）
// ---------------------------------------------------------------------------

caseTest("IT-F06-22-026", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const mail = 印つきメール("name-max16@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); });
  await 送信まで(c, step, { 入力: 2, 確認: 3, 送信: 4 }, { 姓: "晴".repeat(16), 名: "A".repeat(16), 電話: ["03", "1234", "5678"], メール: mail, 内容: "氏名最大長確認" });
  await step(5, async () => { rows = お問い合わせ(mail); });
  await expected(async () => {
    expect.soft(rows.length, "保存されたお問い合わせの件数（実行の印つきのメールアドレス）").toBe(1);
    expect.soft(rows[0]?.姓, "保存された姓（16文字）").toBe("晴".repeat(16));
    expect.soft(rows[0]?.名, "保存された名（16文字）").toBe("A".repeat(16));
    expect.soft(rows[0]?.内容, "保存された内容").toBe("氏名最大長確認");
  });
});

caseTest("IT-F06-22-031", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const mail = 印つきメール("optional-empty@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); });
  await 送信まで(c, step, { 入力: 2, 確認: 3, 送信: 4 }, { 件名: 件名[0], 姓: "任意", 名: "空欄", 電話: ["03", "1234", "5678"], メール: mail, 内容: "任意項目空欄確認", 付帯: "" });
  await step(5, async () => { rows = お問い合わせ(mail); });
  await expected(async () => {
    expect.soft(rows.length, "保存されたお問い合わせの件数").toBe(1);
    expect.soft(rows[0]?.付帯情報 ?? "", "保存された注文番号（空）").toBe("");
    expect.soft(rows[0]?.内容, "保存された内容").toBe("任意項目空欄確認");
  });
});

caseTest("IT-F06-22-032", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[2], 詳細: キャンセル申込, ...共通の氏名, メール: "cancel-required@example.test", 内容: "キャンセル必須確認" }); });
  await step(3, async () => {
    for (const l of [c.イベント名, c.開催日, c.開始時間, c.アンケート]) await l.fill("");
    for (const [名, l] of [["イベント実施店舗", c.イベント実施店舗], ["キャンセル理由", c.キャンセル理由]] as const) {
      if ((await c.選択肢(l)).some((o) => o.値 === "")) await c.値で選ぶ(l, "");
      else note(`${名}の選択欄に空の選択肢が無いので、初期表示の選択のまま押した`);
    }
    await 確認画面へ(c);
  });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面へ遷移した").toBe(false);
    expect.soft(await c.入力画面か(), "お問い合わせ入力画面に留まっている").toBe(true);
  });
});

caseTest("IT-F06-22-035", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const mail = 印つきメール("save-f0622@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); });
  await 送信まで(c, step, { 入力: 2, 確認: 3, 送信: 4 }, { 件名: 件名[0], 付帯: "ORDER-SAVE-001", 姓: "保存", 名: "確認", 電話: ["03", "1111", "2222"], メール: mail, 内容: "保存確認本文" });
  await step(5, async () => { rows = お問い合わせ(mail); });
  await expected(async () => {
    const r = rows[0];
    expect.soft(rows.length, "保存されたお問い合わせの件数").toBe(1);
    expect.soft(r?.件名, "保存された件名").toBe(件名[0]);
    expect.soft(r?.付帯情報, "保存された注文番号").toBe("ORDER-SAVE-001");
    expect.soft([r?.姓, r?.名], "保存された氏名").toEqual(["保存", "確認"]);
    expect.soft(r?.電話番号, "保存された電話番号（3つの欄をつなげた値）").toBe("0311112222");
    expect.soft(r?.メールアドレス, "保存されたメールアドレス").toBe(mail);
    expect.soft(r?.内容, "保存された内容").toBe("保存確認本文");
  });
});

caseTest("IT-F06-22-036", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 店舗A();
  const mail = 印つきメール("shop-save@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); });
  await 送信まで(c, step, { 入力: 2, 確認: 3, 送信: 4 }, { 件名: 件名[2], 詳細: 店舗でのお買い物, 店舗: A, 姓: "店舗", 名: "保存", 電話: ["03", "1111", "3333"], メール: mail, 内容: "店舗保存本文" });
  await step(5, async () => { rows = お問い合わせ(mail); });
  await expected(async () => {
    expect.soft(rows.length, "保存されたお問い合わせの件数").toBe(1);
    expect.soft(rows[0]?.お問い合わせ詳細, "保存されたお問い合わせ詳細").toBe(店舗でのお買い物);
    expect.soft(rows[0]?.店舗ID, `保存された店舗（公開営業店10＝「${A.表示}」の店舗ID）`).toBe(A.店舗ID);
  });
});

caseTest("IT-F06-22-037", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 店舗A();
  const mail = 印つきメール("cancel-copy@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); await 入力する(c, { 件名: 件名[2], 詳細: キャンセル申込 }); });
  await 送信まで(c, step, { 入力: 2, 確認: 3, 送信: 4 }, {
    イベント名: "転記確認イベント", 実施店舗: A, 開催日: "2026/09/15", 開始時間: "10:30", キャンセル理由: "その他", その他キャンセル理由: "転記確認理由",
    アンケート: "転記確認回答", 姓: "転記", 名: "確認", 電話: ["03", "2222", "3333"], メール: mail, 内容: "キャンセル本文",
  });
  await step(5, async () => { rows = お問い合わせ(mail); });
  note("内容は画面の仕掛けが転記した文で保存されるので、お問い合わせは実行の印つきのメールアドレスだけで探した");
  await expected(async () => {
    const 内容 = rows[0]?.内容 ?? "";
    const 行 = 内容.split(/\r?\n/);
    const ある = (項目: RegExp, 値: string) => 行.some((l) => 項目.test(l) && l.includes(値));
    expect.soft(rows.length, "保存されたお問い合わせの件数").toBe(1);
    expect.soft(ある(/お問い合わせ詳細/, キャンセル申込), "内容に「お問い合わせ詳細」と入力値の行がある").toBe(true);
    expect.soft(ある(/イベント名/, "転記確認イベント"), "内容に「イベント名」と入力値の行がある").toBe(true);
    expect.soft(ある(/実施店舗/, A.表示), "内容に「実施店舗」と入力値の行がある").toBe(true);
    expect.soft(ある(/開催日/, "2026/09/15"), "内容に「開催日」と入力値の行がある").toBe(true);
    expect.soft(ある(/開始時間/, "10:30"), "内容に「開始時間」と入力値の行がある").toBe(true);
    expect.soft(行.some((l) => /キャンセル理由/.test(l) && !/その他キャンセル理由/.test(l) && /その他\s*$/.test(l)), "内容に「キャンセル理由」と入力値（その他）の行がある").toBe(true);
    expect.soft(ある(/その他/, "転記確認理由"), "内容に「その他理由」と入力値の行がある").toBe(true);
    expect.soft(/アンケート[\s\S]*転記確認回答/.test(内容), "内容に「アンケート」の項目名と入力値がある").toBe(true);
  });
});

caseTest("IT-F06-22-038", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 店舗A();
  const mail = 印つきメール("event-clear@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); await 入力する(c, { 件名: 件名[2], 詳細: キャンセル申込 }); });
  await step(2, async () => {
    await 入力する(c, { イベント名: "消去確認イベント", 実施店舗: A, 開催日: "2026/09/15", 開始時間: "10:30", キャンセル理由: "都合が悪くなったため", アンケート: "消去確認回答" });
  });
  await 送信まで(c, step, { 入力: 3, 確認: 4, 送信: 5 }, { 詳細: 店舗でのお買い物, 店舗: A, 姓: "消去", 名: "確認", 電話: ["03", "2222", "4444"], メール: mail, 内容: "通常問い合わせ本文" });
  await step(6, async () => { rows = お問い合わせ(mail); });
  await expected(async () => {
    const 内容 = rows[0]?.内容 ?? "";
    expect.soft(rows.length, "保存されたお問い合わせの件数").toBe(1);
    for (const v of ["消去確認イベント", "2026/09/15", "10:30", "消去確認回答"]) expect.soft(内容.includes(v), `保存された内容に「${v}」が含まれる`).toBe(false);
  });
});

caseTest("IT-F06-22-039", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const A = 会員("A"), B = 会員("B");
  let rows: 保存 = [];
  await step(1, async () => { await 会員としてログインする(page, A.メール, A.パスワード); });
  await step(2, async () => { await c.開く(); });
  await 送信まで(c, step, { 入力: 3, 確認: 4, 送信: 5 }, { 姓: "ログイン", 名: "優先", 電話: ["03", "3333", "4444"], メール: B.メール, 内容: "ログイン会員優先確認" });
  await step(6, async () => { rows = お問い合わせ(B.メール).filter((r) => r.内容 === "ログイン会員優先確認"); });
  await expected(async () => {
    expect.soft(rows.length, "保存されたお問い合わせの件数（会員Bのメールアドレス・内容が一致）").toBe(1);
    expect.soft(rows[0]?.会員ID, "お問い合わせに紐づく会員（ログイン中の会員Aの会員ID）").toBe(A.会員ID);
    expect.soft(rows[0]?.会員ID === B.会員ID, "お問い合わせに会員Bが紐づいている").toBe(false);
  });
});

caseTest("IT-F06-22-041", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  const mail = 印つきメール("no-customer-f0622@example.test");
  let rows: 保存 = [];
  await step(1, async () => { await c.開く(); });
  await 送信まで(c, step, { 入力: 2, 確認: 3, 送信: 4 }, { 姓: "未ログイン", 名: "不一致", 電話: ["03", "3333", "6666"], メール: mail, 内容: "会員不一致確認" });
  await step(5, async () => { rows = お問い合わせ(mail); });
  await expected(async () => {
    expect.soft(rows.length, "保存されたお問い合わせの件数").toBe(1);
    expect.soft(rows[0]?.会員ID ?? null, "お問い合わせに紐づく会員（無い＝空）").toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 046・047 完了画面
// ---------------------------------------------------------------------------

caseTest("IT-F06-22-046", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await 送信まで(c, step, { 入力: 1, 確認: 2, 送信: 3 }, { 姓: "完了", 名: "遷移", 電話: ["03", "5555", "1111"], メール: 印つきメール("complete-f0622@example.test"), 内容: "完了遷移確認本文" }, true);
  await expected(async () => { expect.soft(await c.完了画面か(), `お問い合わせ完了画面へ遷移した（いまの画面 ${c.path}）`).toBe(true); });
});

caseTest("IT-F06-22-047", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await 送信まで(c, step, { 入力: 1, 確認: 2, 送信: 3 }, { 姓: "トップ", 名: "遷移", 電話: ["03", "5555", "2222"], メール: 印つきメール("top-f0622@example.test"), 内容: "トップ遷移確認本文" }, true);
  await step(4, async () => {
    if (!(await c.完了画面か())) throw new Error(`お問い合わせ完了画面にならないので「トップへ戻る」を押せない（${c.path}）`);
    await c.押して遷移する(c.完了画面のトップへ戻る);
  });
  await expected(async () => { expect.soft(c.ECTOPか, `ECTOP画面へ遷移した（いまの画面 ${c.path}）`).toBe(true); });
});

// ---------------------------------------------------------------------------
// 049〜054 イベントのキャンセル申込まわり
// ---------------------------------------------------------------------------

caseTest("IT-F06-22-049", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await 入力する(c, { 件名: 件名[2], ...共通の氏名, メール: 印つきメール("f0622-049-mail@example.test"), 内容: "詳細未選択確認本文" }); });
  await step(3, async () => {
    await c.選択値を空に書き換える(c.お問い合わせ詳細);
    note("開発者ツールで行うのと同じに、お問い合わせ詳細の選ばれている選択肢の値を空に書き換えた");
  });
  await step(4, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面へ遷移した").toBe(false);
    expect.soft(await c.入力画面か(), "お問い合わせ入力画面が表示されている").toBe(true);
    expect.soft(await c.お問い合わせ詳細のエラー.count(), "お問い合わせ詳細の直下のエラーの数").toBeGreaterThan(0);
  });
});

caseTest("IT-F06-22-050", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page, "ja");
  let 見える = false, 文 = "";
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(3, async () => { 見える = await c.キャンセル期限の案内.isVisible(); 文 = (await c.キャンセル期限の案内.innerText().catch(() => "")).replace(/\s+/g, ""); });
  await expected(async () => {
    expect.soft(見える, "キャンセル期限の案内が表示されている").toBe(true);
    expect.soft(文.includes(キャンセル期限の文), `キャンセル期限の案内に「${キャンセル期限の文}」がある`).toBe(true);
  });
});

caseTest("IT-F06-22-051", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page, "ja");
  let 買い物 = true, イベント = true;
  const 文が見える = async () => (await c.キャンセル期限の案内.isVisible()) || (await page.getByText(キャンセル期限の文).filter({ visible: true }).count()) > 0;
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); });
  await step(3, async () => { await c.選ぶ(c.お問い合わせ詳細, 店舗でのお買い物); 買い物 = await 文が見える(); });
  await step(4, async () => { await c.選ぶ(c.お問い合わせ詳細, イベントについて); イベント = await 文が見える(); });
  await expected(async () => {
    expect.soft(買い物, "「店舗でのお買い物について」のときにキャンセル期限の案内が表示されている").toBe(false);
    expect.soft(イベント, "「イベントについて」のときにキャンセル期限の案内が表示されている").toBe(false);
  });
});

/** 052〜054: キャンセル申込の欄（キャンセル理由はケースごと） */
const キャンセルの入力 = (理由: string): 入力 => ({ イベント名: "確認イベント", 実施店舗: 店舗A(), 開催日: "2026/09/15", 開始時間: "10:30", アンケート: "確認用回答", キャンセル理由: 理由 });

caseTest("IT-F06-22-052", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  let r: { 移った: boolean; アラート: string | null } = { 移った: true, アラート: null };
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(3, async () => { await 入力する(c, キャンセルの入力("その他")); });
  await step(4, async () => { await 入力する(c, { その他キャンセル理由: "", ...共通の氏名, メール: 印つきメール("f0622-052-mail@example.test"), 内容: "その他理由未入力確認本文" }); });
  await step(5, async () => { r = await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(r.アラート, "警告のアラート（出なければ null）").not.toBeNull();
    expect.soft(r.移った, "「確認画面へ」で画面が移った（送信された）").toBe(false);
    expect.soft(await c.入力画面か(), "お問い合わせ入力画面に留まっている").toBe(true);
  });
});

caseTest("IT-F06-22-053", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(3, async () => { await 入力する(c, { ...キャンセルの入力("都合が悪くなったため"), ...共通の氏名, メール: 印つきメール("f0622-053-mail@example.test"), 内容: "期限表示確認本文" }); });
  await step(4, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面である").toBe(true);
    expect.soft((await c.確認画面の項目()).map((x) => x.見出し), "確認画面の項目の見出し（「キャンセル期限」があること）").toContain("キャンセル期限");
  });
});

caseTest("IT-F06-22-054", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  const c = new ContactPage(page);
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.選ぶ(c.件名, 件名[2]); await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
  await step(3, async () => { await 入力する(c, キャンセルの入力("都合が悪くなったため")); });
  await step(4, async () => {
    if (await c.入力できるか(c.その他キャンセル理由)) await c.その他キャンセル理由.fill("");
    await 入力する(c, { ...共通の氏名, メール: 印つきメール("f0622-054-mail@example.test"), 内容: "その他理由非表示確認本文" });
  });
  await step(5, async () => { await 確認画面へ(c); });
  await expected(async () => {
    expect.soft(await c.確認画面か(), "お問い合わせ確認画面へ遷移した").toBe(true);
    expect.soft((await c.確認画面の項目()).map((x) => x.見出し), "確認画面の項目の見出し（「その他キャンセル理由」が無いこと）").not.toContain("その他キャンセル理由");
  });
});

// ---------------------------------------------------------------------------
// 055〜058 初期表示（クエリのイベント詳細・未ログイン）
// ---------------------------------------------------------------------------

/** 055〜057: クエリのイベント詳細IDを指定して開き、件名の初期値と、キャンセル申込の欄を読む */
function クエリの初期表示(呼び名: string | null, 番号 = "") {
  return async (ctx: CaseCtx) => {
    const { page, step, expected, notes } = ctx;
    await ログアウト状態である(ctx);
    const c = new ContactPage(page);
    const A = 店舗A();
    const id = 呼び名 ? notes.get(呼び名) : 番号;
    let 件名の初期値 = "";
    let 欄 = { イベント名: "", 開催日: "", 開始時間: "", 実施店舗: "" };
    await step(1, async () => { await c.イベント詳細を指定して開く(id); });
    await step(2, async () => { 件名の初期値 = (await c.選択中(c.件名)).表示; });
    await step(3, async () => { await c.選ぶ(c.件名, 件名[2]); await c.選ぶ(c.お問い合わせ詳細, キャンセル申込); });
    await step(4, async () => {
      欄 = { イベント名: await c.イベント名.inputValue(), 開催日: await c.開催日.inputValue(), 開始時間: await c.開始時間.inputValue(), 実施店舗: (await c.選択中(c.イベント実施店舗)).値 };
    });
    await expected(async () => {
      expect.soft(件名の初期値, "件名の初期値").toBe(件名[0]);
      expect.soft(欄.イベント名, "イベント名（空欄）").toBe("");
      expect.soft(欄.開催日, "開催日（空欄）").toBe("");
      expect.soft(欄.開始時間, "開始時間（空欄）").toBe("");
      expect.soft(欄.実施店舗 === A.店舗ID, `イベント実施店舗に公開営業店10（「${A.表示}」）が選択されている`).toBe(false);
    });
  };
}
caseTest("IT-F06-22-055", クエリの初期表示("〔イベント詳細ID-F0622-055〕"));
caseTest("IT-F06-22-056", クエリの初期表示("〔イベント詳細ID-F0622-056〕"));
caseTest("IT-F06-22-057", クエリの初期表示(null, "6220570"));

caseTest("IT-F06-22-058", async (ctx) => {
  const { page, step, expected } = ctx;
  await ログアウト状態である(ctx);
  await page.context().clearCookies();
  const c = new ContactPage(page);
  let 値: string[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => {
    値 = [await c.姓.inputValue(), await c.名.inputValue(), await c.電話(1).inputValue(), await c.電話(2).inputValue(), await c.電話(3).inputValue(), await c.メール.inputValue()];
  });
  await expected(async () => {
    const 名 = ["氏名(姓)", "氏名(名)", "電話番号(1つ目)", "電話番号(2つ目)", "電話番号(3つ目)", "メールアドレス"];
    名.forEach((n, i) => expect.soft(値[i], `${n}の初期表示（空欄）`).toBe(""));
  });
});
