/**
 * M04-23 在庫分割結合CSV登録。正本: cases/M04-23_test_cases.tsv
 *
 * テストデータは、既存データか画面から作ったデータに読み替えた（依頼者の方針 2026-11-10。読み替えは seeds/m04-23.ts の先頭と、
 * 各ケースのエビデンスの「シード作成時の問題」）。主な読み替え: ケースごとの店舗→共有の試験店舗A（M04-23）、
 * 商品コード→ケース・実行ごとの商品、所属→所属のマスタの既存の名称、在庫の入庫→在庫編集と在庫編集承認一覧。
 *
 * 実装しないケース（実施不可の候補）:
 * - 016・082: 承認通知先の試験用の受信箱は、開発環境のメールの受け口（E2E_MAIL_URL）で読む。「登録」の前に控えたメールの番号より後に、
 *   承認通知先のメールアドレスへ届いたメールだけを数える。
 *
 * 074: 公開側の商品詳細（ブラウザB）は、ケースの中で開く新しいブラウザ（日本語・PC・ログアウト）。商品詳細の在庫は表示中の価格・在庫の表の
 *   状態NMの行の在庫の欄の数字で読む（桁区切り・単位を除く）。商品詳細は検索サービスの索引を使わないので、フィードは送らない。
 *
 * 046・051 の在庫数 999999999 は、シードが実行の印つきの商品の在庫の行だけをDBで書き換えて作る（依頼者の承認 2026-11-10）。
 *
 * 画面の作りから決めたこと（手順の注記に残す）:
 * - モーダルの送信のボタンの表示名は「CSVから登録」。正本の「登録」ボタンはこれとして押す。
 * - 開発者ツールで値を設定する手順は、画面の選択欄・ラジオの値をその場で書き換えて行う（画面のスクリプトの連動は起こさない）。
 * - 在庫履歴検索一覧の一覧の見出しは、正本の「在庫区分」が「在庫場所」、「在庫増減数」が「在庫変動数」。
 */
import { Page, test } from "@playwright/test";
import { expect, CaseBody, caseTest } from "../../lib/case";
import { Account, loginAdmin } from "../../lib/session";
import { mailIds, 受信メールの一覧を出す, 届くのを待つ } from "../../pages/mail_inbox";
import { 商品コードに関わる在庫分割結合, 店舗の在庫数 } from "../../db/m04_23_split_join_csv";
import { searchStockList, stockRow, stockRowValues } from "../../pages/admin/m04_13_setup";
import { numberOf, StockHistoryPage } from "../../pages/admin/m04_17_stock_history";
import {
  chooseHistoryShopAndSource, logoutAdmin, onSplitJoinList, openSplitJoinList, pageAlerts, pressSplitJoinCsvButton, searchSplitJoinByStore,
  SplitJoinCsvKind, splitJoinCsvModal, SplitJoinCsvModal, splitJoinListRows, splitJoinListRowByName, SPLIT_JOIN_LIST_PATH,
} from "../../pages/admin/m04_23_split_join_csv";
import {
  m0423Admin, m0423Case, M0423CaseData, m0423Master, M0423L_ADMIN, RD_APR, RD_OP, 一般三郎, 承認一郎, 承認次郎, 承認四郎,
  m0423QE074,
} from "../../seeds/m04-23";
import { FrontDetail, 店 } from "../../pages/front/f03_02_detail";
import { hideDebugToolbar } from "../../lib/session";
import { BASE_URL } from "../../config/env";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const SPLIT: SplitJoinCsvKind = "在庫分割CSV登録";
const JOIN: SplitJoinCsvKind = "在庫結合CSV登録";
type Zone = "EC-CUBE" | "スマレジ";

// ================================================================ 001・002（モーダルが開く）

/** 事前準備①のログインのあと、一覧を開いてボタンを押し、押したボタンのモーダルが表示されることを確かめる */
function opensModal(kind: SplitJoinCsvKind): CaseBody {
  return async ({ page, step, expected, capture }) => {
    await loginAdmin(page, m0423Admin());
    await step(1, () => openSplitJoinList(page));
    const { modal, title } = splitJoinCsvModal(page, kind);
    await step(2, async () => {
      await expect(modal, "ボタンを押す前はモーダルが表示されない").toBeHidden();
      // 手順のあとの画像は押したあとの画面なので、押す前の確かめはここで撮る
      await capture("ボタンを押す前");
      await pressSplitJoinCsvButton(page, kind);
    });
    await expected(async () => {
      await expect(modal, `${kind}モーダルが表示される`).toBeVisible();
      await expect(title, `モーダルの見出しが「${kind}」`).toHaveText(kind);
    });
  };
}

caseTest("IT-M04-23-001", opensModal("在庫分割CSV登録"));
caseTest("IT-M04-23-002", opensModal("在庫結合CSV登録"));

// ================================================================ 003〜006（モーダルの選択肢）

caseTest("IT-M04-23-003", async ({ page, step, expected }) => {
  await loginAdmin(page, m0423Admin());
  const split = new SplitJoinCsvModal(page, SPLIT);
  const join = new SplitJoinCsvModal(page, JOIN);
  let splitZones: { 名前: string; 選べる: boolean }[] = [];
  await step(1, async () => { await split.open(); splitZones = await split.zoneChoices(); });
  await step(2, () => split.close());
  await step(3, async () => { await join.openOnList(); });
  await expected(async () => {
    const want = [{ 名前: "EC-CUBE", 選べる: true }, { 名前: "スマレジ", 選べる: true }];
    expect.soft(splitZones, "在庫分割CSV登録モーダルの在庫区分（手順1で見たもの）").toEqual(want);
    expect.soft(await join.zoneChoices(), "在庫結合CSV登録モーダルの在庫区分").toEqual(want);
  });
});

