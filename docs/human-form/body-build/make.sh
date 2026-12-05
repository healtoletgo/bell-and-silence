#!/bin/sh
# Rebuild ../body.bin and ../body.b64.txt from MakeHuman's CC0 data (see ../ASSETS.md, "Rebuilding"):
#   MAKEHUMAN=/path/to/makehuman/data sh docs/human-form/body-build/make.sh [out.bin]
# MAKEHUMAN is a folder laid out as makehuman/data at the pinned commit, holding the files in files.txt. Nothing is fetched.
# Needs python3 with numpy and scipy. About two and a half minutes (the shoulder's and the seat's correctives, on two cores).
set -e
D=$(cd "$(dirname "$0")" && pwd)
: "${MAKEHUMAN:?set MAKEHUMAN to the makehuman/data folder (see ../ASSETS.md)}"
export MAKEHUMAN
OUT="${1:-$D/../body.bin}"
# the inputs are the pinned ones: every file in files.txt, by its checksum
python3 -I -c 'import hashlib, os, sys
bad = [p for p, h in (l.split() for l in open(sys.argv[1]) if l.strip() and l[0] != "#") if not os.path.isfile(os.path.join(sys.argv[2], p)) or hashlib.sha256(open(os.path.join(sys.argv[2], p), "rb").read()).hexdigest() != h]
sys.exit("missing or changed under MAKEHUMAN: " + ", ".join(bad[:8]) + (" …" if len(bad) > 8 else "")) if bad else None' "$D/files.txt" "$MAKEHUMAN"
python3 -I -B "$D/build.py" "$OUT"
python3 -I -c 'import base64, sys; d = open(sys.argv[1], "rb").read(); open(sys.argv[2], "w").write(base64.b64encode(d).decode() + "\n")' "$OUT" "${OUT%.bin}.b64.txt"
