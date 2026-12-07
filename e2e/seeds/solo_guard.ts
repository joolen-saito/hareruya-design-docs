/**
 * 全員が使う設定を書き換える／管理画面の「キャッシュ削除」を押すシードの入口の確かめ（2026-12-07 判断待ち 3・10・16・30番の依頼者決定「3-aはおすすめ」）。
 * 共有の環境でそれをしてよいのは、1本だけで流す回だけ: 低い優先の SOLO の列（PW_SLOTS=1。tools/pw_run.sh が排他のロックで流す）か、
 * 単独のケース（PW_SOLO=1）か、夜の1本流し（E2E_ALLOW_SHARED=1）。手元の環境では止めない。
 */
import { SHARED_ENV } from "../config/env";

export function 単独の回か(what: string): void {
  if (!SHARED_ENV) return;
  if (process.env.PW_SLOTS === "1" || process.env.PW_SOLO === "1" || process.env.E2E_ALLOW_SHARED === "1") return;
  throw new Error(`${what}: 共有の環境では、1本だけで流す回（PW_SLOTS=1 または PW_SOLO=1）でだけ行う`);
}
