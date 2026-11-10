/**
 * M15-10 アーキタイプ登録CSV（管理画面）。正本: cases/M15-10_test_cases.tsv
 *
 * - 正本の「CSVファイルのアップロード」ボタンは、画面では「CSVファイルをアップロード」。「検索する >」は「検索する」（M15-08 と同じ）。
 * - 「…csvを選択する」は、画面の「ファイルを選択」を押し、開いたファイル選択でシードが試験端末に保存したファイルを選ぶ。
 * - 「OS標準のファイル選択ウィンドウ」は、ブラウザが開こうとしたファイル選択を Playwright が受け取ったことで確かめる（自動の試験では OS の窓は出ない）。
 * - 「開発者ツールで…」は、画面の要素をスクリプトで消す・書き換える。
 * - 代表カード名「Test Card」「Test Card M1510-037-A」、041・046 のキー、034〜036 の名前は実行の印つき（seeds/m15-10.ts の冒頭）。
 *
 * 実装しないケース:
 * - 007: シード S-M15-10-UPDATE-BLANK-007 の記事「ART-1」との紐付けが DB での準備
 */
import { Page, test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { loginAdmin, Account } from "../../lib/session";
import { アーキタイプ, アーキタイプの記録, キーのアーキタイプ, 日本語名のアーキタイプ, 語を含む日本語名 } from "../../db/m15_10_archetype";
import { ArchetypeSearchPage, CSV取り込みのパス, pathOf } from "../../pages/admin/m15_08_archetype_search";
import {
  ArchetypeCsvPage, CSVアップロードのパス, アップロードの結果, アーキタイプの選択肢を探す, デッキ一覧を開く, 取込ファイル, 完了の文, 編集画面の表示, 題名,
} from "../../pages/admin/m15_10_archetype_csv";
import { M1510_ADMIN, M1510L_ADMIN, キー041, キー046, テストカード, テストカード037, 連携 } from "../../seeds/m15-10";
import "../../seeds/m15-10";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const P = "Pioneer";
const 題名の文 = "アーキタイプ登録CSVアップロード";
const 並べる = (a: string[]) => [...a].sort();

async function ログイン(page: Page, who: Account = M1510_ADMIN): Promise<void> {
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, who);
}

/** アップロードの結果を注記に残す（画面のメッセージ・応答） */
async function 結果を残す(c: ArchetypeCsvPage, r: アップロードの結果): Promise<void> {
  if (!r.送った) note("「CSVファイルをアップロード」を押したが、画面が移らなかった");
  const ok = await c.完了メッセージの文();
  const ng = await c.エラーの文();
  note(`アップロードの応答 ${r.応答 ?? "なし"}・移った画面 ${pathOf(r.url)}${ok.length ? `・完了のメッセージ「${ok.join(" / ")}」` : ""}${ng.length ? `・エラー「${ng.join(" / ")}」` : ""}`);
}

/**
 * 手順1〜3（開く・選ぶ・アップロード）と、手順4（DBで確認）がある型。手順4で読んだ値を期待結果で確かめる
 */
function 取込んでDBを見る<T>(ファイル: string, 読む: (ctx: CaseCtx) => T, 確かめる: (v: T, ctx: CaseCtx) => 確かめ[]) {
  return async (ctx: CaseCtx) => {
    const { page, step, expected } = ctx;
    await ログイン(page);
    const c = new ArchetypeCsvPage(page);
    await step(1, async () => { await c.開く(); });
    await step(2, async () => { await c.ファイルを選ぶ(取込ファイル(ファイル)); });
    await step(3, async () => { await 結果を残す(c, await c.アップロードを押す()); });
    let v: T | undefined;
    await step(4, async () => { v = 読む(ctx); });
    await expected(async () => {
      for (const x of 確かめる(v as T, ctx)) expect.soft(x.実際, x.項目).toEqual(x.期待);
    });
  };
}

