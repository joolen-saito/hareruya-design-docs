/**
 * M03-41 カテゴリCSV登録の、フロントに出すケース（046・047・055）・英語版TOPのケース（056）・画像のパスのケース（048・050）のシード。
 * 正本: cases/M03-41_seed_data.tsv
 * 2026-12-07 判断待ち10番の依頼者決定「3-aはおすすめ」: 管理画面のキャッシュ管理の「キャッシュ削除」は、1本だけで流す回で押してよい。
 * 2026-12-07 依頼者了承（048・050 の読み替え）: S-M03-41-ASSETS の6ファイルは、保存先の決まったパスに置かず、ケースごとにカテゴリ登録・編集画面で
 *   上げた画像の保存名（アプリが付けた名前）を、CSVの画像のパスに書く。正本のパスに置くには保存先（S3）へ直接書くしかなく、AWS は読むだけのため。
 *   CSV取込は画像の欄の文字をそのまま保存し（ファイルの有無は見ない）、画面の表示はその保存名で画像を読む（アプリのソースで確かめた）。
 * 読み替え:
 * - カテゴリ名(日/英)には実行の印を付ける（開発環境には、手動テストの準備で同じ名前のカテゴリが既にある。2026-12-07 に DB で確かめた）。
 * - S-M03-41-FRONT の「専用カテゴリの表示フラグを外してキャッシュ削除」は、専用カテゴリを両非表示フラグ0で作るので外す操作は要らず、
 *   キャッシュ削除は専用カテゴリを作り終えたあと（各ケースのシードの最後）に押す（FRONT のシードはケースのシードより先に作られるため）。
 * - 「名前のカテゴリが無いことを確かめ、あれば削除」は、実行の印つきの名前が新しいので、DB で無いことを確かめるだけにする（何も消さない）。
 * - 管理者 m0341qd-admin は作らず、M03-41試験管理者（S-M03-41-ADM）で読み替える。
 */
import { カテゴリの保存内容 } from "../db/m03_41_category";
import { 画像の保存名を持つカテゴリ } from "../db/m03_41_r";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { キャッシュを削除する } from "../pages/admin/f03_04_category";
import { CategoryPage } from "../pages/admin/category";
import { expectSaved } from "../pages/admin/common";
import { CategoryCsvUploadPage, createChildFromList } from "../pages/admin/m03_41_category_csv";
import { CategoryImageFields } from "../pages/admin/m03_41_category_image";
import { solidPng } from "../pages/admin/m14_08_png";
import { caseCsvFile, defineCaseSeed, SeedOps } from "./m03-41";
import { 単独の回か } from "./solo_guard";

export const 名41 = (正本: string): string => rc(正本);
const 決定 = "判断待ち10番・2026-12-07 依頼者「3-aはおすすめ」。1本だけで流す回";

defineSeed("S-M03-41-FRONT", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "フロントは店舗指定の無いURL（本店）で開く。専用カテゴリとその親は両非表示フラグ0で作る（外す操作は要らない）。キャッシュ削除は、専用カテゴリを作り終えたあとに、ケースのシードの最後で押す（" + 決定 + "）");
});
defineSeed("S-M03-41-QD-ADM", { needs: ["S-M03-41-ADM"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, "管理者 m0341qd-admin は作らず、M03-41試験管理者（S-M03-41-ADM。カテゴリCSV登録を開ける）で読み替えた");
});

async function キャッシュ削除(o: SeedOps): Promise<void> {
  単独の回か(`${o.seedId}（キャッシュ削除）`);
  await キャッシュを削除する(o.page, o.seedId, o.warn);
  o.warn(`専用カテゴリを作り終えたあと、キャッシュ管理で「キャッシュ削除」を押した（${決定}）`);
}

/** テンプレートの列にそろえた新規の行（カテゴリIDと表示ランクは空。正本が書かない必須の値は補う） */
async function 新規の行(o: SeedOps, file: string, v: Record<string, string>): Promise<Record<string, string>> {
  const cols = await o.columns();
  const base: Record<string, string> = Object.fromEntries(cols.map((c) => [c, ""]));
  return { ...base, "カテゴリ名(英)": rc(`M0341 ${file.replace(/\.csv$/, "")}`), "親カテゴリID": "0", "フロント非表示フラグ": "0", "支店非表示フラグ": "0", ...v };
}

// 046・047: 検索パラメータつきの子カテゴリをCSVで足す
for (const n of ["046", "047"]) {
  defineCaseSeed(`S-M03-41-CASE-${n}`, async (o) => {
    const a = await o.top(名41(`専用親カテゴリ-${n}`), 名41(`M0341 Category-${n}A`));
    const b = await o.child(a, null, 名41(`専用カテゴリ-${n}B`), 名41(`M0341 Category-${n}B`));
    o.note(`${n}A`, a); o.note(`${n}B`, b);
    await o.assertNoNames([名41(`アンコモン-${n}`)]);
    const f = `search_child-${n}.csv`;
    await o.file(f, [await 新規の行(o, f, { "カテゴリ名(日)": 名41(`アンコモン-${n}`), "親カテゴリID": b, "検索パラメータ": "rarity=2" })]);
    o.warn(`カテゴリ名(日/英)は正本の値に実行の印を付けた。${f} は新規の行「${名41(`アンコモン-${n}`)}」（親 ${b}・検索パラメータ rarity=2・両非表示フラグ0。カテゴリ名(英)は正本に無いので仮の値）`);
    await キャッシュ削除(o);
  });
}

