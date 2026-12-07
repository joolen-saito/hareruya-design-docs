/**
 * M04-09 在庫移動・振替登録/編集 の店舗TC東京2Fのケース（171〜177・180〜194）。正本: cases/M04-09_test_cases.tsv
 * 2026-12-07 判断待ち16番の依頼者決定「3-aはおすすめ」。店舗の読み替え・入荷通知メールの許可・受信メールの数え方は seeds/m04-09-e.ts に書いた。
 * - 店舗TC東京2F は本店（店舗ID 1。入荷通知メールを送る店舗）、180〜188 の出庫元の試験店舗B は試験支店で読み替えた。
 * - 「受信メールが0件のまま」は、操作の前に控えた受信環境のメールの番号より後に、その宛先へ届いたメールが無いこと（30秒待って数える）。
 *   「入荷通知メールが届く」は、その宛先へ件名に「入荷」を含むメールが届くこと（60秒まで待つ）。
 * - 正本の手順・期待結果の文はコードに写さない（報告には正本の文が出る）。
 */
import { Page, test } from "@playwright/test";
import * as dbm from "../../db/m04_09_move";
import { CaseBody, caseTest, expect } from "../../lib/case";
import { mailIds, mailsTo, mailText } from "../../lib/mail";
import { rc } from "../../lib/run_marker";
import { Account, loginAdmin } from "../../lib/session";
import {
  inboundApprovalPath, MoveTransferList, OutboundRequestPage, topMessages, transferApprovalPath, 在庫区分,
} from "../../pages/admin/m04_09_move";
import { TC_AP, TC_OP, TC入庫担当者のメール, TC店, TC承認者名, 依頼者のメール, 出庫元店 } from "../../seeds/m04-09-e";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 読み替え = "店舗TC東京2F は本店（店舗ID 1・入荷通知メールを送る店舗）、試験店舗B は試験支店で読み替えた（判断待ち16番・2026-12-07）。" +
  "試験用メール受信環境は全員が使う受け口なので消さず、操作の前に控えたメールの番号より後にその宛先へ届いたメールだけを数えた";
const EC: 在庫区分 = "EC-CUBE";

async function login(page: Page, account: Account): Promise<void> {
  page.setDefaultTimeout(180_000);
  await loginAdmin(page, account);
}

