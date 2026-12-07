/**
 * M04-09 在庫移動・振替登録/編集 の店舗TC東京2Fのケース（171〜177・180〜194）のシード。正本: cases/M04-09_seed_data.tsv
 * 2026-12-07 判断待ち16番の依頼者決定「3-aはおすすめ」と、その店舗の読み替えの訂正（12/07 18時 依頼者「1〜4はおすすめで進めて」で了承: TC東京2F→本店（店舗ID 1）、180〜188 の試験店舗B→試験支店1574）。
 *
 * 読み替え:
 * - 店舗TC東京2F（店舗種別は本店）→ 本店（店舗ID 1・トーナメントセンター 東京）。入荷通知メールは、アプリの作りで環境設定の本店
 *   （eccube_root_base_info_id）の EC-CUBE 在庫が 0 から 1 以上になったときだけ送られる（RestockNotificationDeterminer）。試験支店では送られない。
 *   店舗は作らない（試験店舗の使い回し・2026-11-13 依頼者決定）。
 * - 180〜188 の出庫元の試験店舗B → 試験支店（いまの M04-09 は試験店舗B を本店で読み替えるが、本店は TC東京2F に充てたので、このケースだけ入れ替える）。
 *   試験支店（試験店舗B）の入庫・在庫移動の登録は、正本は M04-09入庫担当者 だが、いまの読み替えで M04-09入庫担当者は本店の担当なので、
 *   試験支店を編集できる M04-09作業者 で行う。出庫承認・移動中にするのは正本どおり M04-09承認者。
 * - 管理者 m0409cbtcop・m0409cbtcap は、ログインID・管理者名・メールアドレスに実行の印を付けて作る（開発環境の手動テストの管理者と重ねない）。
 *   所属店舗はシード表に無いので本店にした。承認権限なしは、M04-09 の試験用の権限（承認権限だけ拒否）で作る（いまの M04-09 と同じ）。
 * - 入荷通知メールの許可（追加システム設定。全員が使う設定）: いまの値が「送信する」なら書き換えない。違えば、1本だけで流す回でだけ
 *   追加システム設定の全項目を画面で控えて「送信する」にし、ケースの終わりに画面で戻し、画面と DB の値が控えと同じことを確かめる（lib/shared_restore.ts）。
 * - 試験用メール受信環境のメールは消さない（共有の受け口）。ケースの操作の前に控えたメールの番号より後に、そのケースの宛先へ届いたものだけを数える（F03-07 と同じ）。
 * - 会員と入荷通知依頼は、シード表のとおり DB へ直接登録する（会員はフロントの会員登録で作り、仮会員は管理画面の会員登録/編集で会員種別を仮会員にする。
 *   依頼だけ DB で足す。通知済みは削除日時のある依頼）。在庫を動かす前に依頼があると入荷通知メールが出てしまうので、在庫の準備のあとに作る。
 * - 商品公開ステータスが公開の商品は、商品規格も公開にする（グッズ商品CSVで作った規格が非公開のときだけ。F03-07 と同じ補い）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import * as dbm from "../db/m04_09_move";
import { 会員の状態, 入荷通知のテンプレートの件数, 入荷通知メールの許可のDBの値, 規格の入荷通知依頼を足す, 規格の番号, 依頼が通知待ちか } from "../db/m04_09_e";
import { getSeed } from "../lib/catalog";
import { mailIds } from "../lib/mail";
import { rc, unrcText } from "../lib/run_marker";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { Account, hideDebugToolbar } from "../lib/session";
import { BASE_URL } from "../config/env";
import { customerStateByEmail } from "../pages/admin/customer";
import {
  customerIdByEmail, savePublishedClass, 追加システム設定を全部読む, 追加システム設定を控えへ戻す, 入荷通知メールの許可を読む, 入荷通知メールの許可を設定する,
} from "../pages/admin/f03_07_restock";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { countProductsByCode, ensureMemberWithDepartment, readGoodsRootCategoryId } from "../pages/admin/m04_13_setup";
import { M0409_NO_APPROVAL_AUTHORITY } from "../pages/admin/m04_09_setup";
import {
  approveStockIns, MoveTransferList, readStock, registerMove, registerStockIn, registerTransfer, requestInbound, 入庫, 在庫区分, 店, 店A, 店B, 所属A,
} from "../pages/admin/m04_09_move";
import { M08CustomerEditPage } from "../pages/admin/m08_customer_edit";
import { registerFrontMember } from "../pages/front/member_entry";
import { ensureEnv, ensureReceiver, runScenario, session } from "./m04-09";
import { 単独の回か } from "./solo_guard";

const EC: 在庫区分 = "EC-CUBE";
const SM: 在庫区分 = "スマレジ";
const 理由 = "M04-09結合テスト";

/** 店舗TC東京2F の読み替え先（本店）と、180〜188 の試験店舗B の読み替え先（試験支店） */
export const TC店 = 店B;
export const 出庫元店 = 店A;
export const 正本のTC店 = "店舗TC東京2F";

