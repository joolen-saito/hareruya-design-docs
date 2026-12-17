/**
 * M16-03 祝日追加・削除 のシード（画面操作）。正本: cases/M16-03_seed_data.tsv
 * 作るシード: S-M16-03-ADM（管理者）と、祝日・イベントの各シード（IT-M16-03-046・047 の QN 系シードは 2026-11-28 に足した。ファイルの末尾）。
 * - 管理者: 権限は、データ管理を操作できる「システム管理者」にした。所属店舗は、画面の選択肢の店舗ID 1（無ければ先頭の店舗）。
 * - 祝日は共有のマスタで、手元の祝日（本来の祝日）が正本の日付（2025年など）にあるため、ケースごとに専用の遠い将来の日付
 *   （2030年以降。下の D）に読み替える。専用の日付に前の実行の残りがあれば画面で消してから始める。手元の祝日は消さない・書き換えない。
 * - イベントの日程は、管理者 m1603_admin（編集可能店舗は本店）で登録する。イベント名には実行の印を付ける。
 */
import { Account } from "../lib/session";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { query } from "../lib/db";
import { writeTestData } from "../db/write_adapter";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { イベントと日程を足す, 期間の祝日を消す, 祝日の管理者で, 祝日を足す, 斜線, 翌月の祝日でない火曜日, 名前の祝日の数, 印つきの祝日を足す, 本店の店舗, 公開のイベントと日程を足す } from "../pages/admin/m16_03_setup";
import { SETUP_ADMIN } from "../config/env";
import { withAdminSession } from "../lib/session";
import { ensureMemberFixed as ensureMember } from "../pages/admin/member";

export const M1603_ADMIN: Account = { loginId: "m1603_admin", password: "Passw0rd!M1603" };

defineSeed("S-M16-03-ADM", async ({ browser }) => {
  await ensureM05Admin(browser, { 名前: "M16-03試験管理者", account: M1603_ADMIN, メール: "m1603_admin@example.test" });
});

/** ケースごとの専用の日付（ISO）。年はケースごとに変える（ほかのケースの祝日と重ならないように）。祝日ライブラリで祝日になる日を使うケースは、振替休日などの余計な日が入らない年にした */
export const D = {
  c001: ["2056-01-01", "2056-02-11", "2056-05-05"],
  c004: "2040-04-15", c005: "2041-04-15", c006: "2042-04-16", c010: "2043-02-11", c011: "2044-02-11",
  c012: ["2045-04-18", "2045-04-19"],
  c022: ["2031-01-01", "2031-01-13"],
  c024: ["2032-02-11", "2032-02-24"],
  c025: "2036-05-05", c026: "2037-05-05",
  c027: ["2038-11-03", "2038-11-04"],
  c029: "2046-03-20", c030: "2047-03-20", c031: "2048-03-20", c032: "2049-03-20",
  c033: ["2050-03-24", "2050-03-25"],
  c035: "2051-04-18", c036: "2052-03-20", c037: "2053-03-20",
  c042: ["2054-03-24", "2054-03-25"], c043: ["2055-03-26", "2055-03-27"],
  c048: "2033-02-23",
  c049: ["2034-02-11", "2034-02-23"],
  c050: ["2035-06-10", "2035-06-11"],
} as const;

const 読み替え = (元: string, 先: string) =>
  `正本の日付（${元}）は手元の祝日（本来の祝日）やイベントの日程と重なりうるので、専用の遠い将来の日付 ${先} に読み替えた。手元の祝日・イベントの日程は消さない。専用の日付に前の実行の残りがあれば画面で消してから始める`;

/** 専用の日付（期間）を空にしてから、祝日を足すシード。祝日ごとに [呼び名, 名称, 日付ISO] */
function 祝日のシード(seedId: string, 元の日付: string, 空にする: [string, string], 足す: [string, string, string][]): void {
  defineSeed(seedId, { needs: ["S-M16-03-ADM"] }, async ({ browser, notes, seed }) => {
    reportSeedIssue(seed.シードID, 読み替え(元の日付, 空にする[0] === 空にする[1] ? 空にする[0] : `${空にする[0]}〜${空にする[1]}`));
    await 祝日の管理者で(browser, async (page) => {
      await 期間の祝日を消す(page, 斜線(空にする[0]), 斜線(空にする[1]));
      for (const [label, 名称, 日付] of 足す) notes.set(label, await 祝日を足す(page, 名称, 日付));
    });
  });
}
const 同日 = (iso: string): [string, string] => [iso, iso];

