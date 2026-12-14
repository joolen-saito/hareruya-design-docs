# {FID} の強化テストのケースの直し（{ROUND}巡目の指摘・前提条件の検査）

リポジトリ: `/home/y-saito/Developments/hareruya-design-docs/`。パスはここからの相対。出力はすべて日本語で書く。
あなたは {FID} の強化テストのケース（`integration_test/casegen/kyouka/bugrate_1st/cases/{FID}_kb_*.tsv`）の著者である。**git の変更操作（add・commit など）をしない。**
書いたときの依頼文は `integration_test/casegen/kyouka/bugrate_1st/prompts/{FID}.md`。決まり（「作らないもの」の表・ケースの書き方・前提条件）はそこにある。先に読み直す。

## 直すもの

1. codex のレビューの指摘: `integration_test/casegen/kyouka/bugrate_1st/review/{FID}_R{ROUND}_findings.md`（無ければ指摘なし）
2. 前提条件の検査の不合格: `integration_test/casegen/kyouka/bugrate_1st/review/{FID}_gate.txt`（無ければ不合格なし）
   - G5「識別子 X が他のケース専用シードと重なる」「他ケースの専用データ X を使っている」: ケース専用データの識別子（英数字とハイフンの連なり）を、**機能番号とケース番号を入れた、全機能で一意の語**に直す。あるケースのケース専用シードの識別子を、別のケースの事前準備・手順・期待結果に書かない（1つのデータを複数のケースで使うなら、そのシードは `共有可` にして、どのケースも状態を変えないものにする。状態を変えるなら、ケースごとに別のデータにする）。直したら `grep -rF '<新しい語>' integration_test/casegen/cases/ integration_test/casegen/kyouka/bugrate_1st/cases/` で他と重ならないことを確かめる。
{EXTRA}

## 指摘の捌き方

- **そのまま反映しない。** 1件ずつ設計書（`integration_test/casegen/kyouka/bugrate_1st/units/{FID}/design.txt`）で確かめてから直す。レビュアーも誤る。
- 「期待結果の誤り」「設計書に無い期待」「根拠の誤り」は、確かめて事実なら必ず直す。
- 「作らないものに当たる」は、依頼文の「作らないもの」の表に照らして当たるなら、そのケースを外し（ケースの行を消し、使っていたケース専用シードも消す）、項目の扱いを「ケースにしない」に変えて理由を書く。外したテストIDは欠番のまま残してよい（番号を詰めない）。
- 「ケースにできる」「確認済みでない」は、設計書から期待結果が一意に決まり、作らないものにも当たらないなら、ケースを足すか扱いを直す。足すケースのテストIDは、いまの最大の番号の続き。
- 直した・外したことで、項目・ケース・シード・仕分けの4ファイルが食い違わないようにする。

## 出力

- 4つのファイル（`{FID}_kb_items.tsv`・`_kb_test_cases.tsv`・`_kb_seed_data.tsv`・`_kb_dispositions.tsv`）を直す。
- 処置の記録 `integration_test/casegen/kyouka/bugrate_1st/review/{FID}_R{ROUND}_dispositions.tsv`（タブ区切り・4列 `指摘	処置	理由	直したテストID`。処置は 採用／一部採用／却下。G5 の直しは指摘欄に `G5` と書く）。指摘ごとに1行。
- 最後に `python3 integration_test/casegen/kyouka/bugrate_1st/verify_kb.py {FID}` を流し、合格するまで直す。ほかの検査は流さない。
- ファイルの書き込みを拒否されたときは、回避せず、書くはずだった本文を返答に載せる。

## 返答

4行以内。指摘の数と 採用／一部採用／却下 の数、ケースの増減（いまの件数）、verify の結果、却下の主な理由。
