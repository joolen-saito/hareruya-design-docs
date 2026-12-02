/**
 * A05-01 注文印刷_印刷情報をプリンタへ送信 の、項目表で実施不可だった 001〜006・008〜017・023〜030・032〜051（-t。2026-12-02）。
 * 正本: cases/A05-01_test_cases.tsv。依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 *
 * 新アプリの印刷の経路は「POST /api/order/print/direct/{店舗ID}」だけ（ec-cube-enterprise src/Eccube/Controller/App/OrderController.php 43行）。
 * - 001〜006・008〜017 の「/order/prints/{店舗ID}」は、設計書（0505 の A05-01。/api/order/print/direct/{店舗ID}）にもアプリにも無い経路。
 * - 023〜030・032〜051 の「/api/order/print/direct/{店舗ID}」をブラウザで開く（GET）と、経路が POST だけなので 405 になる（031 と同じ。ECCUBE_HARERUYA-4749）。
 * そのため、依頼者決定（2026-11-24。A15-15「起票して不合格」）の部品（lib/case.ts の 送り先が無ければシードを作らない）を使い、
 * 送り先が無いと確かめたときはシードを作らずに手順へ進む（どんなデータを作っても応答は同じ）。手順のパス・送り方（ブラウザで開く＝GET）は正本のまま。
 * 店舗は、031 と同じく試験支店に読み替える（依頼者決定 2026-12-01。店舗は作らない）。2店舗のケース（004）は、店舗Bを本店に読み替える（2026-11-13 の M04-31 と同じ）。
 * 025〜028・034 は書いていない: 使用シードの投入方法にサーバの印刷の記録（var/log/print_logs/）を消す語があり、共有の開発環境では「データを消すシード」として
 * 流さない決まり（消してよい一覧に載せるのは依頼者の判断）。手順の「APIサーバの var/log/print_logs/ を確かめる」も、E2E からサーバのファイルを見る手段が無い。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect, 送り先が無ければシードを作らない } from "../../lib/case";
import { stepsOf } from "../../lib/catalog";
import { 試験支店の店舗ID } from "../../pages/admin/reuse_store";
import { 開く, 応答 } from "../../pages/api/a05_print";
import "../../seeds/a05";
import "../../seeds/a05-01-t";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 本店の店舗ID = "1";
const 見る = (パス: string, r: 応答) => note(`「${パス}」を開いた: HTTP ${r.状態}・種類「${r.種類}」・本文 ${r.本文.length === 0 ? "空文字" : `${r.本文.slice(0, 200).replace(/\s+/g, " ")}…（${r.本文.length}文字）`}`);
const ePOSPrintの数 = (r: 応答): number => (r.本文.match(/<ePOSPrint[\s>]/g) ?? []).length;

const 旧経路 = (店舗: string) => `/order/prints/${店舗}`;
const 経路 = (店舗: string) => `/api/order/print/direct/${店舗}`;
const 番号 = (xs: string) => xs.split(" ").map((n) => `IT-A05-01-${n}`);
const 旧経路のケース = 番号("001 002 003 004 005 006 008 009 010 011 012 013 014 015 016 017");
const 経路のケース = 番号("023 024 029 030 032 033 035 036 037 038 039 040 041 042 043 044 045 046 047 048 049 050 051");

/** ブラウザで開いた（GET の）応答が、経路の無いことを示すか（404・405） */
const 経路が無い = (r: 応答): boolean => r.状態 === 404 || r.状態 === 405;
async function 確かめる(page: Parameters<Parameters<typeof 送り先が無ければシードを作らない>[1]>[0], パス: string): Promise<string | null> {
  const r = await 開く(page, パス);
  return 経路が無い(r) ? `試験支店の店舗IDで「${パス}」をブラウザで開いた（GET）応答が HTTP ${r.状態}（${r.種類 || "種類なし"}）` : null;
}
送り先が無ければシードを作らない(旧経路のケース, (page) => 確かめる(page, 旧経路(試験支店の店舗ID())));
送り先が無ければシードを作らない(経路のケース, (page) => 確かめる(page, 経路(試験支店の店舗ID())));

const 店舗の読み替え = (呼び名: string, 店舗: string) =>
  supplement(`${呼び名}は、店舗を新しく作らず${店舗 === 本店の店舗ID ? "本店" : "試験支店"}（店舗ID ${店舗}）に読み替えた（依頼者決定 2026-12-01・2026-11-13）`);