caseTest("IT-M04-23-004", async ({ page, step, expected }) => {
  await loginAdmin(page, m0423Admin());
  const m = m0423Master();
  const modal = new SplitJoinCsvModal(page, SPLIT);
  note(`在庫部・承認部・他店舗部は、所属のマスタの既存の「${m.在庫部}」「${m.承認部}」「${m.他店舗部}」に読み替えた（マスタの並び順はこの順）`);
  let depts: string[] = [];
  await step(1, () => modal.open());
  await step(2, () => modal.chooseStore(m.A.店名));
  await step(3, async () => { depts = await modal.departmentChoices(); });
  await expected(async () => {
    // 所属の選択欄の選択肢は、画面を撮っても開いた一覧が写らないので、選択肢を画面に並べて（値・選択は変えない）読んだ内容が画像に残るようにする
    await modal.所属.evaluate((el) => { const s = el as HTMLSelectElement; s.setAttribute("size", String(Math.min(s.options.length, 20))); s.style.height = "auto"; });
    note(`事前準備の「他店舗部」の所属には、試験店舗Bだけを編集できる承認者「${承認四郎}」（承認権限あり）を作って確かめた（店舗Aを選んだ承認通知先の所属に出ないこと）`);
    expect.soft(depts, `承認通知先（所属選択）に「${m.在庫部}」（在庫部）がある`).toContain(m.在庫部);
    expect.soft(depts, `承認通知先（所属選択）に「${m.承認部}」（承認部）がある`).toContain(m.承認部);
    expect.soft(depts.filter((d) => d === m.在庫部 || d === m.承認部), "在庫部・承認部の並びが所属のマスタの並び順の昇順").toEqual([m.在庫部, m.承認部]);
    expect.soft(depts, `承認通知先（所属選択）に「${m.他店舗部}」（他店舗部）が無い`).not.toContain(m.他店舗部);
  });
});

caseTest("IT-M04-23-005", async ({ page, step, expected }) => {
  await loginAdmin(page, m0423Admin());
  const m = m0423Master();
  const modal = new SplitJoinCsvModal(page, SPLIT);
  let names: string[] = [];
  await step(1, () => modal.open());
  await step(2, () => modal.chooseStore(m.A.店名));
  await step(3, async () => { names = (await modal.memberChoices()).map((o) => o.名前); });
  await expected(async () => {
    // 承認通知先（メンバー選択）の候補の一覧を開いた状態にして、選択肢が画像に写るようにする（開く前は欄が空に見える）
    await modal.memberListReopen();
    expect.soft(names, "承認通知先（メンバー選択）に承認一郎がある").toContain(承認一郎);
    expect.soft(names, "承認通知先（メンバー選択）に承認次郎がある").toContain(承認次郎);
    expect.soft(names.filter((n) => n === 承認一郎 || n === 承認次郎), "承認一郎・承認次郎が名前の昇順に並ぶ").toEqual([承認一郎, 承認次郎]);
    expect.soft(names, "承認通知先（メンバー選択）に一般三郎（承認権限なし）が無い").not.toContain(一般三郎);
  });
});

caseTest("IT-M04-23-006", async ({ page, step, expected }) => {
  await loginAdmin(page, m0423Admin());
  const m = m0423Master();
  const modal = new SplitJoinCsvModal(page, SPLIT);
  note(`承認部は所属のマスタの既存の「${m.承認部}」、在庫部は「${m.在庫部}」に読み替えた`);
  await step(1, () => modal.open());
  await step(2, () => modal.chooseStore(m.A.店名));
  await step(3, () => modal.chooseMembers([承認一郎]));
  await step(4, async () => { await modal.chooseDepartment(m.承認部); await page.waitForTimeout(1000); /* 画面のスクリプトが選択肢を差し替えるのを待つ */ });
  await expected(async () => {
    await modal.memberListReopen();
    const options = await modal.memberChoices();
    note(`所属「${m.承認部}」に変更した後の承認通知先（メンバー選択）の選択肢の状態: ${(await modal.memberChoicesDetail()).map((o) => `${o.名前}（所属属性「${o.所属}」・${o.選べる ? "選べる" : "選べない"}・${o.選択 ? "選択済み" : "未選択"}）`).join("、") || "選択肢なし"}`);
    const selectable = options.filter((o) => o.選べる).map((o) => o.名前);
    expect.soft(options.filter((o) => o.選択).map((o) => o.名前), "承認一郎の選択が保持されている").toContain(承認一郎);
    expect.soft(selectable, "メンバー選択の選べる選択肢に承認部の承認次郎がある").toContain(承認次郎);
    expect.soft(selectable, "メンバー選択の選べる選択肢から在庫部の承認一郎が外れている（承認部の選択肢に差し替わる）").not.toContain(承認一郎);
  });
});

// ================================================================ CSV登録の共通の操作

/** モーダルの店舗・在庫区分・承認通知先・ファイルを指定する（店舗を選び直すと承認通知先が入れ替わるので、店舗を先に選ぶ） */
async function fill(modal: SplitJoinCsvModal, d: M0423CaseData, v: { store?: boolean; zone?: Zone; approver?: string; dept?: string }): Promise<void> {
  if (v.store !== false) await modal.chooseStore(d.store.店名);
  if (v.zone) await modal.chooseZone(v.zone);
  if (v.dept) await modal.chooseDepartment(v.dept);
  if (v.approver) await modal.chooseMembers([v.approver]);
  await modal.chooseFile(d.csvPath);
}

