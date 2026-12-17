/**
 * M08-13 ブラックリストのケースが使う、フロントの会員登録・買取時の会員登録の送信操作。セレクタは持たない。
 * 画面の部品は既にあるもの（pages/front/f06_01_entry.ts の EntryPage、pages/front/f08_02_input.ts の OtcInputPage、pages/front/f08_05_confirm.ts の OtcApplyPage）を使う。
 */
import { Page } from "@playwright/test";
import { EntryPage } from "./f06_01_entry";
import { OtcInputPage } from "./f08_02_input";
import { OtcApplyPage, 申込入力, 申込者 } from "./f08_05_confirm";

export type 会員登録の入力 = {
  姓: string; 名: string; セイ: string; メイ: string;
  性別: "男性" | "女性"; 職業: string;
  都道府県: string; 住所1: string; 住所2: string;
  /** 電話番号の3つの欄（欄ごとに正本のとおり入れる） */
  電話: [string, string, string];
  メール: string; パスワード: string;
};

export type 送信の結果 = {
  /** 送信が受け付けられ、最後に開いた画面のパス */
  パス: string;
  /** 登録エラー(ブラックリスト)画面（登録エラーの画面のアドレス）か */
  登録エラー画面か: boolean;
  /** 会員登録の完了画面か */
  完了画面か: boolean;
  /** 画面の本文（空白をそろえたもの） */
  本文: string;
  /** 入力エラーなどで、確認画面・登録まで進めなかったときの理由（進めたら空） */
  進めなかった理由: string;
};

export const ブラックリストの案内文 = "ご入力いただいた内容は使用できません";

/** フロントの会員登録画面で入力して「同意して確認画面へ」→確認画面の「登録する」まで進める（会員登録を送信する） */
export async function 会員登録を送信する(page: Page, v: 会員登録の入力): Promise<送信の結果> {
  const e = new EntryPage(page);
  await e.open();
  // 電話番号の3つの欄は、正本の分け方のまま入れる（部品の入力は桁数で分けるので、そのあとに欄ごとに入れ直す）
  await e.fill({
    姓: v.姓, 名: v.名, セイ: v.セイ, メイ: v.メイ, 生年月日: ["1990", "1", "2"], 性別: v.性別, メール: v.メール, パスワード: v.パスワード,
    国: "Japan", 郵便番号: "100-0001", 都道府県: v.都道府県, 住所1: v.住所1, 住所2: v.住所2, 電話番号: v.電話.join(""), 職業: v.職業,
  });
  for (const [i, t] of v.電話.entries()) await e.f(`tel][tel0${i + 1}`).fill(t, { timeout: 30_000 });
  const sent = (await e.同意する()).sent;
  let 理由 = "";
  if (!sent || !(await e.確認画面である())) {
    理由 = `「同意して確認画面へ」を押しても確認画面へ進まなかった（画面 ${e.path}。エラー: ${(await e.エラー文()).join(" / ") || "なし"}）`;
  } else {
    await e.登録する();
  }
  return { パス: e.path, 登録エラー画面か: e.登録エラー画面か, 完了画面か: e.完了画面か, 本文: await e.本文(), 進めなかった理由: 理由 };
}

/** 買取時の会員登録（店頭買取査定申込の会員登録フォーム → 確認画面の「会員登録して申込み」）を送信する */
export async function 買取時の会員登録を送信する(page: Page, 支店URL: string, 入力: 申込入力, 申込者: 申込者, メール: string, パスワード: string): Promise<送信の結果> {
  const i = new OtcInputPage(page);
  const a = new OtcApplyPage(page);
  const path = () => new URL(page.url()).pathname;
  const 結果 = async (理由: string): Promise<送信の結果> => ({
    パス: path(), 登録エラー画面か: /\/entry\/regist_error/.test(path()), 完了画面か: /\/otcbuy\/\w+\/complete$/.test(path()),
    本文: (await page.locator("body").innerText({ timeout: 30_000 })).replace(/\s+/g, " "), 進めなかった理由: 理由,
  });
  await i.申込前ログイン画面を開く(支店URL, "ja");
  await a.アカウントなしで進む();
  await a.入力する(入力, 申込者);
  await i.次のページへ進むを押す();
  if (!(await i.会員登録フォームか())) return 結果(`申込情報の入力のあと、会員登録フォームへ進まなかった（画面 ${path()}）`);
  await i.会員登録の値を入れる(メール, パスワード);
  await i.会員登録ありで進むを押す();
  if (!/\/otcbuy\/\w+\/confirm$/.test(path())) return 結果(`会員登録フォームのあと、確認画面へ進まなかった（画面 ${path()}。誤り: ${(await i.会員登録フォームの誤り()).join(" / ") || "なし"}）`);
  await a.確定する();
  return 結果("");
}