// 055: 別の親の下に足したレアリティのカテゴリは、元の親のページに出ない
defineCaseSeed("S-M03-41-OTHERPARENT-055", async (o) => {
  const a = await o.top(名41("専用親カテゴリ-055"), 名41("M0341 Category-055A"));
  const b = await o.child(a, null, 名41("専用カテゴリ-055B"), 名41("M0341 Category-055B"));
  const c = await o.child(a, null, 名41("専用カテゴリ-055C"), 名41("M0341 Category-055C"));
  o.note("055A", a); o.note("055B", b); o.note("055C", c);
  await createChildFromList(o.page, { id: b, parentOfParent: a }, { nameJp: 名41("コモン-055"), nameEn: 名41("Common-055"), searchParameters: "rarity=1" }, o.warn);
  await o.assertNoNames([名41("アンコモン-055")]);
  const f = "other_parent-055.csv";
  await o.file(f, [await 新規の行(o, f, { "カテゴリ名(日)": 名41("アンコモン-055"), "カテゴリ名(英)": 名41("Uncommon-055"), "親カテゴリID": c, "検索パラメータ": "rarity=2" })]);
  o.warn(`カテゴリ名(日/英)は正本の値に実行の印を付けた。「${名41("コモン-055")}」は ${b} の下に検索パラメーター rarity=1 で子カテゴリ作成した。${f} は新規の行「${名41("アンコモン-055")}」（親 ${c}・rarity=2）`);
  await キャッシュ削除(o);
});

// 056: 英語名だけを変える
defineCaseSeed("S-M03-41-QD-ENNAME-056", async (o) => {
  const 親 = { 日: 名41("QD英語名親001"), 英: 名41("QDEnRoot001") };
  const 子 = { 日: 名41("QD英語名子001"), 英: 名41("QDEnOld001") };
  const a = await o.top(親.日, 親.英);
  const fb = "s-m03-41-qd-ennames-child.csv";
  await o.file(fb, [await 新規の行(o, fb, { "カテゴリ名(日)": 子.日, "カテゴリ名(英)": 子.英, "親カテゴリID": a })]);
  const up = new CategoryCsvUploadPage(o.page);
  await up.open();
  const r = await up.upload(caseCsvFile(fb));
  if (r.上部のエラー.length) throw new Error(`${o.seedId}: 子のカテゴリのCSV登録でエラー ${JSON.stringify(r.上部のエラー)}`);
  const cp = new CategoryPage(o.page);
  await cp.openChildrenOf(a);
  const hit = (await cp.rowValues()).filter((x) => x.nameJp === 子.日);
  if (hit.length !== 1) throw new Error(`${o.seedId}: 子カテゴリ「${子.日}」が直下の一覧に ${hit.length} 件`);
  const b = hit[0].id;
  o.note("QD001A", a); o.note("QD001B", b);
  await o.setRank({ id: a, rank: "40", nameJp: 親.日, nameEn: 親.英, parentId: "0" });
  await o.setRank({ id: b, rank: "39", nameJp: 子.日, nameEn: 子.英, parentId: a });
  const f = "english-update-001.csv";
  await o.file(f, [await o.fromExport(b, { "表示ランク": "39", "カテゴリ名(英)": 名41("QDEnNew001"), "フロント非表示フラグ": "0", "支店非表示フラグ": "0" })]);
  o.warn(`カテゴリ名(日/英)は正本の値に実行の印を付けた。親「${親.日}」（${a}・表示ランク40）・子「${子.日}」（${b}・英語名 ${子.英}・表示ランク39）。${f} はカテゴリ一覧のCSVダウンロードの子の行を写し、カテゴリ名(英)だけを ${名41("QDEnNew001")} に変えた1行`);
  await キャッシュ削除(o);
});

// ---- 048・050: CSVで画像のパスを指定する ----

const バナー列 = "最新セット用バナー画像パス";
const アイコン列 = "カテゴリアイコン画像パス";

/** ケースがCSVに書いた画像の保存名と、画像を上げたカテゴリ（ケース番号ごと） */
export const 上げた画像 = new Map<string, { バナー: string; アイコン: string; 上げた先: string; ファイル名: { バナー: string; アイコン: string } }>();

defineSeed("S-M03-41-ASSETS", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "読み替え（2026-12-07 依頼者了承）: 6ファイルを保存先の決まったパス（img/category/setbanner/m0341-banner-0xx.png など）には置かない。" +
    "置くには保存先（S3）へ直接書くしかなく、AWS は読むだけのため。代わりに各ケースのシードで、ケース専用の画像（E2Eで作る単色のPNG。ファイル名は正本の名前）を" +
    "カテゴリ登録・編集画面で上げ、アプリが付けた保存名を控えて、CSVの画像のパスに書く");
});

