import path from "node:path";
import fs from "node:fs";
/**
 * シード（テストデータ）を画面から作る仕組み。
 *
 * シード表（integration_test/casegen/cases/<機能ID>_seed_data.tsv）の1行＝シードID に、作り方（画面操作）を1つ登録する。
 * - 共有可のシード: 同じ状態を複数のケースが使う。あれば使い、無ければ作る（何度呼んでも同じ状態になるように書く）。
 * - ケース専用のシード: そのケースのためだけに、ケースの直前に毎回作る。
 * 画面が振る番号は notes に控える。呼び名はシード表の状態・属性に書いてある〔…〕と同じにする。
 */
import { Browser } from "@playwright/test";
import { getSeed, SeedRow } from "./catalog";
import { Notes } from "./notes";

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
/** いま作り方を実行しているシード（共通の部品が、シードIDを受け取らずに注記を残すため） */
let currentSeedId: string | null = null;
/**
 * いま作っているシードの注記に残す（同じ文は1回だけ）。シードの作り方の外で呼ばれたときは何もしない。
 * 共通の部品（例: 会員の作り方）が、環境によって作り方を切り替えたことを残すのに使う。
 */
export function reportCurrentSeedIssue(message: string): void {
  if (currentSeedId === null) return;
  if ((seedIssues.get(currentSeedId) ?? []).includes(message)) return;
  reportSeedIssue(currentSeedId, message);
}

export type SeedBuilder = (ctx: SeedCtx) => Promise<void>;
/** needs: 先に出来ていなければならないシード（例: 管理者の編集権限を付ける店舗）。ケースの使用シードの並び順に頼らない */
export type SeedOptions = { needs?: string[] };

const registry = new Map<string, { build: SeedBuilder; needs: string[] }>();
/** 共有シードは、ワーカーごとに1回だけ作り方を実行する（控えた番号を持ち回す） */
const sharedDone = new Map<string, [string, string][]>();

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
    if (shared && sharedDone.has(id)) {
      notes.merge(sharedDone.get(id)!);
      continue;
    }
    const before = new Set(notes.entries().map(([k]) => k));
    const outer = currentSeedId;
    currentSeedId = id;
    try {
      await registry.get(id)!.build({ browser, seed, notes });
    } finally {
      currentSeedId = outer;
    }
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
    if (shared) sharedDone.set(id, added);
  }
  return usedIds;
}

/** ケースが使うシード（依存先を含む）に、データを消す作り方のものがあるか。共有環境では、そのケースを実行しない */
export function destructiveSeeds(seedIds: string[]): string[] {
  const ok = sharedOkSeeds();
  return order(seedIds).filter((id) => /削除|消す|消して|0件にする/.test(getSeed(id).投入方法) && !ok.has(id));
}

/**
 * シード表の投入方法は「消す」と書くが、作り方（seeds/）は消さずに実行の印などで代えたシード（config/shared_ok_seeds.tsv）。
 * 共有の環境でも流してよい。行は「シードID<TAB>消さない理由」。作り方を読んで、消す処理が無いことを確かめた人が足す。
 */
function sharedOkSeeds(): Set<string> {
  return listFile("shared_ok_seeds.tsv");
}

/** config/<name> の1列目（シードID）の集合。見出し・# の行は除く */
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

/**
 * ケースが使うシード（依存先を含む）に、共有の設定を書き換えるもの（投入方法に「≪共有の設定≫」）があるか。
 * 共有環境では、そのケースを実行しない。ただし「設定済みの値を使う」だけのもの（書き換えない）は除く。
 * 「戻す」と書いたものも、戻す作りが全部のシードで確かめられるまでは流さない（依頼者 2026-11-10、開発環境での実行を始めるとき）。
 */
export function sharedSettingSeeds(seedIds: string[]): string[] {
  const checkOnly = listFile("parallel_ok_seeds.tsv"); // 作り方が確かめるだけのシード（書き換えない）
  const ok = sharedOkSeeds();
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
