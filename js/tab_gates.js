/* Tab 3: Metro gate access. Data from data/gates.js (built by scripts/dashboard/10_gate_paths.py)
   and data/bus_stops.js, metro.js, namo_bharat.js (tab 1). */
(function () {
  "use strict";
  const { esc, num } = DASH;
  const G = window.GATES, N = window.NET;
  if (!G) return;

  // Road groups walked along (TomTom road class). The colours are the agreed key; change them here only.
  const GROUP = [
    { n: "Arterial", lbl: "Arterial (major road)", hex: "#b2182b" },
    { n: "Sub-arterial", lbl: "Sub-arterial (secondary road)", hex: "#e66101" },
    { n: "Collector", lbl: "Collector (local connecting road)", hex: "#b8860b" },
    { n: "Local street", lbl: "Local street or lane", hex: "#2166ac" },
    { n: "Link to road", lbl: "Straight link from gate or stop to the road", hex: "#6b7077" },
  ];
  const LINE_HEX = { RED: "#E2231A", YELLOW: "#FFCB05", BLUE: "#0067B1", GREEN: "#00A650", VIOLET: "#7E3F98", PINK: "#EC7FB1",
    MAGENTA: "#B0216F", GRAY: "#8E9094", GREY: "#8E9094", AQUA: "#00B5AD", ORANGE: "#F58220", RAPID: "#1E88C7", NAMO: "#D7262F" };
  const SPEED = G.speed_m_min;

  const stops = new Map(N.bus_stops.features.map((f) => [String(f.properties.id), f]));
  let sel = null;        // station id
  let selStop = null;    // bus stop id

  const mins = (m) => Math.max(1, Math.round(m / SPEED));
  const metres = (m) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m / 10) * 10} m`);
  const sysName = (s) => (s.sys === "Namo Bharat" ? "Namo Bharat station" : "Metro station");
  const dl = (rows) => `<dl>${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;

  function lineChips(ln) {
    return String(ln || "").split(",").map((x) => x.trim()).filter(Boolean).map((name) => {
      const key = name.toUpperCase().split(/[ /]/)[0];
      const c = LINE_HEX[key] || "#888";
      const label = key === "NAMO" ? "Namo Bharat" : name.charAt(0) + name.slice(1).toLowerCase().replace("/airport", " (Airport)");
      return `<span class="chip" style="background:${c}22;border-left:4px solid ${c};border-radius:3px">${esc(label)}${key === "NAMO" || key === "RAPID" ? "" : " Line"}</span>`;
    }).join(" ");
  }
  function stack(by, total) {
    const t = total || by.reduce((a, b) => a + b, 0) || 1;
    return `<div class="cov-stack gt-stack" role="img" aria-label="${GROUP.map((g, i) => `${g.n} ${Math.round((by[i] / t) * 100)}%`).join(", ")}">` +
      by.map((v, i) => (v > 0 ? `<i style="width:${(v / t) * 100}%;background:${GROUP[i].hex}" title="${GROUP[i].n}: ${Math.round(v)} m"></i>` : "")).join("") + `</div>`;
  }

  /* ---------------- map data for one station ---------------- */
  function pathFeatures(s) {
    const feats = [];
    s.p.forEach(([sid, , , , parts]) => parts.forEach(([g, cs]) => {
      if (cs.length > 1) feats.push({ type: "Feature", properties: { s: sid, g }, geometry: { type: "LineString", coordinates: cs } });
    }));
    return { type: "FeatureCollection", features: feats };
  }
  function stopFeatures(s) {
    return { type: "FeatureCollection", features: s.p.map(([sid, , w]) => {
      const f = stops.get(sid);
      return f && { type: "Feature", properties: { id: sid, n: f.properties.n, w, pk: f.properties.pk }, geometry: f.geometry };
    }).filter(Boolean) };
  }
  function originFeatures(s) {
    return { type: "FeatureCollection", features: s.o.map(([o, loc, x, y]) => ({ type: "Feature", properties: { o, loc, st: s.n }, geometry: { type: "Point", coordinates: [x, y] } })) };
  }
  const EMPTY = { type: "FeatureCollection", features: [] };

  function selectStation(id, zoom) {
    const s = G.stations[id];
    if (!s) return;
    sel = id; selStop = null;
    const m = DASH.map;
    m.getSource("gt_paths").setData(pathFeatures(s));
    m.getSource("gt_reached").setData(stopFeatures(s));
    m.getSource("gt_origins").setData(originFeatures(s));
    m.setFilter("gt-stations-hl", ["==", ["get", "id"], id]);
    styleSelStop();
    if (zoom !== false) {
      const b = new maplibregl.LngLatBounds(s.xy, s.xy);
      s.o.forEach(([, , x, y]) => b.extend([x, y]));
      s.p.forEach(([sid]) => { const f = stops.get(sid); if (f) b.extend(f.geometry.coordinates); });
      if (!s.p.length) { b.extend([s.xy[0] - 0.006, s.xy[1] - 0.005]); b.extend([s.xy[0] + 0.006, s.xy[1] + 0.005]); }
      const narrow = window.innerWidth < 900;
      m.fitBounds(b, { padding: narrow ? 40 : { top: 56, bottom: 80, left: 56, right: 440 }, maxZoom: 16.5, duration: 700 });
    }
    stationCard(s);
  }
  function styleSelStop() {
    const m = DASH.map;
    const on = selStop ? ["==", ["get", "s"], selStop] : true;
    m.setPaintProperty("gt-paths", "line-opacity", selStop ? ["case", on, 1, 0.25] : 0.9);
    m.setPaintProperty("gt-paths-case", "line-opacity", selStop ? ["case", on, 1, 0.2] : 0.9);
    m.setPaintProperty("gt-links", "line-opacity", selStop ? ["case", on, 1, 0.25] : 0.9);
    m.setFilter("gt-paths-hl", ["all", ["!=", ["get", "g"], 4], ["==", ["get", "s"], selStop || "__none__"]]);
    m.setFilter("gt-reached-hl", ["==", ["get", "id"], selStop || "__none__"]);
    document.querySelectorAll("#card-body tr[data-stop]").forEach((tr) => tr.classList.toggle("on", tr.dataset.stop === selStop));
  }
  function selectStop(sid, scroll) {
    selStop = selStop === sid ? null : sid;
    styleSelStop();
    if (scroll && selStop) {
      const tr = document.querySelector(`#card-body tr[data-stop="${CSS.escape(sid)}"]`);
      if (tr) tr.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  /* ---------------- card ---------------- */
  function stationCard(s) {
    const head = `<p class="kind">${sysName(s)}${s.tt ? "" : " · not in the timetable"}</p><h2>${esc(s.n)}</h2><p class="chips">${lineChips(s.sys === "Namo Bharat" ? "Namo Bharat" : s.ln)}</p>`;
    const from = s.ng ? `${s.ng} usable gate${s.ng > 1 ? "s" : ""}` : (s.sys === "Metro" && s.tt ? "Station point (no usable gate in the DMRC sheet)" : "Station point (no gate data)");
    if (!s.net) {
      DASH.showCard(head + dl([["Walks start from", from]]) +
        `<p class="flag">This station is outside Delhi NCT. The TomTom walking network used here covers Delhi only, so its walks are not worked out.</p>`);
      return;
    }
    if (!s.p.length) {
      DASH.showCard(head + dl([["Walks start from", from]]) +
        `<p class="flag">No bus stop in the bus timetable is within a 1 km walk of this station on the road network.</p>` +
        `<p class="note">The walk is measured on roads only. Where a railway line, river or wall lies between the station and the stops, the walk can be much longer than the straight line.</p>`);
      return;
    }
    const tot = [0, 0, 0, 0, 0];
    s.p.forEach((p) => p[3].forEach((v, i) => { tot[i] += v; }));
    const allRoutes = new Set();
    s.p.forEach(([sid]) => { const f = stops.get(sid); if (f && f.properties.r) f.properties.r.split(",").forEach((r) => r.trim() && allRoutes.add(r.trim())); });
    const in500 = s.p.filter((p) => p[2] <= 500).length;
    const near = s.p[0];
    const rows = s.p.map(([sid, org, w, by]) => {
      const f = stops.get(sid), p = f ? f.properties : {};
      const routes = p.r ? p.r.split(",").map((r) => r.trim()).filter(Boolean) : [];
      return `<tr data-stop="${esc(sid)}"><td><button class="gt-stop">${esc(p.n || sid)}</button>` +
        `<span class="gt-sub">from ${esc(org)}</span>${stack(by)}` +
        (routes.length ? `<details class="gt-routes"><summary>${routes.length} route${routes.length > 1 ? "s" : ""}</summary>${routes.map(esc).join(", ")}</details>` : `<span class="gt-sub">no route</span>`) +
        `</td><td class="gt-num">${metres(w)}<br><span class="gt-sub">${mins(w)} min</span></td><td class="gt-num">${p.pk == null ? "–" : num(p.pk)}</td></tr>`;
    }).join("");
    DASH.showCard(head +
      dl([["Walks start from", from],
          ["Bus stops within a 1 km walk", `${num(s.p.length)} (${num(in500)} within 500 m)`],
          ["Nearest bus stop", `${esc((stops.get(near[0]) || { properties: {} }).properties.n || near[0])}, ${metres(near[2])} (${mins(near[2])} min)`],
          ["Bus routes at these stops", num(allRoutes.size)]]) +
      `<h3>Road types walked along (all ${s.p.length} walks)</h3>${stack(tot)}` +
      `<p class="gt-keyline">${GROUP.map((g, i) => (tot[i] > 0 ? `<span><i style="background:${g.hex}"></i>${g.n} ${Math.round((tot[i] / tot.reduce((a, b) => a + b, 0)) * 100)}%</span>` : "")).join("")}</p>` +
      `<h3>Bus stops reached, nearest first</h3>` +
      `<table class="cov-table gt-table"><thead><tr><th>Bus stop, gate and road types</th><th>Walk</th><th>Buses an hour, 8 to 10 am</th></tr></thead><tbody>${rows}</tbody></table>` +
      `<p class="note">Shortest walk on the road network at 4.5 km/h. Buses an hour is the average of 8 to 9 am and 9 to 10 am in the bus timetable (v32), all routes at that stop. Stops on opposite sides of a road are listed separately. Click a stop to light up its walk.</p>`);
    document.querySelectorAll("#card-body tr[data-stop]").forEach((tr) => {
      tr.querySelector(".gt-stop").addEventListener("click", () => selectStop(tr.dataset.stop, false));
    });
  }

  /* ---------------- panel text ---------------- */
  const shareLine = () => {
    const s = G.share_all;
    return `Across all ${num(G.counts.paths)} walks, ${Math.round(s["Arterial"])}% of the metres are along arterial roads, ${Math.round(s["Sub-arterial"])}% sub-arterial, ${Math.round(s["Collector"])}% collector and ${Math.round(s["Local street"])}% local streets.`;
  };
  const legendHtml = `
    <div class="lg-group"><h3>Walking path, by road type walked along</h3>
      ${GROUP.map((g, i) => `<div class="lg-row"><span></span><span class="sw ${i === 4 ? "sw-dash" : "sw-line"}" style="border-color:${g.hex};border-top-width:${i === 4 ? 2 : 4}px"></span><span>${esc(g.lbl)}</span></div>`).join("")}
      <p class="note">${shareLine()}</p></div>
    <div class="lg-group"><h3>Points</h3>
      <label class="lg-row"><input type="checkbox" data-l="stations" checked><span class="sw sw-dot" style="background:#fff;border:2px solid #1b1d1f"></span><span>Metro and Namo Bharat stations (click one)</span></label>
      <div class="lg-row"><span></span><span class="sw sw-dot" style="background:#1b1d1f;border:2px solid #fff;box-shadow:0 0 0 1px #1b1d1f"></span><span>Gate (or station point) a walk starts from</span></div>
      <div class="lg-row"><span></span><span class="sw sw-dot" style="background:#0b5563;border:2px solid #fff;box-shadow:0 0 0 1px #0b5563"></span><span>Bus stop reached within 1 km</span></div>
      <label class="lg-row"><input type="checkbox" data-l="busstops" checked><span class="sw sw-dot" style="background:#9aa0a6"></span><span>Other bus stops (zoom in)</span></label>
      <label class="lg-row"><input type="checkbox" data-l="rail" checked><span class="sw sw-line" style="border-color:#8E9094;border-top-width:3px"></span><span>Metro and Namo Bharat lines</span></label>
      <div class="lg-row"><span></span><span class="sw sw-dot" style="background:#c9ccd0;border:2px solid #8e9094"></span><span>Station outside Delhi (walks not worked out)</span></div>
    </div>`;

  const TAB = {
    id: "gates",
    question: "Which bus stops can you walk to from each metro station's gates within 1 km, how long does it take, and along which roads?",
    searchLabel: "Find a metro or Namo Bharat station",
    searchHint: "Type a name, for example Rajiv Chowk",
    legendHtml,
    how: `<ul><li>Click a metro or Namo Bharat station, or search for one above. The map zooms to it and draws the shortest walk from its gates to every bus stop within 1 km.</li>
      <li>Path colours show the type of road walked along.</li>
      <li>The card lists the bus stops reached, nearest first, with the walk, the gate it starts from, the routes and the buses an hour from 8 to 10 am. Click a stop in the card or on the map to light up its walk.</li>
      <li>Press <b>Clear selection</b> at the top left of the map to start again.</li></ul>`,
    method: `<ol><li>Walking network: TomTom roads with motorways and expressways removed (25,740 km, 99.6% of it in one connected network).</li>
      <li>Walks start from each station's usable gates (${num(G.counts.gates)} gates within 600 m of their station, from the DMRC sheet). Stations with no usable gate, the ${G.counts.added} open stations missing from the timetables and the Namo Bharat stations start from the station point.</li>
      <li>Every gate and bus stop joins its nearest walkable road by a straight line, which counts in the walk.</li>
      <li>From all of a station's gates at once, the shortest walk on the network is found to every bus stop (${num(N.bus_stops.features.length)} stops in the bus timetable v32) up to 1 km. Each stop keeps the gate that gives it the shortest walk.</li>
      <li>Walk time at 4.5 km/h (75 m a minute), rounded to whole minutes.</li>
      <li>Road type is TomTom's road class: arterial (classes 1 and 2), sub-arterial (3), collector (4), local street (6 and 7).</li></ol>`,
    assumptions: `<ul><li>Walking is allowed on every road except motorways and expressways, because TomTom has no footpaths, foot overbridges, subways or crossings. Real walks may be longer where a road cannot be crossed, or shorter where a footpath cuts through.</li>
      <li>A walk may use either side of a road; the bus stop's side is not modelled.</li>
      <li>Walking speed 4.5 km/h for everyone, with no time for waiting at crossings or climbing stairs.</li></ul>`,
    limitations: `<ul><li>Gates: the DMRC gate sheet is badly broken; 81 stations have no usable gate, so their walks start at the station point, which can be off by up to a few hundred metres.</li>
      <li>The walking network covers Delhi NCT only, so ${G.counts.stations - Object.values(G.stations).filter((s) => s.net).length} stations outside Delhi (Noida, Gurugram, Faridabad, Ghaziabad, Bahadurgarh, Meerut) have no walks.</li>
      <li>Road type is not the same as walking comfort: the data have no footpath, shade, lighting, traffic speed or crossing information.</li>
      <li>Buses an hour come from the 2024 bus timetable (v32), which may differ from the buses that actually run.</li></ul>`,
    sources: `<ul><li>Metro and Namo Bharat stations, bus stops and bus timetable: Transport Stack static GTFS (GNCTD, IIIT Delhi), Dec 2026.</li>
      <li>Metro gates: DMRC station and gate locations sheet on Transport Stack, cleaned.</li>
      <li>Open stations missing from the timetables: © OpenStreetMap contributors via Overture Maps.</li>
      <li>Roads: TomTom MultiNet, used under CSE's licence.</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors. Map library: MapLibre GL JS.</li></ul>
      <p class="note">Prepared December 2026. Layers can be downloaded as shapefile, GeoPackage and GeoJSON (link to be added on publication).</p>`,
    caption: `<b>Map 3.</b> Shortest walks on roads from metro and Namo Bharat station gates to bus stops within 1 km, by type of road walked along, Dec 2026.<br><b>Source:</b> Transport Stack (GNCTD, IIIT Delhi); DMRC gate sheet; TomTom; OpenStreetMap contributors.`,
    onCardClose() {
      sel = null; selStop = null;
      const m = DASH.map;
      if (!m.getSource("gt_paths")) return;
      m.getSource("gt_paths").setData(EMPTY); m.getSource("gt_reached").setData(EMPTY); m.getSource("gt_origins").setData(EMPTY);
      m.setFilter("gt-stations-hl", ["==", ["get", "id"], "__none__"]);
    },

    init(map) {
      const z = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 16, b];
      const st = { type: "FeatureCollection", features: Object.entries(G.stations).map(([id, s]) => ({
        type: "Feature", properties: { id, n: s.n, sys: s.sys, net: s.net, k: s.p.length }, geometry: { type: "Point", coordinates: s.xy } })) };
      const addedOpen = { type: "FeatureCollection", features: N.metro.added_lines.features };
      map.addSource("gt_lines", { type: "geojson", data: N.metro.lines });
      map.addSource("gt_added_lines", { type: "geojson", data: addedOpen });
      map.addSource("gt_nb_line", { type: "geojson", data: N.namo_bharat.lines });
      map.addSource("gt_bus", { type: "geojson", data: N.bus_stops });
      map.addSource("gt_stations", { type: "geojson", data: st });
      map.addSource("gt_paths", { type: "geojson", data: EMPTY });
      map.addSource("gt_reached", { type: "geojson", data: EMPTY });
      map.addSource("gt_origins", { type: "geojson", data: EMPTY });

      map.addLayer({ id: "gt-lines", type: "line", source: "gt_lines", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(1.5, 4), "line-opacity": 0.45 } });
      map.addLayer({ id: "gt-added-lines", type: "line", source: "gt_added_lines",
        paint: { "line-color": ["get", "c"], "line-width": z(1.5, 4), "line-opacity": 0.45, "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "gt-nb-line", type: "line", source: "gt_nb_line", paint: { "line-color": "#D7262F", "line-width": z(1.5, 4), "line-opacity": 0.45 } });
      map.addLayer({ id: "gt-bus", type: "circle", source: "gt_bus", minzoom: 13,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 1.8, 17, 4], "circle-color": "#9aa0a6", "circle-stroke-color": "#fff", "circle-stroke-width": 0.8 } });
      // walking paths: white casing, coloured line, highlight on top
      map.addLayer({ id: "gt-paths-case", type: "line", source: "gt_paths", filter: ["!=", ["get", "g"], 4], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 17, 8] } });
      map.addLayer({ id: "gt-links", type: "line", source: "gt_paths", filter: ["==", ["get", "g"], 4],
        paint: { "line-color": GROUP[4].hex, "line-width": 1.5, "line-dasharray": [2, 1.5] } });
      map.addLayer({ id: "gt-paths", type: "line", source: "gt_paths", filter: ["!=", ["get", "g"], 4], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["match", ["get", "g"], ...GROUP.flatMap((g, i) => [i, g.hex]), "#888"],
                 "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2.2, 17, 5] } });
      map.addLayer({ id: "gt-paths-hl", type: "line", source: "gt_paths", filter: ["all", ["!=", ["get", "g"], 4], ["==", ["get", "s"], "__none__"]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["match", ["get", "g"], ...GROUP.flatMap((g, i) => [i, g.hex]), "#888"], "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 17, 8] } });
      map.addLayer({ id: "gt-reached", type: "circle", source: "gt_reached",
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 4, 17, 8], "circle-color": "#0b5563", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      map.addLayer({ id: "gt-reached-hl", type: "circle", source: "gt_reached", filter: ["==", ["get", "id"], "__none__"],
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 7, 17, 11], "circle-color": "#0b5563", "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
      map.addLayer({ id: "gt-stations", type: "circle", source: "gt_stations",
        paint: { "circle-radius": z(3, 8), "circle-color": ["case", ["==", ["get", "net"], 1], "#fff", "#c9ccd0"],
                 "circle-stroke-color": ["case", ["==", ["get", "net"], 1], ["case", ["==", ["get", "sys"], "Namo Bharat"], "#D7262F", "#1b1d1f"], "#8e9094"],
                 "circle-stroke-width": z(1.4, 2.4) } });
      map.addLayer({ id: "gt-stations-hl", type: "circle", source: "gt_stations", filter: ["==", ["get", "id"], "__none__"],
        paint: { "circle-radius": z(6, 12), "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#0b5563", "circle-stroke-width": 3 } });
      map.addLayer({ id: "gt-origins", type: "circle", source: "gt_origins",
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3.5, 17, 6], "circle-color": "#1b1d1f", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      map.addLayer({ id: "gt-labels", type: "symbol", source: "gt_stations", minzoom: 12.5,
        layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true },
        paint: { "text-color": "#1b1d1f", "text-halo-color": "#fff", "text-halo-width": 1.5 } });

      DASH.hover(["gt-stations", "gt-origins", "gt-reached", "gt-paths"], (f, id) => {
        const p = f.properties;
        if (id === "gt-stations") return !p.net ? `${p.n}: outside Delhi, walks not worked out` : `${p.n}: ${p.k} bus stop${p.k === 1 ? "" : "s"} within a 1 km walk`;
        if (id === "gt-origins") return `${p.st}: ${p.o}${p.loc ? ` (${p.loc})` : ""}`;
        if (id === "gt-reached") return `${p.n}: ${metres(p.w)}, ${mins(p.w)} min walk`;
        const s = sel && G.stations[sel], q = s && s.p.find((x) => x[0] === p.s);
        const name = (stops.get(p.s) || { properties: {} }).properties.n || p.s;
        return `${GROUP[p.g].n}, on the walk to ${name}${q ? ` (${metres(q[2])})` : ""}`;
      });
      DASH.click(["gt-reached", "gt-stations", "gt-paths"], (f, id) => {
        if (id === "gt-stations") selectStation(f.properties.id);
        else if (id === "gt-reached") selectStop(f.properties.id, true);
        else selectStop(f.properties.s, true);
      });

      const kind = { Metro: "metro", "Namo Bharat": "Namo Bharat" };
      DASH.setSearch(Object.entries(G.stations).map(([id, s]) => ({ label: `${s.n} (${kind[s.sys] || "metro"})`, go: () => selectStation(id) }))
        .sort((a, b) => a.label.localeCompare(b.label)));
    },

    afterFill(map) {
      const groups = { stations: ["gt-stations", "gt-labels", "gt-stations-hl"], busstops: ["gt-bus"], rail: ["gt-lines", "gt-added-lines", "gt-nb-line"] };
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => cb.addEventListener("change", () => {
        groups[cb.dataset.l].forEach((id) => map.setLayoutProperty(id, "visibility", cb.checked ? "visible" : "none"));
      }));
    },
  };
  DASH.register(TAB);
})();
