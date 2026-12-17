/**
 * M14-06 カードセット管理(一覧) と、カードセット詳細(編集)の操作。セレクタはここだけに書く。
 * 一覧は共有の画面で、ほかの試験のカードセットも並ぶ。行は、控えたカードセットID（選択欄の値）か、実行の印つきの略称・名称で探す。
 */
import { Download, expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

const 環境の帯 = "デバッグモードが有効になっています";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const 空白なし = (s: string) => s.replace(/\s+/g, "");

export type ダウンロードの結果 = { ダウンロードした: boolean; エラー: string[]; 警告: string[]; url: string; ダウンロード?: Download };

export class CardsetListPage {
  constructor(readonly page: Page) {}

  get 表示件数欄(): Locator { return this.page.locator("#page_count_pulldown"); }
  get 並び順欄(): Locator { return this.page.locator("#sort_key_pulldown"); }
  get 全選択(): Locator { return this.page.locator("#chose_all"); }
  get 選択欄(): Locator { return this.page.locator('input[name="cardsetIds[]"]'); }
  get 行すべて(): Locator { return this.page.locator("tbody tr").filter({ has: this.選択欄 }); }

  async open(): Promise<void> {
    await this.page.goto(adminUrl("/cardset"));
    await this.page.waitForLoadState("load");
    await expect(this.page.locator("#admin_cardset_download_by_set"), "カードセット一覧の「画像ダウンロード(セット別)」").toBeVisible();
  }

  /** 控えたカードセットIDの行 */
  行(id: string): Locator {
    return this.行すべて.filter({ has: this.page.locator(`input[name="cardsetIds[]"][value="${id}"]`) });
  }
  /** 略称の欄が一致する行 */
  略称の行(略称: string): Locator {
    return this.行すべて.filter({ has: this.page.locator("td", { hasText: new RegExp(`^\\s*${esc(略称)}\\s*$`) }) });
  }
  /** 行のどこかに文字がある行（実行の印つきのセット名(英)などで探す） */
  文字の行(語: string): Locator {
    return this.行すべて.filter({ hasText: 語 });
  }

  /** 一覧に出ている行の数（選択欄の数。12000件の一覧でも速く数える） */
  async 表示行数(): Promise<number> { return this.選択欄.count(); }
  /** 一覧の行のうち、印で始まる略称（「印-連番」）をすべて読む（大量データの重複・欠落を調べる） */
  async 印つきの略称(印: string): Promise<string[]> {
    return this.page.locator("tbody tr").evaluateAll((trs, m) => {
      const out: string[] = [];
      const re = new RegExp(`${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d{5}`);
      for (const tr of trs) { const x = re.exec(tr.textContent ?? ""); if (x) out.push(x[0]); }
      return out;
    }, 印);
  }

  // ---- 選択欄（表示件数・並び順）。選ぶと読み込まれる。すでに選ばれている項目は読み込まれない ----
  private async 選ぶ(select: Locator, 表示: string): Promise<boolean> {
    await expect(select, "選択欄").toBeVisible();
    const r = await select.locator("option").evaluateAll((os, want) => {
      const o = (os as HTMLOptionElement[]).find((x) => (x.textContent ?? "").replace(/\s+/g, "") === want);
      return o ? { value: o.value, selected: o.selected } : null;
    }, 空白なし(表示));
    if (!r) throw new Error(`選択肢「${表示}」が無い`);
    if (r.selected) return false;
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), select.selectOption(r.value)]);
    return true;
  }
  /** 表示件数を選ぶ。読み込みが起きたら true、すでにその件数が選ばれていて起きなかったら false */
  async 件数を選ぶ(件数: number): Promise<boolean> { return this.選ぶ(this.表示件数欄, `${件数}件`); }
  /** 並び順を選ぶ。表示は「リリース日（降順）」「セット英名（昇順）」の形 */
  async 並び順を選ぶ(表示: string): Promise<boolean> { return this.選ぶ(this.並び順欄, 表示); }

  // ---- ページング ----
  get ページング(): Locator { return this.page.locator(".pagination"); }
  async 現在のページ番号(): Promise<number> {
    const a = this.page.locator(".pagination .page-item.active .page-link");
    return (await a.count()) ? Number((await a.first().innerText()).trim()) : 1;
  }
  /** ページ番号のリンク（いま表示中のページは押せないのでリンクにならない） */
  ページ番号のリンク(n: number): Locator {
    return this.page.locator(".pagination a.page-link").filter({ hasText: new RegExp(`^\\s*${n}\\s*$`) });
  }
  前へ(): Locator { return this.page.locator(".pagination a.page-link").filter({ hasText: /^\s*前へ\s*$/ }); }
  次へ(): Locator { return this.page.locator(".pagination a.page-link").filter({ hasText: /^\s*次へ\s*$/ }); }

  async ページ番号を押す(n: number): Promise<void> {
    const link = this.ページ番号のリンク(n).first();
    await expect(link, `ページ番号「${n}」のリンク`).toBeVisible();
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), link.click({ noWaitAfter: true })]);
  }
  async 次へを押す(): Promise<void> {
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), this.次へ().first().click({ noWaitAfter: true })]);
  }
  /** 表示件数の欄で選ばれている件数 */
  async 選択中の表示件数(): Promise<number> {
    const t = await this.表示件数欄.evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]?.textContent ?? "");
    return Number(t.replace(/\D/g, ""));
  }
  async 前へを押す(): Promise<void> {
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), this.前へ().first().click({ noWaitAfter: true })]);
  }

  async 総ページ数(): Promise<number> {
    const nums = await this.page.locator(".pagination a.page-link").evaluateAll((as) => as.map((a) => {
      const m = /\/page\/(\d+)/.exec((a as HTMLAnchorElement).getAttribute("href") ?? "");
      return m ? Number(m[1]) : 0;
    }));
    return Math.max(1, await this.現在のページ番号(), ...nums);
  }

  /** 表示条件（件数・並び順）を保ったまま、ページ番号を指定して開く */
  async ページを開く(n: number): Promise<void> {
    await this.page.goto(adminUrl(`/cardset/page/${n}`));
    await this.page.waitForLoadState("load");
    await expect(this.page.locator("#admin_cardset_download_by_set"), "カードセット一覧").toBeVisible();
  }

  /**
   * 一覧のページをたどって行を探し、見つかったページ番号を返す（見つからなければ null）。
   * 先頭から: 1ページ目から順に。最後から: 最後のページから順にさかのぼる（古いリリース日のカードセットを探すとき）。
   */
  async 行を探す(行: () => Locator, 方向: "先頭から" | "最後から", 最大ページ数 = 400): Promise<number | null> {
    if (方向 === "先頭から") {
      await this.ページを開く(1);
      const total = Math.min(await this.総ページ数(), 最大ページ数);
      for (let n = 1; n <= total; n++) {
        if (n > 1) await this.ページを開く(n);
        if (await 行().count()) return n;
      }
      return null;
    }
    const last = await this.総ページ数();
    // 古いリリース日のセットは後ろのほうにあるが、共有の一覧は長さが変わるので、行が見つかるまで（最大ページ数まで）さかのぼる
    for (let n = last; n >= Math.max(1, last - 最大ページ数 + 1); n--) {
      await this.ページを開く(n);
      if (await 行().count()) return n;
    }
    return null;
  }

  // ---- 行の操作 ----
  async 操作を開く(row: Locator): Promise<void> {
    await row.locator("button.dropdown-menu-toggle").click({ timeout: 20_000 });
    await expect(row.locator(".dropdown-menu"), "行の操作（編集・削除）").toBeVisible();
  }
  編集(row: Locator): Locator { return row.locator("a.action-edit"); }
  削除(row: Locator): Locator { return row.locator('button[data-bs-target="#DeleteModal"]'); }
  get 削除の確認(): Locator { return this.page.locator("#DeleteModal"); }

  async 削除を押す(row: Locator): Promise<void> {
    await this.削除(row).click({ timeout: 20_000 });
    await expect(this.削除の確認, "削除の確認ポップアップ").toBeVisible();
  }
  /** ポップアップの実行（削除）ボタン。押すと一覧へ戻る */
  async ポップアップで実行する(): Promise<void> {
    await Promise.all([
      this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }),
      this.削除の確認.locator('a[data-method="delete"]').click({ noWaitAfter: true }),
    ]);
    await this.page.waitForLoadState("load");
  }

  // ---- メッセージ ----
  async メッセージ(種別: "danger" | "warning" | "success"): Promise<string[]> {
    const l = this.page.locator(`.alert-${種別}`).filter({ hasNotText: 環境の帯 });
    const out: string[] = [];
    for (const e of await l.all()) if (await e.isVisible()) out.push((await e.innerText()).replace(/\s+/g, " ").trim());
    return out;
  }

  // ---- 画像ダウンロード ----
  /** ダウンロードのボタンを押し、ZIP が来る（ダウンロードした）か、エラーメッセージつきで一覧へ戻るのを待つ */
  async 画像ダウンロードを押す(種類: "セット別" | "言語別", opts?: { 確認でOK?: boolean; 待ち秒?: number }): Promise<ダウンロードの結果> {
    // カードセットを選ばずに押すと確認ダイアログが出る。OK を押す指定のときだけ受けて閉じる
    if (opts?.確認でOK) this.page.once("dialog", (d) => { void d.accept(); });
    const button = this.page.locator(種類 === "セット別" ? "#admin_cardset_download_by_set" : "#admin_cardset_download_by_lang");
    const dl: Promise<Download | null> = this.page.waitForEvent("download", { timeout: (opts?.待ち秒 ?? 120) * 1000 }).then((d) => d, () => null);
    const err = this.page.locator(".alert-danger").filter({ hasNotText: 環境の帯 }).first()
      .waitFor({ state: "visible", timeout: (opts?.待ち秒 ?? 120) * 1000 }).then(() => "エラー" as const, () => "なし" as const);
    await button.click({ timeout: 20_000, noWaitAfter: true });
    const first = await Promise.race([dl.then((d) => (d ? ("ダウンロード" as const) : ("なし" as const))), err]);
    if (first === "ダウンロード") return { ダウンロードした: true, エラー: [], 警告: [], url: this.page.url(), ダウンロード: (await dl) ?? undefined };
    await this.page.waitForLoadState("load");
    return { ダウンロードした: false, エラー: await this.メッセージ("danger"), 警告: await this.メッセージ("warning"), url: this.page.url() };
  }

  /** 選択欄（全選択を含む）のチェックをすべて外し、チェックの付いた選択欄の数を返す（0のはず） */
  async 選択をすべて外す(): Promise<number> {
    if (await this.全選択.count()) await this.全選択.setChecked(false, { timeout: 20_000 });
    for (const c of await this.page.locator('input[name="cardsetIds[]"]:checked').all()) await c.uncheck();
    return this.page.locator('input[name="cardsetIds[]"]:checked').count();
  }

  /**
   * ダウンロードのボタンを押し、確認ダイアログが出るのを待つ（カードセットを選ばずに押す型。M14-07 の005・006・027・032・034）。
   * ダイアログの文と、ダイアログで OK を押して結果（ZIP かエラー）を待つ関数を返す。
   * カードセット未選択のダウンロードは、共有のDBのカードセット未設定のカードをすべて扱うので、待ちは長め（既定15分）。
   */
  async 押して確認を待つ(種類: "セット別" | "言語別", 待ち = 900_000): Promise<{ 文: string; OKを押す: () => Promise<ダウンロードの結果> }> {
    const button = this.page.locator(種類 === "セット別" ? "#admin_cardset_download_by_set" : "#admin_cardset_download_by_lang");
    const wait = this.page.waitForEvent("dialog", { timeout: 20_000 });
    const click = button.click({ timeout: 20_000, noWaitAfter: true }).catch(() => undefined);
    const dialog = await wait;
    const 文 = dialog.message();
    return {
      文,
      OKを押す: async () => {
        const dl: Promise<Download | null> = this.page.waitForEvent("download", { timeout: 待ち }).then((d) => d, () => null);
        const err = this.page.locator(".alert-danger").filter({ hasNotText: 環境の帯 }).first()
          .waitFor({ state: "visible", timeout: 待ち }).then(() => "エラー" as const, () => "なし" as const);
        await dialog.accept();
        await click;
        const first = await Promise.race([dl.then((d) => (d ? ("ダウンロード" as const) : ("なし" as const))), err]);
        if (first === "ダウンロード") return { ダウンロードした: true, エラー: [], 警告: [], url: this.page.url(), ダウンロード: (await dl) ?? undefined };
        await this.page.waitForLoadState("load");
        return { ダウンロードした: false, エラー: await this.メッセージ("danger"), 警告: await this.メッセージ("warning"), url: this.page.url() };
      },
    };
  }
}