// ---------------------------------------------------------------- 管理者（S-M04-09-CBTCSTORE-170）

const 印つきのID = (id: string): string => rc(id).toLowerCase();
export const TC_OP: Account = { loginId: 印つきのID("m0409cbtcop"), password: "Passw0rd!M0409Ct" };
export const TC_AP: Account = { loginId: 印つきのID("m0409cbtcap"), password: "Passw0rd!M0409Ca" };
export const TC入庫担当者名 = rc("M04-09TC入庫担当者");
export const TC承認者名 = rc("M04-09TC承認者");
/** 登録者（m0409cbtcop）のメールアドレス（在庫振替の承認・却下のメールの宛先） */
export const TC入庫担当者のメール = `${印つきのID("cbm0409-tcop")}@example.test`;
/** 入荷通知依頼を持つ会員のメールアドレス（ケースごと） */
export const 依頼者のメール = (n: string): string => `${印つきのID(`cbm0409-${n}-a`)}@example.test`;

function 書いてある(seedId: string, 文: string[]): void {
  const s = getSeed(seedId);
  const text = s["状態・属性"] + s.投入方法;
  const 無い = 文.filter((f) => !text.includes(f));
  if (無い.length) throw new Error(`${seedId}: 作り方の値がシード表に無い: ${無い.join(" / ")}`);
}

let TC管理者済み = false;
async function TCの管理者を用意する(browser: Browser, seedId: string): Promise<void> {
  if (TC管理者済み) return;
  書いてある("S-M04-09-CBTCSTORE-170", [
    "ログインID m0409cbtcop", "パスワード Passw0rd!M0409Ct", "管理者名 M04-09TC入庫担当者", "メールアドレス cbm0409-tcop@example.test",
    "ログインID m0409cbtcap", "パスワード Passw0rd!M0409Ca", "管理者名 M04-09TC承認者", "所属は試験所属A",
  ]);
  await ensureEnv(browser, seedId);
  await session(browser, SETUP_ADMIN, async (page) => {
    await ensureMemberWithDepartment(page, {
      名前: TC入庫担当者名, 所属店舗: TC店, 所属: 所属A, ログインID: TC_OP.loginId, メールアドレス: TC入庫担当者のメール, パスワード: TC_OP.password,
      権限: M0409_NO_APPROVAL_AUTHORITY, デフォルト検索表示店舗: TC店, 編集可能店舗: [TC店, 出庫元店],
    });
    await ensureMemberWithDepartment(page, {
      名前: TC承認者名, 所属店舗: TC店, 所属: 所属A, ログインID: TC_AP.loginId, メールアドレス: `${TC_AP.loginId}@example.test`, パスワード: TC_AP.password,
      権限: "システム管理者", デフォルト検索表示店舗: TC店, 編集可能店舗: [TC店, 出庫元店],
    });
  });
  await session(browser, TC_OP, async () => undefined);
  await session(browser, TC_AP, async () => undefined);
  TC管理者済み = true;
}

