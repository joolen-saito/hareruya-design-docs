# A05-04 スマレジ受信処理 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-5102（未対応）【実装乖離】API_受注管理_スマレジ受信処理_スマレジの通常取引で付与・利用したポイントの履歴の備考が空のまま登録される（「店舗付与」「店舗使用」にならない）
- 結んだ不合格: IT-A05-04-015（cases/ IT-A05-04-076）、IT-A05-04-017（cases/ IT-A05-04-078）、IT-A05-04-018（cases/ IT-A05-04-079）
- 作成日: 2026-12-07・更新日: 2026-12-11

# 基本情報【必須】
分類：API_受注管理
機能：スマレジ受信処理（A05-04）
課題カテゴリ：不具合_API_受注管理
課題：【実装乖離】API_受注管理_スマレジ受信処理_スマレジの通常取引で付与・利用したポイントの履歴の備考が空のまま登録される（「店舗付与」「店舗使用」にならない）
設計書：0505_基本設計仕様書(API_受注管理).xlsx（現行仕様 / A05-04 スマレジ受信処理（ポイント履歴取得）/ 業務ロジック / 取引区分ごとのポイント処理）
要件元：現行踏襲（Excel 由来の部分に備考の定めは無く、現行の動作が正）

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）で、フロントの会員登録で会員を本会員にする（アプリがスマレジ試験環境に会員を登録し、スマレジ会員番号が付く）
2. 管理画面の会員のポイント履歴追加（キャンペーン）で、保有ポイントを1000にする
3. スマレジ連携フラグ「連携する」のグッズ商品を登録し、店舗ID 1（トーナメントセンター 東京）・在庫場所スマレジの在庫を10にする（在庫編集と承認）
4. スマレジ試験環境で、手順1の会員の通常の取引（取消区分0・打消区分0、付与ポイント100、使用ポイント40、手順3の商品1個）を登録する
5. 取引の処理（非同期処理）が終わったら、管理画面の会員のポイント管理画面（ポイント付与の画面の履歴一覧）を開き、手順4の取引で登録されたポイント履歴の備考を見る

※ E2E ではレジを操作できないため、手順4はスマレジ試験環境の API の取引の登録で行った（2026-12-08）。

# 期待される挙動【必須】
- 設計書 0505 の現行仕様 / A05-04 スマレジ受信処理（ポイント履歴取得）/ 業務ロジック / 取引区分ごとのポイント処理は、通常取引で「付与ポイントが 0 より大きいときは付与の履歴を、利用ポイントが 0 より大きいときは利用の履歴を、購入によるポイントとして登録する」「登録する履歴の備考には、付与のときは「店舗付与」、利用のときは「店舗使用」と記録する」とする。
- 項目表 IT-A05-04-015（E2E の IT-A05-04-076）は、保有ポイントが1000から1060になり、取引の購入によるポイント履歴が付与100（備考「店舗付与」）と使用40（備考「店舗使用」）の2件だけ登録されることを期待する。
- 項目表 IT-A05-04-017（E2E の IT-A05-04-078。付与100だけ）・IT-A05-04-018（E2E の IT-A05-04-079。使用40だけ）も同じく、備考「店舗付与」「店舗使用」を期待する。

# 現在の挙動【必須】
- 保有ポイントは 1000→1060 になり、ポイント履歴は付与100・使用40の2件が、購入型・取引ID付き・その取引の受注に紐づいて登録される（ここは期待どおり）。
- 2件とも備考が空になる。管理画面のポイント管理画面の履歴一覧でも、備考の列が空で、管理画面で付与したキャンペーンの履歴（備考「キャンペーン」）と違い、店舗での付与・利用だと分からない。
- ECCUBE_HARERUYA-3044（完了）が同じ症状を挙げていた。その修正（c9686489bb、2026-09-03）は、ポイント専用取引（取引区分6・7）の履歴を作る SmaregiPointAdjustmentApplier にだけ「店舗付与」「店舗使用」を入れた。通常取引の履歴は SmaregiOrderPointApplier から PointService を通して作られ、備考に null を渡したまま。修正が通常取引に及んでいない。

ec-cube-enterprise 通常取引のポイント反映（PointService を呼ぶ）: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointApplier.php:179-187`
```php
        $gained = (int) ($transaction->newPoint ?? 0);
        $spended = (int) ($transaction->spendPoint ?? 0);

        $order->setGainedPoints($gained);
        $order->setSpendedPoints($spended);
        $this->entityManager->persist($order);

        $this->pointService->gainPoints($order, $transactionId);
        $this->pointService->spendPoints($order, $transactionId);
