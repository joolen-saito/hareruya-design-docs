/**
 * F01-01 本店ECTOP のシード（見送っていたケースの分: 売れ筋アイテムランキング・デッキ採用枚数ランキングの参照データ・タグのキャッシュ・
 * お気に入りの登録日時・本店TOPの静的コンテンツ）。正本: cases/F01-01_seed_data.tsv
 *
 * 共有のものを書き換える。何を書き換えて、どう戻すか（lib/shared_restore.ts に登録し、ケースの終わりに成否によらず戻す）:
 *   - 週間販売数（S-F01-01-SALES・SALELABEL-098・MIX-111）: 書くのは E2E が作った印つきの商品の規格の行だけ（db/f01_01_x.ts）。
 *     売れ筋アイテムランキングはだれの本店TOPにも出るので、ケースの終わりに印つきの商品の週間販売数を 0 に戻し、0 になったことを確かめる。
 *   - フォーマットの「ランキング表示」（S-F01-01-DECK-READ）: ほかのフォーマットのチェックを外す前に全項目を控え、終わりに入れ直す（pages/admin/f01_01_deck.ts）。
 *     試験のフォーマット（印つき）は終わりにデッキを一括削除して「ランキング表示」を外す。
 *   - 固定タグの対象（S-F01-01-TAG-CACHE-071〜073・CBTAG-129）: seeds/f01-01-case.ts の 商品のシード（対象を控えて空にし、終わりに付け直す）。
 *   - 本店のトップページ（TOPページ）のレイアウトのブロックの並び（S-F01-01-CONTENT）: 書き換える前に全部控え、終わりに戻して全部同じかを確かめる。
 *     作ったブロックは終わりに消す（pages/admin/f01_02_layout.ts）。
 *
 * シードでの解釈（シード表から一意に決まらないもの・この環境で作れないもの）:
 *   - 週間販売数: 共有の開発環境にはほかの商品の週間販売数があり、ほかの商品を 0 にはできない（E2E の行でない）。
 *     シード表の「週間販売数31〜1」「この商品だけ」は、ほかの商品の本店の1週間販売数の最大（基準）に、正本の値を足した値で読み替える
 *     （並びの順は正本の値の順のまま）。集計バッチは流さず、集計結果の行に直接書く（シード表も「DBへ直接設定する」とする）。
 *   - スタンダード・モダン: 共有のスタンダード・モダンにはほかの方のデッキが入りうる（E2E が順位を決められない）ので、
 *     実行の印つきの試験フォーマット「F0101-READ-STD」（スタンダードの読み替え）・「F0101-READ-MOD」（モダンの読み替え）を作り、
 *     ほかのフォーマットの「ランキング表示」を外して、この2つだけをランキング表示にする（並び順は STD 8998・MOD 8999。STD が先頭のタブ）。
 *     STD は DECK-01〜31 を採用枚数31〜1、MOD は逆の並び（DECK-31〜01 を採用枚数31〜1）のデッキを1件ずつ登録する（開催日は10日前・公開）。
 *   - 商品の画像は付けない（この環境のアプリは商品画像の追加欄にファイルを渡しても取り込まない）。
 *   - 本店TOPの静的コンテンツ: 5つのブロック（アイテムを探す3枠・おすすめ特集A・体験会A・1段表示ブロック・2段表示ブロック）を作る。
 *     控える呼び名は〔ブロックID-F0101-共有A〕（アイテムを探す3枠）と〔ブロックID-F0101-共有G〕（2段表示ブロック）。
 *     テストカテゴリA・テストセットAへのリンク（S-F01-01-CATEGORY が要る）は入れない（そのケースは実装していない）。支店トップページは書き換えない。
 */
