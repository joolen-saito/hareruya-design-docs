# M11-01 メンバー管理一覧 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4355（処理済み）【実装乖離】システム設定_メンバー管理一覧_編集可能店舗を設定したメンバーを削除すると「関連するデータがあるため…削除できませんでした」になり、削除できない
- 結んだ不合格: IT-M11-01-018（cases/ IT-M11-01-018）、IT-M11-01-019（cases/ IT-M11-01-019）、IT-M11-01-020（cases/ IT-M11-01-020）、IT-M11-01-021（cases/ IT-M11-01-021）、IT-M11-01-031（cases/ IT-M11-01-040）
- 作成日: 2026-11-20・更新日: 2026-11-26

# 基本情報【必須】
分類：システム設定
機能：メンバー管理一覧（M11-01）
課題カテゴリ：不具合_システム設定
課題：【実装乖離】システム設定_メンバー管理一覧_編集可能店舗を設定したメンバーを削除すると「関連するデータがあるため…削除できませんでした」になり、削除できない
設計書：0201_基本設計仕様書(システム設定).xlsx

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面で、設定＞システム設定＞メンバー管理を開く
2. 「新規登録」で、編集可能店舗に店舗を1つ以上選んだメンバーを登録する（ほかのデータからは使われていないメンバー）
3. メンバー管理一覧で、登録したメンバーの行の削除アイコン（×）を押す
4. 確認のモーダルで削除を実行する

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-M11-01-031。E2E のテストID IT-M11-01-040）は、メンバー管理一覧画面が再表示され、外部参照の無い「大阪システム担当-040」が削除済みになり（表示順は削除前の値でなくなる）、ほかのメンバーの表示順と所属・権限・稼働の各マスタが変わらないこと。
- 設計書（0201 メンバー管理一覧 の業務ロジック「削除」）は、削除は対象メンバーを削除済みにし、削除対象より大きい表示順の全行を1つ繰り下げるとする。表示メッセージ M11-01-MSG-010「削除しました」は削除が完了したとき、M11-01-MSG-011「関連するデータがあるため「%name%」を削除できませんでした」は、削除しようとしたメンバーが関連データで使用されているときに出す。
- 編集可能店舗は、このリプレースで追加したメンバーの設定項目（設計書 機能仕様「項目の追加」識別ID 1-9「編集可能店舗」）で、ほかのデータがメンバーを使っている「関連データ」ではない。

# 現在の挙動【必須】
- 削除を実行すると「関連するデータがあるため「大阪システム担当-040-MWO7T5WQ」を削除できませんでした」と出て、メンバーは削除されない（2026-11-20 09:08 開発環境）。
- このメンバーを参照しているのは、本人の編集可能店舗の行（試験支店）だけだった（開発環境の DB を読んで確かめた。ほかの参照は0件）。
- 同じ理由で、項目表 IT-M11-01-001・002・003（E2E 同じ番号）の事前準備も止まった（「削除済みメンバー」を一覧の削除で作れず、「関連するデータがあるため…削除できませんでした」）。
- 新しいアプリの削除は、メンバーの行そのものを消す。メンバーと編集可能店舗のつながりに、削除に合わせて消す指定が無いので、編集可能店舗が1つでもあると、外部キーの制約で削除に失敗し、関連データのメッセージになる。編集可能店舗は必須ではないので、選んでいないメンバーは削除できる。

ec-cube-enterprise 削除は行を消す（編集可能店舗の行は消さない）: `ec-cube-enterprise/src/Eccube/Repository/MemberRepository.php:117-136`
```php
    public function delete($Member): void
    {
        $this->createQueryBuilder('m')
            ->update()
            ->set('m.sort_no', 'm.sort_no - 1')
            ->where('m.sort_no > :sort_no')
            ->setParameter('sort_no', $Member->getSortNo())
            ->getQuery()
            ->execute();

        $em = $this->getEntityManager();

        // ログインしたメンバーの外部参照制約を解除する
        // https://github.com/EC-CUBE/ec-cube/issues/5119
        $Member->setCreator();
        $em->flush();

        $em->remove($Member);
        $em->flush();
    }
```

