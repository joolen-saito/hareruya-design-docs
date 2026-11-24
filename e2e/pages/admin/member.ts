/** メンバー管理・メンバー登録（メニュー「システム設定」→「メンバー管理」） */
import { expect, Page } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { 管理者ID as ログインIDの管理者ID, 名前のメンバーID } from "../../db/member";
import { available as dbAvailable } from "../../lib/db";
import { adminUrl } from "../../lib/session";
import { chooseByLabel, expectSaved } from "./common";

export type MemberInput = {
  名前: string; 所属店舗: string; ログインID: string; メールアドレス: string; パスワード: string;
  権限: string; デフォルト検索表示店舗: string; 編集可能店舗: string[];
};

/**
 * 名前のメンバーの管理者IDを読む。無ければ null。
 * DB の参照で探す（2026-11-11〜）。開発環境のメンバーは1,500人を超え、メンバー一覧（全件を1画面に出す）を開くのに1回30秒ほどかかるため。
 * メンバーの表には削除の印が無く、一覧に出るメンバーと同じものを見る。DB を使えない環境では、これまでどおり一覧で探す。
 */
export async function findMemberId(page: Page, 名前: string): Promise<string | null> {
  if (dbAvailable) {
    const ids = 名前のメンバーID(名前);
    if (ids.length > 1) throw new Error(`名前「${名前}」のメンバーが複数いる。どれを使うか決められない`);
    return ids[0] ?? null;
  }
  // 名前の控え（.runs/member_id_cache.tsv のキー「name:名前」）。控えた ID の編集画面を直接開き、名前が合うときだけ使う（重い一覧を開かない。2026-11-24）
  const nameKey = `name:${名前}`;
  const cacheFile = path.join(__dirname, "..", "..", ".runs", "member_id_cache.tsv");
  const cached = (() => { try { return fs.readFileSync(cacheFile, "utf-8").split("\n").map((l) => l.split("\t")).filter((a) => a[0] === nameKey).map((a) => a[1]).pop() ?? null; } catch { return null; } })();
  if (cached) {
    const r = await page.goto(adminUrl(`/setting/system/member/${cached}/edit`));
    if (r && r.ok() && (await page.locator('[name="admin_member[name]"]').inputValue().catch(() => "")) === 名前) return cached;
  }
  const remember = (id: string | null): string | null => { if (id) { try { fs.appendFileSync(cacheFile, `${nameKey}\t${id}\n`); } catch { /* 控えられなくても流しは続ける */ } } return id; };
  // 一覧が開けなかったとき（環境が遅く、時間切れの500になるなど）を「いない」と取り違えて二重に登録しない
  const res = await page.goto(adminUrl("/setting/system/member"), { waitUntil: "domcontentloaded", timeout: 240_000 }); // 日中は重く60秒では足りない（11/24 M07-07・M07-01 が未判定）
  if (!res || !res.ok()) throw new Error(`メンバー一覧を開けない（応答 ${res?.status() ?? "なし"}）。名前「${名前}」のメンバーがいるかを確かめられない`);
  const rows = page.locator('tr[id^="ex-member-"]').filter({ has: page.locator("td").first().getByText(名前, { exact: true }) });
  const n = await rows.count();
  if (n === 0) return null;
  if (n > 1) throw new Error(`名前「${名前}」のメンバーが複数いる。どれを使うか決められない`);
  return remember(((await rows.first().getAttribute("id")) ?? "").replace("ex-member-", ""));
}

/**
 * メンバー登録画面を開く。一覧の「新規登録」と同じアドレス（admin_setting_system_member_new。引数なし）を直接開く。
 * 一覧（全件を1画面に出す）を経由すると1回30秒ほどかかるため（2026-11-11）。
 */
export async function openMemberNew(page: Page): Promise<void> {
  const res = await page.goto(adminUrl("/setting/system/member/new"), { timeout: 60_000 });
  if (!res || !res.ok()) throw new Error(`メンバー登録画面を開けない（応答 ${res?.status() ?? "なし"}）`);
  await page.waitForLoadState("load");
  await expect(page.locator('[name="admin_member[name]"]'), "メンバー登録画面の名前の欄").toBeVisible();
}

