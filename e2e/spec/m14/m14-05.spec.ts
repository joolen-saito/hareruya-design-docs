/**
 * M14-05 カード登録CSVアップロード（管理画面）。正本: cases/M14-05_test_cases.tsv
 *
 * 正本の「カード登録CSVアップロード画面」は、メニュー「カード管理」→「カード一覧」の「CSV取り込み」で開く画面。
 * 正本の「CSVファイルのアップロード」は、画面の「CSVファイルをアップロード」ボタン（確認モーダルは出ず、そのまま取込の要求を送る）。
 * 取込の要求は、成功・失敗とも、この画面へ戻す（画面上部に完了またはエラーのメッセージ）。メッセージは手順の注記に残す。
 * 正本の手順「DBで…を確認する」は、DBを参照して値を読む手順として行い、期待結果でその値を確かめる。
 *
 * 実装しないケース（記録 review/M14-05_progress_2026-11-09.md の振り分けの表）:
 * 002・003・004・017・018・019・021・022・043（取込ファイルの値が正本で決まらない）、020・026（DBでの準備）、073（判断待ち）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseBody, CaseCtx, expect } from "../../lib/case";
import { Notes } from "../../lib/notes";
import { loginAdmin } from "../../lib/session";
import {
  カード, カードIDのカード, カードのカード詳細, カードのリーガリティ, カードの紐付け, カード名英のカード, カード名日のカード, カード詳細, カード詳細の画像, イラストレーターの数,
} from "../../db/m14_05_card_csv";
import { CardCsvUploadPage, 送信結果, 送信結果の文 } from "../../pages/admin/m14_05_card_csv_upload";
import { M1405_ADMIN, m1405File } from "../../seeds/m14-05";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function 開始(page: Parameters<CaseBody>[0]["page"]): Promise<CardCsvUploadPage> {
  await loginAdmin(page, M1405_ADMIN);
  return new CardCsvUploadPage(page);
}

/** 取込ファイルを選んで「CSVファイルをアップロード」を押し、結果を注記に残す */
async function 送る(up: CardCsvUploadPage, file: string): Promise<送信結果> {
  await up.選ぶ(m1405File(file));
  const r = await up.アップロードを押す();
  note(`${file} を送った結果: ${送信結果の文(r)}`);
  return r;
}

const 完了した = (r: 送信結果): boolean => r.送った && r.成功.length > 0 && r.エラー.length === 0;
const エラーが出た = (r: 送信結果): boolean => r.送った && r.エラー.length > 0;

/** カードの状態（カード・カード詳細・画像・紐付け・リーガリティ）を、取込の前後で比べられる形で読む */
function カードの状態(名: string) {
  return カード名英のカード(名).map((c) => ({
    カード: c,
    詳細: カードのカード詳細(c.カードID).map((d) => ({ ...d, 画像: カード詳細の画像(d.詳細ID) })),
    カードタイプ: カードの紐付け(c.カードID, "カードタイプ"), カラー: カードの紐付け(c.カードID, "カラー"), 固有色: カードの紐付け(c.カードID, "固有色"),
    サブタイプ: カードの紐付け(c.カードID, "サブタイプ"), 特殊タイプ: カードの紐付け(c.カードID, "特殊タイプ"), リーガリティ: カードのリーガリティ(c.カードID),
  }));
}

/**
 * 手順が「1. 画面を開く／2. ファイルを選んで送る／3. DBで確かめる」のケースの手順1〜3。期待結果は呼び出す側で確かめる。
 * 読む: 手順3で読む値（取込の前にも読み、取込前の状態として返す）。完了を確かめる: 期待結果が「取込前のまま残る」だけのケースで、
 * 取込が完了しなかったのに残っていて合格になることを防ぐ（完了しなければ手順2で落とす）。
 */
async function 取り込んで読む<T>(
  ctx: Pick<CaseCtx, "page" | "notes" | "step">, file: string, 読む: (notes: Notes) => T, 完了を確かめる = false,
): Promise<{ v: T; r: 送信結果; 前: T }> {
  const up = await 開始(ctx.page);
  const 前 = 読む(ctx.notes);
  let r!: 送信結果;
  let v!: T;
  await ctx.step(1, async () => { await up.open(); });
  await ctx.step(2, async () => {
    r = await 送る(up, file);
    if (完了を確かめる) expect(完了した(r), "取込が完了した（完了のメッセージが出て、エラーのメッセージが無い）").toBe(true);
  });
  await ctx.step(3, async () => { v = 読む(ctx.notes); });
  return { v, r, 前 };
}

const フレームの名 = (f: number): string => (f === 0 ? "Normal" : f === 1 ? "Special" : String(f));

// ---------------------------------------------------------------------------
// 画面の戻り
// ---------------------------------------------------------------------------

