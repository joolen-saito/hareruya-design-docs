/**
 * M14-06 カードセット管理(一覧) の、2026-11-16 に足したケース。正本: cases/M14-06_test_cases.tsv
 * - 004・013・014: 表示条件の保持（12001件は総数51件以上への読み替え。seeds/m14-06-b.ts）
 * - 027・028・029・035・037・038・039: 画像ダウンロードの中身（M14-07 と同じ作り。画像の実体は既存のカードの画像URLへの読み替え）
 * - 044・045・047・049: 一覧の並び（60件を共有のどれよりも新しいリリース日で作り、ケースの終わりに消す。一人で流す）
 */
import { Download, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { caseTest, CaseBody, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { query } from "../../lib/db";
import { adminUrl, loginAdmin } from "../../lib/session";
import { 画像のデッドリンク, カード名英の詳細IDs, 日本語 } from "../../db/m14_07";
import { 略称のカードセットID } from "../../db/m14_06_cardset";
import {
  CardsetListPage, ダウンロードの結果, メニューからカードセット一覧を開く, 選ばれている表示, 行のセット英名, 編集画面から一覧へ戻る,
} from "../../pages/admin/m14_06_cardset_list";
import { 展開結果, ZIPを展開する } from "../../pages/admin/m14_07_zip";
import { M1406_ADMIN } from "../../seeds/m14-06";
import { カード名 } from "../../seeds/m14-07";
import { 六十件の英名 } from "../../seeds/m14-06-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/**
 * 一覧の行のセット英名が、セット英名の昇順（アプリの並び＝DB の名前の列の昇順。日本語など英字以外の名前の位置は DB の照合順序で決まる）に並んでいるか。
 * 全カードセットの英名をDBの昇順で読み、各行の英名の順位が上から下へ減らない（同じ英名は同順位）ことで確かめる。順序に反する行の組を返す（空なら昇順）
 */
function 昇順でない行(英名: string[]): string[] {
  const 順 = query("select name_en from mtb_cardset order by name_en asc", []).map((r) => String(r.name_en));
  const 順位 = new Map<string, number>();
  順.forEach((n, i) => { if (!順位.has(n)) 順位.set(n, i); });
  const bad: string[] = [];
  for (let i = 1; i < 英名.length; i++) {
    const a = 順位.get(英名[i - 1]); const b = 順位.get(英名[i]);
    if (a === undefined || b === undefined) bad.push(`${英名[i - 1]} → ${英名[i]}（DBに無い英名）`);
    else if (a > b) bad.push(`${英名[i - 1]} → ${英名[i]}`);
  }
  return bad;
}

// ---------------------------------------------------------------------------
// 表示条件の保持
// ---------------------------------------------------------------------------
const 件数の注記 = "12001件の登録は、カードセットの総数を51件以上にすることに読み替えた（50件表示の2ページ目があればよい。共有の一覧のカードセットを含む）";

caseTest("IT-M14-06-004", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const r = { ページ: 0, 件数: "", 並び順: "", 行: 0, 途中: 0 };
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(件数の注記); await L.件数を選ぶ(50); await L.並び順を選ぶ("セット英名（昇順）"); });
  await step(3, async () => { await L.ページ番号を押す(2); r.途中 = await L.現在のページ番号(); });
  await step(4, async () => {
    note("管理メニューの「カード管理」→「カードセット管理」を押して開いた（リンクにページ番号・再開の指定が無いことを確かめた）");
    await メニューからカードセット一覧を開く(page);
    r.ページ = await L.現在のページ番号();
    r.件数 = await 選ばれている表示(page, "表示件数");
    r.並び順 = await 選ばれている表示(page, "並び順");
    r.行 = await L.行すべて.count();
  });
  await expected(async () => {
    expect.soft(r.途中, "メニューから開く前のページ（2ページ目へ移っていた）").toBe(2);
    expect.soft(r.ページ, "表示されたページ").toBe(1);
    expect.soft(r.件数, "表示件数").toBe("10件");
    expect.soft(r.並び順, "並び順").toBe("リリース日（降順）");
    expect.soft(r.行, "1ページ目の行数（表示件数10件）").toBe(10);
  });
});

