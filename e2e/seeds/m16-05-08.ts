/**
 * M16-05 販売割引率一覧・M16-08 買取減額率一覧 のシード（2026-11-16 追加）。正本: cases/M16-05_seed_data.tsv・M16-08_seed_data.tsv
 *
 * 読み替え:
 * - 割引率・減額率と組別の率は、画面に登録の手段が無いので、名称に実行の印を付けた行をDBで足す（db/m16_discount_write.ts）。
 *   シード表の固定のID（1605xxxxx・1608xxxxx）は使わず、振られた番号にする。
 * - 「この2件だけ」「カード状態は4件だけ」は、共有のマスタのほかの行を消さず、足した行を名称で探して確かめる形に読み替える。
 * - ケースの終わりに、足した行と組別の率を消す（lib/shared_restore.ts）。共有のマスタに行が増えている間ほかの回とぶつかるので、一人で流す（config/solo_cases.tsv）。
 * - カード状態はマスタで、画面からもDBからも変えない（シード S-M16-05-CARD-CONDITIONS は今の状態を確かめるだけ）。
 */
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { Account } from "../lib/session";
import { defineSeed } from "./current_seed";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { カード状態ID, 率の行を足す, 率の行を消す, 残っている行の数, 種類, 足す行 } from "../db/m16_discount_write";

export const M1605_ADMIN: Account = { loginId: "m1605_admin", password: "Passw0rd!M1605" };
export const M1608_ADMIN: Account = { loginId: "m1608_admin", password: "Passw0rd!M1608" };

defineSeed("S-M16-05-ADM", async ({ browser }) => { await ensureM05Admin(browser, { 名前: "M16-05試験管理者", account: M1605_ADMIN, メール: "m1605_admin@example.test" }); });
defineSeed("S-M16-08-ADM", async ({ browser }) => { await ensureM05Admin(browser, { 名前: "M16-08試験管理者", account: M1608_ADMIN, メール: "m1608_admin@example.test" }); });
defineSeed("S-M16-05-CARD-CONDITIONS", async ({ seed }) => {
  const ids = ["NM", "SP", "MP", "HP"].map((c) => カード状態ID(c));
  if (JSON.stringify(ids) !== JSON.stringify(["1", "2", "3", "4"])) throw new Error(`${seed.シードID}: カード状態のIDが NM=1・SP=2・MP=3・HP=4 になっていない（${ids.join("・")}）。共有のマスタなので書き換えない`);
  reportSeedIssue(seed.シードID, "カード状態は共有のマスタで、書き換えない。NM=1・SP=2・MP=3・HP=4 であることを確かめただけ（ほかのカード状態があっても消さない）");
});

/** ケースが行を探す名称（実行の印つき） */
export const 名称 = (s: string) => rc(s);
const 率 = (nm: string, sp: string, mp: string | null, hp: string, ot?: string): Record<string, string> => {
  const r: Record<string, string> = { NM: nm, SP: sp, HP: hp };
  if (mp !== null) r.MP = mp;
  if (ot !== undefined) r.OT = ot;
  return r;
};

function 足すシード(k: 種類, seedId: string, needs: string[], 行: () => 足す行[]): void {
  defineSeed(seedId, { needs }, async ({ seed }) => {
    const ids: string[] = [];
    registerRestore(`${k}の試験の行（${seedId}）`, { 名称: 行().map((x) => x.名称) },
      async () => { 率の行を消す(k, `${seedId}: ケースの終わりに${k}の試験の行を消す`, ids); },
      async () => 残っている行の数(k, ids) === 0, { 足した印つきの行: true });
    ids.push(...率の行を足す(k, `${seedId}: ${k}の試験の行を足す`, 行()));
    reportSeedIssue(seed.シードID, `${k}の行（名称は実行の印つき）と組別の率を、画面に登録の手段が無いためDBで足した（番号は振られた値）。共有のマスタのほかの行は消さない（「この件数だけ」は読み替え）。ケースの終わりに消す`);
  });
}

// ---- M16-05 販売割引率 ----
const 販売 = ["S-M16-05-ADM", "S-M16-05-CARD-CONDITIONS"];
足すシード("販売割引率", "S-M16-05-LIST-001", 販売, () => [
  { 名称: 名称("M1605-001-A"), 率: 率("5.25", "12.34", "56.78", "99.99") },
  { 名称: 名称("M1605-001-B"), 率: 率("0.15", "1.25", "2.35", "3.75") },
]);
足すシード("販売割引率", "S-M16-05-NOCTRL-003", 販売, () => ["A", "B", "C"].map((s) => ({ 名称: 名称(`M1605-003-${s}`), 率: 率("10.11", "20.22", "30.33", "40.44") })));
足すシード("販売割引率", "S-M16-05-MISSING-004", 販売, () => [{ 名称: 名称("M1605-004-A"), 率: 率("10.11", "20.22", null, "40.44") }]);
足すシード("販売割引率", "S-M16-05-READONLY-006", 販売, () => [
  { 名称: 名称("M1605-006-A"), 率: 率("5.25", "12.34", "56.78", "99.99") },
  { 名称: 名称("M1605-006-B"), 率: 率("0.15", "1.25", "2.35", "3.75") },
]);
足すシード("販売割引率", "S-M16-05-ORDER-007", 販売, () => [
  { 名称: 名称("M1605-007-A"), 率: 率("40.44", "30.33", "20.22", "10.11") },
  { 名称: 名称("M1605-007-B"), 率: 率("9.99", "70.07", "3.33", "55.5") },
]);

/** 002: 1画面に出る件数の確かめ用の25行（M1605-002-A01〜A25。足す順＝振られる番号の昇順） */
export const 二十五行の名称 = Array.from({ length: 25 }, (_, i) => 名称(`M1605-002-A${String(i + 1).padStart(2, "0")}`));
// シード表は「既存の販売割引率と組別割引率を削除し25件だけにする」。共有のマスタ（商品が参照する）のほかの行は消さず、25行を足して名称で探す（読み替え）
足すシード("販売割引率", "S-M16-05-FULL-002", 販売, () => 二十五行の名称.map((n) => ({ 名称: n, 率: 率("10.11", "20.22", "30.33", "40.44") })));

// ---- M16-08 買取減額率 ----
const 買取 = ["S-M16-08-ADM"];
for (const n of ["001", "005", "008"]) {
  足すシード("買取減額率", `S-M16-08-BASE-${n}`, 買取, () => [
    { 名称: 名称(`BUY-A-${n}`), 率: 率("0.50", "12.34", "56.78", "99.99") },
    { 名称: 名称(`BUY-B-${n}`), 率: 率("1.25", "2.50", "3.75", "5.00") },
  ]);
}
足すシード("買取減額率", "S-M16-08-BASE-002", 買取, () => [
  { 名称: 名称("BUY-A-002"), 率: 率("0.50", "12.34", "56.78", "99.99", "88.88") },
  { 名称: 名称("BUY-B-002"), 率: 率("1.25", "2.50", "3.75", "5.00") },
]);
足すシード("買取減額率", "S-M16-08-MISSING-003", 買取, () => [{ 名称: 名称("BUY-MISSING-003"), 率: 率("10.00", "20.00", null, "40.00") }]);
