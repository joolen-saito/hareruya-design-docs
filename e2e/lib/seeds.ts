/**
 * シード（テストデータ）を画面から作る仕組み。
 *
 * シード表（integration_test/casegen/cases/<機能ID>_seed_data.tsv）の1行＝シードID に、作り方（画面操作）を1つ登録する。
 * - 共有可のシード: 同じ状態を複数のケースが使う。あれば使い、無ければ作る（何度呼んでも同じ状態になるように書く）。
 * - ケース専用のシード: そのケースのためだけに、ケースの直前に毎回作る。
 * 画面が振る番号は notes に控える。呼び名はシード表の状態・属性に書いてある〔…〕と同じにする。
 */
import fs from "node:fs";
import path from "node:path";
import { Browser, test } from "@playwright/test";
import { getSeed, SeedRow } from "./catalog";
import { Notes } from "./notes";
import { markedAll, restoreMarked, RUN_MARK } from "./run_marker";
import { giveUpError, recordSeedFailure, seedFailedInThisRun } from "./seed_give_up";
import { pendingCount } from "./shared_restore";

/** いま流しているケースのテストID（タイトルの「@IT-…」）。テストの外で呼ばれたら空 */
function currentTestId(): string {
  try {
    const t = test.info();
    return /@?(IT-[A-Z]\d{2}-\d{2}-\d{3})/.exec([t.title, ...(t.tags ?? [])].join(" "))?.[1] ?? t.title;
  } catch {
    return "";
  }
}

export type SeedCtx = {
  browser: Browser;
  /** このシードの正本の行 */
  seed: SeedRow;
  /** 控えた番号。共有シードが控えたものも入っている */
  notes: Notes;
};
/**
 * シードを作る途中で見つけた、環境・アプリ側の問題（作れはしたが、画面がエラーを出した など）。
 * 握りつぶさず、そのシードを使ったケースの報告に出す。
 */
export const seedIssues = new Map<string, string[]>();
export function reportSeedIssue(seedId: string, message: string): void {
  seedIssues.set(seedId, [...(seedIssues.get(seedId) ?? []), message]);
}

export type SeedBuilder = (ctx: SeedCtx) => Promise<void>;
/** needs: 先に出来ていなければならないシード（例: 管理者の編集権限を付ける店舗）。ケースの使用シードの並び順に頼らない */
export type SeedOptions = { needs?: string[] };

const registry = new Map<string, { build: SeedBuilder; needs: string[] }>();
/** 共有シードは、ワーカーごとに1回だけ作り方を実行する（控えた番号を持ち回す） */
const sharedDone = new Map<string, [string, string][]>();
const sharedDoneExtra = new Map<string, [string, string][]>();

// ---- 回の中の使い回し: 許可リストの共有シードを、同じ回のあとのプロセスが作り直さずに使う（e2e/review/infra_R1_disposition.md の A④） ----
//
// Playwright はケースが落ちるとワーカーのプロセスを作り直し、tools/pw_run.sh のまとまりごとにも起動し直す。そのたびに共有シードを
// 作り直していた（2026-11-24: 30分以内の作り直しが 423回・約140分）。同じ回（E2E_SEED_CARRY_ID。無ければ E2E_SEED_RUN_ID）の中で、
// 前のプロセスが作った・確かめた結果を .runs/shared_seed_done/<回>-<シードID>.json から読み、30分以内なら作り方を実行しない。
// - 対象は config/shared_seed_carry.tsv に載せたシードだけ。作り方の全文を読んで、モジュール変数へ書かない・実行ごとの印（rc・RUN_MARK）を
//   使わない・元に戻す登録（registerRestore）をしない、と確かめたものだけ載せる（載せ方はその表の先頭）。
// - シードの注記（reportSeedIssue）・控えた番号（notes・extra）・実行の印の対応（rcFixed）は、ファイルに書いて戻す（エビデンスから欠けない）。
// - 使い回したことは、手元の記録 .runs/seed_carry_log.tsv にだけ残す（lib/case.ts。エビデンスの注記には出さない）。
// - E2E_SEED_CARRY=0 で止める（調べるときに、毎回作り直すため）。
const CARRY_DIR = path.join(__dirname, "..", ".runs", "shared_seed_done");
const CARRY_TTL = 30 * 60_000;
type Carry = { 回: string; シードID: string; 日時: string; notes: [string, string][]; extra: [string, string][]; issues: string[]; marked: [string, string][] };
/** 前のプロセスが作ったものを使い回したシード（シードID → エビデンスに残す文） */
export const seedCarried = new Map<string, string>();

