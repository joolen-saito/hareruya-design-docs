/**
 * M05-21 064・065（状態 EX の明細が NM の明細より下に並ぶ）のための、カードの状態「EX」の一時の行。
 * 依頼者 2026-12-11「すべておすすめで」（印つきのカードの状態 EX を DB で足し、ケースが終わったらすぐ消す。
 * 2026-12-07 の「足さない」（判断待ち17番）を、2026-12-10 の「DB直接操作する方式だとしても実行可能」で見直した）。
 *
 * なぜ DB で足すか: 開発環境のカードの状態のマスタは NM・SP・MP・HP・OT の5行で EX が無く、足す画面も無い。
 * ピッキングリストの並びは状態の番号の小さい順（ee の SortProductTrait）。足した行の番号は採番で NM より大きくなる。
 *
 * 守り（全員が使うマスタなので、時間を短く・自分の行だけ）:
 * - シードは乙も NM の商品規格で作り終える。ケースの手順の直前に EX の行を足し、乙の E2E の商品規格だけ EX にする。
 *   手順4で印刷画面を読み終えたら（失敗しても）すぐ乙を NM に戻し、EX の行を消す。
 * - 足す前に、コード EX の行が無いことを確かめる（あれば足さずに止める。前の回の残りは、控えのファイルで先に片付ける）。
 * - 足す行の名前(英)に実行の印を入れる（lib/db_write.ts の insertMarkedRows）。
 * - 消すのは「コード EX・名前(英)がこの回の印の名前」の1行で、6つの表（商品規格・申請価格・買取価格表・値引きの状態・
 *   買取のメインカード・買取値引きの状態）のどこからも参照されていないときだけ（参照の確かめと削除を1つの命令で行う）。
 *   参照があれば消さずに大きく失敗させる（人の行は触らない。ケースは lib/case.ts で落ち、記録に残る）。
 * - 消えたことを DB で確かめる。記録は .runs/db_writes.log と .runs/m05_21_card_state.log。足している間は .runs/m05_21_card_state.pending.json。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import fs from "node:fs";
import path from "node:path";
import { ENV_NAME } from "../config/env";
import { query } from "../lib/db";
import { deleteOwnRows, insertMarkedRows, updateOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

const RUNS = path.resolve(__dirname, "..", ".runs");
const LOG = path.join(RUNS, "m05_21_card_state.log");
const PENDING = path.join(RUNS, "m05_21_card_state.pending.json");
type 控え = { what: string; 足した時刻: string; 印: string; 商品規格: string[] };

const 時刻 = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" });
const 名前英 = (印: string) => `EX E2E-M0521 ${印}`;
const 名前日 = "EX（E2E M05-21 一時）";
const 決定 = "依頼者 2026-12-11「すべておすすめで」（印つきのカードの状態 EX を DB で足し、ケースが終わったらすぐ消す）";

function 記録(行: string): void {
  fs.mkdirSync(RUNS, { recursive: true });
  fs.appendFileSync(LOG, `${new Date().toISOString()}\t${ENV_NAME}\t${行}\n`);
}

/** コード EX の行（読むだけ） */
function EXの行(): { id: string; name_en: string }[] {
  return query(`select id, name_en from mtb_card_condition where code = 'EX' order by id`).map((r) => ({ id: r.id ?? "", name_en: r.name_en ?? "" }));
}

function 状態の番号(コード: string): string {
  const r = query(`select id from mtb_card_condition where code = $1`, [コード]);
  if (r.length !== 1) throw new Error(`状態コード ${コード} の状態が ${r.length} 件（1件のはず）`);
  return r[0].id ?? "";
}

/** 状態の番号を参照している行の数（6つの表。読むだけ） */
function 参照の数(番号: string): Record<string, number> {
  const r = query(`select
      (select count(*) from dtb_product_class where card_condition_id = $1::int) as 商品規格,
      (select count(*) from dtb_application_price where card_condition_id = $1::int) as 申請価格,
      (select count(*) from mtb_buy_price_list where card_condition_id = $1::int) as 買取価格表,
      (select count(*) from dtb_discount_card_condition where card_condition_id = $1::int) as 値引きの状態,
      (select count(*) from dtb_buy_main_card where card_condition_id = $1::int) as 買取のメインカード,
      (select count(*) from dtb_buy_discount_card_condition where card_condition_id = $1::int) as 買取値引きの状態`, [番号])[0] ?? {};
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v ?? 0)]));
}

