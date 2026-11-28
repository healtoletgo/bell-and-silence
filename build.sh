#!/bin/sh
# Inline the engine, presets, bells app, score model, catalog and studio into one artifact page: dist/bellsynth.html
set -e
cd "$(dirname "$0")"
mkdir -p dist
{
  cat src/page.html
  printf '<script id="bell-engine">\n'; cat src/engine.js; printf '</script>\n'
  printf '<script>\n'; cat src/presets.js; printf '</script>\n'
  printf '<script>\n'; cat src/app.js; printf '</script>\n'
  printf '<script>\n'; cat src/score.js; printf '</script>\n'
  printf '<script>\n'; cat src/catalog.js; printf '</script>\n'
  printf '<script>\n'; cat src/studio.js; printf '</script>\n'
} > dist/bellsynth.html
echo "dist/bellsynth.html $(wc -c < dist/bellsynth.html) bytes"