/** カードセット詳細(編集)画面。シード用に、リリース日・特殊セット・シンボル画像を設定する */
export class CardsetEditPage {
  constructor(readonly page: Page) {}

  async 設定する(id: string, v: { リリース日?: string; 特殊セット?: boolean; シンボル画像?: string }, what: string): Promise<string[]> {
    await this.page.goto(adminUrl(`/cardset/${id}/edit`));
    await this.page.waitForLoadState("load");
    const f = (n: string) => this.page.locator(`[name="admin_cardset[${n}]"]`);
    await expect(f("nameJp"), `${what}: カードセット詳細(編集・削除)画面`).toBeVisible();
    if (v.リリース日 !== undefined) await f("releaseDate").fill(v.リリース日);
    if (v.特殊セット !== undefined) await f("specialFlg").setChecked(v.特殊セット);
    if (v.シンボル画像) await this.page.locator('[name="admin_cardset[symbol_image_file]"]').setInputFiles(v.シンボル画像);
    await this.page.locator("form#form1 button[type=submit]").filter({ hasText: /^\s*登録\s*$/ }).click();
    return expectSaved(this.page, `${what}: カードセットの更新`);
  }
}

// ---------------------------------------------------------------------------
// 表示条件の読み取り・メニューからの遷移・編集画面との行き来（2026-11-16 追加）
// ---------------------------------------------------------------------------
/** 一覧の選択欄で選ばれている表示（空白を詰めた形。例「10件」「リリース日（降順）」） */
export async function 選ばれている表示(page: Page, 欄: "表示件数" | "並び順"): Promise<string> {
  const id = 欄 === "表示件数" ? "#page_count_pulldown" : "#sort_key_pulldown";
  return 空白なし((await page.locator(`${id} option:checked`).first().textContent()) ?? "");
}

