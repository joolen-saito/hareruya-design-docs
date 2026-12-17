/**
 * M10-02 特定商取引に関する法律 のシード（2026-12-01。実装するのは 006・007・008・009 が使うものだけ）。正本: cases/M10-02_seed_data.tsv
 *
 * - アプリの特定商取引法設定は、本店（モールの店舗基本情報）の特定商取引法の行（名称・説明の2欄）の一覧で、正本の13項目の入力欄・更新日時が無い。
 *   006〜009 は、正本の「販売業者」を「名称が『販売業者』の行の説明」に読み替える（ほかの12項目・更新日時の前提は作れないので作らない）。
 * - 特定商取引法の行は共有の設定（本店に1組だけ）。書き換える前に全行の名称・説明を画面で控え、ケースの終わりに画面で戻して確かめる（lib/shared_restore.ts）。
 * - 試験管理者は、メンバー管理で「システム管理者」（特定商取引法設定を開いて保存できる）として登録する（m12-common.ts の ensureAnalysisAdmin）。
 *   権限管理の保存（特定商取引法設定のチェック）は行わない（権限が増えすぎて壊れるため禁止）。
 * 作らないシード（ケースを実装しない）: BASE-001〜005・010・011・016（13項目の入力欄が要る）、NOHELP-015（13項目が空欄であることを確かめる）と、それらのケース専用の管理者。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { registerRestore } from "../lib/shared_restore";
import { Account, withAdminSession } from "../lib/session";
import { TradeLawPage, 特定商取引法の控え } from "../pages/admin/m10_02_tradelaw";
import { 管理者の番号 } from "../db/m10_08_mail";
import { ensureAnalysisAdmin } from "./m12-common";

export const 販売業者 = "販売業者";
export const 変更前販売業者 = "変更前販売業者";
export const M1002管理者 = (n: string): Account => ({ loginId: `m1002_admin-${n}`, password: `Passw0rdM1002-${n}!M1002Key-${n}` });

for (const n of ["006", "007", "008", "009"]) {
  defineSeed(`S-M10-02-ADM-${n}`, async ({ browser, notes }) => {
    const a = M1002管理者(n);
    await ensureAnalysisAdmin(browser, { 名前: `M10-02試験管理者${n}`, account: a, メール: `${a.loginId}@example.test` });
    notes.set(`〔管理者ID-M1002-${n}〕`, 管理者の番号(a.loginId));
  });
}

/** 全行を控えて戻す登録をしてから、「販売業者」の行の説明を値にする */
async function 販売業者をケースの間だけ(browser: Browser, seedId: string, 値: string): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const p = new TradeLawPage(page);
    await p.開く();
    const 控え: 特定商取引法の控え = await p.全部読む();
    registerRestore("本店の特定商取引法の全行（名称・説明）", 控え,
      async () => { await withAdminSession(browser, SETUP_ADMIN, async (q) => { await new TradeLawPage(q).控えへ戻して保存する(控え, "特定商取引法を元の値へ戻す"); }); },
      async () => withAdminSession(browser, SETUP_ADMIN, async (q) => {
        const t = new TradeLawPage(q);
        await t.開く();
        return JSON.stringify(await t.全部読む()) === JSON.stringify(控え);
      }));
    await p.説明を入れて保存する(販売業者, 値, `${seedId} 特定商取引法の「販売業者」の行の説明`);
  });
  reportSeedIssue(seedId, `読み替え: アプリの特定商取引法設定は名称・説明の行の一覧で、正本の13項目の入力欄が無い。正本の「販売業者=${値}」は、名称「${販売業者}」の行の説明を「${値}」にして登録した（共有の設定。全行を控え、ケースの終わりに画面で戻す）。` +
    "ほかの12項目（運営責任者・所在地・TEL・FAX・メールアドレスなど）と更新日時（2026-08-01 10:00:00）は、アプリに項目が無いので作っていない");
}

for (const n of ["006", "007", "008", "009"]) {
  defineSeed(`S-M10-02-BASE-${n}`, async ({ browser, seed }) => { await 販売業者をケースの間だけ(browser, seed.シードID, 変更前販売業者); });
}
