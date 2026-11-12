/**
 * エビデンスの画像に、何を確かめたかを書き込む（赤い枠と赤い文字）。撮る直前に画面を整え、撮ったら元に戻す。
 *
 * 流れ（lib/evidence.ts の EvidenceCamera.shoot から呼ぶ）
 *   1. 確かめ（expect）のたびに、lib/evidence_expect.ts が noteCheck で印の元を積む（手順・期待結果の記録中だけ）。
 *   2. 撮る直前（prepareShot）
 *      - 画面が落ち着くのを上限つきで待つ（通信が止む・「読込中」の表示が消える・画像が読み終わる）。
 *      - デバッグの表示（管理画面上部の「デバッグモードが有効になっています。」の帯・画面下の Symfony のツールバー）を隠す。
 *      - フロントの詳細検索のパネル（開いていないのに、全体を撮ると半透明で写る）を写さない。本当に開いたパネルはそのまま写す。
 *      - 全体を撮るときは、固定の表示（ヘッダー・メニュー・画面下の操作バー）をページの頭・終わりに置き直す
 *        （撮る間だけ。途中に貼り付いて値を隠さない）。画面を覆うモーダルが開いているときは、見えている範囲を撮る。
 *      - 見えている範囲を撮るとき（E2E_EVIDENCE=viewport・縦に長すぎる画面）は、確かめた要素がすべて写る範囲を決める（fit）。
 *        見えている範囲に入る大きさなら画面を動かし（要素が1つなら scrollIntoView と同じ）、縦に散らばっていれば全部が入る範囲を撮る（clip）。
 *      - 確かめた要素の位置を測る。
 *   3. 撮ったあと（finishShot）: 画面を必ず元に戻し（動かしたスクロールの位置も）、撮った画像に印を重ねて、同じファイルに書き直す。
 *      印は別の作業用の画面（同じブラウザの別のコンテキスト）で描く。ケースの画面には描かない。
 *
 * 画像に書くもの
 *   - 合格: 確かめた要素を赤い枠で囲み、近くの空いている所に「期待結果：…」。
 *   - 不合格: 「期待結果：…／実行結果：…」。要素が画面に無ければ、上の帯に書く。
 *   - 画面の要素でない確かめ（DB・メール・URL・Cookie・HTTP の応答・新しいタブ・ダウンロード・読み取った値）:
 *     上の帯に「期待結果：…（DB で確認：照会の要約 → 結果）」。値が画面の中のただ1つの要素に出ていれば、その要素を囲む。
 *   - 選択欄（select）を確かめたときは、選択肢の一覧を枠の札に添える。
 *   - ブラウザの確認ダイアログ（confirm・alert・prompt）の文言と押したボタン。
 *   - 画面の URL。確かめの無い手順は「手順N：正本の手順の文」。
 *
 * 環境変数
 *   E2E_ANNOTATE=0   書き込みも画面を整えることもしない（これまでと全く同じ撮り方）。既定は書き込む。
 *
 * 書き込み・整えに失敗しても、テストの合否は変えない（素の画像を残し、理由を添付に書く）。
 */
import fs from "node:fs";
import type { BrowserContext, Locator, Page, TestInfo } from "@playwright/test";
import type { Check } from "./evidence_expect";
import { actualText, CheckInfo, expectationText, Origin, originOf, valueText } from "./annotate_text";
import {
  BandLine, ElementInfo, findByValue, FramePlan, prepareInPage, PrepareResult, Rect, rectsOfElements, renderComposite,
  restoreInPage, scrollInPage, settledInPage, ValuePred,
} from "./annotate_draw";

export const ANNOTATE = !/^(0|off|false|no)$/i.test((process.env.E2E_ANNOTATE ?? "").trim());

/**
 * デバッグの表示。試験の対象でないので、撮る間だけ隠す。
 * - 画面下の Symfony の web debug toolbar。lib/session.ts の hideDebugToolbar は「/_wdt/」の要求を止めるので、ツールバーの
 *   スタイル（/_wdt/styles）も読めず、最初から HTML にある「Loading the web debug toolbar… Attempt #1 Cancel」が
 *   スタイル無しで本文の末尾に残る（要求を止めるだけでは消えない）。
 * - フロントの左上の「DEBUG」の札。
 */
export const DEBUG_SELECTORS = [
  "[id^='sfwdt']", ".sf-toolbar", ".sf-minitoolbar", "[id^='sfToolbar']", "[id^='sfMiniToolbar']", "[id^='sfLoadCounter']", ".ec-debugModeIndicator",
];
/** 管理画面上部の「デバッグモードが有効になっています。」の帯（admin/notice_debug_mode.twig）。エラーの帯と同じ作りなので文言で決める */
export const DEBUG_TEXTS = [{ selector: ".alert.alert-danger", text: "デバッグモードが有効になっています" }];
/** サーバーの内部の情報の目印（例外の画面・サーバーのパス）。隠しても画面に見えていれば、その画面は撮らない（お客様への提出物に載せない） */
export const LEAK_PATTERNS = ["/var/ec-cube/", "Symfony Exception", "Stack Trace", "Stack Traces", "BadMethodCallException", "vendor/symfony/"];
/** ツールバーより後ろに書き足された例外の画面の目印（その位置にあるときだけ隠す。正面の画面がエラーの画面のときは隠さない） */
export const AFTER_TOOLBAR_TEXTS = ["システムエラーが発生しました", "Internal Server Error", "Exception"];
/**
 * 撮る間だけ当てる CSS。フロントの詳細検索のパネル（商品・デッキ・イベント・買取。.p-hareruya-search-modal）は、
 * 開いていない（.is-visible が無い）のに、全体を撮ると半透明で写る（lib/annotate_draw.ts の prepareInPage の説明）。
 * 開いていないものだけを止める（.is-visible のもの＝本当に開いたパネルは、そのまま写す）。
 */
