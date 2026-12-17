/**
 * A15-09 デッキ情報登録（デッキビルダーの API の POST /api/deck）のシード。正本: cases/A15-09_seed_data.tsv
 *
 * 作り方は A15-10 と同じ型（A15-18 の部品を使う。A15-10・A15-18 のファイルは変えない）:
 * - 所有者（顧客・プレイヤー）は、フロントの新規会員登録（選手あり）で作る（メールは @ の前に実行の印）。トークンは、ケースの中でログインの API から受け取る（署名鍵は使わない）。
 * - フォーマット・カード・アーキタイプ・キャンペーンタグは、A15-18 のシード（S-A15-18-FORMATS・CARDS・SCOPES・RELATED）を先に作り（あれば使う）、その番号を A1509 の呼び名に写す。
 *   カードは A15-18 の6件（A〜F）しか無いので、A1509 のカードGは A15-18 のカードA（代表カード画像があるカード）を使う（カードB〜Gは互いに別のカードになる）。
 * - 公開範囲ID 1〜3・配置ボードID 1〜3・ユーザー作成デッキの種別は、マスタに登録済みであることを確かめるだけ（書き換えない）。
 *   公開範囲ID 4・配置ボードID 7・未登録のカード番号（15999018・15999039・15999041）は、シード表では「あれば削除」だが、数えて 0 件であることを確かめ、あれば止める（消さない）。
 * - 署名方式・署名シークレットは共有の設定なので書き換えない。
 *
 * 後半（「ここから」以降）は spec/a15/a15-09.spec.ts の 010・020・024〜038・043〜063 のシード（2026-11 の取り込みで足した）。
 * - レギュレーションのシード（フォーマットの枚数・統率・ハイランダー、カードの特殊タイプ・リーガリティ、アーキタイプのフォーマット、特殊制限の枚数）は、
 *   シード表の文を表にした seeds/a15-09_data.ts のとおりに、管理画面で「あれば使い、無ければ作る」。
 * - カード画像は、シード表の「カード画像IDを DB へ直接設定する」の代わりに、カード登録CSV の画像URL(英語)で取り込む（035B・036・037A・037B は特殊タイプ・リーガリティを付けない）。
 * - アーキタイプの代表画像（シード表の「DB へ直接設定する」）は、E2E が作ったアーキタイプの行にだけ lib/db_write.ts で書く。
 * - プレイヤーが存在しない顧客（010）は、E2E が作った試験会員の選手を「削除済み」にして作る（ケースの中。トークン受け取りのあと）。
 */
import {
  カード番号の数, 公開範囲の数, 配置ボードの数,
} from "../db/a15_09";
import { アーキタイプの番号, 参照マスタの不足 } from "../db/a15_18";
import {
  アーキタイプの代表画像を設定する, アーキタイプの番号 as A1517のアーキタイプの番号, カードの画像の番号一覧, カードの番号, フォーマットを探す, 特殊制限の数,
} from "../db/a15_09";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { フォーマットを枚数つきで登録する, 特殊制限を登録する } from "../pages/admin/a15_09_setup";
import { カードを登録する } from "../pages/admin/m14_card";
import { アーキタイプを新規登録する, カードをCSVで登録する } from "../pages/admin/a15_17_setup";
import { 規定シードの定め, 規定シードの定め表 } from "./a15-09_data";
import { A1501のメール, 会員を作る, 印の注記 } from "./a15-01";
import "./a15-18";

const 注 = (s: SeedCtx, m: string) => reportSeedIssue(s.seed.シードID, m);

/** 所有者の会員（メールは実行の印つき） */
export const 所有者の定め = { メール: A1501のメール("a1509-owner@example.test"), パスワード: "ItA1509-Pass-A1!" };

defineSeed("S-A15-09-ENV", async (ctx) => {
  注(ctx, "署名方式・署名シークレット・API の疎通は共有の環境の設定で、書き換えない。トークンはログインの API で受け取る。DB は参照だけ");
});

