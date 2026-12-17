/**
 * A02-03 ポップアップ用商品情報取得（旧商品ID）のシード。正本: cases/A02-03_seed_data.tsv。作り方は seeds/a02-builder.ts（正本の外の補いもそこに書く）。
 *
 * 正本の外の補い（記録にも書く）:
 * - カードのマスタは、依頼者決定 2026-11-14「マスタは作ってよい」で、シードごとに試験用のカードをカード詳細(登録)画面で1枚登録する
 *   （カード名に実行の印。商品の数だけカード詳細を足す）。カード詳細IDはシード表の決め打ちの番号でなく、画面が振る番号で読み替える。
 * - 旧商品ID・旧英語商品ID（A0203BASEJN-001 など）は画面に欄が無いので、この実行で作ったカードの行にだけ DB で書く（lib/db_write.ts）。
 *   列が20文字までで実行の印を付けられないので、シード表の値のまま書く。前の実行の試験用カードが同じ値を持っていれば先に外す
 *   （ほかの方のカードが持っていれば止める）。ケースはこのカードの値（旧商品IDの(シードID)）で開く。
 * - 2つの商品を付けるシード（010・011・022・029）は、同じカードの別のカード詳細に1つずつ紐付ける。
 * - 014・015 の「その値を旧商品IDに持つカードを0件にする」は、DB の参照で0件であることを確かめるだけ（消さない。値には実行の印を付ける）。
 * - 006〜009・025〜028（2026-12-04 足した）: カードセット（特殊フラグ・リリース日）・プロモ・Foil の違うカード詳細は、シード表どおりカードCSV登録で取り込む
 *   （A02-02 の部品。カード詳細(登録)画面ではプロモのフラグが立たない）。カードセットは条件ごとに決まった印で1度だけ作って使い回す
 *   （シード表はシードごとに登録すると定めるが、ケースが使うのは特殊フラグとリリース日だけ）。カード詳細IDは空欄で取り込み、画面が振った番号で読み替える。
 * - 005（2026-12-04 足した）: 旧商品IDの違う3枚のカードを作る。「削除済み商品」は商品登録編集の「削除」で消した商品（新しいアプリは商品の行ごと消す）、
 *   「削除済み商品規格だけを持つ商品」は唯一の商品規格を DB で削除済み（廃止・非表示）にした商品、「非公開商品」は取込で非公開にした商品。
 * - 023（2026-12-04 足した）: 商品状態の廃止は、在庫があると画面で選べないので入庫のあと DB で書く（A02-01 と同じ）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 前の試験用カードの旧商品IDを外す, 試験用カードに旧商品IDを書く, 試験用カードの名前の頭, 旧商品IDのカードの数 } from "../db/a02_popup";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { 試験用のカードを作る } from "../pages/admin/a02_setup";
import { カードを取り込む, カード詳細の定め } from "../pages/admin/a02_02_setup";
import { 商品の定め, 商品を作る, 規格の定め, 控える } from "./a02-builder";

type カード = { カードID: string; カード詳細ID: string; カード名: string; 旧商品ID: string; 旧英語商品ID: string };
const 選んだ = new Map<string, カード>();
/** シードで選んだカード（旧商品ID・旧英語商品ID の読み替えに使う） */
export function 旧商品IDの(seedId: string): カード {
  const c = 選んだ.get(seedId);
  if (!c) throw new Error(`${seedId} のカードをまだ選んでいない`);
  return c;
}

const 頭 = (番号: string) => `A0203-${番号}`;
const 名前 = (番号: string, 印 = "") => ({ 商品名日: `A02-03試験カード商品-${番号}${印}`, 商品名英: `A02-03 Test Card Product ${番号}${印}` });
const JP = "日本語" as const;
const EN = "英語" as const;
const 規格 = (印: string, 言語: "日本語" | "英語", 在庫: number, extra: Partial<規格の定め> = {}): 規格の定め =>
  ({ 印, 言語, 状態: "NM", 価格: "500", 在庫, ...extra });
const 画像 = (番号: string, 印: string, 順位: number) => [{ ファイル名: `img/goods/A02-03/A0203-${番号}-${印}-rank${順位}.jpg`, 順位 }];

