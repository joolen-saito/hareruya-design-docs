/**
 * M08-10 オンライン本人確認の画面シード。正本: cases/M08-10_seed_data.tsv
 *
 * 作ったシード: 管理者（ADM-VIEW・QH-ADM）・本人確認ステータス（STATUS・QH-STATUS）・会員（BASE-READ・EMPTY-EXPIRY-READ・BASE-014〜017・REQUEST-020・REPEAT-026・CBNOPLAYER-028・QH-MEMBER-024）。
 * 会員は、フロントの新規会員登録で作り（本登録のメールは手元の受け口で読む）、管理画面の会員編集画面のオンライン本人確認で確認済にし、
 * 必要ならフロントで住所2を書き換えて本人確認ステータスを未確認へ戻す（身分証有効期限は残る）。メールアドレスの前半には実行の印を付ける。
 *
 * 作らないシード（これらを使うケースは実装していない）:
 * - 身分証画像を持つ会員（MIX-025）: 実装していない。
 * - 買取情報を持つ会員（L-CUST-023・RH-CUST-027）: フロントのネット買取の申込みと、買取依頼日の DB 書き換え（023）が要る。
 * - CBNOSTATUS-029: 本人確認ステータスのマスタ（全員が使う共有の表）の1件を消す手順。
 *
 * 身分証画像つきの会員（ALL-IMAGES-READ・FACE-MISSING-READ）:
 * - 保管先へ試験画像を入れる手段が無いので、画像の情報だけを DB へ足すのでなく、スマートフォン版のフロントの本人確認の申請で撮影（テスト用カメラ入力）して登録する。
 *   保管先へ実際に画像が入り、画像の情報も画面の登録と同じ形で付く。シード表の画像の名前（m0810-all-face.png など）は保管先のキーなので画面の登録では指定できず、登録時に振られたキーになる（ケースは対応を画像の情報で確かめる）。
 * - 申請すると本人確認ステータスが「確認中」になるので、DB で「未確認」へ戻す（E2E の印つきの会員だけ。身分証有効期限はそのまま）。
 * - FACE-MISSING-READ は、画面では顔写真を省けないので4枚登録したあと、本人の顔写真の画像情報だけ DB で消す（E2E の印つきの会員だけ。保管先の画像はそのまま）。
 * - 本人確認画像を閲覧できない管理者（ADM-NOVIEW）: 権限のマスターへ、実行の印つきの権限を画面で足し、拒否の設定は DB で足す（M11-03 と同じ。使い回す試験支店の所属）。
 *
 * シードでの解釈:
 * - 管理者の権限は、会員管理を操作でき本人確認画像も閲覧できる「システム管理者」にした（権限の細かい指定はシード表に無い）。
 * - 本人確認ステータスの4状態（STATUS）はマスタに既にあるので足さず、名前を参照で確かめる。
 * - 身分証有効期限の入力は「2027-04-30」の形（画面の日付欄。画面の表記は 2027/04/30）。
 */
import { SETUP_ADMIN } from "../config/env";
import { 会員の保存内容 } from "../db/m08_04";
import { 権限に拒否URLを足す } from "../db/m11_03";
import { 選手情報の番号, 本人確認ステータスの名前, 本人確認ステータスを未確認へ戻す, 顔写真の画像情報を消す } from "../db/m08_10";
import { RUN_MARK } from "../lib/run_marker";
import { withAdminSession } from "../lib/session";
import { ensureAuthorityMasterRow } from "../pages/admin/m04_22_move_transfer_csv";
import { ensureMember } from "../pages/admin/member";
import { 試験支店 } from "../pages/admin/reuse_store";
import { frontLogin } from "../pages/admin/m04_19_order_shortage";
import { IdentificationPage, スマホ端末, テスト用カメラを用意する, 全撮影枠 } from "../pages/front/f06_13_identification";
import { Notes } from "../lib/notes";
import { Account, hideDebugToolbar } from "../lib/session";
import { BASE_URL } from "../config/env";
import { ensureM08Admin } from "../pages/admin/m08_common";
import { ChangePage, 会員としてログインする } from "../pages/front/f06_18_change";
import { フロントで会員登録する } from "../pages/front/m08_member";
import { defineSeed, reportCurrentSeedIssue } from "./current_seed";
import { SeedCtx } from "../lib/seeds";
import { M08PW, mailOf, 会員IDを探す, 管理画面で会員を整える, 呼び名を控える } from "./m08-common";

