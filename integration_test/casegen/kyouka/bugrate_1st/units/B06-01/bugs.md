# B06-01 買取自動入庫バッチ の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-5055（未対応）【実装乖離】在庫管理_在庫履歴検索一覧(検索結果)_買取自動入庫バッチで作られた在庫履歴の「登録者」が「システム」でなく空で表示される（バッチは操作者に「システム」を保存しているが、一覧は登録メンバーの名前だけを出す）
- 結んだ不合格: IT-B06-01-007（cases/ IT-B06-01-016）、IT-B06-01-018（cases/ IT-B06-01-027）、IT-B06-01-019（cases/ IT-B06-01-028）、IT-B06-01-021（cases/ IT-B06-01-030）、IT-B06-01-022（cases/ IT-B06-01-031）
- 作成日: 2026-12-04・更新日: 2026-12-08

# 基本情報【必須】
分類：在庫管理
機能：在庫履歴検索一覧(検索結果)の「登録者」（買取自動入庫バッチ B06-01 で作られる在庫変動履歴）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫履歴検索一覧(検索結果)_買取自動入庫バッチで作られた在庫履歴の「登録者」が「システム」でなく空で表示される（バッチは操作者に「システム」を保存しているが、一覧は登録メンバーの名前だけを出す）
設計書：0202_基本設計仕様書(在庫管理機能).xlsx（在庫履歴検索一覧(検索結果)・在庫編集・別添資料_在庫変動時の履歴作成について）、0406_基本設計仕様書(バッチ_店頭買取管理).xlsx（【新規】買取自動入庫バッチ）
要件元：Excel設計書

# 再現手順【必須】
1. 開発環境で、店頭買取（ステータス 入庫待ち・買取店舗 試験支店）の実在庫に、試験支店の EC-CUBE 在庫が在庫数10・総原価10000の商品（実在庫数1・買取単価900）を用意する
2. 買取自動入庫バッチを実行する（開発環境では毎日 15:00 に自動で流れる。2026-12-04 15:00 の実行で確かめた）
3. 管理画面の 在庫管理 > 在庫履歴一覧 を開き、商品コードに 1 の商品コード、店舗に試験支店を指定して検索する
4. 登録元が「買取自動入庫バッチ」の行の「登録者」を見る

# 期待される挙動【必須】
- 結合試験項目表 IT-B06-01-007（E2E のテストID IT-B06-01-016）の期待結果は、手順4の行が、変更前在庫10・変更後在庫11・在庫増減数1・仕入単価900・変更前原価単価1000・変更後原価単価991・変更前総原価10000・変更後総原価10900で、登録者が「システム」で表示されること。同じ「登録者が「システム」」の期待結果が IT-B06-01-018・019・021（E2E のテストID IT-B06-01-027・028・030）にもある。
- 買取自動入庫バッチの設計（0406【新規】買取自動入庫バッチ）は、在庫履歴を「登録元機能は「買取自動入庫バッチ」、登録元IDは査定ID、操作者は「システム」の文字列を固定で登録」すると定める（ネット買取の入庫も同じ）。
- 在庫履歴検索一覧(検索結果)の識別ID 2-23「登録者」は在庫編集の識別ID 4-7「登録者」を参照し、4-7 は管理画面の「登録」ボタン以外の条件で在庫変動履歴が作られた場合は「システム」と表示すると定める。別添資料「在庫変動時の履歴作成について」の「操作者」も、管理画面以外（例: 買取自動入庫バッチやフロントからの注文など）の操作は「システム」固定で登録すると定める。

# 現在の挙動【必須】
- 手順4の行は、登録元「買取自動入庫バッチ」・変更前在庫10・変更後在庫11・在庫変動数1・仕入単価￥900・変更前原価単価￥1,000・変更後原価単価￥991・変更前総原価￥10,000・変更後総原価￥10,900・登録日 2026/12/04 15:00 で期待どおりだが、登録者が空で表示される（2026-12-04 開発環境）。IT-B06-01-018・019・021 の行も、ほかの列は期待どおりで登録者だけが空だった。
- 開発環境のデータを参照だけで確かめた（2026-12-04）。この4件の在庫変動履歴は、操作者名に「システム」が保存され、登録メンバーは空（バッチなのでメンバーが無い）。
- 在庫履歴一覧の「登録者」の列は、在庫変動履歴の登録メンバーの名前だけを出す作りで、操作者名を見ない。そのためバッチの行は空になる。一方、同じアプリの在庫編集画面の在庫変動履歴の一覧は、操作者名→登録メンバーの名前→「システム」の順で表示する名前を決めている。

