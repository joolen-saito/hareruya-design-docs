/**
 * F06-15 買取履歴詳細の画面シード。正本: cases/F06-15_seed_data.tsv
 *
 * 依頼者の方針（2026-11-10）: テストデータは「既存データ または 画面から作ったデータ」に読み替えてよい。DB へは書き込まない。
 * 読み替えたことは、シードの報告（reportSeedIssue。エビデンスの「シード作成時の問題」）に残す。
 *
 * 作り方（シード表の手順を画面で行う。読み替えた点）:
 * - 会員: シード表は「管理画面の会員登録編集（新規）」だが、管理画面に会員の新規登録の画面が無い。フロントの会員登録で作り（本登録のメールは読まない。
 *   共有の開発環境にはメールの受け口が無い）、管理画面の会員登録編集で会員ステータス「本会員」・職業を登録する。メールアドレスは正本の前半＋実行の印。
 *   パスワードは共通パスワード（CB のシードはシード表の会員ごとのパスワード）。
 * - 買取に使う商品: シード表のとおりグッズ商品CSV登録で作る。商品コード・商品名は正本の値＋実行の印。基準価格・販売価格は 1001
 *   （販売価格は買取価格1000より大きい値しか登録できない。M07 のシードと同じ部品）。商品IDは管理画面の商品マスターで商品コードを検索して読む。
 * - ネット買取: 会員でフロントにログインし、商品をカートに入れて申し込む。マイページの買取履歴一覧に出た買取番号（7桁）を控える。
 *   管理画面の買取情報編集で、シード表のとおり査定価格・売却・買取状況を入れて保存する（全権限の管理者）。
 * - 店頭買取: シード表は店舗「F0615-0NN-店舗」を店舗登録で作ると定めるが、共有のマスタに店舗を足さないため、M06-01 の試験店舗「買取店舗A」
 *   （S-M06-01-SHOPS。あれば使い、無ければ作る）に読み替える。会員でログインして店頭買取査定申込を行い、マイページの買取履歴一覧に出た買取番号を控える。
 *   ステータスは M06-01 の全店管理者（買取店舗A・B を編集可能店舗に持つ）でステータス変更画面から変える。〔店舗ID-…〕は買取店舗Aの店舗ID を控える。
 * - 買取依頼日・成立日などの日時（2026-06-10 など）は DB でしか入らないので入れない（申込み・保存の日時のまま。ケースが日時の値を確かめるものは実装しない）。
 * - 買取状況の振込完了: 管理画面で選んで保存すると入庫待ち（または未登録在庫あり）へ進む（シード表の注記）。画面で振込完了を選んで保存し、進んだ状況のまま使う。
 * - 決め打ちの会員ID・買取番号（CB のシードの 461506901・6150691 など）は、画面が振った番号に読み替える（固定の番号 → 控えた番号）。
 * - シード表が「DB投入」と定める CB-069・CB-071 は、同じ前提（ネット買取・選んで買取の明細1件・状況）を画面で作る（データは消さない）。
 */
import { Browser, expect } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { Notes } from "../lib/notes";
import { getSeed } from "../lib/catalog";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { resultCustomerId, searchCustomer } from "../pages/admin/f06_customer";
import { findProductsByCode } from "../pages/admin/m03_13_product";
import { 一覧から詳細を開く, 申込者名で査定IDを探す } from "../pages/admin/m06_04_status";
import { OtcDetailPage } from "../pages/admin/m06_otc_list";
import { 一覧から編集を開く } from "../pages/admin/m07_03_edit";
import { サプライ品を登録する } from "../pages/admin/m07_supply";
import { M08CustomerEditPage } from "../pages/admin/m08_customer_edit";
import { NetDetailPage, 買取番号の表示 } from "../pages/front/f06_15_net_detail";
import { applyAsMember } from "../pages/front/m06_otc_buy";
import { 会員登録する, 条件つきで申込む } from "../pages/front/m07_03_apply";
import { ログインする } from "../pages/front/m07_net_buy";
import { markedMail } from "./f06-member";
import { M0601_ADMIN_ALL, STORE_A } from "./m06-01";