defineSeed("S-A15-09-PLAYER", async (ctx) => {
  await 会員を作る(ctx, { メール: "a1509-owner@example.test", パスワード: 所有者の定め.パスワード, 名: "デッキ登録所有者", 選手: true, 呼び名: "共有", 機能: "A1509", 会員IDの名: "顧客ID", デッキユーザーIDを控える: false });
  注(ctx, `${印の注記}。トークンは、シード表の「テスト用認証データ作成機構で発行」の代わりに、ケースの中でログインの API を呼んで受け取る（署名鍵は使わない）`);
});

defineSeed("S-A15-09-MASTER", { needs: ["S-A15-18-FORMATS", "S-A15-18-CARDS", "S-A15-18-SCOPES", "S-A15-18-RELATED"] }, async (ctx) => {
  const { notes } = ctx;
  notes.set("〔フォーマットID-A1509-共有〕", notes.get("〔フォーマットID-A1518-共有B〕"));
  notes.set("〔アーキタイプID-A1509-共有〕", notes.get("〔アーキタイプID-A1518-共有〕"));
  const 写し: [string, string][] = [["A", "A"], ["B", "B"], ["C", "C"], ["D", "D"], ["E", "E"], ["F", "F"], ["G", "A"]];
  for (const [k, 元] of 写し) notes.set(`〔カードID-A1509-共有${k}〕`, notes.get(`〔カードID-A1518-共有${元}〕`));
  notes.set("〔キャンペーンタグID-A1509-共有A〕", notes.get("〔キャンペーンタグID-A1518-共有A〕"));
  notes.set("〔キャンペーンタグID-A1509-共有B〕", notes.get("〔キャンペーンタグID-A1518-共有B〕"));
  const 不足 = 参照マスタの不足();
  if (不足.length) throw new Error(`登録済みのはずのマスタが足りない（${不足.join("、")}）。書き換えずに止める`);
  if (!アーキタイプの番号("結合試験アーキタイプ", notes.get("〔フォーマットID-A1509-共有〕"))) throw new Error("アーキタイプ「結合試験アーキタイプ」が見つからない");
  if (公開範囲の数("4") !== 0) throw new Error("公開範囲ID 4 が登録されている（シード表は未登録。ほかの方の行かもしれないので消さずに止める）");
  if (配置ボードの数("7") !== 0) throw new Error("配置ボードID 7 が登録されている（シード表は未登録。ほかの方の行かもしれないので消さずに止める）");
  注(ctx, "フォーマット・カード・アーキタイプ・キャンペーンタグは A15-18 のシードが作った（または既にある）ものを使った（フォーマット=「結合試験フォーマット」、カードA〜F=A15-18 のカードA〜F、カードGはカードAを使い回し、キャンペーンタグ=結合試験キャンペーンA・B。カード画像ID 15932の代わりにカードAの画像）。公開範囲ID 1〜3・配置ボードID 1〜3・ユーザー作成デッキの種別は有ることを DB で確かめ、公開範囲ID 4・配置ボードID 7 は無いことを数えた（消さない）");
});

/** 入力値の取り決め（投入するデータは無い。要求の中身は、ケースの中で（番号は控えた番号で）作る） */
for (const id of ["S-A15-09-FULL-001", "S-A15-09-FULL-002", "S-A15-09-BOARDS-003", "S-A15-09-CAMPAIGN-004", "S-A15-09-MINIMAL-005", "S-A15-09-SCOPE-006", "S-A15-09-SCOPE-007",
  "S-A15-09-FULL-008", "S-A15-09-FULL-009", "S-A15-09-MAXCOUNT-040", "S-A15-09-REPEAT-042"]) {
  defineSeed(id, async (ctx) => { 注(ctx, "入力値の取り決めで、投入するデータは無い。要求の中身は、ケースの中で（番号は控えた番号で）作る"); });
}