ec-cube-enterprise メンバーと編集可能店舗のつながり（削除に合わせて消す指定なし）: `ec-cube-enterprise/src/Eccube/Entity/Member.php:182-183`
```php
        #[ORM\OneToMany(targetEntity: MemberBaseInfo::class, mappedBy: 'Member')]
        private Collection $MemberBaseInfos;
```

ec-cube-enterprise 外部キーの制約で失敗すると、関連データのメッセージを出す: `ec-cube-enterprise/src/Eccube/Controller/Admin/Setting/System/MemberController.php:336-354`
```php
        try {
            $this->memberRepository->delete($Member);
            ...
        } catch (ForeignKeyConstraintViolationException) {
            log_info('メンバー削除エラー', [$Member->getId()]);

            $message = trans('admin.common.delete_error_foreign_key', ['%name%' => $Member->getName()]);
            $this->addError($message, 'admin');
```

- ベース実装（pf-eccube3）の削除は、行を消さずに削除の印を立てて表示順を0にする（設計書の「削除済みにする」と同じ）。編集可能店舗の項目は、現行には無い（このリプレースで追加）。

pf-eccube3 削除は削除の印を立てる: `pf-eccube3/src/Eccube/Repository/MemberRepository.php:240-258`
```php
    public function delete(\Eccube\Entity\Member $Member)
    {
        ...
            $Member
                ->setDelFlg(Constant::ENABLED)
                ->setRank(0);

            $em->persist($Member);
            $em->flush();
```


キャプチャ:
![IT-M11-01-031_4.png][IT-M11-01-031_4.png]

# 根拠
- 設計: 0201_基本設計仕様書(システム設定) M11-01 メンバー管理一覧 業務ロジック「削除」（現行仕様の節）、表示メッセージ M11-01-MSG-010・011。メンバー管理 機能仕様「項目の追加」識別ID 1-9「編集可能店舗」（Excel 由来）
- ec-cube-enterprise: `src/Eccube/Repository/MemberRepository.php:117-136`、`src/Eccube/Entity/Member.php:182-183`、`src/Eccube/Controller/Admin/Setting/System/MemberController.php:336-354`
- ベース実装: pf-eccube3 `src/Eccube/Repository/MemberRepository.php:240-258`（編集可能店舗は現行に該当なし）

# 関連
- 同じ原因で事前準備が止まった項目表のケース: IT-M11-01-001・IT-M11-01-002・IT-M11-01-003
- ECCUBE_HARERUYA-2541（メンバー管理一覧の削除で存在しないIDのときの件・完了。別の内容）


---

## ECCUBE_HARERUYA-5096（処理済み）【実装乖離】システム設定_メンバー管理_権限グループの選択肢に「ゲスト」「顧客」が出ず、ゲスト権限・顧客権限を選んで登録したときの入力の誤り（M11-01-MSG-014・015）を確かめられない（設計は「選択肢:登録されている全権限」）
- 結んだ不合格: IT-M11-01-027（cases/ IT-M11-01-036）、IT-M11-01-028（cases/ IT-M11-01-037）、IT-M11-01-029（cases/ IT-M11-01-038）、IT-M11-01-030（cases/ IT-M11-01-039）
- 作成日: 2026-12-07・更新日: 2026-12-11

# 基本情報【必須】
分類：システム設定
機能：メンバー管理一覧・メンバー管理（M11-01・M11-02）
課題カテゴリ：不具合_システム設定
課題：【実装乖離】システム設定_メンバー管理_権限グループの選択肢に「ゲスト」「顧客」が出ず、ゲスト権限・顧客権限を選んで登録したときの入力の誤り（M11-01-MSG-014・015）を確かめられない（設計は「選択肢:登録されている全権限」）
設計書：0201_基本設計仕様書(システム設定).xlsx（メンバー管理）

# 再現手順【必須】
1. 開発環境（https://replace-dev.hareruyamtg.com:8443）の管理画面に、システム管理者の権限のメンバーでログインする
2. 設定＞システム設定＞メンバー管理を開き、「新規登録」を押す
3. 権限の選択肢を開く

