/**
 * バッチサーバーのコマンドを1本流す（依頼者 2026-12-02「バッチサーバにてバッチ実行できますが慎重に作業を進めてください」）。
 * - 踏み台（ec2-user@52.194.113.163・鍵 ~/.ssh/hareruya_stg）から、バッチサーバー（ec2-user@172.31.61.184・鍵は踏み台の
 *   .ssh/replace-stg-keypair-ec2.pem）に入り、/var/www/vhosts/ec-cube_dev で bin/console を打つ。
 * - バッチサーバーの DB は開発環境と同じ。ほとんどのバッチは cron でも毎日・毎時に動いているので、1回流すのは「cron と違う時刻に、余分にもう1回」に当たる。
 * - 打てるのは「許すコマンド」に載せたものだけ。載せるのは、昼に流したときの副作用をソースで確かめ、依頼者に確かめたものに限る
 *   （e2e/review/batch_server_plan_2026-12-02.md）。引数は英数字と _ : = . / - だけ。
 * - 同時に流すのは1本だけ（.runs/batch_server.lock。ほかのセッションの流しとも共有）。
 * - 打った命令・開始と終了の時刻・終了コード・出力は .runs/batch_server/<日付>.log に残す。
 */
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { 日次集計の前の確かめ, 月次集計の前の確かめ, 自分の行, 前の確かめ, 月の前の確かめ } from "../db/m12_01_batch";

const 踏み台 = process.env.E2E_BATCH_BASTION ?? "ec2-user@52.194.113.163";
const 踏み台の鍵 = process.env.E2E_BATCH_BASTION_KEY ?? path.join(homedir(), ".ssh", "hareruya_stg");
const バッチサーバー = process.env.E2E_BATCH_HOST ?? "ec2-user@172.31.61.184";
/** 踏み台の上の鍵（踏み台のホームからの相対） */
const バッチサーバーの鍵 = ".ssh/replace-stg-keypair-ec2.pem";
const アプリ = "/var/www/vhosts/ec-cube_dev";

const E2E = path.resolve(__dirname, "..");
const 鍵のファイル = path.join(E2E, ".runs", "batch_server.lock");
const 記録の場所 = path.join(E2E, ".runs", "batch_server");

/**
 * 流してよいコマンド（コマンド名 → 機能IDと名前）。まだ空。
 * 載せる前に: 副作用（全件の削除・全件の書き換え・時刻への依存・メール・外部への送信）をソースで確かめ、依頼者に確かめる。
 */
