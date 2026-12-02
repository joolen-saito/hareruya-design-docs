/**
 * F09-02 デッキ検索結果 のシードの作り方（画面操作）。正本: cases/F09-02_seed_data.tsv
 *
 * - 操作する管理者: 全権限の管理者（SETUP_ADMIN）。フォーマット・アーキタイプ・デッキ・デッキタグ・カードは店舗に属さないので、
 *   編集可能店舗を持たない全権限の管理者で足りる（F09-01 と同じ）。
 * - 既存デッキの削除（シード表の「デッキ一覧で条件を入れずに検索し、全件を選んで一括削除」）は行わない（PM 方針 2026-11-09:
 *   ほかのデータを広く消すシードは書かない）。このファイルが作るのは、検索条件がこのケースのフォーマット・アーキタイプ・
 *   デッキタグ・プレイヤー名だけに当たるケースか、期待結果がほかのデッキの有無に関わらないケース（表示件数の選択肢・
 *   HTTP ステータス）のシードだけ。ほかのデッキが残る状態で作るので、判定は条件付き。
 * - 決め打ちの識別の値（フォーマット名・アーキタイプ名・プレイヤー名・大会名・タグ名・カード名）は、「F0902-005」のような
 *   ケースの前半に実行の印を付けて作る（例: F0902-005-FMT-A → F0902-005-<印>-FMT-A）。部分一致で検索する値
 *   （プレイヤー名「F0902-021-山田」・大会名「F0902-033-TA」）も同じ形になるので、部分一致の関係は崩れない。
 * - フォーマットコード（シード表: 他と重ならない半角英数字10文字以内）: ケースの番号3桁＋フォーマットの記号1文字＋実行の印の末尾6文字。
 * - フォーマットの「任意の値」: 表示順 900・メタゲーム分析日数 30・ランキング表示 なし・メタ分布簡易化 なし・デッキ検索条件に表示 あり。
 * - デッキの「任意の値」: 開催日の時刻はシード表どおり 0時0分。順位・参加人数はシード表に無ければ空。デッキリストは公開。
 */
import { Browser, Page } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { rc, RUN_MARK } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { 行を用意する } from "../pages/admin/m14_04_master";
import { カードを登録する } from "../pages/admin/m14_card";
import { デッキを登録する } from "../pages/admin/m15_05_deck_edit";
import { CSVデッキ定義, アーキタイプを登録する, デッキをCSVで登録する, 日付, 表示日付 } from "../pages/admin/f09_01_setup";
import { デッキのアーキタイプを未設定にする, デッキの更新日時を設定する } from "../db/f09_02";
import { フォーマットを登録する } from "../pages/admin/f09_02_setup";
import { デッキ一覧 } from "../pages/admin/m15_deck";
import { buildCardCsv, downloadCardCsvTemplate, readExistingCardValues, uploadCardCsv } from "../pages/admin/card_csv";
import { カードセットを登録する } from "../pages/admin/f09_06_setup";
import { デッキ一括編集 } from "../pages/admin/m15_04_bulk_edit";
import { プレイヤー名でデッキを探す } from "../pages/admin/f09_01_setup";

/** 管理画面でデッキの成績を編集する試験管理者（シード表 S-F09-02-ADM） */
export const F0902_ADMIN: Account = { loginId: "f0902-admin", password: "Passw0rd!F0902" };

/** 正本の値「F0902-<ケース>-<名>」を、実行の印つきの値にする（印はケースの前半に付ける） */
export const N = (ケース: string, 名: string) => `${rc(`F0902-${ケース}`)}-${名}`;

const 管理画面 = <T>(browser: Browser, fn: (page: Page) => Promise<T>) =>
  withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000); return fn(page); });

const 削除しない = "シード表の「既存デッキの削除（デッキ一覧で全件を選んで一括削除）」は行わない（PM 方針: ほかのデータを広く消すシードは書かない）。"
  + "このケースの検索条件・期待結果は、このシードが作るフォーマット・アーキタイプ・タグ・名前だけに当たるか、ほかのデッキの有無に関わらないので、ほかのデッキが残る状態で作った（判定は条件付き）";

