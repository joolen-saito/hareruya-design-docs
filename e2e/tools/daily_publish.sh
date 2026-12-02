#!/usr/bin/env bash
# 毎日18時: 項目表（Drive のショートカット先）と Drive「エビデンス」へ、その時点の E2E の結果を反映する（依頼者 2026-11-19）。
# 手順: 最新を取り直す → 栗野さんの行だけ書く（人の記入は上書きしない）→ 書く直前にもう一度取り直して変わっていなければ cp で上書き（mv は不可）→ 画像を置く。
set -euo pipefail
cd "$(dirname "$0")/.."
SH="$HOME/Library/CloudStorage/GoogleDrive-ko-kurino@joolen.com/マイドライブ/結合試験項目表.xlsx"
# ショートカット経由で置くと、同期の最中にマイドライブ直下へ落ちることがある（2026-11-19）ので、実体の場所へ置く
ED=$(python3 -c "import os;print(os.path.realpath(os.path.expanduser('~/Library/CloudStorage/GoogleDrive-ko-kurino@joolen.com/マイドライブ/エビデンス')))")
W=.runs/daily_publish/$(date +%Y%m%d); rm -rf "$W"; mkdir -p "$W"; PY=/opt/homebrew/bin/python3.14
export E2E_SHEET_WRITER=栗野
python3 - > $W/all_ids.txt <<'P'
import glob,json
for p in glob.glob("evidence_dev/*/IT-*/result.json"):
    try:r=json.load(open(p))
    except Exception:continue
    if r.get("結果") in("合格","不合格"): print(r.get("一覧のテストID") or r["テストID"])
P
cp "$SH" $W/src.xlsx
$PY tools/sheet_update.py $W/src.xlsx --only $W/all_ids.txt --dev-evidence evidence_dev --out $W/upd --no-xlsx 2>&1 | grep -E "書き込む行|人の記入" | tee $W/summary.txt
python3 tools/sheet_patch.py $W/src.xlsx $W/upd/直接更新用.tsv $W/new.xlsx | tail -1
cp "$SH" $W/check.xlsx; cmp -s $W/src.xlsx $W/check.xlsx || { echo "書く間に項目表が変わったので書かない（もう一度流す）"; exit 2; }
cp $W/new.xlsx "$SH"; echo "項目表を書いた"
# Playwright実装不可（config/sheet_not_runnable.tsv の栗野さんの受け持ち分）を K・L に書く（2026-11-30）。I・K が空の行だけ
cp "$SH" $W/src2.xlsx
$PY tools/sheet_unimpl_update.py $W/src2.xlsx $W/unimpl.tsv 2>&1 | grep -v -i warn | tail -1
if [ "$(wc -l < $W/unimpl.tsv)" -gt 1 ]; then
  python3 tools/sheet_patch.py $W/src2.xlsx $W/unimpl.tsv $W/new2.xlsx | tail -1
  cp "$SH" $W/check2.xlsx; cmp -s $W/src2.xlsx $W/check2.xlsx || { echo "実装不可を書く間に項目表が変わったので書かない"; exit 2; }
  cp $W/new2.xlsx "$SH"; echo "項目表に実装不可を書いた"
fi
{ cut -f2 $W/upd/直接更新用.tsv | grep ^IT- || true; awk -F'\t' '$3=="栗野"{print $2}' $W/upd/人の記入あり.tsv; } | sort -u > $W/my_ids.txt
if [ -f .runs/NO_DRIVE_EVIDENCE ]; then  # Drive へは置かない（同期が直下へ落とす）。手でアップロードする日付ごとのフォルダを作る（依頼者 2026-11-24）
  echo "エビデンスの Drive への自動配置は止めている（.runs/NO_DRIVE_EVIDENCE）。アップロード待ちのフォルダを作る"
  python3 tools/evidence_daily_folder.py --ids $W/my_ids.txt; exit 0
fi
python3 tools/drive_export.py --ids $W/my_ids.txt --since 2026-11-01T00:00 --out "$PWD/$W/E2Eエビデンス_$(date +%m-%d)" | tail -2
python3 - "$W/E2Eエビデンス_$(date +%m-%d)" "$ED" <<'P'
import os,re,shutil,glob,sys
src,dst=sys.argv[1:];n=0
for f in sorted(os.listdir(src)):
    os.makedirs(f"{dst}/{f}",exist_ok=True)
    for i in {re.match(r"(IT-[A-Z]\d{2}-\d{2}-\d{3})_",x).group(1) for x in os.listdir(f"{src}/{f}")}:
        for old in glob.glob(f"{dst}/{f}/{i}_*.png"): os.remove(old)
    for x in os.listdir(f"{src}/{f}"): shutil.copyfile(f"{src}/{f}/{x}",f"{dst}/{f}/{x}"); n+=1
print("画像を置いた",n)
P

# 置いたあとの確認: 足りないファイルを置き直し、マイドライブ直下に落ちたごみを知らせる
sleep 120
python3 - "$W/E2Eエビデンス_$(date +%m-%d)" "$ED" <<'P'
import os,sys,shutil
s,d=sys.argv[1:];n=0
for f in os.listdir(s):
    os.makedirs(f"{d}/{f}",exist_ok=True); have=set(os.listdir(f"{d}/{f}"))
    for x in os.listdir(f"{s}/{f}"):
        if x not in have: shutil.copyfile(f"{s}/{f}/{x}",f"{d}/{f}/{x}"); n+=1
print("足りなくて置き直した",n)
P
ls "$HOME/Library/CloudStorage/GoogleDrive-ko-kurino@joolen.com/マイドライブ" | grep -E '^[FM][0-9]{2}-|^IT-' | head -3 | sed 's/^/マイドライブ直下にごみ: /' || true