caseTest("IT-M14-06-013", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const r = { ページ: 0, 件数: "", 並び順: "", 行: 0, 総数: 0, 英名: [] as string[] };
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(件数の注記); await L.件数を選ぶ(50); });
  await step(3, async () => { await L.並び順を選ぶ("セット英名（昇順）"); });
  await step(4, async () => {
    await L.ページ番号を押す(2);
    r.ページ = await L.現在のページ番号();
    r.件数 = await 選ばれている表示(page, "表示件数");
    r.並び順 = await 選ばれている表示(page, "並び順");
    r.行 = await L.行すべて.count();
    r.総数 = await L.総ページ数();
    r.英名 = await 行のセット英名(page);
  });
  await expected(async () => {
    expect.soft(r.ページ, "表示されているページ").toBe(2);
    expect.soft(r.件数, "2ページ目の表示件数").toBe("50件");
    expect.soft(r.並び順, "2ページ目の並び順").toBe("セット英名（昇順）");
    // 2ページ目の行数は、最後のページでなければ50件、最後のページなら1〜50件（50件表示の条件で一覧が出ている）
    if (r.総数 > 2) expect.soft(r.行, "2ページ目の行数（表示件数50件。最後のページではない）").toBe(50);
    else { expect.soft(r.行, "2ページ目の行数（最後のページ。1件以上）").toBeGreaterThan(0); expect.soft(r.行, "2ページ目の行数（最後のページ。50件以下）").toBeLessThanOrEqual(50); }
    expect.soft(昇順でない行(r.英名), "2ページ目の行のセット英名が昇順に並んでいない箇所（なし）").toEqual([]);
  });
});

caseTest("IT-M14-06-014", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const r = { 応答: 0, 一覧: false, エラー: [] as string[], 件数: "", 並び順: "", 行: 0, 英名: [] as string[] };
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(件数の注記); await L.件数を選ぶ(50); await L.並び順を選ぶ("セット英名（昇順）"); });
  await step(3, async () => {
    const res = await page.goto(adminUrl("/cardset?page_count=999&sort_key=invalid&sort_order=SIDEWAYS"));
    await page.waitForLoadState("load");
    r.応答 = res?.status() ?? 0;
    r.一覧 = await page.locator("#admin_cardset_download_by_set").isVisible();
    r.エラー = await L.メッセージ("danger");
    r.件数 = await 選ばれている表示(page, "表示件数");
    r.並び順 = await 選ばれている表示(page, "並び順");
    r.行 = await L.行すべて.count();
    r.英名 = await 行のセット英名(page);
  });
  await expected(async () => {
    expect.soft(r.応答, "画面の応答（検証エラーの画面ではない）").toBe(200);
    expect.soft(r.一覧, "カードセット一覧が表示されている").toBe(true);
    expect.soft(r.エラー, "エラーのメッセージ").toEqual([]);
    expect.soft(r.件数, "表示件数（直前の50件）").toBe("50件");
    expect.soft(r.並び順, "並び順（直前のセット英名（昇順））").toBe("セット英名（昇順）");
    expect.soft(r.行, "一覧の行数（表示件数50件）").toBe(50);
    expect.soft(昇順でない行(r.英名), "行のセット英名が昇順に並んでいない箇所（なし）").toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 画像ダウンロードの中身
// ---------------------------------------------------------------------------
const 詳細 = (番号: string): string => {
  const d = カード名英の詳細IDs(カード名(番号));
  if (d.length !== 1) throw new Error(`カード「${番号}」の詳細が ${d.length} 件（1件のはず）`);
  return d[0];
};
const 注記_画像 = "カード詳細IDは正本の固定の番号ではなく、シードで画面が振った番号（カード名(英)に付けた番号で引く）で確かめた。画像の実体は既存のカードが使っている画像URLへの読み替え。カードセットは控えた略称（実行の印つき）のIDで探した";

/** 1ページ目から順に探して、カードセットの選択にチェックを付ける。すべて同じページに並んでいる必要がある */
async function セットを選ぶ(L: CardsetListPage, 略称: string[]): Promise<void> {
  const ids = 略称.map((c) => { const id = 略称のカードセットID(rc(c)); if (!id) throw new Error(`略称 ${c} のカードセットが無い`); return id; });
  await L.件数を選ぶ(100);
  await L.並び順を選ぶ("リリース日（降順）");
  const n = await L.行を探す(() => L.行(ids[0]), "先頭から");
  if (n === null) throw new Error(`略称 ${略称[0]} のカードセットの行が一覧に見つからない`);
  for (const [i, id] of ids.entries()) if ((await L.行(id).count()) !== 1) throw new Error(`略称 ${略称[i]} のカードセットが ${略称[0]} と同じページに並んでいない（流し直す）`);
  for (const id of ids) await L.行(id).locator('input[name="cardsetIds[]"]').check();
}
async function ZIPを受け取る(d: ダウンロードの結果): Promise<展開結果> {
  const dl: Download | undefined = d.ダウンロード;
  if (!d.ダウンロードした || !dl) throw new Error(`card_image.zip がダウンロードされなかった（エラー: ${d.エラー.join(" ")}）`);
  return ZIPを展開する(dl);
}
const 内容 = (z: 展開結果, f: string): string => createHash("sha256").update(readFileSync(join(z.dir, f))).digest("hex");
const 並べる = (a: string[]) => [...a].sort();
const 空 = (): 展開結果 => ({ ファイル: [], dir: "" });

caseTest("IT-M14-06-027", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const 画像なし = notes.get("〔カード詳細ID-M1406-027〕");
  const a = 詳細("6101027"), b = 詳細("6102027"), c = 詳細("6103027"), e = 詳細("6105027");
  const 略 = rc("SET-A-027");
  let d: ダウンロードの結果 | undefined, z = 空(), 基準 = 空();
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(注記_画像); await セットを選ぶ(L, ["SET-A-027"]); });
  await step(3, async () => { d = await L.画像ダウンロードを押す("セット別"); });
  await step(4, async () => {
    z = await ZIPを受け取る(d!);
    note("画像が日本語か英語かは、同じカードセットの言語別ダウンロードで得た日本語・英語の画像の内容（ハッシュ）と照らして確かめた（取得した画像は既存のカードの画像で、正本の画像と比べられないため）");
    await L.open();
    await セットを選ぶ(L, ["SET-A-027"]);
    基準 = await ZIPを受け取る(await L.画像ダウンロードを押す("言語別"));
  });
  await expected(async () => {
    expect.soft(z.ファイル, `展開したファイル（download/${略} に ${a}.jpg と F${b}.jpg だけ）`).toEqual(並べる([`download/${略}/${a}.jpg`, `download/${略}/F${b}.jpg`]));
    for (const x of [c, 画像なし, e]) expect.soft(z.ファイル.filter((f) => f.split("/").pop()?.replace(/^F/, "") === `${x}.jpg`), `カード詳細 ${x} のファイル（含まれない）`).toEqual([]);
    const jp = `download/JP/${a}.jpg`, en = `download/EN/F${b}.jpg`;
    expect.soft(基準.ファイル.includes(jp) && 基準.ファイル.includes(en), "照らし合わせの前提: 言語別のZIPに日本語画像と英語画像がある").toBe(true);
    if (基準.ファイル.includes(jp) && z.ファイル.includes(`download/${略}/${a}.jpg`)) expect.soft(内容(z, `download/${略}/${a}.jpg`), `${a}.jpg の内容（日本語画像と同じ）`).toBe(内容(基準, jp));
    if (基準.ファイル.includes(en) && z.ファイル.includes(`download/${略}/F${b}.jpg`)) expect.soft(内容(z, `download/${略}/F${b}.jpg`), `F${b}.jpg の内容（英語画像と同じ）`).toBe(内容(基準, en));
  });
});