export const PW = "Passw0rd!F0615";
export const mailOf = (前半: string): string => markedMail(前半);
/** 詳細のアドレスに入る番号（実行中に控える。買取番号の呼び名 → 番号） */
export const 詳細の番号 = new Map<string, string>();
/** 決め打ちの買取番号（CB のシードの 6150691 など）→ 画面が振った買取番号（7桁の表示） */
export const 固定の買取番号 = new Map<string, string>();
/** 正本の商品コード・商品名に実行の印を付けた値 */
export const 品 = (正本: string): string => rc(正本);

/** CB のシードの会員のパスワード（シード表の値） */
export const CBのパスワード = (n: string): string => `Passw0rd-CBF0615${n}`;

function 控える(notes: Notes, seedId: string, 呼び名: string, 値: string): void {
  const s = getSeed(seedId);
  if (Notes.labelsIn(s["状態・属性"] + s.投入方法).includes(呼び名)) notes.set(呼び名, 値);
}

defineSeed("S-F06-15-COMMON", async () => { /* 共通パスワードの取り決め。各ケース専用シードの会員の登録で入れる */ });

// ---------------------------------------------------------------- 作り方の部品

type 会員の定め = { 前半: string; 姓: string; パスワード?: string };

/** 会員を作る（フロントの会員登録 → 管理画面の会員登録編集で本会員・職業）。会員IDを返す */
async function 会員を用意する(browser: Browser, seedId: string, m: 会員の定め): Promise<string> {
  const issue = (s: string) => reportSeedIssue(seedId, s);
  const メール = mailOf(m.前半);
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  let 状態: "仮会員" | "本会員";
  try {
    await hideDebugToolbar(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(60_000);
    状態 = await 会員登録する(page, {
      姓: m.姓, 名: "試験", セイ: "シケン", メイ: "カイイン", メール, パスワード: m.パスワード ?? PW,
      郵便番号: ["101", "0001"], 都道府県: "東京都", 住所1: "千代田区", 住所2: "神田1-1", 電話: ["090", "1234", "5678"], 生年月日: ["1990", "1", "1"],
    });
  } finally { await ctx.close(); }
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await searchCustomer(page, メール);
    const id = await resultCustomerId(page, メール);
    if (!id) throw new Error(`会員 ${メール} が会員一覧に1件で出ない`);
    const edit = new M08CustomerEditPage(page);
    expect(await edit.open(id), `会員ID ${id} の会員登録編集画面の応答`).toBe(200);
    await edit.選ぶ("status", "本会員");
    await edit.選ぶ("job", "会社員");
    await edit.登録する("続行");
    const ng = await edit.エラー文();
    if (ng.length) throw new Error(`会員 ${メール} の会員登録編集で登録できない: ${ng.join(" / ")}`);
    if (!(await edit.成功メッセージ())) throw new Error(`会員 ${メール} の会員登録編集で成功のメッセージが出ない`);
    issue(`シード作成時の問題: 会員は管理画面に新規登録の画面が無いので、フロントの会員登録（${状態 === "仮会員" ? "仮会員になり、本登録のメールは読まない" : "本会員"}）＋管理画面の会員登録編集（本会員・職業）で作った。メールアドレスは実行の印つき（${メール}）。お名前（名）・フリガナ・住所・電話番号・生年月日は任意の値`);
    return id;
  });
}

type 商品の定め = { コード: string; 名前: string; 数量: string };

