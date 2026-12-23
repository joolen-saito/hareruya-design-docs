/** F01-02: カード検索の結果のうち、レアリティが基本土地のカード詳細を見分ける（読むだけ） */
import { query } from "../lib/db";

export function 基本土地のカード詳細か(ids: string[]): Set<string> {
  const nums = ids.filter((i) => /^\d+$/.test(i));
  if (nums.length === 0) return new Set();
  return new Set(query(`SELECT id FROM mtb_card_detail WHERE rarity_id = 5 AND id IN (${nums.join(",")})`).map((r) => String(Object.values(r)[0])));
}
