# 流し基盤・シードの改善案の採否（R1・2026-11-24）

実ソースと手元の記録（`.runs/seed_timing.tsv`・`evidence_dev/*/result.json`・`.runs/browser_only/`）で確かめた。コード・一覧・DB・開発環境には触れていない。
出どころ: A＝Opus のシード見直し、B＝別の見直し（lanes3.sh）、C＝Codex（`.runs/codex/r2_out.txt`。到着済み・10件）。

## 確かめた数字（11/24 分）

- 共有シードの「30分以内の作り直し」: **423回・140.8分**（主張 422回・約140分は事実）。うち同じレーンの行の中が 400回・131.7分。
- 上位: `S-F05-03-ENV` 32回・34.9分（1回65秒。①の対象）、`S-M04-19-MASTER`/`-ADM` 各21回・計18.2分、`S-M06-01-ADM-ALL` 9.2分、`S-M03-23-ADM` 7.6分。
- 11/24 の結果: 未判定 501・スキップ 188・合格 160・不合格 124。未判定の内訳（エラー文で分類）: 早く諦める 146／シードが DB を要る 103（A02-01 19・M03-09 18・M03-08 17・F04-02 11 ほか）／メンバー一覧 53／操作の 60秒切れ 23／テスト全体の時間切れ 20／ほか 156（名前解決の失敗など）。
- 一覧（browser_only/list.tsv）: 345行・1,972件。1件だけの行 101（うち 86 は同じ機能の別の行がある）。索引待ち機能は 23行・175件。`DB確認` のケースは 0件（移し済み）。
- `.runs/lanes/deferred.tsv`: 2,165行・重複を除いて **1,275件**（主張の 849件とは合わない）。`run_deferred.sh` は動いていない。

## 採否の表