export const SHOT_CSS = `
.p-hareruya-search-modal:not(.is-visible), .p-hareruya-search-modal__overlay:not(.is-visible) {
  transition: none !important; opacity: 0 !important; visibility: hidden !important;
}`;
/**
 * 撮る前に消えるのを待つ「読込中」の表示（文言「読込中」「読み込み中」「Loading」だけの表示は別に探す）
 * - 管理画面の画像のアップロード（FilePond。読込中・送信中）
 * - フロントの商品詳細の画像・一覧の検索・同名商品・デッキ一括の読み込み
 */
export const LOADING_SELECTORS = [
  "[aria-busy='true']",
  ".filepond--item[data-filepond-item-state~='busy']", ".filepond--item[data-filepond-item-state='loading']", ".filepond--item[data-filepond-item-state~='processing']",
  "[data-js-target='product-detail-gallery-loading']:not(.is-hidden)",
  ".product-list-unisearch-loading", ".purchase-list-unisearch-loading", ".purchase-same-name-loading",
  "#submit_filter_form .loading-indicator", ".bg-load-overlay",
];

const WAIT_NETWORK_MS = Number(process.env.E2E_ANNOTATE_WAIT_MS || 3000);
const WAIT_LOADING_MS = Number(process.env.E2E_ANNOTATE_WAIT_LOADING_MS || 5000);
/** 全体を撮る高さの上限（lib/evidence.ts と同じ）。確かめた所が縦に散らばっているときに撮る範囲（clip）も、この高さまで */
const MAX_HEIGHT = Number(process.env.E2E_EVIDENCE_MAX_HEIGHT || 8000);
/** 確かめた所のまわりに残す余白（px） */
const FIT_MARGIN = 80;

// ---------------------------------------------------------------------------------------------
// 確かめの記録（lib/evidence_expect.ts から）
// ---------------------------------------------------------------------------------------------

type Target =
  | { kind: "locator"; locator: Locator; page: Page; negativeExistence: boolean }
  | { kind: "page"; page: Page; what: "URL" | "画面の題" }
  | { kind: "value"; preds: ValuePred[]; origin?: Origin; how?: string };
type Mark = { ok: boolean; expect: string; actual?: string; target: Target };

type DbNote = { serial: number; params: unknown[]; rows: number };
type DialogNote = { type: string; message: string; result: unknown };

let marks: Mark[] = [];
let dialogs: DialogNote[] = [];
let dbNotes: DbNote[] = [];
let serial = 0;
let lastCheckEnd = 0;
let mainPage: Page | undefined;

const isLocator = (v: unknown): v is Locator => !!v && typeof v === "object" && typeof (v as Locator).evaluateAll === "function" && typeof (v as Locator).count === "function";
const isPage = (v: unknown): v is Page => !!v && typeof v === "object" && typeof (v as Page).goto === "function" && typeof (v as Page).url === "function";
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** ケースの始めに（EvidenceCamera を作るときに）呼ぶ。前のケースの印を持ち越さない */
export function resetForCase(page: Page): void {
  marks = [];
  dialogs = [];
  dbNotes = [];
  reads = [];
  mainPage = page;
  hookReads(page);
}

// ---------------------------------------------------------------------------------------------
// 画面の要素から読んだ値の確かめ（expect(await locator.inputValue()) など）の、読んだ要素
// ---------------------------------------------------------------------------------------------

/** Playwright の要素を読む操作（Frame の呼び出しの名前）と、spec に書く名前 */
const READ_METHODS: Record<string, string[]> = {
  inputValue: ["inputValue"], textContent: ["textContent"], innerText: ["innerText"], innerHTML: ["innerHTML"], getAttribute: ["getAttribute"],
  isVisible: ["isVisible"], isHidden: ["isHidden"], isChecked: ["isChecked"], isEnabled: ["isEnabled"], isDisabled: ["isDisabled"], isEditable: ["isEditable"],
  queryCount: ["count"], evalOnSelectorAll: ["allInnerTexts", "allTextContents", "evaluateAll"],
  // locator.evaluate は、要素を待つ呼び出し（waitForSelector）として記録される
  waitForSelector: ["evaluate", "waitForSelector"],
};
type ReadNote = { serial: number; selector: string; method: string };
let reads: ReadNote[] = [];
const hookedInstr = new WeakSet<object>();

/**
 * 要素を読む操作（inputValue・textContent・count など）の、要素の指定（selector）を控える。
 * Playwright の操作の記録の受け口（client の instrumentation）に聞くだけで、操作そのもの・スタック（失敗したときの行の表示）は変えない。
 */
