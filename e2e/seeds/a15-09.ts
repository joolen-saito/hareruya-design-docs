/**
 * A15-09 デッキ情報登録（デッキビルダーの API の POST /api/deck）のシード。正本: cases/A15-09_seed_data.tsv
 *
 * 型は A15-17・A15-18 と同じ: 会員はフロントの新規会員登録で作る（seeds/a15-01.ts）。フォーマット・カード・アーキタイプ・キャンペーンタグ・特殊制限は
 * 管理画面で「あれば使い、無ければ作る」。レギュレーションのシード（フォーマットの枚数・統率・ハイランダー、カードの特殊タイプ・リーガリティ、
 * アーキタイプのフォーマット、特殊制限の枚数）は、シード表の文を表にした seeds/a15-09_data.ts のとおりに作る。
 *
 * シードでの解釈（正本の外の補い。記録 review/A15-09_progress_2026-11-25_dev.md にも書く）:
 * - AUTH（署名方式・署名シークレット）は共有の設定なので書き換えない。アクセストークンはケースの中でログインの API から受け取る（署名鍵は使わない）。
 * - 「公開範囲ID 4・配置ボードID 7 があれば DB で削除する」は行わない。共有のマスタなので、あれば止めるだけにする。
 * - カード画像は、シード表の「カード画像IDを DB へ直接設定する」の代わりに、カード登録CSV の画像URL(英語)で取り込む（画像の番号は固定の値にならず、DB を読んで控える。
 *   ケースの文の固定の画像の番号は、そのカード画像を持つカードの名前で読み替える）。この方法のカードは、CSV で登録するため特殊タイプ・リーガリティを付けられない
 *   （035B・036・037A・037B。画像の確かめにはどちらも関わらない）。
 * - アーキタイプの代表画像（シード表の「DB へ直接設定する」）は、E2E が作ったアーキタイプの行にだけ lib/db_write.ts で書く。
 * - プレイヤーが存在しない顧客（010）は、E2E が作った試験会員の選手を「削除済み」にして作る（ケースの中。トークン受け取りのあと）。
 * - 「デッキ・会員があれば削除する」は行わない。デッキ名に実行の印を付けて、ほかの方のデッキと混ざらないようにする（ケースの中）。
 */
import { SETUP_ADMIN } from "../config/env";
import {
  アーキタイプの代表画像を設定する, アーキタイプの番号, カードの画像の番号一覧, カードの番号, キャンペーンタグの番号, フォーマットを探す, 公開範囲がある, 配置ボードがある,
  参照マスタの不足, 特殊制限の数,
} from "../db/a15_09";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { フォーマットを枚数つきで登録する, 特殊制限を登録する } from "../pages/admin/a15_09_setup";
import { カードを登録する } from "../pages/admin/m14_card";
import { アーキタイプを新規登録する, カードをCSVで登録する, キャンペーンタグを登録する } from "../pages/admin/a15_17_setup";
import { A1501のメール, 会員を作る, 印の注記 } from "./a15-01";
import { 規定シードの定め, 規定シードの定め表 } from "./a15-09_data";

/** ケースで使う会員のメールアドレス（実行の印つき）とパスワード */
export const 会員の定め: Record<string, { メール: string; パスワード: string }> = {};
function 登録(番号: string, メール: string, パスワード: string): void { 会員の定め[番号] = { メール: A1501のメール(メール), パスワード }; }

// --- 環境（書き込まない） ---

defineSeed("S-A15-09-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "共有の開発環境では、API の認証の署名方式・署名シークレットを書き換えず、設定済みの値をそのまま使った（アクセストークンはログインの API で受け取る）");
});

// --- 会員（共有可・選手あり） ---

登録("共有", "it-a1509-player@example.test", "ItA1509-Pass01");
defineSeed("S-A15-09-PLAYER", async (ctx) => {
  await 会員を作る(ctx, { メール: "it-a1509-player@example.test", パスワード: "ItA1509-Pass01", 名: "A1509", 選手: true, 呼び名: "共有", 機能: "A1509", 会員IDの名: "顧客ID", デッキユーザーIDを控える: false });
  reportSeedIssue(ctx.seed.シードID, `${印の注記}。アクセストークンは、シード表の「テスト用認証データ作成機構で発行」の代わりに、ケースの中でログインの API から受け取る`);
});

// --- 共通のマスタ（フォーマット・アーキタイプ・カード・キャンペーンタグ。共有可: あれば使い、無ければ作る） ---

