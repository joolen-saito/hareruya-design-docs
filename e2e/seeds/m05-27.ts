/**
 * M05-27 店頭注文番号札管理の画面シード。正本: cases/M05-27_seed_data.tsv
 *
 * 画面だけで準備できる 015・025・026 に加えて、ハイフン・数字を含む番号札のシード（001・003〜007・009・016〜021・027〜029）も作る。
 * 画面の登録は番号札を半角英字だけに限るので、画面で英字だけの値（TMP＋英字）で登録してから、シード表の値へ DB で書き換える
 * （db/m05_27_write.ts。この実行の印つきの店舗の番号札だけ。シードの注記に「DBで〜に設定した」を残す）。
 * 番号札ID・店舗IDは画面が振った値（シード表の「527100101」などの固定の番号は画面で指定できないので、振られた値を使う）。
 * 002（TC東京＝店舗ID=1の番号札を全件退避する）は共有の店舗に触れるので実装しない。
 *
 * 作り方（シード表の投入方法の順）:
 * 1. 管理者 m0527_limit: メンバー登録画面で登録（権限は店頭注文番号札管理を操作できる「システム管理者」）。
 *    デフォルト検索表示店舗と編集可能店舗は、各ケースの開始時にメンバー管理画面で設定する（ケースの事前準備②）。
 * 2. 店舗: 店舗登録画面で登録し、店舗一覧のID欄から店舗IDを控える。
 * 3. 番号札: 店頭注文番号札管理画面で、検索店舗を選んで番号札を登録する（登録する管理者は、その店舗を編集可能店舗に含める）。
 *    番号札IDは、一覧の削除ボタンのURLに含まれる番号。
 *
 * 決め打ちの識別の値（店舗名）には、実行ごとの印を付ける（rc。依頼者決定 2026-10-28）。番号札の値は半角英字だけと定められているので、そのまま。
 * 店舗の略称（3文字）・支店URLは、一意でなければ登録できないので、実行の印から作った値にした（正本は任意の値と定める）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { Notes } from "../lib/notes";
import { RUN_MARK, rc } from "../lib/run_marker";
import { getSeed } from "../lib/catalog";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { setMemberStores, WaitingTagPage } from "../pages/admin/m05_27_waiting_tag";
import { 番号札の値を書き換える } from "../db/m05_27_write";
import { createMember, findMemberId } from "../pages/admin/member";
import { ensureTenant } from "../pages/admin/tenant";

export const M0527_LIMIT: Account = { loginId: "m0527_limit", password: "Passw0rd!M0527L" };
export const M0527_LIMIT_NAME = "M05-27制限管理者";

/** 実行の印から作る、3文字の略称（店舗ごとに k で変える） */
function digit3(k: number): string {
  const n = (parseInt(RUN_MARK.slice(-6), 36) * 7 + k * 1297) % (36 ** 3);
  return n.toString(36).toUpperCase().padStart(3, "0");
}

/** 作った店舗の店舗ID（ケースの文の店名＝正本の値から引く） */
const storeIds = new Map<string, string>();
export function 店舗ID(正本の店名: string): string {
  const id = storeIds.get(rc(正本の店名));
  if (!id) throw new Error(`店舗「${正本の店名}」はまだ作っていない`);
  return id;
}

async function makeStores(browser: Browser, seedId: string, names: string[], k0: number, 支店URLs: Record<string, string> = {}): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    let k = k0;
    for (const n of names) {
      const name = rc(n);
      const id = await ensureTenant(page, {
        店名: name, 店名カナ: "シケンテンポ", 店名英語: "Test Shop", 支店URL: 支店URLs[n] ?? `m0527s${RUN_MARK.toLowerCase()}${k}`, 店名略称3文字: digit3(k), ショップ名略称: name.slice(0, 20),
      }, issue);
      storeIds.set(name, id);
      k += 1;
    }
  });
}