import { Browser } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { 週間販売数を設定する, 印つき商品の週間販売数, 本店の週間販売数の最大, お気に入りの登録日時を書き換える } from "../db/f01_01_x";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { 作った商品, 固定タグ, 試験商品, 試験商品を作る } from "../pages/admin/f01_01_shared";
import {
  ほかのフォーマットのランキング表示を外す, ランキング表示を入れる, 作ったカード, 日前の日付, 試験アーキタイプを登録する, 試験カードを作る, 試験デッキを登録する, 試験フォーマットを登録する,
} from "../pages/admin/f01_01_deck";
import { ブロックが届くのを待つ, ブロックがあるか, ブロックのコードを確かめる, ブロックを作る, ブロックを消す, ページのレイアウト, 共有のレイアウトを書き換える, 公開側に出るまで待つ, 差し込んだ並び, レイアウトの並び } from "../pages/admin/f01_02_layout";
import { defineSeed } from "./current_seed";
import { 会員の資格, 会員を作る } from "./f01-01";
import { お気に入りを入れる, 商品のシード } from "./f01-01-case";

type Issue = (m: string) => void;
const 日 = "日本語" as const;
const nn = (n: number): string => String(n).padStart(2, "0");

// ---- ブラウザ・会員（ケースごとの新しいブラウザの画面で、ログアウト・カート0件から始まる） ----
for (const n of ["030", "042", "043", "049", "057", "059", "060", "061", "063", "064", "071", "072", "073", "095", "098", "099"]) {
  defineSeed(`S-F01-01-BROWSER-${n}`, async () => { /* ケースごとの新しいブラウザの画面で始まる（060・063 の開始ページはケースが開く） */ });
}
defineSeed("S-F01-01-CBBROWSER-129", async () => { /* ケースごとの新しいブラウザの画面で始まる */ });
defineSeed("S-F01-01-MEMBER-030", async ({ browser, notes }) => { notes.set("〔会員ID-F0101-030〕", await 会員を作る(browser, "030")); });

// ===========================================================================
// 売れ筋アイテムランキング（週間販売数）
// ===========================================================================

/** 作った商品（シードID → 商品）。1回の起動で商品は1度だけ作り、ケースごとに週間販売数を書き直す */
const 売れ筋の商品: Map<string, 作った商品[]> = new Map();
/** シードが書いた週間販売数（シードID → 正本の商品コード → 書いた値）。ケースが注記に出す */
export const 書いた週間販売数: Map<string, Map<string, number>> = new Map();

type 売れ筋の定め = { 商品: (試験商品 & { 正本の値: number })[]; 呼び名: (made: 作った商品[]) => Record<string, string> };

function 売れ筋のシード(seedId: string, d: 売れ筋の定め): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    const issue: Issue = (m) => reportSeedIssue(seedId, m);
    let made = 売れ筋の商品.get(seedId);
    if (!made) {
      made = await 試験商品を作る(browser, seedId, d.商品, {}, issue);
      売れ筋の商品.set(seedId, made);
    } else {
      issue("商品は、この起動の前のケースで作ったものを使い、週間販売数だけを書き直した");
    }
    const codes = d.商品.map((x) => rc(x.コード));
    registerRestore(`この E2E が作った商品（${seedId}）の本店の週間販売数`, { 商品コード: codes, 戻す値: 0 },
      async () => { for (const c of codes) 週間販売数を設定する(c, 0); },
      async () => codes.every((c) => 印つき商品の週間販売数(c) === 0));
    const 基準 = 本店の週間販売数の最大(codes);
    const 書いた = new Map<string, number>();
    for (const x of d.商品) {
      const v = 基準 + x.正本の値;
      週間販売数を設定する(rc(x.コード), v);
      書いた.set(x.コード, v);
    }
    書いた週間販売数.set(seedId, 書いた);
    issue(`週間販売数は、ほかの商品の本店の1週間販売数の最大 ${基準} に正本の値を足した値で書いた（${d.商品.map((x) => `${x.コード}=${基準 + x.正本の値}`).join("・")}）。ケースの終わりに 0 に戻す`);
    issue("商品の画像は付けていない（この環境のアプリは商品画像の追加欄にファイルを渡しても取り込まない）");
    const 控え = d.呼び名(made);
    for (const [k, v] of Object.entries(控え)) if ((seed["状態・属性"] + seed.投入方法).includes(k)) notes.set(k, v);
  });
}

