/* Shared frame for every tab: map, side panel boxes, card, hover label, caption, search.
   A tab registers itself with DASH.register({...}); see tab_network.js. */
(function () {
  "use strict";
  const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
  const BLANK = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#f2f1ee" } }],
                  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf" };
  const tabs = {};
  const $ = (id) => document.getElementById(id);

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  // GTFS times can pass 24:00 (25:44 is 1:44 am on the next day).
  function time(t) {
    if (!t) return "not in timetable";
    const [h, m] = String(t).split(":").map(Number);
    if (h >= 24) return `${String(h - 24).padStart(2, "0")}:${String(m).padStart(2, "0")} (next day)`;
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

  const DASH = {
    esc, time, num, map: null, searchIndex: [],
    register(tab) { tabs[tab.id] = tab; },
    current: null,

    showCard(html) { $("card-body").innerHTML = html; $("card").hidden = false; $("card").scrollTop = 0; },
    // Clear every selection on the current tab: card, highlights and (where a tab has one) its origin.
    clear() {
      $("card").hidden = true; const t = tabs[DASH.current];
      if (t) { if (t.onClear) t.onClear(); else if (t.onCardClose) t.onCardClose(); }
      $("search-box").value = "";
    },
    hideCard() { $("card").hidden = true; const t = tabs[DASH.current]; if (t && t.onCardClose) t.onCardClose(); },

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
          if (!map.getLayer(id)) continue;
          const f = map.queryRenderedFeatures(box, { layers: [id] });
          if (f.length) { open(f[0], id, e); return; }
        }
      });
    },

    fill(tab) {
      $("tab-question").textContent = tab.question;
      $("box-how").querySelector(".box-body").innerHTML = tab.how;
      $("box-legend").querySelector(".box-body").innerHTML = tab.legendHtml;
      $("box-method").querySelector(".box-body").innerHTML = tab.method;
      $("box-assumptions").querySelector(".box-body").innerHTML = tab.assumptions;
      $("box-limitations").querySelector(".box-body").innerHTML = tab.limitations;
      $("box-sources").querySelector(".box-body").innerHTML = tab.sources;
      $("caption").innerHTML = tab.caption;
      const setH = () => document.documentElement.style.setProperty("--caption-h", $("caption").offsetHeight + "px");
      setH();
      if (!DASH._resizeHooked) { window.addEventListener("resize", setH); DASH._resizeHooked = true; }
    },

    // Show one tab: hide the layers of the others, build the tab on first use, refill the panel.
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
      // the legend is redrawn with its default ticks, so make the layers follow them
      document.querySelectorAll("#box-legend input[data-l]").forEach((cb) => cb.dispatchEvent(new Event("change")));
      if (tab.onShow) tab.onShow(map);
      document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
      $("search-box").value = "";
      $("search-box").placeholder = tab.searchHint || "Type a name";
      document.querySelector('label[for="search-box"]').textContent = tab.searchLabel || "Find a stop or station";
      if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
    },

    setSearch(items) {
      if (DASH.current && tabs[DASH.current]) tabs[DASH.current].searchItems = items;
      DASH.searchIndex = items;
      const seen = new Set();
      $("search-list").innerHTML = items.filter((i) => !seen.has(i.label) && seen.add(i.label))
        .map((i) => `<option value="${esc(i.label)}"></option>`).join("");
    },
  };
  window.DASH = DASH;

  async function start() {
    const style = await styleOrBlank();
    const map = new maplibregl.Map({
      container: "map", style, center: [77.17, 28.64], zoom: 10.2, minZoom: 8, maxZoom: 18,
      attributionControl: { compact: false, customAttribution: "Transport Stack (GNCTD, IIIT Delhi) · Rail stretches: © OpenStreetMap contributors" },
      preserveDrawingBuffer: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
    DASH.map = map;
    $("card-close").addEventListener("click", DASH.hideCard);
    $("map-clear").addEventListener("click", DASH.clear);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") DASH.hideCard(); });
    $("search-box").addEventListener("change", (e) => {
      const v = e.target.value.trim().toLowerCase();
      const hit = DASH.searchIndex.find((i) => i.label.toLowerCase() === v) || DASH.searchIndex.find((i) => i.label.toLowerCase().startsWith(v));
      if (hit) { hit.go(); e.target.value = ""; e.target.placeholder = hit.label; }
    });
    map.on("load", () => {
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