export const M0810_VIEW: Account = { loginId: "m0810_view", password: "Passw0rd!M0810V" };
export const M0810_QH_ADMIN: Account = { loginId: "m0810qh_admin", password: "Passw0rd-M0810QH" };

defineSeed("S-M08-10-ADM-VIEW", async ({ browser }) => {
  await ensureM08Admin(browser, "M08-10閲覧管理者", M0810_VIEW);
  reportCurrentSeedIssue("権限は、会員管理を操作でき本人確認画像も閲覧できる「システム管理者」にした（権限の細かい指定はシード表に無い）");
});
defineSeed("S-M08-10-QH-ADM", async ({ browser }) => {
  await ensureM08Admin(browser, "M08-10連鎖管理者", M0810_QH_ADMIN);
  reportCurrentSeedIssue("権限は、会員管理を操作でき本人確認画像も閲覧できる「システム管理者」にした（権限の細かい指定はシード表に無い）");
});

function ステータスを確かめる(): void {
  const have = 本人確認ステータスの名前();
  const miss = ["未確認", "確認中", "オンライン本人確認済み", "簡易書留確認済み"].filter((n) => !have.includes(n));
  if (miss.length) throw new Error(`本人確認ステータスのマスタに ${miss.join("・")} が無い（共有の表なので足さない）`);
  reportCurrentSeedIssue("本人確認ステータスの4状態は既存のマスタにあるものを使う（足さない）");
}
defineSeed("S-M08-10-STATUS", async () => { ステータスを確かめる(); });
defineSeed("S-M08-10-QH-STATUS", async () => { ステータスを確かめる(); });

type 会員の作り方 = {
  /** 身分証画像を画面（スマートフォン版の本人確認の申請）で登録する。顔なし = 4枚登録したあと顔写真の画像情報を消す */
  画像?: "全種類" | "顔写真なし";
  前半: string; 姓: string; 名: string; セイ: string; メイ: string; 電話: string; 登録時の住所2: string; パスワード?: string;
  /** 確認済にして入れる身分証有効期限（undefined なら確認済にしない） */
  期限?: string;
  /** フロントで住所2をこの値に書き換える（本人確認ステータスが未確認に戻る） */
  変更後の住所2?: string;
  海外用郵便番号?: string;
  /** 登録時の追加（QH: 性別・会社名・MTG登録名・住所） */
  追加?: { 住所1?: string; 住所2?: string };
};

/** スマートフォン版のフロントで、本人確認の申請（自動車運転免許証・4枚撮影）を出す。保管先へ画像が入り、画像の情報が付く */
async function 身分証画像を画面で登録する(browser: import("@playwright/test").Browser, メール: string, パスワード: string): Promise<void> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, ...スマホ端末 });
  try {
    await hideDebugToolbar(context);
    await テスト用カメラを用意する(context);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    page.setDefaultNavigationTimeout(120_000);
    await frontLogin(page, { メール, パスワード });
    const p = new IdentificationPage(page);
    await p.開く();
    await p.種類を選ぶ("自動車運転免許証");
    await p.撮影画面へ();
    for (const 枠 of 全撮影枠) await p.撮影する(枠);
    await p.同意する();
    await p.確定を押す();
    if (!(await p.申請完了画面か())) throw new Error(`身分証画像の申請が完了しない（${page.url()}）`);
  } finally { await context.close(); }
}

