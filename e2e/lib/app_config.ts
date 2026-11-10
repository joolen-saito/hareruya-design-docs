/**
 * 管理画面に項目が無いアプリの設定値を読む（読み取りだけ）。
 * シード表が「試験環境構築時に、アプリケーション設定の値が既定のままであることを確認する」と定めた設定に使う。
 * 手元の環境（local）でだけ、アプリのコンテナで設定値の一覧を表示するコマンドを流して読む。ほかの環境では読む手段が無いので落とす。
 */
import { execFileSync } from "node:child_process";
import { APP_CONTAINER, ENV_NAME, SHARED_ENV } from "../config/env";

/** カテゴリ階層上限（カテゴリを何階層まで作れるか） */
export function カテゴリ階層上限(): number {
  return Number(appParameter("eccube_category_nest_level"));
}

/** CSVの入出力の設定（CSV出力区切り文字・CSV取込区切り文字・CSV取込囲み文字・CSVアップロードサイズ上限(MB)） */
export function CSV入出力設定(): { 出力区切り文字: string; 取込区切り文字: string; 取込囲み文字: string; アップロード上限MB: number } {
  return {
    出力区切り文字: String(appParameter("eccube_csv_export_separator")),
    取込区切り文字: String(appParameter("eccube_csv_import_delimiter")),
    取込囲み文字: String(appParameter("eccube_csv_import_enclosure")),
    アップロード上限MB: Number(appParameter("eccube_csv_size")),
  };
}

/**
 * アプリが日時に使う時刻帯（画面・ファイル名の日時はこの時刻帯で出る）。
 * 設定値は環境変数の参照（既定値つき）で書かれていて、設定値の一覧では展開されないので、アプリが起動したあとの実際の時刻帯を読む。
 */
export function アプリの時刻帯(): string {
  if (ENV_NAME !== "local" || SHARED_ENV) throw new Error(`E2E_ENV=${ENV_NAME} ではアプリの時刻帯を読めない`);
  const out = execFileSync("docker", ["exec", APP_CONTAINER, "php", "bin/console", "about"], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] });
  const m = out.match(/^\s*Timezone\s+(\S+)/m);
  if (!m) throw new Error("アプリの時刻帯を読めない");
  return m[1];
}

/** アプリのサーバーの時計（UNIX 時刻の秒）。手元の環境（local）でだけ、アプリのコンテナで読む */
export function サーバーの時刻(): number {
  if (ENV_NAME !== "local" || SHARED_ENV) throw new Error(`E2E_ENV=${ENV_NAME} ではアプリのサーバーの時計を読めない`);
  return Number(execFileSync("docker", ["exec", APP_CONTAINER, "date", "+%s"], { encoding: "utf-8" }).trim());
}

/** CSV出力文字コード設定（デッキCSV出力などの応答の文字コードの表記に使われる。例「UTF-8」「SJIS-win」） */
export function CSV出力文字コード(): string {
  return String(appParameter("eccube_csv_export_encoding"));
}

/** メール本文の文字コード変換（iso-2022-jp への変換）が有効か。既定は無効（読むだけ） */
export function メール文字コード変換が有効か(): boolean {
  return appParameter("eccube_mail_charset_iso_2022_jp") === true;
}

/** ポイント失効日数（ポイント履歴の有効期限は、発行日にこの日数を足した日。読むだけ） */
export function ポイント失効日数(): number {
  return Number(appParameter("eccube_customer_point_expire"));
}

/** 設定値の名前は、このファイルの中にだけ書く（物理名をシード・ケースのコードに出さない） */
function appParameter(name: string): unknown {
  if (ENV_NAME !== "local" || SHARED_ENV) {
    throw new Error(`E2E_ENV=${ENV_NAME} ではアプリの設定値（${name}）を読めない。環境の担当者に値を確かめてもらう`);
  }
  if (!/^[a-z0-9_.]+$/.test(name)) throw new Error(`設定値の名前が不正: ${name}`);
  const out = execFileSync("docker", ["exec", APP_CONTAINER, "php", "bin/console", "debug:container", `--parameter=${name}`, "--format=json"],
    { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] });
  const json = JSON.parse(out) as Record<string, unknown>;
  if (!(name in json)) throw new Error(`アプリの設定値 ${name} が無い`);
  return json[name];
}