export const 許すコマンド: Readonly<Record<string, string>> = {
  // 週間在庫履歴を全件作り直す（基準は起動日の0時。毎日 3:00 の cron と同じ結果）。全店舗の在庫を読むので約45分かかる（12/03 3時の cron の回）。
  // 失敗したときだけ、管理者の宛先（mtb_option）にエラーのメールが出る。e2e/review/batch_server_plan_2026-12-02.md
  "eccube:update-weekly-stock-history": "B02-07 週間在庫履歴更新バッチ",
  // 商品が公開・規格が廃止でない・部門が未設定の規格を、規格の番号の若い順に1万件まで読み（DB は読むだけ）、買取部門集計送信メールアドレス（mtb_option）の
  // 宛先へ「部門未設定商品通知メール」を1通送る（開発環境とバッチサーバーのメールは mailcatcher に届く）。cron には無い（設計書 0404 は毎日 4:00）。
  // 依頼者 2026-12-03「２はすすめて」「おすすめで」（手で流す。015 は2回流すケース）。ソース: ee BatchCheckNoSectionProductAction・MailService::sendNoSectionProductAlertMail
  "eccube:check-no-section-product": "B02-04 商品部門未設定チェック",
  // 店頭受取注文スマレジ商品削除（cron は毎日 4:00。cron の行と同じく引数なしで流す。--order-id は対象の条件を通らないので使わない）。
  // キャンセル・出荷完了・引渡し済みでスマレジ商品コードがあり、スマレジ削除フラグが立っていない受注を、受注IDの若い順に100件まで拾い、
  // 受注ごとにスマレジ商品削除の非同期処理を積むだけ（毎分の messenger:consume がスマレジ試験環境の商品を論理削除し、削除フラグを立てる）。
  // ほかの方の受注も cron の回と同じく対象になる。依頼者 2026-12-09「b05-05は今動かして」（手で流すのは頼まれたときだけ。
  // テストからは流さず、確かめの回は手で流した回の記録 .runs/b0505_cron/manual_*.json を読む）。ソース: ee SmaregiOtcDeleteCommand・OrderRepository::getDeleteSmaregiProduct
  "eccube:smaregi:otc:delete": "B05-05 スマレジ商品削除",
  // 決済処理中チェック（cron は10分ごと・引数なし。cron の行と同じく引数なしで流す）。作成から30分を過ぎた「決済中」で支払番号のある申込を
  // （ほかの方の申込も含めて）支払番号ごとに SP.LINKS の取引照会にかけ、申込済み・保留・削除（取引不成立）にする。開発環境では照会がいつも保留の
  // 応答（K04）になり、申込の状況は変わらない（e2e/review/B13-01_batch_2026-12-06.md）。照会の結果を知らせるメールは、通知先（全員が使う設定）が
  // 空で送られない。5分のロック（payment-status-check）があり、cron の回と重なると何もせず終わるので、cron の回が終わった直後の間（毎10分の1〜8分）に流す。
  // 依頼者 2026-12-10「良い」（手で流す。B13-01 038・039・045 の3件に1回だけ）。ソース: ee PaymentStatusCheckCommand・PaymentStatusCheckAction
  "eccube:payment-status-check": "B13-01 決済処理中チェック",
  // 店頭買取集計（cron は毎日 3:00・引数なし＝前日）。引数の日（Y-m-d）について、全店舗のその日の買取集計の行を消し、その日を買取成立日に持つ
  // 買取（ほかの方の買取も含む）から作り直す。その日に部門未設定の商品があれば部門未設定商品通知メール、失敗すれば店頭買取集計エラー通知メールを、
  // 追加システム設定の通知先へ送る。端数調整部門（全員が使う設定）は読むだけ。ほかの方の買取・集計の行が無い過去の日だけに使う（ほかの方の集計の行を消さない）。
  // 依頼者 2026-12-10「良い」（手で流す。B06-02 002・028）・2026-12-11「すべておすすめで」（B06-02 013・014、M06-08 006・014、M06-09 007。日は 2100 年以降の、
  // ほかの方の買取・集計の行が無い日。013・014 は買取集計通知先を書き換えて流し、すぐ戻す。db/option_rewrite.ts）。ソース: ee OtcBuyOrderAggregateSummaryCommand・BatchAggregateSummaryAction・
  // DtbOtcBuyOrderSummaryRepository::replaceSummary
  "eccube:otc-buy-order:aggregate-summary": "B06-02 買取集計バッチ",
  // ポイント重複登録チェック（cron は毎日 4:00・引数なし。cron の行と同じく引数なしで流す）。ポイント発行日時が実行の1日前から実行までの、
  // 増減量がマイナスのポイント履歴を（ほかの方の会員も含めて）受注・増減量ごとに数え、2件以上ある受注の注文番号を、スマレジ通信エラー送信メールアドレス
  // （追加システム設定。全員が使う設定）あてに「ポイント重複登録通知メール」1通で知らせる。DB は読むだけ（書き込み・外部への送信は無い）。
  // 宛先が空なら送らない。依頼者 2026-12-11「すべておすすめで」（B05-06 006。宛先を空にして流し、すぐ戻す。db/option_rewrite.ts）。
  // 毎日 3:50〜4:10 には流さない（cron の回と重ねない）。ソース: ee CheckDuplicatePointCommand・CheckDuplicatePointAction・DtbPointHistoryRepository::findDuplicatePoint
  "eccube:check-duplicate-point": "B05-06 ポイント重複登録チェック",
  // ポイント利用未反映チェック（cron は毎時10分・引数なし。cron の行と同じく引数なしで流す）。支払日時が直近1時間の受注のうち、支払合計と合計の差が
  // 割引と合わない受注（ほかの方の受注も含む）の受注IDを、ポイント利用が反映されない決済の送信先メールアドレス（追加システム設定。カンマ区切り）あてに
  // 「ポイント利用が反映されない決済を通知するメール」1通で知らせる。DB は読むだけ（書き込み・外部への送信は無い）。宛先が空なら送らない。
  // 依頼者 2026-12-11「すべておすすめで」（B05-07 005・006。宛先を書き換えて流し、すぐ戻す。db/option_rewrite.ts）。毎時 5〜15分には流さない（cron の回と重ねない）。
  // ソース: ee CheckNotReflectedPointUsageCommand・CheckNotReflectedPointUsageAction・OrderRepository::getNotReflectedPointsUsage
  "eccube:check-not-reflected-point-usage": "B05-07 ポイント利用未反映チェック",
  // 日次集計テーブル更新（cron は毎日 0:00・引数なし＝前日に更新された行から対象日を割り出して全部やり直す。**引数なしでは流さない**）。
  // 引数の日（Y-m-d）について、その日の受注（出荷完了）・ネット買取（査定承諾済み）・店頭買取（買取成立日あり）・廃棄・欠品を全店舗で集計し、
  // トランザクションの中で「その日の日次集計の行を全店舗ぶん消して」から、全店舗ぶん（値0の店も）入れ直す。ロックあり（重なると失敗で終わる）。
  // メール・外部への送信は無い。ソース: ee DailySummaryAggregateCommand・BatchAggregateDailySummaryAction・DtbDailySummaryRepository。
  // バッチを流す() からは流せない（下の 日次集計を流す() だけ）。日は年 2100 以上の1つだけで、その日にほかの方の集計行（値のある行）・元の行が無いことを
  // 流す直前に DB で確かめる（db/m12_01_batch.ts）。依頼者 2026-12-10「あなたが安全かつ慎重に確実に開発環境のバッチサーバーで実行して」（M12-01）。
  "eccube:analysis:aggregate-daily-summary": "M12-01 日次集計テーブル更新",
  // 月次集計テーブル更新。引数の月（Y-m）について、トランザクションの中で「その月の月次集計の行を全店舗ぶん消して」から、その月の日次集計の行を
  // 店舗×集計区分ごとに足し合わせて入れ直す（日次集計の行だけを読む。受注・買取・在庫は読まない）。多重起動はロックで防ぐ。メール・外部への送信は無い。
  // 引数なしの起動（前日に更新された行から対象月を割り出して全部やり直す）は使わない。ソース: ee MonthlySummaryAggregateCommand・BatchAggregateMonthlySummaryAction。
  // バッチを流す() からは流せない（下の 月次集計を流す() だけ）。月は年 2100 以上の1つだけで、その月にほかの方の月次・日次集計の行（値のある行）・
  // 元の行が無いことを流す直前に DB で確かめる。親 2026-12-11（依頼者 2026-12-10「あなたが安全かつ慎重に確実に開発環境のバッチサーバーで実行して」の範囲。M12-01 042・043・051・052）。
  "eccube:analysis:aggregate-monthly-summary": "M12-01 月次集計テーブル更新",
};

