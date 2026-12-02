#!/usr/bin/env node
// 関数どうしの呼び出しをたどって、seeds/<機能>.ts が「DB が無いと必ず止まる」関数に届くかを調べる。
//   node tools/db_reach_fn.mjs  → 「シードID<TAB>要DB／DB不要<TAB>経路（defineSeed ごと）」
// 要DB の関数 = lib/db.ts の query・count・execPsqlRetry・lib/db_write.ts・lib/pg_conn.ts の関数、またはそれを呼ぶ関数。
// ただし `available`（DB があるか）を見て分岐している関数は、DB が無くても進むもの（弱い確かめ）として辿らない。
// 見て分岐していても `!available` で throw するものは要DB。 case.ts は DB確認ケース用の入口なので辿らない（db/ はシードも使うので辿る）。
import ts from "typescript"; import path from "node:path"; import fs from "node:fs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const cfg = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, root);
const prog = ts.createProgram(parsed.fileNames, parsed.options); const chk = prog.getTypeChecker();
const rel = f => path.relative(root, f);
const isRoot = f => ["lib/db.ts", "lib/db_write.ts", "lib/pg_conn.ts"].includes(rel(f));
const skipFile = f => rel(f) === "lib/case.ts";
const fnOf = new Map(); // symbol -> {name,file,node}
const decls = [];
for (const sf of prog.getSourceFiles()) { if (sf.isDeclarationFile || sf.fileName.includes("node_modules")) continue;
  const v = n => { let name = null, body = null;
    if (ts.isFunctionDeclaration(n) && n.name && n.body) { name = n.name; body = n; }
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) { name = n.name; body = n.initializer; }
    else if (ts.isMethodDeclaration(n) && n.body && n.name && ts.isIdentifier(n.name)) { name = n.name; body = n; }
    if (!name && (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isCallExpression(n.parent) && /^(defineSeed|defineSeeds)$/.test(n.parent.expression.getText()) && n.parent.arguments[0]) {
      const a0 = n.parent.arguments[0]; const lit = ts.isStringLiteralLike(a0) ? a0.text : "DYN:" + path.basename(sf.fileName, ".ts") + ":" + a0.getText().slice(0, 40);
      const opt = n.parent.arguments[1]; const needs = opt && ts.isObjectLiteralExpression(opt) ? [...opt.getText().matchAll(/"(S-[^"]+)"/g)].map(m => m[1]) : [];
      const sym = { seedId: lit }; const d = { name: lit, file: sf.fileName, node: n, sym, seed: lit, needs }; fnOf.set(sym, d); decls.push(d); }
    if (name) { const sym = chk.getSymbolAtLocation(name); if (sym) { const d = { name: name.text, file: sf.fileName, node: body, sym }; fnOf.set(sym, d); decls.push(d); } }
    ts.forEachChild(n, v); }; v(sf); }
const info = d => { if (d.info) return d.info; const callees = new Set(); let usesAvail = false, throwsOnNoDb = false;
  const v = n => { if (ts.isCallExpression(n)) { let s = chk.getSymbolAtLocation(ts.isPropertyAccessExpression(n.expression) ? n.expression.name : n.expression);
      if (s && (s.flags & ts.SymbolFlags.Alias)) s = chk.getAliasedSymbol(s); if (s) callees.add(s); }
    if (ts.isIdentifier(n)) { let q = chk.getSymbolAtLocation(n); if (q && (q.flags & ts.SymbolFlags.Alias)) q = chk.getAliasedSymbol(q);
      if (q && q.name === "available" && q.declarations?.some(x => isRoot(x.getSourceFile().fileName))) usesAvail = true; }
    if (ts.isThrowStatement(n)) { let p = n.parent; while (p && p !== d.node) { if (ts.isIfStatement(p) && /![dD]?b?[aA]vailable|available\s*===?\s*false|DB_MODE\s*===?\s*"none"/.test(p.expression.getText())) throwsOnNoDb = true; p = p.parent; } }
    ts.forEachChild(n, v); }; ts.forEachChild(d.node, v); return (d.info = { callees, usesAvail, throwsOnNoDb }); };
const memo = new Map();
const hard = (d, stack = []) => { if (memo.has(d)) return memo.get(d); if (stack.includes(d)) return null; if (isRoot(d.file)) { memo.set(d, [d.name]); return [d.name]; }
  if (skipFile(d.file)) { memo.set(d, null); return null; }
  const i = info(d); if (i.usesAvail && !i.throwsOnNoDb) { memo.set(d, null); return null; }
  for (const s of i.callees) { const c = fnOf.get(s); if (!c) continue; const r = hard(c, [...stack, d]); if (r) { const p = [d.name, ...r]; memo.set(d, p); return p; } }
  memo.set(d, null); return null; };
// seeds/*.ts の中の関数、およびファイル直下の呼び出しから届くか
for (const sf of prog.getSourceFiles().filter(f => rel(f.fileName).startsWith("seeds" + path.sep)).sort((a, b) => a.fileName.localeCompare(b.fileName))) {
  for (const d of decls.filter(d => d.file === sf.fileName && d.seed)) { const r = hard(d);
    console.log(d.seed + "\t" + (r ? "要DB" : "DB不要") + "\t" + (r ? r.slice(0, 6).join(" > ") : "") + "\t" + d.needs.join(",")); } }