caseTest("IT-M14-06-028", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const 画像なし = notes.get("〔カード詳細ID-M1406-028〕");
  const 未設定 = 詳細("6103028");
  let d: ダウンロードの結果 | undefined, z = 空();
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(注記_画像); await セットを選ぶ(L, ["SET-A-028"]); });
  await step(3, async () => { d = await L.画像ダウンロードを押す("セット別"); });
  await step(4, async () => { z = await ZIPを受け取る(d!); });
  await expected(async () => {
    const 名 = z.ファイル.map((f) => f.split("/").pop() ?? "");
    expect.soft(名.filter((f) => f.replace(/^F/, "") === `${画像なし}.jpg`), `カード画像を持たないカード詳細 ${画像なし} のファイル`).toEqual([]);
    expect.soft(名.filter((f) => f.replace(/^F/, "") === `${未設定}.jpg`), `プロモーション未設定のカード詳細 ${未設定} のファイル`).toEqual([]);
  });
});

caseTest("IT-M14-06-029", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const a = 詳細("6101029"), b = 詳細("6102029");
  let d: ダウンロードの結果 | undefined, z = 空();
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(注記_画像); await セットを選ぶ(L, ["SET-A-029"]); });
  await step(3, async () => { d = await L.画像ダウンロードを押す("言語別"); });
  await step(4, async () => { z = await ZIPを受け取る(d!); });
  await expected(async () => {
    expect.soft(z.ファイル, "展開したファイル（download/JP と download/EN）").toEqual(並べる([`download/JP/${a}.jpg`, `download/EN/${a}.jpg`, `download/EN/F${b}.jpg`]));
    const has = (f: string) => z.ファイル.includes(f);
    // 日本語・英語の画像の内容: 英語の2ファイルは同じ英語画像（同じ画像URL）、日本語のファイルはそれと違う日本語画像
    if (has(`download/JP/${a}.jpg`) && has(`download/EN/${a}.jpg`)) expect.soft(内容(z, `download/JP/${a}.jpg`) !== 内容(z, `download/EN/${a}.jpg`), `download/JP/${a}.jpg の内容が英語画像と違う（日本語画像）`).toBe(true);
    if (has(`download/EN/${a}.jpg`) && has(`download/EN/F${b}.jpg`)) expect.soft(内容(z, `download/EN/F${b}.jpg`), `download/EN/F${b}.jpg の内容（英語画像）`).toBe(内容(z, `download/EN/${a}.jpg`));
  });
});