/** 「登録」のあとの画面上部の知らせ（成功・誤り。開発用の設定のときに常に出る「デバッグモードが有効になっています。」の帯は除く） */
type 知らせ = { 成功: string[]; 誤り: string[] };
const 帯の文 = async (page: Page, sel: string): Promise<string[]> =>
  [...new Set((await page.locator(sel).allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t && !t.includes("デバッグモード")))];

/** 「登録」（表示名「CSVから登録」）を押し、移った先の画面のメッセージを注記に残す */
async function register(page: Page, modal: SplitJoinCsvModal): Promise<知らせ> {
  note("モーダルの送信のボタンの表示名は「CSVから登録」。正本の「登録」ボタンとして押した");
  await modal.pressRegister();
  const alerts = await pageAlerts(page);
  note(`「登録」を押したあとの画面: ${new URL(page.url()).pathname}／メッセージ: ${alerts.join(" / ") || "（なし）"}`);
  return { 成功: await 帯の文(page, ".alert-success"), 誤り: await 帯の文(page, ".alert-danger") };
}

/**
 * 成功しても失敗しても一覧へ戻る作りなので、「一覧へ遷移する」（正常）は成功の知らせで、「0件である」（異常）は誤りの知らせで、
 * 登録が受け付けられた／受け付けられなかったことを確かめる（登録が別の理由で失敗しただけで合格にしない）。
 */
const 受け付けられた = (r: 知らせ | null): Obs[] => [
  { 何: "「登録」のあと: 登録が受け付けられた知らせ（成功の表示）がある", 実際: (r?.成功.length ?? 0) > 0, 期待: true },
  { 何: `「登録」のあと: 誤りの表示（${r?.誤り.join(" / ") || "なし"}）`, 実際: r?.誤り ?? null, 期待: [] },
];
const 受け付けられなかった = (r: 知らせ | null): Obs[] => [
  { 何: `「登録」のあと: 登録が受け付けられなかった知らせ（誤りの表示: ${r?.誤り.join(" / ") || "なし"}）がある`, 実際: (r?.誤り.length ?? 0) > 0, 期待: true },
  { 何: "「登録」のあと: 成功の表示", 実際: r?.成功 ?? null, 期待: [] },
];

/** 確かめる項目（何を・実際の状態・期待）。DB確認は手順の中で読み、期待結果でまとめて確かめる */
type Obs = { 何: string; 実際: unknown; 期待: unknown };

/** 在庫分割結合検索/一覧が表示されていること（アドレスと、一覧の上部のボタン） */
async function listObs(page: Page, what: string): Promise<Obs[]> {
  const v = await onSplitJoinList(page);
  return [
    { 何: `${what}: 在庫分割結合検索/一覧の画面のアドレス`, 実際: v.アドレス, 期待: SPLIT_JOIN_LIST_PATH },
    { 何: `${what}: 在庫分割結合検索/一覧の画面の「在庫分割CSV登録」ボタンの数`, 実際: v.一覧のボタン, 期待: 1 },
  ];
}

type DbCheck = (d: M0423CaseData) => Obs[];
type Kind = "在庫分割" | "在庫結合";

/** 店舗で商品コードに関わる在庫分割結合が0件 */
const none = (kind: Kind, ...codes: string[]): DbCheck => (d) => codes.map((c) => ({
  何: `${d.store.店名}の、商品コード ${d.code(c)} に関わる${kind}データの件数`, 実際: 商品コードに関わる在庫分割結合(d.code(c), d.store.id, kind).length, 期待: 0,
}));

/** 1件登録され、元（分割元・結合先）・明細（分割先・結合元の商品コード・数量・在庫区分）・ステータス・数・在庫区分 */
const one = (kind: Kind, head: string, want: { 明細: [string, number, number?][]; 数?: number; ステータス?: string; 在庫区分?: number }): DbCheck => (d) => {
  const rows = 商品コードに関わる在庫分割結合(d.code(head), d.store.id, kind).filter((x) => x.商品コード === d.code(head));
  const e = rows[0];
  const side = kind === "在庫分割" ? "分割先" : "結合元";
  const out: Obs[] = [
    { 何: `${d.store.店名}の、${d.code(head)} を${kind === "在庫分割" ? "分割元" : "結合先"}とする${kind}データの件数`, 実際: rows.length, 期待: 1 },
    { 何: `${kind}データの${side}の商品コードと数量`, 実際: e?.明細.map((x) => [x.商品コード, x.数量]), 期待: want.明細.map(([c, q]) => [d.code(c), q]) },
  ];
  for (const [c, , loc] of want.明細) {
    if (loc !== undefined) out.push({ 何: `${side} ${d.code(c)} の在庫区分（1=EC-CUBE、2=スマレジ）`, 実際: e?.明細.find((x) => x.商品コード === d.code(c))?.在庫区分番号, 期待: loc });
  }
  if (want.数 !== undefined) out.push({ 何: kind === "在庫分割" ? "分割数" : "結合数", 実際: e?.分割結合数, 期待: want.数 });
  if (want.ステータス) out.push({ 何: "ステータス", 実際: e?.ステータス, 期待: want.ステータス });
  if (want.在庫区分 !== undefined) out.push({ 何: `${kind}データの在庫区分（1=EC-CUBE、2=スマレジ）`, 実際: e?.在庫区分番号, 期待: want.在庫区分 });
  return out;
};

