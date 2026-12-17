# Delhi public transport dashboard (static site)

Open `index.html` by double-clicking it. No server is needed: the data are in `data/*.js`.
The basemap (OpenFreeMap) and the font (IBM Plex Sans) load from the internet; without a connection the map shows a plain background.

- `css/style.css`: shared frame (type scale 13/16/20/25 px, spacing steps of 4 and 8 px)
- `js/frame.js`: shared map, side panel boxes, card, hover label, caption and search; each tab registers itself
- `js/tab_network.js`: tab 1 (Network)
- `data/`: built by `scripts/dashboard/08_web_network.py`
- `lib/`: MapLibre GL JS 5.24.2 (BSD licence, see `lib/maplibre-LICENSE.txt`)

Tabs 2 to 5 are shown greyed out until they are built.