```

ec-cube-enterprise 付与・利用の履歴を備考 null で作る: `ec-cube-enterprise/src/Eccube/Service/PointService.php:63-72`・`:157-166`（save の6番目の引数が備考。`ec-cube-enterprise/src/Eccube/Service/EntityManager/PointHistoryEntityManager.php:45-53`）
```php
        $this->pointHistoryEntityManager->save(
            null,
            $Customer,
            $Order,
            $PointType,
            $gainedPoints,
            null,
            new \DateTime(),
            $transactionId
        );
```

ec-cube-enterprise 3044 の修正が入ったのはポイント専用取引だけ: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiPointAdjustmentApplier.php`（コミット c9686489bb の差分）
```php
    /** ポイント専用取引(区分6)の履歴備考。現行踏襲のためロケールによらずこの文言を保存する。 */
    private const NOTE_GAIN = '店舗付与';

    /** ポイント専用取引(区分7)の履歴備考。現行踏襲のためロケールによらずこの文言を保存する。 */
    private const NOTE_SPEND = '店舗使用';
```

ベース実装 通常取引の会員ポイントの更新で備考を付ける: `pf-eccube3/app/Plugin/HareruyaEc/Controller/SmaregiController.php:140-162`（updateCustomerPoint。129行目から）（`front.smaregi.shop.gain`＝店舗付与、`front.smaregi.shop.spend`＝店舗使用。`pf-eccube3/app/Plugin/HareruyaEc/Resource/locale/message.ja.yml:1527-1530`）
```php
        $purchaseType = $app['hareruya_ec.repository.point_type']->find(MtbPointType::PURCHASE_TYPE);
        if ($gainPoint > 0) {
            $gainPointHistory = new DtbPointHistory();
            $gainPointHistory
                ->setCustomer($player->getCustomer())
                ->setPointChange($gainPoint)
                ->setNote($app->trans('front.smaregi.shop.gain'))
                ...
        }
        if ($spendPoint > 0) {
            $spendPointHistory = new DtbPointHistory();
            $spendPointHistory
                ->setCustomer($player->getCustomer())
                ->setPointChange(-$spendPoint)
                ->setNote($app->trans('front.smaregi.shop.spend'))
                ...
        }
```
同じ処理が `pf-eccube3/app/Plugin/HareruyaEc/Service/Smaregi/CheckSmaregiTransaction.php:218`・`:230` にもある。


キャプチャ:
![IT-A05-04-076_point_history.png][IT-A05-04-076_point_history.png]

# 根拠
- 設計: 0505_基本設計仕様書(API_受注管理) 現行仕様 / A05-04 スマレジ受信処理（ポイント履歴取得）/ 業務ロジック / 取引区分ごとのポイント処理「登録する履歴の備考には、付与のときは「店舗付与」、利用のときは「店舗使用」と記録する」（現行仕様の節。設計書の中で「店舗付与」「店舗使用」が出るのはこの1か所だけで、Excel 由来の部分に備考の定めは無い）
- ec-cube-enterprise: src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointApplier.php:179-187、src/Eccube/Service/PointService.php:63-72・157-166、src/Eccube/Service/EntityManager/PointHistoryEntityManager.php:45-53（手元の 5df9af2eaf。開発環境のアプリのコミットは不明）
- ベース実装: pf-eccube3 app/Plugin/HareruyaEc/Controller/SmaregiController.php:129-162（updateCustomerPoint）、app/Plugin/HareruyaEc/Service/Smaregi/CheckSmaregiTransaction.php:218・230、app/Plugin/HareruyaEc/Resource/locale/message.ja.yml:1527-1530（9cde293346）
- 開発環境の結果（2026-12-08）: スマレジの取引（付与100・使用40）のあと、保有ポイント 1000→1060、ポイント履歴 付与100（購入型・備考 空）・使用40（購入型・備考 空）。開発環境のポイント履歴には、現行から移した備考「店舗付与」（38,885件）・「店舗使用」（23,353件。どちらも 2021-06-03〜2026-07-13）が残っており、現行は備考を付けていた。3044 の修正後（2026-09-04 以降）に登録された、取引ID付き・購入によるポイントの履歴は20件あり、すべて備考が空

