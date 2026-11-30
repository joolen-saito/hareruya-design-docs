/** M04-09 の試験用の権限（承認権限なし）の、保存済みの設定を読む（書かない）。物理名はこのファイルの SQL の中にだけ書く。 */
import { 権限の拒否URL } from "./m11_03";

/** 権限の保存済みの設定が「承認権限だけを拒否」か */
export function 承認権限だけを拒否しているか(権限名: string): boolean {
  const u = 権限の拒否URL(権限名);
  return u.length === 1 && u[0] === "/approval_authority";
}
