/* Section: Schedule against actual. A day of buses run in the browser against their timetable.
   Data: data/sim/sim_<day>.js, loaded when a day is picked (built by scripts/dashboard/15_sim_decode.py,
   16_sim_trips.py and 17_sim_pack.py from the 2-minute GTFS-Realtime snapshots and the Transport Stack bus timetable v32).
   Ten trips are drawn at a time; the column chart counts every usable trip in the city. */
(function () {
  "use strict";
  const { esc } = DASH;
  const $ = (id) => document.getElementById(id);

  const DAYS = [
    { key: "fri", name: "Weekday", sub: "Friday 18 Dec 2026", more: "More weekdays will be added", file: "data/sim/sim_fri.js" },
    { key: "sat", name: "Weekend (Saturday)", sub: "Saturday 19 Dec 2026", file: "data/sim/sim_sat.js" },
    { key: "sun", name: "Weekend (Sunday)", sub: "Sunday 20 Dec 2026", file: "data/sim/sim_sun.js" },
  ];
  const T0 = 5 * 60, T1 = 24 * 60;          // the day runs 5 am to midnight (minutes after midnight)
  const BASE = 2;                           // simulated minutes per real second at 1x
  const SPEEDS = [1, 2, 5, 10];
  const GREY_M = 1, HOLD_M = 2, FADE_M = 3; // a finished line turns grey, waits, then fades (simulated minutes)
  const LOW = -30, HIGH = 60;               // chart range; the end columns hold everything beyond
  // Same classes and colours as the 2025 timelapse videos
  const CLASSES = [[5, "#1a9850", "Up to 5 (or ahead)"], [10, "#78b83c", "5 to 10"], [15, "#ecbe14", "10 to 15"],
    [20, "#f98e3c", "15 to 20"], [30, "#e0402c", "20 to 30"], [1e9, "#8f0d1f", "More than 30"]];
  const PLAN = "#263454", DONE = "#a8aaae";

  const S = { phase: "intro", day: null, data: null, t: T0, playing: false, speed: 1, sel: null, ask: null, last: 0, raf: 0, scrub: false };
  const loaded = {};

  /* ---------------- small helpers ---------------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function interp(x, xs, ys) {
    const n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    const d = xs[hi] - xs[lo];
    return d > 0 ? ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / d : ys[hi];
  }
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function mix(a, b, w) {
    const A = hex(a), B = hex(b);
    return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * w).toString(16).padStart(2, "0")).join("");
  }
  const colourOf = (d) => CLASSES.find((c) => d < c[0])[1];
  function clock(m) {
    m = Math.round(m); const h = Math.floor(m / 60) % 24, mi = m % 60;
    return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
  }
  const routeName = (r) => String(r).replace(/(UP|DOWN)$/i, (x) => " " + x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()).trim();
  const late = (d) => (Math.round(d) === 0 ? "on time" : Math.round(d) > 0 ? `${Math.round(d)} min behind` : `${-Math.round(d)} min ahead`);
  const signed = (d) => (Math.round(d) > 0 ? "+" : "") + Math.round(d) + " min";
  const dayOf = (k) => DAYS.find((d) => d.key === k);

  // point and part of a route at a share of its length
  function pointAt(sh, fr) {
    const f = sh.f, c = sh.c;
    if (fr <= 0) return c[0];
    if (fr >= 1) return c[c.length - 1];
    let lo = 0, hi = f.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m] <= fr) lo = m; else hi = m; }
    const w = f[hi] > f[lo] ? (fr - f[lo]) / (f[hi] - f[lo]) : 0;
    return [c[lo][0] + (c[hi][0] - c[lo][0]) * w, c[lo][1] + (c[hi][1] - c[lo][1]) * w];
  }
  function part(sh, f0, f1) {
    if (f1 - f0 < 1e-4) return null;
    const out = [pointAt(sh, f0)];
    for (let i = 0; i < sh.f.length; i++) if (sh.f[i] > f0 && sh.f[i] < f1) out.push(sh.c[i]);
    out.push(pointAt(sh, f1));
    return out;
  }

  /* ---------------- data ---------------- */
  function load(key) {
    if (loaded[key]) return loaded[key];
    loaded[key] = new Promise((ok, fail) => {
      if (window.SIM && window.SIM[key]) { ok(prep(window.SIM[key])); return; }
      const s = document.createElement("script");
      s.src = dayOf(key).file;
      s.onload = () => ok(prep(window.SIM[key]));
      s.onerror = () => { delete loaded[key]; fail(new Error("Could not load " + s.src)); };
      document.head.appendChild(s);
    });
    return loaded[key];
  }
  function prep(D) {
    if (D._ready) return D;
    D.trips.forEach((x, i) => {
      x.i = i; x.t0 = x.t[0]; x.t1 = x.t[x.t.length - 1]; x.sh = D.shapes[x.s];
      x.a0 = x.a[0]; x.aEnd = x.a[x.a.length - 1];
      // timetable pace, share of the route per minute
      x.vs = (x.sa[x.sa.length - 1] - x.sa[0]) / Math.max(1, x.st[x.st.length - 1] - x.st[0]);
    });
    D.n = D.end.length;
    D._ready = true;
    return D;
  }

  /* ---------------- state of one trip at time T ---------------- */
  function stateOf(x, T) {
    const tt = Math.min(T, x.t1);
    const fr = interp(tt, x.t, x.a);           // real share of the route covered
    const stEnd = x.st[x.st.length - 1];
    // where the timetable says the bus should be; past the last point seen, it carries on at its own pace
    const fs = T > stEnd ? Math.min(1, x.sa[x.sa.length - 1] + (T - stEnd) * x.vs) : interp(T, x.st, x.sa);
    const delay = tt - interp(fr, x.sa, x.st); // minutes behind the timetable at the real position
    const over = T - x.t1;
    const grey = over > 0 ? clamp(over / GREY_M, 0, 1) : 0;
    const fade = over > 0 ? clamp((over - GREY_M - HOLD_M) / FADE_M, 0, 1) : 0;
    return { fr, fs, fsMap: Math.min(fs, x.sa[x.sa.length - 1]), delay, grey, fade, done: over > 0, stEnd };
  }
  const onMap = (T) => S.data.trips.filter((x) => x.t0 <= T && T < x.t1 + GREY_M + HOLD_M + FADE_M);

  /* ---------------- map ---------------- */
  const EMPTY = { type: "FeatureCollection", features: [] };
  function features(T, only) {
    const L = [], P = [];
    const list = onMap(T).filter((x) => only == null || x.i === only);
    const dim = S.sel != null && only == null;
    list.forEach((x) => {
      if (dim && x.i === S.sel) return;
      const s = stateOf(x, T);
      if (only != null) { s.grey = 0; s.fade = 0; }   // the picked route keeps its colour, even after it ended
      let real = mix(colourOf(s.delay), DONE, s.grey), plan = mix(PLAN, DONE, s.grey), op = 1 - s.fade;
      if (dim) { real = mix(real, "#d6d7d9", 0.65); plan = mix(plan, "#d6d7d9", 0.65); op *= 0.55; }
      const lp = part(x.sh, x.a0, Math.max(s.done ? x.aEnd : s.fsMap, x.a0)), lr = part(x.sh, x.a0, s.fr);
      if (lp) L.push({ type: "Feature", properties: { i: x.i, k: 0, c: plan, o: op, w: 4 }, geometry: { type: "LineString", coordinates: lp } });
      if (lr) L.push({ type: "Feature", properties: { i: x.i, k: 1, c: real, o: op, w: 6 }, geometry: { type: "LineString", coordinates: lr } });
      if (!s.done || s.grey < 1) {
        P.push({ type: "Feature", properties: { i: x.i, c: real, o: op * (1 - s.grey), lbl: dim ? "" : `${routeName(x.r)}  ${signed(s.delay)}`, plan: 0 },
          geometry: { type: "Point", coordinates: pointAt(x.sh, s.fr) } });
        if (s.fsMap > s.fr + 0.002 && !s.done) P.push({ type: "Feature", properties: { i: x.i, c: plan, o: op, lbl: "", plan: 1 }, geometry: { type: "Point", coordinates: pointAt(x.sh, s.fsMap) } });
      }
    });
    return [{ type: "FeatureCollection", features: L }, { type: "FeatureCollection", features: P }];
  }
  function drawMap() {
    const m = DASH.map; if (!m.getSource("sm_lines") || !S.data) return;
    const [l, p] = features(S.t);
    m.getSource("sm_lines").setData(l); m.getSource("sm_heads").setData(p);
    if (S.sel != null) {
      const [sl, sp] = features(S.t, S.sel);
      m.getSource("sm_sel_lines").setData(sl); m.getSource("sm_sel_heads").setData(sp);
    } else { m.getSource("sm_sel_lines").setData(EMPTY); m.getSource("sm_sel_heads").setData(EMPTY); }
  }
  function clearMap() {
    const m = DASH.map; if (!m.getSource("sm_lines")) return;
    ["sm_lines", "sm_heads", "sm_sel_lines", "sm_sel_heads"].forEach((s) => m.getSource(s).setData(EMPTY));
  }

  /* ---------------- column chart: every trip that has ended by the clock ---------------- */
  const H = { counts: new Array(HIGH - LOW + 1).fill(0), ptr: 0, key: null };
  function histTo(T) {
    const D = S.data;
    if (H.key !== D.key) { H.counts.fill(0); H.ptr = 0; H.key = D.key; }
    const bin = (d) => clamp(d, LOW, HIGH) - LOW;
    while (H.ptr < D.n && D.end[H.ptr] <= T) { H.counts[bin(D.delay[H.ptr])]++; H.ptr++; }
    while (H.ptr > 0 && D.end[H.ptr - 1] > T) { H.ptr--; H.counts[bin(D.delay[H.ptr])]--; }
  }
  function niceMax(v) {
    const steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
    return steps.find((s) => s >= v) || Math.ceil(v / 1000) * 1000;
  }
  function drawChart() {
    const cv = $("sm-chart"); if (!cv || !S.data) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, Ht = 196;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Ht * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Ht);
    const left = 34, right = W - 6, top = 8, base = 120, nb = HIGH - LOW + 1, cw = (right - left) / nb;
    const x = (v) => left + (clamp(v, LOW, HIGH) - LOW) * cw;
    const max = niceMax(Math.max(...H.counts, 1));
    g.font = "11px Arial"; g.fillStyle = "#6b7177"; g.strokeStyle = "#e6e8ea"; g.lineWidth = 1;
    // grid and y labels
    for (let k = 0; k <= 2; k++) {
      const v = (max * k) / 2, y = base - ((base - top) * k) / 2;
      g.beginPath(); g.moveTo(left, y + 0.5); g.lineTo(right, y + 0.5); g.stroke();
      g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(v.toLocaleString("en-IN"), left - 4, y);
    }
    // columns with no gaps between them
    H.counts.forEach((n, i) => {
      if (!n) return;
      const v = i + LOW, h = ((base - top) * n) / max;
      g.fillStyle = colourOf(v); g.fillRect(x(v), base - h, cw + 0.6, h);
    });
    // zero line and x labels
    g.strokeStyle = "#1b1d1f"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x(0) + 0.5, top); g.lineTo(x(0) + 0.5, base + 4); g.stroke();
    g.fillStyle = "#4a4f55"; g.textBaseline = "top";
    [[LOW, "≤ −30"], [-15, "−15"], [0, "0"], [15, "15"], [30, "30"], [45, "45"], [HIGH, "≥ 60"]].forEach(([v, s]) => {
      g.textAlign = v === LOW ? "left" : v === HIGH ? "right" : "center";
      g.fillText(s, v === LOW ? left : v === HIGH ? right : x(v) + cw / 2, base + 6);
    });
    g.textAlign = "center"; g.fillText("Minutes behind the timetable at the end of the trip", (left + right) / 2, base + 22);
    // triangles: the trips drawn on the map, as they finish; a number means that many ended near that delay
    const ended = S.data.trips.filter((t) => t.t1 <= S.t);
    const BIN = 4, groups = new Map();
    ended.forEach((t) => { const b = Math.floor((clamp(t.d, LOW, HIGH - 0.01) - LOW) / BIN); const gg = groups.get(b) || { n: 0, s: 0, newest: -1e9 }; gg.n++; gg.s += clamp(t.d, LOW, HIGH); gg.newest = Math.max(gg.newest, t.t1); groups.set(b, gg); });
    const ty = base + 42;
    groups.forEach((gg) => {
      const cx = x(gg.s / gg.n) + cw / 2, fresh = clamp(1 - (S.t - gg.newest) / 4, 0, 1), r = 6 + 4 * fresh;
      g.fillStyle = colourOf(gg.s / gg.n); g.strokeStyle = "#1b1d1f"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx, ty - 2); g.lineTo(cx - r * 0.8, ty + r * 1.2); g.lineTo(cx + r * 0.8, ty + r * 1.2); g.closePath(); g.fill(); g.stroke();
      if (gg.n > 1) { g.fillStyle = "#1b1d1f"; g.font = "bold 10px Arial"; g.textBaseline = "top"; g.fillText(String(gg.n), cx, ty + r * 1.2 + 2); g.font = "11px Arial"; }
    });
  }
  function stats() {
    const n = H.ptr; if (!n) return "No trip has ended yet.";
    let below = 0, over10 = 0, half = n / 2, run = 0, med = null;
    H.counts.forEach((c, i) => {
      const v = i + LOW;
      if (v < 0) below += c; if (v > 10) over10 += c;
      if (med == null && run + c >= half) med = v; run += c;
    });
    const pc = (v) => Math.round((v / n) * 100) + "%";
    return `<b>${n.toLocaleString("en-IN")}</b> trips ended by ${clock(S.t)}. Middle trip: <b>${signed(med)}</b>. ${pc(over10)} more than 10 min behind, ${pc(below)} ahead of the timetable.`;
  }

  /* ---------------- the card ---------------- */
  const SRC = `<p class="note small">Real buses: Transport Stack GTFS-Realtime bus positions (DTC and cluster buses), saved every 2 minutes, 18 to 20 Dec 2026. Timetable: Transport Stack bus timetable (v32), the same for every day of the week. Delay is extra time against this timetable, not proven lateness.</p>`;
  function cardIntro() {
    S.phase = "intro";
    DASH.showCard(`<h2>Buses against the timetable</h2>
      <p>Watch a day of Delhi's buses run against their timetable. Ten trips at a time move on the map: the dark line is where the timetable puts the bus, the coloured line is where it really was. Every finished trip in the city adds to a delay chart. You can pause, change the speed, drag a time slider through the day, and switch between a weekday, Saturday and Sunday.</p>
      ${SRC}
      <button type="button" class="sm-run" data-act="run">Run simulation</button>`);
  }
  function cardPick() {
    S.phase = "pick";
    DASH.showCard(`<h2>Which day?</h2>
      <p class="note">Pick a day to run. You can switch to another day at any time.</p>
      <div class="sm-days">${DAYS.map((d) => `<button type="button" class="sm-day" data-day="${d.key}"><b>${esc(d.name)}</b><span>${esc(d.sub)}${d.more ? `. ${esc(d.more)}` : ""}</span></button>`).join("")}</div>
      ${SRC}`);
  }
  function cardRun() {
    S.sel = null;
    const D = S.data, day = dayOf(S.day);
    DASH.showCard(`<h2>Buses against the timetable</h2>
      <div class="seg sm-seg" role="group" aria-label="Day">${DAYS.map((d) => `<button type="button" data-switch="${d.key}" aria-pressed="${d.key === S.day}">${esc(d.name.replace("Weekend (", "").replace(")", ""))}</button>`).join("")}</div>
      <div class="sm-ask" id="sm-ask" hidden></div>
      <div class="sm-clock"><span id="sm-time">${clock(S.t)}</span><span class="sm-dayname">${esc(day.sub)}</span>
        <button type="button" class="sm-play" id="sm-play" data-act="play"></button></div>
      <input type="range" id="sm-slider" class="sm-slider" min="${T0}" max="${T1}" step="1" value="${Math.round(S.t)}" aria-label="Time of day">
      <div class="sm-ticks" aria-hidden="true"><span>5 am</span><span>9 am</span><span>1 pm</span><span>5 pm</span><span>9 pm</span><span>12 am</span></div>
      <p class="note small sm-slide-note">Drag the slider to move through the day, forward or back: the buses and the chart follow your hand. Let go and press Continue.</p>
      <div class="sm-speed"><div class="seg" role="group" aria-label="Speed">${SPEEDS.map((s) => `<button type="button" data-speed="${s}" aria-pressed="${s === S.speed}" title="${s}× speed">${s}×<small>${s * BASE} min/s</small></button>`).join("")}</div>
        <span class="note" id="sm-rate"></span></div>
      <p class="note sm-tip" id="sm-tip"></p>
      <h3 class="sm-h">Delay at the end of each trip</h3>
      <p class="note sm-stats" id="sm-stats"></p>
      <canvas id="sm-chart" class="sm-chart" height="196" role="img" aria-label="Column chart of trips by minutes behind the timetable"></canvas>
      <p class="note small">Columns: all ${D.n.toLocaleString("en-IN")} usable trips of the day, counted as they end, in 1-minute steps. Triangles: the trips drawn on the map; a number under one means that many ended near that delay. Below 0, the bus beat the timetable.</p>
      <h3 class="sm-h">On the map now</h3>
      <ul class="sm-list" id="sm-list"></ul>
      ${SRC}`);
    updateCard(true);
  }
  function cardTrip(i) {
    S.sel = i;
    const x = S.data.trips[i];
    DASH.showCard(`<h2>Route ${esc(routeName(x.r))}</h2><p class="note sm-desc">${esc(x.w || "")}</p>
      <div class="sm-clock"><span id="sm-time2">${clock(S.t)}</span><span class="sm-dayname">${esc(dayOf(S.day).sub)}</span>
        <button type="button" class="sm-play" id="sm-play2" data-act="play"></button></div>
      <div id="sm-trip"></div>
      <p class="note sm-tip">Continue runs the day on with this route in front. Back returns to the whole map; if the day is running, it keeps running.</p>`);
    updateTrip();
    const m = DASH.map, b = new maplibregl.LngLatBounds();
    part(x.sh, x.a0, x.aEnd).forEach((c) => b.extend(c));
    m.fitBounds(b, { padding: DASH.pad(), maxZoom: 13.5, duration: 600 });
  }
  function updateTrip() {
    const el = $("sm-trip"); if (!el || S.sel == null) return;
    const x = S.data.trips[S.sel], T = S.t;
    $("sm-time2").textContent = clock(T);
    const pb = $("sm-play2");
    pb.textContent = T >= T1 ? "Play again from 5 am" : S.playing ? "Pause ❚❚" : "Continue ▶"; pb.classList.toggle("on", S.playing);
    if (T < x.t0) { el.innerHTML = `<p>This trip starts at ${clock(x.t0)}.</p>`; return; }
    const s = stateOf(x, T);
    const pS = Math.round(clamp(s.fs, 0, 1) * 100), pR = Math.round(clamp(s.fr, 0, 1) * 100);
    const leftS = Math.max(0, (1 - s.fs) / x.vs);
    const leftR = Math.max(0, x.t1 - T) + Math.max(0, 1 - x.aEnd) / x.vs;
    const col = colourOf(s.delay);
    const bar = (p, c) => `<div class="sm-bar"><i style="width:${p}%;background:${c}"></i></div>`;
    el.innerHTML = (s.done
      ? `<p class="sm-big">Trip ended at ${clock(x.t1)}, <b style="color:${col}">${late(x.d)}</b>.</p>`
      : `<p class="sm-big">At ${clock(T)}: <b style="color:${col}">${late(s.delay)}</b></p>`) +
      `<div class="sm-prog"><div><span>Timetable</span><b>${pS}% of the route</b><em>${leftS < 0.5 ? "at the end" : `${Math.round(leftS)} min left`}</em></div>${bar(pS, PLAN)}
       <div><span>Real bus</span><b>${pR}% of the route</b><em>${s.done ? "ended" : `about ${Math.round(leftR)} min left`}</em></div>${bar(pR, col)}</div>` +
      DASH.dl([
        ["First movement seen", clock(x.t0), "The time the bus first moved off along this route in the feed. Time standing at the first stop is not counted."],
        ["Last point on the route", `${clock(x.t1)}, at ${Math.round(x.aEnd * 100)}% of the route`, "Where the bus was last seen moving along this route before it stood at the end or the trip changed. Time left in reality adds the unseen rest of the route at the timetable's pace."],
        ["Route length", `${(x.L / 1000).toFixed(1)} km`, "Length of the route's line in the timetable."],
        ["Delay at the end", late(x.d), "Real time minus timetable time over the part of the route the bus was seen on."],
      ]);
  }
  function updateCard(full) {
    if (S.phase !== "run") return;
    const tEl = $("sm-time");
    if (!tEl) { updateTrip(); return; }
    tEl.textContent = clock(S.t);
    const sl = $("sm-slider"); if (!S.scrub && full !== false) sl.value = Math.round(S.t);
    const play = $("sm-play");
    play.textContent = S.t >= T1 ? "Play again from 5 am" : S.playing ? "Pause ❚❚" : S.t <= T0 && !S.started ? "Start ▶" : "Continue ▶";
    play.classList.toggle("on", S.playing);
    $("sm-rate").textContent = `Every second is ${S.speed * BASE} minutes`;
    $("sm-tip").textContent = S.playing ? "To click a route, pause first." : "Paused: click a line on the map, or a route below, to look at it.";
    $("sm-stats").innerHTML = stats();
    const list = onMap(S.t).filter((x) => S.t < x.t1).map((x) => ({ x, s: stateOf(x, S.t) })).sort((a, b) => b.s.delay - a.s.delay);
    $("sm-list").innerHTML = list.length ? list.map(({ x, s }) => `<li><button type="button" data-trip="${x.i}"${S.playing ? " disabled" : ""}><i style="background:${colourOf(s.delay)}"></i><b>${esc(routeName(x.r))}</b><span>${esc(x.w || "")}</span><em>${signed(s.delay)}</em></button></li>`).join("") : `<li class="note">No trip on the map at this moment.</li>`;
    drawChart();
  }

  /* ---------------- running ---------------- */
  function frame(ts) {
    S.raf = 0;
    if (!S.playing || DASH.current !== "actual") return;
    const dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0;
    S.last = ts;
    S.t = Math.min(T1, S.t + dt * BASE * S.speed);
    setTime(S.t, true);
    if (S.t >= T1) { pause(); return; }
    S.raf = requestAnimationFrame(frame);
  }
  let lastCard = 0;
  function setTime(T, live) {
    S.t = T; histTo(T); drawMap();
    // while playing, the card is redrawn about eight times a second; the map every frame
    const now = performance.now();
    if (!live || now - lastCard > 120) { lastCard = now; updateCard(); }
  }
  function play() {
    if (!S.data) return;
    if (S.t >= T1) setTime(T0);
    S.playing = true; S.started = true; S.last = 0; S.ask = null;
    const a = $("sm-ask"); if (a) a.hidden = true;
    document.querySelectorAll("#card-body [data-switch]").forEach((x) => x.classList.remove("pending"));
    updateCard();
    if (!S.raf && !S.manual) S.raf = requestAnimationFrame(frame);
  }
  function pause() {
    S.playing = false; if (S.raf) cancelAnimationFrame(S.raf); S.raf = 0; updateCard();
  }
  async function startDay(key) {
    S.day = key; S.phase = "run";
    try { S.data = await load(key); }
    catch (e) { DASH.showCard(`<h2>Could not load the data</h2><p>${esc(e.message)}</p>`); return; }
    H.key = null; S.sel = null;
    DASH.setSearch(searchItems());
    cardRun(); setTime(S.t); play();
  }
  function askSwitch(key) {
    if (key === S.day) return;
    // the day waits while the question is open
    if (S.ask == null) S.askWas = S.playing;
    if (S.playing) pause();
    S.ask = key; const d = dayOf(key), a = $("sm-ask");
    document.querySelectorAll("#card-body [data-switch]").forEach((x) => x.classList.toggle("pending", x.dataset.switch === key));
    a.innerHTML = `<p><b>Are you sure you want to switch to ${esc(d.sub)}?</b> The new day picks up at the same time, ${clock(S.t)}, and its chart is rebuilt up to then.</p>
      <button type="button" data-act="yes">Yes, switch</button> <button type="button" data-act="no">No, stay</button>`;
    a.hidden = false;
  }

  /* ---------------- toast on the map ---------------- */
  let toastT = 0;
  function toast(msg) {
    let el = $("sm-toast");
    if (!el) { el = document.createElement("div"); el.id = "sm-toast"; el.className = "sm-toast"; el.setAttribute("role", "status"); document.querySelector(".map-wrap").appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2200);
  }

  /* ---------------- side panel ---------------- */
  const sw = (c, w) => `<span class="sw sw-line" style="border-top-color:${c};border-top-width:${w}px"></span>`;
  function legendHtml() {
    return `<div class="lg-group"><div class="lg-head"><span class="lg-name" style="font-weight:700">Lines on the map</span><span></span>
        <button type="button" class="lg-exp" aria-expanded="true" aria-label="Show or hide the key">▾</button></div>
      <div class="lg-items" style="padding-left:var(--s2)">
        <div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default">${sw(PLAN, 4)}<span>Timetable: where the bus should be</span></div>
        <div class="lg-sub">Real bus, by minutes behind the timetable</div>
        ${CLASSES.map((c) => `<div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default">${sw(c[1], 6)}<span>${c[2]}</span></div>`).join("")}
        <div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default">${sw(DONE, 6)}<span>Trip ended: the line greys, then fades</span></div>
      </div></div>`;
  }

  const TAB = {
    id: "actual",
    question: "How do buses run against their timetable through the day?",
    searchLabel: "Find a route drawn on the map",
    searchHint: "Type a route number, for example 534",
    legendHtml,
    how: `<ol><li>Press <b>Run simulation</b> on the card and pick a day: a weekday, Saturday or Sunday.</li>
      <li>The day runs from 5 am to midnight. Every second is 2 minutes at 1×; the speed buttons go up to 20 minutes a second.</li>
      <li>Drag the time slider to go forward or back through the day; the buses and the chart follow your hand. Let go and press <b>Continue</b>.</li>
      <li>To look at a route, <b>pause first</b>, then click its line on the map or its name on the card, or find it in the search box. It comes to the front with the rest faded. <b>Continue</b> runs the day on with that route in front; <b>Back</b> returns to the whole map.</li>
      <li>Switch days with the buttons at the top of the card. The new day picks up at the same time of day.</li></ol>`,
    method: `<p>Each real trip is rebuilt from bus positions saved every 2 minutes: the feed names the route and the trip, and each position is placed along the route's line in the timetable. A trip is counted from the moment the bus first moves off to the moment it reaches its furthest point, so standing at either end is left out.</p>
      <p>The timetable clock starts at the same place and moment as the real bus. <b>Delay</b> is how much longer the real bus took than the timetable for the same stretch. Between two saved positions the bus is drawn at an even speed.</p>
      <p>The chart counts every usable trip in the city as it ends: about 41,000 to 43,000 a day. Ten of them at a time are drawn on the map, picked at random as earlier lines end, from trips of 25 minutes to 2 hours.</p>`,
    assumptions: `<ul><li>The timetable (v32) is the same for all seven days and gives each route one running time at every hour, at about 19 km/h. So weekday and weekend differ only in how the buses really ran.</li>
      <li>A trip is usable if it covers at least half its route and 3 km, has no gap over 15 minutes between positions, runs at 4 to 45 km/h on average, and has no stand of 30 minutes or more mid-route (more likely a rest than a jam).</li>
      <li>“Time left in reality” adds the part of the route after the bus was last seen at the timetable's pace.</li></ul>`,
    limitations: `<ul><li>One day of each kind only, so this is not yet a pattern. More weekdays will be added.</li>
      <li>Friday 18 Dec has 12 gaps of 6 to 9 minutes between saved positions, from 11:42 am to 10:51 pm. One Sunday snapshot (9:00 am) was dropped: it held only 60 buses.</li>
      <li>Delay is against the timetable, not proven lateness: the timetable gives all routes the same pace at all hours.</li>
      <li>Movement between positions 2 minutes apart is a guess, and buses on the same road can hide each other.</li>
      <li>About half of the trips in the feed are not usable (short, broken or resting), so the chart is a sample of the day.</li></ul>`,
    sources: `<ul><li>Bus positions: Transport Stack GTFS-Realtime feed of Delhi buses (DTC and cluster), GNCTD, saved every 2 minutes by CSE. Only progress along each route is published here, not the positions themselves.</li>
      <li>Timetable and route lines: Transport Stack bus GTFS (v32).</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors.</li></ul>
      <p class="note">Prepared December 2026.</p>`,

    onCardClose() { if (S.playing) pause(); },
    onClear() {
      if (S.sel != null) { S.sel = null; if (S.phase === "run") { cardRun(); drawMap(); } }
      else if (S.phase === "intro") cardIntro();
      else if (S.phase === "pick") cardPick();
      else cardRun();
    },
    onShow() {
      if (S.phase === "run" && S.data) { cardRun(); setTime(S.t); }
      else if (S.phase === "pick") cardPick(); else cardIntro();
    },

    init(map) {
      ["sm_lines", "sm_heads", "sm_sel_lines", "sm_sel_heads"].forEach((s) => map.addSource(s, { type: "geojson", data: EMPTY }));
      const lineLayer = (id, src, k) => map.addLayer({ id, type: "line", source: src, filter: ["==", ["get", "k"], k], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "c"], "line-opacity": ["get", "o"], "line-width": ["interpolate", ["linear"], ["zoom"], 10, ["get", "w"], 15, ["*", 1.8, ["get", "w"]]] } });
      const headLayers = (pre, src) => {
        map.addLayer({ id: pre + "-halo", type: "circle", source: src, filter: ["==", ["get", "plan"], 0],
          paint: { "circle-radius": 11, "circle-color": ["get", "c"], "circle-opacity": ["*", 0.25, ["get", "o"]] } });
        map.addLayer({ id: pre + "-plan", type: "circle", source: src, filter: ["==", ["get", "plan"], 1],
          paint: { "circle-radius": 4, "circle-color": "#fff", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 2, "circle-opacity": ["get", "o"], "circle-stroke-opacity": ["get", "o"] } });
        map.addLayer({ id: pre, type: "circle", source: src, filter: ["==", ["get", "plan"], 0],
          paint: { "circle-radius": 6, "circle-color": ["get", "c"], "circle-stroke-color": "#fff", "circle-stroke-width": 2, "circle-opacity": ["get", "o"], "circle-stroke-opacity": ["get", "o"] } });
        map.addLayer({ id: pre + "-lbl", type: "symbol", source: src, filter: ["all", ["==", ["get", "plan"], 0], ["!=", ["get", "lbl"], ""]],
          layout: { "text-field": ["get", "lbl"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0.9, 0], "text-anchor": "left", "text-allow-overlap": true, "text-ignore-placement": true },
          paint: { "text-color": "#1b1d1f", "text-halo-color": "#fff", "text-halo-width": 2, "text-opacity": ["get", "o"] } });
      };
      lineLayer("sm-plan", "sm_lines", 0); lineLayer("sm-real", "sm_lines", 1); headLayers("sm-head", "sm_heads");
      lineLayer("sm-sel-plan", "sm_sel_lines", 0); lineLayer("sm-sel-real", "sm_sel_lines", 1); headLayers("sm-sel-head", "sm_sel_heads");

      DASH.hover(["sm-head", "sm-real", "sm-plan"], (f) => {
        const x = S.data && S.data.trips[f.properties.i]; if (!x) return "";
        return `${routeName(x.r)}: ${late(stateOf(x, S.t).delay)}${S.playing ? " (pause to open)" : ""}`;
      });
      DASH.click(["sm-sel-head", "sm-head", "sm-real", "sm-plan"], (f) => {
        if (!S.data) return;
        if (S.playing) { toast("Pause the simulation first, then click a route."); return; }
        pick(f.properties.i);
      });

      // one listener for every button on the card
      $("card-body").addEventListener("click", (e) => {
        if (DASH.current !== "actual") return;
        const b = e.target.closest("button"); if (!b) return;
        if (b.dataset.act === "run") cardPick();
        else if (b.dataset.day) startDay(b.dataset.day);
        else if (b.dataset.act === "play") (S.playing ? pause() : play());
        else if (b.dataset.speed) { S.speed = +b.dataset.speed; document.querySelectorAll("#card-body [data-speed]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); updateCard(); }
        else if (b.dataset.switch) askSwitch(b.dataset.switch);
        else if (b.dataset.act === "yes") { const k = S.ask, was = S.askWas; S.ask = null; startDay(k).then(() => { if (!was) pause(); }); }
        else if (b.dataset.act === "no") { S.ask = null; $("sm-ask").hidden = true; document.querySelectorAll("#card-body [data-switch]").forEach((x) => x.classList.remove("pending")); if (S.askWas) play(); }
        else if (b.dataset.trip != null && !S.playing) pick(+b.dataset.trip);
      });
      // time slider: moving it pauses and runs the day forward or back at the pace of the hand
      $("card-body").addEventListener("input", (e) => {
        if (DASH.current !== "actual" || e.target.id !== "sm-slider") return;
        const v = +e.target.value;
        S.scrub = true;
        if (S.playing) pause();
        setTime(v);
      });
      $("card-body").addEventListener("change", (e) => {
        if (DASH.current !== "actual" || e.target.id !== "sm-slider") return;
        S.scrub = false; S.started = true; updateCard();
      });
      window.addEventListener("resize", () => DASH.current === "actual" && drawChart());
      DASH.setSearch([]);
    },
    afterFill() {},
  };

  function pick(i) {
    if (S.phase !== "run") return;
    if (S.sel != null) { S.sel = i; cardTrip(i); drawMap(); return; }
    const m = DASH.map, view = { center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing() };
    DASH.sub(() => { S.sel = null; cardRun(); drawMap(); m.flyTo({ ...view, duration: 600 }); }, () => cardTrip(i));
    drawMap();
  }

  // search: every trip drawn on the map during the day; picking one jumps to it if it is not running now
  function searchItems() {
    if (!S.data) return [];
    return S.data.trips.map((x) => ({
      group: `Routes drawn on ${dayOf(S.day).sub}`, label: routeName(x.r), sub: `${clock(x.t0)} to ${clock(x.t1)}, ${x.w || ""}`,
      go: () => {
        if (S.playing) pause();
        if (S.t < x.t0 || S.t > x.t1) { S.scrub = false; setTime(Math.round((x.t0 + x.t1) / 2)); }
        pick(x.i);
      },
    })).sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }) || a.sub.localeCompare(b.sub));
  }
  const searchBox = $("search-box");
  if (searchBox) searchBox.addEventListener("focus", () => {
    if (DASH.current !== "actual") return;
    if (!S.data) toast("Run the simulation and pick a day first; then you can find its routes here.");
  });

  // for filming the walkthrough video: step the day by hand instead of by the screen's frames
  DASH.sim = {
    manual(on) { S.manual = on; if (on && S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } },
    step(sec) { if (!S.playing) return; setTime(Math.min(T1, S.t + sec * BASE * S.speed)); if (S.t >= T1) pause(); },
    get t() { return S.t; },
    state: (i) => stateOf(S.data.trips[i], S.t),
    trips: () => S.data.trips,
    part: (i, f0, f1) => part(S.data.trips[i].sh, f0, f1),
  };
  DASH.register(TAB);
})();