/** 消してよい EX の行（この印の名前で、6つの表のどこからも参照されていない）。deleteOwnRows の持ち主の確かめに使う */
const 参照の無い印のEX = (印: string) => ({
  sql: `select c.id from mtb_card_condition c where c.code = 'EX' and c.name_en = $1
          and not exists (select 1 from dtb_product_class x where x.card_condition_id = c.id)
          and not exists (select 1 from dtb_application_price x where x.card_condition_id = c.id)
          and not exists (select 1 from mtb_buy_price_list x where x.card_condition_id = c.id)
          and not exists (select 1 from dtb_discount_card_condition x where x.card_condition_id = c.id)
          and not exists (select 1 from dtb_buy_main_card x where x.card_condition_id = c.id)
          and not exists (select 1 from dtb_buy_discount_card_condition x where x.card_condition_id = c.id)`,
  params: [名前英(印)],
});

/** E2E の商品規格（その回の印の付いた商品コード）の状態を書き換える */
function 商品規格の状態を(what: string, ids: string[], 印: string, 状態番号: string): void {
  updateOwnRows(what, {
    table: "dtb_product_class", key: "id", ids, set: { card_condition_id: 状態番号 },
    owner: { sql: `select id from dtb_product_class where product_code like '%' || $1`, params: [`-${印}`] },
  });
}

/** 控えの印の EX の行を片付ける: その回の E2E の商品規格で EX のものを NM に戻し、参照が無いことを確かめて消し、消えたことを確かめる */
function EXを片付ける(what: string, p: 控え): string {
  const rows = EXの行().filter((r) => r.name_en === 名前英(p.印));
  if (rows.length === 0) return "EX の行はもう無かった";
  if (rows.length !== 1) throw new Error(`${what}: 印 ${p.印} の EX の行が ${rows.length} 行（1行のはず）。消さずに止める`);
  const 番号 = rows[0].id;
  const 戻す = p.商品規格.filter((id) => query(`select 1 from dtb_product_class where id = $1::int and card_condition_id = $2::int`, [id, 番号]).length === 1);
  if (戻す.length) 商品規格の状態を(`${what}（乙の商品規格を NM に戻す）`, 戻す, p.印, 状態の番号("NM"));
  const n = 参照の数(番号);
  if (Object.values(n).some((v) => v > 0)) {
    throw new Error(`${what}: カードの状態 EX（番号 ${番号}）を参照する行が残っている（${JSON.stringify(n)}）。人の行かもしれないので消さずに止める`);
  }
  deleteOwnRows(`${what}（EX の行を消す）`, { table: "mtb_card_condition", key: "id", ids: [番号], owner: 参照の無い印のEX(p.印) });
  if (query(`select 1 from mtb_card_condition where id = $1::int`, [番号]).length) throw new Error(`${what}: EX の行（番号 ${番号}）を消したが、まだ残っている`);
  if (EXの行().length) throw new Error(`${what}: EX の行を消したあとも、コード EX の行がある（${JSON.stringify(EXの行())}）`);
  return `乙の商品規格（${p.商品規格.join("・")}）を NM に戻し、6つの表のどこからも参照されていないことを確かめてから、EX の行（番号 ${番号}）を消した。消えたことを DB で確かめた`;
}

/** 前の回で消せずに残った EX の行（.runs の控え）があれば片付ける。片付けたら文を返す */
function 残りを片付ける(): string | null {
  if (!fs.existsSync(PENDING)) return null;
  const p = JSON.parse(fs.readFileSync(PENDING, "utf-8")) as 控え;
  const m = EXを片付ける(`${p.what} の後始末（前に消せずに残った分）`, p);
  fs.unlinkSync(PENDING);
  const 文 = `${時刻()} に、前の回（${p.what}・${p.足した時刻}）で残った EX の行を片付けた: ${m}`;
  記録(`残りを片付けた\t${文}`);
  return 文;
}

