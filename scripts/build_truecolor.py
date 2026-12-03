#!/usr/bin/env python3
"""True-colour GOES-18 picture of Southern California, for the top of the page.

Streams three ABI Cloud and Moisture Imagery bands (ABI-L2-CMIPC, CONUS) for one scan from
the noaa-goes18 bucket, crops them to Southern California in the satellite's own fixed grid,
and combines them into a natural-colour image:
  red   = band 2 (0.64 um, 0.5 km)
  blue  = band 1 (0.47 um, 1 km)
  green = 0.45 red + 0.10 band 3 (0.86 um, 1 km) + 0.45 blue
GOES-R ABI has no green band; this "simulated green" mix is the one commonly used for
GOES true colour. No atmospheric correction, so the image is a little hazier than processed
products such as CIRA GeoColor.

Usage
  python scripts/build_truecolor.py [--time 2025-01-07T23:01] [--out img/goes18-truecolor-2025-01-07.webp]

The default scan, 23:01 UTC on January 7 (3:01 p.m. PST), shows the Palisades Fire smoke plume
over the Pacific in clear weather.
"""
import argparse
import io
import json
from datetime import datetime, timezone

import netCDF4
import numpy as np
import s3fs
from PIL import Image

BBOX = (-121.0, 32.2, -116.4, 35.0)          # W, S, E, N
WIDTH = 1600                                  # output width in pixels; height follows the map's true shape
PLACES = {"Los Angeles": (-118.24, 34.05), "Palisades Fire": (-118.55, 34.07), "Eaton Fire": (-118.11, 34.19),
          "San Diego": (-117.16, 32.72), "Santa Barbara": (-119.70, 34.42)}


def latlon_to_scan(lat, lon, proj):
    """GOES fixed-grid scan angles (x, y, radians) for a latitude and longitude, from the GOES-R PUG."""
    rq, rp = proj.semi_major_axis, proj.semi_minor_axis
    H = proj.perspective_point_height + rq
    lon0 = proj.longitude_of_projection_origin
    e2 = 1 - (rp / rq) ** 2
    phi = np.arctan((rp / rq) ** 2 * np.tan(np.radians(lat)))
    rc = rp / np.sqrt(1 - e2 * np.cos(phi) ** 2)
    dl = np.radians(lon - lon0)
    sx, sy, sz = H - rc * np.cos(phi) * np.cos(dl), -rc * np.cos(phi) * np.sin(dl), rc * np.sin(phi)
    return np.arcsin(-sy / np.sqrt(sx ** 2 + sy ** 2 + sz ** 2)), np.arctan(sz / sx)


def band(fs, when, ch):
    day = when.strftime("%j")
    keys = fs.ls(f"noaa-goes18/ABI-L2-CMIPC/{when:%Y}/{day}/{when:%H}/")
    stamp = f"s{when:%Y}{day}{when:%H%M}"
    key = next(k for k in keys if f"C{ch:02d}" in k and stamp in k)
    print("reading", key.split("/")[-1], flush=True)
    return netCDF4.Dataset("mem.nc", memory=fs.cat(key))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--time", default="2025-01-07T23:01", help="scan start, UTC")
    ap.add_argument("--out", default="img/goes18-truecolor-2025-01-07.webp")
    args = ap.parse_args()
    when = datetime.strptime(args.time, "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc)
    fs = s3fs.S3FileSystem(anon=True)

    # Band 2 sets the grid (0.5 km). Bands 1 and 3 (1 km) are doubled to match.
    nc2 = band(fs, when, 2)
    proj = nc2["goes_imager_projection"]
    x2, y2 = nc2["x"][:], nc2["y"][:]
    w, s, e, n = BBOX
    cx, cy = latlon_to_scan(np.array([s, s, n, n]), np.array([w, e, w, e]), proj)
    c0, c1 = np.searchsorted(x2, cx.min()) - 8, np.searchsorted(x2, cx.max()) + 8
    r0, r1 = np.searchsorted(-y2, -cy.max()) - 8, np.searchsorted(-y2, -cy.min()) + 8   # y decreases down the rows
    c0, r0 = c0 - c0 % 2, r0 - r0 % 2
    c1, r1 = c1 - c1 % 2, r1 - r1 % 2
    red = nc2["CMI"][r0:r1, c0:c1].filled(0)
    scan_time = nc2.time_coverage_start

    def coarse(ch):
        nc = band(fs, when, ch)
        a = nc["CMI"][r0 // 2:r1 // 2, c0 // 2:c1 // 2].filled(0)
        return np.repeat(np.repeat(a, 2, axis=0), 2, axis=1)

    blue, nir = coarse(1), coarse(3)
    green = 0.45 * red + 0.10 * nir + 0.45 * blue
    rgb = np.clip(np.stack([red, green, blue], axis=-1), 0, 1)
    rgb = rgb ** (1 / 2.2)                                   # display gamma
    rgb = np.clip((rgb - 0.05) / 0.85, 0, 1)                 # light contrast stretch

    # Resample from the satellite's view onto an equirectangular map (nearest pixel), so the
    # coast keeps its true shape. At this viewing angle the raw grid squashes north to south.
    k = np.cos(np.radians((s + n) / 2))
    height = int(round(WIDTH * (n - s) / ((e - w) * k)))
    lon = np.linspace(w, e, WIDTH)
    lat = np.linspace(n, s, height)
    LON, LAT = np.meshgrid(lon, lat)
    gx, gy = latlon_to_scan(LAT, LON, proj)
    xs, ys = x2[c0:c1], y2[r0:r1]
    cols = np.clip(np.rint((gx - xs[0]) / (xs[1] - xs[0])).astype(int), 0, len(xs) - 1)
    rows = np.clip(np.rint((gy - ys[0]) / (ys[1] - ys[0])).astype(int), 0, len(ys) - 1)
    img = Image.fromarray((rgb[rows, cols] * 255).astype(np.uint8))
    img.save(args.out, "WEBP", quality=86, method=6)

    # Where the labelled places fall in the image, as fractions of width and height.
    places = {name: [round((lo - w) / (e - w), 4), round((n - la) / (n - s), 4)] for name, (lo, la) in PLACES.items()}
    print(json.dumps(dict(out=args.out, size=img.size, scan=scan_time, bbox=BBOX, places=places)))


if __name__ == "__main__":
    main()