売れ筋のシード("S-F01-01-SALES", {
  商品: Array.from({ length: 31 }, (_, i) => ({
    コード: `SALES-${nn(i + 1)}`, 言語: 日, 在庫: 1, カード: i === 0 ? "通常" as const : undefined, 正本の値: 31 - i,
  })),
  呼び名: (made) => ({ "〔商品ID-F0101-共有-売れ筋〕": made.map((m) => `${m.コード}=${m.商品ID}`).join(" ") }),
});
売れ筋のシード("S-F01-01-SALELABEL-098", {
  商品: [
    { コード: "F0101-098-A", 言語: 日, 在庫: 2, セールフラグ: true, 正本の値: 5 },
    { コード: "F0101-098-B", 言語: 日, 在庫: 2, 正本の値: 3 },
  ],
  呼び名: (made) => ({ "〔商品ID-F0101-098A〕": made.find((m) => m.コード === "F0101-098-A")!.商品ID, "〔商品ID-F0101-098B〕": made.find((m) => m.コード === "F0101-098-B")!.商品ID }),
});
売れ筋のシード("S-F01-01-MIX-111", {
  商品: [
    { コード: "F0101-111-A", 言語: 日, 在庫: 2, カード: "Foil", 正本の値: 3 },
    { コード: "F0101-111-B", 言語: 日, 在庫: 2, カード: "通常", 正本の値: 2 },
    { コード: "F0101-111-C", 言語: 日, 在庫: 2, 正本の値: 1 },
  ],
  呼び名: (made) => Object.fromEntries(["A", "B", "C"].map((s) => [`〔商品ID-F0101-111${s}〕`, made.find((m) => m.コード === `F0101-111-${s}`)!.商品ID])),
});

// ===========================================================================
// デッキ採用枚数ランキング（スタンダード・モダンの読み替え）
// ===========================================================================

export const 読み替えのフォーマット = { スタンダード: "F0101-READ-STD", モダン: "F0101-READ-MOD" } as const;
export const DECKのコード = (n: number): string => `DECK-${nn(n)}`;
/** 1回の起動で作ったカード（正本の商品コード → カード・商品）。カードと商品は1度だけ作り、ケースごとにフォーマット・デッキを作り直す */
export const DECKのカード: Map<string, 作ったカード> = new Map();