const 共有の型 = { 日: "結合試験フォーマットA1509-共有", 英: "IT Format A1509-shared", 並び順: "9001", コード: "A1509F-S" };
const 共有のアーキタイプ = { 日: "結合試験アーキタイプA1509-共有", 英: "IT Archetype A1509-shared" };
const 共有のカード = ["A", "B", "C", "D", "E", "F", "G"].map((k) => ({ 日: `結合試験カードA1509-共有${k}`, 英: `IT Card A1509-shared-${k}`, 呼び名: `〔カードID-A1509-共有${k}〕`, 画像: k === "A" || k === "D" }));
const 共有のタグ = [["A", "9001"], ["B", "9002"]].map(([k, 順]) => ({ 日: `結合試験タグA1509-${k}`, 英: `IT Tag A1509-${k}`, 順, 呼び名: `〔キャンペーンタグID-A1509-共有${k}〕` }));
/** 共有のマスタの代表画像用に、IMAGE-022 が足すカード */
const 画像用のカード = { 日: "結合試験カードA1509-022画像用", 英: "IT Card A1509-022-image" };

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

defineSeed("S-A15-09-MASTER", async (ctx) => {
  const { browser, notes, seed } = ctx;
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 不足 = 参照マスタの不足();
  if (不足.length) throw new Error(`${seed.シードID}: 登録済みのはずのマスタが足りない（${不足.join("、")}）。マスタは書き換えずに止める`);
  if (公開範囲がある(4)) throw new Error(`${seed.シードID}: 公開範囲ID 4 が登録されている（シード表は未登録。共有のマスタなので削除せずに止める）`);
  if (配置ボードがある(7)) throw new Error(`${seed.シードID}: 配置ボードID 7 が登録されている（シード表は未登録。共有のマスタなので削除せずに止める）`);
  issue("公開範囲（公開1・非公開2・限定公開3）・配置ボード（メイン1・サイド2・統率領域3）・ユーザーデッキの種別が登録済みで、公開範囲ID 4・配置ボードID 7 が無いことを DB で読んで確かめた（書き込んでいない。メイビー・アトラクション・ステッカーの配置ボード 4〜6 は 003 の確かめで使う）");
  const 型番号 = await フォーマットを用意する(ctx, { ...共有の型, 統率: false, ハイランダー: false });
  notes.set("〔フォーマットID-A1509-共有〕", 型番号);
  // カード: 画像が要る A・D はカード登録CSV（画像URL(英語)）、そのほかは管理画面のカード登録
  await CSVのカードを用意する(ctx, 共有のカード.filter((c) => c.画像), "a1509_master_cards.csv");
  for (const c of 共有のカード.filter((x) => !x.画像)) {
    if (カードの番号(c.日) !== null) continue;
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      await カードを登録する(page, { カード名日: c.日, カード名英: c.英, 点数で見たマナ: "0", 詳細: false }, `${seed.シードID}: ${c.日}`, issue);
    });
  }
  for (const c of 共有のカード) notes.set(c.呼び名, 番号を必ず読む(seed.シードID, c.日));
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    if (アーキタイプの番号(共有のアーキタイプ.日, 型番号) === null) await アーキタイプを新規登録する(page, { 名日: 共有のアーキタイプ.日, 名英: 共有のアーキタイプ.英, フォーマット番号: 型番号 }, issue);
    for (const t of 共有のタグ) {
      if (キャンペーンタグの番号(t.日) === null) await キャンペーンタグを登録する(page, { 名日: t.日, 名英: t.英, 開始: "2026-01-01T00:00", 終了: "2030-12-31T23:59", 並び順: t.順 }, issue);
    }
  });
  const 種 = アーキタイプの番号(共有のアーキタイプ.日, 型番号);
  if (!種) throw new Error(`${seed.シードID}: アーキタイプが登録後に見つからない`);
  notes.set("〔アーキタイプID-A1509-共有〕", 種);
  for (const t of 共有のタグ) {
    const id = キャンペーンタグの番号(t.日);
    if (!id) throw new Error(`${seed.シードID}: キャンペーンタグ「${t.日}」が登録後に見つからない`);
    notes.set(t.呼び名, id);
  }
  for (const k of ["A", "D"]) {
    const n = カードの画像の番号一覧(notes.get(`〔カードID-A1509-共有${k}〕`)).length;
    if (n !== 1) throw new Error(`${seed.シードID}: カード共有${k}のカード画像が ${n} 件（カード登録CSVで取り込んだ1件のはず）`);
  }
  issue("カードの番号・キャンペーンタグの番号・アーキタイプの番号は、画面の一覧の代わりに、DB を名前で引いて控えた（読むだけ）。カード画像（共有A・共有D）はカード登録CSVの画像URL(英語)で取り込み、固定のカード画像ID 15932 の代わりに「共有Aの画像」として扱う");
});

