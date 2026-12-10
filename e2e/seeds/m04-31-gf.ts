/**
 * M04-31 棚卸計画の在庫反映で入荷通知メールを送るケース（135）のシード。正本: cases/M04-31_seed_data.tsv
 * 2026-12-08 判断待ち（依頼者「おすすめで」）: 店舗TC東京2F は本店（店舗ID 1）に読み替える（12/07 に M04-09 で決めた読み替え（seeds/m04-09-e.ts）と同じ）。
 *
 * 読み替え:
 * - 店舗TC東京2F（店舗種別は本店）→ 本店（店舗ID 1・トーナメントセンター 東京。M04-31 の店舗B と同じ店舗）。入荷通知メールは、アプリの作りで環境設定の本店
 *   （eccube_root_base_info_id）の EC-CUBE 在庫が 0 から 1 以上になったときだけ送られる（RestockNotificationDeterminer）。試験支店では送られない。
 *   店舗は作らず、消さない（試験店舗の使い回し・2026-11-13 依頼者決定）。
 * - 管理者 m0431-gf-tc（在庫管理を操作できる・編集可能店舗=TC東京2Fのみ・デフォルト検索表示店舗=TC東京2F）→ 試験管理者B（本店）（m0431_noedit_t。S-M04-31-ADM-NOEDIT。
 *   システム管理者・所属店舗とデフォルト検索表示店舗と編集可能店舗が本店だけ）。同じ条件の管理者が M04-31 に既にあるので作らない。
 * - 入荷通知メールの許可（追加システム設定。全員が使う設定）: いまの値が「送信する」なら書き換えない。違えば、1本だけで流す回でだけ
 *   追加システム設定の全項目を画面で控えて「送信する」にし、ケースの終わりに画面で戻し、画面と DB の値が控えと同じことを確かめる（lib/shared_restore.ts）。
 * - 試験用メール受信環境のメールは消さない（共有の受け口）。ケースの操作の前に控えたメールの番号より後に、そのケースの宛先へ届いたものだけを数える（M04-09・F03-07 と同じ）。
 * - 商品は、グッズ商品CSV登録で作る（標準の商品CSV登録は開発環境で新しい商品の行を HTTP 500 で断る。seeds/m04-31-r.ts と同じ）。商品コード・商品名・棚卸名・会員のメールアドレスには実行の印。
 *   グッズ商品CSV登録は全店舗・両在庫区分に在庫0の行を作るので、本店・EC-CUBE の在庫は 0 のまま（入庫しない）。商品規格が公開で作られなかったときは、商品規格登録編集画面で公開にする。
 * - 棚卸計画は試験管理者B（本店）が棚卸計画新規作成で登録し、棚卸詳細は棚卸商品CSV登録、棚卸数量は棚卸商品数量CSV登録、差異確認済みは棚卸在庫確認の差異確認のボタンで作る。
 *   作成日（2026/10/10）は書き換えず、実行日のまま（seeds/m04-31-r.ts と同じ）。
 * - 会員と入荷通知依頼は、シード表のとおり DB へ直接登録する（会員はフロントの会員登録で作り、仮会員は管理画面の会員登録/編集で会員種別を仮会員にする。
 *   依頼だけ DB で足す。seeds/m04-09-e.ts と同じ）。在庫を動かす前に依頼があってもこのケースでは在庫が動かないので、計画のあとに作る。
 * - やり直しのときに前の棚卸計画を DB で消す手順は行わない（棚卸名に実行の印を付けるので前の実行の計画に当たらない）。
 */
import { Browser, expect } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { 会員の状態, 入荷通知のテンプレートの件数, 入荷通知メールの許可のDBの値, 規格の入荷通知依頼を足す, 規格の番号, 依頼が通知待ちか } from "../db/m04_09_e";
import { planCountByName } from "../db/m04_31_inventory_plan";
import { getSeed } from "../lib/catalog";
import { mailIds } from "../lib/mail";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { customerStateByEmail } from "../pages/admin/customer";
import {
  customerIdByEmail, savePublishedClass, 追加システム設定を全部読む, 追加システム設定を控えへ戻す, 入荷通知メールの許可を読む, 入荷通知メールの許可を設定する,
} from "../pages/admin/f03_07_restock";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { readGoodsRootCategoryId } from "../pages/admin/m04_13_setup";
import { InventoryPlanEditPage, InventoryPlanListPage, InventoryPlanNewPage, pressDiffConfirm, topMessages } from "../pages/admin/m04_31_inventory_plan";
import { M08CustomerEditPage } from "../pages/admin/m08_customer_edit";
import { registerFrontMember } from "../pages/front/member_entry";
import { M0431_NOEDIT, NOEDIT_NAME, 棚卸名, 表示名 } from "./m04-31";
import { 単独の回か } from "./solo_guard";

