/* Section: Neighbourhood to neighbourhood. Data: data/journeys_index.js (window.JIDX) and one file per
   origin, data/journeys/o_<id>.js (window.JRN[id]), loaded on click; both built by
   scripts/dashboard/11_journeys (11a to 11d). Locality outlines from data/coverage.js (tab 2). */
(function () {
  "use strict";
  const { esc, num } = DASH;
  const X = window.JIDX, COV = window.COV, N = window.NET;
  if (!X || !COV) return;
  window.JRN = window.JRN || {};
  const C = X.consts, F = X.fares;

  // Modes for the cheapest-mode map. Change colours here only.
  const MODE = {
    walk: { lbl: "Walk", hex: "#4d9221" },
    bus: { lbl: "Bus", hex: "#0b5563" },
    metro: { lbl: "Metro (with bus or last mile)", hex: "#7b3294" },
    erick: { lbl: "E-rickshaw", hex: "#e08214" },
    auto: { lbl: "Auto", hex: "#d6b400" },
    tw: { lbl: "Two-wheeler (own)", hex: "#de77ae" },
    car: { lbl: "Car (own)", hex: "#9e0142" },
    cab: { lbl: "Cab (app)", hex: "#4575b4" },
    none: { lbl: "No option found", hex: "#d4d6d9" },
  };
  const GROUP = { pt: "Public transport", ipt: "IPT only", own: "Own vehicle or walk" };
  const ALPH = (() => { let s = ""; for (let c = 35; c < 127; c++) if (c !== 92 && c !== 39) s += String.fromCharCode(c); return s; })();
  const locById = new Map(X.loc.map((l, i) => [l[0], { i, id: l[0], n: l[1], xy: [l[2], l[3]], src: l[4] }]));
  const routeF = N ? new Map(N.bus_routes.features.map((f) => [String(f.properties.id), f])) : new Map();

  const S = { o: null, d: null, di: 12, women: false, ac: true, own: true, open: null, inc: 30000 };
  // a newly chosen pair or time keeps the same block open (Cheapest, Shortest time ...), but not a numbered "other option"
  const keepOpen = () => (typeof S.open === "string" && S.open[0] !== "o" ? S.open : null);
  // Value of time: monthly income spread over 22 working days of 8 hours (176 hours), per minute.
  const WORK_MIN = 22 * 8 * 60;
  const vot = () => (S.inc > 0 ? S.inc / WORK_MIN : 0);
  const gen = (p) => p.cost + p.tot * vot();

  /* ---------------- helpers ---------------- */
  const hm = (m) => { m = Math.round(m); const h = Math.floor(m / 60) % 24, mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };
  const dur = (m) => (m == null ? "–" : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")} min`);
  const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
  const rs = (v) => (v === 0 ? "Free" : `₹${Math.round(v)}`);
  const dec = (base, str, i) => { if (!str || i >= str.length || str[i] === " ") return null; return base + ALPH.indexOf(str[i]); };
  const depMin = () => X.deps[S.di];
  const hour = () => Math.floor(depMin() / 60) % 24;
  // Road speed by hour: car speed = weekday median from the hourly Google Maps travel times on 24 Delhi
  // routes (Shubham's congestion collection, see 13_road_speeds.py); other modes keep their ratio to the car.
  const RS = window.ROADSPD;
  const roadKmh = () => (RS ? RS.kmh[hour()] : C.car_kmh * X.speed_rel[hour()]);
  const speed = (kmh) => kmh * X.speed_rel[hour()];              // autos and cabs: bus speed pattern
  const pspeed = (kmh) => (kmh / C.car_kmh) * roadKmh();         // own two-wheeler and car
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const rsWhen = () => (RS ? `${MONTHS[+RS.month.slice(5) - 1]} ${RS.month.slice(0, 4)}` : "");

  // fares (tables from dashboard/tables/fares)
  const busFare = (stages) => (S.women ? 0 : (S.ac ? F.bus_ac : F.bus_nonac)[Math.min(stages, F.bus_ac.length) - 1]);
  const metroFare = (k) => { for (const [to, f] of F.metro) if (k <= to) return f; return F.metro[F.metro.length - 1][1]; };
  const night = () => hour() >= 23 || hour() < 5;
  const autoFare = (m) => { const k = m / 1000; return Math.round((30 + Math.max(0, k - 1.5) * 11) * (night() ? 1.25 : 1)); };
  const erickFare = (m) => { const k = m / 1000; return 10 + 5 * Math.max(0, Math.ceil(k - 2 - 1e-9)); };
  const cabBase = (m) => { const k = Math.max(3, m / 1000); return Math.round(40 + 20 * (k - 1)); };
  const rideMin = (m) => C.ride_wait_min + m / 1000 / C.ride_kmh * 60;
  const walkMin = (m) => m / 1000 / C.walk_kmh * 60;

  /* ---------------- build every option for one pair at the chosen departure ---------------- */
  // A first or last mile of a public transport journey: walk up to 1 km, otherwise each ride on offer.
  function mileChoices(m, er) {
    if (m <= C.max_walk_m) return [{ mode: "walk", lbl: `Walk ${km(m)}`, fare: 0 }];
    const out = [];
    if (er >= 0 && er <= C.erick_max_m) out.push({ mode: "erick", lbl: `E-rickshaw ${km(er)}`, fare: erickFare(er) });
    out.push({ mode: "auto", lbl: `Auto ${km(m)}`, fare: autoFare(m) });
    const b = cabBase(m);
    out.push({ mode: "cab", lbl: `Cab ${km(m)}`, fare: b, range: [Math.round(b * 0.5), b * 2] });
    return out;
  }
  function ptFare(legs) {
    let f = 0, mk = 0;
    legs.forEach((l, i) => {
      if (l[0][0] === "m") { mk += l[3]; const nx = legs[i + 1]; if (!nx || nx[0][0] !== "m") { f += metroFare(mk); mk = 0; } }
      else f += busFare(l[3]);
    });
    return f;
  }
  function options(o, d) {
    const R = window.JRN[o]; if (!R) return [];
    const di = S.di, out = [], dl = locById.get(d), road = R.r[dl.i], er = R.e[dl.i];
    (R.j[d] || []).forEach((p, k) => {
      const [cls, am, em, aer, eer, legs, xf, tb, ts, ib, is] = p;
      const tot = dec(tb, ts, di); if (tot == null) return;
      const ivt = dec(ib, is, Math.floor(di / 4));
      const accT = am <= C.max_walk_m ? walkMin(am) : rideMin(am), egrT = em <= C.max_walk_m ? walkMin(em) : rideMin(em);
      const wait = Math.max(0, tot - (ivt || 0) - accT - egrT - xf.reduce((a, b) => a + b, 0));
      const fare = ptFare(legs), hasM = legs.some((l) => l[0][0] === "m");
      mileChoices(am, aer).forEach((a) => mileChoices(em, eer).forEach((e) => {
        const cost = fare + a.fare + e.fare;
        out.push({ g: "pt", cls, k, mode: hasM ? "metro" : "bus", tot, ivt, wait, legs, xf, a, e, am, em, aer, eer, fare, cost,
          range: a.range || e.range ? [fare + (a.range ? a.range[0] : a.fare) + (e.range ? e.range[0] : e.fare), fare + (a.range ? a.range[1] : a.fare) + (e.range ? e.range[1] : e.fare)] : null,
          title: legs.map((l) => routeName(l[0])).join(" → ") });
      }));
    });
    if (road >= 0) {
      if (road <= 2000) out.push({ g: "own", mode: "walk", tot: walkMin(road), cost: 0, title: `Walk ${km(road)}` });
      if (er >= 0 && er <= C.erick_max_m) out.push({ g: "ipt", mode: "erick", tot: C.ride_wait_min + er / 1000 / C.erick_kmh * 60, cost: erickFare(er), title: `E-rickshaw ${km(er)}` });
      out.push({ g: "ipt", mode: "auto", tot: C.ride_wait_min + road / 1000 / speed(C.auto_kmh) * 60, cost: autoFare(road), title: `Auto ${km(road)}` });
      const b = cabBase(road);
      out.push({ g: "ipt", mode: "cab", tot: C.ride_wait_min + road / 1000 / speed(C.cab_kmh) * 60, cost: b, range: [Math.round(b * 0.5), b * 2], title: `Cab ${km(road)}` });
      if (S.own) {
        out.push({ g: "own", mode: "tw", tot: C.park_min + road / 1000 / pspeed(C.tw_kmh) * 60, cost: Math.round(road / 1000 / C.tw_kmpl * C.petrol + C.tw_park), title: `Two-wheeler ${km(road)}` });
        out.push({ g: "own", mode: "car", tot: C.park_min + road / 1000 / pspeed(C.car_kmh) * 60, cost: Math.round(road / 1000 / C.car_kmpl * C.petrol + C.car_park), title: `Car ${km(road)}` });
      }
    }
    return out.sort((a, b) => a.cost - b.cost || a.tot - b.tot);
  }
  function routeName(key) {
    const r = X.routes[key]; if (!r) return key;
    return key[0] === "m" ? `${r[0]} Line` : `Bus ${r[0].replace(/(UP|DOWN|DWN)\d*$/i, "")}`;
  }
  const stopName = (i) => (X.stops[i] ? X.stops[i][0] : `stop ${i}`);

  /* ---------------- map of neighbourhoods (no colouring by mode: explore freely) ---------------- */
  function paint() {
    const m = DASH.map; if (!m.getSource("jr_loc")) return;
    LOCS.features.forEach((f) => { const id = +f.properties.id; f.properties.m = id === S.o ? "o" : id === S.d ? "d" : ""; });
    m.getSource("jr_loc").setData(LOCS);
    // once a pair is chosen, fade the base map and the other neighbourhoods so the routes read clearly
    const pair = S.o != null && S.d != null;
    if (m.getLayer("jr-veil")) m.setLayoutProperty("jr-veil", "visibility", pair ? "visible" : "none");
    m.setPaintProperty("jr-fill", "fill-color", ["match", ["get", "m"], "o", "#0b5563", "d", "#c2541b", pair ? "#e3e6e8" : "#cfe0e3"]);
    m.setPaintProperty("jr-fill", "fill-opacity", ["match", ["get", "m"], "o", 0.45, "d", 0.4, pair ? 0.35 : 0.55]);
    m.setPaintProperty("jr-line", "line-opacity", pair ? 0.3 : 1);
  }

  /* ---------------- loading files: journeys of an origin, road paths of a neighbourhood ---------------- */
  function loadScript(src, have, done, fail) {
    if (have()) return done();
    const s = document.createElement("script");
    s.src = src; s.onload = done; s.onerror = fail || done;
    document.head.appendChild(s);
  }
  window.ACC = window.ACC || {};
  const loadAcc = (id, done) => loadScript(`data/access/a_${id}.js`, () => !!window.ACC[id], done, () => { window.ACC[id] = {}; done(); });
  // road paths between neighbourhood points (14_road_paths.py), one file per origin, as encoded polylines
  window.RD = window.RD || {};
  const loadRoads = (o, done) => loadScript(`data/roads/r_${o}.js`, () => !!window.RD[o], done, () => { window.RD[o] = {}; done(); });
  function decodePoly(str) {
    const out = []; let i = 0, lat = 0, lng = 0;
    while (i < str.length) {
      for (const k of [0, 1]) {
        let b, sh = 0, r = 0;
        do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20);
        const dv = r & 1 ? ~(r >> 1) : r >> 1;
        if (k === 0) lat += dv; else lng += dv;
      }
      out.push([lng / 1e5, lat / 1e5]);
    }
    return out;
  }
  function roadLine(o, d) {
    const enc = window.RD[o] && window.RD[o][d];
    return enc ? decodePoly(enc) : [locById.get(o).xy, locById.get(d).xy];
  }
  function load(o, done) {
    if (window.JRN[o]) return loadAcc(o, done);
    DASH.showCard(`<p class="kind">Neighbourhood to neighbourhood</p><h2>${esc(locById.get(o).n)}</h2><p class="note">Loading journeys…</p>`);
    loadScript(`data/journeys/o_${o}.js`, () => !!window.JRN[o], () => loadAcc(o, done),
      () => DASH.showCard(`<p class="flag">The journey file for this neighbourhood could not be loaded.</p>`));
  }
  function setOrigin(o) {
    S.o = o; S.d = null; S.open = keepOpen(); clearPath();
    load(o, () => { paint(); originCard(); });
  }
  function setDest(d) {
    if (S.o == null) return setOrigin(d);
    if (d === S.o) return originCard();
    S.d = d; S.open = keepOpen(); paint();
    // Back on the journey card returns to the origin's card
    DASH.trailNext([{ fn: () => { S.d = null; clearPath(); paint(); originCard(); }, label: locById.get(S.o).n }]);
    loadAcc(d, pairCard);
  }

  /* ---------------- cards ---------------- */
  const leaving = () => `<p class="note">Leaving at <b>${hm(depMin())}</b>. Change the time and the settings at the top right of the map.</p>`;
  function bindActs() {
    document.querySelectorAll("#card-body [data-act]").forEach((b) => b.addEventListener("click", () => {
      const a = b.dataset.act;
      if (a === "swap" && S.d != null) { const d = S.o; S.pendingDest = d; setOrigin(S.d); }
      if (a === "new") { S.o = null; S.d = null; clearPath(); paint(); DASH.hideCard(); }
      if (a === "orig") { S.d = null; clearPath(); paint(); originCard(); }
    }));
  }
  function originCard() {
    const l = locById.get(S.o);
    DASH.showCard(`<p class="kind">Origin</p><h2>${esc(l.n)}</h2>${leaving()}` +
      `<p>Now click a destination on the map, or search for one.</p>` +
      `<p><button class="chip" data-act="new">Choose another origin</button></p>`);
    bindActs();
    if (S.pendingDest != null) { const d = S.pendingDest; S.pendingDest = null; setDest(d); }
  }
  function legsHtml(p) {
    const parts = [];
    parts.push(`<li><span class="jr-dot" style="background:${MODE[p.a.mode].hex}"></span>${esc(p.a.lbl)} to ${esc(stopName(p.legs[0][1]))}</li>`);
    p.legs.forEach((l, i) => {
      const isM = l[0][0] === "m", r = X.routes[l[0]] || [l[0], ""];
      parts.push(`<li><span class="jr-dot" style="background:${isM ? MODE.metro.hex : MODE.bus.hex}"></span><b>${esc(routeName(l[0]))}</b> ${isM ? "" : `<span class="note">(${esc(r[1])})</span>`} from ${esc(stopName(l[1]))} to ${esc(stopName(l[2]))}</li>`);
      if (i < p.legs.length - 1) parts.push(`<li class="note"><span class="jr-dot" style="background:#9aa0a6"></span>${p.legs[i + 1][1] === l[2] ? "Change here" : `Walk to ${esc(stopName(p.legs[i + 1][1]))}`} (${p.xf[i]} min)</li>`);
    });
    parts.push(`<li><span class="jr-dot" style="background:${MODE[p.e.mode].hex}"></span>${esc(p.e.lbl)} to the destination</li>`);
    return `<ol class="jr-legs">${parts.join("")}</ol>`;
  }

  // length of a line in metres
  function lenM(cs) {
    let d = 0;
    for (let i = 1; i < cs.length; i++) {
      const [x1, y1] = cs[i - 1], [x2, y2] = cs[i], k = Math.PI / 180;
      const a = Math.sin((y2 - y1) * k / 2) ** 2 + Math.cos(y1 * k) * Math.cos(y2 * k) * Math.sin((x2 - x1) * k / 2) ** 2;
      d += 12742000 * Math.asin(Math.sqrt(a));
    }
    return d;
  }
  const sxy = (i) => (X.stops[i] ? [X.stops[i][1], X.stops[i][2]] : null);
  // Leg by leg: time, fare and the cost of the time spent (walking, waiting and riding).
  function partsOf(p) {
    const rows = [];
    const add = (what, mins, fare, kind) => rows.push({ what, mins: Math.max(0, mins || 0), fare: fare || 0, kind });
    if (p.g !== "pt") {
      const road = window.JRN[S.o].r[locById.get(S.d).i];
      if (p.mode === "car" || p.mode === "tw") {
        const fuel = Math.round(road / 1000 / C[p.mode === "car" ? "car_kmpl" : "tw_kmpl"] * C.petrol), park = C[p.mode === "car" ? "car_park" : "tw_park"];
        add("Parking and walking to the vehicle", C.park_min, park, "park");
        add(`${MODE[p.mode].lbl.split(" (")[0]} (fuel)`, p.tot - C.park_min, fuel, p.mode);
      } else if (p.mode === "walk") add("Walk", p.tot, 0, "walk");
      else { add("Waiting for the ride", C.ride_wait_min, 0, "wait"); add(MODE[p.mode].lbl, p.tot - C.ride_wait_min, p.cost, p.mode); }
    } else {
      const accT = p.am <= C.max_walk_m ? walkMin(p.am) : rideMin(p.am), egrT = p.em <= C.max_walk_m ? walkMin(p.em) : rideMin(p.em);
      add(`${p.a.mode === "walk" ? "Walk" : MODE[p.a.mode].lbl} to the first stop`, accT, p.a.fare, p.a.mode);
      add("Waiting at stops and stations", p.wait, 0, "wait");
      const lens = p.legs.map((l) => (l[0][0] === "m" ? l[3] * 1000 : (() => { const a = sxy(l[1]), b = sxy(l[2]); return a && b ? lenM(lineFor(l[0], a, b)) : 0; })()));
      const tl = lens.reduce((x, y) => x + y, 0) || 1;
      let mk = 0;
      p.legs.forEach((l, i) => {
        const isM = l[0][0] === "m"; let fare = 0;
        if (isM) { mk += l[3]; const nx = p.legs[i + 1]; if (!nx || nx[0][0] !== "m") { fare = metroFare(mk); mk = 0; } }
        else fare = busFare(l[3]);
        add(`${routeName(l[0])}: ${stopName(l[1])} to ${stopName(l[2])}`, (p.ivt || 0) * lens[i] / tl, fare, isM ? "metro" : "bus");
        if (i < p.legs.length - 1 && p.xf[i] > 0) add(p.legs[i + 1][1] === l[2] ? "Change within the station" : "Walk to change", p.xf[i], 0, "walk");
      });
      add(`${p.e.mode === "walk" ? "Walk" : MODE[p.e.mode].lbl} from the last stop`, egrT, p.e.fare, p.e.mode);
    }
    return rows;
  }
  const KIND = { walk: ["Walking", "#9aa0a6"], wait: ["Waiting", "#e2c27a"], park: ["Parking", "#a3896b"] };
  const kindOf = (k) => KIND[k] || [MODE[k] ? MODE[k].lbl.split(" (")[0] : k, MODE[k] ? MODE[k].hex : "#6b7077"];
  // one stacked bar: segments [label, value, colour]; totals by colour group below it
  function bar(title, segs, fmt, total, info) {
    const sum = segs.reduce((x, s) => x + s[1], 0) || 1, groups = new Map();
    segs.forEach(([, v, c, g]) => { const k = g + "|" + c; groups.set(k, (groups.get(k) || 0) + v); });
    return `<div class="jr-chart"><div class="jr-chart-h"><span>${title}${DASH.ib(info)}</span><b>${total}</b></div>` +
      `<div class="jr-bar" role="img" aria-label="${esc(title)}: ${[...groups].map(([k, v]) => `${k.split("|")[0]} ${fmt(v)}`).join(", ")}">` +
      segs.filter((s) => s[1] > 0).map(([lbl, v, c, , pat]) => `<i style="flex:${v / sum};background:${pat ? `repeating-linear-gradient(45deg,${c} 0 4px,#fff 4px 6px)` : c}" title="${esc(lbl)}: ${fmt(v)}"></i>`).join("") + `</div>` +
      `<div class="jr-key">${[...groups].filter(([, v]) => v > 0).map(([k, v]) => `<span><i style="background:${k.split("|")[1]}"></i>${esc(k.split("|")[0])} ${fmt(v)}</span>`).join("")}</div></div>`;
  }
  function charts(p) {
    const v = vot(), rows = partsOf(p);
    const tSegs = rows.map((r) => { const [g, c] = kindOf(r.kind); return [r.what, r.mins, c, g]; });
    const cSegs = rows.filter((r) => r.fare > 0).map((r) => { const [g, c] = kindOf(r.kind); return [r.what, r.fare, c, g]; });
    if (v > 0) cSegs.push(["Time cost (minutes × ₹" + v.toFixed(2) + ")", p.tot * v, "#7d8a94", "Time cost", true]);
    const costTot = v > 0 ? `₹${Math.round(gen(p))}` : rs(p.cost);
    return bar("Time", tSegs, (m) => dur(m), dur(p.tot), "Door to door: walking, waiting and time in each vehicle, for the departure time chosen.") +
      (cSegs.length ? bar(v > 0 ? "Cost, fare plus time cost" : "Cost", cSegs, (x) => `₹${Math.round(x)}`, costTot,
        v > 0 ? "Fares (or fuel and parking) plus time cost. Time cost is the trip's minutes valued at your income per working minute, set in Settings (income ÷ 176 hours)." : "Fares, or fuel and parking for an own vehicle.") : `<p class="note">No fare.</p>`) +
      (p.range ? `<p class="note small">Cab fares vary from ${rs(p.range[0])} to ${rs(p.range[1])} with demand.</p>` : "");
  }
  // one option block: the summary line always; route and charts once opened (click anywhere on it)
  const PRIV = new Set(["tw", "car"]);
  // Private vehicles by fuel. Petrol mileage and price come from the journey data; the rest are set here.
  // Prices in Delhi: petrol and diesel 16 Dec 2026, CNG (IGL) from 29 Aug 2026, EV charging at the DERC rate.
  const FUELS = {
    tw: [["Petrol", C.tw_kmpl, "km a litre", C.petrol, "a litre"], ["Electric", 30, "km a kWh", 4.5, "a kWh"]],
    car: [["Petrol", C.car_kmpl, "km a litre", C.petrol, "a litre"], ["Diesel", 19, "km a litre", 95.2, "a litre"],
      ["CNG", 22, "km a kg", 86.98, "a kg"], ["Electric", 7, "km a kWh", 4.5, "a kWh"]],
  };
  const vehName = (m) => (m === "car" ? "Car" : "Two-wheeler");
  const fl = (f) => (f === "CNG" ? f : f.toLowerCase());
  const fuelNote = () => `Mileage: ` + ["tw", "car"].map((m) => `${vehName(m).toLowerCase()} ${FUELS[m].map(([f, k, ku]) => `${fl(f)} ${k} ${ku}`).join(", ")}`).join("; ") +
    `. Delhi prices: petrol ₹${C.petrol.toFixed(2)} and diesel ₹95.20 a litre (16 Dec 2026), CNG ₹86.98 a kg (IGL, since 29 Aug 2026), charging ₹4.50 a kWh (DERC rate for EV charging). ${RS ? `Car speed at ${hm(Math.floor(depMin() / 60) * 60)}: ${roadKmh().toFixed(1)} km/h, the weekday median for that hour in ${rsWhen()} on ${RS.routes} Delhi routes (Google Maps travel times in traffic); a two-wheeler is taken as ${Math.round((C.tw_kmh / C.car_kmh - 1) * 100)}% faster. ` : ""}Parking ₹${C.tw_park} for a two-wheeler and ₹${C.car_park} for a car, plus ${C.park_min} minutes to park and walk to the vehicle. Options are compared using petrol.`;
  // every vehicle and fuel on one scale: parking, fuel or charging, and time cost
  function fuelRows(pv) {
    const road = window.JRN[S.o].r[locById.get(S.d).i] / 1000, v = vot();
    const rows = [];
    pv.forEach((q) => FUELS[q.mode].forEach(([f, k, , pr]) => {
      const park = C[q.mode === "car" ? "car_park" : "tw_park"], fuel = (road / k) * pr, tc = q.tot * v;
      rows.push({ lbl: `${vehName(q.mode)}, ${fl(f)}`, park, fuel, tc, tot: park + fuel + tc, hex: MODE[q.mode].hex });
    }));
    return rows;
  }
  function fuelChart(pv) {
    const rows = fuelRows(pv), mx = Math.max(...rows.map((r) => r.tot)) || 1, v = vot();
    const seg = (val, bg, t) => (val > 0 ? `<i style="width:${(100 * val / mx).toFixed(2)}%;background:${bg}" title="${esc(t)}: ₹${Math.round(val)}"></i>` : "");
    return `<div class="jr-chart"><div class="jr-chart-h"><span>Cost by vehicle and fuel${v > 0 ? ", fare plus time cost" : ""}${DASH.ib("Each bar is one vehicle and fuel on the same scale: parking, then fuel or charging for the road distance at the mileage below, then time cost (hatched) when an income is set.")}</span></div>` +
      rows.map((r) => `<div class="jr-frow"><span>${esc(r.lbl)}</span><div class="jr-fbar" role="img" aria-label="${esc(r.lbl)}: ₹${Math.round(r.tot)}">` +
        seg(r.park, "#a3896b", "Parking") + seg(r.fuel, r.hex, "Fuel or charging") + (v > 0 ? seg(r.tc, "repeating-linear-gradient(45deg,#7d8a94 0 4px,#fff 4px 6px)", "Time cost") : "") +
        `</div><b>₹${Math.round(r.tot)}</b></div>`).join("") +
      `<div class="jr-key"><span><i style="background:#a3896b"></i>Parking</span><span><i style="background:${MODE.tw.hex}"></i><i style="background:${MODE.car.hex}"></i>Fuel or charging</span>${v > 0 ? `<span><i style="background:#7d8a94"></i>Time cost</span>` : ""}</div></div>`;
  }
  function block(p, key, tag, note, idx) {
    // a merged top block also stays open when the kept key was one of the picks it now stands for
    const open = S.open === key || (idx != null && S.open != null && S.open[0] !== "o" && (S.keyIdx[S.open] === idx || (PRIV.has(p.mode) && PRIV.has(S.ops[S.keyIdx[S.open]]?.mode))));
    const cost = p.range ? `${rs(p.cost)}<span class="note"> (${rs(p.range[0])} to ${rs(p.range[1])})</span>` : rs(p.cost);
    // a winning two-wheeler or car is shown as private transport, with both vehicles side by side
    const pv = idx != null && PRIV.has(p.mode) ? S.ops.filter((q) => PRIV.has(q.mode)).sort((a, b) => (a.mode === "tw" ? -1 : 1)) : null;
    if (pv) {
      const fr = fuelRows(pv).map((r) => r.park + r.fuel), lo = Math.round(Math.min(...fr)), hi = Math.round(Math.max(...fr));
      const line = pv.map((q) => `${vehName(q.mode)} ${dur(q.tot)}`).join(" · ") + ` · ₹${lo} to ₹${hi} by vehicle and fuel`;
      return `<div class="jr-block${open ? " on" : ""}" data-k="${key}" role="button" tabindex="0" aria-expanded="${open}">` +
        `<div class="jr-head"><div>${tag ? `<span class="jr-tag">${tag}</span>` : ""}<span class="jr-title"><i class="jr-sw" style="background:${MODE[p.mode].hex}"></i>Private transport ${esc(p.title.match(/[\d.]+ k?m$/)?.[0] || "")}</span>` +
        `<span class="gt-sub">${esc(line)}</span>${note ? `<span class="jr-same">${esc(note)}</span>` : ""}</div>` +
        `<div class="jr-num"><b>${dur(p.tot)}</b><span>${rs(p.cost)}</span></div><span class="jr-chev">${open ? "▾" : "▸"}</span></div>` +
        (open ? `<div class="jr-body">${pv.map((q) => bar(`Time, ${vehName(q.mode).toLowerCase()}`, partsOf(q).map((r) => { const [g, c] = kindOf(r.kind); return [r.what, r.mins, c, g]; }), (m) => dur(m), dur(q.tot))).join("")}${fuelChart(pv)}<p class="note small">${fuelNote()}</p></div>` : "") + `</div>`;
    }
    const sub = p.g === "pt" ? `${X.classes[p.cls]}${p.a.mode !== "walk" || p.e.mode !== "walk" ? ` · ${[p.a, p.e].filter((x) => x.mode !== "walk").map((x) => MODE[x.mode].lbl.toLowerCase()).join(" and ")} for the first or last mile` : ""}` : GROUP[p.g];
    return `<div class="jr-block${open ? " on" : ""}" data-k="${key}" role="button" tabindex="0" aria-expanded="${open}">` +
      `<div class="jr-head"><div>${tag ? `<span class="jr-tag">${tag}</span>` : ""}<span class="jr-title"><i class="jr-sw" style="background:${MODE[p.mode].hex}"></i>${esc(p.title)}</span>` +
      `<span class="gt-sub">${esc(sub)}</span>${note ? `<span class="jr-same">${esc(note)}</span>` : ""}</div>` +
      `<div class="jr-num"><b>${dur(p.tot)}</b><span>${cost}</span></div><span class="jr-chev">${open ? "▾" : "▸"}</span></div>` +
      (open ? `<div class="jr-body">${p.g === "pt" ? legsHtml(p) : ""}${charts(p)}</div>` : "") + `</div>`;
  }
  function spark() {
    const R = window.JRN[S.o], arr = R.j[S.d] || [];
    const v = X.deps.map((_, di) => { let b = null; arr.forEach((p) => { const t = dec(p[7], p[8], di); if (t != null && (b == null || t < b)) b = t; }); return b; });
    const ok = v.filter((x) => x != null); if (!ok.length) return "";
    const mx = Math.max(...ok), W = 300, H = 56, bw = W / v.length;
    const bars = v.map((t, i) => (t == null ? "" : `<rect data-di="${i}" x="${(i * bw).toFixed(1)}" y="${(H - (t / mx) * (H - 4)).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${((t / mx) * (H - 4)).toFixed(1)}" fill="${i === S.di ? "#0b5563" : "#b9c8cb"}"><title>${hm(X.deps[i])}: ${dur(t)}</title></rect>`)).join("");
    return `<h3>Fastest public transport time by departure, 6 am to 11 pm${DASH.ib("Each bar is one departure time, every 15 minutes. Its height is the quickest bus or metro journey found leaving then. The dark bar is the time chosen.")}</h3><svg class="jr-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fastest public transport time ranges from ${dur(Math.min(...ok))} to ${dur(mx)} over the day">${bars}</svg>` +
      `<p class="note">From ${dur(Math.min(...ok))} to ${dur(mx)} over the day. Click a bar to pick that time.</p>`;
  }
  // the five fastest distinct public transport journeys (one per stored option)
  function topPT(ops) {
    const seen = new Set(), out = [];
    ops.map((p, i) => [p, i]).filter(([p]) => p.g === "pt").sort((a, b) => a[0].tot - b[0].tot || a[0].cost - b[0].cost)
      .forEach(([p, i]) => { if (!seen.has(p.k) && out.length < 5) { seen.add(p.k); out.push(i); } });
    return out;
  }
  function pairCard() {
    const o = locById.get(S.o), d = locById.get(S.d), R = window.JRN[S.o];
    const ops = options(S.o, S.d);
    S.ops = ops;
    const road = R.r[d.i];
    let html = `<p class="kind">Journey</p><h2>${esc(o.n)} to ${esc(d.n)}</h2>${leaving()}` +
      `<p class="note">${road >= 0 ? `${km(road)} by road. ` : ""}${S.women ? "Free bus travel for women. " : ""}${S.ac ? "AC bus fares." : "Non-AC bus fares."}</p>`;
    let primary = null, roadI = -1;
    if (!ops.length) html += `<p class="flag">No option found from this neighbourhood's journey point.</p>`;
    else {
      const fastest = ops.reduce((a, b) => (b.tot < a.tot ? b : a));
      const iF = ops.indexOf(fastest);
      const v = vot();
      const iG = v > 0 ? ops.reduce((bi, p, i) => (gen(p) < gen(ops[bi]) - 1e-9 || (Math.abs(gen(p) - gen(ops[bi])) < 1e-9 && p.tot < ops[bi].tot) ? i : bi), 0) : -1;
      const fareTag = v > 0 ? "Cheapest (fare only)" : "Cheapest";
      // One block per distinct option: when the cheapest by fare, the cheapest with time cost and the
      // shortest are the same journey, they share a block whose label names every reason it is picked.
      const picks = [["cheap", 0, fareTag]];
      if (iG >= 0) picks.push(["gen", iG, "Cheapest with time cost"]);
      picks.push(["fast", iF, "Shortest time"]);
      const blocks = [];
      picks.forEach(([k, i, t]) => {
        const same = (j) => j === i || (PRIV.has(ops[j].mode) && PRIV.has(ops[i].mode));
        const b = blocks.find((x) => same(x[1]));
        if (b) b[2].push(t); else blocks.push([k, i, [t]]);
      });
      const and = (a) => (a.length < 2 ? a[0] : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
      S.keyIdx = Object.fromEntries(picks.map(([k, i]) => [k, i]));
      html += `<h3>Options (click one for the route and its breakup)</h3>` + blocks.map(([k, i, tags]) => {
        const ks = picks.filter((x) => x[1] === i || (PRIV.has(ops[x[1]].mode) && PRIV.has(ops[i].mode))).map((x) => x[0]).join(" ");
        const tag = { "cheap gen fast": "Cheapest and shortest", "cheap gen": "Cheapest, with or without time cost", "cheap fast": v > 0 ? "Cheapest (fare only) and shortest" : "Cheapest and shortest", "gen fast": "Cheapest with time cost and shortest" }[ks] || tags[0];
        const what = PRIV.has(ops[i].mode) ? "private transport (two-wheeler or car)" : ops[i].title.replace(/ [\d.]+ k?m$/, "").toLowerCase();
        const note = tags.length > 1 ? `${and(tags.map((t, n) => (n ? t.toLowerCase() : t)))} are ${tags.length === 2 ? "both" : "all"} the same option here: ${what}.` : "";
        return block(ops[i], k, tag, note, i);
      }).join("");
      const shown = new Set(blocks.map((x) => x[1]));
      if (blocks.some((x) => PRIV.has(ops[x[1]].mode))) ops.forEach((q, j) => { if (PRIV.has(q.mode)) shown.add(j); });
      const rest = ops.map((p, i) => [p, i]).filter(([, i]) => !shown.has(i));
      if (rest.length) {
        html += `<details class="jr-more" data-k="more"><summary>Other options (${rest.length})</summary>`;
        ["pt", "ipt", "own"].forEach((g) => {
          const r = rest.filter(([p]) => p.g === g); if (!r.length) return;
          html += `<h3>${GROUP[g]}</h3>${r.map(([p, i]) => block(p, "o" + i)).join("")}`;
        });
        html += `</details>`;
      }
      if (!ops.some((p) => p.g === "pt")) html += `<p class="flag">No public transport journey was found: no stop within reach, or no trip at this time.</p>`;
      html += spark();
      const oi = S.open == null ? -1 : S.open[0] === "o" ? +S.open.slice(1) : (S.keyIdx[S.open] ?? -1);
      primary = oi >= 0 && ops[oi] && ops[oi].g === "pt" ? oi : (topPT(ops)[0] ?? -1);
      // an open block by road (own vehicle, cab, auto, e-rickshaw, walk): its road path is drawn in colour, the bus and metro options in grey
      if (oi >= 0 && ops[oi] && ops[oi].g !== "pt") roadI = oi;
    }
    html += `<p class="note small">One person, one way. The map draws the open option in colour (by road for private transport, cabs and autos) and the fastest bus and metro journeys in grey. Click any route on the map to open it here.</p>` +
      `<p><button class="chip" data-act="swap">Swap direction</button> <button class="chip" data-act="orig">Back to origin</button> <button class="chip" data-act="new">New origin</button></p>`;
    DASH.showCard(html);
    bindActs();
    document.querySelectorAll("#card-body .jr-block").forEach((b) => {
      const go = () => { S.open = b.classList.contains("on") ? null : b.dataset.k; pairCard(); };
      b.addEventListener("click", (e) => { if (!e.target.closest(".jr-body")) go(); });
      b.addEventListener("keydown", (e) => { if (e.target === b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go(); } });
    });
    document.querySelectorAll("#card-body .jr-spark rect").forEach((r) => r.addEventListener("click", () => setDep(+r.dataset.di)));
    if (ops.length) {
      const five = topPT(ops);
      if (roadI >= 0) {
        const o = S.o, d = S.d, hex = MODE[ops[roadI].mode].hex;
        loadRoads(o, () => { if (S.o === o && S.d === d) drawPaths(five.map((i) => ops[i]), { coords: roadLine(o, d), hex, i: roadI }, five); });
        return;
      }
      const order = primary != null && primary >= 0 ? [primary, ...five.filter((i) => ops[i].k !== ops[primary].k).slice(0, 4)] : five;
      drawPaths(order.map((i) => ops[i]), null, order);
    } else clearPath();
  }
  // open an option from the map: its own top block if it has one, else its block under "Other options"
  function openOpt(i) {
    const ki = S.keyIdx || {}, priv = PRIV.has(S.ops[i].mode);
    const key = Object.keys(ki).find((k) => ki[k] === i || (priv && PRIV.has(S.ops[ki[k]].mode))) || "o" + i;
    S.open = key; pairCard();
    const b = document.querySelector(`#card-body .jr-block[data-k="${key}"]`);
    if (!b) return;
    const more = b.closest("details"); if (more) more.open = true;
    const card = document.getElementById("card"); if (card.classList.contains("folded")) document.getElementById("card-min").click();
    b.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function setDep(i) {
    S.di = Math.max(0, Math.min(X.deps.length - 1, i));
    const sl = document.getElementById("jr-dep"); if (sl) { sl.value = S.di; document.getElementById("jr-dep-l").textContent = hm(depMin()); }
    S.open = keepOpen();
    if (S.d != null) pairCard(); else if (S.o != null) originCard();
  }

  /* ---------------- journeys on the map ---------------- */
  const EMPTY = { type: "FeatureCollection", features: [] };
  function nearestIdx(cs, p) { let b = 0, bd = Infinity; cs.forEach((c, i) => { const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2; if (d < bd) { bd = d; b = i; } }); return b; }
  function clip(cs, a, b) {
    const i = nearestIdx(cs, a), j = nearestIdx(cs, b);
    const seg = i <= j ? cs.slice(i, j + 1) : cs.slice(j, i + 1).reverse();
    return [a, ...seg, b];
  }
  function lineFor(key, a, b) {
    if (key[0] === "b") { const f = routeF.get(key.slice(1)); if (f && f.geometry.type === "LineString") return clip(f.geometry.coordinates, a, b); }
    if (key[0] === "m" && N) {
      const r = X.routes[key]; const f = r && N.metro.lines.features.find((x) => x.properties.ft === r[1]);
      if (f && f.geometry.type === "LineString") return clip(f.geometry.coordinates, a, b);
    }
    return [a, b];
  }
  // Google encoded polyline (precision 5) to [lon, lat] pairs
  function decode(str) {
    const out = []; let i = 0, lat = 0, lon = 0;
    while (i < str.length) {
      for (const k of [0, 1]) {
        let r = 0, s = 0, b;
        do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
        const d = r & 1 ? ~(r >> 1) : r >> 1;
        if (k === 0) lat += d; else lon += d;
      }
      out.push([lon / 1e5, lat / 1e5]);
    }
    return out;
  }
  // road path between a neighbourhood point and a stop; e-rickshaws avoid the barred roads
  function roadPath(loc, stopIdx, mode, fromStop) {
    const a = (window.ACC[loc.id] || {})[stopIdx];
    let cs = a ? decode(mode === "erick" && a[1] ? a[1] : a[0]) : [loc.xy, sxy(stopIdx)];
    if (fromStop) cs = cs.slice().reverse();
    return cs;
  }
  function drawPaths(list, road, idx) {
    const m = DASH.map; if (!m.getSource("jr_path")) return;
    if (!list.length && !road) return clearPath();
    const o = locById.get(S.o), d = locById.get(S.d), feats = [], pts = [];
    let oi = -1;
    const ln = (coords, k, r) => feats.push({ type: "Feature", properties: { k, r, i: oi }, geometry: { type: "LineString", coordinates: coords } });
    if (road) feats.push({ type: "Feature", properties: { k: "road", r: 0, c: road.hex, i: road.i }, geometry: { type: "LineString", coordinates: road.coords } });
    list.forEach((p, r0) => {
      const r = road ? r0 + 1 : r0;
      oi = idx ? idx[r0] : -1;
      const first = p.legs[0][1], last = p.legs[p.legs.length - 1][2];
      if (sxy(first)) ln(roadPath(o, first, p.a.mode, false), p.a.mode === "walk" ? "walk" : "ride", r);
      p.legs.forEach((l, i) => {
        const a = sxy(l[1]), b = sxy(l[2]); if (!a || !b) return;
        ln(lineFor(l[0], a, b), l[0][0] === "m" ? "metro" : "bus", r);
        if (r === 0) {
          pts.push({ type: "Feature", properties: { n: stopName(l[1]) }, geometry: { type: "Point", coordinates: a } });
          pts.push({ type: "Feature", properties: { n: stopName(l[2]) }, geometry: { type: "Point", coordinates: b } });
        }
        const nx = p.legs[i + 1]; if (nx && nx[1] !== l[2] && sxy(nx[1])) ln([b, sxy(nx[1])], "walk", r);
      });
      if (sxy(last)) ln(roadPath(d, last, p.e.mode, true), p.e.mode === "walk" ? "walk" : "ride", r);
    });
    m.getSource("jr_path").setData({ type: "FeatureCollection", features: feats });
    m.getSource("jr_pstops").setData({ type: "FeatureCollection", features: pts });
    const bb = new maplibregl.LngLatBounds(o.xy, o.xy); bb.extend(d.xy); feats.forEach((f) => f.geometry.coordinates.forEach((c) => bb.extend(c)));
    m.fitBounds(bb, { padding: DASH.pad(), maxZoom: 15, duration: 600 });
  }
  function clearPath() { const m = DASH.map; if (m && m.getSource("jr_path")) { m.getSource("jr_path").setData(EMPTY); m.getSource("jr_pstops").setData(EMPTY); } }

  /* ---------------- panel ---------------- */
  const LOCS = { type: "FeatureCollection", features: COV.localities.features.map((f) => ({ type: "Feature", properties: { id: f.properties.id, n: f.properties.n, m: "" }, geometry: f.geometry })) };
  const toolsHtml = () => `
    <div class="tool"><button class="chip" data-step="-1" aria-label="Earlier"${DASH.tip("Leave 15 minutes earlier")}>◀</button>
      <input type="range" id="jr-dep" min="0" max="${X.deps.length - 1}" step="1" value="${S.di}" aria-label="Departure time">
      <button class="chip" data-step="1" aria-label="Later"${DASH.tip("Leave 15 minutes later")}>▶</button><span>Leaving <b id="jr-dep-l">${hm(X.deps[S.di])}</b></span></div>
    <div class="pop"><button type="button" id="jr-set-btn" aria-expanded="false" aria-controls="jr-set"${DASH.tip("Free bus for women, AC or non-AC fares, own vehicles, and your income to value time.")}>Settings ▾</button>
      <div class="pop-body" id="jr-set" hidden>
        <label><input type="checkbox" id="jr-women"> Woman travelling (free bus)</label>
        <label><input type="checkbox" id="jr-ac" checked> AC bus fares (untick for non-AC)</label>
        <label><input type="checkbox" id="jr-own" checked> Include own car and two-wheeler</label>
        <label style="display:block;margin-top:6px">Monthly income (₹), to value time<br><input type="number" id="jr-inc" min="0" step="1000" style="width:9em" aria-label="Monthly income in rupees"></label>
        <p class="note">Time value = income ÷ 176 working hours. 0 or blank ignores time cost.</p></div></div>`;
  const legendHtml = () => `
    <div class="lg-group" data-g="areas"><div class="lg-head"><label class="lg-main"><span class="lg-name">Neighbourhoods</span></label>
      <span class="lg-strip"><i style="background:#cfe0e3"></i><i style="background:#0b5563"></i><i style="background:#c2541b"></i></span><button type="button" class="lg-exp" aria-expanded="false">▸</button></div>
      <div class="lg-items" hidden>
      <div class="lg-row"><span></span><span class="sw" style="background:#cfe0e3;border:1px solid #5f8790"></span><span>Locality (click to choose)</span></div>
      <div class="lg-row"><span></span><span class="sw" style="background:#7fa7ae;border:3px solid #0b5563"></span><span>Origin</span></div>
      <div class="lg-row"><span></span><span class="sw" style="background:#e9b49a;border:3px solid #c2541b"></span><span>Destination</span></div></div></div>
    <div class="lg-group" data-g="drawn"><div class="lg-head"><label class="lg-main"><span class="lg-name">Journeys drawn</span></label>
      <span class="lg-strip"><i style="background:${MODE.bus.hex}"></i><i style="background:${MODE.metro.hex}"></i><i style="background:#9aa0a6"></i></span><button type="button" class="lg-exp" aria-expanded="false">▸</button></div>
      <div class="lg-items" hidden>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:${MODE.bus.hex};border-top-width:4px"></span><span>Bus</span></div>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:${MODE.metro.hex};border-top-width:4px"></span><span>Metro</span></div>
      <div class="lg-row"><span></span><span class="sw sw-dash" style="border-color:#1b1d1f"></span><span>Walk (on roads)</span></div>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:${MODE.erick.hex};border-top-width:3px"></span><span>Ride to or from the stop (on roads)</span></div>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:${MODE.tw.hex};border-top-width:4px"></span><span>Road route, when a private transport, cab or auto option is open (shortest road path, motorways left out)</span></div>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:#767d84;border-top-width:3px"></span><span>Other fast bus and metro journeys</span></div></div></div>`;

  const TAB = {
    id: "journeys",
    question: "How long does a trip between two neighbourhoods take, and what does it cost, by each mode and at any time of day?",
    searchLabel: "Find a neighbourhood (origin, then destination)",
    searchHint: "Type a name, for example Sangam Vihar",
    searchOrder: ["Neighbourhoods"],
    legendHtml, toolsHtml,
    how: `<ul><li>Click a neighbourhood to start there, then click where you want to go.</li>
      <li>The card shows the cheapest and the fastest ways. Click any option for its legs and its breakup of distance, time and cost.</li>
      <li>The map draws the open option in colour: its bus and metro route, or its road route for private transport, cabs and autos. The fastest bus and metro journeys are in grey; click one on the map to open it on the card.</li>
      <li>Set the time, fares and your income at the top right of the map.</li></ul>`,
    method: `<ul><li>Each of the ${num(X.loc.length)} localities has one start and end point, in its built-up area.</li>
      <li>Bus and metro journeys are found from the timetables for every 15 minutes from 6 am to 11 pm, with up to three vehicles.</li>
      <li>Bus travel times use real bus speeds from the live bus positions, by route and hour.</li>
      <li>Walks and rides to and from stops follow the roads. E-rickshaws avoid the roads where they are banned and go up to 5 km.</li>
      <li>Fares follow the official fare charts and notifications. Own vehicles count fuel and one hour of parking.</li>
      <li>Time cost = minutes × your income per working minute (income ÷ 176 hours).</li></ul>`,
    assumptions: `<ul><li>Walking 4.5 km/h. Rides to stops 15 km/h after a 3-minute wait.</li>
      <li>Each bus boarded is a new ticket; a metro trip across lines pays one fare.</li>
      <li>Entering a metro station from the street takes 3 minutes. Changing lines inside a station takes 5 minutes, plus the wait for the next train; between stations of different names, the walk or 5 minutes, whichever is longer.</li>
      <li>Weekday timetables, no smart card discount.</li>
      <li>Private transport: ${fuelNote()} Own vehicle speeds by hour: car from ${RS ? `${Math.min(...RS.kmh).toFixed(0)} km/h (6 to 7 pm) to ${Math.max(...RS.kmh).toFixed(0)} km/h (early morning), the weekday median of ${RS.routes} Delhi routes in ${rsWhen()} from hourly Google Maps travel times in traffic` : "the bus speed pattern"}; two-wheeler ${Math.round((C.tw_kmh / C.car_kmh - 1) * 100)}% faster. Autos (${C.auto_kmh} km/h) and cabs (${C.cab_kmh} km/h) follow the hourly bus speed pattern.</li></ul>`,
    limitations: `<ul><li>One point per locality: trips from its edges can differ.</li>
      <li>Metro lines opened after 2023 and Namo Bharat in Delhi are not in the trip search yet.</li>
      <li>Shared autos, Gramin Sewa and surveyed IPT routes are not in the trip search yet.</li>
      <li>Walks between stops when changing are drawn as straight lines.</li></ul>
      <p>See where people live far from stops in <a href="#coverage">Coverage and last mile</a>.</p>`,
    sources: `<ul><li>Bus and metro timetables: Transport Stack (GNCTD, IIIT Delhi).</li>
      <li>Bus speeds: live bus positions, Open Transit Data portal, Jul 2025 to Apr 2026. Car and two-wheeler speeds: hourly Google Maps travel times in traffic on 24 Delhi routes, collected for this study (weekdays, ${rsWhen() || "n/a"}).</li>
      <li>Localities: GSDL via DataMeet (CC0). Roads: TomTom MultiNet, under CSE's licence. E-rickshaw barred roads: Transport Department notification, Dec 11 2014, and Barapulla Road (2021).</li>
      <li>Fares: DTC fare chart (2020); DMRC fares from Aug 25 2025; Delhi Gazette Jan 9 2023 (auto, taxi); Motor Vehicle Aggregator Guidelines 2025; Delhi petrol and diesel prices Dec 16 2026, IGL CNG price Aug 29 2026, DERC EV charging rate; NDMC parking charges.</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors.</li></ul>
      <p class="note">Prepared December 2026.</p>`,
    onCardClose() { S.d = null; S.open = null; clearPath(); paint(); },
    onClear() { S.o = null; S.d = null; S.open = null; clearPath(); paint(); },

    init(map) {
      map.addSource("jr_loc", { type: "geojson", data: LOCS });
      map.addSource("jr_path", { type: "geojson", data: EMPTY });
      map.addSource("jr_pstops", { type: "geojson", data: EMPTY });
      // a white veil over the base map, shown once a journey is drawn, so the routes stand out
      map.addSource("jr_veil", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[60, 0], [100, 0], [100, 45], [60, 45], [60, 0]]] } } });
      map.addLayer({ id: "jr-veil", type: "fill", source: "jr_veil", layout: { visibility: "none" }, paint: { "fill-color": "#ffffff", "fill-opacity": 0.6 } });
      map.addLayer({ id: "jr-fill", type: "fill", source: "jr_loc",
        paint: { "fill-color": ["match", ["get", "m"], "o", "#0b5563", "d", "#c2541b", "#cfe0e3"], "fill-opacity": ["match", ["get", "m"], "o", 0.45, "d", 0.4, 0.55] } });
      map.addLayer({ id: "jr-line", type: "line", source: "jr_loc", paint: { "line-color": "#5f8790", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 14, 1.4] } });
      map.addLayer({ id: "jr-od", type: "line", source: "jr_loc", filter: ["in", ["get", "m"], ["literal", ["o", "d"]]],
        paint: { "line-color": ["match", ["get", "m"], "o", "#0b5563", "#c2541b"], "line-width": 3 } });
      const r0 = ["==", ["get", "r"], 0];
      map.addLayer({ id: "jr-alt", type: "line", source: "jr_path", filter: ["!", r0], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#767d84", "line-width": ["match", ["get", "k"], "walk", 2, "ride", 2.5, 4], "line-opacity": 0.85 } });
      map.addLayer({ id: "jr-road-case", type: "line", source: "jr_path", filter: ["==", ["get", "k"], "road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 8 } });
      map.addLayer({ id: "jr-road", type: "line", source: "jr_path", filter: ["==", ["get", "k"], "road"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": 5 } });
      map.addLayer({ id: "jr-path-case", type: "line", source: "jr_path", filter: ["all", r0, ["in", ["get", "k"], ["literal", ["bus", "metro"]]]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 8 } });
      map.addLayer({ id: "jr-path", type: "line", source: "jr_path", filter: ["all", r0, ["in", ["get", "k"], ["literal", ["bus", "metro"]]]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["match", ["get", "k"], "metro", MODE.metro.hex, MODE.bus.hex], "line-width": 5 } });
      map.addLayer({ id: "jr-path-ride", type: "line", source: "jr_path", filter: ["all", r0, ["==", ["get", "k"], "ride"]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": MODE.erick.hex, "line-width": 3.5 } });
      map.addLayer({ id: "jr-path-walk", type: "line", source: "jr_path", filter: ["all", r0, ["==", ["get", "k"], "walk"]], layout: { "line-join": "round" },
        paint: { "line-color": "#1b1d1f", "line-width": 2.5, "line-dasharray": [1.5, 1.2] } });
      // a wide invisible line over every drawn journey, so a grey route can be clicked to open its option
      map.addLayer({ id: "jr-hit", type: "line", source: "jr_path", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#000", "line-width": 16, "line-opacity": 0.01 } });
      map.addLayer({ id: "jr-pstops", type: "circle", source: "jr_pstops", paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#1b1d1f", "circle-stroke-width": 2 } });

      DASH.hover(["jr-fill", "jr-hit", "jr-pstops"], (f, id) => {
        if (id === "jr-pstops") return f.properties.n;
        if (id === "jr-hit") { const p = S.ops && S.ops[+f.properties.i]; return p ? `${PRIV.has(p.mode) ? "Private transport" : p.title}, ${dur(p.tot)}: click to open` : ""; }
        const d = +f.properties.id, n = f.properties.n;
        if (S.o == null) return `${n}: click to start here`;
        if (d === S.o) return `${n} (start)`;
        return `${n}: click to go here`;
      });
      DASH.click(["jr-hit", "jr-fill"], (f, id) => {
        if (id === "jr-hit") { if (S.d != null && +f.properties.i >= 0) openOpt(+f.properties.i); return; }
        const id2 = +f.properties.id; if (S.o == null) setOrigin(id2); else setDest(id2); });
      DASH.setSearch(X.loc.map(([id, n]) => ({ group: "Neighbourhoods", label: n, go: () => (S.o == null ? setOrigin(id) : setDest(id)) })).sort((a, b) => a.label.localeCompare(b.label)));
    },
    afterFill() {
      const sl = document.getElementById("jr-dep"); sl.value = S.di; document.getElementById("jr-dep-l").textContent = hm(depMin());
      sl.addEventListener("input", () => setDep(+sl.value));
      document.querySelectorAll("#map-tools [data-step]").forEach((b) => b.addEventListener("click", () => setDep(S.di + +b.dataset.step)));
      const btn = document.getElementById("jr-set-btn"), pop = document.getElementById("jr-set");
      btn.addEventListener("click", () => { pop.hidden = !pop.hidden; btn.setAttribute("aria-expanded", String(!pop.hidden)); });
      const w = document.getElementById("jr-women"), ac = document.getElementById("jr-ac"), own = document.getElementById("jr-own");
      w.checked = S.women; ac.checked = S.ac; own.checked = S.own;
      w.addEventListener("change", () => { S.women = w.checked; setDep(S.di); });
      ac.addEventListener("change", () => { S.ac = ac.checked; setDep(S.di); });
      own.addEventListener("change", () => { S.own = own.checked; setDep(S.di); });
      const inc = document.getElementById("jr-inc"); inc.value = S.inc || "";
      inc.addEventListener("change", () => { S.inc = Math.max(0, +inc.value || 0); setDep(S.di); });
      paint();
    },
  };
  DASH.register(TAB);
})();