/** 管理者の編集可能店舗を、店名で設定する（ケースの事前準備② と、シードの登録時の両方で使う） */
export async function 編集可能店舗を設定する(browser: Browser, 所属と既定の店名: string, 編集可能な店名: string[]): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await setMemberStores(page, M0527_LIMIT_NAME, { 店舗ID: 店舗ID(所属と既定の店名), 編集可能店舗ID: 編集可能な店名.map(店舗ID) });
  });
}

async function registerTag(browser: Browser, shopName: string, tag: string): Promise<string> {
  return withAdminSession(browser, M0527_LIMIT, async (page) => {
    const w = new WaitingTagPage(page);
    await w.open();
    await w.検索店舗を選ぶ(rc(shopName));
    const r = await w.登録する(tag);
    if (!r.成功の表示) throw new Error(`店舗「${rc(shopName)}」に番号札「${tag}」を登録できない: ${r.エラーの表示.join(" / ") || "成功の表示なし"}`);
    // 登録後は、管理者の既定の検索店舗の一覧へ戻るので、もう一度その店舗を選んで番号札IDを読む
    await w.検索店舗を選ぶ(rc(shopName));
    return w.番号札ID(tag);
  });
}

defineSeed("S-M05-27-ADM-LIMIT", async ({ browser, notes }) => {
  const shop = await 本店の店名(browser);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    // 既にいれば使う（編集可能店舗などはケースごとに変えるので、内容は確かめない）。いなければ登録する
    let 管理者ID = await findMemberId(page, M0527_LIMIT_NAME);
    if (!管理者ID) {
      管理者ID = await createMember(page, {
        名前: M0527_LIMIT_NAME, 所属店舗: shop, ログインID: M0527_LIMIT.loginId, メールアドレス: "m0527_limit@example.test",
        パスワード: M0527_LIMIT.password, 権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
      });
    }
    notes.set("〔管理者ID-M0527-共有A〕", 管理者ID);
  });
  reportSeedIssue("S-M05-27-ADM-LIMIT", "権限は、店頭注文番号札管理を操作できる「システム管理者」にした（正本に権限の名前が無い）");
});

function noteLabels(seedId: string, notes: Notes, byLabel: Record<string, string>): void {
  const seed = getSeed(seedId);
  for (const label of Notes.labelsIn(seed["状態・属性"] + seed.投入方法)) {
    const v = byLabel[label];
    if (!v) throw new Error(`${seedId}: 呼び名 ${label} に当たる値が無い`);
    notes.set(label, v);
  }
}

defineSeed("S-M05-27-DUP-015", { needs: ["S-M05-27-ADM-LIMIT"] }, async ({ browser, notes }) => {
  const seedId = "S-M05-27-DUP-015";
  await makeStores(browser, seedId, ["試験本店M527A015", "試験支店M527B015"], 1);
  // 登録する管理者は、試験支店を編集可能店舗に含める
  await 編集可能店舗を設定する(browser, "試験本店M527A015", ["試験本店M527A015", "試験支店M527B015"]);
  const tagId = await registerTag(browser, "試験支店M527B015", "DUPLICATE");
  noteLabels(seedId, notes, {
    "〔店舗ID-M0527-015A〕": 店舗ID("試験本店M527A015"), "〔店舗ID-M0527-015B〕": 店舗ID("試験支店M527B015"), "〔番号札ID-M0527-015〕": tagId,
  });
});

async function tagsSeed(seedId: string, browser: Browser, notes: Notes, n: "025" | "026", k0: number): Promise<void> {
  const a = `試験本店M0527-${n}-A`;
  const c = `試験権限外店舗M0527-${n}-C`;
  await makeStores(browser, seedId, [a, c], k0);
  await 編集可能店舗を設定する(browser, a, [a]);
  const idA = await registerTag(browser, a, "ALPHAZ");
  await 編集可能店舗を設定する(browser, c, [c]);
  const idC = await registerTag(browser, c, "CHARLIEZ");
  noteLabels(seedId, notes, {
    [`〔店舗ID-M0527-${n}A〕`]: 店舗ID(a), [`〔店舗ID-M0527-${n}B〕`]: 店舗ID(c),
    [`〔番号札ID-M0527-${n}A〕`]: idA, [`〔番号札ID-M0527-${n}B〕`]: idC,
  });
}