type カードの作り方 = (page: import("@playwright/test").Page, 名: { カード名日: string; カード名英: string }, 数: number, what: string, issue: (m: string) => void) =>
  Promise<{ カードID: string; カード詳細IDs: string[]; カード名: string }>;

/** カード詳細(登録)画面で、試験用のカード（決まった印の通常カードセット・カード詳細 数 件）を作る */
const 画面で作る: カードの作り方 = (page, 名, 数, what, issue) => 試験用のカードを作る(page, { ...名, 詳細数: 数 }, what, issue);

/** カードCSV登録で、カード詳細ごとにカードセット（特殊フラグ・リリース日）・プロモ・Foil を決めて取り込む（A02-02 の部品） */
const CSVで作る = (詳細: カード詳細の定め[]): カードの作り方 => async (page, 名, 数, what, issue) => {
  if (詳細.length !== 数) throw new Error(`${what}: カード詳細の定め ${詳細.length} 件と商品 ${数} 件が合わない`);
  const r = await カードを取り込む(page, what, { カード名日: 名.カード名日, カード名英: 名.カード名英, 詳細 }, issue);
  issue(`試験用のカードをカードCSV登録で取り込んだ（カード詳細ごとの条件: ${詳細.map((d, i) => `${i + 1}件目 ${d.セット.startsWith("S") ? "特殊" : "通常"}カードセット・リリース日20${d.セット.slice(1)}-01-01・${d.プロモ ? "プロモーション" : "非プロモーション"}・${d.Foil ? "Foil" : "非Foil"}`).join("／")}）。カード詳細IDは空欄で取り込み、画面が振った番号で読み替えた`);
  return { ...r, カード名: 名.カード名日 };
};

/**
 * 試験用のカードを1枚作って旧商品ID・旧英語商品IDを書き、商品を1つずつ別のカード詳細に紐付けて作る。
 * 選んだカードは 選んだ に 鍵 で入れる（ケースはこの値で開く）。〔カードID-…〕は 呼び名の頭＋カードの印 で控える。
 */
async function カードと商品を作る(browser: Browser, seedId: string, 鍵: string, 番号: string, カードの印: string, 旧: string, 旧英: string | null,
  商品: Omit<商品の定め, "カード">[], 作り方: カードの作り方, notes: import("../lib/notes").Notes): Promise<void> {
  let made: { カードID: string; カード詳細IDs: string[]; カード名: string } | undefined;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    made = await 作り方(page, { カード名日: rc(`${試験用カードの名前の頭}${番号}${カードの印}`), カード名英: rc(`A02-03 Test Card ${番号}${カードの印}`) }, 商品.length,
      `${seedId}: 試験用のカード`, (m) => reportSeedIssue(seedId, m));
  });
  if (!made) throw new Error(`${seedId}: 試験用のカードを作れなかった`);
  const 外した = 前の試験用カードの旧商品IDを外す(seedId, [旧, ...(旧英 ? [旧英] : [])]);
  試験用カードに旧商品IDを書く(seedId, made.カードID, 旧, 旧英);
  const card: カード = { カードID: made.カードID, カード詳細ID: made.カード詳細IDs[0], カード名: made.カード名, 旧商品ID: 旧, 旧英語商品ID: 旧英 ?? "" };
  選んだ.set(鍵, card);
  reportSeedIssue(seedId, `試験用のカード（カードID ${made.カードID}「${made.カード名}」・カード詳細 ${made.カード詳細IDs.length} 件）を登録した（依頼者決定 2026-11-14「マスタは作ってよい」）。` +
    `カード詳細IDはシード表の決め打ちの番号でなく画面が振った番号で読み替えた。` +
    `旧商品ID「${旧}」${旧英 ? `・旧英語商品ID「${旧英}」` : ""}は、画面に欄が無いので、この実行で作ったカードの行にだけ DB で書いた（列が20文字までで実行の印を付けられないのでシード表の値のまま）` +
    (外した ? `。同じ値を持っていた前の実行の試験用カード ${外した} 件の旧商品IDは外した` : ""));
  控える(notes, seedId, `〔カードID-${頭(番号)}${カードの印}〕`, card.カードID);
  for (const [i, p] of 商品.entries()) await 商品を作る(browser, seedId, 頭(番号), { ...p, カード: { ...card, カード詳細ID: made.カード詳細IDs[i] } }, notes);
}

