/* Tab 2: Coverage and last mile. Data from data/coverage.js (built by scripts/dashboard/09_coverage_bands.py). */
(function () {
  "use strict";
  const { esc, num } = DASH;
  const C = window.COV, N = window.NET;
  if (!C) return;

  // Band colours (same as the band images) and the last-mile mode each band implies.
  // The mode wording is the rule agreed for the dashboard; change it here only.
  const BAND = [
    { lbl: "0 to 250 m", hex: "#1a6954", mode: "Walk" },
    { lbl: "250 to 500 m", hex: "#52a078", mode: "Walk" },
    { lbl: "500 m to 1 km", hex: "#eec255", mode: "E-rickshaw" },
    { lbl: "1 to 2 km", hex: "#db783c", mode: "E-rickshaw, auto, Gramin Sewa or cab" },
    { lbl: "Over 2 km", hex: "#a03a48", mode: "Auto, Gramin Sewa or cab (e-rickshaw up to 5 km)" },
  ];
  const SETS = {
    any: { lbl: "Any bus stop, metro or Namo Bharat", short: "any stop or station" },
    bus: { lbl: "Bus stops only", short: "a bus stop" },
    rail: { lbl: "Metro and Namo Bharat only", short: "a metro gate or Namo Bharat station" },
  };
  let set = "any";
  let selected = null; // { kind: "loc" | "sub", id }

  const pct = (v) => (v == null ? "–" : `${Math.round(v)}%`);
  const metres = (v) => (v == null ? "over 2 km" : v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v / 10) * 10} m`);
  const shares = (p, k) => [1, 2, 3, 4, 5].map((j) => p[`${k}_b${j}`] || 0);
  const in500 = (p, k) => (p[`${k}_b1`] || 0) + (p[`${k}_b2`] || 0);

  function stack(p, k) {
    const s = shares(p, k);
    return `<div class="cov-stack" role="img" aria-label="${esc(SETS[k].lbl)}: ${s.map((v, i) => `${BAND[i].lbl} ${Math.round(v)}%`).join(", ")}">` +
      s.map((v, i) => `<i style="width:${v}%;background:${BAND[i].hex}" title="${BAND[i].lbl}: ${v.toFixed(1)}%"></i>`).join("") + `</div>`;
  }
  function bandTable(p) {
    const s = shares(p, set);
    return `<table class="cov-table"><thead><tr><th>Walk to ${esc(SETS[set].short)}</th><th>Last-mile mode</th><th>Area</th></tr></thead><tbody>` +
      s.map((v, i) => `<tr><td><span class="cov-key" style="background:${BAND[i].hex}"></span>${BAND[i].lbl}</td><td>${BAND[i].mode}</td><td>${v.toFixed(0)}%</td></tr>`).join("") +
      `</tbody></table>`;
  }
  function compare(p) {
    return `<h3>Compare: share of area by walking distance</h3>` +
      Object.keys(SETS).map((k) => `<div class="cov-cmp${k === set ? " on" : ""}"><span>${esc(SETS[k].lbl)}</span>${stack(p, k)}<span class="cov-cmp-v">${pct(in500(p, k))} within 500 m</span></div>`).join("");
  }
  const dl = (rows) => `<dl>${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;

  function locCard(p) {
    selected = { kind: "loc", id: p.id };
    highlight();
    const subs = C.sublocalities.features.map((f) => f.properties).filter((q) => q.p === p.id && q.a >= 0.02)
      .sort((a, b) => in500(a, set) - in500(b, set));
    const sublist = subs.length > 1 ? `<h3>Sub-localities, least covered first (${subs.length}; within 500 m of ${esc(SETS[set].short)})</h3><ul class="cov-subs">` +
      subs.map((q) => `<li><button class="cov-sub" data-sub="${esc(q.id)}">${esc(q.n)}</button><span>${pct(in500(q, set))}</span></li>`).join("") + `</ul>` : "";
    DASH.showCard(`<p class="kind">Locality</p><h2>${esc(p.n)}</h2>` +
      dl([["Area", `${Number(p.a).toLocaleString("en-IN")} km²`], ["Main MCD ward", esc(p.w || "–")],
          [`Middle walk to ${SETS[set].short}`, metres(p[`${set}_med_m`])],
          ["Bus stops inside", num(p.ns)], ["Metro gates and stations inside", num(p.nr)]]) +
      bandTable(p) + compare(p) + sublist +
      `<p class="note">Walking distance on the road network (TomTom), from every 35 m square of the locality to the nearest ${esc(SETS[set].short)}. "Middle walk" is the median over the locality's area. Shares may not add to 100% because of rounding.</p>`);
    document.querySelectorAll("#card-body [data-sub]").forEach((b) => b.addEventListener("click", () => {
      const f = C.sublocalities.features.find((x) => x.properties.id === b.dataset.sub);
      if (f) { zoomTo(f, 15); subCard(f.properties); }
    }));
  }
  function subCard(q) {
    selected = { kind: "sub", id: q.id };
    highlight();
    const parent = C.localities.features.find((f) => f.properties.id === q.p);
    DASH.showCard(`<p class="kind">Sub-locality</p><h2>${esc(q.n)}</h2>` +
      (parent ? `<p>Part of <button class="chip" id="cov-parent">${esc(parent.properties.n)}</button></p>` : "") +
      dl([["Area", `${Number(q.a).toLocaleString("en-IN")} km²`], [`Middle walk to ${SETS[set].short}`, metres(q[`${set}_med_m`])]]) +
      bandTable(q) + compare(q) +
      `<p class="note">Sub-localities are the GSDL localities cut by PIN code areas, so their names repeat the locality or the post office.</p>`);
    const b = document.getElementById("cov-parent");
    if (b) b.addEventListener("click", () => { zoomTo(parent, 14); locCard(parent.properties); });
  }
  function reopen() {
    if (!selected || document.getElementById("card").hidden) return;
    const src = selected.kind === "loc" ? C.localities : C.sublocalities;
    const f = src.features.find((x) => x.properties.id === selected.id);
    if (f) (selected.kind === "loc" ? locCard : subCard)(f.properties);
  }
  function highlight() {
    const m = DASH.map;
    m.setFilter("cov-loc-hl", ["==", ["get", "id"], selected && selected.kind === "loc" ? selected.id : "__none__"]);
    m.setFilter("cov-sub-hl", ["==", ["get", "id"], selected && selected.kind === "sub" ? selected.id : "__none__"]);
  }
  function zoomTo(f, maxZoom) {
    const b = new maplibregl.LngLatBounds();
    const walk = (c) => (typeof c[0] === "number" ? b.extend(c) : c.forEach(walk));
    walk(f.geometry.coordinates);
    DASH.map.fitBounds(b, { padding: { top: 48, bottom: 72, left: 48, right: 400 }, maxZoom: maxZoom || 14, duration: 600 });
  }
  function setSet(k) {
    set = k;
    ["any", "bus", "rail"].forEach((s) => DASH.map.setLayoutProperty(`cov-img-${s}`, "visibility", s === k && bandsOn() ? "visible" : "none"));
    const nb = document.getElementById("cov-delhi");
    if (nb) nb.innerHTML = delhiLine();
    reopen();
  }
  const bandsOn = () => { const cb = document.querySelector('#box-legend input[data-l="bands"]'); return !cb || cb.checked; };
  function delhiLine() {
    const s = C.summary.find((r) => r.set === set);
    const w = s["0-250 m"] + s["250-500 m"];
    return `Across Delhi, <b>${Math.round(w)}%</b> of the area is within a 500 m walk of ${esc(SETS[set].short)}, and <b>${Math.round(s["over 2 km"])}%</b> is more than 2 km away.`;
  }

  /* ---------------- panel text ---------------- */
  const legendHtml = `
    <div class="lg-group"><h3>Walking distance to</h3>
      ${Object.entries(SETS).map(([k, v]) => `<label class="lg-radio"><input type="radio" name="cov-set" value="${k}"${k === "any" ? " checked" : ""}> ${esc(v.lbl)}</label>`).join("")}
      <p class="note" id="cov-delhi"></p></div>
    <div class="lg-group"><h3>Band and the last-mile mode it implies</h3>
      <label class="lg-row"><input type="checkbox" data-l="bands" checked><span></span><span>Show the bands</span></label>
      ${BAND.map((b) => `<div class="cov-lg"><span class="sw" style="background:${b.hex}"></span><span><b>${b.lbl}</b><br>${b.mode}</span></div>`).join("")}</div>
    <div class="lg-group"><h3>Other layers</h3>
      <label class="lg-row"><input type="checkbox" data-l="localities" checked><span class="sw sw-line" style="border-color:#1b1d1f;border-top-width:1.5px"></span><span>Locality outlines (396)</span></label>
      <label class="lg-row"><input type="checkbox" data-l="subs" checked><span class="sw sw-dash" style="border-color:#4a4f55;border-top-width:1px"></span><span>Sub-locality outlines (2,285; zoom in)</span></label>
      <label class="lg-row"><input type="checkbox" data-l="stops" checked><span class="sw sw-dot" style="background:#37414b"></span><span>Bus stops (zoom in)</span></label>
      <label class="lg-row"><input type="checkbox" data-l="rail" checked><span class="sw sw-dot" style="background:#fff;border:2px solid #1b1d1f"></span><span>Metro gates and stations, Namo Bharat (zoom in)</span></label>
    </div>`;

  const TAB = {
    id: "coverage",
    question: "How far does each locality have to walk to a bus stop, metro or Namo Bharat, and what does that imply for the last mile?",
    searchLabel: "Find a locality",
    searchHint: "Type a name, for example Sangam Vihar",
    legendHtml,
    how: `<ul><li>Pick what to measure the walk to under <b>Legend</b>: any stop or station, bus stops only, or metro and Namo Bharat only.</li>
      <li>Click a locality for its card: the share of its area in each band, the last-mile mode each band implies, and its sub-localities from least to best covered.</li>
      <li>Zoom in to click a sub-locality. Hover for names.</li>
      <li>Search for a locality or sub-locality with the box above.</li>
      <li>Press <b>Clear selection</b> at the top left of the map to start again.</li></ul>`,
    method: `<p>Each band is a <b>walking distance on the road network</b>, not a circle drawn around a stop.</p>
      <ol><li>Walking network: TomTom roads with motorways and expressways removed (25,740 km, 99.6% of it in one connected network).</li>
      <li>Access points: ${num(C.counts.bus)} bus stops in the bus timetable (v32); ${C.counts.gates} metro gates within 600 m of their station; the station point for ${C.counts.no_gate} stations with no usable gate; ${C.counts.added} open metro stations missing from the timetable (from OpenStreetMap); ${C.counts.nb} Namo Bharat stations.</li>
      <li>The shortest walk from every road junction to the nearest access point is found on the network, up to 2 km.</li>
      <li>Delhi is cut into squares of about ${C.cell_m} m. Each square takes the straight line to its nearest walkable road, then the walk along the network.</li>
      <li>Bands: 0 to 250 m, 250 to 500 m, 500 m to 1 km, 1 to 2 km, over 2 km. A locality's share is the share of its squares in each band.</li></ol>`,
    assumptions: `<ul><li>Walking is allowed on every road except motorways and expressways, because TomTom has no footpaths, foot overbridges or subways. Real walks may be longer where crossings are missing.</li>
      <li>Last-mile modes by band: walk up to 500 m; e-rickshaw from 500 m to 1 km; e-rickshaw, auto, Gramin Sewa or cab from 1 to 2 km; auto, Gramin Sewa or cab beyond 2 km (e-rickshaws up to 5 km, off the 236 barred roads).</li>
      <li>Every stop counts the same, whatever its number of buses or trains. A stop with one bus an hour and a stop with sixty are both "coverage".</li>
      <li>Bus stops just outside Delhi count, because people near the border use them.</li></ul>`,
    limitations: `<ul><li>Coverage is distance only. It says nothing about how often buses come, where they go, or whether the walk is safe, shaded and lit.</li>
      <li>Squares far from any road (forest, farmland, the airport, the Ridge, the Yamuna floodplain) take a straight line to the nearest road, so their distance is a rough one. 95% of squares are within 320 m of a walkable road.</li>
      <li>Metro gates: the DMRC gate sheet is badly broken; 81 stations have no usable gate, so their station point is used.</li>
      <li>Locality boundaries (GSDL) are administrative outlines and include parks, farmland and the floodplain, which lowers the share for large outer localities.</li></ul>`,
    sources: `<ul><li>Bus stops, metro stations and Namo Bharat: Transport Stack static GTFS (GNCTD, IIIT Delhi), Dec 2026.</li>
      <li>Metro gates: DMRC station and gate locations sheet on Transport Stack, cleaned.</li>
      <li>Open stations missing from the timetables: © OpenStreetMap contributors via Overture Maps; opening dates from news reports.</li>
      <li>Localities and sub-localities: GSDL localities and PIN code areas via DataMeet and ramSeraph/indian_admin_boundaries (CC0).</li>
      <li>Roads: TomTom MultiNet, used under CSE's licence.</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors. Map library: MapLibre GL JS.</li></ul>
      <p class="note">Prepared December 2026. Layers can be downloaded as shapefile, GeoPackage and GeoJSON (link to be added on publication).</p>`,
    caption: `<b>Map 2.</b> Walking distance on roads from every part of Delhi to the nearest bus stop, metro gate or Namo Bharat station, Dec 2026, with the last-mile mode each band implies.<br><b>Source:</b> Transport Stack (GNCTD, IIIT Delhi); TomTom; GSDL via DataMeet; OpenStreetMap contributors.`,
    onCardClose() { selected = null; if (DASH.map.getLayer("cov-loc-hl")) highlight(); },

    init(map) {
      ["any", "bus", "rail"].forEach((k) => {
        map.addSource(`cov_img_${k}`, { type: "image", url: C.img[k], coordinates: C.corners });
        map.addLayer({ id: `cov-img-${k}`, type: "raster", source: `cov_img_${k}`, layout: { visibility: k === "any" ? "visible" : "none" },
          paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.72, 15, 0.5], "raster-resampling": "nearest", "raster-fade-duration": 0 } });
      });
      map.addSource("cov_loc", { type: "geojson", data: C.localities });
      map.addSource("cov_sub", { type: "geojson", data: C.sublocalities });
      map.addSource("cov_bus", { type: "geojson", data: N.bus_stops });
      map.addSource("cov_metro", { type: "geojson", data: N.metro.stations });
      map.addSource("cov_gates", { type: "geojson", data: N.metro.gates });
      map.addSource("cov_added", { type: "geojson", data: { type: "FeatureCollection", features: N.metro.added_stations.features.filter((f) => f.properties.s === "open") } });
      map.addSource("cov_nb", { type: "geojson", data: { type: "FeatureCollection", features: N.namo_bharat.stations.features.filter((f) => !["Jangpura", "Duhai Depot"].includes(f.properties.n)) } });

      map.addLayer({ id: "cov-loc-fill", type: "fill", source: "cov_loc", paint: { "fill-color": "#000", "fill-opacity": 0 } });
      map.addLayer({ id: "cov-sub-fill", type: "fill", source: "cov_sub", minzoom: 13, paint: { "fill-color": "#000", "fill-opacity": 0 } });
      map.addLayer({ id: "cov-sub-line", type: "line", source: "cov_sub", minzoom: 12.5,
        paint: { "line-color": "#4a4f55", "line-width": 0.8, "line-dasharray": [2, 2], "line-opacity": 0.8 } });
      map.addLayer({ id: "cov-loc-line", type: "line", source: "cov_loc",
        paint: { "line-color": "#1b1d1f", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 14, 1.6], "line-opacity": 0.75 } });
      map.addLayer({ id: "cov-sub-hl", type: "line", source: "cov_sub", filter: ["==", ["get", "id"], "__none__"], paint: { "line-color": "#0b5563", "line-width": 3 } });
      map.addLayer({ id: "cov-loc-hl", type: "line", source: "cov_loc", filter: ["==", ["get", "id"], "__none__"], paint: { "line-color": "#0b5563", "line-width": 3.5 } });
      map.addLayer({ id: "cov-bus", type: "circle", source: "cov_bus", minzoom: 12.5,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12.5, 1.6, 16, 4], "circle-color": "#37414b", "circle-stroke-color": "#fff", "circle-stroke-width": 0.8 } });
      const railPaint = { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 16, 6], "circle-color": "#fff", "circle-stroke-color": "#1b1d1f", "circle-stroke-width": 1.8 };
      map.addLayer({ id: "cov-gates", type: "circle", source: "cov_gates", minzoom: 14, paint: { "circle-radius": 3, "circle-color": "#1b1d1f", "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });
      map.addLayer({ id: "cov-metro", type: "circle", source: "cov_metro", minzoom: 10, paint: railPaint });
      map.addLayer({ id: "cov-added", type: "circle", source: "cov_added", minzoom: 10, paint: railPaint });
      map.addLayer({ id: "cov-nb", type: "circle", source: "cov_nb", minzoom: 10, paint: { ...railPaint, "circle-stroke-color": "#D7262F" } });

      DASH.hover(["cov-metro", "cov-added", "cov-nb", "cov-gates", "cov-bus", "cov-sub-fill", "cov-loc-fill"], (f, id) => {
        const p = f.properties;
        switch (id) {
          case "cov-metro": case "cov-added": return `${p.n} metro station`;
          case "cov-nb": return `${p.n} Namo Bharat station`;
          case "cov-gates": return `${p.st}: ${p.n}`;
          case "cov-bus": return `${p.n} bus stop`;
          case "cov-sub-fill": return `${p.n}: ${pct(in500(p, set))} within 500 m`;
          default: return `${p.n}: ${pct(in500(p, set))} within 500 m of ${SETS[set].short}`;
        }
      });
      DASH.click(["cov-sub-fill", "cov-loc-fill"], (f, id) => {
        const src = id === "cov-sub-fill" ? C.sublocalities : C.localities;
        const full = src.features.find((x) => x.properties.id === f.properties.id);
        (id === "cov-sub-fill" ? subCard : locCard)(full.properties);
      });

      const items = [];
      C.localities.features.forEach((f) => items.push({ label: `${f.properties.n} (locality)`, go: () => { zoomTo(f, 14); locCard(f.properties); } }));
      C.sublocalities.features.forEach((f) => {
        const par = C.localities.features.find((x) => x.properties.id === f.properties.p);
        items.push({ label: `${f.properties.n}, ${par ? par.properties.n : ""} (sub-locality)`, go: () => { zoomTo(f, 15); subCard(f.properties); } });
      });
      DASH.setSearch(items);
    },

    afterFill(map) {
      const groups = { localities: ["cov-loc-line"], subs: ["cov-sub-line"], stops: ["cov-bus"], rail: ["cov-metro", "cov-added", "cov-nb", "cov-gates"] };
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => cb.addEventListener("change", () => {
        if (cb.dataset.l === "bands") { setSet(set); return; }
        groups[cb.dataset.l].forEach((id) => map.setLayoutProperty(id, "visibility", cb.checked ? "visible" : "none"));
      }));
      document.querySelectorAll('#box-legend input[name="cov-set"]').forEach((r) => {
        r.checked = r.value === set;
        r.addEventListener("change", () => r.checked && setSet(r.value));
      });
      document.getElementById("cov-delhi").innerHTML = delhiLine();
    },
  };
  DASH.register(TAB);
})();