defineSeed("S-M05-27-TAGS-025", { needs: ["S-M05-27-ADM-LIMIT"] }, async ({ browser, notes }) => tagsSeed("S-M05-27-TAGS-025", browser, notes, "025", 11));
defineSeed("S-M05-27-TAGS-026", { needs: ["S-M05-27-ADM-LIMIT"] }, async ({ browser, notes }) => tagsSeed("S-M05-27-TAGS-026", browser, notes, "026", 21));

// ---------------------------------------------------------------- ハイフン・数字を含む番号札のシード（画面で登録してから、値だけ DB で書き換える）

type TagSeed = {
  /** 作る店舗（シード表の並び順。1つ目が本店、2つ目が支店・権限外店舗） */
  店: string[];
  /** 番号札（店の番号 → 番号札の値。登録の順） */
  札: Record<number, string[]>;
  /** 呼び名〔番号札ID-M0527-nnn〕に控える番号札の値 */
  控える札?: string;
  /** 店舗ごとの支店URL（省くと実行の印から作る） */
  支店URLs?: Record<string, string>;
};

/** 店舗の番号札を、管理者 m0527_limit で登録し、登録した順の番号札IDを返す（値は TMP＋英字。半角英字だけの値は、そのまま登録する） */
async function registerTags(browser: Browser, 店名: string, 値: string[]): Promise<string[]> {
  const 登録値 = 値.map((v, i) => (/^[A-Za-z]+$/.test(v) ? v : `TMP${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`));
  return withAdminSession(browser, M0527_LIMIT, async (page) => {
    const w = new WaitingTagPage(page);
    await w.open();
    for (const v of 登録値) {
      await w.検索店舗を選ぶ(rc(店名));
      const r = await w.登録する(v);
      if (!r.成功の表示) throw new Error(`店舗「${rc(店名)}」に番号札「${v}」を登録できない: ${r.エラーの表示.join(" / ") || "成功の表示なし"}`);
    }
    await w.検索店舗を選ぶ(rc(店名));
    const ids: string[] = [];
    for (const v of 登録値) ids.push(await w.番号札ID(v));
    return ids;
  });
}

function defineTagSeed(seedId: string, no: string, spec: TagSeed): void {
  defineSeed(seedId, { needs: ["S-M05-27-ADM-LIMIT"] }, async ({ browser, notes }) => {
    await makeStores(browser, seedId, spec.店, 100 + 2 * Number(no), spec.支店URLs);
    // 番号札を登録する管理者は、その店舗を編集可能店舗に含める（所属・既定の店舗は1つ目）
    await 編集可能店舗を設定する(browser, spec.店[0], spec.店);
    const idByValue = new Map<string, string>();
    let 書き換えた = 0;
    for (const [i, 値] of Object.entries(spec.札)) {
      const ids = await registerTags(browser, spec.店[Number(i)], 値);
      for (const [j, v] of 値.entries()) {
        if (!/^[A-Za-z]+$/.test(v)) { 番号札の値を書き換える(ids[j], v); 書き換えた += 1; }
        idByValue.set(v, ids[j]);
      }
    }
    if (書き換えた > 0) {
      reportSeedIssue(seedId, `番号札は半角英字だけしか画面で登録できないので、画面で英字だけの値（TMP＋英字）で登録し、DBで番号札の値をシード表の値（ハイフン・数字つき）に設定した（${書き換えた}件。この実行の印つきの店舗の番号札だけ）`);
    }
    reportSeedIssue(seedId, "番号札ID・店舗IDは、シード表の固定の番号（527…）ではなく、登録時に画面が振った番号を使う（ケースの文の番号は、控えた番号に読み替える）");
    const byLabel: Record<string, string> = {};
    for (const label of Notes.labelsIn(getSeed(seedId)["状態・属性"] + getSeed(seedId).投入方法)) {
      const m = /^〔店舗ID-M0527-\d{3}([AB])?〕$/.exec(label);
      if (m) { byLabel[label] = 店舗ID(spec.店[m[1] === "B" ? 1 : 0]); continue; }
      if (/^〔番号札ID-M0527-\d{3}〕$/.test(label) && spec.控える札) { byLabel[label] = idByValue.get(spec.控える札) ?? ""; continue; }
    }
    noteLabels(seedId, notes, byLabel);
  });
}

