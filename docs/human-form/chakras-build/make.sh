#!/bin/sh
# Rebuild ../chakras.json from the table (table.py) and the files beside it (see ../CHAKRAS.md):
#   sh docs/human-form/chakras-build/make.sh [check.png]
# BODY_BIN=<file> builds against another copy of body.bin (default ../body.bin). Needs python3 with numpy and scipy
# (matplotlib for the check image). Reads acupoints.json, bones.json and body.bin; downloads nothing. About 15 seconds.
set -e
export PYTHONDONTWRITEBYTECODE=1
D=$(cd "$(dirname "$0")" && pwd)
python3 -I "$D/build.py" "$D/../chakras.json"
python3 -I "$D/check.py" "$D/../chakras.json" $1
