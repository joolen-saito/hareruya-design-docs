/**
 * F05-01 ネット買取トップページの、目玉買取商品（タグID 5）・買取特集コーナー（タグID 633〜638）に印つきの商品を出すシード。正本: cases/F05-01_seed_data.tsv
 *
 * PM の決定（2026-11-11 夜）に従う作り（共有の書き換えあり。夜の1本流し tools/run_shared_solo.sh で1件ずつ流す前提）:
 * - 共有のタグから今の商品を外すことはしない。正本の「タグの対象を〜だけに設定する」は「作った商品にタグを付け、コーナーの先頭に出す」と読み替える。
 *   コーナーは索引をタグで絞り、発売日（商品に指定したカードの詳細情報のカードセットの発売日）の新しい順に出す（目玉60件・特集はタグごとに3件）。
 *   そのため、印つきのカードセットを、カードセット登録で入れられるいちばん先の日付（とそこから数日前）で作り、そのカードセットの詳細情報を持つカードを
 *   商品に指定する。シード表の発売日（2026-04-04 など）は、並びの順を保ったまま、いちばん先の日付からの日のずれとして使う。
 * - 共有のタグに印つきの商品を「足す」前に、タグの対象商品の一覧を全件読み（商品マスターのタグの絞り込み）、registerRestore で控える。
 *   ケースの終わりに、足した印つきの商品（商品コードの頭が F0501U-）からタグを外し、対象商品の一覧が元と同じかを確かめる。
 *   最後にフィードを送り直す（公開側の索引から、外した商品を消すため。反映は待たない）。
 * - 枠の取り合い: タグに前の実行の残り（商品コードの頭が F0501U- の印つきの商品）があれば、控える前に外す（印つきのデータなので外してよい。戻さない）。
 * - 011 の優先表示商品（6つのタグの「その他の設定」の欄）も、元の値を控えて書き換え、ケースの終わりに戻して確かめる。
 * - フィードはケースごとに1回送り、ネット買取トップのコーナーに作った商品（カードの商品）が出るまで待つ。目玉は30秒の保持があるので、出たあと31秒待つ。
 *
 * 正本と違えたところ（読み替え・解釈。注記にも出す）:
 * - 状態EX: 状態のマスタに EX が無い（ニアミント・SP・MP・HP・その他）ので、NM以外の SP の規格だけを持つ商品で作る。
 * - 「カード以外」と書かれた商品はカードを指定しないグッズの商品で作る（索引の発売日が空になり、コーナーの先頭に並ぶとは限らない）。
 *   正本が商品の種類を書かない商品は、コーナーに並べるため、カードを指定した商品で作る。
 * - 商品コードは正本の値の頭に F0501U- を付け、末尾に実行の印を付ける。正本に商品コードが無い商品は「F0501U-ケース番号-記号」。商品名は正本の値に実行の印。
 * - 高額商品コードは試験用の値 F0501HP-ケース番号。
 *
 * 依頼者の方針（2026-11-30「もともとあった共有データは、控えてケースの終わりに元へ戻せば書き換えてよい」）で足した作り（011・022・027。空にする: true）:
 * - 正本の「タグの対象を〜だけに設定する」をそのまま行う。共有のタグの対象の商品（全件）と、その商品のタグの並びを控え（registerRestore）、
 *   商品タグ更新CSV登録で、控えた並びからそのタグを除いた並びに置き換えて外す（F01-01 と同じ作り。CSV はタグの並びしか触らない）。
 *   ケースの終わりに、同じCSV登録で元の対象に付け直し、元の対象でない商品（作った商品など）から外し、対象が元と同じ集まりに戻ったことを確かめる。
 *   そのあとフィードを送り直す（公開側の索引も元へ戻すため）。外した時点で、ケースの制限時間に60分を足す（戻しが時間切れで動かないことを避ける）。
 * - 011 の優先表示商品は、元の値を控えたうえで、正本どおり 03・01・04・02 の4行だけにする（ケースの終わりに元の値へ戻す）。
 * - 027 は、目玉買取商品の枠が空になるまで（索引への反映）を最大20分待つ。空にならなくてもシードは止めず、ケースが画面で確かめる。
 */
import { Browser, BrowserContext, chromium, test } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { withAdminSession } from "../lib/session";
import { TagPage, 項目の表示名 } from "../pages/admin/m03_13_tag";
import { 商品編集で選んで登録する } from "../pages/admin/product_edit_select";
import { 商品のタグの並びを読む, 商品タグをまとめて置き換える } from "../pages/admin/f01_01_shared";
import { フィードを送って反映を待つ, フィードを送る, 索引への反映を待つ } from "../pages/admin/unisearch_feed";
import {
  カードセットのいちばん先の日付, 作った索引の商品, 日付の文, 日前, 発売日つきのカードセットを登録する, 索引の商品の定義, 索引の商品を作る, タグの商品IDを読む,
} from "../pages/admin/unisearch_products";
import { PurchaseTopPage } from "../pages/front/f05_01_purchase_top";
import { defineSeed } from "./current_seed";

/** 印つきの商品の商品コードの頭（前の実行の残りを見分ける） */
export const F0501U = "F0501U-";

/**
 * ケースの終わりの戻し（registerRestore）で使うブラウザ。テストのブラウザが先に閉じていたら、戻すためだけのブラウザを開く
 * （2026-11-15 の 010・011 で「browser has been closed」で戻せず、共有のタグの対象商品が残って STOP になった）。
 */
