/**
 * M12-10 特集タグ編集CSVダウンロード(検索項目) のシードの作り方（画面操作）。正本: cases/M12-10_seed_data.tsv
 *
 * - 試験管理者: メンバー管理で登録。権限は、分析・集計管理を操作できる「システム管理者」。
 * - 専用フォーマット: 各シードがフォーマット一覧の「新規登録」から登録する。名前は実行ごとの印を付けて作る（同じ名前の前回のフォーマットを選ばないため）。
 * - カード・商品・アーキタイプ・デッキ: M12-09 と同じ流れ（seeds/m12-data.ts）。
 * 作らないシード: ONE-RESULT-011・VALUES-014（在庫の入庫と承認・価格・Foilの指定を含む）、NOPERM-007（分析・集計管理を許可しない権限が要る）。
 * ONE-RESULT-001・002・005（2026-11-24）: 在庫の入庫と承認は行わない（これらのケースは在庫数を確かめない）。商品は価格などを指定せず作った。
 * 2026-11-26: ONE-RESULT-011・VALUES-014（本店ECの在庫は入庫して承認する）、NOPERM-007（権限管理の表から、分析・集計管理を許可していない権限を探して使う。無ければ止める。権限を保存して作らない）を足した。
 * 作らないシード: ONE-RESULT-001・002・005。
 */
import { defineSeed } from "../lib/seeds";
import { Account } from "../lib/session";
import { CardSpec, DataSpec, cb, defineDataSeed, fixed } from "./m12-data";
import { ensureAnalysisAdmin } from "./m12-common";
import { SETUP_ADMIN } from "../config/env";
import { withAdminSession } from "../lib/session";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { registerFormat } from "../pages/admin/m12_09_used_card";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { ensureMemberFixed as ensureMember } from "../pages/admin/member";
import { rcFixed } from "../lib/run_marker";
import { 分析を許可していない権限 } from "../pages/admin/m11_03_authority";

export const M1210_ADMIN: Account = { loginId: "m1210_admin", password: "Passw0rd!M1210" };

defineSeed("S-M12-10-ADM", async ({ browser }) => {
  await ensureAnalysisAdmin(browser, { 名前: "M12-10試験管理者", account: M1210_ADMIN, メール: "m1210_admin@example.test" });
});
defineSeed("S-M12-10-SESSION-006", { needs: ["S-M12-10-ADM"] }, async () => { /* ケースの新しいブラウザの状態で、試験管理者のログインを行う */ });

defineSeed("S-M12-10-NO-RESULT-013", { needs: ["S-M12-10-ADM"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    notes.set("〔フォーマットID-M1210-013〕", await registerFormat(page, { 名日: rc("試験フォーマットB-013"), 名英: rc("M1210 Format 013"), 並び順: "9013", メタ日数: "30" }, (m) => reportSeedIssue(seed.シードID, m)));
  });
});

const fn = (n: string) => `試験フォーマットM1210-CB${n}-F`;
const newFmt = (n: string) => [{ key: `CB${n}`, 名日: fn(n), 名英: `M1210-CB${n}-FORMATE`, 並び順: `91${n.slice(1)}` }];
const archOf = (n: string) => ({ 名日: `M1210-CB${n}-ARCHJ`, 名英: `M1210-CB${n}-ARCHE`, format: fn(n) });
const deck = (n: string, lines: { n: number; card: number }[]) => ({
  key: `CB${n}A`, format: fn(n), archetype: `M1210-CB${n}-ARCHJ`, eventJ: `M1210-CB${n}-EVENTJ-A`, eventE: `M1210-CB${n}-EVENTE-A`, date: fixed("2026/06/15 00:00"), lines,
});
const cbc = (n: string, x: string, 特殊: string[]) => cb(n, x, 特殊, "M1210");