caseTest("IT-M14-06-035", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const a = 詳細("6201035");
  const r = { 順: false, ダウンロード: false, エラー: [] as string[] };
  let d: ダウンロードの結果 | undefined, z = 空();
  await step(1, async () => { await L.open(); });
  await step(2, async () => {
    note(注記_画像);
    await セットを選ぶ(L, ["SET-B-035", "SET-A-035"]);
    const 行 = await L.行すべて.evaluateAll((rs, [x, y]) => {
      const at = (k: string) => rs.findIndex((tr) => Array.from(tr.querySelectorAll("td")).some((td) => (td.textContent ?? "").trim() === k));
      return [at(x), at(y)];
    }, [rc("SET-B-035"), rc("SET-A-035")]);
    r.順 = 行[0] >= 0 && 行[0] < 行[1];
  });
  await step(3, async () => { d = await L.画像ダウンロードを押す("言語別"); r.ダウンロード = d.ダウンロードした; r.エラー = d.エラー; });
  await step(4, async () => { z = await ZIPを受け取る(d!); });
  await expected(async () => {
    expect.soft(r.順, "一覧の並びが SET-B-035、SET-A-035 の順").toBe(true);
    expect.soft(r.ダウンロード, "ZIPファイルがダウンロードされた").toBe(true);
    expect.soft(r.エラー, "エラーのメッセージ").toEqual([]);
    expect.soft(z.ファイル, "展開したファイル（SET-A-035 のカード詳細の日本語・英語画像）").toEqual(並べる([`download/JP/${a}.jpg`, `download/EN/${a}.jpg`]));
  });
});

caseTest("IT-M14-06-037", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const a = 詳細("6101037"), b = 詳細("6102037"), e = 詳細("6105037");
  const 略 = rc("SET-A-037");
  const r = { ダウンロード: false, エラー: [] as string[] };
  let d: ダウンロードの結果 | undefined, z = 空();
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(注記_画像); await セットを選ぶ(L, ["SET-A-037"]); });
  await step(3, async () => { d = await L.画像ダウンロードを押す("セット別"); r.ダウンロード = d.ダウンロードした; r.エラー = d.エラー; });
  await step(4, async () => { z = await ZIPを受け取る(d!); });
  await expected(async () => {
    expect.soft(r.ダウンロード, "ZIPファイルがダウンロードされた（処理が継続された）").toBe(true);
    expect.soft(z.ファイル.includes(`download/${略}/${a}.jpg`), `${a}.jpg がZIPにある`).toBe(true);
    expect.soft(z.ファイル.includes(`download/${略}/F${b}.jpg`), `F${b}.jpg がZIPにある`).toBe(true);
    expect.soft(z.ファイル.filter((f) => f.split("/").pop()?.replace(/^F/, "") === `${e}.jpg`), `画像を保存できないカード詳細 ${e} のファイル`).toEqual([]);
  });
});

caseTest("IT-M14-06-038", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const a = 詳細("6301038");
  const r = { 前: null as boolean | null, 後: null as boolean | null };
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(注記_画像); r.前 = 画像のデッドリンク(a, 日本語); await セットを選ぶ(L, ["REC-038"]); });
  await step(3, async () => { await L.画像ダウンロードを押す("セット別"); });
  await step(4, async () => { r.後 = 画像のデッドリンク(a, 日本語); });
  await expected(async () => {
    expect.soft(r.前, "ダウンロード前のデッドリンク（真）").toBe(true);
    expect.soft(r.後, "ダウンロード後のデッドリンク（偽）").toBe(false);
  });
});