const 十一件 = (n: string) => "ABCDEFGHIJK".split("").map((c) => `TAG${c}-${n}`);

defineTagSeed("S-M05-27-TAGS-001", "001", { 店: ["試験本店M527A001"], 札: { 0: ["ALPHA-001", "DELETE", "STALE-001"] }, 控える札: "DELETE" });
defineTagSeed("S-M05-27-TAGS-003", "003", { 店: ["試験本店M527A003", "試験支店M527B003"], 札: { 1: ["BRAVO-003"] } });
defineTagSeed("S-M05-27-TAGS-004", "004", {
  店: ["試験本店M527A004", "試験支店M527B004"], 札: { 1: ["BRAVO-004"] },
  // フロント表示用英字名: 正本は m0527-b-004 だが、画面の入力規則は半角英数字と空白だけ（ハイフン不可）なので、ハイフンを除き実行の印を付ける
  支店URLs: { "試験支店M527B004":`m0527b004${RUN_MARK.toLowerCase()}` },
});
defineTagSeed("S-M05-27-TAGS-005", "005", { 店: ["試験本店M527A005", "試験権限外店舗M527C005"], 札: { 0: ["ALPHA-005"], 1: ["CHARLIE"] }, 控える札: "CHARLIE" });
defineTagSeed("S-M05-27-TAGS-006", "006", { 店: ["試験本店M527A006", "試験支店M527B006"], 札: { 1: ["BRAVO-006"] } });
defineTagSeed("S-M05-27-TAGS-007", "007", { 店: ["試験本店M527A007", "試験支店M527B007"], 札: { 1: ["BRAVO-007"] } });
defineTagSeed("S-M05-27-TAGS-009", "009", { 店: ["試験本店M527A009", "試験支店M527B009"], 札: { 1: ["BRAVO-009"] } });
defineTagSeed("S-M05-27-MANY-016", "016", { 店: ["試験本店M527A016"], 札: { 0: 十一件("016") } });
defineTagSeed("S-M05-27-MANY-017", "017", { 店: ["試験本店M527A017"], 札: { 0: 十一件("017") } });
defineTagSeed("S-M05-27-TAGS-018", "018", { 店: ["試験本店M527A018"], 札: { 0: ["DELETE-018"] } });
defineTagSeed("S-M05-27-TAGS-019", "019", { 店: ["試験本店M527A019"], 札: { 0: ["DELETE-019"] } });
defineTagSeed("S-M05-27-TAGS-020", "020", { 店: ["試験本店M527A020"], 札: { 0: ["DELETE-020"] } });
defineTagSeed("S-M05-27-TAGS-021", "021", { 店: ["試験本店M527A021"], 札: { 0: ["STALE-021"] } });
defineTagSeed("S-M05-27-DPTAGS-027", "027", { 店: ["試験本店M0527-027-A", "試験支店M0527-027-B"], 札: { 0: ["TAG-M0527-027-A1", "TAG-M0527-027-A2"], 1: ["TAG-M0527-027-B1"] } });
defineTagSeed("S-M05-27-DPTAGS-028", "028", { 店: ["試験本店M0527-028-A", "試験支店M0527-028-B"], 札: { 0: ["TAG-M0527-028-A1", "TAG-M0527-028-A2"], 1: ["TAG-M0527-028-B1"] } });
defineTagSeed("S-M05-27-DPTAGS-029", "029", { 店: ["試験本店M0527-029-A"], 札: { 0: ["TAG-M0527-029-A1", "TAG-M0527-029-A2", "TAG-M0527-029-A3"] } });