| # | 提案 | 出どころ | 判定 | 根拠（file:line） | 直し方 | 見積もり効果 |
|---|---|---|---|---|---|---|
| A① | F05-03 ENV シードの 30秒の見切り待ちを外す | A | **反映**（形は変える） | `pages/front/f05_02_purchase_search.ts:45` が選択欄を30秒待って握りつぶす。`seeds/f05-03.ts:39-41` は応答コードと `body.purchase_search` だけを見るので、選択欄は要らない | 下の「コード1」。まず `開く` に待たない指定を足す（確かめは同じ）。`context.request.get` へ替えるのは、HTML に body の class が出ることを1度見てから | 30秒×32回＝16分/日。request.get まで行けば最大 35分/日 |
| A② | CB タグ英名 | A | 採用済み | `seeds/f05-03-index.ts:98-99` | — | — |
| A③ | findMemberId の名前の控え | A | 採用済み | `pages/admin/member.ts:27-34` | 残り: C7 | — |
| A④ | sharedDone をファイルへ出し、許可リストのシードだけ回内で使い回す | A | **一部反映**（条件つき。下の「④の穴」を全部ふさぐこと） | 事実: `lib/seeds.ts:49-50,87-91,117` はプロセス内だけ。回の番号は `tools/pw_run.sh:41`。穴: `lib/run_marker.ts:14`・`seeds/m04-23.ts:82-85,142,158-161,186`・`seeds/m16-01.ts:47-48,61`・`lib/seeds.ts:38-41`＋`lib/case.ts:103-105,112` | 下の「コード2」。許可リストは目で読んだシードだけ。まず ADM 系から | 上限 140分/日 − ①35分。機械の一次ふるいで通るのは 110分のうち ENV を除く約75分。最初の許可リスト（ADM系）で 40〜50分/日 |
| A⑤ | 店舗一覧（page_count=10000）を回ごとに控える | A | **要確認**（実測が無い） | 開く所は10か所（`pages/admin/store_pick.ts:24`・`store_once.ts:23`・`tenant.ts:19`・`m04_09_setup.ts:29`・`m04_23_split_join_csv.ts:320`・`m04_24_reuse_k.ts:43`・`m04_24_store.ts:38`・`m04_30_barcode.ts:61`・`m04_31_inventory_plan.ts:329`・`m16_02_top_banner.ts:247`）。呼び出しは `店舗IDで選ぶ` 38・`findTenantId` 27。`findTenantId` は開いた画面を呼び出し側が続けて使うおそれがあり、控えると画面が変わる | 入れるなら `店舗IDで選ぶ` だけ（読むだけ・戻り値だけ使う）。先に1回の所要秒を `seed_timing` と同じ形で測る | 不明（測ってから） |
| A⑥ | 索引のまとめを、その回のケースの分だけ作る | A | **一部反映**（chunk ではなく呼び出し全体の番号を渡すこと。下の「⑥の穴」） | `seeds/f05_index_batch.ts:203` が全シードを作る。持ち越しは回ごと（`:96,162-164`）で、無いシードは `:186` で投げる。`pw_run.sh:72` の chunk、`:71` は2〜6時に3件へ切る | 下の「コード3」。F05-03 の1行で試してから | F05-03 は全部作ると約1時間（`f05_index_batch.ts:36`）。4件の行なら 40〜50分/行。索引の行は23行 |
| A⑦ | f05-04 readCommon の控え | A | 見送り | `seeds/f05-04.ts:92,98` でプロセス内はすでに1回だけ。プロセスをまたぐ分は⑥と⑧で作り直し自体が減る | — | 小 |
| A⑧ | 索引まとめの失敗を先に見て止める | A | **反映**（対象を広げる） | 持ち越しありは済み（`f05_index_batch.ts:122,162-164`）。**持ち越しなしの F05-02・F05-04 は失敗も残らない**（`seeds/f05-02-index.ts:38`・`f05-04-index.ts:35`、`f05_index_batch.ts:95`）。F03-01〜03 は別のクラスでプロセス内だけ・上限180分（`seeds/f03_index_common.ts:44,47-48,53`）。落ちるたびに作り直し＋フィード＋待ち | 下の「コード4」（失敗だけは持ち越しの設定が無くても書く・読む） | 1回の作り直しで 20〜60分。F05-03 で30分切れ4件・F03-03 で3時間切れ1件（11/24） |
| B1 | 環境の未判定は番号単位で戻す | B | **反映** | `.runs/browser_only/lanes3.sh:60,70-82` は3割を超えると行ごと戻す（済んだ番号も流し直す）。`:65` は指定の番号でなく機能全体の result.json を探す | 下の「コード5」 | 戻った行の流し直しが、落ちた番号だけになる |
| B2 | DB が要るものを list_db.tsv へ | B・C3 | **一部反映**（機能単位でなく番号単位。宣言の仕組みは作らない） | `DB確認` は `lib/case.ts:85-86` で飛ばされ、一覧には 0件。残るのはシードが `lib/db.ts:37` で投げる分（11/24 に 103件）。`db_reach_seeds.tsv` の「届く」は DB なしの抜け道（`pages/admin/member.ts:20-27`）も含むので、そのまま除くと流せるものまで外れる | result.json のエラー「DB確認の接続先が無い」の番号を list_db.tsv へ移す（一覧の操作は PM）。C3 の `defineSeed({db})` は見送り | 103件/日の空振り（1件30〜100秒）と、続く「早く諦める」 |
| B3 | 索引待ち機能は夜の専用レーン | B・C4 | **反映**（運用。依頼者の了承が要る） | 昼の一覧に 23行・175件。いま F05-03 と F03-03 が4本のうち2本を取っている。夜へ回す仕組みはある（`.runs/rerun/night_unisearch.sh`）が `list_night_unisearch.tsv` は空 | 一覧から外して夜の一覧へ（PM）。⑥⑧を入れてから | 昼のレーン2本分が空く |
| B4 | 単独のケースが deferred.tsv に書かれるだけ | B | **要確認**（依頼者の判断） | 事実: `tools/run_evidence.sh:59,189` が書き留め、行は `lanes3.sh:85` で済みになる。`run_deferred.sh` は動いていない。ただし動かしても開発環境では `lib/case.ts:89-92` で飛ばされる（`E2E_ALLOW_SHARED=1` の `run_shared_solo.sh` でしか流れない） | 共有の設定を書き換える1本流しを再開するかを決める | 1,275件が手つかず |
| C1 | 同じ機能の行をまとめて1回で起動 | C | **一部反映** | `lanes3.sh:18-20` は1行だけ取る。1件だけの行 101 のうち 86 は同じ機能の別の行がある。`run_evidence.sh:184-192` は複数番号を受ける | `take()` で、取った行と同じ機能の未着手の行も一緒に取り、番号をつなぐ（戻すときは B1 の番号単位） | 起動の固定費 60〜90秒 × 最大86回 |
| C2 | taken/done の取りこぼし | C | **反映**（小さく。台帳の作り直しは見送り） | (a) `lanes3.sh:84-85` は終了コード 4・1 も済みにする（run.log 11/24 18:42「F08-04 終わり（4）」→済み）。(b) `:58,:70` の `sed -i` はロックの外でファイルを置き換える（`:15` の flock は古いファイルに掛かる）。(c) taken にあって done に無い行が10、レーンは4本（取り残しは推測で6行前後）。(d) `run_evidence.sh:69` は受け持ちの印が残っていると 0 で終わり、行が流れずに済みになる（`:71` の trap は kill -9 で動かない） | 下の「コード6」 | 流れていないのに済みになる行を無くす |
| C4 | 索引の準備を段階ごとに保存 | C | 見送り（⑥⑧で足りる） | 事実の指摘は合っている（`f03_index_common.ts:44-55`、`f05_index_batch.ts:132-150` のロック）。段階の保存は直しが大きい。ロックの空ファイルの競合は 1ワーカー・回ごとのファイルなので起きにくい | — | — |
| C5 | kill で共有の戻しが漏れても気づけるように | C | **反映**（検知だけ） | `lib/shared_restore.ts:24,52-53` は戻す処理がメモリだけ。journal には「書き換える前」（`:52`）と「戻した／戻せない」（`:75`）が残る。`tools/patrol.sh:37` は `.runs/shared_restore/STOP` を見ていない | patrol で、journal の「書き換える前」に対の「戻した／戻せない」が無いテストID・対象を出す。`stop` に `.runs/shared_restore/STOP` を足す | 共有の設定の戻し漏れを当日に見つける |
| C6 | 未判定の原因の分け方 | C | **一部反映**（文字列の絞り込みだけ。result.json の項目追加は見送り） | `lanes3.sh:32` の `Timeout 60000ms exceeded` は操作の時間切れ（E2E の不備。11/24 に23件）も環境扱いにする | 文字列を `page.goto: Timeout\|net::ERR\|50[234]\|ECONNREFUSED` に絞る。B1 と一緒に | E2E の不備の流し直しを止める |
| C7 | メンバーIDの控えを新規作成にも | C | **反映**（小） | 控えるのは一覧で見つけたときだけ（`pages/admin/member.ts:34,163,168`）。控えの編集画面の `goto` が投げると一覧へ進まない（`:31,:161`） | 下の「コード7」 | メンバー一覧 53件/日の時間切れのうち、作った直後の分 |
| C8 | 期限と枠数の統一 | C | 見送り | `pw_run.sh:28-31` は呼び出しごとの上限で、枠はロックで守られている（`:98`）。直す範囲が広く、いまの詰まりではない | — | — |
| C9 | 合格以外の一律の単独流し直しをやめる | C | 見送り（事実と違う） | `.runs/lanes/defer_solo` と `no_ng_defer` があるので、`run_evidence.sh:59,159,197` のどちらの流し直しも起きていない | — | — |
| C10 | 計測を失敗・使い回しにも | C | **反映**（小） | `lib/seeds.ts:101` は作れたときだけ書く。失敗に使った時間と使い回しの回数が見えない | 下の「コード8」 | ④の効果を測れる |