/** 守りつきの関数（日次集計を流す・月次集計を流す）からしか流さないコマンド */
const 守りつきでだけ流すコマンド = new Set<string>(["eccube:analysis:aggregate-daily-summary", "eccube:analysis:aggregate-monthly-summary"]);

/** 踏み台からバッチサーバーで1行の命令を打ち、出力を返す（読むだけの確かめに使う。命令は呼ぶ側が固定の文で与える） */
function バッチサーバーで読む(命令: string, 上限秒 = 60): string {
  const 外側 = `ssh -i ${バッチサーバーの鍵} -o BatchMode=yes -o ConnectTimeout=20 ${バッチサーバー} '${命令}'`;
  return execFileSync("ssh", ["-i", 踏み台の鍵, "-o", "BatchMode=yes", "-o", "ConnectTimeout=20", 踏み台, 外側],
    { encoding: "utf-8", timeout: (上限秒 + 30) * 1000 });
}

/**
 * バッチサーバーで、そのコマンドが動いているか（cron の回・ほかの方が流した回を含む）。動いていればその行（プロセスの番号・開始・経過・命令）を返す。読むだけ。
 */
export function バッチが動いているか(コマンド: string): string[] {
  if (!Object.prototype.hasOwnProperty.call(許すコマンド, コマンド)) throw new Error(`バッチ ${コマンド} は「許すコマンド」に無い`);
  if (!引数の形.test(コマンド)) throw new Error(`コマンド「${コマンド}」に使えない文字がある`);
  const out = バッチサーバーで読む(`ps -eo pid,lstart,etime,args | grep -F -- "bin/console ${コマンド}" | grep -v grep || true`);
  return out.split("\n").map((l) => l.trim()).filter(Boolean);
}

export type バッチの結果 = {
  コマンド: string;
  引数: string[];
  開始: string;
  終了: string;
  終了コード: number;
  出力: string;
};

const 引数の形 = /^[A-Za-z0-9_:=./-]+$/;

function 記録する(行: string): void {
  mkdirSync(記録の場所, { recursive: true });
  const 日付 = new Date().toISOString().slice(0, 10);
  appendFileSync(path.join(記録の場所, `${日付}.log`), `${行}\n`, "utf-8");
}

/**
 * バッチを1回流し、終わるまで待つ（非同期。待つあいだもワーカーの時間切れ・ブラウザとの接続が動く）。終了コードが0でなければ投げる（出力の末尾つき）。
 * @param 上限秒 バッチサーバーの上で timeout に渡す秒数（既定 30分）
 * @param 選択 終了コードが0以外でも返す: 終了コードを確かめるケースに使う（時間切れの 124 と、終了コードが読めないときは、これを付けても投げる）
 */
export async function バッチを流す(コマンド: string, 引数: string[] = [], 上限秒 = 1800, 選択: { 終了コードが0以外でも返す?: boolean } = {}): Promise<バッチの結果> {
  if (守りつきでだけ流すコマンド.has(コマンド)) throw new Error(`バッチ ${コマンド} は バッチを流す() から流さない（守りつきの関数を使う）`);
  return 流す本体(コマンド, 引数, 上限秒, 選択);
}