type D = {
  プレイヤー: string; フォーマット?: string; 大会?: string;
  /** 固定の開催日「yyyy-mm-dd」。日前 が無ければ使う */
  開催日?: string;
  /** 実行日の N 日前 */
  日前?: number;
  順位?: string; 参加人数?: string; 成績?: string; タグ?: string[];
  /** メインボードの欄に書くカード名（枚数1） */
  カード?: string;
  /** 大会名(英)。省略は大会名(日)と同じ */
  大会英?: string;
  /** 開催日の時刻「hh:mm」または「hh:mm:ss」。省略は 00:00。秒がある値は CSV 登録で作る（画面の入力欄は分まで） */
  時刻?: string;
  ユーザー?: boolean; 非公開?: boolean; リスト非公開?: boolean;
  /** 画面で登録したあと、DBでアーキタイプを未設定にする（画面はアーキタイプが必須のため） */
  アーキタイプなし?: boolean;
  /** デッキの代表カード（カード名の記号。計画の カードCSV の名前）。代表カード選択で選ぶ */
  代表カード?: string;
};
type 計画 = {
  ケース: string;
  /** 記号（"FMT"・"FMT-A" など）。先頭がアーキタイプのフォーマット */
  フォーマット: string[];
  アーキタイプ?: string[];
  タグ?: string[];
  /** カード名(日)の記号。カード名(英)は「<ケースの前半>-Card<連番>」 */
  カード?: string[];
  /** カードCSV登録で作る、画像URL(英語)つきのカード（カード名(英)・(日)は ケースの前半-記号。画像のファイル名は「F0902-ケース-記号.jpg」） */
  カードCSV?: string[];
  デッキ: D[];
  /** アーキタイプごとのデッキ（無ければ全デッキが アーキタイプ[0]） */
  アーキタイプの割り当て?: Record<string, string>;
  /** すべてのデッキを、デッキ登録CSVアップロードの1回で登録する（件数の多いケース。デッキリストは非公開で作る） */
  CSVで作る?: boolean;
  /** CSV登録のあと、このシードのデッキ（プレイヤー名に実行の印を持つものだけ）を、デッキ一覧の一括編集でデッキリスト公開状態＝公開にする（シード表のページ送りのケースの⑤） */
  リストを公開にする?: boolean;
  /** 画面で作ったあと、DBですべてのデッキの更新日時を「yyyy/mm/dd hh:mm:ss」にする */
  更新日時?: string;
};

const 数字だけ = (ケース: string) => ケース.replace(/\D/g, "").slice(-3);

const 印の末尾 = RUN_MARK.slice(-6).toUpperCase();

