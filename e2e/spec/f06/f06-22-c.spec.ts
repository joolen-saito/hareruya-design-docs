/**
 * F06-22 お問い合わせ の続き（-c。2026-11-16 に書いた、受付側のメールの宛先 042〜045）。正本: cases/F06-22_test_cases.tsv
 * 件名のマスタ（seeds/f06-22-b.ts の S-F06-22-SUBJECTS）・ショップ基本情報と店舗の受付アドレス（seeds/f06-22-c.ts）は共有の設定。
 * 書き換える前の値を控え、ケースの終わり（件名はこの spec の終わり）に元の値へ戻して確かめる。これらのケースは1本だけで流す（config/solo_cases.tsv）。
 * メール試験設備は開発環境のメールの受け口（lib/mail.ts）で読む。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { mailIds, mailsTo, mailText } from "../../lib/mail";
import { ContactFormPage } from "../../pages/front/f06_22_contact_form";
import { 件名を戻す, mailOf, PW_A } from "../../seeds/f06-22-b";
import { LoginPage } from "../../pages/front/f06_03_login";
import { EventDetailPage } from "../../pages/front/f07_03_event_detail";
import { 店舗 } from "../../seeds/f06-22";
import { お問い合わせ } from "../../db/f06_22";
import { available } from "../../lib/db";
import { メールの会員 } from "../../db/f06_22_c";
import { 一致のメール, 件名059, 入力メール059前半, F0622の試験イベント, ショップ基本情報の受付アドレスをケースの間だけ設定する, 受付の店舗, 受付の店舗の表示, 受付確認の入力メール, 店舗の受付アドレスをケースの間だけ設定する } from "../../seeds/f06-22-c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 開始時0件の補い = "シード表は「DBシードのケース開始処理で一致する既存のお問い合わせを削除」と定めるが、入力用メールアドレスの前半に実行の印を付けた新しいメールアドレスを使い、開始時に0件であることをDBの参照で確かめた";

test.afterAll(async ({ browser }) => {
  test.setTimeout(240_000);
  expect(await 件名を戻す(browser), "共有の設定（お問い合わせ件名のマスタ）を元の値へ戻せた").toBe("");
});

const 通販 = "通販に関するお問い合わせ";
const 買取 = "ネット買取に関するお問い合わせ";
const 店舗イベント = "店舗でのお買い物・イベントに関するお問い合わせ";
const 基本の受付 = "base-contact@example.test";

type 届いた = { 宛先: string; 通数: number; 本文あり: boolean[] };
async function 届いたメール(宛先: string, before: Set<number>, 本文: string): Promise<届いた> {
  const list = await mailsTo(宛先, before);
  const 本文あり: boolean[] = [];
  for (const m of list) 本文あり.push((await mailText(m.id)).includes(本文));
  return { 宛先, 通数: list.length, 本文あり };
}

type 定め = {
  n: string; 件名: string; 詳細?: string; 店舗?: "10" | "20"; 名: string; 電話: [string, string, string]; 内容: string; 付帯情報?: string;
  店舗の受付?: string; 注文番号を空にする?: boolean; 受付側: string;
};

/** 042〜045: お問い合わせを送って、受付側のメールの宛先を見る */
function 受付側のメール(d: 定め) {
  return async ({ page, browser, step, expected }: CaseCtx): Promise<void> => {
    supplement(開始時0件の補い);
    const issue = (m: string) => note(`事前準備: ${m}`);
    // 事前準備（開始時の設定）: ショップ基本情報の受付アドレス・店舗の受付アドレスをケースの間だけ書き換える
    await ショップ基本情報の受付アドレスをケースの間だけ設定する(browser, 基本の受付, issue);
    if (d.店舗 && d.店舗の受付 !== undefined) await 店舗の受付アドレスをケースの間だけ設定する(browser, d.店舗, d.店舗の受付, issue);
    const 店舗の表示 = d.店舗 ? 受付の店舗の表示(d.店舗) : "";
    if (d.店舗) note(`正本の「公開営業店${d.店舗}」は、E2E の店舗（店舗ID ${受付の店舗[d.店舗]}・お問い合わせ画面の表示「${店舗の表示}」）で読み替えた（元からある店舗の受付アドレスは書き換えない）`);
    const c = new ContactFormPage(page);
    const メール = mailOf(受付確認の入力メール[d.n]);
    let 確認画面 = false; let 完了 = false;
    let before = new Set<number>();
    let 結果: 届いた[] = [];
    const 受け口を読む = async () => {
      // 受付側のメールが届くのを待ってから、宛先ごとに読む
      const deadline = Date.now() + 90_000;
      for (;;) {
        結果 = [];
        for (const a of [...new Set([メール, d.受付側, 基本の受付, ...(d.店舗の受付 ? [d.店舗の受付] : [])])]) 結果.push(await 届いたメール(a, before, d.内容));
        if (結果.find((r) => r.宛先 === d.受付側)!.通数 > 0 || Date.now() > deadline) break;
        await page.waitForTimeout(3_000);
      }
    };
    await step(1, async () => {
      await c.開く();
      await c.入力する({ 件名: d.件名, 詳細: d.詳細, 店舗: d.店舗 ? 店舗の表示 : undefined, 付帯情報: d.付帯情報, 姓: "メール", 名: d.名, 電話: d.電話, メール, 内容: d.内容 });
    });
    let n = 2;
    if (d.注文番号を空にする) await step(n++, async () => { await c.付帯情報.fill(""); });
    await step(n++, async () => { 確認画面 = (await c.確認画面へ進む()).確認画面; });
    await step(n++, async () => { before = await mailIds(); if (確認画面) { await c.送信する押下(); 完了 = await c.完了画面である(); } });
    await step(n++, async () => { await 受け口を読む(); });
    note(`入力したメールアドレスは前半に実行の印を付けた ${メール}。受け口に届いたメール（送信のあと）: ${結果.map((r) => `${r.宛先} ${r.通数}通`).join("・")}`);
    await expected(async () => {
      expect.soft(確認画面 && 完了, "確認画面へ進み、送信して完了画面になった").toBe(true);
      const 受付 = 結果.find((r) => r.宛先 === d.受付側)!;
      expect.soft(受付.通数, `受付側のメールが ${d.受付側} に送られた通数`).toBe(1);
      expect.soft(受付.本文あり, `${d.受付側} あてのメールの本文に「${d.内容}」がある`).toEqual([true]);
      if (d.n === "042") {
        const 問い合わせ者 = 結果.find((r) => r.宛先 === メール)!;
        expect.soft(問い合わせ者.通数, `問い合わせ者 ${メール} に送られた通数`).toBe(1);
        expect.soft(問い合わせ者.本文あり, `問い合わせ者あてのメールの本文に「${d.内容}」がある`).toEqual([true]);
      }
    });
  };
}