async function 流す本体(コマンド: string, 引数: string[], 上限秒: number, 選択: { 終了コードが0以外でも返す?: boolean }): Promise<バッチの結果> {
  if (!Object.prototype.hasOwnProperty.call(許すコマンド, コマンド)) {
    throw new Error(`バッチ ${コマンド} は lib/batch_server.ts の「許すコマンド」に無い。副作用をソースで確かめ、依頼者に確かめてから載せる`);
  }
  for (const a of [コマンド, ...引数]) {
    if (!引数の形.test(a)) throw new Error(`バッチの引数「${a}」に使えない文字がある（英数字と _ : = . / - だけ）`);
  }
  if (!Number.isInteger(上限秒) || 上限秒 <= 0 || 上限秒 > 7200) throw new Error(`上限秒 ${上限秒} は 1〜7200 の整数で与える`);
  const 命令 = ["bin/console", コマンド, ...引数, "--no-interaction"].join(" ");
  // 内側（バッチサーバーで動く）には単引用符を使わない。外側（踏み台で動く）が単引用符で包む。
  const 内側 = `cd ${アプリ} && timeout ${上限秒} ${命令} 2>&1; echo "__rc=$?"`;
  const 外側 = `ssh -i ${バッチサーバーの鍵} -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=30 ${バッチサーバー} '${内側}'`;
  const 開始 = new Date().toISOString();
  記録する(`${開始}\t開始\t${命令}`);
  let 出力 = "";
  try {
    const r = await promisify(execFile)(
      "flock",
      ["-w", "3600", 鍵のファイル, "ssh", "-i", 踏み台の鍵, "-o", "BatchMode=yes", "-o", "ConnectTimeout=20", "-o", "ServerAliveInterval=30", 踏み台, 外側],
      { encoding: "utf-8", timeout: (上限秒 + 3600 + 120) * 1000, maxBuffer: 64 * 1024 * 1024 },
    );
    出力 = String(r.stdout);
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    出力 = `${err.stdout ?? ""}${err.stderr ?? ""}`;
    const 終了 = new Date().toISOString();
    記録する(`${終了}\t失敗（ssh）\t${命令}\t${(err.message ?? "").split("\n")[0]}\n${出力}`);
    throw new Error(`バッチ ${命令} を流せなかった（ssh・鍵・時間切れのどれか）: ${(err.message ?? "").split("\n")[0]}\n${出力.slice(-2000)}`);
  }
  const 終了 = new Date().toISOString();
  const m = 出力.match(/__rc=(\d+)\s*$/);
  const 終了コード = m ? Number(m[1]) : -1;
  const 本文 = 出力.replace(/__rc=\d+\s*$/, "").trimEnd();
  記録する(`${終了}\t終了 rc=${終了コード}\t${命令}\n${本文}`);
  const 返す = 選択.終了コードが0以外でも返す === true && 終了コード !== -1 && 終了コード !== 124;
  if (終了コード !== 0 && !返す) throw new Error(`バッチ ${命令} の終了コードが ${終了コード}（124 は時間切れ）\n${本文.slice(-2000)}`);
  return { コマンド, 引数, 開始, 終了, 終了コード, 出力: 本文 };
}

/**
 * cron で毎日流れるのを待つコマンド（コマンド名 → 機能IDと名前）。E2E からは流さない（バッチを流す() は「許すコマンド」だけ）。
 * ここに載せたコマンドには、読むだけの確かめ（crontab の行・cron の実行の記録 /var/log/cron）だけを使う。
 * 依頼者 2026-12-03「２はすすめて」（cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）。
 */
