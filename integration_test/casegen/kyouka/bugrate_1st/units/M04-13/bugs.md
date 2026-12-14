# M04-13 在庫分割結合登録/編集 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-3793（完了）【実装乖離】在庫管理_在庫分割結合登録編集（分割）_承認申請で分割先在庫数の在庫数超過がエラーにならず、エラー時も分割先が登録されたまま残る
- 結んだ不合格: IT-M04-13-013（cases/ IT-M04-13-013）
- 作成日: 2026-11-02・更新日: 2026-11-18

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（分割）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（分割）_承認申請で分割先在庫数の在庫数超過がエラーにならず、エラー時も分割先が登録されたまま残る
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
-  ~~分割先在庫数が分割先商品の在庫数を超えている場合、承認申請がエラーになり、分割先商品が登録されないこと~~ 
    - 設計書上で打ち消し線で上記要件を削除済みであるため対応不要
- 承認申請が入力チェックのエラーで中断した場合、分割先商品（dtb_stock_split_join_detail）が登録されないこと（再度承認申請しても分割先が重複しないこと）

# 再現手順【必須】
1. 在庫一覧で任意の商品（例：IT0413-SRC-S2、Hareruya／EC-CUBE）を選び、在庫分割登録で分割数2を登録する
2. 分割先登録画面で「分割先を登録」から在庫数5の商品（例：IT0413-DST-A）を追加する
3. 分割先在庫数を空のまま、承認通知先を選んで承認申請する
   → 「分割先の分割数合計が0です。1以上になるよう入力してください。」のエラーになる
4. 同じ分割先の分割先在庫数に 6（在庫数5を超える値）を入力して承認申請する

# 期待される挙動【必須】
- 手順3：エラーになり、分割先商品は登録されない
- 手順4：分割先在庫数が在庫数を超えているためエラーになり、ステータスは新規登録のまま、分割先商品は登録されない

# 現在の挙動【必須】
- 手順4がエラーにならず承認申請され、ステータスが分割承認待ちになる（在庫分割結合ID 169）
- 分割先商品一覧に同じ商品（IT0413-DST-A）が2行登録される
  - 手順3でエラーになったときの行（分割先在庫数0）
  - 手順4の行（分割先在庫数6）
- DB（dtb_stock_split_join_detail、stock_split_join_id = 169）にも 2 件登録されている
  - id 133：subject_product_stock_id 96619011、split_join_quantity 0
  - id 134：subject_product_stock_id 96619011、split_join_quantity 6

# 補足情報【任意】
▼原因
- src/Eccube/Service/Admin/Stock/StockSplitApplyApprovalAction.php:134-145 で分割先明細を保存して flush した後に、147-149 で入力チェック（validateSplitTargetCommitRules）をしている。エラーで return してもロールバックされず、明細が残る
- validateSplitTargetCommitRules（216-233）は分割数・分割先件数・分割先数量合計しか見ておらず、分割先在庫数が在庫数以下であることを確認していない

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（分割）
- 箇所　　：処理概要 7-1「指定された分割先在庫数が、登録処理を行ったタイミングの在庫数以下であること」、4-4「入力チェックでエラーがある場合は登録は行わず」、画面項目定義 識別ID 2-12（分割先在庫数：在庫数を超える数値が入力された場合はエラーとする）

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート IT-M04-13-013（観点ID：ITA-09・ITA-10・ITA-11）
  - 期待結果：3回の操作で入力値が分割先商品へ登録されないこと
  - 実施日：2026/11/02
  - 実施環境：リプレース環境（replace-dev）


![image][IT-M04-13-013_1.png]

![image][IT-M04-13-013_2.png]
![image][IT-M04-13-013_3.png]
![image][IT-M04-13-013_4.png]
![image][IT-M04-13-013_5.png]

---

## ECCUBE_HARERUYA-3798（完了）【実装乖離】在庫管理_在庫分割結合登録編集（結合)_新規登録状態で追加・入力した結合元商品と結合元在庫数がDBに保存されない
- 結んだ不合格: IT-M04-13-044（cases/ IT-M04-13-048）、IT-M04-13-046（cases/ IT-M04-13-050）、IT-M04-13-047（cases/ IT-M04-13-051）、IT-M04-13-048（cases/ IT-M04-13-052）、IT-M04-13-049（cases/ IT-M04-13-053）、IT-M04-13-050（cases/ IT-M04-13-054）、IT-M04-13-051（cases/ IT-M04-13-055）、IT-M04-13-052（cases/ IT-M04-13-056）、IT-M04-13-080（cases/ IT-M04-13-090）、IT-M04-13-094（cases/ IT-M04-13-104）、IT-M04-13-109（cases/ IT-M04-13-119）
- 作成日: 2026-11-04・更新日: 2026-11-26

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（結合)_新規登録状態で追加・入力した結合元商品と結合元在庫数がDBに保存されない
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
- 新規登録状態の在庫結合で、結合元商品登録（画面）で決定した結合元商品が、その時点で dtb_stock_split_join_detail に登録されること
- 結合元在庫数を入力してフォーカスアウトしたとき、Ajax で dtb_stock_split_join_detail の結合元在庫数が更新されること
- ログアウト・セッション切れの後も、登録済みの結合元商品と結合元在庫数が残っていること

# 再現手順【必須】
1. 在庫一覧で任意の商品（例：IT0413C-JD46、Hareruya／EC-CUBE）から在庫結合新規登録を行い、結合数2で登録する（在庫分割結合ID 210）
2. 在庫結合編集画面で「結合元商品登録」から IT0413C-J46A・IT0413C-J46B を追加する
3. 結合元在庫数に 4・2 を入力してフォーカスを外し、画面を再読み込みする（一覧には 4・2 が表示される）
4. DB の dtb_stock_split_join_detail（stock_split_join_id = 210）を確認する
5. ログアウトして再ログインし、同じ画面を開く

# 期待される挙動【必須】
- 手順4：結合元商品2件が結合元在庫数 4・2 で登録されている
- 手順5：結合元商品2件が結合元在庫数 4・2 のまま表示される

# 現在の挙動【必須】
- 手順4：明細が0件（在庫分割結合ID 209・210・211・218 のいずれも0件）
- 手順5：セッションにしか保存されていないため、結合元が消える（2026/11/02 に在庫分割結合ID 173 で登録した結合元が、ブラウザ再起動・再ログイン後に0件になっていた）
- DB に登録されるのは、フッターの「結合元商品登録」ボタンを押してステータスが結合元登録になったときだけ

# 補足情報【任意】
▼原因
- src/Eccube/Controller/Admin/Stock/StockJoinController.php:565-628（addSource）：新規登録状態の結合元はセッション（stock_join_edit_sources_{id}）に保存するだけで、DB に登録しない
- 同 1410-1452（updateSourceStock）：結合元在庫数もセッションに保存するだけ

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（結合)
- 箇所　　：機能仕様 結合元商品登録処理「商品のみが登録されている状態で、結合元在庫数を入力し、フォーカスアウトしたときにAjaxで結合元在庫数を登録する」、結合元商品登録（画面から）

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート
  - IT-M04-13-044（観点ID：ITA-03）期待結果：M0413-JOIN-A-048だけが結合元商品として即時登録され、再読み込み後の一覧に表示されること
  - IT-M04-13-046 期待結果：結合元在庫数4と2がDBへ保存され、合計が再表示されること
  - IT-M04-13-047 期待結果（DB確認部分）
  - IT-M04-13-080 期待結果：結合元商品として1件登録され、商品名・登録時の在庫数・登録日・更新日・登録者・更新者が保存されること
  - 実施日：2026/11/04
  - 実施環境：リプレース環境（replace-dev）


---