/** 手順1〜3だけ（画面を見る）型 */
function 取込んで画面を見る(ファイル: string, 確かめる: (c: ArchetypeCsvPage) => Promise<確かめ[]>) {
  return async ({ page, step, expected }: CaseCtx) => {
    await ログイン(page);
    const c = new ArchetypeCsvPage(page);
    await step(1, async () => { await c.開く(); });
    await step(2, async () => { await c.ファイルを選ぶ(取込ファイル(ファイル)); });
    await step(3, async () => { const r = await c.アップロードを押す(); await 結果を残す(c, r); });
    await expected(async () => {
      for (const x of await 確かめる(c)) expect.soft(x.実際, x.項目).toEqual(x.期待);
    });
  };
}

/** 期待結果の確かめ1つ（項目・実際・期待）。期待結果の中で expect.soft(実際, 項目).toEqual(期待) にする */
type 確かめ = { 項目: string; 実際: unknown; 期待: unknown };
const k = (項目: string, 実際: unknown, 期待: unknown): 確かめ => ({ 項目, 実際, 期待 });
const 色 = (rec: アーキタイプの記録 | null | undefined, want: string[], what: string): 確かめ => k(`${what}のカラー`, 並べる(rec?.カラー ?? []), 並べる(want));

// ---------------------------------------------------------------------------
// 画面の遷移（001〜003）
// ---------------------------------------------------------------------------

caseTest("IT-M15-10-001", async ({ page, step, expected }) => {
  await ログイン(page);
  const s = new ArchetypeSearchPage(page);
  await step(1, async () => { await s.開く(); });
  await step(2, async () => { await s.CSV取り込みを押す(); });
  await expected(async () => {
    expect.soft(pathOf(page.url()), "移った画面のアドレス（アーキタイプ登録CSVアップロード画面）").toBe(CSV取り込みのパス());
    expect.soft(await 題名(page), "移った画面の題名").toBe(題名の文);
  });
});

caseTest("IT-M15-10-002", async ({ page, step, expected }) => {
  await ログイン(page);
  const s = new ArchetypeSearchPage(page);
  await step(1, async () => { await s.開く(); });
  await step(2, async () => {
    await s.検索する();
    expect(pathOf(page.url()), "アーキタイプ管理(検索結果)画面のアドレス").toMatch(/\/archetype\/search\/\d+$/);
  });
  await step(3, async () => { await s.CSV取り込みを押す(); });
  await expected(async () => {
    expect.soft(pathOf(page.url()), "移った画面のアドレス（アーキタイプ登録CSVアップロード画面）").toBe(CSV取り込みのパス());
    expect.soft(await 題名(page), "移った画面の題名").toBe(題名の文);
  });
});

