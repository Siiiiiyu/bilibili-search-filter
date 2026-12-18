"""Build the Tampermonkey and Manifest V3 distributions with the same filter."""
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist"
OUT.mkdir(exist_ok=True)
header = (ROOT / "scripts/userscript.header").read_bytes()
main = (ROOT / "src/filter.js").read_bytes()
manifest = (ROOT / "src/manifest.json").read_bytes()
info = json.loads(manifest)
version = json.loads((ROOT / "package.json").read_bytes())["version"]
if info["version"] != version or re.search(rb"@version\s+(\S+)", header)[1].decode() != version:
    raise ValueError("Check versions in package.json, manifest.json and userscript.header")
entry = info["content_scripts"][0]
if entry["js"] != ["filter.js"] or re.search(rb"@match\s+(\S+)", header)[1].decode() != entry["matches"][0]:
    raise ValueError("Check the content script and userscript matches")
(OUT / "BiliSearchFilter.user.js").write_bytes(header.rstrip() + b"\n\n" + main)
files = {
    "manifest.json": manifest,
    "filter.js": main,
    "安装与使用.md": (ROOT / "docs/安装与使用.md").read_bytes(),
}
archive = OUT / "BiliSearchFilter-Chrome-Edge.zip"
with ZipFile(archive, "w") as package:
    for name, content in files.items():
        member = ZipInfo("BiliSearchFilter/" + name)
        member.external_attr = 0o100644 << 16
        package.writestr(member, content, compress_type=ZIP_DEFLATED)
with ZipFile(archive) as package:
    if package.testzip() is not None or package.read("BiliSearchFilter/filter.js") != main:
        raise ValueError("ZIP verification failed")
print("BiliSearchFilter", version, "->", OUT)
