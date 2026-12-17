/**
 * A15-18 デッキ更新インポート（PUT /api/deck/import/{デッキID}）の結果が画面へ届くこと（039: 大会デッキ登録編集のマイデッキ取得・040: 管理画面のデッキ編集）。
 * 正本: cases/A15-18_test_cases.tsv。「ブラウザの開発者ツールで要求を送り、Network で応答を見る」の代わりに、試験ブラウザから API へ要求を送り、応答を読む（A15-10 033・034 と同じ）。
 * マスタ・会員・更新前デッキ・イベントはシード seeds/a15-18-ae.ts が作る（名前の決まった印・実行の印はケースの「正本の外の補い」に出す）。
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { デッキ編集画面 } from "../../pages/admin/m15_05_deck_edit";
import { インポート要求, ログインする, 応答, 更新インポートする } from "../../pages/api/a15_18_deck_update_import";
import { DeckEntryEditPage } from "../../pages/front/f06_16_deck_entry_k";
import { AE会員の定め, 名, 大会名, 大会名の正本 } from "../../seeds/a15-18-ae";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 名前の補い = () => supplement(`正本のマスタの名前には決まった印を付けた: フォーマット「A15-18連携形式」=「${名.形式}」、アーキタイプ「A15-18連携型甲」=「${名.型甲}」・「A15-18連携型乙」=「${名.型乙}」、カード「A15-18連携カード旧」=「${名.カード旧}」・「A15-18連携カードA」=「${名.カードA}」・「A15-18連携カードB」=「${名.カードB}」。会員のメールアドレスには実行の印を付けた`);
const 開発者ツールの代わり = "開発者ツールの代わりに、試験ブラウザからデッキ更新インポート API（PUT /api/deck/import/{デッキの識別子}）へ要求を送り、応答の HTTP ステータスと本文（JSON）を読んだ。会員の有効なトークンは、シード表の「テスト用認証データ作成機構で発行」の代わりに、ログインの API で受け取った（値は記録しない）";
const 番号 = (ctx: CaseCtx, 呼び名: string): string => ctx.notes.get(呼び名);
const 要点 = (r: 応答): string => `応答 HTTP ${r.ステータス}・結果コード ${JSON.stringify(r.json?.code)}・結果メッセージ ${JSON.stringify(r.json?.message)}`;
const 空白をそろえる = (s: string) => s.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join(" / ");

/** S-A15-18-AE-REQ-039・040 の更新内容（公開区分3・カードリスト3行） */
function 更新内容(ctx: CaseCtx, デッキ名: string): インポート要求 {
  return {
    フォーマット: 番号(ctx, "〔フォーマットID-A1518-共有〕"), アーキタイプ: 番号(ctx, "〔アーキタイプID-A1518-共有A〕"), デッキ名, 公開区分: "3",
    カードリスト: [`2 ${名.カードA}`, "サイドボード", `1 ${名.カードB}`],
  };
}

async function 更新を送る(ctx: CaseCtx, 呼び名: string, デッキID: string, 要求: インポート要求): Promise<応答> {
  supplement(開発者ツールの代わり);
  const 定め = AE会員の定め[呼び名];
  const { token, 応答: ログイン } = await ログインする(ctx.page, 定め.メール, 定め.パスワード);
  note(`ログイン: POST /api/user/login・応答 HTTP ${ログイン.ステータス}`);
  if (!token) throw new Error(`ログインの API がトークンを返さない（HTTP ${ログイン.ステータス} ${ログイン.本文}）`);
  const r = await 更新インポートする(ctx.page, token, デッキID, 要求);
  note(`PUT /api/deck/import/${デッキID}（jwt-token 付き）・要求 ${JSON.stringify(要求)}・${要点(r)}・本文 ${r.本文.slice(0, 300)}`);
  return r;
}