let 戻し専用: Browser | null = null;
async function 戻し用のブラウザ(browser: Browser): Promise<Browser> {
  if (browser.isConnected()) return browser;
  if (!戻し専用 || !戻し専用.isConnected()) 戻し専用 = await chromium.launch();
  return 戻し専用;
}
export const 目玉 = "5";
/** 強化買取商品コーナーのタグID */
export const 強化 = "1000";
export const 特集モダン = "633";
/** 買取特集コーナーの6つのタグ（アプリの決め打ち。画面の並び順） */
export const 特集の6タグ = ["633", "634", "635", "637", "636", "638"];

type 品 = {
  記号: string;
  /** 正本の商品名（実行の印を付けて作る） */
  名: string;
  /** 正本の商品コード（無ければ ケース番号-記号） */
  コード?: string;
  タグ: string[];
  買取: string; 販売?: string; 基準?: string;
  言語?: "日本語" | "英語" | "フランス語";
  公開?: "公開" | "非公開";
  /** 支店の商品公開ステータス（既定 公開） */
  支店公開?: "公開" | "非公開";
  /** false ならカードを指定しない（カード以外） */
  カード?: boolean;
  組?: string;
  SP?: boolean;
  高額?: boolean;
  /** いちばん先の日付から何日前の発売日のカードセットにするか（既定 0） */
  ずれ?: number;
};

export type F0501ケース = {
  caseNo: string; seedId: string;
  品: 品[];
  /** 反映を待つ枠（タグID）と、その枠に出るはずの商品（記号） */
  待つ: { 枠: string; 出る: string[] }[];
  控え?: { 商品?: [string, string][]; 規格?: [string, string][]; カード?: [string, string][] };
  /** 011: タグごとの優先表示商品（記号の並び） */
  優先?: { タグ: string; 並び: string[] }[];
  /** true なら、共有のタグの対象（既存の商品）を控えて外し、作った商品だけにする（ケースの終わりに戻す。2026-11-30 の方針） */
  空にする?: boolean;
  /** 反映後に商品が1件も出ないはずの枠（027）。空になるまで最大20分待つ（空にならなくても止めない） */
  空を待つ?: string[];
};

/** 共有のタグの対象として控えて外す商品の上限（これを超えたら、書き換える前に止める。1件ずつ編集画面でタグの並びを読むため） */
const 空にする上限 = 5000;

/**
 * 共有のタグ（タグIDのリスト）の対象の商品を全件控えてから、商品タグ更新CSV登録でまとめて外す。戻すことを registerRestore に登録する。
 * 外したあと、タグの対象が0件になったことを確かめる。
 */
async function 共有のタグの対象を空にする(browser: Browser, seedId: string, タグたち: string[], issue: (m: string) => void): Promise<void> {
  const 元 = new Map<string, string[]>();
  let 元の並び = new Map<string, string[]>();
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const t of タグたち) 元.set(t, await タグの商品IDを読む(page, t));
    const 全体 = [...new Set([...元.values()].flat())];
    if (全体.length > 空にする上限) throw new Error(`${seedId}: 共有のタグ ${タグたち.join("・")} の対象の商品が ${全体.length} 件あり、上限 ${空にする上限} 件を超える。書き換えずに止める`);
    元の並び = await 商品のタグの並びを読む(page, 全体);
  });
  const 全体 = [...元の並び.keys()];
  const 控え = Object.fromEntries(元の並び);
  const 並べる = (xs: Iterable<string>): string[] => [...xs].sort((a, b) => Number(a) - Number(b));
  // 外したあとに、商品の作成・フィードの反映待ち（最大30分）・ケース・CSVでの戻しが続く。時間切れで戻しが動かないよう、外す時点で制限時間に60分を足す
  try { test.info().setTimeout(test.info().timeout + 3_600_000); } catch { /* テストの外から呼ばれたときは変えない */ }
  registerRestore(
    `共有のタグ ${タグたち.map((t) => `ID ${t}`).join("・")} の対象の商品（商品タグ更新CSVでまとめて戻す）`,
    { 元の対象の商品ID: Object.fromEntries(元), 元のタグの並び: 控え },
    async () => {
      await withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => {
        p.setDefaultTimeout(60_000);
        const 今 = new Map<string, Set<string>>();
        for (const t of タグたち) 今.set(t, new Set(await タグの商品IDを読む(p, t)));
        const 直す = new Set<string>();
        for (const t of タグたち) {
          for (const id of 元.get(t)!) if (!今.get(t)!.has(id)) 直す.add(id);
          for (const id of 今.get(t)!) if (!元.get(t)!.includes(id)) 直す.add(id);
        }
        const 今の並び = await 商品のタグの並びを読む(p, [...直す]);
        const rows: [string, string[]][] = [...直す].map((id) => {
          const now = new Set(今の並び.get(id)!);
          for (const t of タグたち) { if (元.get(t)!.includes(id)) now.add(t); else now.delete(t); }
          return [id, 並べる(now)];
        });
        await 商品タグをまとめて置き換える(p, `${seedId}: 共有のタグの対象を戻す`, rows);
      });
    },
    async () => withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => {
      p.setDefaultTimeout(60_000);
      for (const t of タグたち) {
        if (JSON.stringify(並べる(await タグの商品IDを読む(p, t))) !== JSON.stringify(並べる(元.get(t)!))) return false;
      }
      // 元の対象だった商品のうち、いくつか（先頭・中ほど・末尾）の、タグの並びが控えと同じか
      const 見る = 全体.filter((_, i) => i % Math.max(1, Math.floor(全体.length / 6)) === 0).slice(0, 8);
      const 今 = await 商品のタグの並びを読む(p, 見る);
      return 見る.every((id) => JSON.stringify(今.get(id)) === JSON.stringify(控え[id]));
    }),
  );
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await 商品タグをまとめて置き換える(page, `${seedId}: 共有のタグの対象を空にする`, 全体.map((id): [string, string[]] => [id, 元の並び.get(id)!.filter((t) => !タグたち.includes(t))]));
    for (const t of タグたち) {
      const left = await タグの商品IDを読む(page, t);
      if (left.length) throw new Error(`${seedId}: 商品タグ更新CSV登録のあとも、タグID ${t} の対象の商品が ${left.length} 件残っている（商品ID ${left.slice(0, 10).join("・")}）`);
    }
  });
  issue(`共有のタグ ${タグたち.map((t) => `ID ${t}（対象 ${元.get(t)!.length} 件）`).join("・")} の対象の商品（計 ${全体.length} 件）を、元の対象とタグの並びを控えたうえで、商品タグ更新CSV登録でまとめて外した（ケースの終わりに同じCSV登録で戻して確かめ、フィードを送り直す）`);
}