## ④の穴（使い回しの安全性）

`共有可` のシード 1,611 のうち、文字列で `defineSeed("S-…")` と書かれた 906 を機械で見た（書き込み・`rc`/`RUN_MARK`・`registerRestore` の有無）。**機械では別名を通した書き込みを見落とす**（`S-M16-01-SHOPS` は「問題なし」と出たが実際は危ない）ので、許可リストは1つずつ読んで入れる。

1. **実行の印がプロセスごとに変わる**（`lib/run_marker.ts:14`）。`rc()`・`RUN_MARK` で名前を付ける共有シード（機械で48）は、次のプロセスで名前が合わなくなる。`seeds/f05-03-index.ts:43-47` が同じ問題を自前で避けている。→ 許可リストに入れない。入れたいときは `pw_run.sh` が呼び出しごとに `E2E_RUN_MARK` を渡す（同じケースは1回の呼び出しで1度しか流れないので名前はぶつからない）。
2. **作り方がモジュール変数へ書くシード**。次のプロセスでは空のまま。
   - `S-M04-23-AUTH`（`seeds/m04-23.ts:82,142` の `account`。無いと `:84` で投げる）
   - `S-M04-23-MASTER`（`:158,186` の `master`。無いと `:160` で投げる）
   - `S-M16-01-SHOPS`（`seeds/m16-01.ts:47-48,61` の `店舗A.略称`。**投げずに空文字のまま進む**）
   - `S-M04-19-MASTER`/`-ADM`（`seeds/m04-19.ts:85,206` は遅延の控えなので実害は無いが、読んでから）
   - 機械で書き込みありと出たのは 140。→ 入れない。入れるなら索引のまとめと同じ `書き出す／読み込む` を持たせる。
