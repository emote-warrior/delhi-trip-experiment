# Delhi public transport dashboard (static site)

Open `index.html` by double-clicking it. No server is needed: the data are in `data/*.js`.
The basemap (OpenFreeMap) and the font (IBM Plex Sans) load from the internet; without a connection the map shows a plain background.

- `css/style.css`: shared frame (type scale 13/16/20/25 px, spacing steps of 4 and 8 px)
- `js/frame.js`: shared map, side panel boxes, card, hover label, caption and search; each tab registers itself
- `js/tab_network.js`: tab 1 (Network)
- `data/`: built by `scripts/dashboard/08_web_network.py`
- `lib/`: MapLibre GL JS 5.24.2 (BSD licence, see `lib/maplibre-LICENSE.txt`)

- `js/tab_actual.js` and `data/sim/`: Bus schedule vs reality, a simulation of Fri 18, Sat 19 and Sun 20 Dec 2026 against the timetable (data loaded when a day is picked).
- `js/tab_rhythm.js` and `data/rhythm/`: Metro ECG (ridership), station entries and exits from Jan 2021 to Feb 2025 (built by `scripts/dashboard/18_metro_breathing.py`; hourly files load when a period needs them).
- `data/boundary.js`: outer boundary of the MCD area, with NDMC and Delhi Cantonment as the inner line; dissolved and simplified (25 m) from the ward layer `Delhi_Wards`. `js/frame.js` draws it on every view and centres every full view on it.
- `js/tab_bunching.js` and `data/bunching/`: Bus bunching, incidents of 19 to 22 Dec 2026 (built by `scripts/dashboard/19_bunching_detect.py` and `20_bunching_pack.py`; `str_<day>.js` loads when a route is opened).

Weekly update of the day-by-day tabs (Bus schedule vs reality, Bus bunching): `python scripts/dashboard/22_update_days.py <folder of position zips> <bus timetable folder> <this folder>` adds every new full day as `data/sim/<date>.js` and `data/bunching/<date>.js` and rewrites `data/days.js`. The last seven days show as buttons, earlier ones under Older.
