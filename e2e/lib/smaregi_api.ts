/**
 * スマレジ試験環境（プラットフォームAPI）を、E2E の資格情報で呼ぶ窓口。
 * 依頼者決定: 2026-11-24「スマレジ試験環境を使う」、2026-12-07「スマレジの行はおすすめで進める」（資格情報を開発環境のアプリの値にそろえた）。
 *
 * - 資格情報は .env.dev の E2E_SMAREGI_CONTRACT_ID・E2E_SMAREGI_API_CLIENT_ID・E2E_SMAREGI_API_CLIENT_SECRET。値は報告・エラーに出さない。
 * - レジの操作（POS）は E2E からできないので、正本の「スマレジで販売して取引を完了する」「取引を全キャンセルする」は、
 *   API の取引の登録・取引の取消で行う（読み替え。ケースの「正本の外の補い」に残す）。スマレジは API の取引でもレジの取引と同じく
 *   Webhook（取引・在庫）を開発環境へ送る（2026-12-07 に確かめた）。
 * - 在庫変動履歴は、スマレジの在庫変動の一覧（API）で読む（アプリの記録とは別に、スマレジ側の値として読む）。
 */
import fs from "node:fs";
import path from "node:path";

const ID_BASE = "https://id.smaregi.dev";
const API_BASE = "https://api.smaregi.dev";

/**
 * 資格情報は、流すたびに .env.dev から読む（無ければ環境変数）。
 * 列（lane）は起動時に .env.dev を読んだ環境のまま何日も回るので、12/07 に .env.dev の値を直した後も、
 * 古い値で 401（invalid_client）になった（2026-12-07 IT-A01-01-003）。ファイルの値を正とする。
 */
