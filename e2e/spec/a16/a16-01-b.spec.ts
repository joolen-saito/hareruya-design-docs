/**
 * A16-01 トップバナー情報取得（GET /topBanner/{バナーID}）の 001・002・004（2026-12-04 足した）。正本: cases/A16-01_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a16-01-b.ts。記録: review/A16-01_progress_2026-12-04.md
 * 判定済みの 005 の spec（a16-01.spec.ts）の指紋を変えないよう、別のファイルにした。
 * 「ブラウザの開発者ツールで要求を送り、Network で応答を見る」の代わりに、試験ブラウザから認証情報なしで GET を送り、
 * HTTP ステータスと応答本文を読む（005・A16-02 と同じ）。送り先は API サーバー（config/env.ts の API_BASE_URL）。
 * 001・002 の決まったID（116011001・116012001）は、開発環境にある既存のトップバナーの ID に読み替える（共有の設定を書き換えない。シードの説明）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import * as db from "../../db/a16_01";
import { 取得する, 応答 } from "../../pages/api/a16_02_top_banners";
import "../../seeds/a16-01";
import "../../seeds/a16-01-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 道具 = "開発者ツールのネットワークパネルの代わりに、試験ブラウザから認証情報を付けずに GET を送り、応答の HTTP ステータスと本文を読む";
const 組か = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

caseTest("IT-A16-01-001", async ({ page, notes, step, expected }) => {
  const id = Number(notes.get("〔トップバナーID-A1601-001〕"));
  let r!: 応答;
  await step(1, async () => {
    supplement(道具);
    supplement(`決まったID 116011001 は、開発環境にある既存のトップバナー ID ${id}（表示タイプ 1・言語ID 1 だけ）に読み替えた（共有の設定を書き換えない）`);
  });
  await step(2, async () => { r = await 取得する(page, `/topBanner/${id}`); note(`GET /topBanner/${id}（認証情報なし）・応答 HTTP ${r.ステータス}・本文の先頭 ${r.本文.slice(0, 300)}`); });
  await step(3, async () => { note(`要求メソッド GET・HTTP ステータス ${r.ステータス}・応答本文が JSON として読めるか ${r.json !== null}`); });
  await expected(async () => {
    expect.soft(r.ステータス, "認証情報を付けない GET の HTTP ステータス").toBe(200);
    expect.soft(組か(r.json), "応答本文が JSON のオブジェクト").toBe(true);
    expect.soft(組か(r.json) ? r.json.id : undefined, `応答の id がトップバナーID ${id}`).toBe(id);
  });
});

caseTest("IT-A16-01-002", async ({ page, notes, step, expected }) => {
  const id = Number(notes.get("〔トップバナーID-A1601-002〕"));
  let d: db.バナーの値 | null = null;
  let r!: 応答;
  await step(1, async () => {
    supplement(`決まったID 116012001 は、開発環境にある既存のトップバナー ID ${id}（表示タイプ 1・言語ID 1 だけ）に読み替えた（共有の設定を書き換えない）`);
    d = db.バナーを読む(id);
    note(`DB のトップバナー ID ${id}: ${JSON.stringify(d)}`);
  });
  await step(2, async () => { supplement(道具); r = await 取得する(page, `/topBanner/${id}`); note(`GET /topBanner/${id}・応答 HTTP ${r.ステータス}・本文 ${r.本文.slice(0, 500)}`); });
  await step(3, async () => { note("応答 JSON の構造・値型・値を DB の値と比べる"); });
  await expected(async () => {
    const j = 組か(r.json) ? r.json : {};
    const want = d!;
    expect.soft(組か(r.json), "応答本文がトップバナー1件を表す JSON のオブジェクト").toBe(true);
    expect.soft(Number.isInteger(j.id), "id が数字（整数）型").toBe(true);
    expect.soft(Number.isInteger(j.disp_type), "disp_type が数字（整数）型").toBe(true);
    expect.soft(typeof j.image_url, "image_url が文字型").toBe("string");
    expect.soft(typeof j.link, "link が文字型").toBe("string");
    expect.soft(j.id, "id が DB の値").toBe(want.ID);
    expect.soft(j.disp_type, "disp_type が DB の値").toBe(want.表示タイプ);
    expect.soft(j.image_url, "image_url が DB の値").toBe(want.画像URL);
    expect.soft(j.link, "link が DB の値").toBe(want.リンク先);
    const langs = Array.isArray(j.languages) ? (j.languages as unknown[]) : null;
    expect.soft(langs !== null, "languages が配列").toBe(true);
    const got = (langs ?? []).filter(組か);
    expect.soft(got.every((l) => Number.isInteger(l.id)), "languages 内の id が数字（整数）型").toBe(true);
    expect.soft(got.every((l) => typeof l.name_jp === "string" && typeof l.name_en === "string" && typeof l.code === "string"), "languages 内の name_jp・name_en・code が文字型").toBe(true);
    const 並べた = got.map((l) => ({ ID: l.id, 名日: l.name_jp, 名英: l.name_en, コード: l.code })).sort((a, b) => Number(a.ID) - Number(b.ID));
    expect.soft(並べた, "languages の値が DB の紐づく言語の値").toEqual(want.言語);
  });
});

caseTest("IT-A16-01-004", async ({ page, step, expected }) => {
  let r!: 応答;
  await step(1, async () => { supplement(道具); r = await 取得する(page, "/topBanner/116014999"); note(`GET /topBanner/116014999（認証情報なし）・応答 HTTP ${r.ステータス}・本文 ${r.本文.slice(0, 300)}`); });
  await step(2, async () => { note(`HTTP ステータス ${r.ステータス}・応答本文が JSON として読めるか ${r.json !== null}`); });
  await expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(404);
    expect.soft(組か(r.json), "応答本文が JSON のオブジェクト").toBe(true);
    const keys = 組か(r.json) ? Object.keys(r.json).sort() : [];
    expect.soft(keys, "応答本文の項目が code と message の2項目").toEqual(["code", "message"]);
    expect.soft(組か(r.json) ? r.json.code : undefined, "code").toBe(404);
    expect.soft(組か(r.json) ? r.json.message : undefined, "message").toBe("Not Found");
  });
});