function definePlanSeed(seedId: string, p: 計画): void {
  defineSeed(seedId, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const n = (名: string) => N(p.ケース, 名);
    await 管理画面(browser, async (page) => {
      const 記号 = "ABCDEFGH";
      for (const [i, f] of p.フォーマット.entries()) {
        await フォーマットを登録する(page, { 名: n(f), コード: `${数字だけ(p.ケース)}${記号[i]}${印の末尾}`, 表示順: "900", 検索対象: true }, issue);
      }
      for (const t of p.タグ ?? []) await 行を用意する(page, "デッキタグ", n(t), n(t), `${seedId} のデッキタグ`);
      for (const [i, c] of (p.カード ?? []).entries()) {
        await カードを登録する(page, { カード名日: n(c), カード名英: n(`Card${i + 1}`), 点数で見たマナ: "0", 詳細: false }, seedId, issue);
      }
      if (p.カードCSV?.length) {
        await カードセットを登録する(page, { 名: n("SET"), 略称: `F92${数字だけ(p.ケース)}${印の末尾}`, リリース日: "2020-04-01", 特殊: false }, issue);
        const 既存 = await readExistingCardValues(page);
        const headers = await downloadCardCsvTemplate(page);
        const rows = p.カードCSV.map((c, i) => ({
          name_jp: n(c), name_en: n(c), cmc: "0", cardtype: "Creature", set: n("SET"), rarity: 既存.rarity, layout: 既存.layout,
          promotion_type: "", foil: "0", image_en: `${rc(`F0902-${数字だけ(p.ケース)}`)}-${c}.jpg`.replace(/^.*?(F0902-)/, "$1"), card_detail_id: String(既存.nextUnusedDetailId + i),
        }));
        await uploadCardCsv(page, buildCardCsv(headers, rows), `f0902_${p.ケース}_cards.csv`, `${seedId}: カードCSVアップロード`, (w) => issue(`カードCSVの警告「${w}」`));
        issue(`カードは、カードCSV登録で画像URL(英語)に画像のファイル名（${rows.map((r) => r.image_en).join("・")}）を入れて作った（画像のファイル自体は置かない。画面の画像の参照先で確かめる）。レアリティ・レイアウトは既存のカードの値（${既存.rarity}・${既存.layout}）`);
      }
      const arcs = p.アーキタイプ ?? ["ARC"];
      const アーキタイプ = (d: D) => p.アーキタイプの割り当て?.[d.プレイヤー] ?? arcs[0];
      // アーキタイプは1つのフォーマットに属し、デッキ登録画面のアーキタイプの選択肢はフォーマットで絞られる。
      // 複数のフォーマットのデッキが同じアーキタイプを持つときは、フォーマットごとに同じ名前のアーキタイプを登録する
      const 組 = [...new Set(p.デッキ.map((d) => `${アーキタイプ(d)}\t${d.フォーマット ?? p.フォーマット[0]}`))];
      for (const k of 組) {
        const [a, f] = k.split("\t");
        await アーキタイプを登録する(page, { 名: n(a), フォーマット: n(f) }, issue);
      }
      if (組.length > arcs.length) issue(`アーキタイプ ${arcs.map(n).join("・")} は、デッキのフォーマットごとに同じ名前で登録した（${組.length} 件）。アーキタイプは1つのフォーマットに属するため`);
      const 日の文字 = (d: D) => (d.日前 !== undefined ? 日付(-d.日前) : (d.開催日 ?? "2025-03-10"));
      const 秒あり = (d: D) => (d.時刻 ?? "").split(":").length === 3;
      const CSV行 = p.デッキ.filter((d) => p.CSVで作る || 秒あり(d));
      for (const d of p.デッキ) {
        if (CSV行.includes(d)) continue;
        await デッキを登録する(page, {
          デッキ種別: d.ユーザー ? "user" : "event", デッキリスト非公開: !!d.リスト非公開,
          フォーマット: n(d.フォーマット ?? p.フォーマット[0]),
          アーキタイプ: n(アーキタイプ(d)),
          タグ: d.タグ?.map(n), 公開状態: d.非公開 ? "非公開" : "公開",
          プレイヤー名: n(d.プレイヤー), イベント名日: n(d.大会 ?? "T"), イベント名英: n(d.大会英 ?? d.大会 ?? "T"),
          開催日: `${表示日付(日の文字(d))} ${d.時刻 ?? "00:00"}`, 順位: d.順位, 参加人数: d.参加人数, 成績: d.成績,
          メイン: d.カード ? `1 ${n(d.カード)}` : undefined,
          代表カード: d.代表カード ? n(d.代表カード) : undefined,
        }, issue);
      }
      if (CSV行.length) {
        if (CSV行.some((d) => d.リスト非公開 === false || d.タグ || d.成績 || d.ユーザー || d.アーキタイプなし)) throw new Error(`${seedId}: CSV登録では作れない項目（リスト公開・タグ・成績・ユーザーデッキ・アーキタイプなし）がある`);
        const rows: CSVデッキ定義[] = CSV行.map((d) => ({
          プレイヤー名: n(d.プレイヤー), フォーマット: n(d.フォーマット ?? p.フォーマット[0]), アーキタイプ: n(アーキタイプ(d)),
          イベント名英: n(d.大会英 ?? d.大会 ?? "T"), イベント名日: n(d.大会 ?? "T"),
          開催日時: `${日の文字(d)} ${(d.時刻 ?? "00:00").length === 5 ? `${d.時刻 ?? "00:00"}:00` : d.時刻}`,
          表示: !d.非公開, リスト非公開: true, 順位: d.順位, 参加人数: d.参加人数,
        }));
        await デッキをCSVで登録する(page, rows, seedId, issue);
        issue(`デッキ ${rows.length} 件を、デッキ登録CSVアップロード（1回）で登録した。開催日を秒まで指定する・件数が多いため。列の並びはCSV登録画面の見出しに合わせた。取り込み時のデッキリスト非公開フラグは1・メインリストは空（シード表に定めが無いので任意の値。ページ送りのケースは、シード表どおり取り込んだあとに一括編集で公開にする）`);
      }
      if (p.リストを公開にする) {
        // 管理画面のデッキ一覧は1ページ100件まで。101件以上（029・050）は1回の検索で全部を選べず止まっていた（11/29）。
        // プレイヤー名の先頭2文字（P0・P1 …）ごとに、印つきの語（部分一致）で探して、組ごとに一括編集する（組どうしは重ならない）
        const 組 = [...new Set(p.デッキ.map((d) => d.プレイヤー.slice(0, 2)))];
        let 合計 = 0;
        for (const 頭 of 組) {
          const 語 = n(頭);
          const 期待 = p.デッキ.filter((d) => d.プレイヤー.startsWith(頭)).length;
          const ids = await プレイヤー名でデッキを探す(page, 語);
          if (ids.length !== 期待) throw new Error(`${seedId}: プレイヤー名「${語}」で探したデッキが ${ids.length} 件（${期待} 件のはず）。デッキ一覧の1ページに収まらないか、残りがある`);
          const l = new デッキ一覧(page);
          const b = new デッキ一括編集(page);
          for (const id of ids) await b.デッキを選ぶ(l, id);
          await b.開く();
          await b.チェック("privateFlg", true);
          await b.デッキリスト公開状態を選ぶ("公開");
          const r = await b.実行する();
          if (!r.成功.length) throw new Error(`${seedId}: 一括編集でデッキリスト公開状態を公開にできない（${[...r.エラー, ...r.入力の不足].join(" / ")}）`);
          合計 += ids.length;
        }
        if (合計 !== p.デッキ.length) throw new Error(`${seedId}: 一括編集で公開にしたデッキが ${合計} 件（${p.デッキ.length} 件のはず）`);
        issue(`取り込んだあと、デッキ一覧でプレイヤー名「${n("P")}」（このシードの印つき）の ${合計} 件を、一覧の1ページ（100件）に収まるようプレイヤー名の先頭（${組.join("・")}）ごとに選び、一括編集でデッキリスト公開状態を公開にした（シード表どおり）`);
      }
      for (const d of p.デッキ.filter((x) => x.アーキタイプなし)) {
        デッキのアーキタイプを未設定にする(n(d.プレイヤー));
        issue(`DBで、プレイヤー名「${n(d.プレイヤー)}」のデッキのアーキタイプを未設定にした（画面の登録・編集はアーキタイプが必須で、未設定にできないため。画面で作ったこのシードの印つきのデッキだけに書いた）`);
      }
      if (p.更新日時) {
        for (const d of p.デッキ) デッキの更新日時を設定する(n(d.プレイヤー), p.更新日時);
        issue(`DBで、デッキの更新日時を ${p.更新日時} にした（画面に更新日時の入力欄が無いため。画面で作ったこのシードの印つきのデッキだけに書いた）`);
      }
      issue(削除しない);
    });
  });
}