caseTest("IT-M14-05-001", async ({ page, step, expected }) => {
  const up = await 開始(page);
  let r!: 送信結果;
  await step(1, async () => { await up.open(); });
  await step(2, async () => {
    expect(await up.選んだファイルの数(), "取込ファイルの欄で選ばれているファイルの数").toBe(0);
    r = await up.アップロードを押す();
    note(`ファイルを選ばずに送った結果: ${送信結果の文(r)}`);
  });
  await expected(async () => {
    // 送信の結果として画面へ戻ること。ブラウザの入力チェックで送られていないときは、元の画面にいても合格にしない
    expect.soft(r.送った, "「CSVファイルをアップロード」で要求が送られた").toBe(true);
    if (r.送った) expect.soft(r.応答, "取込の要求の応答（この画面へ戻す転送）").toBe(302);
    expect.soft(r.戻った画面, "送信のあとの画面").toBe(up.path());
    await expect.soft(up.取込ファイル, "カード登録CSVアップロード画面の取込ファイルの欄").toHaveCount(1);
  });
});

caseTest("IT-M14-05-044", async ({ page, step, expected }) => {
  const up = await 開始(page);
  let r!: 送信結果;
  await step(1, async () => { await up.open(); });
  await step(2, async () => { r = await 送る(up, "m14-05_valid-044.tsv"); });
  await expected(async () => {
    expect.soft(r.送った, "「CSVファイルをアップロード」で要求が送られた").toBe(true);
    if (r.送った) expect.soft(r.応答, "取込の要求の応答（この画面へ戻す転送）").toBe(302);
    expect.soft(r.戻った画面, "送信のあとの画面").toBe(up.path());
    await expect.soft(up.取込ファイル, "カード登録CSVアップロード画面の取込ファイルの欄").toHaveCount(1);
  });
});

// ---------------------------------------------------------------------------
// 新規登録・更新
// ---------------------------------------------------------------------------

caseTest("IT-M14-05-005", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_optional_empty-005.csv", () => カードの状態("M1405 Required Only"));
  await expected(async () => {
  expect.soft(v.length, "カード名(英語)「M1405 Required Only」のカードの数").toBe(1);
  const c = v[0];
  if (!c) return;
  expect.soft(c.詳細.length, "カード詳細の数").toBe(1);
  expect.soft(c.詳細[0]?.レアリティ ?? null, "レアリティ").toBe("Uncommon");
  expect.soft(c.詳細[0]?.レイアウト ?? null, "レイアウト").toBe("Normal");
  expect.soft((c.詳細[0]?.画像 ?? []).filter((i) => !i.裏面).map((i) => i.URL), "表の画像URL").toEqual(["m14-05-required-only-en-005.jpg"]);
  });
});

caseTest("IT-M14-05-010", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_numeric_max-010.csv", () => {
  const d = カード詳細("145001010");
  return { 詳細: d, カード: d ? カードIDのカード(d.カードID) : null };
});
  await expected(async () => {
  expect.soft(v.詳細?.カードID ?? null, "カード詳細ID 145001010 のカード（控えたカードID）").toBe(notes.get("〔カードID-M1405-010〕"));
  expect.soft(v.カード?.点数で見たマナコスト ?? null, "点数で見たマナコスト").toBe(10);
  expect.soft(v.詳細?.カードNo ?? null, "カードNo").toBe("16");
  expect.soft(v.詳細?.Foil ?? null, "Foil").toBe(1);
  });
});

caseTest("IT-M14-05-035", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_bom_zwsp_crlf-035.csv", () => ({
  除いた名: カード名英のカード("M1405 BOM Card"), 入れた名: カード名英のカード("M1405 BOM​ Card"),
}));
  await expected(async () => {
  expect.soft(v.除いた名.length, "カード名(英語)「M1405 BOM Card」（ゼロ幅スペースを除いた名）のカードの数").toBe(1);
  expect.soft(v.入れた名.length, "ゼロ幅スペースを含んだままの名のカードの数").toBe(0);
  });
});

caseTest("IT-M14-05-048", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_power_toughness-048.csv", () => ({ カード: カード名英のカード("M1405-048-A"), 詳細: カード詳細("14520481") }));
  await expected(async () => {
  expect.soft(v.カード.length, "カード名(英語)「M1405-048-A」のカードの数").toBe(1);
  expect.soft(v.カード[0]?.パワー ?? null, "カードのパワー").toBe("3");
  expect.soft(v.カード[0]?.タフネス ?? null, "カードのタフネス").toBe("4");
  expect.soft(v.詳細?.カードID ?? null, "カード詳細ID 14520481 のカード").toBe(v.カード[0]?.カードID ?? "（カードが無い）");
  expect.soft(v.詳細?.パワー ?? null, "カード詳細のパワー").toBe("3");
  expect.soft(v.詳細?.タフネス ?? null, "カード詳細のタフネス").toBe("4");
  });
});

