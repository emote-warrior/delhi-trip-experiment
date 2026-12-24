# Delhi public transport dashboard

**Open it: https://emote-warrior.github.io/delhi-trip-experiment/**

Delhi's buses and metro over five winter days, 18 to 22 December 2026, on one clock that runs from 4 am to 2 am.

| Group | Sections |
|---|---|
| City | One day, Your neighbourhood, Network map |
| Access | Coverage and last mile, Metro gate access, Neighbourhood to neighbourhood, Access index |
| Bus | Bus schedule vs reality, Bus bunching, Real waiting time, Slow roads |
| Metro | Metro ECG (ridership), Where metro trips go |
| Night | After dark |

Every section has a guide that says how to read it, how the figures were made, what was assumed and where it can mislead. "About the data" in the page lists the sources and holds all tables for download.

## Without the internet

Download this repository (Code, Download ZIP), unpack it and open `index.html`. It needs no server and no connection.

## What is here

- `index.html`, `app.js`, `app.css`: the page. `app.js` is packed from separate source files.
- `data/`: the data of the page, loaded section by section and day by day.
- `downloads/`: tables as CSV and two map layers as GeoPackage. `00_tables-index.csv` says what a line of each table means, its dates and its source.
- `lib/`: MapLibre GL JS 5.24.2, with its licence.
- `assets/`: pictures of vehicles, modelled for this dashboard, and the logo of CBAS.

## Sources and licences

| What | Source | Terms |
|---|---|---|
| Bus timetable, stops and routes; live bus positions | [Transport Stack](https://delhi.transportstack.in), Open Transit Data Delhi, Transport Department, Government of Delhi | Transport Stack licence 1.0, with credit. Only results worked out from the live positions are here, not the positions themselves. |
| Metro timetable, gates, hourly entries and exits, trips between stations | Delhi Metro Rail Corporation, through Transport Stack | Same licence. The counts of passengers are given on request. |
| Namo Bharat timetable | NCRTC, through Transport Stack | Same licence |
| Opening dates of new sections | Prime Minister's Office and Business Standard, 22 February 2026; All India Radio News, 8 March 2026; Millennium Post, 13 April 2026 | News |
| Covid dates in Metro ECG | National Herald, December 2021; Business Standard, 1 March 2022 | News |
| Shared autos, e-rickshaws and Gramin Sewa | Survey by the Open Transit Data team, IIIT Delhi, January to April 2025, through Transport Stack | MIT licence |
| Base map; metro tracks, stations and some gates; the line around New Delhi and Delhi Cantonment | © OpenStreetMap contributors, Overture Maps Foundation | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Buildings | OpenStreetMap, Microsoft and Google Open Buildings, through Overture Maps Foundation | ODbL 1.0 |
| Walks, ways by road and road names | © TomTom, MultiNet, under the licence of the Centre for Science and Environment (CSE) | Only results worked out from the street data are here. |
| People | [High Resolution Settlement Layer](https://registry.opendata.aws/dataforgood-fb-hrsl/), Meta and CIESIN, Columbia University, 2022. Source imagery © 2016 Maxar | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Neighbourhoods and the edge of Delhi | Geospatial Delhi Limited (localities and PIN code areas), through DataMeet and [Indian Admin Boundaries](https://github.com/ramSeraph/indian_admin_boundaries) | CC0 1.0 |
| Ward names | State Election Commission, Delhi: [final list of the 250 wards of 2022](https://sec.delhi.gov.in/sites/default/files/SCERT/circulars-orders/wardwise_population_summary.pdf) | Published list. The map of the wards that was used to give each neighbourhood its ward does not say who drew it. |
| Night light | Night-time light data: SDGSAT-1 Glimmer Imager, International Research Center of Big Data for Sustainable Development Goals (CBAS). Preview picture of 13 December 2026 | Maps made from it are shown with this credit and the logo of CBAS, as its team asks. |
| Night audit of street light | Safetipin, [report on Delhi](https://safetipin.com/wp-content/uploads/2020/01/Delhi-Report-Print.pdf), ratings of about 2015 | The report states no terms. The ratings close to bus roads were read from its printed maps. They are all in `data/safetipin.js`. |
| Access index | Method of Transport for London, Assessing transport connectivity in London (2015), adapted | Method only |
| Fares | DTC fare chart 2020; metro fares of 25 August 2025; Airport Express fares as listed on metrogo.in and delhigpt.in, December 2026; Delhi Gazette, 9 January 2023 (auto and taxi); Motor Vehicle Aggregator Guidelines 2025 (cabs) | Published fares. The e-rickshaw fare is an assumption. |
| Fuel, charging and parking | Delhi prices of petrol and diesel, 16 December 2026; Indraprastha Gas (CNG), 29 August 2026; Delhi Electricity Regulatory Commission; New Delhi Municipal Council | Published prices |
| Roads closed to e-rickshaws | Transport Department, Government of Delhi, notification of 11 December 2014; Barapulla Road, 2021 | Published orders |
| Speeds of cars, cabs, two-wheelers, autos and e-rickshaws | [Google Maps](https://www.google.com/maps): travel times in traffic on 24 driving routes in Delhi, collected every hour, weekdays of November 2026. Cars and cabs move at the middle speed of each hour. Two-wheelers are taken as 12% quicker, autos and e-rickshaws as 5 to 10% quicker, with e-rickshaws at most at 25 km/h, their [limit by law](https://www.business-standard.com/article/pti-stories/govt-issues-notification-for-plying-of-e-rickshaws-114101000680_1.html) | [Terms of Google Maps Platform](https://cloud.google.com/maps-platform/terms). Only the middle speed of each hour is here, in `data/road_speeds.js`. |
| Map drawing | MapLibre GL JS | BSD licence, in `lib/` |

`metro_gates_used.csv`, `metro_distances_between_stations.csv` and `metro_station_points_moved.csv` are made in part from OpenStreetMap, so they are under the ODbL too.

## What was changed in the data

- Bus positions, sent about every two minutes, were matched to a route of the timetable and moved evenly along it between two positions. Vehicle numbers were removed.
- 61 metro stations whose point in the timetable file is 100 m or more off were moved to where they stand, and the lines and distances between stations were taken from the open map.
- Names of bus stops and stations were tidied for reading. The tables keep the names of the source.

## How far to trust it

- The live feed showed 68% of the bus kilometres in the timetable. A bus that sends no location is missing here, although it may have run.
- Five winter days are not a year. Fog, school timings and the season change buses and passengers.
- The figures are given as they are, without any promise that they are complete or correct. None of the sources above has checked them.

Prepared December 2026.
