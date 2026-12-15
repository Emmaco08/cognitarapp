"""Check the published V11 handoff using only the Python standard library."""
from pathlib import Path
import csv, hashlib, json, re, struct

base = Path(__file__).resolve().parent
h = base / "handoff"
def read(name):
    return json.loads((h / name).read_text(encoding="utf-8"))

def require(condition, label):
    if not condition:
        raise SystemExit(f"Missing or inconsistent reference: {label}")

idx = read("replication.json")
states = idx["screens"]
catalogue = read("catalogue.json")
require(len(states) == 166 and len(catalogue) == 212, "V11 state count")
with (h / "review.csv").open(encoding="utf-8", newline="") as f:
    require(set(states) == {row["ID"] for row in csv.DictReader(f)}, "review sheet")
for item in catalogue:
    require((h / item["image"]).is_file(), item["image"])
for name in ("actions","tokens","product","screens","portal","experience"):
    read(name + ".json")
inspector = (h / "inspect.html").read_text(encoding="utf-8")
for key, state in states.items():
    require(state["variants"].keys() == idx["viewports"].keys(), key)
    for variant, spec in state["variants"].items():
        doc = read(spec["layout"])
        require(doc["id"] == key and doc["viewport"] == idx["viewports"][variant], spec)
        require(doc["theme"] == variant.split("-")[0] and len(doc["nodes"]) == spec["layers"], spec)
        if variant.endswith("-390"):
            path = spec["reference"]
            with (h / path).open("rb") as f:
                header = f.read(24)
            require(header[:8] == b"\x89PNG\r\n\x1a\n" and list(struct.unpack(">II",header[16:])) == doc["viewport"], path)
            require(path in inspector, path)
for file in ("appdesign.md", "DESIGN_DECISIONS.md"):
    for url in re.findall(r"\]\(([^)]+)\)", (base.parent / file).read_text(encoding="utf-8")):
        if not url.startswith(("https://","http://","#")):
            require((base.parent / url.split("#")[0]).exists(), url)
manifest = base / "SHA256SUMS"
lines = manifest.read_text(encoding="utf-8").splitlines()
for line in lines:
    digest, relpath = line.split("  ", 1)
    path = (base / relpath).resolve()
    require(base in path.parents and path.is_file(), relpath)
    require(hashlib.sha256(path.read_bytes()).hexdigest() == digest, relpath)
print(f"Verified {len(lines)} files, {len(states)} measured states and {len(catalogue)} catalogue entries.")
