#!/usr/bin/env node
// （case.ts と db/ は、DB確認のケース専用なので辿らない）seeds/*.ts ごとに、import をたどって lib/db.ts（DB を読む・書く）に届くかを調べる。  node tools/db_reach.mjs  → 「spec<TAB>届く/届かない<TAB>経路」
import fs from "node:fs"; import path from "node:path"; import ts from "typescript";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DB = ["lib/db.ts", "lib/db_write.ts", "lib/pg_conn.ts"].map(f => path.join(root, f));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? (e.name === "node_modules" ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const resolve = (from, spec) => { if (!spec.startsWith(".")) return null; const b = path.resolve(path.dirname(from), spec.replace(/\.js$/, ""));
  for (const c of [b + ".ts", path.join(b, "index.ts")]) if (fs.existsSync(c) && c !== path.join(root, "lib/case.ts") && !c.startsWith(path.join(root, "db") + path.sep)) return c; return null; };
const imps = new Map();
const imports = f => { if (imps.has(f)) return imps.get(f); const sf = ts.createSourceFile(f, fs.readFileSync(f, "utf-8"), ts.ScriptTarget.Latest, true); const out = [];
  const v = n => { if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) { const r = resolve(f, n.moduleSpecifier.text); if (r) out.push(r); }
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) { const r = resolve(f, n.arguments[0].text); if (r) out.push(r); } ts.forEachChild(n, v); };
  v(sf); imps.set(f, out); return out; };
const reach = (start) => { const prev = new Map([[start, null]]); const q = [start];
  while (q.length) { const f = q.shift(); if (DB.includes(f)) { const p = []; for (let x = f; x; x = prev.get(x)) p.unshift(path.relative(root, x)); return p; }
    for (const g of imports(f)) if (!prev.has(g)) { prev.set(g, f); q.push(g); } } return null; };
for (const s of walk(path.join(root, "seeds")).filter(f => f.endsWith(".ts")).sort()) { const p = reach(s);
  console.log(path.relative(root, s) + "\t" + (p ? "届く" : "届かない") + "\t" + (p ? p.slice(1).join(" > ") : "")); }
