/**
 * 前の回の E2E が残した部門を、管理画面の部門登録の画面から削除する（依頼者決定 2026-12-07「3-aはおすすめ」・判断待ち26番で1件、2026-12-11「すべてよい」で残りの「編集前部門-○○○」15件）。
 * 消してよいのは下の表に載せた部門だけ。消す前に DB で、部門名・部門コードが表のとおりで、商品規格・店頭買取から参照されていないことを確かめる。
 * 部門の削除はアプリがスマレジの部門も消す（E2E が部門を作ったときにできたもの）。
 * 流し方（e2e/ で）: npx playwright test -c tools/maint/playwright.config.ts tools/maint/remove_e2e_department.maint.ts
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { query } from "../../lib/db";
import { withAdminSession } from "../../lib/session";
import { DepartmentPage } from "../../pages/admin/m03_18_department";

/**
 * 消してよい部門（部門ID・名前・コード）。M03-18 のシードがシード表の決め打ちの名前「編集前部門-○○○」で作り、前の回が消さずに残したもの。
 * 12/07: 376（「編集前部門-022」・コード129）を消した。12/11: DB を読んで、名前がシード表の値どおりで参照0件の15件を載せた（6804 は 376 を消したあとの回が作り直したもの）。
 */
const 消してよい部門 = [
  { 部門ID: "376", 部門名: "編集前部門-022", 部門コード: "129" },
  { 部門ID: "369", 部門名: "編集前部門-003", 部門コード: "62" },
  { 部門ID: "370", 部門名: "編集前部門-005", 部門コード: "64" },
  { 部門ID: "375", 部門名: "編集前部門-020", 部門コード: "79" },
  { 部門ID: "377", 部門名: "編集前部門-023", 部門コード: "82" },
  { 部門ID: "402", 部門名: "編集前部門-028", 部門コード: "87" },
  { 部門ID: "405", 部門名: "編集前部門-031", 部門コード: "90" },
  { 部門ID: "407", 部門名: "編集前部門-002", 部門コード: "61" },
  { 部門ID: "408", 部門名: "編集前部門-004", 部門コード: "63" },
  { 部門ID: "409", 部門名: "編集前部門-024", 部門コード: "83" },
  { 部門ID: "436", 部門名: "編集前部門-017", 部門コード: "76" },
  { 部門ID: "437", 部門名: "編集前部門-027", 部門コード: "86" },
  { 部門ID: "439", 部門名: "編集前部門-030", 部門コード: "89" },
  { 部門ID: "468", 部門名: "編集前部門-032", 部門コード: "91" },
  { 部門ID: "469", 部門名: "編集前部門-033", 部門コード: "92" },
  { 部門ID: "6804", 部門名: "編集前部門-022", 部門コード: "129" },
];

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