/** グッズ商品CSV登録で商品を作り、商品IDを返す（品の順） */
async function 商品を用意する(browser: Browser, seedId: string, 品々: 商品の定め[]): Promise<string[]> {
  const issue = (s: string) => reportSeedIssue(seedId, s);
  const ids = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await サプライ品を登録する(page, 品々.map((p) => ({ コード: 品(p.コード), 名前: 品(p.名前), 基準価格: "1000", 買取価格: "1000" })), issue);
    const out: string[] = [];
    for (const p of 品々) {
      const rows = await findProductsByCode(page, 品(p.コード), ["公開"]);
      if (rows.length !== 1) throw new Error(`商品マスターに商品コード ${品(p.コード)} の公開の商品が ${rows.length} 件（1件のはず）`);
      out.push(rows[0].商品ID);
    }
    return out;
  });
  issue(`シード作成時の問題: 商品はグッズ商品CSV登録で作った（商品コード・商品名は実行の印つき: ${品々.map((p) => `${品(p.コード)}／${品(p.名前)}`).join("、")}）。基準価格・販売価格は1001（販売価格は買取価格1000より大きい値しか登録できない）`);
  return ids;
}

/** 会員でログインしてネット買取を申し込み、マイページの買取履歴一覧に出た買取番号（7桁の表示）と、詳細のアドレスの番号を返す */
async function ネット買取を申し込む(browser: Browser, メール: string, パスワード: string, 品々: { 商品ID: string; 数量: string }[]): Promise<{ 表示: string; 番号: string }> {
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(60_000);
    await ログインする(page, { メール, パスワード });
    const done = await 条件つきで申込む(page, 品々, { 承諾方法: "査定結果を確認してから承諾する", 登録番号: null, 口座名義: "シケン カイイン", 箱数: "1" });
    const 表示 = 買取番号の表示(done);
    const d = new NetDetailPage(page);
    await d.一覧を開く();
    if ((await d.一覧の番号リンク(表示).count()) === 0) throw new Error(`申込みの完了画面の買取番号 ${表示} が、マイページの買取履歴一覧に出ない（一覧: ${(await d.一覧の番号()).join("、")}）`);
    const to = await d.一覧のリンクの宛先(表示);
    if (to.種類 !== "net") throw new Error(`買取番号 ${表示} のリンクがネット買取の詳細でない`);
    return { 表示, 番号: to.番号 };
  } finally { await ctx.close(); }
}

type 明細の入力 = { 名前: string; 査定価格?: string; 売却?: "売却する" | "売却しない" };

/** 管理画面の買取情報編集で、査定（査定価格・売却）と買取状況を入れて保存する。保存後の画面の買取状況と査定金額合計を返す */
async function 管理画面で保存する(browser: Browser, 番号: string, v: { 査定?: 明細の入力[]; 状況?: string }): Promise<{ 状況: string; 査定金額合計: string }> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const e = await 一覧から編集を開く(page, 番号);
    if (v.査定?.length) {
      await e.査定編集を始める();
      for (const m of v.査定) await e.明細を名前で入れる(品(m.名前), { 査定価格: m.査定価格, 売却: m.売却 });
      await e.査定確定する();
    }
    if (v.状況) await e.買取状況を選ぶ(v.状況);
    await e.保存する(`買取番号 ${番号} の保存（${JSON.stringify(v)}）`);
    const e2 = await 一覧から編集を開く(page, 番号);
    return { 状況: (await e2.基本情報()).買取状況, 査定金額合計: await e2.査定金額合計() };
  });
}

type ネット買取の定め = {
  /** 控える買取番号の呼び名（無ければ固定の買取番号の読み替えだけ） */
  呼び名?: string;
  /** 正本の決め打ちの買取番号（CB のシード） */
  固定?: string;
  /** 管理画面で行う保存（無ければ申込みのまま＝注文） */
  保存?: { 査定?: 明細の入力[]; 状況?: string };
  /** シード表の買取状況（保存のあとで確かめる。振込完了は進んだ状況を許す） */
  状況?: string;
};