/** 店舗TC東京2F の読み替え先（M04-31 の店舗B＝本店） */
export const TC店 = "店舗B" as const;
export const 正本のTC店 = "店舗TC東京2F";
/** 管理者 m0431-gf-tc の読み替え先 */
export const TC管理者 = M0431_NOEDIT;

/** 商品コード・商品名（M0431135P1 などに実行の印） */
export const GFコード = (番号: string, p: string): string => rc(`M0431${番号}${p}`);
export const GF商品名 = (番号: string, p: string): string => rc(`商品M0431${番号}${p}`);
/** 入荷通知依頼を持つ会員のメールアドレス（m0431-135-a@example.test などに実行の印） */
export const GF依頼者のメール = (番号: string, 枝: string): string => `${rc(`m0431-${番号}-${枝}`).toLowerCase()}@example.test`;

/** 登録した棚卸計画のID（番号で引く。同じ実行の中だけ） */
const GF計画IDs = new Map<string, string>();
export const GF計画ID = (番号: string): string => {
  const id = GF計画IDs.get(番号);
  if (!id) throw new Error(`棚卸計画 ${番号} のIDが未確定（シードを先に作る）`);
  return id;
};

function 書いてある(seedId: string, 文: string[]): void {
  const s = getSeed(seedId);
  const text = s["状態・属性"] + s.投入方法;
  const 無い = 文.filter((f) => !text.includes(f));
  if (無い.length) throw new Error(`${seedId}: 作り方の値がシード表に無い: ${無い.join(" / ")}`);
}

// ---------------------------------------------------------------- 管理者・店舗

defineSeed("S-M04-31-GF-ADMTC", { needs: ["S-M04-31-BASES", "S-M04-31-ADM-NOEDIT"] }, async ({ seed }) => {
  書いてある(seed.シードID, ["ログインID=m0431-gf-tc", "編集可能店舗=TC東京2Fのみ", "デフォルト検索表示店舗=TC東京2F"]);
  reportSeedIssue(seed.シードID, `管理者 m0431-gf-tc（試験管理者TC）は作らず、同じ条件（システム管理者・編集可能店舗とデフォルト検索表示店舗が本店だけ）の ${NOEDIT_NAME}（${M0431_NOEDIT.loginId}。S-M04-31-ADM-NOEDIT）で読み替えた。`
    + `店舗TC東京2F は本店（${表示名(TC店)}）で読み替えた（2026-12-08 依頼者「おすすめで」・12/07 の M04-09 と同じ読み替え）`);
});

defineSeed("S-M04-31-GF-STORETC", { needs: ["S-M04-31-BASES"] }, async ({ seed }) => {
  reportSeedIssue(seed.シードID, `店舗「${正本のTC店}」は作らず、本店「${表示名(TC店)}」（店舗ID 1。在庫区分 EC-CUBE あり。入荷通知メールを送る店舗）で読み替えた。`
    + "店舗を作らないので、実行後に消して営業中の店舗を2件へ戻す手順も無い（試験店舗の使い回し・2026-11-13 依頼者決定。2026-12-08 依頼者「おすすめで」）");
});

// ---------------------------------------------------------------- 入荷通知メールの許可と受信環境

