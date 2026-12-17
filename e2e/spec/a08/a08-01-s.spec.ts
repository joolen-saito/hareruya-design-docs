/**
 * A08-01 トップバナーIDのトップバナー情報を取得（GET /topBanner/{トップバナーID}）の 001・003・005（-s。2026-12-01）。正本: cases/A08-01_test_cases.tsv
 * 要求の送り方・「開発者ツールの代わり」は a08-01-r.spec.ts（002・006）と同じ。固定ID・言語ID・画像URLは、シードで読み替えた値（振られた番号・既存の言語・実行の印つきの画像URL）を使う。
 * 正本の値（言語コード ja・en、英語名 Japanese）と既存の言語の値が違うところは、読み替えず、期待結果のとおりに確かめて不合格として記録する（依頼者決定 2026-12-01）。
 * ケースの終わりに、足した E2E のバナーと言語の紐づけを片づける。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { バナーを読む } from "../../db/a08_r";
import { 目印のバナーを紐づけごと片づける, 紐づく言語を読む, 紐づく言語 } from "../../db/a08_01_s";
import { トップバナーを取得する, 応答 } from "../../pages/api/a08_01_r";
import { 振られた番号を引く } from "../../seeds/a08-01-r";
import { バナー定め } from "../../seeds/a08-01-s";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 代わり = "ブラウザで開いて開発者ツールの Network で見る代わりに、試験ブラウザから GET を送り、応答の HTTP ステータスと本文（JSON）を読む";
const o = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const 配列 = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as unknown[]).map((x) => o(x) ?? {}) : []);

/** 正本の値（シード表の言語の定め） */
const 正本の言語: Record<string, { 名日: string; 名英: string; コード: string }> = {
  JP: { 名日: "日本語", 名英: "Japanese", コード: "ja" },
  EN: { 名日: "英語", 名英: "English", コード: "en" },
};
/** 既存の言語（言語コードJP・EN）を、正本の言語のどれに読み替えたか */
const 読み替え先 = (l: 紐づく言語): string => (l.コード === "JP" ? "JP" : l.コード === "EN" ? "EN" : "");

function 読み替えの注記(番号: "001" | "003" | "005", id: string, 画像URL: string, 言語: 紐づく言語[]): string {
  const d = バナー定め[番号];
  return `トップバナーID は振られた番号 ${id} に、画像URLは末尾に実行の印を付けた値「${画像URL}」に、言語は既にある ` +
    `${言語.map((l) => `${l.名日}（言語ID ${l.id}・言語コード ${l.コード}・英語名 ${l.名英}）`).join("・")} に読み替えた（正本の固定ID・言語IDは使わない。比較用のバナー（表示タイプ1）は足していない）。正本の画像URLは ${d.画像URL}`;
}

/** 応答の languages の1要素を、正本の言語の値と比べる（食い違えば不合格） */
function 言語を正本と比べる(応答の言語: Record<string, unknown> | undefined, l: 紐づく言語, ラベル: string): void {
  const 正本 = 正本の言語[読み替え先(l)];
  expect.soft(応答の言語, `${ラベル}が languages に含まれる（言語ID ${l.id}）`).toBeDefined();
  expect.soft(応答の言語?.nameJp, `${ラベル}の nameJp`).toBe(正本?.名日);
  expect.soft(応答の言語?.nameEn, `${ラベル}の nameEn（正本の値）`).toBe(正本?.名英);
  expect.soft(応答の言語?.code, `${ラベル}の code（正本の値）`).toBe(正本?.コード);
}