caseTest("IT-M15-10-003", async ({ page, step, expected }) => {
  await ログイン(page);
  const c = new ArchetypeCsvPage(page);
  let 開いた = false;
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { 開いた = await c.ファイル選択を開く(); });
  note("自動の試験では OS の窓は出ないので、「ファイルを選択」を押したときにブラウザがファイル選択を開こうとしたこと（Playwright がファイル選択を受け取ったこと）で確かめた");
  await expected(async () => {
    expect(開いた, "「ファイルを選択」を押してファイル選択のウィンドウが開いた").toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 新規登録・更新（004〜018）
// ---------------------------------------------------------------------------

caseTest("IT-M15-10-004", 取込んでDBを見る("valid-new-004.csv",
  () => キーのアーキタイプ("新規アーキタイプ-004", "New Archetype-M1510-004", P),
  (rows) => [k("日本語名「新規アーキタイプ-004」・英語名「New Archetype-M1510-004」・フォーマット Pioneer の削除されていないアーキタイプの件数", rows.length, 1)]));

caseTest("IT-M15-10-005", 取込んで画面を見る("valid-new-005.csv", async (c) => {
  const ok = await c.完了メッセージの文();
  return [
    k("戻った画面のアドレス（アーキタイプ登録CSVアップロード画面）", pathOf(c.page.url()), CSVアップロードのパス()),
    k(`登録完了のメッセージ「${完了の文}」が表示されている（表示: ${ok.join(" / ") || "なし"}）`, ok.includes(完了の文), true),
  ];
}));

caseTest("IT-M15-10-006", 取込んでDBを見る("update-blank-006.csv",
  ({ notes }) => ({ rec: アーキタイプ(notes.get("〔アーキタイプID-M1510-006〕")), keys: キーのアーキタイプ("既存JP-006", "Existing EN-006", P) }),
  (v, { notes }) => {
    const id = notes.get("〔アーキタイプID-M1510-006〕");
    return [
      k(`ID ${id} の公開状態`, v.rec?.公開状態, "公開"),
      k("同じキーの削除されていないアーキタイプ（ID）", v.keys.map((r) => r.ID), [id]),
    ];
  }));

caseTest("IT-M15-10-008", 取込んでDBを見る("key-nonmatch.csv",
  ({ notes }) => ({
    base: notes.get("〔アーキタイプID-M1510-008〕"),
    日だけ: キーのアーキタイプ("相違JP", "Base EN", P),
    英だけ: キーのアーキタイプ("基準JP", "Different EN", P),
    形式だけ: キーのアーキタイプ("基準JP", "Base EN", "Modern"),
  }),
  (v) => ([["日だけ", "日本語名だけが異なる行（相違JP・Base EN・Pioneer）"], ["英だけ", "英語名だけが異なる行（基準JP・Different EN・Pioneer）"], ["形式だけ", "フォーマットだけが異なる行（基準JP・Base EN・Modern）"]] as const)
    .flatMap(([key, what]) => [
      k(`${what}のアーキタイプの件数`, v[key].length, 1),
      k(`${what}のアーキタイプが基準（ID ${v.base}）と別のIDである`, v[key].some((r) => r.ID === v.base), false),
    ])));

caseTest("IT-M15-10-010", 取込んでDBを見る("representative-card.csv",
  () => キーのアーキタイプ("代表カード試験JP", "Representative Test EN", P),
  (rows, { notes }) => [
    k("「代表カード試験JP」の削除されていないアーキタイプの件数", rows.length, 1),
    k(`「代表カード試験JP」の代表カード画像（カード名「${テストカード}」）`, rows[0]?.代表カード画像ID, notes.get("〔画像ID-M1510-共有C〕")),
  ]));

caseTest("IT-M15-10-011", 取込んでDBを見る("representative-unknown.csv",
  () => キーのアーキタイプ("代表未解決JP", "Representative Unknown EN", P),
  (rows) => [
    k("「代表未解決JP」の削除されていないアーキタイプの件数（新規登録）", rows.length, 1),
    k("「代表未解決JP」の代表カード画像（未設定は空）", rows[0]?.代表カード画像ID, ""),
  ]));

caseTest("IT-M15-10-012", 取込んでDBを見る("update-blank-012.csv",
  ({ notes }) => アーキタイプ(notes.get("〔アーキタイプID-M1510-012〕")),
  (rec, { notes }) => [k(`ID ${notes.get("〔アーキタイプID-M1510-012〕")} の代表カード画像`, rec?.代表カード画像ID, notes.get("〔画像ID-M1510-共有A〕"))]));

caseTest("IT-M15-10-013", 取込んでDBを見る("color-replace.csv",
  ({ notes }) => アーキタイプ(notes.get("〔アーキタイプID-M1510-013〕")),
  (rec, { notes }) => [色(rec, ["青", "白"], `ID ${notes.get("〔アーキタイプID-M1510-013〕")} `)]));

caseTest("IT-M15-10-014", 取込んでDBを見る("color-partial.csv",
  ({ notes }) => アーキタイプ(notes.get("〔アーキタイプID-M1510-014〕")),
  (rec, { notes }) => [色(rec, ["青"], `ID ${notes.get("〔アーキタイプID-M1510-014〕")} `)]));

caseTest("IT-M15-10-015", 取込んでDBを見る("color-preserve.csv",
  ({ notes }) => ({ a: アーキタイプ(notes.get("〔アーキタイプID-M1510-015A〕")), b: アーキタイプ(notes.get("〔アーキタイプID-M1510-015B〕")) }),
  (v, { notes }) => [
    色(v.a, ["緑"], `「色」が空の ID ${notes.get("〔アーキタイプID-M1510-015A〕")} `),
    色(v.b, ["黒"], `「色」がカンマだけの ID ${notes.get("〔アーキタイプID-M1510-015B〕")} `),
  ]));

caseTest("IT-M15-10-016", 取込んで画面を見る("color-invalid.csv", async (c) => {
  const errors = await c.エラーの文();
  const 表示 = errors.join(" / ") || "なし";
  return [
    k("戻った画面のアドレス（アーキタイプ登録CSVアップロード画面）", pathOf(c.page.url()), CSVアップロードのパス()),
    // 「未定義色A」の中の「色」と取り違えないよう、項目名としての「色」（区切りの前後）を探す
    k(`項目「色」を示すエラーがある（表示: ${表示}）`, errors.some((e) => /(^|[\s「(（:：])色([\s」)）:：]|$)/.test(e)), true),
    k(`CSVの2行目を示すエラーがある（表示: ${表示}）`, errors.some((e) => /(^|[^\d])2\s*行目/.test(e)), true),
  ];
}));

caseTest("IT-M15-10-017", 取込んで画面を見る("format-unknown-017.csv", async (c) => {
  const errors = await c.エラーの文();
  return [
    k("表示している画面のアドレス（アーキタイプ登録CSVアップロード画面）", pathOf(c.page.url()), CSVアップロードのパス()),
    k(`フォーマット「UnknownFormat」が存在しないことを示すメッセージがある（表示: ${errors.join(" / ") || "なし"}）`, errors.some((e) => e.includes("フォーマット") && e.includes("UnknownFormat")), true),
  ];
}));

caseTest("IT-M15-10-018", 取込んでDBを見る("format-unknown-018.csv",
  () => 日本語名のアーキタイプ("未登録フォーマットJP-018"),
  (rows) => [k("「未登録フォーマットJP-018」の削除されていないアーキタイプの件数", rows.length, 0)]));

// ---------------------------------------------------------------------------
// 正規化・取消・なりすまし対策（027〜030）
// ---------------------------------------------------------------------------

caseTest("IT-M15-10-027", 取込んでDBを見る("normalized.csv",
  () => 語を含む日本語名("正規化JP", "Normalized EN"),
  (rows) => [
    k("日本語名に「正規化JP」を含み英語名「Normalized EN」の削除されていないアーキタイプの件数", rows.length, 1),
    k("登録された日本語名（BOM・ゼロ幅スペースを含まない）", rows[0]?.名日, "正規化JP"),
    k("登録された日本語名の文字の並びに BOM・ゼロ幅スペースがある", /efbbbf|e2808b/.test(rows[0]?.符号 ?? ""), false),
  ]));

caseTest("IT-M15-10-028", 取込んでDBを見る("rollback-required-error.csv",
  () => ({ 一: 日本語名のアーキタイプ("取消確認1行目JP"), 二: 日本語名のアーキタイプ("取消確認2行目JP") }),
  (v) => [
    k("エラーより前に処理された「取消確認1行目JP」の削除されていないアーキタイプの件数", v.一.length, 0),
    k("「取消確認2行目JP」の削除されていないアーキタイプの件数", v.二.length, 0),
  ]));

caseTest("IT-M15-10-029", async ({ page, step, expected }) => {
  await ログイン(page);
  const c = new ArchetypeCsvPage(page);
  let r: アップロードの結果 | undefined;
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.ファイルを選ぶ(取込ファイル("csrf-missing.csv")); });
  await step(3, async () => { await c.トークンを消す(); });
  await step(4, async () => { r = await c.アップロードを押す(); await 結果を残す(c, r); });
  await expected(async () => {
    expect(r?.応答, "アップロードの要求への応答（アクセス拒否＝403）").toBe(403);
  });
});

caseTest("IT-M15-10-030", async ({ page, step, expected }) => {
  await ログイン(page);
  const c = new ArchetypeCsvPage(page);
  let rows: アーキタイプの記録[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.ファイルを選ぶ(取込ファイル("csrf-tamper.csv")); });
  await step(3, async () => { await c.トークンを書き換える("invalid-token"); });
  await step(4, async () => { await 結果を残す(c, await c.アップロードを押す()); });
  await step(5, async () => { rows = 日本語名のアーキタイプ("トークン改ざんJP"); });
  await expected(async () => {
    expect(rows.length, "「トークン改ざんJP」の削除されていないアーキタイプの件数").toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 連携（034〜036）
// ---------------------------------------------------------------------------

/** 連携の手順1〜4（ログイン・開く・選んでアップロード・完了の確認） */
async function 連携で取り込む({ page, step }: CaseCtx, ファイル: string): Promise<void> {
  const c = new ArchetypeCsvPage(page);
  await step(1, async () => { await ログイン(page, M1510L_ADMIN); });
  await step(2, async () => { await c.開く(); });
  await step(3, async () => {
    await c.ファイルを選ぶ(取込ファイル(ファイル));
    await 結果を残す(c, await c.アップロードを押す());
  });
  await step(4, async () => {
    expect.soft(await c.完了メッセージの文(), "登録完了のメッセージ").toContain(完了の文);
    expect(pathOf(page.url()), "戻った画面のアドレス（アーキタイプ登録CSVアップロード画面）").toBe(CSVアップロードのパス());
  });
}

caseTest("IT-M15-10-034", async (ctx) => {
  const { page, step, expected } = ctx;
  const { アーキタイプ: a, フォーマット: f } = 連携["034"];
  let found: { 候補: string[]; 選択肢: string[] } = { 候補: [], 選択肢: [] };
  await 連携で取り込む(ctx, "ArcM1510L001.csv");
  await step(5, async () => { await デッキ一覧を開く(page); });
  await step(6, async () => { found = await アーキタイプの選択肢を探す(page, a); });
  await expected(async () => {
    expect.soft(found.候補.some((t) => t.includes(a) && t.includes(f)), `開いた選択肢に「${a}」と「${f}」の両方を含むものがある（候補: ${found.候補.join(" / ") || "なし"}）`).toBe(true);
    expect.soft(found.選択肢.some((t) => t.includes(a) && t.includes(f)), `検索条件「アーキタイプ」の選択肢に「${a}」と「${f}」の両方を含むものがある（選択肢: ${found.選択肢.join(" / ") || "なし"}）`).toBe(true);
  });
});

caseTest("IT-M15-10-035", async (ctx) => {
  const { page, step, expected } = ctx;
  const { アーキタイプ: a, フォーマット: f } = 連携["035"];
  const s = new ArchetypeSearchPage(page);
  let rows: Awaited<ReturnType<ArchetypeSearchPage["結果の行"]>> = [];
  await 連携で取り込む(ctx, "ArcM1510L002.csv");
  await step(5, async () => { await s.開く(); });
  await step(6, async () => { await s.名前で検索する(a); });
  await step(7, async () => { rows = (await s.結果の行()).filter((r) => r.名日 === a); });
  await expected(async () => {
    expect.soft(rows.length, `検索結果一覧の日本語名「${a}」の行の数`).toBe(1);
    expect.soft(rows[0]?.名英, "その行の英語名").toBe(a);
    expect.soft(rows[0]?.フォーマット, "その行のフォーマット名").toBe(f);
    expect.soft(rows[0]?.カラー, "その行のカラー").toBe("青/白");
  });
});

caseTest("IT-M15-10-036", async (ctx) => {
  const { page, step, expected } = ctx;
  const { アーキタイプ: a, フォーマット: f } = 連携["036"];
  const s = new ArchetypeSearchPage(page);
  await 連携で取り込む(ctx, "ArcM1510L003.csv");
  await step(5, async () => { await s.開く(); });
  await step(6, async () => { await s.名前で検索する(a); });
  await step(7, async () => {
    const hit = (await s.結果の行()).filter((r) => r.名日 === a);
    expect(hit.length, `検索結果一覧の日本語名「${a}」の行の数`).toBe(1);
    await s.名前を押す(hit[0].ID);
  });
  await expected(async () => {
    expect(pathOf(page.url()), "開いた画面のアドレス（アーキタイプ編集画面）").toMatch(/\/archetype\/\d+\/edit$/);
    const v = await 編集画面の表示(page);
    expect.soft(v.公開状態, "公開状態の選択").toBe("公開");
    expect.soft(並べる(v.チェックあり), "チェックされたカラー").toEqual(並べる(["青", "白"]));
    expect.soft(v.チェックなし, "チェックされていないカラーに「赤」がある").toContain("赤");
    expect.soft(v.フォーマット, "フォーマットの選択").toBe(f);
  });
});

// ---------------------------------------------------------------------------
// 代表カード・混在・重ね取込（037〜040）
// ---------------------------------------------------------------------------

caseTest("IT-M15-10-037", 取込んでDBを見る("language-filter-037.csv",
  () => キーのアーキタイプ("代表言語試験JP-M1510-037", "Language Filter EN-M1510-037", P),
  (rows, { notes }) => [
    k("「代表言語試験JP-M1510-037」の削除されていないアーキタイプの件数", rows.length, 1),
    k(`代表カード画像（カード名「${テストカード037}」。フランス語版 ${notes.get("〔画像ID-M1510-037B〕")} は除外）`, rows[0]?.代表カード画像ID, notes.get("〔画像ID-M1510-037A〕")),
  ]));

caseTest("IT-M15-10-038", 取込んでDBを見る("dpm1510-038-mixed.csv",
  ({ notes }) => ({
    rec: アーキタイプ(notes.get("〔アーキタイプID-M1510-038〕")),
    既存: キーのアーキタイプ("既存混在JP-M1510-038", "Mixed-Existing-EN-M1510-038", P),
    新規: キーのアーキタイプ("新規混在JP-M1510-038", "Mixed-New-EN-M1510-038", P),
  }),
  (v, { notes }) => {
    const id = notes.get("〔アーキタイプID-M1510-038〕");
    return [
      k(`既存と一致する2行目: ID ${id} の公開状態`, v.rec?.公開状態, "公開"),
      k("既存のキーの削除されていないアーキタイプ（ID。重複して増えない）", v.既存.map((r) => r.ID), [id]),
      k("3行目: 「新規混在JP-M1510-038」（Mixed-New-EN-M1510-038・Pioneer）の削除されていないアーキタイプの件数", v.新規.length, 1),
    ];
  }));

caseTest("IT-M15-10-039", 取込んでDBを見る("dpm1510-039-replace.csv",
  ({ notes }) => アーキタイプ(notes.get("〔アーキタイプID-M1510-039〕")),
  (rec, { notes }) => [k(`ID ${notes.get("〔アーキタイプID-M1510-039〕")} の代表カード画像`, rec?.代表カード画像ID, notes.get("〔画像ID-M1510-共有C〕"))]));

caseTest("IT-M15-10-040", async ({ page, step, expected }) => {
  await ログイン(page);
  const c = new ArchetypeCsvPage(page);
  const file = 取込ファイル("dpm1510-040-twice.csv");
  let rows: アーキタイプの記録[] = [];
  await step(1, async () => { await c.開く(); });
  await step(2, async () => { await c.ファイルを選ぶ(file); });
  await step(3, async () => { await 結果を残す(c, await c.アップロードを押す()); });
  await step(4, async () => {
    expect(await c.完了メッセージの文(), "1回目の登録完了のメッセージ").toContain(完了の文);
    await c.ファイルを選ぶ(file);
  });
  await step(5, async () => { await 結果を残す(c, await c.アップロードを押す()); });
  await step(6, async () => { rows = キーのアーキタイプ("重ね取込JP-M1510-040", "Twice-EN-M1510-040", P); });
  await expected(async () => {
    expect(rows.length, "日本語名「重ね取込JP-M1510-040」・英語名「Twice-EN-M1510-040」・フォーマット Pioneer の削除されていないアーキタイプの件数").toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 組合せ（041〜046）
// ---------------------------------------------------------------------------

caseTest("IT-M15-10-041", 取込んでDBを見る("m1510-cb041.csv",
  () => キーのアーキタイプ(キー041.名日, キー041.名英, P, true),
  (rows) => [
    k("キーが一致するアーキタイプ（削除済みを含む）の件数", rows.length, 1),
    k("そのアーキタイプが削除済みか", rows[0]?.削除済み, false),
    k("公開状態", rows[0]?.公開状態, "公開"),
    k("代表カード画像（未設定は空）", rows[0]?.代表カード画像ID, ""),
    色(rows[0], ["青"], "そのアーキタイプ"),
  ]));

caseTest("IT-M15-10-042", 取込んでDBを見る("m1510-cb042.csv",
  ({ notes }) => ({ rec: アーキタイプ(notes.get("〔アーキタイプID-M1510-042〕")), keys: キーのアーキタイプ("既存JP-M1510-CB042", "Existing EN-M1510-CB042", P) }),
  (v, { notes }) => {
    const id = notes.get("〔アーキタイプID-M1510-042〕");
    return [
      k(`ID ${id} の公開状態`, v.rec?.公開状態, "公開"),
      k(`ID ${id} の代表カード画像（未設定は空）`, v.rec?.代表カード画像ID, ""),
      色(v.rec, ["青", "白"], `ID ${id} `),
      k("同じキーの削除されていないアーキタイプ（ID。新規に増えない）", v.keys.map((r) => r.ID), [id]),
    ];
  }));

/** 043〜045: 削除済みのIDと、同じキーの削除されていないアーキタイプを読む */
const 削除済みの読み = (n: string) => ({ notes }: CaseCtx) => ({
  id: notes.get(`〔アーキタイプID-M1510-${n}〕`),
  rec: アーキタイプ(notes.get(`〔アーキタイプID-M1510-${n}〕`)),
  keys: キーのアーキタイプ(`削除済JP-M1510-CB${n}`, `Deleted EN-M1510-CB${n}`, P),
});
/** 削除済みのIDは削除済みのまま、別のIDで1件新規登録され、その中身 */
const 削除済みの確かめ = (画像: string, カラー: string[], v: ReturnType<ReturnType<typeof 削除済みの読み>>): 確かめ[] => [
  k(`削除済みの ID ${v.id} が削除済みのまま`, v.rec?.削除済み, true),
  k("同じキーの削除されていないアーキタイプの件数", v.keys.length, 1),
  k(`新しく登録されたアーキタイプのIDが ${v.id} と別`, v.keys.length > 0 && v.keys[0].ID !== v.id, true),
  k("新しく登録されたアーキタイプの公開状態", v.keys[0]?.公開状態, "公開"),
  k("新しく登録されたアーキタイプの代表カード画像（未設定は空）", v.keys[0]?.代表カード画像ID, 画像),
  色(v.keys[0], カラー, "新しく登録されたアーキタイプ"),
];
caseTest("IT-M15-10-043", 取込んでDBを見る("m1510-cb043.csv", 削除済みの読み("043"), (v) => 削除済みの確かめ("", [], v)));
caseTest("IT-M15-10-044", 取込んでDBを見る("m1510-cb044.csv", 削除済みの読み("044"), (v, { notes }) => 削除済みの確かめ(notes.get("〔画像ID-M1510-共有C〕"), ["緑", "黒"], v)));
caseTest("IT-M15-10-045", 取込んでDBを見る("m1510-cb045.csv", 削除済みの読み("045"), (v) => 削除済みの確かめ("", ["緑"], v)));

caseTest("IT-M15-10-046", 取込んでDBを見る("m1510-cb046.csv",
  () => キーのアーキタイプ(キー046.名日, キー046.名英, P, true),
  (rows, { notes }) => [
    k("キーが一致するアーキタイプ（削除済みを含む）の件数", rows.length, 1),
    k("そのアーキタイプが削除済みか", rows[0]?.削除済み, false),
    k("公開状態", rows[0]?.公開状態, "公開"),
    k("代表カード画像", rows[0]?.代表カード画像ID, notes.get("〔画像ID-M1510-共有C〕")),
    色(rows[0], ["青", "白"], "そのアーキタイプ"),
  ]));
