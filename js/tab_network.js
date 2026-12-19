/* Network map: the home view. Data from data/*.js (built by scripts/dashboard/08_web_network.py). */
(function () {
  "use strict";
  const { esc, time, num } = DASH;
  const N = window.NET;
  const LINE_HEX = { RED: "#E2231A", YELLOW: "#FFCB05", BLUE: "#0067B1", GREEN: "#00A650", VIOLET: "#7E3F98", PINK: "#EC7FB1",
    MAGENTA: "#B0216F", GRAY: "#8E9094", AQUA: "#00B5AD", ORANGE: "#F58220", RAPID: "#1E88C7" };
  const IPT_HEX = { "e-Rickshaw": "#2e7d4f", "Shared Auto": "#c98a00", "Gramin Sewa": "#8a5a2b", "Cycle Rickshaw": "#6a51a3" };
  const iptColour = ["match", ["get", "m"], ...Object.entries(IPT_HEX).flat(), "#6b7077"];
  const NB_HEX = "#D7262F", BUS_HL = "#c2541b", DIM = "#c4c7ca";
  const SURVEY = "IIIT Delhi Open Transit Data team, Jan to Apr 2025";

  // "Airport Express (Orange)", "ORANGE/AIRPORT", "Gray", "GREY" ... to one key per line
  function lineKey(s) {
    const u = String(s || "").toUpperCase();
    if (u.includes("ORANGE") || u.includes("AIRPORT")) return "ORANGE";
    if (u.startsWith("GREY") || u.startsWith("GRAY")) return "GRAY";
    return u.trim().split(/[ ,/(]/)[0];
  }
  // a softer version of a line colour, for lines that are not selected
  function soft(hex) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const y = 0.3 * r + 0.59 * g + 0.11 * b, mix = (c) => Math.round((c * 0.45 + y * 0.55) * 0.6 + 255 * 0.4);
    return "#" + [mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, "0")).join("");
  }
  // prepare the data once: line keys and soft colours
  N.metro.lines.features.forEach((f) => { f.properties.lk = lineKey(f.properties.line); f.properties.cd = soft(f.properties.c); });
  N.metro.added_lines.features.forEach((f) => { f.properties.lk = f.properties.sys === "Metro" ? lineKey(f.properties.line) : "NB"; f.properties.cd = soft(f.properties.c); });
  N.metro.stations.features.forEach((f) => { f.properties.lks = "|" + String(f.properties.ln || "").split(",").map(lineKey).filter(Boolean).join("|") + "|"; });
  N.metro.added_stations.features.forEach((f) => { f.properties.lks = "|" + lineKey(f.properties.line) + "|"; });
  // station icon: the logo in the line's colour; dark for interchanges
  const icFor = (lks) => { const k = lks.split("|").filter(Boolean); return k.length === 1 && LINE_HEX[k[0]] ? "ic-ml-" + k[0] : "ic-ml-X"; };
  N.metro.stations.features.forEach((f) => { f.properties.ic = icFor(f.properties.lks); });
  N.metro.added_stations.features.forEach((f) => { f.properties.ic = f.properties.s === "open" ? icFor(f.properties.lks) : "ic-metro-x"; });

  const LAYERS = {
    bus_routes: ["bus-routes"], bus_stops: ["bus-stops", "bus-stops-ic"], metro: ["metro-lines", "metro-stations", "metro-labels"],
    added: ["added-lines", "added-stations", "added-labels"], nb: ["nb-line", "nb-added", "nb-stations", "nb-labels"],
    gates: ["gates"], ipt_routes: ["ipt-routes"], ipt_stops: ["ipt-stops"],
  };
  // highlight layers follow their base layer's legend tick
  const HL = { bus_routes: ["bus-routes-hl"], bus_stops: ["bus-stops-hl", "bus-stop-sel"], metro: ["metro-lines-hl", "metro-stations-hl"],
    added: ["added-lines-hl", "added-stations-hl"], nb: ["nb-hl", "nb-added-hl", "nb-stations-hl"], ipt_routes: ["ipt-routes-hl"], ipt_stops: ["ipt-stops-hl"] };

  const declared = (who) => `<p class="note"><span class="tag tag-dec">Declared</span> ${who}</p>`;
  const surveyed = () => `<p class="note"><span class="tag tag-sur">Surveyed</span> by the ${SURVEY}. Published on Transport Stack.</p>`;
  const ic = (k) => (window.ICONS ? ICONS.tag(k, 18) : "");

  function lineChip(name, link) {
    const key = lineKey(name), c = LINE_HEX[key] || "#888";
    const label = key === "ORANGE" ? "Airport Express" : key.charAt(0) + key.slice(1).toLowerCase();
    const tag = link ? "button" : "span";
    return `<${tag} class="chip"${link ? ` data-lk="${esc(key)}" title="Open this line"` : ""} style="background:${c}22;border-left:4px solid ${c};border-radius:3px">${esc(label)}${key === "RAPID" ? " Metro" : " Line"}</${tag}>`;
  }
  function bars(h) {
    if (!h) return "";
    const max = Math.max(...h, 1);
    return `<h3>Buses per hour through the day${DASH.ib("Timetabled departures from this stop in each clock hour of a weekday, all routes. The darker bars are 8 to 10 am.")}</h3><div class="bars" aria-label="Buses per hour">` +
      h.map((v, i) => `<div class="${i === 8 || i === 9 ? "pk" : ""}" style="height:${(v / max) * 100}%" title="${String(i).padStart(2, "0")}:00 to ${String(i + 1).padStart(2, "0")}:00: ${v} buses"></div>`).join("") +
      `</div><div class="bars-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span></div>`;
  }
  const dl = DASH.dl;
  const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1).toLowerCase() : s);

  /* ---------------- selection: bring the chosen routes and stops forward, grey the rest ---------------- */
  const NONE = ["==", ["literal", 1], 0];
  const DIM_PAINT = {
    "bus-routes": { "line-opacity": [0.35, 0.1] },
    "bus-stops": { "circle-opacity": [0.8, 0.12], "circle-stroke-opacity": [1, 0.2] },
    "bus-stops-ic": { "icon-opacity": [1, 0.25] },
    "ipt-routes": { "line-color": [iptColour, DIM], "line-opacity": [0.85, 0.5] },
    "ipt-stops": { "icon-opacity": [1, 0.25] },
    "metro-lines": { "line-color": [["get", "c"], DIM] },
    "added-lines": { "line-color": [["get", "c"], DIM] },
    "nb-line": { "line-color": [NB_HEX, DIM] }, "nb-added": { "line-color": [NB_HEX, DIM] },
    "metro-stations": { "icon-opacity": [1, 0.3] }, "added-stations": { "icon-opacity": [1, 0.3] }, "nb-stations": { "icon-opacity": [1, 0.3] },
    "gates": { "icon-opacity": [1, 0.25] },
    "metro-labels": { "text-opacity": [1, 0.35] }, "added-labels": { "text-opacity": [1, 0.35] }, "nb-labels": { "text-opacity": [1, 0.35] },
  };
  function dimAll(on, mode) {
    const map = DASH.map;
    Object.entries(DIM_PAINT).forEach(([id, props]) => {
      if (!map.getLayer(id)) return;
      Object.entries(props).forEach(([k, [normal, dim]]) => map.setPaintProperty(id, k, on ? dim : normal));
    });
    // metro lines keep their colours, softened, when the metro itself is selected
    if (on && mode === "metro") { map.setPaintProperty("metro-lines", "line-color", ["get", "cd"]); map.setPaintProperty("added-lines", "line-color", ["get", "cd"]); }
  }
  function setHL(f) {
    const map = DASH.map;
    Object.entries({ "bus-routes-hl": f.busRoutes, "bus-stops-hl": f.busStops, "bus-stop-sel": f.busStop, "metro-lines-hl": f.mLines,
      "added-lines-hl": f.aLines, "metro-stations-hl": f.mStations, "added-stations-hl": f.aStations, "nb-hl": f.nb, "nb-added-hl": f.nbA,
      "nb-stations-hl": f.nbS, "ipt-routes-hl": f.iptRoutes, "ipt-stops-hl": f.iptStops })
      .forEach(([id, flt]) => map.getLayer(id) && map.setFilter(id, flt || NONE));
  }
  function clearSel() { setHL({}); dimAll(false); }
  function busStopFilter(names) {
    if (!names.length) return NONE;
    return ["any", ...names.map((n) => ["in", `, ${n}, `, ["concat", ", ", ["get", "r"], ", "]])];
  }
  function selectBus(routeNames, stopId) {
    dimAll(true, "bus");
    setHL({ busRoutes: ["in", ["get", "n"], ["literal", routeNames]], busStops: busStopFilter(routeNames),
            busStop: stopId ? ["==", ["get", "id"], stopId] : null });
    const feats = N.bus_routes.features.filter((x) => routeNames.includes(x.properties.n));
    if (feats.length) fitTo(feats.map((f) => f.geometry));
  }
  function selectMetro(keys, fit) {
    dimAll(true, "metro");
    const lf = ["in", ["get", "lk"], ["literal", keys]];
    const sf = ["any", ...keys.map((k) => ["in", `|${k}|`, ["get", "lks"]])];
    setHL({ mLines: lf, aLines: lf, mStations: sf, aStations: sf });
    if (fit) fitTo(N.metro.lines.features.concat(N.metro.added_lines.features).filter((f) => keys.includes(f.properties.lk)).map((f) => f.geometry));
  }
  function selectNB(fit) {
    dimAll(true, "nb");
    setHL({ nb: ["literal", true], nbA: ["literal", true], nbS: ["literal", true] });
    if (fit) fitTo(N.namo_bharat.lines.features.concat(N.metro.added_lines.features.filter((f) => f.properties.sys === "Namo Bharat")).map((f) => f.geometry));
  }
  function selectIPT(routeIds, stopName) {
    dimAll(true, "ipt");
    setHL({ iptRoutes: ["in", ["get", "id"], ["literal", routeIds]],
            iptStops: ["any", ...routeIds.map((r) => ["in", `|${r}|`, ["get", "r"]])] });
    const feats = N.ipt.routes.features.filter((x) => routeIds.includes(x.properties.id));
    if (feats.length) fitTo(feats.map((f) => f.geometry), 16);
  }

  /* ---------------- cards ---------------- */
  function busStopCard(p) {
    const routes = (p.r || "").split(", ").filter(Boolean);
    selectBus(routes, p.id);
    const flags = [];
    if (p.lc) flags.push("This stop is more than 300 m from the routes that call here, so its place in the timetable may be wrong.");
    if (!p.dl) flags.push("This stop is outside Delhi.");
    DASH.showCard(`<p class="kind">${ic("bus")} Bus stop</p><h2>${esc(p.n)}</h2>` + flags.map((f) => `<p class="flag">${esc(f)}</p>`).join("") +
      dl([["Routes through stop", num(p.nr)], ["Buses a day", num(p.td)], ["Buses an hour, 8 to 10 am", num(p.pk)],
          ["First bus", time(p.f)], ["Last bus", time(p.l)], ["Fare stage", p.fs ? "Yes" : "Not marked"]]) +
      bars(typeof p.h === "string" ? JSON.parse(p.h) : p.h) +
      `<h3>Routes (orange on the map; click one to see it alone)</h3><div class="chips">` +
      routes.map((r) => `<button class="chip" data-route="${esc(r)}">${esc(r)}</button>`).join("") + `</div>` +
      declared("Bus timetable (DTC and cluster buses, v32), counted over one day in both directions."));
    document.querySelectorAll("#card-body [data-route]").forEach((b) => b.addEventListener("click", () => {
      const f = N.bus_routes.features.find((x) => x.properties.n === b.dataset.route);
      if (f) DASH.sub(() => busStopCard(p), () => busRouteCard(f.properties));
    }));
  }
  function busRouteCard(p) {
    selectBus([p.n], null);
    DASH.showCard(`<p class="kind">${ic("bus")} Bus route</p><h2>${esc(p.n)}</h2><p>${esc(p.ft || "")}</p>` +
      (p.sc ? `<p class="flag">The timetable speed of this route (${esc(p.v)} km/h) does not look right; check before use.</p>` : "") +
      dl([["Operator", esc(p.op || "not given")], ["Trips a day (this direction)", num(p.td)], ["First departure", time(p.f)],
          ["Last departure", time(p.l)], ["Trip time in timetable", p.tm ? `${p.tm} min` : "not given"], ["Length", `${p.km} km`],
          ["Timetable speed", p.v ? `${p.v} km/h` : "not given"], ["Fare stages marked", p.st ? "Yes" : "No"]]) +
      declared("Bus timetable (v32) on Transport Stack. Trip times are timetable times, not observed."));
  }
  function metroStationCard(p) {
    const lines = (p.ln || "").split(",").filter((s) => s.trim());
    selectMetro(lines.map(lineKey), false);
    DASH.showCard(`<p class="kind">${ic(p.ic ? p.ic.replace("ic-", "") : "metro")} Metro station</p><h2>${esc(p.n)}</h2><div class="chips">${lines.map((l) => lineChip(l, true)).join("")}</div>` +
      (p.also ? `<p class="flag">Also served by the ${esc(p.also)}, which is not in the timetable yet.</p>` : "") +
      dl([["Trains a weekday (all lines, both ways)", num(p.t)], ["First train", time(p.f)], ["Last train", time(p.l)],
          ["Station type", esc(cap(p.ty) || "not given")], ["Interchange", p.ix === "Y" ? "Yes" : "No"],
          ["Lifts", p.lift == null ? "not given" : num(p.lift)], ["Gates on the map", p.g ? num(p.g) : "none located"],
          ["Parking: cycles", p.pc == null ? "not given" : num(p.pc)], ["Parking: two-wheelers", p.pm == null ? "not given" : num(p.pm)],
          ["Parking: cars", p.pk == null ? "not given" : num(p.pk)]]) +
      (p.pf && p.pf !== "timetable" ? `<p class="note">Station point corrected from the DMRC gate sheet.</p>` : "") +
      declared("DMRC timetable (to Dec 31 2025), DMRC parking and lift files."));
    document.querySelectorAll("#card-body [data-lk]").forEach((b) => b.addEventListener("click", () => {
      const f = N.metro.lines.features.find((x) => x.properties.lk === b.dataset.lk);
      if (f) DASH.sub(() => metroStationCard(p), () => metroLineCard(f.properties, true));
    }));
  }
  function addedStationCard(p) {
    selectMetro([lineKey(p.line)], false);
    DASH.showCard(`<p class="kind">${ic(p.s === "open" ? "metro" : "metro-x")} Metro station, not in the timetable yet</p><h2>${esc(p.n)}</h2><div class="chips">${lineChip(p.line)}</div>` +
      dl([["Stretch", esc(p.sec)], ["Status, Dec 2026", esc(p.s)], ["Opened", esc(p.o || "not yet")], ["Trains", "not in the timetable"]]) +
      declared("Opening announced by the government. Station point from OpenStreetMap."));
  }
  function nbStationCard(p) {
    selectNB(false);
    const tt = p.t != null, depot = p.n === "Jangpura";
    DASH.showCard(`<p class="kind">${ic(p.s === "open" ? "nb" : "nb-x")} Namo Bharat station</p><h2>${esc(p.n)}</h2>` +
      (depot ? `<p class="flag">Jangpura is a station and a depot (where trains are kept and serviced).</p>` : "") +
      (tt ? dl([["Trains a day (both ways)", num(p.t)], ["First train", time(p.f)], ["Last train", time(p.l)]])
          : `<p class="flag">The NCRTC timetable has no trains for this station yet.</p>` +
            dl([["Type", depot ? "Station and depot" : "Station"], ["Status, Dec 2026", esc(p.s)], ["Opened", esc(p.o || "not known")]])) +
      declared("NCRTC timetable on Transport Stack (trains only from Sahibabad to Modinagar North). The whole corridor opened on Feb 22 2026."));
  }
  // A line is several timetable services (full runs and short runs), so the card sums them
  // and lists each one, instead of showing whichever service happens to come first.
  function metroLineCard(p, whole) {
    selectMetro([p.lk], true);
    const svc = N.metro.lines.features.map((f) => f.properties).filter((q) => q.lk === p.lk).sort((a, b) => b.km - a.km);
    const hm = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
    const first = svc.reduce((a, q) => (hm(q.f) < hm(a) ? q.f : a), svc[0].f);
    const last = svc.reduce((a, q) => (hm(q.l) > hm(a) ? q.l : a), svc[0].l);
    const total = svc.reduce((a, q) => a + (q.t || 0), 0);
    const rows = svc.map((q) => `<tr${!whole && q.ft === p.ft && svc.length > 1 ? ' class="on"' : ""}><td>${esc(q.ft)}<br><span class="note">${q.km} km · ${time(q.f)} to ${time(q.l)}</span></td><td>${num(q.t)}</td></tr>`).join("");
    DASH.showCard(`<p class="kind">${ic("ml-" + (LINE_HEX[p.lk] ? p.lk : "X"))} Metro line</p><h2>${esc(p.line)} Line</h2><p>${esc(svc[0].ft)}${svc.length > 1 ? " (longest service)" : ""}</p>` +
      dl([["Trains a weekday (one direction, all services)", num(total)], ["First departure", time(first)], ["Last departure", time(last)], ["Longest service", `${svc[0].km} km`]]) +
      (svc.length > 1 ? `<table class="cov-table gt-table"><thead><tr><th>Services in the timetable</th><th>Trains</th></tr></thead><tbody>${rows}</tbody></table>` : "") +
      declared("DMRC timetable on Transport Stack."));
  }
  function addedLineCard(p) {
    if (p.sys === "Namo Bharat") selectNB(true); else selectMetro([p.lk], true);
    DASH.showCard(`<p class="kind">${p.sys === "Namo Bharat" ? ic("nb") : ic("ml-" + (LINE_HEX[p.lk] ? p.lk : "X"))} ${esc(p.sys)} stretch, not in the timetable yet</p><h2>${esc(p.line === "Namo Bharat" ? "Namo Bharat" : p.line + " Line")}</h2><p>${esc(p.ft)}</p>` +
      dl([["Opened", esc(p.o)], ["Length", `${p.km} km`], ["Trains", "not in the timetable"]]) +
      declared("Opening announced by the government. Track from OpenStreetMap, drawn dashed."));
  }
  function nbLineCard(p) {
    selectNB(true);
    DASH.showCard(`<p class="kind">${ic("nb")} Namo Bharat (RRTS)</p><h2>Delhi to Meerut</h2><p>In the timetable: Sahibabad to Modinagar North</p>` +
      dl([["Trains a day (one direction)", num(p.t)], ["Length in the timetable", `${p.km} km`]]) + declared("NCRTC timetable on Transport Stack."));
  }
  function iptRouteCard(p) {
    selectIPT([p.id]);
    DASH.showCard(`<p class="kind">${ic("ipt")} IPT route</p><h2>${esc(p.m)} from ${esc(p.hub)}</h2>` +
      dl([["Hours", `${time(p.f)} to ${time(p.l)}`], ["Typical gap between vehicles", p.hw ? `${p.hw} min` : "not given"],
          ["Stops", num(p.ns)], ["Trip time", p.tm ? `${p.tm} min` : "not given"], ["Length", `${p.km} km`]]) + surveyed());
  }
  function iptStopCard(p) {
    const ids = String(p.r || "").split("|").filter(Boolean);
    if (ids.length) selectIPT(ids);
    const rs = N.ipt.routes.features.filter((f) => ids.includes(f.properties.id)).map((f) => f.properties);
    DASH.showCard(`<p class="kind">${ic("ipt")} IPT stop</p><h2>${esc(p.n)}</h2>` + dl([["Modes", esc(p.m)], ["Routes through stop", num(p.nr)]]) +
      (rs.length ? `<h3>Routes (click one to see it alone)</h3><div class="chips">${rs.map((r) => `<button class="chip" data-ipt="${esc(r.id)}">${esc(r.m)} from ${esc(r.hub)}</button>`).join("")}</div>` : "") +
      surveyed());
    document.querySelectorAll("#card-body [data-ipt]").forEach((b) => b.addEventListener("click", () => {
      const f = N.ipt.routes.features.find((x) => x.properties.id === b.dataset.ipt);
      if (f) DASH.sub(() => iptStopCard(p), () => iptRouteCard(f.properties));
    }));
  }
  function gateCard(p) {
    DASH.showCard(`<p class="kind">${ic("gate")} Metro gate</p><h2>${esc(p.st)}: ${esc(p.n)}</h2>` +
      dl([["Leads to", esc(p.loc || "not given")], ["Distance from station point", `${num(p.d)} m`]]) +
      declared("DMRC gate sheet on Transport Stack, after cleaning."));
  }

  function fitTo(geoms, maxZoom) {
    const b = new maplibregl.LngLatBounds();
    const walk = (c) => (typeof c[0] === "number" ? b.extend(c) : c.forEach(walk));
    geoms.forEach((g) => walk(g.coordinates));
    if (b.isEmpty()) return;
    DASH.map.fitBounds(b, { padding: DASH.pad(), maxZoom: maxZoom || 15, duration: 600 });
  }

  /* ---------------- panel text ---------------- */
  const sw = (k) => `<span class="sw sw-ic">${ic(k)}</span>`;
  const legendHtml = () => DASH.legend([
    { key: "bus", label: "Bus", strip: ["#8f99a3", "#37414b"], items: [
      { l: "bus_routes", label: "Routes", sw: `<span class="sw sw-line" style="border-color:#9aa0a6"></span>` },
      { l: "bus_stops", label: "Stops (dots; bus icons when zoomed in)", sw: sw("bus") }],
      note: `<span class="tag tag-dec">Declared</span> bus timetable v32. Selected route in orange.` },
    { key: "metro", label: "Metro", strip: Object.values(LINE_HEX).slice(0, 7), items: [
      { l: "metro", label: "Lines and stations (logo in the line colour; dark at interchanges)", sw: sw("ml-BLUE") },
      { l: "added", label: "Open stretches not in the timetable (dashed)", sw: `<span class="sw sw-dash" style="border-color:#B0216F"></span>` },
      { l: "gates", label: "Gates", sw: sw("gate"), checked: false }],
      note: `<div class="lines-key" style="margin-left:0">${Object.entries({ Red: "#E2231A", Yellow: "#FFCB05", Blue: "#0067B1", Green: "#00A650", Violet: "#7E3F98", Pink: "#EC7FB1", Magenta: "#B0216F", Grey: "#8E9094", Aqua: "#00B5AD", "Airport Express": "#F58220", Rapid: "#1E88C7" })
        .map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join("")}</div><span class="tag tag-dec">Declared</span> DMRC timetable; new stretches as announced.` },
    { key: "nb", label: "Namo Bharat (RRTS)", strip: [NB_HEX], items: [
      { l: "nb", label: "Line and stations (dashed: not in the timetable)", sw: sw("nb") }],
      note: `<span class="tag tag-dec">Declared</span> NCRTC timetable. Grey icon: opening not confirmed.` },
    { key: "ipt", label: "IPT (shared rides)", strip: Object.values(IPT_HEX), items: [
      { l: "ipt_routes", label: "Routes", sw: `<span class="sw sw-line" style="border-color:#2e7d4f"></span>` },
      { l: "ipt_stops", label: "Stops", sw: sw("ipt") }],
      note: `<div class="lines-key" style="margin-left:0">${Object.entries(IPT_HEX).map(([k, c]) => `<span><i style="background:${c}"></i>${k}</span>`).join("")}</div><span class="tag tag-sur">Surveyed</span> by the ${SURVEY}.` },
  ]);

  const TAB = {
    id: "network",
    question: "Where do buses, metro, Namo Bharat and IPT run, and how often?",
    legendHtml,
    onCardClose: clearSel,
    searchLabel: "Find a stop or station",
    searchHint: "Type a name, for example Kashmere Gate",
    searchOrder: ["Metro stations", "Namo Bharat stations", "Bus stops", "IPT stops"],
    how: `<ul>
      <li>Hover over anything to see its name.</li>
      <li>Click stops, stations or routes for details. The route and its stops come to the front and everything else turns grey.</li>
      <li>Find a stop or station with the search box.</li>
      <li>Switch each mode on or off in the Legend; open a mode with ▸ to see its parts.</li>
      <li>Bus stops, IPT stops and metro gates appear when zoomed in.</li>
      <li>⤢ under the zoom buttons shows all of Delhi again.</li></ul>
      <p>For the analysis, open a section at the top: <a href="#coverage">Coverage and last mile</a>, <a href="#gates">Metro gate access</a> or <a href="#journeys">Neighbourhood to neighbourhood</a>.</p>`,
    method: `<ul>
      <li>Bus, metro and Namo Bharat routes, stops and times are from the official timetables on Transport Stack (Dec 2026).</li>
      <li>IPT routes and stops are from a survey of shared rides around metro stations, also on Transport Stack.</li>
      <li>Metro and Namo Bharat stretches that opened after the timetables were made are drawn as dashed lines.</li>
      <li>"Buses a day" counts every departure at a stop in one timetable day.</li></ul>`,
    assumptions: `<ul><li>One timetable day stands for a normal weekday, and every trip in it runs.</li>
      <li>No train counts are assumed for stretches missing from the timetables.</li></ul>`,
    limitations: `<ul><li>This is the timetable, not what actually ran. The Schedule against actual section will compare the two (coming soon).</li>
      <li>The bus timetable gives almost every route the same speed at all hours, so trip times are rough.</li>
      <li>The IPT survey covers areas around some metro stations only.</li>
      <li>Gates are shown for 159 of 240 metro stations; the rest could not be located.</li></ul>`,
    sources: `<ul>
      <li>Transport Stack, Delhi (Transport Department, GNCTD, with IIIT Delhi): bus, DMRC, NCRTC and shared mobility timetables; station, gate, parking and lift files. Downloaded Dec 17 2026.</li>
      <li>IPT survey: Open Transit Data team, IIIT Delhi (Jan to Apr 2025).</li>
      <li>New rail stretches: © OpenStreetMap contributors, via Overture Maps. Openings: Prime Minister's Office (Feb 22 2026), Business Standard (Feb 22 2026), All India Radio News (Mar 8 2026), Millennium Post (Apr 13 2026).</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors. Map: MapLibre GL JS. Metro logo: DMRC.</li></ul>
      <p class="note">Prepared December 2026.</p>`,

    init(map) {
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
      const iconSize = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 16, b];
      const icon = (img, size, extra) => ({ "icon-image": img, "icon-size": size, "icon-allow-overlap": true, "icon-ignore-placement": true, ...(extra || {}) });
      const stationImg = (open, a, b) => ["case", ["==", ["get", "s"], "open"], a, b];

      // base layers
      map.addLayer({ id: "bus-routes", type: "line", source: "bus_routes", layout: { "line-cap": "round" },
        paint: { "line-color": "#8f99a3", "line-width": z(0.4, 1.6), "line-opacity": 0.35 } });
      map.addLayer({ id: "ipt-routes", type: "line", source: "ipt_routes", paint: { "line-color": iptColour, "line-width": z(0.8, 2.5), "line-opacity": 0.85 } });
      map.addLayer({ id: "metro-lines", type: "line", source: "metro_lines", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(2.2, 5) } });
      map.addLayer({ id: "added-lines", type: "line", source: "added_lines", filter: metroAdded, layout: { "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(2.2, 5), "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "nb-line", type: "line", source: "nb_line", layout: { "line-cap": "round" }, paint: { "line-color": NB_HEX, "line-width": z(2.8, 6) } });
      map.addLayer({ id: "nb-added", type: "line", source: "added_lines", filter: nbAdded, paint: { "line-color": NB_HEX, "line-width": z(2.8, 6), "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "bus-stops", type: "circle", source: "bus_stops", minzoom: 11, maxzoom: 15,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, ["interpolate", ["linear"], ["get", "td"], 0, 1.2, 1500, 4],
                                                                         15, ["interpolate", ["linear"], ["get", "td"], 0, 3, 1500, 8]],
                 "circle-color": "#37414b", "circle-opacity": 0.8, "circle-stroke-color": "#fff", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 0, 14, 1] } });
      map.addLayer({ id: "bus-stops-ic", type: "symbol", source: "bus_stops", minzoom: 15, layout: icon("ic-bus", iconSize(0.4, 0.55)) });
      map.addLayer({ id: "ipt-stops", type: "symbol", source: "ipt_stops", minzoom: 14, layout: icon("ic-ipt", iconSize(0.38, 0.5)) });
      map.addLayer({ id: "gates", type: "symbol", source: "gates", minzoom: 14, layout: icon("ic-gate", iconSize(0.32, 0.45), { visibility: "none" }) });
      map.addLayer({ id: "metro-stations", type: "symbol", source: "metro_stations", layout: icon(["get", "ic"], iconSize(0.24, 0.46)) });
      map.addLayer({ id: "added-stations", type: "symbol", source: "added_stations", layout: icon(["get", "ic"], iconSize(0.24, 0.46)) });
      map.addLayer({ id: "nb-stations", type: "symbol", source: "nb_stations", layout: icon(stationImg(1, "ic-nb", "ic-nb-x"), iconSize(0.36, 0.66)) });

      // highlight layers, always drawn on top
      map.addLayer({ id: "bus-routes-hl", type: "line", source: "bus_routes", filter: NONE, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": BUS_HL, "line-width": z(2.5, 5), "line-opacity": 0.95 } });
      map.addLayer({ id: "ipt-routes-hl", type: "line", source: "ipt_routes", filter: NONE, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": iptColour, "line-width": z(3, 6) } });
      map.addLayer({ id: "metro-lines-hl", type: "line", source: "metro_lines", filter: NONE, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(4, 8) } });
      map.addLayer({ id: "added-lines-hl", type: "line", source: "added_lines", filter: NONE, layout: { "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-width": z(4, 8), "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "nb-hl", type: "line", source: "nb_line", filter: NONE, layout: { "line-cap": "round" }, paint: { "line-color": NB_HEX, "line-width": z(4.5, 9) } });
      map.addLayer({ id: "nb-added-hl", type: "line", source: "added_lines", filter: NONE, paint: { "line-color": NB_HEX, "line-width": z(4.5, 9), "line-dasharray": [1.6, 1] } });
      map.addLayer({ id: "bus-stops-hl", type: "circle", source: "bus_stops", filter: NONE,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 16, 6], "circle-color": "#fff", "circle-stroke-color": BUS_HL, "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 16, 3] } });
      map.addLayer({ id: "bus-stop-sel", type: "circle", source: "bus_stops", filter: NONE,
        paint: { "circle-radius": 9, "circle-color": BUS_HL, "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
      map.addLayer({ id: "ipt-stops-hl", type: "symbol", source: "ipt_stops", filter: NONE, layout: icon("ic-ipt", iconSize(0.38, 0.55)) });
      map.addLayer({ id: "metro-stations-hl", type: "symbol", source: "metro_stations", filter: NONE, layout: icon(["get", "ic"], iconSize(0.34, 0.56)) });
      map.addLayer({ id: "added-stations-hl", type: "symbol", source: "added_stations", filter: NONE, layout: icon(["get", "ic"], iconSize(0.34, 0.56)) });
      map.addLayer({ id: "nb-stations-hl", type: "symbol", source: "nb_stations", filter: NONE, layout: icon(stationImg(1, "ic-nb", "ic-nb-x"), iconSize(0.45, 0.75)) });

      const labelLayout = { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.3], "text-anchor": "top", "text-optional": true };
      const labelPaint = { "text-color": "#1b1d1f", "text-halo-color": "#fff", "text-halo-width": 1.5 };
      map.addLayer({ id: "metro-labels", type: "symbol", source: "metro_stations", minzoom: 13, layout: labelLayout, paint: labelPaint });
      map.addLayer({ id: "added-labels", type: "symbol", source: "added_stations", minzoom: 13, layout: labelLayout, paint: labelPaint });
      map.addLayer({ id: "nb-labels", type: "symbol", source: "nb_stations", minzoom: 11, layout: labelLayout, paint: labelPaint });

      const ALL = ["bus-stop-sel", "metro-stations-hl", "added-stations-hl", "nb-stations-hl", "metro-stations", "added-stations", "nb-stations", "gates",
        "bus-stops-hl", "bus-stops", "bus-stops-ic", "ipt-stops-hl", "ipt-stops", "metro-lines-hl", "added-lines-hl", "nb-hl", "nb-added-hl",
        "metro-lines", "added-lines", "nb-line", "nb-added", "ipt-routes-hl", "ipt-routes", "bus-routes-hl", "bus-routes"];
      const name = (f, id) => {
        const p = f.properties;
        if (/^metro-stations/.test(id)) return `${p.n} metro station`;
        if (/^added-stations/.test(id)) return `${p.n} (${p.line} Line, ${p.s})`;
        if (/^nb-stations/.test(id)) return `${p.n} Namo Bharat station`;
        if (id === "gates") return `${p.st}: ${p.n}`;
        if (/^bus-stop/.test(id)) return `${p.n} bus stop: ${p.nr} routes, ${p.td} buses a day`;
        if (/^ipt-stops/.test(id)) return `${p.n} (${p.m})`;
        if (/^metro-lines/.test(id)) return `${p.line} Line: ${p.ft}`;
        if (/^added-lines|^nb-added/.test(id)) return `${p.line === "Namo Bharat" ? "Namo Bharat" : p.line + " Line"}: ${p.ft} (not in timetable)`;
        if (/^nb/.test(id)) return "Namo Bharat: Sahibabad to Modinagar North";
        if (/^ipt-routes/.test(id)) return `${p.m} route from ${p.hub}`;
        return `Bus route ${p.n}: ${p.ft || ""}`;
      };
      DASH.hover(ALL, name);
      DASH.click(ALL, (f, id) => {
        const p = f.properties;
        if (/^metro-stations/.test(id)) {
          const full = N.metro.stations.features.find((x) => x.properties.code === p.code && x.properties.n === p.n);
          return metroStationCard(full ? full.properties : p);
        }
        if (/^added-stations/.test(id)) return addedStationCard(p);
        if (/^nb-stations/.test(id)) return nbStationCard(p);
        if (id === "gates") return gateCard(p);
        if (/^bus-stop/.test(id)) return busStopCard(N.bus_stops.features.find((x) => x.properties.id === p.id).properties);
        if (/^ipt-stops/.test(id)) return iptStopCard(p);
        if (/^metro-lines/.test(id)) return metroLineCard(p);
        if (/^added-lines|^nb-added/.test(id)) return addedLineCard(p);
        if (/^nb/.test(id)) return nbLineCard(p);
        if (/^ipt-routes/.test(id)) return iptRouteCard(p);
        return busRouteCard(N.bus_routes.features.find((x) => x.properties.id === p.id).properties);
      });

      // search index, grouped by kind
      const fly = (c, z2) => map.flyTo({ center: c, zoom: z2 || 15, duration: 800 });
      const items = [];
      N.metro.stations.features.forEach((f) => items.push({ group: "Metro stations", label: f.properties.n, go: () => { fly(f.geometry.coordinates, 14); metroStationCard(f.properties); } }));
      N.metro.added_stations.features.forEach((f) => items.push({ group: "Metro stations", label: f.properties.n, go: () => { fly(f.geometry.coordinates, 14); addedStationCard(f.properties); } }));
      N.namo_bharat.stations.features.forEach((f) => items.push({ group: "Namo Bharat stations", label: f.properties.n, go: () => { fly(f.geometry.coordinates, 13); nbStationCard(f.properties); } }));
      N.bus_stops.features.forEach((f) => items.push({ group: "Bus stops", label: f.properties.n, sub: `${f.properties.nr} routes`, go: () => busStopCard(f.properties) }));
      N.ipt.stops.features.forEach((f) => items.push({ group: "IPT stops", label: f.properties.n, sub: f.properties.m, go: () => iptStopCard(f.properties) }));
      DASH.setSearch(items);
    },

    afterFill(map) {
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => {
        cb.addEventListener("change", () => {
          LAYERS[cb.dataset.l].concat(HL[cb.dataset.l] || []).forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", cb.checked ? "visible" : "none"));
        });
      });
    },
  };
  DASH.register(TAB);
})();
