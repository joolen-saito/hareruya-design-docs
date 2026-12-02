#!/usr/bin/env python3
"""Drive へ手でアップロードするための、日付ごとのフォルダを作る（依頼者 2026-11-24。Drive デスクトップがショートカット先への書き込みを直下へ落とすため、置くのは手動）。
  python3 tools/evidence_daily_folder.py --ids <テストIDのファイル> [--date MM-DD]
出力: ~/Downloads/E2Eエビデンス_アップロード待ち/<MM-DD>/<機能ID>/<一覧のテストID>_<連番>.png（不合格は _NG_）
- 初回（台帳 .runs/evidence_folders/manifest.json が無いとき）は、Drive に無い・内容が違う画像を全部、その日のフォルダ「<MM-DD>_初回」へ入れる。
- 2回目以降は、Drive にも前のフォルダにも無い（または内容が変わった）画像だけを、その日のフォルダへ入れる。
  前の日のフォルダはアップロード済みかどうかに関係なく触らない（アップロード待ちのものはその日のフォルダに残る）。
- すでに Drive にそのケース（IT-…-nnn）の画像がある場合は、内容が違うなら Drive の古いものを差し替える必要があるので、
  日付のフォルダではなく「エビデンス（更新必要）」フォルダへ、そのケースの画像を全部入れる（日付をまたいで貯める。上げたら消す）。
  更新必要へ入れ済みのケースは、内容が変わったときだけ入れ直す（古いファイルは消す）。
- 中身が同じ画像は何度でも数え直さない（内容のハッシュで照合）。Drive は読むだけ。"""
import argparse, datetime, hashlib, json, os, shutil, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRIVE = os.path.realpath(os.path.expanduser("~/Library/CloudStorage/GoogleDrive-ko-kurino@joolen.com/マイドライブ/エビデンス"))
OUTROOT = os.path.expanduser("~/Downloads/E2Eエビデンス_アップロード待ち")
MAN = os.path.join(ROOT, ".runs", "evidence_folders", "manifest.json")
h = lambda p: hashlib.sha1(open(p, "rb").read()).hexdigest()
def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--ids", required=True); ap.add_argument("--date", default=datetime.date.today().strftime("%m-%d")); a = ap.parse_args()
    os.makedirs(os.path.dirname(MAN), exist_ok=True)
    man = json.load(open(MAN)) if os.path.exists(MAN) else None
    first = man is None; man = man or {}
    tmp = os.path.join(ROOT, ".runs", "evidence_folders", "E2Eエビデンス_tmp")
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "drive_export.py"), "--ids", a.ids, "--since", "2026-11-01T00:00", "--out", tmp], check=True, capture_output=True)
    name = a.date + ("_初回" if first else ""); out = os.path.join(OUTROOT, name)
    UPD = os.path.join(OUTROOT, "エビデンス（更新必要）")
    n = nu = same_drive = same_prev = 0
    cid = lambda x: x.split("_")[0]
    for fid in sorted(os.listdir(tmp)):
        dd = os.path.join(DRIVE, fid); dfiles = os.listdir(dd) if os.path.isdir(dd) else []
        cases = {}
        for x in sorted(os.listdir(os.path.join(tmp, fid))): cases.setdefault(cid(x), []).append(x)
        for c, xs in cases.items():
            hv = {x: h(os.path.join(tmp, fid, x)) for x in xs}
            dpng = [y for y in dfiles if cid(y) == c and y.endswith(".png")]
            if dpng:  # Drive に既にあるケース
                xp = [x for x in xs if x.endswith(".png")]; xo = [x for x in xs if not x.endswith(".png")]  # 画像以外（ダウンロードしたCSVなど）は画像の照合から外す
                if sorted(dpng) == sorted(xp) and all(h(os.path.join(dd, x)) == hv[x] for x in xp):
                    same_drive += len(xp)
                    for x in xo:  # CSV だけ Drive に無いなら、日付のフォルダへ入れる
                        if x in dfiles or man.get(f"{fid}/{x}") == hv[x]: same_prev += 1; continue
                        os.makedirs(os.path.join(out, fid), exist_ok=True); shutil.copyfile(os.path.join(tmp, fid, x), os.path.join(out, fid, x)); man[f"{fid}/{x}"] = hv[x]; n += 1
                    continue
                if all(man.get(f"更新/{fid}/{x}") == hv[x] for x in xs) and len(xs) == len([k for k in man if k.startswith(f"更新/{fid}/{c}_")]): same_prev += len(xs); continue
                for k in [k for k in man if k.startswith(f"更新/{fid}/{c}_")]:  # 古い入れ済みを消す
                    try: os.remove(os.path.join(UPD, k[3:]))
                    except OSError: pass
                    del man[k]
                os.makedirs(os.path.join(UPD, fid), exist_ok=True)
                for x in xs: shutil.copyfile(os.path.join(tmp, fid, x), os.path.join(UPD, fid, x)); man[f"更新/{fid}/{x}"] = hv[x]; nu += 1
                continue
            for x in xs:
                key = f"{fid}/{x}"
                if man.get(key) == hv[x]: same_prev += 1; continue
                os.makedirs(os.path.join(out, fid), exist_ok=True); shutil.copyfile(os.path.join(tmp, fid, x), os.path.join(out, fid, x)); man[key] = hv[x]; n += 1
    json.dump(man, open(MAN, "w"), ensure_ascii=False)
    print(f"新規: {out} に {n} 枚／更新必要: {UPD} に {nu} 枚／Drive に同じものがある {same_drive}／前のフォルダに入れ済み {same_prev}")
main()