caseTest("IT-M14-05-057", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_unique_color-057.csv", () => カード名英のカード("M1405-057-A").map((c) => カードの紐付け(c.カードID, "固有色")));
  await expected(async () => {
  expect.soft(v.length, "カード名(英語)「M1405-057-A」のカードの数").toBe(1);
  expect.soft(v[0] ?? [], "固有色（英語名の順）").toEqual(["Black", "Colorless", "Green", "Red"]);
  });
});

caseTest("IT-M14-05-058", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_illustrator_new-058.csv", () => ({
  イラストレーター: イラストレーターの数("M1405-058-Illustrator"), カード: カード名英のカード("M1405-058-A"), 詳細: カード詳細("14520581"),
}));
  await expected(async () => {
  expect.soft(v.イラストレーター, "イラストレーターのマスタの「M1405-058-Illustrator」の数").toBe(1);
  expect.soft(v.カード.length, "カード名(英語)「M1405-058-A」のカードの数").toBe(1);
  expect.soft(v.詳細?.イラストレーター ?? null, "カード詳細ID 14520581 のイラストレーター").toBe("M1405-058-Illustrator");
  });
});

caseTest("IT-M14-05-060", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_frame_values-060.csv", () => ({
  A: カード名英のカード("M1405-060-A").flatMap((c) => カードのカード詳細(c.カードID)), B: カード名英のカード("M1405-060-B").flatMap((c) => カードのカード詳細(c.カードID)),
}));
  await expected(async () => {
  expect.soft(v.A.map((d) => フレームの名(d.フレーム)), "「M1405-060-A」のカード詳細のフレーム").toEqual(["Normal"]);
  expect.soft(v.B.map((d) => フレームの名(d.フレーム)), "「M1405-060-B」のカード詳細のフレーム").toEqual(["Special"]);
  });
});

caseTest("IT-M14-05-061", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_unique_color_invalid-061.csv", () => カード名英のカード("M1405-061-A").map((c) => カードの紐付け(c.カードID, "固有色")));
  await expected(async () => {
  note(`カード名(英語)「M1405-061-A」のカードの数: ${v.length}（取込が${完了した(r) ? "完了した" : "完了していない"}）`);
  expect.soft(v.flat().filter((x) => x === "Purple"), "対象カードの固有色のうち「Purple」").toEqual([]);
  });
});

caseTest("IT-M14-05-062", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_frame_invalid-062.csv", () => カード名英のカード("M1405-062-A").flatMap((c) => カードのカード詳細(c.カードID)));
  await expected(async () => {
  // フレームは Normal（通常）・Special（特殊）の2種の値で持つ。そのどちらでもない値（Rainbow）で保存されていないこと
  note(`カード名(英語)「M1405-062-A」のカード詳細: ${v.length ? v.map((d) => `${d.詳細ID}=フレーム ${フレームの名(d.フレーム)}`).join("、") : "無い"}（取込が${完了した(r) ? "完了した" : "完了していない"}）`);
  expect.soft(v.map((d) => フレームの名(d.フレーム)).filter((f) => f !== "Normal" && f !== "Special"), "対象カードのフレームのうち、Normal・Special 以外の値").toEqual([]);
  });
});

caseTest("IT-M14-05-063", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_cardset_registered-063.csv", () => カード名英のカード("M1405-063-A").flatMap((c) => カードのカード詳細(c.カードID)));
  await expected(async () => {
  expect.soft(v.map((d) => d.カードセット), "対象カードのカード詳細のカードセット").toEqual(["Aether Revolt"]);
  });
});
caseTest("IT-M14-05-064", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_rarity_registered-064.csv", () => カード名英のカード("M1405-064-A").flatMap((c) => カードのカード詳細(c.カードID)));
  await expected(async () => {
  expect.soft(v.map((d) => d.レアリティ), "対象カードのカード詳細のレアリティ").toEqual(["Uncommon"]);
  });
});
caseTest("IT-M14-05-065", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_layout_registered-065.csv", () => カード名英のカード("M1405-065-A").flatMap((c) => カードのカード詳細(c.カードID)));
  await expected(async () => {
  expect.soft(v.map((d) => d.レイアウト), "対象カードのカード詳細のレイアウト").toEqual(["Normal"]);
  });
});
caseTest("IT-M14-05-066", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_promo_registered-066.csv", () => カード名英のカード("M1405-066-A").flatMap((c) => カードのカード詳細(c.カードID)));
  await expected(async () => {
  expect.soft(v.map((d) => d.プロモ種別), "対象カードのカード詳細のプロモ種別").toEqual(["Promotion"]);
  });
});
caseTest("IT-M14-05-067", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_color_order_registered-067.csv", () => カード名英のカード("M1405-067-A"));
  await expected(async () => {
  expect.soft(v.map((c) => c.色順), "対象カードの色順").toEqual(["マルチ-白青"]);
  });
});