const 作った = new Map<string, Map<string, 作った索引の商品>>();
/** シードが作ったケースの商品（記号 → 商品） */
export function f0501索引の商品(caseNo: string, 記号: string): 作った索引の商品 {
  const p = 作った.get(caseNo)?.get(記号);
  if (!p) throw new Error(`F05-01 ${caseNo} の商品 ${記号} をシードが作っていない`);
  return p;
}
/** 実際の商品名 */
export const f0501商品名 = (正本の名: string): string => rc(正本の名);

const 枠の商品ID = async (ctx: BrowserContext, 枠: string): Promise<string[]> => {
  const top = new PurchaseTopPage(await ctx.newPage());
  await top.開く();
  const 区画 = 枠 === 目玉 ? top.目玉の区画 : 枠 === 強化 ? top.強化の区画 : top.特集の枠(枠);
  if (!(await top.区画の描画を待つ(区画).catch(() => false))) return [];
  return (await top.カードを読む(top.カード(区画))).map((c) => c.商品ID);
};

async function 用意する(browser: Browser, notes: Notes, k: F0501ケース): Promise<void> {
  const issue = (m: string) => reportSeedIssue(k.seedId, m);
  const 読み替え = (m: string) => issue(`シード作成時の問題（読み替え）: ${m}`);
  const タグたち = [...new Set([...k.品.flatMap((p) => p.タグ), ...(k.優先 ?? []).map((x) => x.タグ)])];
  // ケースの終わりに最後に動く: フィードを送り直す（登録の逆順で戻すので、いちばん先に登録する）
  registerRestore("検索サービスの索引（タグを外したあとにフィードを送り直す）", { タグ: タグたち }, async () => { await フィードを送る(await 戻し用のブラウザ(browser)); });
  let made: 作った索引の商品[] = [];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    // 前の実行の残り（印つきの商品）をタグから外す
    for (const t of タグたち) {
      const left = await タグの商品IDを読む(page, t, F0501U);
      for (const id of left) await 商品編集で選んで登録する(page, id, { タグを外す: [t] }, `前の実行の残りの商品（商品ID ${id}）からタグID ${t} を外す`, issue);
      if (left.length) issue(`タグID ${t} に前の実行の残りの印つきの商品 ${left.length} 件（商品ID ${left.join("・")}）があったので、タグを外した（戻さない）`);
    }
    // タグの対象商品を全件控え、戻すことを登録する（空にするケースは、下の 共有のタグの対象を空にする が控えて戻す）
    for (const t of k.空にする ? [] : タグたち) {
      const before = await タグの商品IDを読む(page, t);
      registerRestore(`タグID ${t} の対象商品`, { 件数: before.length, 商品ID: before }, async () => {
        await withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => {
          p.setDefaultTimeout(60_000);
          for (const id of await タグの商品IDを読む(p, t, F0501U)) {
            if (!before.includes(id)) await 商品編集で選んで登録する(p, id, { タグを外す: [t] }, `足した印つきの商品（商品ID ${id}）からタグID ${t} を外す`, () => undefined);
          }
        });
      }, async () => withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => JSON.stringify(await タグの商品IDを読む(p, t)) === JSON.stringify(before)));
      issue(`タグID ${t} の対象商品 ${before.length} 件を控えた（ケースの終わりに、足した印つきの商品からタグを外し、元と同じかを確かめる）`);
    }
  });
  if (k.空にする) await 共有のタグの対象を空にする(browser, k.seedId, タグたち, issue);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    // 発売日つきのカードセット（ずれごとに1つ）
    const base = await カードセットのいちばん先の日付(page);
    const sets = new Map<number, string>();
    for (const z of [...new Set(k.品.filter((p) => p.カード !== false).map((p) => p.ずれ ?? 0))].sort((a, b) => a - b)) {
      const 名称 = rc(`F0501U-${k.caseNo}-セット${z}`);
      sets.set(z, await 発売日つきのカードセットを登録する(page, { 名称, 略称: `F5${k.caseNo}${z}${RUN_MARK}`.slice(0, 16), 発売日: 日前(base, z) }, issue));
      issue(`カードセット「${名称}」（ID ${sets.get(z)}）を発売日 ${日付の文(日前(base, z))} で作った`);
    }
    const defs: 索引の商品の定義[] = k.品.map((p) => ({
      記号: p.記号, 商品コード: rc(`${F0501U}${p.コード ?? `${k.caseNo}-${p.記号}`}`), 商品名: rc(p.名),
      言語: p.言語 ?? "日本語", 基準価格: p.基準 ?? "1000", 販売価格: p.販売 ?? "1000", 買取価格: p.買取, 公開: p.公開 ?? "公開", 支店公開: p.支店公開, タグ: p.タグ,
      カードセットID: p.カード === false ? null : sets.get(p.ずれ ?? 0)!, カードの組: p.組, NM以外の状態: p.SP ? "SP" : undefined,
      高額商品コード: p.高額 ? `F0501HP-${k.caseNo}` : undefined,
    }));
    // カードの商品のカテゴリは、グッズ商品CSV登録が受け付ける範囲から選ぶ（セットの下の「シングルカード」は「商品カテゴリ(ID)の値が異常」で止まった。2026-11-13〜14）
    made = await 索引の商品を作る(page, defs, k.seedId, `${k.seedId.toLowerCase()}-${RUN_MARK}.csv`, issue, { カードのカテゴリ: "グッズCSVが受け付ける" });
    // 優先表示商品（011）
    for (const pr of k.優先 ?? []) {
      const tag = new TagPage(page);
      await tag.openEdit(pr.タグ);
      await tag.openOtherSettings();
      const 元の値 = await tag.inputValues();
      const 元 = 元の値.優先表示商品;
      // 画面で保存するには必須の欄（名称(日)・名称(英)）が埋まっている必要がある。共有のタグのこれらが空なら、保存のために名称を書き足すことになり、
      // 画面からは空に戻せない。書き換える前（戻しを登録する前）に止める（2026-11-30 の 011: タグID 633 の名称(英)が空で、書き換えも戻しも入力チェックで止まった）
      const 空の必須 = (["名称日", "名称英"] as const).filter((x) => !元の値[x].trim());
      if (空の必須.length) {
        throw new Error(`${k.seedId}: 共有のタグID ${pr.タグ} の${空の必須.map((x) => 項目の表示名[x]).join("・")}が空で、画面で保存すると入力チェックで止まる。名称を書き足すと画面からは空に戻せないので、優先表示商品を書き換えずに止める（判断待ち）`);
      }
      // タグID 633 の名称(英)は、依頼者の承認（2026-11-30）で、このシードの外で一度だけ管理画面のタグ編集から「Buyback Modern」を書き足した
      // （名称(英)だけ。名称(日)・並び順・その他の設定・対象商品 104 件・優先表示商品（空）は変えていないことを DB で確かめた）。
      // 名称(英)は画面から空に戻せない共有データの変更なので、ケースの終わりの戻しでは戻さない（戻すのは優先表示商品だけ）
      if (pr.タグ === 特集モダン) issue(`タグID ${pr.タグ} の名称(英)「${元の値.名称英}」は、依頼者の承認（2026-11-30）で画面から書き足したもの（元は空）。画面から空に戻せないので、ケースの終わりにも戻さない（戻すのは優先表示商品だけ）`);
      const 戻す = async () => withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => {
        const t = new TagPage(p);
        await t.openEdit(pr.タグ);
        await t.openOtherSettings();
        const 今 = await t.inputValues();
        // 書き換えが保存されていなければ（元と同じなら）保存しない
        if (今.優先表示商品 === 元) return;
        // 名称ほかの欄は、編集画面に読み込まれた今の値のまま送る（優先表示商品だけを書く）
        await t.register({ 優先表示商品: 元 }, `タグID ${pr.タグ} の優先表示商品を元に戻す`);
        const 後 = await t.inputValues();
        for (const x of Object.keys(今) as (keyof typeof 今)[]) {
          if (x !== "優先表示商品" && 後[x] !== 今[x]) throw new Error(`タグID ${pr.タグ} の優先表示商品を戻したら、${項目の表示名[x]}が変わった（${今[x]} → ${後[x]}）`);
        }
      });
      registerRestore(`タグID ${pr.タグ} の優先表示商品`, { 元 }, 戻す, async () => withAdminSession(await 戻し用のブラウザ(browser), SETUP_ADMIN, async (p) => {
        const t = new TagPage(p);
        await t.openEdit(pr.タグ);
        await t.openOtherSettings();
        return (await t.inputValues()).優先表示商品 === 元;
      }));
      const 並び = pr.並び.map((x) => made.find((m) => m.記号 === x)!.商品コード);
      if (k.空にする) {
        await tag.register({ 優先表示商品: 並び.join("\n") }, `タグID ${pr.タグ} の優先表示商品を ${pr.並び.join("・")} だけにする`);
        issue(`タグID ${pr.タグ} の優先表示商品（元の値 ${元 ? `${元.split(/\r?\n/).length} 行` : "空"}）を控え、${pr.並び.join("・")} の商品規格の商品コードの4行だけにした（ケースの終わりに元の値へ戻す）`);
      } else {
        await tag.register({ 優先表示商品: [...並び, ...(元 ? [元] : [])].join("\n") }, `タグID ${pr.タグ} の優先表示商品の先頭に ${pr.並び.join("・")} を置く`);
        issue(`タグID ${pr.タグ} の優先表示商品（元の値 ${元 ? `${元.split(/\r?\n/).length} 行` : "空"}）の先頭に、${pr.並び.join("・")} の商品規格の商品コードを置いた（元の行は後ろに残す。ケースの終わりに元の値へ戻す）`);
      }
    }
  });
  const map = new Map(made.map((m) => [m.記号, m]));
  作った.set(k.caseNo, map);
  if (!k.空にする) 読み替え("正本の「タグの対象を〜だけに設定する」は、共有のタグから既存の商品を外さず、作った商品にタグを付け、印つきのカードセットの発売日をいちばん先にしてコーナーの先頭に出す形に代えた（PM 決定 2026-11-11）");
  if (k.品.some((p) => p.SP)) 読み替え("状態EXは状態のマスタに無いので、NM以外の SP の規格だけを持つ商品で作った");
  if (k.品.some((p) => p.カード === false)) 読み替え(`「カード以外」の商品（${k.品.filter((p) => p.カード === false).map((p) => rc(p.名)).join("・")}）はカードを指定しないグッズの商品で作った。索引の発売日が空になるので、コーナーの先頭に並ぶとは限らない`);
  // フィードを送り、コーナーに出るまで待つ（待つのはカードの商品だけ。カード以外は発売日が空で、先頭に並ぶとは限らない）
  const 待つ = k.待つ.map((w) => ({ 枠: w.枠, ids: w.出る.filter((x) => k.品.find((p) => p.記号 === x)?.カード !== false).map((x) => map.get(x)!.商品ID) }));
  await フィードを送って反映を待つ(browser, async (ctx) => {
    const 様子: string[] = [];
    let ok = true;
    for (const w of 待つ) {
      const ids = await 枠の商品ID(ctx, w.枠);
      if (!w.ids.every((id) => ids.includes(id))) ok = false;
      様子.push(`タグID ${w.枠} の枠: ${ids.slice(0, 10).join(",") || "なし"}（待つ ${w.ids.join(",")}）`);
    }
    return { ok, 様子: 様子.join("／") };
  }, `F05-01 ${k.caseNo} の商品のネット買取トップへの反映`);
  issue("商品管理「ユニサーチフィード作成」でフィードを送り、ネット買取トップのコーナーに作った商品が出るまで待った");
  for (const 枠 of k.空を待つ ?? []) {
    let 空 = false;
    await 索引への反映を待つ(browser, async (ctx) => {
      const top = new PurchaseTopPage(await ctx.newPage());
      await top.開く();
      const 区画 = 枠 === 目玉 ? top.目玉の区画 : 枠 === 強化 ? top.強化の区画 : top.特集の枠(枠);
      const 描いた = await top.区画の描画を待つ(区画).catch(() => false);
      const n = 描いた ? await top.カード(区画).count() : -1;
      空 = 描いた && n === 0;
      return { ok: 空, 様子: `タグID ${枠} の枠: ${描いた ? `商品 ${n} 件` : "枠が無いか描かれない"}` };
    }, { 上限ミリ秒: 20 * 60_000, 何を: `F05-01 ${k.caseNo} のタグID ${枠} の枠が空になること` }).catch((e) => {
      issue(`タグID ${枠} の枠が20分待っても空にならなかった（シードは止めず、ケースが画面で確かめる）: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    });
    if (空) issue(`タグID ${枠} の枠に商品が1件も出なくなった（索引への反映）のを確かめた`);
  }
  if (k.待つ.some((w) => w.枠 === 目玉) || (k.空を待つ ?? []).includes(目玉) || k.caseNo === "026") {
    await new Promise((r) => setTimeout(r, 31_000));
    issue("目玉買取商品の30秒の保持が終わるよう、コーナーに出たのを確かめてから31秒待った");
  }
  for (const [x, l] of k.控え?.商品 ?? []) notes.set(l, map.get(x)!.商品ID);
  for (const [x, l] of k.控え?.規格 ?? []) notes.set(l, map.get(x)!.規格ID);
  for (const [x, l] of k.控え?.カード ?? []) notes.set(l, map.get(x)!.カードID!);
}

function defineF0501(k: F0501ケース): void {
  defineSeed(k.seedId, async ({ browser, notes }) => { await 用意する(browser, notes, k); });
}

// ---- 定義 ----
const 目玉品 = (記号: string, 名: string, a: Partial<品> = {}): 品 => ({ 記号, 名, タグ: [目玉], 買取: "500", ...a });
const 強化品 = (記号: string, 名: string, a: Partial<品> = {}): 品 => ({ 記号, 名, タグ: [強化], 買取: "100", ...a });
const 特集品 = (記号: string, 名: string, a: Partial<品> = {}): 品 => ({ 記号, 名, タグ: [特集モダン], 買取: "100", ...a });
const 両端 = (n: string, a: string, b: string): F0501ケース["控え"] => ({
  商品: [[a, `〔商品ID-F0501-${n}${a}〕`], [b, `〔商品ID-F0501-${n}${b}〕`]],
  規格: [[a, `〔規格ID-F0501-${n}${a}〕`], [b, `〔規格ID-F0501-${n}${b}〕`]],
});
const 一つ = (n: string): F0501ケース["控え"] => ({ 商品: [["A", `〔商品ID-F0501-${n}〕`]], 規格: [["A", `〔規格ID-F0501-${n}〕`]] });

export const F0501ケースたち: F0501ケース[] = [
  // 009: シード表どおり、6つのタグ（633・634・635・637・636・638 の順）ごとに4件（コード末尾 01〜04）の計24件。
  // 01〜03 はカード商品（発売日の新しい順）、04 はカード以外（シード表「各タグにカード以外を含む」）。商品ID・規格IDを 01〜24 の順に控える
  { caseNo: "009", seedId: "S-F05-01-SPC-GROUP-009", 待つ: 特集の6タグ.map((t) => ({ 枠: t, 出る: [`${t}-01`] })),
    控え: {
      商品: 特集の6タグ.flatMap((t, ti) => ["01", "02", "03", "04"].map((j, i): [string, string] => [`${t}-${j}`, `〔商品ID-F0501-009-${String(ti * 4 + i + 1).padStart(2, "0")}〕`])),
      規格: 特集の6タグ.flatMap((t, ti) => ["01", "02", "03", "04"].map((j, i): [string, string] => [`${t}-${j}`, `〔規格ID-F0501-009-${String(ti * 4 + i + 1).padStart(2, "0")}〕`])),
    },
    品: 特集の6タグ.flatMap((t) => ["01", "02", "03", "04"].map((j, i) => 特集品(`${t}-${j}`, `特集分類-009-${t}-${j}`, { コード: `009-${t}-${j}`, タグ: [t], ずれ: i, ...(j === "04" ? { カード: false } : {}) }))) },
  // 012: 6つのタグごとに4件（発売日の新しい順に 01〜04）。どのタグにも4件以上あるので、3件で止まるかを見られる
  {
    caseNo: "012", seedId: "S-F05-01-SPC-LIMIT-012",
    待つ: 特集の6タグ.map((t) => ({ 枠: t, 出る: [`${t}-01`, `${t}-02`, `${t}-03`] })),
    品: 特集の6タグ.flatMap((t) => ["01", "02", "03", "04"].map((j, i) => 特集品(`${t}-${j}`, `特集上限-012-${t}-${j}`, { コード: `012-${t}-${j}`, タグ: [t], ずれ: i }))),
  },
  // 030: 買取価格 499円・500円の境界（正本は「カード以外」。カード以外は索引の発売日が空で枠の先頭に並ぶとは限らないので、カードを指定した商品で作る）
  { caseNo: "030", seedId: "S-F05-01-FEAT-BOUNDARY-030", 待つ: [{ 枠: 目玉, 出る: ["A", "B"] }],
    控え: { 商品: [["A", "〔商品ID-F0501-030A〕"], ["B", "〔商品ID-F0501-030B〕"]], 規格: [["A", "〔規格ID-F0501-030A〕"], ["B", "〔規格ID-F0501-030B〕"]] }, 品: [
      目玉品("A", "目玉499円商品-030", { コード: "FTR-002-030", 買取: "499", 販売: "1000", 基準: "1000" }),
      目玉品("B", "目玉500円商品-030", { コード: "FTR-003-030", 買取: "500", 販売: "1000", 基準: "1000" }),
    ] },
  { caseNo: "010", seedId: "S-F05-01-SPC-NEG-010", 待つ: [{ 枠: 特集モダン, 出る: ["A"] }], 控え: 両端("010", "A", "E"), 品: [
    特集品("A", "表示対象-010"), 特集品("B", "特集対象外タグ", { タグ: [] }), 特集品("C", "特集非公開", { 公開: "非公開" }),
    特集品("D", "特集EX", { SP: true }), 特集品("E", "特集価格ゼロ", { 買取: "0" }),
  ] },
  (() => {
    const 品たち: 品[] = [];
    特集の6タグ.forEach((t, i) => {
      for (const [j, a] of [["01", { ずれ: 1 }], ["02", { カード: false }], ["03", { ずれ: 0 }], ["04", { ずれ: 2 }]] as const) {
        品たち.push({ 記号: `${t}-${j}`, 名: `特集並び-011-${t}-${j}`, コード: `011-${t}-${j}`, タグ: [t], 買取: "100", ...a });
      }
      void i;
    });
    return {
      caseNo: "011", seedId: "S-F05-01-SPC-SORT-011", 品: 品たち, 空にする: true,
      待つ: 特集の6タグ.map((t) => ({ 枠: t, 出る: [`${t}-03`, `${t}-01`, `${t}-04`] })),
      優先: 特集の6タグ.map((t) => ({ タグ: t, 並び: ["03", "01", "04", "02"].map((j) => `${t}-${j}`) })),
      控え: {
        商品: [[`${特集の6タグ[0]}-01`, "〔商品ID-F0501-011-01〕"], [`${特集の6タグ[5]}-04`, "〔商品ID-F0501-011-24〕"]],
        規格: [[`${特集の6タグ[0]}-01`, "〔規格ID-F0501-011-01〕"], [`${特集の6タグ[5]}-04`, "〔規格ID-F0501-011-24〕"]],
      },
    } satisfies F0501ケース;
  })(),
  { caseNo: "022", seedId: "S-F05-01-FEAT-POS-022", 空にする: true, 待つ: [{ 枠: 目玉, 出る: ["A", "B", "C"] }],
    控え: { ...両端("022", "A", "C"), カード: [["A", "〔カードID-F0501-022〕"]] }, 品: [
      目玉品("A", "目玉基準商品-022", { コード: "FTR-001-022", 買取: "777" }),
      目玉品("B", "目玉499円商品-022", { コード: "FTR-002-022", 買取: "499", カード: false }),
      目玉品("C", "目玉500円商品-022", { コード: "FTR-003-022", 買取: "500", カード: false }),
    ] },
  { caseNo: "023", seedId: "S-F05-01-FEAT-NEG-023", 待つ: [{ 枠: 目玉, 出る: ["A", "B", "C"] }], 控え: 両端("023", "A", "G"), 品: [
    目玉品("A", "目玉表示対象1-023"), 目玉品("B", "目玉表示対象2-023"), 目玉品("C", "目玉表示対象3-023"),
    目玉品("D", "目玉対象外タグ", { タグ: [] }), 目玉品("E", "目玉非公開", { 公開: "非公開" }), 目玉品("F", "目玉EX", { SP: true }), 目玉品("G", "目玉買取価格ゼロ", { 買取: "0" }),
  ] },
  { caseNo: "024", seedId: "S-F05-01-FEAT-LEGACY-NEG-024", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 控え: 両端("024", "A", "D"), 品: [
    目玉品("A", "目玉表示対象-024"), 目玉品("B", "目玉高額コード", { 高額: true }), 目玉品("C", "目玉フランス語", { 言語: "フランス語" }), 目玉品("D", "目玉販売価格ゼロ", { 販売: "0" }),
  ] },
  { caseNo: "028", seedId: "S-F05-01-FEAT-CACHE-028", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 控え: 一つ("028"), 品: [
    目玉品("A", "キャッシュ更新前商品-028", { コード: "FTR-CACHE-001-028", 買取: "100", 販売: "100", 基準: "100" }),
  ] },
  { caseNo: "029", seedId: "S-F05-01-FEAT-PRICE-029", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 控え: 一つ("029"), 品: [
    目玉品("A", "目玉基準商品-029", { コード: "FTR-001-029", 買取: "777" }),
  ] },
  { caseNo: "038", seedId: "S-F05-01-SAME-LINK-038", 待つ: [{ 枠: 目玉, 出る: ["A", "B"] }],
    控え: { 商品: [["A", "〔商品ID-F0501-038A〕"], ["B", "〔商品ID-F0501-038B〕"]], 規格: [["A", "〔規格ID-F0501-038A〕"], ["B", "〔規格ID-F0501-038B〕"]], カード: [["A", "〔カードID-F0501-038〕"]] }, 品: [
      目玉品("A", "目玉基準商品-038"), 目玉品("B", "目玉500円商品-038", { カード: false }),
    ] },
  { caseNo: "039", seedId: "S-F05-01-SAME-CARD-039", 待つ: [{ 枠: 目玉, 出る: ["A"] }],
    控え: { ...両端("039", "A", "C"), カード: [["A", "〔カードID-F0501-039A〕"], ["C", "〔カードID-F0501-039B〕"]] }, 品: [
      目玉品("A", "同名検索元商品-039", { 販売: "500", 組: "X" }), 目玉品("B", "同名検索対象商品-039", { 販売: "500", 組: "X" }),
      目玉品("C", "同名検索対象外商品-039", { 販売: "500", 組: "Y" }),
    ] },
  // 027（2026-11-30 に足した）: タグID 5 の対象を、非公開の商品1件だけにする（共有のタグの対象は控えて外し、ケースの終わりに戻す）
  { caseNo: "027", seedId: "S-F05-01-FEAT-EMPTY-027", 空にする: true, 待つ: [], 空を待つ: [目玉], 控え: 一つ("027"), 品: [
    目玉品("A", "目玉0件確認商品-027", { コード: "FTR-EMPTY-027", 公開: "非公開", 買取: "100", 販売: "100", 基準: "100", カード: false }),
  ] },
  { caseNo: "042", seedId: "S-F05-01-NOIMG-042", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 品: [
    目玉品("A", "画像未登録商品F0501-042-A", { コード: "FTR-F0501-042-A" }),
  ] },
  // ---- 強化買取商品コーナー（タグID 1000。見直しで追加 2026-11-24） ----
  { caseNo: "005", seedId: "S-F05-01-STR-POS-005", 待つ: [{ 枠: 強化, 出る: ["A", "B", "C"] }], 控え: 両端("005", "A", "C"), 品: [
    強化品("A", "強化対象A", { コード: "STR-001-005" }), 強化品("B", "強化対象B", { コード: "STR-002-005", カード: false }), 強化品("C", "強化対象C", { コード: "STR-003-005" }),
  ] },
  { caseNo: "006", seedId: "S-F05-01-STR-NEG-006", 待つ: [{ 枠: 強化, 出る: ["A", "B", "C"] }], 控え: 両端("006", "A", "G"), 品: [
    強化品("A", "強化表示対象1-006"), 強化品("B", "強化表示対象2-006"), 強化品("C", "強化表示対象3-006"),
    強化品("D", "強化対象外タグ-006", { タグ: [] }), 強化品("E", "強化非公開-006", { 公開: "非公開" }), 強化品("F", "強化EX-006", { SP: true }), 強化品("G", "強化価格ゼロ-006", { 買取: "0" }),
  ] },
  { caseNo: "047", seedId: "S-F05-01-DP-STR1-047", 待つ: [{ 枠: 強化, 出る: ["A"] }], 控え: 一つ("047"), 品: [
    強化品("A", "強化1円商品-047", { コード: "DPF0501-STR-047", 買取: "1", 販売: "1000" }),
  ] },
  { caseNo: "050", seedId: "S-F05-01-DP-BRNCH1-050", 待つ: [{ 枠: 強化, 出る: [] }], 控え: 一つ("050"), 品: [
    強化品("A", "強化本店非公開-050", { コード: "DPF0501-BRN-050", 販売: "1000", 公開: "非公開", 支店公開: "公開" }),
  ] },
  { caseNo: "051", seedId: "S-F05-01-DP-BRNCH2-051", 待つ: [{ 枠: 強化, 出る: ["A"] }], 控え: 一つ("051"), 品: [
    強化品("A", "強化本店公開-051", { コード: "DPF0501-BRN-051", 販売: "1000", 公開: "公開", 支店公開: "非公開" }),
  ] },
  ...(["054", "055", "056"] as const).map((n): F0501ケース => ({
    caseNo: n, seedId: `S-F05-01-CBSTR-${n}`, 待つ: [{ 枠: 強化, 出る: ["A"] }], 品: [
      強化品("A", `強化基準F0501-CB${n}`, { コード: `F0501-CB${n}-A`, ...(n === "055" ? { 買取: "1" } : {}) }),
      強化品("B", `強化対象F0501-CB${n}`, { コード: `F0501-CB${n}-B`, ...{ "054": { SP: true }, "055": { 買取: "0" }, "056": { タグ: [] } }[n] }),
    ],
  })),
  { caseNo: "048", seedId: "S-F05-01-DP-SPC1-048", 待つ: [{ 枠: 特集モダン, 出る: ["A"] }], 控え: 一つ("048"), 品: [
    特集品("A", "特集1円商品-048", { コード: "DPF0501-SPC-048", 買取: "1" }),
  ] },
  { caseNo: "049", seedId: "S-F05-01-DP-FEAT1-049", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 控え: 一つ("049"), 品: [
    目玉品("A", "目玉1円商品-049", { コード: "DPF0501-FTR-049", 買取: "1" }),
  ] },
  { caseNo: "052", seedId: "S-F05-01-DP-FEATEN-052", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 控え: 一つ("052"), 品: [
    目玉品("A", "目玉英語商品-052", { コード: "DPF0501-CARD-052", 言語: "英語" }),
  ] },
  { caseNo: "053", seedId: "S-F05-01-DP-FEATCACHE-053", 待つ: [{ 枠: 目玉, 出る: ["A"] }], 控え: 一つ("053"), 品: [
    目玉品("A", "保持中商品-053", { コード: "DPF0501-CACHE-053", 買取: "100", 販売: "100", 基準: "100" }),
  ] },
  ...(["058", "059", "060", "061"] as const).map((n): F0501ケース => ({
    caseNo: n, seedId: `S-F05-01-CBSPC-${n}`, 待つ: [{ 枠: 特集モダン, 出る: ["A"] }], 品: [
      特集品("A", `特集基準F0501-CB${n}`, { コード: `F0501-CB${n}-A`, ...(n === "060" ? { 買取: "1" } : {}) }),
      特集品("B", `特集対象F0501-CB${n}`, { コード: `F0501-CB${n}-B`, ...{ "058": { 公開: "非公開" as const }, "059": { SP: true }, "060": { 買取: "0" }, "061": { タグ: [] } }[n] }),
    ],
  })),
  ...(["063", "064", "065", "066", "067", "068"] as const).map((n): F0501ケース => ({
    caseNo: n, seedId: `S-F05-01-CBFTR-${n}`, 待つ: [{ 枠: 目玉, 出る: ["A"] }], 品: [
      目玉品("A", `目玉基準F0501-CB${n}`, { コード: `F0501-CB${n}-A`, ...(n === "064" ? { 買取: "1" } : {}) }),
      目玉品("B", `目玉対象F0501-CB${n}`, { コード: `F0501-CB${n}-B`, ...{
        "063": { SP: true }, "064": { 買取: "0" }, "065": { 高額: true }, "066": { 言語: "フランス語" as const }, "067": { 販売: "0" }, "068": { タグ: [] },
      }[n] }),
    ],
  })),
  // 008・026（2026-11-28 に足した）: 61件の商品を、コード順に1日ずつ古い発売日（ずれ 0〜60）で作る。
  // 008 は強化買取商品のコーナー（タグID 1000）が画面に無いので、026 はシード表の買取価格100円（目玉は500円以上の作り。030 の境界）なので、
  // どちらも「枠に出るまで待つ」ことができない。フィードを送ったあと待たずに進め、ケースが画面で確かめる（出なければ不合格）。
  { caseNo: "008", seedId: "S-F05-01-STR-LIMIT-008", 待つ: [],
    品: Array.from({ length: 61 }, (_, i) => { const n = String(i + 1).padStart(3, "0"); return { 記号: n, 名: `STR-L${n}-008`, コード: `STR-L${n}-008`, タグ: ["1000"], 買取: "100", ずれ: i }; }) },
  { caseNo: "026", seedId: "S-F05-01-FEAT-PAGING-026", 待つ: [],
    品: Array.from({ length: 61 }, (_, i) => { const n = String(i + 1).padStart(3, "0"); return 目玉品(n, `FTR-P${n}-026`, { コード: `FTR-P${n}-026`, 買取: "100", 販売: "100", 基準: "100", ずれ: i }); }) },
];

for (const k of F0501ケースたち) defineF0501(k);
export const F0501ケース = (caseNo: string): F0501ケース => F0501ケースたち.find((k) => k.caseNo === caseNo)!;
