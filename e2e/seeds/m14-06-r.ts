/**
 * M14-06 の追加シード（027。課題 ECCUBE_HARERUYA-4929 の確かめ）。正本: cases/M14-06_seed_data.tsv
 * 作り方は 028（seeds/m14-06-b.ts）と同じ読み替え。画像の実体ありは既存のカードが使っている画像URL、実体なしは実体の無い画像URL。
 */
import { SETUP_ADMIN } from "../config/env";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { rc } from "../lib/run_marker";
import { withAdminSession } from "../lib/session";
import { カードを登録する } from "../pages/admin/m14_card";
import { カード名英の詳細IDs } from "../db/m14_07";
import { プロモ種別のID, プロモ種別を未設定にする } from "../db/m14_06_028";
import { カードを作る } from "./m14-07";
import { セットを作る, 総数を満たす } from "./m14-06";

export const 略称027 = (): string => rc("SET-A-027");
/** 収録カードの番号（末尾は正本のカード詳細ID） */
export const 収録027 = { 日英: "M1406-6101027", ホイル英: "M1406-6102027", 未設定: "M1406-6103027", 実体なし: "M1406-6105027" } as const;

defineSeed("S-M14-06-DOWNLOAD-027", { needs: ["S-M14-04-MASTER"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await 総数を満たす(browser, seed.シードID, 11);
  const 英 = "DownloadSet027";
  await セットを作る(browser, seed.シードID, "M1406内容確認セット027", 英, 略称027(), { リリース日: "2007-01-01" });
  const ids = await カードを作る(browser, seed.シードID, [
    { 番号: 収録027.日英, セット英名: rc(英), 日本語: "実体あり", 英語: "実体あり" },
    { 番号: 収録027.ホイル英, セット英名: rc(英), foil: true, 日本語: "実体なし", 英語: "実体あり" },
    { 番号: 収録027.未設定, セット英名: rc(英), 英語: "実体あり" },
    { 番号: 収録027.実体なし, セット英名: rc(英), 英語: "実体なし" },
  ]);
  プロモ種別を未設定にする(ids[2]);
  if (プロモ種別のID(ids[2]) !== null) throw new Error(`${seed.シードID}: カード詳細 ${ids[2]} のプロモ種別が未設定になっていない`);
  const 名 = rc("M1406-027-D");
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await カードを登録する(page, { カード名日: "M1406-027-D", カード名英: 名, 点数で見たマナ: "0", 詳細: [{ カードセット: rc("M1406内容確認セット027") }] }, `${seed.シードID}: 画像なしのカード`, issue);
  });
  const d = カード名英の詳細IDs(名);
  if (d.length !== 1) throw new Error(`${seed.シードID}: 画像なしのカードの詳細が ${d.length} 件（1件のはず）`);
  notes.set("〔カード詳細ID-M1406-027〕", d[0]);
  issue("カード詳細IDは正本の固定の番号にせず、画面が振った番号を使う。取得できる画像は既存のカードが使っている画像URLに読み替えた。プロモーション未設定は、実行の印つきのカード詳細だけ DB で未設定にした。"
    + "専用試験環境での既存データの退避・復元はしない（このケースの略称のカードセットだけで確かめる）。何も削除していない");
});
