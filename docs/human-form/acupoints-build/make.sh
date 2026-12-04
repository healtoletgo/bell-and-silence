#!/bin/sh
# Rebuild ../acupoints.json from a local copy of Acu361 (see ../ACUPOINTS.md):
#   ACU361=/path/to/Acu361 sh docs/human-form/acupoints-build/make.sh [check.png [head.png]]
# BODY_BIN=<file> builds against another copy of body.bin (default ../body.bin).
# Needs python3 with numpy and scipy (matplotlib for the check image). About a minute.
set -e
D=$(cd "$(dirname "$0")" && pwd)
: "${ACU361:?set ACU361 to the Acu361 folder}"
export ACU_WORK="${ACU_WORK:-${TMPDIR:-/tmp}/acupoints-work}"
mkdir -p "$ACU_WORK"
python3 -I "$D/zjoints.py" "$D" "$ACU_WORK/zjoints.json"
python3 -I "$D/mapper.py" "$D"
python3 -I "$D/paths.py" "$D" 0.025
python3 -I "$D/build.py" "$D" "$ACU_WORK" "$D/../acupoints.json"
python3 -I "$D/spot.py" "$D" "$D/../acupoints.json"
if [ -n "$1" ]; then python3 -I "$D/check3.py" "$D" "$D/../acupoints.json" "$1"; fi
if [ -n "$2" ]; then python3 -I "$D/check_head.py" "$D" "$D/../acupoints.json" "$2"; fi