# 期待される挙動【必須】
- 設計書の画面項目定義（メンバー管理 1-8 権限）は「単一選択(セレクトボックス)・必須・選択肢:登録されている全権限」とする。
- 設計書の表示メッセージは、M11-01-MSG-014「権限にゲスト権限を選択して登録したとき」（form_error.authority_guest）と M11-01-MSG-015「権限に顧客権限を選択して登録したとき」（form_error.authority_customer）に入力項目の直下へ誤りを出し、編集画面に遷移するとする。
- 項目表 IT-M11-01-027・028（E2E の IT-M11-01-036・037）は、権限に「ゲスト権限」「顧客権限」を選んで登録するとメンバーが登録されないこと、IT-M11-01-029・030（E2E の IT-M11-01-038・039）は、メンバーの編集画面に留まり権限グループの入力の誤りが出ることを期待する。

# 現在の挙動【必須】
- 手順3の権限の選択肢は「システム管理者・モールオーナー・モールオペレーター・店舗オーナー・店舗オペレーター・テスト」などで、「ゲスト」「顧客」が無い（2026-12-07 開発環境）。そのため4件とも手順3で権限を選べず、期待結果を確かめられなかった。
- 開発環境の権限のマスタには「顧客」「ゲスト」があるが、どちらも表示対象でない設定になっている。新アプリの権限グループの選択肢は表示対象の権限だけに絞る。誤りのメッセージ（form_error.authority_guest・authority_customer）の検証は残っているが、画面からはその権限を選べない。
- ECCUBE_HARERUYA-2195（完了）は選択肢が「登録されている全権限」になっていない件で、ログイン中のメンバーの権限より上位の権限を出さない絞り込みは外れたが、表示対象の権限だけに絞る条件は残っている。
- ベース実装（pf-eccube3）の権限の選択肢は絞り込みが無く、登録されている全権限を出す。

ec-cube-enterprise 権限グループの選択肢（表示対象の権限だけ）と、ゲスト・顧客を拒む検証: `ec-cube-enterprise/src/Eccube/Form/Type/Admin/MemberType.php:105-124`
```php
            ->add('Authority', EntityType::class, [
                'class' => Authority::class,
                'expanded' => false,
                'multiple' => false,
                'placeholder' => 'admin.common.select',
                'constraints' => [
                    new NotBlank(),
                    new NotEqualTo([
                        'value' => $this->authorityRepository->find(Authority::GUEST_ID),
                        'message' => 'form_error.authority_guest',
                    ]),
                    new NotEqualTo([
                        'value' => $this->authorityRepository->find(Authority::CUSTOMER_ID),
                        'message' => 'form_error.authority_customer',
                    ]),
                ],
                'query_builder' => fn ($er) => $er->createQueryBuilder('a')
                    ->andWhere('a.isViewable = true')
                    ->orderBy('a.sort_no', 'ASC'),
            ])
```

ベース実装（pf-eccube3）の権限の選択肢（絞り込み無し）: `pf-eccube3/src/Eccube/Form/Type/Admin/MemberType.php:90-99`
```php
            ->add('Authority', 'entity', array(
                'label' => '権限',
                'class' => 'Eccube\Entity\Master\Authority',
                'expanded' => false,
                'multiple' => false,
                'empty_value' => 'form.empty_value',
                'constraints' => array(
                    new Assert\NotBlank(),
                ),
            ))
```


キャプチャ:
![IT-M11-01-029_4.png][IT-M11-01-029_4.png]

# 根拠
- 設計: 0201_基本設計仕様書(システム設定) メンバー管理 画面項目定義 1-8 権限「選択肢:登録されている全権限」（Excel 由来）、表示メッセージ M11-01-MSG-014・015
- ec-cube-enterprise: src/Eccube/Form/Type/Admin/MemberType.php:105-124
- ベース実装: pf-eccube3/src/Eccube/Form/Type/Admin/MemberType.php:90-99

# 関連
- ECCUBE_HARERUYA-2195（権限グループの選択肢が「登録されている全権限」になっていない・完了）