/** DBの日時（「2026-10-22 07:22:31.65+00」の形）を時刻の数にする。読めなければ NaN */
function dbTime(v: string | null | undefined): number {
  if (!v) return NaN;
  return Date.parse(v.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
}

async function openViaList(page: Page, id: string, want: RegExp): Promise<void> {
  const list = new MoveTransferList(page);
  await list.searchById(id);
  await list.openFromRow(id);
  expect(want.test(new URL(page.url()).pathname), `在庫移動・振替検索一覧の行から開いた画面（${page.url()}）`).toBe(true);
}

type 届いたメール = { id: number; subject: string; text: string };
/** 控えた番号より後に宛先へ届いたメール。届くはずなら60秒まで待ち、届かないはずなら30秒待ってから数える */
async function 届いたメールを読む(page: Page, address: string, before: Set<number>, 届くはず: boolean): Promise<届いたメール[]> {
  for (let i = 0; i < (届くはず ? 12 : 6); i++) {
    await page.waitForTimeout(5_000);
    if (届くはず && (await mailsTo(address, before)).length > 0) break;
  }
  const out: 届いたメール[] = [];
  for (const m of await mailsTo(address, before)) out.push({ ...m, text: await mailText(m.id) });
  note(`試験用メール受信環境の ${address} 宛の受信メール（操作のあと）: ${JSON.stringify(out.map((m) => m.subject))}`);
  return out;
}
const 入荷通知 = (ms: 届いたメール[]) => ms.filter((m) => m.subject.includes("入荷"));

// ---------------------------------------------------------------- 171〜177: 店舗内入庫確定

type 店舗内 = { n: string; 欠品?: number; 前: [number, number]; 後: [number, number]; 届く: boolean };
const 店舗内の期待: 店舗内[] = [
  { n: "171", 前: [0, 0], 後: [3, 300], 届く: true },
  { n: "172", 前: [0, 0], 後: [3, 300], 届く: false },
  { n: "173", 欠品: 1, 前: [0, 0], 後: [2, 200], 届く: false },
  { n: "174", 欠品: 1, 前: [2, 200], 後: [4, 400], 届く: false },
  { n: "175", 前: [2, 200], 後: [5, 500], 届く: false },
  { n: "176", 前: [0, 0], 後: [3, 300], 届く: false },
  { n: "177", 前: [0, 0], 後: [3, 300], 届く: false },
];
function 店舗内のケース(n: string): CaseBody {
  const d = 店舗内の期待.find((x) => x.n === n);
  if (!d) throw new Error(`店舗内の期待に ${n} が無い`);
  return async ({ page, notes, step, expected }) => {
    supplement(読み替え);
    await login(page, TC_OP);
    const id = notes.get(`〔在庫移動ID-M0409-${d.n}〕`);
    const code = rc(`M0409-CB${d.n}-A`);
    const mail = 依頼者のメール(d.n);
    const 前 = dbm.在庫(code, TC店, EC);
    note(`操作の前: ${TC店}・EC-CUBE の ${code} の在庫・総原価 ${JSON.stringify(前)}`);
    const p = new OutboundRequestPage(page);
    let before = new Set<number>();
    let ms: 届いたメール[] = [];
    let i = 1;
    await step(i++, async () => { await p.open(id); await expect(p.form, "移動ピック・出庫承認申請画面").toBeVisible(); });
    if (d.欠品 !== undefined) {
      await step(i++, async () => { await p.registerShortageAsWritten(code, d.欠品!, supplement); });
    }
    await step(i++, async () => {
      before = await mailIds();
      await p.submit.click();
      const modal = page.locator("#stockMoveConfirmModalSameStore");
      await expect(modal, "店舗内入庫の確認モーダル").toBeVisible();
      await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), modal.locator('button[type="submit"]').click()]);
      const m = await topMessages(page);
      note(`店舗内入庫確定の結果: ${page.url()} 成功「${m.成功.join(" / ")}」 エラー「${m.エラー.join(" / ")}」`);
    });
    await step(i++, async () => { note(`DB: ${JSON.stringify(dbm.在庫移動振替(id))}・明細 ${JSON.stringify(dbm.明細(id))}・在庫 ${JSON.stringify(dbm.在庫(code, TC店, EC))}`); });
    await step(i++, async () => { ms = await 届いたメールを読む(page, mail, before, d.届く); });
    await expected(async () => {
      const t = dbm.在庫移動振替(id);
      expect.soft(t?.ステータス, "ステータスが入庫完了").toBe("入庫完了");
      if (d.欠品 !== undefined) expect.soft(dbm.明細(id).map((r) => r.欠品点数), `欠品点数${d.欠品}が保存される`).toEqual([d.欠品]);
      expect.soft(前, `操作の前の ${TC店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.前[0], 総原価: d.前[1] });
      expect.soft(dbm.在庫(code, TC店, EC), `${TC店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.後[0], 総原価: d.後[1] });
      if (d.届く) expect.soft(入荷通知(ms).length, `${mail} 宛に入荷通知メールが届く`).toBeGreaterThanOrEqual(1);
      else expect.soft(ms.map((m) => m.subject), `${mail} 宛の受信メールが0件のまま`).toEqual([]);
    });
  };
}
caseTest("IT-M04-09-171", 店舗内のケース("171"));
caseTest("IT-M04-09-172", 店舗内のケース("172"));
caseTest("IT-M04-09-173", 店舗内のケース("173"));
caseTest("IT-M04-09-174", 店舗内のケース("174"));
caseTest("IT-M04-09-175", 店舗内のケース("175"));
caseTest("IT-M04-09-176", 店舗内のケース("176"));
caseTest("IT-M04-09-177", 店舗内のケース("177"));

// ---------------------------------------------------------------- 180〜188: 移動入庫承認

