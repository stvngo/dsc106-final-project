# Fire After Dark

DSC 106 final project. A single scrolling page about how wildfire keeps a daily clock, and how
wind-driven fires like the January 2025 Palisades Fire break it. Everything is built from GOES
weather satellite fire scans taken every 5 minutes.

## View it

The page loads JSON files and JavaScript modules, so it needs a web server (opening `index.html`
directly will not work):

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

VS Code Live Server also works. For GitHub Pages, publish from the repository root. There is no
build step. D3 v7 and topojson-client load from a CDN.

## The story, chapter by chapter

| Chapter | What it shows | Charts and interaction |
|---|---|---|
| Cold open | 11 p.m., January 7: 24 GW in the middle of the night | Map of the pixels burning at that moment |
| 1. The watcher | What the satellite is, what a pixel and a gigawatt are | Globe that zooms to Los Angeles as you scroll; one pixel with its average number of destroyed buildings; 24 GW as 24 reactor towers |
| 2. The rule | Fire follows the sun, everywhere in the country | Draw your guess of the daily curve, then reveal; a year of fire over the lower 48 states by day and hour (scroll steps pick out spring, summer, night, then zoom to January); national map you can play month by month, linked to a table of four regions by month and by hour |
| 3. Why night matters | Summer fires pulse once a day | Small multiples of four summer fires with linked hover |
| 4. The exception | Wind-driven fires burn in one burst at any hour | Small multiples of five wind-driven fires; scatter of peak hour against share of energy in the busiest 24 hours, hover for each fire's four days |
| 5. One night in Los Angeles | The first 24 hours of Palisades and Eaton | Detection times; a full-screen relief map and power strip where scrolling is the clock, and the page's colours follow the sun |
| What the night took | Buildings and lives lost | One square per destroyed building, revealed by scrolling |
| 6. Reading the record | Checks on the night | Two-satellite comparison; Los Angeles against the summer curve; replay of each fire |
| 7. Aftermath | Day one decided it | Cumulative energy; energy per fire and per acre; map of every pixel |
| 8. What it means | Takeaways and limits | |

## Files

```
index.html                    the page: chapters and text
css/tokens.css                colour and type tokens (night values; js/sky.js rewrites colours on scroll)
css/layout.css                chapters, pinned stages, text cards, responsive rules
css/components.css            chart cards, controls, chart chrome
js/main.js                    loads data, builds every chart, starts the scroll engine
js/scroll.js                  the only scroll listener: steps, progress, rail
js/sky.js                     sky states and the blend between them
js/util.js                    shared helpers (time formats, tooltip, projections, legends)
js/basemap.js                 background of the Los Angeles maps (relief, freeways, coast)
js/facts.js                   figures that do not come from the satellite, with sources
js/charts/*.js                one file per chart; each exports create(root, ctx)
data/la_fires.json            Los Angeles fires (scripts/build_web_data.py)
data/us_year.json             lower 48 states, 2025 (scripts/build_context_data.py)
data/fire_library.json        eleven fires, four days each (scripts/build_context_data.py)
data/states.geojson           outlines of the lower 48 states (scripts/build_basemap.py)
data/la_context.json          position of the relief image and freeway lines (scripts/build_basemap.py)
img/                          two photographs and the Los Angeles relief, credited on the page
scripts/
  extract_fdc.py              stream GOES fire files from AWS S3 and keep fire pixels
  build_fires.py              shared processing functions
  build_web_data.py           Los Angeles detections -> data/la_fires.json
  fetch_national.sh           downloads a year of GOES-East scans over the lower 48 states into data/raw/
  fetch_context.sh            downloads the fire library into data/raw/
  build_basemap.py            relief, freeways and state outlines (background only)
  build_truecolor.py          GOES-18 true-colour image of the Palisades smoke plume, Jan 7, 3:01 p.m. PST
  build_context_data.py       data/raw/ -> data/us_year.json and data/fire_library.json
visualizations/static/        static analysis: data, figure script, 7 PNG figures, summary table
PROPOSAL.md                   the project proposal
```

Each chart module returns `{ resize(), step(name), progress(t) }` (all optional). `js/scroll.js`
calls them; charts never listen to scrolling themselves.

## Rebuild the data

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install netCDF4==1.7.4 numpy pandas s3fs shapely matplotlib pillow pyshp

# Los Angeles (commands for the extraction are in visualizations/static/README.md)
python visualizations/static/la_fires_2025.py
python scripts/build_web_data.py --summer ../dsc106-project-3/data/fires.json

# Background for the maps (relief, freeways, state outlines)
python scripts/build_basemap.py

# Lower 48 states in 2025 and the fire library: about 27,000 files, roughly an hour and a half
sh scripts/fetch_national.sh
sh scripts/fetch_context.sh
python scripts/build_context_data.py
```

`data/raw/` is not committed.

## Data

- NOAA GOES-18, GOES-16 and GOES-19 `ABI-L2-FDCC` (Fire/Hot Spot Characterization), NOAA Open Data on AWS,
  buckets `noaa-goes18`, `noaa-goes16` and `noaa-goes19`: <https://registry.opendata.aws/noaa-goes/>.
  The national year uses GOES-East: GOES-16 until April 7, 2025, GOES-19 after.
- NIFC WFIGS interagency fire perimeters and incident locations.
- Summer 2026 western US fire data from our Project 3 (same product), for the usual daily cycle.
- Natural Earth land. US Census state outlines.
- Background only, not analysed: shaded relief from Mapzen Terrain Tiles on AWS Open Data; freeways from
  US Census TIGER/Line 2024 primary roads.
- Building, death and wind figures are official counts listed in `js/facts.js` and on the page.

Times are local clock time. Method, limits and sources for the Los Angeles data are in
[visualizations/static/README.md](visualizations/static/README.md).