/** 一覧の各行のセット名(英)（セット名の欄の2行目）を上から順に */
export async function 行のセット英名(page: Page): Promise<string[]> {
  return page.locator('tbody tr:has(input[name="cardsetIds[]"])').evaluateAll((rs) => rs.map((tr) => {
    const td = tr.querySelectorAll("td")[4] as HTMLElement | undefined;
    const lines = (td?.innerText ?? "").split("\n").map((t) => t.trim()).filter(Boolean);
    return lines[1] ?? "";
  }));
}

/** 管理画面のメニュー「カード管理」→「カードセット管理」を押して一覧を開く（ページ番号・再開の指定なし） */
export async function メニューからカードセット一覧を開く(page: Page): Promise<void> {
  const link = page.locator('#nav-card_management a[href$="/cardset"]').first();
  if (!(await link.isVisible().catch(() => false))) {
    const toggle = page.locator('a[href="#nav-card_management"]').first();
    await expect(toggle, "メニューの「カード管理」").toBeVisible();
    await toggle.click();
  }
  await expect(link, "メニューの「カード管理」→「カードセット管理」").toBeVisible();
  const href = (await link.getAttribute("href")) ?? "";
  if (/\/page\/|resume=/.test(href)) throw new Error(`メニューのカードセット管理のリンクに、ページ番号か再開の指定がある（${href}）`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), link.click({ noWaitAfter: true })]);
  await expect(page.locator("#admin_cardset_download_by_set"), "カードセット一覧").toBeVisible();
}