/** 在庫数 */
const stocks = (...want: [string, Zone, number][]): DbCheck => (d) => want.map(([c, z, n]) => ({
  何: `${d.store.店名}の ${d.code(c)} の${z}在庫数`, 実際: 店舗の在庫数(d.code(c), d.store.id, z === "EC-CUBE" ? 1 : 2), 期待: n,
}));

const both = (...checks: DbCheck[]): DbCheck => (d) => checks.flatMap((c) => c(d));

type Approver = "case" | "master" | undefined;
const approverOf = (a: Approver, d: M0423CaseData) => (a === "case" ? d.approver : a === "master" ? 承認一郎 : undefined);

/**
 * 1. モーダルを開く／2. 店舗・在庫区分・承認通知先・ファイルを指定／3. 「登録」／4. DB確認（あれば）の形のケース。
 * DB確認の無いケースの期待結果は、在庫分割結合検索/一覧へ遷移すること。
 */
function standard(kind: SplitJoinCsvKind, caseNo: string, zone: Zone, approver: Approver, db?: DbCheck, 拒まれる = false, 一覧で確かめる?: { 元: string; ステータス: string }): CaseBody {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, m0423Admin());
    const d = m0423Case(caseNo);
    const modal = new SplitJoinCsvModal(page, kind);
    let r: 知らせ | null = null;
    await step(1, () => modal.open());
    await step(2, () => fill(modal, d, { zone, approver: approverOf(approver, d) }));
    await step(3, async () => { r = await register(page, modal); });
    let obs: Obs[] = [];
    if (db) await step(4, async () => {
      obs = db(d);
      // DBの確認方法（何を・どの条件で参照したか）と読んだ値を、実行の記録に残す（画面は一覧のままで、値の出どころが読めないため）
      note(`DBの参照（${d.store.店名}・商品コードで在庫分割結合を引いた）: ${obs.map((o) => `${o.何}＝${JSON.stringify(o.実際)}`).join(" ／ ")}`);
    });
    await expected(async () => {
      if (一覧で確かめる) {
        // 登録したデータのステータスは、一覧を店舗で検索して、その行のステータス欄で確かめる（赤枠が検索条件の文字に付かないように）
        const e = 商品コードに関わる在庫分割結合(d.code(一覧で確かめる.元), d.store.id, kind === SPLIT ? "在庫分割" : "在庫結合").find((x) => x.商品コード === d.code(一覧で確かめる!.元));
        if (e) {
          await searchSplitJoinByStore(page, d.store.店名);
          const 行 = page.locator("#stock_split_join_list tbody tr").filter({ has: page.locator("td:first-child a", { hasText: new RegExp(`^\\s*${e.ID}\\s*$`) }) }).first();
          note(`登録したデータ（在庫分割結合ID ${e.ID}）の行を、一覧を店舗「${d.store.店名}」で検索して読んだ`);
          await expect.soft(行.locator("td").nth(8), `一覧の登録した行（ID ${e.ID}）のステータス`).toHaveText(一覧で確かめる.ステータス);
        } else {
          expect.soft(e, "登録したデータ（在庫分割結合）が1件ある").toBeDefined();
        }
      }
      if (拒まれる) obs = [...受け付けられなかった(r), ...obs];
      if (!db) obs = [...await listObs(page, "「登録」のあと"), ...受け付けられた(r)];
      for (const o of obs) expect.soft(o.実際, o.何).toEqual(o.期待);
    });
  };
}

// ---- 009・010: 開発者ツールで編集権限の無い店舗を指定 ----
function otherStore(kind: SplitJoinCsvKind, caseNo: string, approver: Approver, db: DbCheck): CaseBody {
  return async ({ page, step, expected, notes }) => {
    await loginAdmin(page, m0423Admin());
    const d = m0423Case(caseNo);
    const modal = new SplitJoinCsvModal(page, kind);
    let r: 知らせ | null = null;
    await step(1, () => modal.open());
    await step(2, () => modal.overwriteStoreValue(notes.get(`〔店舗ID-M0423-${caseNo}〕`)));
    await step(3, async () => {
      await fill(modal, d, { store: false, zone: "EC-CUBE", approver: approverOf(approver, d) });
      r = await register(page, modal);
    });
    let obs: Obs[] = [];
    await step(4, async () => { obs = db(d); });
    await expected(async () => { for (const o of [...受け付けられなかった(r), ...obs]) expect.soft(o.実際, o.何).toEqual(o.期待); });
  };
}
caseTest("IT-M04-23-009", otherStore(SPLIT, "009", "master", none("在庫分割", "410001", "410002")));
caseTest("IT-M04-23-010", otherStore(JOIN, "010", undefined, none("在庫結合", "420001", "420002")));

// ---- 正常な分割・結合 ----
caseTest("IT-M04-23-013", standard(SPLIT, "013", "EC-CUBE", "case", one("在庫分割", "410001", { 明細: [["410002", 10]], ステータス: "分割承認待ち" }), false, { 元: "410001", ステータス: "分割承認待ち" }));
caseTest("IT-M04-23-014", standard(SPLIT, "014", "EC-CUBE", "case", stocks(["410001", "EC-CUBE", 90])));
caseTest("IT-M04-23-015", standard(SPLIT, "015", "EC-CUBE", "case"));
caseTest("IT-M04-23-017", standard(JOIN, "017", "EC-CUBE", undefined, one("在庫結合", "420001", { 明細: [["420002", 10]], ステータス: "結合元登録" }), false, { 元: "420001", ステータス: "結合元登録" }));
caseTest("IT-M04-23-018", standard(JOIN, "018", "EC-CUBE", undefined, stocks(["420002", "スマレジ", 90])));
caseTest("IT-M04-23-019", standard(JOIN, "019", "EC-CUBE", undefined));

