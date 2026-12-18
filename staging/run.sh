#!/usr/bin/env bash
set -euo pipefail
# Run in a clean checkout with Python, Playwright Chromium, Java 21 and ImageMagick.
if python staging/build.py asina-pos test-user; then exit 1; fi
python staging/build.py demo-asina-test test-user
tmp=$(mktemp -d)
curl -fsSL https://storage.googleapis.com/firebase-preview-drop/emulator/firebase-database-emulator-v4.11.2.jar -o "$tmp/db.jar"
echo "b70d99344caf17c98b6f910fa8f6edf32a7c016cb1035e8915f70d38901eb97f  $tmp/db.jar" | sha256sum -c -
java -jar "$tmp/db.jar" --host 127.0.0.1 --port 9000 >"$tmp/db.log" 2>&1 &
db=$!
python -m http.server 4173 --directory out-test/public --bind 127.0.0.1 >"$tmp/http.log" 2>&1 &
web=$!
trap 'kill "$db" "$web" 2>/dev/null || true' EXIT
curl --retry 12 --retry-connrefused --retry-delay 1 -fsS 'http://127.0.0.1:9000/.json?ns=demo-asina-test-default-rtdb'
kill -0 "$db" && kill -0 "$web" || exit 1
python staging/check.py
mv out-test "$tmp/local"
python staging/build.py asina-pos-test test-user
python staging/guard.py
mv out-test "$tmp/fixture"
