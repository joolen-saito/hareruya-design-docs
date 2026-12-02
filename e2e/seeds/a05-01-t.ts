/**
 * A05-01 の 001〜006・008〜017・023・024・029・030・032・033・035〜051 が使うシード（-t。2026-12-02）。正本: cases/A05-01_seed_data.tsv
 * これらのケースは、送り先（ブラウザで開く GET の経路）がアプリに無いと確かめたときはシードを作らずに手順へ進む（spec/a05/a05-01-t.spec.ts・
 * 依頼者決定 2026-11-24 の部品）。ハーネスは、確かめの前に使用シードの作り方が登録されているかを見るので、ここに登録だけする。
 * 作り方は書いていない（店舗を作る・本店の印刷対象を0件にする前提があり、031 と同じ読み替えでも作り込みが大きい）。
 * 送り先が有ると確かめた（アプリが GET を受け付けるようになった）ときは、事前準備で止まる（未判定）。
 */
import { defineSeed } from "../lib/seeds";

const 書いていない = ["S-A05-01-RICH-001", "S-A05-01-RICH-002", "S-A05-01-RICH-003", "S-A05-01-BRANCH-004", "S-A05-01-CODECHECK-005", "S-A05-01-EMPTY-006", "S-A05-01-OTC-008", "S-A05-01-SMOOTH-009", "S-A05-01-BROWSER-010", "S-A05-01-MAX-011", "S-A05-01-MULTI-DELIVERY-012", "S-A05-01-RICH-013", "S-A05-01-CONTACT-014", "S-A05-01-TOTAL-015", "S-A05-01-NAME-016", "S-A05-01-WAITING-NUMBER-017", "S-A05-01-APIURL-023", "S-A05-01-SMOOTHPAY-024", "S-A05-01-MIXED-029", "S-A05-01-BOTH-030", "S-A05-01-NORMAL-032", "S-A05-01-NOCODE-033", "S-A05-01-CBOTC-035", "S-A05-01-CBOTC-036", "S-A05-01-CBOTC-037", "S-A05-01-CBOTC-038", "S-A05-01-CBNOCODE-039", "S-A05-01-CBOTHER-040", "S-A05-01-CBSMOOTH-041", "S-A05-01-CBSMOOTH-042", "S-A05-01-CBSMOOTH-043", "S-A05-01-CBSMOOTH-044", "S-A05-01-CBSMOOTH-045", "S-A05-01-CBSMOOTH-046", "S-A05-01-CBSMNOCODE-047", "S-A05-01-CBSMOTHER-048", "S-A05-01-CBNORMAL-049", "S-A05-01-CBNORMAL-050", "S-A05-01-CBNMOTHER-051"];
for (const id of 書いていない) {
  defineSeed(id, async () => {
    throw new Error(`${id}: 作り方を書いていない（送り先が無いときだけ流すケースのシード。送り先が有るなら、031 の seeds/a05-01-s.ts の型で作り方を書く）`);
  });
}