caseTest("IT-M14-05-068", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_mixed-068.csv", () => ({
  A: カード名英のカード("M1405-068-A"), B: カード名英のカード("M1405-068-B"), 詳細A: カード詳細("14520681"), 詳細B: カード詳細("14520682"),
}));
  await expected(async () => {
  const 控えたB = notes.get("〔カードID-M1405-068〕");
  expect.soft(v.A.length, "「M1405-068-A」のカードの数").toBe(1);
  expect.soft(v.詳細A?.カードID ?? null, "カード詳細ID 14520681 のカード").toBe(v.A[0]?.カードID ?? "（カードが無い）");
  expect.soft(v.A[0] ? カードのカード詳細(v.A[0].カードID).length : 0, "「M1405-068-A」のカード詳細の数").toBe(1);
  expect.soft(v.A[0]?.点数で見たマナコスト ?? null, "「M1405-068-A」の点数で見たマナコスト").toBe(2);
  expect.soft(v.B.map((c) => c.カードID), "「M1405-068-B」のカード（既存の控えたカードIDの1件のまま）").toEqual([控えたB]);
  expect.soft(v.詳細B?.カードID ?? null, "カード詳細ID 14520682 のカード").toBe(控えたB);
  expect.soft(v.B[0]?.点数で見たマナコスト ?? null, "「M1405-068-B」の点数で見たマナコスト").toBe(5);
  });
});

caseTest("IT-M14-05-069", async ({ page, step, expected }) => {
  const up = await 開始(page);
  const file = "m14-05_repeat-069.csv";
  let v!: { カード: カード[]; 詳細: ReturnType<typeof カード詳細>; 詳細の数: number };
  await step(1, async () => { await up.open(); });
  await step(2, async () => { await 送る(up, file); });
  await step(3, async () => {
    expect(up.page.url().endsWith(up.path()), "1回目の取込のあと、カード登録CSVアップロード画面へ戻った").toBe(true);
    await 送る(up, file);
  });
  await step(4, async () => {
    const カード = カード名英のカード("M1405-069-A");
    v = { カード, 詳細: カード詳細("14520691"), 詳細の数: カード.reduce((n, c) => n + カードのカード詳細(c.カードID).length, 0) };
  });
  await expected(async () => {
    expect.soft(v.カード.length, "「M1405-069-A」のカードの数").toBe(1);
    expect.soft(v.詳細の数, "「M1405-069-A」のカード詳細の数").toBe(1);
    expect.soft(v.詳細?.カードID ?? null, "カード詳細ID 14520691 のカード").toBe(v.カード[0]?.カードID ?? "（カードが無い）");
    expect.soft(v.カード[0]?.点数で見たマナコスト ?? null, "点数で見たマナコスト").toBe(3);
  });
});

caseTest("IT-M14-05-070", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_single_value-070.csv", () => カードの状態("M1405-070-A"));
  await expected(async () => {
  expect.soft(v.length, "「M1405-070-A」のカードの数").toBe(1);
  expect.soft(v[0]?.カードタイプ ?? [], "カードタイプ").toEqual(["Creature"]);
  expect.soft(v[0]?.カラー ?? [], "カラー").toEqual(["White"]);
  expect.soft(v[0]?.サブタイプ ?? [], "サブタイプ").toEqual(["Adventure"]);
  expect.soft(v[0]?.特殊タイプ ?? [], "特殊タイプ").toEqual(["Basic"]);
  });
});

caseTest("IT-M14-05-071", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_format_restricted-071.csv", () => カードの状態("M1405-071-A"));
  await expected(async () => {
  expect.soft(v.length, "「M1405-071-A」のカードの数").toBe(1);
  expect.soft(v[0]?.リーガリティ ?? [], "対象カードのリーガリティ（フォーマットとリーガリティ）").toEqual([{ フォーマット: "Modern", リーガリティ: "制限" }]);
  });
});

caseTest("IT-M14-05-072", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_format_banned-072.csv", () => カードの状態("M1405-072-A"));
  await expected(async () => {
  expect.soft(v.length, "「M1405-072-A」のカードの数").toBe(1);
  expect.soft(v[0]?.リーガリティ ?? [], "対象カードのリーガリティ（フォーマットとリーガリティ）").toEqual([{ フォーマット: "Modern", リーガリティ: "禁止" }]);
  });
});

// ---------------------------------------------------------------------------
// 列ごとの取り込み方（空・分割・同名の行）
// ---------------------------------------------------------------------------