## ECCUBE_HARERUYA-3799（完了）【実装乖離】在庫管理_在庫分割結合登録編集（結合)_結合元在庫数を空にしても在庫数を超えてもエラーにならず更新される
- 結んだ不合格: IT-M04-13-047（cases/ IT-M04-13-051）、IT-M04-13-048（cases/ IT-M04-13-052）、IT-M04-13-052（cases/ IT-M04-13-056）、IT-M04-13-110（cases/ IT-M04-13-120）
- 作成日: 2026-11-04・更新日: 2026-12-11

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（結合)_結合元在庫数を空にしても在庫数を超えてもエラーにならず更新される
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
- 結合元在庫数を空にしてフォーカスアウトした場合、エラーになり、結合元在庫数が更新されないこと
- 結合元在庫数に在庫数を超える値を入力した場合、エラーになり、結合元在庫数が更新されないこと
- 結合元在庫数に0を入力した場合、その結合元商品が削除されること

# 再現手順【必須】
1. 在庫結合（新規登録）に結合元商品 IT0413C-J47A（在庫数10）を追加し、結合元在庫数4にする（在庫分割結合ID 211）
2. 結合元在庫数を空にしてフォーカスを外し、画面を再読み込みする
3. 結合元在庫数を4に戻した後、11を入力してフォーカスを外し、画面を再読み込みする

# 期待される挙動【必須】
- 手順2・3：エラーになり、結合元在庫数は4のまま

# 現在の挙動【必須】
- 手順2：エラーにならず、結合元在庫数が0になる。0なのに結合元商品の行も削除されない
- 手順3：エラーにならず、結合元在庫数が11になる（在庫数10を超えている）

# 補足情報【任意】
▼原因
- src/Eccube/Controller/Admin/Stock/StockJoinController.php:1410-1452（updateSourceStock）：max(0, (int) 値) でセッションに保存するだけで、未入力・在庫数超過のチェックと、0のときの削除をしていない
- 入力欄にも max 属性が無い

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（結合)
- 箇所　　：機能仕様 結合元商品登録処理「結合元在庫数が入力されていること」「指定された結合元在庫数が、登録処理を行ったタイミングの在庫数以下であること」「結合元在庫数は0を許容し、0の場合は結合元商品から削除すること」、画面項目定義 識別ID 7-14（在庫数を超える数値が入力された場合はエラーとする）

▼関連
- ECCUBE_HARERUYA-3798（新規登録状態の結合元が DB に保存されない）とは別の入力チェックの問題として起票する

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート IT-M04-13-047
  - 期待結果：2回の操作でM0413-JOIN-A-051の結合元在庫数が保存前の4から更新されないこと
  - 実施日：2026/11/04
  - 実施環境：リプレース環境（replace-dev）


---

## ECCUBE_HARERUYA-3800（完了）【実装乖離】在庫管理_在庫分割結合登録編集（結合)_結合数に在庫数を超える値を入力しても在庫結合が登録される
- 結んだ不合格: IT-M04-13-042（cases/ IT-M04-13-046）
- 作成日: 2026-11-04・更新日: 2026-12-04

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（結合)_結合数に在庫数を超える値を入力しても在庫結合が登録される
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
- 結合先商品の在庫数を超える結合数で登録した場合、エラーになり、在庫結合が登録されないこと

# 再現手順【必須】
1. 在庫一覧で在庫数3の商品（例：IT0413C-JD42、Hareruya／EC-CUBE）を選び、在庫結合新規登録画面を開く
2. 結合数に4を入力して登録ボタンを押す

# 期待される挙動【必須】
- エラーになり、在庫結合は登録されない

# 現在の挙動【必須】
- エラーにならず、在庫結合（在庫分割結合ID 208、在庫数3・結合数4）が新規登録される

# 補足情報【任意】
▼原因
- src/Eccube/Controller/Admin/Stock/StockJoinController.php:179-246（register）：結合数の下限（1）と上限（eccube_product_stock_change_quantity_max）しかチェックしておらず、結合先商品の在庫数との比較が無い

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（結合)
- 箇所　　：画面項目定義 識別ID 2-11（結合数：1～99999999、在庫数を超える数値が入力された場合はエラーとする）

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート IT-M04-13-042（手順3）
  - 期待結果：3回の操作で在庫結合が追加されないこと
  - 実施日：2026/11/04
  - 実施環境：リプレース環境（replace-dev）


---

## ECCUBE_HARERUYA-3801（完了）【実装乖離】在庫管理_在庫分割結合登録編集（分割）_分割先商品の登録日・更新日・登録者・更新者が保存されない
- 結んだ不合格: IT-M04-13-026（cases/ IT-M04-13-027）
- 作成日: 2026-11-04・更新日: 2026-12-11

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（分割）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（分割）_分割先商品の登録日・更新日・登録者・更新者が保存されない
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
- 分割先商品（dtb_stock_split_join_detail）に登録日・更新日・登録者・更新者が保存されること

# 再現手順【必須】
1. 在庫分割（新規登録）に分割先商品を2件追加し、各分割先在庫数2で承認申請する（在庫分割結合ID 201）
2. DB の dtb_stock_split_join_detail（stock_split_join_id = 201）を確認する

# 期待される挙動【必須】
- 分割先2件に、登録日・更新日・登録者・更新者が保存されている

# 現在の挙動【必須】
- 分割先2件は、商品（在庫ID）・基準価格・総原価・登録時在庫数・分割先在庫数・仕入総価格で保存されている
- dtb_stock_split_join_detail に登録日・更新日・登録者・更新者の列が無く、保存されない

# 補足情報【任意】
▼原因
- src/Eccube/Entity/DtbStockSplitJoinDetail.php に create_date・update_date・登録者・更新者のカラムが定義されていない

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（分割）
- 箇所　　：機能仕様 7-2「分割先商品として以下を登録する」の 登録日・更新日・登録者・更新者

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート IT-M04-13-026
  - 期待結果：分割先2件が商品情報、登録時在庫数、数量2、登録・更新日時、登録・更新者とともに保存され…
  - 実施日：2026/11/04
  - 実施環境：リプレース環境（replace-dev）


---

## ECCUBE_HARERUYA-3802（完了）【実装乖離】在庫管理_在庫分割結合登録編集（結合)_フッターの結合元商品登録ボタンを押すと結合登録メモが保存されず空になる
- 結んだ不合格: IT-M04-13-053（cases/ IT-M04-13-058）、IT-M04-13-060（cases/ IT-M04-13-068）
- 作成日: 2026-11-04・更新日: 2026-12-11

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（結合)_フッターの結合元商品登録ボタンを押すと結合登録メモが保存されず空になる
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
- フッターの結合元商品登録ボタンを押したとき、結合登録メモに入力した内容が dtb_stock_split_join.split_join_memo に保存されること
- メモを変更せずにボタンを押した場合、登録済みのメモが消えないこと

# 再現手順【必須】
1. 在庫結合（新規登録）に結合元商品を追加し、結合元在庫数を入力する（例：在庫分割結合ID 217、IT0413C-J53A 4・J53B 2）
2. 結合登録メモに「結合元登録完了」と入力する
3. フッターの結合元商品登録ボタンを押す
4. DB の dtb_stock_split_join（id = 217）の split_join_memo を確認する

# 期待される挙動【必須】
- split_join_memo が「結合元登録完了」になっている

# 現在の挙動【必須】
- split_join_memo が NULL になる（登録時のメモ「結合テスト IT-M04-13-053」も消える）
- メモを触らずにボタンを押した在庫分割結合ID 219・220 でも、登録時のメモが NULL になった

# 補足情報【任意】
▼原因
- src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:1395-1408：フッターフォームの submit 時に getElementById('js-join-main-split-join-memo') でメモ欄を探して hidden の split_join_memo を追加しているが、実際の textarea の id は Symfony が付けた admin_stock_split_join_split_join_memo（386行目の attr の id が使われていない）ため見つからず、メモが送信されない
- src/Eccube/Controller/Admin/Stock/StockJoinController.php（moveToShortageEntry）：split_join_memo が無いと空として扱い、setSplitJoinMemo(null) で上書きする

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（結合)
- 箇所　　：機能仕様 結合元商品登録処理（フッターボタン）「基本情報について、以下の項目を保存する」（メモ）

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート IT-M04-13-053
  - 期待結果：…更新日時、更新者M04-13作業者、メモが更新され、結合計画承認申請画面へ遷移すること
  - 実施日：2026/11/04
  - 実施環境：リプレース環境（replace-dev）


---