// ---- 存在しない商品・在庫不足 ----
caseTest("IT-M04-23-025", standard(SPLIT, "025", "EC-CUBE", "master", none("在庫分割", "999991"), true));
caseTest("IT-M04-23-026", standard(SPLIT, "026", "EC-CUBE", "master", none("在庫分割", "999992"), true));
caseTest("IT-M04-23-028", standard(SPLIT, "028", "EC-CUBE", "master", none("在庫分割", "410005"), true));
caseTest("IT-M04-23-029", standard(JOIN, "029", "EC-CUBE", undefined, none("在庫結合", "999993"), true));
caseTest("IT-M04-23-030", standard(JOIN, "030", "EC-CUBE", undefined, none("在庫結合", "999994"), true));
caseTest("IT-M04-23-033", standard(JOIN, "033", "EC-CUBE", undefined, none("在庫結合", "420005"), true));

// ---- 036・037: 開発者ツールで未登録の店舗ID／038: 開発者ツールで在庫区分9 ----
function devStore(kind: SplitJoinCsvKind, caseNo: string, approver: Approver): CaseBody {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, m0423Admin());
    const d = m0423Case(caseNo);
    const modal = new SplitJoinCsvModal(page, kind);
    await step(1, () => modal.open());
    await step(2, () => modal.overwriteStoreValue("999999"));
    await step(3, async () => {
      await fill(modal, d, { store: false, zone: "EC-CUBE", approver: approverOf(approver, d) });
      await register(page, modal);
    });
    await expected(async () => { for (const o of await listObs(page, "「登録」のあと")) expect.soft(o.実際, o.何).toEqual(o.期待); });
  };
}
caseTest("IT-M04-23-036", devStore(SPLIT, "036", "master"));
caseTest("IT-M04-23-037", devStore(JOIN, "037", undefined));

caseTest("IT-M04-23-038", async ({ page, step, expected }) => {
  await loginAdmin(page, m0423Admin());
  const d = m0423Case("038");
  const modal = new SplitJoinCsvModal(page, SPLIT);
  await step(1, () => modal.open());
  await step(2, () => modal.overwriteZoneValue("9"));
  await step(3, async () => {
    await fill(modal, d, { approver: 承認一郎 });
    await register(page, modal);
  });
  await expected(async () => { for (const o of await listObs(page, "「登録」のあと")) expect.soft(o.実際, o.何).toEqual(o.期待); });
});

// ---- 255文字の商品コード・数量の下限 ----
const L041S = `423041${"1".repeat(249)}`;
const L041D = `423041${"2".repeat(249)}`;
const L043D = `423043${"2".repeat(249)}`;
const L043S = `423043${"4".repeat(249)}`;
const longCodes = (kind: Kind, head: string, detail: string): DbCheck => (d) => [
  { 何: "登録に使った商品コードの文字数", 実際: [d.code(head).length, d.code(detail).length], 期待: [255, 255] },
  ...one(kind, head, { 明細: [[detail, 1]] })(d),
];
caseTest("IT-M04-23-041", standard(SPLIT, "041", "EC-CUBE", "case", longCodes("在庫分割", L041S, L041D)));
caseTest("IT-M04-23-043", standard(JOIN, "043", "EC-CUBE", undefined, longCodes("在庫結合", L043D, L043S)));
caseTest("IT-M04-23-045", standard(SPLIT, "045", "EC-CUBE", "case", one("在庫分割", "410001", { 明細: [["410002", 0]], 数: 0 })));
caseTest("IT-M04-23-046", standard(SPLIT, "046", "EC-CUBE", "case", one("在庫分割", "410010", { 明細: [["410011", 999999999]], 数: 999999999 })));
caseTest("IT-M04-23-051", standard(JOIN, "051", "EC-CUBE", undefined, one("在庫結合", "420010", { 明細: [["420011", 999999999]], 数: 999999999 })));
caseTest("IT-M04-23-050", standard(JOIN, "050", "EC-CUBE", undefined, one("在庫結合", "420001", { 明細: [["420002", 1]], 数: 1 })));

// ---- 060・061: 同じログインのセッションを別のウィンドウでログアウトしてから送る ----
function loggedOut(kind: SplitJoinCsvKind, caseNo: string, approver: Approver): CaseBody {
  return async ({ page, step, expected }) => {
    const d = m0423Case(caseNo);
    if (!d.admin) throw new Error(`ケース ${caseNo} の専用管理者がシードで作られていない`);
    const admin: Account = d.admin;
    // 事前準備③: 同じブラウザプロファイルの2ウィンドウ（同じログインのセッション）
    await loginAdmin(page, admin);
    const pageB = await page.context().newPage();
    await openSplitJoinList(pageB);
    note("ブラウザA・Bは、同じブラウザのコンテキスト（同じログインのセッション）の2つのページにした");
    const modal = new SplitJoinCsvModal(page, kind);
    await step(1, () => modal.open());
    await step(2, () => fill(modal, d, { zone: "EC-CUBE", approver: approverOf(approver, d) }));
    await step(3, () => logoutAdmin(pageB));
    await step(4, async () => { await page.bringToFront(); await register(page, modal); });
    await expected(async () => { for (const o of await listObs(page, "ブラウザAで「登録」を押したあと")) expect.soft(o.実際, o.何).toEqual(o.期待); });
  };
}
caseTest("IT-M04-23-060", loggedOut(SPLIT, "060", "master"));
caseTest("IT-M04-23-061", loggedOut(JOIN, "061", undefined));

