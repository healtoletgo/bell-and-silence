#!/bin/sh
# Inline the engine, presets and app into one artifact page: dist/bellsynth.html
set -e
cd "$(dirname "$0")"
mkdir -p dist
{
  cat src/page.html
  printf '<script id="bell-engine">\n'; cat src/engine.js; printf '</script>\n'
  printf '<script>\n'; cat src/presets.js; printf '</script>\n'
  printf '<script>\n'; cat src/app.js; printf '</script>\n'
} > dist/bellsynth.html
echo "dist/bellsynth.html $(wc -c < dist/bellsynth.html) bytes"
