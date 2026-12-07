/**
 * M05-24 出荷実績入力用CSV出力 → 出荷実績インポート登録（020）。正本: cases/M05-24_test_cases.tsv
 * 2026-12-07 判断待ち3番の依頼者決定「3-aはおすすめ」: 本店の送信元・返信先のメールアドレスは、1本だけで流す回で書き換えて戻す（seeds/m05-24-r.ts）。
 * - ダウンロードしたCSVの出荷日・送り状No.の欄だけを書き換え、ほかの欄・文字コード・改行・BOM はダウンロードのままにして取り込む。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { csvLine, decodeCsvBytes, parseCsv } from "../../lib/csv";
import { loginAdmin } from "../../lib/session";
import { 配送先の発送日 } from "../../db/m05_24_r";
import { encodeShiftJis } from "../../pages/admin/m03_41_csv_file";
import { ResultCsvStandbyPage, ダウンロードの結果 } from "../../pages/admin/m05_07_24_csv";
import { ShippingResultImportPage, アップロード結果 } from "../../pages/admin/m05_26_import";
import { M0524_ADMIN, 作ったものの } from "../../seeds/m05-24";
import "../../seeds/m05-24-r";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** ダウンロードしたCSVの、注文番号の行の 出荷日・送り状No. の欄だけを書き換えた中身（文字コード・BOM・改行はダウンロードのまま） */
function 書き換える(bytes: Buffer, 注文番号: string, 出荷日: string, 送り状: string): { 中身: Buffer; 内容: string; 文字コード: string } {
  const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  let utf8 = true;
  try { new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { utf8 = false; }
  const text = decodeCsvBytes(bytes);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const rows = parseCsv(text);
  const [head, ...body] = rows;
  const i日 = head.findIndex((h) => h.trim() === "出荷日");
  const i送 = head.findIndex((h) => /^送り状No\.?$/.test(h.trim()));
  const i番 = head.findIndex((h) => h.trim() === "注文番号");
  if (i日 < 0 || i送 < 0 || i番 < 0) throw new Error(`ダウンロードしたCSVの見出しに 出荷日・送り状No.・注文番号 のどれかが無い（${JSON.stringify(head)}）`);
  const hit = body.filter((r) => r[i番] === 注文番号);
  if (hit.length !== 1) throw new Error(`ダウンロードしたCSVに注文番号 ${注文番号} の行が ${hit.length} 件`);
  hit[0][i日] = 出荷日; hit[0][i送] = 送り状;
  const out = [head, ...body].map(csvLine).join(eol) + (/\r?\n$/.test(text) ? eol : "");
  const 中身 = utf8 ? Buffer.concat([bom ? Buffer.from([0xef, 0xbb, 0xbf]) : Buffer.alloc(0), Buffer.from(out, "utf-8")]) : encodeShiftJis(out);
  return { 中身, 内容: out, 文字コード: utf8 ? `UTF-8${bom ? "（BOM あり）" : ""}` : "シフトJIS" };
}

caseTest("IT-M05-24-020", async ({ page, notes, step, expected }) => {
  supplement("本店の送信元・返信先のメールアドレスは、1本だけで流す回でシードが書き換え、ケースの終わりに全項目を画面で戻して確かめる（判断待ち3番・2026-12-07 依頼者「3-aはおすすめ」）。送信エラー通知メールアドレスは書き換えない");
  await loginAdmin(page, M0524_ADMIN);
  const v = 作ったものの("S-M05-24-IMPORT-020");
  const リスト = notes.get("〔出荷指示リストID-M0524-020〕");
  const 注文番号 = notes.get("〔注文番号-M0524-020〕");
  const 受注ID = notes.get("〔受注ID-M0524-020〕");
  const 配送先ID = notes.get("〔配送先ID-M0524-020〕");
  const 出荷日 = "2026/09/03 12:34:56", 送り状 = "5248001";
  const s = new ResultCsvStandbyPage(page);
  let r!: ダウンロードの結果;
  let file!: { 名前: string; 中身: Buffer };
  let up!: アップロード結果;
  let 後: string | null = null;
  const 前 = 配送先の発送日(配送先ID);
  note(`取込の前の配送先ID ${配送先ID} の発送日: ${前 ?? "未設定"}`);
  await step(1, async () => { const st = await s.詳細を開く(リスト); note(`出荷指示（出荷待ち）詳細画面（出荷指示リストID ${リスト}）の応答 ${st}`); });
  await step(2, async () => {
    await s.受注を選ぶ([受注ID]);
    r = await s.出荷実績入力用CSVを押す();
    note(`ダウンロード: ${r.ファイル名 ?? "なし"}・移った先: ${r.移った先 || "（移らない）"}${r.画面のエラー.length ? `・エラー「${r.画面のエラー.join(" / ")}」` : ""}`);
    if (!r.バイト列 || !r.ファイル名) throw new Error("出荷実績入力用CSVがダウンロードされない");
    await test.info().attach(`ダウンロードしたCSV ${r.ファイル名}`, { body: r.バイト列, contentType: "text/csv" });
  });
  await step(3, async () => {
    const w = 書き換える(r.バイト列!, 注文番号, 出荷日, 送り状);
    file = { 名前: r.ファイル名!, 中身: w.中身 };
    await test.info().attach(`取り込むCSV ${file.名前}`, { body: file.中身, contentType: "text/csv" });
    note(`出荷日に「${出荷日}」、送り状No.に「${送り状}」を入れて保存した（${w.文字コード}）。内容: ${JSON.stringify(w.内容)}`);
  });
  await step(4, async () => {
    const im = new ShippingResultImportPage(page);
    await im.open();
    up = await im.アップロードする(file);
    note(`取込の結果: 応答 ${up.応答}・完了「${up.完了.join(" / ")}」・エラー「${up.エラー.join(" / ")}」・システムエラー ${up.システムエラー}`);
  });
  await step(5, async () => { 後 = 配送先の発送日(配送先ID); note(`DB の注文番号 ${注文番号} の配送先（配送先ID ${配送先ID}）の発送日: ${後 ?? "未設定"}`); });
  void v;
  await expected(async () => {
    expect.soft(後, `注文番号 ${注文番号} の配送先の発送日が「${出荷日}」に更新される`).toBe(出荷日);
  });
});