caseTest("IT-A15-18-039", async (ctx) => {
  const { page, step, expected } = ctx;
  名前の補い();
  supplement(`イベント「${大会名の正本}」は「${大会名()}」（実行の印つき）。店舗は大会デッキ登録（F06-16）の共有の店舗で読み替えた（店舗は作らない決まり）`);
  const 定め = AE会員の定め["AE001"];
  const 詳細ID = 番号(ctx, "〔イベント詳細ID-A1518-AE001〕");
  const デッキID = 番号(ctx, "〔デッキID-A1518-AE001〕");
  const e = new DeckEntryEditPage(page);
  type 行 = { フォーマット: string; デッキ名: string };
  let 前: 行[] = [], 後: 行[] = [];
  let 前メイン = "", メイン = "", サイド = "";
  let r!: 応答;
  const 取得ポップアップを開く = async (when: string): Promise<行[]> => {
    await e.マイデッキ画面を開く();
    await e.ポップアップでフォーマットを選ぶ(名.形式);
    const rows = (await e.見えているマイデッキ()).map((x) => ({ フォーマット: x.フォーマット, デッキ名: x.デッキ名 }));
    note(`${when}: マイデッキ取得用ポップアップ（フォーマット「${名.形式}」）の表示 ${JSON.stringify(rows)}`);
    return rows;
  };
  await step(1, async () => {
    await e.ログインする(定め.メール, 定め.パスワード);
    const st = await e.開く(詳細ID);
    note(`大会デッキ登録編集画面（イベント詳細ID ${詳細ID}）の応答 ${st}`);
    expect(st, "大会デッキ登録編集画面の応答").toBeLessThan(400);
  });
  await step(2, async () => {
    前 = await 取得ポップアップを開く("手順2");
    await e.マイデッキを選ぶ("A15-18旧デッキ-001");
    前メイン = 空白をそろえる(await e.メインボード.inputValue());
    note(`手順2: 「A15-18旧デッキ-001」を選んだあとのメインボード「${前メイン}」`);
    expect.soft(前メイン, "手順2: 選んだ更新前デッキのメインボードが「1 A15-18連携カード旧」").toBe(`1 ${名.カード旧}`);
  });
  await step(3, async () => {
    const st = await e.開く(詳細ID);
    expect(st, "大会デッキ登録編集画面（開き直し）の応答").toBeLessThan(400);
  });
  await step(4, async () => { note("ブラウザの開発者ツールを開く操作は、試験ブラウザから要求を送る手順5・6に含めた"); });
  await step(5, async () => { r = await 更新を送る(ctx, "AE001", デッキID, 更新内容(ctx, "A15-18新デッキ-001")); });
  await step(6, async () => {
    note(`手順6: ${要点(r)}`);
    expect.soft(r.ステータス, "手順6: 応答の HTTP ステータス").toBe(200);
    note(`手順6: 処理結果メッセージは正本「Deck update success by import」に対し、実装は ${JSON.stringify(r.json?.message)}（期待結果には含まれない。デッキビルダー API の文言が日本語になる件は ECCUBE_HARERUYA-4245。A15-10 034 と同じ扱い）`);
    if (r.json?.message !== "Deck update success by import") supplement("手順の処理結果メッセージ（期待結果に含まれない）は、実装が日本語の文言を返すため一致しない（ECCUBE_HARERUYA-4245）。期待結果の確かめはデッキの表示で行った");
  });
  await step(7, async () => {
    const st = await e.開く(詳細ID);
    expect(st, "大会デッキ登録編集画面（開き直し）の応答").toBeLessThan(400);
    後 = await 取得ポップアップを開く("手順7");
  });
  await step(8, async () => { await e.マイデッキを選ぶ("A15-18新デッキ-001"); });
  await step(9, async () => {
    メイン = 空白をそろえる(await e.メインボード.inputValue());
    サイド = 空白をそろえる(await e.サイドボード.inputValue());
    note(`手順9: 入力欄 メインボード「${メイン}」・サイドボード「${サイド}」`);
  });
  await expected(async () => {
    expect.soft(後.some((x) => x.デッキ名 === "A15-18新デッキ-001" && x.フォーマット === 名.形式), "ポップアップにフォーマット「A15-18連携形式」・デッキ名「A15-18新デッキ-001」のデッキが表示される").toBe(true);
    expect.soft(後.some((x) => x.デッキ名 === "A15-18旧デッキ-001"), "ポップアップに「A15-18旧デッキ-001」は表示されない").toBe(false);
    expect.soft(メイン, "選んだデッキのメインボードが「2 A15-18連携カードA」の1行だけ").toBe(`2 ${名.カードA}`);
    expect.soft(サイド, "選んだデッキのサイドボードが「1 A15-18連携カードB」").toBe(`1 ${名.カードB}`);
  });
});