caseTest("IT-M14-05-027", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_back_empty-027.csv", () => カード詳細("145001027"));
  await expected(async () => {
  expect.soft(v?.カードID ?? null, "カード詳細ID 145001027 のカード（控えたカードID）").toBe(notes.get("〔カードID-M1405-027〕"));
  expect.soft(v?.裏面詳細ID ?? null, "カード詳細ID 145001027 の裏面カード詳細ID").toBeNull();
  });
});

caseTest("IT-M14-05-028", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_color_order_empty-028.csv", () => カード名英のカード("M1405X-Existing-028"));
  await expected(async () => {
  expect.soft(v.map((c) => c.カードID), "「M1405X-Existing-028」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-028〕")]);
  expect.soft(v[0]?.色順 ?? null, "対象カードの色順").toBeNull();
  });
});

caseTest("IT-M14-05-029", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_relation_dedupe-029.csv", () => カードの状態("M1405X-Existing-029"));
  await expected(async () => {
  expect.soft(v.map((c) => c.カード.カードID), "「M1405X-Existing-029」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-029〕")]);
  expect.soft(v[0]?.カードタイプ ?? [], "カードタイプ").toEqual(["Creature", "_enchantment"].sort());
  expect.soft(v[0]?.カラー ?? [], "カラー").toEqual(["Blue", "White"]);
  expect.soft(v[0]?.固有色 ?? [], "固有色").toEqual(["Blue", "White"]);
  expect.soft(v[0]?.サブタイプ ?? [], "サブタイプ").toEqual(["Adventure", "Advisor"]);
  expect.soft(v[0]?.特殊タイプ ?? [], "特殊タイプ").toEqual(["Basic", "Legendary"]);
  });
});

caseTest("IT-M14-05-030", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_relation_empty-030.csv", () => カードの状態("M1405X-Existing-030"), true);
  await expected(async () => {
  expect.soft(v.map((c) => c.カード.カードID), "「M1405X-Existing-030」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-030〕")]);
  expect.soft(v[0]?.カードタイプ ?? [], "カードタイプ").toEqual(["Creature"]);
  expect.soft(v[0]?.カラー ?? [], "カラー").toEqual(["White"]);
  expect.soft(v[0]?.固有色 ?? [], "固有色").toEqual(["White"]);
  expect.soft(v[0]?.サブタイプ ?? [], "サブタイプ").toEqual(["Adventure"]);
  expect.soft(v[0]?.特殊タイプ ?? [], "特殊タイプ").toEqual(["Basic"]);
  });
});

caseTest("IT-M14-05-031", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_relation_duplicate_name-031.csv", () => カードの状態("M1405X-Existing-031"));
  await expected(async () => {
  expect.soft(v.map((c) => c.カード.カードID), "「M1405X-Existing-031」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-031〕")]);
  expect.soft(v[0]?.カードタイプ ?? [], "カードタイプ（1行目の集合）").toEqual(["Creature"]);
  expect.soft(v[0]?.カラー ?? [], "カラー（1行目の集合）").toEqual(["White"]);
  expect.soft(v[0]?.固有色 ?? [], "固有色（1行目の集合）").toEqual(["White"]);
  expect.soft(v[0]?.サブタイプ ?? [], "サブタイプ（1行目の集合）").toEqual(["Adventure"]);
  expect.soft(v[0]?.特殊タイプ ?? [], "特殊タイプ（1行目の集合）").toEqual(["Basic"]);
  });
});

caseTest("IT-M14-05-032", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_format_replace-032.csv", () => カードの状態("M1405X-Existing-032"));
  await expected(async () => {
  expect.soft(v.map((c) => c.カード.カードID), "「M1405X-Existing-032」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-032〕")]);
  expect.soft(v[0]?.リーガリティ ?? [], "対象カードのリーガリティ（使用可能フォーマットは Modern だけ）").toEqual([{ フォーマット: "Modern", リーガリティ: "使用可" }]);
  });
});

caseTest("IT-M14-05-033", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_format_empty-033.csv", () => カードの状態("M1405X-Existing-033"), true);
  await expected(async () => {
  expect.soft(v.map((c) => c.カード.カードID), "「M1405X-Existing-033」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-033〕")]);
  expect.soft(v[0]?.リーガリティ ?? [], "対象カードのリーガリティ（使用可能フォーマット Legacy・Modern のまま）").toEqual([
    { フォーマット: "Legacy", リーガリティ: "使用可" }, { フォーマット: "Modern", リーガリティ: "使用可" },
  ]);
  });
});