caseTest("IT-F06-22-042", 受付側のメール({ n: "042", 件名: 店舗イベント, 詳細: "店舗でのお買い物について", 店舗: "10", 名: "店舗", 電話: ["03", "4444", "1111"], 内容: "店舗宛メール本文", 店舗の受付: "store-r10@example.test", 受付側: "store-r10@example.test" }));
caseTest("IT-F06-22-043", 受付側のメール({ n: "043", 件名: 通販, 名: "件名", 電話: ["03", "4444", "2222"], 内容: "件名受付確認本文", 注文番号を空にする: true, 受付側: "subject-commerce@example.test" }));
caseTest("IT-F06-22-044", 受付側のメール({ n: "044", 件名: 店舗イベント, 詳細: "店舗でのお買い物について", 店舗: "20", 名: "店舗代替", 電話: ["03", "4444", "3333"], 内容: "店舗受付代替本文", 店舗の受付: "", 受付側: "subject-event@example.test" }));
caseTest("IT-F06-22-045", 受付側のメール({ n: "045", 件名: 買取, 名: "基本情報", 電話: ["03", "4444", "5555"], 内容: "基本情報受付確認本文", 付帯情報: "BUY-MAIL-001", 受付側: 基本の受付 }));

// ================= 012: 大会詳細の「キャンセル申込み」→ お問い合わせの初期表示 =================
caseTest("IT-F06-22-012", async ({ page, notes, step, expected }) => {
  const l = new LoginPage(page);
  const d = new EventDetailPage(page);
  const c = new ContactFormPage(page);
  let ボタン = 0;
  let 値: Record<string, string> = {};
  await step(1, async () => { await l.ログイン画面を開く(); await l.ログインする(mailOf("member-a"), PW_A); });
  await step(2, async () => { await d.開く(notes.get("〔イベント詳細ID-F0622-共有〕")); });
  await step(3, async () => {
    ボタン = await d.キャンセル申込ボタン.count();
    if (ボタン === 0) { note("大会詳細画面に「キャンセル申込み」のボタンが無かったので押せなかった"); return; }
    await d.押して移る(d.キャンセル申込ボタン.first());
    await page.waitForLoadState("load");
    値 = {
      件名: await c.選ばれている表示名(c.件名), 詳細: await c.選ばれている表示名(c.詳細),
      イベント名: await c.イベント名.inputValue().catch(() => ""), 開催日: await c.開催日.inputValue().catch(() => ""),
      開始時間: await c.開始時間.inputValue().catch(() => ""), 実施店舗: await c.選ばれている表示名(c.イベント実施店舗).catch(() => ""),
    };
  });
  const A = 店舗("A");
  note(`イベント名(日)は実行の印を付けた「${F0622の試験イベント}」で登録した。正本の「公開営業店10」は店舗「${A?.店名 ?? "不明"}」（お問い合わせ画面の表示「${A?.表示 ?? "不明"}」）で読み替えた。開催日は日付の入力欄の値（年-月-日の形）を「/」区切りに直して比べた。読んだ初期表示: ${JSON.stringify(値)}`);
  await expected(async () => {
    expect.soft(ボタン, "大会詳細画面の「キャンセル申込み」のボタン").toBeGreaterThan(0);
    expect.soft(new URL(page.url()).pathname, "遷移した画面（お問い合わせ画面）").toMatch(/\/contact$/);
    expect.soft(値.件名 ?? "", "件名の初期表示").toBe(店舗イベント);
    expect.soft(値.詳細 ?? "", "お問い合わせ詳細の初期表示").toBe("イベントのキャンセル申込");
    expect.soft(値.イベント名 ?? "", "イベント名の初期表示").toBe(F0622の試験イベント);
    expect.soft((値.開催日 ?? "").replace(/-/g, "/"), "開催日の初期表示").toBe("2026/09/15");
    expect.soft(値.開始時間 ?? "", "開始時間の初期表示").toBe("10:30");
    expect.soft(値.実施店舗 ?? "", "実施店舗の初期表示").toBe(A?.表示 ?? "公開営業店10");
  });
});