async function 会員を作る(ctx: SeedCtx, o: 会員の作り方): Promise<{ 会員ID: string; メール: string; パスワード: string }> {
  const { browser, seed, notes } = ctx;
  const メール = mailOf(o.前半);
  const パスワード = o.パスワード ?? M08PW;
  await フロントで会員登録する(browser, {
    姓: o.姓, 名: o.名, セイ: o.セイ, メイ: o.メイ, メール, パスワード, 生年月日: ["1990", "5", "6"], 郵便番号: "100-0001",
    住所1: o.追加?.住所1 ?? "千代田区千代田", 住所2: o.追加?.住所2 ?? o.登録時の住所2, 電話番号: o.電話, 職業: "会社員",
  });
  const 会員ID = await 会員IDを探す(browser, メール);
  // 仮会員のままなら、管理画面で本会員にする（本登録のメールを読めない環境の備え）
  const st = 会員の保存内容(会員ID)?.会員ステータス ?? "";
  if (!String(st).includes("本会員")) {
    await 管理画面で会員を整える(browser, 会員ID, async (edit) => {
      await edit.選ぶ("status", "本会員");
      await edit.登録する();
      if ((await edit.成功メッセージ()) === null) throw new Error(`${seed.シードID}: 会員 ${メール} を本会員にできない: ${(await edit.エラー文()).join(" / ")}`);
    });
  }
  if (o.期限 !== undefined) {
    await 管理画面で会員を整える(browser, 会員ID, async (edit) => { await edit.オンライン本人確認済みにする(o.期限); });
  }
  if (o.変更後の住所2) {
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(context);
      const page = await context.newPage();
      await 会員としてログインする(page, メール, パスワード);
      const c = new ChangePage(page);
      await c.開いて待つ();
      await c.入れる("address][addr02", o.変更後の住所2);
      await c.変更するを押す();
      if (!c.完了画面である) throw new Error(`${seed.シードID}: 会員情報変更が完了しない（${page.url()}）`);
    } finally { await context.close(); }
  }
  if (o.海外用郵便番号) {
    await 管理画面で会員を整える(browser, 会員ID, async (edit) => {
      await edit.set("abroadPostalCode", o.海外用郵便番号!);
      await edit.登録する();
      if ((await edit.成功メッセージ()) === null) throw new Error(`${seed.シードID}: 海外用郵便番号を入れて登録できない: ${(await edit.エラー文()).join(" / ")}`);
    });
  }
  if (o.画像) {
    await 身分証画像を画面で登録する(browser, メール, パスワード);
    本人確認ステータスを未確認へ戻す(会員ID);
    if (o.画像 === "顔写真なし") 顔写真の画像情報を消す(会員ID);
  }
  const 保存 = 会員の保存内容(会員ID);
  const 想定ステータス = o.期限 === undefined ? "未確認" : o.変更後の住所2 ? "未確認" : "オンライン本人確認済み";
  if (保存?.本人確認ステータス !== 想定ステータス) throw new Error(`${seed.シードID}: 会員 ${メール} の本人確認ステータスが「${保存?.本人確認ステータス}」（「${想定ステータス}」のはず）`);
  const 想定期限 = o.期限 ? o.期限 : null;
  if ((保存?.身分証有効期限 ?? null) !== 想定期限) throw new Error(`${seed.シードID}: 会員 ${メール} の身分証有効期限が「${保存?.身分証有効期限 ?? "未設定"}」（「${想定期限 ?? "未設定"}」のはず）`);
  呼び名を控える(seed, notes, 会員ID);
  // 選手ID: 画面に表示されない（正本もそう書く）ので、DBの参照で控える（会員に紐付く選手情報の番号）
  for (const l of Notes.labelsIn(seed["状態・属性"] + seed.投入方法)) {
    if (!/^〔選手ID-/.test(l)) continue;
    const v = 選手情報の番号(会員ID);
    if (!v) throw new Error(`${seed.シードID}: 会員ID ${会員ID} の選手情報の番号をDBの参照で控えられない`);
    notes.set(l, v);
  }
  return { 会員ID, メール, パスワード };
}

const 期限 = "2027-04-30";
const 結合 = { 姓: "結合", セイ: "ケツゴウ" };

defineSeed("S-M08-10-BASE-READ", async (ctx) => {
  await 会員を作る(ctx, { 前半: "m0810-read", ...結合, 名: "太郎", メイ: "タロウ", 電話: "0300008101", 登録時の住所2: "結合ビル仮", パスワード: "Passw0rd!M0810", 期限, 変更後の住所2: "結合ビル810", 海外用郵便番号: "AB-810" });
});
defineSeed("S-M08-10-EMPTY-EXPIRY-READ", async (ctx) => {
  await 会員を作る(ctx, { 前半: "m0810-empty", ...結合, 名: "未設定", メイ: "ミセッテイ", 電話: "0300008104", 登録時の住所2: "結合ビル810", パスワード: "Passw0rd!M0810" });
});
for (const [k, 名, メイ, 電話] of [["014", "取消", "トリケシ", "0300008014"], ["015", "更新", "コウシン", "0300008015"], ["016", "遷移", "センイ", "0300008016"], ["017", "空欄", "クウラン", "0300008017"]] as const) {
  defineSeed(`S-M08-10-BASE-${k}`, async (ctx) => {
    // 正本の姓名はシード表の文のとおり（014 以外は名が異なる。呼び名で特定するので、姓名の違いはケースに影響しない）
    await 会員を作る(ctx, { 前半: `m0810-${k}`, ...結合, 名, メイ, 電話, 登録時の住所2: "結合ビル仮", パスワード: "Passw0rd!M0810", 期限, 変更後の住所2: "結合ビル810" });
  });
}
defineSeed("S-M08-10-REQUEST-020", async (ctx) => {
  await 会員を作る(ctx, { 前半: "m0810-020", ...結合, 名: "要求", メイ: "ヨウキュウ", 電話: "0300008020", 登録時の住所2: "結合ビル810", パスワード: "Passw0rd!M0810", 期限 });
});
defineSeed("S-M08-10-REPEAT-026", async (ctx) => {
  await 会員を作る(ctx, { 前半: "m0810-026", ...結合, 名: "重ね", メイ: "カサネ", 電話: "0308100026", 登録時の住所2: "結合ビル仮", パスワード: "Passw0rd-M0810026", 期限 });
});
defineSeed("S-M08-10-CBNOPLAYER-028", async (ctx) => {
  await 会員を作る(ctx, { 前半: "cbm0810-028", ...結合, 名: "CB028", メイ: "テスト", 電話: "0308100028", 登録時の住所2: "結合ビル仮", パスワード: "Passw0rd-CBM0810028" });
});
defineSeed("S-M08-10-QH-MEMBER-024", async (ctx) => {
  await 会員を作る(ctx, { 前半: "qh0810-001", 姓: "確認姓001", 名: "確認名001", セイ: "カクニンセイ", メイ: "カクニンメイ", 電話: "0344440001", 登録時の住所2: "確認ビル001", 追加: { 住所1: "千代田区確認町001" }, パスワード: "Passw0rd-QH0810-001" });
});

