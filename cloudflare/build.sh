#!/bin/sh
# Build del cruscotto Wilson per Cloudflare Workers: pubblica SOLO i file dell'app
# (niente .claude/ con gli Excel, script Python, migrazioni, Apps Script).
set -eu
cd "$(dirname "$0")/.."
rm -rf dist && mkdir dist
cp -r index.html index_prj.html env.js sw.js manifest.webmanifest css js icons dist/
echo "Sito pronto in dist/"
