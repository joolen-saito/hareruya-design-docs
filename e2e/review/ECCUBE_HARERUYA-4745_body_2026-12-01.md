# 基本情報【必須】
分類：システム設定
機能：権限管理（M11-03）の承認権限
課題カテゴリ：不具合_システム設定
課題：【要確認】システム設定_権限管理_承認権限の大カテゴリと優先度が設計書（承認権限・優先度1）と違い、在庫管理・優先度2になっている（在庫管理 全権を許可した権限では、承認権限だけを外せない）
設計書：0201_基本設計仕様書(システム設定).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面で、設定 ＞ システム設定 ＞ 権限管理を開く（確認だけ。「登録」は押さない）
2. 「在庫管理 全権」にチェックがある権限の行で、「承認権限」のチェック欄と、その大カテゴリ・優先度を見る

# 期待される挙動【必須】
- 設計書「権限管理」の「承認権限」は、承認を行う人を絞り込むために、権限URLマスターデータに「大カテゴリ：承認権限、権限名：承認権限、URL：/approval_authority、優先度：１」を登録すると定める。権限管理画面で承認権限を紐づけたユーザーが、承認を行えるユーザーになる。
- 設計書どおりなら、承認権限は在庫管理とは別の大カテゴリにあるので、在庫管理 全権のチェックに連動せず、「在庫管理の画面は使えるが、承認はできない」権限を作れる。
- 決めてほしいこと（どちらを正とするか）。
  - 案1：設計書の値（大カテゴリ：承認権限・優先度：１）を正とし、承認権限を独立した大カテゴリに戻す。
  - 案2：いまの値（在庫管理・優先度2）を正とし、設計書の「承認権限」の記載を改める。このときは、「在庫管理の画面は使えるが承認はできない」権限の作り方（在庫管理 全権を外し、承認権限のほかを1つずつ許可する）も、設計書に書く。
- ECCUBE_HARERUYA-4721 の試験項目 1-1（在庫管理 全権にチェックすると、承認権限を含むほかの権限がすべてチェックされ、外せなくなる）は、案1 に決まると期待結果が変わる。

# 現在の挙動【必須】
- 開発環境の権限URLのマスターで、承認権限は大カテゴリ「在庫管理」・優先度2、「在庫管理 全権」は大カテゴリ「在庫管理」・優先度1（2026-12-01 に読んで確認）。
- 権限管理の画面は、同じ大カテゴリの中で、チェックのある権限の一番小さい優先度より優先度が大きい権限を、チェック済みにして固定する。このため「在庫管理 全権」を許可した権限では、「承認権限」だけを外せない。
- 経緯（ECCUBE_HARERUYA-3430 権限URL分離の対応）
  - 2026-10-29：大カテゴリの番号を振り直すときに、承認権限を在庫管理へ付け替えた。
  - 2026-11-25：全部の権限の優先度を2にしてから、権限ごとの値に直した。承認権限は2のままにした。PR #4050 の本文に「承認権限は一覧に無いが、優先度 1 のままだと承認権限にチェックしただけで在庫管理の画面がすべて許可されるため、2 にする」とある。
- 設計書の「承認権限」の記載は、この対応のあとも「大カテゴリ：承認権限、優先度：１」のままである。

ec-cube-enterprise 承認権限の大カテゴリを在庫管理に付け替える: `ec-cube-enterprise/app/DoctrineMigrations/Version20261029120000.php:67-77`
```php
        // 既存の大カテゴリでは ID=1 が承認権限となっている。
        // 大カテゴリ刷新後は ID=1 が商品管理となる為、承認権限の大カテゴリを在庫管理に付け替える。
        $this->addSql(
            'UPDATE mtb_permission_access_url
             SET permission_group_id = :stockGroupId
             WHERE url = :approvalUrl',
            [
                'stockGroupId' => self::STOCK_GROUP_ID,
                'approvalUrl' => '/approval_authority',
            ],
        );
```

ec-cube-enterprise 全部の権限の優先度を2にしてから付け直す（承認権限は付け直しの一覧に無い）: `ec-cube-enterprise/app/DoctrineMigrations/Version20261125100000.php:186-198`
```php
    private function updatePriorities(): void
    {
        $this->addSql('UPDATE mtb_permission_access_url SET priority = 2');

        foreach (self::PRIORITIES as $priority => $urls) {
            foreach ($urls as $url) {
                $this->addSql(
                    'UPDATE mtb_permission_access_url SET priority = :priority WHERE url = :url',
                    ['priority' => $priority, 'url' => $url],
                );
            }
        }
    }
```

ec-cube-enterprise 権限管理の画面のチェックの連動: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Setting/System/authority.twig:136-150`
```js
        const minPriority = Math.min.apply(null, checkedPriorities);
        checkboxes.forEach(function(cb) {
            const cbPriority = parseInt(cb.dataset.priority, 10);
            if (isNaN(cbPriority)) {
                return;
            }
            if (cbPriority > minPriority) {
                cb.checked = true;
                cb.disabled = false;
                cb.classList.add('locked');
            } else {
                cb.disabled = false;
                cb.classList.remove('locked');
            }
        });
```

- ベース実装に承認権限は無く、比べる実装は無い（現行に該当なし。新規の機能）。

# 根拠
- 設計：
  - 権限管理 承認権限（大カテゴリ：承認権限、権限名：承認権限、URL：/approval_authority、優先度：１）: `hareruya-design-docs/excel_to_html/output/0201_基本設計仕様書(システム設定).html:1389-1391`
  - 権限管理 優先度・下位権限のチェック: `hareruya-design-docs/excel_to_html/output/0201_基本設計仕様書(システム設定).html:1361-1367`
- ec-cube-enterprise：
  - 大カテゴリの付け替え: `ec-cube-enterprise/app/DoctrineMigrations/Version20261029120000.php:67-77`
  - 優先度の付け直し: `ec-cube-enterprise/app/DoctrineMigrations/Version20261125100000.php:93-120`、`ec-cube-enterprise/app/DoctrineMigrations/Version20261125100000.php:186-198`
  - 画面のチェックの連動: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Setting/System/authority.twig:120-150`
  - 承認できる人の判定（承認権限の拒否が無いこと）: `ec-cube-enterprise/src/Eccube/Repository/MemberRepository.php:340-355`
- ベース実装：
  - 承認権限は現行に該当なし（新規）。探した範囲: pf-eccube3 の src・app の PHP・twig・yml を、承認権限・approval_authority で grep（該当なし）

# 関連
- ECCUBE_HARERUYA-3430（権限URL分離の対応。この値に変わった課題）
- ECCUBE_HARERUYA-693（承認権限の ADR。大カテゴリ：承認権限・優先度：１ を決めた課題）
- ECCUBE_HARERUYA-4721（権限URL分離で変わった動きの試験項目の追加）
- ECCUBE_HARERUYA-3383（全権のチェックを外すと、許可した画面も開けない）
- 結合テスト：この値の違いで、承認権限だけを拒否した権限を画面から作れず、在庫移動・振替（M04-09・M04-10・M04-30）の E2E は、保存済みの設定を確かめて流した（2026-11-30〜12-01）。