// --- リクエストデータだけのシード（書き込まない。要求の中身はケースの中で作る） ---

for (const id of [
  "S-A15-09-FULL-001", "S-A15-09-FULL-002", "S-A15-09-BOARDS-003", "S-A15-09-CAMPAIGN-004", "S-A15-09-MINIMAL-005", "S-A15-09-SCOPE-006", "S-A15-09-SCOPE-007",
  "S-A15-09-FULL-008", "S-A15-09-FULL-009", "S-A15-09-SCOPE-013", "S-A15-09-CARD-014", "S-A15-09-VALIDATION-018",
  "S-A15-09-MIXED-039", "S-A15-09-MAXCOUNT-040", "S-A15-09-AUTHORDER-041", "S-A15-09-REPEAT-042",
]) {
  defineSeed(id, async ({ seed }) => {
    reportSeedIssue(seed.シードID, "要求の中身（ID・枚数）はケースの中で、控えた番号を使って作る。シード表の固定のID（15901 など）は、登録時に振られた番号（控えた番号）に読み替える。「未登録」とするカード（15999018・15999039・15999041）は、DB で 0 件であることを読んで確かめる");
  });
}

// --- 010: プレイヤーが存在しない顧客（E2E の試験会員。選手の削除はケースの中） ---

登録("010", "it-a1509-noplayer@example.test", "ItA1509-Pass010");
defineSeed("S-A15-09-NO-PLAYER-010", async (ctx) => {
  await 会員を作る(ctx, { メール: "it-a1509-noplayer@example.test", パスワード: "ItA1509-Pass010", 名: "A1509N", 選手: true, 呼び名: "010", 機能: "A1509", 呼び名を控えない: true });
  reportSeedIssue(ctx.seed.シードID, `${印の注記}。シード表の「顧客ID 15999010・プレイヤーなし」は、固定の顧客IDを作れないため、E2E が作った試験会員にし、ケースの中で、その会員の選手を削除済みにして（lib/db_write.ts・E2E の試験会員の選手だけ）「プレイヤーが存在しない顧客」を作る`);
});

// --- 022: 代表画像（共有のアーキタイプに代表画像を設定する） ---

defineSeed("S-A15-09-IMAGE-022", { needs: ["S-A15-09-MASTER"] }, async (ctx) => {
  const { notes, seed } = ctx;
  await CSVのカードを用意する(ctx, [画像用のカード], "a1509_022_image_card.csv");
  const 画像カード = 番号を必ず読む(seed.シードID, 画像用のカード.日);
  const 画像 = カードの画像の番号一覧(画像カード);
  if (画像.length !== 1) throw new Error(`${seed.シードID}: 代表画像用のカードの画像が ${画像.length} 件（1件のはず）`);
  const B = カードの画像の番号一覧(notes.get("〔カードID-A1509-共有B〕")).length;
  if (B !== 0) throw new Error(`${seed.シードID}: カード共有Bにカード画像が ${B} 件ある（0件のはず）。画像の削除は行わずに止める`);
  アーキタイプの代表画像を設定する(seed.シードID, notes.get("〔アーキタイプID-A1509-共有〕"), 画像[0]);
  reportSeedIssue(seed.シードID, "シード表の固定のカード画像ID（15931・15932・15933）は、画像の番号を指定して作れないため、カード登録CSVの画像で代えた（共有A・共有Dは MASTER で取り込み済みの画像1件、アーキタイプ共有の代表画像は専用のカード「結合試験カードA1509-022画像用」の画像1件）。ケースはカード画像の番号でなく、画像を持つカードの名前で確かめる。画像の削除（画面が無い）は行わず、共有A・共有Dが1件・共有Bが0件であることを DB で読んで確かめた");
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
    if (アーキタイプの番号(a.日, 型) === null) {
      await withAdminSession(browser, SETUP_ADMIN, async (page) => { await アーキタイプを新規登録する(page, { 名日: a.日, 名英: a.英, フォーマット番号: 型 }, issue); });
    }
    const id = アーキタイプの番号(a.日, 型);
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