祝日のシード("S-M16-03-LIST-001", "2025-01-01・2025-02-11・2025-05-05", [D.c001[0], D.c001[2]], [
  ["〔祝日ID-M1603-001A〕", "元日", D.c001[0]], ["〔祝日ID-M1603-001B〕", "建国記念の日", D.c001[1]], ["〔祝日ID-M1603-001C〕", "こどもの日", D.c001[2]],
]);
祝日のシード("S-M16-03-MANUAL-004", "2025-04-15", 同日(D.c004), []);
祝日のシード("S-M16-03-MANUAL-005", "2025-04-15", 同日(D.c005), []);
祝日のシード("S-M16-03-MANUAL-006", "2025-04-16", 同日(D.c006), []);
祝日のシード("S-M16-03-MANUAL-010", "2025-02-11", 同日(D.c010), [["〔祝日ID-M1603-010〕", "既存祝日-010", D.c010]]);
祝日のシード("S-M16-03-MANUAL-011", "2025-02-11", 同日(D.c011), [["〔祝日ID-M1603-011〕", "既存祝日-011", D.c011]]);
祝日のシード("S-M16-03-MANUAL-035", "2025-04-18", 同日(D.c035), []);
祝日のシード("S-M16-03-BULK-022", "2025-01-01〜2025-01-13", [D.c022[0], D.c022[1]], []);
祝日のシード("S-M16-03-BULK-MIXED-024", "2025-02-11〜2025-02-24", [D.c024[0], D.c024[1]], [["〔祝日ID-M1603-024〕", "既存API祝日-024", D.c024[0]]]);
祝日のシード("S-M16-03-BULK-NONE-025", "2025-05-05", 同日(D.c025), [["〔祝日ID-M1603-025〕", "登録済み祝日-025", D.c025]]);
祝日のシード("S-M16-03-BULK-NONE-026", "2025-05-05", 同日(D.c026), [["〔祝日ID-M1603-026〕", "登録済み祝日-026", D.c026]]);
for (const [n, d] of [["029", D.c029], ["030", D.c030], ["031", D.c031], ["032", D.c032], ["036", D.c036], ["037", D.c037]] as const) {
  祝日のシード(`S-M16-03-DELETE-${n}`, "2025-03-20", 同日(d), [[`〔祝日ID-M1603-${n}〕`, `削除対象祝日-${n}`, d]]);
}
祝日のシード("S-M16-03-DELNONE-042", "2025-03-24・2025-03-25", [D.c042[0], D.c042[1]], [
  ["〔祝日ID-M1603-042A〕", "祝日M1603-042-A", D.c042[0]], ["〔祝日ID-M1603-042B〕", "祝日M1603-042-B", D.c042[1]]]);
祝日のシード("S-M16-03-DELNONE-043", "2025-03-26・2025-03-27", [D.c043[0], D.c043[1]], [
  ["〔祝日ID-M1603-043A〕", "祝日M1603-043-A", D.c043[0]], ["〔祝日ID-M1603-043B〕", "祝日M1603-043-B", D.c043[1]]]);
祝日のシード("S-M16-03-DUP-048", "2026-02-23", 同日(D.c048), []);
祝日のシード("S-M16-03-CBSKIP-049", "2025-02-11〜2025-02-23", [D.c049[0], D.c049[1]], [["〔祝日ID-M1603-049〕", "既存祝日M1603-CB049", D.c049[0]]]);
祝日のシード("S-M16-03-CBNONE-050", "2025-06-10〜2025-06-11", [D.c050[0], D.c050[1]], []);

/** イベントの名前（実行の印は rc が付ける）。後片付けが同じ名前で消す */
export const イベント名 = { c012: "祝日反映確認イベントM1603-012", c027: "祝日反映確認イベントM1603-027", c033: "祝日反映確認イベントM1603-033" } as const;

defineSeed("S-M16-03-EVENT-ADD-012", { needs: ["S-M16-03-ADM"] }, async ({ browser, notes, seed }) => {
  reportSeedIssue(seed.シードID, 読み替え("2025-04-15・2025-04-16", `${D.c012[0]}・${D.c012[1]}` + "（火・水。土日はアプリが祝日扱いにするので、土日の日付にすると祝日フラグの前提が成り立たないため平日にした）"));
  await 祝日の管理者で(browser, (page) => 期間の祝日を消す(page, 斜線(D.c012[0]), 斜線(D.c012[1])));
  const [a, b, c] = await イベントと日程を足す(browser, M1603_ADMIN, イベント名.c012, [`${D.c012[0]} 13:00`, `${D.c012[0]} 14:00`, `${D.c012[1]} 13:00`]);
  notes.set("〔イベント詳細ID-M1603-012A〕", a);
  notes.set("〔イベント詳細ID-M1603-012B〕", b);
  notes.set("〔イベント詳細ID-M1603-012C〕", c);
});