// ================= 040: 同じメールアドレスの会員が3件あるとき、未削除の本会員に紐づく =================
caseTest("IT-F06-22-040", async ({ page, notes, step, expected }) => {
  supplement(開始時0件の補い);
  const c = new ContactFormPage(page);
  const メール = 一致のメール();
  let 送れた = false;
  let 記録 = [] as ReturnType<typeof お問い合わせ>;
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.入力する({ 姓: "未ログイン", 名: "一致", 電話: ["03", "3333", "5555"], メール, 内容: "会員一致確認" }); });
  await step(3, async () => { 送れた = (await c.確認画面へ進む()).確認画面; });
  await step(4, async () => { if (送れた) { await c.送信する押下(); } });
  await step(5, async () => { 記録 = available ? お問い合わせ(メール) : []; });
  const 会員 = メールの会員(メール);
  note(`同じメールアドレス ${メール} の会員は ${会員.length} 件（うち削除済み ${会員.filter((m) => m.削除済み).length} 件）。一致本会員の会員ID ${notes.get("〔会員ID-F0622-共有C〕")}・一致仮会員 ${notes.get("〔会員ID-F0622-共有D〕")}・一致削除会員 ${notes.get("〔会員ID-F0622-共有E〕")}`);
  await expected(async () => {
    expect.soft(送れた, "確認画面へ進んだ").toBe(true);
    expect.soft(記録.length, "保存されたお問い合わせの件数").toBe(1);
    expect.soft(記録[0]?.会員ID, "保存されたお問い合わせに、メールアドレスが一致する未削除の本会員「一致本会員」が紐づく").toBe(notes.get("〔会員ID-F0622-共有C〕"));
  });
});