function defineA0203Seed(seedId: string, 番号: string, 商品: Omit<商品の定め, "カード">[], 作り方: カードの作り方 = 画面で作る): void {
  defineSeed(seedId, async ({ browser, notes, seed }) => {
    // 依頼者決定 2026-11-14「マスタは作ってよい」: 試験用のカードを画面で登録し（カード名に実行の印）、旧商品ID・旧英語商品IDはシード表の値を書く
    const attr = seed["状態・属性"];
    const 旧 = /旧商品ID=([A-Za-z0-9-]+)/.exec(attr)?.[1];
    const 旧英 = /旧英語商品ID=([A-Za-z0-9-]+)/.exec(attr)?.[1] ?? null;
    if (!旧) throw new Error(`${seedId}: シード表に旧商品IDの値が無い`);
    await カードと商品を作る(browser, seedId, seedId, 番号, "", 旧, 旧英, 商品, 作り方, notes);
  });
}

// ---- 環境・マスタ（画面から作るものは無い） ----
defineSeed("S-A02-03-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "APIベースURLは開発環境の EC-CUBE の /api（アプリの経路 /api/popup/old/...）");
});
defineSeed("S-A02-03-MASTER", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "店舗・在庫場所・商品状態・言語・カード状態・画像優先度のマスタは DB シードで登録せず、開発環境に既にある店舗ID 1（本店。シード表の「TC東京」）・在庫場所 EC-CUBE・言語 JP・EN・カード状態 NM などを使った。画像優先度（1=英語・2=日本語）はアプリの決まり（ja→2・en→1）");
});

// ---- 1商品 ----
const 基本 = (番号: string, 名: { 商品名日: string; 商品名英: string } = 名前(番号), extra: Partial<商品の定め> = {}, 規extra: Partial<規格の定め> = {}): Omit<商品の定め, "カード">[] =>
  [{ 印: "", ...名, ...extra, 規格: [規格("", JP, 7, 規extra)] }];
defineA0203Seed("S-A02-03-BASE-001", "001", 基本("001"));
defineA0203Seed("S-A02-03-BASE-002", "002", 基本("002"));
defineA0203Seed("S-A02-03-BASE-003", "003", 基本("003", { 商品名日: "A02-03基本カード商品-003", 商品名英: "A02-03 Basic Card Product-A0203-003" },
  { 商品画像: ["img/goods/L/A02/jp/20301003.jpg"] }, { 規格画像: [{ ファイル名: "img/goods/L/A02/jp/20301003_sub.jpg", 順位: 1 }] }));
defineA0203Seed("S-A02-03-BASE-004", "004", 基本("004"));
defineA0203Seed("S-A02-03-RAW-013", "013", [{ 印: "", ...名前("013"), 規格: [規格("", JP, 1234, { 価格: "1234567" })] }]);
defineA0203Seed("S-A02-03-WEEKLY-012", "012", [{
  印: "", ...名前("012"),
  規格: [規格("A", JP, 1, { 週間販売数量: 2 }), 規格("B", JP, 1, { 週間販売数量: 5 }), 規格("C", EN, 1, { 週間販売数量: 11 })],
}]);
defineA0203Seed("S-A02-03-WEEKLY1-024", "024", [{ 印: "", ...名前("024"), 規格: [規格("", JP, 1, { 週間販売数量: 3 })] }]);
defineA0203Seed("S-A02-03-CBPASS-030", "030", [{ 印: "", ...名前("030"), 規格: [規格("", JP, 1)] }]);