defineSeed("S-M04-09-CBTCSTORE-170", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await TCの管理者を用意する(browser, seed.シードID);
  issue(`店舗「${正本のTC店}」は作らず、本店「${TC店}」（店舗ID 1。入荷通知メールを送る店舗）で読み替えた。試験店舗B は試験支店「${出庫元店}」で読み替えた（判断待ち16番・2026-12-07）`);
  issue(`管理者 m0409cbtcop・m0409cbtcap は、ログインID・管理者名・メールアドレスに実行の印を付けて作った（${TC_OP.loginId}・${TC入庫担当者名}／${TC_AP.loginId}・${TC承認者名}）。所属店舗はシード表に無いので本店。` +
    `編集可能店舗は本店（TC東京2F）と試験支店（試験店舗B）。承認権限なしは権限「${M0409_NO_APPROVAL_AUTHORITY}」、承認権限ありはシステム管理者`);
});

// ---------------------------------------------------------------- 入荷通知メールの許可と受信環境（S-M04-09-CBMAILENV-170）

async function 入荷通知メールを送る設定にする(browser: Browser): Promise<string> {
  const db前 = 入荷通知メールの許可のDBの値();
  return session(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const now = await 入荷通知メールの許可を読む(page);
    if (now === "送信する") return `追加システム設定の入荷通知メールの許可は、すでに「送信する」（DB の値 ${db前}）だったので書き換えなかった`;
    単独の回か("S-M04-09-CBMAILENV-170（追加システム設定の入荷通知メールの許可の書き換え）");
    const 控え = await 追加システム設定を全部読む(page);
    registerRestore("追加システム設定（全項目。M04-09 の入荷通知メールの許可を書き換える前）", { 画面: 控え, DB: db前 },
      async () => { await session(browser, SETUP_ADMIN, async (p) => { p.setDefaultTimeout(60_000); await 追加システム設定を控えへ戻す(p, 控え, "追加システム設定を元の値へ戻す"); }); },
      async () => session(browser, SETUP_ADMIN, async (p) => {
        p.setDefaultTimeout(60_000);
        const 今 = await 追加システム設定を全部読む(p);
        const 画面が同じ = Object.keys(控え).every((k) => 今[k] === 控え[k]) && Object.keys(今).every((k) => k in 控え);
        return 画面が同じ && 入荷通知メールの許可のDBの値() === db前;
      }));
    await 入荷通知メールの許可を設定する(page, "送信する");
    const db後 = 入荷通知メールの許可のDBの値();
    if (db後 !== "1") throw new Error(`入荷通知メールの許可を「送信する」にしたが、DB の値が ${db後}`);
    return `入荷通知メールの許可を「${now}」（DB ${db前}）から「送信する」（DB ${db後}）にした（共有の設定。1本だけで流す回。全項目を控え、ケースの終わりに画面で戻して画面と DB を確かめる）`;
  });
}

defineSeed("S-M04-09-CBMAILENV-170", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await mailIds(); // 受信環境が読めること
  issue(await 入荷通知メールを送る設定にする(browser));
  const n = 入荷通知のテンプレートの件数();
  if (n < 1) throw new Error(`${seed.シードID}: 【販売】在庫入荷通知のメールテンプレートが無い`);
  issue(`【販売】在庫入荷通知のメールテンプレートは登録済み（${n} 件）。試験環境のメール送信先は環境に設定済みの値（開発環境の mailcatcher）を使った`);
  issue("試験用メール受信環境（開発環境の mailcatcher）は全員が使う受け口なので、受信メールを消さず、ケースの操作の前に控えたメールの番号より後に、そのケースの宛先へ届いたメールだけを数えて「受信メールを0件にする」に代えた");
});

// ---------------------------------------------------------------- 部品

type 商品 = { code: string; 公開: boolean };

