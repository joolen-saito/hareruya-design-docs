/**
 * 保守用（ケースではない）。2026-12-11。
 *
 * 管理者の居ない利用者のトークンを作るシード（A06-02 016・A07-03 008・A07-04 003。依頼者 12/11「すべておすすめで」で消してよいの一覧に載せた）は、
 * 実行の印つきの管理者「A07削除用…」を登録し、トークンを受け取ってから、その管理者だけを削除する。
 * 12/11 04:12〜04:49 の回は、削除のときにメンバー一覧が重く時間切れになり、登録した管理者が消えずに残った。
 * その残った E2E の管理者だけを、シードと同じ削除（メンバーを削除する）で片付ける。人のメンバーには触らない。
 * 対象は DB を読んで決める（名前が「A07削除用」で始まり、ログインIDが「a07_」で始まり、12/11 0時以降に登録した行。参照だけ）。
 *
 * 流し方: E2E_MAINT_APPLY=1 で削除する（無ければ、対象を表示するだけ）。
 *   npx playwright test -c tools/maint/playwright.config.ts tools/maint/remove_leftover_ghost_admins.maint.ts
 */
import { expect, test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { query } from "../../lib/db";
import { loginAdmin } from "../../lib/session";
import { メンバーを削除する } from "../../pages/admin/m05_20_standby";

const 対象 = (): { id: string; name: string }[] => query(
  `select id::text as id, name from dtb_member
    where name like 'A07削除用%' and login_id like 'a07\\_%' and create_date >= '2026-12-11 00:00:00+09' order by id`,
).map((r) => ({ id: String(r.id), name: String(r.name) }));

test("消えずに残った E2E の削除用の管理者を片付ける", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  const apply = process.env.E2E_MAINT_APPLY === "1";
  const 前 = 対象();
  console.log(`対象: ${前.length} 人 ${前.map((r) => `${r.id} ${r.name}`).join(" / ")}`);
  if (!apply || 前.length === 0) return;
  await loginAdmin(page, SETUP_ADMIN);
  for (const r of 前) {
    await メンバーを削除する(page, r.id);
    console.log(`削除した: ${r.id} ${r.name}`);
  }
  expect(対象(), "片付けたあとに残った削除用の管理者").toEqual([]);
});
