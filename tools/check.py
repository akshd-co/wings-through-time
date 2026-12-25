"""Checks the picture collection. Run it after adding or changing anything:  python3 tools/check.py

It makes sure every file exists, has a credit and a free license, belongs to a known aircraft,
and that no title or fact mentions a crash or other sad event. It reads words, not pictures,
so a person must still look at every new photo and watch every new video.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAD = re.compile(
    r"crash|accident|disaster|wreck|debris|destroy|ditched|collision|mishap|shot down|hijack|fatal|\bkill(ed|s|ing)?\b|\bdie[ds]?\b|"
    r"death|dead\b|victim|casualt|memorial|funeral|traged|tragic|on fire|burn(ed|t|ing)|explo[ds]|bomb(ing|ed)|"
    r"combat|(?<!angle of )attack|damage|emergency|evacuat|swastika|nazi|columbia|challenger|enola", re.I)
LICENSES = {"Public domain", "CC0"}

craft = json.loads((ROOT / "data/aircraft.json").read_text("utf-8"))
media = json.loads((ROOT / "data/media.json").read_text("utf-8"))
problems = []
ids = [a["id"] for a in craft]
if len(ids) != len(set(ids)):
    problems.append("two aircraft share an id")
for a in craft:
    for key in ("name", "year", "country", "kind", "fact"):
        if not a.get(key):
            problems.append(f"{a['id']}: missing {key}")
    if word := SAD.search(a["name"] + " " + a["fact"]):
        problems.append(f"{a['id']}: sad word '{word.group(0)}'")
    if not any(m["aircraft"] == a["id"] for m in media):
        problems.append(f"{a['id']}: has no photo or video")
used = set()
for m in media:
    if m["aircraft"] not in ids:
        problems.append(f"{m['src']}: unknown aircraft {m['aircraft']}")
    for key in ("src", "thumb") + (("poster",) if m["type"] == "video" else ()) + (("audio",) if "audio" in m else ()):
        used.add(m[key])
        if not (ROOT / m[key]).is_file():
            problems.append(f"{m[key]}: file is missing")
    if (ROOT / m["src"]).is_file() and sum((ROOT / m[k]).stat().st_size for k in ("src", "audio") if k in m) != m["bytes"]:
        problems.append(f"{m['src']}: size does not match media.json")
    if m["license"] not in LICENSES or not m["credit"] or not m["source"].startswith("http"):
        problems.append(f"{m['src']}: check the license, credit and source")
    if word := SAD.search(m["title"]):
        problems.append(f"{m['src']}: sad word '{word.group(0)}' in title: {m['title']}")
for f in (ROOT / "media").rglob("*.*"):
    if f.relative_to(ROOT).as_posix() not in used:
        problems.append(f"{f.relative_to(ROOT)}: not listed in media.json")

videos = sum(m["type"] == "video" for m in media)
sounds = sum("audio" in m for m in media)
print(f"{len(craft)} aircraft, {len(media) - videos} photos, {videos} videos ({sounds} with sound), {sum(m['bytes'] for m in media) / 1e6:.0f} MB")
print("\n".join(problems) or "Everything checks out.")
sys.exit(bool(problems))