## ECCUBE_HARERUYA-3803（完了）【実装乖離】在庫管理_在庫分割結合登録編集（結合)_結合元商品登録時に結合元の仕入総価格が計算・保存されない
- 結んだ不合格: IT-M04-13-053（cases/ IT-M04-13-058）、IT-M04-13-089（cases/ IT-M04-13-099）
- 作成日: 2026-11-04・更新日: 2026-11-25

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（結合)_結合元商品登録時に結合元の仕入総価格が計算・保存されない
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 完了条件【必須】
- フッターの結合元商品登録ボタンを押したとき、結合元商品ごとに仕入総価格（移動総原価）が計算され、結合元商品の明細に保存されること

# 再現手順【必須】
1. 在庫結合（新規登録）に結合元商品 IT0413C-J89A（在庫10・総原価1,000・原価単価100）を結合元在庫数4で追加する（在庫分割結合ID 219）
2. フッターの結合元商品登録ボタンを押す
3. DB の dtb_stock_split_join_detail（stock_split_join_id = 219）を確認する

# 期待される挙動【必須】
- J89A の仕入総価格が400（100×4）で保存されている

# 現在の挙動【必須】
- total_cost は登録時の結合元の総原価 1,000、destination_total_cost は NULL で、仕入総価格（400）はどの列にも保存されていない
- 在庫分割結合ID 217（J53A 4・J53B 2）も total_cost が 1,000・800 で、仕入総価格（400・200）が無い
- 承認後（ID 224・225）も total_cost は 1,000 のまま

# 補足情報【任意】
▼原因
- src/Eccube/Service/Admin/Stock/StockJoinMoveToShortageEntryAction.php:210-216：明細の total_cost に結合元の総原価（getTotalCost）を入れている。移動総原価（getMovementTotalCost）は在庫の減算にだけ使い、明細には保存していない
- 分割では仕入総価格を明細の total_cost に保存している（在庫分割結合ID 202：160・240）

▼要求元
- 設計書名：0202_基本設計仕様書(在庫管理機能).xlsx
- シート　：在庫分割結合登録編集（結合)
- 箇所　　：機能仕様 結合元商品登録処理「仕入総価格：…フッターの結合元商品登録ボタン押下時に仕入総価格の計算を行う」、却下時になった際の原価の扱い「仕入総価格：結合元商品のそれぞれの移動総原価」

▼失敗した結合テスト
- 結合試験項目表「テストケース」シート
  - IT-M04-13-053 期待結果：結合元商品の仕入総価格がM0413-JOIN-A-058は400、M0413-JOIN-B-058は200として保存され…
  - IT-M04-13-089 期待結果：結合元商品の仕入総価格がM0413-JOIN-A-099は400として保存されること
  - 実施日：2026/11/04
  - 実施環境：リプレース環境（replace-dev）


---

## ECCUBE_HARERUYA-3814（未対応）在庫管理_在庫分割結合登録編集（結合)_結合先・結合元商品の Foil が常に「通常」と表示される
- 結んだ不合格: IT-M04-13-050（cases/ IT-M04-13-054）
- 作成日: 2026-11-04・更新日: 2026-11-17

# 基本情報【必須】
- 機能：在庫管理 > 在庫分割結合登録編集（結合）
- 画面：在庫結合 編集（/admin/product/stock/join/{id}/edit）、欠品入力・承認画面も同じテンプレート
- 発見：結合テスト IT-M04-13-050・094 の実施中（テスト項目外）

# 完了条件【必須】
- 結合先商品・結合元商品一覧の Foil に、カード詳細の Foil（なし／通常／特殊）が表示されること

# 再現手順【必須】
1. Foil が「特殊」のカード商品 M0413-073JPNM（カード詳細 100049112、Foil 特殊）を用意する
2. 在庫結合ID 210（新規登録）の結合元商品登録で M0413-073JPNM を追加する
3. 結合元商品一覧の Foil を確認する

# 期待される挙動【必須】
- Foil に「特殊」と表示される（在庫分割の新規登録画面では、同じ商品の Foil が「特殊」と表示される：IT-M04-13-073）

# 現在の挙動【必須】
- Foil に「通常」と表示される
- グッズ商品（カード詳細なし）の結合先・結合元も「通常」と表示される（在庫分割の画面では「—」）

# 補足情報【任意】
▼原因
- stock_join_edit.twig 169行目（結合先）・273行目（結合元）で、Foil 欄が `{{ 'admin.stock.split_join.foil_normal'|trans }}` の固定表示になっている
- 在庫分割（stock_split_new.twig 117〜120行目）は Product.cardDetail.foilFlg で「通常」「特殊」を出し分けている
▼要求元
- 0202_基本設計仕様書(在庫管理機能).xlsx「在庫分割結合登録編集（結合)」画面項目定義 7-8 Foil：「『在庫編集』シート識別ID:1-8 Foil を参照」
▼失敗した結合テスト
- 該当するテストケースなし（IT-M04-13-050・094 の実施中に発見）
- 実施日：2026/11/04　実施環境：replace-dev



![image][IT-M04-13-050_2.png]
![image][IT-M04-13-050_3.png]

---

## ECCUBE_HARERUYA-4101（未対応）【実装乖離】在庫管理_在庫分割結合登録編集（分割）_分割先商品CSV登録が、設計書の見出し「商品コード、分割先分割在庫数」のCSVを「CSVのフォーマットが一致しません。」で拒み、画面・雛形の見出しは「分割先在庫数」になっている
- 結んだ不合格: IT-M04-13-018（cases/ IT-M04-13-018）、IT-M04-13-019（cases/ IT-M04-13-019）、IT-M04-13-022（cases/ IT-M04-13-023）、IT-M04-13-074（cases/ IT-M04-13-084）、IT-M04-13-090（cases/ IT-M04-13-100）、IT-M04-13-093（cases/ IT-M04-13-103）、IT-M04-13-101（cases/ IT-M04-13-111）
- 作成日: 2026-11-13・更新日: 2026-12-07

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（分割）の分割先商品CSV登録（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（分割）_分割先商品CSV登録が、設計書の見出し「商品コード、分割先分割在庫数」のCSVを「CSVのフォーマットが一致しません。」で拒み、画面・雛形の見出しは「分割先在庫数」になっている
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、試験支店所属の在庫管理担当者（M04-13作業者）でログインし、在庫管理＞在庫分割結合一覧から、新規登録の在庫分割（分割先は M0413-DST-A-024 を1件追加済み。E2E では実行ごとの印を付けた商品コード）の編集画面を開く
2. 設計書のとおり、1行目を「商品コード,分割先分割在庫数」、2行目を「M0413-DST-C-024,1」とした、UTF-8のCSVファイルを用意する
3. 「分割先商品CSV登録」を押し、モーダルでそのCSVを選んで「分割先商品を登録」を押す
4. モーダルのエラー表示と、分割先商品一覧を見る。あわせて、同じモーダルの「CSVフォーマット」の表の2項目目の名前を見る

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M04-13-023。E2E のテストID IT-M04-13-024）は「登録前の M0413-DST-A-024 が一覧から削除され、M0413-DST-C-024 だけが表示されること」。
- 設計書（在庫分割結合登録編集（分割）の分割先商品CSV登録モーダル）は、CSVの見出しを次の3か所で同じ名前に定めている。
  - 1-2 商品登録：「CSVファイルが下記のカラム名以外の場合（フォーマット不一致エラー）商品コード、分割先分割在庫数 ※CSV1行目のカラム名の一致チェックを行う」
  - 1-3 雛形ファイルフォーマット：「CSVのカラムは下記の通り 商品コード、分割先分割在庫数」
  - 登録CSV 2-2 項目名：「分割先分割在庫数」（数値・必須・1～99999999）
- したがって、1行目が「商品コード,分割先分割在庫数」のCSVは取り込めて、分割先商品一覧が CSV の内容に置き換わり、モーダルの書式表と雛形ファイルの2項目目も「分割先分割在庫数」になる。