type 入庫承認 = { n: string; 前: [number, number]; 後: [number, number]; 出庫元?: { 前: [number, number]; 後: [number, number] }; 届く: boolean };
const 入庫承認の期待: 入庫承認[] = [
  { n: "180", 前: [0, 0], 後: [3, 300], 届く: true },
  { n: "181", 前: [0, 0], 後: [3, 300], 届く: false },
  { n: "182", 前: [0, 0], 後: [2, 200], 出庫元: { 前: [7, 700], 後: [8, 800] }, 届く: false },
  { n: "183", 前: [2, 200], 後: [4, 400], 出庫元: { 前: [7, 700], 後: [8, 800] }, 届く: false },
  { n: "184", 前: [0, 0], 後: [4, 500], 出庫元: { 前: [9, 1800], 後: [8, 1600] }, 届く: false },
  { n: "185", 前: [2, 200], 後: [6, 700], 出庫元: { 前: [9, 1800], 後: [8, 1600] }, 届く: false },
  { n: "186", 前: [0, 0], 後: [4, 500], 出庫元: { 前: [9, 1800], 後: [8, 1600] }, 届く: false },
  { n: "187", 前: [0, 0], 後: [4, 300], 出庫元: { 前: [0, 0], 後: [0, 0] }, 届く: true },
  { n: "188", 前: [2, 200], 後: [6, 500], 出庫元: { 前: [0, 0], 後: [0, 0] }, 届く: false },
];
function 入庫承認のケース(n: string): CaseBody {
  const d = 入庫承認の期待.find((x) => x.n === n);
  if (!d) throw new Error(`入庫承認の期待に ${n} が無い`);
  return async ({ page, notes, step, expected }) => {
    supplement(読み替え);
    await login(page, TC_AP);
    const id = notes.get(`〔在庫移動ID-M0409-${d.n}〕`);
    const code = rc(`M0409-CB${d.n}-A`);
    const mail = 依頼者のメール(d.n);
    const 前 = dbm.在庫(code, TC店, EC), 元前 = dbm.在庫(code, 出庫元店, EC);
    note(`操作の前: 入庫先 ${TC店}・EC-CUBE ${JSON.stringify(前)}・出庫元 ${出庫元店}・EC-CUBE ${JSON.stringify(元前)}・移動 ${JSON.stringify(dbm.在庫移動振替(id))}`);
    let before = new Set<number>();
    let ms: 届いたメール[] = [];
    let t0 = 0, t1 = 0;
    await step(1, async () => { await openViaList(page, id, inboundApprovalPath(id)); });
    await step(2, async () => {
      before = await mailIds();
      await page.locator("#inbound_approval_approve_btn").click();
      const modal = page.locator("#approveConfirmModal");
      await expect(modal, "承認の確認モーダル").toBeVisible();
      t0 = Date.now();
      await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), modal.locator("#approve_confirm_submit_btn").click()]);
      t1 = Date.now();
      const m = await topMessages(page);
      note(`承認するボタンを押した日時 ${new Date(t0).toISOString()}〜${new Date(t1).toISOString()}。結果: ${page.url()} 成功「${m.成功.join(" / ")}」 エラー「${m.エラー.join(" / ")}」`);
    });
    await step(3, async () => { note(`DB: ${JSON.stringify(dbm.在庫移動振替(id))}・入庫先 ${JSON.stringify(dbm.在庫(code, TC店, EC))}・出庫元 ${JSON.stringify(dbm.在庫(code, 出庫元店, EC))}`); });
    await step(4, async () => { ms = await 届いたメールを読む(page, mail, before, d.届く); });
    await expected(async () => {
      const t = dbm.在庫移動振替(id)!;
      expect.soft(t.ステータス, "ステータスが入庫完了").toBe("入庫完了");
      const at = dbTime(t.入庫承認日);
      expect.soft(at >= t0 - 60_000 && at <= t1 + 60_000, `入庫承認日が手順2で承認するボタンを押した日時（${t.入庫承認日}）`).toBe(true);
      expect.soft(t.入庫承認者, "入庫承認者").toBe(TC承認者名);
      expect.soft(前, `操作の前の入庫先 ${TC店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.前[0], 総原価: d.前[1] });
      expect.soft(dbm.在庫(code, TC店, EC), `入庫先 ${TC店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.後[0], 総原価: d.後[1] });
      if (d.出庫元) {
        expect.soft(元前, `操作の前の出庫元 ${出庫元店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.出庫元.前[0], 総原価: d.出庫元.前[1] });
        expect.soft(dbm.在庫(code, 出庫元店, EC), `出庫元 ${出庫元店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.出庫元.後[0], 総原価: d.出庫元.後[1] });
      }
      if (d.届く) expect.soft(入荷通知(ms).length, `${mail} 宛に入荷通知メールが届く`).toBeGreaterThanOrEqual(1);
      else expect.soft(ms.map((m) => m.subject), `${mail} 宛の受信メールが0件のまま`).toEqual([]);
    });
  };
}
caseTest("IT-M04-09-180", 入庫承認のケース("180"));
caseTest("IT-M04-09-181", 入庫承認のケース("181"));
caseTest("IT-M04-09-182", 入庫承認のケース("182"));
caseTest("IT-M04-09-183", 入庫承認のケース("183"));
caseTest("IT-M04-09-184", 入庫承認のケース("184"));
caseTest("IT-M04-09-185", 入庫承認のケース("185"));
caseTest("IT-M04-09-186", 入庫承認のケース("186"));
caseTest("IT-M04-09-187", 入庫承認のケース("187"));
caseTest("IT-M04-09-188", 入庫承認のケース("188"));