/**
 * ネット買取のシード: 会員 → 商品 → 申込み（買取の数だけ）→ 管理画面の保存。
 * 品々は1回の申込みに入れる商品（買取ごとに同じ商品で申し込む）。
 */
function defineNetSeed(seedId: string, v: { 会員: 会員の定め; 会員IDの呼び名?: string; 品々: 商品の定め[]; 買取: ネット買取の定め[]; 読み替え?: string[] }): void {
  defineSeed(seedId, async ({ browser, notes }) => {
    const issue = (s: string) => reportSeedIssue(seedId, s);
    const 会員ID = await 会員を用意する(browser, seedId, v.会員);
    if (v.会員IDの呼び名) 控える(notes, seedId, v.会員IDの呼び名, 会員ID);
    const ids = await 商品を用意する(browser, seedId, v.品々);
    for (const b of v.買取) {
      const r = await ネット買取を申し込む(browser, mailOf(v.会員.前半), v.会員.パスワード ?? PW, v.品々.map((p, i) => ({ 商品ID: ids[i], 数量: p.数量 })));
      if (b.呼び名) { 控える(notes, seedId, b.呼び名, r.表示); 詳細の番号.set(b.呼び名, r.番号); }
      if (b.固定) { 固定の買取番号.set(b.固定, r.表示); 詳細の番号.set(b.固定, r.番号); issue(`シード作成時の問題: 決め打ちの買取番号 ${b.固定} は、画面が振った買取番号 ${r.表示} に読み替えた（会員IDも画面が振った ${会員ID}）`); }
      if (b.保存) {
        const after = await 管理画面で保存する(browser, r.番号, b.保存);
        const want = b.状況 ?? b.保存.状況;
        if (want === "振込完了") {
          issue(`シード作成時の問題: 買取状況の振込完了はDBで入れる定め。管理画面で「振込完了」を選んで保存した（保存後の買取状況は「${after.状況}」。ケースの確かめは買取完了の表示の項目で、進んだ状況でも同じ表示になる）`);
        } else if (want && after.状況 !== want) {
          throw new Error(`買取番号 ${r.表示} の買取状況を「${want}」にして保存したが、保存後は「${after.状況}」`);
        }
        if (seedId === "S-F06-15-NETSUM-015") issue(`保存後の管理画面の査定金額合計は ${after.査定金額合計} 円（シード表は25000円）`);
      }
    }
    issue("シード作成時の問題: 買取依頼日（2026-06-10 など）はDBで入れる定め。画面では指定できないので申込みの日時のまま（ケースは日付の値を確かめない）");
    for (const m of v.読み替え ?? []) issue(`シード作成時の問題: ${m}`);
  });
}

// ---------------------------------------------------------------- 001〜004（遷移・404）

const 一品 = (n: string, 名前 = `F0615-${n}-商品`, 数量 = "1"): 商品の定め[] => [{ コード: `F0615-${n}`, 名前, 数量 }];
const 会員 = (n: string, 前半 = `f0615-${n}`): 会員の定め => ({ 前半, 姓: `F0615-${n}-会員` });
const 査定中 = { 状況: "査定中" };