3. **シードの注記が消える**。`seedIssues` はメモリ（`lib/seeds.ts:38-41`）で、エビデンスの「シード作成時の問題」になる（`lib/case.ts:103-105`）。使い回したプロセスでは出ない＝読み替えの記録が欠ける。→ 注記もファイルに書いて戻し、「前のプロセスが作ったものを使った」の1文を足す。
4. **実行の印の対応表が消える**。`rcFixed()` を作り方の中でだけ呼ぶと `used`（`lib/run_marker.ts:16,52`、`lib/case.ts:112`）に入らず、エビデンスの「実行の印」が欠ける。→ 作り方の前後の差分を書いて戻す。
5. **古い確かめを信じ続ける**。回は索引待ちで数時間になる。→ 30分で切る。
6. **元に戻すシード**は今も使い回さない（`lib/seeds.ts:106,117`）。ファイルにも書かない。
7. 回の番号は `pw_run.sh` の1回の呼び出し（`:41`）。別の spec・`REMAINING` の呼び直しは別の回なので、そこでは効かない。`run_evidence.sh` で番号を固定すると「早く諦める」と索引の持ち越しまで広がるので、広げるなら別の変数（`E2E_SEED_CARRY_ID`）にする。
8. ログインの控え（`lib/session.ts:84`）は無ければログインし直すので影響なし。

最初の許可リストの候補（該当の行だけ見た。全文は未読なので、入れる前に作り方を通して読む。見えた範囲では、決まったログインIDの管理者を作るだけ・モジュールへ書かない・`rc` なし）: `S-M03-01-ADM`（`seeds/m03-01.ts:11,27-34`）、`S-M06-01-ADM-ALL`（`seeds/m06-01.ts:37,64,81`）。同じ形に見える `S-M03-23-ADM`・`S-M04-16-ADM`・`S-M14-10-ADM`・`S-M10-15-QJ-ADM`・`S-M03-11-ADM`・`S-M03-30-ADM` は機械では通ったが未読。

## ⑥の穴（chunk の扱い）