/** グッズ商品CSVで商品を登録し（公開・非公開はシード表のとおり）、公開の商品は商品規格も公開にする */
async function 商品を作る(browser: Browser, seedId: string, items: 商品[], issue: (m: string) => void): Promise<void> {
  for (const g of items) {
    const 正本のコード = unrcText(g.code);
    書いてある(seedId, [`商品コードは「${正本のコード}」`, `商品公開ステータスは${g.公開 ? "2（公開）・支店の商品公開ステータスは1（公開）" : "0（非公開）・支店の商品公開ステータスは0（非公開）"}`]);
  }
  await session(browser, TC_OP, async (page) => {
    for (const g of items) {
      const n = await countProductsByCode(page, g.code);
      if (n > 0) throw new Error(`${seedId}: 商品コード ${g.code} の商品が既に${n}件ある（前の実行の残り。作らずに止めた）`);
    }
    const categoryId = await readGoodsRootCategoryId(page);
    const reg = await registerGoodsCsv(page, {
      what: `${seedId}: グッズ商品CSV登録（${items.map((g) => g.code).join("・")}）`, fileName: "m04-09-tc-goods.csv", categoryId, onWarning: issue,
      common: { "基準価格": "1000", "販売価格": "1000", "買取価格": "1000", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0" },
      lines: items.map((g) => ({ code: g.code, nameJp: g.code, nameEn: g.code, productStatus: g.公開 ? "公開" : "非公開", branchStatus: g.公開 ? "公開" : "非公開" })),
    });
    if (!reg.confirmModal) issue("グッズ商品CSVのアップロードのあと、確認モーダルは出ず、そのまま取り込まれた");
  });
  for (const g of items) {
    const k = 規格の番号(g.code);
    const 求める商品の公開 = g.公開 ? "公開" : "非公開";
    if (k.商品の公開 !== 求める商品の公開) throw new Error(`${seedId}: ${g.code} の商品公開ステータスが「${k.商品の公開}」（「${求める商品の公開}」のはず）`);
    if (g.公開 && k.規格の公開 !== "公開") {
      await session(browser, SETUP_ADMIN, (page) => savePublishedClass(page, { productId: k.商品ID, classId: k.商品規格ID }, `${seedId}: ${g.code}`, issue));
      issue(`${g.code} は商品公開ステータスが公開なので、グッズ商品CSVで「${k.規格の公開}」で作られた商品規格を、商品規格登録編集画面で公開にした（入荷通知は商品と商品規格の両方が公開の依頼だけに送られる。F03-07 と同じ補い）`);
    } else {
      issue(`${g.code}: 商品公開ステータス「${k.商品の公開}」・商品規格「${k.規格の公開}」（商品ID ${k.商品ID}・商品規格ID ${k.商品規格ID}）`);
    }
  }
}

/** 入庫（在庫編集）→ 承認（在庫編集承認一覧）→ 在庫検索一覧で在庫・総原価を確かめる */
async function 入庫する(browser: Browser, seedId: string, a: { by: Account; byName: string; approver: Account; approverName: string }, store: 店, ins: 入庫[], 後: { code: string; zone: 在庫区分; stock: number; total: number }[], issue: (m: string) => void): Promise<void> {
  書いてある(seedId, ins.map((s) => `在庫増減数=${s.qty}`).concat(ins.map((s) => `仕入単価=${s.unit}`)));
  await session(browser, a.by, async (page) => { for (const s of ins) await registerStockIn(page, s, 理由, a.approverName, issue); });
  await session(browser, a.approver, (page) => approveStockIns(page, store, ins, a.byName, issue));
  await session(browser, a.approver, async (page) => {
    for (const c of 後) {
      const v = await readStock(page, c.code, store, c.zone);
      if (v.在庫 !== c.stock || v.総原価 !== c.total) throw new Error(`${seedId}: ${c.code}（${store}・${c.zone}）の在庫・総原価が ${v.在庫}・${v.総原価}（シード表は ${c.stock}・${c.total}）`);
    }
  });
}

/** 在庫を DB で確かめる（シード表の「登録後に在庫検索一覧画面で…であることを確かめる」） */
function 在庫を確かめる(seedId: string, items: { code: string; store: 店; zone: 在庫区分; stock: number; total: number }[]): void {
  for (const c of items) {
    const v = dbm.在庫(c.code, c.store, c.zone);
    if (!v || v.在庫 !== c.stock || v.総原価 !== c.total) throw new Error(`${seedId}: ${c.code}（${c.store}・${c.zone}）の在庫・総原価が ${JSON.stringify(v)}（シード表は ${c.stock}・${c.total}）`);
  }
}

/** フロントの会員登録で会員を作り（本会員）、仮会員なら管理画面で会員種別を仮会員にし、商品規格への入荷通知依頼を DB で足す */
async function 会員と依頼を作る(browser: Browser, seedId: string, n: string, code: string, 本会員: boolean, 通知待ち: boolean, issue: (m: string) => void): Promise<void> {
  書いてある(seedId, [
    `${本会員 ? "本会員（利用可能）" : "仮会員（本会員でない）"}のメールアドレスcbm0409-${n}-a@example.test`,
    `入荷通知依頼（${通知待ち ? "通知待ち" : "通知済み（通知待ちではない）"}）1件`,
  ]);
  const mail = 依頼者のメール(n);
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    await registerFrontMember(await ctx.newPage(), { 姓: "試験会員", 名: "入荷通知", セイ: "シケンカイイン", メイ: "ニュウカツウチ", メール: mail, パスワード: `Passw0rd!cbm0409${n}` });
  } finally { await ctx.close(); }
  const 会員ID = await session(browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`${seedId}: 会員 ${mail} を登録したが、会員一覧で ${st ?? "見つからない"}（本会員のはず）`);
    return customerIdByEmail(page, mail);
  });
  if (!本会員) {
    await session(browser, SETUP_ADMIN, async (page) => {
      const ed = new M08CustomerEditPage(page);
      const s = await ed.open(会員ID);
      if (s !== 200) throw new Error(`${seedId}: 会員ID ${会員ID} の会員登録/編集画面を開けない（応答 ${s}）`);
      await ed.選ぶ("status", "仮会員");
      await ed.登録する("続行");
      const ok = await ed.成功メッセージ();
      if (!ok) throw new Error(`${seedId}: 会員ID ${会員ID} の会員種別を仮会員にして登録したが、保存の表示が出ない（${(await ed.エラー文()).join(" / ") || "表示なし"}）`);
    });
  }
  const 状態 = 会員の状態(会員ID);
  if (状態 !== (本会員 ? "本会員" : "仮会員")) throw new Error(`${seedId}: 会員ID ${会員ID} の会員種別が「${状態}」`);
  const k = 規格の番号(code);
  const r = 規格の入荷通知依頼を足す(会員ID, k.商品規格ID, !通知待ち);
  if (依頼が通知待ちか(r.依頼ID) !== 通知待ち) throw new Error(`${seedId}: 足した入荷通知依頼 ${r.依頼ID} の通知待ちの状態が違う`);
  issue(`会員 ${mail}（会員ID ${会員ID}）をフロントの会員登録で作り${本会員 ? "（本会員）" : "、管理画面の会員登録/編集で会員種別を仮会員にし"}、商品規格 ${k.商品規格ID}（${code}）への入荷通知依頼（依頼ID ${r.依頼ID}・${通知待ち ? "通知待ち" : "通知済み＝削除日時あり"}）を DB で足した（シード表のとおり DB へ直接登録。在庫の準備のあとに作った）`);
}