defineSeed("S-F01-01-DECK-READ", async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue: Issue = (m) => reportSeedIssue(seedId, m);
  const std = await 試験フォーマットを登録する(browser, seedId, { 名: 読み替えのフォーマット.スタンダード, メタ日数: "30", 並び順: "8998" }, issue);
  const mod = await 試験フォーマットを登録する(browser, seedId, { 名: 読み替えのフォーマット.モダン, メタ日数: "30", 並び順: "8999" }, issue);
  const 外した = await ほかのフォーマットのランキング表示を外す(browser, seedId, [std, mod], issue);
  issue(`ほかのフォーマットのうち「ランキング表示」にチェックのあった ${外した.length} 件（番号 ${外した.join("・") || "なし"}）のチェックを外した（ケースの終わりに入れ直す）`);
  if (DECKのカード.size === 0) {
    const defs = Array.from({ length: 31 }, (_, i) => ({ 名: DECKのコード(i + 1), 商品: { コード: DECKのコード(i + 1), 在庫: 1 } }));
    const cards = await 試験カードを作る(browser, seedId, defs, issue);
    for (const [k, v] of cards) DECKのカード.set(k, v);
  } else {
    issue("カード・カード商品（DECK-01〜31）は、この起動の前のケースで作ったものを使った");
  }
  const 開催日 = 日前の日付(10);
  for (const [f, 並び] of [[読み替えのフォーマット.スタンダード, (i: number) => i + 1], [読み替えのフォーマット.モダン, (i: number) => 31 - i]] as const) {
    const arch = await 試験アーキタイプを登録する(browser, f, issue);
    await 試験デッキを登録する(browser, {
      フォーマット名: f, アーキタイプ: arch, 公開: true, イベント名: `${f}-EVT`, 開催日,
      メイン: Array.from({ length: 31 }, (_, i) => [31 - i, DECKのコード(並び(i))] as [number, string]),
    }, issue);
  }
  // DECK-01 の週間販売数5（シード表は DB へ直接設定する。DECK-02 は書かないので 0）。E2E が作った印つきの商品の規格の行だけ。ケースの終わりに 0 に戻す
  const deck01 = rc(DECKのコード(1));
  registerRestore("この E2E が作った商品 DECK-01（S-F01-01-DECK-READ）の本店の週間販売数", { 商品コード: deck01, 戻す値: 0 },
    async () => { 週間販売数を設定する(deck01, 0); }, async () => 印つき商品の週間販売数(deck01) === 0);
  週間販売数を設定する(deck01, 5);
  await ランキング表示を入れる(browser, seedId, [std, mod], issue);
  issue(`スタンダード・モダンは、実行の印つきの試験フォーマット「${rc(読み替えのフォーマット.スタンダード)}」（並び順8998）・「${rc(読み替えのフォーマット.モダン)}」（並び順8999）で読み替えた（共有のスタンダード・モダンにはほかの方のデッキが入りうる）`);
  issue(`デッキは各フォーマットに1件（公開・開催日 ${開催日} 12:00）。スタンダードは DECK-01〜31 を採用枚数31〜1、モダンは DECK-31〜01 を採用枚数31〜1 にした。色・英語名は同じ採用枚数の組を作らないので付けていない。DECK-01 の週間販売数は DB で 5 を書いた（DECK-02 は書かないので 0。ケースの終わりに DECK-01 を 0 に戻す）。商品の画像は付けていない`);
  if ((seed["状態・属性"] + seed.投入方法).includes("〔商品ID-F0101-共有-デッキ〕")) {
    notes.set("〔商品ID-F0101-共有-デッキ〕", [...DECKのカード.entries()].map(([k, v]) => `${k}=${v.商品ID ?? ""}`).join(" "));
  }
});

// ===========================================================================
// タグのキャッシュ（30秒）: 商品は画面で作り、固定タグの対象を控えて空にする（ケースの終わりに付け直す）
// ===========================================================================

const { 最新入荷, セール } = 固定タグ;
商品のシード("S-F01-01-TAG-CACHE-071", {
  空にする: [最新入荷],
  商品: [
    { コード: "CACHE-A-071", 言語: 日, 在庫: 1, タグ: [最新入荷], 呼び名: "〔商品ID-F0101-071A〕" },
    { コード: "CACHE-B-071", 言語: 日, 在庫: 1, 呼び名: "〔商品ID-F0101-071B〕" },
  ],
});
商品のシード("S-F01-01-TAG-CACHE-072", {
  空にする: [最新入荷, セール],
  商品: [
    { コード: "CACHE-A-072", 言語: 日, 在庫: 1, タグ: [最新入荷], 呼び名: "〔商品ID-F0101-072A〕" },
    { コード: "CACHE-B-072", 言語: 日, 在庫: 1, 呼び名: "〔商品ID-F0101-072B〕" },
    { コード: "CACHE-SALE-072", 言語: 日, 在庫: 1, タグ: [セール], 呼び名: "〔商品ID-F0101-072C〕" },
  ],
});
商品のシード("S-F01-01-TAG-CACHE-073", {
  空にする: [最新入荷],
  商品: [
    { コード: "CACHE-A-073", 言語: 日, 在庫: 1, タグ: [最新入荷], 呼び名: "〔商品ID-F0101-073A〕" },
    { コード: "CACHE-B-073", 言語: 日, 在庫: 1, 呼び名: "〔商品ID-F0101-073B〕" },
  ],
});
商品のシード("S-F01-01-CBTAG-129", {
  空にする: [最新入荷, セール],
  商品: [
    { コード: "F0101-CB129-A", 言語: 日, 在庫: 2, タグ: [最新入荷], 呼び名: "〔商品ID-F0101-129A〕" },
    { コード: "F0101-CB129-B", 言語: 日, 在庫: 2, 呼び名: "〔商品ID-F0101-129B〕" },
    { コード: "F0101-CB129-S", 言語: 日, 在庫: 2, 呼び名: "〔商品ID-F0101-129C〕" },
  ],
});

