/* Tab 1: Network. Data from data/*.js (built by scripts/dashboard/08_web_network.py). */
(function () {
  "use strict";
  const { esc, time, num } = DASH;
  const N = window.NET;
  const LINE_HEX = { RED: "#E2231A", YELLOW: "#FFCB05", BLUE: "#0067B1", GREEN: "#00A650", VIOLET: "#7E3F98", PINK: "#EC7FB1",
    MAGENTA: "#B0216F", GRAY: "#8E9094", GREY: "#8E9094", AQUA: "#00B5AD", ORANGE: "#F58220", RAPID: "#1E88C7" };
  const IPT_HEX = { "e-Rickshaw": "#2e7d4f", "Shared Auto": "#c98a00", "Gramin Sewa": "#8a5a2b", "Cycle Rickshaw": "#6a51a3" };
  const iptColour = ["match", ["get", "m"], ...Object.entries(IPT_HEX).flat(), "#6b7077"];

  const LAYERS = {
    bus_routes: ["bus-routes"], bus_stops: ["bus-stops"], metro: ["metro-lines", "metro-stations", "metro-labels"],
    added: ["added-lines", "added-stations"], nb: ["nb-line", "nb-added", "nb-stations", "nb-labels"],
    gates: ["gates"], ipt_routes: ["ipt-routes"], ipt_stops: ["ipt-stops"],
  };

  function lineChip(name) {
    const key = name.trim().toUpperCase().split(" ")[0];
    const c = LINE_HEX[key] || "#888";
    const label = name.trim().charAt(0) + name.trim().slice(1).toLowerCase();
    return `<span class="chip" style="background:${c}22;border-left:4px solid ${c};border-radius:3px">${esc(label)} Line</span>`;
  }
  function bars(h) {
    if (!h) return "";
    const max = Math.max(...h, 1);
    return `<h3>Buses per hour, by clock hour (timetable)</h3><div class="bars" aria-label="Buses per hour">` +
      h.map((v, i) => `<div class="${i === 8 || i === 9 ? "pk" : ""}" style="height:${(v / max) * 100}%" title="${String(i).padStart(2, "0")}:00 to ${String(i + 1).padStart(2, "0")}:00: ${v} buses"></div>`).join("") +
      `</div><div class="bars-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span></div>`;
  }
  const dl = (rows) => `<dl>${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;

  /* ---------------- highlight helpers ---------------- */
  function highlightRoutes(names) {
    DASH.map.setFilter("bus-routes-hl", ["in", ["get", "n"], ["literal", names]]);
  }
  function highlightStop(id) {
    DASH.map.setFilter("bus-stops-hl", ["==", ["get", "id"], id || "__none__"]);
  }
  const onCardClose = () => { highlightRoutes([]); highlightStop(null); };

  /* ---------------- cards ---------------- */
  function busStopCard(p) {
    const routes = (p.r || "").split(", ").filter(Boolean);
    highlightRoutes(routes); highlightStop(p.id);
    const flags = [];
    if (p.lc) flags.push("This stop is more than 300 m from the lines of the routes that call here, so its location in the timetable may be wrong.");
    if (!p.dl) flags.push("This stop is outside Delhi NCT.");
    DASH.showCard(`<p class="kind">Bus stop</p><h2>${esc(p.n)}</h2>` + flags.map((f) => `<p class="flag">${esc(f)}</p>`).join("") +
      dl([["Routes calling here", num(p.nr)], ["Buses a day", num(p.td)], ["Buses per hour, 8 to 10 am", num(p.pk)],
          ["First bus", time(p.f)], ["Last bus", time(p.l)],
          ["Fare stage", p.fs ? "Yes, on at least one route" : "Not marked on any route"]]) +
      bars(typeof p.h === "string" ? JSON.parse(p.h) : p.h) +
      `<h3>Routes (orange on the map; click one for its card)</h3><div class="chips">` +
      routes.map((r) => `<button class="chip" data-route="${esc(r)}">${esc(r)}</button>`).join("") + `</div>` +
      `<p class="note">Counts are departures in one day of the bus timetable (v32), both directions. A fare stage is a stop where the fare changes; it is marked on 1,214 of 2,574 routes.</p>`);
    document.querySelectorAll("#card-body [data-route]").forEach((b) => b.addEventListener("click", () => {
      const f = N.bus_routes.features.find((x) => x.properties.n === b.dataset.route);
      if (f) busRouteCard(f.properties, f);
    }));
  }
  function busRouteCard(p, f) {
    highlightRoutes([p.n]);
    if (f) fitTo(f.geometry);
    DASH.showCard(`<p class="kind">Bus route</p><h2>${esc(p.n)}</h2><p>${esc(p.ft || "")}</p>` +
      (p.sc ? `<p class="flag">The timetable speed of this route (${esc(p.v)} km/h) is not plausible; check before use.</p>` : "") +
      dl([["Operator", esc(p.op || "not given")], ["Trips a day (this direction)", num(p.td)], ["First departure", time(p.f)],
          ["Last departure", time(p.l)], ["Trip time in timetable", p.tm ? `${p.tm} min` : "not given"], ["Length", `${p.km} km`],
          ["Timetable speed", p.v ? `${p.v} km/h` : "not given"], ["Fare stages marked", p.st ? "Yes" : "No"]]) +
      `<p class="note">The timetable gives every route a near-flat speed (median 19.5 km/h at all hours), so trip times here are not observed times.</p>`);
  }
  function metroStationCard(p) {
    const lines = (p.ln || "").split(",").filter((s) => s.trim());
    DASH.showCard(`<p class="kind">Metro station</p><h2>${esc(p.n)}</h2><div class="chips">${lines.map(lineChip).join("")}</div>` +
      (p.also ? `<p class="flag">Also served by the ${esc(p.also)}. That stretch is not in the timetable.</p>` : "") +
      dl([["Trains a weekday (all lines, both ways)", num(p.t)], ["First train", time(p.f)], ["Last train", time(p.l)],
          ["Station type", esc(cap(p.ty) || "not given")], ["Interchange", p.ix === "Y" ? "Yes" : "No"],
          ["Lifts", p.lift == null ? "not given" : num(p.lift)], ["Usable gates on the map", p.g ? num(p.g) : "none located"],
          ["Parking: cycles", p.pc == null ? "not given" : num(p.pc)], ["Parking: two-wheelers", p.pm == null ? "not given" : num(p.pm)],
          ["Parking: cars", p.pk == null ? "not given" : num(p.pk)]]) +
      (p.pf && p.pf !== "timetable" ? `<p class="note">Station point taken from the DMRC gate sheet; the timetable point was wrong.</p>` : "") +
      `<p class="note">DMRC timetable, calendar ending Dec 31 2025. Lifts from the Transport Stack pathways file; parking spaces from the DMRC parking file.</p>`);
  }
  function addedStationCard(p) {
    DASH.showCard(`<p class="kind">${esc(p.sys)} station, not in the timetable</p><h2>${esc(p.n)}</h2><div class="chips">${lineChip(p.line)}</div>` +
      dl([["Stretch", esc(p.sec)], ["Status, Dec 17 2026", esc(p.s)], ["Opened", esc(p.o || "not yet")], ["Trains", "not in the DMRC timetable"]]) +
      `<p class="note">The DMRC timetable on Transport Stack ends on Dec 31 2025 and lacks this stretch. Line and station drawn from OpenStreetMap; opening checked against news reports.</p>`);
  }
  function nbStationCard(p) {
    const tt = p.t != null;
    DASH.showCard(`<p class="kind">Namo Bharat station</p><h2>${esc(p.n)}</h2>` +
      (tt ? dl([["Trains a day (both ways)", num(p.t)], ["First train", time(p.f)], ["Last train", time(p.l)]])
          : `<p class="flag">No trains for this station in the NCRTC timetable on Transport Stack.</p>` +
            dl([["Status, Dec 17 2026", esc(p.s)], ["Opened", esc(p.o || "not known")]])) +
      `<p class="note">The NCRTC timetable has trains only between Sahibabad and Modinagar North. The whole Sarai Kale Khan to Modipuram corridor opened on Feb 22 2026.</p>`);
  }
  function metroLineCard(p) {
    DASH.showCard(`<p class="kind">Metro line</p><h2>${esc(p.line)} Line</h2><p>${esc(p.ft)}</p>` +
      dl([["Trains a weekday (this direction)", num(p.t)], ["First departure", time(p.f)], ["Last departure", time(p.l)], ["Length", `${p.km} km`]]));
  }
  function addedLineCard(p) {
    DASH.showCard(`<p class="kind">${esc(p.sys)} stretch, not in the timetable</p><h2>${esc(p.line === "Namo Bharat" ? "Namo Bharat" : p.line + " Line")}</h2><p>${esc(p.ft)}</p>` +
      dl([["Opened", esc(p.o)], ["Length (OpenStreetMap track)", `${p.km} km`], ["Trains", "not in the timetable"]]) +
      `<p class="note">Drawn dashed because the Transport Stack timetable does not include it. Track from OpenStreetMap (via Overture Maps, release 2026-12-16).</p>`);
  }
  function nbLineCard(p) {
    DASH.showCard(`<p class="kind">Namo Bharat (RRTS)</p><h2>Delhi to Meerut</h2><p>Timetabled part: Sahibabad to Modinagar North</p>` +
      dl([["Trains a day (one direction)", num(p.t)], ["Length of timetabled part", `${p.km} km`]]));
  }
  function iptRouteCard(p) {
    DASH.showCard(`<p class="kind">Surveyed IPT route</p><h2>${esc(p.m)} from ${esc(p.hub)}</h2>` +
      dl([["Hours", `${time(p.f)} to ${time(p.l)}`], ["Typical gap between vehicles", p.hw ? `${p.hw} min` : "not given"],
          ["Stops", num(p.ns)], ["Trip time", p.tm ? `${p.tm} min` : "not given"], ["Length", `${p.km} km`]]) +
      `<p class="note">From the IIIT Delhi survey of shared and informal transport on Transport Stack. The survey covers some hubs only.</p>`);
  }
  function iptStopCard(p) {
    DASH.showCard(`<p class="kind">Surveyed IPT stop</p><h2>${esc(p.n)}</h2>` + dl([["Modes", esc(p.m)], ["Routes", num(p.nr)]]));
  }
  function gateCard(p) {
    DASH.showCard(`<p class="kind">Metro gate</p><h2>${esc(p.st)}: ${esc(p.n)}</h2>` +
      dl([["Leads to", esc(p.loc || "not given")], ["Distance from station point", `${num(p.d)} m`]]) +
      `<p class="note">From the DMRC gate sheet on Transport Stack, after cleaning. Only gates within 600 m of their station are shown.</p>`);
  }
  const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1).toLowerCase() : s);

  function fitTo(geom) {
    const b = new maplibregl.LngLatBounds();
    const walk = (c) => (typeof c[0] === "number" ? b.extend(c) : c.forEach(walk));
    walk(geom.coordinates);
    DASH.map.fitBounds(b, { padding: { top: 48, bottom: 72, left: 48, right: 400 }, maxZoom: 15, duration: 600 });
  }

  /* ---------------- panel text ---------------- */
  const legendHtml = `
    <div class="lg-group"><h3>Rail</h3>
      <label class="lg-row"><input type="checkbox" data-l="metro" checked><span class="sw sw-line" style="border-color:#0067B1"></span>Metro lines and stations (timetable)</label>
      <div class="lines-key">${Object.entries({ Red: "#E2231A", Yellow: "#FFCB05", Blue: "#0067B1", Green: "#00A650", Violet: "#7E3F98", Pink: "#EC7FB1", Magenta: "#B0216F", Grey: "#8E9094", Aqua: "#00B5AD", "Airport Express": "#F58220", Rapid: "#1E88C7" })
        .map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join("")}</div>
      <label class="lg-row"><input type="checkbox" data-l="added" checked><span class="sw sw-dash" style="border-color:#B0216F"></span>Open metro stretches not in the timetable</label>
      <label class="lg-row"><input type="checkbox" data-l="nb" checked><span class="sw sw-line" style="border-color:#D7262F"></span>Namo Bharat (dashed: open, not in the timetable)</label>
      <label class="lg-row"><input type="checkbox" data-l="gates"><span class="sw sw-sq" style="background:#1b1d1f"></span>Metro gates (zoom in)</label>
    </div>
    <div class="lg-group"><h3>Bus</h3>
      <label class="lg-row"><input type="checkbox" data-l="bus_routes" checked><span class="sw sw-line" style="border-color:#9aa3ad"></span>Bus routes (orange: selected)</label>
      <label class="lg-row"><input type="checkbox" data-l="bus_stops" checked><span class="sw sw-dot" style="background:#37414b"></span>Bus stops, larger with more buses (zoom in)</label>
    </div>
    <div class="lg-group"><h3>Surveyed IPT</h3>
      <label class="lg-row"><input type="checkbox" data-l="ipt_routes" checked><span class="sw sw-line" style="border-color:#2e7d4f"></span>IPT routes</label>
      <div class="lines-key">${Object.entries(IPT_HEX).map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join("")}</div>
      <label class="lg-row"><input type="checkbox" data-l="ipt_stops"><span class="sw sw-dot" style="background:#c98a00"></span>IPT stops (zoom in)</label>
    </div>`;

  const TAB = {
    id: "network",
    question: "Where do buses, metro, Namo Bharat and surveyed IPT run, and how often?",
    legendHtml,
    onCardClose,
    searchLabel: "Find a stop or station",
    searchHint: "Type a name, for example Kashmere Gate",
    how: `<ol>
      <li>Hover over a stop, station or line to see its name.</li>
      <li>Click it to open its card. A bus stop card shows buses per hour through the day and lights up every route that calls there.</li>
      <li>Click a route in a stop card to see that route alone.</li>
      <li>Find a stop or station by name in the box above.</li>
      <li>Turn layers on or off in the Legend. Bus stops appear from zoom 11, IPT stops and metro gates from zoom 14.</li>
      <li>Press Esc or × to close a card.</li>
      <li>Press <b>Clear selection</b> at the top left of the map to start again.</li></ol>`,
    method: `<p>All layers come from the open GTFS timetables on Transport Stack, cleaned on Dec 17 2026.</p>
      <ul><li><b>Buses:</b> timetable v32, 2,574 route directions and 6,862 stops. Buses a day and buses per hour count every departure at the stop in one timetable day, in both directions. Buses per hour for 8 to 10 am is the two-hour count halved.</li>
      <li><b>Metro:</b> DMRC timetable, 262 stations. Trains a weekday count every departure at the station on all lines. Lifts come from the pathways file and parking spaces from the DMRC parking file.</li>
      <li><b>Metro gates:</b> the DMRC gate sheet, whose coordinates were rewritten into decimal degrees. 427 gates within 600 m of their station are shown.</li>
      <li><b>Namo Bharat:</b> NCRTC timetable, 16 stations.</li>
      <li><b>IPT:</b> 316 routes and 1,706 stops from the IIIT Delhi survey of e-rickshaw, shared auto, Gramin Sewa and cycle rickshaw routes.</li>
      <li><b>Stretches not in the timetables:</b> rail open by Dec 17 2026 but missing from the timetables is drawn dashed from OpenStreetMap track, cut between its stations. Openings were checked against news reports.</li></ul>`,
    assumptions: `<ul>
      <li>One timetable day stands for a typical weekday. Every trip in the timetable is taken to run.</li>
      <li>Times after midnight are shown as the next day (the timetable writes 1:44 am as 25:44).</li>
      <li>Stretches not in the timetable are shown without train counts; no frequency is assumed for them.</li>
      <li>At 9 metro stations the timetable point was wrong by up to 12 km; the gate sheet point is used (marked on the card).</li></ul>`,
    limitations: `<ul>
      <li>This is the timetable, not what ran. Tab 5 will compare it with bus positions.</li>
      <li>The bus timetable gives nearly every route the same speed at all hours (median 19.5 km/h), so trip times are not observed times.</li>
      <li>The metro calendar ended on Dec 31 2025. Three Phase 4 stretches (Janakpuri West to Krishna Park Extension, Majlis Park to Deepali Chowk, Majlis Park to Maujpur-Babarpur) are missing and are drawn dashed. Krishna Park Extension to Deepali Chowk and the Golden Line were not open on Dec 17 2026 and are not shown.</li>
      <li>The Namo Bharat timetable has trains only from Sahibabad to Modinagar North. Its Delhi and Meerut ends are drawn dashed. Jangpura is shown grey: its opening could not be confirmed.</li>
      <li>Only 427 of 580 located gates are usable, at 159 of 240 DMRC stations; other stations have no gate on the map.</li>
      <li>421 bus stops are outside Delhi NCT; 21 stops lie more than 300 m from their routes and 16 routes have an implausible timetable speed (flagged on their cards).</li>
      <li>Fare stages are marked on 1,214 of 2,574 bus routes only.</li>
      <li>The IPT survey covers selected hubs, not the whole city.</li>
      <li>The map shows supply, not passengers or crowding.</li></ul>`,
    sources: `<ul>
      <li>Transport Stack, Delhi (Transport Department, GNCTD, with IIIT Delhi): bus GTFS v32, DMRC GTFS, station and gate locations, parking and pathways files, NCRTC GTFS, shared mobility GTFS. Downloaded Dec 17 2026.</li>
      <li>Rail track and station points for stretches not in the timetables: © OpenStreetMap contributors (ODbL), via Overture Maps release 2026-12-16.</li>
      <li>Openings: Prime Minister's Office, Feb 22 2026 (full Delhi to Meerut Namo Bharat corridor); Business Standard, Feb 22 2026; All India Radio News, Mar 8 2026 (two Phase 4 corridors); Millennium Post, Apr 13 2026 (Phase 4 status).</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors. Map library: MapLibre GL JS.</li></ul>
      <p class="note">Prepared December 2026. Layers can be downloaded as shapefile, GeoPackage and GeoJSON (link to be added on publication).</p>`,
    caption: `<b>Map 1.</b> Delhi's bus, metro, Namo Bharat and surveyed IPT network, timetables as published on Transport Stack (Dec 2026). Dashed lines: open stretches missing from the timetables.<br><b>Source:</b> Transport Stack (GNCTD, IIIT Delhi); OpenStreetMap contributors via Overture Maps; news reports (see Notes and sources).`,

    init(map) {
      const fc = (x) => x;
      map.addSource("bus_routes", { type: "geojson", data: N.bus_routes, promoteId: "id" });
      map.addSource("bus_stops", { type: "geojson", data: N.bus_stops });
      map.addSource("metro_lines", { type: "geojson", data: N.metro.lines });
      map.addSource("metro_stations", { type: "geojson", data: N.metro.stations });
      map.addSource("gates", { type: "geojson", data: N.metro.gates });
      map.addSource("added_lines", { type: "geojson", data: N.metro.added_lines });
      map.addSource("added_stations", { type: "geojson", data: N.metro.added_stations });
      map.addSource("nb_line", { type: "geojson", data: N.namo_bharat.lines });
      map.addSource("nb_stations", { type: "geojson", data: N.namo_bharat.stations });
      map.addSource("ipt_routes", { type: "geojson", data: N.ipt.routes });
      map.addSource("ipt_stops", { type: "geojson", data: N.ipt.stops });
      const z = (a, b) => ["interpolate", ["linear"], ["zoom"], 9, a, 15, b];
      const metroAdded = ["==", ["get", "sys"], "Metro"], nbAdded = ["==", ["get", "sys"], "Namo Bharat"];

      map.addLayer({ id: "bus-routes", type: "line", source: "bus_routes", layout: { "line-cap": "round" },
        paint: { "line-color": "#8f99a3", "line-width": z(0.4, 1.6), "line-opacity": 0.35 } });
      map.addLayer({ id: "ipt-routes", type: "line", source: "ipt_routes", paint: { "line-color": iptColour, "line-width": z(0.8, 2.5), "line-opacity": 0.85 } });
      map.addLayer({ id: "bus-routes-hl", type: "line", source: "bus_routes", filter: ["in", ["get", "n"], ["literal", []]],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#c2541b", "line-width": z(2, 4.5), "line-opacity": 0.9 } });
      map.addLayer({ id: "metro-lines", type: "line", source: "metro_lines", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(2.2, 5) } });
      map.addLayer({ id: "added-lines", type: "line", source: "added_lines", filter: metroAdded, layout: { "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(2.2, 5), "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "nb-line", type: "line", source: "nb_line", layout: { "line-cap": "round" }, paint: { "line-color": "#D7262F", "line-width": z(2.8, 6) } });
      map.addLayer({ id: "nb-added", type: "line", source: "added_lines", filter: nbAdded, paint: { "line-color": "#D7262F", "line-width": z(2.8, 6), "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "gates", type: "circle", source: "gates", minzoom: 14, layout: { visibility: "none" },
        paint: { "circle-radius": 3, "circle-color": "#1b1d1f", "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });
      map.addLayer({ id: "ipt-stops", type: "circle", source: "ipt_stops", minzoom: 14, layout: { visibility: "none" },
        paint: { "circle-radius": 3, "circle-color": "#c98a00", "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });
      map.addLayer({ id: "bus-stops", type: "circle", source: "bus_stops", minzoom: 11,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, ["interpolate", ["linear"], ["get", "td"], 0, 1.2, 1500, 4],
                                                                         16, ["interpolate", ["linear"], ["get", "td"], 0, 3, 1500, 9]],
                 "circle-color": "#37414b", "circle-opacity": 0.8, "circle-stroke-color": "#fff", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 0, 14, 1] } });
      map.addLayer({ id: "bus-stops-hl", type: "circle", source: "bus_stops", filter: ["==", ["get", "id"], "__none__"],
        paint: { "circle-radius": 8, "circle-color": "#c2541b", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
      map.addLayer({ id: "metro-stations", type: "circle", source: "metro_stations",
        paint: { "circle-radius": z(2.5, 7), "circle-color": "#fff", "circle-stroke-color": "#1b1d1f", "circle-stroke-width": z(1.2, 2.2) } });
      map.addLayer({ id: "added-stations", type: "circle", source: "added_stations",
        paint: { "circle-radius": z(2.5, 7), "circle-color": ["case", ["==", ["get", "s"], "open"], "#fff", "#c9ccd0"],
                 "circle-stroke-color": ["match", ["get", "line"], "Pink", "#EC7FB1", "Magenta", "#B0216F", "#888"], "circle-stroke-width": z(1.5, 2.5) } });
      map.addLayer({ id: "nb-stations", type: "circle", source: "nb_stations",
        paint: { "circle-radius": z(3, 8), "circle-color": ["case", ["==", ["get", "s"], "open"], "#fff", "#c9ccd0"],
                 "circle-stroke-color": "#D7262F", "circle-stroke-width": z(1.5, 2.5) } });
      const labelLayout = { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true };
      const labelPaint = { "text-color": "#1b1d1f", "text-halo-color": "#fff", "text-halo-width": 1.5 };
      map.addLayer({ id: "metro-labels", type: "symbol", source: "metro_stations", minzoom: 13, layout: labelLayout, paint: labelPaint });
      map.addLayer({ id: "added-labels", type: "symbol", source: "added_stations", minzoom: 13, layout: labelLayout, paint: labelPaint });
      map.addLayer({ id: "nb-labels", type: "symbol", source: "nb_stations", minzoom: 11, layout: labelLayout, paint: labelPaint });
      LAYERS.added.push("added-labels");

      DASH.hover(["metro-stations", "added-stations", "nb-stations", "gates", "bus-stops", "ipt-stops", "metro-lines", "added-lines", "nb-line", "nb-added", "ipt-routes", "bus-routes"],
        (f, id) => {
          const p = f.properties;
          switch (id) {
            case "metro-stations": return `${p.n} metro station`;
            case "added-stations": return `${p.n} (${p.line} Line, ${p.s})`;
            case "nb-stations": return `${p.n} Namo Bharat station`;
            case "gates": return `${p.st}: ${p.n}`;
            case "bus-stops": return `${p.n} bus stop: ${p.nr} routes, ${p.td} buses a day`;
            case "ipt-stops": return `${p.n} (${p.m})`;
            case "metro-lines": return `${p.line} Line: ${p.ft}`;
            case "added-lines": case "nb-added": return `${p.line === "Namo Bharat" ? "Namo Bharat" : p.line + " Line"}: ${p.ft} (not in timetable)`;
            case "nb-line": return "Namo Bharat: Sahibabad to Modinagar North";
            case "ipt-routes": return `${p.m} route from ${p.hub}`;
            default: return `Bus route ${p.n}: ${p.ft || ""}`;
          }
        });
      DASH.click(["metro-stations", "added-stations", "nb-stations", "gates", "bus-stops", "ipt-stops", "metro-lines", "added-lines", "nb-added", "nb-line", "ipt-routes", "bus-routes"],
        (f, id) => {
          const p = f.properties;
          if (id !== "bus-stops" && id !== "bus-routes") { highlightRoutes([]); highlightStop(null); }
          ({ "metro-stations": metroStationCard, "added-stations": addedStationCard, "nb-stations": nbStationCard, gates: gateCard,
             "bus-stops": busStopCard, "ipt-stops": iptStopCard, "metro-lines": metroLineCard, "added-lines": addedLineCard,
             "nb-added": addedLineCard, "nb-line": nbLineCard, "ipt-routes": iptRouteCard,
             "bus-routes": (q) => { highlightStop(null); busRouteCard(q, N.bus_routes.features.find((x) => x.properties.id === q.id)); } })[id](p);
        });

      // search index
      const fly = (c, z2) => map.flyTo({ center: c, zoom: z2 || 15, duration: 800 });
      const items = [];
      N.metro.stations.features.forEach((f) => items.push({ label: `${f.properties.n} (metro)`, go: () => { fly(f.geometry.coordinates); metroStationCard(f.properties); } }));
      N.metro.added_stations.features.forEach((f) => items.push({ label: `${f.properties.n} (metro)`, go: () => { fly(f.geometry.coordinates); addedStationCard(f.properties); } }));
      N.namo_bharat.stations.features.forEach((f) => items.push({ label: `${f.properties.n} (Namo Bharat)`, go: () => { fly(f.geometry.coordinates, 13); nbStationCard(f.properties); } }));
      N.bus_stops.features.forEach((f) => items.push({ label: `${f.properties.n} (bus stop)`, go: () => { fly(f.geometry.coordinates, 15); busStopCard(f.properties); } }));
      DASH.setSearch(items);
    },

    afterFill(map) {
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => {
        cb.addEventListener("change", () => {
          const extra = cb.dataset.l === "bus_routes" ? ["bus-routes-hl"] : cb.dataset.l === "bus_stops" ? ["bus-stops-hl"] : [];
          LAYERS[cb.dataset.l].concat(extra).forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", cb.checked ? "visible" : "none"));
        });
      });
    },
  };
  DASH.register(TAB);
})();