# 現在の挙動【必須】
- 設計書の見出しのCSVを選んで登録すると、モーダルに「CSVのフォーマットが一致しません。」が出て取り込まれず、分割先商品一覧は M0413-DST-A-024 のまま変わらない（実施は 2026-11-13、開発環境。キャプチャ）。
- モーダルの「CSVフォーマット」の表と雛形ファイルの2項目目は「分割先在庫数」で、取込が見出し行に求める名前も「分割先在庫数」。取込は雛形と列名・列順が一致しないとフォーマット不一致にする。新アプリの画面・取込・メッセージに「分割先分割在庫数」は無い（ec-cube-enterprise の src・app を検索して該当なし）。
- 同じ原因で、設計書の見出しのCSVを使う次のケースも取り込めず不合格になっている。
  - 項目表 IT-M04-13-090（E2E の IT-M04-13-100）：数量2の1行のCSV。一覧に入らない
  - 項目表 IT-M04-13-101（E2E の IT-M04-13-111）：2商品のCSVを2回登録。一覧に入らない
  - 項目表 IT-M04-13-074（E2E の IT-M04-13-084）・IT-M04-13-093（E2E の IT-M04-13-103）：数量の空の行がある CSV で、期待結果は行番号・商品コード・商品名を含むエラー。見出しの段階で「CSVのフォーマットが一致しません。」になり、行ごとのエラーまで進まない
- 084・103 は、見出しが通ったあとの行ごとのエラー文が「N行目: 商品コード「…」の分割先在庫数が不正です。」で、商品名を含まない作りに見える（ソースの読みで、実機では未確認）。設計書 3-5-1 は「行番号と商品コード、商品名（該当商品があれば）をセットにしたエラーメッセージ」を定める。見出しの件を直したあとで確かめる。

ec-cube-enterprise 分割先商品CSVの置き換え取込（編集画面のモーダル）の見出し。雛形と同じ「商品コード」「分割先在庫数」: `ec-cube-enterprise/src/Eccube/Service/Csv/Importer/Event/StockSplitEditReplaceDestinationsImportHandler.php:46-54`
```php
    /**
     * 雛形CSVと同じ列名・列順。新規のCSVのため任意列は設けない
     *
     * @var list<string>
     */
    private const CSV_HEADERS = [
        '商品コード',
        '分割先在庫数',
    ];
```

ec-cube-enterprise 見出しが雛形と一致しなければフォーマット不一致で打ち切る: `ec-cube-enterprise/src/Eccube/Service/Csv/Importer/Event/StockSplitEditReplaceDestinationsImportHandler.php:249-252`
```php
        // 雛形CSVと列名・列順が一致しない場合はエラーとする
        if (!CsvHeaderValidator::validate($this->getExpectedCsvHeaders(), $importService->getOriginalColumnHeaders())) {
            return ['ok' => false, 'errors' => [trans('admin.csv.error.format.header')]];
        }
```