// ---------------------------------------------------------------- 189〜194: 在庫振替の承認・却下

type 振替承認 = { n: string; 却下?: boolean; 振替先: [number, number]; 届く: boolean };
const 振替の期待: 振替承認[] = [
  { n: "189", 振替先: [3, 300], 届く: true },
  { n: "190", 振替先: [3, 300], 届く: false },
  { n: "191", 却下: true, 振替先: [2, 200], 届く: false },
  { n: "192", 却下: true, 振替先: [2, 200], 届く: false },
  { n: "193", 振替先: [3, 300], 届く: false },
  { n: "194", 振替先: [3, 300], 届く: false },
];
function 振替のケース(n: string): CaseBody {
  const d = 振替の期待.find((x) => x.n === n);
  if (!d) throw new Error(`振替の期待に ${n} が無い`);
  return async ({ page, notes, step, expected }) => {
    supplement(読み替え);
    await login(page, TC_AP);
    const id = notes.get(`〔在庫振替ID-M0409-${d.n}〕`);
    const src = rc(`M0409-CB${d.n}-B`), dest = rc(`M0409-CB${d.n}-A`);
    const mail = 依頼者のメール(d.n);
    const 前 = { 元: dbm.在庫(src, TC店, EC), 先: dbm.在庫(dest, TC店, EC) };
    note(`操作の前: 振替元 ${src} ${JSON.stringify(前.元)}・振替先 ${dest} ${JSON.stringify(前.先)}・振替 ${JSON.stringify(dbm.在庫移動振替(id))}`);
    let before = new Set<number>();
    let ms: 届いたメール[] = [], 登録者へ: 届いたメール[] = [];
    let t0 = 0, t1 = 0;
    const 押して確かめる = async (button: string, modalId: string, submit: string) => {
      before = await mailIds();
      await page.locator(`#${button}`).click();
      const modal = page.locator(`#${modalId}`);
      await expect(modal, "確認モーダル").toBeVisible();
      t0 = Date.now();
      await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), modal.locator(`#${submit}`).click()]);
      t1 = Date.now();
      const m = await topMessages(page);
      note(`結果: ${page.url()} 成功「${m.成功.join(" / ")}」 エラー「${m.エラー.join(" / ")}」（押した日時 ${new Date(t0).toISOString()}〜${new Date(t1).toISOString()}）`);
    };
    if (d.却下) {
      await step(1, async () => {
        await openViaList(page, id, transferApprovalPath(id));
        await page.locator('textarea[name$="[rejected_memo]"]').fill("振替内容不一致");
      });
      await step(2, async () => { await 押して確かめる("transfer_approval_reject_btn", "rejectConfirmModal", "reject_confirm_submit_btn"); });
    } else {
      await step(1, async () => {
        await openViaList(page, id, transferApprovalPath(id));
        await page.locator("#transfer_approval_approve_btn").click();
        await expect(page.locator("#approveConfirmModal"), "承認の確認モーダル").toBeVisible();
      });
      await step(2, async () => {
        // 手順1で押した「承認」の確認モーダルを、メールの番号を控えてから「承認する」で閉じる
        before = await mailIds();
        const modal = page.locator("#approveConfirmModal");
        t0 = Date.now();
        await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), modal.locator("#approve_confirm_submit_btn").click()]);
        t1 = Date.now();
        const m = await topMessages(page);
        note(`承認するボタンを押した日時 ${new Date(t0).toISOString()}〜${new Date(t1).toISOString()}。結果: ${page.url()} 成功「${m.成功.join(" / ")}」 エラー「${m.エラー.join(" / ")}」`);
      });
    }
    await step(3, async () => { note(`DB: ${JSON.stringify(dbm.在庫移動振替(id))}・振替元 ${JSON.stringify(dbm.在庫(src, TC店, EC))}・振替先 ${JSON.stringify(dbm.在庫(dest, TC店, EC))}`); });
    await step(4, async () => {
      ms = await 届いたメールを読む(page, mail, before, d.届く);
      登録者へ = await 届いたメールを読む(page, TC入庫担当者のメール, before, true);
      note(`登録者 ${TC入庫担当者のメール} 宛のメールの本文の頭: ${JSON.stringify(登録者へ.map((m) => m.text.replace(/\s+/g, " ").slice(0, 300)))}`);
    });
    await expected(async () => {
      const t = dbm.在庫移動振替(id)!;
      if (d.却下) {
        expect.soft(t.ステータス, "ステータスが却下").toBe("却下");
        expect.soft(t.却下理由, "却下理由").toBe("振替内容不一致");
        expect.soft(前.元, "操作の前の振替元の在庫数・仕入総原価").toEqual({ 在庫: 7, 総原価: 700 });
        expect.soft(dbm.在庫(src, TC店, EC), `振替元 ${src} の ${TC店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: 10, 総原価: 1000 });
      } else {
        expect.soft(t.ステータス, "ステータスが入庫完了").toBe("入庫完了");
        const at = dbTime(t.入庫承認日);
        expect.soft(at >= t0 - 60_000 && at <= t1 + 60_000, `入庫承認日が手順2で承認するボタンを押した日時（${t.入庫承認日}）`).toBe(true);
        expect.soft(t.入庫承認者, "入庫承認者").toBe(TC承認者名);
        expect.soft(前.先, "操作の前の振替先の在庫数・仕入総原価").toEqual({ 在庫: 0, 総原価: 0 });
        expect.soft(dbm.在庫(dest, TC店, EC), `振替先 ${dest} の ${TC店}・EC-CUBE の在庫数・仕入総原価`).toEqual({ 在庫: d.振替先[0], 総原価: d.振替先[1] });
      }
      if (d.届く) expect.soft(入荷通知(ms).length, `${mail} 宛に入荷通知メールが届く`).toBeGreaterThanOrEqual(1);
      else expect.soft(ms.map((m) => m.subject), `${mail} 宛の受信メールが0件のまま`).toEqual([]);
      const 語 = d.却下 ? "却下" : "承認";
      expect.soft(登録者へ.filter((m) => (m.subject + m.text).includes(語)).length, `登録者の ${TC入庫担当者のメール} 宛に在庫振替の${語}メールが届く（件名 ${JSON.stringify(登録者へ.map((m) => m.subject))}）`).toBeGreaterThanOrEqual(1);
    });
  };
}
caseTest("IT-M04-09-189", 振替のケース("189"));
caseTest("IT-M04-09-190", 振替のケース("190"));
caseTest("IT-M04-09-191", 振替のケース("191"));
caseTest("IT-M04-09-192", 振替のケース("192"));
caseTest("IT-M04-09-193", 振替のケース("193"));
caseTest("IT-M04-09-194", 振替のケース("194"));