/**
 * カードの状態のマスタに印つきの EX の行を足し、乙の E2E の商品規格（乙の商品コード）を EX にして fn を流す。
 * 終わったら（失敗しても）必ず乙を NM に戻し、EX の行を消して、消えたことを確かめる。消せなければ大きく失敗させる。
 */
export async function EXの状態で流す<T>(what: string, 乙の商品コード: string, fn: () => Promise<T>, 記す: (m: string) => void): Promise<T> {
  if (!乙の商品コード.endsWith(`-${RUN_MARK}`)) throw new Error(`${what}: 乙の商品コード ${乙の商品コード} に、この回の実行の印 ${RUN_MARK} が無い`);
  const 残り = 残りを片付ける();
  if (残り) 記す(残り);
  const 既に = EXの行();
  if (既に.length) throw new Error(`${what}: カードの状態のマスタにコード EX の行が既にある（${JSON.stringify(既に)}）。全員が使うマスタなので、足さずに止める`);
  const ids = query(`select id from dtb_product_class where product_code = $1 order by id`, [乙の商品コード]).map((r) => r.id ?? "");
  if (ids.length !== 1) throw new Error(`${what}: 乙の商品コード ${乙の商品コード} の商品規格が ${ids.length} 件（1件のはず）`);
  const 前 = query(`select c.code from dtb_product_class pc join mtb_card_condition c on c.id = pc.card_condition_id where pc.id = $1::int`, [ids[0]])[0]?.code;
  if (前 !== "NM") throw new Error(`${what}: 乙の商品規格 ${ids[0]} の状態が ${前 ?? "空"}（NM で作ったはず）`);
  const 控え: 控え = { what, 足した時刻: 時刻(), 印: RUN_MARK, 商品規格: ids };
  fs.mkdirSync(RUNS, { recursive: true });
  fs.writeFileSync(PENDING, JSON.stringify(控え, null, 2));
  try {
    const keys = insertMarkedRows(`${what}（カードの状態 EX の一時の行を足す。${決定}）`, {
      table: "mtb_card_condition", key: "id", markColumn: "name_en",
      rows: [{ code: "EX", name_jp: 名前日, name_en: 名前英(RUN_MARK), comment_jp: "E2E の一時の行（M05-21 のケースの直後に消す）", comment_en: null, sort_no: 0 }],
    });
    if (keys.length !== 1) throw new Error(`${what}: 足した EX の行の番号が ${keys.length} 件`);
    if (Number(keys[0]) <= Number(状態の番号("NM"))) throw new Error(`${what}: 足した EX の番号 ${keys[0]} が NM の番号より大きくない（並びが正本の前提と違う）`);
    商品規格の状態を(`${what}（乙の商品規格を EX にする）`, ids, RUN_MARK, keys[0]);
    記録(`足した\t${what}\tEX の行（番号 ${keys[0]}）・乙の商品規格 ${ids[0]} を EX に`);
    記す(`${控え.足した時刻} に、カードの状態のマスタ（全員が使う）へ、印つきの EX の行（番号 ${keys[0]}・名前(英)「${名前英(RUN_MARK)}」）を DB で足し、` +
      `乙の E2E の商品規格（${ids[0]}）だけ状態を EX にした（${決定}。開発環境のマスタに EX が無く、足す画面も無い。NM は番号 ${状態の番号("NM")}）`);
  } catch (e) {
    try { EXを片付ける(`${what} の取り消し`, 控え); fs.unlinkSync(PENDING); } catch (e2) { 記録(`取り消せなかった\t${what}\t${e2 instanceof Error ? e2.message : String(e2)}`); }
    throw e;
  }
  try {
    return await fn();
  } finally {
    try {
      const m = EXを片付ける(`${what} の後片付け`, 控え);
      fs.unlinkSync(PENDING);
      const t = 時刻();
      記録(`片付けた\t${what}\t${m}`);
      記す(`${t} に、${m}（EX の行があった間: ${控え.足した時刻}〜${t}）`);
    } catch (e) {
      const msg = `【カードの状態 EX を片付けられなかった】${what}: ${e instanceof Error ? e.message : String(e)}。控えは ${PENDING}`;
      記録(`片付けられなかった\t${msg}`);
      console.error(msg);
      throw new Error(msg);
    }
  }
}