function hookReads(page: Page): void {
  if (!ANNOTATE) return;
  const ins = (page as unknown as { _instrumentation?: { addListener?: (l: object) => void } })._instrumentation;
  if (!ins || typeof ins.addListener !== "function" || hookedInstr.has(ins)) return;
  hookedInstr.add(ins);
  ins.addListener({
    onApiCallBegin(_zone: unknown, call?: { type?: string; method?: string; params?: { selector?: unknown } }) {
      try {
        if (call?.type !== "Frame" || !call.method || !(call.method in READ_METHODS) || typeof call.params?.selector !== "string") return;
        reads.push({ serial: ++serial, selector: call.params.selector, method: call.method });
        if (reads.length > 200) reads.shift();
      } catch { /* 控えられなくても動きは変えない */ }
    },
  });
}

/** 値の確かめの直前に読んだ要素。spec の書き方（originOf の readCalls）で、読んだ操作の名前が合うものだけ */
function readLocatorFor(start: CheckStart, readCalls: string[]): Locator | undefined {
  if (!mainPage || !readCalls.length) return undefined;
  const ok = (r: ReadNote) => READ_METHODS[r.method].some((n) => readCalls.includes(n));
  // 前の確かめのあとに読んだもの。無ければ、同じ名前の操作で最後に読んだもの（値を変数に入れてから確かめる書き方）
  const recent = reads.filter((r) => r.serial > lastCheckEnd && r.serial < start.serial && ok(r));
  const last = [...reads].reverse().find((r) => r.serial < start.serial && ok(r));
  // 前の確かめのあとに読んだ要素がいくつかあれば全部（5つまで）。無ければ最後に読んだもの
  const sels = [...new Set((recent.length ? recent : last ? [last] : []).map((r) => r.selector))].slice(-5);
  if (!sels.length) return undefined;
  try {
    const page = mainPage;
    return sels.slice(1).reduce((acc, sel) => acc.or(page.locator(sel)), page.locator(sels[0]));
  } catch { return undefined; }
}

export type CheckStart = { serial: number; stack?: string };

/** 確かめの照合を呼ぶ直前に呼ぶ（呼んだ場所と、照合の間に DB を読んだかを知るため） */
export function checkStarted(): CheckStart | undefined {
  if (!ANNOTATE) return undefined;
  return { serial: ++serial, stack: new Error().stack };
}

/** DB の照会（lib/db.ts の query）のたびに呼ぶ。SQL は控えない（照会の条件の値と件数だけ） */
export function noteDbQuery(params: unknown[], rows: number): void {
  if (!ANNOTATE) return;
  dbNotes.push({ serial: ++serial, params: [...params], rows });
  if (dbNotes.length > 200) dbNotes.shift();
}

export type CheckCall = { actual: unknown; matcher: string; args: unknown[]; negated: boolean; message?: string; check: Check };

/**
 * 確かめの照合が終わったら呼ぶ。画像に書く印を積み、画面の要素でない確かめなら、確かめ方の要約（Check.確認方法 に入れる）を返す。
 * 失敗しても投げない（合否に関わらせない）。
 */
export function noteCheck(start: CheckStart | undefined, c: CheckCall): string | undefined {
  if (!ANNOTATE || !start) return undefined;
  try {
    const end = ++serial;
    const ok = c.check.結果 === "合格";
    const loc = isLocator(c.actual) ? c.actual : undefined;
    const pg = isPage(c.actual) ? c.actual : undefined;
    const ci: CheckInfo = {
      matcher: c.matcher, args: c.args, negated: c.negated, message: c.message,
      value: loc || pg || typeof c.actual === "function" ? undefined : c.actual,
      isValue: !loc && !pg,
      locatorDesc: loc ? safe(() => String(loc)) : undefined,
      isPage: !!pg,
    };
    const { text, boolForm } = expectationText(ci, c.check.期待);
    const actual = ok ? undefined : actualText(ci, c.check.実際, boolForm);
    let how: string | undefined;
    let target: Target;
    if (loc) {
      const m = c.matcher, neg = c.negated;
      const negativeExistence = (m === "toBeHidden" && !neg) || (m === "toBeVisible" && neg) || (m === "toBeAttached" && neg) || (m === "toHaveCount" && !neg && Number(c.args[0]) === 0);
      target = { kind: "locator", locator: loc, page: loc.page(), negativeExistence };
    } else if (pg) {
      target = { kind: "page", page: pg, what: c.matcher === "toHaveTitle" ? "画面の題" : "URL" };
      how = c.matcher === "toHaveTitle" ? "画面の題で確認" : `URL で確認（開いていた画面：${urlText(safe(() => pg.url()))}）`;
    } else {
      const o = originOf(start.stack);
      how = howOf(o, start, end);
      // 画面の要素から読んだ値なら、その要素を囲む（DB などで確かめた値は帯に書く）
      const readLoc = !o.origin ? readLocatorFor(start, o.readCalls ?? []) : undefined;
      target = readLoc
        ? { kind: "locator", locator: readLoc, page: readLoc.page(), negativeExistence: false }
        : { kind: "value", preds: ok && !o.origin ? predsOf(ci) : [], origin: o.origin, how };
    }
    lastCheckEnd = end;
    marks.push({ ok, expect: text, actual, target });
    if (marks.length > 300) marks.shift();
    return how;
  } catch {
    return undefined;
  }
}

