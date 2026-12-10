/**
 * B05-07 ポイント利用未反映チェックバッチを、バッチサーバーで手で流すケース（005・006）のシード。正本: cases/B05-07_seed_data.tsv の
 * BASE-005・BASE-006・MAILBOX-005・MAILBOX-006（ENV・CONFIG・SHOP は seeds/b05-07-cron.ts の共有のシード。手で流すケースでは ENV・CONFIG の作り方を分ける）。
 * 依頼者 2026-12-11「すべておすすめで」（手で流すバッチを広げる。B13-01・B06-02 と同じ守りで流す）。
 *
 * - 会員はフロント本店の会員登録で作る（seeds/b05-07-cron.ts の 会員を作る）。受注は印つきの会員の本店の入金済みの受注を DB で足す
 *   （正本の決め打ちの注文ID 507001005 などは使わない。文の「同じ専用IDの受注…を削除してから登録」は行わない。何も消さない）。
 * - 支払日時は、ここでは「今の3時間前」（抽出の範囲の外）で足し、spec の手順1でバッチを手で流す直前に「その時点の30分前」へ書き直す。
 *   ケースの終わりに3時間前へ戻す（次の毎時10分の cron の回の通知に載らないように）。
 * - 正本の「本シード外で抽出条件を満たす受注は支払日時を61分より前にする」（ほかの方の受注の書き換え）は行わない。ほかの方の受注は同じ回に載ることがある。
 */
import { B0507の受注の行, B0507の受注を足す, B0507の手の支払日時を書く } from "../db/b05_07_cron";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { 会員を作る } from "./b05-07-cron";
import { defineSeed } from "./current_seed";

export type B0507の手の準備 = { 番号: string; 会員: { メール: string; 会員ID: string }; 受注ID: string; 注文番号: string; 印: string; 宛先: string[] };
const 準備 = new Map<string, B0507の手の準備>();
export function B0507の手の準備(番号: string): B0507の手の準備 {
  const r = 準備.get(番号);
  if (!r) throw new Error(`B05-07 ${番号} のシードの準備が無い（シードが作られていない）`);
  return r;
}

/** 005 の2件の宛先（正本のアドレスに実行の印を付けた example.test のアドレス） */
const 宛先 = (番号: string): string[] => (番号 === "005" ? [`${rc("admin-b0507-a-005")}@example.test`.toLowerCase(), `${rc("admin-b0507-b-005")}@example.test`.toLowerCase()] : []);

