/* Section: Metro ECG. Every station swells and shrinks with the people going in and coming out.
   Data: data/rhythm/core.js (average week, monthly trips, daily counts) and data/rhythm/h_<month>.js (hourly counts),
   loaded when first needed (built by scripts/dashboard/18_metro_breathing.py).
   One "step" is an hour, a day or a month, depending on the length of the period; each step is one beat of the ECG. */
(function () {
  "use strict";
  const { esc } = DASH;
  const $ = (id) => document.getElementById(id);
  const IN = "#1d64a8", OUT = "#cf4a17", EVEN = "#8d9299", TEAL = "#2a7382";
  const DAY = 864e5, H0 = 4;                              // a metro day runs from 4 am; hour 21 to 23 of it (1 to 4 am) is closed
  const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const utc = (y, m, d) => Date.UTC(y, m, d), iso = (t) => new Date(t).toISOString().slice(0, 10), parse = (s) => Date.parse(s + "T00:00:00Z");
  const FIRST = utc(2021, 0, 1), COUNTED = utc(2024, 8, 1), LAST = utc(2025, 1, 28);
  const SHUT0 = utc(2021, 4, 10), SHUT1 = utc(2021, 5, 6);  // metro closed, second wave
  const CLEAR0 = 14;                                      // month index of Mar 2022, the first without Covid limits
  const NOTE = { 3: "Lockdown from 19 April 2021", 4: "Metro closed from 10 May 2021", 5: "Metro reopened on 7 June 2021", 6: "All seats allowed from 26 July 2021", 11: "Half the seats again from 28 December 2021", 12: "Omicron wave: seating limits", 13: "Limits lifted on 28 February 2022" };
  const num = (v) => Math.round(v).toLocaleString("en-IN");
  const near = (v) => num(v >= 1000 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10);
  const big = (v) => (v >= 99500 ? (v / 1e5).toFixed(1) + " lakh" : near(v));
  const dowOf = (t) => (new Date(t).getUTCDay() + 6) % 7, monOf = (t) => { const d = new Date(t); return (d.getUTCFullYear() - 2021) * 12 + d.getUTCMonth(); };
  const mStart = (i) => utc(2021, i, 1), mDays = (i) => Math.round((mStart(i + 1) - mStart(i)) / DAY);
  const dmy = (t, wd) => { const d = new Date(t); return `${wd ? DN[dowOf(t)].slice(0, 3) + " " : ""}${d.getUTCDate()} ${MN[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; };
  const hour = (h) => { h = ((h % 24) + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`; };

  const S = { kind: "avg", avg: "day", avgDay: "wk", avgMon: 10, month: 46, year: 2024, from: utc(2024, 11, 2), to: utc(2024, 11, 8), show: "both", bpm: 8, sel: -1, p: 0, playing: false, last: 0, raf: 0, P: null, note: "" };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let C = null, N = 0, map = null, ready = null;

  /* ---------------- data ---------------- */
  const files = {};
  function script(src) {
    if (!files[src]) files[src] = new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { delete files[src]; s.remove(); no(new Error("Could not load " + src)); }; document.head.appendChild(s); });
    return files[src];
  }
  const bytes = (b) => { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
  const words = (b) => new Uint16Array(bytes(b).buffer);
  async function core() {
    await script("data/rhythm/core.js");
    if (C) return;
    const R = window.RHY; N = R.st.length;
    C = { st: R.st, nod: R.nod, lines: R.lines, dow: words(R.dow), mon: Float32Array.from(words(R.mon2), (v) => v * 2), day: Float32Array.from(words(R.day2), (v) => v * 2) };
    // people a day in an average week, by weekday, direction and station
    C.dtot = new Float32Array(7 * 2 * N);
    for (let w = 0; w < 7; w++) for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { let s = 0; for (let h = 0; h < 21; h++) s += C.dow[((w * 2 + k) * N + i) * 21 + h]; C.dtot[(w * 2 + k) * N + i] = s; }
    C.fac = {};
  }
  const mean = (list, k, i) => list.reduce((s, m) => s + C.mon[(m * 2 + k) * N + i], 0) / list.length;
  // how far to scale the average week so that a month's days add up to its recorded trips
  function factors(m) {
    if (C.fac[m]) return C.fac[m];
    const f = new Float32Array(2 * N), n = mDays(m), open = [];
    for (let d = 0; d < n; d++) { const t = mStart(m) + d * DAY; if (t < SHUT0 || t > SHUT1) open.push(dowOf(t)); }
    for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { const s = open.reduce((a, w) => a + C.dtot[(w * 2 + k) * N + i], 0); f[k * N + i] = s ? (C.mon[(m * 2 + k) * N + i] * n) / s : 0; }
    return (C.fac[m] = f);
  }
  const clearMonths = (cal) => { const o = []; for (let m = CLEAR0; m < 50; m++) if (cal == null || m % 12 === cal) o.push(m); return o; };
  const levels = (list) => {        // average week scaled to the mean of the listed months
    const f = new Float32Array(2 * N);
    for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { let s = 0; for (let w = 0; w < 7; w++) s += C.dtot[(w * 2 + k) * N + i]; f[k * N + i] = s ? (mean(list, k, i) * 7) / s : 0; }
    return f;
  };

  /* A period: { unit, n, a: [in, out] people per step and station, lab(k), tick(k), est(k) } */
  async function build() {
    await core();
    let out;
    if (S.kind === "avg") {
      if (S.avg === "day") {
        const ws = { wk: [0, 1, 2, 3, 4], sat: [5], sun: [6] }[S.avgDay], nm = { wk: "weekday", sat: "Saturday", sun: "Sunday" }[S.avgDay];
        out = hours([ws], levels(clearMonths()), () => `Average ${nm}`);
      } else if (S.avg === "week") out = hours([0, 1, 2, 3, 4, 5, 6].map((w) => [w]), levels(clearMonths()), (d) => DN[d]);
      else out = hours(Array.from({ length: 28 }, (_, d) => [d % 7]), levels(clearMonths(S.avgMon)), (d) => `${DN[d % 7].slice(0, 3)}, week ${Math.floor(d / 7) + 1}`);
      out.est = () => true; out.avg = true;
    } else {
      let a = FIRST, b = LAST;
      if (S.kind === "month") { a = mStart(S.month); b = mStart(S.month + 1) - DAY; }
      if (S.kind === "year") { a = utc(S.year, 0, 1); b = Math.min(LAST, utc(S.year, 11, 31)); }
      if (S.kind === "dates") { a = S.from; b = S.to; }
      const n = Math.round((b - a) / DAY) + 1;
      out = S.kind === "all" || S.kind === "year" || n > 186 ? months(monOf(a), monOf(b)) : n > 31 ? daysOf(a, n) : await dated(a, n);
    }
    // steps in one breath: half a day (one rush hour peak), but the whole day on a Sunday, which has a single long swell
    out.per = out.unit !== "hour" ? 1 : sunday() ? 24 : 12;
    const T = [new Float32Array(out.n), new Float32Array(out.n)], sum = new Float32Array(N);
    for (let k = 0; k < 2; k++) for (let s = 0; s < out.n; s++) { let t = 0; for (let i = 0; i < N; i++) { const v = out.a[k][s * N + i]; t += v; sum[i] += v; } T[k][s] = t; }
    out.tot = T; out.rank = Array.from(sum.keys()).sort((x, y) => sum[y] - sum[x]); out.sum = sum;
    return out;
  }
  const sunday = () => S.kind === "avg" && S.avg === "day" && S.avgDay === "sun";
  const blank = (n) => [new Float32Array(n * N), new Float32Array(n * N)];
  function hours(list, f, name) {
    const n = list.length * 24, a = blank(n);
    list.forEach((ws, d) => { for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) for (let h = 0; h < 21; h++) { let v = 0; for (const w of ws) v += C.dow[((w * 2 + k) * N + i) * 21 + h]; a[k][(d * 24 + h) * N + i] = (v / ws.length) * f[k * N + i]; } });
    return { unit: "hour", n, a, date: (k) => name(Math.floor(k / 24)), clock: (k) => hour(H0 + (k % 24)), nDays: list.length, dayName: (d) => name(d) };
  }
  async function dated(a0, nd) {
    const need = new Set(); for (let d = 0; d < nd; d++) { const t = a0 + d * DAY; if (t >= COUNTED) need.add(iso(t).slice(0, 7)); }
    await Promise.all([...need].map((k) => script(`data/rhythm/h_${k}.js`)));
    const a = blank(nd * 24);
    for (let d = 0; d < nd; d++) {
      const t = a0 + d * DAY, m = monOf(t);
      if (t >= COUNTED) {
        const R = window.RHYH[iso(t).slice(0, 7)]; if (!R.b) R.b = bytes(R.q);
        const o = new Date(t).getUTCDate() - 1;
        for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) for (let h = 0; h < 21; h++) { const q = R.b[((o * 2 + k) * N + i) * 21 + h] / 255; a[k][(d * 24 + h) * N + i] = q * q * R.mx[i]; }
      } else if (t < SHUT0 || t > SHUT1) {
        const f = factors(m), w = dowOf(t);
        for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) for (let h = 0; h < 21; h++) a[k][(d * 24 + h) * N + i] = C.dow[((w * 2 + k) * N + i) * 21 + h] * f[k * N + i];
      }
    }
    const at = (k) => a0 + Math.floor(k / 24) * DAY;
    return { unit: "hour", n: nd * 24, a, date: (k) => dmy(at(k), 1), clock: (k) => hour(H0 + (k % 24)), est: (k) => at(k) < COUNTED, mon: (k) => monOf(at(k)), shut: (k) => at(k) >= SHUT0 && at(k) <= SHUT1, nDays: nd, dayName: (d) => dmy(a0 + d * DAY, 1) };
  }
  function daysOf(a0, n) {
    const a = blank(n);
    for (let d = 0; d < n; d++) {
      const t = a0 + d * DAY, w = dowOf(t);
      if (t >= COUNTED) { const o = Math.round((t - COUNTED) / DAY); for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) a[k][d * N + i] = C.day[(o * 2 + k) * N + i]; }
      else if (t < SHUT0 || t > SHUT1) { const f = factors(monOf(t)); for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) a[k][d * N + i] = C.dtot[(w * 2 + k) * N + i] * f[k * N + i]; }
    }
    const at = (k) => a0 + k * DAY;
    return { unit: "day", n, a, date: (k) => dmy(at(k)), clock: (k) => DN[dowOf(at(k))].slice(0, 3), est: (k) => at(k) < COUNTED, mon: (k) => monOf(at(k)), shut: (k) => at(k) >= SHUT0 && at(k) <= SHUT1, at };
  }
  function months(m0, m1) {
    const n = m1 - m0 + 1, a = blank(n);
    for (let s = 0; s < n; s++) for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) a[k][s * N + i] = C.mon[((s + m0) * 2 + k) * N + i];
    return { unit: "month", n, a, date: (k) => MN[(k + m0) % 12], clock: (k) => String(2021 + Math.floor((k + m0) / 12)), est: () => false, mon: (k) => k + m0, m0 };
  }

  /* ---------------- breathing ----------------
     Hours: the bubble follows the hourly counts, so a weekday has two breaths, the morning and evening peaks.
     Days and months: the bubble breathes in and out once a step, and the depth of the breath is the ridership. */
  const breath = (f) => (f < 0.42 ? Math.sin((Math.PI / 2) * (f / 0.42)) ** 2 : Math.cos((Math.PI / 2) * ((f - 0.42) / 0.58)) ** 2);
  function level(k, i) {
    const P = S.P, a = P.a[k];
    if (P.unit !== "hour") { const s = Math.floor(S.p) % P.n, b = 0.45 + 0.55 * breath(S.p % 1); return a[s * N + i] * b * b; }
    const q = S.p - 0.5, s0 = Math.floor(q), f = q - s0, e = f * f * (3 - 2 * f), at = (s) => a[((s + P.n) % P.n) * N + i];
    return at(s0) * (1 - e) + at(s0 + 1) * e;
  }
  const secPerStep = () => 60 / S.bpm / S.P.per;

  /* ---------------- map ---------------- */
  const LINE_HEX = { Red: "#E2231A", Yellow: "#FFCB05", Blue: "#0067B1", Green: "#00A650", Violet: "#7E3F98", Pink: "#EC7FB1", Magenta: "#B0216F", Grey: "#8E9094", Gray: "#8E9094", Aqua: "#00B5AD", Rapid: "#1E88C7" };
  const EMPTY = { type: "FeatureCollection", features: [] };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, w) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * w)).join(",")})`; };
  function bubble(i) {
    const a = level(0, i), b = level(1, i), P = S.P;
    const v = S.show === "in" ? a : S.show === "out" ? b : a + b, ref = (P.unit === "hour" ? 11000 : 130000) * (S.show === "both" ? 1 : 0.6);
    let c = S.show === "in" ? IN : S.show === "out" ? OUT : TEAL;
    if (S.show === "both" && P.unit === "hour" && a + b > 0) { const d = (a - b) / (a + b); c = mix(EVEN, d > 0 ? IN : OUT, Math.min(1, Math.abs(d) * 1.8)); }
    return { v, a, b, c, r: Math.max(1.6, Math.sqrt(v / ref) * 30) };
  }
  function drawMap() {
    if (!map || !map.getSource("rh_st") || !S.P) return;
    map.getSource("rh_st").setData({ type: "FeatureCollection", features: C.st.map((s, i) => { const q = bubble(i); return { type: "Feature", properties: { i, r: q.r, c: q.c, k: S.sel === i ? -1 : q.v, w: S.sel === i ? 3 : 1, e: S.sel === i ? "#1b1d1f" : "#fff", o: S.sel >= 0 && S.sel !== i ? 0.35 : 0.78 }, geometry: { type: "Point", coordinates: [s[1], s[2]] } }; }) });
  }
  function drawNames() {       // fixed for a period, so names never jump about
    if (!map.getSource("rh_names")) return;
    map.getSource("rh_names").setData({ type: "FeatureCollection", features: S.P.rank.map((i, k) => ({ type: "Feature", properties: { n: C.st[i][0], k: i === S.sel ? -1 : k, z: k < 14 || i === S.sel ? 0 : k < 60 ? 11 : 12.5 }, geometry: { type: "Point", coordinates: [C.st[i][1], C.st[i][2]] } })) });
  }

  /* ---------------- ECG: one beat per step ----------------
     P wave = people going in, spike = everyone using the station, T wave = people coming out. */
  const bump = (f, c, w) => Math.exp(-(((f - c) / w) ** 2));
  function beat(f, i, o, r) {
    return 0.3 * i * bump(f, 0.16, 0.055) - 0.09 * r * bump(f, 0.345, 0.018) + r * bump(f, 0.4, 0.024) - 0.2 * r * bump(f, 0.455, 0.02) + 0.36 * o * bump(f, 0.7, 0.085);
  }
  const series = (k) => (S.sel < 0 ? S.P.tot[k] : S.P.a[k].filter((_, j) => j % N === S.sel));
  let ser = null;
  function setSeries() {
    const a = series(0), b = series(1); let m = 1, r = 1;
    for (let s = 0; s < a.length; s++) { m = Math.max(m, a[s], b[s]); r = Math.max(r, a[s] + b[s]); }
    ser = { a, b, m, r };
  }
  function canvas(id, hgt) {
    const cv = $(id); if (!cv) return null; const w = cv.clientWidth, d = window.devicePixelRatio || 1; if (!w) return null;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(hgt * d)) { cv.width = Math.round(w * d); cv.height = Math.round(hgt * d); }
    const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, hgt); return [g, w];
  }
  // left edge of the strip, in steps: it scrolls like a monitor once the period is longer than the strip
  const edge = () => (S.P.n <= S.P.win ? 0 : Math.min(S.P.n - S.P.win, Math.max(0, S.p - S.P.win * 0.7)));
  function drawEkg() {
    const c = canvas("rh-ekg", 84); if (!c || !ser) return; const [g, w] = c, P = S.P; P.win = Math.min(P.n, Math.max(8, Math.round(w / 34))); const e = edge(), sx = w / P.win, base = 53, up = 46;
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, 68); g.strokeStyle = "#f3dcd6"; g.lineWidth = 1; g.beginPath();
    for (let y = 5; y < 68; y += 11) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
    for (let s = Math.ceil(e); s <= e + P.win; s++) { const x = Math.round((s - e) * sx) + 0.5; g.moveTo(x, 0); g.lineTo(x, 68); } g.stroke();
    const trace = (x0, x1, col, lw) => {
      g.beginPath(); g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = "round";
      for (let x = x0, first = 1; x <= x1; x += 0.5) { const q = e + x / sx, s = Math.min(P.n - 1, Math.floor(q)), y = base - up * beat(q - s, ser.a[s] / ser.m, ser.b[s] / ser.m, (ser.a[s] + ser.b[s]) / ser.r); if (first) { g.moveTo(x, y); first = 0; } else g.lineTo(x, y); }
      g.stroke();
    };
    const xp = Math.min(w, Math.max(0, (S.p - e) * sx)); trace(xp, w, "#cfd3d6", 1.2); trace(0, xp, "#b3261e", 1.8);
    { const s = Math.min(P.n - 1, Math.floor(S.p)), y = base - up * beat(S.p - s, ser.a[s] / ser.m, ser.b[s] / ser.m, (ser.a[s] + ser.b[s]) / ser.r); g.fillStyle = "#b3261e"; g.beginPath(); g.arc(Math.min(w - 4, Math.max(4, xp)), y, 4, 0, 7); g.fill(); }
    ticks(g, w, 81, e, P.win, 1);
  }
  // time scale: labels sit at whole hours, days, weeks, months or years, whichever leaves room
  function ticks(g, w, y, e, span, fine) {
    const P = S.P, sx = w / span; g.font = "11px Arial"; g.fillStyle = "#4a4f55"; let last = -1e9;
    const put = (s, t) => { if (!t) return; const x = (s - e) * sx, tw = g.measureText(t).width; if (x < 0 || x + tw / 2 > w || x < last) return; g.textAlign = x < tw / 2 ? "left" : "center"; g.fillText(t, x, y); last = x + tw + 10; g.fillRect(Math.round(x), y - 13, 1, 3); };
    for (let s = Math.ceil(e); s <= e + span && s < P.n; s++) {
      if (P.unit === "hour") { if (fine) { if ((s % 24) % 4 === 0) put(s, s % 24 === 0 && P.nDays > 1 ? P.dayName(s / 24).replace(/ \d{4}$/, "").replace(/, week.*/, "").slice(0, 10) : P.clock(s)); } else if (P.nDays === 1 ? (s % 24) % 4 === 0 : s % 24 === 0) put(s, P.nDays === 1 ? P.clock(s) : P.nDays <= 7 ? P.dayName(s / 24).slice(0, 3) : S.kind === "avg" ? (s % 168 === 0 ? `Week ${s / 168 + 1}` : "") : P.dayName(s / 24).slice(4, 10)); }
      else if (P.unit === "day") { const d = new Date(P.at(s)).getUTCDate(); if (fine ? dowOf(P.at(s)) === 0 : d === 1) put(s, fine ? P.date(s).slice(0, -5) : MN[new Date(P.at(s)).getUTCMonth()].slice(0, 3)); }
      else { const m = (s + P.m0) % 12; if (P.n <= 12 || (fine ? m % 3 === 0 : m === 0)) put(s, m === 0 && P.n > 12 ? P.clock(s) : MN[m].slice(0, 3)); }
    }
  }
  let ov = null;
  function drawOver() {
    const c = canvas("rh-over", 50); if (!c || !ser) return; const [g, w] = c, P = S.P, sx = w / P.n;
    g.fillStyle = "#e3eef0"; g.strokeStyle = TEAL; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 34);
    for (let s = 0; s < P.n; s++) { const y = 34 - (30 * (ser.a[s] + ser.b[s])) / ser.r; g.lineTo(s * sx, y); g.lineTo((s + 1) * sx, y); }
    g.lineTo(w, 34); g.fill(); g.stroke();
    if (P.n > P.win) { g.strokeStyle = "#6b7177"; g.lineWidth = 1; g.strokeRect(edge() * sx + 0.5, 2.5, P.win * sx - 1, 32); }
    const x = Math.min(w - 2, Math.max(2, S.p * sx)); g.fillStyle = "#1b1d1f"; g.fillRect(x - 1, 0, 2, 36); g.beginPath(); g.arc(x, 34, 5, 0, 7); g.fill();
    ticks(g, w, 48, 0, P.n, 0);
  }

  /* ---------------- fixed panel under the map: clock, controls, ECG, ridership ---------------- */
  const beatSvg = (unit) => `<svg viewBox="0 0 340 152" role="img" aria-label="One beat: a small first wave for people going in, a tall spike for everyone, a round last wave for people coming out">
      <path d="M8 104 H332" stroke="#d9dcdf"/><path d="${Array.from({ length: 163 }, (_, k) => `${k ? "L" : "M"}${8 + k * 2} ${(104 - 82 * beat(k / 162, 1, 1, 1)).toFixed(1)}`).join(" ")}" fill="none" stroke="#b3261e" stroke-width="2.5" stroke-linejoin="round"/>
      <g font-size="17" fill="#1b1d1f" text-anchor="middle"><text x="60" y="68">1. In</text><text x="206" y="26">2. Everyone</text><text x="235" y="62">3. Out</text></g>
      <path d="M8 124 v6 H332 v-6" fill="none" stroke="#4a4f55"/><text x="170" y="146" font-size="17" text-anchor="middle" fill="#4a4f55">One beat = one ${unit}</text></svg>`;
  const ECG_INFO = () => `<button type="button" class="rh-x" data-act="info" aria-label="Close">×</button><h3>How the ECG is drawn</h3>
    <div class="rh-two">${beatSvg(S.P.unit)}
    <div><ol><li><b>First wave:</b> people going into the metro.</li><li><b>Spike:</b> in and out together, so a busier ${S.P.unit} has a taller spike.</li><li><b>Last wave:</b> people coming out.</li></ol></div></div>
    <p>A morning beat at a home station has a big first wave; at an office station, a big last wave. A flat line means the metro is closed. The small dips are only for the shape.</p>
    <p>Heights are against the busiest ${S.P.unit} of this period, so compare beats within one strip only.</p>`;
  function dock() {
    let d = $("rh-dock"); if (d) return d;
    d = document.createElement("section"); d.id = "rh-dock"; d.className = "rh-dock"; d.setAttribute("aria-label", "Time, speed and ECG");
    d.innerHTML = `<div class="rh-left"><div class="rh-date" id="rh-date"></div><div class="rh-clock" id="rh-clock"></div>
        <button type="button" class="sm-play" id="rh-play" data-act="play">Play ▶</button>
        <label class="rh-lab" for="rh-speed">Breathing speed</label><div class="rh-lab2" id="rh-rate"></div><input type="range" id="rh-speed" min="0" max="100" step="1">
        <div class="rh-ends"><span>Slow</span><span>Human pace</span></div></div>
      <div class="rh-right"><div class="rh-head"><b id="rh-who"></b><button type="button" class="rh-i" data-rh="info" aria-expanded="false" aria-label="How the ECG is drawn" title="How the ECG is drawn">i</button><em id="rh-beat"></em><span id="rh-note"></span></div>
        <canvas id="rh-ekg" role="img" aria-label="ECG of ridership"></canvas>
        <div class="rh-head"><b>People, whole period</b><span>Drag to move through time</span></div>
        <canvas id="rh-over" role="slider" tabindex="0" aria-label="Position in the period"></canvas></div>
      <div class="rh-info" id="rh-info" hidden></div>`;
    const wrap = document.querySelector(".map-wrap"), key = document.createElement("div"); key.id = "rh-key"; key.className = "rh-key";
    wrap.insertBefore(key, $("card")); wrap.insertBefore(d, $("card"));
    d.addEventListener("click", (e) => { const b = e.target.closest("[data-act],[data-rh]"); if (!b) return; if (b.dataset.act === "play") S.playing ? pause() : play(); else { const q = $("rh-info"); q.hidden = !q.hidden; document.querySelector(".rh-i").setAttribute("aria-expanded", String(!q.hidden)); if (!q.hidden) q.innerHTML = ECG_INFO(); } });
    // 1 to 16 breaths a minute, an adult at rest being about 12 to 20
    const sp = $("rh-speed"); sp.value = (Math.log(S.bpm) / Math.log(16)) * 100;
    sp.addEventListener("input", () => { S.bpm = 16 ** (sp.value / 100); rate(); });
    const o = $("rh-over"), go = (e) => { const r = o.getBoundingClientRect(); S.p = Math.min(S.P.n - 0.01, Math.max(0, ((e.clientX - r.left) / r.width) * S.P.n)); pause(); paint(1); };
    o.addEventListener("pointerdown", (e) => { o.setPointerCapture(e.pointerId); go(e); }); o.addEventListener("pointermove", (e) => { if (e.buttons) go(e); });
    o.addEventListener("keydown", (e) => { const q = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!q) return; e.preventDefault(); pause(); S.p = Math.min(S.P.n - 0.01, Math.max(0, Math.floor(S.p) + q + 0.5)); paint(1); });
    new ResizeObserver(() => { if (S.P && DASH.current === "rhythm") paint(1); }).observe(d);
    return d;
  }
  // the colours, always in view on the map
  function mapKey() {
    const dot = (c, t) => `<span><i style="background:${c}"></i>${t}</span>`;
    $("rh-key").innerHTML = `<b>Bigger = more people</b>` + (S.show === "in" ? dot(IN, "Going in") : S.show === "out" ? dot(OUT, "Coming out") : S.P.unit === "hour" ? dot(IN, "More going in") + dot(EVEN, "Equal") + dot(OUT, "More coming out") : dot(TEAL, "In and out together"));
    $("rh-beat").textContent = `1 beat = 1 ${S.P.unit}`;
  }
  function rate() {
    const s = 60 / S.bpm, b = Math.round(S.bpm);
    $("rh-rate").textContent = `${b} breath${b === 1 ? "" : "s"} a minute`;
    $("rh-speed").setAttribute("aria-valuetext", $("rh-rate").textContent);
    $("rh-speed").title = S.P && S.P.unit === "hour" ? `One day in ${Math.round((24 / S.P.per) * s)} seconds` : `One ${S.P ? S.P.unit : "step"} in ${Math.round(s)} seconds`;
  }

  /* ---------------- card: every part has a fixed place and height ---------------- */
  const opt = (v, t, on) => `<option value="${v}"${on ? " selected" : ""}>${t}</option>`;
  const seg = (name, list, on, lab) => `<div class="seg rh-seg" role="group" aria-label="${lab}">${list.map(([v, t, note]) => `<button type="button" data-${name}="${v}" aria-pressed="${v === on}"${DASH.tip(note)}>${t}</button>`).join("")}</div>`;
  const MONTHLY = "One breath a month, from trips recorded each month.", RUSH = "One breath is half a day: morning or evening rush.";
  // the controls of the period, what one breath is, and where the numbers come from
  function picker() {
    if (S.kind === "all") return [`<div class="rh-line">Jan 2021 to Feb 2025</div>`, MONTHLY, "50 months, including the Covid closure of May 2021."];
    if (S.kind === "month") return [`<select id="rh-month" aria-label="Month">${Array.from({ length: 50 }, (_, m) => opt(m, `${MN[m % 12]} ${2021 + Math.floor(m / 12)}`, m === S.month)).join("")}</select>`, RUSH, S.month >= 44 ? "Counted hour by hour." : "The monthly total is recorded, the hours are estimated."];
    if (S.kind === "year") return [`<select id="rh-year" aria-label="Year">${[2021, 2022, 2023, 2024, 2025].map((y) => opt(y, y === 2025 ? "2025 (January and February only)" : y, y === S.year)).join("")}</select>`, MONTHLY,
      { 2021: "Covid limits all year, metro closed 10 May to 6 June.", 2022: "Covid limits until 28 February.", 2025: "The data ends in February 2025." }[S.year] || "Twelve months, January to December."];
    if (S.kind === "dates") {
      const n = Math.round((S.to - S.from) / DAY) + 1, days = `${n} day${n > 1 ? "s" : ""}`, guess = S.from < COUNTED;
      return [`<input type="date" id="rh-from" aria-label="From" min="2021-01-01" max="2025-02-28" value="${iso(S.from)}"><span>to</span><input type="date" id="rh-to" aria-label="To" min="2021-01-01" max="2025-02-28" value="${iso(S.to)}">`,
        n > 186 ? MONTHLY : n > 31 ? "One breath a day, from the total of each day." : RUSH,
        n > 186 ? "Longer than six months, so shown in whole months." : guess ? `${days}. ${n > 31 ? "Days" : "Hours"} before Sep 2024 are estimated.` : `${days}, counted ${n > 31 ? "day by day" : "hour by hour"}.`];
    }
    return [seg("avg", [["day", "Day", "One average day: a weekday, Saturday or Sunday."], ["week", "Week", "An average week, Monday to Sunday."], ["month", "Month", "Four average weeks at the level of the month you pick."]], S.avg, "Average of") +
      (S.avg === "day" ? `<select id="rh-aday" aria-label="Kind of day">${opt("wk", "Weekday", S.avgDay === "wk")}${opt("sat", "Saturday", S.avgDay === "sat")}${opt("sun", "Sunday", S.avgDay === "sun")}</select>` : S.avg === "month" ? `<select id="rh-amon" aria-label="Month to average">${MN.map((m, k) => opt(k, m, k === S.avgMon)).join("")}</select>` : ""),
      sunday() ? "One breath is a whole day, as Sundays have no rush hours." : RUSH,
      S.avg === "month" ? `Every ${MN[S.avgMon]} from Mar 2022 to Feb 2025, after Covid limits.` : "Mar 2022 to Feb 2025, after Covid limits ended."];
  }
  const lineChips = (i) => C.st[i][3].split(/[/,]/).map((l) => l.trim()).filter((l) => l && l !== "AIRPORT").map((l) => l[0] + l.slice(1).toLowerCase()).join(", ");
  function card() {
    mapKey();
    const [ctl, breathes, sub] = picker(), i = S.sel, name = i < 0 ? "All stations" : C.st[i][0];
    DASH.showCard(`<h2>Metro ECG (ridership)</h2>
      ${seg("kind", [["avg", "Average", "A typical day, week or month, from Mar 2022 to Feb 2025."], ["month", "A month", "One month, hour by hour."], ["year", "A year", "One year, month by month."], ["all", "All data", "Jan 2021 to Feb 2025, month by month."], ["dates", "Custom", "Your own dates between Jan 2021 and Feb 2025."]], S.kind, "Period")}
      <div class="rh-ctl">${ctl}</div><p class="rh-sub"><b>${breathes}</b><span id="rh-sub">${sub}</span></p>
      ${seg("show", [["both", "In and out", "Everyone using the station. The colour shows which way more of them are going."], ["in", "Going in", "Only people entering the metro."], ["out", "Coming out", "Only people leaving the metro."]], S.show, "People to show")}
      <div class="rh-st"><div><b class="rh-name" title="${esc(name)}">${esc(name)}</b><span class="note">${i < 0 ? "237 stations" : esc(lineChips(i)) + " Line"}</span></div><button type="button" class="card-back" data-pick="-1"${i < 0 ? " style=\"visibility:hidden\"" : ""}>‹ All stations</button></div>
      <div class="rh-now"><div><span><i style="background:${IN}"></i>Going in</span><b id="rh-in"></b></div><div><span><i style="background:${OUT}"></i>Coming out</span><b id="rh-out"></b></div></div>
      <h3 class="sm-h">Busiest stations, people now${DASH.ib("The stations with the most people over the whole period. They keep the same order while it plays, so you can compare them. Blue bars are people going in now, orange bars are people coming out.")}</h3>
      <ul class="rh-list">${S.P.rank.slice(0, 8).map((q) => `<li><button type="button" data-pick="${q}"${q === i ? ' class="on"' : ""}><span title="${esc(C.st[q][0])}">${esc(C.st[q][0])}</span><em><i style="background:${IN}"></i><i style="background:${OUT}"></i></em></button></li>`).join("")}</ul>`);
  }
  function paintCard() {
    const P = S.P, s = Math.min(P.n - 1, Math.floor(S.p)), v = (k) => (S.sel < 0 ? P.tot[k][s] : P.a[k][s * N + S.sel]), per = P.unit === "hour" ? "an hour" : "a day";
    const set = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; };
    set("rh-date", P.date(s)); set("rh-clock", P.clock(s)); set("rh-in", `${big(v(0))} ${per}`); set("rh-out", `${big(v(1))} ${per}`);
    const m = P.mon ? P.mon(s) : -1;
    set("rh-note", P.avg ? "Average" : P.shut && P.shut(s) ? "Metro closed, second Covid wave" : (P.unit === "month" || P.unit === "day") && NOTE[m] ? NOTE[m] : P.unit === "month" ? "Recorded trips" : P.est(s) ? "Estimated from the monthly total" : "Counted");
    set("rh-who", `ECG: ${S.sel < 0 ? "all stations" : C.st[S.sel][0]}`);
    if (!P.top) { P.top = 1; for (const q of P.rank.slice(0, 8)) for (let k = 0; k < 2; k++) for (let j = 0; j < P.n; j++) P.top = Math.max(P.top, P.a[k][j * N + q]); }
    document.querySelectorAll(".rh-list button").forEach((b) => { const q = +b.dataset.pick, bars = b.querySelectorAll("em i"); [0, 1].forEach((k) => { bars[k].style.width = `${(100 * P.a[k][s * N + q]) / P.top}%`; }); });
    const o = $("rh-over"); o.setAttribute("aria-valuemin", 0); o.setAttribute("aria-valuemax", P.n - 1); o.setAttribute("aria-valuenow", s); o.setAttribute("aria-valuetext", `${P.date(s)}, ${P.clock(s)}`);
  }
  let lastCard = 0;
  function paint(all) { drawMap(); drawEkg(); drawOver(); const n = performance.now(); if (all || n - lastCard > 90) { lastCard = n; paintCard(); } }

  /* ---------------- running ---------------- */
  function frame(ts) {
    S.raf = 0; if (!S.playing || DASH.current !== "rhythm") return;
    const dt = S.last ? Math.min(0.1, (ts - S.last) / 1000) : 0; S.last = ts;
    S.p = (S.p + dt / secPerStep()) % S.P.n; paint();
    S.raf = requestAnimationFrame(frame);
  }
  function playBtn() { const b = $("rh-play"); if (b) { b.textContent = S.playing ? "Pause ❚❚" : "Play ▶"; b.classList.toggle("on", S.playing); } }
  function play() { if (!S.P) return; S.playing = true; S.last = 0; playBtn(); if (!S.raf) S.raf = requestAnimationFrame(frame); }
  function pause() { S.playing = false; if (S.raf) cancelAnimationFrame(S.raf); S.raf = 0; playBtn(); }
  let job = 0;
  async function load(go) {
    const id = ++job, was = S.playing || go; pause();
    let P; try { P = await build(); } catch (e) { if (id === job) DASH.showCard(`<h2>Could not load the data</h2><p>${esc(e.message)}</p>`); return; }
    if (id !== job || DASH.current !== "rhythm") return;
    S.P = P; S.p = P.unit === "hour" ? 1 : 0; $("rh-info").hidden = true;
    setSeries(); card(); drawNames(); rate(); paint(1); if (go || (was && !still)) play();
  }
  /* The tab opens on a card with a description; nothing moves until the reader presses Run simulation. */
  function waiting(on) { S.ran = !on; dock().hidden = on; $("rh-key").hidden = on; }
  function cardIntro() {
    waiting(true);
    DASH.showCard(`<h2>Metro ECG (ridership)</h2>
      <p>Watch Delhi's metro stations breathe. Each bubble swells as more people use the station and shrinks as they thin out. The strip below the map draws the same people as an ECG.</p>
      <div class="rh-intro">${beatSvg("hour")}</div>
      <p>It starts with an average weekday. You can then pick other dates, a station and the speed.</p>
      <p class="note small">Delhi Metro Rail Corporation counts and trips, Jan 2021 to Feb 2025, through Delhi Transport Stack.</p>
      <button type="button" class="sm-run" data-act="run">Run simulation</button>`);
  }
  async function run() { waiting(false); await load(true); DASH.resetView(); }
  function select(i) { S.sel = i; setSeries(); card(); drawNames(); paint(1); }

  function onCard(e) {
    if (DASH.current !== "rhythm") return; const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.act === "run") run(); else if (d.kind) { S.kind = d.kind; load(); } else if (d.avg) { S.avg = d.avg; load(); }
    else if (d.show) { S.show = d.show; card(); paint(1); } else if (d.pick != null) select(+d.pick === S.sel ? -1 : +d.pick);
  }
  function onChange(e) {
    if (DASH.current !== "rhythm") return; const t = e.target, v = t.value;
    if (t.id === "rh-month") S.month = +v; else if (t.id === "rh-year") S.year = +v; else if (t.id === "rh-aday") S.avgDay = v; else if (t.id === "rh-amon") S.avgMon = +v;
    else if (t.id === "rh-from" || t.id === "rh-to") {
      const q = parse(v); if (!(q >= FIRST && q <= LAST)) { $("rh-sub").textContent = "Pick dates from 1 Jan 2021 to 28 Feb 2025."; return; }
      if (t.id === "rh-from") { S.from = q; if (S.to < q) S.to = Math.min(LAST, q + 6 * DAY); } else { S.to = q; if (S.from > q) S.from = Math.max(FIRST, q - 6 * DAY); }
    } else return;
    load();
  }
  $("card-body").addEventListener("click", onCard); $("card-body").addEventListener("change", onChange);

  const row = (c, t) => `<div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default"><span class="sw sw-dot" style="background:${c}"></span><span>${t}</span></div>`;
  DASH.register({
    id: "rhythm",
    question: "How busy is each Delhi metro station, hour by hour and year by year?",
    searchLabel: "Find a metro station", searchHint: "Type a station, for example Rajiv Chowk",
    legendHtml: () => `<div class="lg-group"><div class="lg-head"><span class="lg-name" style="font-weight:700">Stations</span><span></span><button type="button" class="lg-exp" aria-expanded="true" aria-label="Show or hide the key">▾</button></div>
      <div class="lg-items" style="padding-left:var(--s2)">${row(IN, "More people going in")}${row(EVEN, "In and out about equal")}${row(OUT, "More people coming out")}${row(TEAL, "Days and months: in and out together")}
      <div class="lg-note">Area of the bubble = people using the station in that hour, day or month. Small grey dots have no counts.</div></div></div>`,
    how: `<ol><li>Press <b>Run simulation</b> on the card when you are ready.</li><li>Pick a period on the card: an average day, week or month, one month, one year, all the data, or your own dates.</li><li>Press <b>Play</b>. Move the speed slider right to breathe faster, up to the pace of a person at rest (12 or more breaths a minute).</li><li>Click a station, or find it in the search box, to see its own numbers and ECG.</li><li>Drag along the ridership chart to move through time.</li></ol>`,
    method: `<p>Each bubble shows the people using a station at that moment, not a running total. It swells as more go in or come out and shrinks as they thin out.</p>
      <p><b>Up to 31 days</b>, bubbles follow the hourly counts. An ordinary weekday has two breaths, the morning and the evening rush; a Sunday has one long breath. <b>Longer periods</b> take one breath a day, or one a month beyond six months, and the size of the breath is the ridership.</p>
      <p><b>Estimated hours.</b> Hourly counts exist only from Sep 2024 to Feb 2025. For earlier dates, the average week of those six months is scaled, station by station, to the trips recorded in that month. Averages are scaled the same way, to the mean of three full years.</p>`,
    assumptions: `<ul><li>The shape of a station's day has not changed since 2021; only its level has.</li><li>Averages use Mar 2022 to Feb 2025. Jan 2021 to Feb 2022 is left out, as the metro ran under Covid limits or was closed.</li><li>Thirteen unusual days, such as Diwali, public holidays and the Delhi election, are left out of the average week.</li><li>An average month is four average weeks at that month's level.</li></ul>`,
    limitations: `<ul><li>Rebuilt for Sep and Nov 2024, the estimated hours were 10% to 13% away from the real counts, station by station. Expect more for 2021 and 2022, and holidays before Sep 2024 are not visible.</li>
      <li>The hourly files hold 3% to 11% more exits than entries, with no reason given. They are shown as counted.</li><li>Feb 2025 has no monthly trips file, so it uses the hourly counts, which run a little lower.</li><li>No counts for the Airport Line's own stations or the Noida Aqua Line. Changing trains is not counted.</li><li>Movement within an hour is smoothed.</li></ul>`,
    sources: `<ul><li>Hourly entries and exits (Sep 2024 to Feb 2025) and monthly station to station trips (Jan 2021 to Jan 2025): Delhi Metro Rail Corporation, through Delhi Transport Stack. Counts are rounded for this page.</li><li>Covid dates: National Herald (Dec 2021), Business Standard (1 Mar 2022).</li><li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors.</li></ul><p class="note">Prepared December 2026.</p>`,
    onCardClose() { pause(); },
    onClear() { if (S.ran) select(-1); else cardIntro(); },
    async onShow(m) {
      cardIntro();
      await ready; if (DASH.current !== "rhythm") return;
      DASH.setSearch(C.st.map((s, i) => ({ group: "Metro stations", label: s[0], sub: lineChips(i) + " Line", go: async () => { if (!S.ran) await run(); select(i); m.flyTo({ center: [s[1], s[2]], zoom: Math.max(m.getZoom(), 11.5), offset: innerWidth < 900 ? [0, 0] : [-200, -100], duration: 600 }); } })));
    },
    onLeave() {
      pause(); job++;                                    // a period still loading is dropped
      Object.assign(S, { kind: "avg", avg: "day", avgDay: "wk", show: "both", sel: -1, p: 0, P: null });
      waiting(true); $("rh-info").hidden = true; for (const s of ["rh_st", "rh_names"]) map.getSource(s).setData(EMPTY);
    },
    init(m) {
      map = m; const z = (r) => ["interpolate", ["exponential", 1.4], ["zoom"], 8, ["*", 0.55, r], 10, r, 14, ["*", 3, r]];
      for (const s of ["rh_lines", "rh_nod", "rh_st", "rh_names"]) m.addSource(s, { type: "geojson", data: EMPTY });
      m.addLayer({ id: "rh-lines", type: "line", source: "rh_lines", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-opacity": 0.45, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.5, 14, 4] } });
      m.addLayer({ id: "rh-nod", type: "circle", source: "rh_nod", paint: { "circle-radius": 2, "circle-color": "#8a8f95" } });
      m.addLayer({ id: "rh-st", type: "circle", source: "rh_st", layout: { "circle-sort-key": ["-", 0, ["get", "k"]] }, paint: { "circle-radius": z(["get", "r"]), "circle-color": ["get", "c"], "circle-opacity": ["get", "o"], "circle-stroke-color": ["get", "e"], "circle-stroke-width": ["get", "w"], "circle-stroke-opacity": ["get", "o"] } });
      // an unseen, steady target, so a station can be clicked even when its bubble is small
      m.addLayer({ id: "rh-hit", type: "circle", source: "rh_names", paint: { "circle-radius": 11, "circle-color": "#000", "circle-opacity": 0.001 } });
      m.addLayer({ id: "rh-names", type: "symbol", source: "rh_names", filter: ["<=", ["get", "z"], ["zoom"]], layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 1, "symbol-sort-key": ["get", "k"] }, paint: { "text-color": "#1b1d1f", "text-halo-color": "#fff", "text-halo-width": 1.8 } });
      DASH.hover(["rh-hit"], (f) => { const n = f.properties.n, i = C.st.findIndex((s) => s[0] === n), s = Math.min(S.P.n - 1, Math.floor(S.p)), per = S.P.unit === "hour" ? "an hour" : "a day"; return `${n}: ${near(S.P.a[0][s * N + i])} in, ${near(S.P.a[1][s * N + i])} out ${per}`; });
      DASH.click(["rh-hit"], (f) => { const i = C.st.findIndex((s) => s[0] === f.properties.n); select(i === S.sel ? -1 : i); });
      ready = core().then(() => {
        const fc = (a) => ({ type: "FeatureCollection", features: a });
        m.getSource("rh_lines").setData(fc(C.lines.map(([c, p]) => ({ type: "Feature", properties: { c: LINE_HEX[c] || "#F58220" }, geometry: { type: "LineString", coordinates: p } }))));
        m.getSource("rh_nod").setData(fc(C.nod.map((s) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [s[1], s[2]] } }))));
      }).catch((e) => DASH.showCard(`<h2>Could not load the data</h2><p>${esc(e.message)}</p>`));
    },
  });
  // for checks and filming: set the state by hand
  DASH.rhythm = { S, load, select, paint, pause, seek(p) { pause(); S.p = p; paint(1); }, find: (n) => C.st.findIndex((s) => s[0] === n) };
})();