/** URL を読める形に（%E3… を文字に戻す） */
function urlText(u: string | undefined): string {
  if (!u) return "不明";
  try { return decodeURI(u); } catch { return u; }
}

function safe<T>(f: () => T): T | undefined {
  try { return f(); } catch { return undefined; }
}

/** 画面の要素でない確かめの、確かめ方の要約 */
function howOf(o: ReturnType<typeof originOf>, start: CheckStart, end: number): string | undefined {
  const fn = o.fn ? `「${o.fn}」` : "";
  switch (o.origin) {
    case "DB": {
      // 照合の間か、前の確かめのあとに読んだ照会の条件
      const q = dbNotes.filter((d) => d.serial > start.serial && d.serial < end).pop() ?? dbNotes.filter((d) => d.serial > lastCheckEnd && d.serial < start.serial).pop();
      const cond = q && q.params.length ? `（条件：${q.params.map((p) => cut(String(p), 40)).join("・")}）` : "";
      return `DB で確認${fn || cond ? `：${fn ? `${fn}の照会` : "照会"}${cond}` : ""}`;
    }
    case "メール": return `メールで確認${fn ? `：${fn}` : ""}`;
    case "URL": return `URL で確認（開いていた画面：${urlText(safe(() => mainPage?.url()))}）`;
    case undefined: return undefined;
    default: return `${o.origin}${/[A-Za-z]$/.test(o.origin) ? " " : ""}で確認`;
  }
}