/** 追加システム設定の入荷通知メールの許可を「送信する」にする（すでにそうなら書き換えない）。誰の = 控えと単独の回の確かめに出す名前（M04-21 も使う） */
export async function 入荷通知メールを送る設定にする(browser: Browser, 誰の = "S-M04-31-GF-MAIL"): Promise<string> {
  const db前 = 入荷通知メールの許可のDBの値();
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const now = await 入荷通知メールの許可を読む(page);
    if (now === "送信する") return `追加システム設定の入荷通知メールの許可は、すでに「送信する」（DB の値 ${db前}）だったので書き換えなかった`;
    単独の回か(`${誰の}（追加システム設定の入荷通知メールの許可の書き換え）`);
    const 控え = await 追加システム設定を全部読む(page);
    registerRestore(`追加システム設定（全項目。${誰の} が入荷通知メールの許可を書き換える前）`, { 画面: 控え, DB: db前 },
      async () => { await withAdminSession(browser, SETUP_ADMIN, async (p) => { p.setDefaultTimeout(60_000); await 追加システム設定を控えへ戻す(p, 控え, "追加システム設定を元の値へ戻す"); }); },
      async () => withAdminSession(browser, SETUP_ADMIN, async (p) => {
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

defineSeed("S-M04-31-GF-MAIL", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await mailIds(); // 受信環境が読めること
  issue(await 入荷通知メールを送る設定にする(browser));
  const n = 入荷通知のテンプレートの件数();
  if (n < 1) throw new Error(`${seed.シードID}: 【販売】在庫入荷通知のメールテンプレートが無い`);
  issue(`【販売】在庫入荷通知のメールテンプレートは登録済み（${n} 件）。試験環境のメール送信先は環境に設定済みの値（開発環境の mailcatcher）を使った`);
  issue("試験用メール受信環境（開発環境の mailcatcher）は全員が使う受け口なので、受信メールを消さず、ケースの操作の前に控えたメールの番号より後に、そのケースの宛先へ届いたメールだけを数えて「受信メールを0件にする」に代えた");
});

// ---------------------------------------------------------------- 部品

/** グッズ商品CSVで公開の商品を登録し、商品規格が公開でなければ公開にする（本店・EC-CUBE の在庫は 0 のまま） */
async function 公開の商品を作る(browser: Browser, seedId: string, 番号: string, ps: string[], issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await registerGoodsCsv(page, {
      what: `${seedId}: グッズ商品CSV登録（${ps.length}行）`, fileName: `${seedId.toLowerCase()}-goods-${Date.now()}.csv`,
      categoryId: await readGoodsRootCategoryId(page), onWarning: issue,
      common: { 基準価格: "100", 販売価格: "100", 買取価格: "1", 原価単価: "1", 地域別販売制限: "0", スマレジ連携フラグ: "0" },
      lines: ps.map((p) => ({ code: GFコード(番号, p), nameJp: GF商品名(番号, p), nameEn: GF商品名(番号, p), productStatus: "公開", branchStatus: "公開" })),
    });
  });
  for (const p of ps) {
    const code = GFコード(番号, p);
    const k = 規格の番号(code);
    if (k.商品の公開 !== "公開") throw new Error(`${seedId}: ${code} の商品公開ステータスが「${k.商品の公開}」（公開のはず）`);
    if (k.規格の公開 !== "公開") {
      await withAdminSession(browser, SETUP_ADMIN, (page) => savePublishedClass(page, { productId: k.商品ID, classId: k.商品規格ID }, `${seedId}: ${code}`, issue));
      const k2 = 規格の番号(code);
      if (k2.規格の公開 !== "公開") throw new Error(`${seedId}: ${code} の商品規格を公開にして保存したが「${k2.規格の公開}」`);
      issue(`${code}: グッズ商品CSVで「${k.規格の公開}」で作られた商品規格を、商品規格登録編集画面で公開にした（入荷通知は商品と商品規格の両方が公開の依頼だけに送られる。F03-07・M04-09 と同じ補い）`);
    }
    issue(`${code}（${GF商品名(番号, p)}・商品ID ${k.商品ID}・商品規格ID ${k.商品規格ID}）: 商品・商品規格とも公開。本店・EC-CUBE の在庫は グッズ商品CSV登録で作られた 0 のまま`);
  }
}

/** フロントの会員登録で会員を作り（本会員）、仮会員なら管理画面で会員種別を仮会員にし、商品規格への入荷通知依頼（通知待ち）を DB で足す */
async function 会員と依頼を作る(browser: Browser, seedId: string, 番号: string, 枝: string, code: string, 本会員: boolean, issue: (m: string) => void): Promise<void> {
  書いてある(seedId, [`${本会員 ? "本会員（利用可能）" : "仮会員（本会員でない）"}のメールアドレスm0431-${番号}-${枝}@example.test`, "入荷通知依頼を1件ずつ通知待ちで持つ"]);
  const mail = GF依頼者のメール(番号, 枝);
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    await registerFrontMember(await ctx.newPage(), { 姓: "試験会員", 名: "入荷通知", セイ: "シケンカイイン", メイ: "ニュウカツウチ", メール: mail, パスワード: `Passw0rd!m0431${番号}${枝}` });
  } finally { await ctx.close(); }
  const 会員ID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const st = await customerStateByEmail(page, mail);
    if (st !== "本会員") throw new Error(`${seedId}: 会員 ${mail} を登録したが、会員一覧で ${st ?? "見つからない"}（本会員のはず）`);
    return customerIdByEmail(page, mail);
  });
  if (!本会員) {
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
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
  const r = 規格の入荷通知依頼を足す(会員ID, k.商品規格ID, false);
  if (!依頼が通知待ちか(r.依頼ID)) throw new Error(`${seedId}: 足した入荷通知依頼 ${r.依頼ID} が通知待ちでない`);
  issue(`会員 ${mail}（会員ID ${会員ID}）をフロントの会員登録で作り${本会員 ? "（本会員）" : "、管理画面の会員登録/編集で会員種別を仮会員にし"}、`
    + `商品規格 ${k.商品規格ID}（${code}）への入荷通知依頼（依頼ID ${r.依頼ID}・通知待ち）を DB で足した（シード表のとおり DB へ直接登録。E2E の会員の行だけ）`);
}