// ---- 001: ID 指定の取得（全項目と型） ----
caseTest("IT-A08-01-001", async ({ page, step, expected }) => {
  const id = 振られた番号を引く("トップバナーID001");
  const 画像URL = 振られた番号を引く("画像URL001");
  const d = バナー定め["001"];
  let r!: 応答;
  let 言語: 紐づく言語[] = [];
  try {
    await step(1, async () => {
      const b = バナーを読む(id);
      言語 = 紐づく言語を読む(id);
      note(`DB: トップバナーID ${id}・${JSON.stringify(b)}・紐づく言語 ${言語.map((l) => `${l.id}（${l.コード}）`).join("・")}`);
      supplement(読み替えの注記("001", id, 画像URL, 言語));
      expect.soft(b?.画像URL, "DB の画像URL（印を付けた値）").toBe(画像URL);
      expect.soft(String(b?.画像URL).startsWith(d.画像URL), "印を付ける前の値が正本の画像URL").toBe(true);
      expect.soft(b?.リンク, "DB のリンク先URL").toBe(d.リンク);
      expect.soft(b?.表示タイプ, "DB の表示タイプ").toBe("0");
      expect.soft(言語.length, "紐づく言語が日本語・英語の2件").toBe(2);
    });
    await step(2, async () => { r = await トップバナーを取得する(page, id); note(`GET /topBanner/${id}・HTTP ${r.ステータス}`); });
    await step(3, async () => { note(代わり); note(`応答 JSON: ${r.本文.slice(0, 600)}`); });
    await expected(async () => {
      const j = o(r.json);
      expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
      expect.soft(j !== null, "応答 JSON がオブジェクト").toBe(true);
      expect.soft(j?.id, "id").toBe(Number(id));
      expect.soft(j?.imageUrl, "imageUrl（印を付けた値）").toBe(画像URL);
      expect.soft(j?.link, "link").toBe(d.リンク);
      expect.soft(j?.dispType, "dispType").toBe(0);
      expect.soft(Number.isInteger(j?.id), "id が integer").toBe(true);
      expect.soft(Number.isInteger(j?.dispType), "dispType が integer").toBe(true);
      expect.soft(typeof j?.imageUrl, "imageUrl が string").toBe("string");
      expect.soft(typeof j?.link, "link が string").toBe("string");
      const ls = 配列(j?.languages);
      expect.soft(Array.isArray(j?.languages), "languages が配列").toBe(true);
      expect.soft(ls.length, "languages の件数（日本語・英語の2件）").toBe(2);
      for (const l of 言語) {
        const x = ls.find((e) => e.id === Number(l.id));
        言語を正本と比べる(x, l, `言語ID ${l.id}（正本では${正本の言語[読み替え先(l)]?.名日 ?? "?"}）`);
        expect.soft(Number.isInteger(x?.id), `言語ID ${l.id} の languages.id が integer`).toBe(true);
        expect.soft(typeof x?.nameJp === "string" && typeof x?.nameEn === "string" && typeof x?.code === "string", `言語ID ${l.id} の nameJp・nameEn・code が string`).toBe(true);
        // 補い: 応答が、DB にある言語の値と一致するか（正本の値との食い違いが、アプリの誤りか開発環境の言語の値かを切り分ける）
        expect.soft([x?.nameJp, x?.nameEn, x?.code], `（補い）言語ID ${l.id} の応答が DB の言語の値と一致`).toEqual([l.名日, l.名英, l.コード]);
      }
    });
  } finally {
    目印のバナーを紐づけごと片づける("IT-A08-01-001: ケースの後始末", d.画像URL);
  }
});

