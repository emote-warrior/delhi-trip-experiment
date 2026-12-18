/* Shared frame for every view: map, side panel boxes, card, hover label, search, map tools.
   The network map is the home view; the analysis sections are tabs. Each registers itself with
   DASH.register({...}); see tab_network.js. */
(function () {
  "use strict";
  const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
  const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#f2f1ee" } }],
                  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf" };
  const HOME = { center: [77.17, 28.64], zoom: 10.2 };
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
  }

  const DASH = {
    esc, time, num, map: null, legend, HOME,
    register(tab) { tabs[tab.id] = tab; },
    current: null,

    // A new selection keeps the card where the reader left it: same scroll position, same sections open.
    showCard(html) {
      const card = $("card"), body = $("card-body"), was = !card.hidden;
      const top = card.scrollTop, open = new Set();
      if (was) body.querySelectorAll("details").forEach((d) => { const k = d.dataset.k || (d.querySelector("summary") || {}).textContent; if (d.open) open.add(k); });
      body.innerHTML = html; card.hidden = false;
      if (was) {
        body.querySelectorAll("details").forEach((d) => { const k = d.dataset.k || (d.querySelector("summary") || {}).textContent; if (open.has(k)) d.open = true; });
        card.scrollTop = top;
      } else card.scrollTop = 0;
    },
    // Clear every selection on the current view: card, highlights and (where a tab has one) its origin.
    clear() {
      $("card").hidden = true; const t = tabs[DASH.current];
      if (t) { if (t.onClear) t.onClear(); else if (t.onCardClose) t.onCardClose(); }
      $("search-box").value = "";
    },
    hideCard() { $("card").hidden = true; const t = tabs[DASH.current]; if (t && t.onCardClose) t.onCardClose(); },
    // padding that keeps a fitted shape clear of the card and the map tools
    pad() {
      if (window.innerWidth < 900) return 40;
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
      $("box-legend").querySelector(".box-body").innerHTML = typeof tab.legendHtml === "function" ? tab.legendHtml() : tab.legendHtml;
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
        DASH.hideCard();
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
      if (tab.onShow) tab.onShow(map);
      document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
      document.body.classList.toggle("on-network", id === "network");
      $("search-box").value = "";
      $("search-box").placeholder = tab.searchHint || "Type a name";
      document.querySelector('label[for="search-box"]').textContent = tab.searchLabel || "Find a stop or station";
      DASH.searchOrder = tab.searchOrder || [];
      if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
    },

    setSearch(items) {
      if (DASH.current && tabs[DASH.current]) tabs[DASH.current].searchItems = items;
      search.items = items;
    },
    resetView() { DASH.map.flyTo({ ...HOME, duration: 700 }); },
  };
  window.DASH = DASH;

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
      container: "map", style, ...HOME, minZoom: 8, maxZoom: 18,
      attributionControl: { compact: true, customAttribution: "Transport Stack (GNCTD, IIIT Delhi) · Rail stretches: © OpenStreetMap contributors" },
      preserveDrawingBuffer: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.addControl(new ResetControl(), "top-left");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
    DASH.map = map;
    $("card-close").addEventListener("click", DASH.hideCard);
    $("card-min").addEventListener("click", () => {
      const c = $("card"), on = c.classList.toggle("folded");
      $("card-min").textContent = on ? "+" : "–"; $("card-min").setAttribute("aria-expanded", String(!on));
      $("card-min").setAttribute("aria-label", on ? "Open the card" : "Fold the card");
    });
    $("map-clear").addEventListener("click", DASH.clear);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") DASH.hideCard(); });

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

    // collapsible side panel
    $("panel-toggle").addEventListener("click", () => {
      const hide = !$("layout").classList.contains("panel-off");
      $("layout").classList.toggle("panel-off", hide);
      $("panel-toggle").setAttribute("aria-expanded", String(!hide));
      $("panel-toggle").textContent = hide ? "›" : "‹";
      $("panel-toggle").title = hide ? "Show the side panel" : "Hide the side panel";
      setTimeout(() => map.resize(), 220);
    });

    // links to sections anywhere in the text (href="#coverage" and so on)
    window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (tabs[id]) DASH.show(id); });

    map.on("load", async () => {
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
