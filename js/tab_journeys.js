/* Tab 4: Neighbourhood to neighbourhood. Data: data/journeys_index.js (window.JIDX) and one file per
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

  const S = { o: null, d: null, di: 12, women: false, ac: true, own: true, open: -1, inc: 30000 };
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
  const speed = (kmh) => kmh * X.speed_rel[hour()];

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
        out.push({ g: "pt", cls, k, mode: hasM ? "metro" : "bus", tot, ivt, wait, legs, xf, a, e, am, em, fare, cost,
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
        out.push({ g: "own", mode: "tw", tot: C.park_min + road / 1000 / speed(C.tw_kmh) * 60, cost: Math.round(road / 1000 / C.tw_kmpl * C.petrol + C.tw_park), title: `Two-wheeler ${km(road)}` });
        out.push({ g: "own", mode: "car", tot: C.park_min + road / 1000 / speed(C.car_kmh) * 60, cost: Math.round(road / 1000 / C.car_kmpl * C.petrol + C.car_park), title: `Car ${km(road)}` });
      }
    }
    return out.sort((a, b) => a.cost - b.cost || a.tot - b.tot);
  }
  function routeName(key) {
    const r = X.routes[key]; if (!r) return key;
    return key[0] === "m" ? `${r[0]} Line` : `Bus ${r[0].replace(/(UP|DOWN|DWN)\d*$/i, "")}`;
  }
  const stopName = (i) => (X.stops[i] ? X.stops[i][0] : `stop ${i}`);

  /* ---------------- cheapest mode for every destination ---------------- */
  function cheapestAll() {
    const o = S.o, R = window.JRN[o], res = {};
    if (!R) return res;
    X.loc.forEach(([d]) => { if (d === o) return; const ops = options(o, d); res[d] = ops.length ? ops[0].mode : "none"; });
    return res;
  }
  function paint() {
    const m = DASH.map; if (!m.getSource("jr_loc")) return;
    const best = S.o != null ? cheapestAll() : {};
    LOCS.features.forEach((f) => { f.properties.m = S.o == null ? "" : (+f.properties.id === S.o ? "origin" : best[+f.properties.id] || "none"); });
    m.getSource("jr_loc").setData(LOCS);
    const counts = {}; Object.values(best).forEach((k) => { counts[k] = (counts[k] || 0) + 1; });
    S.counts = counts;
    const el = document.getElementById("jr-counts");
    if (el) el.innerHTML = S.o == null ? "Click a neighbourhood to colour the map from it." :
      `From <b>${esc(locById.get(S.o).n)}</b> at ${hm(depMin())}: ` + Object.keys(MODE).filter((k) => counts[k]).map((k) => `${MODE[k].lbl.split(" (")[0].toLowerCase()} ${Math.round(counts[k] / (X.loc.length - 1) * 100)}%`).join(", ") + " of neighbourhoods.";
  }

  /* ---------------- loading an origin file ---------------- */
  function load(o, done) {
    if (window.JRN[o]) return done();
    const s = document.createElement("script");
    s.src = `data/journeys/o_${o}.js`; s.onload = done;
    s.onerror = () => DASH.showCard(`<p class="flag">The journey file for this neighbourhood could not be loaded.</p>`);
    document.head.appendChild(s);
    DASH.showCard(`<p class="kind">Neighbourhood to neighbourhood</p><h2>${esc(locById.get(o).n)}</h2><p class="note">Loading journeys…</p>`);
  }
  function setOrigin(o) {
    S.o = o; S.d = null; S.open = -1; clearPath();
    load(o, () => { paint(); highlight(); originCard(); });
  }
  function setDest(d) {
    if (S.o == null) return setOrigin(d);
    if (d === S.o) return originCard();
    S.d = d; S.open = -1; highlight(); pairCard();
  }

  /* ---------------- cards ---------------- */
  function controls() {
    return `<div class="jr-ctl"><button class="chip" data-step="-1" aria-label="Earlier departure">◀</button>` +
      `<span>Leaving at <b>${hm(depMin())}</b></span><button class="chip" data-step="1" aria-label="Later departure">▶</button></div>`;
  }
  function bindControls() {
    document.querySelectorAll("#card-body [data-step]").forEach((b) => b.addEventListener("click", () => setDep(S.di + +b.dataset.step)));
    document.querySelectorAll("#card-body [data-act]").forEach((b) => b.addEventListener("click", () => {
      const a = b.dataset.act;
      if (a === "swap" && S.d != null) { const d = S.o; setOrigin(S.d); S.pendingDest = d; }
      if (a === "new") { S.o = null; S.d = null; clearPath(); paint(); highlight(); DASH.hideCard(); }
      if (a === "orig") { S.d = null; clearPath(); highlight(); originCard(); }
    }));
  }
  function originCard() {
    const l = locById.get(S.o), c = S.counts || {};
    const rows = Object.keys(MODE).filter((k) => c[k]).map((k) => `<tr><td><i class="jr-sw" style="background:${MODE[k].hex}"></i>${esc(MODE[k].lbl)}</td><td>${num(c[k])}</td></tr>`).join("");
    DASH.showCard(`<p class="kind">Origin neighbourhood</p><h2>${esc(l.n)}</h2>${controls()}` +
      `<p class="note">Now click a destination on the map, or search for one. The map shows the cheapest likely way to reach every other neighbourhood from here.</p>` +
      `<h3>Cheapest likely mode, number of neighbourhoods</h3><table class="cov-table"><tbody>${rows}</tbody></table>` +
      `<p class="note">Journey point: ${esc(l.src)}.</p><p><button class="chip" data-act="new">Choose another origin</button></p>`);
    bindControls();
    if (S.pendingDest != null) { const d = S.pendingDest; S.pendingDest = null; setDest(d); }
  }
  function legsHtml(p) {
    const parts = [];
    parts.push(`<li><span class="jr-dot" style="background:${MODE[p.a.mode].hex}"></span>${esc(p.a.lbl)} to ${esc(stopName(p.legs[0][1]))}</li>`);
    p.legs.forEach((l, i) => {
      const isM = l[0][0] === "m", r = X.routes[l[0]] || [l[0], ""];
      parts.push(`<li><span class="jr-dot" style="background:${isM ? MODE.metro.hex : MODE.bus.hex}"></span><b>${esc(routeName(l[0]))}</b> ${isM ? "" : `<span class="note">(${esc(r[1])})</span>`} from ${esc(stopName(l[1]))} to ${esc(stopName(l[2]))}` +
        `<span class="note"> · ${isM ? `${l[3].toFixed(1)} km by track` : `${l[3]} fare stage${l[3] > 1 ? "s" : ""}`}</span></li>`);
      if (i < p.legs.length - 1) parts.push(`<li class="note"><span class="jr-dot" style="background:#9aa0a6"></span>${p.legs[i + 1][1] === l[2] ? "Change here" : `Walk to ${esc(stopName(p.legs[i + 1][1]))}`} (${p.xf[i]} min)</li>`);
    });
    parts.push(`<li><span class="jr-dot" style="background:${MODE[p.e.mode].hex}"></span>${esc(p.e.lbl)} to the destination</li>`);
    return `<ol class="jr-legs">${parts.join("")}</ol>`;
  }
  function optRow(p, i, tag) {
    let cost = p.range ? `${rs(p.cost)}<span class="note"> (${rs(p.range[0])} to ${rs(p.range[1])})</span>` : rs(p.cost);
    if (tag && /with time cost/.test(tag) && vot() > 0) cost += `<span class="note"> + ₹${Math.round(p.tot * vot())} time = ₹${Math.round(gen(p))}</span>`;
    const sub = p.g === "pt" ? `${X.classes[p.cls]}${p.a.mode !== "walk" || p.e.mode !== "walk" ? ` · ${[p.a, p.e].filter((x) => x.mode !== "walk").map((x) => MODE[x.mode].lbl.toLowerCase()).join(" and ")} for the last mile` : ""}` : GROUP[p.g];
    const times = p.g === "pt" ? `<span class="note">wait and change ${dur(p.wait)} · in vehicle ${dur(p.ivt)}</span>` : "";
    return `<tr data-i="${i}" class="${S.open === i ? "on" : ""}"><td><i class="jr-sw" style="background:${MODE[p.mode].hex}"></i>${tag ? `<span class="jr-tag">${tag}</span> ` : ""}<button class="jr-opt">${esc(p.title)}</button>` +
      `<span class="gt-sub">${esc(sub)}</span>${times}${S.open === i && p.g === "pt" ? legsHtml(p) : ""}</td><td class="gt-num">${dur(p.tot)}</td><td class="gt-num">${cost}</td></tr>`;
  }
  function spark() {
    // fastest public transport time at every departure of the day
    const R = window.JRN[S.o], arr = R.j[S.d] || [];
    const v = X.deps.map((_, di) => { let b = null; arr.forEach((p) => { const t = dec(p[7], p[8], di); if (t != null && (b == null || t < b)) b = t; }); return b; });
    const ok = v.filter((x) => x != null); if (!ok.length) return "";
    const mx = Math.max(...ok), W = 300, H = 56, bw = W / v.length;
    const bars = v.map((t, i) => (t == null ? "" : `<rect data-di="${i}" x="${(i * bw).toFixed(1)}" y="${(H - (t / mx) * (H - 4)).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${((t / mx) * (H - 4)).toFixed(1)}" fill="${i === S.di ? "#0b5563" : "#b9c8cb"}"><title>${hm(X.deps[i])}: ${dur(t)}</title></rect>`)).join("");
    return `<h3>Fastest public transport time by departure, 6 am to 11 pm</h3><svg class="jr-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fastest public transport time ranges from ${dur(Math.min(...ok))} to ${dur(mx)} over the day">${bars}</svg>` +
      `<p class="note">Range over the day: ${dur(Math.min(...ok))} to ${dur(mx)}. Click a bar to pick that departure.</p>`;
  }
  function pairCard() {
    const o = locById.get(S.o), d = locById.get(S.d), R = window.JRN[S.o];
    const ops = options(S.o, S.d);
    S.ops = ops;
    const road = R.r[d.i];
    let html = `<p class="kind">Journey</p><h2>${esc(o.n)} to ${esc(d.n)}</h2>${controls()}` +
      `<p class="note">${road >= 0 ? `${km(road)} by road. ` : ""}${S.women ? "Free bus travel for women applied. " : ""}${S.ac ? "AC bus fares." : "Non-AC bus fares."}</p>`;
    if (!ops.length) html += `<p class="flag">No option found from this neighbourhood's journey point.</p>`;
    else {
      const fastest = ops.reduce((a, b) => (b.tot < a.tot ? b : a));
      const iF = ops.indexOf(fastest);
      const v = vot();
      const iG = v > 0 ? ops.reduce((bi, p, i) => (gen(p) < gen(ops[bi]) - 1e-9 || (Math.abs(gen(p) - gen(ops[bi])) < 1e-9 && p.tot < ops[bi].tot) ? i : bi), 0) : -1;
      // one row per distinct option, tags joined when the same option wins more than one test
      const top = [];
      const add = (i, t) => { const r = top.find((x) => x[0] === i); if (r) r[1].push(t); else top.push([i, [t]]); };
      if (iG >= 0) add(iG, "Cheapest (with time cost)");
      add(0, v > 0 ? "Cheapest (without time cost)" : "Cheapest");
      add(iF, "Fastest");
      html += `<table class="cov-table jr-table"><thead><tr><th>Option</th><th>Time</th><th>Cost</th></tr></thead><tbody>` +
        top.map(([i, t]) => optRow(ops[i], i, t.join(", "))).join("") + `</tbody></table>`;
      if (v > 0) {
        const c = ops[0], g = ops[iG], tc = (p) => Math.round(p.tot * v);
        const lbl = (p) => esc(p.title);
        html += `<p class="note jr-tc">Time valued at ₹${v.toFixed(2)} a minute (income ₹${Math.round(S.inc).toLocaleString("en-IN")} a month). ` +
          (iG === 0
            ? `With time cost, ${lbl(c)} costs ₹${tc(c)} more (₹${Math.round(gen(c))} in all), but it still remains the cheapest.`
            : `With time cost, ${lbl(c)} costs ₹${tc(c)} more (₹${Math.round(gen(c))} in all), so the cheapest is now ${lbl(g)} at ₹${Math.round(gen(g))} (₹${Math.round(g.cost)} fare and ₹${tc(g)} time).`) + `</p>`;
      }
      const shown = new Set(top.map((x) => x[0]));
      const rest = ops.map((p, i) => [p, i]).filter(([, i]) => !shown.has(i));
      if (rest.length) {
        html += `<details class="jr-more" ${S.moreOpen ? "open" : ""}><summary>Other options (${rest.length})</summary>`;
        ["pt", "ipt", "own"].forEach((g) => {
          const r = rest.filter(([p]) => p.g === g); if (!r.length) return;
          html += `<h3>${GROUP[g]}</h3><table class="cov-table jr-table"><tbody>${r.map(([p, i]) => optRow(p, i)).join("")}</tbody></table>`;
        });
        html += `</details>`;
      }
      if (!ops.some((p) => p.g === "pt")) html += `<p class="flag">No public transport journey was found: no bus stop within the walking or ride limits, or no trip at this time.</p>`;
      html += spark();
    }
    html += `<p class="note">Cost is for one person, one way. Cab shows the base fare with the 0.5 to 2 times range the aggregator rules allow. Click an option to see its legs on the map.</p>` +
      `<p><button class="chip" data-act="swap">Swap direction</button> <button class="chip" data-act="orig">Back to origin</button> <button class="chip" data-act="new">New origin</button></p>`;
    DASH.showCard(html);
    bindControls();
    document.querySelectorAll("#card-body .jr-opt").forEach((b) => b.addEventListener("click", () => {
      const i = +b.closest("tr").dataset.i; S.open = S.open === i ? -1 : i; S.moreOpen = !!b.closest(".jr-more"); pairCard();
    }));
    document.querySelectorAll("#card-body .jr-spark rect").forEach((r) => r.addEventListener("click", () => setDep(+r.dataset.di)));
    drawPath(S.open >= 0 ? ops[S.open] : ops.find((p) => p.g === "pt"));
  }
  function setDep(i) {
    S.di = Math.max(0, Math.min(X.deps.length - 1, i));
    const sl = document.getElementById("jr-dep"); if (sl) { sl.value = S.di; document.getElementById("jr-dep-l").textContent = hm(depMin()); }
    S.open = -1; paint();
    if (S.d != null) pairCard(); else if (S.o != null) originCard();
  }

  /* ---------------- journey on the map ---------------- */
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
      const r = X.routes[key]; const f = r && N.metro.lines.features.find((x) => x.properties.ft === r[1]) ;
      if (f && f.geometry.type === "LineString") return clip(f.geometry.coordinates, a, b);
    }
    return [a, b];
  }
  function drawPath(p) {
    const m = DASH.map; if (!m.getSource("jr_path")) return;
    if (!p || p.g !== "pt") return clearPath();
    const o = locById.get(S.o), d = locById.get(S.d), feats = [], pts = [];
    const sxy = (i) => (X.stops[i] ? [X.stops[i][1], X.stops[i][2]] : null);
    const first = sxy(p.legs[0][1]), last = sxy(p.legs[p.legs.length - 1][2]);
    if (first) feats.push({ type: "Feature", properties: { k: p.a.mode === "walk" ? "walk" : "ride" }, geometry: { type: "LineString", coordinates: [o.xy, first] } });
    p.legs.forEach((l, i) => {
      const a = sxy(l[1]), b = sxy(l[2]); if (!a || !b) return;
      feats.push({ type: "Feature", properties: { k: l[0][0] === "m" ? "metro" : "bus" }, geometry: { type: "LineString", coordinates: lineFor(l[0], a, b) } });
      pts.push({ type: "Feature", properties: { n: stopName(l[1]) }, geometry: { type: "Point", coordinates: a } });
      pts.push({ type: "Feature", properties: { n: stopName(l[2]) }, geometry: { type: "Point", coordinates: b } });
      const nx = p.legs[i + 1]; if (nx && nx[1] !== l[2] && sxy(nx[1])) feats.push({ type: "Feature", properties: { k: "walk" }, geometry: { type: "LineString", coordinates: [b, sxy(nx[1])] } });
    });
    if (last) feats.push({ type: "Feature", properties: { k: p.e.mode === "walk" ? "walk" : "ride" }, geometry: { type: "LineString", coordinates: [last, d.xy] } });
    m.getSource("jr_path").setData({ type: "FeatureCollection", features: feats });
    m.getSource("jr_pstops").setData({ type: "FeatureCollection", features: pts });
    const bb = new maplibregl.LngLatBounds(o.xy, o.xy); bb.extend(d.xy); feats.forEach((f) => f.geometry.coordinates.forEach((c) => bb.extend(c)));
    const narrow = window.innerWidth < 900;
    m.fitBounds(bb, { padding: narrow ? 40 : { top: 56, bottom: 80, left: 56, right: 440 }, maxZoom: 15, duration: 600 });
  }
  function clearPath() { const m = DASH.map; if (m && m.getSource("jr_path")) { m.getSource("jr_path").setData(EMPTY); m.getSource("jr_pstops").setData(EMPTY); } }
  function highlight() {
    const m = DASH.map; if (!m.getLayer("jr-o")) return;
    m.setFilter("jr-o", ["==", ["get", "id"], S.o == null ? "__none__" : String(S.o)]);
    m.setFilter("jr-d", ["==", ["get", "id"], S.d == null ? "__none__" : String(S.d)]);
  }

  /* ---------------- panel ---------------- */
  const LOCS = { type: "FeatureCollection", features: COV.localities.features.map((f) => ({ type: "Feature", properties: { id: f.properties.id, n: f.properties.n, m: "" }, geometry: f.geometry })) };
  const PTS = { type: "FeatureCollection", features: X.loc.map(([id, n, x, y]) => ({ type: "Feature", properties: { id: String(id), n }, geometry: { type: "Point", coordinates: [x, y] } })) };
  const legendHtml = `
    <div class="lg-group"><h3>Departure time</h3>
      <input type="range" id="jr-dep" min="0" max="${X.deps.length - 1}" step="1" value="${S.di}" aria-label="Departure time" style="width:100%">
      <p class="note">Leaving at <b id="jr-dep-l">${hm(X.deps[S.di])}</b> (every 15 minutes, 6 am to 11 pm)</p></div>
    <div class="lg-group"><h3>Settings</h3>
      <label class="lg-radio"><input type="checkbox" id="jr-women"> Woman travelling (free bus travel)</label>
      <label class="lg-radio"><input type="checkbox" id="jr-ac" checked> AC bus fares (untick for non-AC)</label>
      <label class="lg-radio"><input type="checkbox" id="jr-own" checked> Count own car and two-wheeler</label>
      <label class="lg-radio" style="display:block;margin-top:6px">Your monthly income (₹), to value time<br><input type="number" id="jr-inc" min="0" step="1000" value="${S.inc}" style="width:9em" aria-label="Monthly income in rupees"></label>
      <p class="note">Time value = income ÷ 176 working hours a month. Leave blank or 0 to ignore time cost.</p></div>
    <div class="lg-group"><h3>Cheapest likely mode from the origin</h3>
      ${Object.entries(MODE).map(([, v]) => `<div class="lg-row"><span></span><span class="sw" style="background:${v.hex}"></span><span>${esc(v.lbl)}</span></div>`).join("")}
      <div class="lg-row"><span></span><span class="sw" style="background:#fff;border:3px solid #1b1d1f"></span><span>Origin</span></div>
      <div class="lg-row"><span></span><span class="sw" style="background:#fff;border:3px dashed #1b1d1f"></span><span>Destination</span></div>
      <p class="note" id="jr-counts">Click a neighbourhood to colour the map from it.</p></div>
    <div class="lg-group"><h3>Journey drawn</h3>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:${MODE.bus.hex};border-top-width:4px"></span><span>Bus</span></div>
      <div class="lg-row"><span></span><span class="sw sw-line" style="border-color:${MODE.metro.hex};border-top-width:4px"></span><span>Metro</span></div>
      <div class="lg-row"><span></span><span class="sw sw-dash" style="border-color:#1b1d1f"></span><span>Walk (straight line)</span></div>
      <div class="lg-row"><span></span><span class="sw sw-dash" style="border-color:${MODE.erick.hex}"></span><span>Ride to or from the stop (straight line)</span></div>
      <label class="lg-row"><input type="checkbox" data-l="points" checked><span class="sw sw-dot" style="background:#1b1d1f"></span><span>Journey point of each neighbourhood</span></label></div>`;

  const TAB = {
    id: "journeys",
    question: "How long does it take, and what does it cost, to go from one neighbourhood to another by each mode, at any time of day?",
    searchLabel: "Find a neighbourhood (origin, then destination)",
    searchHint: "Type a name, for example Sangam Vihar",
    legendHtml,
    how: `<ul><li>Click a neighbourhood to make it the origin. The map colours every other neighbourhood by the cheapest likely way to get there.</li>
      <li>Click a second neighbourhood for the journey card: the cheapest with and without time cost and the fastest option first, then every other option by public transport, IPT and own vehicle.</li>
      <li>Click an option to see its legs and draw it on the map. Change the departure with the slider or the arrows; the bar chart shows how the fastest public transport time changes over the day.</li>
      <li>Tick "Woman travelling" for free bus travel. Search above for a neighbourhood by name.</li>
      <li>Press <b>Clear selection</b> at the top left of the map to start again.</li></ul>`,
    method: `<ol><li>Neighbourhoods: ${num(X.loc.length)} GSDL localities. Each journey starts and ends at one point: the centre of the locality's built-up sub-localities, or a point inside the locality where it has none.</li>
      <li>Public transport: a timetable search (RAPTOR, up to three vehicles) from every locality at every departure from 6 am to 11 pm, every 15 minutes, in three runs: bus only with a walk of up to 1 km at each end; metro with a first and last mile (walk up to 1 km, or a ride up to 5 km); bus and metro together (bus stops up to 2 km).</li>
      <li>Bus routes, stops and departures from the bus timetable v32. Bus running times come from the live bus positions (Jul 2025 to Apr 2026): each route's real time against the timetable by clock hour, or the city median for that hour where a route has too little data.</li>
      <li>Metro: DMRC weekday timetable. 3 minutes added to enter a station and 5 to change lines.</li>
      <li>Walks and distances on the TomTom road network (motorways and expressways barred for walking). E-rickshaw distances avoid the 236 barred roads and Barapulla Road; e-rickshaws only up to 5 km.</li>
      <li>Every distinct journey found is kept as an option. On this page each pair shows the most used option of each kind plus one more, timed at every departure; the full list is in the tables.</li>
      <li>Fares: bus by fare stages (DTC chart 2020); metro by track distance (fares from Aug 25 2025); auto by the Jan 2023 notification (25% more 11 pm to 5 am); e-rickshaw ₹10 for 2 km then ₹5 a km; cab: AC taxi fare, minimum 3 km, 0.5 to 2 times.</li>
      <li>Own vehicle: petrol at ₹${C.petrol} a litre (Delhi, Dec 2026), ${C.car_kmpl} km a litre for a car and ${C.tw_kmpl} for a two-wheeler, plus one hour of parking (₹${C.car_park} car, ₹${C.tw_park} two-wheeler, NDMC surface rate).</li>
      <li>Cheapest likely mode: the option with the lowest cost for one person, with time as the tie-break. The map uses fare only.</li>
      <li>Cheapest with time cost: fare plus travel time valued at the user's monthly income divided by 176 working hours (22 days of 8 hours). This is a simple wage-rate value; studies often value non-work travel time at a fraction of the wage.</li></ol>`,
    assumptions: `<ul><li>Walking 4.5 km/h; rides to and from stops 15 km/h after a 3-minute wait.</li>
      <li>Road speeds by hour (car ${C.car_kmh}, two-wheeler ${C.tw_kmh}, auto ${C.auto_kmh}, cab ${C.cab_kmh} km/h on average) rise and fall with the city's bus speed by hour from the live positions; e-rickshaw 15 km/h.</li>
      <li>Every bus fare uses the AC or non-AC chart for all routes, as set; each bus boarded is a new ticket. Metro journeys across lines pay one fare on the total track distance.</li>
      <li>Own vehicle costs count fuel and parking only, not buying or upkeep.</li>
      <li>Weekday timetables; no Sunday metro fares or smart card discount.</li></ul>`,
    limitations: `<ul><li>One journey point per neighbourhood: large localities can have very different journeys from their edges.</li>
      <li>Bus timetable v32 departures may not match buses that ran; live running times are from Jul 2025 to Apr 2026 and are weak before 9 am (6 to 8 am are interpolated).</li>
      <li>The metro timetable (2023) lacks stretches opened since (Magenta and Pink Line extensions) and Namo Bharat in Delhi, so those are not used in journeys.</li>
      <li>Walks and rides are drawn as straight lines; their lengths are on the road network.</li>
      <li>Gramin Sewa, shared autos and surveyed IPT routes are not in the journey search yet.</li>
      <li>Cab and auto times ignore congestion on a given day; cab prices from apps vary within the range shown.</li></ul>`,
    sources: `<ul><li>Bus, metro timetables: Transport Stack static GTFS (GNCTD, IIIT Delhi).</li>
      <li>Bus running times: live bus positions from the Open Transit Data portal, Jul 2025 to Apr 2026.</li>
      <li>Neighbourhoods: GSDL localities via DataMeet (ramSeraph/indian_admin_boundaries, CC0).</li>
      <li>Roads: TomTom MultiNet, used under CSE's licence. E-rickshaw barred roads: Transport Department notification of Dec 11 2014 and Barapulla Road (2021).</li>
      <li>Fares: DTC fare chart (2020); DMRC fares from Aug 25 2025 (unofficial list); Delhi Gazette Jan 9 2023 (auto, taxi); Motor Vehicle Aggregator Guidelines 2025; petrol price Dec 11 2026; NDMC parking charges.</li>
      <li>Basemap: OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors. Map library: MapLibre GL JS.</li></ul>
      <p class="note">Prepared December 2026. Layers and tables can be downloaded (link to be added on publication).</p>`,
    caption: `<b>Map 4.</b> Cheapest likely mode from the chosen neighbourhood to every other, and journey options by departure time, Dec 2026.<br><b>Source:</b> Transport Stack (GNCTD, IIIT Delhi); live bus positions; GSDL; TomTom; fare notifications.`,
    onCardClose() { S.d = null; S.open = -1; clearPath(); highlight(); },
    onClear() { S.o = null; S.d = null; S.open = -1; clearPath(); paint(); highlight(); },

    init(map) {
      map.addSource("jr_loc", { type: "geojson", data: LOCS });
      map.addSource("jr_pts", { type: "geojson", data: PTS });
      map.addSource("jr_path", { type: "geojson", data: EMPTY });
      map.addSource("jr_pstops", { type: "geojson", data: EMPTY });
      const col = ["match", ["get", "m"], ...Object.entries(MODE).flatMap(([k, v]) => [k, v.hex]), "origin", "#ffffff", "#e9ebee"];
      map.addLayer({ id: "jr-fill", type: "fill", source: "jr_loc", paint: { "fill-color": col, "fill-opacity": 0.62 } });
      map.addLayer({ id: "jr-line", type: "line", source: "jr_loc", paint: { "line-color": "#ffffff", "line-width": 0.8 } });
      map.addLayer({ id: "jr-o", type: "line", source: "jr_loc", filter: ["==", ["get", "id"], "__none__"], paint: { "line-color": "#1b1d1f", "line-width": 3 } });
      map.addLayer({ id: "jr-d", type: "line", source: "jr_loc", filter: ["==", ["get", "id"], "__none__"], paint: { "line-color": "#1b1d1f", "line-width": 3, "line-dasharray": [2, 1] } });
      map.addLayer({ id: "jr-pts", type: "circle", source: "jr_pts", minzoom: 11, paint: { "circle-radius": 2.5, "circle-color": "#1b1d1f", "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });
      map.addLayer({ id: "jr-path-case", type: "line", source: "jr_path", filter: ["in", ["get", "k"], ["literal", ["bus", "metro"]]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 8 } });
      map.addLayer({ id: "jr-path", type: "line", source: "jr_path", filter: ["in", ["get", "k"], ["literal", ["bus", "metro"]]], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["match", ["get", "k"], "metro", MODE.metro.hex, MODE.bus.hex], "line-width": 5 } });
      map.addLayer({ id: "jr-path-walk", type: "line", source: "jr_path", filter: ["in", ["get", "k"], ["literal", ["walk", "ride"]]],
        paint: { "line-color": ["match", ["get", "k"], "ride", MODE.erick.hex, "#1b1d1f"], "line-width": 2.5, "line-dasharray": [1.5, 1.2] } });
      map.addLayer({ id: "jr-pstops", type: "circle", source: "jr_pstops", paint: { "circle-radius": 5, "circle-color": "#fff", "circle-stroke-color": "#1b1d1f", "circle-stroke-width": 2 } });

      DASH.hover(["jr-pstops", "jr-fill"], (f, id) => {
        if (id === "jr-pstops") return f.properties.n;
        const d = +f.properties.id, n = f.properties.n;
        if (S.o == null) return `${n}: click to start here`;
        if (d === S.o) return `${n} (origin)`;
        const ops = options(S.o, d); if (!ops.length) return `${n}: no option found`;
        const pt = ops.filter((p) => p.g === "pt");
        return `${n}: cheapest ${MODE[ops[0].mode].lbl.toLowerCase()} ${rs(ops[0].cost)}, ${dur(ops[0].tot)}` + (pt.length ? `; public transport from ${dur(Math.min(...pt.map((p) => p.tot)))}` : "");
      });
      DASH.click(["jr-fill"], (f) => { const id = +f.properties.id; if (S.o == null) setOrigin(id); else setDest(id); });
      DASH.setSearch(X.loc.map(([id, n]) => ({ label: n, go: () => (S.o == null ? setOrigin(id) : setDest(id)) })).sort((a, b) => a.label.localeCompare(b.label)));
    },
    afterFill(map) {
      const groups = { points: ["jr-pts"] };
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => cb.addEventListener("change", () => groups[cb.dataset.l].forEach((id) => map.setLayoutProperty(id, "visibility", cb.checked ? "visible" : "none"))));
      const sl = document.getElementById("jr-dep"); sl.value = S.di; document.getElementById("jr-dep-l").textContent = hm(depMin());
      sl.addEventListener("input", () => setDep(+sl.value));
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