async function 状態を確かめる(browser: Browser, seedId: string, id: string, want: string): Promise<void> {
  await session(browser, TC_AP, async (page) => {
    const list = new MoveTransferList(page);
    await list.searchById(id);
    const s = await list.rowState(id);
    if (s.ステータス !== want) throw new Error(`${seedId}: 在庫移動・振替 ${id} のステータスが「${s.ステータス}」（「${want}」のはず）`);
  });
}

// ---------------------------------------------------------------- 171〜177: 店舗TC東京2F のスマレジ → 同じ店舗の EC-CUBE（新規登録）

type 店舗内 = { n: string; 公開: boolean; 本会員: boolean; 通知待ち: boolean; 入庫先: [number, number] };
const 店舗内の定め: 店舗内[] = [
  { n: "171", 公開: true, 本会員: true, 通知待ち: true, 入庫先: [0, 0] },
  { n: "172", 公開: false, 本会員: false, 通知待ち: false, 入庫先: [0, 0] },
  { n: "173", 公開: false, 本会員: true, 通知待ち: true, 入庫先: [0, 0] },
  { n: "174", 公開: true, 本会員: false, 通知待ち: false, 入庫先: [2, 200] },
  { n: "175", 公開: false, 本会員: true, 通知待ち: true, 入庫先: [2, 200] },
  { n: "176", 公開: true, 本会員: false, 通知待ち: true, 入庫先: [0, 0] },
  { n: "177", 公開: true, 本会員: true, 通知待ち: false, 入庫先: [0, 0] },
];
for (const d of 店舗内の定め) {
  defineSeed(`S-M04-09-CBINSTORE-${d.n}`, { needs: ["S-M04-09-CBTCSTORE-170", "S-M04-09-CBMAILENV-170"] }, async (ctx: SeedCtx) => {
    const { browser, notes } = ctx;
    const seedId = ctx.seed.シードID;
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const code = rc(`M0409-CB${d.n}-A`);
    const label = `〔在庫移動ID-M0409-${d.n}〕`;
    書いてある(seedId, [label, `入庫先店舗=${正本のTC店}`, "入庫先在庫区分=EC-CUBE", "移動点数=3", "入庫確定・欠品登録はしない"]);
    await TCの管理者を用意する(browser, seedId);
    await 商品を作る(browser, seedId, [{ code, 公開: d.公開 }], issue);
    const ins: 入庫[] = [{ code, store: TC店, zone: SM, qty: 5, unit: 100 }];
    const 後: { code: string; zone: typeof SM | typeof EC; stock: number; total: number }[] = [{ code, zone: SM, stock: 5, total: 500 }];
    if (d.入庫先[0] > 0) { ins.push({ code, store: TC店, zone: EC, qty: 2, unit: 100 }); 後.push({ code, zone: EC, stock: 2, total: 200 }); }
    await 入庫する(browser, seedId, { by: TC_OP, byName: TC入庫担当者名, approver: TC_AP, approverName: TC承認者名 }, TC店, ins, 後, issue);
    const id = await session(browser, TC_OP, (page) => registerMove(page, { from: { store: TC店, zone: SM }, to: { store: TC店, zone: EC }, lines: [{ code, qty: 3 }] }, `${seedId}: 在庫移動の登録`, issue));
    notes.set(label, id);
    在庫を確かめる(seedId, [{ code, store: TC店, zone: SM, stock: 2, total: 200 }, { code, store: TC店, zone: EC, stock: d.入庫先[0], total: d.入庫先[1] }]);
    await 状態を確かめる(browser, seedId, id, "新規登録");
    await 会員と依頼を作る(browser, seedId, d.n, code, d.本会員, d.通知待ち, issue);
  });
}