/** 値を表示している要素を画面から探すための条件（合格の確かめだけ。数だけの値は取り違えやすいので探さない） */
function predsOf(ci: CheckInfo): ValuePred[] {
  if (ci.negated) return [];
  const v = ci.value, a = ci.args[0];
  const plain = (s: string) => s.trim().length >= 2 && s.trim().length <= 200 && !/^[\d,.\s+\-−円%件:/年月日時分秒()（）]*$/.test(s.trim());
  const strs = (x: unknown) => Array.isArray(x) && x.length > 0 && x.every((i) => typeof i === "string") ? (x as string[]) : undefined;
  switch (ci.matcher) {
    case "toBe": case "toEqual": case "toStrictEqual":
      if (typeof v === "string" && plain(v)) return [{ kind: "eq", s: v }];
      if (strs(v) && strs(v)!.length >= 2) return [{ kind: "options", items: strs(v)! }];
      return [];
    case "toContain":
      if (typeof v === "string" && typeof a === "string" && plain(a)) return [{ kind: "inc", s: a }];
      if (strs(v) && typeof a === "string" && /選択肢|プルダウン|セレクト/.test(ci.message ?? "")) return [{ kind: "options", items: [a] }];
      return [];
    case "toMatch":
      if (typeof v === "string" && v.length <= 200 && plain(v)) return [{ kind: "eq", s: v }];
      return [];
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------------------------
// ダイアログ（confirm・alert・prompt）の文言と押したボタン
// ---------------------------------------------------------------------------------------------

const hooked = new WeakSet<BrowserContext>();
const BINDING = "__e2eEvidenceDialog";

/**
 * ダイアログの受け口（page.on("dialog")）は足さない（足すと自動で閉じなくなり、動きが変わる）。
 * 代わりに、画面の中の window.confirm などを包み、呼ばれた文言と戻り値（OK/キャンセル）を知らせてもらう。
 * ダイアログそのものの出方・閉じ方は変えない。
 */
export async function installDialogHook(page: Page): Promise<void> {
  if (!ANNOTATE) return;
  const ctx = page.context();
  if (hooked.has(ctx)) return;
  hooked.add(ctx);
  try {
    await ctx.exposeBinding(BINDING, (_src, d: DialogNote) => { dialogs.push(d); if (dialogs.length > 50) dialogs.shift(); });
    const script = (name: string) => {
      const w = window as unknown as Record<string, unknown> & { __e2eDialogHooked?: boolean };
      if (w.__e2eDialogHooked) return;
      w.__e2eDialogHooked = true;
      const note = (type: string, message: unknown, result: unknown) => {
        try { (w[name] as (d: unknown) => Promise<void>)?.({ type, message: String(message ?? ""), result })?.catch?.(() => {}); } catch { /* 知らせられなくても動きは変えない */ }
      };
      const oc = window.confirm, oa = window.alert, op = window.prompt;
      window.confirm = function (m?: string) { const r = oc.call(window, m); note("confirm", m, r); return r; };
      window.alert = function (m?: unknown) { const r = oa.call(window, m as string); note("alert", m, undefined); return r; };
      window.prompt = function (m?: string, d?: string) { const r = op.call(window, m, d); note("prompt", m, r); return r; };
    };
    await ctx.addInitScript(script, BINDING);
    for (const p of ctx.pages()) await p.evaluate(script, BINDING).catch(() => {});
  } catch { /* 包めなくても撮影は続ける */ }
}

function dialogLine(d: DialogNote): string {
  const msg = `『${cut(d.message.replace(/\s+/g, " "), 120)}』`;
  if (d.type === "confirm") return `確認ダイアログ：${msg} → ${d.result ? "OK" : "キャンセル"}を押した`;
  if (d.type === "prompt") return `入力ダイアログ：${msg} → ${d.result === null ? "キャンセルを押した" : `「${cut(String(d.result), 40)}」を入れて OK を押した`}`;
  return `お知らせのダイアログ：${msg} → 閉じた`;
}

// ---------------------------------------------------------------------------------------------
// 撮る直前・直後（lib/evidence.ts から）
// ---------------------------------------------------------------------------------------------

/** 1回の撮影で書くもの（ケースの画面のうち、どのタブにも共通） */
export type ShotMarks = { marks: Mark[]; dialogs: DialogNote[]; scene: string; sceneText?: string };

/** 撮影のはじめに、たまった印を受け取る（以後の確かめは次の撮影に回る） */
export function takeMarks(sceneName: string, info: TestInfo): ShotMarks | undefined {
  if (!ANNOTATE) return undefined;
  const out: ShotMarks = { marks, dialogs, scene: sceneName, sceneText: sceneTextOf(sceneName, info) };
  marks = [];
  dialogs = [];
  return out;
}

/** 正本の手順の文（確かめの無い手順の画像に書く）。手順の中で控えた呼び名は、控えた値に置き換える */
function sceneTextOf(sceneName: string, info: TestInfo): string | undefined {
  try {
    const m = sceneName.match(/^手順(\d+)(?::(.+))?$/);
    const e = sceneName.match(/^期待結果(?::(.+))?$/);
    if (!m && !e) return undefined;
    const id = info.tags.map((t) => t.replace(/^@/, "")).find((t) => /^IT-/.test(t));
    if (!id) return undefined;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cat = require("./catalog") as typeof import("./catalog");
    const c = cat.getCase(id);
    let text = m ? cat.stepsOf(c)[Number(m[1]) - 1] : c.期待結果;
    if (!text) return undefined;
    const att = [...info.attachments].reverse().find((a) => a.name === "証跡:控えた番号" && a.body);
    if (att) for (const [k, v] of JSON.parse(att.body!.toString("utf-8")) as [string, string][]) if (k.startsWith("〔")) text = text.split(k).join(`${k}（${v}）`);
    const label = m?.[2] ?? e?.[1];
    return `${m ? `手順${m[1]}` : "正本の期待結果"}${label ? `（${label}）` : ""}：${text.replace(/\s+/g, " ").replace(/^\s*\d+[.．、]\s*/, "")}`;
  } catch {
    return undefined;
  }
}

export type Prepared = {
  page: Page;
  /** 全体を撮ってよいか（画面を覆うモーダルがあれば false） */
  full: boolean;
  /** 撮る範囲（文書の座標）。確かめた所が縦に散らばっていて見えている範囲に入らないとき。あれば fullPage と一緒に渡す */
  clip?: { x: number; y: number; width: number; height: number };
  /** 確かめた所を写すために画面を動かした（撮ったら restoreInPage で戻す） */
  scrolled?: boolean;
  frames: FramePlan[];
  band: BandLine[];
  dpr: number;
  restored: boolean;
  notes: string[];
  /** 撮らない理由（サーバーの内部の情報が見えている）。あれば撮らずに「撮れなかった」とする */
  refuse?: string;
};

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<undefined>((r) => { timer = setTimeout(() => r(undefined), ms); });
  try {
    return await Promise.race([p.catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

const inflight = new WeakMap<Page, { n: number; last: number }>();
/** 通信の出入りを数える（見るだけ。要求には手を出さない） */
function watchNetwork(page: Page): void {
  if (inflight.has(page)) return;
  const st = { n: 0, last: Date.now() };
  inflight.set(page, st);
  const done = () => { st.n = Math.max(0, st.n - 1); st.last = Date.now(); };
  page.on("request", () => { st.n += 1; st.last = Date.now(); });
  page.on("requestfinished", done);
  page.on("requestfailed", done);
}

/** 画面が落ち着くのを上限つきで待つ（通信が 0.5 秒止む・「読込中」が消える・画像が読み終わる） */
async function settle(page: Page): Promise<string | undefined> {
  watchNetwork(page);
  const t0 = Date.now();
  const st = inflight.get(page)!;
  while (Date.now() - t0 < WAIT_NETWORK_MS && !(st.n === 0 && Date.now() - st.last >= 500)) await new Promise((r) => setTimeout(r, 100));
  const ok = await withTimeout(page.waitForFunction(settledInPage, { loading: LOADING_SELECTORS, ignore: DEBUG_SELECTORS }, { timeout: WAIT_LOADING_MS, polling: 200 }).then(() => true), WAIT_LOADING_MS + 1000);
  return ok ? undefined : `読み込み中の表示が ${WAIT_LOADING_MS / 1000} 秒で消えなかった（そのまま撮った）`;
}

/**
 * 撮る直前に呼ぶ。画面を整え、印の位置を測る。full は「全体を撮るつもりか」。
 * 戻り値の full が false なら、見えている範囲を撮る（画面を覆うモーダルが開いている）。
 * 必ず finishShot を呼ぶこと（画面を元に戻す）。
 */
export async function prepareShot(page: Page, sm: ShotMarks, isMain: boolean, full: boolean): Promise<Prepared> {
  const pr: Prepared = { page, full, frames: [], band: [], dpr: 1, restored: false, notes: [] };
  const why = await settle(page);
  if (why) pr.notes.push(why);
  const env = await withTimeout(page.evaluate(prepareInPage, { full, debugSelectors: DEBUG_SELECTORS, debugTexts: DEBUG_TEXTS, css: SHOT_CSS, leakPatterns: LEAK_PATTERNS, afterToolbarTexts: AFTER_TOOLBAR_TEXTS }), 5000) as PrepareResult | undefined;
  if (!env) { pr.notes.push("画面を整えられなかった（そのまま撮った）"); return pr; }
  if (env.leak) {
    pr.refuse = `サーバーの内部の情報（「${env.leak}」を含む例外の画面）が画面に出ているので撮らなかった（お客様への提出物に載せない）`;
    return pr;
  }
  try {
    if (env.forceViewport) pr.full = false;
    // 見えている範囲を撮るときは、確かめた所がすべて写る範囲を先に決める（画面を動かす、または撮る範囲を決める）
    const fitted = pr.full ? env : await fit(pr, page, sm, isMain, env);
    await measure(pr, page, sm, isMain, fitted);
  } catch (e) {
    // 測れなくても、画面は finishShot で必ず元に戻す（ここで投げると戻せない）
    pr.frames = [];
    pr.band = [];
    pr.notes.push(`確かめた所の位置を測れなかった（${(e as Error).message.split("\n")[0].slice(0, 100)}）`);
  }
  return pr;
}

/** この画面で書く印 */
function marksOf(page: Page, sm: ShotMarks, isMain: boolean): Mark[] {
  return sm.marks.filter((m) => (m.target.kind === "value" ? isMain : m.target.page === page || (isMain && m.target.page.isClosed())));
}

type ValueMark = Mark & { target: { kind: "value"; preds: ValuePred[] } };

/** 確かめた要素と、値を表示している要素の位置（いまの画面の座標） */
async function locate(page: Page, mine: Mark[]): Promise<{ infos: Map<Mark, ElementInfo | undefined>; valueMarks: ValueMark[]; found: ({ rect: Rect; options?: { texts: string[]; selected: string[] } } | null)[] }> {
  const infos = new Map<Mark, ElementInfo | undefined>();
  for (const m of mine) {
    if (m.target.kind === "locator" && m.target.page === page) {
      let info = await withTimeout(m.target.locator.evaluateAll(rectsOfElements), 3000);
      if (info?.cross) {
        // 別の出どころの iframe の中: Playwright の位置（外の画面の座標）を使う
        const n = Math.min(await withTimeout(m.target.locator.count(), 2000) ?? 0, 30);
        const rects: (Rect | null)[] = [];
        for (let i = 0; i < n; i++) {
          const b = await withTimeout(m.target.locator.nth(i).boundingBox({ timeout: 1000 }), 1500);
          rects.push(b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null);
        }
        info = { ...info, rects };
      }
      infos.set(m, info);
    }
  }
  const valueMarks = mine.filter((m) => m.target.kind === "value" && m.target.preds.length) as ValueMark[];
  const found = valueMarks.length ? (await withTimeout(page.evaluate(findByValue, valueMarks.map((m) => m.target.preds[0])), 5000)) ?? [] : [];
  return { infos, valueMarks, found };
}

/**
 * 見えている範囲を撮るとき（E2E_EVIDENCE=viewport・縦に長すぎる画面）に、確かめた所がすべて写るようにする。
 * - 見えている範囲に入る大きさなら、その真ん中に来るように画面を動かす（要素が1つなら scrollIntoView と同じ）。
 * - 縦に散らばっていて入らなければ、全部が入る範囲（上限 MAX_HEIGHT）を撮る（fullPage と clip。固定の表示は全体を撮るときと同じに整える）。
 * - 画面を覆うモーダルが開いているときは動かさない（確かめた所はモーダルの中にあり、裏の画面を動かしても変わらない）。
 * 動かした位置は finishShot（restoreInPage）で戻す。戻り値は、測り直すときに使う画面の様子。
 */
async function fit(pr: Prepared, page: Page, sm: ShotMarks, isMain: boolean, env: PrepareResult): Promise<PrepareResult> {
  if (env.forceViewport) return env;
  const mine = marksOf(page, sm, isMain).filter((m) => m.target.kind !== "page" && (m.target.kind === "value" || m.target.page === page));
  if (!mine.length) return env;
  const { infos, valueMarks, found } = await locate(page, mine);
  // 画面を動かすと位置が変わる要素だけ（固定の表示の中の要素は、いつも見えている）
  const rects: Rect[] = [];
  for (const info of infos.values()) (info?.rects ?? []).forEach((r, i) => { if (r && !info?.fixed?.[i]) rects.push(r); });
  valueMarks.forEach((_, i) => { const h = found[i]; if (h) rects.push(h.rect); });
  if (!rects.length) return env;
  const inView = (r: Rect) => r.y >= 0 && r.y + r.h <= env.vh && r.x + r.w > 0 && r.x < env.vw;
  if (rects.every(inView)) return env;
  // 文書の座標での、全部を囲む範囲
  const top = Math.min(...rects.map((r) => r.y)) + env.sy, bottom = Math.max(...rects.map((r) => r.y + r.h)) + env.sy;
  const left = Math.min(...rects.map((r) => r.x)) + env.sx, right = Math.max(...rects.map((r) => r.x + r.w)) + env.sx;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  if (bottom - top + FIT_MARGIN * 2 <= env.vh) {
    const y = clamp(Math.round((top + bottom) / 2 - env.vh / 2), 0, Math.max(0, env.docH - env.vh));
    const x = right - left <= env.vw && (left < env.sx || right > env.sx + env.vw) ? clamp(Math.round((left + right) / 2 - env.vw / 2), 0, Math.max(0, env.docW - env.vw)) : env.sx;
    const moved = await withTimeout(page.evaluate(scrollInPage, { x, y }), 3000);
    if (!moved) { pr.notes.push("確かめた所まで画面を動かせなかった（そのまま撮った）"); return env; }
    if (moved.sx === env.sx && moved.sy === env.sy) { pr.notes.push("確かめた所まで画面を動かせなかった（画面の中の枠でスクロールする作り など。そのまま撮った）"); return env; }
    pr.scrolled = true;
    pr.notes.push("確かめた所が見えている範囲の外にあったので、画面を動かして撮った（撮ったあと元の位置に戻した）");
    // 動かして見えた画像（遅れて読む画像 など）を、上限つきで待つ
    await withTimeout(page.waitForFunction(settledInPage, { loading: LOADING_SELECTORS, ignore: DEBUG_SELECTORS }, { timeout: 2000, polling: 200 }), 2500);
    return { ...env, sx: moved.sx, sy: moved.sy };
  }
  // 縦に散らばっている: 全体を撮るときと同じに画面を整え直して、全部が入る範囲を撮る
  await withTimeout(page.evaluate(restoreInPage), 5000);
  const env2 = await withTimeout(page.evaluate(prepareInPage, { full: true, debugSelectors: DEBUG_SELECTORS, debugTexts: DEBUG_TEXTS, css: SHOT_CSS, leakPatterns: LEAK_PATTERNS, afterToolbarTexts: AFTER_TOOLBAR_TEXTS }), 5000) as PrepareResult | undefined;
  if (!env2 || env2.forceViewport || env2.leak) {
    // 整え直せない・モーダルが開いている: 見えている範囲を撮る形に戻す
    await withTimeout(page.evaluate(restoreInPage), 5000);
    const env3 = await withTimeout(page.evaluate(prepareInPage, { full: false, debugSelectors: DEBUG_SELECTORS, debugTexts: DEBUG_TEXTS, css: SHOT_CSS, leakPatterns: LEAK_PATTERNS, afterToolbarTexts: AFTER_TOOLBAR_TEXTS }), 5000) as PrepareResult | undefined;
    if (!env3) throw new Error("画面を整え直せなかった");
    if (env3.leak) pr.refuse = `サーバーの内部の情報（「${env3.leak}」を含む例外の画面）が画面に出ているので撮らなかった（お客様への提出物に載せない）`;
    return env3;
  }
  // 固定の表示を置き直したので、測り直して範囲を決める（sticky を外すと位置がずれることがある）
  const again = await locate(page, mine);
  const r2: Rect[] = [];
  for (const info of again.infos.values()) (info?.rects ?? []).forEach((r, i) => { if (r && !info?.fixed?.[i]) r2.push(r); });
  again.valueMarks.forEach((_, i) => { const h = again.found[i]; if (h) r2.push(h.rect); });
  const all = r2.length ? r2 : rects;
  const t2 = Math.min(...all.map((r) => r.y)) + env2.sy, b2 = Math.max(...all.map((r) => r.y + r.h)) + env2.sy;
  const y0 = clamp(Math.floor(t2 - FIT_MARGIN), 0, env2.docH);
  const y1 = clamp(Math.ceil(b2 + FIT_MARGIN), y0 + 1, Math.min(env2.docH, y0 + MAX_HEIGHT));
  pr.clip = { x: 0, y: y0, width: Math.max(1, env2.vw), height: Math.max(1, y1 - y0) };
  pr.notes.push(`確かめた所が縦に散らばっていたので、全部が入る範囲（縦 ${y1 - y0}px）を撮った`);
  return env2;
}

async function measure(pr: Prepared, page: Page, sm: ShotMarks, isMain: boolean, env: PrepareResult): Promise<void> {
  const mine = marksOf(page, sm, isMain);
  pr.dpr = env.dpr;
  // 位置は、撮る画像の座標（全体なら文書の頭から、範囲を決めたならその範囲の左上から、見えている範囲なら画面の左上から）
  const c = pr.clip;
  const ox = c ? env.sx - c.x : pr.full ? env.sx : 0, oy = c ? env.sy - c.y : pr.full ? env.sy : 0;
  const inShot = (r: Rect) => c
    ? r.x + ox + r.w > 0 && r.y + oy + r.h > 0 && r.x + ox < c.width && r.y + oy < c.height
    : pr.full || (r.x + r.w > 0 && r.y + r.h > 0 && r.x < env.vw && r.y < env.vh);
  const { infos, valueMarks, found } = await locate(page, mine);
  const byKey = new Map<string, FramePlan>();
  const addFrame = (rects: Rect[], line: { text: string; fail: boolean }, sub?: string[]) => {
    const key = rects.map((r) => `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`).join("|");
    const f = byKey.get(key);
    if (f) { f.lines.push(line); if (sub && !f.sub) f.sub = sub; return; }
    const nf: FramePlan = { rects, lines: [line], sub };
    byKey.set(key, nf);
    pr.frames.push(nf);
  };
  const lineOf = (m: Mark) => ({ text: m.ok ? `期待結果：${m.expect}` : `期待結果：${m.expect}／実行結果：${m.actual ?? "期待と違った"}`, fail: !m.ok });
  const optionsLine = (o?: { texts: string[]; selected: string[] }) => o
    ? [`選択肢：${o.texts.length ? o.texts.map((t) => cut(t, 30) || "（空）").slice(0, 40).join("／") : "（無い）"}${o.texts.length > 40 ? ` ほか（全${o.texts.length}件）` : ""}`,
      ...(o.selected.length ? [`選んでいる値：${o.selected.map((t) => cut(t, 30) || "（空）").join("／")}`] : [])]
    : undefined;
  for (const m of mine) {
    const t = m.target;
    const bandOf = (tag?: string) => pr.band.push({ text: `${lineOf(m).text}${tag ? `（${tag}）` : ""}`, kind: m.ok ? "check" : "fail" });
    if (t.kind === "locator") {
      if (t.page !== page) { bandOf("別の画面で確認"); continue; }
      const info = infos.get(m);
      const rects = (info?.rects ?? []).filter((r): r is Rect => !!r).filter(inShot).map((r) => ({ x: r.x + ox, y: r.y + oy, w: r.w, h: r.h }));
      if (rects.length) { addFrame(rects, lineOf(m), optionsLine(info?.options)); continue; }
      if (!m.ok) bandOf();
      else if (t.negativeExistence) bandOf("画面に無いことを確認");
      else if ((info?.rects ?? []).some((r) => r && !inShot(r))) bandOf("撮った範囲の外");
      else bandOf("撮影の前の画面で確認");
      const o = optionsLine(info?.options);
      if (o) o.forEach((s) => pr.band.push({ text: `　${s}`, kind: "meta" }));
      continue;
    }
    if (t.kind === "page") { bandOf(t.what === "URL" ? "URL で確認" : "画面の題で確認"); continue; }
    const i = valueMarks.indexOf(m as never);
    const hit = i >= 0 ? found[i] : null;
    if (hit && inShot(hit.rect)) { addFrame([{ x: hit.rect.x + ox, y: hit.rect.y + oy, w: hit.rect.w, h: hit.rect.h }], lineOf(m), optionsLine(hit.options)); continue; }
    // 開いていた画面の URL は、この画像の URL と同じなら書かない（下の「画面の URL」と重ねない）
    const shotUrl = urlText(safe(() => page.url()));
    bandOf((t.how ?? "読み取った値で確認").replace(`（開いていた画面：${shotUrl}）`, ""));
  }
  if (isMain) {
    for (const d of sm.dialogs) pr.band.unshift({ text: dialogLine(d), kind: "dialog" });
    if (!sm.marks.length && sm.sceneText) pr.band.unshift({ text: cut(sm.sceneText, 400), kind: "scene" });
  }
  pr.band.push({ text: `画面の URL：${cut(urlText(safe(() => page.url())), 300)}`, kind: "meta" });
}

/** 撮ったら必ず呼ぶ。画面を元に戻し、画像に印を重ねて書き直す。失敗しても投げない（理由を返す） */
export async function finishShot(pr: Prepared, file: string | undefined, format: "png" | "jpeg"): Promise<string | undefined> {
  if (!pr.restored) {
    pr.restored = true;
    await withTimeout(pr.page.evaluate(restoreInPage), 5000);
  }
  if (!file || (!pr.frames.length && !pr.band.length)) return pr.notes.join("／") || undefined;
  try {
    await compose(pr, file, format);
    return pr.notes.join("／") || undefined;
  } catch (e) {
    return [...pr.notes, `画像に印を書けなかった（${(e as Error).message.split("\n")[0].slice(0, 120)}）`].join("／");
  }
}

async function compose(pr: Prepared, file: string, format: "png" | "jpeg"): Promise<void> {
  const browser = pr.page.context().browser();
  if (!browser) throw new Error("ブラウザを取れない");
  const buf = fs.readFileSync(file);
  const ctx = await browser.newContext({ deviceScaleFactor: pr.dpr, viewport: { width: 800, height: 600 }, locale: "ja-JP" });
  try {
    const hp = await ctx.newPage();
    const size = await hp.evaluate(renderComposite, {
      src: `data:image/${format};base64,${buf.toString("base64")}`, dpr: pr.dpr, frames: pr.frames, band: pr.band,
    });
    await hp.setViewportSize({ width: Math.ceil(size.w), height: Math.min(Math.ceil(size.h), 4000) });
    const out = await hp.screenshot({ fullPage: true, type: format, quality: format === "jpeg" ? 80 : undefined, timeout: 30_000 });
    fs.writeFileSync(file, out);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export { valueText };