const SPECS: Record<string, DataSpec> = {
  "S-M12-10-CBDECK-015": { prefix: "M1210", newFormats: newFmt("015"), clear: [], cards: [{ keys: ["CB015X"], def: cbc("015", "X", ["基本", "伝説"]) }], archetypes: [archOf("015")], decks: [deck("015", [{ n: 5, card: 0 }])] },
  "S-M12-10-CBDECK-016": { prefix: "M1210", newFormats: newFmt("016"), clear: [], cards: [{ keys: ["CB016X"], def: cbc("016", "X", ["基本"]) }, { keys: ["CB016Y"], def: cbc("016", "Y", []) }], archetypes: [archOf("016")], decks: [deck("016", [{ n: 5, card: 0 }, { n: 3, card: 1 }])] },
  "S-M12-10-CBDECK-017": { prefix: "M1210", newFormats: newFmt("017"), clear: [], cards: [{ keys: ["CB017Y"], def: cbc("017", "Y", []) }], archetypes: [archOf("017")], decks: [deck("017", [{ n: 4, card: 0 }])] },
  "S-M12-10-CBDECK-018": {
    prefix: "M1210", newFormats: newFmt("018"), clear: [],
    cards: [{ keys: ["CB018Y"], def: cbc("018", "Y", []) }, { keys: ["CB018Z"], def: { ...cbc("018", "Z", []), 商品: null } }],
    archetypes: [archOf("018")], decks: [deck("018", [{ n: 3, card: 0 }, { n: 6, card: 1 }])],
  },
};
for (const [id, spec] of Object.entries(SPECS)) defineDataSeed(id, spec, ["S-M12-10-ADM"]);

// 008: 専用フォーマットに、イベントデッキ（公開2件・非公開1件）と利用者作成のデッキ（公開）を登録する
const f8 = "試験フォーマットB-008";
const d8 = (key: string, type: "イベントデッキ" | "ユーザーデッキ", 公開: "公開" | "非公開", ev: string, date: string, lines: { n: number; card: number }[]) => ({
  key, format: f8, archetype: "M12-10アーキタイプ008", type, 公開, eventJ: `M12-10イベント008${ev}`, eventE: `M1210 Event 008${ev}`, date: fixed(`${date} 00:00`), lines,
});
defineDataSeed("S-M12-10-USED-008", {
  prefix: "M1210",
  newFormats: [{ key: "008", 名日: f8, 名英: "M1210 Format 008", 並び順: "9008" }],
  clear: [],
  cards: [
    { keys: ["008A"], def: { カード名: "M1210CARD008P", セット名日: "M12-10セット008P", セット名英: "M1210 Set 008P", セット略称: "M12081", 特殊タイプ: [], 商品: { 商品コード: "M1210-P-008-P", 商品名日: "M12-10商品008P", 商品名英: "M1210 Product 008P" } } },
    { keys: ["008B"], def: { カード名: "M1210CARD008Q", セット名日: "M12-10セット008Q", セット名英: "M1210 Set 008Q", セット略称: "M12082", 特殊タイプ: ["基本"], 商品: { 商品コード: "M1210-P-008-Q", 商品名日: "M12-10商品008Q", 商品名英: "M1210 Product 008Q" } } },
  ],
  archetypes: [{ 名日: "M12-10アーキタイプ008", 名英: "M1210 Archetype 008", format: f8 }],
  decks: [
    d8("008A", "イベントデッキ", "公開", "A", "2026/06/10", [{ n: 4, card: 0 }, { n: 10, card: 1 }]),
    d8("008B", "イベントデッキ", "公開", "B", "2026/06/20", [{ n: 2, card: 0 }]),
    d8("008C", "ユーザーデッキ", "公開", "C", "2026/06/15", [{ n: 5, card: 0 }]),
    d8("008D", "イベントデッキ", "非公開", "D", "2026/06/15", [{ n: 7, card: 0 }]),
  ],
}, ["S-M12-10-ADM"]);