caseTest("IT-M14-05-034", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_promotion_empty-034.csv", () => カード詳細("145001034"));
  await expected(async () => {
  // 「非プロモーションを表す値」は、プロモ種別のマスタの Non Promotion で、プロモフラグが立っていないこと
  expect.soft(v?.カードID ?? null, "カード詳細ID 145001034 のカード（控えたカードID）").toBe(notes.get("〔カードID-M1405-034〕"));
  expect.soft(v?.プロモ種別 ?? null, "対象カードのプロモ種別").toBe("Non Promotion");
  expect.soft(v?.プロモフラグ ?? null, "対象カードのプロモフラグ").toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 取り込まれないこと（全行の取消・マスタに無い値・必須の空）
// ---------------------------------------------------------------------------

caseTest("IT-M14-05-016", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_master_rollback-016.csv", () => ({
  既存: カードの状態("M1405X-Existing-016"), A: カードの状態("M1405X-MasterRollbackA-016"), B: カードの状態("M1405X-MasterRollbackB-016"),
}));
  await expected(async () => {
  expect.soft(v.既存.map((c) => c.カード.カードID), "「M1405X-Existing-016」のカード（控えたカードID）").toEqual([notes.get("〔カードID-M1405-016〕")]);
  expect.soft(v.既存, "「M1405X-Existing-016」のカード・カード詳細・紐付け（取込前と同じ）").toEqual(前.既存);
  expect.soft(v.A.length, "1行目の「M1405X-MasterRollbackA-016」のカードの数").toBe(0);
  expect.soft(v.B.length, "2行目の「M1405X-MasterRollbackB-016」のカードの数").toBe(0);
  });
});

caseTest("IT-M14-05-024", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_row_mismatch-024.csv", () => ({
  A: カードの状態("M1405X-RowMismatchA-024"), B: カードの状態("M1405X-RowMismatchB-024"),
}));
  await expected(async () => {
  expect.soft(v, "1行目・2行目のカード（取込前と同じ）").toEqual(前);
  expect.soft(v.A.length, "1行目の「M1405X-RowMismatchA-024」のカードの数").toBe(0);
  expect.soft(v.B.length, "2行目の「M1405X-RowMismatchB-024」のカードの数").toBe(0);
  });
});

caseTest("IT-M14-05-025", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_required_rollback-025.csv", () => ({
  A: カードの状態("M1405X-RequiredRollbackA-025"), B: カード名日のカード("M1405X-RequiredRollbackB-025"),
}));
  await expected(async () => {
  expect.soft(v, "1行目・2行目のカード（取込前と同じ）").toEqual(前);
  expect.soft(v.A.length, "1行目の「M1405X-RequiredRollbackA-025」のカードの数").toBe(0);
  expect.soft(v.B.length, "2行目のカード名(日本語)「M1405X-RequiredRollbackB-025」のカードの数").toBe(0);
  });
});

/** 049〜056: マスタに無い値の1行。取込がエラーになり、カードが登録されないこと */
function マスタに無い値(n: string, file: string): CaseBody {
  return async ({ page, notes, step, expected }) => {
    const { v, r } = await 取り込んで読む({ page, notes, step }, file, () => ({ カード: カード名英のカード(`M1405-${n}-A`), 詳細: カード詳細(`1452${n}1`) }));
    await expected(async () => {
      expect.soft(エラーが出た(r), "取込がエラーになった（画面上部のエラーのメッセージ）").toBe(true);
      expect.soft(v.カード.length, `カード名(英語)「M1405-${n}-A」のカードの数`).toBe(0);
      expect.soft(v.詳細, `カード詳細ID 1452${n}1 のカード詳細`).toBeNull();
    });
  };
}

caseTest("IT-M14-05-049", マスタに無い値("049", "m14-05_master_missing-049.csv"));
caseTest("IT-M14-05-050", マスタに無い値("050", "m14-05_master_missing-050.csv"));
caseTest("IT-M14-05-051", マスタに無い値("051", "m14-05_master_missing-051.csv"));
caseTest("IT-M14-05-052", マスタに無い値("052", "m14-05_master_missing-052.csv"));
caseTest("IT-M14-05-053", マスタに無い値("053", "m14-05_master_missing-053.csv"));
caseTest("IT-M14-05-054", マスタに無い値("054", "m14-05_master_missing-054.csv"));
caseTest("IT-M14-05-055", マスタに無い値("055", "m14-05_master_missing-055.csv"));
caseTest("IT-M14-05-056", マスタに無い値("056", "m14-05_master_missing-056.csv"));

caseTest("IT-M14-05-059", async ({ page, notes, step, expected }) => {
  const { v, r, 前 } = await 取り込んで読む({ page, notes, step }, "m14-05_layout_blank-059.csv", () => ({ カード: カード名英のカード("M1405-059-A"), 詳細: カード詳細("14520591") }));
  await expected(async () => {
  expect.soft(v.カード.length, "カード名(英語)「M1405-059-A」のカードの数").toBe(0);
  expect.soft(v.詳細, "カード詳細ID 14520591 のカード詳細").toBeNull();
  });
});