# 関連
- ECCUBE_HARERUYA-3044（完了。同じ症状。修正 c9686489bb はポイント専用取引の区分6・7だけに当たり、通常取引の履歴の備考には及んでいない）


---

## ECCUBE_HARERUYA-5103（処理中）【実装乖離】API_受注管理_スマレジ受信処理_取引の会員がEC-CUBEの会員に結び付かない取消・打消でも、保有ポイントが差し戻されポイント履歴が削除される（設計は補正も削除もしない）
- 結んだ不合格: IT-A05-04-010（cases/ IT-A05-04-071）、IT-A05-04-013（cases/ IT-A05-04-074）
- 作成日: 2026-12-08・更新日: 2026-12-13

# 基本情報【必須】
分類：API_受注管理
機能：スマレジ受信処理（A05-04）
課題カテゴリ：不具合_API_受注管理
課題：【実装乖離】API_受注管理_スマレジ受信処理_取引の会員がEC-CUBEの会員に結び付かない取消・打消でも、保有ポイントが差し戻されポイント履歴が削除される（設計は補正も削除もしない）
設計書：0505_基本設計仕様書(API_受注管理).xlsx（現行仕様 / A05-04 スマレジ受信処理 / エラー時の扱い「会員が見つからない」）
要件元：現行踏襲（Excel 由来の部分に会員が見つからない取消・打消の定めは無く、現行の動作が正）

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）で、フロントの会員登録で会員を本会員にする（アプリがスマレジ試験環境に会員を登録し、スマレジ会員番号が付く）
2. 管理画面の会員のポイント履歴追加（キャンペーン）で、保有ポイントを1000にする
3. スマレジ連携フラグ「連携する」のグッズ商品を登録し、店舗ID 1（トーナメントセンター 東京）・在庫場所スマレジの在庫を10にする（在庫編集と承認）
4. スマレジ試験環境で、手順1の会員の通常の取引（付与ポイント100、使用ポイント40、手順3の商品1個）を登録する。処理のあと、保有ポイントが1060になり、取引の購入によるポイント履歴が付与100・使用40の2件できる
5. 手順1の会員の会員情報から、スマレジ会員との結び付き（スマレジ会員番号）を外す（スマレジの取引の会員が EC-CUBE のどの会員にも結び付かない状態）
6. スマレジ試験環境で、手順4の取引を取り消す（全キャンセル。取消区分1）
7. 取引の処理（非同期処理）が終わったら、管理画面の会員のポイント管理画面で、保有ポイントとポイント履歴を見る

※ E2E ではレジを操作できないため、手順4・6はスマレジ試験環境の API で行い、手順5は E2E の会員の行だけ DB で外した（2026-12-08）。
※ 手順6を打消（打消区分1）にしても同じになる（項目表 IT-A05-04-013。E2E の IT-A05-04-074）。

# 期待される挙動【必須】
- 設計書 0505 の現行仕様 / A05-04 スマレジ受信処理 / エラー時の扱いは「会員が見つからない：ポイントの補正も履歴の登録・削除も行わず、エラーとせずに処理を続ける」とする。
- 項目表 IT-A05-04-010（E2E の IT-A05-04-071。取消）・IT-A05-04-013（E2E の IT-A05-04-074。打消）は、受注のステータスが「キャンセル」になり、会員の保有ポイントが1060のまま、取引の購入によるポイント履歴2件も削除されずに残ることを期待する。

# 現在の挙動【必須】
- 受注のステータスは「キャンセル」になる（ここは期待どおり）。
- 取引の会員が EC-CUBE の会員に結び付かないのに、保有ポイントが1060から1000に差し戻され、取引の購入によるポイント履歴2件（付与100・使用40）が削除される。管理画面のポイント管理画面でも、ポイント残高が1000pt、履歴はキャンペーンの1件だけになる。打消（項目表 IT-A05-04-013）でも同じ。
- 新しいアプリは、取引の会員ではなく、取引ID で引いたポイント履歴の会員を差し戻しの対象にしており、取引の会員が見つかるかを見ていない。現行は、取引の会員（スマレジ会員番号）で会員を探し、見つからなければ何もしない。

ec-cube-enterprise 取消・打消の処理がポイントの差し戻しを呼ぶ: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/Processor/SmaregiTransactionCanceledProcessor.php:134`・`ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/Processor/SmaregiTransactionDisposedProcessor.php:149`
```php
            $this->orderPointReverter->revert($Order, $transactionHeadId);
