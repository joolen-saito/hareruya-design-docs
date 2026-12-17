/**
 * M03-27 グッズ商品CSV登録の 051・052（2026-12-04 足した。なりすまし対策トークンを消す・書き換えて送ると取り込まれない）。正本: cases/M03-27_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/m03-27-c.ts（読み替えはそちらの冒頭）。
 * 判定済みのケースの spec（m03-27.spec.ts・m03-27-b.spec.ts）の指紋を変えないよう、別のファイルにした。
 * 「開発者ツールでなりすまし対策トークンの入力要素を削除する・値を変える」は、画面のスクリプトで行う（M03-30 の 034 と同じ部品）。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { topMessages } from "../../pages/admin/m03_21_shelf_number";
import { CsvUploadPage, SubmitResult } from "../../pages/admin/m03_26_card_csv_upload";
import { トークンを消す, トークンを書き換える } from "../../pages/admin/m03_30_x";
import { M0327_ADMIN } from "../../seeds/m03-27";
import { ファイル名, ファイルの場所 } from "../../seeds/m03-27-b";
import { トークンのケース } from "../../seeds/m03-27-c";
import { グッズの取込履歴, 商品名のグッズ, 規格コードのグッズ } from "../../db/m03_27_b";
import { 全体の件数 } from "../../db/m03_27_c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

function トークンのケース本体(番号: "051" | "052"): (ctx: CaseCtx) => Promise<void> {
  const a = トークンのケース[番号];
  const 件数 = () => ({ 商品: new Set([...商品名のグッズ(rc(a.名前)), ...規格コードのグッズ(rc(a.コード))].map((r) => r.商品ID)).size, 取込履歴: グッズの取込履歴(ファイル名(a.ファイル)) });
  return async (ctx) => {
    supplement(`商品件数と取込履歴件数は、ほかの方の商品・取込を数えないよう、この回の印つきの規格コード ${rc(a.コード)}・名称 ${rc(a.名前)} の商品の件数と、` +
      `印つきのファイル名 ${ファイル名(a.ファイル)} の取込履歴の件数で読んだ（正本は商品総件数1件・取込履歴0件にしてから全件を見る。全体の件数は参考として注記に残した）`);
    await loginAdmin(ctx.page, M0327_ADMIN);
    const up = new CsvUploadPage(ctx.page, "グッズ商品");
    let 前!: ReturnType<typeof 件数>, 後!: ReturnType<typeof 件数>, r: SubmitResult | null = null, 消した = 0;
    let 全体前!: ReturnType<typeof 全体の件数>;
    await ctx.step(1, async () => { 前 = 件数(); 全体前 = 全体の件数(); note(`押す前: この回の商品 ${前.商品} 件・この回のファイル名の取込履歴 ${前.取込履歴} 件（参考: 商品全体 ${全体前.商品} 件・グッズ商品登録の取込履歴全体 ${全体前.グッズの取込履歴} 件）`); });
    await ctx.step(2, async () => { await up.open(); });
    await ctx.step(3, async () => { await up.choose(ファイルの場所(a.ファイル)); note(`${ファイル名(a.ファイル)} を選んだ`); });
    await ctx.step(4, async () => {
      消した = 番号 === "051" ? await トークンを消す(ctx.page) : await トークンを書き換える(ctx.page, "invalid-token");
      note(番号 === "051"
        ? `開発者ツールの代わりに、画面のスクリプトで取込のフォームからなりすまし対策トークンの入力要素を取り除いた（${消した} 個）`
        : `開発者ツールの代わりに、画面のスクリプトで取込のフォームのなりすまし対策トークンを「invalid-token」に変えた（${消した} 個）`);
      expect(消した, "取込のフォームのなりすまし対策トークンの入力要素").toBeGreaterThan(0);
    });
    await ctx.step(5, async () => {
      r = await up.pressUpload();
      const m = await topMessages(ctx.page);
      note(`「CSVファイルをアップロード」を押し、確認モーダルで確定した: 要求 ${r && r.sent ? `送った（応答 ${r.status}）` : "送っていない"}・移った画面 ${new URL(ctx.page.url()).pathname}・画面上部 ${[...m.成功.map((t) => `成功「${t}」`), ...m.エラー.map((t) => `エラー「${t}」`)].join(" / ") || "なし"}`);
    });
    await ctx.step(6, async () => {
      後 = 件数(); const 全体後 = 全体の件数();
      note(`押した後: この回の商品 ${後.商品} 件・この回のファイル名の取込履歴 ${後.取込履歴} 件（参考: 商品全体 ${全体後.商品} 件・グッズ商品登録の取込履歴全体 ${全体後.グッズの取込履歴} 件）`);
    });
    await ctx.expected(async () => {
      expect.soft(r !== null && (r as SubmitResult).sent, "取込の要求が送られた").toBe(true);
      expect.soft(後.商品, `商品件数が変化しない（この回の商品 ${前.商品} 件のまま）`).toBe(前.商品);
      expect.soft(後.取込履歴, `取込履歴件数が変化しない（この回のファイル名の取込履歴 ${前.取込履歴} 件のまま）`).toBe(前.取込履歴);
    });
  };
}

caseTest("IT-M03-27-051", トークンのケース本体("051"));
caseTest("IT-M03-27-052", トークンのケース本体("052"));