// ---------------------------------------------------------------------------
// CSV取込の組合せ（074〜089）
// ---------------------------------------------------------------------------

type 組合せの期待 = {
  /** 新規に1件か、既存の1件のまま更新か */
  件: "新規" | "既存";
  カードタイプ: string[]; カラー: string[]; 固有色: string[]; サブタイプ: string[]; 特殊タイプ: string[];
  /** 使用可・制限・禁止ごとのフォーマット（英語名の順） */
  使用可: string[]; 制限: string[]; 禁止: string[];
  レイアウト: string; 点数で見たマナコスト: number;
  /** 取込で新規・更新されるカード詳細ID（CSVに書いたもの）。カードNo 7・フレーム Special を確かめる */
  詳細?: { ID: string[]; 新規: boolean };
};

/**
 * 074〜089 の期待結果。レイアウトは、CSVに書いたカード詳細ID（書いていないときは、取込で新たにできたカード詳細）のレイアウトで確かめる。
 * 「既存の1件のまま」は、取込前に読んだカードIDと同じカードが1件であること。
 */
function 組合せ(n: string, e: 組合せの期待): CaseBody {
  const 名 = `M1405-CB${n}-A`;
  return async ({ page, step, expected }) => {
    const up = await 開始(page);
    const 前 = カードの状態(名);
    let v!: ReturnType<typeof カードの状態>;
    await step(1, async () => { await up.open(); });
    await step(2, async () => { await 送る(up, `m14-05_cb-${n}.csv`); });
    await step(3, async () => { v = カードの状態(名); });
    await expected(async () => {
      expect.soft(v.length, `カード名(英語)「${名}」のカードの数`).toBe(1);
      if (e.件 === "既存") expect.soft(v.map((c) => c.カード.カードID), "取込前と同じカード（既存の1件のまま）").toEqual(前.map((c) => c.カード.カードID));
      else expect.soft(前.length, "取込前の同名のカードの数（新規に登録された）").toBe(0);
      const c = v[0];
      expect.soft(c?.カードタイプ ?? [], "カードタイプ").toEqual([...e.カードタイプ].sort());
      expect.soft(c?.カラー ?? [], "カラー").toEqual([...e.カラー].sort());
      expect.soft(c?.固有色 ?? [], "固有色").toEqual([...e.固有色].sort());
      expect.soft(c?.サブタイプ ?? [], "サブタイプ").toEqual([...e.サブタイプ].sort());
      expect.soft(c?.特殊タイプ ?? [], "特殊タイプ").toEqual([...e.特殊タイプ].sort());
      const by = (l: string) => (c?.リーガリティ ?? []).filter((x) => x.リーガリティ === l).map((x) => x.フォーマット);
      expect.soft(by("使用可"), "使用可能フォーマット").toEqual([...e.使用可].sort());
      expect.soft(by("制限"), "使用制限フォーマット（リーガリティ「制限」）").toEqual([...e.制限].sort());
      expect.soft(by("禁止"), "使用禁止フォーマット（リーガリティ「禁止」）").toEqual([...e.禁止].sort());
      expect.soft(c?.カード.点数で見たマナコスト ?? null, "点数で見たマナコスト").toBe(e.点数で見たマナコスト);
      const 前の詳細 = new Set(前.flatMap((x) => x.詳細.map((d) => d.詳細ID)));
      const 対象 = e.詳細 ? (c?.詳細 ?? []).filter((d) => e.詳細!.ID.includes(d.詳細ID)) : (c?.詳細 ?? []).filter((d) => !前の詳細.has(d.詳細ID));
      note(`「${名}」のカード詳細: ${(c?.詳細 ?? []).map((d) => `${d.詳細ID}（レイアウト ${d.レイアウト ?? "なし"}・カードNo ${d.カードNo ?? "なし"}・フレーム ${フレームの名(d.フレーム)}）`).join("、") || "無い"}`);
      if (e.詳細) {
        expect.soft(対象.map((d) => d.詳細ID).sort(), "CSVに書いたカード詳細ID のカード詳細").toEqual([...e.詳細.ID].sort());
        for (const id of e.詳細.ID) expect.soft(前の詳細.has(id), `カード詳細ID ${id} が取込前にあった`).toBe(!e.詳細.新規);
        expect.soft(対象.map((d) => d.カードNo), "カードNo").toEqual(e.詳細.ID.map(() => "7"));
        expect.soft(対象.map((d) => フレームの名(d.フレーム)), "フレーム").toEqual(e.詳細.ID.map(() => "Special"));
      } else {
        // 期待結果はカード詳細の数を定めていない（カード詳細IDを書かない行が2行あると、行ごとにカード詳細ができる）。
        // レイアウトを読む前提として、取込でできたカード詳細があることだけを見る
        note(`取込でできたカード詳細の数: ${対象.length}`);
        expect.soft(対象.length, "取込でできたカード詳細がある（レイアウトを読む前提）").toBeGreaterThan(0);
      }
      expect.soft(対象.map((d) => d.レイアウト), "レイアウト").toEqual(対象.length ? 対象.map(() => e.レイアウト) : [e.レイアウト]);
    });
  };
}