// ---- ONE-RESULT-001・002・005: 専用フォーマットに、2026/04/15 のイベントデッキ1件（採用枚数3）。集計結果が1件になる ----
for (const n of ["001", "002", "005"]) {
  const fmtName = `試験フォーマットA-${n}`;
  defineDataSeed(`S-M12-10-ONE-RESULT-${n}`, {
    prefix: "M1210",
    newFormats: [{ key: n, 名日: fmtName, 名英: `M1210 Format ${n}`, 並び順: `9${n}` }],
    clear: [],
    cards: [{
      keys: [n],
      def: { カード名: `M1210CARD${n}`, セット名日: `M12-10セット${n}`, セット名英: `M1210 Set ${n}`, セット略称: `M12${n}`, 特殊タイプ: [], 商品: { 商品コード: `M1210-P-${n}`, 商品名日: `M12-10商品${n}`, 商品名英: `M1210 Product ${n}` } },
    }],
    archetypes: [{ 名日: `M12-10アーキタイプ${n}`, 名英: `M1210 Archetype ${n}`, format: fmtName }],
    decks: [{ key: n, format: fmtName, archetype: `M12-10アーキタイプ${n}`, eventJ: `M12-10イベント${n}`, eventE: `M1210 Event ${n}`, date: fixed("2026/04/15 00:00"), lines: [{ n: 3, card: 0 }] }],
  }, ["S-M12-10-ADM"]);
}
// 011・014: 専用フォーマットに公開のイベントデッキ1件（2026/04/15）。商品は本店ECの在庫・価格・買取価格を入れ、詳細情報のレアリティ・Foilを表示名で選ぶ
const 一件 = (n: string, a: { 名日: string; 名英: string; card: CardSpec["def"]; 枚数: number }): DataSpec => ({
  prefix: "M1210", newFormats: [{ key: n, 名日: a.名日, 名英: a.名英, 並び順: `9${n}` }], clear: [],
  cards: [{ keys: [n], def: a.card }],
  archetypes: [{ 名日: `M1210-${n}-ARCHJ`, 名英: `M1210-${n}-ARCHE`, format: a.名日 }],
  decks: [{ key: n, format: a.名日, archetype: `M1210-${n}-ARCHJ`, eventJ: `M1210-${n}-EVENTJ`, eventE: `M1210-${n}-EVENTE`, date: fixed("2026/04/15 00:00"), lines: [{ n: a.枚数, card: 0 }] }],
});
defineDataSeed("S-M12-10-ONE-RESULT-011", 一件("011", {
  名日: "試験フォーマットA-011", 名英: "M1210 Format 011", 枚数: 3,
  card: {
    カード名: "M1210CARD011", セット名日: "M12-10セット011", セット名英: "M1210 Set 011", セット略称: "M12011", 特殊タイプ: [], 詳細の値: { レアリティ: "コモン", Foil: "なし" },
    商品: { 商品コード: "M1210-P-011", 商品名日: "M12-10商品011", 商品名英: "M1210 Product 011", 販売価格: "1000", 買取価格: "500", 本店EC在庫: 10 },
  },
}), ["S-M12-10-ADM"]);
defineDataSeed("S-M12-10-VALUES-014", 一件("014", {
  名日: "試験フォーマットM1210-014-F", 名英: "M1210 Format 014", 枚数: 9,
  card: {
    カード名: "M1210-014-C", セット名日: "M12-10セット014", セット名英: "M1210 Set 014", セット略称: "M1210-014-S", 特殊タイプ: [], 詳細の値: { レアリティ: "レア", Foil: "通常" },
    商品: { 商品コード: "M1210-014-P", 商品名日: "M1210-014-N商品", 商品名英: "M1210-014-N Product", 販売価格: "1234", 買取価格: "567", 本店EC在庫: 7 },
  },
}), ["S-M12-10-ADM"]);

// 007: 分析・集計管理（権限グループ10）を許可していない権限のメンバー。権限は権限管理の表から探す（共有の権限の設定は書き換えない）
export const M1210_NOPERM: Account = { loginId: "m1210_noperm-007", password: "ZxM1210007q9" };
defineSeed("S-M12-10-NOPERM-007", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const shop = await 本店の店名(browser);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    // 権限管理の表で、分析・集計管理を許可していない権限を探して使う。無ければ止める（権限管理で権限を保存するシードは作らない。依頼者 2026-12-02。
    // 以前は試験用の権限を足して権限管理で保存していた。2026-12-01 の IT-M12-10-007 はその途中の読み込みの誤りで止まった）
    const 権限 = await 分析を許可していない権限(page);
    if (!権限) throw new Error("権限管理の表に、分析・集計管理を許可していない権限が無い（権限管理で権限を保存して作ることはしない。依頼者 2026-12-02）");
    await ensureMember(page, {
      名前: rcFixed("M12-10権限なし管理者"), 所属店舗: shop, ログインID: M1210_NOPERM.loginId, メールアドレス: `${M1210_NOPERM.loginId}@example.test`,
      パスワード: M1210_NOPERM.password, 権限, デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
    });
    issue(`管理者ID 121090007 は画面が振るので固定せず、ログインID・パスワードは正本の値で登録した。権限は、権限管理の表で分析・集計管理を許可していない「${権限}」にした`);
  });
});
