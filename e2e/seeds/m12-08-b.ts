/**
 * M12-08 フォーマット売上分析の、2026-11-16 に足したシード。
 * S-M12-08-HEADERS-004: シード表は「2026-04の受注と売上分析タグを全件消して、8件を画面で登録する」（共有の開発環境では行わない、と書いてある）。
 * 共有のマスタ・受注は消さない・書き換えない。今の売上分析タグが、シード表の8件（名称・表示順）とちょうど同じかをDBで読んで確かめ、
 * 同じなら登録順（表示順）に番号を控える。違えば止める（書き換えない）。2026-04 の受注の有無は、CSVの見出しに関わらないので読んで注記に残すだけ。
 */
import { query } from "../lib/db";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { 月の受注の数 } from "../db/m12_08";

export const 八件 = ["スタンダード", "パイオニア(RTR～)", "モダン(MRD～M13)", "レガシー", "ヴィンテージ", "スタンFoil", "絶版Foil(スタン除く)", "サプライ"];

/** 売上分析タグの全件（表示順・ID の順。読むだけ） */
function 売上分析タグの全件(): { id: string; 名称: string; 表示順: string }[] {
  return query(`select id, name, "rank" as r from mtb_tag_sales_analysis order by "rank", id`).map((x) => ({ id: String(x.id), 名称: String(x.name), 表示順: String(x.r) }));
}

defineSeed("S-M12-08-HEADERS-004", { needs: ["S-M12-08-ADM"] }, async ({ notes, seed }) => {
  const 今 = 売上分析タグの全件();
  const 期待 = 八件.map((名称, i) => ({ 名称, 表示順: String((i + 1) * 10) }));
  const 同じ = 今.length === 8 && 今.every((x, i) => x.名称 === 期待[i].名称 && x.表示順 === 期待[i].表示順);
  if (!同じ) {
    throw new Error(`${seed.シードID}: 売上分析タグがシード表の8件と違う（今 ${今.length} 件: ${今.map((x) => `${x.名称}(${x.表示順})`).slice(0, 20).join("・")}）。共有のマスタなので消さない・書き換えない`);
  }
  "ABCDEFGH".split("").forEach((s, i) => notes.set(`〔売上分析タグID-M1208-004${s}〕`, 今[i].id));
  reportSeedIssue(seed.シードID, `売上分析タグは消さず・登録せず、今のマスタがシード表の8件（名称・表示順）とちょうど同じことをDBで確かめ、番号を控えた。2026-04 の受注は ${月の受注の数(2026, 4)} 件（消さない。CSVの見出しには関わらない）`);
});
