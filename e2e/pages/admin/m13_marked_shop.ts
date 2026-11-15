/**
 * M13 のイベント系シードが使う「決まった印の店舗」（店舗A・B・C）。
 *
 * 開発環境には店名「店舗A」などの店舗が複数あり、店名で探すと「どれを使うか決められない」で準備が止まる。
 * そこで正本の店名「店舗A」に決まった印を付けた店名（「店舗A-E2E」。lib/run_marker.ts の rcFixed）の店舗を、
 * 無ければ店舗登録画面で1度だけ作り、2回目からはその店舗を使い回す（依頼者決定 2026-11-11「試験用の店舗は、決まった名前で1度だけ作って使い回す」。
 * 以前は実行の印つき（店舗A-<実行の印>）で毎回作っていたが、店舗は消せず在庫の行も増えるので、店舗を登録する部品の守り（store_once.ts）が止める）。
 * 店舗を足すだけで、既存の店舗・共有のマスタは変えない。同名が複数なら止まる動き（findTenantId）はそのまま。
 */
import { Page } from "@playwright/test";
import { rcFixed } from "../../lib/run_marker";
import { withCreateOnceLock } from "../../lib/create_once_lock";
import { createTenant, findTenantId, TenantInput } from "./tenant";

export type 印店キー = "A" | "B" | "C" | "新宿" | "池袋";

/** 正本の店名「店舗A」に決まった印を付けた店名（実行をまたいで同じ） */
export const 印店名 = {
  A: rcFixed("店舗A"),
  B: rcFixed("店舗B"),
  C: rcFixed("店舗C"),
  /** M13-06・M13-08 の正本の「新宿店」「池袋店」（開発環境には同名の店舗が複数あるかもしれず、決まった名前で1度だけ作る） */
  新宿: rcFixed("新宿店"),
  池袋: rcFixed("池袋店"),
};

const KANA: Record<印店キー, string> = { A: "テンポエー", B: "テンポビー", C: "テンポシー", 新宿: "シンジュクテン", 池袋: "イケブクロテン" };
/** 店名英語・支店URLに使う英字の呼び名 */
const ROMA: Record<印店キー, string> = { A: "a", B: "b", C: "c", 新宿: "shinjuku", 池袋: "ikebukuro" };
/** 正本の店名（注記に出す） */
const 正本の店名: Record<印店キー, string> = { A: "店舗A", B: "店舗B", C: "店舗C", 新宿: "新宿店", 池袋: "池袋店" };

/** 店名略称（3文字・店舗間で重複不可）の候補。乱数で作り、重複で登録できなければ別の候補で作り直す */
function 略称候補(): string {
  const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from({ length: 3 }, () => c[Math.floor(Math.random() * c.length)]).join("");
}

/**
 * 決まった印の店舗があれば使い、無ければ店舗登録画面で1度だけ作る。店舗一覧に表示された店舗IDを返す。
 * 店名略称の重複などで登録できなかったときは、略称を変えて数回やり直す。登録は行われたが成功が表示されなかったときは onIssue で知らせる。
 */
export async function ensureMarkedTenant(page: Page, key: 印店キー, onIssue: (message: string) => void): Promise<string> {
  const 店名 = 印店名[key];
  const note = (id: string) => onIssue(`正本の店名「${正本の店名[key]}」は開発環境に同名の店舗が複数あって決められないため、決まった印の店舗「${店名}」を使った（店舗ID ${id}。無ければ1度だけ作り、以後は使い回す）`);
  const exist = await findTenantId(page, 店名);
  if (exist) { note(exist); return exist; }
  // 並べて流している回どうしが同時に作らない（同じ店名が2つできると、以後ずっと決められない）
  return withCreateOnceLock(`store-${店名}`, async () => {
    const again = await findTenantId(page, 店名);
    if (again) { note(again); return again; }
    let failure = "";
    for (let i = 0; i < 6; i++) {
      const v: TenantInput = {
        店名, 店名カナ: KANA[key], 店名英語: `Shop ${ROMA[key]}`, 支店URL: `m13${ROMA[key]}e2e`,
        店名略称3文字: 略称候補(), ショップ名略称: 店名,
      };
      try {
        await createTenant(page, v);
      } catch (e) {
        failure = (e as Error).message.split("\n")[0];
      }
      const id = await findTenantId(page, 店名);
      if (id) {
        if (failure) onIssue(`店舗登録画面で「${店名}」を登録したとき、登録は行われたが画面は成功を表示しなかった（${failure}）`);
        note(id);
        return id;
      }
    }
    throw new Error(`店舗「${店名}」を登録できない: ${failure || "店舗一覧に出ない"}`);
  });
}