// ================= 059: 件名の受付アドレスが空のとき、店舗の受付アドレスに送られ、ショップ基本情報には送られない =================
caseTest("IT-F06-22-059", async ({ page, browser, step, expected }) => {
  supplement(開始時0件の補い);
  const issue = (m: string) => note(`事前準備: ${m}`);
  // 事前準備（開始時の設定）: ショップ基本情報の受付アドレスと、店舗（公開営業店10の役）の受付アドレスをケースの間だけ書き換える。件名の追加はシード（S-F06-22-CBSUBJ-059）
  await ショップ基本情報の受付アドレスをケースの間だけ設定する(browser, 基本の受付, issue);
  await 店舗の受付アドレスをケースの間だけ設定する(browser, "10", "store-r10@example.test", issue);
  const 店舗の表示 = 受付の店舗の表示("10");
  note(`正本の「公開営業店10」は、E2E の店舗（店舗ID ${受付の店舗["10"]}・お問い合わせ画面の表示「${店舗の表示}」）で読み替えた（元からある店舗の受付アドレスは書き換えない）。件名「F0622-CB059-店舗問い合わせ」は、実行の印つきの「${件名059}」で足した`);
  const c = new ContactFormPage(page);
  const メール = mailOf(入力メール059前半);
  const 内容 = "F0622-CB059-本文";
  let 確認画面 = false; let 完了 = false;
  let before = new Set<number>();
  let 店舗側: 届いた = { 宛先: "", 通数: 0, 本文あり: [] };
  let 基本側: 届いた = { 宛先: "", 通数: 0, 本文あり: [] };
  await step(1, async () => {
    await c.開く();
    await c.入力する({ 件名: 件名059, 店舗: 店舗の表示, 姓: "組合せ", 名: "F0622-CB059-名", 電話: ["03", "4444", "5959"], メール, 内容 });
  });
  await step(2, async () => { 確認画面 = (await c.確認画面へ進む()).確認画面; });
  await step(3, async () => { before = await mailIds(); if (確認画面) { await c.送信する押下(); 完了 = await c.完了画面である(); } });
  await step(4, async () => {
    const deadline = Date.now() + 90_000;
    for (;;) {
      店舗側 = await 届いたメール("store-r10@example.test", before, 内容);
      基本側 = await 届いたメール(基本の受付, before, 内容);
      if (店舗側.通数 > 0 || Date.now() > deadline) break;
      await page.waitForTimeout(3_000);
    }
    // 基本情報側に届くとしたら、店舗側と同じころ。念のため少し待って読み直す
    await page.waitForTimeout(5_000);
    基本側 = await 届いたメール(基本の受付, before, 内容);
  });
  note(`受け口に届いたメール（送信のあと）: store-r10@example.test ${店舗側.通数}通・${基本の受付} ${基本側.通数}通`);
  await expected(async () => {
    expect.soft(確認画面 && 完了, "確認画面へ進み、送信して完了画面になった").toBe(true);
    expect.soft(店舗側.通数, "店舗の受付アドレス store-r10@example.test に送られた通数").toBe(1);
    expect.soft(店舗側.本文あり, "店舗の受付アドレスあてのメールの本文に「F0622-CB059-本文」がある").toEqual([true]);
    expect.soft(基本側.本文あり.filter(Boolean).length, "ショップ基本情報の受付アドレス base-contact@example.test に「F0622-CB059-本文」のメールは送られない").toBe(0);
  });
});