// ===========================================================================
// お気に入りの登録日時（030）
// ===========================================================================

商品のシード("S-F01-01-FAVORITE-PRODUCTS-030", {
  needs: ["S-F01-01-MEMBER-030"],
  商品: Array.from({ length: 31 }, (_, i) => ({ コード: `FAV-${nn(i + 1)}-030`, 言語: 日, 在庫: 1, 呼び名: `〔商品ID-F0101-030-${nn(i + 1)}〕` })),
  後: async ({ browser, made, issue }) => {
    const list = Array.from({ length: 31 }, (_, i) => made.get(`FAV-${nn(i + 1)}-030`)!);
    await お気に入りを入れる(browser, "030", list.map((m) => ({ m, 言語: "JP" as const })));
    const { メール } = 会員の資格("030");
    for (const [i, m] of list.entries()) {
      お気に入りの登録日時を書き換える("S-F01-01-FAVORITE-PRODUCTS-030", メール, m.商品ID, `2026-09-01 10:${nn(i + 1)}:00+09`);
    }
    issue("お気に入りは会員でログインして商品詳細の「お気に入りに追加する」で31件登録し、登録日時は DB で FAV-01-030 を 2026-09-01 10:01、…、FAV-31-030 を 10:31（日本時間）に書き換えた（E2E の会員の行だけ）。商品は本店公開・日本語・在庫1のグッズ商品");
  },
});

// ===========================================================================
// 本店TOPの静的コンテンツ（ブロック管理・レイアウト管理）
// ===========================================================================

export const F0101の枠 = (k: string): string => `f0101-e2e-${k}`;
export const おすすめ特集AのURL = "/test/recommend-a";
export const 体験会AのURL = "/test/event-a";
export const 静的コンテンツの名前 = {
  アイテムを探す: rc("F0101-アイテムを探す3枠"), おすすめ特集: rc("F0101-おすすめ特集A"), 体験会: rc("F0101-体験会A"),
  一段: rc("F0101-1段表示ブロック"), 二段: rc("F0101-2段表示ブロック"),
};
export const アイテムを探すの枠の文 = (i: number): string => rc(`F0101-アイテムを探す${i}`);

const セクション = (枠: string, 見出し: string, 中身: string[]): string => [
  `<section class="p-hareruya-section" id="${F0101の枠(枠)}">`, `  <div class="l-hareruya-container">`,
  `    <h2 class="c-hareruya-heading--lev2 p-hareruya-section__heading">${見出し}</h2>`, ...中身.map((x) => `    ${x}`), `  </div>`, `</section>`,
].join("\n");
const バナー = (alt: string, href: string): string => `<a class="f0101-e2e-banner" href="${href}"><img src="/html/template/default/assets/img/noimg.png" alt="${alt}" width="320" height="120"></a>`;

