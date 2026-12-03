#!/bin/sh
# Downloads a year of GOES-East fire detections for the lower 48 states (ABI-L2-FDCC,
# public NOAA archive on AWS), one scan every 30 minutes.
# Output: data/raw/us_2025_*.csv, which scripts/build_context_data.py turns into data/us_year.json.
#
#   sh scripts/fetch_national.sh           # run from the repository root
#
# GOES-East was GOES-16 until April 7, 2025 and GOES-19 after that, so the year is read
# from two buckets. About 17,500 files; expect roughly an hour.

set -u
PY="${PY:-.venv/bin/python}"
OUT=data/raw
mkdir -p "$OUT"
BOX="-125 24.4 -66.9 49.5"

# Starts are staggered and retried: starting everything at once overloads the DNS lookups.
part() {
  for try in 1 2 3 4; do
    "$PY" scripts/extract_fdc.py --sat "$2" --start "$3" --end "$4" --bbox $BOX --every 30 --out $OUT/us_2025_$1 > $OUT/us_2025_$1.log 2>&1 && return
    sleep 30
  done
  echo "FAILED $1"
}
part a 16 2025-01-01T05 2025-02-20T00 & sleep 20
part b 16 2025-02-20T00 2025-04-07T15 & sleep 20
part c 19 2025-04-07T15 2025-06-01T00 & sleep 20
part d 19 2025-06-01T00 2025-07-20T00 & sleep 20
part e 19 2025-07-20T00 2025-09-10T00 & sleep 20
part f 19 2025-09-10T00 2025-11-01T00 & sleep 20
part g 19 2025-11-01T00 2026-01-01T08 &
wait
echo "done"
