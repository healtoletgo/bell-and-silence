# Rebuild bones.json. usage: ACU361=<Acu361 checkout> [BODY_BIN=...] sh make.sh [check.png]
# Needs the acupoints work files (mapped.json): run ../acupoints-build/make.sh first with the same ACU_WORK.
# The pose check is separate (Chrome, about 4 min): node poses.mjs <dir>; python3 -I poses.py ../bones.json <dir>
set -e
H=$(cd "$(dirname "$0")" && pwd)
W=${ACU_WORK:-${TMPDIR:-/tmp}/acupoints-work}
python3 -I "$H/fit.py"
python3 -I "$H/build.py" "$W/bones_fit.npz" "$H/../bones.json"
if [ -n "$1" ]; then python3 -I "$H/check.py" "$H/../bones.json" "$1"; fi