const ENV_FILE = path.resolve(__dirname, "..", ".env.dev");
let fileEnv: Map<string, string> | undefined;
function fromFile(name: string): string | undefined {
  if (!fileEnv) {
    fileEnv = new Map();
    if (fs.existsSync(ENV_FILE)) {
      for (const line of fs.readFileSync(ENV_FILE, "utf-8").split(/\r?\n/)) {
        const m = /^(?:export\s+)?(E2E_SMAREGI_[A-Z_]+)=(.*)$/.exec(line.trim());
        if (m) fileEnv.set(m[1], m[2].replace(/^(["'])(.*)\1$/, "$2"));
      }
    }
  }
  return fileEnv.get(name);
}

function env(name: string): string {
  const v = fromFile(name) || process.env[name];
  if (!v) throw new Error(`スマレジ試験環境の資格情報 ${name} が無い（.env.dev に無い）`);
  return v;
}

const tokens = new Map<string, { token: string; until: number }>();

async function tokenOf(scope: string): Promise<string> {
  const hit = tokens.get(scope);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  const basic = Buffer.from(`${env("E2E_SMAREGI_API_CLIENT_ID")}:${env("E2E_SMAREGI_API_CLIENT_SECRET")}`).toString("base64");
  const res = await fetch(`${ID_BASE}/app/${env("E2E_SMAREGI_CONTRACT_ID")}/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`スマレジ試験環境のトークンが取れない（範囲 ${scope}・応答 ${res.status}・${body.error ?? ""}）`);
  tokens.set(scope, { token: body.access_token, until: Date.now() + (body.expires_in ?? 3600) * 1000 });
  return body.access_token;
}

async function call<T>(scope: string, method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}/${env("E2E_SMAREGI_CONTRACT_ID")}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await tokenOf(scope)}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`スマレジ試験環境の API（${method} ${path.replace(/\?.*$/, "")}）が ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

function 今の日時(): string {
  const d = new Date(Date.now() + 9 * 3600_000);
  return `${d.toISOString().slice(0, 19)}+09:00`;
}

export type 明細 = { 商品ID: string; 単価: number; 数: number };

/**
 * 取引を登録する（レジで商品を販売して取引を完了するのと同じ、通常の取引・取消なし）。登録された取引ID を返す。
 * 店舗ID はスマレジの店舗ID、端末ID はその店舗の端末。
 * 会員ID はスマレジの会員ID（会員番号ではない）。付与・使用はポイント（使用はポイント値引きとして合計から引く）。
 */
export async function 取引を登録する(a: { 店舗ID: string; 端末ID: string; 明細: 明細[]; メモ: string; 会員ID?: string; 付与?: number; 使用?: number }): Promise<string> {
  const 小計 = a.明細.reduce((s, m) => s + m.単価 * m.数, 0);
  const 使用 = a.使用 ?? 0;
  const r = await call<{ transactionHeadId?: string }>("pos.transactions:write", "POST", "/pos/transactions", {
    transactionHeadDivision: "1", cancelDivision: "0",
    subtotal: String(小計), total: String(小計 - 使用),
    storeId: a.店舗ID, terminalId: a.端末ID,
    terminalTranId: String(Math.floor(Date.now() / 1000) % 100_000_000), terminalTranDateTime: 今の日時(),
    memo: a.メモ,
    ...(a.会員ID ? { customerId: a.会員ID } : {}),
    ...(a.付与 !== undefined || a.使用 !== undefined ? { newPoint: String(a.付与 ?? 0), spendPoint: String(使用), pointDiscount: String(使用) } : {}),
    details: a.明細.map((m, i) => ({
      transactionDetailId: String(i + 1), transactionDetailDivision: "1",
      productId: m.商品ID, salesPrice: String(m.単価), unitDiscountPrice: "0", quantity: String(m.数),
    })),
  });
  if (!r.transactionHeadId) throw new Error("スマレジ試験環境の取引の登録の応答に取引ID が無い");
  return r.transactionHeadId;
}

/**
 * 取引を打ち消す（レジの打消・返品）。打消で作られた取引（打消取引）の取引ID を返す。
 * 本文は空で送る（2026-12-08 に確かめた: 空の本文で、元の取引と同じ店舗・端末の打消取引が作られ、元の取引の打消区分が付く）。
 */
export async function 取引を打ち消す(取引ID: string): Promise<string> {
  const r = await call<{ transactionHeadId?: string }>("pos.transactions:write", "POST", `/pos/transactions/${encodeURIComponent(取引ID)}/dispose`, {});
  if (!r.transactionHeadId) throw new Error(`スマレジ試験環境の取引 ${取引ID} の打消の応答に取引ID が無い`);
  return r.transactionHeadId;
}

/** 取引（取消区分・打消区分・打消元・会員ID・ポイント） */
export async function 取引(取引ID: string): Promise<Record<string, string>> {
  return call<Record<string, string>>("pos.transactions:read", "GET", `/pos/transactions/${encodeURIComponent(取引ID)}`);
}

/** 会員番号（EC-CUBE の選手情報のスマレジ会員番号）から、スマレジの会員ID を引く（無ければ空） */
export async function 会員IDの(会員番号: string): Promise<string> {
  const rows = await call<Record<string, string>[]>("pos.customers:read", "GET", `/pos/customers?customer_no=${encodeURIComponent(会員番号)}`);
  return rows.length === 1 ? rows[0].customerId : "";
}

/** 会員の保有ポイントを、値で置き換える（スマレジ試験環境の会員。E2E が作った会員だけに使う） */
export async function 会員のポイントを置き換える(会員ID: string, ポイント: number): Promise<void> {
  await call<unknown>("pos.customers:write", "PATCH", `/pos/customers/${encodeURIComponent(会員ID)}/point`, { point: String(ポイント) });
}

/** 商品コードからスマレジの商品ID を引く（無ければ空） */
export async function 商品IDの(商品コード: string): Promise<string> {
  const rows = await call<Record<string, string>[]>("pos.products:read", "GET", `/pos/products?product_code=${encodeURIComponent(商品コード)}`);
  return rows.length === 1 ? rows[0].productId : "";
}

/** 取引を取り消す（全キャンセル）。取り消した取引の取消区分を返す（"1" が取消） */
export async function 取引を取り消す(取引ID: string): Promise<string> {
  const r = await call<{ cancelDivision?: string }>("pos.transactions:write", "POST", `/pos/transactions/${encodeURIComponent(取引ID)}/cancel`, {});
  return r.cancelDivision ?? "";
}

export type 在庫変動 = { 番号: string; 店舗ID: string; 商品ID: string; 数: number; 変動後の在庫: number; 区分: string; 日時: string };

/** 商品・店舗の在庫変動（新しい順。最大 limit 件） */
export async function 在庫変動の一覧(商品ID: string, 店舗ID: string, limit = 20): Promise<在庫変動[]> {
  const rows = await call<Record<string, string>[]>("pos.stock-changes:read", "GET",
    `/pos/stock/changes/${encodeURIComponent(商品ID)}/${encodeURIComponent(店舗ID)}?sort=id:desc&limit=${limit}`);
  return rows.map((r) => ({
    番号: r.id, 店舗ID: r.storeId, 商品ID: r.productId, 数: Number(r.amount), 変動後の在庫: Number(r.stockAmount), 区分: r.stockDivision, 日時: r.updDateTime,
  }));
}

export type スマレジ商品 = { 商品ID: string; 商品コード: string; 在庫管理区分: string };

/** スマレジの商品（在庫管理区分: 0 在庫管理対象・1 在庫管理対象外） */
export async function 商品(商品ID: string): Promise<スマレジ商品> {
  const r = await call<Record<string, string>>("pos.products:read", "GET", `/pos/products/${encodeURIComponent(商品ID)}`);
  return { 商品ID: r.productId, 商品コード: r.productCode, 在庫管理区分: r.stockControlDivision };
}

export type コードの商品 = { 商品ID: string; 商品コード: string; 商品名: string; 単価: string; 部門ID: string; 在庫管理区分: string };

/** 商品コードで引いたスマレジの商品（0件・複数件もそのまま返す。B05-01 の「登録されていない／登録された」の確かめ） */
export async function 商品コードの商品(商品コード: string): Promise<コードの商品[]> {
  const rows = await call<Record<string, string>[]>("pos.products:read", "GET", `/pos/products?product_code=${encodeURIComponent(商品コード)}`);
  return rows.filter((r) => r.productCode === 商品コード).map((r) => ({
    商品ID: r.productId, 商品コード: r.productCode, 商品名: r.productName ?? "", 単価: r.price ?? "", 部門ID: r.categoryId ?? "", 在庫管理区分: r.stockControlDivision ?? "",
  }));
}

/** スマレジの店舗の在庫数（在庫の行が無ければ null） */
export async function 店舗の在庫数(商品ID: string, 店舗ID: string): Promise<number | null> {
  const rows = await call<Record<string, string>[]>("pos.stock:read", "GET", `/pos/stock?product_id=${encodeURIComponent(商品ID)}&store_id=${encodeURIComponent(店舗ID)}`);
  const hit = rows.filter((r) => r.productId === 商品ID && r.storeId === 店舗ID);
  return hit.length === 1 ? Number(hit[0].stockAmount) : null;
}

/** 商品IDでスマレジの商品を引いた応答の状態コードと、商品コード（削除された商品の見え方を残す。B05-05） */
export async function 商品IDの応答(商品ID: string): Promise<{ 状態: number; 商品コード: string; 本文: string }> {
  const res = await fetch(`${API_BASE}/${env("E2E_SMAREGI_CONTRACT_ID")}/pos/products/${encodeURIComponent(商品ID)}`, {
    method: "GET", headers: { Authorization: `Bearer ${await tokenOf("pos.products:read")}` },
  });
  const text = await res.text();
  let 商品コード = "";
  try { 商品コード = (JSON.parse(text) as { productCode?: string }).productCode ?? ""; } catch { /* 本文が JSON でない */ }
  return { 状態: res.status, 商品コード, 本文: text.slice(0, 300) };
}
