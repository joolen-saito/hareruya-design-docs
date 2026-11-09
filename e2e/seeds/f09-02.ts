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
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { rc, RUN_MARK } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { ensureM05Admin } from "../pages/admin/m05_admin_member";
import { 行を用意する } from "../pages/admin/m14_04_master";
import { カードを登録する } from "../pages/admin/m14_card";
import { デッキを登録する } from "../pages/admin/m15_05_deck_edit";
import { アーキタイプを登録する, 日付, 表示日付 } from "../pages/admin/f09_01_setup";
import { フォーマットを登録する } from "../pages/admin/f09_02_setup";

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
};
type 計画 = {
  ケース: string;
  /** 記号（"FMT"・"FMT-A" など）。先頭がアーキタイプのフォーマット */
  フォーマット: string[];
  アーキタイプ?: string[];
  タグ?: string[];
  /** カード名(日)の記号。カード名(英)は「<ケースの前半>-Card<連番>」 */
  カード?: string[];
  デッキ: D[];
  /** アーキタイプごとのデッキ（無ければ全デッキが アーキタイプ[0]） */
  アーキタイプの割り当て?: Record<string, string>;
};

const 印の末尾 = RUN_MARK.slice(-6).toUpperCase();

function definePlanSeed(seedId: string, p: 計画): void {
  defineSeed(seedId, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const n = (名: string) => N(p.ケース, 名);
    await 管理画面(browser, async (page) => {
      const 記号 = "ABCDEFGH";
      for (const [i, f] of p.フォーマット.entries()) {
        await フォーマットを登録する(page, { 名: n(f), コード: `${p.ケース}${記号[i]}${印の末尾}`, 表示順: "900", 検索対象: true }, issue);
      }
      for (const t of p.タグ ?? []) await 行を用意する(page, "デッキタグ", n(t), n(t), `${seedId} のデッキタグ`);
      for (const [i, c] of (p.カード ?? []).entries()) {
        await カードを登録する(page, { カード名日: n(c), カード名英: n(`Card${i + 1}`), 点数で見たマナ: "0", 詳細: false }, seedId, issue);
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
      for (const d of p.デッキ) {
        const 日 = d.日前 !== undefined ? 日付(-d.日前) : (d.開催日 ?? "2025-03-10");
        await デッキを登録する(page, {
          デッキ種別: "event", デッキリスト非公開: false,
          フォーマット: n(d.フォーマット ?? p.フォーマット[0]),
          アーキタイプ: n(アーキタイプ(d)),
          タグ: d.タグ?.map(n), 公開状態: "公開",
          プレイヤー名: n(d.プレイヤー), イベント名日: n(d.大会 ?? "T"), イベント名英: n(d.大会 ?? "T"),
          開催日: `${表示日付(日)} 00:00`, 順位: d.順位, 参加人数: d.参加人数, 成績: d.成績,
          メイン: d.カード ? `1 ${n(d.カード)}` : undefined,
        }, issue);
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