export const cronで待つコマンド: Readonly<Record<string, string>> = {
  "eccube:cancel-product-request": "B02-02 入荷通知キャンセル（毎日 3:00）",
  "eccube:otc-buy-order:aggregate-summary": "B06-02 買取集計バッチ（毎日 3:00）",
  "eccube:check-not-reflected-point-usage": "B05-07 ポイント利用未反映チェック（毎時10分）",
  "eccube:check-duplicate-point": "B05-06 ポイント重複登録チェック（毎日 4:00）",
  "eccube:customer:check-blank-required-item": "B08-04 必須項目が空欄の会員発生通知（毎日 4:05）",
  "eccube:customer:point-expire-notification": "B08-03 ポイント有効期限通知（毎日 0:05）",
  "eccube:customer:lost-points": "B08-02 ポイント失効（毎日 0:00）",
  "eccube:customer:id-expire-notification": "B08-07 身分証有効期限切れ通知（毎日 8:00）",
  "eccube:customer:adjust-point-variance": "B08-05 ポイント差分発生通知（毎日 3:30）",
  "eccube:aggregate-sales": "B02-01 期間別販売数集計（毎日 0:00）",
  "eccube:aggregate-stock-up": "B02-03 期間別入庫数集計（毎日 0:00）",
  "eccube:order:truncate-waiting-number": "B05-03 店頭注文番号初期化（毎日 0:00）",
  "eccube:favorite-sale-notification": "B02-05 お気に入り商品セール通知（毎週水曜 17:30）",
  // 処理する買取が無い回は在庫履歴を書かないので、回数は cron の記録で数える（12/05 の回を在庫履歴で数え漏らした。2026-12-06）
  "eccube:buy-order:auto-stock": "B06-01 買取自動入庫バッチ（毎日 15:00）",
  // 本店などスマレジの店舗の設定がある店舗の、30分以内の店頭受取・スムーズ店頭受取の受注（スマレジ連携済み・在庫連携済みとも未）を、
  // 受注ごとの非同期処理に積む。処理はスマレジ試験環境へ受注の商品（スマレジ商品コードを採番）を登録し在庫1を足して、受注のフラグを立てる。
  // ほかの方の店頭受取の受注も同じ回に載る（E2E からは流さない。2026-12-09 B05-01 027〜035）
  "eccube:order:otc-smaregi-post": "B05-01 店頭受取注文商品スマレジ連携（10分ごと）",
  // 対応状況がキャンセル・出荷完了・引渡し済みで、スマレジ商品コードがあり削除フラグが立っていない受注を受注IDの若い順に100件まで、
  // 受注ごとの非同期処理に積む。処理はスマレジ試験環境の受注の商品を削除し、受注のスマレジ削除フラグを立てる。
  // ほかの方の受注も同じ回に載る（E2E からは流さない。2026-12-09 B05-05 001・002・014・015）
  "eccube:smaregi:otc:delete": "B05-05 スマレジ商品削除（毎日 4:00）",
  // 作成から30分を過ぎた「決済中」で支払番号のある申込を、支払番号ごとに SP.LINKS の取引照会にかけ、申込済み・保留・削除（キャンセル）にする。
  // ほかの方の申込も同じ回に載る（開発環境では照会がいつも保留になる。e2e/review/B13-01_batch_2026-12-06.md。E2E からは流さない。2026-12-10 B13-01 041〜043）
  "eccube:payment-status-check": "B13-01 決済処理中チェック（10分ごと）",
  // 引数なし（前日に更新された行の集計日を全部やり直す）。E2E の行（遠い将来の日）も翌日の回で同じ値に作り直される。手で流すのは 日次集計を流す() だけ
  "eccube:analysis:aggregate-daily-summary": "M12-01 日次集計テーブル更新（毎日 0:00）",
  // 引数なし（前日に更新された行から対象月を割り出して全部やり直す）。手で流すのは 月次集計を流す() だけで、必ず月を指定する
  "eccube:analysis:aggregate-monthly-summary": "M12-01 月次集計テーブル更新（cron の時刻は crontab の行で読む）",
};

/**
 * cron の回の結果を、バッチサーバーのアプリのログ（var/log/<環境>/site-<日>.log）から読むときの、完了の行の決まった文（コマンド → 文）。
 * cron の行は出力を残さないので、処理の内訳はアプリのログで見る。読むだけ。
 */
const 完了の行の文: Readonly<Record<string, string>> = {
  "eccube:payment-status-check": "決済処理中チェックが完了しました",
};

/** アプリのログの1行（時刻はアプリが書いた日本時間の「YYYY-MM-DD HH:MM:SS」と、ミリ秒） */
export type アプリのログの行 = { 時刻: string; 時刻ms: number; 本文: string };

/**
 * バッチサーバーのアプリのログから、そのコマンドの完了の行（完了の行の文を含む行）を、日本時間の日（YYYY-MM-DD）のファイルから読む（読むだけ）。
 * 行の頭の「[2026-12-10T14:50:21.013713+09:00]」を時刻として読む。
 * ファイルの日付は UTC の日（日本時間 0:00〜9:00 の行は前の日のファイルにある。2026-12-11 00:23 の回で確かめた）ので、
 * その日と前の日のファイルを読み、行の時刻の日本時間の日がその日の行だけ返す。
 */
