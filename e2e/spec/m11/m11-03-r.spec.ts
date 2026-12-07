/**
 * M11-03 権限管理（追加分: 021・022。左ナビの第2・第3階層）。正本: cases/M11-03_test_cases.tsv
 * E2E が足した試験用の権限グループ（拒否URLだけを DB で足したもの。seeds/m11-03-r.ts）で作った管理者でログインして確かめる。
 * 依頼者決定 2026-12-07「3-aはおすすめ」（判断待ち27番）: 正本の項目「商品管理閲覧」「商品登録・編集」はアプリの左ナビにも設計書にも無いので、
 * 実在する項目（「棚番号登録/編集」「グッズ商品CSV登録」）と、その画面の URL を拒否URLにして読み替える。
 * 空振りの通過にしないため、拒否の無い管理者（シードを作る管理者）でもその項目が左ナビに出ることを、同じ手順の中で読んで比べる。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { SETUP_ADMIN } from "../../config/env";
import { loginAdmin, withAdminSession } from "../../lib/session";
import { 第1階層を開いて第2階層を読む } from "../../pages/m11_03_r_nav";
import { M1103のアカウント } from "../../seeds/m11-03";
import { 読み替えた項目 } from "../../seeds/m11-03-r";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

function 左ナビに出ない(seedId: keyof typeof 読み替えた項目, 階層: "第2階層" | "第3階層"): (c: Parameters<Parameters<typeof caseTest>[1]>[0]) => Promise<void> {
  const v = 読み替えた項目[seedId];
  return async ({ page, browser, step, expected }) => {
    let r: Awaited<ReturnType<typeof 第1階層を開いて第2階層を読む>> | null = null;
    let 拒否なし: Awaited<ReturnType<typeof 第1階層を開いて第2階層を読む>> | null = null;
    await step(1, async () => { await loginAdmin(page, M1103のアカウント(seedId)); });
    await step(2, async () => { r = await 第1階層を開いて第2階層を読む(page, "商品管理"); });
    await step(3, async () => {
      note(`「商品管理」の下の第2階層: ${r!.第2階層.join("、")}・第3階層: ${r!.第3階層.join("、")}`);
      await withAdminSession(browser, SETUP_ADMIN, async (p) => { 拒否なし = await 第1階層を開いて第2階層を読む(p, "商品管理"); });
      note(`比べるため、拒否URLの無い管理者（シードを作る管理者）でも「商品管理」を開いた: 第2階層 ${拒否なし!.第2階層.length} 件・第3階層 ${拒否なし!.第3階層.length} 件`);
    });
    await expected(async () => {
      supplement(`正本の${階層}「${v.正本の項目}」（拒否URL「${v.正本の拒否URL}」）はアプリの左ナビにも設計書にも無いので、実在する${階層}「${v.項目}」と、その画面の URL「${v.拒否URL}」を拒否URLにして読み替えた（依頼者決定 2026-12-07・判断待ち27番）。この URL で始まる左ナビの項目はほかに無い`);
      supplement("空振りの通過にしないため、拒否URLの無い管理者（シードを作る管理者）でその項目が左ナビに出ることを、手順3で読んで比べた（正本の手順の外）");
      const 対象 = (x: typeof r) => (階層 === "第2階層" ? x!.第2階層 : x!.第3階層);
      expect.soft(対象(拒否なし).includes(v.項目), `拒否URLの無い管理者では${階層}「${v.項目}」が左ナビに表示される（比べる元）`).toBe(true);
      expect.soft(r!.見出しがある, "左ナビに「商品管理」の見出しが表示されている（拒否URLが完全一致なので消えない）").toBe(true);
      expect.soft(対象(r).includes(v.項目), `拒否URL「${v.拒否URL}」に完全一致する${階層}「${v.項目}」が左ナビゲーションに表示されない（表示されている＝true）`).toBe(false);
    });
  };
}
caseTest("IT-M11-03-021", 左ナビに出ない("S-M11-03-NAV-021", "第2階層"));
caseTest("IT-M11-03-022", 左ナビに出ない("S-M11-03-NAV-022", "第3階層"));