ec-cube-enterprise モーダルの書式表の2項目目の表示名: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:5080-5081`
```yaml
admin.stock.split_csv_modal.format_target_stock: 分割先在庫数
admin.stock.split_csv_modal.format_target_stock_desc: 分割先在庫数を記入
```

ec-cube-enterprise 行ごとのエラー文（商品名を含まない）: `ec-cube-enterprise/src/Eccube/Service/Csv/Importer/Event/StockSplitEditReplaceDestinationsImportHandler.php:289-292`
```php
            $qtyRaw = trim($rowData['分割先在庫数']);
            if ($qtyRaw === '' || !ctype_digit($qtyRaw) || strlen($qtyRaw) > 8) {
                $errors[] = "{$lineNum}行目: 商品コード「{$code}」の分割先在庫数が不正です。";
```

- ベース実装には在庫分割結合の機能が無く、比べる実装は無い（現行に該当なし。新規の機能）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）。

キャプチャ:
![IT-M04-13-023_4.png][IT-M04-13-023_4.png]

# 根拠
- 設計：
  - 分割先商品CSV登録モーダル 1-2（CSV1行目のカラム名の一致チェック。商品コード、分割先分割在庫数）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4411`
  - 同 1-3 雛形ファイルフォーマット（商品コード、分割先分割在庫数）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4412`
  - 同 登録CSV 2-2 分割先分割在庫数: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4424`
- ec-cube-enterprise：
  - 取込の見出し「分割先在庫数」と、雛形との一致検査: `ec-cube-enterprise/src/Eccube/Service/Csv/Importer/Event/StockSplitEditReplaceDestinationsImportHandler.php:46-54`、`ec-cube-enterprise/src/Eccube/Service/Csv/Importer/Event/StockSplitEditReplaceDestinationsImportHandler.php:249-252`
  - モーダルの書式表: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:5080-5081`
- ベース実装：
  - 在庫分割結合は現行に該当なし（新規）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M04-13-023（E2E のテストID IT-M04-13-024）。E2E（Playwright）で開発環境にて実施（2026-11-13）。まとめた件は上のとおり（IT-M04-13-090・101・074・093）。見出しの名前そのものを確かめる項目表 IT-M04-13-018（E2E の IT-M04-13-018）は、開発環境の停止で未判定のまま。
- 同じ画面部品の過去の課題：ECCUBE_HARERUYA-3603（完了。モーダルの書式表の2項目目が「分割先数量」と出ていたのを「分割先在庫数」に直した。設計書の見出し「分割先分割在庫数」との違いは扱っていない）。
- 直し方の案：設計書の優先順位（Excel由来の部分を優先）に従い、取込・雛形・モーダルの見出しを「分割先分割在庫数」にする。もし「分割先在庫数」を正とする判断なら（3603 の決着がその意味なら）、設計書の 1-2・1-3・2-2 と、ケース・シードのCSVの見出しを「分割先在庫数」に直し、この課題を設計の修正に切り替える。
- 行ごとのエラーに商品名が無い点の同種の課題：ECCUBE_HARERUYA-2679（完了。在庫結合CSVの側）。


---

## ECCUBE_HARERUYA-4102（処理済み）【実装乖離】在庫管理_在庫分割結合登録編集（分割）_在庫分割・在庫結合の登録時に、分割元・結合先などの「登録時の商品名」を保存する項目が無く、商品名を今の在庫から導き直している
- 結んだ不合格: IT-M04-13-003（cases/ IT-M04-13-003）、IT-M04-13-038（cases/ IT-M04-13-042）
- 作成日: 2026-11-13・更新日: 2026-12-11

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（分割・結合）の初期登録（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（分割）_在庫分割・在庫結合の登録時に、分割元・結合先などの「登録時の商品名」を保存する項目が無く、商品名を今の在庫から導き直している
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、試験支店所属の在庫管理担当者（M04-13作業者）でログインし、在庫管理＞在庫一覧で、店舗を試験支店、在庫区分を EC-CUBE、商品コードを M0413-SRC-003（在庫数10・総原価1000・基準価格200。E2E では実行ごとの印を付けた商品コード）にして検索し、その行を選ぶ
2. 「在庫分割登録」を押し、分割数に 4、分割登録メモに「分割登録試験」を入力して「登録」を押す（「在庫分割を登録しました。」が出て、新規登録の在庫分割の編集画面になる）
3. 登録された在庫分割の基本情報と分割元商品の保存内容を確認する（E2E は同じ内容をデータベースで確認した）
4. 在庫結合でも同じ確認をする。M0413-JOIN-DST-042（在庫数3・総原価300・基準価格500）の在庫結合登録で結合数 2・メモ「結合登録試験」を入力して「登録」を押し、登録された在庫結合の結合先商品の保存内容を確認する（項目表 IT-M04-13-038。E2E の IT-M04-13-042）

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M04-13-003。E2E のテストID IT-M04-13-003）は、「自動採番された在庫分割結合ID、処理タイプ在庫分割、ステータス新規登録、登録・更新日時、登録・更新者 M04-13作業者、店舗、在庫区分 EC-CUBE、メモ、および M0413-SRC-003 の商品情報、登録時在庫数10、分割数4、出庫総原価400を持つ在庫分割が1件登録されること」。商品情報には、設計書が定める「登録時の商品名」を含む。
- 設計書は、登録時点の値を保存すると定める。
  - 在庫分割の登録（4-7-2 分割元商品）：「[分割元]商品名：在庫分割作成時の商品名」「基準価格・総原価・在庫数：在庫分割作成時の値」
  - 在庫結合の登録（結合先商品）：「[結合先]商品名：在庫結合登録時の商品名」（基準価格・原価単価・総原価・在庫数も登録時の値）
  - 分割先商品・結合元商品：「[分割先]商品名」「[結合元]商品名」は「在庫先登録時の商品名」
- したがって、登録のあとで商品マスタの商品名を変えても、在庫分割・在庫結合に残る商品名は登録時の名前のままである。

# 現在の挙動【必須】
- 在庫分割（項目表 IT-M04-13-003）・在庫結合（項目表 IT-M04-13-038）の登録そのものは成功する（「在庫分割を登録しました。」「在庫結合を開始しました。」）。ID・処理タイプ・ステータス・登録更新日時・登録更新者・店舗・在庫区分・メモ・基準価格・総原価・登録時在庫数・分割数または結合数・出庫総原価（分割）・ステータス変更履歴（結合）は期待どおりで、不合格は「登録時の商品名を保存する項目が在庫分割結合に無い」ことだけ（実施は 2026-11-13、開発環境）。
- 開発環境で在庫分割結合の基本情報の表と明細の表の項目を参照のみで確かめた（2026-11-13）。どちらにも商品名を持つ項目が無い。画面の商品名は、在庫が指す商品から毎回導き直した「今の商品名」で、商品名を変えれば在庫分割結合の表示も変わる。
- 結合元商品を追加する項目表 IT-M04-13-080（E2E の IT-M04-13-090）の「登録時の商品名」も同じ理由で保存先が無い。
- ベース実装には在庫分割結合の機能が無く、比べる実装は無い。

ec-cube-enterprise 明細は商品名を持たず、在庫から導出する（旧カラムは廃止と注記）: `ec-cube-enterprise/src/Eccube/Entity/DtbStockSplitJoinDetail.php:236-256`
```php
    /**
     * 互換用: 旧カラム product_name は廃止。現在は ProductStock から導出する。
     */
    public function getProductName(): string
    {
        $pc = $this->SubjectProductStock->getProductClass();
        $product = $pc->getProduct();
        $name = $product?->getName() ?? '';
        if ($pc->getClassCategory1()) {
            $name .= ' - '.$pc->getClassCategory1()->getName();
        }
        if ($pc->getClassCategory2()) {
            $name .= ' - '.$pc->getClassCategory2()->getName();
        }

        return $name;
    }

    /**
     * 互換用: 旧カラム相当。値は永続化せず、表示は getProductName() と同様に在庫から導出する。
     * 引数はシグネチャ互換のため受け取るのみ。
```

ec-cube-enterprise 基本情報（分割元・結合先の在庫）は在庫への参照と価格・数量だけを持ち、商品名の項目が無い: `ec-cube-enterprise/src/Eccube/Entity/DtbStockSplitJoin.php:56-76`
```php
     * 分割時: 分割元の ProductStock / 結合時: 結合先の ProductStock
     * （FK: fk_product_stock_id → dtb_product_stock.id）
     */
    #[ORM\ManyToOne(targetEntity: ProductStock::class)]
    #[ORM\JoinColumn(name: 'product_stock_id', referencedColumnName: 'id', nullable: false)]
    private ProductStock $ProductStock;

    #[ORM\Column(name: 'standard_price', type: Types::DECIMAL, precision: 12, scale: 2, nullable: false, options: ['comment' => '基準価格'])]
    private string $standardPrice;

    #[ORM\Column(name: 'unit_cost_price', type: Types::DECIMAL, precision: 12, scale: 2, nullable: false, options: ['comment' => '原価単価'])]
    private string $unitCostPrice;

    #[ORM\Column(name: 'total_cost', type: Types::DECIMAL, precision: 12, scale: 2, nullable: false, options: ['comment' => '総原価'])]
    private string $totalCost;

    #[ORM\Column(name: 'stock', type: Types::INTEGER, nullable: false, options: ['comment' => '在庫数'])]
    private int $stock;

    #[ORM\Column(name: 'split_join_quantity', type: Types::INTEGER, nullable: false, options: ['comment' => '分割・結合数'])]
    private int $splitJoinQuantity;
```

- ベース実装には在庫分割結合の機能が無く、比べる実装は無い（現行に該当なし。新規の機能）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）。

# 根拠
- 設計：
  - 在庫分割の登録 4-7-2 分割元商品「[分割元]商品名：在庫分割作成時の商品名」: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4184`
  - 在庫結合の登録 結合先商品「[結合先]商品名：在庫結合登録時の商品名」: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4674`
  - 分割先商品・結合元商品「商品名：在庫先登録時の商品名」: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4337`、`hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4828`
- ec-cube-enterprise：
  - 明細の商品名は保存せず、在庫から導出する: `ec-cube-enterprise/src/Eccube/Entity/DtbStockSplitJoinDetail.php:236-256`
  - 基本情報にも商品名の項目が無い: `ec-cube-enterprise/src/Eccube/Entity/DtbStockSplitJoin.php:56-76`
- ベース実装：
  - 在庫分割結合は現行に該当なし（新規）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M04-13-003（E2E のテストID IT-M04-13-003）・IT-M04-13-038（E2E の IT-M04-13-042）。E2E（Playwright）で開発環境にて実施（2026-11-13）。分割元・結合先の商品名の保存先が無い点で、同じ原因の2件をまとめた。
- 同じ表の別の欠け：ECCUBE_HARERUYA-3801（未対応。分割先商品の登録日・更新日・登録者・更新者が保存されない）。
- 該当のテーブル定義の課題：ECCUBE_HARERUYA-666（完了。ADR。商品名の扱いは書かれていない）。商品名の項目をやめた判断の記録は見つからなかった。
- 直し方の案：基本情報・明細に登録時の商品名の項目を足し、登録時（分割元・結合先・分割先・結合元の追加時）の商品名を保存する。もし「商品名は在庫から導出する」が正しい判断なら、設計書の 4-7-2 などの「作成時の商品名」を直し、ケースの期待結果から商品名を外す（その場合はこの課題を設計の修正に切り替える）。


---

## ECCUBE_HARERUYA-4103（完了）【実装乖離】在庫管理_在庫分割結合登録編集（分割）_承認・却下しても基本情報の承認日時・承認者が承認した時刻・承認した人にならず、承認申請の時刻・申請した人のまま残る（在庫結合の編集画面では申請者が「承認・却下者」と表示される）
- 結んだ不合格: IT-M04-13-030（cases/ IT-M04-13-031）
- 作成日: 2026-11-13・更新日: 2026-11-25

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（分割）の承認・却下処理（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合登録編集（分割）_承認・却下しても基本情報の承認日時・承認者が承認した時刻・承認した人にならず、承認申請の時刻・申請した人のまま残る（在庫結合の編集画面では申請者が「承認・却下者」と表示される）
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、承認者（M04-13承認者。試験支店所属）でログインし、登録者（M04-13作業者）が分割承認待ちにした在庫分割（ID 636。分割元 M0413-SRC-033 は分割数4・出庫総原価400・在庫数6・総原価600。E2E では実行ごとの印を付けた商品コード）の分割承認画面を開く
2. 却下理由に「分割内容不一致」、分割登録メモに「分割却下」を入力し、「却下」を押して確認画面で「却下する」を押す（「却下しました。」が出る）
3. 却下された在庫分割の基本情報（承認日時・承認者・更新日時・更新者・ステータス）を確認する（E2E は同じ内容をデータベースで確認した）
4. 同じ確認を、分割の承認（項目表 IT-M04-13-030。E2E の IT-M04-13-031）と、在庫結合の承認（項目表 IT-M04-13-067。E2E の IT-M04-13-075。結合計画承認画面で結合登録メモ「結合計画承認」を入力して「承認」→「承認する」）でも行う

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M04-13-032。E2E のテストID IT-M04-13-033）は、「ステータスが却下となり、却下理由、更新・承認日時、更新・承認者 M04-13承認者、メモ、ステータス変更履歴が保存され、…」。
- 設計書は、承認処理・却下処理のどちらも、基本情報として「更新日／更新者／承認日／承認者」を保存すると定める（在庫分割結合登録編集（分割）の 2-4-1 承認処理・3-5-1 却下処理）。画面項目では、承認日は「承認行為が行われた日時」、承認者は「承認した作業者」で、承認前は「-」を表示する（1-10・1-11）。
- 在庫結合は、却下または承認時に「結合計画承認日：承認するボタン押下時の日時」「結合計画承認者：承認するボタン押下時のユーザー名」を保存すると定める。画面項目の結合承認日・結合承認者（1-9・1-11）は「承認行為が行われた日時」「承認した作業者」で、承認前は「-」を表示する。
- したがって、承認または却下を押したあとの基本情報の承認日時は押した時刻、承認者は押した承認者（M04-13承認者）になる。

# 現在の挙動【必須】
- 却下（項目表 IT-M04-13-032）：ステータス「却下」、却下理由、更新日時、更新者（M04-13承認者）、メモ「分割却下」、ステータス変更履歴は期待どおり。基本情報の承認日時は却下を押した時刻でなく、承認申請を押した時刻（却下の約18秒前）のままで、承認者は M04-13承認者でなく申請した M04-13作業者（試験支店）になっている（実施は 2026-11-13、開発環境）。
- 承認（項目表 IT-M04-13-030）：承認日時と承認者は同じ（申請時のまま）。ステータス名は別の課題（ステータス名の食い違い。E2E の IT-M04-13-069）で扱う。
- 在庫結合の承認（項目表 IT-M04-13-067）：結合計画承認日時は承認の時刻でなく申請の時刻、承認者は M04-13作業者（試験支店）のまま。承認後の在庫結合の編集画面は、この値を「承認日」「承認・却下者」としてそのまま出すため、更新者が M04-13承認者なのに「承認・却下者」が M04-13作業者（試験支店）と表示される（キャプチャ）。
- 在庫分割の編集画面・承認画面は、承認日・承認者をステータス変更履歴から出すため、画面の表示は承認者のとおりになる。基本情報として保存される値だけが違う。
- 原因は、承認申請の処理が基本情報の承認日時・承認者（項目名は「入庫承認日」・入庫承認者）に申請した時刻・申請した人を入れ、承認・却下の処理は更新日時・更新者・ステータスだけを変えて、承認日時・承認者を更新しないこと（承認・却下の処理に承認日時・承認者の設定が無い）。

ec-cube-enterprise 承認申請の処理が承認日時・承認者に申請の時刻・申請者を入れる（分割）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockSplitApplyApprovalAction.php:158-168`
```php
        $this->statusHistoryEntityManager->save(null, $StockSplitJoin, $StatusPending, $historyMember, $now);
        $StockSplitJoin->setStockSplitJoinStatus($StatusPending);
        $StockSplitJoin->setMoveToApprovalAt($now);
        if ($Member !== null) {
            $StockSplitJoin->setMoveToApprovalMember($Member);
        }
        $StockSplitJoin->setUpdateDate($now);
        if ($Member !== null) {
            $StockSplitJoin->setUpdater($Member);
        }
        $splitJoinMemo = trim($input->splitJoinMemo);
```

ec-cube-enterprise 承認申請の処理が承認日時・承認者に申請の時刻・申請者を入れる（結合）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinApplyApprovalAction.php:226-232`
```php

            $StockSplitJoin->setSplitJoinMemo($input->splitJoinMemo);
            $StockSplitJoin->setStockSplitJoinStatus($StatusPending);
            $StockSplitJoin->setMoveToApprovalAt($now);
            $StockSplitJoin->setMoveToApprovalMember($Member);
            $StockSplitJoin->setUpdater($Member);
            $StockSplitJoin->setUpdateDate($now);
```

ec-cube-enterprise 分割の却下の処理（ステータス・却下理由・更新日時・更新者だけを変える）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockSplitApprovalRejectAction.php:153-160`
```php
            $StockSplitJoin->setStockSplitJoinStatus($StatusRejected);
            $StockSplitJoin->setRejectedMemo($rejectedMemo);
            $StockSplitJoin->setUpdateDate($now);
            $splitJoinMemo = trim($input->splitJoinMemo);
            $StockSplitJoin->setSplitJoinMemo($splitJoinMemo !== '' ? $splitJoinMemo : null);
            if ($Member !== null) {
                $StockSplitJoin->setUpdater($Member);
            }
```

ec-cube-enterprise 分割の承認の処理（同じく承認日時・承認者を更新しない）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockSplitApprovalApproveAction.php:182-188`
```php
            $StockSplitJoin->setStockSplitJoinStatus($StatusCompleted);
            $StockSplitJoin->setRejectedMemo(null);
            $StockSplitJoin->setUpdateDate($now);
            if ($Member !== null) {
                $StockSplitJoin->setUpdater($Member);
            }
```

ec-cube-enterprise 結合の承認の処理（同じく承認日時・承認者を更新しない）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinApprovalApproveAction.php:187-193`
```php
            $StockSplitJoin->setStockSplitJoinStatus($StatusCompleted);
            $StockSplitJoin->setRejectedMemo(null);
            $StockSplitJoin->setUpdateDate($now);
            if ($Member !== null) {
                $StockSplitJoin->setUpdater($Member);
            }
```

ec-cube-enterprise 結合の編集画面は承認日として、この申請時の時刻をそのまま出す: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:69-72`
```twig
                                    <div class="mb-0">
                                        <span class="text-muted">{{ 'admin.stock.split_join.approval_date'|trans }}</span>
                                        <span class="ms-2">{{ StockSplitJoin.moveToApprovalAt ? StockSplitJoin.moveToApprovalAt|date('Y/m/d H:i') : '—' }}</span>
                                    </div>
```

ec-cube-enterprise 結合の編集画面は承認・却下者として、この申請者をそのまま出す: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:83-86`
```twig
                                    <div class="mb-0">
                                        <span class="text-muted">{{ 'admin.stock.split_join.approver'|trans }}</span>
                                        <span class="ms-2">{{ StockSplitJoin.moveToApprovalMember ? StockSplitJoin.moveToApprovalMember.name : '—' }}</span>
                                    </div>
```

- ベース実装には在庫分割結合の機能が無く、比べる実装は無い（現行に該当なし。新規の機能）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）。

キャプチャ:
![IT-M04-13-067_6.png][IT-M04-13-067_6.png]

# 根拠
- 設計：
  - 在庫分割の承認処理 2-4-1（更新日・更新者・承認日・承認者を保存）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4463-4464`
  - 在庫分割の却下処理 3-5-1（同じ項目を保存）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4483-4484`
  - 在庫分割の画面項目 1-10 承認日・1-11 承認者: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4221-4222`
  - 在庫結合の却下・承認処理（結合計画承認日・承認者を保存）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:5028`
  - 在庫結合の画面項目 1-9 結合承認日・1-11 結合承認者: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4702-4704`
- ec-cube-enterprise：
  - 承認申請が承認日時・承認者に申請時の値を入れる: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockSplitApplyApprovalAction.php:158-168`、`ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinApplyApprovalAction.php:226-232`
  - 承認・却下が承認日時・承認者を更新しない: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockSplitApprovalRejectAction.php:153-160`、`ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockSplitApprovalApproveAction.php:182-188`、`ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinApprovalApproveAction.php:187-193`
  - 在庫結合の編集画面の表示: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:69-72`、`ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:83-86`
- ベース実装：
  - 在庫分割結合は現行に該当なし（新規）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M04-13-032（E2E のテストID IT-M04-13-033）・IT-M04-13-030（E2E の IT-M04-13-031）・IT-M04-13-067（E2E の IT-M04-13-075）。E2E（Playwright）で開発環境にて実施（2026-11-13）。承認日時・承認者の保存の点で、同じ原因の3件をまとめた。IT-M04-13-030 はステータス名（入庫済み／入庫完了）、IT-M04-13-067 はステータス名（入庫済み／結合計画承認済み）も食い違うが、そちらは別の課題で扱う。
- 同じ原因の既存の課題：ECCUBE_HARERUYA-3782（未対応。在庫分割結合一覧の詳細検索の「承認・却下日」「承認・却下者」が、承認でなく承認申請の日時・申請者で絞り込まれる。原因は同じ。この課題の直しで一緒に直る見込み）。
- 似ているが別の課題：ECCUBE_HARERUYA-3606（完了。結合の未承認ステータスで承認日・承認・却下者に更新日・更新者が出ていた件）、ECCUBE_HARERUYA-3621（完了。在庫変動履歴の承認日・承認者・最終更新者の件）。
- 在庫結合の承認後ステータス名の件：ECCUBE_HARERUYA-3804（未対応。仕様確認）。


---

## ECCUBE_HARERUYA-4106（未対応）【一部実装】在庫管理_在庫分割結合登録編集（結合)_欠品点数の上限（1～1000000）の確認が無く、1000001を入力しても欠品登録ボタンが押せる
- 結んだ不合格: IT-M04-13-059（cases/ IT-M04-13-066）
- 作成日: 2026-11-13・更新日: 2026-11-13

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）の欠品点数の入力（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【一部実装】在庫管理_在庫分割結合登録編集（結合)_欠品点数の上限（1～1000000）の確認が無く、1000001を入力しても欠品登録ボタンが押せる
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、試験支店所属の在庫管理担当者（M04-13作業者）でログインし、結合元登録の在庫結合（ID 397）の結合計画承認申請画面（欠品入力）を開く。結合元 M0413-JOIN-SHORT-MAX-066 は現在庫数1000002・結合元在庫数1000002・欠品未登録（E2E では実行ごとの印を付けた商品コード）
2. その結合元の欠品点数に 1000000 を入力し、欠品登録ボタンを確認する
3. 欠品点数を 1000001 に入力し直し、欠品登録ボタンを確認する

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M04-13-059。E2E のテストID IT-M04-13-066）は「欠品点数1000000では欠品登録ボタンが押下可能となり、1000001では押下可能にならないこと」。
- 設計書の画面項目 7-18 欠品点数は「数値（整数）・最大値 1～1000000」で、「結合元在庫数よりも大きい数を登録した場合はエラーとする」と定める。
- したがって、1000000 までは登録でき、1000001 は上限を超えるため欠品登録ボタンが押せない（登録できない）。

# 現在の挙動【必須】
- 1000000 では欠品登録ボタンが押せる（期待どおり）。1000001 でも欠品登録ボタンが押せる（実施は 2026-11-13、開発環境）。
- 画面もサーバー側も、確かめるのは「1以上で、結合元在庫数より小さい」ことだけで、設計書の上限 1000000 の確認が無い。結合元在庫数が1000002の商品では、1000001 が通る。
- 在庫移動の移動点数は、同じ上限 1000000 の確認が入っている（ECCUBE_HARERUYA-2660。完了）。

ec-cube-enterprise 欠品登録ボタンの活性条件（画面。上限の確認が無い）: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:1015-1020`
```js
            function isJoinShortageQuantityValid(input) {
                let value = String(input.value).trim();
                let tr = input.closest('tr');
                let max = tr ? parseInt(tr.getAttribute('data-server-join-qty') || '0', 10) : 0;

                return /^[0-9]+$/.test(value) && parseInt(value, 10) > 0 && parseInt(value, 10) < max;
```

ec-cube-enterprise 欠品点数の確認（サーバー側。結合元の数量との比較だけ）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinUpdateShortageAction.php:146-155`
```php
            $val = (int) $raw;
            $max = $Detail->getSplitJoinQuantity();
            // 0 は仮登録済みの欠品を取り消すためだけに許可する。
            if ($val !== 0 && $val >= $max) {
                return [
                    'ok' => false,
                    'message_key' => 'admin.stock.join.shortage_quantity_max_error',
                    'message_params' => ['%max%' => $max],
                ];
            }
```

- ベース実装には在庫分割結合の機能が無く、比べる実装は無い（現行に該当なし。新規の機能）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）。

# 根拠
- 設計：
  - 7-18 欠品点数（1～1000000。結合元在庫数よりも大きい数はエラー）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4974`
- ec-cube-enterprise：
  - 画面の欠品登録ボタンの活性条件: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_join_edit.twig:1015-1020`
  - サーバー側の欠品点数の確認: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinUpdateShortageAction.php:146-155`
- ベース実装：
  - 在庫分割結合は現行に該当なし（新規）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M04-13-059（E2E のテストID IT-M04-13-066）。E2E（Playwright）で開発環境にて実施（2026-11-13）。
- 同じ種類の過去の課題：ECCUBE_HARERUYA-2660（完了。在庫移動の移動点数の上限を 1000000 にした件）。
- 直し方の案：欠品点数の入力の確認（画面とサーバー側）に、上限 1000000 を足す。


---

## ECCUBE_HARERUYA-4107（未対応）【一部実装】在庫管理_在庫分割結合登録編集（結合)_却下理由の最大（65535バイト）の確認が無く、65536文字の却下理由でも却下できてしまう
- 結んだ不合格: IT-M04-13-065（cases/ IT-M04-13-073）
- 作成日: 2026-11-13・更新日: 2026-11-13

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合登録編集（結合）の却下処理（M04-13）
課題カテゴリ：不具合_在庫管理機能
課題：【一部実装】在庫管理_在庫分割結合登録編集（結合)_却下理由の最大（65535バイト）の確認が無く、65536文字の却下理由でも却下できてしまう
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、承認者（M04-13承認者。試験支店所属）でログインし、登録者（M04-13作業者）が結合計画承認待ち（画面のステータスは「結合承認待ち」）にした在庫結合（ID 402。結合元Aは数量4・欠品1・在庫数6・総原価600、Bは数量2・欠品0・在庫数6・総原価600）の結合計画承認画面を開く
2. 「却下」を押す（却下理由の入力欄は確認モーダルの外にあるため、モーダルを「キャンセル」で閉じてから入力する）
3. 却下理由に半角英字 A を 65536 文字入力し、もう一度「却下」を押して、確認モーダルの「却下する」を押す
4. 画面の結果と、在庫結合のステータス・却下理由・結合元の在庫と総原価・履歴を確認する（E2E は同じ内容をデータベースで確認した）

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M04-13-065。E2E のテストID IT-M04-13-073）は「在庫結合のステータス、却下理由、在庫、総原価および履歴が更新されないこと」。
- 設計書の画面項目 8-1 却下理由は「全角・半角・最大 65535byte・却下処理をおこなう場合は必須」。
- したがって、65535バイトを超える却下理由は入力エラーになり、却下されない（ステータスは結合承認待ちのまま、却下理由・結合元の在庫・総原価・履歴は変わらない）。

