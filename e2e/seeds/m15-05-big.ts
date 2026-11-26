/**
 * M15-05 デッキ編集 のプレイヤー検索の大量件数のシード（S-M15-05-PLAYERS-124）。正本: cases/M15-05_seed_data.tsv
 * プレイヤー200件（名字(日)はすべて「M1505-124-山田」に実行の印を付けた値）を DB へ足す（シード表も同じ定め）。プレイヤーIDは自動採番なので、
 * 正本の 1512401〜1512600 には固定せず、振られた番号の組をこのプロセスの中で控える。ケースの終わりに、足したプレイヤーを削除する（lib/shared_restore.ts）。
 * メールアドレスは1件ずつ違う試験用の値（必須項目）、顧客グループ=通常（ID 1）、本人確認状態=未確認（ID 1）、メールマガジン=受け取らない、ポイント=0、会員の紐付けなし。
 */
import { プレイヤーの数, プレイヤーを削除する, プレイヤーを足す } from "../db/m15_05_players";
import { rc } from "../lib/run_marker";
import { registerRestore } from "../lib/shared_restore";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";

export const プレイヤー名124 = (): string => rc("M1505-124-山田");
let 足したID: string[] = [];
export const 足したプレイヤーID = (): string[] => {
  if (足したID.length === 0) throw new Error("S-M15-05-PLAYERS-124 がプレイヤーを足していない");
  return 足したID;
};

defineSeed("S-M15-05-PLAYERS-124", { needs: ["S-M15-05-ADM"] }, async ({ seed }) => {
  const 名字 = プレイヤー名124();
  const 前 = プレイヤーの数(名字);
  if (前 !== 0) throw new Error(`${seed.シードID}: 名字が「${名字}」のプレイヤーが足す前に ${前} 件ある（0件のはず）`);
  registerRestore("S-M15-05-PLAYERS-124 の試験プレイヤー", { 名字 }, async () => { プレイヤーを削除する(`${seed.シードID}: 試験プレイヤーの片付け`, 名字); }, async () => プレイヤーの数(名字) === 0);
  足したID = プレイヤーを足す(`${seed.シードID}: プレイヤー200件`, 名字, 200);
  if (足したID.length !== 200) throw new Error(`${seed.シードID}: プレイヤーが ${足したID.length} 件しか足せなかった`);
  reportSeedIssue(seed.シードID, `プレイヤー200件を DB へ足した（プレイヤーID ${足したID[0]}〜${足したID[足したID.length - 1]}。正本の 1512401〜1512600 には固定していない。名字(日)は実行の印つきの「${名字}」）`);
});