// ---- 003: 応答の項目名と値（5項目だけ・DB と一致） ----
caseTest("IT-A08-01-003", async ({ page, step, expected }) => {
  const id = 振られた番号を引く("トップバナーID003");
  const 画像URL = 振られた番号を引く("画像URL003");
  const d = バナー定め["003"];
  let r!: 応答;
  let 言語: 紐づく言語[] = [];
  let b: ReturnType<typeof バナーを読む> = null;
  try {
    await step(1, async () => { r = await トップバナーを取得する(page, id); note(`GET /topBanner/${id}・HTTP ${r.ステータス}`); supplement(`トップバナーID は振られた番号 ${id} に、画像URLは末尾に実行の印を付けた値「${画像URL}」に、言語は既にある日本語・英語に読み替えた（比較用のバナー（表示タイプ1）は足していない）`); });
    await step(2, async () => { note(代わり); note(`応答 JSON: ${r.本文.slice(0, 600)}`); });
    await step(3, async () => {
      b = バナーを読む(id);
      言語 = 紐づく言語を読む(id);
      note(`DB: トップバナーID ${id}・${JSON.stringify(b)}・紐づく言語 ${言語.map((l) => `${l.id}（${l.コード}・${l.名日}・${l.名英}）`).join("・")}`);
    });
    await expected(async () => {
      const j = o(r.json);
      const keys = Object.keys(j ?? {}).sort();
      expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
      expect.soft(keys, "応答 JSON の項目が id・imageUrl・link・dispType・languages の5項目だけ").toEqual(["dispType", "id", "imageUrl", "languages", "link"]);
      expect.soft(keys.filter((k) => /price|amount|tax|point|stock|quantity|金額|税|ポイント|在庫/i.test(k)), "金額・税・ポイント・在庫数量に当たる項目を持たない").toEqual([]);
      expect.soft(j?.id, "id（DB の値）").toBe(Number(b?.id));
      expect.soft(j?.imageUrl, "imageUrl（DB の値）").toBe(b?.画像URL);
      expect.soft(String(b?.画像URL).startsWith(d.画像URL) && b?.画像URL === 画像URL, "DB の画像URLは、正本の画像URLに実行の印を付けた値").toBe(true);
      expect.soft(j?.link, "link（DB の値）").toBe(b?.リンク);
      expect.soft(j?.dispType, "dispType（DB の値）").toBe(Number(b?.表示タイプ));
      const ls = 配列(j?.languages);
      expect.soft(ls.length, "languages の件数（DB の関連言語の数）").toBe(言語.length);
      for (const l of 言語) {
        const x = ls.find((e) => e.id === Number(l.id));
        expect.soft([x?.id, x?.nameJp, x?.nameEn, x?.code], `言語ID ${l.id} の languages（DB の値）`).toEqual([Number(l.id), l.名日, l.名英, l.コード]);
      }
    });
  } finally {
    目印のバナーを紐づけごと片づける("IT-A08-01-003: ケースの後始末", d.画像URL);
  }
});

// ---- 005: 関連言語が1件のバナー ----
caseTest("IT-A08-01-005", async ({ page, step, expected }) => {
  const id = 振られた番号を引く("トップバナーID005");
  const 画像URL = 振られた番号を引く("画像URL005");
  const 言語ID = 振られた番号を引く("言語ID005-1");
  const d = バナー定め["005"];
  let r!: 応答;
  try {
    await step(1, async () => {
      const 言語 = 紐づく言語を読む(id);
      note(`DB: トップバナーID ${id} に紐づく言語 ${言語.map((l) => `${l.id}（${l.コード}・${l.名日}・${l.名英}）`).join("・")}`);
      supplement(読み替えの注記("005", id, 画像URL, 言語));
      expect(言語.map((l) => l.id), "紐づく言語が日本語（言語ID " + 言語ID + "）の1件だけ").toEqual([言語ID]);
    });
    await step(2, async () => { r = await トップバナーを取得する(page, id); note(`GET /topBanner/${id}・HTTP ${r.ステータス}`); });
    await step(3, async () => { note(代わり); note(`応答 JSON: ${r.本文.slice(0, 600)}`); });
    await expected(async () => {
      const j = o(r.json);
      const ls = 配列(j?.languages);
      expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
      expect.soft(j?.imageUrl, "imageUrl（印を付けた値）").toBe(画像URL);
      expect.soft(Array.isArray(j?.languages), "languages が配列").toBe(true);
      expect.soft(ls.length, "languages が1要素").toBe(1);
      expect.soft(ls[0]?.id, "languages の言語ID（日本語）").toBe(Number(言語ID));
      expect.soft(ls[0]?.nameJp, "nameJp").toBe("日本語");
      expect.soft(ls[0]?.nameEn, "nameEn").toBe("Japanese");
      expect.soft(ls[0]?.code, "code").toBe("ja");
    });
  } finally {
    目印のバナーを紐づけごと片づける("IT-A08-01-005: ケースの後始末", d.画像URL);
  }
});