defineNetSeed("S-F06-15-UNAUTH-001", { 会員: 会員("001"), 会員IDの呼び名: "〔会員ID-F0615-001〕", 品々: 一品("001"), 買取: [{ 呼び名: "〔買取番号-F0615-001〕", 保存: 査定中 }] });
defineSeed("S-F06-15-OTHER-002", async ({ browser, notes }) => {
  const seedId = "S-F06-15-OTHER-002";
  控える(notes, seedId, "〔会員ID-F0615-002A〕", await 会員を用意する(browser, seedId, { 前半: "f0615-002-a", 姓: "F0615-002-会員A" }));
  const b = { 前半: "f0615-002-b", 姓: "F0615-002-会員B" };
  控える(notes, seedId, "〔会員ID-F0615-002B〕", await 会員を用意する(browser, seedId, b));
  const ids = await 商品を用意する(browser, seedId, 一品("002"));
  const r = await ネット買取を申し込む(browser, mailOf(b.前半), PW, [{ 商品ID: ids[0], 数量: "1" }]);
  控える(notes, seedId, "〔買取番号-F0615-002〕", r.表示);
  詳細の番号.set("〔買取番号-F0615-002〕", r.番号);
  await 管理画面で保存する(browser, r.番号, 査定中);
});
defineNetSeed("S-F06-15-NOTFOUND-003", { 会員: 会員("003"), 会員IDの呼び名: "〔会員ID-F0615-003〕", 品々: 一品("003"), 買取: [{ 呼び名: "〔買取番号-F0615-003〕" }] });
defineNetSeed("S-F06-15-NOPARAM-004", { 会員: 会員("004"), 会員IDの呼び名: "〔会員ID-F0615-004〕", 品々: 一品("004"), 買取: [{ 呼び名: "〔買取番号-F0615-004〕", 保存: 査定中 }] });

// ---------------------------------------------------------------- 005 以降（ネット買取）

defineNetSeed("S-F06-15-ENTRY-005", {
  会員: 会員("005"), 会員IDの呼び名: "〔会員ID-F0615-005〕", 品々: 一品("005"),
  買取: [{ 呼び名: "〔買取番号-F0615-005A〕", 保存: 査定中 }, { 呼び名: "〔買取番号-F0615-005B〕", 保存: 査定中 }],
});
defineNetSeed("S-F06-15-MYPAGE-006", { 会員: 会員("006"), 会員IDの呼び名: "〔会員ID-F0615-006〕", 品々: 一品("006"), 買取: [{ 呼び名: "〔買取番号-F0615-006〕", 保存: 査定中 }] });
defineNetSeed("S-F06-15-MEMNAME-007", { 会員: 会員("007"), 会員IDの呼び名: "〔会員ID-F0615-007〕", 品々: 一品("007"), 買取: [{ 呼び名: "〔買取番号-F0615-007〕", 保存: 査定中 }] });
defineNetSeed("S-F06-15-NETSTATUS-008", {
  会員: 会員("008"), 会員IDの呼び名: "〔会員ID-F0615-008〕", 品々: 一品("008"),
  買取: [
    { 呼び名: "〔買取番号-F0615-008A〕" },
    { 呼び名: "〔買取番号-F0615-008B〕", 保存: 査定中 },
    { 呼び名: "〔買取番号-F0615-008C〕", 保存: { 状況: "査定内容連絡済み" } },
    { 呼び名: "〔買取番号-F0615-008D〕", 保存: { 状況: "査定内容承諾" } },
  ],
});
defineNetSeed("S-F06-15-NETBASIC-010", {
  会員: 会員("010"), 会員IDの呼び名: "〔会員ID-F0615-010〕", 品々: 一品("010"),
  買取: [{ 呼び名: "〔買取番号-F0615-010〕", 保存: { 状況: "振込完了" } }],
  読み替え: ["買取店舗への店舗名「F0615-010-店舗」の紐付けはDBで入れる定め。画面では指定できないので紐付けていない（ケースは買取店舗の項目があることだけを確かめる）"],
});
defineNetSeed("S-F06-15-NODATE-012", { 会員: 会員("012"), 会員IDの呼び名: "〔会員ID-F0615-012〕", 品々: 一品("012"), 買取: [{ 呼び名: "〔買取番号-F0615-012〕" }] });
defineNetSeed("S-F06-15-NETSUM-015", {
  会員: 会員("015"), 会員IDの呼び名: "〔会員ID-F0615-015〕",
  品々: [{ コード: "F0615-015-A", 名前: "F0615-015-商品A", 数量: "1" }, { コード: "F0615-015-B", 名前: "F0615-015-商品B", 数量: "1" }],
  買取: [{ 呼び名: "〔買取番号-F0615-015〕", 保存: { 査定: [{ 名前: "F0615-015-商品A", 査定価格: "18000", 売却: "売却する" }, { 名前: "F0615-015-商品B", 査定価格: "7000", 売却: "売却しない" }], 状況: "査定内容承諾" } }],
});
defineNetSeed("S-F06-15-NETNOCOMP-016", { 会員: 会員("016"), 会員IDの呼び名: "〔会員ID-F0615-016〕", 品々: 一品("016"), 買取: [{ 呼び名: "〔買取番号-F0615-016〕", 保存: { 状況: "振込完了" } }] });

