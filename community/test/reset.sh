#!/bin/sh
# Fresh local database for test/smoke.py. Run from community/ with wrangler dev stopped: sh test/reset.sh <path to wrangler>
set -e
rm -rf .wrangler/state
"$1" d1 execute smartlama-community --local --file=schema.sql >/dev/null
"$1" d1 execute smartlama-community --local --file=seed.sql >/dev/null