// ---------------------------------------------------------------- 135: 本会員でない会員への入荷通知

defineSeed("S-M04-31-NOTIFYTMP-135", { needs: ["S-M04-31-BASES", "S-M04-31-ADM-NOEDIT"] }, async ({ browser, seed }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const 番号 = "135";
  書いてある(seedId, ["棚卸計画「M0431-135-A」", "商品コードM0431135P1", "商品コードM0431135P2", "TC東京2FのEC-CUBE在庫数量0・棚卸数量1・差異確認済み", "M0431135P1,1・M0431135P2,1"]);
  const name = 棚卸名(番号, "A");
  if (planCountByName(name) > 0) throw new Error(`${seedId}: 棚卸名 ${name} の棚卸計画がすでにある（実行の印つきの名前のはず）`);
  const ps = ["P1", "P2"];
  await 公開の商品を作る(browser, seedId, 番号, ps, issue);
  let id = "";
  await withAdminSession(browser, TC管理者, async (page) => {
    page.setDefaultTimeout(120_000);
    const list = new InventoryPlanListPage(page);
    await list.open();
    await list.pressNew();
    const form = new InventoryPlanNewPage(page);
    await form.fill({ 棚卸名: name, 店舗: TC店, 在庫区分: "EC-CUBE" });
    if ((await form.submit()) !== "送信") throw new Error(`${seedId}: 棚卸計画の登録がブラウザの入力チェックで止まった: ${(await form.invalidFields()).join(" / ")}`);
    const edit = new InventoryPlanEditPage(page);
    id = edit.planIdInUrl() ?? "";
    const m = await topMessages(page);
    if (!id || m.エラー.length) throw new Error(`${seedId}: 棚卸計画を登録できない（${page.url()}・${m.エラー.join(" / ")}）`);
    await edit.uploadCsv("商品登録", { name: `${seedId.toLowerCase()}-items.csv`, body: ["商品コード", ...ps.map((p) => GFコード(番号, p))].join("\n") + "\n" }, `${seedId} の棚卸商品CSV登録`, issue);
    await edit.uploadCsv("数量登録", { name: `${seedId.toLowerCase()}-qty.csv`, body: ["商品コード,棚卸数量", ...ps.map((p) => `${GFコード(番号, p)},1`)].join("\n") + "\n" }, `${seedId} の棚卸商品数量CSV登録`, issue);
    for (const p of ps) {
      await edit.openById(id);
      await edit.openDetail(GFコード(番号, p));
      await pressDiffConfirm(page, `${seedId} の ${GFコード(番号, p)} の差異確認`);
    }
    await edit.openById(id);
    const got = (await edit.detailRows()).map((r) => ({ 商品コード: r["商品コード"], 在庫数量: r["在庫数量"], 棚卸数量: (r["棚卸数量"] ?? "").trim(), 差異確認: (r["差異確認"] ?? "").trim() }));
    const want = ps.map((p) => ({ 商品コード: GFコード(番号, p), 在庫数量: "0", 棚卸数量: "1", 差異確認: "済" }));
    expect(got, `${seedId}: 棚卸詳細（商品コード・在庫数量・棚卸数量・差異確認）`).toEqual(want);
  });
  GF計画IDs.set(番号, id);
  issue(`棚卸計画「${name}」（棚卸計画ID ${id}・${表示名(TC店)}・EC-CUBE）を ${NOEDIT_NAME} で登録した。棚卸詳細 2 件（${ps.map((p) => `${GFコード(番号, p)}: 在庫数量0・棚卸数量1・差異確認済み`).join("／")}）。`
    + "棚卸詳細は棚卸商品CSV登録、棚卸数量は棚卸商品数量CSV登録、差異確認は棚卸在庫確認の「差異確認完了＆更新」で作った。作成日は書き換えていない（実行日）");
  await 会員と依頼を作る(browser, seedId, 番号, "a", GFコード(番号, "P1"), false, issue);
  await 会員と依頼を作る(browser, seedId, 番号, "b", GFコード(番号, "P2"), true, issue);
});
