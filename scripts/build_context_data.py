#!/usr/bin/env python3
"""Build the data files behind the "wider story" chapters.

  data/us_year.json        lower 48 states, all of 2025: fire power by day and hour, and by map cell
  data/us_days.json        lower 48 states, 2025: fire energy by map cell and day, for the map that plays the year
  data/fire_library.json   four days each of well-known fires, plus Palisades and Eaton

Inputs are the CSVs written by scripts/fetch_national.sh and scripts/fetch_context.sh into
data/raw/ (GOES ABI-L2-FDCC from the NOAA archive on AWS), data/states.geojson
(scripts/build_basemap.py) and data/la_fires.json for the two Los Angeles fires.
Processing is the same as for Los Angeles (scripts/build_fires.py): pixels that fire only
once within two hours are dropped, cloud-flagged pixels get the local mean power, and
power is averaged over the scans in each time step, never summed.

Usage
  python scripts/build_context_data.py            # everything
  python scripts/build_context_data.py --us-only  # only the lower 48 files (needs only the us_2025_* downloads)
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import shapely
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "visualizations" / "static"))
import build_fires as bf  # noqa: E402
from la_fires_2025 import sun_elevation  # noqa: E402

STEP_MIN = 30
WINDOW_H = 96
MAX_MISSING = 0.10          # a library fire with more than this share of empty time steps is dropped
CELL = 0.1                  # map cell size in degrees
US_BBOX = [-125, 24.4, -66.9, 49.5]
US_PARTS = "abcdefg"
REGIONS = {
    "West": ["Washington", "Oregon", "California", "Nevada", "Idaho", "Montana", "Wyoming", "Utah", "Colorado", "Arizona", "New Mexico"],
    "Plains": ["North Dakota", "South Dakota", "Nebraska", "Kansas", "Oklahoma", "Texas"],
    "Southeast": ["Arkansas", "Louisiana", "Mississippi", "Alabama", "Georgia", "Florida", "South Carolina", "North Carolina", "Tennessee",
                  "Kentucky", "Virginia", "West Virginia"],
}                           # every other state is "Midwest and Northeast"
OTHER = "Midwest and Northeast"

# id, name, year, group, place, satellite, local start, hours from UTC, zone label, fire centre (lat, lon)
LIBRARY = [
    ("dixie", "Dixie", 2021, "summer", "Northern Sierra, California", 16, "2021-08-03T00:00", -7, "PDT", (40.15, -120.95)),
    ("caldor", "Caldor", 2021, "summer", "Sierra Nevada, California", 16, "2021-08-16T00:00", -7, "PDT", (38.70, -120.30)),
    ("bootleg", "Bootleg", 2021, "summer", "Southern Oregon", 16, "2021-07-08T00:00", -7, "PDT", (42.65, -121.05)),
    ("park", "Park", 2024, "summer", "Northern Sacramento Valley, California", 18, "2024-07-24T00:00", -7, "PDT", (40.05, -121.70)),
    ("camp", "Camp", 2018, "wind", "Paradise, California", 16, "2018-11-08T00:00", -8, "PST", (39.75, -121.55)),
    ("woolsey", "Woolsey", 2018, "wind", "Malibu, California", 16, "2018-11-08T00:00", -8, "PST", (34.15, -118.80)),
    ("kincade", "Kincade", 2019, "wind", "Sonoma County, California", 16, "2019-10-23T00:00", -7, "PDT", (38.70, -122.78)),
    ("marshall", "Marshall", 2021, "wind", "Boulder County, Colorado", 16, "2021-12-30T00:00", -7, "MST", (39.95, -105.20)),
    ("mountain", "Mountain", 2024, "wind", "Ventura County, California", 18, "2024-11-06T00:00", -8, "PST", (34.30, -119.05)),
]
LA = [("palisades", "Palisades", (34.07, -118.55)), ("eaton", "Eaton", (34.19, -118.10))]


def iso(t):
    return pd.Timestamp(t).strftime("%Y-%m-%dT%H:%M")


def clean(det):
    """Persistence filter and gap fill, as for the Los Angeles data."""
    d = bf.drop_one_off_pixels(det)
    d["utc_hour"] = d.time.dt.floor("h")
    return bf.fill_frp(d)


def read(stem):
    det = pd.read_csv(RAW / f"{stem}.csv", parse_dates=["time"])
    scans = pd.read_csv(RAW / f"{stem}_scans.csv", parse_dates=["time"])
    for f in (det, scans):
        f["time"] = f.time.dt.tz_localize(None)
    return det, scans


def spans(times, dark):
    """[start, end] pairs covering consecutive dark steps."""
    out, start = [], None
    step = pd.Timedelta(minutes=STEP_MIN)
    for t, dk in zip(times, dark):
        if dk and start is None:
            start = t
        if not dk and start is not None:
            out.append([iso(start), iso(t)])
            start = None
    if start is not None:
        out.append([iso(start), iso(times[-1] + step)])
    return out


def summarize(gw, times, offset_h, lat, lon):
    """Shared per-fire numbers from a half-hourly power series (None where no scan arrived)."""
    centre_utc = times + pd.Timedelta(minutes=STEP_MIN / 2) - pd.Timedelta(hours=offset_h)
    dark = sun_elevation(centre_utc, lat, lon) < 0
    v = np.array([np.nan if x is None else x for x in gw], dtype=float)
    has = ~np.isnan(v)
    total = np.nansum(v)
    k = int(np.nanargmax(v))
    day = 24 * 60 // STEP_MIN
    busiest = np.convolve(np.nan_to_num(v), np.ones(day), "valid").max()
    return dict(
        peakClock=round(times[k].hour + times[k].minute / 60, 2),
        best24h=round(float(busiest / total), 3),
        nights=spans(times, dark),
        peakGW=round(float(v[k]), 1),
        peakTime=iso(times[k]),
        energyTJ=round(float(total * STEP_MIN * 60 / 1000), 0),
        nightShare=round(float(np.nansum(v[dark]) / total), 3),
        nightHours=round(float(dark[has].mean()), 3),
        missing=round(float(1 - has.mean()), 3),
    )


def library():
    fires, dropped = [], []
    for fid, name, year, group, place, sat, start, off, zone, (lat, lon) in LIBRARY:
        path = RAW / f"lib_{fid}.csv"
        if not path.exists():
            dropped.append(dict(id=fid, name=name, why="not downloaded"))
            continue
        det, scans = read(f"lib_{fid}")
        d = clean(det)
        t0 = pd.Timestamp(start)
        times = pd.date_range(t0, periods=WINDOW_H * 60 // STEP_MIN, freq=f"{STEP_MIN}min")
        local = lambda s: (s + pd.Timedelta(hours=off)).dt.floor(f"{STEP_MIN}min")  # noqa: E731
        n = scans.groupby(local(scans.time)).size().reindex(times)
        power = d.groupby(local(d.time)).frp_filled.sum().reindex(times, fill_value=0) / n / 1000
        gw = [None if np.isnan(x) else round(float(x), 2) for x in power]
        s = summarize(gw, times, off, lat, lon)
        row = dict(id=fid, name=name, year=year, group=group, place=place, satellite=f"GOES-{sat}", zone=zone,
                   start=iso(t0), gw=gw, scans=int(len(scans)), pixels=int(d.groupby(["lat", "lon"]).ngroups), **s)
        if s["missing"] > MAX_MISSING:
            dropped.append(dict(id=fid, name=name, why=f"{s['missing']:.0%} of time steps have no scan"))
            continue
        fires.append(row)

    # Palisades and Eaton from the Los Angeles file, on the same four-day window.
    la = json.loads((ROOT / "data" / "la_fires.json").read_text())
    t0 = pd.Timestamp("2025-01-07T00:00")
    times = pd.date_range(t0, periods=WINDOW_H * 60 // STEP_MIN, freq=f"{STEP_MIN}min")
    for fid, name, (lat, lon) in LA:
        g = la["growth"][fid]
        series = pd.Series(g["gw"], index=pd.date_range(pd.Timestamp(g["start"]), periods=len(g["gw"]), freq=f"{g['stepMin']}min"))
        gw = [None if (isinstance(x, float) and np.isnan(x)) or x is None else round(float(x), 2)
              for x in series.reindex(times, fill_value=0)]
        fires.append(dict(id=fid, name=name, year=2025, group="wind", place="Los Angeles, California", satellite="GOES-18", zone="PST",
                          start=iso(t0), gw=gw, scans=None, pixels=None, **summarize(gw, times, -8, lat, lon)))
    return dict(stepMin=STEP_MIN, windowHours=WINDOW_H, fires=fires, dropped=dropped)


def us():
    """Lower 48 states, 2025, from GOES-East (GOES-16 to April 7, GOES-19 after)."""
    parts = [read(f"us_2025_{k}") for k in US_PARTS]
    det = pd.concat([p[0] for p in parts], ignore_index=True)
    scans = pd.concat([p[1] for p in parts], ignore_index=True).drop_duplicates("time")
    n_box = len(det)

    # Keep pixels whose centre is inside a state, and note which region each is in.
    states = json.loads((ROOT / "data" / "states.geojson").read_text())["features"]
    region_of = {name: reg for reg, names in REGIONS.items() for name in names}
    spots = det[["lat", "lon"]].drop_duplicates().reset_index(drop=True)
    spots["region"] = None
    for f in states:
        inside = shapely.contains_xy(shape(f["geometry"]), spots.lon.values, spots.lat.values)
        spots.loc[inside, "region"] = region_of.get(f["properties"]["name"], OTHER)
    det = det.merge(spots.dropna(subset=["region"]), on=["lat", "lon"])
    n_raw = len(det)
    d = clean(det)

    # Each scan stands for an equal share of its UTC hour.
    n = scans.groupby(scans.time.dt.floor("h")).size()
    d["weight"] = 1 / d.utc_hour.map(n)                    # share of an hour
    # Local solar time: 4 minutes per degree of longitude.
    d["solar"] = d.time + pd.to_timedelta(d.lon / 15, unit="h")
    d = d[d.solar.dt.year == 2025].copy()
    d["hour"] = d.solar.dt.floor("h")
    hours = pd.date_range("2025-01-01", "2026-01-01", freq="h", inclusive="left")
    gw = (d.frp_filled * d.weight).groupby(d.hour).sum().reindex(hours, fill_value=0) / 1000
    # An hour is blank when the archive has no scan in it (judged at 97.5 W, the middle of the country).
    have = pd.Series(1, index=n.index + pd.Timedelta(hours=-6.5)).resample("h").sum().reindex(hours, fill_value=0)
    gw[have.values == 0] = np.nan
    grid = gw.values.reshape(-1, 24)
    days = [iso(t)[:10] for t in hours[::24]]

    d["tj"] = d.frp_filled * d.weight * 3600 * 1e-6
    d["month"] = d.hour.dt.month
    d["h"] = d.hour.dt.hour
    names = list(REGIONS) + [OTHER]

    def share(x):
        return [round(float(v), 4) for v in x / x.sum()]

    by_hour = d.pivot_table(index="region", columns="h", values="tj", aggfunc="sum", fill_value=0).reindex(index=names, columns=range(24), fill_value=0)
    by_month = d.pivot_table(index="region", columns="month", values="tj", aggfunc="sum", fill_value=0).reindex(index=names, columns=range(1, 13), fill_value=0)
    regions = [dict(name=r, energyTJ=round(float(by_month.loc[r].sum()), 0), hours=share(by_hour.loc[r].values),
                    months=[round(float(v), 1) for v in by_month.loc[r].values]) for r in names]
    profile = share(by_hour.sum(axis=0).values)
    night_hours = [19, 20, 21, 22, 23, 0, 1, 2, 3, 4]

    # Map cells: radiated energy per month. Stored as [lon, lat, month, TJ, month, TJ, ...].
    d["cx"] = np.floor(d.lon / CELL) * CELL
    d["cy"] = np.floor(d.lat / CELL) * CELL
    cells = d.pivot_table(index=["cx", "cy"], columns="month", values="tj", aggfunc="sum", fill_value=0).reindex(columns=range(1, 13), fill_value=0)
    kept = cells[cells.sum(axis=1) >= 0.01]
    cell_rows = []
    for (cx, cy), row in zip(kept.index, kept.values):
        r = [round(float(cx), 2), round(float(cy), 2)]
        for m, v in enumerate(row):
            if v >= 0.005:
                r += [m, round(float(v), 2)]
        cell_rows.append(r)

    year = dict(
        meta=dict(satellite="GOES-16 and GOES-19", product="ABI-L2-FDCC", bbox=US_BBOX, year=2025, everyMin=30, timezone="local solar time",
                  scans=int(len(scans)), boxPixels=int(n_box), rawPixels=int(n_raw), keptPixels=int(len(d)), cellDeg=CELL,
                  missingHours=int(np.isnan(gw.values).sum()), energyTJ=round(float(d.tj.sum()), 0),
                  cellsDropped=int(len(cells) - len(kept)), cellsDroppedShare=round(max(0.0, float(1 - kept.values.sum() / cells.values.sum())), 4)),
        days=days,
        grid=[[None if np.isnan(x) else round(float(x), 2) for x in row] for row in grid],
        profile=profile,
        nightShare=round(float(sum(profile[h] for h in night_hours)), 3),
        peakHour=int(np.argmax(profile)),
        regions=regions,
        cells=cell_rows,
    )
    return year, us_days(d, names, days, (have.values > 0).reshape(-1, 24).sum(axis=1))


def us_days(d, names, days, scanned_hours):
    """Fire energy per map cell and per day (local solar date), for the map that plays the year.
    Cells are stored as [lon, lat, day, TJ, day, TJ, ...] with days counted from January 1 and
    only days with at least 0.005 TJ listed. Also the daily total for the country and each region,
    and how many hours of each day had a scan."""
    d = d.copy()
    d["day"] = d.hour.dt.day_of_year - 1
    by_cell = d.groupby(["cx", "cy", "day"]).tj.sum()
    totals = by_cell.groupby(level=[0, 1]).sum()
    keep = totals[totals >= 0.01].index
    rows = []
    for (cx, cy), g in by_cell[by_cell.index.droplevel(2).isin(keep)].groupby(level=[0, 1]):
        r = [round(float(cx), 2), round(float(cy), 2)]
        for (_, _, day), v in g.items():
            if v >= 0.005:
                r += [int(day), round(float(v), 2)]
        if len(r) > 2:
            rows.append(r)
    n = len(days)
    daily = d.groupby("day").tj.sum().reindex(range(n), fill_value=0)
    by_region = d.pivot_table(index="region", columns="day", values="tj", aggfunc="sum", fill_value=0).reindex(index=names, columns=range(n), fill_value=0)
    return dict(
        meta=dict(year=2025, cellDeg=CELL, timezone="local solar time", unit="TJ", days=n, firstDay=days[0]),
        dayTJ=[round(float(v), 1) for v in daily.values],
        regions=[dict(name=r, dayTJ=[round(float(v), 1) for v in by_region.loc[r].values]) for r in names],
        scannedHours=[int(h) for h in scanned_hours],
        cells=rows,
    )


def write(name, obj):
    path = ROOT / "data" / name
    path.write_text(json.dumps(obj, separators=(",", ":")))
    print(f"wrote {path.relative_to(ROOT)}  {path.stat().st_size / 1024:.0f} KB")


def main():
    us_only = "--us-only" in sys.argv[1:]
    if not us_only:
        build_library()
    have = [k for k in US_PARTS if (RAW / f"us_2025_{k}.csv").exists()]
    if len(have) == len(US_PARTS):
        w, days = us()
        m = w["meta"]
        print(f"  US 2025: {m['scans']} scans, {m['keptPixels']} of {m['rawPixels']} pixels kept ({m['boxPixels']} in the box), "
              f"{m['missingHours']} hours without a scan, peak hour {w['peakHour']}, night share {w['nightShare']:.0%}, {len(w['cells'])} map cells "
              f"({m['cellsDropped']} dropped, {m['cellsDroppedShare']:.2%} of energy)")
        for r in w["regions"]:
            print(f"    {r['name']:<22} {r['energyTJ']:>9.0f} TJ  peak hour {int(np.argmax(r['hours']))}  biggest month {int(np.argmax(r['months'])) + 1}")
        write("us_year.json", w)
        print(f"  US 2025 by day: {len(days['cells'])} cells, {sum((len(c) - 2) // 2 for c in days['cells'])} cell-days")
        write("us_days.json", days)
    else:
        print("  US 2025: not all parts downloaded, skipped")


def build_library():
    lib = library()
    for f in lib["fires"]:
        print(f"  {f['name']:<10} {f['group']:<6} peak {f['peakGW']:>5} GW at {f['peakTime']}  night share {f['nightShare']:.0%} "
              f"(night is {f['nightHours']:.0%} of the window)  missing {f['missing']:.0%}")
    for f in lib["dropped"]:
        print(f"  dropped {f['name']}: {f['why']}")
    write("fire_library.json", lib)


if __name__ == "__main__":
    main()