/** 明細1件（商品A）・査定価格・売却・状況を入れるネット買取 */
const 一件 = (n: string, 査定価格: string | undefined, 売却: "売却する" | "売却しない" | undefined, 状況: string, 数量 = "1") => ({
  会員: 会員(n), 会員IDの呼び名: `〔会員ID-F0615-${n}〕`, 品々: 一品(n, `F0615-${n}-商品A`, 数量),
  買取: [{ 呼び名: `〔買取番号-F0615-${n}〕`, 保存: { 査定: 査定価格 || 売却 ? [{ 名前: `F0615-${n}-商品A`, 査定価格, 売却 }] : undefined, 状況 } }],
});
defineNetSeed("S-F06-15-BTNON-017", 一件("017", "1000", "売却する", "査定内容連絡済み"));
defineNetSeed("S-F06-15-ELINE-021", 一件("021", "1200", "売却する", "査定内容連絡済み", "3"));
defineNetSeed("S-F06-15-NOBULK-031", 一件("031", "1000", "売却する", "査定内容連絡済み"));
defineNetSeed("S-F06-15-SELLON-033", 一件("033", "1000", "売却する", "査定内容連絡済み"));
defineNetSeed("S-F06-15-SELLOFF-034", 一件("034", "1000", "売却しない", "査定内容承諾"));
defineNetSeed("S-F06-15-PENDING-037", {
  会員: 会員("037"), 会員IDの呼び名: "〔会員ID-F0615-037〕",
  品々: [{ コード: "F0615-037-A", 名前: "F0615-037-A", 数量: "1" }, { コード: "F0615-037-B", 名前: "F0615-037-B", 数量: "1" }],
  買取: [{ 呼び名: "〔買取番号-F0615-037〕", 保存: { 査定: [{ 名前: "F0615-037-B", 査定価格: "800" }], 状況: "査定中" } }],
});
defineNetSeed("S-F06-15-NAMELINK-038", 一件("038", undefined, undefined, "査定中"));
defineNetSeed("S-F06-15-READONLY-041", 一件("041", "1000", "売却する", "査定内容連絡済み"));
defineNetSeed("S-F06-15-STOCK-042", {
  会員: 会員("042"), 会員IDの呼び名: "〔会員ID-F0615-042〕",
  品々: [{ コード: "F0615-042-A", 名前: "F0615-042-A", 数量: "2" }, { コード: "F0615-042-B", 名前: "F0615-042-B", 数量: "1" }],
  買取: [{ 呼び名: "〔買取番号-F0615-042〕", 保存: { 査定: [{ 名前: "F0615-042-A", 売却: "売却する" }, { 名前: "F0615-042-B", 売却: "売却しない" }], 状況: "査定内容連絡済み" } }],
});
defineNetSeed("S-F06-15-CONFIRM-046", 一件("046", "1000", "売却する", "査定内容連絡済み"));
defineNetSeed("S-F06-15-APPROVE-047", 一件("047", "1000", "売却する", "査定内容連絡済み"));
const 三件 = (n: string, B: "売却する" | "売却しない") => ({
  会員: 会員(n), 会員IDの呼び名: `〔会員ID-F0615-${n}〕`,
  品々: ["A", "B", "C"].map((x) => ({ コード: `F0615-${n}-${x}`, 名前: `F0615-${n}-${x}`, 数量: "1" })),
  買取: [{
    呼び名: `〔買取番号-F0615-${n}〕`,
    保存: { 査定: [{ 名前: `F0615-${n}-A`, 査定価格: "1000", 売却: "売却する" as const }, { 名前: `F0615-${n}-B`, 査定価格: "2000", 売却: B }, { 名前: `F0615-${n}-C`, 査定価格: "3000", 売却: "売却する" as const }], 状況: "査定内容連絡済み" },
  }],
});
defineNetSeed("S-F06-15-SWITCH-048", 三件("048", "売却する"));
defineNetSeed("S-F06-15-SWITCH-050", 三件("050", "売却しない"));
defineNetSeed("S-F06-15-APPROVE-051", 一件("051", "1000", "売却する", "査定内容連絡済み"));
defineNetSeed("S-F06-15-STOCK2-053", {
  会員: 会員("053"), 会員IDの呼び名: "〔会員ID-F0615-053〕",
  品々: [{ コード: "F0615-053-A", 名前: "F0615-053-A", 数量: "1" }, { コード: "F0615-053-B", 名前: "F0615-053-B", 数量: "1" }],
  買取: [{ 呼び名: "〔買取番号-F0615-053〕", 保存: { 査定: [{ 名前: "F0615-053-A", 査定価格: "1000", 売却: "売却する" }, { 名前: "F0615-053-B", 査定価格: "1000", 売却: "売却する" }], 状況: "査定内容連絡済み" } }],
});
defineNetSeed("S-F06-15-REOPEN-055", 一件("055", "1000", "売却する", "査定内容連絡済み"));