// ---------------------------------------------------------------- 180〜188: 試験店舗B → 店舗TC東京2F（入庫承認待ち）

type 入庫待ち = { n: string; 公開: boolean; 本会員: boolean; 通知待ち: boolean; 入庫数: number; 足す?: boolean; 入庫先: [number, number]; 差分?: number };
const 入庫待ちの定め: 入庫待ち[] = [
  { n: "180", 公開: true, 本会員: true, 通知待ち: true, 入庫数: 10, 入庫先: [0, 0] },
  { n: "181", 公開: false, 本会員: false, 通知待ち: false, 入庫数: 10, 入庫先: [0, 0] },
  { n: "182", 公開: false, 本会員: true, 通知待ち: true, 入庫数: 10, 入庫先: [0, 0], 差分: 1 },
  { n: "183", 公開: true, 本会員: false, 通知待ち: false, 入庫数: 10, 入庫先: [2, 200], 差分: 1 },
  { n: "184", 公開: true, 本会員: false, 通知待ち: true, 入庫数: 10, 足す: true, 入庫先: [0, 0], 差分: -1 },
  { n: "185", 公開: false, 本会員: true, 通知待ち: true, 入庫数: 10, 足す: true, 入庫先: [2, 200], 差分: -1 },
  { n: "186", 公開: true, 本会員: true, 通知待ち: false, 入庫数: 10, 足す: true, 入庫先: [0, 0], 差分: -1 },
  { n: "187", 公開: true, 本会員: true, 通知待ち: true, 入庫数: 3, 入庫先: [0, 0], 差分: -1 },
  { n: "188", 公開: false, 本会員: false, 通知待ち: false, 入庫数: 3, 入庫先: [2, 200], 差分: -1 },
];
for (const d of 入庫待ちの定め) {
  defineSeed(`S-M04-09-CBINWAIT-${d.n}`, { needs: ["S-M04-09-CBTCSTORE-170", "S-M04-09-CBMAILENV-170"] }, async (ctx: SeedCtx) => {
    const { browser, notes } = ctx;
    const seedId = ctx.seed.シードID;
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const code = rc(`M0409-CB${d.n}-A`);
    const label = `〔在庫移動ID-M0409-${d.n}〕`;
    await TCの管理者を用意する(browser, seedId);
    await ensureReceiver(browser, "S-M04-09-APP-B");
    await 商品を作る(browser, seedId, [{ code, 公開: d.公開 }], issue);
    // 出庫元（試験店舗B → 試験支店）の入庫。正本は M04-09入庫担当者 が登録するが、M04-09入庫担当者は本店の担当なので、試験支店を編集できる M04-09作業者 で登録する
    // （runScenario の入庫: 試験支店は M04-09作業者 が登録し M04-09承認者 が承認、本店は M04-09入庫担当者 が登録し M04-09承認者 が承認する）
    await runScenario(ctx, [{ op: "in", items: [{ code, store: 出庫元店, zone: EC, qty: d.入庫数, unit: 100 }] }]);
    issue(`出庫元の試験店舗B は試験支店「${出庫元店}」で読み替えた。入庫と在庫移動の登録は、正本の M04-09入庫担当者（いまの読み替えで本店の担当）でなく、試験支店を編集できる M04-09作業者 で行った。承認者は正本どおり M04-09承認者`);
    // 入庫先（TC東京2F → 本店）の在庫2・総原価200: 正本どおり M04-09入庫担当者（本店の担当）が登録し、M04-09承認者が承認する
    if (d.入庫先[0] > 0) await runScenario(ctx, [{ op: "in", items: [{ code, store: TC店, zone: EC, qty: 2, unit: 100 }] }]);
    // 在庫移動の登録 → 出庫承認申請（試験所属A・M04-09承認者）→ 出庫承認 → 在庫移動指示作成・送り状No.の登録（移動中）
    await runScenario(ctx, [{
      op: "move", label, from: { store: 出庫元店, zone: EC }, to: { store: TC店, zone: EC }, lines: [{ code, qty: 3 }], until: "transit",
      mention: [label, `入庫先店舗=${正本のTC店}`, "入庫先在庫区分=EC-CUBE", "移動点数=3", "所属=試験所属A、メンバー=M04-09承認者"],
    }]);
    const id = notes.get(label);
    if (d.足す) {
      書いてある(seedId, ["在庫増減数=2、仕入単価=550", "出庫元が在庫9・総原価1800"]);
      await runScenario(ctx, [{ op: "in", items: [{ code, store: 出庫元店, zone: EC, qty: 2, unit: 550 }], check: [{ code, store: 出庫元店, zone: EC, stock: 9, total: 1800 }] }]);
    }
    // 入庫承認申請（m0409cbtcop。差分の仮登録・承認通知先 試験所属A・M04-09TC承認者）
    書いてある(seedId, ["承認通知先の所属=試験所属A、メンバー=M04-09TC承認者", "入庫承認・入庫再確認はしない"]);
    if (d.差分 !== undefined) 書いてある(seedId, [`差分点数に${d.差分}を入れて「差分登録」`]);
    await session(browser, TC_OP, async (page) => {
      const list = new MoveTransferList(page);
      await list.searchById(id);
      await list.openFromRow(id);
      await requestInbound(page, id, { 所属: 所属A, メンバー: TC承認者名, diffs: d.差分 !== undefined ? [{ code, qty: d.差分 }] : [] }, `${seedId}: 在庫移動 ${id} の入庫承認申請`, issue);
    });
    await 状態を確かめる(browser, seedId, id, "入庫承認待ち");
    const 出庫元 = d.足す ? [9, 1800] : [d.入庫数 - 3, (d.入庫数 - 3) * 100];
    在庫を確かめる(seedId, [{ code, store: 出庫元店, zone: EC, stock: 出庫元[0], total: 出庫元[1] }, { code, store: TC店, zone: EC, stock: d.入庫先[0], total: d.入庫先[1] }]);
    await 会員と依頼を作る(browser, seedId, d.n, code, d.本会員, d.通知待ち, issue);
  });
}