const ファイルは見ない = () => supplement("手順の「APIサーバのアプリケーション配下の var/log/print_logs/ を確かめる」は、E2E からサーバのファイルを見る手段が無いので行っていない。ブラウザで開いた応答だけを読んだ");

type 期待 = "200" | "octet" | "XML構造" | "空文字" | "XMLに含まれる" | "要素10件" | "要素1件" | "要素3件" | "ファイル";

/** 店舗1つのケース。パスを開き（必要なら2回）、期待結果の形に合わせて応答を確かめる */
function 一店舗のケース(n: string, 旧: boolean, 期待: 期待, opt: { 回数?: number; 呼び名?: string } = {}): (ctx: CaseCtx) => Promise<void> {
  return async (ctx: CaseCtx) => {
    const 店舗 = 試験支店の店舗ID();
    const パス = 旧 ? 旧経路(店舗) : 経路(店舗);
    const rs: 応答[] = [];
    店舗の読み替え(opt.呼び名 ?? `〔店舗ID-A0501-${n}〕`, 店舗);
    await ctx.step(1, async () => { const r = await 開く(ctx.page, パス); rs.push(r); 見る(パス, r); });
    const 回数 = opt.回数 ?? 1;
    if (回数 === 2) await ctx.step(2, async () => { const r = await 開く(ctx.page, パス); rs.push(r); 見る(`${パス}（2回目）`, r); });
    const 残り = (回数 === 2 ? 3 : 2);
    for (let i = 残り; i <= stepsOf(ctx.c).length; i++) {
      await ctx.step(i, async () => {
        if (期待 === "ファイル") { ファイルは見ない(); return; }
        note("開発者ツールの代わりに、ブラウザで開いた応答（状態・種類・本文）を読んだ（手順1の注記）");
      });
    }
    await ctx.expected(async () => {
      const r = rs[0];
      const 方法 = `GET ${パス}`;
      switch (期待) {
        case "200": expect.soft(r.状態, `${方法} の HTTP ステータス`).toBe(200); break;
        case "octet":
          expect.soft(r.種類, "応答の Content-Type").toContain("application/octet-stream");
          expect.soft(r.本文.trimStart().startsWith("<"), "応答本文が印刷情報の XML").toBe(true); break;
        case "XML構造": expect.soft(ePOSPrintの数(r), "応答本文の XML の ePOSPrint 要素（注文データ1件分）").toBe(1); break;
        case "空文字": expect.soft(r.本文, "応答本文（空文字）").toBe(""); break;
        case "XMLに含まれる": expect.soft(r.状態, `${方法} の HTTP ステータス`).toBe(200); expect.soft(ePOSPrintの数(r), "応答 XML の ePOSPrint 要素（事前準備の受注が含まれる）").toBeGreaterThan(0); break;
        case "要素10件": expect.soft(ePOSPrintの数(r), "応答 XML の ePOSPrint 要素の数").toBe(10); break;
        case "要素1件": expect.soft(ePOSPrintの数(r), "応答 XML の、事前準備の受注の ePOSPrint 要素の数").toBe(1); break;
        case "要素3件": expect.soft(ePOSPrintの数(r), "応答 XML の ePOSPrint 要素の数").toBe(3); break;
        case "ファイル":
          // 印刷の記録のファイルは、印刷情報を返す処理の中で保存される。ブラウザで開いた要求がその処理に届いたか（HTTP 200）で見る
          expect.soft(rs.map((x) => x.状態), `${方法} が印刷情報を返す処理に届いた（HTTP 200。ファイルの保存はこの処理の中）`).toEqual(rs.map(() => 200)); break;
      }
    });
  };
}