caseTest("IT-A15-18-040", async (ctx) => {
  const { page, step, expected } = ctx;
  名前の補い();
  supplement("管理画面のログインID「ae1518admin」は作らず、共有の初期の管理者（システム管理者）で読み替えた");
  const デッキID = 番号(ctx, "〔デッキID-A1518-AE002〕");
  const 画面 = new デッキ編集画面(page);
  type 表示 = { デッキ名: string; フォーマット: string[]; アーキタイプ: string[]; 公開状態: string[]; メイン: string; サイド: string };
  const 読む = async (when: string): Promise<表示> => {
    await page.goto(adminUrl(`/deck/${デッキID}/edit`));
    await 画面.読み込みを待つ();
    const v: 表示 = {
      デッキ名: await 画面.デッキ名.inputValue(), フォーマット: await 画面.選択中(画面.フォーマット), アーキタイプ: await 画面.選択中(画面.アーキタイプ),
      公開状態: await 画面.選択中(画面.公開状態), メイン: 空白をそろえる(await 画面.メイン.inputValue()), サイド: 空白をそろえる(await 画面.サイド.inputValue()),
    };
    note(`${when}のデッキ編集画面（デッキID ${デッキID}）: ${JSON.stringify(v)}`);
    return v;
  };
  let 前!: 表示, 後!: 表示, r!: 応答;
  await step(1, async () => { await loginAdmin(page, SETUP_ADMIN); });
  await step(2, async () => { 前 = await 読む("手順2（更新前）"); });
  await step(3, async () => { note("ブラウザの開発者ツールを開く操作は、試験ブラウザから要求を送る手順4・5に含めた"); });
  await step(4, async () => { r = await 更新を送る(ctx, "AE002", デッキID, 更新内容(ctx, "A15-18新デッキ-002")); });
  await step(5, async () => {
    note(`手順5: ${要点(r)}`);
    expect.soft(r.ステータス, "手順5: 応答の HTTP ステータス").toBe(200);
    note(`手順5: 処理結果メッセージは正本「Deck update success by import」に対し、実装は ${JSON.stringify(r.json?.message)}（期待結果には含まれない。デッキビルダー API の文言が日本語になる件は ECCUBE_HARERUYA-4245。A15-10 034 と同じ扱い）`);
    if (r.json?.message !== "Deck update success by import") supplement("手順の処理結果メッセージ（期待結果に含まれない）は、実装が日本語の文言を返すため一致しない（ECCUBE_HARERUYA-4245）。期待結果の確かめはデッキの表示で行った");
  });
  await step(6, async () => { 後 = await 読む("手順6（更新後）"); });
  await expected(async () => {
    expect.soft(前.デッキ名, "更新前のデッキ名").toBe("A15-18旧デッキ-002");
    expect.soft(前.アーキタイプ, "更新前のアーキタイプ").toEqual([名.型乙]);
    expect.soft(前.公開状態, "更新前の公開状態").toEqual(["非公開"]);
    expect.soft(前.メイン, "更新前のメインボード").toBe(`1 ${名.カード旧}`);
    expect.soft(後.デッキ名, "更新後のデッキ名").toBe("A15-18新デッキ-002");
    expect.soft(後.フォーマット, "更新後のフォーマット").toEqual([名.形式]);
    expect.soft(後.アーキタイプ, "更新後のアーキタイプ").toEqual([名.型甲]);
    expect.soft(後.公開状態, "更新後の公開状態").toEqual(["限定公開"]);
    expect.soft(後.メイン, "更新後のメインボードが「2 A15-18連携カードA」の1行だけ").toBe(`2 ${名.カードA}`);
    expect.soft(後.サイド, "更新後のサイドボード").toBe(`1 ${名.カードB}`);
  });
});