1. **chunk の番号を渡すと壊れる**。1つ目の chunk が自分の分だけ作って「済み」と書き、2つ目の chunk は同じ回のファイルを読んで作らず（`f05_index_batch.ts:162-164`）、自分のシードが無くて `:186` で全件が未判定になる。2〜6時は `PW_BATCH=50` でも3件に切られる（`pw_run.sh:71`）。→ **呼び出し全体の番号**（`pw_run.sh:65` の `all`）を渡す。
2. 依存先（`needs`）の索引シードも対象に入れる（`lib/seeds.ts:175` の `seedNeeds`）。
3. ケースが、自分の使用シードに無いシードの商品を引いていると「まだ作っていない」で止まる（`seeds/f05-03-index.ts:73-77`、`seeds/f05-04.ts:80-84`）。静かには通らないが未判定になる。→ F05-03 の1行で試し、出たら使用シードの漏れとして直す。戻す手（`E2E_INDEX_BATCH_ALL=1`）を残す。
4. `REMAINING` の呼び直し・別の spec は別の回で、もう1度フィードを送る（今も同じ。⑥で軽くはなる）。
5. 直接 `npx playwright test` で流すとき（変数なし）は今までどおり全部作る。
6. 持ち越しの無い F05-02・F05-04 は、落ちるたびに作り直す（⑧・コード4 で失敗だけは止まる。成功の持ち越しは `書き出す／読み込む` を足す別の直し）。
7. 注記の文「この機能の索引用のシードの分をまとめて」（`:238`）を「この回のケースが使うシードの分」に直す。

## コードの形

### コード1（A①）

```ts
// pages/front/f05_02_purchase_search.ts:42
async 開く(pathAndQuery = ネット買取商品一覧のパス, o: { 選択欄を待つ?: boolean } = {}): Promise<number> {
  const res = await this.page.goto(`${BASE_URL}${pathAndQuery}`, { waitUntil: "domcontentloaded" });
  await this.page.waitForLoadState("load");
  if (o.選択欄を待つ !== false) await this.フォーム.locator("[data-product-search-category-selects] select").first().waitFor({ state: "attached", timeout: 30_000 }).catch(() => undefined);
  return res?.status() ?? 0;
}
// seeds/f05-03.ts:39
const status = await list.開く(undefined, { 選択欄を待つ: false });
```

### コード2（A④）

```ts
// lib/seeds.ts
const CARRY_DIR = path.join(__dirname, "..", ".runs", "shared_seed_done");
const CARRY_TTL = 30 * 60_000;
type Carry = { 日時: string; notes: [string, string][]; extra: [string, string][]; issues: string[]; marked: [string, string][] };
function carryFile(id: string): string | null {
  const run = (process.env.E2E_SEED_CARRY_ID ?? process.env.E2E_SEED_RUN_ID ?? "").trim();
  if (!run || process.env.E2E_SEED_CARRY === "0" || !listFile("shared_seed_carry.tsv").has(id)) return null;
  return path.join(CARRY_DIR, `${run.replace(/[^0-9A-Za-z_.-]/g, "_")}-${id}.json`);
}
function loadCarry(id: string): Carry | null {
  const f = carryFile(id);
  try { const w = JSON.parse(fs.readFileSync(f!, "utf8")) as Carry; return Date.now() - Date.parse(w.日時) < CARRY_TTL ? w : null; } catch { return null; }
}

// buildSeeds: 87行の前
if (shared && !sharedDone.has(id)) {
  const w = loadCarry(id);
  if (w) {
    sharedDone.set(id, w.notes); sharedDoneExtra.set(id, w.extra);
    for (const m of w.issues) reportSeedIssue(id, m);
    restoreMarked(w.marked); // lib/run_marker.ts に足す: for (const [v, a] of e) used.set(v, a)
    reportSeedIssue(id, `この回の前のプロセスが ${w.日時} に作った・確かめたものを、作り直さずに使った（.runs/shared_seed_done/）`);
  }
}
// 95行のあたり: const issuesBefore = (seedIssues.get(id) ?? []).length; const markedBefore = new Set(markedAll().map(([v]) => v));
// 117行
if (shared && !restores) {
  sharedDone.set(id, added); sharedDoneExtra.set(id, extra);
  const f = carryFile(id);
  if (f) try {
    fs.mkdirSync(CARRY_DIR, { recursive: true });
    const w: Carry = { 日時: new Date().toISOString(), notes: added, extra, issues: (seedIssues.get(id) ?? []).slice(issuesBefore), marked: markedAll().filter(([v]) => !markedBefore.has(v)) };
    fs.writeFileSync(`${f}.tmp`, JSON.stringify(w)); fs.renameSync(`${f}.tmp`, f);
  } catch { /* 書けなくても流しは続ける */ }
}
```

