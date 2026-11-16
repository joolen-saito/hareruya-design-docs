/**
 * M13-05 イベント複製の、2026-11-16 に足したシード。
 * S-M13-05-ABSENT-011: シード表は「DBでイベントID 999999 を探し、あれば関連データとともに削除して0件を確かめる」。
 * 共有の環境のデータは消さないので、DBで 999999 のイベントが無いこと（削除済みの行も無いこと）を確かめるだけにする。あれば止まる。
 */
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { イベントの状態 } from "../db/event";

defineSeed("S-M13-05-ABSENT-011", async ({ seed }) => {
  const s = イベントの状態("999999");
  if (s !== "無い") throw new Error(`${seed.シードID}: イベントID 999999 の行がある（${s}）。共有の環境のデータは消さないので、このケースは流せない`);
  reportSeedIssue(seed.シードID, "イベントID 999999 の行が無いことをDBで確かめた（削除はしない）");
});
