/**
 * M16-02 画像設定（トップバナー管理）: 一覧の上限（2000件）を見るケース（006・007）の準備と後始末で、画像を大量にアップロード・削除する。
 *
 * 画面の「アップロード」は1回に1ファイルしか送れない（TopBannerUploadType のファイル欄は1つ）。2000件を画面の操作で送ると、
 * 送るたびに一覧（保管先の全件の読み取り）を描き直して時間が掛かるので、画像設定画面を開いたうえで、そのフォーム（店舗・ファイル・
 * なりすまし対策トークン）と同じ中身の要求を、画面の中から並べて送る（移った先の画面は読まない）。削除も、一覧の行の「削除」のリンクと
 * 同じ要求（リンクの対象ファイル・トークン）を画面の中から送る。画面の作りはアプリのテンプレート（admin/Data/top_banner.twig）と
 * TopBannerController で確かめた（アップロードの成功は 303 の移動、入力の誤りは 200 で画面の出し直し）。
 * ケースの手順（画面を開く・絞り込む・行を数える）は TopBannerPage の操作で行う。この部品は準備と後始末だけに使う。
 */
import fs from "node:fs";
import { expect, Page } from "@playwright/test";
import { TopBannerPage } from "./m16_02_top_banner";

export type 大量の結果 = { 成功: number; 失敗: number; 失敗の例: string[] };

/** アップロード欄の店舗の選択肢から、店名の店舗の値（店舗ID）を読む */
async function 店舗の値(p: TopBannerPage, 店名: string): Promise<string> {
  const opts = await p.アップロード欄の店舗.locator("option").evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => ({ v: o.value, t: (o.textContent ?? "").replace(/\s+/g, " ").trim() })));
  const hit = opts.filter((o) => o.t === 店名);
  if (hit.length !== 1) throw new Error(`アップロード欄の店舗に「${店名}」がちょうど1件ない（${hit.length}件）`);
  return hit[0].v;
}

/**
 * 画像設定画面を開き、店名の店舗へ file を 件数 回アップロードする（並列 本ずつ）。
 * ファイル名は画面（アプリ）が採番する（月日時分秒＋一意の値）。
 */
export async function 画像を大量にアップロードする(page: Page, 店名: string, file: string, 件数: number, 並列 = 6): Promise<大量の結果> {
  const p = new TopBannerPage(page);
  await p.開く();
  const 店舗 = await 店舗の値(p, 店名);
  const token = await p.アップロードのフォーム.locator('input[name="top_banner_upload[_token]"]').inputValue();
  expect(token, "アップロードのフォームのなりすまし対策トークン").not.toBe("");
  const action = (await p.アップロードのフォーム.getAttribute("action")) || new URL(page.url()).pathname;
  const name = file.split("/").pop() ?? "upload.png";
  const b64 = fs.readFileSync(file).toString("base64");
  return page.evaluate(async ({ action, 店舗, token, name, b64, 件数, 並列 }) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    let next = 0, 成功 = 0, 失敗 = 0;
    const 失敗の例: string[] = [];
    const one = async (): Promise<void> => {
      for (;;) {
        const i = next++;
        if (i >= 件数) return;
        let ok = false, why = "";
        for (let t = 0; t < 3 && !ok; t++) {
          const fd = new FormData();
          fd.append("top_banner_upload[base_info]", 店舗);
          fd.append("top_banner_upload[_token]", token);
          fd.append("top_banner_upload[file]", new Blob([bin], { type: "image/png" }), name);
          try {
            const res = await fetch(action, { method: "POST", body: fd, redirect: "manual", credentials: "same-origin" });
            ok = res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400);
            if (!ok) why = `応答 ${res.status}`;
          } catch (e) { why = String(e); }
        }
        if (ok) 成功++; else { 失敗++; if (失敗の例.length < 5) 失敗の例.push(`${i + 1}件目: ${why}`); }
      }
    };
    await Promise.all(Array.from({ length: 並列 }, () => one()));
    return { 成功, 失敗, 失敗の例 };
  }, { action, 店舗, token, name, b64, 件数, 並列 });
}

/**
 * 「アップロードした店舗」を店名にした一覧の行の「削除」と同じ要求を送り、その店舗の画像をすべて消す（一覧は最大2000件なので、無くなるまで繰り返す）。
 * 残った件数を返す（0なら全部消えた）。
 */
export async function 店舗の画像をすべて消す(page: Page, 店名: string, 並列 = 6): Promise<number> {
  const p = new TopBannerPage(page);
  let 前 = -1;
  for (let round = 0; round < 6; round++) {
    await p.開く();
    await p.絞り込みを選ぶ(店名);
    const links = await p.画像の行.evaluateAll((rows) => rows.map((r) => {
      const a = Array.from(r.querySelectorAll("a")).find((x) => (x.textContent ?? "").trim() === "削除");
      return a ? { href: a.getAttribute("href") ?? "", token: a.getAttribute("token-for-anchor") ?? "" } : null;
    }).filter((x): x is { href: string; token: string } => !!x && !!x.href));
    if (links.length === 0) return 0;
    if (links.length === 前) break; // 消えていない
    前 = links.length;
    await page.evaluate(async ({ links, 並列 }) => {
      let next = 0;
      const one = async (): Promise<void> => {
        for (;;) {
          const i = next++;
          if (i >= links.length) return;
          const body = new URLSearchParams({ _method: "DELETE", _token: links[i].token });
          await fetch(links[i].href, { method: "POST", body, redirect: "manual", credentials: "same-origin", headers: { "Content-Type": "application/x-www-form-urlencoded" } }).catch(() => undefined);
        }
      };
      await Promise.all(Array.from({ length: 並列 }, () => one()));
    }, { links, 並列 });
  }
  await p.開く();
  await p.絞り込みを選ぶ(店名);
  return p.画像の行.count();
}

/** 「アップロードした店舗」を店名にした一覧の画像の行の数 */
export async function 店舗の画像の数(page: Page, 店名: string): Promise<number> {
  const p = new TopBannerPage(page);
  await p.開く();
  await p.絞り込みを選ぶ(店名);
  return p.画像の行.count();
}
