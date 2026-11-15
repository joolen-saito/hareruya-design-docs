// 確かめの式から「値の出どころ」を決める部品（lib/annotate_text.ts の originOf）の確かめ。Playwright・DB・アプリには繋がない。
// 使い方: node tools/origin_check.mjs   （期待と違うものがあれば終了コード 1）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "origin_check_"));
const libOut = path.join(root, "lib");
fs.mkdirSync(libOut, { recursive: true });
const src = fs.readFileSync(path.join(here, "../lib/annotate_text.ts"), "utf8");
fs.writeFileSync(path.join(libOut, "annotate_text.cjs"), ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } }).outputText);
const { originOf } = require(path.join(libOut, "annotate_text.cjs"));

// DB を読む関数（db/ の下のファイル）
fs.mkdirSync(path.join(root, "db"));
fs.writeFileSync(path.join(root, "db/q.ts"), "export async function カラー一覧(id: number) { return [] as string[]; }\nexport async function 行(id: number) { return { カラー: [] as string[], 件数: 0 }; }\n");

// [名前, 確かめの式のまわりの spec の文, 期待する出どころ, 期待する読む関数]
const cases = [
  ["展開+sort", "const r = await 行(1);\n  expect([...r.カラー].sort(), 'x').toEqual(['a']);", "DB", "行"],
  ["展開+map+sort", "const r = await 行(1);\n  expect([...r.カラー].map((c) => c.trim()).sort(), 'x').toEqual(['a']);", "DB", "行"],
  ["展開した関数の戻り", "expect([...(await カラー一覧(1))].sort(), 'x').toEqual(['a']);", "DB", "カラー一覧"],
  ["Array.from+sort", "const r = await 行(1);\n  expect(Array.from(r.カラー).sort(), 'x').toEqual(['a']);", "DB", "行"],
  ["slice+sort", "const r = await 行(1);\n  expect(r.カラー.slice().sort(), 'x').toEqual(['a']);", "DB", "行"],
  ["展開+join", "const r = await 行(1);\n  expect([...r.カラー].join(','), 'x').toBe('a');", "DB", "行"],
  ["展開しない（従来）", "const r = await 行(1);\n  expect(r.件数, 'x').toBe(1);", "DB", "行"],
  ["別の変数経由の展開", "const r = await 行(1);\n  const cs = [...r.カラー].sort();\n  expect(cs, 'x').toEqual(['a']);", "DB", "行"],
  ["URL（展開あり）", "const parts = [...new URL(page.url()).pathname.split('/')];\n  expect(parts, 'x').toContain('a');", "URL", undefined],
  ["画面の値は DB にしない（展開あり）", "const t = [...(await page.locator('.a').allInnerTexts())].sort();\n  expect(t, 'x').toEqual(['a']);", undefined, undefined],
  ["画面の値（展開なし）", "const t = await page.locator('.a').inputValue();\n  expect(t, 'x').toBe('a');", undefined, undefined],
];

let ng = 0;
for (const c of cases) {
  const [name, body, origin, fn] = c;
  // 部品がファイルの中身を覚えるので、確かめごとに別のファイルにする
  const spec = path.join(root, `x${cases.indexOf(c)}.spec.ts`);
  const head = "import { test, expect } from '@playwright/test';\nimport { カラー一覧, 行 } from './db/q';\n\ntest('t', async ({ page }) => {\n  ";
  const text = `${head}${body}\n});\n`;
  fs.writeFileSync(spec, text);
  const lines = text.split("\n");
  const line = lines.findIndex((l) => /expect\(/.test(l) && !l.startsWith("import")) + 1;
  // 実際のスタックは、照合の呼び出し（.toEqual など）の位置を指す
  const col = lines[line - 1].lastIndexOf(").to") + 2;
  if (process.env.DBG) console.log(JSON.stringify({ spec, line, col }), lines[line - 1]);
  const got = originOf(`Error\n    at ${spec}:${line}:${col}`, "x");
  const ok = got.origin === origin && (fn === undefined || got.fn === fn);
  if (!ok) ng++;
  console.log(`${ok ? "OK" : "NG"}  ${name}: 出どころ=${got.origin ?? "(なし)"} 関数=${got.fn ?? "-"}（期待 ${origin ?? "(なし)"} ${fn ?? "-"}）`);
}
if (!process.env.DBG) fs.rmSync(root, { recursive: true, force: true }); else console.log(root);
if (ng) { console.error(`${ng} 件が期待と違う`); process.exit(1); }
console.log("すべて期待どおり");