`markedAll()`・`restoreMarked()` は `lib/run_marker.ts` に足す（`used` の中身を返す・戻す。今は無い）。`extra` は `:117` の式と同じ。

`config/shared_seed_carry.tsv` は「シードID・確かめた人・確かめたこと（モジュールへ書かない／rc なし／戻しなし）」の3列。

### コード3（A⑥）

```bash
# tools/pw_run.sh:65 の後（chunk ではなく呼び出し全体）
export E2E_CASE_IDS=$(printf "IT-$fid-%s " "${all[@]}")
```

```ts
// seeds/f05_index_batch.ts
import { getCase, seedIdsOf } from "../lib/catalog";
import { reportSeedIssue, seedNeeds } from "../lib/seeds";

private 対象(): Set<string> | null {
  const ids = (process.env.E2E_CASE_IDS ?? "").split(/\s+/).filter(Boolean);
  if (!ids.length || process.env.E2E_INDEX_BATCH_ALL === "1") return null; // 変数が無ければ今までどおり全部
  const want = new Set<string>();
  const visit = (id: string) => { if (want.has(id)) return; want.add(id); for (const n of seedNeeds(id) ?? []) visit(n); };
  try { for (const t of ids) for (const s of seedIdsOf(getCase(t))) visit(s); } catch { return null; } // 読めなければ全部
  return want;
}
// 全部作って送る:203
const 対象 = this.対象();
for (const [id, f] of this.作り方) {
  if (対象 && !対象.has(id)) continue;
  …
}
// 用意する:186
if (!r) throw new Error(`${seedId}: まとめて作った中に、このシードの結果が無い（この回の対象 E2E_CASE_IDS に入っていないか、使用シードの漏れ。E2E_INDEX_BATCH_ALL=1 で全部作る）`);
```

### コード4（A⑧）

```ts
// seeds/f05_index_batch.ts:93 失敗だけは、持ち越しの設定が無くても書く・読む
private ファイル(拡張子: "json" | "lock"): string | null {
  const r = 回();
  if (!r) return null;
  const 名 = this.持ち越し?.名 ?? `fail-${this.名前.replace(/[^0-9A-Za-z]+/g, "_")}`;
  return path.join(持ち越しの場所, `${r.replace(/[^0-9A-Za-z_.-]/g, "_")}-${名}.${拡張子}`);
}
// 書く:105 … if (!this.持ち越し && 状態 === "済み") return;   中身: 状態 === "済み" ? this.持ち越し!.書き出す() : undefined（今のまま）
// 用意する:162 … const w = this.読む(); if (w && (this.持ち越し || w.状態 === "失敗")) { 戻す }
// 待つか取る:134 … if (!this.持ち越し) return false;
```

F03-01〜03（`seeds/f03_index_common.ts:53`）にも同じ「失敗の記録を回ごとのファイルに書き、次のプロセスは読んですぐ投げる」を入れる。上限の 180分（`:44`）は、送る40分＋反映30分＋作る分に合わせて下げる（値は実測を見て決める）。

### コード5（B1・C6）