/** あれば削除する未登録の番号は、数えて 0 件であることを確かめ、あれば止める（消さない） */
defineSeed("S-A15-09-SCOPE-013", async (ctx) => {
  if (公開範囲の数("4") !== 0) throw new Error("公開範囲ID 4 が登録されている（消さずに止める）");
  注(ctx, "公開範囲ID 4 が 0 件であることを DB で数えて確かめた（あれば止める。消さない）。要求の中身はケースの中で作る");
});
defineSeed("S-A15-09-CARD-014", async (ctx) => {
  if (配置ボードの数("7") !== 0) throw new Error("配置ボードID 7 が登録されている（消さずに止める）");
  注(ctx, "配置ボードID 7 が 0 件であることを DB で数えて確かめた（あれば止める。消さない）。カードID 15911 は控えた番号（カードB）に読み替える");
});
for (const [id, n] of [["S-A15-09-VALIDATION-018", "15999018"], ["S-A15-09-MIXED-039", "15999039"], ["S-A15-09-AUTHORDER-041", "15999041"]] as const) {
  defineSeed(id, async (ctx) => {
    if (カード番号の数(n) !== 0) throw new Error(`カードID ${n} が登録されている（消さずに止める）`);
    注(ctx, `カードID ${n} が 0 件であることを DB で数えて確かめた（あれば止める。消さない）。要求の中身はケースの中で作る`);
  });
}

// ---- ここから: spec/a15/a15-09.spec.ts の 010・020・024〜038・043〜063 のシード ----

/** ケースで使う会員のメールアドレス（実行の印つき）とパスワード（「共有」は S-A15-09-PLAYER の所有者） */
export const 会員の定め: Record<string, { メール: string; パスワード: string }> = { 共有: 所有者の定め };
function 会員の定めに足す(番号: string, メール: string, パスワード: string): void { 会員の定め[番号] = { メール: A1501のメール(メール), パスワード }; }

async function フォーマットを用意する({ browser, seed }: SeedCtx, v: { 日: string; 英: string; 並び順: string; コード: string; 統率: boolean; ハイランダー: boolean; メイン?: [number, number]; サイド?: [number, number] }): Promise<string> {
  const 既存 = フォーマットを探す(v.日);
  if (既存) {
    if (既存.統率を使う !== v.統率) throw new Error(`${seed.シードID}: フォーマット「${v.日}」が既にあるが、統率でカードを使用する設定がシード表と違う（${既存.統率を使う}）。書き換えずに止める`);
    reportSeedIssue(seed.シードID, `フォーマット「${v.日}」は登録済みで、統率でカードを使用する設定=${v.統率 ? "有効" : "無効"}であることを確かめて使った`);
    return 既存.番号;
  }
  let 番号 = "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    番号 = await フォーマットを枚数つきで登録する(page, { 名日: v.日, 名英: v.英, 並び順: v.並び順, コード: v.コード, 統率を使う: v.統率, ハイランダー: v.ハイランダー, メイン: v.メイン, サイド: v.サイド }, (m) => reportSeedIssue(seed.シードID, m));
  });
  return 番号;
}

async function CSVのカードを用意する({ browser, seed }: SeedCtx, 行: { 日: string; 英: string }[], ファイル名: string): Promise<void> {
  const 無い = 行.filter((c) => カードの番号(c.日) === null);
  if (!無い.length) { reportSeedIssue(seed.シードID, `カード「${行.map((c) => c.日).join("」「")}」は登録済みなので、そのまま使った`); return; }
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await カードをCSVで登録する(page, 無い, ファイル名, `${seed.シードID}: カード登録CSV`, (m) => reportSeedIssue(seed.シードID, m));
  });
}

function 番号を必ず読む(seed: string, 名: string): string {
  const id = カードの番号(名);
  if (id === null) throw new Error(`${seed}: カード「${名}」を登録したが、見つからない`);
  return id;
}