```

ec-cube-enterprise 差し戻しの対象の会員を、取引の会員でなくポイント履歴の会員から決める: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointReverter.php:80-92`
```php
        $histories = $this->pointHistoryRepository->findOrderLinkedByTransactionId($transactionId);
        if ($histories === []) {
            // 非会員受注、ポイント 0 の取引、created 未着で付与前に取消が届いた場合、または既に差し戻し済み。
            ...
            return;
        }

        $customer = $histories[0]->getCustomer();
        $player = $this->playerRepository->findOneByCustomer($customer);
```

ec-cube-enterprise 保有ポイントを差し戻し、履歴を削除する: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointReverter.php:116-124`
```php
        $net = $this->calculateNetPoint($histories);
        $player->setPoint($player->getPoint() - $net);
        $this->entityManager->persist($player);

        foreach ($histories as $history) {
            $this->entityManager->remove($history);
        }
```

ベース実装 取引の会員（スマレジ会員ID）で選手を探し、見つからなければ何もしない: `pf-eccube3/app/Plugin/HareruyaEc/Controller/SmaregiController.php:241-247`（取消・打消から呼ぶのは同じファイルの 53-61 行）
```php
    private function cancelCustomerPoint(Application $app, $smaregiId, $gainPoint, $spendPoint, $transactionId)
    {
        $player = $app['hareruya_ec.repository.player']->findOneBySmaregiId($smaregiId);
        $pointHistories = $app['hareruya_ec.repository.point_history']->findByTransactionId($transactionId);
        if (is_null($player) || empty($pointHistories)) {
            return 0;
        }
```
```php
        if ((int)$transactionHead['cancelDivision'] === self::IS_CANCEL) {
            $updateCount += $this->cancelCustomerPoint(
                $app, $transactionHead['customerId'], $transactionHead['newPoint'], $transactionHead['spendPoint'], $transactionHead['transactionHeadId']
            );
        } elseif ((int)$transactionHead['disposeDivision'] === self::IS_DISPOSE) {
```
同じ処理が `pf-eccube3/app/Plugin/HareruyaEc/Service/Smaregi/CheckSmaregiTransaction.php:253-255` にもある。


キャプチャ:
![IT-A05-04-071_point_history.png][IT-A05-04-071_point_history.png]

# 根拠
- 設計: 0505_基本設計仕様書(API_受注管理) 現行仕様 / A05-04 スマレジ受信処理 / エラー時の扱い「会員が見つからない：ポイントの補正も履歴の登録・削除も行わず、エラーとせずに処理を続ける」
- ec-cube-enterprise: src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointReverter.php:80-124、src/Eccube/Service/Smaregi/Webhook/Transaction/Processor/SmaregiTransactionCanceledProcessor.php:134、src/Eccube/Service/Smaregi/Webhook/Transaction/Processor/SmaregiTransactionDisposedProcessor.php:149（手元の 5df9af2eaf。開発環境のアプリのコミットは不明）
- ベース実装: pf-eccube3 app/Plugin/HareruyaEc/Controller/SmaregiController.php:50-62・241-260、app/Plugin/HareruyaEc/Service/Smaregi/CheckSmaregiTransaction.php:253-255（9cde293346）
- 開発環境の結果（2026-12-08）: 取消（項目表 IT-A05-04-010）・打消（項目表 IT-A05-04-013）とも、取引の会員が結び付かない状態で、保有ポイント 1060→1000、取引の購入によるポイント履歴 2件→0件、受注は「キャンセル」

# 関連
- 項目表 IT-A05-04-013（E2E の IT-A05-04-074。打消の場合。同じ原因なのでこの課題にまとめる）


---

## ECCUBE_HARERUYA-5106（処理中）【実装乖離】API_受注管理_スマレジ受信処理_スムーズ店頭受取の受注がスマレジの取引で出荷完了になっても、受注の付与ポイントが会員に加算されず、スマレジへも送られない
- 結んだ不合格: IT-A05-04-020（cases/ IT-A05-04-081）、IT-A05-04-021（cases/ IT-A05-04-082）
- 作成日: 2026-12-08・更新日: 2026-12-11

# 基本情報【必須】
分類：API_受注管理
機能：スマレジ受信処理（A05-04）
課題カテゴリ：不具合_API_受注管理
課題：【実装乖離】API_受注管理_スマレジ受信処理_スムーズ店頭受取の受注がスマレジの取引で出荷完了になっても、受注の付与ポイントが会員に加算されず、スマレジへも送られない
設計書：0505_基本設計仕様書(API_受注管理).xlsx（現行仕様 / A05-04 スマレジ受信処理 / 注文への反映にともなうスマレジへのポイント連携）
要件元：現行踏襲（Excel 由来の部分にスムーズ店頭受取の受注の付与ポイントの定めは無く、現行の動作が正）

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）で、フロントの会員登録で会員を本会員にする（アプリがスマレジ試験環境に会員を登録し、スマレジ会員番号が付く）
2. 管理画面の会員のポイント履歴追加（キャンペーン）で、保有ポイントを500にする
3. 手順1の会員で、フロントからグッズ商品（5,000円）1個を、配送方法「スムーズ店頭受取」で注文する（受注の付与ポイントが50になる）
4. アプリ（10分ごとの処理）が、手順3の受注をスマレジ試験環境へ商品として載せるのを待つ（受注のスマレジコードが付く）
5. スマレジ試験環境で、手順1の会員の通常の取引（手順4の商品1個・付与ポイント0・使用ポイント0）を登録する
6. 取引の処理（非同期処理）が終わったら、受注のステータスと、管理画面の会員のポイント履歴確認画面の保有ポイント・ポイント履歴を見る

※ E2E ではレジを操作できないため、手順5はスマレジ試験環境の API で取引を登録した（2026-12-08）。
※ E2E はカード決済を通せないため、手順3は配送方法「店頭受取」・支払方法「店頭支払」で注文してから管理画面の受注情報編集で配送方法をスムーズ店頭受取に変え、受注の付与ポイント50を E2E の受注の行だけ DB で書き足した（店頭支払の受注はアプリが付与ポイントを0にするため）。
※ 同じスマレジコードの受注が2件あるとき（項目表 IT-A05-04-021。E2E の IT-A05-04-082。新しい方の付与ポイント50）も同じになる。

# 期待される挙動【必須】
- 設計書 0505 の現行仕様 / A05-04 スマレジ受信処理 / 注文への反映にともなうスマレジへのポイント連携は、次のように定める。
  - 「取引明細の商品コードに対応する注文が複数あるときは、いちばん新しい注文を対象とする。」
  - 「反映した注文に付与ポイントが記録されているときは、その付与ポイントを会員の保有ポイントに加え、購入によるポイントの履歴としてその注文とともに登録する。付与ポイントが未設定または 0 のときは加算も履歴の登録も行わない。」
  - 「付与ポイントが 0 のとき（スマレジ側で決済とポイント付与が済んでいるとき）はスマレジへ送らない。0 でないときは、会員のスマレジ会員IDあてに付与ポイントをスマレジへ送る。」
- 項目表 IT-A05-04-020（E2E の IT-A05-04-081）は、受注が「出荷完了」になり、保有ポイントが500から550になり、その受注に付与50の購入によるポイント履歴が1件登録され、スマレジの会員あてに付与ポイント50が送られることを期待する。

# 現在の挙動【必須】
- 受注は「出荷完了」になり、スマレジ取引IDが記録される（ここは期待どおり）。
- 受注の付与ポイントは50のままだが、保有ポイントは500のまま、受注の購入によるポイント履歴は0件、スマレジの会員あてのポイントの送信も無い（アプリのスマレジ API 呼出の記録は、会員の取得 GET の1件だけ）。管理画面のポイント履歴確認画面でも、ポイント残高は500pt、履歴はキャンペーンの1件だけ（添付）。
- 新しいアプリは、スムーズ店頭受取の受注に、スマレジの取引に乗った付与・使用ポイント（取引の newPoint・spendPoint）だけを反映する。取引の付与・使用ポイントがどちらも0のときは何もしない。受注の付与ポイントを会員に加えることも、スマレジへ送ることもない。現行は、受注を出荷完了にするときに受注の付与ポイントを会員に加え、0 でなければスマレジへ送る。
- スムーズ店頭受取の支払は EC での決済（クレジットカード決済・全額ポイント）だけで、受注に付与ポイントが付いた状態でスマレジの取引（決済済みなので付与ポイント0）を迎えるため、店頭で受け取った会員にポイントが付かない。

ec-cube-enterprise スムーズ店頭受取（Pattern 1）は、出荷完了にした先頭の受注をポイントの対象にする: `ec-cube-enterprise/src/Eccube/MessageHandler/SmaregiTransactionProcessMessageHandler.php:524-530`
```php
    private function handleSmoothOtc(TransactionDto $transaction, PurchasePatternContext $context): ?Order
    {
        $orders = $this->eccubeSmoothOtcPatternHandler->handle($transaction, $context->matchedOrders);

        // Pattern 1 は構造上 1 注文 = 1 スマレジ商品のため先頭の既存受注を付与対象とする。
        return $orders[0] ?? null;
    }
```

ec-cube-enterprise ポイントの反映は取引の付与・使用ポイントだけを見て、どちらも0なら何もしない: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointApplier.php:98-102`
```php
        $gained = (int) ($transaction->newPoint ?? 0);
        $spended = (int) ($transaction->spendPoint ?? 0);
        if ($gained === 0 && $spended === 0) {
            return;
        }
```

ec-cube-enterprise スムーズ店頭受取の受注を出荷完了にする処理は、ステータス・取引ID・担当者・出荷日だけを更新する（付与ポイントの加算・スマレジへの送信が無い）: `ec-cube-enterprise/src/Eccube/Service/Smaregi/Webhook/Transaction/Handler/Pattern/EccubeSmoothOtcPatternHandler.php:77-89`
```php
        foreach ($matchedOrders as $order) {
            $order->setOrderStatus($delivered);
            $order->setSmaregiTransactionId($transaction->transactionHeadId);
            if ($SmaregiOperator instanceof Member) {
                $order->setMember($SmaregiOperator);
            }
            if ($shippingDate !== null) {
```

ベース実装 受注を出荷完了にするとき、受注の付与ポイントを会員に加え、0 でなければスマレジへ送る: `pf-eccube3/app/Plugin/HareruyaEc/Controller/SmaregiController.php:178-228`（通常取引の明細ごとに呼ぶのは同じファイルの 66-68 行）
```php
        $orderSub = $app['hareruya_ec.repository.order_sub']->findOneBy(['smaregiCode' => $smaregiCode], ['orderId' => 'DESC']);
```
```php
        $app['hareruya_ec.service.point']->gainPoints($order);
        $app['orm.em']->persist($orderSub);

        // スマレジ側で決済やポイントの付与が行われている場合は以降の処理不要
        if ($orderSub->getGainedPoints() === 0) {
            $app['orm.em']->flush();

            return 1;
        }

        $player = $app['hareruya_ec.repository.player']->findOneByCustomer($order->getCustomer());

        // 付与ポイントのスマレジ連携。使用ポイントはECからの注文時に連携済み
        $response = $app['hareruya_ec.service.smaregi_customer']->postSmaregiPoint($player->getSmaregiId(), $orderSub->getGainedPoints(), false);
```


キャプチャ:
![IT-A05-04-081_point_history.png][IT-A05-04-081_point_history.png]

# 根拠
- 設計: 0505_基本設計仕様書(API_受注管理) 現行仕様 / A05-04 スマレジ受信処理 / 注文への反映にともなうスマレジへのポイント連携（Excel 由来の処理概要は「通常処理かキャンセル処理か返品処理かの場合を判定し、ポイント関連を増減処理」までで、受注の付与ポイントの扱いの定めは無い）
- ec-cube-enterprise: src/Eccube/MessageHandler/SmaregiTransactionProcessMessageHandler.php:499・524-530、src/Eccube/Service/Smaregi/Webhook/Transaction/SmaregiOrderPointApplier.php:98-102、src/Eccube/Service/Smaregi/Webhook/Transaction/Handler/Pattern/EccubeSmoothOtcPatternHandler.php:77-89（手元の 5df9af2eaf。開発環境のアプリのコミットは不明）
- ベース実装: pf-eccube3 app/Plugin/HareruyaEc/Controller/SmaregiController.php:62-72・178-228（9cde293346）
- 開発環境の結果（2026-12-08）: 項目表 IT-A05-04-020 は保有ポイント 500→500、受注の購入によるポイント履歴0件、スマレジへのポイントの送信なし（受注は出荷完了）。項目表 IT-A05-04-021（同じスマレジコードの受注2件・新しい方の付与ポイント50）も同じ

# 関連
- 項目表 IT-A05-04-021（E2E の IT-A05-04-082。同じスマレジコードの受注が2件のとき。同じ原因なのでこの課題にまとめる）