// ---- 管理者 ----

defineSeed("S-F09-02-ADM", async ({ browser }) => {
  // 権限はデッキの編集ができる「システム管理者」（シード表は権限の名前を定めない。M15-05 と同じ）。所属店舗は本店
  await ensureM05Admin(browser, { 名前: "f0902試験管理者", account: F0902_ADMIN, メール: "f0902-admin@example.test" });
});

// ---- 検索条件で絞るケース ----

// シード表はアーキタイプを FMT-A に属させる。デッキB・C（FMT-B・FMT-C）のアーキタイプは、同じ名前で FMT-B・FMT-C にも登録する
definePlanSeed("S-F09-02-FORMAT-005", {
  ケース: "005", フォーマット: ["FMT-A", "FMT-B", "FMT-C"],
  デッキ: [{ プレイヤー: "PA", フォーマット: "FMT-A" }, { プレイヤー: "PB", フォーマット: "FMT-B" }, { プレイヤー: "PC", フォーマット: "FMT-C" }],
});

definePlanSeed("S-F09-02-ARCH-006", {
  ケース: "006", フォーマット: ["FMT"], アーキタイプ: ["ARC-A", "ARC-B", "ARC-C"],
  デッキ: [{ プレイヤー: "PA" }, { プレイヤー: "PB" }, { プレイヤー: "PC" }],
  アーキタイプの割り当て: { PA: "ARC-A", PB: "ARC-B", PC: "ARC-C" },
});