// ---- 063・064: 登録から一覧での確認 ----
function listAfterRegister(kind: SplitJoinCsvKind, caseNo: string, head: string, want: { 種別: string; 点数: string; ステータス: string }): CaseBody {
  return async ({ page, step, expected }) => {
    const d = m0423Case(caseNo);
    const modal = new SplitJoinCsvModal(page, kind);
    note(`店舗は ${d.store.店名} に読み替え、商品名は正本の値に実行の印を付けた「${d.name(head)}」で作った。一覧の商品名の欄は、商品名のあとに規格・状態が付くことがあるので、商品名で始まる行を探す`);
    let rows: Awaited<ReturnType<typeof splitJoinListRows>> = [];
    let target: Awaited<ReturnType<typeof splitJoinListRowByName>>;
    await step(1, async () => { await loginAdmin(page, M0423L_ADMIN); await openSplitJoinList(page); });
    await step(2, () => modal.openOnList());
    await step(3, async () => {
      await fill(modal, d, { zone: "EC-CUBE", approver: kind === SPLIT ? d.approver : undefined });
      await register(page, modal);
    });
    let returned: Obs[] = [];
    await step(4, async () => {
      returned = await listObs(page, "手順4: 「登録」のあと");
      await searchSplitJoinByStore(page, d.store.店名);
    });
    await step(5, async () => { rows = await splitJoinListRows(page); target = await splitJoinListRowByName(page, d.name(head)); });
    await expected(async () => {
      for (const o of returned) expect.soft(o.実際, o.何).toEqual(o.期待);
      const hit = rows.filter((r) => r.商品名.startsWith(d.name(head)));
      expect.soft(hit.length, `検索結果一覧の、商品名が「${d.name(head)}」の行の数`).toBe(1);
      // 点数は、画面の「10点」の数の部分（単位の「点」は除く）で比べる。種別の表記は正本どおり比べる
      expect.soft(target && { 種別: target.種別, 店舗: target.店舗, 在庫区分: target.在庫区分, 点数: target.点数.replace(/点$/, "").trim(), ステータス: target.ステータス }, "その行の種別・店舗・在庫区分・点数・ステータス")
        .toEqual({ 種別: want.種別, 店舗: d.store.店名, 在庫区分: "EC-CUBE", 点数: want.点数, ステータス: want.ステータス });
    });
  };
}
caseTest("IT-M04-23-063", listAfterRegister(SPLIT, "063", "分割元連携カードA", { 種別: "在庫分割", 点数: "10", ステータス: "分割承認待ち" }));
caseTest("IT-M04-23-064", listAfterRegister(JOIN, "064", "結合先連携カードC", { 種別: "在庫結合", 点数: "10", ステータス: "結合元登録" }));

// ---- 069・075〜081・085・086 ----
caseTest("IT-M04-23-069", standard(JOIN, "069", "EC-CUBE", undefined, one("在庫結合", "M0423-069-A", { 明細: [["M0423-069-B", 10, 1]], 数: 10 })));
caseTest("IT-M04-23-075", standard(SPLIT, "075", "EC-CUBE", "case", one("在庫分割", "M0423-075-A", { 明細: [["M0423-075-B", 10], ["M0423-075-C", 10]] })));
caseTest("IT-M04-23-076", standard(JOIN, "076", "EC-CUBE", undefined, stocks(["M0423-076-B", "スマレジ", 90], ["M0423-076-C", "スマレジ", 30])));
caseTest("IT-M04-23-077", standard(JOIN, "077", "EC-CUBE", undefined, one("在庫結合", "M0423-077-A", { 明細: [["M0423-077-B", 10], ["M0423-077-C", 20]] })));
caseTest("IT-M04-23-078", standard(SPLIT, "078", "EC-CUBE", "case", stocks(["M0423-078-A", "EC-CUBE", 0])));
caseTest("IT-M04-23-079", standard(JOIN, "079", "EC-CUBE", undefined, stocks(["M0423-079-B", "スマレジ", 0])));
caseTest("IT-M04-23-080", standard(JOIN, "080", "EC-CUBE", undefined, stocks(["M0423-080-B", "EC-CUBE", 90])));
caseTest("IT-M04-23-081", standard(SPLIT, "081", "スマレジ", "case", stocks(["M0423-081-A", "スマレジ", 90])));
caseTest("IT-M04-23-085", standard(JOIN, "085", "スマレジ", undefined, both(
  one("在庫結合", "M0423-CB085-A", { 明細: [["M0423-CB085-B", 10, 1]], ステータス: "結合元登録", 在庫区分: 2 }),
  stocks(["M0423-CB085-B", "EC-CUBE", 90], ["M0423-CB085-B", "スマレジ", 50]),
), false, { 元: "M0423-CB085-A", ステータス: "結合元登録" }));
caseTest("IT-M04-23-086", standard(JOIN, "086", "スマレジ", undefined, both(
  one("在庫結合", "M0423-CB086-A", { 明細: [["M0423-CB086-B", 10, 2]], ステータス: "結合元登録", 在庫区分: 2 }),
  stocks(["M0423-CB086-B", "スマレジ", 90], ["M0423-CB086-B", "EC-CUBE", 50]),
), false, { 元: "M0423-CB086-A", ステータス: "結合元登録" }));