// ── 旧経路（/order/prints/{店舗ID}）のケース ──
caseTest("IT-A05-01-001", 一店舗のケース("001", true, "200"));
caseTest("IT-A05-01-002", 一店舗のケース("002", true, "octet"));
caseTest("IT-A05-01-003", 一店舗のケース("003", true, "XML構造"));
caseTest("IT-A05-01-005", 一店舗のケース("005", true, "XMLに含まれる"));
caseTest("IT-A05-01-006", 一店舗のケース("006", true, "空文字"));
caseTest("IT-A05-01-008", 一店舗のケース("008", true, "XMLに含まれる"));
caseTest("IT-A05-01-009", 一店舗のケース("009", true, "XMLに含まれる"));
caseTest("IT-A05-01-010", 一店舗のケース("010", true, "XMLに含まれる"));
caseTest("IT-A05-01-013", 一店舗のケース("013", true, "XMLに含まれる"));
caseTest("IT-A05-01-014", 一店舗のケース("014", true, "XMLに含まれる"));
caseTest("IT-A05-01-015", 一店舗のケース("015", true, "XMLに含まれる"));
caseTest("IT-A05-01-016", 一店舗のケース("016", true, "XMLに含まれる"));
caseTest("IT-A05-01-017", 一店舗のケース("017", true, "XMLに含まれる"));
caseTest("IT-A05-01-011", 一店舗のケース("011", true, "要素10件"));
caseTest("IT-A05-01-012", 一店舗のケース("012", true, "要素1件"));

// ── 004 店舗ごとに、その店舗の受注だけが返る（店舗A＝試験支店・店舗B＝本店に読み替え） ──
caseTest("IT-A05-01-004", async (ctx: CaseCtx) => {
  const A = 試験支店の店舗ID(), B = 本店の店舗ID;
  const rs: 応答[] = [];
  店舗の読み替え("〔店舗ID-A0501-004A〕", A);
  店舗の読み替え("〔店舗ID-A0501-004B〕", B);
  await ctx.step(1, async () => { const r = await 開く(ctx.page, 旧経路(A)); rs.push(r); 見る(旧経路(A), r); });
  await ctx.step(2, async () => { const r = await 開く(ctx.page, 旧経路(B)); rs.push(r); 見る(旧経路(B), r); });
  await ctx.expected(async () => {
    expect.soft(rs.map((r) => r.状態), "店舗A・店舗Bの応答の HTTP ステータス").toEqual([200, 200]);
    expect.soft(rs.map((r) => ePOSPrintの数(r)), "店舗A・店舗Bの応答の ePOSPrint 要素の数（それぞれの店舗の受注1件だけ）").toEqual([1, 1]);
  });
});

// ── 新しい経路（/api/order/print/direct/{店舗ID}）のケース ──
caseTest("IT-A05-01-023", 一店舗のケース("023", false, "XMLに含まれる"));
caseTest("IT-A05-01-024", 一店舗のケース("024", false, "XMLに含まれる"));
caseTest("IT-A05-01-029", 一店舗のケース("029", false, "要素3件"));
caseTest("IT-A05-01-030", 一店舗のケース("030", false, "要素1件"));
caseTest("IT-A05-01-035", 一店舗のケース("035", false, "要素1件"));
caseTest("IT-A05-01-036", 一店舗のケース("036", false, "要素1件"));
caseTest("IT-A05-01-038", 一店舗のケース("038", false, "要素1件"));
caseTest("IT-A05-01-041", 一店舗のケース("041", false, "要素1件"));
caseTest("IT-A05-01-043", 一店舗のケース("043", false, "要素1件"));
caseTest("IT-A05-01-045", 一店舗のケース("045", false, "要素1件"));
caseTest("IT-A05-01-049", 一店舗のケース("049", false, "要素1件"));
caseTest("IT-A05-01-032", 一店舗のケース("032", false, "空文字"));
caseTest("IT-A05-01-033", 一店舗のケース("033", false, "空文字"));
caseTest("IT-A05-01-037", 一店舗のケース("037", false, "空文字"));
caseTest("IT-A05-01-039", 一店舗のケース("039", false, "空文字"));
caseTest("IT-A05-01-042", 一店舗のケース("042", false, "空文字"));
caseTest("IT-A05-01-044", 一店舗のケース("044", false, "空文字"));
caseTest("IT-A05-01-046", 一店舗のケース("046", false, "空文字"));
caseTest("IT-A05-01-047", 一店舗のケース("047", false, "空文字"));
caseTest("IT-A05-01-050", 一店舗のケース("050", false, "空文字"));
caseTest("IT-A05-01-040", 一店舗のケース("040", false, "空文字", { 呼び名: "〔店舗ID-A0501-040A〕" }));
caseTest("IT-A05-01-048", 一店舗のケース("048", false, "空文字", { 呼び名: "〔店舗ID-A0501-048A〕" }));
caseTest("IT-A05-01-051", 一店舗のケース("051", false, "空文字", { 呼び名: "〔店舗ID-A0501-051A〕" }));
