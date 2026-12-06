/**
 * cron で毎日流れるバッチを「準備の回」と「確かめの回」の2回に分けて確かめるための共通の部品（依頼者 2026-12-03「２はすすめて」）。
 *
 * - 準備の回: ケースのシードがデータを作り、作ったものを .runs/<名前>/ の記録（JSON）に残す。手順1で「準備の回」として止める（未判定・バッチ未実行）。
 * - 確かめの回: 同じケースを次の cron のあとに流す。シードは記録を読んで使い回し（作り直さない）、手順1で cron が流れたことを
 *   バッチサーバーの /var/log/cron（読むだけ。lib/batch_server.ts の cronの実行）で確かめてから、結果を確かめる。
 * - 流れていなければ、手順1で止める（未判定・バッチ未実行）。列（SOLO）は環境変数を渡せないので、どちらの回かは記録の有無と日時で決める。
 * - 記録はファイルで残す（起動・ワーカーをまたいで読む）。ファイルは消さない。作り直すときは、記録を別の名前へ移す（手で）。
 *
 * 文の「（未判定・バッチ未実行）」は B06-01（seeds/b06-01.ts）と同じ。判定の表では合否を付けない。
 */
import fs from "node:fs";
import path from "node:path";
import { cronの回, cronの実行 } from "./batch_server";

/** 記録の置き場（e2e/.runs/<名前>） */
export function 記録の場所(名前: string): string {
  return path.resolve(__dirname, "..", ".runs", 名前);
}

/** 日本時間の今日（YYYY-MM-DD） */
export function 日本時間の今日(): string {
  return 日本時間の日(Date.now());
}
/** ミリ秒の時刻の、日本時間の日（YYYY-MM-DD） */
export function 日本時間の日(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}
/** ミリ秒の時刻の、日本時間の「YYYY-MM-DD HH:MM:SS」 */
export function 日本時間の文(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
}
/** 日本時間の日（YYYY-MM-DD）に n 日を足した日 */
export function 日をずらす(日: string, n: number): string {
  const d = new Date(`${日}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** JSON の記録を読む（無い・読めないときは null） */
export function 記録を読む<T>(file: string): T | null {
  try { return JSON.parse(fs.readFileSync(file, "utf-8")) as T; } catch { return null; }
}
/** JSON の記録を書く（一時ファイルに書いてから置き換える） */
export function 記録を書く(file: string, 中身: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(中身, null, 1));
  fs.renameSync(tmp, file);
}
/** JSON の記録を、まだ無いときだけ作る（同時に2つの起動が作り始めないための排他）。もうあれば false */
export function 記録を新しく作る(file: string, 中身: unknown): boolean {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    const fd = fs.openSync(file, "wx");
    try { fs.writeFileSync(fd, JSON.stringify(中身, null, 1)); } finally { fs.closeSync(fd); }
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  }
}
/** 置き場の JSON の記録のファイル（名前の順） */
export function 記録のファイル一覧(dir: string): string[] {
  try { return fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => path.join(dir, n)); } catch { return []; }
}

/** 準備の回で止める（手順1で投げる） */
export function 準備の回で止める(何を: string, 待つもの: string): never {
  throw new Error(`準備の回: ${何を}。${待つもの}のあとに同じケースを流し直す（未判定・バッチ未実行）`);
}

/**
 * 準備を終えた時刻より後に、cron がそのコマンドを流し終えた回（CMDEND まで記録のあるもの）を古い順に返す。
 * 必要な回数に足りなければ止める（未判定・バッチ未実行）。流れている途中の回があれば、それも止める理由に書く。
 */
export function 準備のあとのcronの回(コマンド: string, 名前: string, 準備を終えたms: number, 必要な回数: number): cronの回[] {
  const 全部 = cronの実行(コマンド, 準備を終えたms);
  const 終わった = 全部.filter((r) => r.終了ms !== null);
  if (終わった.length < 必要な回数) {
    const 途中 = 全部.filter((r) => r.終了ms === null).map((r) => `${r.開始} に始まり流れている途中`);
    throw new Error(`${名前}の cron（${コマンド}）は、準備を終えた ${日本時間の文(準備を終えたms)} のあと ${終わった.length} 回しか流れ終えていない`
      + `（${必要な回数} 回要る${途中.length ? `。${途中.join("・")}` : ""}）。次の 3:00 の cron のあとに流し直す（未判定・バッチ未実行）`);
  }
  return 終わった;
}