const 無 = [] as string[];
caseTest("IT-M14-05-074", 組合せ("074", { 件: "新規", カードタイプ: ["Creature"], カラー: 無, 固有色: ["White"], サブタイプ: 無, 特殊タイプ: ["Basic"], 使用可: ["Legacy", "Modern"], 制限: 無, 禁止: 無, レイアウト: "Split", 点数で見たマナコスト: 5 }));
caseTest("IT-M14-05-075", 組合せ("075", { 件: "新規", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: 無, 制限: ["Vintage"], 禁止: ["Commander"], レイアウト: "Flip", 点数で見たマナコスト: 3 }));
caseTest("IT-M14-05-076", 組合せ("076", { 件: "新規", カードタイプ: 無, カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: 無, 使用可: ["Legacy", "Modern"], 制限: 無, 禁止: 無, レイアウト: "Meld", 点数で見たマナコスト: 0 }));
caseTest("IT-M14-05-077", 組合せ("077", { 件: "新規", カードタイプ: ["Creature"], カラー: ["White"], 固有色: 無, サブタイプ: 無, 特殊タイプ: ["Basic"], 使用可: 無, 制限: ["Vintage"], 禁止: ["Commander"], レイアウト: "Normal", 点数で見たマナコスト: 0 }));
caseTest("IT-M14-05-078", 組合せ("078", { 件: "既存", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Legendary"], 使用可: ["Pioneer"], 制限: ["Vintage"], 禁止: 無, レイアウト: "Split", 点数で見たマナコスト: 7 }));
caseTest("IT-M14-05-079", 組合せ("079", { 件: "既存", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: ["Modern"], 制限: 無, 禁止: 無, レイアウト: "Flip", 点数で見たマナコスト: 5, 詳細: { ID: ["14570791"], 新規: true } }));
caseTest("IT-M14-05-082", 組合せ("082", { 件: "既存", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: ["Modern"], 制限: 無, 禁止: 無, レイアウト: "Split", 点数で見たマナコスト: 0, 詳細: { ID: ["14570821", "14570822"], 新規: true } }));
caseTest("IT-M14-05-083", 組合せ("083", { 件: "新規", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: 無, 制限: ["Vintage"], 禁止: ["Commander"], レイアウト: "Meld", 点数で見たマナコスト: 6, 詳細: { ID: ["14570831"], 新規: true } }));
caseTest("IT-M14-05-084", 組合せ("084", { 件: "既存", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: ["Modern"], 制限: 無, 禁止: 無, レイアウト: "Meld", 点数で見たマナコスト: 2, 詳細: { ID: ["14570841", "14570842"], 新規: false } }));
caseTest("IT-M14-05-085", 組合せ("085", { 件: "既存", カードタイプ: ["Creature"], カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Legendary"], 使用可: ["Modern"], 制限: 無, 禁止: 無, レイアウト: "Normal", 点数で見たマナコスト: 7, 詳細: { ID: ["14570851"], 新規: false } }));
caseTest("IT-M14-05-086", 組合せ("086", { 件: "既存", カードタイプ: ["Creature"], カラー: ["Blue"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: ["Pioneer"], 制限: ["Vintage"], 禁止: ["Commander"], レイアウト: "Split", 点数で見たマナコスト: 6, 詳細: { ID: ["14570861"], 新規: false } }));
caseTest("IT-M14-05-087", 組合せ("087", { 件: "既存", カードタイプ: ["Creature"], カラー: ["Blue"], 固有色: ["White"], サブタイプ: ["Advisor"], 特殊タイプ: ["Basic"], 使用可: ["Modern"], 制限: 無, 禁止: 無, レイアウト: "Flip", 点数で見たマナコスト: 0, 詳細: { ID: ["14570871"], 新規: false } }));
caseTest("IT-M14-05-088", 組合せ("088", { 件: "新規", カードタイプ: 無, カラー: ["White"], 固有色: ["White"], サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: ["Legacy", "Modern"], 制限: 無, 禁止: 無, レイアウト: "Split", 点数で見たマナコスト: 3 }));
caseTest("IT-M14-05-089", 組合せ("089", { 件: "新規", カードタイプ: ["Creature"], カラー: ["White"], 固有色: 無, サブタイプ: ["Adventure"], 特殊タイプ: ["Basic"], 使用可: ["Legacy", "Modern"], 制限: 無, 禁止: 無, レイアウト: "Flip", 点数で見たマナコスト: 4 }));
