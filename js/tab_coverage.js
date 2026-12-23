/* Section: Coverage and last mile. Data from data/coverage.js (built by scripts/dashboard/09_coverage_bands.py). */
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
    bus: { btn: "Bus", tip: "Walking distance to the nearest bus stop.", lbl: "Bus stops", short: "a bus stop" },
    metro: { btn: "Metro", tip: "Walking distance to the nearest metro gate, or to the station where no gate is known.", lbl: "Metro stations (gates where known)", short: "a metro gate or station" },
    nb: { btn: "Namo Bharat", tip: "Walking distance to the nearest Namo Bharat station.", lbl: "Namo Bharat stations", short: "a Namo Bharat station" },
    linkrail: { btn: "Bus links to metro + Namo Bharat", tip: "Counts only bus stops on routes that also stop within 400 m of a metro or Namo Bharat station, and the stations themselves.", lbl: "Bus stops on routes that reach metro or Namo Bharat, and the stations", short: "a bus stop with a link to rail, or a station" },
    linknb: { btn: "Bus links to Namo Bharat", tip: "Counts only bus stops on routes that also stop within 400 m of a Namo Bharat station, and those stations.", lbl: "Bus stops on routes that reach Namo Bharat, and its stations", short: "a bus stop with a link to Namo Bharat, or its station" },
  };
  let set = "bus";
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
    return `<table class="cov-table"><thead><tr><th>Walk to ${esc(SETS[set].short)}${DASH.ib("Walking distance on the road network from each 35 m square of the area to the nearest stop or station of the kind chosen on the map.")}</th><th>Last-mile mode${DASH.ib("The way most people would likely cover that distance, by the rule set for this study: walk up to 500 m, e-rickshaw to 1 km, e-rickshaw, auto, Gramin Sewa or cab to 2 km, and auto, Gramin Sewa or cab beyond.")}</th><th>Area${DASH.ib("Share of the area in each walking band.")}</th></tr></thead><tbody>` +
      s.map((v, i) => `<tr><td><span class="cov-key" style="background:${BAND[i].hex}"></span>${BAND[i].lbl}</td><td>${BAND[i].mode}</td><td>${v.toFixed(0)}%</td></tr>`).join("") +
      `</tbody></table>`;
  }
  function compare(p) {
    return `<h3>Compare: share of area by walking distance${DASH.ib("The same area measured against each kind of stop: bus only, metro only, Namo Bharat only, and bus stops linked to rail. Each bar adds up to the whole area.")}</h3>` +
      Object.keys(SETS).map((k) => `<div class="cov-cmp${k === set ? " on" : ""}"><span>${esc(SETS[k].lbl)}</span>${stack(p, k)}<span class="cov-cmp-v">${pct(in500(p, k))} within 500 m</span></div>`).join("");
  }
  const dl = DASH.dl;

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
      `<p class="note small">Walking distance on the road network (TomTom), from every 35 m square of the locality to the nearest ${esc(SETS[set].short)}. "Middle walk" is the median over the locality's area. Shares may not add to 100% because of rounding.</p>`);
    document.querySelectorAll("#card-body [data-sub]").forEach((b) => b.addEventListener("click", () => {
      const f = C.sublocalities.features.find((x) => x.properties.id === b.dataset.sub);
      if (f) DASH.sub(() => { const pf = C.localities.features.find((x) => x.properties.id === p.id); if (pf) zoomTo(pf, 14); locCard(p); },
        () => { zoomTo(f, 15); subCard(f.properties); });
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
      `<p class="note small">Sub-localities are the GSDL localities cut by PIN code areas, so their names repeat the locality or the post office.</p>`);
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
    DASH.map.fitBounds(b, { padding: DASH.pad(), maxZoom: maxZoom || 14, duration: 600 });
  }
  function setSet(k) {
    set = k;
    Object.keys(SETS).forEach((s) => DASH.map.setLayoutProperty(`cov-img-${s}`, "visibility", s === k && bandsOn() ? "visible" : "none"));
    document.querySelectorAll("#map-tools [data-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.set === k)));
    const nb = document.getElementById("cov-delhi");
    if (nb) nb.innerHTML = delhiLine();
    const nm = document.getElementById("cov-now");
    if (nm) nm.textContent = SETS[k].lbl;
    applyStops();
    reopen();
  }
  // Only the stops and stations that the map on screen counts are drawn.
  const SHOW = { bus: ["cov-bus"], metro: ["cov-metro", "cov-added", "cov-gates"], nb: ["cov-nb"],
    linkrail: ["cov-bus", "cov-metro", "cov-added", "cov-gates", "cov-nb"], linknb: ["cov-bus", "cov-nb"] };
  function applyStops() {
    const map = DASH.map; if (!map.getLayer("cov-bus")) return;
    const on = (l) => { const cb = document.querySelector(`#box-legend input[data-l="${l}"]`); return !cb || cb.checked; };
    const ids = C.link && C.link[set];
    map.setFilter("cov-bus", ids ? ["in", ["get", "id"], ["literal", ids]] : null);
    ["cov-bus", "cov-metro", "cov-added", "cov-gates", "cov-nb"].forEach((id) => {
      const grp = id === "cov-bus" ? "stops" : "rail";
      map.setLayoutProperty(id, "visibility", SHOW[set].includes(id) && on(grp) ? "visible" : "none");
    });
  }
  const bandsOn = () => { const cb = document.querySelector('#box-legend input[data-l="bands"]'); return !cb || cb.checked; };
  function delhiLine() {
    const s = C.summary.find((r) => r.set === set);
    const w = s["0-250 m"] + s["250-500 m"];
    return `Across Delhi, <b>${Math.round(w)}%</b> of the area is within a 500 m walk of ${esc(SETS[set].short)}, and <b>${Math.round(s["over 2 km"])}%</b> is more than 2 km away.`;
  }

  /* ---------------- panel text ---------------- */
  const legendHtml = () => `
    <div class="lg-group" data-g="bands"><div class="lg-head"><label class="lg-main"><input type="checkbox" class="lg-master"><span class="lg-name">Walking distance</span></label>
      <span class="lg-strip">${BAND.map((b) => `<i style="background:${b.hex}"></i>`).join("")}</span><button type="button" class="lg-exp" aria-expanded="false">▸</button></div>
      <div class="lg-items" hidden><label class="lg-row"><input type="checkbox" data-l="bands" checked><span></span><span>Show the colours</span></label>
      <p class="lg-sub">Walk to: <span id="cov-now"></span></p>
      ${BAND.map((b) => `<div class="cov-lg"><span class="sw" style="background:${b.hex}"></span><span><b>${b.lbl}</b><br>${b.mode}</span></div>`).join("")}
      <p class="note" id="cov-delhi"></p></div></div>
    ${DASH.legend([
      { key: "areas", label: "Localities", strip: ["#1b1d1f", "#4a4f55"], items: [
        { l: "localities", label: "Locality outlines (396)", sw: `<span class="sw sw-line" style="border-color:#1b1d1f;border-top-width:1.5px"></span>` },
        { l: "subs", label: "Sub-locality outlines (2,285; zoom in)", sw: `<span class="sw sw-dash" style="border-color:#4a4f55;border-top-width:1px"></span>` }] },
      { key: "pt", label: "Stops and stations", strip: ["#37414b", "#B0216F", "#D7262F"], items: [
        { l: "stops", label: "Bus stops (zoom in)", sw: `<span class="sw sw-dot" style="background:#37414b"></span>` },
        { l: "rail", label: "Metro and Namo Bharat stations, metro gates", sw: `<span class="sw sw-ic">${window.ICONS ? ICONS.tag("metro", 18) : ""}</span>` }] },
    ])}`;
  const toolsHtml = () => `<div class="seg" role="group" aria-label="Walk to">${Object.entries(SETS).map(([k, v]) => `<button type="button" data-set="${k}" aria-pressed="${k === set}"${DASH.tip(v.tip)}>${esc(v.btn)}</button>`).join("")}</div>`;

  const TAB = {
    id: "coverage",
    question: "How far does each locality have to walk to a bus stop, metro or Namo Bharat, and what does that imply for the last mile?",
    searchLabel: "Find a locality",
    searchHint: "Type a name, for example Sangam Vihar",
    legendHtml, toolsHtml,
    searchOrder: ["Localities", "Sub-localities"],
    how: `<ul><li>Pick what to walk to with the buttons at the top right of the map. Only the stops that map counts are drawn.</li>
      <li>Colours show the walking distance; the Legend says which last-mile mode each distance suits.</li>
      <li>Click a locality for its shares and its least covered parts. Zoom in to click a sub-locality.</li>
      <li>Find a locality with the search box.</li></ul>`,
    method: `<ul><li>Distances are real walks along roads, not circles around stops.</li>
      <li>Delhi is cut into small squares of about ${C.cell_m} m. Each square gets the walk to the nearest stop or station.</li>
      <li>Metro walks end at the station gates where they are known.</li>
      <li>"Bus links" count only the bus stops on routes that also stop within 400 m of a metro or Namo Bharat station.</li>
      <li>A locality's share is the share of its area in each distance band.</li></ul>`,
    assumptions: `<ul><li>People can walk on every road except motorways and expressways.</li>
      <li>Walk up to 500 m; e-rickshaw for 500 m to 1 km; e-rickshaw, auto, Gramin Sewa or cab for 1 to 2 km; auto, Gramin Sewa or cab beyond.</li>
      <li>Every stop counts the same, however many buses or trains it has. Stops just outside Delhi count too.</li></ul>`,
    limitations: `<ul><li>Distance only: it does not show how often buses come, or whether the walk is safe, shaded and lit.</li>
      <li>Parks, farmland and the floodplain count as area, which lowers the share for large outer localities.</li></ul>
      <p>See how long the full trip takes in <a href="#journeys">Neighbourhood to neighbourhood</a>.</p>`,
    sources: `<ul><li>Bus stops, metro and Namo Bharat stations: Transport Stack timetables (GNCTD, IIIT Delhi), Dec 2026. Metro gates: DMRC gate sheet, cleaned.</li>
      <li>New stations: © OpenStreetMap contributors via Overture Maps.</li>
      <li>Localities: GSDL localities and PIN code areas via DataMeet (CC0).</li>
      <li>Roads: TomTom MultiNet, under CSE's licence.</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors.</li></ul>
      <p class="note">Prepared December 2026.</p>`,
    onCardClose() { selected = null; if (DASH.map.getLayer("cov-loc-hl")) highlight(); },

    init(map) {
      Object.keys(SETS).forEach((k) => {
        map.addSource(`cov_img_${k}`, { type: "image", url: C.img[k], coordinates: C.corners });
        map.addLayer({ id: `cov-img-${k}`, type: "raster", source: `cov_img_${k}`, layout: { visibility: k === set ? "visible" : "none" },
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
      const ic = (img, a, b) => ({ "icon-image": img, "icon-size": ["interpolate", ["linear"], ["zoom"], 10, a, 16, b], "icon-allow-overlap": true, "icon-ignore-placement": true });
      map.addLayer({ id: "cov-gates", type: "symbol", source: "cov_gates", minzoom: 14, layout: ic("ic-gate", 0.32, 0.45) });
      map.addLayer({ id: "cov-metro", type: "symbol", source: "cov_metro", minzoom: 10, layout: ic("ic-metro", 0.28, 0.55) });
      map.addLayer({ id: "cov-added", type: "symbol", source: "cov_added", minzoom: 10, layout: ic("ic-metro", 0.28, 0.55) });
      map.addLayer({ id: "cov-nb", type: "symbol", source: "cov_nb", minzoom: 10, layout: ic("ic-nb", 0.32, 0.6) });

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
      C.localities.features.forEach((f) => items.push({ group: "Localities", label: f.properties.n, go: () => { zoomTo(f, 14); locCard(f.properties); } }));
      C.sublocalities.features.forEach((f) => {
        const par = C.localities.features.find((x) => x.properties.id === f.properties.p);
        items.push({ group: "Sub-localities", label: f.properties.n, sub: par ? `in ${par.properties.n}` : "", go: () => { zoomTo(f, 15); subCard(f.properties); } });
      });
      DASH.setSearch(items);
    },

    afterFill(map) {
      const groups = { localities: ["cov-loc-line"], subs: ["cov-sub-line"], stops: ["cov-bus"], rail: ["cov-metro", "cov-added", "cov-nb", "cov-gates"] };
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => cb.addEventListener("change", () => {
        if (cb.dataset.l === "bands") { setSet(set); return; }
        if (cb.dataset.l === "stops" || cb.dataset.l === "rail") { applyStops(); return; }
        groups[cb.dataset.l].forEach((id) => map.setLayoutProperty(id, "visibility", cb.checked ? "visible" : "none"));
      }));
      document.querySelectorAll("#map-tools [data-set]").forEach((b) => b.addEventListener("click", () => setSet(b.dataset.set)));
      document.getElementById("cov-delhi").innerHTML = delhiLine();
      document.getElementById("cov-now").textContent = SETS[set].lbl;
      applyStops();
    },
  };
  DASH.register(TAB);
})();
