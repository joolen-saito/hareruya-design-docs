/**
 * A15-06 マスタ検索のシード（開発環境で流す 004・019・020。2026-12-02 依頼者「Dockerを使わずに開発環境で実施して」。019 は同じ日に足した）。正本: cases/A15-06_seed_data.tsv
 *
 * シード表の最後の手順「フォーマット一覧に並ぶ上記以外のフォーマットの『デッキビルダーで利用』を外す」は、行わない。
 * フォーマットは全員が使うマスタで、開発環境ではデッキビルダー対象が200件を超える（スタンダード・モダンなど人のフォーマットを含む）。
 * そのため「デッキビルダー対象がこのケースの行だけ」という前提は作れず、ケースの側で読み替える（spec/a15/a15-06-c.spec.ts）。
 * 009（デッキビルダー対象を0件にする）はこの読み替えができないので、ここでは扱わない。
 *
 * シードでの解釈（正本の外の補い。エビデンスの注記に出す）:
 * - 名称（日・英）に実行の印を付ける。フォーマットコードは画面の入力規則（10文字以内）に合わせ、印つきの名前から作る（シード表の A1506A004 などは使わない）。
 * - 並び順（必須）は 901〜。メタゲーム分析日数（必須）は30。
 * - 019・020 の親カテゴリは、最上位のカテゴリを新しく作るのが判断待ち（2026-11-14）なので、E2E が作った最上位のカテゴリの下に作る。
 * - 019 のフォーマットは「デッキビルダーで利用」を付けて、020 は付けずに登録する（ほかのフォーマットの状態は変えない。019 はシード表どおり）。
 */
import { SETUP_ADMIN } from "../config/env";
import { E2Eの最上位カテゴリ } from "../db/a15_06_c";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { CategoryPage } from "../pages/admin/category";
import { フォーマットを登録する } from "../pages/admin/a15_06_format";

const 外さない = "シード表の最後の手順（上記以外のフォーマットの「デッキビルダーで利用」を外す）は、全員が使うマスタの書き換えになるので行わなかった（開発環境のデッキビルダー対象は人のフォーマットを含めて200件を超える）";

defineSeed("S-A15-06-FORMAT-004", async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 定め = [
    { 呼び名: "〔フォーマットID-A1506-004A〕", 名日: rc("試験形式A"), 名英: rc("Test Format A"), 並び順: "901", 対象: true },
    { 呼び名: "〔フォーマットID-A1506-004B〕", 名日: rc("試験形式B"), 名英: rc("Test Format B"), 並び順: "902", 対象: true },
    { 呼び名: "〔フォーマットID-A1506-004C〕", 名日: rc("対象外形式"), 名英: rc("Excluded Format"), 並び順: "903", 対象: false },
  ];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const d of 定め) {
      const id = await フォーマットを登録する(page, { 名日: d.名日, 名英: d.名英, 並び順: d.並び順, デッキビルダー: d.対象 }, issue);
      notes.set(d.呼び名, id);
    }
  });
  issue(`名称（日・英）に実行の印を付けた。フォーマットコードは名前から作った（10文字以内の入力規則）。${外さない}`);
});

/** 019・020 のシード（親子のカテゴリと、フォーマット1件）。対象は「デッキビルダーで利用」を付けるか */
function カテゴリとフォーマット(番号: string, 並び順: string, 対象: boolean): void {
  defineSeed(`S-A15-06-CBCATEGORY-${番号}`, async ({ browser, notes, seed }) => {
    const issue = (m: string) => reportSeedIssue(seed.シードID, m);
    const 上 = E2Eの最上位カテゴリ();
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      const c = new CategoryPage(page);
      const 親 = await c.createChild(上.id, { nameJp: rc(`親カテゴリA1506-CB${番号}`), nameEn: rc(`Parent-A1506-CB${番号}`) }, issue);
      notes.set(`〔親カテゴリID-A1506-${番号}〕`, 親);
      const 子 = await c.createChild(親, { nameJp: rc(`子カテゴリA1506-CB${番号}`), nameEn: rc(`Child-A1506-CB${番号}`) }, issue);
      notes.set(`〔子カテゴリID-A1506-${番号}〕`, 子);
      const f = await フォーマットを登録する(page, { 名日: rc(`形式A1506-CB${番号}`), 名英: rc(`Format-A1506-CB${番号}`), 並び順, デッキビルダー: 対象 }, issue);
      notes.set(`〔フォーマットID-A1506-${番号}〕`, f);
    });
    issue(`名称（日・英）に実行の印を付けた。親カテゴリは、最上位のカテゴリを新しく作るのが判断待ち（2026-11-14）なので、E2E が作った最上位のカテゴリ（番号 ${上.id}「${上.名前}」）の下に作り、その子を「子カテゴリ作成」で登録した。フォーマットコードは名前から作った（10文字以内の入力規則）。${対象 ? "ほかのフォーマットの「デッキビルダーで利用」の状態は変えていない（シード表どおり）" : 外さない}`);
  });
}
カテゴリとフォーマット("019", "910", true);
カテゴリとフォーマット("020", "911", false);
