/**
 * 「早く諦める」: 同じ回の中で一度作れなかったシードは、そのシードを使う残りのケースで作り直さない（2026-11-12 PM 依頼）。
 *
 * 開発環境の流しで、共有のシード（管理者・マスタの読み取りなど）が落ちると、Playwright はケースごとに作り直し、
 * 1件あたり数分の時間切れを繰り返していた（2026-11-11 昼〜11-12 朝で「事前準備で落ちて未判定」が596件・約20時間）。
 * 一度落ちたシードは、同じ回の残りのケースでは作らずに、すぐ同じ理由で未判定にする。理由はケースのエラーとして
 * エビデンスの「実際の状態」に出る（どのケースで・いつ・どんなエラーで落ちたか）。
 *
 * - 「回」は E2E_SEED_RUN_ID（tools/pw_run.sh が1回の呼び出しごとに与える。無ければ playwright.config.ts が1回の起動ごとに与える）。
 *   Playwright はケースが落ちるとワーカーのプロセスを作り直すので、記録はプロセスの外（.runs/seed_give_up.tsv）に置く。
 * - E2E_SEED_GIVE_UP=0 で止める（調べるときに、同じシードを何度でも作り直すため）。
 * - 記録は追記だけ。1行 = 回・シードID・日時・落ちたケース・エラーの1行目（500文字まで）。
 */
import fs from "node:fs";
import path from "node:path";

const FILE = path.resolve(__dirname, "..", ".runs", "seed_give_up.tsv");
const enabled = process.env.E2E_SEED_GIVE_UP !== "0";

export type 落ちた記録 = { シードID: string; 日時: string; ケース: string; 理由: string };

function runId(): string {
  return (process.env.E2E_SEED_RUN_ID ?? "").trim();
}

function oneLine(s: string): string {
  return s.replace(/\x1b\[[0-9;]*m/g, "").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);
}

/** この回の中で、シードがすでに落ちていれば、その記録（最初のもの）。落ちていなければ undefined */
export function seedFailedInThisRun(seedId: string): 落ちた記録 | undefined {
  const run = runId();
  if (!enabled || !run || !fs.existsSync(FILE)) return undefined;
  for (const line of fs.readFileSync(FILE, "utf8").split("\n")) {
    const [r, id, 日時, ケース, 理由] = line.split("\t");
    if (r === run && id === seedId) return { シードID: id, 日時: 日時 ?? "", ケース: ケース ?? "", 理由: 理由 ?? "" };
  }
  return undefined;
}

/** シードが落ちたことを、この回の記録に残す（同じ回の残りのケースは作り直さない） */
export function recordSeedFailure(seedId: string, ケース: string, error: unknown): void {
  const run = runId();
  if (!enabled || !run) return;
  if (seedFailedInThisRun(seedId)) return;
  const msg = oneLine(error instanceof Error ? error.message : String(error)) || "（エラーの文が無い）";
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.appendFileSync(FILE, [run, seedId, new Date().toISOString(), ケース, msg].join("\t") + "\n");
}

/** 早く諦めたときにケースが投げるエラー（エビデンスの「実際の状態」に、この文が出る） */
export function giveUpError(seedId: string, rec: 落ちた記録): Error {
  return new Error(
    `${seedId} は、この回の中ですでに作れなかったので作り直さない（早く諦める）。` +
    `最初に落ちたケース: ${rec.ケース || "不明"}（${rec.日時}）。そのときのエラー: ${rec.理由}`,
  );
}