defineSeed("S-F01-01-CONTENT", async ({ browser, notes, seed }) => {
  const seedId = seed.シードID;
  const issue: Issue = (m) => reportSeedIssue(seedId, m);
  const 名 = 静的コンテンツの名前;
  const defs: { 名前: string; 枠: string; コード: string }[] = [
    { 名前: 名.アイテムを探す, 枠: "search", コード: セクション("search", "アイテムを探す", [`<ul class="p-hareruya-feature-card-list">`, ...[1, 2, 3].map((i) => `  <li class="p-hareruya-feature-card"><a class="c-hareruya-tag" href="/ja/products/search?product=${encodeURIComponent(アイテムを探すの枠の文(i))}">${アイテムを探すの枠の文(i)}</a></li>`), `</ul>`]) },
    { 名前: 名.おすすめ特集, 枠: "recommend", コード: セクション("recommend", "おすすめ特集", [バナー("おすすめ特集A", おすすめ特集AのURL)]) },
    { 名前: 名.体験会, 枠: "event", コード: セクション("event", "体験会", [バナー("体験会A", 体験会AのURL)]) },
    { 名前: 名.一段, 枠: "row1", コード: セクション("row1", "1段表示ブロック", [`<p>${名.一段}</p>`]) },
    { 名前: 名.二段, 枠: "row2", コード: セクション("row2", "2段表示ブロック", [`<p>${名.二段}</p>`]) },
  ];
  const ids: string[] = [];
  let 最後 = 0;
  for (const d of defs) {
    const ファイル名 = `f0101c${d.枠}${RUN_MARK.toLowerCase()}`;
    const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックを作る(page, { ブロック名: d.名前, ファイル名, コード: d.コード }));
    最後 = Date.now();
    registerRestore(`E2E が作ったブロック「${d.名前}」（ID ${id}）`, { ブロックID: id, ファイル名 },
      async () => { await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックを消す(page, id)); },
      async () => withAdminSession(browser, SETUP_ADMIN, async (page) => !(await ブロックがあるか(page, id))));
    await withAdminSession(browser, SETUP_ADMIN, (page) => ブロックのコードを確かめる(page, id, d.コード, seedId));
    ids.push(id);
  }
  issue(`ブロック管理でブロックを5件登録した（${defs.map((d, i) => `「${d.名前}」ID ${ids[i]}`).join("・")}。ケースの終わりに消す）。ブロックのコードは Twig の書き方を含まないHTMLだけ`);
  await ブロックが届くのを待つ(最後);
  const top = await withAdminSession(browser, SETUP_ADMIN, (page) => ページのレイアウト(page, "TOPページ"));
  await 共有のレイアウトを書き換える(browser, top, (元: レイアウトの並び) => {
    let v = 差し込んだ並び(元, { id: ids[0], 名前: defs[0].名前 }, "アイテムを探す", "代わりに");
    for (let i = 1; i < defs.length; i++) v = 差し込んだ並び(v, { id: ids[i], 名前: defs[i].名前 }, defs[i - 1].名前, "後ろに");
    return v;
  }, seedId, issue, registerRestore);
  issue(`本店のトップページ（TOPページ）のレイアウト「${top.名前}」で、既存の「アイテムを探す」の代わりにアイテムを探す3枠を置き（既存のものは未使用ブロックへ移した）、そのすぐ後ろに、おすすめ特集A・体験会A・1段表示ブロック・2段表示ブロックの順に置いた`);
  issue("テストカテゴリA・テストセットAへのリンク（S-F01-01-CATEGORY が要る）は入れていない。支店トップページは書き換えていない（支店用の内容は既存のまま）");
  await 公開側に出るまで待つ(browser, `${BASE_URL}/ja/`, async (page) => {
    const n = await page.locator(defs.map((d) => `#${F0101の枠(d.枠)}`).join(", ")).count();
    return { ok: n === defs.length, 様子: `本店TOPに作ったブロックの枠が ${n} 件` };
  }, `${seedId}: 本店TOPに作ったブロックが出る`);
  notes.set("〔ブロックID-F0101-共有A〕", ids[0]);
  notes.set("〔ブロックID-F0101-共有G〕", ids[ids.length - 1]);
});