/** メンバー登録画面で登録する。遷移したメンバー編集画面のアドレスから管理者IDを読んで返す */
export async function createMember(page: Page, v: MemberInput): Promise<string> {
  await openMemberNew(page);
  const f = (name: string) => page.locator(`[name="admin_member[${name}]"]`);
  await f("name").fill(v.名前);
  await chooseByLabel(f("baseInfo"), v.所属店舗);
  await f("department").selectOption({ index: 1 });
  await f("login_id").fill(v.ログインID);
  await f("email").fill(v.メールアドレス);
  await page.locator('[name="admin_member[plain_password][first]"]').fill(v.パスワード);
  await page.locator('[name="admin_member[plain_password][second]"]').fill(v.パスワード);
  await chooseByLabel(f("Authority"), v.権限);
  // デフォルト検索表示店舗の選択肢は、編集可能店舗の選択に連動して変わる
  await chooseByLabel(page.locator('[name="admin_member[editableBaseInfos][]"]'), v.編集可能店舗);
  await chooseByLabel(f("defaultSearchBaseInfo"), v.デフォルト検索表示店舗);
  await page.getByLabel("稼働", { exact: true }).check();
  await page.getByRole("button", { name: "登録", exact: true }).click();
  const warnings = await expectSaved(page, `メンバー「${v.名前}」の登録`);
  if (warnings.length) console.warn(`メンバー「${v.名前}」の登録時の警告: ${warnings.join(" / ")}`);
  const m = /\/member\/(\d+)\/edit/.exec(page.url());
  if (!m) throw new Error(`メンバー「${v.名前}」を登録したが、メンバー編集画面へ遷移しない（${page.url()}）`);
  return m[1];
}

/**
 * 登録済みのメンバーが、求める内容と同じかをメンバー編集画面で確かめる。違えば、違う項目を挙げて落とす
 * （同じ名前の別のメンバーを、黙って使わない）。パスワードは画面に出ないので、そのメンバーでログインするときに分かる。
 */
export async function expectMember(page: Page, 管理者ID: string, v: MemberInput): Promise<void> {
  await page.goto(adminUrl(`/setting/system/member/${管理者ID}/edit`));
  const f = (name: string) => page.locator(`[name="admin_member[${name}]"]`);
  const sel = async (name: string) => (await page.locator(`[name="admin_member[${name}]"] option:checked`).allInnerTexts()).map((t) => t.trim()).sort().join("、");
  const read = async (): Promise<Record<string, string>> => ({
    名前: await f("name").inputValue(), ログインID: await f("login_id").inputValue(), 所属店舗: await sel("baseInfo"), 権限: await sel("Authority"),
    デフォルト検索表示店舗: await sel("defaultSearchBaseInfo"), 編集可能店舗: await sel("editableBaseInfos]["),
    稼働: (await page.getByLabel("稼働", { exact: true }).isChecked()) ? "稼働" : "非稼働",
  });
  // 編集可能店舗・デフォルト検索表示店舗の選択肢は画面の読み込み後に入る。共有の開発環境は遅く、読み込み前の空の状態を読むことがあるので、
  // 求める内容になるまで最長20秒待って読み直す（20秒たっても違えば、そのまま違いとして落とす）
  let got = await read();
  for (let i = 0; i < 20 && (got.編集可能店舗 !== [...v.編集可能店舗].sort().join("、") || got.デフォルト検索表示店舗 !== v.デフォルト検索表示店舗); i++) {
    await page.waitForTimeout(1000);
    got = await read();
  }
  const want: Record<string, string> = {
    名前: v.名前, ログインID: v.ログインID, 所属店舗: v.所属店舗, 権限: v.権限, デフォルト検索表示店舗: v.デフォルト検索表示店舗,
    編集可能店舗: [...v.編集可能店舗].sort().join("、"), 稼働: "稼働",
  };
  const diff = Object.keys(want).filter((k) => got[k] !== want[k]).map((k) => `${k}: 「${got[k]}」（求めるのは「${want[k]}」）`);
  if (diff.length) throw new Error(`メンバー「${v.名前}」（管理者ID ${管理者ID}）は登録済みだが、内容が違う: ${diff.join(" / ")}`);
}

/**
 * ensureMember と同じだが、登録済みのメンバーの所属店舗・権限・デフォルト検索表示店舗・編集可能店舗が求める内容と違うときは、
 * メンバー編集画面で求める内容へ直して使う（店舗を使い回す店舗へ読み替えたため、前の実行で作ったメンバーの店舗が変わる。依頼者 2026-11-15「店舗は作らない」）。
 * 名前・ログインID・パスワードは直さない（違えば ensureMember と同じく止める）。何を直したかは onFixed で知らせる。
 */