defineSeed("S-M16-03-BULK-EVENT-027", { needs: ["S-M16-03-ADM"] }, async ({ browser, notes, seed }) => {
  reportSeedIssue(seed.シードID, 読み替え("2025-07-21・2025-07-22", `${D.c027[0]}・${D.c027[1]}`)
    + "。正本の2025-07-21（海の日）は祝日ライブラリで祝日になる日なので、専用の日付も祝日ライブラリで祝日になる日（文化の日 11-03）と、その翌日にした");
  await 祝日の管理者で(browser, (page) => 期間の祝日を消す(page, 斜線(D.c027[0]), 斜線(D.c027[1])));
  const [a, b, c] = await イベントと日程を足す(browser, M1603_ADMIN, イベント名.c027, [`${D.c027[0]} 13:00`, `${D.c027[0]} 14:00`, `${D.c027[1]} 13:00`]);
  notes.set("〔イベント詳細ID-M1603-027A〕", a);
  notes.set("〔イベント詳細ID-M1603-027B〕", b);
  notes.set("〔イベント詳細ID-M1603-027C〕", c);
});

defineSeed("S-M16-03-DELETE-033", { needs: ["S-M16-03-ADM"] }, async ({ browser, notes, seed }) => {
  reportSeedIssue(seed.シードID, 読み替え("2025-03-20・2025-03-21", `${D.c033[0]}・${D.c033[1]}` + "（木・金。土日はアプリが祝日扱いにするので、土日の日付にすると祝日を消してもフラグが残るため平日にした）"));
  const id = await 祝日の管理者で(browser, async (page) => {
    await 期間の祝日を消す(page, 斜線(D.c033[0]), 斜線(D.c033[1]));
    return 祝日を足す(page, "削除対象祝日-033", D.c033[0]);
  });
  notes.set("〔祝日ID-M1603-033〕", id);
  // 祝日を足した後に日程を登録するので、03-20 の2件は祝日フラグがオンで登録される
  const [a, b, c] = await イベントと日程を足す(browser, M1603_ADMIN, イベント名.c033, [`${D.c033[0]} 13:00`, `${D.c033[0]} 14:00`, `${D.c033[1]} 13:00`]);
  notes.set("〔イベント詳細ID-M1603-033A〕", a);
  notes.set("〔イベント詳細ID-M1603-033B〕", b);
  notes.set("〔イベント詳細ID-M1603-033C〕", c);
  // 03-21 の日程の祝日フラグのオンは画面で指定できない。実行の印つきのイベントの日程に限り、DBで設定する
  const 印 = rc(イベント名.c033);
  if (!印.endsWith(RUN_MARK)) throw new Error("実行の印が付いていない");
  writeTestData({
    理由: "IT-M16-03-033 の祝日フラグ（画面で指定できない）を、この実行で登録したイベントの日程に設定する",
    sql: "update dtb_event_detail set holiday_flg = true where id = $1",
    params: [Number(c)],
    対象の確かめ: "select d.id, e.name_jp from dtb_event_detail d join dtb_event e on e.id = d.event_id where d.id = $1",
    確かめのparams: [Number(c)],
    印, 最大行数: 1,
  });
  reportSeedIssue(seed.シードID, `DBで、この実行で登録したイベントの日程（イベント詳細ID ${c}、開始日 ${D.c033[1]}）の祝日フラグをオンに設定した（画面では指定できないため）`);
  // 組み立てた状態の確認（正本の事前準備どおり）
  const flag = (x: string) => query("select holiday_flg from dtb_event_detail where id = $1", [x])[0]?.holiday_flg;
  if (flag(a) !== "true" || flag(b) !== "true" || flag(c) !== "true") {
    throw new Error(`シードの状態が正本と違う（祝日フラグ A=${flag(a)} B=${flag(b)} C=${flag(c)}。3件ともオンのはず）`);
  }
});

