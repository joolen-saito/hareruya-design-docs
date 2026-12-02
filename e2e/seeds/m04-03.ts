/**
 * M04-03 在庫一括編集の画面シード。正本: cases/M04-03_seed_data.tsv
 *
 * 作るのは、画面だけで準備できるケース（063。在庫一括編集の結果が商品規格一覧の在庫数へ届くことを見るもの）が使うシードだけ。
 * 作り方は M04-02 の073・074 と同じ形なので、seeds/m04-02.ts の関数で作る（申請者・承認者の登録、商品・在庫10の用意）。
 * 「本店」は既存の店舗（手元の環境の店舗ID 1。店名は在庫検索一覧の検索欄「店舗」の選択肢から読む）。
 */
import { rc } from "../lib/run_marker";
import { defineRcOrg, defineRcStock, MAIN_STORE, rcOrg } from "./m04-02";

export const RC063 = rcOrg("rc0403-001", "RC0403-001", "Passw0rd-RC0403001");

defineRcOrg("S-M04-03-RC-ORG-063", RC063, MAIN_STORE);
// （以前は、2026-10-21 の1回目に残った固定の商品コードの商品を、シード表の状態と同じか確かめて使っていた。記録 review/M04-03_progress_2026-10-21.md）
// 2026-11-24〜28 の開発環境では、前の実行の手順で在庫が13になった商品が残り、シード表の状態（在庫10）と合わずに5回止まった。
// 商品コードと商品名はケースが値そのものを確かめないので、決め打ちの値の扱い（依頼者決定 2026-10-28 案A）で実行の印を付け、毎回作る。
// ケースの手順・期待結果の「RC0403001CODE」「RC0403-001-NAME」も、同じ印つきの値として読む（spec/m04/m04-03.spec.ts）
export const RC063_PRODUCT = { 商品コード: rc("RC0403001CODE"), 商品名: rc("RC0403-001-NAME") };
defineRcStock("S-M04-03-RC-STOCK-063", "S-M04-03-RC-ORG-063", RC063, MAIN_STORE, RC063_PRODUCT);
