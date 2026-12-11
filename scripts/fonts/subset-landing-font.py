"""產生登入前介紹頁的標題字型 public/fonts/noto-sans-tc-900-landing.woff2。
只含標題會用到的字（Noto Sans TC 900 粗體），約幾 KB；內文用系統字型，不下載中文字型。
標題改了字就把字加到 TEXT 再重跑：
  npm pack @fontsource/noto-sans-tc && tar xzf fontsource-noto-sans-tc-*.tgz
  pip install fonttools brotli
  python scripts/fonts/subset-landing-font.py package/files public/fonts/noto-sans-tc-900-landing.woff2
"""
import glob, sys, io
from fontTools.ttLib import TTFont
from fontTools import subset, merge

TEXT = "貓掌櫃分帳記目標匯率登入一個口已結清出門玩不亂，。 " + "".join(chr(c) for c in range(0x20, 0x7F))
src, out = sys.argv[1], sys.argv[2]
parts = []
for f in sorted(glob.glob(f"{src}/noto-sans-tc-*-900-normal.woff2")):
    font = TTFont(f)
    cmap = font.getBestCmap()
    keep = [c for c in TEXT if ord(c) in cmap]
    if not keep:
        continue
    opts = subset.Options(); opts.flavor = None; opts.layout_features = ["kern"]; opts.notdef_outline = True
    s = subset.Subsetter(opts); s.populate(text="".join(keep)); s.subset(font)
    tmp = io.BytesIO(); font.save(tmp); tmp.seek(0)
    path = f"/tmp/_part{len(parts)}.ttf"; open(path, "wb").write(tmp.read()); parts.append(path)
m = merge.Merger().merge(parts)
m.flavor = "woff2"; m.save(out)
missing = [c for c in TEXT if not any(ord(c) in TTFont(p).getBestCmap() for p in parts)]
print("slices:", len(parts), "missing:", missing)