export function アプリのログの完了の行(コマンド: string, 日: string): アプリのログの行[] {
  cronで待つコマンドか(コマンド);
  const 文 = 完了の行の文[コマンド];
  if (!文) throw new Error(`コマンド ${コマンド} の完了の行の文が決まっていない`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(日)) throw new Error(`日「${日}」の形が違う（YYYY-MM-DD）`);
  const 前の日 = new Date(Date.parse(`${日}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const out = バッチサーバーで読む(`grep -h -F -- "${文}" ${アプリ}/var/log/*/site-${前の日}.log ${アプリ}/var/log/*/site-${日}.log 2>/dev/null; true`, 120);
  const re = /^\[(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?\+09:00\]/;
  const 行: アプリのログの行[] = [];
  for (const line of out.split("\n")) {
    const m = re.exec(line.trim());
    if (!m || m[1] !== 日) continue;
    const ms = Date.parse(`${m[1]}T${m[2]}+09:00`);
    行.push({ 時刻: `${m[1]} ${m[2]}`, 時刻ms: ms, 本文: line.trim() });
  }
  return 行.sort((a, b) => a.時刻ms - b.時刻ms);
}

function cronで待つコマンドか(コマンド: string): void {
  if (!Object.prototype.hasOwnProperty.call(cronで待つコマンド, コマンド)) throw new Error(`バッチ ${コマンド} は「cronで待つコマンド」に無い`);
  if (!引数の形.test(コマンド)) throw new Error(`コマンド「${コマンド}」に使えない文字がある`);
}

const 正規表現の文字 = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** バッチサーバーの crontab の、そのコマンドの行（読むだけ。コマンド名のあとが空白か行末の行だけ） */
export function cronの予定(コマンド: string): string[] {
  cronで待つコマンドか(コマンド);
  const out = バッチサーバーで読む(`crontab -l 2>/dev/null | grep -F -- "bin/console ${コマンド}" || true`);
  const re = new RegExp(`bin/console ${正規表現の文字(コマンド)}(\\s|$)`);
  return out.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && re.test(l));
}

/** cron がそのコマンドを流した1回（/var/log/cron の CMD と CMDEND の行。時刻は日本時間の「YYYY-MM-DD HH:MM:SS」と、ミリ秒） */
export type cronの回 = { 開始: string; 開始ms: number; 終了: string | null; 終了ms: number | null };

const 月の番号: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const 日本時間の文 = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);

/**
 * cron がそのコマンドを流した回のうち、以後（ミリ秒）より後に始まったものを古い順に返す（読むだけ）。
 * - バッチサーバーの /var/log/cron（誰でも読める。週ごとに cron-YYYYMMDD へ回る）と、回った直近2つのファイルから、
 *   「cd <アプリ> && bin/console <コマンド>」の CMD（始め）と CMDEND（終わり）の行を読む。終了コード・出力は記録に無い。
 * - 記録の時刻はバッチサーバーの時刻（日本時間）で、年が無い。読んだ時点より1日以上先になる日付は前の年とみる。
 * - CMDEND が無い回（流れている途中）は 終了 が null。
 */
export function cronの実行(コマンド: string, 以後ms: number): cronの回[] {
  cronで待つコマンドか(コマンド);
  const 本文 = `cd ${アプリ} && bin/console ${コマンド}`;
  const out = バッチサーバーで読む(`for f in $(ls -1t /var/log/cron-* 2>/dev/null | head -2) /var/log/cron; do grep -F -- "${本文})" "$f"; done; true`, 120);
  const re = /^([A-Z][a-z]{2})\s+(\d{1,2}) (\d{2}):(\d{2}):(\d{2}) \S+ CROND\[\d+\]: \([^)]*\) (CMD|CMDEND) \((.*)\)$/;
  const now = Date.now();
  const 年 = new Date(now + 9 * 3600_000).getUTCFullYear();
  const 出来事: { ms: number; 種類: "CMD" | "CMDEND" }[] = [];
  for (const line of out.split("\n")) {
    const m = re.exec(line.trim());
    if (!m || m[7] !== 本文 || !(m[1] in 月の番号)) continue;
    const 時刻 = (y: number) => Date.UTC(y, 月の番号[m[1]], Number(m[2]), Number(m[3]) - 9, Number(m[4]), Number(m[5]));
    let ms = 時刻(年);
    if (ms > now + 24 * 3600_000) ms = 時刻(年 - 1);
    出来事.push({ ms, 種類: m[6] as "CMD" | "CMDEND" });
  }
  出来事.sort((a, b) => a.ms - b.ms || (a.種類 === "CMD" ? -1 : 1));
  const 回: cronの回[] = [];
  出来事.forEach((e, i) => {
    if (e.種類 !== "CMD") return;
    const 次のCMD = 出来事.slice(i + 1).find((x) => x.種類 === "CMD");
    const 終わり = 出来事.slice(i + 1).find((x) => x.種類 === "CMDEND" && (!次のCMD || x.ms <= 次のCMD.ms));
    回.push({ 開始: 日本時間の文(e.ms), 開始ms: e.ms, 終了: 終わり ? 日本時間の文(終わり.ms) : null, 終了ms: 終わり?.ms ?? null });
  });
  // 同じ秒の CMD が重なって記録されることはない前提。重なれば同じ回を2つ返す（呼ぶ側で回数が合わず止まる）
  return 回.filter((r) => r.開始ms > 以後ms);
}

// ---------------------------------------------------------------- 日次集計テーブル更新（M12-01）を守りつきで流す

const 日次集計 = "eccube:analysis:aggregate-daily-summary";

export type 日次集計の記録 = { 日: string; 前: 前の確かめ; cronの行: string[]; 結果: バッチの結果 };

/**
 * 日次集計の更新コマンドを、日を1つ指定して1回流す（依頼者 2026-12-10「あなたが安全かつ慎重に確実に開発環境のバッチサーバーで実行して」）。
 * 流す前に毎回、次を確かめて1つでも外れれば流さずに投げる（理由・読んだ件数は .runs/batch_server/ の記録に残す）:
 *  - 日は「YYYY-MM-DD」の1つで、年が 2100 以上（ほかの方の集計日に触れない遠い将来の日だけ）。
 *  - 日本時間 23:50〜00:30 でない（毎日 0:00 の cron の回と重ねない。重なるとロックで失敗する）。
 *  - その日の日次集計の行のうち、E2E の店舗でない店舗の行に0でない値が無い（消して作り直すので、ほかの方の集計を消さない）。
 *  - その日を集計日に持つ受注・ネット買取・店頭買取・在庫変動履歴が、自分の行（控えた番号）だけ（ほかの方の行を集計しない）。
 *  - バッチサーバーの crontab に、このコマンドの行がある（読むだけ）。このコマンドが動いていない（cron の回・ほかの方が流した回）。
 */
export async function 日次集計を流す(日: string, 自分: 自分の行, 上限秒 = 900, 選択: { 自分の行が無い日?: string } = {}): Promise<日次集計の記録> {
  const 止める = (理由: string): never => {
    記録する(`${new Date().toISOString()}\t流さない\t${日次集計} ${日}\t${理由}`);
    throw new Error(`日次集計の更新コマンドを流さない（${日}）: ${理由}`);
  };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(日);
  if (!m) 止める("日の形が YYYY-MM-DD でない");
  if (Number(m![1]) < 2100) 止める("年が 2100 より前（ほかの方の集計日に触れるおそれ）");
  if (Number.isNaN(Date.parse(`${日}T00:00:00+09:00`)) || new Date(Date.parse(`${日}T00:00:00+09:00`) + 9 * 3600_000).toISOString().slice(0, 10) !== 日) 止める("実在しない日");
  const 今 = new Date(Date.now() + 9 * 3600_000);
  const 分 = 今.getUTCHours() * 60 + 今.getUTCMinutes();
  if (分 >= 23 * 60 + 50 || 分 < 30) 止める(`日本時間 ${今.toISOString().slice(11, 16)}（毎日 0:00 の cron の回の前後 23:50〜00:30 は流さない）`);
  const 前 = 日次集計の前の確かめ(日, 自分);
  記録する(`${new Date().toISOString()}\t確かめ\t${日次集計} ${日}\t${JSON.stringify(前)}`);
  if (前.ほかの店の値のある集計行 > 0) 止める(`その日の日次集計に、E2E の店舗でない店舗の値のある行が ${前.ほかの店の値のある集計行} 行ある`);
  const ほか = 前.ほかの受注 + 前.ほかのネット買取 + 前.ほかの店頭買取 + 前.ほかの在庫履歴;
  if (ほか > 0) 止める(`その日を集計日に持つ、自分の行でない元の行がある（受注 ${前.ほかの受注}・ネット買取 ${前.ほかのネット買取}・店頭買取 ${前.ほかの店頭買取}・在庫変動履歴 ${前.ほかの在庫履歴}）`);
  const 自分の数 = 前.自分の受注 + 前.自分のネット買取 + 前.自分の店頭買取 + 前.自分の在庫履歴;
  const 控えた数 = 自分.受注ID.length + 自分.ネット買取ID.length + 自分.店頭買取ID.length + 自分.在庫履歴ID.length;
  // 期間の途中の日（元の行が無いことを確かめる日）は、呼ぶ側が理由を渡したときだけ、自分の行が無くても流す（ほかの方の行が無いことの確かめはそのまま）
  if (自分の数 === 0 && 控えた数 > 0 && !選択.自分の行が無い日) 止める("控えた自分の行が、その日に1件も無い（日の読み替えか控えの誤り）");
  if (自分の数 === 0 && 選択.自分の行が無い日) 記録する(`${new Date().toISOString()}\t自分の行が無い日\t${日次集計} ${日}\t${選択.自分の行が無い日}`);
  const cronの行 = cronの予定(日次集計);
  記録する(`${new Date().toISOString()}\tcrontab\t${日次集計}\t${cronの行.join(" / ") || "（行なし）"}`);
  if (cronの行.length === 0) 止める("バッチサーバーの crontab にこのコマンドの行が無い（環境が違うおそれ）");
  const 動いている = バッチが動いているか(日次集計);
  if (動いている.length > 0) 止める(`このコマンドが動いている（${動いている.join(" / ")}）`);
  const 結果 = await 流す本体(日次集計, [日], 上限秒, {});
  return { 日, 前, cronの行, 結果 };
}

const 月次集計 = "eccube:analysis:aggregate-monthly-summary";

export type 月次集計の記録 = { 月: string; 前: 月の前の確かめ; cronの行: string[]; 結果: バッチの結果 };

/**
 * 月次集計の更新コマンドを、月を1つ指定して1回流す（親 2026-12-11。依頼者 2026-12-10 の決定の範囲）。月を省略した起動は使わない。
 * 流す前に毎回、次を確かめて1つでも外れれば流さずに投げる（理由・読んだ件数は .runs/batch_server/ の記録に残す）:
 *  - 月は「YYYY-MM」の1つで、年が 2100 以上（ほかの方の集計月に触れない遠い将来の月だけ）。
 *  - 日本時間 23:50〜00:30 でない（毎日 0:00 の cron の回の前後を避ける）。crontab のこのコマンドの行の時刻の前後10分でもない。
 *  - その月の月次集計の行が1行も無い（消して作り直すので、ほかの方・ほかの実行の集計を変えない）。日次集計の行のうち、自分が流した日でない日の値のある行が無い。
 *  - その月の日次集計の値のある行は、自分が日次集計を流した日（集計した日）のものだけ。
 *  - その月を集計日に持つ受注・ネット買取・店頭買取・在庫変動履歴が、自分の行（控えた番号）だけ。
 *  - バッチサーバーの crontab に、このコマンドの行がある（読むだけ）。このコマンドが動いていない。
 */
export async function 月次集計を流す(月: string, 自分: 自分の行, 集計した日: string[], 上限秒 = 900): Promise<月次集計の記録> {
  const 止める = (理由: string): never => {
    記録する(`${new Date().toISOString()}\t流さない\t${月次集計} ${月}\t${理由}`);
    throw new Error(`月次集計の更新コマンドを流さない（${月}）: ${理由}`);
  };
  const m = /^(\d{4})-(\d{2})$/.exec(月);
  if (!m) 止める("月の形が YYYY-MM でない");
  if (Number(m![1]) < 2100) 止める("年が 2100 より前（ほかの方の集計月に触れるおそれ）");
  if (Number(m![2]) < 1 || Number(m![2]) > 12) 止める("実在しない月");
  for (const d of 集計した日) if (!d.startsWith(`${月}-`)) 止める(`集計した日 ${d} がその月でない`);
  const 今 = new Date(Date.now() + 9 * 3600_000);
  const 分 = 今.getUTCHours() * 60 + 今.getUTCMinutes();
  if (分 >= 23 * 60 + 50 || 分 < 30) 止める(`日本時間 ${今.toISOString().slice(11, 16)}（毎日 0:00 の cron の回の前後 23:50〜00:30 は流さない）`);
  const cronの行 = cronの予定(月次集計);
  記録する(`${new Date().toISOString()}\tcrontab\t${月次集計}\t${cronの行.join(" / ") || "（行なし）"}`);
  if (cronの行.length === 0) 止める("バッチサーバーの crontab にこのコマンドの行が無い（環境が違うおそれ）");
  for (const l of cronの行) {
    // 「分 時 …」が数字の行だけ、その時刻の前後10分を避ける（毎日 0:00 は上で避けている）
    const c = /^(\d{1,2})\s+(\d{1,2})\s/.exec(l);
    if (!c) continue;
    const 予定 = Number(c[2]) * 60 + Number(c[1]);
    const 差 = Math.min(Math.abs(分 - 予定), 1440 - Math.abs(分 - 予定));
    if (差 <= 10) 止める(`日本時間 ${今.toISOString().slice(11, 16)} は cron の回（${c[2]}:${c[1].padStart(2, "0")}）の前後10分`);
  }
  const 前 = 月次集計の前の確かめ(月, 自分, 集計した日);
  記録する(`${new Date().toISOString()}\t確かめ\t${月次集計} ${月}\t${JSON.stringify(前)}`);
  if (前.ほかの店の値のある月次行 > 0) 止める(`その月の月次集計に、E2E の店舗でない店舗の値のある行が ${前.ほかの店の値のある月次行} 行ある`);
  // 月は月次集計の行が1行も無い月を選んでいる（空いている年）。行があれば、ほかの実行（E2E の店舗の行を足すシードを含む）が書いた行なので消さない
  if (前.月次行 > 0) 止める(`その月の月次集計の行が ${前.月次行} 行ある（行の無い月を選んだのに、ほかの実行が書いたおそれ）`);
  if (前.ほかの店の値のある日次行 > 0) 止める(`その月の日次集計に、E2E の店舗でない店舗の値のある行が ${前.ほかの店の値のある日次行} 行ある`);
  if (前.集計した日でない値のある日次行 > 0) 止める(`その月の日次集計に、自分が集計した日でない日の値のある行が ${前.集計した日でない値のある日次行} 行ある`);
  const ほか = 前.ほかの受注 + 前.ほかのネット買取 + 前.ほかの店頭買取 + 前.ほかの在庫履歴;
  if (ほか > 0) 止める(`その月を集計日に持つ、自分の行でない元の行がある（受注 ${前.ほかの受注}・ネット買取 ${前.ほかのネット買取}・店頭買取 ${前.ほかの店頭買取}・在庫変動履歴 ${前.ほかの在庫履歴}）`);
  const 動いている = バッチが動いているか(月次集計);
  if (動いている.length > 0) 止める(`このコマンドが動いている（${動いている.join(" / ")}）`);
  const 結果 = await 流す本体(月次集計, [月], 上限秒, {});
  return { 月, 前, cronの行, 結果 };
}