// --- 010: プレイヤーが存在しない顧客（E2E の試験会員。選手の削除はケースの中） ---

会員の定めに足す("010", "it-a1509-noplayer@example.test", "ItA1509-Pass010");
defineSeed("S-A15-09-NO-PLAYER-010", async (ctx) => {
  await 会員を作る(ctx, { メール: "it-a1509-noplayer@example.test", パスワード: "ItA1509-Pass010", 名: "A1509N", 選手: true, 呼び名: "010", 機能: "A1509", 呼び名を控えない: true });
  reportSeedIssue(ctx.seed.シードID, `${印の注記}。シード表の「顧客ID 15999010・プレイヤーなし」は、固定の顧客IDを作れないため、E2E が作った試験会員にし、ケースの中で、その会員の選手を削除済みにして（lib/db_write.ts・E2E の試験会員の選手だけ）「プレイヤーが存在しない顧客」を作る`);
});

// --- レギュレーション（フォーマット・カード・アーキタイプ・特殊制限。ケース専用） ---

async function 規定を作る(ctx: SeedCtx, 定め: 規定シードの定め): Promise<void> {
  const { browser, notes, seed } = ctx;
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const num = seed.シードID.replace(/^S-A15-09-/, "");
  const 型の番号 = new Map<string, string>();
  for (const t of 定め.型) {
    const id = await フォーマットを用意する(ctx, { 日: t.日, 英: t.英, 並び順: t.並び順, コード: `A1509F${t.並び順}`, 統率: t.統率, ハイランダー: t.ハイランダー, メイン: t.メイン, サイド: t.サイド });
    型の番号.set(t.日, id);
    notes.set(t.呼び名, id);
  }
  // 画像つきのカード（カード登録CSV）
  await CSVのカードを用意する(ctx, 定め.カード.filter((c) => c.画像), `a1509_${num.toLowerCase()}.csv`);
  for (const c of 定め.カード.filter((x) => !x.画像)) {
    if (カードの番号(c.日) !== null) { issue(`カード「${c.日}」は登録済みなので、そのまま使った`); continue; }
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      await カードを登録する(page, { カード名日: c.日, カード名英: c.英, 点数で見たマナ: "0", 特殊タイプ: c.特殊タイプ, リーガリティ: c.リーガリティ, 詳細: false }, `${seed.シードID}: ${c.日}`, issue);
    });
  }
  for (const c of 定め.カード) notes.set(c.呼び名, 番号を必ず読む(seed.シードID, c.日));
  if (定め.カード.some((c) => c.画像)) issue(`画像つきのカード（${定め.カード.filter((c) => c.画像).map((c) => c.日).join("・")}）は、カード登録CSVの画像URL(英語)で取り込んだため、特殊タイプ・リーガリティを付けていない（シード表の「カード画像IDを DB へ直接設定する」の代わり。画像の確かめには関わらない）`);
  for (const a of 定め.アーキタイプ) {
    const 型 = 型の番号.get(a.フォーマット);
    if (!型) throw new Error(`${seed.シードID}: アーキタイプ「${a.日}」のフォーマット「${a.フォーマット}」が、このシードのフォーマットに無い`);
    if (A1517のアーキタイプの番号(a.日, 型) === null) {
      await withAdminSession(browser, SETUP_ADMIN, async (page) => { await アーキタイプを新規登録する(page, { 名日: a.日, 名英: a.英, フォーマット番号: 型 }, issue); });
    }
    const id = A1517のアーキタイプの番号(a.日, 型);
    if (!id) throw new Error(`${seed.シードID}: アーキタイプ「${a.日}」が登録後に見つからない`);
    notes.set(a.呼び名, id);
  }
  for (const s of 定め.特殊制限) {
    const カード = notes.get(s.カード);
    if (特殊制限の数(カード) > 0) { issue(`カード ${カード} の特殊制限は登録済みなので、そのまま使った`); continue; }
    await withAdminSession(browser, SETUP_ADMIN, async (page) => { await 特殊制限を登録する(page, { カード番号: カード, 枚数: s.枚数, 並び順: `9${num.slice(-3)}` }, issue); });
  }
  // 代表カード（035）: シード表は画面の代表カード選択。カード画像の番号を指定できないため、DB で代表画像を設定する
  if (定め.代表カード) {
    const 画像 = カードの画像の番号一覧(番号を必ず読む(seed.シードID, 定め.代表カード));
    if (画像.length !== 1) throw new Error(`${seed.シードID}: 代表カード「${定め.代表カード}」の画像が ${画像.length} 件（1件のはず）`);
    const a = 定め.アーキタイプ[0];
    アーキタイプの代表画像を設定する(seed.シードID, notes.get(a.呼び名), 画像[0]);
    issue(`アーキタイプ「${a.日}」の代表カードは、画面の「代表カード選択」の代わりに、E2E が作ったアーキタイプの行に代表画像（${定め.代表カード}の画像）を書いて設定した`);
  }
}