// ================================================================ 083・084（他機能への反映）

/** 在庫履歴検索一覧をメニューから開き、検索条件をクリアし、キーワード・店舗・登録元「在庫分割」で検索する */
async function searchHistory(page: Page, code: string, shop: string): Promise<StockHistoryPage> {
  const h = new StockHistoryPage(page);
  await h.open();
  await h.clearConditions();
  await h.fillKeyword(code);
  await chooseHistoryShopAndSource(page, shop, "在庫分割");
  const status = await h.submit();
  expect(status, "在庫履歴検索一覧の検索の応答").toBeLessThan(400);
  return h;
}

caseTest("IT-M04-23-083", async ({ page, step, expected }) => {
  const d = m0423Case("083");
  const m = m0423Master();
  const code = d.code("M0423RD-001-S");
  const modal = new SplitJoinCsvModal(page, SPLIT);
  note(`M04-23 RD店舗A は ${d.store.店名}、M04-23 RD所属A は「${m.在庫部}」に読み替えた。商品コードは ${code}`);
  note("一覧の見出しは、正本の「在庫区分」が「在庫場所」、「在庫増減数」が「在庫変動数」");
  let before: { 件数: number | null; 行: number } = { 件数: null, 行: -1 };
  let after: Record<string, string>[] = [];
  await step(1, () => loginAdmin(page, RD_OP.account));
  await step(2, async () => {
    const h = await searchHistory(page, code, d.store.店名);
    before = { 件数: await h.resultCount(), 行: (await h.rows()).length };
    note(`手順2の検索結果: 件数の表示 ${before.件数 ?? "（なし）"}・行 ${before.行}・メッセージ ${(await h.messages()).join(" / ") || "（なし）"}`);
  });
  await step(3, () => modal.open());
  await step(4, () => fill(modal, d, { zone: "EC-CUBE", dept: m.在庫部, approver: RD_APR.名前 }).then(async () => { await register(page, modal); }));
  let h: StockHistoryPage | null = null;
  await step(5, async () => { h = await searchHistory(page, code, d.store.店名); });
  await step(6, async () => { after = (await (h as unknown as StockHistoryPage).rows()).filter((r) => r["商品コード"] === code); });
  await expected(async () => {
    expect.soft(before.行, "手順2: 分割元の在庫分割の履歴の行の数").toBe(0);
    expect.soft(after.length, "手順5: 検索結果の分割元の行の数").toBe(1);
    const r = after[0];
    if (!r) return;
    expect.soft({
      店舗: r["店舗"], 在庫区分: r["在庫場所"], 登録元: r["登録元"], 変更前在庫: numberOf(r["変更前在庫"] ?? ""), 変更後在庫: numberOf(r["変更後在庫"] ?? ""),
      在庫増減数: numberOf(r["在庫変動数"] ?? ""), 変更前総原価: numberOf(r["変更前総原価"] ?? ""), 変更後総原価: numberOf(r["変更後総原価"] ?? ""),
      在庫変動理由区分: r["在庫変動理由区分"],
    }, "手順5: 分割元の行の店舗・在庫区分・登録元・変更前後の在庫・在庫増減数・変更前後の総原価・在庫変動理由区分").toEqual({
      店舗: d.store.店名, 在庫区分: "EC-CUBE", 登録元: "在庫分割", 変更前在庫: 10, 変更後在庫: 6, 在庫増減数: -4, 変更前総原価: 1000, 変更後総原価: 600,
      在庫変動理由区分: "分割(減算)",
    });
  });
});

caseTest("IT-M04-23-084", async ({ page, step, expected }) => {
  const d = m0423Case("084");
  const m = m0423Master();
  const code = d.code("M0423RD-002-S");
  const modal = new SplitJoinCsvModal(page, SPLIT);
  note(`M04-23 RD店舗A は ${d.store.店名}、M04-23 RD所属A は「${m.在庫部}」に読み替えた。商品コードは ${code}`);
  type V = Awaited<ReturnType<typeof stockRowValues>>;
  let before: V | null = null;
  let after: V | null = null;
  await step(1, async () => {
    await loginAdmin(page, RD_OP.account);
    await searchStockList(page, { store: d.store.店名, zone: "EC-CUBE", code });
    before = await stockRowValues(stockRow(page, code, d.store.店名, "EC-CUBE"));
  });
  await step(2, () => modal.open());
  await step(3, () => fill(modal, d, { zone: "EC-CUBE", dept: m.在庫部, approver: RD_APR.名前 }).then(async () => { await register(page, modal); }));
  await step(4, () => searchStockList(page, { store: d.store.店名, zone: "EC-CUBE", code }));
  await step(5, async () => { after = await stockRowValues(stockRow(page, code, d.store.店名, "EC-CUBE")); });
  await expected(async () => {
    const b = before as V | null;
    const a = after as V | null;
    expect.soft(b && { 在庫: numberOf(b.在庫), 総原価: numberOf(b.総原価) }, "手順1: 分割元の行の在庫と総原価").toEqual({ 在庫: 10, 総原価: 1000 });
    expect.soft(a && { 店舗: a.店舗, 在庫区分: a.在庫区分, 在庫: numberOf(a.在庫), 総原価: numberOf(a.総原価) }, "手順4: 分割元の行の店舗・在庫区分・在庫・総原価")
      .toEqual({ 店舗: d.store.店名, 在庫区分: "EC-CUBE", 在庫: 6, 総原価: 600 });
  });
});