// ---- 2商品（同じカードの別のカード詳細） ----
defineA0203Seed("S-A02-03-PRIORITY-010", "010", [
  { 印: "A", ...名前("010", "A"), 規格: [規格("A", JP, 1, { 規格画像: 画像("010", "A", 1) })] },
  { 印: "B", ...名前("010", "B"), 規格: [規格("B", EN, 1, { 規格画像: 画像("010", "B", 2) })] },
]);
defineA0203Seed("S-A02-03-PRIORITY-011", "011", [
  { 印: "A", ...名前("011", "A"), 規格: [規格("A", JP, 1, { 規格画像: 画像("011", "A", 2) })] },
  { 印: "B", ...名前("011", "B"), 規格: [規格("B", JP, 1, { 規格画像: 画像("011", "B", 1) })] },
]);
defineA0203Seed("S-A02-03-MIXED-022", "022", [
  { 印: "A", ...名前("022", "A"), 非公開: true, 規格: [規格("A", JP, 1)] },
  { 印: "B", ...名前("022", "B"), 規格: [規格("B", JP, 1)] },
]);
defineA0203Seed("S-A02-03-CBIMAGEPRIO-029", "029", [
  { 印: "A", ...名前("029", "A"), 規格: [規格("A", EN, 1, { 規格画像: 画像("029", "A", 2) })] },
  { 印: "B", ...名前("029", "B"), 規格: [規格("B", EN, 1, { 規格画像: 画像("029", "B", 1) })] },
]);

// ---- 優先の段（2026-12-04 足した）: カードCSV登録で、カード詳細ごとにカードセット・プロモ・Foil を変える ----
const 詳 = (セット: カード詳細の定め["セット"], プロモ = false, Foil = false): カード詳細の定め => ({ セット, プロモ, Foil });
/** 2商品（A・B）を、同じカードの別のカード詳細（定めの順）に1つずつ紐付ける */
const 二つ = (番号: string, 言語A: "日本語" | "英語", 言語B: "日本語" | "英語", 画像つき = false): Omit<商品の定め, "カード">[] => [
  { 印: "A", ...名前(番号, "A"), 規格: [規格("A", 言語A, 1, 画像つき ? { 規格画像: 画像(番号, "A", 1) } : {})] },
  { 印: "B", ...名前(番号, "B"), 規格: [規格("B", 言語B, 1, 画像つき ? { 規格画像: 画像(番号, "B", 2) } : {})] },
];
// 006: A=通常・プロモ・2020・Foil・EN・画像優先度1／B=特殊・非プロモ・2026・非Foil・JP・画像優先度2
defineA0203Seed("S-A02-03-PRIORITY-006", "006", 二つ("006", EN, JP, true), CSVで作る([詳("N20", true, true), 詳("S26")]));
// 007: A=通常・非プロモ・2020・Foil・EN／B=通常・プロモ・2026・非Foil・JP
defineA0203Seed("S-A02-03-PRIORITY-007", "007", 二つ("007", EN, JP), CSVで作る([詳("N20", false, true), 詳("N26", true)]));
// 008: A=通常・非プロモ・2026・Foil・EN／B=通常・非プロモ・2025・非Foil・JP
defineA0203Seed("S-A02-03-PRIORITY-008", "008", 二つ("008", EN, JP), CSVで作る([詳("N26", false, true), 詳("N25")]));
// 009: A=通常・非プロモ・2026・非Foil・EN／B=通常・非プロモ・2026・Foil・JP
defineA0203Seed("S-A02-03-PRIORITY-009", "009", 二つ("009", EN, JP), CSVで作る([詳("N26"), 詳("N26", false, true)]));
// 025〜028: 両方とも言語EN・画像なし（en で開く）
defineA0203Seed("S-A02-03-CBSPECIAL-025", "025", 二つ("025", EN, EN), CSVで作る([詳("S26"), 詳("N26")]));
defineA0203Seed("S-A02-03-CBPROMO-026", "026", 二つ("026", EN, EN), CSVで作る([詳("N26", true), 詳("N26")]));
defineA0203Seed("S-A02-03-CBRELEASE-027", "027", 二つ("027", EN, EN), CSVで作る([詳("N25"), 詳("N26")]));
defineA0203Seed("S-A02-03-CBFOIL-028", "028", 二つ("028", EN, EN), CSVで作る([詳("N26", false, true), 詳("N26")]));
// 021: 6条件がすべて同じ2商品（通常・非プロモ・2026・非Foil・JP・画像なし）。カード詳細(登録)画面のカード（決まった印の通常カードセット）でそろう
defineA0203Seed("S-A02-03-TIE-021", "021", 二つ("021", JP, JP));
// 023: 商品状態が廃止（入庫のあと DB で廃止にする）
defineA0203Seed("S-A02-03-ABOLISHED-023", "023", 基本("023", 名前("023"), { DBで廃止: true }, { 在庫: 1 }));

