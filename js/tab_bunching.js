/* Section: Bus bunching. A day of Delhi's buses replayed; a dot appears wherever two buses of one route run bunched.
   Data: data/bunching/<day>.js (incidents) and str_<day>.js (time and distance lines, loaded when a route is opened),
   built by scripts/dashboard/19_bunching_detect.py and 20_bunching_pack.py from the 2-minute GTFS-Realtime snapshots
   and the Transport Stack bus timetable v32. Same clock and speeds as Bus schedule vs reality. */
(function () {
  "use strict";
  const { esc } = DASH;
  const $ = (id) => document.getElementById(id);

  const T0 = 5 * 60, T1 = 24 * 60, BASE = 2, SPEEDS = [1, 2, 5, 10], BIN = 15, NB = (T1 - T0) / BIN;
  const FADE = 8, PULSE = 6;                                    // simulated minutes a dot fades after it ends / rings when it starts
  const ROAD = "#eb6834", EARLY = "#2a78d6", INK = "#1b1d1f";   // bunched on route / started bunched
  const COL = [ROAD, EARLY];
  const KIND = ["Bunched on route", "Started bunched"];
  const RULE = { quarter: "Quarter schedule apart", two: "Flat 2 min apart" };
  // plain words for the four labels: shown by their (i) buttons and listed under How to use
  const RULE_TERM = {
    quarter: "Two buses of one route pass the same point closer together than a quarter of the gap that the timetable plans at that hour. If a bus is planned every 12 minutes, they are under 3 minutes apart; if every 20 minutes, under 5.",
    two: "Two buses of one route pass the same point less than 2 minutes apart, whatever gap the timetable plans. It is simpler and treats all routes alike. It is also close to the 2 minutes between saved positions, so it is the rougher of the two.",
  };
  // shorter notes for the buttons, shown on hover
  const TIP = {
    now: "Dots for the pairs of buses that are bunched at the time on the clock.",
    sum: "All incidents from 5 am up to the time on the clock. Darker: more of them near that place.",
    quarter: "Two buses of one route pass less than a quarter of the scheduled gap apart. If a bus is due every 12 minutes, that is under 3 minutes.",
    two: "Two buses of one route pass less than 2 minutes apart, whatever the schedule says.",
    n: "Number of new incidents in each quarter of an hour.",
    share: "Out of all gaps between buses in that quarter of an hour, the share that is bunched. Allows for how many buses are running.",
  };
  const KIND_TERM = [
    "When we first see both buses they are properly apart, and the gap closes as they travel: the one in front is held up, the one behind has a clearer run, or both.",
    "The two buses are bunched within 1 km of the first point where we can see both. Most likely they left the terminal together. Some may have met before we could track them, so “started” means the start of what we can see, not always the first stop.",
  ];
  const S = { phase: "intro", day: DASH.days.latest("bunching"), D: null, X: null, t: T0, playing: false, speed: 1, rule: "quarter", view: "now", metric: "n",
    on: [true, true], sel: null, last: 0, raf: 0, scrub: false, started: false };

  /* ---------------- helpers ---------------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v) => v.toLocaleString("en-IN");
  const clock = (m) => { m = Math.floor(m + 1e-6); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  const routeName = (r) => String(r).replace(/(UP|DOWN)$/i, (x) => " " + x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()).trim();
  const mins = (v) => (v < 1 ? "under 1 min" : `${v.toFixed(1)} min`);
  const NETR = {};
  function net(id) {
    if (!NETR._) { NETR._ = 1; window.NET.bus_routes.features.forEach((f) => { NETR[f.properties.id] = f; }); }
    return NETR[id];
  }
  const nameOf = (id) => { const f = net(id); return f ? routeName(f.properties.n) : id; };
  const descOf = (id) => { const f = net(id); return f ? f.properties.ft || "" : ""; };

  // a route's line with the share of its length at every point
  const geo = {};
  function line(id) {
    const k = S.day + id; if (geo[k]) return geo[k];
    const f = net(id), c = S.D.geo[id] || (f ? f.geometry.coordinates : [[77.2, 28.6], [77.2, 28.6]]), at = [0];
    for (let i = 1; i < c.length; i++) at.push(at[i - 1] + Math.hypot((c[i][0] - c[i - 1][0]) * 0.881, c[i][1] - c[i - 1][1]));
    const L = at[at.length - 1] || 1;
    return (geo[k] = { c, f: at.map((v) => v / L) });
  }
  function pointAt(sh, fr) {
    const f = sh.f, c = sh.c; let lo = 0, hi = f.length - 1;
    if (fr <= 0) return c[0]; if (fr >= 1) return c[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m] <= fr) lo = m; else hi = m; }
    const w = f[hi] > f[lo] ? (fr - f[lo]) / (f[hi] - f[lo]) : 0;
    return [c[lo][0] + (c[hi][0] - c[lo][0]) * w, c[lo][1] + (c[hi][1] - c[lo][1]) * w];
  }

  /* ---------------- data ---------------- */
  const files = {};
  function script(src) {
    if (!files[src]) files[src] = new Promise((ok, fail) => {
      const s = document.createElement("script"); s.src = src; s.onload = ok;
      s.onerror = () => { delete files[src]; s.remove(); fail(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
    return files[src];
  }
  async function load(key) { await script(`data/bunching/${key}.js`); return window.BUNCH[key]; }
  // incidents under the rule and kinds in use, with 15-minute counts
  function index() {
    const X = S.D[S.rule], n = X.t.length;
    const I = { X, n, t0: new Float32Array(n), t1: new Float32Array(n), long: 0, bins: Array.from({ length: NB }, () => [0, 0]), byRoute: new Map() };
    for (let i = 0; i < n; i++) {
      I.t0[i] = X.t[i] / 10; I.t1[i] = I.t0[i] + X.d[i] / 10; I.long = Math.max(I.long, X.d[i] / 10);
      I.bins[Math.floor((I.t0[i] - T0) / BIN)][X.o[i]]++;
      const r = X.r[i]; if (!I.byRoute.has(r)) I.byRoute.set(r, []); I.byRoute.get(r).push(i);
    }
    S.X = I;
  }
  const first = (T) => { let lo = 0, hi = S.X.n; while (lo < hi) { const m = (lo + hi) >> 1; if (S.X.t0[m] <= T) lo = m + 1; else hi = m; } return lo; };

  /* ---------------- map ---------------- */
  const EMPTY = { type: "FeatureCollection", features: [] };
  const fc = (features) => ({ type: "FeatureCollection", features });
  const point = (c, p) => ({ type: "Feature", properties: p, geometry: { type: "Point", coordinates: c } });
  const place = (i, T) => { const X = S.X.X, w = X.d[i] ? clamp((T - S.X.t0[i]) / (X.d[i] / 10), 0, 1) : 1; return pointAt(line(S.D.routes[X.r[i]]), (X.a[i] + (X.b[i] - X.a[i]) * w) / 1000); };
  let heatAt = -1;
  function drawMap(force) {
    const m = DASH.map; if (!S.D || !m.getSource("bn_dots")) return;
    const X = S.X.X, T = S.t, end = first(T), out = [];
    for (let i = end - 1; i >= 0 && S.X.t0[i] > T - S.X.long - FADE; i--) {
      if (!S.on[X.o[i]] || T > S.X.t1[i] + FADE) continue;
      const over = T - S.X.t1[i], age = T - S.X.t0[i], mine = S.sel == null || X.r[i] === S.sel;
      let o = over > 0 ? 1 - over / FADE : 1; if (!mine) o *= 0.18;
      out.push(point(place(i, T), { i, k: X.o[i], o, s: Math.min(4, X.n[i]), p: age < PULSE && mine ? age / PULSE : 1 }));
    }
    m.getSource("bn_dots").setData(fc(S.view === "now" || S.sel != null ? out : []));
    // the heatmap grows with the clock; redrawn once every simulated 5 minutes
    const step = Math.floor(T / 5);
    if (S.view === "sum" && S.sel == null && (force || step !== heatAt)) {
      heatAt = step; const h = [];
      for (let i = 0; i < end; i++) if (S.on[X.o[i]]) h.push(point(pointAt(line(S.D.routes[X.r[i]]), X.a[i] / 1000), {}));
      m.getSource("bn_heat").setData(fc(h));
    } else if (S.view !== "sum" || S.sel != null) { if (heatAt !== -1) m.getSource("bn_heat").setData(EMPTY); heatAt = -1; }
    if (S.sel != null) {
      const sh = line(S.D.routes[S.sel]);
      if (force) m.getSource("bn_line").setData(fc([{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: sh.c } }]));
      const tr = strings(); m.getSource("bn_buses").setData(fc(tr.map((x) => at(x, T)).filter((f) => f != null).map((f) => point(pointAt(sh, f), {}))));
    } else if (force) { m.getSource("bn_line").setData(EMPTY); m.getSource("bn_buses").setData(EMPTY); }
  }

  /* ---------------- time and distance lines of one route ---------------- */
  const strs = {};
  function strings() {
    const id = S.D.routes[S.sel], k = S.day + id; if (strs[k]) return strs[k];
    const all = window.BUNCH_STR && window.BUNCH_STR[S.day]; if (!all) return [];
    return (strs[k] = (all[id] || []).map((p) => {
      const t = [], a = []; let x = 0, y = 0;
      for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; t.push(x / 5); a.push(y / 500); }
      return { t, a };
    }));
  }
  function at(x, T) {
    const n = x.t.length; if (T < x.t[0] || T > x.t[n - 1]) return null;
    let i = 1; while (i < n - 1 && x.t[i] < T) i++;
    const d = x.t[i] - x.t[i - 1]; return x.a[i - 1] + (d > 0 ? ((x.a[i] - x.a[i - 1]) * (T - x.t[i - 1])) / d : 0);
  }
  function canvas(id, h) {
    const cv = $(id); if (!cv) return null;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth; if (!w) return null;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = "11px Arial"; return [g, w];
  }
  function drawStrings() {
    const c = canvas("bn-str", 230); if (!c) return; const [g, w] = c, L = 34, R = w - 6, top = 8, base = 196, W = 180;
    const from = clamp(S.t - W * 0.6, T0, T1 - W), x = (t) => L + ((t - from) / W) * (R - L), y = (f) => base - f * (base - top), km = S.D.km[S.sel];
    g.strokeStyle = "#e6e8ea"; g.fillStyle = "#4a4f55"; g.textBaseline = "middle"; g.textAlign = "right"; g.lineWidth = 1;
    const step = [2, 5, 10, 20].find((s) => km / s <= 5) || 20;
    for (let k = 0; k <= km; k += step) { const v = y(k / km); g.beginPath(); g.moveTo(L, v); g.lineTo(R, v); g.stroke(); g.fillText(k, L - 5, v); }
    g.textAlign = "center"; g.textBaseline = "top";
    for (let t = Math.ceil(from / 30) * 30; t <= from + W; t += 30) { g.beginPath(); g.moveTo(x(t), top); g.lineTo(x(t), base + 4); g.stroke(); if (x(t) > L + 8 && x(t) < R - 12) g.fillText(clock(t), x(t), base + 7); }
    g.save(); g.beginPath(); g.rect(L, top - 3, R - L, base - top + 6); g.clip();
    g.lineJoin = "round"; g.strokeStyle = "#8a8f95"; g.lineWidth = 1.25; const tr = strings();
    tr.forEach((q) => { if (q.t[q.t.length - 1] < from || q.t[0] > from + W) return; g.beginPath(); q.t.forEach((t, i) => (i ? g.lineTo(x(t), y(q.a[i])) : g.moveTo(x(t), y(q.a[i])))); g.stroke(); });
    const X = S.X.X; g.lineWidth = 5; g.lineCap = "round";
    (S.X.byRoute.get(S.sel) || []).forEach((i) => {
      if (!S.on[X.o[i]] || S.X.t0[i] > S.t) return;
      const e = Math.min(1, (S.t - S.X.t0[i]) / Math.max(0.1, X.d[i] / 10)), t1 = S.X.t0[i] + (e * X.d[i]) / 10;
      g.globalAlpha = 0.5; g.strokeStyle = COL[X.o[i]]; g.beginPath(); g.moveTo(x(S.X.t0[i]), y(X.a[i] / 1000)); g.lineTo(x(t1), y((X.a[i] + (X.b[i] - X.a[i]) * e) / 1000)); g.stroke();
    });
    g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x(S.t), top); g.lineTo(x(S.t), base); g.stroke(); g.restore();
    g.fillStyle = "#4a4f55"; g.textAlign = "center"; g.fillText("Time of day. Up the chart: km along the route", (L + R) / 2, base + 21);
  }

  /* ---------------- chart: incidents by quarter hour ---------------- */
  const CH = 172, CL = 34, CB = 128, CT = 10;
  const nice = (v) => [5, 10, 20, 40, 50, 100, 200, 300, 400, 500, 600, 800, 1000].find((s) => s >= v) || Math.ceil(v / 500) * 500;
  function drawChart() {
    const c = canvas("bn-chart", CH); if (!c || !S.D) return; const [g, w] = c, R = w - 6, bw = (R - CL) / NB, end = first(S.t), cur = Math.min(NB - 1, Math.floor((S.t - T0) / BIN));
    const share = S.metric === "share", sh = S.X.X.share, tot = (b) => (S.on[0] ? b[0] : 0) + (S.on[1] ? b[1] : 0);
    const max = share ? Math.max(0.1, Math.ceil(Math.max(...sh) * 20) / 20) : nice(Math.max(1, ...S.X.bins.map(tot)));
    const y = (v) => CB - ((CB - CT) * v) / max;
    g.strokeStyle = "#e6e8ea"; g.fillStyle = "#4a4f55"; g.lineWidth = 1; g.textAlign = "right"; g.textBaseline = "middle";
    for (let k = 0; k <= 2; k++) { const v = (max * k) / 2; g.beginPath(); g.moveTo(CL, y(v) + 0.5); g.lineTo(R, y(v) + 0.5); g.stroke(); g.fillText(share ? `${+(v * 100).toFixed(1)}%` : num(v), CL - 4, y(v)); }
    // counts of the quarter hour under way
    const now = [0, 0]; for (let i = end - 1; i >= 0 && S.X.t0[i] >= T0 + cur * BIN; i--) now[S.X.X.o[i]]++;
    for (let i = 0; i <= cur; i++) {
      const X0 = CL + i * bw, wd = Math.max(1, bw - 1);
      if (share) { if (i < cur || S.t >= T1) { g.fillStyle = "#0b5563"; g.fillRect(X0, y(sh[i]), wd, CB - y(sh[i])); } continue; }
      const b = i < cur || S.t >= T1 ? S.X.bins[i] : now; let v = 0;
      [0, 1].forEach((k) => { if (!S.on[k] || !b[k]) return; g.fillStyle = COL[k]; g.fillRect(X0, y(v + b[k]), wd, y(v) - y(v + b[k])); v += b[k]; });
    }
    if (S.hover != null) { g.fillStyle = "rgba(27,29,31,.08)"; g.fillRect(CL + S.hover * bw, CT, bw, CB - CT); }
    // hours, with a small tick every 15 minutes
    g.strokeStyle = "#8a8f95"; g.fillStyle = "#4a4f55"; g.textAlign = "center"; g.textBaseline = "top";
    for (let i = 0; i <= NB; i++) { const xx = CL + i * bw, hr = i % 4 === 0; g.beginPath(); g.moveTo(xx, CB); g.lineTo(xx, CB + (hr ? 7 : 3)); g.stroke(); if (hr && (i / 4) % 2 === 1) g.fillText(((T0 / 60 + i / 4) % 24), xx, CB + 9); }
    g.fillText("Hour of day (small ticks: 15 minutes)", (CL + R) / 2, CB + 25);
    const xt = CL + ((S.t - T0) / (T1 - T0)) * (R - CL); g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.moveTo(xt, CT - 4); g.lineTo(xt, CB); g.stroke();
  }
  function stats() {
    const X = S.X.X, end = first(S.t); let n = 0, live = 0; const by = new Map();
    for (let i = 0; i < end; i++) { if (!S.on[X.o[i]]) continue; n++; if (S.X.t1[i] >= S.t) live++; by.set(X.r[i], (by.get(X.r[i]) || 0) + 1); }
    return { n, live, top: [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 8) };
  }

  /* ---------------- cards ---------------- */
  // side view of a bus, 960 x 350 units, facing right; the outline is reused as the red halo
  const BODY = "M0 60Q0 12 48 12H880Q918 12 918 50V285Q918 318 890 318H0Z", BLUE = "#2a78d6", TRIM = "#1b57a3", GLASS = "#56607c", FRAME = "#1f2740";
  const BUS = `<defs><g id="bn-bus-art">
      <g fill="${TRIM}"><rect x="212" y="0" width="208" height="16" rx="5"/><rect x="630" y="0" width="64" height="16" rx="5"/><rect x="750" y="0" width="64" height="16" rx="5"/></g>
      <path d="${BODY}" fill="${BLUE}"/><path d="M0 186H780V198H0Z" fill="${TRIM}"/>
      <g fill="${GLASS}" stroke="${FRAME}" stroke-width="12" stroke-linejoin="round"><path d="M38 62H124V156H86L38 88Z"/><path d="M146 62H298V156H146ZM320 62H472V156H320ZM494 62H642V156H494Z"/><path d="M664 62H914V222H858V312H786V178L664 156Z"/><path d="M786 62V178M858 62V222" fill="none"/></g>
      <path d="M918 38H934V52" fill="none" stroke="${BLUE}" stroke-width="9"/><rect x="929" y="50" width="12" height="46" rx="4" fill="${FRAME}"/><rect x="0" y="246" width="12" height="44" fill="#e5484d"/>
      <path d="M132 318A72 72 0 0 1 276 318ZM610 318A72 72 0 0 1 754 318Z" fill="${FRAME}"/>
      ${[204, 682].map((x) => `<circle cx="${x}" cy="302" r="47" fill="#2f364d"/><circle cx="${x}" cy="302" r="20" fill="#9aa3b8"/>`).join("")}</g></defs>`;
  const bus = (x, y, halo) => `<g transform="translate(${x} ${y}) scale(.07)">${halo ? `<g fill="none" stroke="#e5292f" stroke-linejoin="round"><path d="${BODY}" stroke-width="150" opacity=".18"/><path d="${BODY}" stroke-width="95" opacity=".3"/><path d="${BODY}" stroke-width="44" opacity=".85"/></g>` : ""}<use href="#bn-bus-art"/></g>`;
  const DIAGRAM = `<svg class="bn-dia" viewBox="0 0 388 128" role="img" aria-label="Evenly spaced buses above; below, two bunched buses with a red halo, and a long wait before the next one">${BUS}
    <g font-family="Arial" font-size="12" fill="#4a4f55"><text x="0" y="11">As planned: a bus every 12 minutes</text><text x="0" y="75">Bunched: two together, then a long wait</text><text x="149" y="107" text-anchor="middle">long wait</text></g>
    <path d="M0 45H388M0 116H388" stroke="#9aa0a6" stroke-width="2"/><path d="M76 112H222M82 109L76 112L82 115M216 109L222 112L216 115" fill="none" stroke="#4a4f55"/>
    ${[4, 108, 212, 316].map((x) => bus(x, 20)).join("")}${bus(4, 91)}${bus(236, 91, 1)}${bus(314, 91, 1)}</svg>`;
  const SRC = `<p class="note small">Transport Stack GTFS-Realtime bus positions (DTC and cluster buses), saved every 2 minutes, ${DASH.days.range("bunching")}, and bus timetable v32.</p>`;
  function cardIntro() {
    S.phase = "intro"; S.sel = null;
    DASH.showCard(`<h2>Bus bunching</h2>
      <p>Watch where Delhi's buses bunch through a day. A dot appears wherever two buses of one route run less than a quarter of the planned gap apart for at least 2 km, and a chart counts them every 15 minutes. You can pause, speed up and switch days.</p>
      ${DIAGRAM}${SRC}
      <button type="button" class="sm-run" data-act="run">Run simulation</button>`);
  }
  const seg = (attr, list, cur, label) => `<div class="seg sm-seg" role="group" aria-label="${label}">${list.map(([k, t]) => `<button type="button" data-${attr}="${k}" aria-pressed="${String(k) === String(cur)}"${DASH.tip(TIP[k])}>${t}</button>`).join("")}</div>`;
  const controls = () => `${DASH.days.bar("bunching", S.day)}
      <div class="sm-clock"><span id="bn-time">${clock(S.t)}</span><span class="sm-dayname">${esc(DASH.days.full(S.day))}</span><button type="button" class="sm-play" id="bn-play" data-act="play"></button></div>
      <input type="range" id="bn-slider" class="sm-slider bn-slider" min="${T0}" max="${T1}" step="1" value="${Math.round(S.t)}" aria-label="Time of day">
      <div class="sm-speed"><div class="seg" role="group" aria-label="Speed">${SPEEDS.map((s) => `<button type="button" data-speed="${s}" aria-pressed="${s === S.speed}"${DASH.tip(`One second is ${s * BASE} minutes of the day`)}>${s}×<small>${s * BASE} min/s</small></button>`).join("")}</div></div>`;
  function cardRun() {
    S.sel = null; S.phase = "run";
    DASH.showCard(`<h2>Bus bunching</h2>${controls()}
      <div class="bn-head"><h3 class="sm-h">Across Delhi, every 15 minutes</h3>${seg("metric", [["n", "Incidents"], ["share", "Share of gaps"]], S.metric, "What the chart shows")}</div>
      <p class="note small bn-keyline">Rule: ${RULE[S.rule]}${DASH.ib(RULE_TERM[S.rule])}</p>
      <p class="note small bn-keyline" id="bn-key"></p>
      <div class="bn-plot"><canvas id="bn-chart" height="${CH}" role="img" aria-label="Bus bunching across Delhi by quarter hour"></canvas><div class="bn-tip" id="bn-tip" hidden></div></div>
      <p class="note sm-stats" id="bn-stats"></p>
      <h3 class="sm-h">Routes with most incidents so far</h3>
      <ul class="sm-list bn-list" id="bn-list"></ul>
      <details class="bn-table"><summary>Numbers by hour, whole day</summary><table class="cov-table"><thead><tr><th>Hour</th><th>${KIND[0]}</th><th>${KIND[1]}</th></tr></thead><tbody>${Array.from({ length: NB / 4 }, (_, h) => { const s = [0, 1].map((k) => S.X.bins.slice(h * 4, h * 4 + 4).reduce((a, b) => a + b[k], 0)); return `<tr><td>${clock(T0 + h * 60)}</td><td>${num(s[0])}</td><td>${num(s[1])}</td></tr>`; }).join("")}</tbody></table></details>
      ${SRC}`);
    listKey = ""; paint(true);
  }
  function cardRoute() {
    const id = S.D.routes[S.sel], X = S.X.X, L = S.X.byRoute.get(S.sel) || [], med = (v) => { v = [...v].sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
    const H = med(L.map((i) => X.H[i] / 10)), big = Math.max(0, ...L.map((i) => X.n[i])), g = med(L.map((i) => X.g[i] / 10));
    DASH.showCard(`<h2>Route ${esc(nameOf(id))}</h2><p class="note sm-desc">${esc(descOf(id))}</p>${controls()}
      <h3 class="sm-h">Every bus on this route${DASH.ib("Each grey line is one bus: left to right is time, bottom to top is the way along the route. Evenly spaced lines are regular service. Where two lines meet, the buses run together: that stretch is drawn thick, in the colour of the dot on the map. A wide blank after it is the long wait that follows.")}</h3>
      <canvas id="bn-str" class="bn-str" height="230" role="img" aria-label="Time and distance chart of every bus on the route"></canvas><p class="note small" id="bn-nostr"></p>
      ${DASH.dl([["Incidents so far", `<span id="bn-rn"></span> of ${num(L.length)} in the day`, "Pairs of buses on this route and direction that ran bunched for at least 2 km."],
        H != null && ["Planned gap, typical", `${Math.round(H)} min`, "Middle planned gap between buses at the times this route was bunched, from the timetable."],
        g != null && ["Gap while bunched, typical", mins(g), "Middle of the real gaps between the bunched buses."],
        big > 0 && ["Most buses in one bunch", big, "Buses linked one behind the other, each bunched with the next at the same time."]])}`);
    script(`data/bunching/str_${S.day}.js`).then(() => {
      if (S.sel == null || !$("bn-str")) return; const none = !strings().length;
      $("bn-str").hidden = none; $("bn-nostr").textContent = none ? "Lines are kept only for routes with 5 or more incidents in the day." : ""; drawMap(true); drawStrings();
    }).catch(() => { const e = $("bn-nostr"); if (e) e.textContent = "The chart's data could not be loaded."; });
    paint(true);
  }
  let listKey = "", lastCard = 0;
  function paint(all) {
    const tm = $("bn-time"); if (!tm || !S.D) return;
    tm.textContent = clock(S.t); if (!S.scrub) $("bn-slider").value = Math.round(S.t);
    const p = $("bn-play"); p.textContent = S.t >= T1 ? "Play again" : S.playing ? "Pause ❚❚" : S.started ? "Continue ▶" : "Start ▶"; p.classList.toggle("on", S.playing);
    if (S.sel != null) { drawStrings(); const L = S.X.byRoute.get(S.sel) || []; $("bn-rn").textContent = num(L.filter((i) => S.X.t0[i] <= S.t).length); return; }
    drawChart(); const s = stats(), X = S.X.X;
    $("bn-stats").innerHTML = `<b>${num(s.n)}</b> incidents up to ${clock(S.t)}; <b>${num(s.live)}</b> pairs bunched now.`;
    const el0 = $("bn-key"), what = S.metric + S.on; if (all && el0.dataset.k !== what) {
      while (el0.nextElementSibling.matches(".it-block")) el0.nextElementSibling.remove();
      el0.dataset.k = what; el0.innerHTML = S.metric === "share" ? `Share of the gaps between buses, measured along the routes, that break the rule, where a bus is planned at least every 20 minutes. It allows for how many buses are running. Whole day: <b>${(X.all * 100).toFixed(1)}%</b>.`
        : [0, 1].filter((k) => S.on[k]).map((k) => `<span class="bn-k"><i style="background:${COL[k]}"></i>${KIND[k]}${DASH.ib(KIND_TERM[k])}</span>`).join("");
    }
    const key = s.top.map((q) => q.join(":")).join(); const el = $("bn-list");
    if (key !== listKey && !el.matches(":hover")) {
      listKey = key; el.innerHTML = s.top.length ? s.top.map(([r, n]) => `<li><button type="button" data-route="${r}"><b>${esc(nameOf(S.D.routes[r]))}</b><span>${esc(descOf(S.D.routes[r]))}</span><em>${num(n)}</em></button></li>`).join("") : `<li class="note">None yet.</li>`;
    }
  }

  /* ---------------- running ---------------- */
  function setTime(T, live) {
    S.t = T; drawMap(!live); const n = performance.now();
    if (!live || n - lastCard > 120) { lastCard = n; paint(!live); }
  }
  function frame(ts) {
    S.raf = 0; if (!S.playing || DASH.current !== "bunching") return;
    const dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0; S.last = ts;
    setTime(Math.min(T1, S.t + dt * BASE * S.speed), true);
    if (S.t >= T1) { pause(); return; }
    S.raf = requestAnimationFrame(frame);
  }
  function play() {
    if (!S.D) return; if (S.t >= T1) S.t = T0;
    S.playing = true; S.started = true; S.last = 0; paint(true); if (!S.raf && !S.manual) S.raf = requestAnimationFrame(frame);
  }
  function pause() { S.playing = false; if (S.raf) cancelAnimationFrame(S.raf); S.raf = 0; if (S.D) paint(true); }
  let asked = 0;
  async function startDay(key, run) {
    const me = ++asked, id = S.sel != null ? S.D.routes[S.sel] : null; let D;
    if (S.playing) pause();
    try { D = await load(key); } catch (e) { if (me === asked) DASH.showCard(`<h2>Could not load the day</h2><p>${esc(e.message)}. Check the connection, then try again.</p><button type="button" class="sm-run" data-act="run">Try again</button>`); return; }
    if (me !== asked || DASH.current !== "bunching") return;
    S.day = key; S.D = D; S.phase = "run"; index(); DASH.setSearch(searchItems());
    const r = id == null ? -1 : D.routes.indexOf(id);                 // an open route stays open on the new day
    if (r >= 0) { S.sel = r; cardRoute(); } else cardRun();
    drawMap(true); if (run) play();
  }
  function pick(r) {
    if (S.sel != null) { S.sel = r; cardRoute(); }
    else DASH.sub(() => { S.sel = null; cardRun(); drawMap(true); DASH.resetView(); }, () => { S.sel = r; cardRoute(); });
    $("card").scrollTop = 0; drawMap(true);
    const b = new maplibregl.LngLatBounds(); line(S.D.routes[r]).c.forEach((c) => b.extend(c));
    DASH.map.fitBounds(b, { padding: DASH.pad(), maxZoom: 13.5, duration: 600 });
  }
  function searchItems() {
    return [...S.X.byRoute].map(([r, l]) => ({ group: `Routes with bunching on ${DASH.days.full(S.day)}`, label: nameOf(S.D.routes[r]), sub: `${l.length} incident${l.length === 1 ? "" : "s"}, ${descOf(S.D.routes[r])}`, go: () => pick(r) }))
      .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  }
  const press = (attr, v, root) => root.querySelectorAll(`[data-${attr}]`).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset[attr] === String(v))));

  /* ---------------- side panel ---------------- */
  const row = (sw, t) => `<div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default"><span class="bn-sw">${sw}</span><span>${t}</span></div>`;
  const dot = (r, c) => `<i style="width:${r * 2}px;height:${r * 2}px;background:${c}"></i>`;
  const TAB = {
    id: "bunching",
    question: "Where and when do buses of the same route run bunched together?",
    searchLabel: "Find a bus route", searchHint: "Type a route number, for example 534",
    toolsHtml: () => seg("view", [["now", "Bunched now"], ["sum", "Bunching heatmap"]], S.view, "Map") + seg("rule", Object.entries(RULE), S.rule, "Rule for bunching"),
    legendHtml: () => `<div class="lg-group"><div class="lg-head"><span class="lg-name" style="font-weight:700">Bunched buses</span><span></span><button type="button" class="lg-exp" aria-expanded="true" aria-label="Show or hide the key">▾</button></div>
      <div class="lg-items" style="padding-left:var(--s2)"><div class="lg-sub">How it began (tick to show)</div>
      ${KIND.map((k, i) => `<label class="lg-row"><input type="checkbox" data-kind="${i}"${S.on[i] ? " checked" : ""}><span class="bn-sw">${dot(6, COL[i])}</span><span>${k}${DASH.ib(KIND_TERM[i])}</span></label>`).join("")}
      <div class="lg-sub">Buses in the bunch</div>${row(dot(5, "#8a8f95"), "2")}${row(dot(7, "#8a8f95"), "3")}${row(dot(9.5, "#8a8f95"), "4 or more")}
      <div class="lg-sub">When a route is open</div>${row(dot(4, INK), "Every bus on that route")}
      <div class="lg-sub">Bunching heatmap</div><div class="bn-ramp" aria-hidden="true"></div><div class="lg-note">Darker: more incidents near here, from 5 am up to the time on the clock.</div>
      <div class="lg-note">A dot moves with the buses, then fades once they separate.</div></div></div>`,
    how: `<ol><li>Press <b>Run simulation</b>. The clock runs from 5 am to midnight, 2 minutes a second at 1× and up to 20 at 10×, as in <a href="#actual">Bus schedule vs reality</a>.</li>
      <li>A dot rings where two buses of a route become bunched, travels with them, and fades when they separate. A larger dot is a longer bunch.</li>
      <li>The chart counts new incidents every 15 minutes. Point at a column for its numbers, or click it to jump there. <b>Share of gaps</b> allows for how many buses are running.</li>
      <li>The buttons at the top of the card hold the last week, date by date. <b>Older</b> opens earlier days.</li>
      <li>Click a dot or a route in the list to see all its buses on the map and on a time and distance chart.</li>
      <li><b>Bunching heatmap</b> shows where incidents add up through the day. The buttons beside it change the rule.</li></ol>
      <p><b>What the labels mean</b></p><dl class="bn-terms">${[...Object.keys(RULE).map((k) => [RULE[k], RULE_TERM[k]]), ...KIND.map((k, i) => [k, KIND_TERM[i]])].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`,
    method: `<p><b>The gap.</b> At any point on a route, the gap (headway) is the time between one bus passing and the next: <i>h = t(n) − t(n−1)</i>. There is no single agreed limit for bunching. We follow Moreira-Matias and others, and the New York City Comptroller: bunched when <i>h &lt; H ÷ 4</i>, where <i>H</i> is the planned gap. The second rule, a flat 2 minutes, is the one Feng and Figliozzi used in Portland.</p>
      <p><b>A jam alone does not count.</b> The gap is in minutes, not metres. Two buses crawling nose to tail in a jam count only if they also pass each point within minutes of each other.</p>
      <p><b>Counting.</b> Each run is placed on its route's line, and its passing time is read at check points 250 m apart. Buses are sorted by time at each point. One <b>incident</b> is one pair of neighbouring buses, same route and direction, that stays bunched for at least 2 km. A pair is counted once per run, in the quarter hour it began, even if it parts and meets again. Three buses together make two incidents.</p>
      <p><b>Left out:</b> hours when a route is planned less often than every 20 minutes, and depot runs.</p>
      <p><b>Why it happens in Delhi.</b> We tested the usual reasons on Sunday 20 and Tuesday 22 December 2026:</p>
      <ul><li><b>Uneven starts matter.</b> More than four in ten incidents started bunched. On long routes about 10% of gaps are bunched in the first kilometre and 17% by the 14th. Overall, 16% are bunched; buses arriving purely at random would give about 15%.</li>
      <li><b>Traffic matters.</b> Over the next 2 km, an ordinary gap turns into bunching 4% to 5% of the time on clear roads, and 10% to 11% of the time where the trip takes over twice as long.</li>
      <li><b>Crowded late buses are unproven here.</b> In the textbook account a late bus finds more people waiting, spends longer at stops and falls further behind (Newell and Potts; Daganzo). We found no sign that short gaps keep shrinking, but there are no passenger counts to test it properly.</li></ul>`,
    assumptions: `<ul><li>The planned gap is the average gap in timetable v32 within an hour either side. The timetable is the same on all days.</li><li>A bus moves at an even speed between two saved positions.</li><li>If a bus gets a new trip number part way along a route and carries on within 20 minutes, it is the same run.</li><li>The first and last 500 m of a route are left out, as buses wait there together by design.</li><li>Up and Down are separate routes, and each route is measured on its main line.</li></ul>`,
    limitations: `<ul><li>Positions are about 2 minutes apart. When known positions were hidden and re-estimated across a hole of this length, half were within 10 seconds and nine in ten within about 33 seconds. Very short gaps are therefore rough, above all on routes planned every 6 minutes or less.</li>
      <li>Not every bus can be tracked or placed on a route. A missing bus hides its bunching, and can also make the gap beside it look longer.</li>
      <li>Different routes that run together on one road are not counted, even where passengers can use either.</li>
      <li>Only a few days so far: not yet a pattern. Friday 18 Dec is left out, as 22% of its snapshots are missing.</li>
      <li>The reasons are tested across the city. The map cannot say what caused any one incident.</li></ul>`,
    sources: `<ul><li>Bus positions: Transport Stack GTFS-Realtime feed of Delhi buses (DTC and cluster), GNCTD, saved every 2 minutes. Only results along each route are published here, not the positions themselves.</li><li>Planned gaps and route lines: Transport Stack bus GTFS (v32).</li>
      <li>Rule and theory: <a href="https://www.researchgate.net/publication/265595729_An_Incremental_Probabilistic_Model_to_Predict_Bus_Bunching_in_Real-Time" target="_blank" rel="noopener">Moreira-Matias and others (2014)</a>; <a href="https://comptroller.nyc.gov/reports/life-in-the-slow-lane" target="_blank" rel="noopener">New York City Comptroller, Life in the Slow Lane</a>; <a href="https://core.ac.uk/download/84827068.pdf" target="_blank" rel="noopener">Feng and Figliozzi, Portland bus data</a>; Newell and Potts (1964); <a href="https://ideas.repec.org/a/eee/transb/v43y2009i10p913-921.html" target="_blank" rel="noopener">Daganzo (2009)</a>; <a href="https://www.ocf.berkeley.edu/~xuanyg/doc/Xuan_Argote_Daganzo_2011_TR-B.pdf" target="_blank" rel="noopener">Xuan, Argote and Daganzo (2011)</a>.</li>
      <li>Bunching in Delhi: <a href="https://trid.trb.org/View/2113384" target="_blank" rel="noopener">a study of route 78 Down</a>, where regulated dispatch and slack time at trouble spots reduced it.</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors.</li></ul><p class="note">Prepared December 2026.</p>`,

    onDay(d) { if (d !== S.day) startDay(d, S.playing); },
    onCardClose() { if (S.playing) pause(); },
    onClear() { if (S.phase === "intro") cardIntro(); else { S.sel = null; cardRun(); drawMap(true); } },
    onShow() { cardIntro(); },
    onLeave() {
      if (S.playing) pause(); asked++; heatAt = -1;      // a day still loading is dropped
      Object.assign(S, { phase: "intro", day: DASH.days.latest("bunching"), D: null, X: null, t: T0, rule: "quarter", view: "now", metric: "n", on: [true, true], sel: null, started: false, hover: null });
      ["bn_heat", "bn_line", "bn_buses", "bn_dots"].forEach((s) => DASH.map.getSource(s).setData(EMPTY)); DASH.setSearch([]);
    },

    init(map) {
      ["bn_heat", "bn_line", "bn_buses", "bn_dots"].forEach((s) => map.addSource(s, { type: "geojson", data: EMPTY }));
      const z = (r) => ["interpolate", ["linear"], ["zoom"], 9, ["*", 0.75, r], 11, r, 15, ["*", 1.8, r]];
      const size = ["match", ["get", "s"], 2, 5, 3, 7, 9.5], col = ["match", ["get", "k"], 0, ROAD, EARLY];
      map.addLayer({ id: "bn-heat", type: "heatmap", source: "bn_heat", paint: { "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 9, 7, 11, 16, 14, 60], "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 9, 0.05, 11, 0.07, 14, 0.2], "heatmap-opacity": 0.85,
        "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(253,232,220,0)", 0.08, "#fbd9c5", 0.3, "#f3a27c", 0.6, "#e0662f", 1, "#8a2f0b"] } });
      map.addLayer({ id: "bn-case", type: "line", source: "bn_line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 7 } });
      map.addLayer({ id: "bn-line", type: "line", source: "bn_line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#8a8f95", "line-width": 3.5 } });
      map.addLayer({ id: "bn-ring", type: "circle", source: "bn_dots", filter: ["<", ["get", "p"], 1], paint: { "circle-radius": z(["+", size, ["*", 16, ["get", "p"]]]), "circle-opacity": 0, "circle-stroke-color": col, "circle-stroke-width": 2, "circle-stroke-opacity": ["-", 1, ["get", "p"]] } });
      map.addLayer({ id: "bn-dot", type: "circle", source: "bn_dots", layout: { "circle-sort-key": ["get", "o"] }, paint: { "circle-radius": z(size), "circle-color": col, "circle-opacity": ["*", 0.88, ["get", "o"]], "circle-stroke-color": "#fff", "circle-stroke-width": 1.25, "circle-stroke-opacity": ["get", "o"] } });
      map.addLayer({ id: "bn-bus", type: "circle", source: "bn_buses", paint: { "circle-radius": 4, "circle-color": INK, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
      DASH.hover(["bn-dot"], (f) => { const X = S.X.X, i = f.properties.i; return `${nameOf(S.D.routes[X.r[i]])}: ${X.n[i]} buses together, ${mins(X.g[i] / 10)} apart, planned every ${Math.round(X.H[i] / 10)} min`; });
      DASH.click(["bn-dot"], (f) => pick(S.X.X.r[f.properties.i]));

      const here = () => DASH.current === "bunching", card = $("card-body");
      card.addEventListener("click", (e) => {
        if (!here()) return; const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
        if (d.act === "run") startDay(S.day, true);
        else if (d.act === "play") (S.playing ? pause() : play());
        else if (d.speed) { S.speed = +d.speed; press("speed", S.speed, card); }
        else if (d.metric) { S.metric = d.metric; press("metric", S.metric, card); paint(true); }
        else if (d.route) pick(+d.route);
      });
      card.addEventListener("input", (e) => { if (!here() || e.target.id !== "bn-slider") return; S.scrub = true; if (S.playing) pause(); S.started = true; setTime(+e.target.value); });
      card.addEventListener("change", (e) => { if (here() && e.target.id === "bn-slider") { S.scrub = false; paint(true); } });
      // chart: point at a column for its numbers, click to go there
      const bin = (e) => { const r = e.target.getBoundingClientRect(); const i = Math.floor(((e.clientX - r.left - CL) / (r.width - 6 - CL)) * NB); return i >= 0 && i < NB ? i : null; };
      card.addEventListener("mousemove", (e) => {
        if (!here()) return; const tip = $("bn-tip"); if (!tip) return;
        const i = e.target.id === "bn-chart" ? bin(e) : null; if (i === S.hover && i == null) return;
        S.hover = i; tip.hidden = i == null; drawChart(); if (i == null) return;
        const past = T0 + i * BIN < S.t, done = T0 + (i + 1) * BIN <= S.t, b = S.X.bins[i], T = `<b>${clock(T0 + i * BIN)} to ${clock(T0 + (i + 1) * BIN)}</b>`;
        tip.innerHTML = !past ? `${T}<br>Not reached yet. Click to go there.` : !done ? `${T}<br>Still counting.` : S.metric === "share" ? `${T}<br>${(S.X.X.share[i] * 100).toFixed(1)}% of gaps` : `${T}${[0, 1].filter((k) => S.on[k]).map((k) => `<br>${KIND[k]}: ${num(b[k])}`).join("")}`;
        const r = e.target.getBoundingClientRect(), x = e.clientX - r.left; tip.style.left = clamp(x, 100, r.width - 100) + "px";
      });
      card.addEventListener("mouseleave", () => { if (S.hover != null) { S.hover = null; const t = $("bn-tip"); if (t) t.hidden = true; drawChart(); } });
      card.addEventListener("mouseup", (e) => { if (!here() || e.target.id !== "bn-chart") return; const i = bin(e); if (i != null) { S.started = true; setTime(T0 + i * BIN); } });
      $("map-tools").addEventListener("click", (e) => {
        if (!here()) return; const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.view) { S.view = b.dataset.view; press("view", S.view, $("map-tools")); }
        if (b.dataset.rule && b.dataset.rule !== S.rule) { S.rule = b.dataset.rule; press("rule", S.rule, $("map-tools")); if (S.D) { index(); DASH.setSearch(searchItems()); if (S.sel != null) cardRoute(); else if (S.phase === "run") cardRun(); } }
        drawMap(true);
      });
      $("box-legend").addEventListener("change", (e) => { if (!here() || e.target.dataset.kind == null) return; S.on[+e.target.dataset.kind] = e.target.checked; drawMap(true); if (S.D) paint(true); });
      window.addEventListener("resize", () => here() && S.D && paint(true));
      DASH.setSearch([]);
    },
  };
  const box = $("search-box");
  if (box) box.addEventListener("focus", () => { if (DASH.current === "bunching" && !S.D) load(S.day).then((D) => { if (S.D || DASH.current !== "bunching") return; S.D = D; index(); DASH.setSearch(searchItems()); cardRun(); drawMap(true); }).catch(() => {}); });
  // for filming: step the day by hand
  DASH.bunch = { manual(on) { S.manual = on; if (on && S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } }, step(s) { if (S.playing) setTime(Math.min(T1, S.t + s * BASE * S.speed), true); }, go(T) { S.started = true; setTime(T); }, get t() { return S.t; } };
  DASH.register(TAB);
})();