// ---------------------------------------------------------------------------
// 祝日の公開側への連携（046・047。2026-11-28 に足した）
// - 店舗は作らない（依頼者 2026-11-15）。「東京試験店-M1603QN00N」は、元からある本店（店舗ID 1）に読み替える（店舗の設定は変えない）。
// - 管理者 m1603qn00N はシステム管理者（データ管理・イベント管理を使える）で、所属・デフォルト検索表示・編集可能店舗は本店だけ。
// - 祝日は共有のマスタ。実施日の翌月の、祝日の載っていない火曜日を選び、名前に実行の印を付けた祝日だけを足す・消す（手元の祝日には触れない）。
//   ケースの終わりに、印つきの祝日とイベントを消す（spec）。
// - イベント名は実行の印つき。日程は2件とも公開。
// ---------------------------------------------------------------------------
export const QN = (n: "001" | "002") => ({
  account: { loginId: `m1603qn${n}`, password: `Passw0rd-QN${n}` } as Account,
  名前: `M16-03 連携試験${n}`, 祝日名: rc(`M1603QN${n}祝日`), イベント名: rc(`M1603QN${n}イベント`),
  店舗: `〔店舗ID-M16-03-${n}〕`, 管理者: `〔管理者ID-M16-03-${n}〕`, 開催日: `〔開催日-M16-03-${n}〕`, 対照日: `〔対照日-M16-03-${n}〕`,
});
const QNの店名 = new Map<string, string>();
export const QNの店舗名 = (n: "001" | "002"): string => {
  const v = QNの店名.get(n);
  if (!v) throw new Error(`M16-03 ${n}: 店舗の名前を持っていない（シードが作っていない）`);
  return v;
};

for (const [n, c] of [["001", "046"], ["002", "047"]] as const) {
  const q = QN(n);
  defineSeed(`S-M16-03-QN-SHOP-${c}`, async ({ browser, notes, seed }) => {
    const s = await 本店の店舗(browser);
    notes.set(q.店舗, s.id);
    QNの店名.set(n, s.店名);
    reportSeedIssue(seed.シードID, `店舗は作らない決まり（2026-11-15）のため、「東京試験店-M1603QN${n}」は元からある本店（店舗ID ${s.id}・${s.店名}）に読み替えた。店舗の設定は変えない`);
  });
  defineSeed(`S-M16-03-QN-ADM-${c}`, { needs: [`S-M16-03-QN-SHOP-${c}`] }, async ({ browser, notes, seed }) => {
    const shop = QNの店舗名(n);
    const id = await withAdminSession(browser, SETUP_ADMIN, (page) => ensureMember(page, {
      名前: q.名前, 所属店舗: shop, ログインID: q.account.loginId, メールアドレス: `${q.account.loginId}@example.test`, パスワード: q.account.password,
      権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
    }));
    notes.set(q.管理者, id);
    reportSeedIssue(seed.シードID, "権限は、データ管理とイベント管理のメニューを使える「システム管理者」にした。店舗は本店の読み替え");
  });
  defineSeed(`S-M16-03-QN-HOLIDAY-${c}`, { needs: [`S-M16-03-QN-ADM-${c}`] }, async ({ browser, notes, seed }) => {
    const [開催日, 対照日] = await withAdminSession(browser, q.account, async (page) => {
      const d = await 翌月の祝日でない火曜日(page);
      if ((await 名前の祝日の数(page, q.祝日名)) !== 0) throw new Error(`${seed.シードID}: 祝日「${q.祝日名}」が既にある`);
      if (c === "047") await 印つきの祝日を足す(page, q.祝日名, d[0]);
      return d;
    });
    notes.set(q.開催日, 開催日);
    notes.set(q.対照日, 対照日);
    reportSeedIssue(seed.シードID, `翌月の祝日の載っていない火曜日 ${開催日}（開催日）・${対照日}（対照日）を選んだ。祝日の名称は実行の印つき（${q.祝日名}）。`
      + (c === "047" ? `開催日に祝日「${q.祝日名}」を画面で足した。` : "") + "ケースの終わりに、印つきの祝日を消す");
  });
  defineSeed(`S-M16-03-QN-EVENT-${c}`, { needs: [`S-M16-03-QN-ADM-${c}`, `S-M16-03-QN-HOLIDAY-${c}`] }, async ({ browser, notes, seed }) => {
    const id = await 公開のイベントと日程を足す(browser, q.account, QNの店舗名(n), q.イベント名, [`${notes.get(q.開催日)} 10:00`, `${notes.get(q.対照日)} 10:00`]);
    reportSeedIssue(seed.シードID, `イベント（イベントID ${id}・名前は実行の印つき）と公開の日程2件を、管理者 ${q.account.loginId} で画面から登録した。ケースの終わりに消す`);
  });
}