/** レギュレーションのシード（シード表の文を表にした seeds/a15-09_data.ts のとおりに作る） */
function defineRegSeed(id: string): void {
  const 定め = 規定シードの定め表[id];
  if (!定め) throw new Error(`${id} の定めが無い`);
  defineSeed(id, { needs: ["S-A15-09-MASTER"] }, async (ctx) => { await 規定を作る(ctx, 定め); });
}

defineRegSeed("S-A15-09-REGULATION-020");
defineRegSeed("S-A15-09-ARCHETYPE-024");
defineRegSeed("S-A15-09-COMMANDER-025");
defineRegSeed("S-A15-09-MAINCOUNT-026");
defineRegSeed("S-A15-09-SIDECOUNT-027");
defineRegSeed("S-A15-09-USABLE-028");
defineRegSeed("S-A15-09-RESTRICTED-029");
defineRegSeed("S-A15-09-LIMIT4-030");
defineRegSeed("S-A15-09-HIGHLANDER-031");
defineRegSeed("S-A15-09-SPECIAL-032");
defineRegSeed("S-A15-09-UNLIMITED-033");
defineRegSeed("S-A15-09-LEGEND-034");
defineRegSeed("S-A15-09-IMGNONE-035");
defineRegSeed("S-A15-09-ARCHNOIMG-036");
defineRegSeed("S-A15-09-COMMANDERIMG-037");
defineRegSeed("S-A15-09-CMDMAIN-038");
defineRegSeed("S-A15-09-CBREGULATION-043");
defineRegSeed("S-A15-09-CBREGULATION-044");
defineRegSeed("S-A15-09-CBREGULATION-045");
defineRegSeed("S-A15-09-CBREGULATION-046");
defineRegSeed("S-A15-09-CBREGULATION-047");
defineRegSeed("S-A15-09-CBREGULATION-048");
defineRegSeed("S-A15-09-CBREGULATION-049");
defineRegSeed("S-A15-09-CBREGULATION-050");
defineRegSeed("S-A15-09-CBREGULATION-051");
defineRegSeed("S-A15-09-CBREGULATION-052");
defineRegSeed("S-A15-09-CBREGULATION-053");
defineRegSeed("S-A15-09-CBREGULATION-054");
defineRegSeed("S-A15-09-CBREGULATION-055");
defineRegSeed("S-A15-09-CBREGULATION-056");
defineRegSeed("S-A15-09-CBREGULATION-057");
defineRegSeed("S-A15-09-CBREGULATION-058");
defineRegSeed("S-A15-09-CBREGULATION-059");
defineRegSeed("S-A15-09-CBREGULATION-060");
defineRegSeed("S-A15-09-CBREGULATION-061");
defineRegSeed("S-A15-09-CBREGULATION-062");
defineRegSeed("S-A15-09-CBREGULATION-063");
