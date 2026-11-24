/**
 * メタゲーム（デッキ検索TOP・メタゲーム一覧）の「3601秒待つ」連携ケースのシード用の部品。
 * フォーマット（ランキング表示=ON・メタ分布簡易化=OFF・メタ集計日数30日）・アーキタイプ（公開・代表カードなし）・
 * デッキ（大会デッキ・公開・デッキリスト公開・開催日は実行日の5日前の10:00・記事に紐づけない）を画面で作る。
 * 名前は呼び出し側が実行の印つきの値で渡す。
 */
import { Page, test } from "@playwright/test";
import { フォーマットを用意する } from "./m15_05_deck_edit";
import { アーキタイプを登録する } from "./m15_09_archetype_edit";
import { デッキを登録する } from "./m15_04_bulk_edit";
import { 日付, 表示日付 } from "./f09_01_setup";

type Issue = (m: string) => void;

/** 開催日に入れる「実行日の5日前の10:00」（日本時間。「2026/05/10 10:00」の形） */
export const 五日前の十時 = () => `${表示日付(日付(-5))} 10:00`;
/** 取込ファイルに入れる「実行日の5日前の日付 10:00:00」（「2026-05-10 10:00:00」の形） */
export const 五日前の十時のCSV = () => `${日付(-5)} 10:00:00`;

export type メタのデッキ = { 型: string; 選手: string; 順位: string; 成績: string; 参加人数?: string };

/**
 * フォーマット・アーキタイプ・デッキを順に作る。フォーマットIDと、デッキごとのデッキIDを返す。
 * 登録がすべて済むまで、店頭の画面は開かない（開くとキャッシュが先にできてしまう）。
 */
export async function メタ試験のデータを作る(
  page: Page,
  issue: Issue,
  o: { フォーマット日: string; フォーマット英: string; 並び順: string; 型: { 日: string; 英: string }[]; 大会日: string; 大会英: string; デッキ: メタのデッキ[] },
): Promise<{ フォーマットID: string; デッキID: string[] }> {
  const fid = await フォーマットを用意する(page, {
    名: o.フォーマット日, 名英: o.フォーマット英, 並び順: o.並び順, メタ日数: "30", ランキング表示: true, メタ分布簡易化: false, 統率を使う: false, ハイランダー: false,
  }, issue);
  if (!fid) throw new Error(`フォーマット「${o.フォーマット日}」のフォーマットIDを読めない`);
  for (const t of o.型) await アーキタイプを登録する(page, { 名日: t.日, 名英: t.英, 公開状態: "公開", フォーマット: o.フォーマット日 }, issue);
  const ids: string[] = [];
  for (const d of o.デッキ) {
    ids.push(await デッキを登録する(page, {
      デッキ種別: "event", フォーマット: o.フォーマット日, アーキタイプ: d.型, 公開状態: "公開", デッキリスト非公開: false,
      プレイヤー名: d.選手, イベント名日: o.大会日, イベント名英: o.大会英, 開催日: 五日前の十時(), 順位: d.順位, 成績: d.成績, 参加人数: d.参加人数 ?? "20",
    }, null, issue));
  }
  return { フォーマットID: fid, デッキID: ids };
}

/** 登録した結果を、シード表の注記として残す文 */
export const 残りの注記 = "「前回の残りを消す」は、名前に実行の印を付けて前回の残りに当たらないため行わなかった（ほかのデータを消さない）。このフォーマットの店頭の画面は、登録がすべて済むまで開いていない";

/** 指定の時刻から秒数が過ぎるまで待つ（キャッシュの保持時間が過ぎるのを待つ）。待った秒数を手順の注記に残す */
export async function 時刻から待つ(page: Page, 起点: number, 秒: number, 何から: string): Promise<void> {
  const rest = 起点 + 秒 * 1000 - Date.now();
  test.info().annotations.push({ type: "手順の注記", description: `${何から}（${new Date(起点).toISOString()}）から${秒}秒が過ぎるまで、さらに${Math.max(0, Math.ceil(rest / 1000))}秒待った` });
  if (rest > 0) await page.waitForTimeout(rest);
}