# 現在の挙動【必須】
- 65536文字の却下理由でも、確認なしで却下される。画面に「却下しました。」が出て、ステータスは「却下」になり、却下理由には入力した A が並ぶ文字列が保存される（キャプチャ）。
- 却下の処理が進み、結合元の在庫が戻る（A の在庫数 6→9、B の在庫数 6→8。総原価も A 900・B 800）。ステータス変更履歴は3件から4件、在庫変動履歴も A・B とも増える（実施は 2026-11-13、開発環境）。
- 却下処理の入力確認は、却下理由が空でないことだけ。長さの確認は無く、却下理由を保存する欄にも文字数の上限が無い。

ec-cube-enterprise 却下の入力確認（却下理由が空かどうかだけを確かめる）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinApprovalSubmitAction.php:60-68`
```php
        if ($input->approvalMode === 'reject') {
            if ($input->rejectedMemo === '') {
                return [
                    'route' => 'admin_stock_join_approval',
                    'params' => ['id' => $id],
                    'errorMessage' => 'admin.stock.join.approval_reject_reason_required',
                ];
            }
            if ($this->mtbStockSplitJoinStatusRepository->find(MtbStockSplitJoinStatus::REJECTED) === null) {
```

ec-cube-enterprise 却下理由の保存欄（文字数の上限が無い）: `ec-cube-enterprise/src/Eccube/Entity/DtbStockSplitJoin.php:92-93`
```php
    #[ORM\Column(name: 'rejected_memo', type: Types::TEXT, nullable: true, options: ['comment' => '却下メモ'])]
    private ?string $rejectedMemo = null;
```

- ベース実装には在庫分割結合の機能が無く、比べる実装は無い（現行に該当なし。新規の機能）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）。

キャプチャ:
![IT-M04-13-065_6.png][IT-M04-13-065_6.png]

# 根拠
- 設計：
  - 8-1 却下理由（全角・半角、最大 65535byte、却下処理では必須）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:5055`
- ec-cube-enterprise：
  - 却下の入力確認（空の確認だけ）: `ec-cube-enterprise/src/Eccube/Service/Admin/Stock/StockJoinApprovalSubmitAction.php:60-68`
  - 却下理由の保存欄: `ec-cube-enterprise/src/Eccube/Entity/DtbStockSplitJoin.php:92-93`
- ベース実装：
  - 在庫分割結合は現行に該当なし（新規）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M04-13-065（E2E のテストID IT-M04-13-073）。E2E（Playwright）で開発環境にて実施（2026-11-13）。
- 同じ画面の過去の課題：ECCUBE_HARERUYA-2015（完了。却下理由の必須チェックは実装済みで、65535バイトの上限チェックは明示的には無いが TEXT 型のため実質許容される、と備考にある）。上限の確認は直されないまま完了した。
- 直し方の案：却下の入力確認に、却下理由が 65535 バイトを超える場合のエラーを足す（在庫分割の却下も同じ設計書の定め。分割の側は確かめていない）。


---

## ECCUBE_HARERUYA-4108（未対応）【実装乖離】在庫管理_在庫分割結合検索一覧(検索・結果)_分割元・結合先商品の欄が、商品名だけでなく「商品名 [状態]」（例: 「…-001 [ニアミント]」）の形で表示される
- 結んだ不合格: IT-M04-13-070（cases/ IT-M04-13-080）、IT-M04-13-071（cases/ IT-M04-13-081）
- 作成日: 2026-11-13・更新日: 2026-12-07

# 基本情報【必須】
分類：在庫管理
機能：在庫分割結合一覧（検索・結果）（M04-12）
課題カテゴリ：不具合_在庫管理機能
課題：【実装乖離】在庫管理_在庫分割結合検索一覧(検索・結果)_分割元・結合先商品の欄が、商品名だけでなく「商品名 [状態]」（例: 「…-001 [ニアミント]」）の形で表示される
設計書：0202_基本設計仕様書(在庫管理機能).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、試験支店所属の在庫管理担当者（M04-13連携作業者）でログインし、在庫管理＞在庫一覧で、店舗を試験支店、在庫区分を EC-CUBE、商品コードを M0413L-SRC-001（商品名「M04-13連携分割元-001」・在庫数10。E2E では実行ごとの印を付けた商品コード）にして検索し、その行を選ぶ
2. 「在庫分割登録」を押し、分割数に 4 を入力して「登録」を押す。登録した日付を控える
3. 在庫管理＞在庫分割結合一覧を開き、検索対象は初期値の「分割元・結合先」のまま、商品コードに M0413L-SRC-001 を入れて「検索」を押す
4. 検索結果の1行の「分割元・結合先商品」の欄を見る
5. 在庫結合でも同じ確認をする。M0413L-DST-002（商品名「M04-13連携結合先-002」）の在庫結合登録で結合数に 3 を入力して登録し、商品コード M0413L-DST-002 で検索して、同じ欄を見る（項目表 IT-M04-13-071。E2E の IT-M04-13-081）

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M04-13-070。E2E のテストID IT-M04-13-080）は、一覧に M0413L-SRC-001 を分割元とする行がちょうど1件あり、「タイプが『在庫分割』（右矢印）、店舗、在庫区分 EC-CUBE、分割元商品名が『M04-13連携分割元-001』、分割元点数が4、ステータスが『新規登録』、登録者、登録日が手順で控えた日付」であること。
- 設計書の一覧の画面項目 5-5「分割元 / 結合先商品名」は、在庫分割結合登録編集の分割元商品名・結合先商品名（識別ID 2-1）を表示する、と定める。状態は在庫の別の項目（在庫編集の識別ID 1-7「状態」）で、商品名の項目には含まれない。
- したがって、この欄には商品名だけが表示される（「M04-13連携分割元-001」）。

# 現在の挙動【必須】
- 検索結果は1件（分割元 M0413L-SRC-001、ID 642）。右矢印、店舗、在庫区分、点数「4点」、ステータス「新規登録」、登録者、登録日は期待どおり。「分割元・結合先商品」の欄は「M04-13連携分割元-001 [ニアミント]」と、商品名の後ろに状態が角括弧付きで付く（キャプチャ）。在庫結合の行も同様で、結合先商品名が「M04-13連携結合先-002 [ニアミント]」になる（実施は 2026-11-13、開発環境）。
- 一覧は、商品名に規格名を足し、さらに状態があれば「 [状態]」を付けて表示する作りになっている。
- この件のほかに、同じケースはタイプの欄も「在庫分割」「在庫結合」でなく「分割」「結合」と表示され、期待結果と食い違う。これは別の既存の課題（ECCUBE_HARERUYA-3823）が一覧のタイプの表示も対象にしているため、この課題では扱わない。

ec-cube-enterprise 一覧の商品名の組み立て（商品名に規格名を足し、状態があれば「 [状態]」を付ける）: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_split_join_index.twig:335-343`
```twig
                                        {% set productName = StockSplitJoin.productStock.productClass.product.name|default('') %}
                                        {% if StockSplitJoin.productStock.productClass.classCategory1 %}
                                            {% set productName = productName ~ ' - ' ~ StockSplitJoin.productStock.productClass.classCategory1.name %}
                                        {% endif %}
                                        {% if StockSplitJoin.productStock.productClass.classCategory2 %}
                                            {% set productName = productName ~ ' - ' ~ StockSplitJoin.productStock.productClass.classCategory2.name %}
                                        {% endif %}
                                        {% set _cond = StockSplitJoin.productStock.productClass.cardConditionNameJp %}
                                        {% if _cond %}{% set productName = productName ~ ' [' ~ _cond ~ ']' %}{% endif %}
```

ec-cube-enterprise 一覧の「分割元・結合先商品」の欄に、組み立てた名前をそのまま出す: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_split_join_index.twig:379`
```twig
                                            <td class="align-middle">{{ productName|default('—') }}</td>
```

- ベース実装には在庫分割結合の機能が無く、比べる実装は無い（現行に該当なし。新規の機能）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）。

キャプチャ:
![IT-M04-13-070_8.png][IT-M04-13-070_8.png]

# 根拠
- 設計：
  - 一覧の画面項目 5-5 分割元 / 結合先商品名（在庫分割結合登録編集の識別ID 2-1 の商品名を表示）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:4019`
  - 状態は別の項目（識別ID 1-7 状態）: `hareruya-design-docs/excel_to_html/output/0202_基本設計仕様書(在庫管理機能).html:1740`
- ec-cube-enterprise：
  - 一覧の商品名に状態を付ける組み立てと表示: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_split_join_index.twig:335-343`、`ec-cube-enterprise/src/Eccube/Resource/template/admin/Stock/stock_split_join_index.twig:379`
- ベース実装：
  - 在庫分割結合は現行に該当なし（新規）。探した範囲: pf-eccube3・pf-api・pf-article・ec-cube・deck-api・deck-builder の app・src の PHP・twig・設定を、StockSplitJoin・stock_split_join・在庫分割・在庫結合で検索（該当なし）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M04-13-070（E2E のテストID IT-M04-13-080）・IT-M04-13-071（E2E の IT-M04-13-081）。E2E（Playwright）で開発環境にて実施（2026-11-13）。分割（070）と結合（071）の同じ原因の2件をまとめた。
- 同じケースのタイプ表示の課題：ECCUBE_HARERUYA-3823（未対応。タイプ列が「在庫分割／在庫結合」でなく「分割／結合」で、一覧の検索結果のタイプ列も対象）。設計書の中では、一覧の画面イメージが「分割」「結合」、項目定義が「処理タイプ」の表示（在庫分割・在庫結合）で食い違う点が残る。
- 直し方の案：一覧の商品名の欄を商品名（規格名を含む）だけにする。状態も一覧に出したいなら、設計書に項目（列）を足す。