definePlanSeed("S-F09-02-TAG-009", {
  ケース: "009", フォーマット: ["FMT"], タグ: ["TAGX", "TAGY", "TAGZ"],
  デッキ: [{ プレイヤー: "PA", タグ: ["TAGX"] }, { プレイヤー: "PB", タグ: ["TAGY"] }, { プレイヤー: "PC", タグ: ["TAGZ"] }, { プレイヤー: "PD" }],
});

definePlanSeed("S-F09-02-TAGDUP-010", {
  ケース: "010", フォーマット: ["FMT"], タグ: ["TAGX", "TAGY"],
  デッキ: [{ プレイヤー: "PA", タグ: ["TAGX", "TAGY"] }, { プレイヤー: "PB", タグ: ["TAGX"] }],
});

definePlanSeed("S-F09-02-COMBO-021", {
  ケース: "021", フォーマット: ["FMT-A", "FMT-B"],
  デッキ: [
    { プレイヤー: "山田A", フォーマット: "FMT-A", 大会: "TA", 参加人数: "32" },
    { プレイヤー: "山田B", フォーマット: "FMT-B", 大会: "TA", 参加人数: "32" },
    { プレイヤー: "鈴木", フォーマット: "FMT-A", 大会: "TA", 参加人数: "32" },
    { プレイヤー: "山田D", フォーマット: "FMT-A", 大会: "TB", 参加人数: "4" },
  ],
});

definePlanSeed("S-F09-02-SIZEKEEP-033", {
  ケース: "033", フォーマット: ["FMT-A", "FMT-B"], タグ: ["TAGX"],
  デッキ: [
    { プレイヤー: "山田A", フォーマット: "FMT-A", 大会: "TA", 日前: 30, タグ: ["TAGX"] },
    { プレイヤー: "山田B", フォーマット: "FMT-A", 大会: "TA", 日前: 30, タグ: ["TAGX"] },
    { プレイヤー: "山田C", フォーマット: "FMT-B", 大会: "TA", 日前: 30, タグ: ["TAGX"] },
    { プレイヤー: "山田D", フォーマット: "FMT-A", 大会: "TB", 日前: 30, タグ: ["TAGX"] },
    { プレイヤー: "山田E", フォーマット: "FMT-A", 大会: "TA", 日前: 30 },
    { プレイヤー: "鈴木", フォーマット: "FMT-A", 大会: "TA", 日前: 30, タグ: ["TAGX"] },
  ],
});

definePlanSeed("S-F09-02-HTTP404-035", { ケース: "035", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });
definePlanSeed("S-F09-02-NONEMSG-036", { ケース: "036", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });
definePlanSeed("S-F09-02-NONEFORM-037", { ケース: "037", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });

definePlanSeed("S-F09-02-NOCACHE-047", { ケース: "047", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1", 成績: "F0902-047-OLD" }] });

definePlanSeed("S-F09-02-TITLE6-049", {
  ケース: "049", フォーマット: ["FMT"], タグ: ["TAG"], カード: ["カードX"],
  デッキ: [{ プレイヤー: "P", 順位: "1", タグ: ["TAG"], カード: "カードX" }],
});

// ---- 期待結果がほかのデッキの有無に関わらないケース ----

definePlanSeed("S-F09-02-SIZEOPT-030", { ケース: "030", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });
definePlanSeed("S-F09-02-SIZEINIT-031", { ケース: "031", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });
definePlanSeed("S-F09-02-HTTP200-038", {
  ケース: "038", フォーマット: ["FMT"],
  デッキ: ["P01", "P02", "P03"].map((p, i) => ({ プレイヤー: p, 順位: String(i + 1), 参加人数: "32" })),
});

// ---- 2026-11-11 追加: 検索結果の一覧・ページ送り・行の表示 ----
// どのシードも、フォーマットを1つだけ作り、デッキはそのフォーマットに入れる。ケースは検索条件にそのフォーマットを足して、
// 一覧に並ぶのがこのシードのデッキだけになるようにして確かめる（ほかのデッキを消さずに、件数・順番・ページの区切りを確かめるため）。

/** P01〜Pnn（nn 件）。順位は 1 から 1 ずつ増える（順位のつけ方を変えるときは 順位 を渡す） */
const 連番 = (件数: number, 桁: number, 順位?: (i: number) => string, x: Partial<D> = {}): D[] =>
  Array.from({ length: 件数 }, (_, i) => ({ プレイヤー: `P${String(i + 1).padStart(桁, "0")}`, 順位: 順位 ? 順位(i) : String(i + 1), ...x }));

definePlanSeed("S-F09-02-PRIVDISP-001", {
  ケース: "001", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 順位: "1", 参加人数: "32" }, { プレイヤー: "PB", 順位: "2", 参加人数: "32", 非公開: true }],
});
definePlanSeed("S-F09-02-USERDECK-002", {
  ケース: "002", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 順位: "1", 参加人数: "32" }, { プレイヤー: "PB", 順位: "2", 参加人数: "32", ユーザー: true }],
});
definePlanSeed("S-F09-02-NOARCH-003", {
  ケース: "003", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 順位: "1", 参加人数: "32" }, { プレイヤー: "PB", 順位: "2", 参加人数: "32", アーキタイプなし: true }],
});
definePlanSeed("S-F09-02-FUTURE-004", {
  ケース: "004", フォーマット: ["FMT"],
  デッキ: [
    { プレイヤー: "PA", 大会: "TA", 日前: 0, 時刻: "23:59:59", 順位: "1" },
    { プレイヤー: "PB", 大会: "TB", 日前: -1, 時刻: "00:00:00", 順位: "1" },
  ],
});
definePlanSeed("S-F09-02-DATERNG-007", {
  ケース: "007", フォーマット: ["FMT"],
  デッキ: [
    { プレイヤー: "PA", 大会: "TA", 開催日: "2025-05-09", 時刻: "23:59:59" },
    { プレイヤー: "PB", 大会: "TB", 開催日: "2025-05-10", 時刻: "00:00:00" },
    { プレイヤー: "PC", 大会: "TC", 開催日: "2025-05-20", 時刻: "23:59:59" },
    { プレイヤー: "PD", 大会: "TD", 開催日: "2025-05-21", 時刻: "00:00:00" },
  ],
});
definePlanSeed("S-F09-02-PARTI-008", {
  ケース: "008", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 大会: "TA", 参加人数: "7" }, { プレイヤー: "PB", 大会: "TB", 参加人数: "8" }, { プレイヤー: "PC", 大会: "TC", 参加人数: "16" }, { プレイヤー: "PD", 大会: "TD", 参加人数: "17" }],
});
definePlanSeed("S-F09-02-CHAMP-017", {
  ケース: "017", フォーマット: ["FMT"],
  デッキ: [["P1", "1"], ["P2", "2"], ["P8", "8"], ["P9", "9"]].map(([p, r]) => ({ プレイヤー: p, 順位: r, 参加人数: "32" })),
});
definePlanSeed("S-F09-02-TOP8-018", {
  ケース: "018", フォーマット: ["FMT"],
  デッキ: [["P1", "1"], ["P8", "8"], ["P9", "9"]].map(([p, r]) => ({ プレイヤー: p, 順位: r, 参加人数: "32" })),
});
definePlanSeed("S-F09-02-LISTPUB-019", {
  ケース: "019", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 参加人数: "32" }, { プレイヤー: "PB", 参加人数: "32", リスト非公開: true }],
});
definePlanSeed("S-F09-02-LISTALL-020", {
  ケース: "020", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 参加人数: "32" }, { プレイヤー: "PB", 参加人数: "32", リスト非公開: true }],
});