function carryRun(): string {
  return (process.env.E2E_SEED_CARRY_ID ?? process.env.E2E_SEED_RUN_ID ?? "").trim();
}
function carryFile(id: string): string | null {
  const run = carryRun();
  if (!run || process.env.E2E_SEED_CARRY === "0" || !listFile("shared_seed_carry.tsv").has(id)) return null;
  return path.join(CARRY_DIR, `${run.replace(/[^0-9A-Za-z_.-]/g, "_")}-${id}.json`);
}
const pairs = (x: unknown): x is [string, string][] => Array.isArray(x) && x.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === "string" && typeof e[1] === "string");
/** 同じ回の前のプロセスが作った結果があれば、作ったものとして戻す。読めない・古い・形が違うときは何もしない（ふつうに作る） */
function loadCarry(id: string): void {
  const f = carryFile(id);
  if (!f) return;
  let w: Carry;
  try { w = JSON.parse(fs.readFileSync(f, "utf8")) as Carry; } catch { return; }
  const age = Date.now() - Date.parse(w.日時);
  if (w.回 !== carryRun() || w.シードID !== id || !(age >= 0 && age < CARRY_TTL)) return;
  if (!pairs(w.notes) || !pairs(w.extra) || !pairs(w.marked) || !Array.isArray(w.issues)) return;
  sharedDone.set(id, w.notes);
  sharedDoneExtra.set(id, w.extra);
  for (const m of w.issues) reportSeedIssue(id, String(m));
  restoreMarked(w.marked);
  seedCarried.set(id, `${id}: この回の前の Playwright のプロセスが ${w.日時} に作った・確かめたものを、作り直さずに使った（30分以内。ケースが落ちる・まとまりが替わるとプロセスが作り直されるため）`);
}
/** 作れた共有シードの結果を、同じ回のあとのプロセスのために書く。書けなくても流しは続ける */
function saveCarry(id: string, notes: [string, string][], extra: [string, string][], issuesBefore: number, markedBefore: Set<string>): void {
  const f = carryFile(id);
  if (!f) return;
  const w: Carry = {
    回: carryRun(), シードID: id, 日時: new Date().toISOString(), notes, extra,
    issues: (seedIssues.get(id) ?? []).slice(issuesBefore), marked: markedAll().filter(([v]) => !markedBefore.has(v)),
  };
  // 実行ごとの印はプロセスごとに変わる。印つきの値を残すシードは、次のプロセスで名前が合わなくなるので書かない（許可リストの載せ誤りの保険）
  if ([...w.notes, ...w.extra, ...w.marked].some(([, a]) => a.includes(RUN_MARK)) || w.issues.some((m) => m.includes(RUN_MARK))) return;
  try {
    fs.mkdirSync(CARRY_DIR, { recursive: true });
    fs.writeFileSync(`${f}.${process.pid}.tmp`, JSON.stringify(w));
    fs.renameSync(`${f}.${process.pid}.tmp`, f);
  } catch { /* 書けなくても流しは続ける */ }
}

export function defineSeed(seedId: string, build: SeedBuilder): void;
export function defineSeed(seedId: string, options: SeedOptions, build: SeedBuilder): void;
export function defineSeed(seedId: string, a: SeedOptions | SeedBuilder, b?: SeedBuilder): void {
  getSeed(seedId); // シード表に無いIDは登録できない
  if (registry.has(seedId)) throw new Error(`${seedId} の作り方が二重に登録されている`);
  const [options, build] = typeof a === "function" ? [{}, a] : [a, b!];
  for (const n of options.needs ?? []) getSeed(n);
  registry.set(seedId, { build, needs: options.needs ?? [] });
}

export function hasSeed(seedId: string): boolean {
  return registry.has(seedId);
}

/** 依存先（needs）を先に、同じシードは一度だけ */
function order(seedIds: string[]): string[] {
  const out: string[] = [];
  const visit = (id: string, path: string[]) => {
    if (path.includes(id)) throw new Error(`シードの依存が循環している: ${[...path, id].join(" → ")}`);
    if (out.includes(id)) return;
    const def = registry.get(id);
    if (!def) throw new Error(`${id} の作り方（画面操作）が e2e/seeds に登録されていない`);
    for (const n of def.needs) visit(n, [...path, id]);
    out.push(id);
  };
  for (const id of seedIds) visit(id, []);
  return out;
}

