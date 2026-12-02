/**
 * M08-13 ブラックリスト登録/編集/削除のうち、電話番号（数字だけで印を付けられない）と実在の形の氏名・住所を共有のブラックリストへ足すケースのシード。
 * 正本: cases/M08-13_seed_data.tsv（IT-M08-13-001 013 014 022 029〜039 042 のシード）。依頼者決定 2026-12-01「おすすめどおり」。
 *
 * 守ること（依頼者決定）:
 * - 足した行は、控えたブラックリストIDの行だけを、画面の削除ボタンで消す。成功でも失敗でも必ず消す（ケースの終わりの「戻す」仕組み lib/shared_restore.ts に登録する）。
 *   消せなければ、残ったブラックリストIDを大きく報告して落とす。入っている時間を短くするため、シードで足すのは使う直前だけ。
 * - 始める前に、足す行（これからケースの手順で足す行・値を変える行を含む）と同じ項目・同じキーワードの行が既にあれば、消さずに止める。
 *   ただし、前の自分の実行が残した行だと、控えのファイル（.runs/m08-13-b/ledger.json。ID・項目・キーワード）と DB の値の両方で確かめられるときだけ、画面から消して続ける。
 *   控えにブラックリストIDが無い（足している途中で止まった）残りは、ほかの方の行と区別できないので消さずに止める。
 * - ほかの方の行には触らない。登録ボタンは一覧の全行をまとめて送る作りなので、送る前後で自分の行以外（ID・項目・キーワード）が変わっていないことを DB の読み取りで確かめる。
 * - 正本の「既存の行をすべて削除する」「0件にする」は行わない。ケースは自分の行・自分の入力で読む（正本の外の補い。シードの注記に残す）。
 * - 氏名・住所のキーワードは、正本の値の末尾に実行の印を付ける（会員登録で入れる値の同じ位置にも同じ印を付けるので完全一致は保たれる）。
 *   電話番号は数字だけで印を付けられないので、正本の値のまま足す（判断済み）。
 */