/** カードセット詳細(編集・削除)画面の左下の「カードセット管理」を押して一覧へ戻る */
export async function 編集画面から一覧へ戻る(page: Page): Promise<void> {
  const link = page.locator(".c-conversionArea a.c-baseLink").filter({ hasText: /カードセット管理/ }).first();
  await expect(link, "カードセット詳細(編集・削除)画面の「カードセット管理」").toBeVisible();
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), link.click({ noWaitAfter: true })]);
  await expect(page.locator("#admin_cardset_download_by_set"), "カードセット一覧").toBeVisible();
}

/** カードセット詳細(登録)画面で、名称・略称・リリース日（特殊セットなし）を入れて登録し、振られたIDを返す */
export async function カードセットを新規登録する(page: Page, v: { 名日: string; 名英: string; 略称: string; リリース日: string }, what: string): Promise<{ id: string; 警告: string[] }> {
  await page.goto(adminUrl("/cardset/new"));
  await page.waitForLoadState("load");
  await page.locator("#admin_cardset_nameJp").fill(v.名日);
  await page.locator("#admin_cardset_nameEn").fill(v.名英);
  await page.locator("#admin_cardset_code").fill(v.略称);
  const single = page.locator('input[name="admin_cardset[releaseDate]"]');
  if (await single.count()) await single.fill(v.リリース日);
  else {
    const [y, m, d] = v.リリース日.split("-");
    await page.locator('[name="admin_cardset[releaseDate][year]"]').selectOption(String(Number(y)));
    await page.locator('[name="admin_cardset[releaseDate][month]"]').selectOption(String(Number(m)));
    await page.locator('[name="admin_cardset[releaseDate][day]"]').selectOption(String(Number(d)));
  }
  const special = page.locator('[name="admin_cardset[specialFlg]"]');
  if (await special.count()) await special.setChecked(false);
  await page.getByRole("button", { name: "登録", exact: true }).click();
  const 警告 = await expectSaved(page, `${what}: カードセット「${v.名日}」の登録`);
  const m = /\/cardset\/(\d+)\/edit/.exec(page.url());
  if (!m) throw new Error(`${what}: カードセット「${v.名日}」を登録したが、編集画面へ移らない（${page.url()}）`);
  return { id: m[1], 警告 };
}
