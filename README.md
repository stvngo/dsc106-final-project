# Fire After Dark

![Live site](https://img.shields.io/github/deployments/stvngo/dsc106-final-project/github-pages?label=live%20site&logo=githubpages&logoColor=white)
![DSC 106, UC San Diego](https://img.shields.io/badge/DSC_106-UC_San_Diego-182B49)
![Data: NOAA GOES](https://img.shields.io/badge/data-NOAA_GOES--18_%2F_16_%2F_19-0A4595)
![D3.js v7](https://img.shields.io/badge/D3.js-v7-F9A03C?logo=d3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES_modules-F7DF1E?logo=javascript&logoColor=black)
![HTML and CSS](https://img.shields.io/badge/HTML5-CSS3-E34F26?logo=html5&logoColor=white)
![Python](https://img.shields.io/badge/Python-data_pipeline-3776AB?logo=python&logoColor=white)
![Last commit](https://img.shields.io/github/last-commit/stvngo/dsc106-final-project)

**Wildfire usually follows the sun. The January 2025 Los Angeles fires did not.**

A scrolling data story built from GOES weather satellite fire scans, taken every 5 minutes. It shows
that wildfire keeps a daily clock, peaking in the afternoon and quieting at night, and how the
wind-driven Palisades and Eaton fires broke that clock and burned hardest in the middle of the night.

**[Read the story →](https://stvngo.github.io/dsc106-final-project/)**

![Demo video: Fire After Dark, the night map at 11:30 p.m. on January 7, 2025](img/demo-poster.jpg)

Steven Ngo, Aditya Mittal and Leo Wong · DSC 106, UC San Diego

---



## The story


| Chapter                         | What it shows                                                                  | How you explore it                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| **Cold open**                   | 11 p.m., January 7: Los Angeles is burning at 24 GW in the middle of the night | Map of the pixels burning at that moment                                                                                         |
| **1. The watcher**              | What the satellite is, and what a pixel and a gigawatt mean                    | A globe that zooms to Los Angeles as you scroll; one pixel filled with the buildings lost inside it; 24 GW as 24 reactor towers  |
| **2. The rule**                 | Fire follows the sun, all over the country                                     | Draw your guess of the daily curve, then check it; a year of US fire by day and hour; a national map that plays the year a week at a time as you scroll |
| **3. The exception**            | Wind-driven fires burn in a single burst, at any hour                          | Five wind-driven fires side by side; a scatter of peak hour against how fast each fire spent its energy, with hover details      |
| **4. One night in Los Angeles** | The first 24 hours of Palisades and Eaton                                      | A full-screen map where scrolling moves the clock and the page's colours follow the sun, linked to a power strip                 |
| **What the night took**         | Buildings and lives lost                                                       | One square for every destroyed building, filled in as you scroll, with photographs                                               |
| **5. What it means**            | Takeaways and limits                                                           |                                                                                                                                  |




## Run it locally

The page loads JSON and JavaScript modules, so it needs a web server; opening `index.html`
directly won't work.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

There is no build step. D3 v7 and topojson-client load from a CDN. GitHub Pages publishes the
repository root from `main`.

## How it's built

```
index.html            the page: every chapter's text and chart containers
css/                  tokens (colours, type), layout, chart components
js/main.js            loads the data, builds every chart, starts the scroll engine
js/scroll.js          the only scroll listener: step changes, progress, the top rail
js/sky.js             the page's colours, blended between sky states as you scroll
js/charts/*.js        one module per chart, each exporting create(root, ctx)
js/facts.js           figures that do not come from the satellite, with sources
data/                 processed data the page loads
img/                  photographs (credited on the page), map backgrounds, favicon
scripts/              data pipeline: GOES download and processing, map backgrounds
visualizations/static/  the earlier static analysis: figures, data and method notes
```

Each chart returns `{ resize(), step(name), progress(t) }`, all optional. `js/scroll.js` calls
them; charts never listen to scrolling themselves.

## Data

- **Fire detections:** NOAA GOES-18, GOES-16 and GOES-19 `ABI-L2-FDCC` (Fire/Hot Spot Characterization),
from [NOAA Open Data on AWS](https://registry.opendata.aws/noaa-goes/). The national year uses GOES-East:
GOES-16 until April 7, 2025, GOES-19 after.
- **Fire perimeters and origins:** NIFC WFIGS interagency perimeters and incident locations.
- **The usual daily cycle:** western US summer fire data from our Project 3 (same satellite product).
- **Buildings, deaths and wind:** official counts from CAL FIRE and the Los Angeles County Medical
Examiner, listed in `js/facts.js` and on the page.
- **Map backgrounds (not analysed):** Mapzen Terrain Tiles relief, US Census TIGER/Line roads and state
outlines, Natural Earth land.

Los Angeles times are Pacific Standard Time; the national charts use local solar time. The method and limits for the Los Angeles data are in
[visualizations/static/README.md](visualizations/static/README.md).

## Rebuilding the data

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install netCDF4==1.7.4 numpy pandas s3fs shapely matplotlib pillow pyshp

# Los Angeles (the extraction commands are in visualizations/static/README.md)
python visualizations/static/la_fires_2025.py
python scripts/build_web_data.py --summer ../dsc106-project-3/data/fires.json

# Map backgrounds: relief, roads, state outlines
python scripts/build_basemap.py

# The national year and the fire library: about 27,000 files, roughly 90 minutes
sh scripts/fetch_national.sh
sh scripts/fetch_context.sh
python scripts/build_context_data.py
```

Raw downloads go to `data/raw/`, which is not committed.