/**
 * ケース専用の画像2つを、印つきの親カテゴリの編集画面で上げて登録し、アプリが付けた保存名を DB で読む。
 * そのあと親の行を画像の欄だけ空にしたCSVで取り込み、親から保存名を外す（画面で画像を消すと、保存先の画像そのものが消えるため。
 * CSVで空にしたときは、カテゴリの値が空になるだけで画像は残る）。最後に、その保存名を持つカテゴリが無いことを確かめる。
 */
async function 画像を上げて外す(o: SeedOps, n: string, 上げ先: string): Promise<{ バナー: string; アイコン: string }> {
  const cols = await o.columns();
  for (const c of [バナー列, アイコン列]) if (!cols.includes(c)) throw new Error(`${o.seedId}: カテゴリCSV登録画面の雛形の見出しに「${c}」が無い（${cols.join("・")}）`);
  const 色: [number, number, number][] = n === "048" ? [[200, 60, 40], [40, 80, 200]] : [[40, 150, 60], [150, 40, 150]];
  const cp = new CategoryPage(o.page);
  await cp.openEdit(上げ先);
  const f = new CategoryImageFields(o.page);
  await f.上げる("最新セット用バナー画像", { name: `m0341-banner-${n}.png`, mimeType: "image/png", buffer: solidPng(...色[0], 100) });
  await f.上げる("カテゴリアイコン画像", { name: `m0341-icon-${n}.png`, mimeType: "image/png", buffer: solidPng(...色[1], 24) });
  await cp.submitAndWait();
  for (const w of await expectSaved(o.page, `カテゴリ ${上げ先} への画像の登録`)) o.warn(w);
  const 上げた後 = カテゴリの保存内容(上げ先);
  const バナー = 上げた後?.バナー画像パス ?? "", アイコン = 上げた後?.アイコン画像パス ?? "";
  if (!バナー || !アイコン) throw new Error(`${o.seedId}: 画像を上げたカテゴリ ${上げ先} に保存名が入っていない（${JSON.stringify({ バナー, アイコン })}）`);

  const fx = `${o.seedId}-画像を外す.csv`;
  await o.file(fx, [await o.fromExport(上げ先, { [バナー列]: "", [アイコン列]: "" })]);
  const up = new CategoryCsvUploadPage(o.page);
  await up.open();
  const r = await up.upload(caseCsvFile(fx));
  if (r.上部のエラー.length) throw new Error(`${o.seedId}: 親の画像の欄を空にするCSV登録でエラー ${JSON.stringify(r.上部のエラー)}`);
  const 外した後 = カテゴリの保存内容(上げ先);
  if (外した後?.バナー画像パス || 外した後?.アイコン画像パス) throw new Error(`${o.seedId}: カテゴリ ${上げ先} の画像の欄が空にならない（${JSON.stringify({ バナー: 外した後?.バナー画像パス, アイコン: 外した後?.アイコン画像パス })}）`);
  for (const k of [バナー, アイコン]) {
    const ids = 画像の保存名を持つカテゴリ(k);
    if (ids.length) throw new Error(`${o.seedId}: 保存名 ${k} を持つカテゴリが残っている（${ids.join("・")}）`);
  }
  o.warn(`ケース専用の画像 m0341-banner-${n}.png・m0341-icon-${n}.png（E2Eで作った単色のPNG）を、親カテゴリ ${上げ先} の編集画面で上げて登録した。` +
    `アプリが付けた保存名は バナー=${バナー}・アイコン=${アイコン}。親の行は、画像の欄だけ空にしたCSV（カテゴリ一覧のCSVダウンロードの行を写したもの）で取り込み、親から外した（画像そのものは保存先に残る）。` +
    "この保存名を持つカテゴリが無いことを DB で確かめた");
  return { バナー, アイコン };
}

for (const n of ["048", "050"]) {
  defineCaseSeed(`S-M03-41-CASE-${n}`, async (o) => {
    const a = await o.top(名41(`専用親カテゴリ-${n}`), 名41(`M0341 Category-${n}A`));
    const b = await o.child(a, null, 名41(`専用カテゴリ-${n}B`), 名41(`M0341 Category-${n}B`));
    o.note(`${n}A`, a); o.note(`${n}B`, b);
    const 画 = await 画像を上げて外す(o, n, a);
    上げた画像.set(n, { ...画, 上げた先: a, ファイル名: { バナー: `m0341-banner-${n}.png`, アイコン: `m0341-icon-${n}.png` } });
    const f = `image_update-${n}.csv`;
    await o.file(f, [await o.fromExport(b, { [バナー列]: 画.バナー, [アイコン列]: 画.アイコン, "フロント非表示フラグ": "0", "支店非表示フラグ": "0" })]);
    o.warn(`カテゴリ名(日/英)は正本の値に実行の印を付けた。${f} は、カテゴリ一覧のCSVダウンロードの ${b} の行を写し、画像のパスを正本のパスに代えて上げた画像の保存名にした1行` +
      `（削除フラグの列はカテゴリCSV登録画面の雛形に無いので入れていない。値0＝消さない、と同じ）`);
    if (n === "050") await キャッシュ削除(o);
  });
}
