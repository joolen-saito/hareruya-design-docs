/** F06-12 ネット買取の一括買取確認（マイページ）の操作。アドレスはここだけに書く。正本: cases/F06-12_test_cases.tsv */
import { Page } from "@playwright/test";
import { BASE_URL } from "../../config/env";

export class NetBulkPage {
  constructor(readonly page: Page) { page.setDefaultTimeout(30_000); }
  /** 指定のアドレス（言語の部分を除く）を開く。応答の状態を返す */
  async 開く(path: string): Promise<number> {
    const res = await this.page.goto(`${BASE_URL}/ja${path}`, { timeout: 60_000 });
    await this.page.waitForLoadState("load");
    return res?.status() ?? 0;
  }
  /** まとめて買取査定結果の行（並びの順）: 商品名・言語・状態・査定価格・数量・小計（画面の文字。Mypage/purchase_history_net_bulk.twig の dd の順） */
  async 行(): Promise<{ 商品名: string; 言語: string; 状態: string; 査定価格: string; 数量: string; 小計: string }[]> {
    return this.page.locator(".p-hareruya-purchase-list__row").evaluateAll((rows) => rows.map((r) => {
      const dd = Array.from(r.querySelectorAll("dd.p-hareruya-purchase-list__value")).map((d) => (d.textContent ?? "").replace(/\s+/g, " ").trim());
      return { 商品名: (r.querySelector(".p-hareruya-purchase-list__name-text")?.textContent ?? "").replace(/\s+/g, " ").trim(), 言語: dd[0] ?? "", 状態: dd[1] ?? "", 査定価格: dd[2] ?? "", 数量: dd[3] ?? "", 小計: dd[4] ?? "" };
    }));
  }
}