// CB（シード表は DB投入。同じ前提を画面で作る）
const CB読み替え = (n: string) => `シード表はDB投入（同じIDのデータを削除してから登録）と定める。データは消さず、同じ前提（会員・ネット買取・選んで買取の明細1件・状況）を画面で作った。明細の商品はグッズ商品CSV登録の商品（言語 日本語・状態 NM の規格が1件で、商品規格が特定できる）。会員のパスワードはシード表の値（${CBのパスワード(n)}）`;
defineNetSeed("S-F06-15-CBNETWLNK-069", {
  会員: { 前半: "cbf0615-069", 姓: "F0615-CB069-会員", パスワード: CBのパスワード("069") },
  品々: [{ コード: "F0615-CB069-E", 名前: "F0615-CB069-E", 数量: "1" }],
  買取: [{ 固定: "6150691", 保存: 査定中 }],
  読み替え: [CB読み替え("069"), "申込時買取価格1000は商品の買取価格1000で申し込んで入れた。査定価格は入れない（未確定）"],
});
defineNetSeed("S-F06-15-CBNOTCOM2-071", {
  会員: { 前半: "cbf0615-071", 姓: "F0615-CB071-会員", パスワード: CBのパスワード("071") },
  品々: [{ コード: "F0615-CB071-E", 名前: "F0615-CB071-E", 数量: "1" }],
  買取: [{ 固定: "6150711", 保存: { 査定: [{ 名前: "F0615-CB071-E", 査定価格: "1000", 売却: "売却する" }], 状況: "査定中" } }],
  読み替え: [CB読み替え("071")],
});

// ---------------------------------------------------------------- 店頭買取

