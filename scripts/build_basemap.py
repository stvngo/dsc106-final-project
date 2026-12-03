#!/usr/bin/env python3
"""Build the background for the Los Angeles maps and the state outlines for the national map.

  img/la-relief-dark.webp    shaded relief for dark pages (light on lit slopes)
  img/la-relief-light.webp   shaded relief for light pages (dark on shaded slopes)
  data/la_context.json       where the relief image sits, and the freeways inside it
  data/states.geojson        outlines of the lower 48 states and DC

Sources (none of this is analysed, it is only drawn behind the fire data):
  elevation  Mapzen Terrain Tiles on AWS Open Data (terrarium), from USGS 3DEP and SRTM
  freeways   US Census Bureau TIGER/Line 2024, primary roads
  states     US Census Bureau cartographic boundaries, via the us-atlas package

Usage
  python scripts/build_basemap.py
"""
import io
import json
import math
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapefile  # pyshp
from PIL import Image
from shapely.geometry import LineString, box, mapping, shape
from shapely.ops import linemerge, unary_union

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data" / "raw" / "basemap"
ZOOM = 11
BBOX = (-119.5, 33.5, -117.5, 35.0)          # west, south, east, north
TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
ROADS = "https://www2.census.gov/geo/tiger/TIGER2024/PRIMARYROADS/tl_2024_us_primaryroads.zip"
STATES = "https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json"
NOT_LOWER_48 = {"02", "15", "60", "66", "69", "72", "78"}


def fetch(url, name):
    """Download once into data/raw/basemap/."""
    path = CACHE / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "basemap-build"})
        path.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return path


def tile_xy(lon, lat):
    n = 2 ** ZOOM
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def tile_lonlat(x, y):
    n = 2 ** ZOOM
    return x / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))


def relief():
    w, s, e, n = BBOX
    x0, y0 = (int(v) for v in tile_xy(w, n))
    x1, y1 = (int(v) for v in tile_xy(e, s))
    jobs = [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    with ThreadPoolExecutor(8) as pool:
        paths = list(pool.map(lambda j: fetch(TILES.format(z=ZOOM, x=j[0], y=j[1]), f"t{ZOOM}_{j[0]}_{j[1]}.png"), jobs))
    elev = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), dtype=np.float32)
    for (x, y), p in zip(jobs, paths):
        rgb = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
        elev[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768

    # Halve the resolution (mean of 2 x 2), which also smooths the smallest gullies away.
    elev = elev.reshape(elev.shape[0] // 2, 2, elev.shape[1] // 2, 2).mean(axis=(1, 3))

    # Hillshade: light from the north-west, 45 degrees up, heights exaggerated 1.5 times.
    metres = 2 * 156543.03 * math.cos(math.radians((s + n) / 2)) / 2 ** ZOOM
    d_south, d_east = np.gradient(elev * 1.5, metres)
    nx, ny, nz = -d_east, d_south, np.ones_like(elev)          # surface normal (east, north, up)
    norm = np.sqrt(nx**2 + ny**2 + nz**2)
    alt = math.radians(45)
    lx, ly, lz = -math.sin(math.radians(45)) * math.cos(alt), math.cos(math.radians(45)) * math.cos(alt), math.sin(alt)
    shade = (nx * lx + ny * ly + nz * lz) / norm
    flat = lz
    land = elev > 0.5
    height = np.clip(elev / 2400, 0, 1)

    def save(name, rgb, alpha):
        a = (np.clip(alpha, 0, 1) * land * 255).astype(np.uint8)
        img = np.dstack([np.full_like(a, rgb[0]), np.full_like(a, rgb[1]), np.full_like(a, rgb[2]), a])
        im = Image.fromarray(img, "RGBA")
        im.save(ROOT / "img" / name, "WEBP", quality=45, alpha_quality=55, method=6)
        print(f"wrote img/{name}  {(ROOT / 'img' / name).stat().st_size / 1024:.0f} KB  {im.size}")

    lit = np.clip((shade - flat) / (1 - flat), 0, 1)
    dark = np.clip((flat - shade) / flat, 0, 1)
    save("la-relief-dark.webp", (236, 226, 208), 0.03 + 0.34 * lit + 0.12 * height)
    save("la-relief-light.webp", (58, 44, 30), 0.02 + 0.5 * dark + 0.1 * height)

    west, north = tile_lonlat(x0, y0)
    east, south = tile_lonlat(x1 + 1, y1 + 1)
    return [round(v, 6) for v in (west, south, east, north)]


def roads(bounds):
    with zipfile.ZipFile(fetch(ROADS, "primaryroads.zip")) as z:
        stem = next(n[:-4] for n in z.namelist() if n.endswith(".shp"))
        sf = shapefile.Reader(shp=io.BytesIO(z.read(stem + ".shp")), dbf=io.BytesIO(z.read(stem + ".dbf")), shx=io.BytesIO(z.read(stem + ".shx")))
        area = box(*bounds)
        lines = []
        for sr in sf.iterShapeRecords():
            bb = sr.shape.bbox
            if bb[2] < bounds[0] or bb[0] > bounds[2] or bb[3] < bounds[1] or bb[1] > bounds[3]:
                continue
            g = shape(sr.shape.__geo_interface__).intersection(area)
            if not g.is_empty:
                lines.append(g)
    merged = linemerge(unary_union(lines)).simplify(0.0012)
    parts = list(merged.geoms) if hasattr(merged, "geoms") else [merged]
    return [[[round(x, 4), round(y, 4)] for x, y in p.coords] for p in parts if isinstance(p, LineString) and p.length > 0.01]


def states():
    topo = json.loads(fetch(STATES, "states-10m.json").read_text())
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)

    def ring(ids):
        out = []
        for i in ids:
            pts = arcs[i] if i >= 0 else arcs[~i][::-1]
            out += pts[1:] if out else pts
        return out

    feats = []
    for g in topo["objects"]["states"]["geometries"]:
        if g["id"] in NOT_LOWER_48:
            continue
        polys = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]
        geom = shape({"type": "MultiPolygon", "coordinates": [[ring(r) for r in poly] for poly in polys]}).buffer(0).simplify(0.02)
        feats.append({"type": "Feature", "properties": {"name": g["properties"]["name"]}, "geometry": mapping(geom)})

    def rnd(c):
        return [round(c[0], 3), round(c[1], 3)] if isinstance(c[0], (int, float)) else [rnd(v) for v in c]

    for f in feats:
        f["geometry"] = {"type": f["geometry"]["type"], "coordinates": rnd(f["geometry"]["coordinates"])}
    path = ROOT / "data" / "states.geojson"
    path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")))
    print(f"wrote data/states.geojson  {path.stat().st_size / 1024:.0f} KB  {len(feats)} states")


def main():
    bounds = relief()
    ctx = dict(relief=dict(bounds=bounds, dark="img/la-relief-dark.webp", light="img/la-relief-light.webp"), roads=roads(bounds))
    path = ROOT / "data" / "la_context.json"
    path.write_text(json.dumps(ctx, separators=(",", ":")))
    print(f"wrote data/la_context.json  {path.stat().st_size / 1024:.0f} KB  {len(ctx['roads'])} road lines")
    states()


if __name__ == "__main__":
    main()