```bash
# lanes3.sh:27 envfail_rate の代わり。環境で未判定になった番号を出す
envfail_nums() { python3 - "$1" "$2" "$3" <<'PY'
import json,sys,os,re
fid,nums,t0=sys.argv[1],sys.argv[2].split(),sys.argv[3]
pat=re.compile(r"ECONNREFUSED|15434|50[234]|Gateway|Connection refused|net::ERR|200を返さない|応答しない|page\.goto: Timeout")
bad=[]
for n in nums:
    p=f"evidence_dev/{fid}/IT-{fid}-{n}/result.json"
    if not os.path.exists(p): continue
    j=json.load(open(p))
    if (j.get("実施日時") or "")>=t0 and j.get("結果")=="未判定" and pat.search(str(j.get("エラー") or "")): bad.append(n)
print(" ".join(bad))
PY
}
# :60 の代わり（番号つきの行だけ。全件の行は今のまま）
bad=$(envfail_nums "$fid" "$nums" "$t0"); again=""
for n in $bad; do
  echo "$fid	$n" >> $D/envfail_count.tsv
  if [ "$(grep -cxF "$fid	$n" $D/envfail_count.tsv)" -ge 2 ]; then echo "$fid	$n" >> $D/held_loop.tsv; else again="$again $n"; fi
done
[ -n "$again" ] && python3 - "$D" "$fid	${again# }" <<'PY'   # taken.tsv のロックの下で一覧の末尾へ足す
import sys,os,fcntl
d,l=sys.argv[1],sys.argv[2]
with open(os.path.join(d,"taken.tsv"),"a+") as lk:
    fcntl.flock(lk, fcntl.LOCK_EX); open(os.path.join(d,"list.tsv"),"a").write(l+"\n")
PY
echo "$line" >> $D/done.tsv   # 元の行は済み。落ちた番号だけが新しい行になる
```

### コード6（C2）

```bash
# lanes3.sh:84 の前。エビデンスが書かれなかった（4）・検査の誤り（1）は済みにしない（1度だけ戻し、2度目は止め置く）
if [ "$rc" = 4 ] || [ "$rc" = 1 ]; then rc=3; fi   # :63 の「戻す／2回で止め置く」に乗せる（:60 の後・:63 の前に置く）
# 流さずに終わった回（run_evidence.sh:69）も済みにしない
if tail -3 $D/lane$k.log | grep -q "ほかのレーンが受け持った"; then untake "$line"; sleep 60; continue; fi
# :58・:70 の sed -i は、taken.tsv のロックの下で書き直す関数に替える
untake() { python3 - "$D" "$1" <<'PY'
import sys,os,fcntl
d,l=sys.argv[1],sys.argv[2]
with open(os.path.join(d,"taken.tsv"),"r+") as f:
    fcntl.flock(f, fcntl.LOCK_EX); ls=[x for x in f.read().splitlines() if x!=l]
    f.seek(0); f.truncate(); f.write("\n".join(ls)+("\n" if ls else ""))
PY
}
```

起動のとき（`:89` の前）に、taken にあって done に無く、その機能の `run_evidence.sh` が動いていない行を taken から外す（取り残しの回収）。

### コード7（C7）

```ts
// pages/admin/member.ts: 控えを1つの関数にして、作った直後にも呼ぶ
export function rememberMember(key: string, id: string): void { try { fs.appendFileSync(MEMBER_CACHE, `${key}\t${id}\n`); } catch { /* 続ける */ } }
// ensureMember／ensureMemberFixed の新規作成の戻り値のところ: rememberMember(v.ログインID, id); rememberMember(`name:${v.名前}`, id);
// :31・:161 の控えの編集画面: const r = await page.goto(…).catch(() => null);   投げたら一覧へ進む
```

### コード8（C10）

```ts
// lib/seeds.ts
const timing = (id: string, kind: string, t0: number, 結果: string) => { try { fs.appendFileSync(path.join(__dirname, "..", ".runs", "seed_timing.tsv"), `${new Date().toISOString()}\t${currentTestId()}\t${id}\t${kind}\t${Math.round((Date.now() - t0) / 100) / 10}\t${結果}\n`); } catch { /* 続ける */ } };
// :88 使い回し → timing(id, "共有可", Date.now(), "使い回し")   :101 → "作った"   :103 → "失敗"
```

6列目が増えるので、`seed_timing.tsv` を読む道具（5列で読むもの）を先に確かめる。

## 入れる順

1. コード1（①）・コード4（⑧）・コード8（C10）・コード7（C7）: 確かめを変えない・小さい。
2. コード5・6（B1・C2・C6）: レーンの止め直しが要る。
3. コード3（⑥）: F05-03 の1行で試す。
4. コード2（④）: 許可リスト2件から。C10 の計測で効果を見て広げる。
