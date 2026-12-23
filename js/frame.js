/* Shared frame for every view: map, side panel boxes, card, hover label, search, map tools.
   The network map is the home view; the analysis sections are tabs. Each registers itself with
   DASH.register({...}); see tab_network.js. */
(function () {
  "use strict";
  const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
  const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#f2f1ee" } }],
                  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf" };
  const EDGE = window.NET.boundary, BOX = EDGE.bbox;   // outer boundary of the MCD area (data/boundary.js): every full view is centred on it
  const tabs = {};
  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  // GTFS times can pass 24:00 (25:44 is 1:44 am on the next day).
  function time(t) {
    if (!t) return "not in timetable";
    const [h, m] = String(t).split(":").map(Number);
    if (h >= 24) return `${String(h - 24).padStart(2, "0")}:${String(m).padStart(2, "0")} (+1 day)`;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  function num(v) { return v == null ? "not in timetable" : Number(v).toLocaleString("en-IN"); }

  async function styleOrBlank() {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(BASEMAP, { signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } catch (e) {
      console.warn("Basemap not reachable, plain background used", e);
      return BLANK;
    }
  }

  /* ---------------- legend with one main switch per mode ----------------
     groups: [{ key, label, strip: [colours], items: [{ l, label, sw, checked }], note }]
     Each item is a checkbox with data-l, as before; the main box ticks or unticks all of them. */
  function legend(groups) {
    return groups.map((g) => {
      const items = g.items.map((it) => `<label class="lg-row"><input type="checkbox" data-l="${it.l}"${it.checked === false ? "" : " checked"}>${it.sw}<span>${it.label}</span></label>`).join("");
      const strip = (g.strip || []).map((c) => `<i style="background:${c}"></i>`).join("");
      return `<div class="lg-group" data-g="${g.key}">
        <div class="lg-head"><label class="lg-main"><input type="checkbox" class="lg-master" aria-label="Show or hide all of ${esc(g.label)}"><span class="lg-name">${esc(g.label)}</span></label>
          <span class="lg-strip" aria-hidden="true">${strip}</span>
          <button type="button" class="lg-exp" aria-expanded="false" aria-label="Show the items of ${esc(g.label)}">▸</button></div>
        <div class="lg-items" hidden>${items}${g.note ? `<div class="lg-note">${g.note}</div>` : ""}</div></div>`;
    }).join("");
  }
  function bindLegend() {
    document.querySelectorAll("#box-legend .lg-group").forEach((grp) => {
      const master = grp.querySelector(".lg-master"), kids = [...grp.querySelectorAll(".lg-items input[data-l]")];
      const exp = grp.querySelector(".lg-exp"), list = grp.querySelector(".lg-items");
      exp.addEventListener("click", () => {
        const open = list.hidden; list.hidden = !open; exp.setAttribute("aria-expanded", String(open)); exp.textContent = open ? "▾" : "▸";
      });
      if (!master) return;
      const sync = () => {
        const on = kids.filter((k) => k.checked).length;
        master.checked = on > 0; master.indeterminate = on > 0 && on < kids.length;
      };
      kids.forEach((k) => k.addEventListener("change", sync));
      master.addEventListener("change", () => {
        const v = master.checked;
        kids.forEach((k) => { if (k.checked !== v) { k.checked = v; k.dispatchEvent(new Event("change")); } });
        sync();
      });
      sync();
    });
  }

  /* ---------------- side panel: thin bar when folded, sections in the reader's order ---------------- */
  const SVG = {
    search: '<circle cx="10" cy="10" r="6"/><path d="M15 15l5 5"/>',
    legend: '<rect x="4" y="5" width="4" height="4" rx="1"/><rect x="4" y="15" width="4" height="4" rx="1"/><path d="M11 7h9M11 17h9"/>',
    how: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5"/><path d="M12 17.5v.1"/>',
    method: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>',
    assumptions: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    limitations: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.1"/>',
    sources: '<path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8 12h8M8 16h8"/>',
  };
  const SEC = { "box-legend": ["legend", "Legend"], "box-how": ["how", "How to use"], "box-method": ["method", "Method"],
    "box-assumptions": ["assumptions", "Assumptions"], "box-limitations": ["limitations", "Limitations"], "box-sources": ["sources", "Notes and sources"] };
  function panelSections(setPanel) {
    const panel = $("panel"), rail = $("rail");
    const boxes = () => [...panel.querySelectorAll("details.box")];
    const KEY = "dash-panel-order";
    try {   // the reader's own order, kept between visits
      const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
      saved.forEach((id) => { const b = $(id); if (b) panel.appendChild(b); });
    } catch (e) { /* storage off: default order */ }
    // the note on moving sections sits under them, and at the top while any section is open
    const hint = $("panel-hint"), placeHint = () => { if (boxes().some((b) => b.open)) $("search").before(hint); else panel.append(hint); };
    boxes().forEach((b) => b.addEventListener("toggle", placeHint)); placeHint();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(boxes().map((b) => b.id))); } catch (e) { /* ignore */ } };
    const drawRail = () => {
      rail.innerHTML = `<button type="button" data-go="search" title="Find" aria-label="Find"><svg viewBox="0 0 24 24">${SVG.search}</svg></button>` +
        boxes().map((b) => `<button type="button" data-go="${b.id}" title="${SEC[b.id][1]}" aria-label="${SEC[b.id][1]}"><svg viewBox="0 0 24 24">${SVG[SEC[b.id][0]]}</svg></button>`).join("");
    };
    drawRail();
    // folded: anywhere on the bar reopens the panel as it was; an icon opens that section alone
    panel.addEventListener("click", (e) => {
      if (!$("layout").classList.contains("panel-off")) return;
      const b = e.target.closest("[data-go]");
      if (b) {
        if (b.dataset.go === "search") setTimeout(() => $("search-box").focus(), 230);
        else boxes().forEach((x) => { x.open = x.id === b.dataset.go; });
      }
      setPanel(false);
      if (b && b.dataset.go !== "search") setTimeout(() => $(b.dataset.go).scrollIntoView({ block: "start", behavior: "smooth" }), 240);
    });
    // drag a section's title to move it; Alt + arrow keys on a title do the same
    let drag = null;
    boxes().forEach((b) => {
      const sm = b.querySelector("summary"); sm.draggable = true; sm.title = "Click to open or close. Drag to move this section.";
      sm.addEventListener("dragstart", (e) => { drag = b; b.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", b.id); });
      sm.addEventListener("dragend", () => { if (drag) drag.classList.remove("dragging"); boxes().forEach((x) => x.classList.remove("drop-before")); drag = null; });
      b.addEventListener("dragover", (e) => { if (!drag || drag === b) return; e.preventDefault(); boxes().forEach((x) => x.classList.toggle("drop-before", x === b)); });
      b.addEventListener("drop", (e) => { if (!drag || drag === b) return; e.preventDefault(); b.before(drag); b.classList.remove("drop-before"); save(); drawRail(); });
      sm.addEventListener("keydown", (e) => {
        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault(); const all = boxes(), i = all.indexOf(b);
        if (e.key === "ArrowUp" && i > 0) all[i - 1].before(b); else if (e.key === "ArrowDown" && i < all.length - 1) all[i + 1].after(b);
        sm.focus(); save(); drawRail();
      });
    });
  }

  /* ---------------- search with results grouped by kind ---------------- */
  const search = { items: [], shown: [], active: -1 };
  function renderSearch(q) {
    const list = $("search-list"), box = $("search-box");
    q = q.trim().toLowerCase();
    if (!q) { list.hidden = true; box.setAttribute("aria-expanded", "false"); return; }
    const starts = [], has = [];
    for (const it of search.items) {
      const n = it.label.toLowerCase();
      if (n.startsWith(q)) starts.push(it); else if (n.includes(q)) has.push(it);
    }
    const hits = starts.concat(has);
    const groups = new Map();
    hits.forEach((it) => { const g = it.group || "Results"; if (!groups.has(g)) groups.set(g, []); if (groups.get(g).length < 8) groups.get(g).push(it); });
    const order = DASH.searchOrder || [];
    const keys = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    search.shown = []; let html = "";
    keys.forEach((g) => {
      html += `<li class="sg" role="presentation">${esc(g)}</li>`;
      groups.get(g).forEach((it) => { search.shown.push(it); html += `<li role="option" id="so-${search.shown.length - 1}" data-i="${search.shown.length - 1}">${esc(it.label)}${it.sub ? `<span>${esc(it.sub)}</span>` : ""}</li>`; });
    });
    if (!search.shown.length) html = `<li class="sg">No match</li>`;
    list.innerHTML = html; list.hidden = false; box.setAttribute("aria-expanded", "true");
    search.active = -1;
  }
  function pick(i) {
    const it = search.shown[i]; if (!it) return;
    $("search-list").hidden = true; $("search-box").value = ""; $("search-box").placeholder = it.label;
    it.go();
    // on a phone the search sits below the map: bring the map back into view
    if (window.innerWidth < 900) { $("search-box").blur(); setTimeout(() => window.scrollTo({ top: Math.max(0, $("map").getBoundingClientRect().top + window.scrollY - 4), behavior: "smooth" }), 80); }
  }

  /* ---------------- what each figure on a card means ----------------
     DASH.dl(rows) draws label / value rows; a row's third item, or this glossary, adds an (i) button. */
  const INFO = {
    "Routes through stop": "How many bus routes have timetabled trips that stop here. A route number running both ways counts once.",
    "Buses a day": "Timetabled bus departures from this stop on a weekday, all routes and both directions added up (bus timetable v32).",
    "Buses an hour, 8 to 10 am": "Average timetabled departures in an hour between 8 and 10 am, all routes at this stop together.",
    "First bus": "Earliest timetabled departure from this stop. Times after midnight carry “+1 day”.",
    "Last bus": "Latest timetabled departure from this stop. Times after midnight carry “+1 day”.",
    "Fare stage": "Whether the timetable marks this stop as a fare stage, where the bus fare steps up. “Not marked” can also mean the operator did not mark stages.",
    "Operator": "The bus operator named in the timetable.",
    "Trips a day (this direction)": "Timetabled trips on a weekday in the direction shown. The other direction is a separate route on the map.",
    "First departure": "Earliest timetabled departure from the first stop.",
    "Last departure": "Latest timetabled departure from the first stop.",
    "Trip time in timetable": "Scheduled time from the first stop to the last. Real trips are often slower; see the journeys tab for live speeds.",
    "Length": "Length along the route's drawn path on the map.",
    "Timetable speed": "Length divided by the timetabled trip time, so the average speed the timetable assumes, stops included.",
    "Fare stages marked": "Whether the timetable marks the stops where the fare steps up.",
    "Trains a weekday (all lines, both ways)": "Timetabled train departures from this station on a weekday, every line and direction added up.",
    "Trains a weekday (this direction)": "Timetabled trains on a weekday from the first station, in the direction shown.",
    "First train": "Earliest timetabled train at this station.",
    "Last train": "Latest timetabled train at this station. Times after midnight carry “+1 day”.",
    "Station type": "Elevated, underground or at grade, as listed by DMRC.",
    "Interchange": "Whether you can change between metro lines inside this station.",
    "Lifts": "Number of lifts in the DMRC station file.",
    "Gates on the map": "Entry and exit gates placed on the map from the DMRC gate sheet, after cleaning out wrong points.",
    "Parking: cycles": "Cycle parking spaces in the DMRC parking file.",
    "Parking: two-wheelers": "Two-wheeler parking spaces in the DMRC parking file.",
    "Parking: cars": "Car parking spaces in the DMRC parking file.",
    "Stretch": "The new stretch of line this station is on.",
    "Status, Dec 2026": "Open or not yet open, from government announcements up to December 2026.",
    "Opened": "Date the stretch opened to passengers.",
    "Trains": "Whether this station has trains in the published timetable.",
    "Trains a day (both ways)": "Timetabled trains a day at this station, both directions added up.",
    "Trains a day (one direction)": "Timetabled trains a day in one direction.",
    "Length in the timetable": "Length of the part of the corridor that has trains in the published timetable.",
    "Type": "Whether this is a station, a depot (where trains are kept and serviced), or both.",
    "Hours": "First and last vehicle the survey saw on this route.",
    "Typical gap between vehicles": "Usual wait between one vehicle and the next on this route, from the survey.",
    "Stops": "Number of stops on the route.",
    "Trip time": "Typical time from one end of the route to the other, from the survey.",
    "Modes": "Kinds of shared vehicle seen at this stop, such as shared autos or e-rickshaws.",
    "Leads to": "The road or place the gate opens onto, from the DMRC gate sheet.",
    "Distance from station point": "Straight-line distance from the gate to the station's point on the map.",
    "Area": "Area of the locality or sub-locality.",
    "Main MCD ward": "The Municipal Corporation of Delhi ward that covers most of this locality.",
    "Middle walk to": "Median walking distance on the road network: half of the locality's area is closer than this to the nearest stop or station of the kind chosen on the map.",
    "Bus stops inside": "Bus stops in the timetable that lie inside the locality.",
    "Metro gates and stations inside": "Metro gates, or station points where no gate is known, inside the locality.",
    "Walks start from": "Where the walks are measured from: the station's usable gates, or its point on the map when no gate is known.",
    "Gates, and distance from the station symbol": "Each gate the walks start from, with the place it opens onto (DMRC gate sheet) and its straight-line distance from the station symbol. Large interchange stations have gates a few hundred metres from the symbol, so walks can start well away from it.",
    "Bus stops within a 1 km walk": "Bus stops you can reach on foot within 1 km of a gate, along roads, not as the crow flies.",
    "Nearest bus stop": "The bus stop with the shortest walk from any gate, at 4.5 km/h.",
    "Bus routes at these stops": "Different bus routes that stop at any of the bus stops within the 1 km walk.",
  };
  function ib(text) {
    return text ? `<button type="button" class="ib" aria-expanded="false" aria-label="What this means" title="What this means" data-info="${esc(text)}">i</button>` : "";
  }
  function infoFor(k) {
    if (INFO[k]) return INFO[k];
    return k.startsWith("Middle walk to") ? INFO["Middle walk to"] : "";
  }
  function dl(rows) {
    return `<dl>${rows.filter(Boolean).map(([k, v, info]) => `<dt>${esc(k)}${ib(info === undefined ? infoFor(k) : info)}</dt><dd>${v}</dd>`).join("")}</dl>`;
  }
  // open or close the explanation under the row (or heading) that holds an (i) button
  function toggleInfo(btn) {
    if (btn._it) { btn._it.remove(); btn._it = null; btn.setAttribute("aria-expanded", "false"); return; }
    const host = btn.closest("dt, h3, h2, th, summary, .jr-chart-h, .jr-tag, li, p") || btn.parentElement;
    let el;
    if (host.tagName === "DT") { el = document.createElement("div"); el.className = "it"; host.nextElementSibling.after(el); }
    else { el = document.createElement("p"); el.className = "it-block"; (host.tagName === "TH" ? host.closest("table") : host.closest(".jr-chart-h") || host).after(el); }
    el.textContent = btn.dataset.info; btn._it = el; btn.setAttribute("aria-expanded", "true");
  }

  /* ---------------- back button: sub-selections made from a card ---------------- */
  const nav = { stack: [], busy: false };
  function setBack() {
    const b = $("card-back"); if (!b) return;
    b.hidden = !nav.stack.length; $("card").classList.toggle("has-back", nav.stack.length > 0);
    if (nav.stack.length) b.title = "Back to " + nav.stack[nav.stack.length - 1].label;
  }

  /* ---------------- hover notes ----------------
     DASH.tip(text) gives a button a note that appears on hover or keyboard focus. */
  const tip = (text) => (text ? ` data-tip="${esc(text)}"` : "");
  function bindTips() {
    const box = document.createElement("div"); box.className = "tipbox"; box.id = "tipbox"; box.setAttribute("role", "tooltip"); box.hidden = true; document.body.appendChild(box);
    let on = null, wait = 0;
    const hide = () => { clearTimeout(wait); if (on) on.removeAttribute("aria-describedby"); on = null; box.hidden = true; };
    const show = (el) => {
      if (el === on) return; hide(); on = el;
      wait = setTimeout(() => {
        if (!el.isConnected) return;
        box.textContent = el.dataset.tip; box.hidden = false; el.setAttribute("aria-describedby", "tipbox");
        const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), below = a.bottom + 6 + b.height < window.innerHeight;
        box.style.left = Math.max(8, Math.min(window.innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2)) + "px";
        box.style.top = (below ? a.bottom + 6 : a.top - b.height - 6) + "px";
      }, 250);
    };
    document.addEventListener("pointerover", (e) => { if (e.pointerType === "touch") return; const el = e.target.closest && e.target.closest("[data-tip]"); if (el) show(el); else if (on) hide(); });
    document.addEventListener("focusin", (e) => { if (e.target.matches("[data-tip]:focus-visible")) show(e.target); });
    document.addEventListener("focusout", hide); document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
    document.addEventListener("scroll", hide, true); document.documentElement.addEventListener("pointerleave", hide);
  }

  /* ---------------- days of data ----------------
     data/days.js lists the days each day-by-day section has. The seven days up to the latest one are buttons;
     anything earlier is picked under Older. A pick calls the section's onDay("YYYY-MM-DD"). */
  const DAY_MS = 864e5, asDate = (d) => new Date(d + "T00:00:00Z"), fmt = (d, o) => asDate(d).toLocaleDateString("en-GB", { timeZone: "UTC", ...o }).replace("Sept", "Sep").replace(",", "");
  const days = {
    all: (kind) => window.DAYS[kind],
    latest: (kind) => window.DAYS[kind][window.DAYS[kind].length - 1],
    week(kind) { const end = asDate(Object.values(window.DAYS).flat().sort().pop()); return days.all(kind).filter((d) => end - asDate(d) < 7 * DAY_MS); },
    short: (d) => fmt(d, { day: "numeric", month: "short" }),
    full: (d) => fmt(d, { weekday: "long", day: "numeric", month: "short", year: "numeric" }),
    // "18 to 22 Dec 2026"
    range(kind) {
      const l = days.all(kind), a = l[0], b = l[l.length - 1], y = { day: "numeric", month: "short", year: "numeric" };
      return a === b ? fmt(b, y) : `${fmt(a, a.slice(0, 7) === b.slice(0, 7) ? { day: "numeric" } : a.slice(0, 4) === b.slice(0, 4) ? { day: "numeric", month: "short" } : y)} to ${fmt(b, y)}`;
    },
    // earlier days, newest first, grouped by month
    older(kind, cur) {
      const week = days.week(kind), old = days.all(kind).filter((d) => !week.includes(d)).reverse();
      if (!old.length) return `<p class="note small">No older days yet. Days move here once they are more than a week behind the latest one.</p>`;
      const months = [...new Set(old.map((d) => d.slice(0, 7)))];
      return `<label>Older day <select data-older-day><option value="">Choose a date</option>${months.map((m) => `<optgroup label="${fmt(m + "-01", { month: "long", year: "numeric" })}">${old.filter((d) => d.startsWith(m)).map((d) => `<option value="${d}"${d === cur ? " selected" : ""}>${fmt(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</option>`).join("")}</optgroup>`).join("")}</select></label>`;
    },
    bar(kind, cur) {
      const week = days.week(kind), old = cur != null && !week.includes(cur);
      return `<div class="seg day-seg" role="group" aria-label="Day">${week.map((d) => `<button type="button" data-date="${d}" aria-pressed="${d === cur}"${tip(days.full(d))}>${days.short(d)}<small>${fmt(d, { weekday: "short" })}</small></button>`).join("")}<button type="button" data-older aria-pressed="${old}" aria-expanded="${old}"${tip("Pick a day from before the last week")}>Older<small>days</small></button></div>
        <div class="day-older"${old ? "" : " hidden"}>${days.older(kind, cur)}</div>`;
    },
  };
  function bindDays() {
    const pickDay = (d) => { const t = tabs[DASH.current]; if (d && t && t.onDay) t.onDay(d); };
    $("card-body").addEventListener("click", (e) => {
      const b = e.target.closest("[data-date], [data-older]"); if (!b) return;
      if (b.dataset.date) { pickDay(b.dataset.date); return; }
      const box = $("card-body").querySelector(".day-older"); box.hidden = !box.hidden; b.setAttribute("aria-expanded", String(!box.hidden));
    });
    $("card-body").addEventListener("change", (e) => { if (e.target.matches("[data-older-day]")) pickDay(e.target.value); });
  }

  const DASH = {
    esc, time, num, map: null, legend, dl, ib, INFO, days, tip,
    // From a card, open a card for one of its parts (a route of a stop, a sub-locality of a locality).
    // parent re-draws the card we came from; Back returns to it with the map selection it had.
    sub(parent, child) {
      const h = document.querySelector("#card-body h2");
      nav.stack.push({ fn: parent, label: h ? h.textContent : "the previous card" });
      nav.busy = true; try { child(); } finally { nav.busy = false; }
      setBack();
    },
    // for a card drawn later (after its data loads): set the trail it should get when it appears
    trailNext(list) { nav.stack = list; nav.keep = true; setBack(); },
    back() {
      const it = nav.stack.pop(); if (!it) return;
      nav.busy = true; try { it.fn(); } finally { nav.busy = false; }
      setBack();
    },
    register(tab) { tabs[tab.id] = tab; },
    current: null,

    // A new selection keeps the card where the reader left it: same scroll position, same sections open.
    showCard(html) {
      const card = $("card"), body = $("card-body"), was = !card.hidden;
      const top = card.scrollTop, open = new Set();
      if (was) body.querySelectorAll("details").forEach((d) => { const k = d.dataset.k || (d.querySelector("summary") || {}).textContent; if (d.open) open.add(k); });
      const oldH = was ? (body.querySelector("h2") || {}).textContent : null;
      body.innerHTML = html; card.hidden = false;
      // a new card from the map or search starts a fresh trail; redrawing the same card keeps it
      if (nav.keep) nav.keep = false;
      else if (!nav.busy && (body.querySelector("h2") || {}).textContent !== oldH) nav.stack = [];
      setBack();
      if (was) {
        body.querySelectorAll("details").forEach((d) => { const k = d.dataset.k || (d.querySelector("summary") || {}).textContent; if (open.has(k)) d.open = true; });
        card.scrollTop = top;
      } else card.scrollTop = 0;
    },
    // Clear every selection on the current view: card, highlights and (where a tab has one) its origin.
    clear() {
      $("card").hidden = true; nav.stack = []; setBack(); const t = tabs[DASH.current];
      if (t) { if (t.onClear) t.onClear(); else if (t.onCardClose) t.onCardClose(); }
      $("search-box").value = ""; DASH.resetView();
    },
    hideCard() { $("card").hidden = true; nav.stack = []; setBack(); const t = tabs[DASH.current]; if (t && t.onCardClose) t.onCardClose(); },
    // padding that keeps a fitted shape clear of the card and the map tools
    pad() {
      if (window.innerWidth < 900) {
        // phone and small tablet: keep the drawing clear of the tools at the top and the card at the bottom
        const wrap = $("map").getBoundingClientRect(), tools = $("map-tools").getBoundingClientRect(), card = $("card").getBoundingClientRect();
        const top = Math.max(40, tools.height ? tools.bottom - wrap.top + 12 : 40);
        const bottom = $("card").hidden ? 30 : Math.max(30, wrap.bottom - card.top + 12);
        return wrap.height - top - bottom < 120 ? 30 : { top, bottom, left: 24, right: 24 };
      }
      return { top: 64, bottom: 48, left: 56, right: $("card").hidden || $("card").classList.contains("folded") ? 56 : 460 };
    },

    // Hover label for a list of layer ids; label(f) returns the text.
    hover(layers, label) {
      const map = DASH.map;
      const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: "hover", offset: 8, maxWidth: "280px" });
      layers.forEach((id) => {
        map.on("mousemove", id, (e) => {
          map.getCanvas().style.cursor = "pointer";
          pop.setLngLat(e.lngLat).setHTML(esc(label(e.features[0], id))).addTo(map);
        });
        map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; pop.remove(); });
      });
    },

    // Click: the top-most feature among the given layers (in priority order) opens a card.
    click(layers, open) {
      const map = DASH.map;
      map.on("click", (e) => {
        const box = [[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]];
        for (const id of layers) {
          if (!map.getLayer(id) || map.getLayoutProperty(id, "visibility") === "none") continue;
          const f = map.queryRenderedFeatures(box, { layers: [id] });
          if (f.length) { open(f[0], id, e); return; }
        }
      });
    },

    fill(tab) {
      $("tab-question").textContent = tab.question;
      $("box-how").querySelector(".box-body").innerHTML = tab.how;
      $("box-legend").querySelector(".box-body").innerHTML = (typeof tab.legendHtml === "function" ? tab.legendHtml() : tab.legendHtml) + EDGE_KEY;
      $("box-method").querySelector(".box-body").innerHTML = tab.method;
      $("box-assumptions").querySelector(".box-body").innerHTML = tab.assumptions;
      $("box-limitations").querySelector(".box-body").innerHTML = tab.limitations;
      $("box-sources").querySelector(".box-body").innerHTML = tab.sources;
      const tools = $("map-tools");
      const th = typeof tab.toolsHtml === "function" ? tab.toolsHtml() : tab.toolsHtml;
      tools.innerHTML = th || "";
      tools.hidden = !th;
      document.documentElement.style.setProperty("--tools-h", th ? tools.offsetHeight + 8 + "px" : "0px");
    },

    // Show one view: hide the layers of the others, build it on first use, refill the panel.
    show(id) {
      const map = DASH.map, tab = tabs[id];
      if (!tab || DASH.current === id) return;
      const old = tabs[DASH.current];
      if (old) {
        DASH.hideCard(); if (old.onLeave) old.onLeave();   // a simulation goes back to its opening card
        old._vis = {};
        old._layers.forEach((l) => { if (map.getLayer(l)) { old._vis[l] = map.getLayoutProperty(l, "visibility") || "visible"; map.setLayoutProperty(l, "visibility", "none"); } });
      }
      DASH.current = id;
      if (!tab._layers) {
        const before = new Set(map.getStyle().layers.map((l) => l.id));
        tab.init(map);
        tab._layers = map.getStyle().layers.map((l) => l.id).filter((l) => !before.has(l));
      } else {
        Object.entries(tab._vis || {}).forEach(([l, v]) => map.getLayer(l) && map.setLayoutProperty(l, "visibility", v));
        DASH.setSearch(tab.searchItems || []);
      }
      DASH.fill(tab);
      if (tab.afterFill) tab.afterFill(map);
      bindLegend();
      // the legend is redrawn with its default ticks, so make the layers follow them
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => cb.dispatchEvent(new Event("change")));
      liftBoundary(map, tab);
      if (tab.onShow) tab.onShow(map);
      document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
      document.body.classList.toggle("on-network", id === "network");
      document.body.dataset.tab = id;
      $("search-box").value = "";
      $("search-box").placeholder = tab.searchHint || "Type a name";
      document.querySelector('label[for="search-box"]').textContent = tab.searchLabel || "Find a stop or station";
      DASH.searchOrder = tab.searchOrder || [];
      DASH.resetView(old ? 500 : 0);
      if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
    },

    setSearch(items) {
      if (DASH.current && tabs[DASH.current]) tabs[DASH.current].searchItems = items;
      search.items = items;
    },
    // The full view: the boundary in the middle of the part of the map that nothing covers.
    resetView(ms = 700) {
      view.moving = true; DASH.map.fitBounds(BOX, { padding: homePad(), bearing: 0, pitch: 0, duration: ms }); view.moving = false; view.home = true;
    },
  };
  window.DASH = DASH;

  /* ---------------- full view and the MCD boundary ---------------- */
  const view = { home: true, was: false, moving: false };
  function homePad() {
    if (window.innerWidth <= 900) {   // the card sits under the map here, so only the tools can cover it
      const wrap = $("map").getBoundingClientRect(), t = $("map-tools").getBoundingClientRect(), top = t.height ? t.bottom - wrap.top : 0;
      return { top: top + 16, bottom: 16, left: 16, right: 16 };
    }
    const wrap = $("map").getBoundingClientRect(), at = (id) => { const e = $(id), r = e && e.getBoundingClientRect(); return r && r.width && r.height ? r : null; };
    const card = $("card").classList.contains("folded") ? null : at("card"), dock = at("rh-dock");
    const right = card ? wrap.right - card.left : 0, bottom = dock ? wrap.bottom - dock.top : 0;
    const top = Math.max(0, ...["map-tools", "rh-key"].map(at).filter((r) => r && r.left < wrap.right - right - 8).map((r) => r.bottom - wrap.top));
    const m = Math.min(28, (wrap.height - top - bottom) * 0.05);
    return { top: top + m, bottom: bottom + m, left: m, right: right + m };
  }
  const rehome = () => { if (view.home) DASH.resetView(300); };
  // The boundary is drawn on every view: above the areas of a section, below its lines, points and names.
  const EDGE_LAYERS = ["mcd-inner", "mcd-outer"];
  function addBoundary(map) {
    map.addSource("mcd", { type: "geojson", data: EDGE });
    const line = (id, k, paint) => map.addLayer({ id, type: "line", source: "mcd", filter: ["==", ["get", "k"], k], layout: { "line-join": "round" }, paint: { "line-color": "#4a4f55", ...paint } });
    line("mcd-inner", "inner", { "line-width": 1.25, "line-dasharray": [3, 2] }); line("mcd-outer", "outer", { "line-width": 2 });
  }
  function liftBoundary(map, tab) {
    const over = tab._layers.find((l) => map.getLayer(l) && !["fill", "raster", "heatmap"].includes(map.getLayer(l).type));
    EDGE_LAYERS.forEach((l) => map.moveLayer(l, over));
  }
  const EDGE_KEY = `<div class="mcd-key"><div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default"><i></i><span>MCD boundary</span></div>
    <div class="lg-row" style="grid-template-columns:32px 1fr;cursor:default"><i class="in"></i><span>NDMC and Delhi Cantonment, not under MCD</span></div></div>`;

  // Full-view button under the zoom buttons
  class ResetControl {
    onAdd() {
      const d = document.createElement("div"); d.className = "maplibregl-ctrl maplibregl-ctrl-group";
      d.innerHTML = `<button type="button" class="reset-view" title="Show all of Delhi" aria-label="Show all of Delhi">⤢</button>`;
      d.querySelector("button").addEventListener("click", () => DASH.resetView());
      return d;
    }
    onRemove() {}
  }

  async function start() {
    const style = await styleOrBlank();
    const map = new maplibregl.Map({
      container: "map", style, bounds: BOX, fitBoundsOptions: { padding: 28 }, minZoom: 7, maxZoom: 18,
      attributionControl: { compact: true, customAttribution: "Transport Stack (GNCTD, IIIT Delhi) · Rail stretches: © OpenStreetMap contributors" },
      preserveDrawingBuffer: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), "top-left");
    // North button: the compass needle turns with the map; a tap turns the map back to north up.
    // Touch screens always show it (two fingers rotate the map); with a mouse it shows once the map is turned.
    const north = () => document.body.classList.toggle("map-turned", Math.abs(map.getBearing()) > 0.5);
    map.on("rotate", north); north();
    map.addControl(new ResetControl(), "top-left");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
    DASH.map = map;
    // a full view stays centred when the window, the side panel or the card changes size; a view the reader moved is left alone
    // (a resize also fires "movestart" just before "resize", so the state before it is kept for that moment)
    map.on("movestart", () => { if (view.moving) return; view.was = view.home; view.home = false; Promise.resolve().then(() => { view.was = false; }); });
    map.on("resize", () => { if (view.was) view.home = true; if (view.home && DASH.current) DASH.resetView(0); });
    $("card-close").addEventListener("click", () => { DASH.hideCard(); rehome(); });
    $("card-min").addEventListener("click", () => {
      const c = $("card"), on = c.classList.toggle("folded");
      $("card-min").textContent = on ? "+" : "–"; $("card-min").setAttribute("aria-expanded", String(!on));
      $("card-min").setAttribute("aria-label", on ? "Open the card" : "Fold the card"); rehome();
    });
    bindDays(); bindTips();
    $("map-clear").addEventListener("click", DASH.clear);
    $("card-back").addEventListener("click", DASH.back);
    $("card").addEventListener("scroll", () => $("card").classList.toggle("scrolled", $("card").scrollTop > 4), { passive: true });
    document.addEventListener("click", (e) => { const b = e.target.closest(".ib"); if (b) { e.preventDefault(); e.stopPropagation(); toggleInfo(b); } }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { DASH.hideCard(); rehome(); } });

    // search box
    const box = $("search-box"), list = $("search-list");
    box.addEventListener("input", () => renderSearch(box.value));
    box.addEventListener("focus", () => box.value && renderSearch(box.value));
    box.addEventListener("keydown", (e) => {
      const opts = list.querySelectorAll('[role="option"]');
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); if (!opts.length) return;
        search.active = (search.active + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
        opts.forEach((o, i) => o.classList.toggle("on", i === search.active));
        box.setAttribute("aria-activedescendant", `so-${search.active}`);
        opts[search.active].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") { e.preventDefault(); pick(search.active >= 0 ? search.active : 0); }
      else if (e.key === "Escape") { list.hidden = true; }
    });
    list.addEventListener("mousedown", (e) => { const li = e.target.closest("[data-i]"); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
    box.addEventListener("blur", () => setTimeout(() => { list.hidden = true; }, 150));

    // collapsible side panel: folds to a thin bar of section shortcuts
    const setPanel = (hide) => {
      $("layout").classList.toggle("panel-off", hide);
      $("panel-toggle").setAttribute("aria-expanded", String(!hide));
      $("panel-toggle").textContent = hide ? "›" : "‹";
      $("panel-toggle").title = hide ? "Show the side panel" : "Fold the side panel to a bar";
      setTimeout(() => map.resize(), 220);
    };
    $("panel-toggle").addEventListener("click", () => setPanel(!$("layout").classList.contains("panel-off")));
    panelSections(setPanel);

    // links to sections anywhere in the text (href="#coverage" and so on)
    window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (tabs[id]) DASH.show(id); });

    map.on("load", async () => {
      addBoundary(map);
      if (window.ICONS) await window.ICONS.add(map);
      document.querySelectorAll(".tab").forEach((b) => {
        if (tabs[b.dataset.tab]) { b.disabled = false; b.removeAttribute("title"); b.addEventListener("click", () => DASH.show(b.dataset.tab)); }
      });
      const first = location.hash.slice(1);
      DASH.show(tabs[first] ? first : "network");
      $("loading").remove();
    });
  }
  window.addEventListener("DOMContentLoaded", start);
})();