caseTest("IT-M14-06-039", async ({ page, step, expected }) => {
  await loginAdmin(page, M1406_ADMIN);
  const L = new CardsetListPage(page);
  const 応答: { status: number; type: string; disposition: string }[] = [];
  let d: ダウンロードの結果 | undefined, z = 空(), 名前 = "";
  await step(1, async () => { await L.open(); });
  await step(2, async () => { note(注記_画像); await セットを選ぶ(L, ["REC-039"]); });
  await step(3, async () => {
    note("開発者ツールのネットワーク記録の代わりに、画面の通信の応答（ステータス・ヘッダー）を記録した");
    page.on("response", (res) => {
      if (res.request().method() === "POST" && res.url().includes("/cardset/download")) void res.allHeaders().then((h) => 応答.push({ status: res.status(), type: h["content-type"] ?? "", disposition: h["content-disposition"] ?? "" }));
    });
  });
  await step(4, async () => { d = await L.画像ダウンロードを押す("セット別"); });
  await step(5, async () => { z = await ZIPを受け取る(d!); 名前 = d!.ダウンロード!.suggestedFilename(); await page.waitForTimeout(500); });
  await expected(async () => {
    expect.soft(応答.length, "ダウンロードの応答の数（1つ）").toBe(1);
    const r = 応答[0] ?? { status: 0, type: "", disposition: "" };
    expect.soft(r.status, "HTTPステータス").toBe(200);
    expect.soft(r.type.toLowerCase(), "Content-Type（正本の「aplication/octet-stream;」は application/octet-stream; のこと）").toContain("application/octet-stream");
    expect.soft(r.disposition, "Content-Disposition（card_image.zip のファイル名。UTF-8 のエンコード指定つき）").toMatch(/filename\*=UTF-8''card_image\.zip/i);
    expect.soft(名前, "ダウンロードされたファイル名").toBe("card_image.zip");
    expect.soft(z.ファイル.length, "応答本体の card_image.zip を展開したファイルの数").toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 一覧の並び（60件）
// ---------------------------------------------------------------------------
const 六十件の注記 = "既存のカードセットは取り除かず、60件のリリース日を共有のどれよりも新しい日付（2100年）に読み替えて、リリース日(降順)の一覧の先頭に並べた。セット名(英)は実行の印つきの名前で照らした";

function 一覧の並び(n: string, ページ: 1 | 2, 編集を経る: boolean): CaseBody {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, M1406_ADMIN);
    const L = new CardsetListPage(page);
    const r = { ページ: 0, 件数: "", 並び順: "", 英名: [] as string[] };
    const 読む = async () => {
      r.ページ = await L.現在のページ番号();
      r.件数 = await 選ばれている表示(page, "表示件数");
      r.並び順 = await 選ばれている表示(page, "並び順");
      r.英名 = await 行のセット英名(page);
    };
    let s = 1;
    await step(s++, async () => { note(六十件の注記); await L.open(); if (ページ === 1 && !編集を経る) await 読む(); });
    if (ページ === 2) await step(s++, async () => { await L.ページ番号を押す(2); if (!編集を経る) await 読む(); });
    if (編集を経る) {
      const 対象 = 六十件の英名(n, ページ === 1 ? 60 : 50);
      await step(s++, async () => {
        const row = L.文字の行(対象);
        await expect(row, `「${対象}」の行`).toHaveCount(1);
        await L.操作を開く(row);
        await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), L.編集(row).click({ noWaitAfter: true })]);
        await expect(page.locator("#admin_cardset_nameEn"), "カードセット詳細(編集・削除)画面").toHaveValue(対象);
      });
      await step(s++, async () => { await 編集画面から一覧へ戻る(page); await 読む(); });
    }
    const 先頭 = ページ === 1 ? 60 : 50;
    await expected(async () => {
      expect.soft(r.件数, "表示件数").toBe("10件");
      expect.soft(r.並び順, "並び順").toBe("リリース日（降順）");
      expect.soft(r.ページ, "表示されているページ").toBe(ページ);
      expect.soft(r.英名.length, `${ページ}ページ目の行数`).toBe(10);
      expect.soft(r.英名[0], "1行目のセット名(英)").toBe(六十件の英名(n, 先頭));
      expect.soft(r.英名[9], "10行目のセット名(英)").toBe(六十件の英名(n, 先頭 - 9));
    });
  };
}
caseTest("IT-M14-06-044", 一覧の並び("044", 1, false));
caseTest("IT-M14-06-045", 一覧の並び("045", 1, true));
caseTest("IT-M14-06-047", 一覧の並び("047", 2, false));
caseTest("IT-M14-06-049", 一覧の並び("049", 2, true));