// ================================================================ 016・082（承認通知メールの受信）

/** 承認通知のメールが宛先ごとに1件届くこと（登録の前に控えたメールの番号より後に届いたものだけを数える） */
function notified(kind: SplitJoinCsvKind, caseNo: string, who: (d: M0423CaseData) => (string | undefined)[], mails: (d: M0423CaseData) => string[]): CaseBody {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, m0423Admin());
    const d = m0423Case(caseNo);
    const modal = new SplitJoinCsvModal(page, kind);
    const 控え = await mailIds();
    await step(1, () => modal.open());
    await step(2, async () => {
      await modal.chooseStore(d.store.店名);
      await modal.chooseZone("EC-CUBE");
      await modal.chooseMembers(who(d).filter((x): x is string => !!x));
      await modal.chooseFile(d.csvPath);
    });
    await step(3, async () => { await register(page, modal); });
    const 受信: { 宛先: string; 件名: string; 件数: number; 件名の欄?: import("@playwright/test").Locator }[] = [];
    const 開いたタブ: Page[] = [];
    let n = 4;
    for (const a of mails(d)) {
      await step(n++, async () => {
        const m = await 届くのを待つ(a, 控え);
        // 受信メールの一覧（宛先・件名・届いた日時）を別のタブに表にして出す（受け口の画面はアプリの画面ではないので、読んだ内容を表にする）
        const r = await 受信メールの一覧を出す(page.context(), a, 控え);
        開いたタブ.push(r.タブ);
        const 最新 = r.一覧[r.一覧.length - 1];
        受信.push({ 宛先: a, 件名: m.件名, 件数: m.件数, 件名の欄: 最新 ? r.件名の欄(最新.番号) : undefined });
      });
    }
    await expected(async () => {
      expect.soft(受信.length, "受信箱で確かめた承認通知先の数").toBe(mails(d).length);
      for (const r of 受信) {
        expect.soft(r.件数, `承認通知先 ${r.宛先} の受信メール一覧の、在庫分割の承認通知メールの件数`).toBe(1);
        expect.soft(r.件名, `承認通知先 ${r.宛先} に届いたメールの件名（承認通知メール）`).toBe("【在庫管理】承認通知メール");
        if (r.件名の欄) await expect.soft(r.件名の欄, `受信メールの一覧の、承認通知先 ${r.宛先} に届いたメールの件名`).toContainText("【在庫管理】承認通知メール");
      }
    });
    for (const t of 開いたタブ) await t.close().catch(() => undefined);
    for (const r of 受信) note(`承認通知先 ${r.宛先} に届いたメールの件名: 「${r.件名}」`);
    note("受信箱は、「登録」の前に控えたメールの番号より後に、承認通知先のメールアドレスへ届いたメールだけを数えた（受信メール0件の準備の代わり）。承認通知先は、メンバー名のメールアドレス（正本の値のまま）");
  };
}

caseTest("IT-M04-23-016", notified(SPLIT, "016", (d) => [d.approver], (d) => d.approverMails));
caseTest("IT-M04-23-082", notified(SPLIT, "082", (d) => [d.approver, d.approver2], (d) => d.approverMails));

// ================================================================ 074（公開側の商品詳細の在庫）

caseTest("IT-M04-23-074", async ({ page, browser, notes, step, expected, 撮る画面を替える }) => {
  const d = m0423QE074();
  const id = notes.get("〔商品ID-M0423-001〕");
  const b = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  await hideDebugToolbar(b);
  const detail = new FrontDetail(await b.newPage());
  const NMの在庫 = async (when: string): Promise<string> => {
    const rows = await detail.行の文();
    note(`${when}: ブラウザBの商品詳細（商品ID ${id}）の価格・在庫の表: ${rows.map((r) => `${r.状態}・${r.価格}・在庫${r.在庫}`).join(" / ") || "（行が無い）"}`);
    const nm = rows.filter((r) => /^(NM|ニアミント)/.test(r.状態));
    return (nm[0] ?? rows[0])?.在庫.replace(/[^0-9]/g, "") ?? "";
  };
  const modal = new SplitJoinCsvModal(page, SPLIT);
  let 前 = ""; let 後 = "";
  try {
    await step(1, async () => {
      撮る画面を替える(detail.page); // 手順1と手順5の確かめは、公開側の商品詳細（ブラウザB）の画面
      const res = await detail.open(店.本店, id);
      expect(res?.status() ?? 0, "ブラウザBの商品詳細の応答").toBeLessThan(400);
      前 = await NMの在庫("手順1");
    });
    await step(2, async () => { 撮る画面を替える(page); await loginAdmin(page, d.申請者.account); });
    await step(3, async () => { await openSplitJoinList(page); await modal.openOnList(); });
    await step(4, async () => {
      await modal.chooseStore(d.本店名);
      await modal.chooseZone("EC-CUBE");
      await modal.chooseDepartment(d.所属);
      await modal.chooseMembers([d.承認者.名前]);
      await modal.chooseFile(d.csvPath);
      await register(page, modal);
    });
    await step(5, async () => {
      撮る画面を替える(detail.page);
      await detail.open(店.本店, id);
      後 = await NMの在庫("手順5");
    });
    await expected(async () => {
      expect.soft(前, "手順1の商品詳細の在庫の項目（数字）").toBe("10");
      expect.soft(後, "手順5（分割の登録後・承認前）の商品詳細の在庫の項目（数字）").toBe("6");
    });
  } finally { await b.close(); }
});
