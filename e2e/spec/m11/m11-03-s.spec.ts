/**
 * M11-03 権限管理 の 010・011（-s。2026-12-01）。正本: cases/M11-03_test_cases.tsv
 * 依頼者決定（判断待ち7番）: 権限URLのマスターを全部置き換える手順は省く。010 の「試験新規権限」は実行の印つきの名前で足し（足すだけ・開発環境に残る）、
 * 011 の複製元「TC東京社員」は E2E が足した権限に読み替える（seeds/m11-03-s.ts）。
 * 権限管理画面の「登録」は押さない。権限管理画面への POST は、ケースの中で必ず止める（止めた回数が0であることも確かめる）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 権限の全行, 権限の行 } from "../../db/m11_03_s";
import { チェック状態, 権限のマスターに足す, 権限のマスターを開く, 権限の行の名前一覧, 権限の行がある, 権限管理の登録を止める, 権限管理を開く, 複製を押す, 複製の結果 } from "../../pages/admin/m11_03_s_authority";
import { M1103Sのアカウント, 新規権限の名前, 複製元の名前 } from "../../seeds/m11-03-s";
import "../../seeds/m11-03-s";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

caseTest("IT-M11-03-010", async ({ page, step, expected }) => {
  const 止めた = await 権限管理の登録を止める(page.context());
  await loginAdmin(page, M1103Sのアカウント("S-M11-03-MATRIX-010"));
  supplement(`権限URLのマスターの置き換えは省いた。権限名「試験新規権限」は、実行の印を付けた「${新規権限の名前}」として足した（足すだけ。開発環境に残る）。権限管理画面の「登録」は押さない（登録の送信は止める）`);
  let 前: 権限の行[] = [];
  let 振った番号 = "";
  let 後: 権限の行[] = [];
  let 行名: string[] = [];
  let あった = false;
  await step(1, async () => {
    const m = await 権限のマスターを開く(page);
    前 = 権限の全行();
    note(`権限のマスターの行 ${m.行数} 行・追加用の空の行 ${m.空の行がある ? "あり" : "なし"}。足す前の権限 ${前.length} 件を DB で控えた`);
  });
  await step(2, async () => {
    振った番号 = await 権限のマスターに足す(page, 新規権限の名前);
    note(`権限「${新規権限の名前}」を権限のマスターに足した（権限ID ${振った番号}）`);
  });
  await step(3, async () => {
    await 権限管理を開く(page);
    行名 = await 権限の行の名前一覧(page);
    あった = await 権限の行がある(page, 新規権限の名前);
    後 = 権限の全行();
    note(`権限管理の表の行 ${行名.length} 行`);
  });
  await expected(async () => {
    expect.soft(あった, `権限管理のマトリックスに「${新規権限の名前}」の行が追加された`).toBe(true);
    expect.soft(行名.filter((n) => n === 新規権限の名前).length, "追加された行が1行").toBe(1);
    const 変わった = 前.filter((b) => !後.some((a) => a.id === b.id && a.名前 === b.名前));
    expect.soft(変わった.map((r) => `${r.id}:${r.名前}`), "ほかの権限の行（ID・名前）が変わっていない（DB の足す前後の比較）").toEqual([]);
    expect.soft(後.some((a) => a.id === 振った番号 && a.名前 === 新規権限の名前), "DB の権限のマスターに足した権限がある").toBe(true);
    expect.soft(止めた.回数(), "権限管理画面の登録の送信を止めた回数（登録は押していない）").toBe(0);
  });
});

caseTest("IT-M11-03-011", async ({ page, step, expected }) => {
  const 止めた = await 権限管理の登録を止める(page.context());
  await loginAdmin(page, M1103Sのアカウント("S-M11-03-COPY-011"));
  supplement(`複製元「TC東京社員」は、E2E が足した権限「${複製元の名前}」に読み替えた。権限URLのマスターの置き換えは省いた。権限管理画面の「登録」は押さない（登録の送信は止める）`);
  let 元の状態: boolean[] = [];
  let r!: 複製の結果;
  await step(1, async () => {
    await 権限管理を開く(page);
    元の状態 = await チェック状態(page, 複製元の名前);
    note(`複製元の行のチェック欄 ${元の状態.length} 個（チェック済み ${元の状態.filter(Boolean).length} 個）`);
  });
  await step(2, async () => { r = await 複製を押す(page, 複製元の名前); note(`複製を押した。行 ${r.行数の前} → ${r.行数の後}`); });
  await expected(async () => {
    expect.soft(r.複製行がある, "複製行（権限名の入力欄を持つ行）が追加された").toBe(true);
    expect.soft(r.行数の後 - r.行数の前, "表の行が1行増えた").toBe(1);
    expect.soft(r.名前の欄がある && r.名前の欄が入力できる, "権限名を入力できる").toBe(true);
    expect.soft(r.名前の欄が空, "権限名の欄が空").toBe(true);
    expect.soft(元の状態.length > 0 && JSON.stringify(r.チェック状態) === JSON.stringify(元の状態), "複製行のチェック状態が複製元の行と同じ").toBe(true);
    expect.soft(元の状態.includes(false) && 元の状態.includes(true), "（補い）複製元はチェックが付いた欄と外れた欄が混在している").toBe(true);
    expect.soft(止めた.回数(), "権限管理画面の登録の送信を止めた回数（登録は押していない）").toBe(0);
  });
});
