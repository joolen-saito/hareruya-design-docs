/**
 * A17-03 PointGranterAPI連携 のシード（2026-12-04 足した）。正本: cases/A17-03_seed_data.tsv。記録: review/A17-03_progress_2026-12-04.md
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 *
 * シードでの解釈（正本の外の補い。条件付き）:
 * - 決まった会員ID 617030003・プレイヤーID 717030003・customerId 22304（036 は 617030036・717030036・17030036）の行は作らない。
 *   customerId 22304 などはほかの方のプレイヤーを指しうるので、DB フィクスチャの「既存プレイヤーとポイント履歴の削除・再登録」も行わない。
 * - 代わりに、フロントの新規会員登録画面で試験会員（メール a1703-member-<番号>-e2e@example.test。シード表のメールに決まった印）を1度だけ登録し
 *   （依頼者了承 2026-10-31。本登録のメールは手元の受け口で読む）、登録で振られたプレイヤーとスマレジの会員の番号（customerId）を使う。
 *   保有ポイント100・ポイント履歴0件は、画面で指定できないので、この E2E の会員の行だけ DB で書く（依頼者決定 2026-11-10。db/a17_03.ts）。
 * - 要求はどれも、必須項目の欠け（003）か POST 以外のメソッド（036）で、プレイヤーを引く前に打ち切られる作りなので、スマレジの会員には届かない。
 * - ポイント種別ID 2 は共有マスタなので、あることを DB で確かめるだけ。
 */
import { Browser } from "@playwright/test";
import * as db from "../db/a17_03";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { ensureFrontMember } from "../pages/front/m05_front_order";
import { FrontMember } from "../pages/front/member_entry";

export const A1703の会員 = (no: string): FrontMember => ({
  姓: "A1703試験", 名: `会員${no}`, セイ: "エーイチナナゼロサンシケン", メイ: "カイイン",
  メール: `a1703-member-${no}-e2e@example.test`, パスワード: "Passw0rd!E2EA1703",
});

async function 会員を用意する(browser: Browser, seedId: string, no: string, notes: { setExtra: (l: string, v: string | number) => void }): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const m = A1703の会員(no);
  await ensureFrontMember(browser, m);
  const done = db.前提にする(seedId, m.メール, 100);
  const p = db.プレイヤーを読む(m.メール);
  if (!p) throw new Error(`${seedId}: 会員 ${m.メール} のプレイヤーが無い`);
  if (p.保有ポイント !== 100 || p.履歴件数 !== 0) throw new Error(`${seedId}: 保有ポイント ${p.保有ポイント}・ポイント履歴 ${p.履歴件数} 件（100・0件のはず）`);
  if (!/^\d+$/.test(p.スマレジID)) throw new Error(`${seedId}: 会員 ${m.メール} のプレイヤーにスマレジの会員の番号が無い（「${p.スマレジID}」）。customerId に使えない`);
  const n = db.スマレジIDのプレイヤーの数(p.スマレジID);
  if (n !== 1) throw new Error(`${seedId}: スマレジの会員の番号 ${p.スマレジID} のプレイヤーが ${n} 件（この会員の1件のはず）`);
  notes.setExtra(`〔customerId-A1703-${no}〕`, p.スマレジID);
  notes.setExtra(`〔会員メール-A1703-${no}〕`, m.メール);
  issue(`決まった会員ID・プレイヤーID・customerId の行は作らず（ほかの方のプレイヤーを指しうる）、フロントの新規会員登録画面で登録した試験会員 ${m.メール}（会員ID ${p.会員ID}・プレイヤーID ${p.プレイヤーID}）を使い、` +
    `customerId は登録で振られたスマレジの会員の番号（${p.スマレジID}）に読み替えた。保有ポイント100・ポイント履歴0件は E2E の会員の行だけ DB で書いた（${done.join("・") || "書く前から 100・0件"}）`);
}

defineSeed("S-A17-03-PLAYER-003", async ({ browser, seed, notes }) => {
  await 会員を用意する(browser, seed.シードID, "003", notes);
});

defineSeed("S-A17-03-CBPLAYER-036", async ({ browser, seed, notes }) => {
  const 名 = db.ポイント種別の名前(2);
  if (!名) throw new Error(`${seed.シードID}: ポイント種別ID 2 が無い（共有マスタなので足さずに止める）`);
  await 会員を用意する(browser, seed.シードID, "036", notes);
  reportSeedIssue(seed.シードID, `ポイント種別ID 2（${名}）があることを DB で確かめた（共有マスタなので書き換えない）`);
});