export async function ensureMemberFixed(page: Page, v: MemberInput, onFixed: (m: string) => void = () => {}): Promise<string> {
  const found = await findMemberIdByLoginId(page, v.ログインID, v.名前);
  if (!found) return createMember(page, v);
  try {
    await expectMember(page, found, v);
    return found;
  } catch (e) {
    const msg = (e as Error).message;
    if (/名前:/.test(msg)) throw e;
  }
  await page.goto(adminUrl(`/setting/system/member/${found}/edit`));
  const f = (name: string) => page.locator(`[name="admin_member[${name}]"]`);
  await chooseByLabel(f("baseInfo"), v.所属店舗);
  await chooseByLabel(f("Authority"), v.権限);
  await chooseByLabel(page.locator('[name="admin_member[editableBaseInfos][]"]'), v.編集可能店舗);
  await chooseByLabel(f("defaultSearchBaseInfo"), v.デフォルト検索表示店舗);
  await page.getByLabel("稼働", { exact: true }).check();
  await page.getByRole("button", { name: "登録", exact: true }).click();
  await expectSaved(page, `メンバー「${v.名前}」の所属店舗などの直し`);
  await expectMember(page, found, v);
  onFixed(`登録済みのメンバー「${v.名前}」（管理者ID ${found}）の所属店舗・権限・デフォルト検索表示店舗・編集可能店舗を、使い回す店舗に合わせて直した（所属店舗「${v.所属店舗}」・編集可能店舗「${v.編集可能店舗.join("、")}」）`);
  return found;
}

/** 登録済みのメンバーの権限を、メンバー編集画面で変えて登録する（ほかの項目は画面の表示のまま） */
export async function changeMemberAuthority(page: Page, 管理者ID: string, 権限: string): Promise<void> {
  await page.goto(adminUrl(`/setting/system/member/${管理者ID}/edit`));
  const sel = page.locator('[name="admin_member[Authority]"]');
  const now = (await sel.locator("option:checked").allInnerTexts()).map((t) => t.trim()).join("");
  if (now === 権限) return;
  await chooseByLabel(sel, 権限);
  await page.getByRole("button", { name: "登録", exact: true }).click();
  await expectSaved(page, `管理者ID ${管理者ID} の権限の変更（「${now}」→「${権限}」）`);
}

/**
 * ログインIDのメンバーの管理者IDを読む。無ければ null。ログインIDはメンバーの間で重ならない（登録画面が重複を受け付けない）。
 * 名前は重なりうる（開発環境には、ほかの方の試験や前の実行の「試験 太郎」などが複数いる。2026-11-13 に M10-08 の準備が名前で決められず止まった）ので、
 * E2E が作るメンバーは、名前でなくログインIDで1人に決める。
 * DB を使えない環境では、一覧で名前の行を探し、その中からメンバー編集画面のログインIDが一致するものを選ぶ。
 */
export async function findMemberIdByLoginId(page: Page, ログインID: string, 名前: string): Promise<string | null> {
  if (dbAvailable) return ログインIDの管理者ID(ログインID);
  // DB が無いとき、メンバー一覧（重い）を毎回開くと準備が約2分かかる（2026-11-24 計測）。見つけた管理者ID を手元に控え、次からは編集画面を直接開いて、ログインIDが合うことだけ確かめる
  const cacheFile = path.join(__dirname, "..", "..", ".runs", "member_id_cache.tsv");
  const cached = (() => { try { return fs.readFileSync(cacheFile, "utf-8").split("\n").map((l) => l.split("\t")).filter((a) => a[0] === ログインID).map((a) => a[1]).pop() ?? null; } catch { return null; } })();
  if (cached) {
    const r = await page.goto(adminUrl(`/setting/system/member/${cached}/edit`));
    if (r && r.ok() && (await page.locator('[name="admin_member[login_id]"]').inputValue().catch(() => "")) === ログインID) return cached;
  }
  const remember = (id: string | null): string | null => { if (id) { try { fs.appendFileSync(cacheFile, `${ログインID}\t${id}\n`); } catch { /* 控えられなくても流しは続ける */ } } return id; };
  const res = await page.goto(adminUrl("/setting/system/member"), { waitUntil: "domcontentloaded", timeout: 240_000 });
  if (!res || !res.ok()) throw new Error(`メンバー一覧を開けない（応答 ${res?.status() ?? "なし"}）。ログインID「${ログインID}」のメンバーがいるかを確かめられない`);
  const rows = page.locator('tr[id^="ex-member-"]').filter({ has: page.locator("td").first().getByText(名前, { exact: true }) });
  const ids = (await rows.evaluateAll((trs) => trs.map((tr) => tr.id))).map((id) => id.replace("ex-member-", ""));
  for (const id of ids) {
    await page.goto(adminUrl(`/setting/system/member/${id}/edit`));
    if ((await page.locator('[name="admin_member[login_id]"]').inputValue()) === ログインID) return remember(id);
  }
  return null;
}

/** あれば内容を確かめて使い、無ければ登録する。あるかどうかは、名前でなくログインIDで決める（名前は重なりうる） */
export async function ensureMember(page: Page, v: MemberInput): Promise<string> {
  const found = await findMemberIdByLoginId(page, v.ログインID, v.名前);
  if (!found) return createMember(page, v);
  await expectMember(page, found, v);
  return found;
}
