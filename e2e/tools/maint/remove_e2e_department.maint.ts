/**
 * 前の回の E2E が残した部門を、管理画面の部門登録の画面から1件だけ削除する（依頼者決定 2026-12-07「3-aはおすすめ」・判断待ち26番）。
 * 消してよいのは下の表に載せた部門だけ。消す前に DB で、部門名・部門コードが表のとおりで、商品規格・店頭買取から参照されていないことを確かめる。
 * 部門の削除はアプリがスマレジの部門も消す（E2E が部門を作ったときにできたもの）。
 * 流し方（e2e/ で）: npx playwright test -c tools/maint/playwright.config.ts tools/maint/remove_e2e_department.maint.ts
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { query } from "../../lib/db";
import { withAdminSession } from "../../lib/session";
import { DepartmentPage } from "../../pages/admin/m03_18_department";

/** 消してよい部門（部門ID・名前・コード。M03-18 022 の前の回が名前「編集前部門-022」で作り、コードを 129 に更新したまま残ったもの） */
const 消してよい部門 = [{ 部門ID: "376", 部門名: "編集前部門-022", 部門コード: "129" }];

const 参照の表 = ["dtb_product_class", "dtb_otc_buy_order_detail", "dtb_otc_buy_order_indivisual_input_product", "dtb_otc_buy_order_summary"];

test("前の回の E2E が残した部門を画面から消す", async ({ browser }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const departments = new DepartmentPage(page);
    for (const d of 消してよい部門) {
      const rows = query(`select name, code from mtb_section where id = $1`, [d.部門ID]) as { name: string; code: string }[];
      if (rows.length === 0) { console.log(`残っていなかった\t${d.部門ID}`); continue; }
      if (rows[0].name !== d.部門名 || String(rows[0].code) !== d.部門コード) throw new Error(`部門 ${d.部門ID} の名前・コードが表と違う（${rows[0].name}・${rows[0].code}）。消さない`);
      for (const t of 参照の表) {
        const n = Number((query(`select count(*) as n from ${t} where section_id = $1`, [d.部門ID])[0] as { n: string }).n);
        if (n > 0) throw new Error(`部門 ${d.部門ID} は ${t} から ${n} 件参照されている。消さない`);
      }
      await departments.openNew();
      await departments.deleteRow(departments.rowById(d.部門ID), `部門「${d.部門名}」（ID ${d.部門ID}）の削除`);
      const after = query(`select count(*) as n from mtb_section where id = $1`, [d.部門ID])[0] as { n: string };
      if (Number(after.n) !== 0) throw new Error(`部門 ${d.部門ID} が DB に残っている`);
      console.log(`消した\t${d.部門ID}\t${d.部門名}\t${d.部門コード}`);
    }
  });
});