// ---- 005（2026-12-04 足した）: 旧商品IDの違う3枚のカード。削除済み商品・削除済み商品規格だけを持つ商品・非公開商品 ----
defineSeed("S-A02-03-FILTER-005", async ({ browser, notes, seed }) => {
  const attr = seed["状態・属性"];
  const ids = [...attr.matchAll(/旧商品ID=([A-Za-z0-9-]+)/g)].map((m) => m[1]);
  if (ids.length !== 3) throw new Error(`${seed.シードID}: シード表の旧商品IDが ${ids.length} 件（3件のはず）`);
  const 定め: [string, Omit<商品の定め, "カード">][] = [
    ["A", { 印: "A", ...名前("005", "A"), 商品を消す: true, 規格: [規格("A", JP, 0)] }], // 消す商品は入庫しない（A02-01 の 006 と同じ）
    ["B", { 印: "B", ...名前("005", "B"), 規格: [規格("B", JP, 1, { DBで削除済み: true })] }],
    ["C", { 印: "C", ...名前("005", "C"), 非公開: true, 規格: [規格("C", JP, 1)] }],
  ];
  for (const [i, [印, d]] of 定め.entries()) await カードと商品を作る(browser, seed.シードID, `${seed.シードID}#${印}`, "005", 印, ids[i], null, [d], 画面で作る, notes);
  reportSeedIssue(seed.シードID, "削除済み商品は商品登録編集の「削除」で消した商品（新しいアプリは商品の行ごと消し、削除済みの印の列が無い）。削除済み商品規格だけを持つ商品は、唯一の商品規格を DB で削除済み（廃止・非表示）にした商品。非公開商品はグッズ商品CSV登録で非公開にした商品（読み替え）");
});

// ---- 該当なし ----
/** 014 で開く旧商品ID（実行の印つき。カードは0件） */
export const 該当なしの旧商品ID = (): string => rc("A0203NOTFOUND-014");
defineSeed("S-A02-03-NONE-014", async ({ seed }) => {
  const n = 旧商品IDのカードの数(該当なしの旧商品ID());
  if (n !== 0) throw new Error(`${seed.シードID}: 旧商品ID「${該当なしの旧商品ID()}」を持つカードが ${n} 件ある（消さない）`);
  reportSeedIssue(seed.シードID, `旧商品ID・旧英語商品IDに「${該当なしの旧商品ID()}」（正本の値に実行の印）を持つカードが0件であることを DB の参照で確かめた（何も消していない）`);
});
/** 015 のグッズ商品の商品コード（正本の A0203GOODS-015 に、組み立ての部品の決まりで「-1」と実行の印が付く。旧商品IDとしてもこの値で開く） */
export const グッズの商品コード = (): string => rc("A0203GOODS-015-1");
defineSeed("S-A02-03-GOODS-015", async ({ browser, notes, seed }) => {
  const n = 旧商品IDのカードの数(グッズの商品コード());
  if (n !== 0) throw new Error(`${seed.シードID}: 旧商品ID「${グッズの商品コード()}」を持つカードが ${n} 件ある（消さない）`);
  // 商品コードの頭を正本の商品コードにそろえる（rc("A0203GOODS-015-1") になる）
  const r = await 商品を作る(browser, seed.シードID, "A0203GOODS-015", { 印: "", ...名前("015"), カード: null, 規格: [規格("", JP, 1)] }, notes);
  控える(notes, seed.シードID, "〔商品ID-A0203-015〕", r.商品ID);
  控える(notes, seed.シードID, "〔商品規格ID-A0203-015〕", r.規格ID[""]);
  reportSeedIssue(seed.シードID, "旧商品ID・旧英語商品IDに商品コードを持つカードが0件であることを DB の参照で確かめた（何も消していない）。カード詳細は紐付けない");
});