import fs from "node:fs";
import path from "node:path";
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { Notes } from "../lib/notes";
import { RUN_MARK, rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { registerRestore } from "../lib/shared_restore";
import { M0813BlacklistPage } from "../pages/admin/m08_13_blacklist";
import { 全行, IDの行, 最大のブラックリストID, 項目とキーワードの行, ブラックリストの行 } from "../db/m08_13_b";

export type 項目名 = "氏名" | "電話番号" | "住所";
export type 行の指定 = { 項目: 項目名; キーワード: string };

// ---- キーワード（正本の値に実行の印を付ける。電話番号は印を付けられない） ----
export const 印 = (正本の値: string): string => rc(正本の値);
/** 正本の値に付く印の部分（会員登録で入れる値の末尾に同じ印を付けるのに使う） */
export const 印の部分 = (正本の値: string): string => rc(正本の値).slice(正本の値.length);

// ---- 控え（前の実行の残りを、控えと DB の両方で確かめて消すためのファイル） ----
type 台帳の行 = {
  鍵: string; 実行の印: string; シード: string;
  /** この行が取りうる（項目・キーワード）。値を変える行は、変えたあとの値も入れる */
  候補: 行の指定[];
  ブラックリストID: string | null;
  /** 足す前の最大のブラックリストID（IDが未確定のとき、これより大きいIDの一致する行を自分の行と見る） */
  直前の最大ID: number;
  時刻: string;
};
const 台帳のパス = path.resolve(__dirname, "..", ".runs", "m08-13-b", "ledger.json");

function 台帳を読む(): 台帳の行[] {
  if (!fs.existsSync(台帳のパス)) return [];
  return JSON.parse(fs.readFileSync(台帳のパス, "utf-8")) as 台帳の行[];
}
function 台帳を書く(rows: 台帳の行[]): void {
  fs.mkdirSync(path.dirname(台帳のパス), { recursive: true });
  const tmp = `${台帳のパス}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rows, null, 2));
  fs.renameSync(tmp, 台帳のパス);
}
function 台帳を更新する(f: (rows: 台帳の行[]) => 台帳の行[]): void { 台帳を書く(f(台帳を読む())); }

const 一致する = (r: ブラックリストの行, c: 行の指定): boolean => r.項目 === c.項目 && r.キーワード === c.キーワード;
const 見せる = (r: ブラックリストの行): string => `ブラックリストID ${r.ブラックリストID}（${r.項目}「${r.キーワード}」）`;

/** 台帳の行に当たる、いまの DB の行。IDが控えてあればその行、無ければ候補に一致しIDが直前の最大IDより大きい行 */
function 実体(e: 台帳の行): ブラックリストの行[] {
  if (e.ブラックリストID) { const r = IDの行(e.ブラックリストID); return r ? [r] : []; }
  return e.候補.flatMap((c) => 項目とキーワードの行(c.項目, c.キーワード)).filter((r) => Number(r.ブラックリストID) > e.直前の最大ID);
}

// ---- いまのケースの状態 ----
type ケースの状態 = { シード: string; 鍵: string[]; 基準: ブラックリストの行[] };
let 状態: ケースの状態 | null = null;

/** このケースが足した行（いま DB にあるもの） */
export function 自分の行を引く(): ブラックリストの行[] {
  if (!状態) return [];
  const keys = new Set(状態.鍵);
  const out = new Map<string, ブラックリストの行>();
  for (const e of 台帳を読む().filter((x) => keys.has(x.鍵))) for (const r of 実体(e)) out.set(r.ブラックリストID, r);
  return [...out.values()];
}

/** 足したあと、IDが未確定の控えにブラックリストIDを書き足す（ケースの手順で足した行も、これで控えに入る） */
export function 足した行を控える(): void {
  if (!状態) return;
  const keys = new Set(状態.鍵);
  台帳を更新する((rows) => rows.map((e) => {
    if (!keys.has(e.鍵) || e.ブラックリストID) return e;
    const found = 実体(e);
    return found.length === 1 ? { ...e, ブラックリストID: found[0].ブラックリストID } : e;
  }));
}

/** 自分の行以外が、足す前から変わっていれば、その説明（変わっていなければ空） */
export function 他の行の変化(): string[] {
  if (!状態) throw new Error("共有のブラックリストの基準を取っていない（シードが先に流れていない）");
  const mine = new Set(自分の行を引く().map((r) => r.ブラックリストID));
  const now = new Map(全行().filter((r) => !mine.has(r.ブラックリストID)).map((r) => [r.ブラックリストID, r]));
  const before = new Map(状態.基準.map((r) => [r.ブラックリストID, r]));
  const out: string[] = [];
  for (const [id, b] of before) {
    const n = now.get(id);
    if (!n) out.push(`${見せる(b)} が無くなった`);
    else if (n.項目 !== b.項目 || n.キーワード !== b.キーワード) out.push(`${見せる(b)} が ${n.項目}「${n.キーワード}」に変わった`);
  }
  for (const [id, n] of now) if (!before.has(id)) out.push(`${見せる(n)} が増えた`);
  return out;
}

/** ケースの終わり（戻したあと）に、自分の行以外が足す前と同じかを確かめて、状態を閉じる。変わっていれば投げる */
export function 他の行を確かめて終える(): void {
  if (!状態) return;
  try {
    const diff = 他の行の変化();
    if (diff.length) {
      const msg = `【要確認】共有のブラックリストの、自分の行以外が足す前と違う: ${diff.join(" ／ ")}`;
      console.error(`\n${"=".repeat(70)}\n${msg}\n${"=".repeat(70)}\n`);
      throw new Error(msg);
    }
  } finally { 状態 = null; }
}

// ---- 画面から消す ----
async function 画面の削除ボタンで消す(browser: Browser, rows: ブラックリストの行[]): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const bl = new M0813BlacklistPage(page);
    for (const r of rows) {
      await bl.開く();
      if ((await bl.行(r.ブラックリストID).count()) === 0) continue; // すでに無い（消した直後に画面の読み込みが遅れたなど）。あとで DB で確かめる
      const status = await bl.削除する(r.ブラックリストID);
      if (status >= 400) throw new Error(`${見せる(r)} の削除ボタンの応答が ${status}`);
    }
  });
}

/** 前の自分の実行の残りを、控えと DB の両方で確かめられるものだけ画面から消す。確かめられないものがあれば消さずに止める */
async function 前の実行の残りを片付ける(browser: Browser): Promise<string[]> {
  const ledger = 台帳を読む();
  if (ledger.length === 0) return [];
  const 消す: ブラックリストの行[] = [];
  const 止める: string[] = [];
  const 外す = new Set<string>();
  for (const e of ledger) {
    if (e.ブラックリストID) {
      const r = IDの行(e.ブラックリストID);
      if (!r) { 外す.add(e.鍵); continue; } // もう無い
      if (e.候補.some((c) => 一致する(r, c))) 消す.push(r);
      else 止める.push(`控えのブラックリストID ${e.ブラックリストID} の行が、控えた値と違う（いま ${r.項目}「${r.キーワード}」。ほかの方が変えたかもしれない）`);
    } else {
      const found = 実体(e);
      if (found.length === 0) 外す.add(e.鍵);
      else 止める.push(`前の実行（${e.時刻}・${e.シード}）がブラックリストID を控える前に止まった。一致する行 ${found.map(見せる).join("、")} は、ほかの方の行と区別できない`);
    }
  }
  if (止める.length) throw new Error(`共有のブラックリストに、前の実行の控えと合わない残りがある。消さずに止めた: ${止める.join(" ／ ")}（控え: ${台帳のパス}）`);
  if (消す.length) {
    await 画面の削除ボタンで消す(browser, 消す);
    const left = 消す.filter((r) => IDの行(r.ブラックリストID));
    if (left.length) throw new Error(`前の実行が残した行を画面の削除ボタンで消せなかった: ${left.map(見せる).join("、")}`);
    for (const r of 消す) for (const e of ledger) if (e.ブラックリストID === r.ブラックリストID) 外す.add(e.鍵);
  }
  if (外す.size) 台帳を更新する((rows) => rows.filter((e) => !外す.has(e.鍵)));
  return 消す.map(見せる);
}

// ---- ケースの終わりに必ず消す（lib/shared_restore.ts に登録する） ----
async function 後始末する(browser: Browser): Promise<void> {
  足した行を控える();
  // ブラックリストIDを控える前に止まり、同じ項目・キーワードの行が2件以上ある（ほかの方が同じ値を足した）ときは、自分の行を決められないので、どれも消さずに知らせる
  const keys = new Set(状態?.鍵 ?? []);
  const 決められない = 台帳を読む().filter((e) => keys.has(e.鍵) && !e.ブラックリストID).map((e) => 実体(e)).filter((f) => f.length > 1).flat();
  const 消さないID = new Set(決められない.map((r) => r.ブラックリストID));
  const rows = 自分の行を引く().filter((r) => !消さないID.has(r.ブラックリストID));
  if (rows.length) await 画面の削除ボタンで消す(browser, rows);
  const left = 自分の行を引く();
  if (left.length) {
    const msg = `【要対応】共有のブラックリストに足した行が消えていない: ${left.map(見せる).join("、")}。画面の削除ボタンで、この行だけを消すこと（控え: ${台帳のパス}）`;
    console.error(`\n${"!".repeat(70)}\n${msg}\n${"!".repeat(70)}\n`);
    throw new Error(msg);
  }
  if (状態) { 台帳を更新する((all) => all.filter((e) => !keys.has(e.鍵))); }
}

// ---- シード ----
export type シードの指定 = {
  /** シードで足す行（画面の新規登録行で1件ずつ登録し、呼び名でブラックリストIDを控える） */
  足す: (行の指定 & { 呼び名: string })[];
  /** ケースの手順で足す行（足す前に無いことを確かめ、足されたら必ず消す） */
  後で足す?: 行の指定[];
  /** シードで足した行が、ケースの手順で変わる値（足す行の呼び名で指す。変わったあとも必ず消す） */
  後で変える?: { 呼び名: string; 変わったあと: 行の指定 }[];
  /** 無いことを確かめるだけの値（項目を問わない指定も可） */
  無い?: { 項目?: 項目名; キーワード: string }[];
};

const 注記 = "正本の「既存のブラックリストをすべて削除する」「N件だけにする」「0件にする」は共有の環境では行わず、控えたブラックリストIDの行（このケースが足した行）だけを見る。" +
  "足した行は、ケースの終わりに画面の削除ボタンで消す（依頼者決定 2026-12-01）。氏名・住所のキーワードには実行の印を付けた（会員登録で入れる値の末尾にも同じ印）。電話番号は数字だけなので印を付けられず、正本の値のまま足す";

async function 整える(browser: Browser, notes: Notes, seedId: string, 指定: シードの指定): Promise<void> {
  // 1. 前の実行の残りを片付ける（控えと DB の両方で確かめられるものだけ）
  const 片付けた = await 前の実行の残りを片付ける(browser);
  if (片付けた.length) reportSeedIssue(seedId, `前の自分の実行が残した行を、控え（${台帳のパス}）と DB の値の両方で確かめて、画面の削除ボタンで消した: ${片付けた.join("、")}`);
  // 2. 足す前の全行を基準に取り、同じ項目・同じキーワードの行が無いことを確かめる（あれば消さずに止める）
  const 基準 = 全行();
  const 変わったあと = (指定.後で変える ?? []).map((v) => v.変わったあと);
  const 確かめる: { 項目?: 項目名; キーワード: string }[] = [...指定.足す, ...(指定.後で足す ?? []), ...変わったあと, ...(指定.無い ?? [])];
  const hit = 基準.filter((r) => 確かめる.some((c) => r.キーワード === c.キーワード && (!c.項目 || r.項目 === c.項目)));
  if (hit.length) throw new Error(`共有のブラックリストに、足す行と同じ項目・同じキーワードの行が既にある: ${hit.map(見せる).join("、")}。ほかの方の行かもしれないので消さずに止めた`);
  // 3. 足す前に控え（ID未確定）を書き、ケースの終わりに必ず消すことを登録する
  const 最大ID = 最大のブラックリストID();
  const 時刻 = new Date().toISOString();
  const 鍵 = (i: number) => `${RUN_MARK}-${seedId}-${i}`;
  const 候補: 台帳の行[] = [
    ...指定.足す.map((r, i) => ({ 鍵: 鍵(i), 実行の印: RUN_MARK, シード: seedId, 候補: [{ 項目: r.項目, キーワード: r.キーワード }, ...(指定.後で変える ?? []).filter((v) => v.呼び名 === r.呼び名).map((v) => v.変わったあと)], ブラックリストID: null, 直前の最大ID: 最大ID, 時刻 })),
    ...(指定.後で足す ?? []).map((r, i) => ({ 鍵: 鍵(100 + i), 実行の印: RUN_MARK, シード: seedId, 候補: [r], ブラックリストID: null, 直前の最大ID: 最大ID, 時刻 })),
  ];
  状態 = { シード: seedId, 鍵: 候補.map((e) => e.鍵), 基準 };
  台帳を更新する((rows) => [...rows, ...候補]);
  registerRestore(`共有のブラックリストに足した行（${seedId}）`, { 基準の行数: 基準.length, 控え: 台帳のパス },
    async () => { await 後始末する(browser); },
    async () => 自分の行を引く().length === 0);
  // 4. 画面の新規登録行で1件ずつ足し、ブラックリストIDを控える
  if (指定.足す.length) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      const bl = new M0813BlacklistPage(page);
      await bl.開く();
      for (let i = 0; i < 指定.足す.length; i++) {
        const r = 指定.足す[i];
        await bl.新規登録行で項目を選ぶ(r.項目);
        await bl.新規登録行のキーワードを入れる(r.キーワード);
        const status = await bl.登録する();
        const msg = await bl.メッセージ();
        if (status >= 400 || !bl.一覧の画面か() || msg.エラー.length) {
          throw new Error(`ブラックリストに${r.項目}「${r.キーワード}」を登録できない（応答 ${status}・画面 ${bl.いまのパス}・エラー: ${msg.エラー.join(" / ") || "なし"}）`);
        }
        const got = await bl.一致する行(r.項目, r.キーワード);
        if (got.length !== 1) throw new Error(`登録した${r.項目}「${r.キーワード}」の行が一覧に ${got.length} 件ある（1件のはず）`);
        const id = got[0].ブラックリストID;
        台帳を更新する((rows) => rows.map((e) => (e.鍵 === 鍵(i) ? { ...e, ブラックリストID: id } : e)));
        notes.set(r.呼び名, id);
        const diff = 他の行の変化();
        if (diff.length) throw new Error(`登録の前後で、ほかの方の行が変わった: ${diff.join(" ／ ")}`);
      }
    });
  }
  reportSeedIssue(seedId, 注記);
}

const 呼び名 = (番号: string): string => `〔ブラックリストID-M0813-${番号}〕`;

// ---- ケースの値（シード・ケースで同じ値を使う） ----
export const 値 = {
  電話03: "0312345678",
  電話090: "09012345678",
  電話0698765432: "0698765432",
  電話09087654321: "09087654321",
  電話0398765042: "0398765042",
  住所の数字: "09012345678",
  黒田太郎: () => 印("黒田太郎"),
  千代田区一丁目1: () => 印("東京都千代田区一丁目1"),
  大阪北区一丁目1: () => 印("大阪府大阪市北区一丁目1"),
  氏名001: () => 印("黒田太郎-001"),
  住所001: () => 印("東京都千代田区一丁目1-001"),
  基準氏名013: () => 印("基準氏名-013"),
};

defineSeed("S-M08-13-CASE-001", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [
    { 項目: "氏名", キーワード: 値.氏名001(), 呼び名: 呼び名("001A") },
    { 項目: "電話番号", キーワード: 値.電話03, 呼び名: 呼び名("001B") },
    { 項目: "住所", キーワード: 値.住所001(), 呼び名: 呼び名("001C") },
  ] });
});
defineSeed("S-M08-13-CASE-013", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "氏名", キーワード: 値.基準氏名013(), 呼び名: 呼び名("013") }], 後で足す: [{ 項目: "電話番号", キーワード: 値.電話090 }] });
});
defineSeed("S-M08-13-CASE-014", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, {
    足す: [{ 項目: "電話番号", キーワード: 値.電話03, 呼び名: 呼び名("014") }],
    後で変える: [{ 呼び名: 呼び名("014"), 変わったあと: { 項目: "電話番号", キーワード: 値.電話0698765432 } }],
  });
});
defineSeed("S-M08-13-CASE-022", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "住所", キーワード: 値.住所の数字, 呼び名: 呼び名("022") }], 後で足す: [{ 項目: "電話番号", キーワード: 値.電話090 }] });
});
defineSeed("S-M08-13-CASE-029", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [], 後で足す: [{ 項目: "氏名", キーワード: 値.黒田太郎() }] });
});
defineSeed("S-M08-13-CASE-030", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, {
    足す: [{ 項目: "電話番号", キーワード: 値.電話03, 呼び名: 呼び名("030") }],
    後で変える: [{ 呼び名: 呼び名("030"), 変わったあと: { 項目: "電話番号", キーワード: 値.電話09087654321 } }],
  });
});
defineSeed("S-M08-13-CASE-031", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "住所", キーワード: 値.千代田区一丁目1(), 呼び名: 呼び名("031") }] });
});
defineSeed("S-M08-13-CASE-032", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "氏名", キーワード: 値.黒田太郎(), 呼び名: 呼び名("032") }] });
});
defineSeed("S-M08-13-CASE-033", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "電話番号", キーワード: 値.電話03, 呼び名: 呼び名("033") }] });
});
defineSeed("S-M08-13-CASE-034", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "住所", キーワード: 値.千代田区一丁目1(), 呼び名: 呼び名("034") }] });
});
defineSeed("S-M08-13-CASE-035", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "住所", キーワード: 値.住所の数字, 呼び名: 呼び名("035") }], 無い: [{ 項目: "電話番号", キーワード: 値.電話090 }] });
});
defineSeed("S-M08-13-CASE-036", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "氏名", キーワード: 値.黒田太郎(), 呼び名: 呼び名("036") }] });
});
defineSeed("S-M08-13-CASE-037", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "電話番号", キーワード: 値.電話03, 呼び名: 呼び名("037") }] });
});
defineSeed("S-M08-13-CASE-038", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "住所", キーワード: 値.千代田区一丁目1(), 呼び名: 呼び名("038") }] });
});
defineSeed("S-M08-13-CASE-039", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, { 足す: [{ 項目: "住所", キーワード: 値.大阪北区一丁目1(), 呼び名: 呼び名("039") }] });
});
defineSeed("S-M08-13-GF-042", async ({ browser, notes, seed }) => {
  await 整える(browser, notes, seed.シードID, {
    足す: [{ 項目: "氏名", キーワード: 値.電話0398765042, 呼び名: 呼び名("042") }],
    後で変える: [{ 呼び名: 呼び名("042"), 変わったあと: { 項目: "電話番号", キーワード: 値.電話0398765042 } }],
  });
});
