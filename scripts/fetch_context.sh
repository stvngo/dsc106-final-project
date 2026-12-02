#!/bin/sh
# Downloads the GOES fire detections for the fire library (chapters 3 and 4).
# Everything comes from the public NOAA GOES archive on AWS (ABI-L2-FDCC).
# Output: data/raw/lib_*.csv, which scripts/build_context_data.py turns into
# data/fire_library.json. The national year is downloaded by scripts/fetch_national.sh.
#
#   sh scripts/fetch_context.sh            # run from the repository root
#
# About 10,000 small files are streamed. Expect roughly 20 minutes on a home connection.

set -u
PY="${PY:-.venv/bin/python}"
OUT=data/raw
mkdir -p "$OUT"
fetch() { "$PY" scripts/extract_fdc.py "$@"; }

# --- Fire library: every 5-minute scan for four days of each fire.
# Wind-driven fires start at local midnight of the day they ignited. Summer fires use four
# days from their main run. GOES-16 before 2023 (GOES-17 lost night data to a cooling
# fault), GOES-18 after. Boxes are kept tight so neighbouring fires stay out.
(
  fetch --sat 16 --start 2018-11-08T08 --end 2018-11-12T08 --bbox -121.95 39.45 -121.15 40.05 --out $OUT/lib_camp
  fetch --sat 16 --start 2018-11-08T08 --end 2018-11-12T08 --bbox -119.05 33.98 -118.55 34.35 --out $OUT/lib_woolsey
  fetch --sat 16 --start 2019-10-23T07 --end 2019-10-27T07 --bbox -123.15 38.40 -122.40 39.00 --out $OUT/lib_kincade
  fetch --sat 16 --start 2021-12-30T07 --end 2022-01-03T07 --bbox -105.50 39.80 -104.90 40.10 --out $OUT/lib_marshall
  fetch --sat 18 --start 2024-11-06T08 --end 2024-11-10T08 --bbox -119.30 34.10 -118.80 34.50 --out $OUT/lib_mountain
) > $OUT/lib_wind.log 2>&1 &
(
  fetch --sat 16 --start 2021-08-03T07 --end 2021-08-07T07 --bbox -121.60 39.70 -120.30 40.60 --out $OUT/lib_dixie
  fetch --sat 16 --start 2021-08-16T07 --end 2021-08-20T07 --bbox -120.80 38.40 -119.80 39.00 --out $OUT/lib_caldor
  fetch --sat 16 --start 2021-07-08T07 --end 2021-07-12T07 --bbox -121.80 42.20 -120.30 43.10 --out $OUT/lib_bootleg
  fetch --sat 18 --start 2024-07-24T07 --end 2024-07-28T07 --bbox -122.20 39.60 -121.20 40.50 --out $OUT/lib_park
) > $OUT/lib_summer.log 2>&1 &

wait
echo "done"