// ---------------------------------------------------------------- 189〜194: 店舗TC東京2F・EC-CUBE の在庫振替（振替承認待ち）

type 振替 = { n: string; 公開: boolean; 本会員: boolean; 通知待ち: boolean; 振替先: [number, number] };
const 振替の定め: 振替[] = [
  { n: "189", 公開: true, 本会員: true, 通知待ち: true, 振替先: [0, 0] },
  { n: "190", 公開: false, 本会員: false, 通知待ち: false, 振替先: [0, 0] },
  { n: "191", 公開: false, 本会員: true, 通知待ち: true, 振替先: [2, 200] },
  { n: "192", 公開: true, 本会員: false, 通知待ち: false, 振替先: [2, 200] },
  { n: "193", 公開: true, 本会員: false, 通知待ち: true, 振替先: [0, 0] },
  { n: "194", 公開: true, 本会員: true, 通知待ち: false, 振替先: [0, 0] },
];
for (const d of 振替の定め) {
  defineSeed(`S-M04-09-CBTRWAIT-${d.n}`, { needs: ["S-M04-09-CBTCSTORE-170", "S-M04-09-CBMAILENV-170"] }, async (ctx: SeedCtx) => {
    const { browser, notes } = ctx;
    const seedId = ctx.seed.シードID;
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const src = rc(`M0409-CB${d.n}-B`), dest = rc(`M0409-CB${d.n}-A`);
    const label = `〔在庫振替ID-M0409-${d.n}〕`;
    書いてある(seedId, [label, `振替先の商品コード=M0409-CB${d.n}-A・振替点数=3`, "承認通知先の所属=試験所属A、メンバー=M04-09TC承認者", "承認・却下はしない"]);
    await TCの管理者を用意する(browser, seedId);
    await 商品を作る(browser, seedId, [{ code: src, 公開: true }, { code: dest, 公開: d.公開 }], issue);
    const ins: 入庫[] = [{ code: src, store: TC店, zone: EC, qty: 10, unit: 100 }];
    const 後 = [{ code: src, zone: EC, stock: 10, total: 1000 }];
    if (d.振替先[0] > 0) { ins.push({ code: dest, store: TC店, zone: EC, qty: 2, unit: 100 }); 後.push({ code: dest, zone: EC, stock: 2, total: 200 }); }
    await 入庫する(browser, seedId, { by: TC_OP, byName: TC入庫担当者名, approver: TC_AP, approverName: TC承認者名 }, TC店, ins, 後, issue);
    const id = await session(browser, TC_OP, (page) => registerTransfer(page, { store: TC店, zone: EC, lines: [{ code: src, dest, qty: 3 }], 所属: 所属A, メンバー: TC承認者名 }, `${seedId}: 在庫振替の登録`, issue));
    notes.set(label, id);
    await 状態を確かめる(browser, seedId, id, "振替承認待ち");
    在庫を確かめる(seedId, [{ code: src, store: TC店, zone: EC, stock: 7, total: 700 }, { code: dest, store: TC店, zone: EC, stock: d.振替先[0], total: d.振替先[1] }]);
    await 会員と依頼を作る(browser, seedId, d.n, dest, d.本会員, d.通知待ち, issue);
  });
}