/** 会員でログインして買取店舗Aに店頭買取査定申込を行い、マイページの買取履歴一覧に出た買取番号（査定番号）を返す */
async function 店頭買取を申し込む(browser: Browser, メール: string, 申込者: { 姓: string; 名: string }): Promise<string> {
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(60_000);
    const 番号 = await applyAsMember(page, STORE_A.支店URL, { メール, パスワード: PW }, { 姓: 申込者.姓, 名: 申込者.名, セイ: "シケン", メイ: "カイイン" });
    const d = new NetDetailPage(page);
    await d.一覧を開く();
    if ((await d.一覧の番号リンク(番号).count()) === 0) throw new Error(`店頭買取の申込み完了画面の査定番号 ${番号} が、マイページの買取履歴一覧に出ない（一覧: ${(await d.一覧の番号()).join("、")}）`);
    if ((await d.一覧のリンクの宛先(番号)).種類 !== "otc") throw new Error(`買取番号 ${番号} のリンクが店頭買取の詳細でない`);
    return 番号;
  } finally { await ctx.close(); }
}

/** 全店管理者で、申込者名の店頭買取のステータスを変える */
async function 店頭買取のステータスを変える(browser: Browser, 申込者名: string, 変更後: string): Promise<void> {
  await withAdminSession(browser, M0601_ADMIN_ALL, async (page) => {
    page.setDefaultTimeout(60_000);
    const 査定ID = await 申込者名で査定IDを探す(page, 申込者名, STORE_A.店名);
    await 一覧から詳細を開く(page, 査定ID);
    await new OtcDetailPage(page).ステータスを変える(変更後);
  });
}

function defineOtcSeed(seedId: string, n: string, 買取: { 呼び名: string; 変更後?: string }[], 読み替え: string[]): void {
  defineSeed(seedId, { needs: ["S-M06-01-SHOPS", "S-M06-01-ADM-ALL"] }, async ({ browser, notes }) => {
    const issue = (s: string) => reportSeedIssue(seedId, s);
    const m = 会員(n);
    控える(notes, seedId, `〔会員ID-F0615-${n}〕`, await 会員を用意する(browser, seedId, m));
    控える(notes, seedId, `〔店舗ID-F0615-${n}〕`, notes.get("〔店舗ID-M0601-共有A〕"));
    for (const b of 買取) {
      const 名 = rc(`F0615${n}${b.呼び名.slice(-2, -1).replace(/\d/, "")}`);
      const 番号 = await 店頭買取を申し込む(browser, mailOf(m.前半), { 姓: "晴屋", 名 });
      控える(notes, seedId, b.呼び名, 番号);
      if (b.変更後) await 店頭買取のステータスを変える(browser, `晴屋 ${名}`, b.変更後);
    }
    issue(`シード作成時の問題: 店舗「F0615-${n}-店舗」は店舗登録で作る定め。共有のマスタに店舗を足さないため、M06-01 の試験店舗「${STORE_A.店名}」（あれば使い、無ければ作る）に読み替えた。〔店舗ID-F0615-${n}〕はその店舗IDを控えた。ステータスは M06-01 の全店管理者（編集可能店舗に買取店舗A・Bを持つ）で変えた。申込者名は「晴屋」＋実行の印つきの名`);
    for (const s of 読み替え) issue(`シード作成時の問題: ${s}`);
  });
}

defineOtcSeed("S-F06-15-STORESTATUS-009", "009", [
  { 呼び名: "〔買取番号-F0615-009A〕" },
  { 呼び名: "〔買取番号-F0615-009B〕", 変更後: "査定中" },
  { 呼び名: "〔買取番号-F0615-009C〕", 変更後: "経理払い出し待ち" },
], ["3件の買取依頼日2026-06-09はDBで入れる定め。画面では指定できないので申込みの日時のまま（ケースは日付を確かめない）"]);
defineOtcSeed("S-F06-15-STORENO-020", "020", [{ 呼び名: "〔買取番号-F0615-020〕", 変更後: "買取成立" }], [
  "買取依頼日2026-06-09・成立日2026-06-20・査定金額合計45678円はDBで入れる定め。画面では指定できないので入れていない（申込み・ステータス変更の日時のまま。査定金額合計は査定アプリの連携で入る値で、入力欄が無い）。ケースは項目が表示されないことを確かめ、これらの値は確かめない",
]);