// ページ送り（デッキリストは非公開で、デッキ登録CSVアップロードの1回で作る）
definePlanSeed("S-F09-02-PAGEALL-025", { ケース: "025", フォーマット: ["FMT"], CSVで作る: true, リストを公開にする: true, デッキ: 連番(25, 2, () => "1") });
for (const [id, ケース, 件数] of [
  ["S-F09-02-SIZE20-026", "026", 21], ["S-F09-02-PAGE2-027", "027", 21], ["S-F09-02-PAGECNT-028", "028", 21],
] as const) definePlanSeed(id, { ケース, フォーマット: ["FMT"], CSVで作る: true, リストを公開にする: true, デッキ: 連番(件数, 2, undefined, { 参加人数: "32" }) });
for (const [id, ケース, 件数] of [
  ["S-F09-02-PAGEOVR200-058", "058", 21], ["S-F09-02-PAGEOVRNONE-059", "059", 21],
] as const) definePlanSeed(id, { ケース, フォーマット: ["FMT"], CSVで作る: true, デッキ: 連番(件数, 2, undefined, { 参加人数: "32" }) });
for (const [id, ケース, 件数] of [
  ["S-F09-02-SIZECHG-032", "032", 45], ["S-F09-02-CBPAGEDEF-061", "CB061", 45], ["S-F09-02-CBPAGE40-062", "CB062", 45], ["S-F09-02-CBPAGEOVR40-063", "CB063", 45],
] as const) definePlanSeed(id, { ケース, フォーマット: ["FMT"], CSVで作る: true, デッキ: 連番(件数, 2, undefined, { 参加人数: "32", 日前: 30 }) });

// ページ送りの表示（101件・121件。デッキ登録CSVアップロードの1回で作る。「他のデッキは存在しない」は、ケースがこのフォーマットに絞って読み替える）
definePlanSeed("S-F09-02-PAGERNG-029", { ケース: "029", フォーマット: ["FMT"], CSVで作る: true, リストを公開にする: true, デッキ: 連番(101, 2, undefined, { 参加人数: "32" }) });
definePlanSeed("S-F09-02-PAGEMID-050", { ケース: "050", フォーマット: ["FMT"], CSVで作る: true, リストを公開にする: true, デッキ: 連番(121, 3, undefined, { 参加人数: "32" }) });

definePlanSeed("S-F09-02-SIZEDATE-034", {
  ケース: "034", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 大会: "TA", 日前: 30 }, { プレイヤー: "PB", 大会: "TB", 日前: 400 }],
});
definePlanSeed("S-F09-02-SIZESTART-060", {
  ケース: "060", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "PA", 大会: "TA", 日前: 30 }, { プレイヤー: "PB", 大会: "TB", 日前: 400 }, { プレイヤー: "PC", 大会: "TC", 日前: 600 }],
});

// 一覧の行の表示
// 039: 代表カード画像があるデッキは、その画像が一覧の行に出る（カード「IMG」の画像URL(英語)=F0902-039-<印>-IMG.jpg）。シード表の「既存デッキの削除」は行わない
definePlanSeed("S-F09-02-IMGSET-039", { ケース: "039", フォーマット: ["FMT"], カードCSV: ["IMG"], デッキ: [{ プレイヤー: "P", 順位: "1", 代表カード: "IMG" }] });
definePlanSeed("S-F09-02-IMGNONE-040", { ケース: "040", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });
definePlanSeed("S-F09-02-LISTPRIV-041", { ケース: "041", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1", リスト非公開: true }] });
definePlanSeed("S-F09-02-LISTPUBL-042", { ケース: "042", フォーマット: ["FMT"], デッキ: [{ プレイヤー: "P", 順位: "1" }] });
definePlanSeed("S-F09-02-TAGS-043", {
  ケース: "043", フォーマット: ["FMT"], タグ: ["TAGX", "TAGY", "TAGZ"],
  デッキ: [{ プレイヤー: "P", 順位: "1", タグ: ["TAGX", "TAGY", "TAGZ"] }],
});
definePlanSeed("S-F09-02-ROWVAL-044", {
  ケース: "044", フォーマット: ["FMT"],
  デッキ: [{ プレイヤー: "P", 大会: "TJ", 大会英: "TE", 成績: N("044", "R"), 順位: "1", 参加人数: "32" }],
});
definePlanSeed("S-F09-02-NOUPD-046", {
  ケース: "046", フォーマット: ["FMT"], 更新日時: "2025/01/05 10:00:00",
  デッキ: [{ プレイヤー: "P1" }, { プレイヤー: "P2" }, { プレイヤー: "P3" }],
});