function defineB0507HandBaseSeed(シードID: string, 番号: string, 正本の注文ID: string, 正本の注文番号: string): void {
  defineSeed(シードID, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    const m = await 会員を作る(browser, `b0507-${番号}`, issue);
    const 注文番号 = `7${番号.slice(-2)}${RUN_MARK}`.slice(0, 11);
    const 外の支払ms = Date.now() - 3 * 3_600_000;
    const 受注ID = B0507の受注を足す(m.id, {
      呼び名: `B0507-${番号}`, 注文番号, 購入金額合計: 10000, 支払合計: 9000, 備考: null, 購入金額割引: 500,
      支払日時: new Date(外の支払ms).toISOString(), 欠品履歴: false, 論理削除: false, 決済状態金額: 10000,
    });
    const row = B0507の受注の行([受注ID])[0];
    const want: [string, string, string][] = [
      ["対応状況", row?.対応状況 ?? "", "入金済み"], ["店舗ID", row?.店舗ID ?? "", "1"], ["注文番号", row?.注文番号 ?? "", 注文番号],
      ["購入金額合計", String(Number(row?.購入金額合計)), "10000"], ["支払合計", String(Number(row?.支払合計)), "9000"],
      ["購入金額割引", String(Number(row?.購入金額割引)), "500"], ["備考", row?.備考 ?? "", "（NULL）"],
      ["論理削除", row?.削除日時 ? "あり" : "なし", "なし"], ["決済状態金額", row?.決済状態金額 ?? "", "10000"], ["欠品履歴", row?.欠品履歴 ?? "", "0"],
    ];
    const 違い = want.filter(([, v, w]) => v !== w).map(([k, v, w]) => `${k}が「${v}」（「${w}」のはず）`);
    if (違い.length) throw new Error(`${シードID}: 足した受注 ${受注ID} がシード表と違う: ${違い.join("／")}`);
    準備.set(番号, { 番号, 会員: { メール: m.mail, 会員ID: m.id }, 受注ID, 注文番号, 印: RUN_MARK, 宛先: 宛先(番号) });
    notes.set(`〔注文ID-B0507-${番号}〕`, 受注ID);
    issue(`正本の注文ID ${正本の注文ID}・注文番号 ${正本の注文番号} は決め打ちにせず、印つきの会員の本店の入金済みの受注を DB で足した（受注ID ${受注ID}・注文番号 ${注文番号}。`
      + "購入金額合計 10000・支払合計 9000・備考なし・購入金額割引 500・欠品履歴なし・未削除・決済状態の金額 10000。受注の新規登録の画面が無い）。"
      + "文の「同じ専用IDの受注…を削除してから登録」は行わない（何も消さない）。支払日時は、足すときは3時間前（抽出の範囲の外）にし、手順1でバッチを手で流す直前に「その時点の30分前」へ書き直す。"
      + "正本の「本シード外で抽出条件を満たす受注は支払日時を61分より前にする」はほかの方の受注を書き換えることになるので行わない（ほかの方の受注も同じ回に載ることがある）");
  });
}
defineB0507HandBaseSeed("S-B05-07-BASE-005", "005", "507001005", "B0507-ORDER-001-005");
defineB0507HandBaseSeed("S-B05-07-BASE-006", "006", "507001006", "B0507-ORDER-001-006");

defineSeed("S-B05-07-MAILBOX-005", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "メールの受け口（mailcatcher）は全員の共有なので消さない。正本の「2宛先の受信箱を空にする」は、宛先を実行の印つきの新しいアドレス"
    + `（${宛先("005").join("・")}）にし、手で流した回の開始の5秒前〜終了の60秒後に届いたメールだけを見ることに読み替えた`);
});

defineSeed("S-B05-07-MAILBOX-006", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "メールの受け口（mailcatcher）は全員の共有なので消さない。正本の「受信メールを0件にする」は、手で流した回の開始の5秒前〜終了の60秒後に届いた"
    + "件名「ポイント利用が反映されない決済を通知するメール」のメールを、宛先を問わず数えることに読み替えた（宛先は空にして流すので、どの宛先にも届かないことを見る）");
});

/** 手順1の直前: 支払日時を「その時点の30分前」にする */
export function B0507の手の支払日時を前にする(番号: string): string {
  const r = B0507の手の準備(番号);
  const ms = Date.now() - 30 * 60_000;
  B0507の手の支払日時を書く(r.受注ID, r.印, new Date(ms).toISOString(), "流す直前に支払日時を「その時点の30分前」にする（正本の「DB現在日時の30分前」）");
  return new Date(ms).toISOString();
}

/** ケースの終わり: 支払日時を3時間前（抽出の範囲の外）へ戻す。文を返す */
export function B0507の手の後片付け(番号: string): string {
  const r = 準備.get(番号);
  if (!r) return "";
  try {
    B0507の手の支払日時を書く(r.受注ID, r.印, new Date(Date.now() - 3 * 3_600_000).toISOString(), "ケースの終わりに支払日時を3時間前（抽出の範囲の外）へ戻す（次の cron の回の通知に載らないように）");
    return `後片付け: 受注 ${r.受注ID} の支払日時を3時間前へ書き直した（次の毎時10分の cron の回の通知に載らないように。E2E の行だけ）`;
  } catch (e) {
    return `後片付け: 受注 ${r.受注ID} の支払日時を書き直せなかった（${String((e as Error).message ?? e).slice(0, 200)}）。次の cron の回の通知に載ることがある`;
  }
}
