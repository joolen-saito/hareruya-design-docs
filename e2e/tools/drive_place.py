#!/usr/bin/env python3
"""drive_export.py が作った画像の写しを、Drive「エビデンス」へ置く。マイドライブ直下へ落ちるのを防ぎ、落ちたら自動で戻す。
  python3 tools/drive_place.py <写しのフォルダ> <エビデンスの実体の場所> <マイドライブ> [--only 機能ID,...] [--wait 秒]

手順（2026-11-24）:
 1. 先に機能フォルダだけ作り、同期が認識するまで待つ（フォルダを作った直後にファイルを書くと直下へ落ちる、という見立て）
 2. 機能ごとに、まとまり（既定40枚）ずつコピーし、まとまりのたびに少し待つ（一度に大量に書かない）
 3. 置いたあと、マイドライブ直下の「IT-…_<連番>.png」を探し、あるべき機能フォルダへ移す（移すのはこの名前の画像だけ）
 4. 足りないファイルを置き直し、結果（置いた・置き直した・直下から戻した・まだ残るごみ）を出す
 置き換えは「そのケースの古い画像を消してから置く」。ほかのファイルは触らない。
"""
import argparse, glob, os, re, shutil, sys, time

PAT = re.compile(r"^(IT-([A-Z]\d{2}-\d{2})-\d{3})(?:_NG)?_\d+\.png$")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src"); ap.add_argument("dst"); ap.add_argument("root")
    ap.add_argument("--only", default=""); ap.add_argument("--wait", type=int, default=60)
    ap.add_argument("--chunk", type=int, default=40); ap.add_argument("--pause", type=int, default=5)
    a = ap.parse_args()
    feats = sorted(f for f in os.listdir(a.src) if os.path.isdir(os.path.join(a.src, f)))
    if a.only: feats = [f for f in feats if f in a.only.split(",")]
    # 1. フォルダを先に作って待つ
    for f in feats: os.makedirs(os.path.join(a.dst, f), exist_ok=True)
    print(f"機能フォルダ {len(feats)} 個を作った。同期を {a.wait} 秒待つ"); sys.stdout.flush(); time.sleep(a.wait)
    placed = 0
    for f in feats:  # 2. まとまりごとにコピー
        files = sorted(os.listdir(os.path.join(a.src, f)))
        ids = {PAT.match(x).group(1) for x in files if PAT.match(x)}
        for i in ids:
            for old in glob.glob(os.path.join(a.dst, f, f"{i}_*.png")): os.remove(old)
        for k in range(0, len(files), a.chunk):
            for x in files[k:k + a.chunk]:
                shutil.copyfile(os.path.join(a.src, f, x), os.path.join(a.dst, f, x)); placed += 1
            time.sleep(a.pause)
    print(f"置いた {placed}"); sys.stdout.flush(); time.sleep(a.wait)
    # 3. 直下に落ちた画像を戻す（名前が合うものだけ）
    back = 0
    for x in os.listdir(a.root):
        m = PAT.match(x)
        if not m: continue
        fd = os.path.join(a.dst, m.group(2))
        os.makedirs(fd, exist_ok=True)
        if os.path.exists(os.path.join(fd, x)): os.remove(os.path.join(a.root, x))  # 同じものが既にある（直下のは重複）
        else: shutil.move(os.path.join(a.root, x), os.path.join(fd, x))
        back += 1
    # 4. 足りないものを置き直す
    redo = 0
    for f in feats:
        have = set(os.listdir(os.path.join(a.dst, f)))
        for x in os.listdir(os.path.join(a.src, f)):
            if x not in have: shutil.copyfile(os.path.join(a.src, f, x), os.path.join(a.dst, f, x)); redo += 1
    left = [x for x in os.listdir(a.root) if PAT.match(x)]
    print(f"直下から戻した {back}／足りなくて置き直した {redo}／直下にまだ残る {len(left)}")
    return 1 if left else 0


if __name__ == "__main__":
    sys.exit(main())
