#!/bin/sh
# Vyrobí osy-web.zip: jen soubory potřebné pro provoz (statický hosting nebo Node server).
set -e
cd "$(dirname "$0")/.."
rm -f osy-web.zip
zip -rq osy-web.zip index.html manifest.webmanifest sw.js css js data img icons fonts projekty server nasazeni README.md
echo "Hotovo: osy-web.zip ($(du -h osy-web.zip | cut -f1))"