ec-cube-enterprise 在庫履歴一覧の登録者の列は登録メンバーだけを出す: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/history.twig:824-825`
```twig
                                                <td class="align-top">{{ Stock.registeredAt|date('Y/m/d H:i') }}</td>
                                                <td class="align-top">{{ Stock.registeredMember }}</td>
```

ec-cube-enterprise バッチ（店頭買取の入庫）は登録メンバーを空、操作者名を「システム」で保存する: `ec-cube-enterprise/src/Eccube/Service/Admin/OtcBuyOrder/OtcBuyOrderStockInbound.php:47,109-110`（呼び出し元 `ec-cube-enterprise/src/Eccube/Service/Admin/OtcBuyOrder/BatchAutoStockAction.php:60-63` は Member: null）
```php
        $operatorMemberName = $input->Member?->getName() ?? 'システム';
        ...
                RegisteredMember: $input->Member,
                operatorMemberName: $operatorMemberName,
```

ec-cube-enterprise 在庫編集画面の在庫変動履歴は操作者名を見て、無ければ「システム」と出す: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockChangeHistoryListBuilder.php:176-196`
```php
    private function resolveRegisteredMemberName(DtbStockHistory $StockHistory): string
    {
        $operatorName = $StockHistory->getOperatorMemberName();
        if ($operatorName !== null && $operatorName !== '') {
            return $operatorName;
        }

        $RegisteredMember = $StockHistory->getRegisteredMember();
        if ($RegisteredMember !== null && $RegisteredMember->getName() !== '') {
            return $RegisteredMember->getName();
        }

        return $this->translator->trans('admin.stock.edit.history.system');
    }
```

ベース実装 本店 在庫履歴の一覧の登録者は在庫履歴のメンバーIDから引いたメンバー名（買取自動入庫バッチは設計書で【新規】）: `pf-eccube3/app/Plugin/HareruyaEc/Repository/DtbStockHistoryRepository.php:119,128`
```php
            ->select(['sh.stockHistoryId', 'sh.oldStock', 'sh.stock', 'sh.memo as stockMemo', 'sh.createDate', 'p.name', 'pc.code', 'sct.name as stockChangeType', 'cc.code as condition', 'l.nameJp as language', 'psc.memo', 'm.name as memberName'])
            ...
            ->leftJoin('Eccube\Entity\Member', 'm', Expr\Join::WITH, 'sh.memberId = m.id')
```


キャプチャ:
![IT-B06-01-016_history_1.png][IT-B06-01-016_history_1.png]
![IT-B06-01-016_history_2.png][IT-B06-01-016_history_2.png]

# 根拠
- 設計：
  - 【新規】買取自動入庫バッチ ③在庫履歴を登録する 操作者は「システム」の文字列を固定で登録（0406:【新規】買取自動入庫バッチ!F22・F34）: `hareruya-design-docs/excel_to_html/output/0406_基本設計仕様書(バッチ_店頭買取管理) .html:1026-1028,1037-1039`
  - 在庫履歴検索一覧(検索結果) 識別ID 2-23 登録者（0202:在庫履歴検索一覧(検索結果)!B158）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:5616`
  - 在庫編集 識別ID 4-7 登録者（0202:在庫編集!B182）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:1770`
  - 別添資料_在庫変動時の履歴作成について 操作者（0202:別添資料_在庫変動時の履歴作成について!B71）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:8992`
- ec-cube-enterprise：
  - 在庫履歴一覧の登録者の列: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/history.twig:824-825`
  - バッチの在庫履歴の登録: `ec-cube-enterprise/src/Eccube/Service/Admin/OtcBuyOrder/OtcBuyOrderStockInbound.php:40-112`
  - 在庫編集の在庫変動履歴の登録者の決め方: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockChangeHistoryListBuilder.php:176-196`
- ベース実装：
  - 在庫履歴の一覧の登録者: `pf-eccube3/app/Plugin/HareruyaEc/Repository/DtbStockHistoryRepository.php:119-128`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-B06-01-007・018・019・021・022（E2E のテストID IT-B06-01-016・027・028・030・031）。E2E（Playwright）で開発環境にて実施（2026-12-04 15:23〜15:27。15:00 の買取自動入庫バッチのあと。IT-B06-01-022 は2回目以降の実行（2026-12-05・12-06 の 15:00）のあとの 2026-12-06 22:53 に確かめ、在庫履歴は1件のままで、登録者は同じく空だった）。
- 関連する起票: ECCUBE_HARERUYA-4091（未対応。フロントの注文で作られる在庫履歴の在庫変動数の符号と、登録者が空になる件。あちらは操作者名・登録メンバーとも空で保存される件で、こちらは操作者名「システム」が保存されているのに一覧が出さない件。一覧の登録者の列の作りは共通）