defineSeed("S-M08-10-ALL-IMAGES-READ", async (ctx) => {
  await 会員を作る(ctx, { 前半: "m0810-images", ...結合, 名: "画像", メイ: "ガゾウ", 電話: "0300008102", 登録時の住所2: "結合ビル仮", パスワード: "Passw0rd!M0810", 期限, 変更後の住所2: "結合ビル810", 画像: "全種類" });
  reportCurrentSeedIssue("身分証画像は、スマートフォン版のフロントの本人確認の申請で撮影して登録した（保管先へ画像が入る）。画像のキーは登録時に振られたもの（シード表の m0810-all-*.png ではない）。申請で「確認中」になったステータスは DB で「未確認」へ戻した");
});
defineSeed("S-M08-10-FACE-MISSING-READ", async (ctx) => {
  await 会員を作る(ctx, { 前半: "m0810-missing", ...結合, 名: "欠落", メイ: "ケツラク", 電話: "0300008103", 登録時の住所2: "結合ビル仮", パスワード: "Passw0rd!M0810", 期限, 変更後の住所2: "結合ビル810", 画像: "顔写真なし" });
  reportCurrentSeedIssue("身分証画像は、スマートフォン版のフロントの本人確認の申請で4枚撮影して登録し、本人の顔写真の画像情報だけを DB で消した（E2E の印つきの会員だけ）。申請で「確認中」になったステータスは DB で「未確認」へ戻した");
});

const noviewAccounts: Account[] = [];
/** 本人確認画像を閲覧できない管理者（ADM-NOVIEW を作ったあとに読む） */
export function M0810_NOVIEW(): Account {
  if (!noviewAccounts[0]) throw new Error("S-M08-10-ADM-NOVIEW がまだ作られていない（管理者のログイン情報が無い）");
  return noviewAccounts[0];
}
defineSeed("S-M08-10-ADM-NOVIEW", async ({ browser }) => {
  const 権限名 = `本人確認画像閲覧不可権限M0810-${RUN_MARK}`;
  const account: Account = { loginId: `m0810_deny-${RUN_MARK}`.toLowerCase(), password: "Passw0rd!M0810D" };
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(120_000);
    await ensureAuthorityMasterRow(page, 権限名);
    権限に拒否URLを足す(権限名, ["身分証閲覧不可権限"]);
    await ensureMember(page, {
      名前: `M08-10閲覧不可管理者-${RUN_MARK}`, 所属店舗: 試験支店.店名, ログインID: account.loginId, メールアドレス: `${account.loginId}@example.test`,
      パスワード: account.password, 権限: 権限名, デフォルト検索表示店舗: 試験支店.店名, 編集可能店舗: [試験支店.店名],
    });
  });
  await withAdminSession(browser, account, async () => undefined);
  noviewAccounts[0] = account;
  reportCurrentSeedIssue(`本人確認画像を閲覧できない権限は、権限のマスターへ実行の印つきの権限「${権限名}」を足し、拒否の設定「身分証閲覧不可権限」だけを DB で足して作った（既存の権限には触れない）。会員管理は許可のまま。ログインIDは実行の印を付けた「${account.loginId}」`);
});