/** ケースが利用した全シードIDを返す（依存先と共有シードの再利用も含む）。 */
export async function buildSeeds(browser: Browser, seedIds: string[], notes: Notes): Promise<string[]> {
  const usedIds = order(seedIds);
  for (const id of usedIds) {
    const seed = getSeed(id);
    const shared = seed.共有.trim() === "共有可";
    if (shared && !sharedDone.has(id)) loadCarry(id); // 同じ回の前のプロセスが作ったもの（許可リストのシードだけ）
    if (shared && sharedDone.has(id)) {
      notes.merge(sharedDone.get(id)!);
      notes.mergeExtra(sharedDoneExtra.get(id) ?? []);
      continue;
    }
    // 同じ回の中で一度作れなかったシードは作り直さず、すぐ同じ理由で落とす（lib/seed_give_up.ts）
    const failed = seedFailedInThisRun(id);
    if (failed) throw giveUpError(id, failed);
    const issuesBefore = (seedIssues.get(id) ?? []).length;
    const markedBefore = new Set(markedAll().map(([v]) => v));
    const before = new Set(notes.entries().map(([k]) => k));
    const extraBefore = new Set(notes.extraEntries().map(([k]) => k));
    const restoresBefore = pendingCount();
    const t0 = Date.now();
    try {
      await registry.get(id)!.build({ browser, seed, notes });
      try { fs.appendFileSync(path.join(__dirname, "..", ".runs", "seed_timing.tsv"), `${new Date().toISOString()}\t${currentTestId()}\t${id}\t${shared ? "共有可" : "個別"}\t${Math.round((Date.now() - t0) / 100) / 10}\n`); } catch { /* 計測の記録は失敗しても流しを止めない */ }
    } catch (e) {
      recordSeedFailure(id, currentTestId(), e);
      throw e;
    }
    const restores = pendingCount() > restoresBefore; // 元に戻すことを登録したシードは使い回さない（ケースの終わりに戻るため）
    const added = notes.entries().filter(([k]) => !before.has(k));
    // シード表が「控える」と書いた呼び名を、作り方が実際に控えたか／シード表に無い呼び名を勝手に控えていないか
    // 〔カードID-M1209-…〕のように「…」を含む呼び名は、呼び名の書き方を説明する例示で、控える番号ではない
    const promised = Notes.labelsIn(seed["状態・属性"] + seed.投入方法).filter((l) => !l.includes("…") && l.replace(/[〔〕\s]/g, "") !== "");
    for (const l of promised) {
      if (!notes.has(l)) throw new Error(`${id} はシード表で ${l} を控えると定めているが、作り方が控えていない`);
    }
    for (const [l] of added) {
      if (!promised.includes(l)) throw new Error(`${id} の作り方が、シード表に無い呼び名 ${l} を控えた`);
    }
    if (shared && !restores) { sharedDone.set(id, added); sharedDoneExtra.set(id, notes.extraEntries().filter(([k]) => !extraBefore.has(k))); }
    if (shared && !restores) saveCarry(id, added, sharedDoneExtra.get(id) ?? [], issuesBefore, markedBefore); // 元に戻すシードは書かない
  }
  return usedIds;
}

/**
 * 共有環境でも流してよい「消す」シード。消す相手が E2E 自身の作ったデータ（実行の印・ケース専用の名前・試験会員のカートなど）だけのもの。
 * config/shared_env_delete_ok.tsv（シードID・判定・理由）の判定が「消してよい」の行（依頼者決定 2026-11-10「E2Eが作ったデータだけ消して流す」）。
 */
const deleteOk: Set<string> = (() => {
  const f = path.join(__dirname, "..", "config", "shared_env_delete_ok.tsv");
  if (!fs.existsSync(f)) return new Set<string>();
  return new Set(
    fs.readFileSync(f, "utf-8").split("\n").slice(1)
      .map((l) => l.split("\t")).filter((c) => c[0] && c[1]?.trim() === "消してよい").map((c) => c[0].trim()),
  );
})();

/** ケースが使うシード（依存先を含む）に、データを消す作り方のものがあるか。共有環境では、そのケースを実行しない（消してよいと仕分けたものは除く） */
export function destructiveSeeds(seedIds: string[]): string[] {
  const ok = listFile("shared_ok_seeds.tsv"); // 手元だけ（栗野）: 作り方を読んで消さないと確かめたシード
  return order(seedIds).filter((id) => /削除|消す|消して|0件にする/.test(getSeed(id).投入方法) && !deleteOk.has(id) && !ok.has(id));
}

// ---- 手元だけ（栗野・git に入れない）: 共有の設定を書き換えるシードを開発環境で流さない守り ----
const listCache = new Map<string, Set<string>>();
function listFile(name: string): Set<string> {
  let set = listCache.get(name);
  if (!set) {
    set = new Set();
    const f = path.resolve(__dirname, "..", "config", name);
    if (fs.existsSync(f)) {
      for (const line of fs.readFileSync(f, "utf8").split("\n")) {
        const id = line.split("\t")[0].trim();
        if (id.startsWith("S-")) set.add(id);
      }
    }
    listCache.set(name, set);
  }
  return set;
}

/** ケースが使うシードに、共有の設定を書き換えるもの（投入方法に「≪共有の設定≫」）があるか。共有環境では流さない */
export function sharedSettingSeeds(seedIds: string[]): string[] {
  const checkOnly = listFile("parallel_ok_seeds.tsv");
  const ok = listFile("shared_ok_seeds.tsv");
  return order(seedIds).filter((id) => {
    const m = getSeed(id).投入方法;
    if (!m.includes("≪共有の設定≫")) return false;
    if (checkOnly.has(id) || ok.has(id)) return false;
    const note = m.slice(m.indexOf("≪共有の設定≫"));
    return !(note.includes("設定済みの値を使う") && !/戻す|手元の環境で行う|削除/.test(note));
  });
}

// ---- シードだけを作る実行（spec/seed_only.spec.ts）が使う入口 ----

/** シードの依存先（needs）。作り方が無ければ undefined */
export function seedNeeds(seedId: string): string[] | undefined {
  return registry.get(seedId)?.needs;
}
