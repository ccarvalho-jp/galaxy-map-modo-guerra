/* tools/library/assets/galaxy/atlas.js - THE INTERACTIVE GALAXY MAP (row GALAXY-MAP, #4333; his words 2026-12-07: "Show lanes show everything be able to
   zoom Select sectors toggle icons everything an offical map with high production would have").
   Methods, each named where it is used: Leaflet's non-geographic map (CRS.Simple, leafletjs.com "Non-geographical maps"); the art as an AFFINE image
   overlay (src/galaxy-register.js, drawn with a CSS matrix as Leaflet's ImageOverlay is drawn with a CSS transform, and animated on zoom the same way);
   every world on ONE canvas with a spatial-grid hit test (Leaflet's canvas renderer; the Leaflet.Canvas-Markers approach); labels by zoom tier with greedy
   collision avoidance in priority order (Imhof 1975; the declutter of Mapbox GL / OpenLayers); lanes as smoothed glowing routes (Catmull-Rom through the
   stops, the official maps' "major trade routes" styling); the holders' colours and hatches are the one map layer's (src/galaxy-layer.js: Paul Tol light,
   hatching past seven, her side magenta). Reads window.GMAP (tools/library/galaxyatlas.mjs). No network: everything is beside this file. */
(function () {
  "use strict";
  const D = window.GMAP; if (!D || !window.L) { document.body.insertAdjacentHTML("beforeend", "<p style='padding:80px'>The map data or the map library could not be read.</p>"); return; }
  const her = D.view === "her";
  const S = 40;   // pixels a square at zoom 0
  const CS = D.grid.cs;   // grid units a cell of the shapes file
  const CRS = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(S, 0, S, 0) });
  const ll = (x, y) => L.latLng(y, x);
  const KEY = `gm-state-${D.view}-${D.game}`;
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } })();
  const ON = Object.assign({ art: true, terr: true, sectors: true, regions: true, grid: true, worlds: true, approx: true, wlabels: true, slabels: true, rlabels: true,
    lsuper: true, lminor: true, lsecret: true, lur: true, ground: true, fleets: true, rfleets: true, garrisons: true, fronts: true, seats: true, yards: true, stations: true,
    features: true, tangle: true, pborders: true, plabels: true, urpowers: true, urareas: true, charted: true, findables: true }, saved && saved.on);
  // READABILITY (2026-12-09, his go: "we need readability and everything else as well to be top notch"): the map opens with its panels folded (the map is
  // the page; a panel opens on its button and stays as it was left), the galaxy's own art under it, and only the layers that read at that scale
  const ST = { art: saved && saved.art != null ? saved.art : 0.85, terr: saved && saved.terr != null ? saved.terr : 0.36, which: (saved && saved.which) || null, layersOpen: !!(saved && saved.layersOpen), boxes: (saved && saved.boxes) || {} };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ on: ON, art: ST.art, terr: ST.terr, rel: [...ST.rel], which: ST.which, layersOpen: ST.layersOpen, boxes: ST.boxes })); } catch (e) { /* private mode */ } };
  // SCALE-DEPENDENT DISPLAY (every web map styles by zoom - the OpenStreetMap and Mapbox styles' minzoom; Imhof 1975: a small-scale map shows less): out
  // past FAR the map shows the regions, the powers and the great lanes; the sector outlines, the minor worlds, other powers' fleets, garrisons and sites
  // come in as you zoom in (the opening view of the whole galaxy, about zoom -0.25 on a desktop and -1.25 on a phone, is past it)
  const FAR = 0.75;

  // ------------------------------------------------------------------ the map
  const W = D.grid.cols, H = D.grid.rows;
  const map = L.map("gm-map", { crs: CRS, minZoom: -1.5, maxZoom: 7, zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 110, attributionControl: false, zoomControl: false,
    maxBounds: L.latLngBounds(ll(-7, -6), ll(W + 7, H + 6)), maxBoundsViscosity: 0.7, inertia: true, bounceAtZoomLimits: false });
  window.GM = { map, D, ON, ST };   // for the proof and the browser check
  L.control.zoom({ position: "bottomright" }).addTo(map);
  const pane = (n, z) => { const p = map.createPane(n); p.style.zIndex = z; return p; };
  pane("space", 150); pane("art", 200); pane("terr", 300); pane("lines", 330); pane("fog", 360); pane("lanes", 400); pane("over", 420); pane("cv", 450); pane("icons", 620);
  map.getPane("cv").style.pointerEvents = "none"; map.getPane("space").style.pointerEvents = "none"; map.getPane("art").style.pointerEvents = "none";
  const R = { terr: L.svg({ pane: "terr", padding: 0.6 }), lines: L.svg({ pane: "lines", padding: 0.6 }), fog: L.svg({ pane: "fog", padding: 0.6 }), lanes: L.svg({ pane: "lanes", padding: 0.6 }), over: L.svg({ pane: "over", padding: 0.6 }) };
  const z = () => map.getZoom();
  // a click opens its panel after a beat, and a double click (Leaflet's zoom in) cancels it: the double click zooms, it does not also open a panel
  let clickT = 0; const later = (fn) => { clearTimeout(clickT); clickT = setTimeout(fn, 260); };
  map.on("dblclick", () => clearTimeout(clickT));
  let sel = -1, selW = -1, pulse = null, selOutline = null, plabelsG = null;   // the selection (a sector, a world), its pulse and its outline

  // ------------------------------------------------------------------ a canvas layer that pans and zooms with the map (Leaflet's Renderer pattern)
  const CanvasLayer = L.Layer.extend({
    initialize: function (paneName, draw) { this._pane = paneName; this._draw = draw; this._raf = 0; },
    onAdd: function (m) {
      this._c = L.DomUtil.create("canvas", "gm-canvas leaflet-zoom-animated"); m.getPane(this._pane).appendChild(this._c);
      m.on("move zoom resize viewreset", this._later, this); m.on("zoomanim", this._anim, this); m.on("zoomend moveend", this._now, this); this._now();
    },
    onRemove: function (m) { L.DomUtil.remove(this._c); m.off("move zoom resize viewreset", this._later, this); m.off("zoomanim", this._anim, this); m.off("zoomend moveend", this._now, this); },
    _later: function () { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this._now(); }); },
    _anim: function (e) { const sc = this._map.getZoomScale(e.zoom, this._map.getZoom()); const off = this._map._latLngToNewLayerPoint(this._tl, e.zoom, e.center); L.DomUtil.setTransform(this._c, off, sc); },
    _now: function () {
      const m = this._map; if (!m) return; const size = m.getSize(), dpr = window.devicePixelRatio || 1;
      const tl = m.containerPointToLayerPoint([0, 0]); this._tl = m.containerPointToLatLng([0, 0]);
      L.DomUtil.setTransform(this._c, tl, 1);
      if (this._c.width !== Math.round(size.x * dpr) || this._c.height !== Math.round(size.y * dpr)) { this._c.width = Math.round(size.x * dpr); this._c.height = Math.round(size.y * dpr); this._c.style.width = size.x + "px"; this._c.style.height = size.y + "px"; }
      const ctx = this._c.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size.x, size.y);
      this._draw(ctx, size, m);
    },
    redraw: function () { this._now(); },
  });
  const cp = (x, y) => map.latLngToContainerPoint(ll(x, y));
  // the boxes of what stands over the map (in the map container's pixels): the open panels and the top bar's controls. No name is set under them.
  const PANELS = ["gm-index", "gm-index-low", "gm-layers", "gm-panel", "gm-banner", "gm-top", "gm-compass"];
  const PL_GAP_X = 32, PL_GAP_Y = 2;   // 32: "ALDERAAN FREE WORLDS" and "HUTT SPACE" 20 px apart on one line still read as one run (2026-12-09 picture)
  // the map's edge furniture (pixels from each edge): the grid's numbers down the left (about 24 px), its letters along the top (to about 76) and the
  // foot (the letters and the scale, the last 44), the frame on the right. A name that must be read whole stands inside it.
  const EDGE = { l: 28, t: 78, r: 10, b: 46 };   // the clear margin round a power's name (pixels): a region's name beside it reads as a second name, never one phrase
  function panelBoxes() {
    const cr = map.getContainer().getBoundingClientRect(), out = [];
    for (const id of PANELS) {
      const el = document.getElementById(id); if (!el || el.hidden) continue; const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden") continue;
      // a container taller than what it holds (the index columns, the top bar's full width) counts by its children
      for (const c of ["gm-index", "gm-index-low", "gm-top", "gm-compass"].includes(id) ? el.children : [el]) { const r = c.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push([r.left - cr.left, r.top - cr.top, r.right - cr.left, r.bottom - cr.top]); }
    }
    return out;
  }

  // ------------------------------------------------------------------ space: the stars and the glow of the disc (drawn, so the map is space with the art faded out)
  const stars = []; { let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 2600; i++) stars.push([-7 + rnd() * (W + 14), -6 + rnd() * (H + 12), rnd(), rnd()]); }
  const coreX = 9.4, coreY = 11.2;
  // the nebula behind the disc (his reference picture's purples and blues): soft clouds at fixed places, [x, y, radius in squares, colour]
  const NEBULA = (() => { let sd = 29; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const cols = ["rgba(124,58,237,.20)", "rgba(37,99,235,.18)", "rgba(190,24,93,.13)", "rgba(14,116,144,.16)", "rgba(88,28,135,.22)"]; const out = []; for (let i = 0; i < 26; i++) { const a = rnd() * 6.2832, d = 6 + rnd() * 9; out.push([coreX + Math.cos(a) * d * 1.05, coreY + Math.sin(a) * d * 1.1, 2.5 + rnd() * 5, cols[i % cols.length]]); } return out; })();   // the Deep Core's middle on the grid (the region's centroid, near L-11)
  const space = new CanvasLayer("space", (ctx, size) => {
    const c = cp(coreX, coreY), k = map.getZoomScale(z(), 0) * S;
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 11 * k);
    g.addColorStop(0, "rgba(255,236,200,.30)"); g.addColorStop(0.12, "rgba(190,170,255,.16)"); g.addColorStop(0.45, "rgba(56,110,200,.10)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(c.x, c.y, 11 * k, 12 * k, 0, 0, 2 * Math.PI); ctx.fill();
    for (const nb of NEBULA) { const q = cp(nb[0], nb[1]), r = nb[2] * k; if (q.x + r < 0 || q.y + r < 0 || q.x - r > size.x || q.y - r > size.y) continue; const gg = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); gg.addColorStop(0, nb[3]); gg.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.2832); ctx.fill(); }
    for (const st of stars) { const p = cp(st[0], st[1]); if (p.x < -2 || p.y < -2 || p.x > size.x + 2 || p.y > size.y + 2) continue; ctx.globalAlpha = 0.25 + 0.6 * st[2]; ctx.fillStyle = st[3] > 0.85 ? "#bfdbfe" : st[3] > 0.7 ? "#fde68a" : "#ffffff"; const r = 0.35 + st[2] * 0.9; ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r); }
    ctx.globalAlpha = 1;
  }).addTo(map);

  // ------------------------------------------------------------------ the art: the picture registered to the grid by the affine fit
  const ArtLayer = L.Layer.extend({
    initialize: function (b) { this._b = b; },
    onAdd: function (m) { const img = (this._img = L.DomUtil.create("img", "gm-art leaflet-zoom-animated")); img.alt = this._b.name; img.src = this._b.src; img.width = this._b.w; img.height = this._b.h; img.style.opacity = ST.art; if (this._b.own) img.classList.add("gm-own"); if (this._b.clip) img.style.clipPath = `inset(${this._b.clip[1]}px ${this._b.w - this._b.clip[2]}px ${this._b.h - this._b.clip[3]}px ${this._b.clip[0]}px)`; m.getPane("art").appendChild(img); m.on("zoomanim", this._anim, this); m.on("viewreset zoom zoomend moveend", this._reset, this); this._reset(); },
    onRemove: function (m) { L.DomUtil.remove(this._img); m.off("zoomanim", this._anim, this); m.off("viewreset zoom zoomend moveend", this._reset, this); },
    _mx: function (pt) { const b = this._b, c = b.corners, p0 = pt(c.tl), p1 = pt(c.tr), p2 = pt(c.bl); return `matrix(${(p1.x - p0.x) / b.w},${(p1.y - p0.y) / b.w},${(p2.x - p0.x) / b.h},${(p2.y - p0.y) / b.h},${p0.x},${p0.y})`; },
    _reset: function () { this._img.style.transform = this._mx((g) => this._map.latLngToLayerPoint(ll(g[0], g[1]))); },
    _anim: function (e) { this._img.style.transform = this._mx((g) => this._map._latLngToNewLayerPoint(ll(g[0], g[1]), e.zoom, e.center)); },
    setOpacity: function (o) { if (this._img) this._img.style.opacity = o * artFade(); },
  });
  // THE ART: the galaxy's own (D.own_art: made here from numbers, tools/galaxy-base/art.py - it may go out where the DK poster may not) or, in the library
  // only, the DK poster (D.base, laid on the grid by an affine fit); the map's own art first, the poster a choice in the Layers panel (MY ASSUMPTION)
  const ARTS = { own: D.own_art ? { ...D.own_art, own: true } : null, dk: D.base || null };
  if (!ARTS[ST.which]) ST.which = ARTS.own ? "own" : ARTS.dk ? "dk" : null;
  let art = ST.which ? new ArtLayer(ARTS[ST.which]) : null;
  // past its own detail the picture is a blur (the DK poster is about 73 pixels a square, the map's own art 76: at zoom 3 one of its pixels is four of the
  // screen's), so it fades out as the zoom passes 3 (to a quarter at 5.5); the slider sets the opacity it fades from
  const artFade = () => { const Z = map.getZoom(); return Z <= 2 ? 1 : Math.max(0.15, 1 - ((Z - 2) / 2) * 0.85); };

  // ------------------------------------------------------------------ colours
  const UNHELD = "#c4c4c4";
  const RING = { "Deep Core": "#f1f5f9", "Core Worlds": "#fbbf24", "Colonies": "#fb923c", "Inner Rim": "#f9a8d4", "Expansion Region": "#e879f9", "Mid Rim": "#c4b5fd", "Outer Rim": "#93c5fd", "Hutt Space": "#fb7185", "Wild Space": "#cbd5e1", "Unknown Regions": "#e2e8f0", "Corporate Sector": "#fca5a5", "Western Reaches": "#a5b4fc" };
  const regionCol = (i) => (i >= 0 && D.regions[i] ? RING[D.regions[i].n] || "#cbd5e1" : "#cbd5e1");
  const holderCol = (h) => (h >= 0 && D.holders[h] ? D.holders[h].colour : UNHELD);
  const HATCH = { diag: "M-2 2l4-4M0 8l8-8M6 10l4-4", rdiag: "M-2 6l4 4M0 0l8 8M6 -2l4 4", cross: "M-2 2l4-4M0 8l8-8M6 10l4-4M-2 6l4 4M0 0l8 8M6 -2l4 4", horiz: "M0 4h8", vert: "M4 0v8" };
  const swatchCss = (h) => { const x = D.holders[h]; if (!x) return `background:${UNHELD}`; const k = "rgba(0,0,0,.45)"; const bg = { solid: "", diag: `repeating-linear-gradient(-45deg,${k} 0 1px,transparent 1px 5px),`, rdiag: `repeating-linear-gradient(45deg,${k} 0 1px,transparent 1px 5px),`, cross: `repeating-linear-gradient(-45deg,${k} 0 1px,transparent 1px 5px),repeating-linear-gradient(45deg,${k} 0 1px,transparent 1px 5px),`, horiz: `repeating-linear-gradient(0deg,${k} 0 1px,transparent 1px 5px),`, vert: `repeating-linear-gradient(90deg,${k} 0 1px,transparent 1px 5px),`, dots: `radial-gradient(${k} 1px,transparent 1.5px) 0 0/5px 5px,` }[x.pattern] || ""; return `background:${bg}${x.colour}`; };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sqName = (x, y) => `${String.fromCharCode(67 + Math.floor(x))}-${Math.floor(y)}`;
  const ringsLL = (rings) => rings.map((r) => { const a = []; for (let i = 0; i < r.length; i += 2) a.push(ll(r[i] * CS, r[i + 1] * CS)); return a; });

  // ------------------------------------------------------------------ the sectors (their holder's colour) and the regions (glowing rings)
  // THE COLOURING: by relation to her (the Galactic Index's default, his style reference 2026-12-07: her core deep red, her expansion red, her protectorates
  // pink, her allies gold, the neutral grey, the Republic blue, the rebel holdouts teal, the Hutts green; tools/library/galaxyatlas.mjs indexOf reads them from
  // her record), or by each power (the one map layer's: Paul Tol light, hatched past seven, Welsh-Powell neighbours) - a toggle
  // HIS WORDS (2026-12-07): "okay look the map.. needs to be the map of the galaxy.. u can have toggles for showing ..aliies.. proptectoras.. wars.. etc."
  // So the map opens as THE GALAXY: every power in its own clear colour (src/galaxy-layer.js holderColours). Each relation group is a TOGGLE (the faction key and
  // the Layers panel): a group switched on draws its powers in the group's colour (her Imperium red, protectorates pink, allies gold or violet, the Old Empire
  // blue, the powers at war orange...). None on = the galaxy map; all on = the Galactic Index of his style reference.
  ST.rel = new Set((saved && Array.isArray(saved.rel) ? saved.rel : []).filter((k) => D.rel.all.some((g) => g.key === k)));
  const relOn = (q) => q != null && q >= 0 && D.rel.all[q] && ST.rel.has(D.rel.all[q].key);
  const relOfHolder = (x) => (x && x.rel ? D.rel.all.findIndex((g) => g.key === x.rel) : -1);
  const coreQ = new Set(D.rel.all.map((g, i) => (g.key === "core" || g.key === "expansion" ? i : -1)).filter((i) => i >= 0));
  const fillOf = (s) => {
    if (s.h < 0) return UNHELD;
    if (relOn(s.q) && s.rc) return coreQ.has(s.q) ? "url(#gx-" + s.q + ")" : s.rc;
    const x = D.holders[s.h]; return x.pattern && x.pattern !== "solid" ? "url(#gp-" + s.h + ")" : x.colour;
  };
  const opOf = (s) => (!ON.terr ? 0 : s.h < 0 ? ST.terr * 0.35 : relOn(s.q) && coreQ.has(s.q) ? Math.min(0.92, ST.terr + 0.3) : ST.terr);
  const terr = L.layerGroup().addTo(map);
  // a region in a group's colour beneath the sectors: the Old Empire's Deep Core (D.rel.fills; his words 2026-12-07 "just make them blue")
  for (const fl of (D.rel && D.rel.fills) || []) { const rg = D.regions[fl.r]; if (!rg) continue; L.polygon(ringsLL(rg.rings), { renderer: R.terr, fillColor: fl.colour, fillOpacity: 0.55, color: fl.colour, weight: 1.5, opacity: 0.8, fillRule: "evenodd", interactive: true }).bindTooltip(`${esc(fl.name)}: ${esc(fl.powers.join(", "))}`, { sticky: true }).addTo(terr); }
  const secLayers = [];
  D.sectors.forEach((s, i) => {
    if (s.fog) { secLayers.push(null); return; }
    const p = L.polygon(ringsLL(s.rings), { renderer: R.terr, fillColor: fillOf(s), fillOpacity: opOf(s), color: "#e2e8f0", weight: 0.7, opacity: 0.45, smoothFactor: 0.6, fillRule: "evenodd", className: "gm-sector" });
    p.on("mouseover", () => { if (sel !== i) p.setStyle({ weight: 2, opacity: 0.95, color: "#ffffff" }); });
    p.on("mouseout", () => { if (sel !== i) p.setStyle(secStyle(i)); });
    p.on("click", (e) => { const w = hitWorld(e.containerPoint); later(() => (w >= 0 ? showWorld(w) : showSector(i))); L.DomEvent.stopPropagation(e); });
    p.bindTooltip(() => "<b>" + esc(s.n || "A sector") + "</b>" + (s.n ? " sector" : "") + '<br><span style="color:#94a3b8">' + esc(s.h >= 0 ? D.holders[s.h].name : her ? "open ground, or no holder she knows of" : "no holder readable") + (s.q != null && D.rel.all[s.q] ? " &middot; " + esc(D.rel.all[s.q].name) : "") + "</span>", { sticky: true, className: "gm-tip", direction: "top", offset: [0, -8], opacity: 1 });
    p.addTo(terr); secLayers.push(p);
  });
  const secOn = () => ON.sectors && map.getZoom() >= FAR;   // the sector outlines come in past FAR (out there the power borders and the fills say who holds what)
  const secStyle = (i) => ({ weight: secOn() ? 0.7 : 0, opacity: secOn() ? 0.45 : 0, color: "#e2e8f0", fillColor: fillOf(D.sectors[i]), fillOpacity: opOf(D.sectors[i]) });
  const restyleSectors = () => secLayers.forEach((p, i) => p && p.setStyle(i === sel ? { weight: 2.6, opacity: 1, color: "#ffffff", fillColor: fillOf(D.sectors[i]), fillOpacity: ON.terr ? Math.min(0.85, opOf(D.sectors[i]) + 0.2) : 0.12 } : secStyle(i)));
  // the hatches (per power) and her ground's crystalline cells (the cracked-glass fill of his reference picture: a jittered lattice joined to its neighbours,
  // the look of a Voronoi/Delaunay net), as SVG patterns in the sectors' own SVG, sized in screen pixels so they read the same at every zoom
  const crystal = (id, colour) => {
    let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const N = 4, T = 64, P = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) P.push([(i + 0.2 + 0.6 * rnd()) * T / N, (j + 0.2 + 0.6 * rnd()) * T / N]);
    let d = ""; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const p = P[j * N + i]; for (const [di, dj] of [[1, 0], [0, 1], [1, 1]]) { const q = P[((j + dj) % N) * N + ((i + di) % N)]; const qx = q[0] + (i + di >= N ? T : 0), qy = q[1] + (j + dj >= N ? T : 0); d += "M" + p[0].toFixed(1) + " " + p[1].toFixed(1) + "L" + qx.toFixed(1) + " " + qy.toFixed(1); } }
    return '<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="' + T + '" height="' + T + '"><rect width="' + T + '" height="' + T + '" fill="' + colour + '"/><path d="' + d + '" stroke="#ffe4ea" stroke-opacity=".42" stroke-width=".9" fill="none"/><path d="' + d + '" stroke="#ffffff" stroke-opacity=".12" stroke-width="3" fill="none" transform="translate(-' + T + ' 0)"/></pattern>';
  };
  map.whenReady(() => {
    const svg = R.terr._container; if (!svg) return;
    const NS = "http://www.w3.org/2000/svg", defs = document.createElementNS(NS, "defs");
    let h = "";
    D.holders.forEach((x, i) => { if (!x.pattern || x.pattern === "solid") return; h += '<pattern id="gp-' + i + '" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="' + x.colour + '"/>' + (x.pattern === "dots" ? '<circle cx="4" cy="4" r="1.4" fill="#000" fill-opacity=".5"/>' : '<path d="' + (HATCH[x.pattern] || "") + '" stroke="#000" stroke-opacity=".45" stroke-width="1.1"/>') + "</pattern>"; });
    for (const q of coreQ) h += crystal("gx-" + q, D.rel.all[q].colour);
    defs.innerHTML = h; svg.insertBefore(defs, svg.firstChild);
  });
  // ONE BORDER A POWER (stronger than a sector's), the union of its sectors (tools/library/galaxyatlas.mjs indexOf)
  const pbordersG = L.layerGroup();
  for (const o of D.outlines || []) { const rr = ringsLL(o.rings); L.polygon(rr, { renderer: R.lines, fill: false, color: "#f8fafc", weight: 1.7, opacity: 0.7, interactive: false, smoothFactor: 1 }).addTo(pbordersG); }
  const regionsG = L.layerGroup().addTo(map);
  // a region's outline: its large pieces only (the derived region raster carries small islands - systems the table files under a region far from its body -
  // and drawing every one put a scatter of rings over the map, seen 2026-12-07); a piece under half a square is left to its sectors
  const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += (r[j] + r[i]) * (r[j + 1] - r[i + 1]); return Math.abs(a / 2) * CS * CS; };
  D.regions.forEach((r) => { const big = r.rings.filter((x) => ringArea(x) >= 0.5); if (!big.length) return; const rr = ringsLL(big); const c = RING[r.n] || "#cbd5e1"; L.polygon(rr, { renderer: R.lines, fill: false, color: c, weight: 5, opacity: 0.1, interactive: false, smoothFactor: 1.5 }).addTo(regionsG); L.polygon(rr, { renderer: R.lines, fill: false, color: c, weight: 1.1, opacity: 0.55, dashArray: "1 0", interactive: false, smoothFactor: 1.5 }).addTo(regionsG); });
  // the grid: one line a square
  const gridG = L.layerGroup().addTo(map);
  for (let i = 0; i <= W; i++) L.polyline([ll(i, 0), ll(i, H)], { renderer: R.lines, color: "#93c5fd", weight: 0.6, opacity: 0.22, interactive: false }).addTo(gridG);
  for (let j = 0; j <= H; j++) L.polyline([ll(0, j), ll(W, j)], { renderer: R.lines, color: "#93c5fd", weight: 0.6, opacity: 0.22, interactive: false }).addTo(gridG);

  // ------------------------------------------------------------------ her copy: the uncharted Unknown Regions (fog over the art too), her survey's charted squares cut out
  const fogG = L.layerGroup();
  if (her && D.fog && D.fog.length) {
    const holes = (D.charted || []).map((q) => { const m = /^([A-Z])-(\d+)$/.exec(q); if (!m) return null; const x = m[1].charCodeAt(0) - 67, y = +m[2]; return [ll(x, y), ll(x + 1, y), ll(x + 1, y + 1), ll(x, y + 1)]; }).filter(Boolean);
    L.polygon([...ringsLL(D.fog), ...holes], { renderer: R.fog, fillColor: "url(#gm-fog)", fillOpacity: 0.95, color: "#334155", weight: 1, opacity: 0.6, fillRule: "evenodd", interactive: true, className: "gm-fog" })
      .bindTooltip("Uncharted: the Unknown Regions beyond her survey's reports", { sticky: true, className: "gm-tip", opacity: 1 }).addTo(fogG);
    D.sectors.forEach((s) => { if (s.fog) L.polygon(ringsLL(s.rings), { renderer: R.fog, fillColor: "#05070d", fillOpacity: 0.94, stroke: false, interactive: false }).addTo(fogG); });
    map.whenReady(() => { fogG.addTo(map); const svg = R.fog._container; if (svg) { const NS = "http://www.w3.org/2000/svg", d = document.createElementNS(NS, "defs"); d.innerHTML = '<pattern id="gm-fog" patternUnits="userSpaceOnUse" width="10" height="10"><rect width="10" height="10" fill="#05070d"/><path d="M-2 2l4-4M0 10l10-10M8 12l4-4" stroke="#1e293b" stroke-width="1"/></pattern>'; svg.insertBefore(d, svg.firstChild); } });
    if (false) fogG.addTo(map);   // never a toggle on her copy: what she has not charted is not shown under it either
  }
  const chartedG = L.layerGroup();
  for (const q of D.charted || []) { const m = /^([A-Z])-(\d+)$/.exec(q); if (!m) continue; const x = m[1].charCodeAt(0) - 67, y = +m[2]; L.rectangle([ll(x, y), ll(x + 1, y + 1)], { renderer: R.over, fill: false, color: "#38bdf8", weight: 1.4, dashArray: "5 4", interactive: true }).bindTooltip(`${q}: charted by her survey`, { className: "gm-tip", sticky: true, opacity: 1 }).addTo(chartedG); }
  const tangleG = L.layerGroup();
  for (const q of D.tangle || []) { const m = /^([A-Z])-(\d+)$/.exec(q); if (!m) continue; const x = m[1].charCodeAt(0) - 67, y = +m[2]; L.rectangle([ll(x, y), ll(x + 1, y + 1)], { renderer: R.over, fillColor: "#f97316", fillOpacity: 0.1, color: "#fb923c", weight: 1, opacity: 0.55, dashArray: "2 5", interactive: true }).bindTooltip(`${q}: the tangle, the hyperspace anomaly line that walls off the Unknown Regions (Essential Atlas p.33; Saga Unknown Regions p.7: +15 to the Astrogation DC, +1d10 days off a charted lane)`, { className: "gm-tip", sticky: true, opacity: 1 }).addTo(tangleG); }

  // ------------------------------------------------------------------ the lanes: smoothed through their stops, a glow under a bright core, styled by class
  const LS = { super: { c: "#fff7d6", w: 2.6, glow: "#fde68a" }, major: { c: "#e0f2fe", w: 2, glow: "#7dd3fc" }, minor: { c: "#a5f3fc", w: 1.15, glow: "#22d3ee" }, restricted: { c: "#fca5a5", w: 1.2, glow: "#ef4444", dash: "6 4" }, secret: { c: "#d8b4fe", w: 1.2, glow: "#a855f7", dash: "3 4" } };
  const laneGroup = (l) => (l.ur ? "lur" : l.c === "super" || l.c === "major" ? "lsuper" : l.c === "minor" ? "lminor" : "lsecret");
  const lanesG = { lsuper: L.layerGroup(), lminor: L.layerGroup(), lsecret: L.layerGroup(), lur: L.layerGroup() };
  const smooth = (pts) => {   // Catmull-Rom through the stops (centripetal-free uniform form; 8 steps a stretch)
    const P = []; for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]); if (P.length < 3) return P.map((p) => ll(p[0], p[1]));
    const out = []; for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)]; for (let t = 0; t < 1; t += 0.125) { const t2 = t * t, t3 = t2 * t; const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); out.push(ll(f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]))); } }
    out.push(ll(P[P.length - 1][0], P[P.length - 1][1])); return out;
  };
  const laneLines = [];
  D.lanes.forEach((l, i) => {
    const st = LS[l.c] || LS.minor, line = smooth(l.pts), dash = l.how === "DERIVED" ? "7 5" : st.dash || null, g = lanesG[laneGroup(l)];
    L.polyline(line, { renderer: R.lanes, color: st.glow, weight: st.w * 4.5, opacity: 0.16, interactive: false, lineCap: "round" }).addTo(g);
    const core = L.polyline(line, { renderer: R.lanes, color: st.c, weight: st.w, opacity: 0.95, dashArray: dash, lineCap: "round" }).addTo(g);
    L.polyline(line, { renderer: R.lanes, color: "#000", weight: 12, opacity: 0, lineCap: "round" }).on("click", (e) => { const w = hitWorld(e.containerPoint); later(() => (w >= 0 ? showWorld(w) : showLane(i))); L.DomEvent.stopPropagation(e); })
      .on("mouseover", () => core.setStyle({ weight: st.w * 2, color: "#ffffff" })).on("mouseout", () => core.setStyle({ weight: st.w, color: st.c }))
      .bindTooltip(`<b>${esc(l.n)}</b><br><span style="color:#94a3b8">${esc(l.c)} lane${l.how === "DERIVED" ? ", DERIVED (its line placed, not charted)" : l.how === "CHARTED" ? ", charted by her" : ""}</span>`, { sticky: true, className: "gm-tip", opacity: 1 }).addTo(g);
    for (const s of l.sp || []) L.polyline([ll(s[0], s[1]), ll(s[2], s[3])], { renderer: R.lanes, color: st.c, weight: Math.max(0.8, st.w * 0.6), opacity: 0.7, dashArray: "2 3", interactive: false }).addTo(g);
    laneLines.push(line);
  });

  // ------------------------------------------------------------------ her ground and borders (gold, sworn gold dashes, red dashes on a border)
  const groundG = L.layerGroup();
  // one outline each (the union of her sectors, of her sworn powers', of the sectors of others on her border: tools/library/galaxyatlas.mjs), never one a sector
  if (D.ground) {
    const G_ = D.ground;
    if (G_.border.length) L.polygon(ringsLL(G_.border), { renderer: R.over, fillColor: "#ef4444", fillOpacity: 0.07, color: "#f87171", weight: 1.4, opacity: 0.85, dashArray: "6 4", fillRule: "evenodd", interactive: false }).addTo(groundG);
    if (G_.sworn.length) L.polygon(ringsLL(G_.sworn), { renderer: R.over, fill: false, color: "#fcd34d", weight: 1.6, opacity: 0.9, dashArray: "4 3", interactive: false }).addTo(groundG);
    if (G_.hers.length) { L.polygon(ringsLL(G_.hers), { renderer: R.over, fill: false, color: "#ff3b5c", weight: 7, opacity: 0.38, interactive: false, className: "gm-hers-glow" }).addTo(groundG); L.polygon(ringsLL(G_.hers), { renderer: R.over, fill: false, color: "#ffd0da", weight: 1.8, opacity: 1, interactive: false, className: "gm-hers" }).addTo(groundG); }
  }

  // ------------------------------------------------------------------ THE ICONS: ONE SYMBOL FAMILY (2026-12-09, his words: "now do the icon art")
  // Two families, each built the way the trade builds its symbols:
  //  - PLACES: a medallion - one dark disc, one 1.6-unit ring in the kind's colour, one simple glyph - on a 24-unit grid (the Mapbox Maki icon set's
  //    method: one grid, one stroke weight, a silhouette a glance reads; size by importance, Bertin's visual variables: a capital 24 px, a yard 20, a
  //    station, a site or a nebula 18).
  //  - FORCES: the military map's frames (NATO APP-6(D) / MIL-STD-2525D, "standard identity"): the FRAME'S SHAPE and colour say whose it is to her side -
  //    friend a circle (at sea and in space) or a rectangle (on the ground), cyan; hostile a diamond, red; neutral a square, green; unknown a quatrefoil,
  //    yellow - so a fleet reads as friend or foe without its colour (a colour-blind reader, a grey print); inside, the unit's glyph in black (a ship's
  //    wedge, the infantry's cross); under a garrison short of men, the condition bar in red (2525D's operational-condition amplifier).
  const AFF = { friend: "#80e0ff", hostile: "#ff8080", neutral: "#aaffaa", unknown: "#ffff80" };   // 2525D's light fills (RGB 128,224,255 / 255,128,128 / 170,255,170 / 255,255,128)
  // a power's standing to her, from its relation group (src/galaxy-layer.js REL_GROUPS): her side, its holdings and its allies friend; at war hostile;
  // the uncharted unknown; every other power neutral (the Republic, the Old Empire, the Hutts, the neutral: not at war with her by the record's groups)
  const AFF_OF_REL = { core: "friend", expansion: "friend", protectorate: "friend", ally: "friend", ally_other: "friend", war: "hostile", unknown: "unknown" };
  const affOf = (side) => (side === "her" ? "friend" : D.holders[side] ? AFF_OF_REL[D.holders[side].rel] || "neutral" : "unknown");
  const INK = "#0b1220";
  const FRAME = {
    friend: (c, land) => (land ? '<rect x="-10.5" y="-7.5" width="21" height="15" rx="1" fill="' + c + '" stroke="' + INK + '" stroke-width="1.3"/>' : '<circle r="9.8" fill="' + c + '" stroke="' + INK + '" stroke-width="1.3"/>'),
    hostile: (c) => '<path d="M0-11.5L11.5 0 0 11.5-11.5 0Z" fill="' + c + '" stroke="' + INK + '" stroke-width="1.3" stroke-linejoin="round"/>',
    neutral: (c) => '<rect x="-9" y="-9" width="18" height="18" fill="' + c + '" stroke="' + INK + '" stroke-width="1.3"/>',
    // the quatrefoil: four lobes of radius 4.8 centred on the axes, meeting at the four corners (+-4.8, +-4.8)
    unknown: (c) => '<path d="M-4.8-4.8A4.8 4.8 0 0 1 4.8-4.8 4.8 4.8 0 0 1 4.8 4.8 4.8 4.8 0 0 1-4.8 4.8 4.8 4.8 0 0 1-4.8-4.8Z" fill="' + c + '" stroke="' + INK + '" stroke-width="1.3" stroke-linejoin="round"/>',
  };
  const STAR = "M0-6.6L1.9-2.1 6.6-1.9 2.9 1.1 4.2 5.8 0 3.1-4.2 5.8-2.9 1.1-6.6-1.9-1.9-2.1Z";
  const medal = (ring, glyph, px) => `<svg width="${px}" height="${px}" viewBox="-12 -12 24 24"><circle r="10.6" fill="rgba(7,10,19,.92)" stroke="${ring}" stroke-width="1.6"/><circle r="8.4" fill="none" stroke="${ring}" stroke-opacity=".28" stroke-width=".8"/>${glyph}</svg>`;
  const ICO = {
    // places
    seat: (c = "#fbbf24", px = 24) => medal(c, `<path d="${STAR}" fill="${c}"/>`, px),
    yard: (px = 20) => medal("#7dd3fc", '<g fill="none" stroke="#e0f2fe" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M-7 0.5v3.6h14V0.5"/><path d="M4.6-0.6V-6.4H1"/></g><path d="M-5.6-0.6h8.6l-2-3.2h-4.6Z" fill="#e0f2fe"/>', px),   // a hull in its dock, the crane over it
    station: (px = 18) => medal("#6ee7b7", '<circle r="5.2" fill="none" stroke="#d1fae5" stroke-width="1.5"/><path d="M0-5.2V5.2M-5.2 0H5.2" stroke="#d1fae5" stroke-width="1"/><circle r="1.9" fill="#d1fae5"/>', px),   // a ring station and its spokes
    find: (px = 18) => medal("#f59e0b", '<path d="M-2.6-3.3A2.8 2.8 0 1 1 1.4-.8C.4-.3 0 .3 0 1.4v.5" fill="none" stroke="#fde68a" stroke-width="1.8" stroke-linecap="round"/><circle cy="4.6" r="1.15" fill="#fde68a"/>', px),   // a site still to be found
    feature: (px = 18) => medal("#c4b5fd", '<path d="M0 0C2.6-.8 3.4 2.6.8 4.2-2.6 5.8-6 1.6-4.3-1.6-2.6-5.8 3.4-6.6 5.9-3.3" fill="none" stroke="#ede9fe" stroke-width="1.5" stroke-linecap="round"/>', px),   // a nebula's swirl
    inst: (k, px = 20) => `<svg width="${px}" height="${px}" viewBox="-12 -12 24 24" style="vertical-align:-4px;color:#ffd0da"><circle r="10.6" fill="rgba(60,8,22,.94)" stroke="#ff8fa3" stroke-width="1.6"/><g transform="scale(.52)">${D.emblems[k === "yard" ? "shield" : "crest"] || ""}</g></svg>`,   // her installation: her emblem in her medallion
    // forces
    fleet: (aff = "friend", px = 20) => { const a = AFF[aff] ? aff : "neutral"; return `<svg width="${px}" height="${px}" viewBox="-12 -12 24 24">${FRAME[a](AFF[a])}<path d="M-5.6 3.4L0-5 5.6 3.4 0 1.6Z" fill="${INK}"/></svg>`; },   // a ship's wedge in its frame
    garrison: (short = false, px = 22) => `<svg width="${px}" height="${px}" viewBox="-12 -12 24 24">${FRAME.friend(AFF.friend, true)}<path d="M-10.5-7.5L10.5 7.5M-10.5 7.5L10.5-7.5" stroke="${INK}" stroke-width="1.3"/>${short ? '<rect x="-10.5" y="9" width="21" height="2.8" fill="#ef4444" stroke="' + INK + '" stroke-width=".6"/>' : ""}</svg>`,   // her infantry: the rectangle and its cross; red bar = short
    front: (r = 22) => `<svg width="${2 * r}" height="${2 * r}" viewBox="${-r} ${-r} ${2 * r} ${2 * r}"><circle r="${r - 2}" fill="rgba(239,68,68,.12)" stroke="#f87171" stroke-width="1.6" stroke-dasharray="5 3"/><path d="M${-r + 3} 0h6M${r - 9} 0h6M0 ${-r + 3}v6M0 ${r - 9}v6" stroke="#fca5a5" stroke-width="1.6"/></svg>`,
    frontKey: () => `<svg width="22" height="22" viewBox="-11 -11 22 22"><circle r="9" fill="rgba(239,68,68,.15)" stroke="#f87171" stroke-width="1.4" stroke-dasharray="4 2.5"/><path d="M-10 0h4M6 0h4M0-10v4M0 6v4" stroke="#fca5a5" stroke-width="1.4"/></svg>`,
  };
  const icon = (html, w, h, cls = "") => L.divIcon({ html, className: `gm-ico ${cls}`, iconSize: [w, h], iconAnchor: [w / 2, h / 2] });
  const iconsG = { seats: L.layerGroup(), yards: L.layerGroup(), stations: L.layerGroup(), fleets: L.layerGroup(), garrisons: L.layerGroup(), fronts: L.layerGroup(), findables: L.layerGroup(), features: L.layerGroup(), urareas: L.layerGroup() };
  const mk = (x, y, ic, tip, onClick, group, zIdx = 0) => { const m = L.marker(ll(x, y), { icon: ic, pane: "icons", zIndexOffset: zIdx, keyboard: false, riseOnHover: true }); if (tip) m.bindTooltip(tip, { className: "gm-tip", direction: "top", offset: [0, -10], opacity: 1 }); if (onClick) m.on("click", onClick); m.addTo(group); return m; };
  D.worlds.forEach((w, i) => {
    const f = w[3];
    if (f & 8) mk(w[1], w[2], icon(ICO.seat(), 24, 24, "gm-k-seat"), `<b>${esc(w[0])}</b><br>${esc(w[8] || "a seat of power")}`, () => showWorld(i), iconsG.seats, 300);
    else if (f & 16) mk(w[1], w[2], icon(ICO.yard(), 20, 20, "gm-k-yard"), `<b>${esc(w[0])}</b><br>${esc(w[8] || "shipyards")}`, () => showWorld(i), iconsG.yards, 200);
    if (f & 32 && !(f & 8)) mk(w[1], w[2], icon(ICO.station(), 18, 18, "gm-k-station"), `<b>${esc(w[0])}</b><br>a station`, () => showWorld(i), iconsG.stations, 100);
  });
  (D.assets && D.assets.installations || []).forEach((x) => mk(x.x, x.y, icon(ICO.inst(x.kind), 20, 20, "gm-k-inst"), "<b>" + esc(x.n) + "</b><br>her " + esc(x.kind) + " &middot; " + esc(x.sq), null, iconsG.seats, 320));
  const sideCol = (s) => AFF[affOf(s)];   // a fleet's badge in its frame's colour (its standing to her: APP-6)
  // fleets at one place are stacked side by side (the official maps' fleet badges)
  // THE FLEETS, CLUSTERED BY ZOOM (the marker-clustering of Leaflet.markercluster and of the official interactive maps: greedy grid-free clustering in screen
  // space, a badge per group carrying its count and its ships; past zoom 3.5 every fleet stands alone, side by side where several share a place)
  const fleetLab = (k) => (k >= 1000 ? `${Math.round(k / 100) / 10}k` : String(k));
  const fleetTip = (f) => `<b>${esc(f.n)}</b><br>${esc(f.k ? `${f.k} ships` : "")}${f.job ? `, ${esc(f.job)}` : ""}${f.sq ? ` &middot; ${esc(f.sq)}` : ""}${f.moving ? " (sailing there)" : ""}${f.side !== "her" && D.holders[f.side] ? `<br><span style="color:#94a3b8">${esc(D.holders[f.side].name)}</span>` : ""}`;
  function renderFleets() {
    iconsG.fleets.clearLayers(); const Z = z();
    // her fleets and the others' (the fleets her agents see; out of game, every power's) are two toggles
    const pts = D.fleets.map((f, i) => ({ i, f, p: cp(f.x, f.y) })).filter((x) => (x.f.side === "her" ? ON.fleets : ON.rfleets && Z >= FAR));   // others' fleets past FAR only
    window.GM.fleetCount = { her: pts.filter((x) => x.f.side === "her").length, other: pts.filter((x) => x.f.side !== "her").length };
    if (Z >= 3.5) {
      const atPlace = new Map();
      for (const { i, f } of pts) {
        const k = `${f.x.toFixed(2)},${f.y.toFixed(2)}`; const n = atPlace.get(k) || 0; atPlace.set(k, n + 1);
        const c = sideCol(f.side), lab = f.k ? fleetLab(f.k) : "";
        const html = `<div class="gm-fleet" data-side="${f.side}" data-aff="${affOf(f.side)}" style="color:${c};transform:translate(${n * 46}px,0)">${ICO.fleet(affOf(f.side))}${lab ? `<b>${f.moving ? "&rarr;" : ""}${esc(lab)}</b>` : ""}</div>`;
        mk(f.x, f.y, L.divIcon({ html, className: "gm-ico gm-k-fleet", iconSize: [46, 20], iconAnchor: [10, 10] }), fleetTip(f), () => showFleet(i), iconsG.fleets, 500);
      }
      return;
    }
    const R_ = Z < 0.5 ? 120 : Z < 1.5 ? 95 : Z < 2.5 ? 64 : 44, used = new Uint8Array(pts.length);   // pixels: about three and a half squares at the whole galaxy (80 left seven badges in the core over the region names, 2026-12-09), one in the middle
    // her fleets seed the groups first (so a group with any of hers is hers), then the rest
    const ord = pts.map((x, k) => k).sort((a, b) => (pts[a].f.side === "her" ? 0 : 1) - (pts[b].f.side === "her" ? 0 : 1) || pts[b].f.k - pts[a].f.k);
    for (const k of ord) {
      if (used[k]) continue; used[k] = 1; const g = [pts[k]];
      for (const j of ord) if (!used[j] && Math.hypot(pts[j].p.x - pts[k].p.x, pts[j].p.y - pts[k].p.y) < R_) { used[j] = 1; g.push(pts[j]); }
      const hers = g.filter((x) => x.f.side === "her"), ships = g.reduce((a, x) => a + (x.f.k || 0), 0);
      const lead = hers.length ? "her" : g[0].f.side, c = sideCol(lead);
      const cx = g.reduce((a, x) => a + x.f.x, 0) / g.length, cy = g.reduce((a, x) => a + x.f.y, 0) / g.length;
      if (g.length === 1) { const f = g[0].f; mk(f.x, f.y, L.divIcon({ html: `<div class="gm-fleet" data-side="${f.side}" data-aff="${affOf(f.side)}" style="color:${c}">${ICO.fleet(affOf(f.side))}${f.k ? `<b>${esc(fleetLab(f.k))}</b>` : ""}</div>`, className: "gm-ico gm-k-fleet", iconSize: [46, 20], iconAnchor: [10, 10] }), fleetTip(f), () => showFleet(g[0].i), iconsG.fleets, 500); continue; }
      const others = g.length - hers.length;
      // the badge in words a stranger reads ("21 fleets"; the ships and whose are in its tooltip): "20+1 · 519" read as a code (2026-12-09)
      const html = `<div class="gm-fleet gm-cluster" data-side="${lead}" data-aff="${affOf(lead)}" style="color:${c}">${ICO.fleet(affOf(lead))}<b>${g.length} fleets</b></div>`;
      const tip = `<b>${g.length} fleets here</b>${hers.length ? ` (${hers.length} hers)` : ""}, ${ships.toLocaleString()} ships<br>${g.slice(0, 8).map((x) => `<span style="color:${sideCol(x.f.side)}">&#9650;</span> ${esc(x.f.n)} ${x.f.k ? `(${x.f.k})` : ""}`).join("<br>")}${g.length > 8 ? `<br>and ${g.length - 8} more` : ""}<br><span style="color:#94a3b8">click to zoom in</span>`;
      mk(cx, cy, L.divIcon({ html, className: "gm-ico gm-k-fleet", iconSize: [70, 20], iconAnchor: [10, 10] }), tip, () => map.flyToBounds(L.latLngBounds(g.map((x) => ll(x.f.x, x.f.y))).pad(0.4), { maxZoom: Math.max(z() + 1.5, 3.75), duration: 0.6 }), iconsG.fleets, 500);
    }
  }
  map.on("zoomend", renderFleets);   // drawn first once the view is set (below)
  D.garrisons.forEach((g) => mk(g.x, g.y, icon(ICO.garrison(g.short > 0), 22, 22, "gm-k-garrison"), `<b>${esc(g.n)}</b><br>${g.have.toLocaleString()} men${g.need ? ` of ${g.need.toLocaleString()} asked` : ""}${g.short > 0 ? `, <span style="color:#fca5a5">${g.short.toLocaleString()} short</span>` : ""}`, g.href ? () => { location.href = g.href; } : null, iconsG.garrisons, 400));
  // a front: a ring round the place where a strike or a raid is under way (under the fleet badges, never over them)
  // the ring sized to the zoom: at the whole galaxy a square is 34 px, and a 44 px ring covered more than its square and the names beside it (2026-12-09)
  const frontR = () => (z() < FAR ? 15 : 22);
  const frontMs = D.fronts.map((f) => mk(f.x, f.y, icon(ICO.front(22), 44, 44, "gm-front gm-k-front"), `<b>A front</b><br>${esc(f.what)}`, null, iconsG.fronts, -200));
  let frontAt = 22; const sizeFronts = () => { const r = frontR(); if (r === frontAt) return; frontAt = r; for (const m of frontMs) m.setIcon(icon(ICO.front(r), 2 * r, 2 * r, "gm-front gm-k-front")); };
  (D.findables || []).forEach((x) => mk(x.x, x.y, icon(ICO.find(), 18, 18, "gm-k-site"), `<b>${esc(x.n)}</b> (${esc(x.kind)})<br>${esc(x.world)}: ${esc(x.state)}<br><span style="color:#94a3b8">${esc(x.what)}</span>`, null, iconsG.findables, 350));
  (D.features || []).forEach((x) => mk(x.x, x.y, icon(ICO.feature(), 18, 18, "gm-k-feature"), `<b>${esc(x.n)}</b><br>${esc(x.kind)}`, null, iconsG.features, 50));
  (D.areas || []).forEach((a) => mk(a.x, a.y, L.divIcon({ html: `<div style="font:italic 600 12px var(--font);color:#c4b5fd;white-space:nowrap;letter-spacing:.06em;text-shadow:0 0 3px #000,0 0 6px #000">${esc(a.n)}</div>`, className: "", iconSize: [0, 0], iconAnchor: [0, 0] }), `<b>${esc(a.n)}</b><br>${esc(a.kind)}${a.how === "DERIVED" ? " (placed DERIVED)" : ""}`, null, iconsG.urareas, 0));

  // ------------------------------------------------------------------ the worlds and every label, on one canvas
  // the priority of a world: a seat, a lane hub, one of her record's, a yard first; then a world with a lore page; then a positioned one; then one set in its square
  const tierOf = (f) => (f & (8 | 256 | 4 | 16) ? 0 : f & 2 ? 1 : f & 1 ? 3 : 2);
  const order = D.worlds.map((w, i) => i).sort((a, b) => tierOf(D.worlds[a][3]) - tierOf(D.worlds[b][3]) || D.worlds[a][0].localeCompare(D.worlds[b][0]));
  // the zoom a tier's dots come in at: the marked worlds always; a world with a lore page past FAR, a positioned one at 1.5, one set in its square at 2.25
  // (was -0.25 / 0.75 / 1.75: the opening view drew about 700 dots over the powers' colours)
  const DOT_Z = [-1.5, FAR, 1.5, 2.25], LAB_Z = [0.25, 1.75, 2.75, 3.75];
  const urCol = new Map((D.urHeld || []).map(([w, p]) => [w, D.urPowers[p]]));
  // the spatial grid of the worlds (0.25 of a square a cell) for the hit test
  const GRID = new Map(); D.worlds.forEach((w, i) => { const k = `${Math.floor(w[1] * 4)},${Math.floor(w[2] * 4)}`; (GRID.get(k) || GRID.set(k, []).get(k)).push(i); });
  const farMark = (f) => !!(f & (8 | 256 | 16));   // out past FAR, of the marked worlds only a seat, a lane hub or a yard (her record's ring comes in past FAR: 318 dots at the opening view, 2026-12-09)
  const shown = (i) => { const f = D.worlds[i][3]; if (!ON.worlds) return false; if (f & 1 && !ON.approx) return false; if (z() < FAR && tierOf(f) === 0 && !farMark(f)) return false; return z() >= DOT_Z[tierOf(f)]; };
  function hitWorld(pt, rad = 9) {
    const g = map.containerPointToLatLng(pt), k = map.getZoomScale(z(), 0) * S, r = rad / k; let best = -1, bd = rad * rad;
    for (let gx = Math.floor((g.lng - r) * 4); gx <= Math.floor((g.lng + r) * 4); gx++) for (let gy = Math.floor((g.lat - r) * 4); gy <= Math.floor((g.lat + r) * 4); gy++) for (const i of GRID.get(`${gx},${gy}`) || []) { if (!shown(i)) continue; const p = cp(D.worlds[i][1], D.worlds[i][2]); const d = (p.x - pt.x) ** 2 + (p.y - pt.y) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  let hover = -1;
  const FONT = getComputedStyle(document.documentElement).getPropertyValue("--font") || "sans-serif";
  const SERIF = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';
  const worldsLayer = new CanvasLayer("cv", (ctx, size) => {
    const Z = z(), k = map.getZoomScale(Z, 0) * S;
    const pad = 40, b = map.getBounds(), x0 = b.getWest() - 0.3, x1 = b.getEast() + 0.3, y0 = Math.min(b.getNorth(), b.getSouth()) - 0.3, y1 = Math.max(b.getNorth(), b.getSouth()) + 0.3;   // y grows down here: Leaflet's "north" is the larger y
    const boxes = [], cnt = { dots: 0, approx: 0, feat: 0, wl: 0, sl: 0, rl: 0, lanel: 0, grid: 0 }; window.GM.drawn = cnt;   // what this draw put on the canvas (the proof reads it)
    const free = (bx) => { for (const o of boxes) if (bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1]) return false; return true; };
    const text = (s, x, y, { size: fs = 12, weight = 500, col = "#e5e7eb", halo = "rgba(3,5,10,.92)", align = "left", spacing = 0, italic = false, alpha = 1, upper = false, rot = 0, force = false, hw = 3.2, cat = null, serif = false, avoid = null, dry = false, inside = false } = {}) => {
      if (!s) return false; const str = upper ? String(s).toUpperCase() : String(s);
      ctx.font = `${italic ? "italic " : ""}${weight} ${fs}px ${serif ? SERIF : FONT}`; if ("letterSpacing" in ctx) ctx.letterSpacing = `${spacing}px`;
      const w = ctx.measureText(str).width, h = fs;
      let bx; if (rot) { const r = Math.max(w, h) / 2 + 2; bx = [x - r, y - r * 0.6, x + r, y + r * 0.6]; } else { const lx = align === "center" ? x - w / 2 : align === "right" ? x - w : x; bx = [lx - 2, y - h * 0.8, lx + w + 2, y + h * 0.35]; }
      if (bx[2] < -pad || bx[0] > size.x + pad || bx[3] < -pad || bx[1] > size.y + pad) return false;
      // a name that must be read whole (a region's) stands wholly in the view: half a name at the edge is a fault (2026-12-09, the phone view: "OLONIES",
      // "EEP CORE" cut by the screen's edge)
      if (inside && (bx[0] < EDGE.l || bx[1] < EDGE.t || bx[2] > size.x - EDGE.r || bx[3] > size.y - EDGE.b)) return false;
      if (!force && (!free(bx) || (avoid && avoid.some((o) => bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1])))) return false; if ("letterSpacing" in ctx && dry) ctx.letterSpacing = "0px"; if (dry) return bx; boxes.push(bx);
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.textAlign = rot ? "center" : align; ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round"; ctx.lineWidth = hw; ctx.strokeStyle = halo; ctx.strokeText(str, 0, 0); ctx.fillStyle = col; ctx.fillText(str, 0, 0); ctx.restore();
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; if (cat) cnt[cat]++; if (cat === "rl") (cnt.rb ||= []).push(bx); return true;
    };
    // the nebulae and other features named in the table: a soft glow, under the worlds
    if (ON.features) for (const i of order) { const w = D.worlds[i]; if (!(w[3] & 64) || w[1] < x0 || w[1] > x1 || w[2] < y0 || w[2] > y1) continue; const p = cp(w[1], w[2]), r = Math.max(6, 0.22 * k); const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, "rgba(196,181,253,.35)"); g.addColorStop(1, "rgba(196,181,253,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill(); cnt.feat++; }
    // the region names (far out), large, spaced, faded in as the sectors take over
    const ra = Math.max(0, Math.min(1, (2.25 - Z) / 1.25));
    // the power names (their own layer, drawn in the page) hold their places first: no region name is drawn over one
    // the open panels (the index, the layers, a selection, the top bar's controls): a name under one is a name nobody reads, so none is placed there
    const hardB = panelBoxes(); for (const b of hardB) boxes.push(b);   // hardB: what no name may cover in any step (the panels, the power names themselves)
    // ...with a margin round each power name, so a region's name never runs on from it as one phrase (2026-12-09: "CORE WORLDS THE IMPERIUM" on one line)
    if (plabelsG && map.hasLayer(plabelsG)) { const cr = map.getContainer().getBoundingClientRect(); document.querySelectorAll(".gm-plabel").forEach((el) => { if (el.style.visibility === "hidden") return; const r = el.getBoundingClientRect(); if (!r.width) return; const rb = (q) => [q.left - cr.left, q.top - cr.top, q.right - cr.left, q.bottom - cr.top]; const t = el.querySelector(".gm-pl-t"), s = el.querySelector("svg"); const tb = t ? rb(t.getBoundingClientRect()) : rb(r), sb = s ? rb(s.getBoundingClientRect()) : null; const whole = rb(r); boxes.push(whole, [tb[0] - PL_GAP_X, tb[1] - PL_GAP_Y, tb[2] + PL_GAP_X, tb[3] + PL_GAP_Y]); hardB.push(whole); }); }   // the whole name (emblem and words) is never covered; the margin on its words line's ends
    // the fleet and site markers are kept clear where a region name has a free place elsewhere (a soft rule: a power's name is the hard one; 2026-12-08,
    // the Colonies, Outer Rim and Expansion Region names were drawn under fleet badges): every place is tried clear of them first, then clear of the names only
    const mboxes = []; { const cr = map.getContainer().getBoundingClientRect(); document.querySelectorAll(".gm-ico > *, path.leaflet-interactive:not(.gm-sector)").forEach((el) => { const host = el.closest && el.closest(".leaflet-marker-icon"); if (host && host.style.visibility === "hidden") return; const r = el.getBoundingClientRect(); if (r.width && (el.tagName !== "path" || (r.width <= 40 && r.height <= 40))) mboxes.push([r.left - cr.left, r.top - cr.top, r.right - cr.left, r.bottom - cr.top]); }); }
    if (her && D.fog && D.fog.length) { const u = D.regions.find((r) => r.ur); if (u && u.lx != null) { const p = cp(u.lx, u.ly); text("Uncharted", p.x, p.y, { size: Math.max(12, Math.min(22, 12 + 4 * (Z + 1))), weight: 500, italic: true, col: "#94a3b8", align: "center", spacing: 4, upper: true, alpha: 0.85, force: true, hw: 4 }); } }
    // the worlds FIRST, then the region names over them (#4368, 2026-12-08: the dots drawn after the names crossed Colonies, Inner Rim, Mid Rim and the
    // Expansion Region at the opening view). Type is the top layer of a map (Imhof, "Positioning names on maps", The American Cartographer 2(2), 1975;
    // every GIS draws its label layer last), on a halo; the symbols that say more than "a world is here" (a seat, a lane hub, her record's ring, a yard)
    // are kept clear where the name has a free place (a soft rule, under the markers' own: Christensen, Marks and Shieber 1995 weigh point features)
    const dotR = (t) => Math.max(1.1, Math.min(5.5, [2.6, 1.9, 1.5, 1.2][t] + 0.55 * Math.max(0, Z + 0.5)));
    const drawn = [], sboxes = []; cnt.seq = [];
    if (ON.worlds) {
      for (const i of order) {
        const w = D.worlds[i], f = w[3], t = tierOf(f);
        if (w[1] < x0 || w[1] > x1 || w[2] < y0 || w[2] > y1) continue;
        if (Z < DOT_Z[t] || (f & 1 && !ON.approx) || (Z < FAR && t === 0 && !farMark(f))) continue;
        const p = cp(w[1], w[2]), r = dotR(t), uc = urCol.get(i);
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 1.1, 0, 6.2832); ctx.fillStyle = "rgba(3,5,10,.85)"; ctx.fill();
        const col = uc ? uc.colour : f & 4 ? "#ffffff" : regionCol(w[5]);
        if (f & 1) { ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.85, 0, 6.2832); ctx.strokeStyle = col; ctx.globalAlpha = 0.75; ctx.lineWidth = 1.1; ctx.stroke(); ctx.globalAlpha = 1; }
        else { const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, 0, p.x, p.y, r); g.addColorStop(0, "#ffffff"); g.addColorStop(0.45, col); g.addColorStop(1, col); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = g; ctx.fill(); }
        if (f & 4) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 2.6, 0, 6.2832); ctx.strokeStyle = "#ff4f9a"; ctx.lineWidth = 1.3; ctx.stroke(); }
        if (i === hover || i === selW) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, 6.2832); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6; ctx.stroke(); }
        drawn.push([i, p, r, t]); cnt.dots++; if (f & 1) cnt.approx++;
        if (t === 0) { const rr = r + (f & 4 ? 2.6 + 0.65 : 1.1); sboxes.push([p.x - rr, p.y - rr, p.x + rr, p.y + rr]); }
      }
      cnt.seq.push("dots"); cnt.sb = sboxes;
    }
    // each region name at the first of its places that is free (its label point, then its candidates; the regions with the fewest places first:
    // point-feature label placement, Christensen, Marks and Shieber 1995): clear of the markers and the marked worlds, then of the markers only, then of
    // the names only (a power's name is the hard rule; a DOM marker lies OVER the canvas, so it is the softer rule's stronger half)
    // a SMALL region's name (4 places or fewer inside it at most: the Deep Core has 3) may stand just outside it when no place inside is free (Imhof 1975: the name of an area too small to hold it is set beside it;
    // #4368, 2026-12-08 night: the Deep Core's name lay under a garrison marker at the opening view, its small region having no free place): after its own
    // places, the places a line above and below its label point, then beside it, in screen pixels
    const narrow = size.x < 760;   // a phone: the region names a step smaller and less spaced (330 px of galaxy holds nine of them)
    const rfs = narrow ? Math.max(9.5, Math.min(16, 8.5 + 3.5 * (Z + 1.5))) : Math.max(11, Math.min(20, 10 + 4 * (Z + 1.5))), LN = rfs + 6, NEAR = [[0, -LN], [0, LN], [0, -2 * LN], [0, 2 * LN], [-60, -LN], [60, -LN], [-60, LN], [60, LN], [-110, LN], [110, LN], [-110, -LN], [110, -LN], [0, 3 * LN], [0, -3 * LN], [-60, 2 * LN], [60, 2 * LN], [-110, 2 * LN], [110, 2 * LN]];   // up to three lines and two name-halves away (2026-12-08: the live game's crowded core left the Deep Core no clear place within two lines)
    if (ON.rlabels && ra > 0.02) {
      // THE REGION NAMES PLACED AS A SET, THEN DRAWN (point-feature label placement with a repair step: Christensen, Marks and Shieber, ACM ToG 14(3), 1995 -
      // a greedy pass, then a label left without a clear place may move ONE placed neighbour to another of its candidates). Every region first takes its own
      // places clear of the markers (and of the marked worlds, then not); a SMALL region (4 places or fewer: the Deep Core has 3) whose own places are taken
      // then tries beside itself along its own line, above and below (Imhof 1975: the name of an area too small to hold it is set beside it); still blocked
      // by one region's name, that region moves to another of its places if it has one clear (#4368, 2026-12-08 night: the Deep Core's name lay under a
      // garrison marker at the opening view, the Imperium's name above it and the Core Worlds' below); what is still unplaced keeps its own places clear of
      // the names only, as before
      const O = { size: rfs, weight: 600, align: "center", spacing: narrow ? 1.6 : 3.2, upper: true, alpha: ra * 0.95, force: !(plabelsG && map.hasLayer(plabelsG)), hw: 4, serif: true, inside: true };
      const hitB = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      const RG = 22;   // the clear margin between two region names (pixels), as round a power's name
      const RGV = 7;   // and above and below (pixels)
      const hitR = (a, b) => a[0] < b[2] + RG && a[2] + RG > b[0] && a[1] < b[3] + RGV && a[3] + RGV > b[1];
      const own = (r) => [[r.lx, r.ly], ...(r.c || [])];
      const near = (r, any = false) => { if (!any && (r.c || []).length > 4) return []; ctx.font = `600 ${rfs}px ${SERIF}`; const hw_ = (ctx.measureText(r.n.toUpperCase()).width + 3.2 * r.n.length) / 2 + 18; return [[-hw_, 0], [hw_, 0], [-hw_ / 2, 0], [hw_ / 2, 0], ...NEAR].map(([dx, dy]) => [r.lx, r.ly, dx, dy]); };
      const chosen = new Map();
      const taken = (except) => [...chosen].filter(([q]) => q !== except).map(([, c]) => c[2]);
      const tryAt = (r, places, softs, extra) => { for (const soft of softs) for (const [lx, ly, ox = 0, oy = 0] of places) { const p = cp(lx, ly), x = p.x + ox, y = p.y + oy; const bx = text(r.n, x, y, { ...O, avoid: soft, dry: true }); if (bx && !extra.some((o) => hitR(bx, o))) return [x, y, bx]; } return null; };
      const regs = [...D.regions].filter((r) => r.lx != null && !(her && r.ur)).sort((a, b) => (a.c || []).length - (b.c || []).length);
      const SOFT = [mboxes.concat(sboxes), mboxes], left = [];
      for (const r of regs) { const c = tryAt(r, own(r), SOFT, taken(null)); if (c) chosen.set(r, c); else left.push(r); }   // (a small region's places beside it tried here first pushed the Core Worlds' name under a marker: measured, taken back)
      for (const r of left) {   // place by place, nearest first: free, or freed by moving ONE placed region that has another clear place
        let c = null;
        for (const pl of [...own(r), ...near(r)]) {
          c = tryAt(r, [pl], SOFT, taken(null)); if (c) break;
          const at = tryAt(r, [pl], [mboxes], []); if (!at) continue;
          const by = [...chosen].filter(([q, cq]) => hitB(at[2], cq[2]));
          if (by.length !== 1) continue;
          const [q] = by[0]; const moved = tryAt(q, [...own(q), ...near(q, true)], SOFT, [...taken(q), at[2]]);   // the one it moves may step a line aside too
          if (moved) { chosen.set(q, moved); c = at; break; }
        }
        if (c) chosen.set(r, c);
      }
      // still unplaced: THE FALLBACK IN TIERS OF COST (a placement cost, as Christensen, Marks and Shieber score candidates; a name under a marker the dearest:
      // seen 2026-12-08, the first place clear of names was under the garrison star). Every place of the region is tried at full size clear of the names
      // and their margins, then a size smaller (0.8), then a size smaller with the margins given up (never the names, the panels or another region's name);
      // the first place with no marker over it wins; with none, the place under the fewest - and on a phone none (a name half under a star is not read)
      const small = { ...O, size: Math.max(10, Math.round(rfs * 0.8)), spacing: narrow ? 1.2 : 2.4 };
      // DEEP INTERIOR POINTS of a region (computed once, in grid units): a half-square lattice over its large pieces, a point kept where it and its four
      // neighbours a third of a square away all lie inside (so the name's middle is well inside, not on the rim), nearest its label point first, at most 40
      // (2026-12-09: the Core Worlds' name fell back to a place beside the Unknown Regions' boxes, outside its own ring)
      const interior = (r) => {
        if (r._in) return r._in;
        const rings = r.rings.filter((q) => ringArea(q) >= 0.5).map((q) => { const a = []; for (let i = 0; i < q.length; i += 2) a.push([q[i] * CS, q[i + 1] * CS]); return a; });
        const inside = (x, y) => { let n = false; for (const q of rings) for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xi, yi] = q[i], [xj, yj] = q[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) n = !n; } return n; };
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of rings) for (const [x, y] of q) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        const out = []; const d = 0.33;
        for (let y = Math.ceil(y0 * 2) / 2; y <= y1; y += 0.5) for (let x = Math.ceil(x0 * 2) / 2; x <= x1; x += 0.5) if (inside(x, y) && inside(x + d, y) && inside(x - d, y) && inside(x, y + d) && inside(x, y - d)) out.push([x, y]);
        out.sort((a, b) => Math.hypot(a[0] - r.lx, a[1] - r.ly) - Math.hypot(b[0] - r.lx, b[1] - r.ly));
        return (r._in = out.slice(0, 40));
      };
      const markN = (bx) => mboxes.filter((o) => hitB(bx, o)).length * 10 + sboxes.filter((o) => hitB(bx, o)).length;
      for (const r of regs) if (!chosen.has(r)) {
        const places = [...own(r), ...interior(r), ...near(r, true)].map(([lx, ly, ox = 0, oy = 0]) => { const p = cp(lx, ly); return [p.x + ox, p.y + oy]; });
        const tries = [(x, y) => text(r.n, x, y, { ...O, dry: true }), (x, y) => text(r.n, x, y, { ...small, dry: true }), (x, y) => { const bx = text(r.n, x, y, { ...small, dry: true, force: true }); return bx && !hardB.some((o) => hitB(bx, o)) ? bx : null; }];
        let best = null, bn = Infinity;
        tiers: for (let ti = 0; ti < tries.length; ti++) for (const [x, y] of places) { const bx = tries[ti](x, y); if (!bx || taken(null).some((o) => (ti === 2 ? hitB : hitR)(bx, o))) continue;   /* the last tier gives up the margin between two region names too */ const n = markN(bx); if (narrow && n >= 10) continue; if (n < bn) { bn = n; best = [x, y, bx, ti > 0]; } if (!n) break tiers; }
        if (best) chosen.set(r, best);
      }
      for (const [r, [x, y, , sm]] of chosen) if (text(r.n, x, y, { ...(sm ? small : O), col: RING[r.n] || "#e2e8f0", cat: "rl", force: true })) (cnt.rn ||= []).push(r.n);
    }
    cnt.seq.push("rl");
    if (ON.worlds) {
      // reserve the dots so no label lies over a world
      for (const [, p, r, t] of drawn) if (t <= 1 && Z >= 1) boxes.push([p.x - r, p.y - r, p.x + r, p.y + r]);   // the dots that carry names first; the rest may lie under a name
      // the sector names (the middle zooms): spaced capitals in the holder's tint, larger sectors first
      const sa = Math.max(0, Math.min(1, (Z - 0.5) / 0.75)) * Math.max(0, Math.min(1, (5.25 - Z) / 1));
      if (ON.slabels && sa > 0.02) {
        const ss = D.sectors.map((s, i) => i).filter((i) => D.sectors[i].lx != null && D.sectors[i].n && !D.sectors[i].fog).sort((a, b) => D.sectors[b].a - D.sectors[a].a);
        for (const i of ss) { const s = D.sectors[i]; if (s.lx < x0 - 1 || s.lx > x1 + 1 || s.ly < y0 - 1 || s.ly > y1 + 1) continue; if (Z < 1.5 && s.a < 0.35) continue; if (Z < 2.25 && s.a < 0.08) continue; const p = cp(s.lx, s.ly); text(s.n, p.x, p.y, { size: Math.max(9, Math.min(15, 8 + 2.2 * Z)), weight: 600, col: s.h >= 0 ? "#f8fafc" : "#cbd5e1", align: "center", spacing: 1.6, upper: true, alpha: sa * 0.78, hw: 3.4, cat: "sl" }); }
      }
      // the lanes' names along their longest stretch in view
      if (Z >= 0.25) D.lanes.forEach((l, li) => {
        if (!ON[laneGroup(l)]) return; if ((l.c === "minor" || l.c === "restricted" || l.c === "secret" || l.ur) && Z < 2) return;
        const line = laneLines[li]; let best = null, bl = 0;
        for (let j = 0; j + 4 < line.length; j += 4) { const a = map.latLngToContainerPoint(line[j]), c = map.latLngToContainerPoint(line[j + 4]); if (a.x < 0 || a.y < 0 || a.x > size.x || a.y > size.y) continue; const d = Math.hypot(c.x - a.x, c.y - a.y); if (d > bl) { bl = d; best = [a, c]; } }
        if (!best) return; ctx.font = `italic 600 11px ${FONT}`; if (ctx.measureText(l.n).width > bl * 1.05) return;
        let ang = Math.atan2(best[1].y - best[0].y, best[1].x - best[0].x); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        const mx = (best[0].x + best[1].x) / 2, my = (best[0].y + best[1].y) / 2, nx = -Math.sin(ang) * 8, ny = Math.cos(ang) * 8;
        text(l.n, mx + nx, my + ny, { size: Z >= 2 ? 12 : 11, weight: 600, italic: true, col: (LS[l.c] || LS.minor).glow, rot: ang, alpha: 0.95, cat: "lanel" });
      });
      // the worlds' names, in priority order; a name that would cover another is not drawn (it comes in as you zoom)
      if (ON.wlabels) for (const [i, p, r, t] of drawn) {
        if (Z < LAB_Z[t] && i !== selW && i !== hover) continue;
        const w = D.worlds[i], f = w[3], big = t === 0;
        const ok = text(w[0], p.x + r + 4, p.y + 4, { size: big ? Math.min(15, 11.5 + 0.5 * Z) : Math.min(13.5, 10 + 0.45 * Z), weight: big ? 600 : 500, col: f & 4 ? "#ffd1e3" : f & 1 ? "#cbd5e1" : "#f1f5f9", alpha: f & 1 ? 0.85 : 1, force: i === selW || i === hover, cat: "wl", avoid: mboxes })
          || text(w[0], p.x - r - 4, p.y + 4, { size: big ? Math.min(15, 11.5 + 0.5 * Z) : Math.min(13.5, 10 + 0.45 * Z), weight: big ? 600 : 500, col: f & 4 ? "#ffd1e3" : "#f1f5f9", align: "right", alpha: f & 1 ? 0.85 : 1, cat: "wl", avoid: mboxes });   // a world's name kept off the markers (2026-12-09: "Coruscant" under its garrison's symbol)
        // right and left taken (a marker, a name): above, then below, clear of the markers too - a marked world's name is never simply dropped for a
        // symbol beside it (2026-12-09: "Coruscant" went when its garrison's symbol took the right and the left); past 5.5 above, forced, as before
        const fsz = big ? Math.min(15, 11.5 + 0.5 * Z) : Math.min(13.5, 10 + 0.45 * Z), wcol = f & 4 ? "#ffd1e3" : "#f1f5f9";
        const ok2 = ok || (t <= 1 && (text(w[0], p.x, p.y - r - 14, { size: fsz, weight: big ? 600 : 500, col: wcol, align: "center", cat: "wl", avoid: mboxes }) || text(w[0], p.x, p.y + r + fsz + 12, { size: fsz, weight: big ? 600 : 500, col: wcol, align: "center", cat: "wl", avoid: mboxes })));
        if (!ok2 && Z >= 5.5) text(w[0], p.x, p.y - r - 5, { size: 11, col: "#e2e8f0", align: "center" });
      }
    }
    // the grid's letters and numbers on the edges of the view (they stay in sight, as on the official interactive map)
    if (ON.grid) {
      ctx.font = `600 13px ${FONT}`;
      for (let i = 0; i < W; i++) { const p = cp(i + 0.5, 0); if (p.x < 30 || p.x > size.x - 30) continue; const L_ = String.fromCharCode(67 + i); text(L_, p.x, 70, { size: 14, weight: 600, col: "#93c5fd", align: "center", force: true, alpha: 0.9, cat: "grid" }); if (size.x >= 760) text(L_, p.x, size.y - 38, { size: 14, weight: 600, col: "#93c5fd", align: "center", force: true, alpha: 0.9 }); }
      // #6671 (PHONE-LIB 2026-12-11): a row's number stands just right of any panel that covers the left edge at its height, never under it
      const pbx = panelBoxes();
      for (let j = 0; j < H; j++) { const p = cp(0, j + 0.5); if (p.y < 70 || p.y > size.y - 50) continue; let lx = 10; for (const b of pbx) if (b[0] < lx + 20 && b[2] > lx && p.y + 5 > b[1] && p.y - 12 < b[3]) lx = b[2] + 6; if (lx > size.x / 2) continue; text(String(j), lx, p.y + 5, { size: 14, weight: 600, col: "#93c5fd", force: true, alpha: 0.9 }); }
    }
  }).addTo(map);

  // ------------------------------------------------------------------ the panel: what is clicked
  const panel = document.getElementById("gm-panel"), body = document.getElementById("gm-panel-body");
  document.getElementById("gm-panel-x").onclick = () => { closePanel(); };
  const closePanel = () => { panel.hidden = true; selW = -1; sel = -1; if (pulse) { map.removeLayer(pulse); pulse = null; } if (selOutline) { map.removeLayer(selOutline); selOutline = null; } restyleSectors(); worldsLayer.redraw(); };
  const open = (html) => { body.innerHTML = html; panel.hidden = false; panel.scrollTop = 0; body.querySelectorAll("[data-w]").forEach((a) => (a.onclick = () => { goWorld(+a.dataset.w); })); body.querySelectorAll("[data-s]").forEach((a) => (a.onclick = () => { goSector(+a.dataset.s); })); body.querySelectorAll("[data-l]").forEach((a) => (a.onclick = () => { goLane(+a.dataset.l); })); };
  const pip = (x, y, rings) => { let inside = false; for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i] * CS, yi = r[i + 1] * CS, xj = r[j] * CS, yj = r[j + 1] * CS; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
  const sectorAt = (x, y) => { for (let i = 0; i < D.sectors.length; i++) if (pip(x, y, D.sectors[i].rings)) return i; return -1; };
  const holderLine = (h) => (h >= 0 ? `<i class="sw" style="${swatchCss(h)}"></i> ${esc(D.holders[h].name)}${D.holders[h].her ? ' <span class="her">(her side)</span>' : D.holders[h].sworn ? ' <span class="her">(sworn to her)</span>' : ""}` : `<i class="sw" style="background:${UNHELD}"></i> <span class="dim">${her ? "open ground, or no holder she knows of" : "no holder readable"}</span>`);
  const fleetsIn = (test) => D.fleets.map((f, i) => [f, i]).filter(([f]) => test(f.x, f.y));
  const fleetLi = ([f, i]) => `<li><span class="go" data-fl="${i}" style="color:${sideCol(f.side)}">&#9650;</span> <b>${esc(f.n)}</b>${f.k ? ` ${f.k.toLocaleString()} ships` : ""}${f.job ? ` <span class="dim">${esc(f.job)}</span>` : ""}${f.moving ? ' <span class="dim">(sailing there)</span>' : ""}</li>`;
  const libLink = (href, words = "Open its page in the library") => (href ? `<a class="lib" href="${esc(href)}">${esc(words)} &rarr;</a>` : "");
  function showSector(i) {
    const s = D.sectors[i]; sel = i; selW = -1; restyleSectors(); if (pulse) { map.removeLayer(pulse); pulse = null; }
    const ws = D.worlds.map((w, j) => [w, j]).filter(([w]) => w[4] === i).sort((a, b) => tierOf(a[0][3]) - tierOf(b[0][3]) || a[0][0].localeCompare(b[0][0]));
    const fl = fleetsIn((x, y) => pip(x, y, s.rings));
    const lanesThrough = D.lanes.map((l, li) => [l, li]).filter(([l, li]) => laneLines[li].some((p) => pip(p.lng, p.lat, s.rings)));
    const gl = s.g === 1 ? '<span class="her">hers</span>' : s.g === 2 ? '<span class="her">sworn to her</span>' : s.g === 3 ? '<span class="bad">on her border</span>' : "";
    open(`<div class="kind">Sector</div><h2>${esc(s.n || "A sector")}</h2><dl><dt>Held by</dt><dd>${holderLine(s.h)}${gl ? `<br>${gl}` : ""}</dd><dt>Region</dt><dd>${esc(s.r >= 0 ? D.regions[s.r].n : "-")}</dd><dt>Squares</dt><dd>${esc(s.sq.join(", "))}</dd><dt>Size</dt><dd>${s.a.toFixed(2)} squares (about ${Math.round(s.a * 25e6).toLocaleString()} square light-years)</dd></dl>`
      + `<h4>Her ships here (${fl.filter(([f]) => f.side === "her").length})</h4>${fl.length ? `<ul>${fl.map(fleetLi).join("")}</ul>` : '<p class="dim">None of her ships stand here, and none her agents see.</p>'}`
      + `<h4>Lanes through it (${lanesThrough.length})</h4>${lanesThrough.length ? `<ul>${lanesThrough.map(([l, li]) => `<li><span class="go" data-l="${li}">${esc(l.n)}</span> <span class="dim">${esc(l.c)}</span></li>`).join("")}</ul>` : '<p class="dim">No lane she may use runs through it.</p>'}`
      + `<h4>Worlds (${ws.length})</h4>${ws.length ? `<ul class="cols">${ws.slice(0, 120).map(([w, j]) => `<li><span class="go" data-w="${j}">${esc(w[0])}</span>${w[3] & 8 ? " &#9733;" : ""}${w[3] & 1 ? ' <span class="dim" title="set in its square">&asymp;</span>' : ""}</li>`).join("")}</ul>${ws.length > 120 ? `<p class="dim">and ${ws.length - 120} more</p>` : ""}` : '<p class="dim">No world of the table is filed in it.</p>'}`
      + libLink(s.link) + `<p class="gm-note">${esc(D.notes.shapes)} &asymp; = set in its square (no fine position).</p>`);
    body.querySelectorAll("[data-fl]").forEach((a) => (a.onclick = () => showFleet(+a.dataset.fl)));
  }
  function showWorld(i) {
    const w = D.worlds[i]; selW = i; sel = -1; restyleSectors(); if (selOutline) { map.removeLayer(selOutline); selOutline = null; }
    if (pulse) map.removeLayer(pulse); pulse = L.marker(ll(w[1], w[2]), { icon: L.divIcon({ html: '<div class="gm-pulse"></div>', className: "", iconSize: [0, 0] }), pane: "icons", interactive: false }).addTo(map);
    const si = w[4] >= 0 ? w[4] : sectorAt(w[1], w[2]); const s = si >= 0 ? D.sectors[si] : null;
    const fl = fleetsIn((x, y) => Math.hypot(x - w[1], y - w[2]) < 0.12);
    const lanes = D.lanes.map((l, li) => [l, li]).filter(([l]) => l.stops.includes(i));
    const uc = urCol.get(i);
    open(`<div class="kind">${w[3] & 8 ? "Seat of power" : w[3] & 16 ? "Shipyard world" : w[3] & 32 ? "Station" : w[3] & 64 ? "Feature" : "World"}</div><h2>${esc(w[0])}</h2><dl><dt>Square</dt><dd>${esc(w[7] || sqName(w[1], w[2]))}</dd><dt>Sector</dt><dd>${s ? `<span class="go" data-s="${si}">${esc(s.n || "a sector")}</span>` : esc(w[9] || "-")}</dd><dt>Region</dt><dd>${esc(w[5] >= 0 ? D.regions[w[5]].n : "-")}</dd><dt>Held by</dt><dd>${uc ? `<i class="sw" style="background:${uc.colour}"></i> ${esc(uc.n)}` : typeof w[11] === "number" && w[11] >= 0 ? holderLine(w[11]) + ' <span class="dim">(its own row of the sector truth)</span>' : w[11] === -2 ? '<span class="dim">no one: open ground on the record (its own row of the sector truth names no holder, or it has no row; ROW FIX-UR2)</span>' : s ? holderLine(s.h) + ' <span class="dim">(the sector\'s)</span>' : '<span class="dim">-</span>'}${w[10] ? `<br>the world itself: ${esc(w[10])}` : ""}</dd>${w[8] ? `<dt>Of note</dt><dd>${esc(w[8])}</dd>` : ""}<dt>Position</dt><dd>${w[3] & 1 ? `<span class="dim">set in its square: the table gives no fine position (DERIVED placing)</span>` : `x ${w[1].toFixed(2)}, y ${w[2].toFixed(2)} <span class="dim">(SWGalacticMap)</span>`}</dd>${w[3] & 4 ? `<dt>Her record</dt><dd class="her">she knows this world</dd>` : ""}</dl>`
      + (fl.length ? `<h4>Ships here (${fl.length})</h4><ul>${fl.map(fleetLi).join("")}</ul>` : "")
      + (lanes.length ? `<h4>Lanes (${lanes.length})</h4><ul>${lanes.map(([l, li]) => `<li><span class="go" data-l="${li}">${esc(l.n)}</span> <span class="dim">${esc(l.c)}</span></li>`).join("")}</ul>` : "")
      + libLink(w[6] || null));
    body.querySelectorAll("[data-fl]").forEach((a) => (a.onclick = () => showFleet(+a.dataset.fl)));
    worldsLayer.redraw();
  }
  function showLane(li) {
    const l = D.lanes[li]; const line = laneLines[li]; let len = 0; for (let j = 2; j < l.pts.length; j += 2) len += Math.hypot(l.pts[j] - l.pts[j - 2], l.pts[j + 1] - l.pts[j - 1]);
    const secs = new Set(); for (const p of line) { const s = sectorAt(p.lng, p.lat); if (s >= 0) secs.add(s); }
    if (selOutline) map.removeLayer(selOutline); selOutline = L.polyline(line, { renderer: R.over, color: "#ffffff", weight: 4, opacity: 0.9, interactive: false }).addTo(map);
    open(`<div class="kind">Hyperspace lane</div><h2>${esc(l.n)}</h2><dl><dt>Class</dt><dd>${esc(l.c)}${l.how === "DERIVED" ? ' <span class="dim">(DERIVED: its line is placed, not charted)</span>' : l.how === "CHARTED" ? ' <span class="her">(charted by her)</span>' : ""}</dd><dt>Length</dt><dd>about ${len.toFixed(1)} squares (${Math.round(len * 5000).toLocaleString()} light-years)</dd></dl>`
      + `<h4>Stops (${l.stops.length})</h4><ul>${l.stops.map((s) => (typeof s === "number" ? `<li><span class="go" data-w="${s}">${esc(D.worlds[s][0])}</span></li>` : `<li class="dim">${esc(s)}</li>`)).join("")}</ul>`
      + `<h4>Sectors it crosses (${secs.size})</h4><ul class="cols">${[...secs].map((s) => `<li><span class="go" data-s="${s}">${esc(D.sectors[s].n || "a sector")}</span></li>`).join("")}</ul>`);
  }
  function showFleet(i) {
    const f = D.fleets[i]; const si = sectorAt(f.x, f.y);
    open(`<div class="kind">${f.side === "her" ? "Her fleet" : "A fleet"}${f.tf ? " (task force)" : ""}</div><h2>${esc(f.n)}</h2><dl><dt>Ships</dt><dd>${f.k ? f.k.toLocaleString() : "-"}</dd><dt>Job</dt><dd>${esc(f.job || "-")}</dd><dt>Where</dt><dd>${esc(f.sq || sqName(f.x, f.y))}${f.where ? `, ${esc(f.where)}` : ""}${f.moving ? " (sailing there)" : ""}</dd><dt>Sector</dt><dd>${si >= 0 ? `<span class="go" data-s="${si}">${esc(D.sectors[si].n || "a sector")}</span>` : "-"}</dd>${f.side !== "her" && D.holders[f.side] ? `<dt>Whose</dt><dd>${holderLine(f.side)}</dd>` : ""}</dl>${libLink(f.href || null, "Its row in the library")}`);
  }
  const goWorld = (i) => { const w = D.worlds[i]; map.flyTo(ll(w[1], w[2]), Math.max(z(), 4.5), { duration: 0.8 }); showWorld(i); };
  const boundsOf = (rings) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const r of rings) for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i] * CS); c = Math.max(c, r[i] * CS); b = Math.min(b, r[i + 1] * CS); d = Math.max(d, r[i + 1] * CS); } return L.latLngBounds(ll(a, b), ll(c, d)); };
  const goSector = (i) => { map.flyToBounds(boundsOf(D.sectors[i].rings), { padding: [80, 80], maxZoom: 4.5, duration: 0.8 }); showSector(i); };
  const goLane = (i) => { map.flyToBounds(L.latLngBounds(laneLines[i]), { padding: [60, 60], duration: 0.8 }); showLane(i); };
  map.on("click", (e) => { const w = hitWorld(e.containerPoint); if (w >= 0) later(() => showWorld(w)); });
  map.on("mousemove", (e) => { const h = hitWorld(e.containerPoint); if (h !== hover) { hover = h; map.getContainer().style.cursor = h >= 0 ? "pointer" : ""; worldsLayer.redraw(); } const g = e.latlng; document.getElementById("gm-at").textContent = g.lng >= 0 && g.lng < W && g.lat >= 0 && g.lat < H ? `${sqName(g.lng, g.lat)}  x ${g.lng.toFixed(2)}  y ${g.lat.toFixed(2)}${h >= 0 ? `  ${D.worlds[h][0]}` : ""}` : ""; });

  // ------------------------------------------------------------------ search: worlds, sectors, regions, lanes
  const IDX = []; D.worlds.forEach((w, i) => IDX.push([w[0], "world", i, tierOf(w[3])])); D.sectors.forEach((s, i) => { if (s.n && !s.fog) IDX.push([s.n, "sector", i, -1]); }); D.lanes.forEach((l, i) => IDX.push([l.n, "lane", i, -1])); D.regions.forEach((r, i) => { if (!(her && r.ur)) IDX.push([r.n, "region", i, -2]); });
  const q = document.getElementById("gm-q"), hits = document.getElementById("gm-hits"); let cur = [], on = 0;
  const fold = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const go = (h) => { hits.hidden = true; q.blur(); if (h[1] === "world") goWorld(h[2]); else if (h[1] === "sector") goSector(h[2]); else if (h[1] === "lane") goLane(h[2]); else { const r = D.regions[h[2]]; map.flyToBounds(boundsOf(r.rings), { padding: [40, 40], duration: 0.8 }); } };
  const render = () => { hits.innerHTML = cur.map((h, k) => `<li class="${k === on ? "on" : ""}" data-k="${k}"><span>${esc(h[0])}</span><small>${h[1]}${h[1] === "world" && D.worlds[h[2]][7] ? ` ${esc(D.worlds[h[2]][7])}` : ""}</small></li>`).join(""); hits.hidden = !cur.length; hits.querySelectorAll("li").forEach((li) => (li.onmousedown = (e) => { e.preventDefault(); go(cur[+li.dataset.k]); })); };
  q.addEventListener("input", () => { const t = fold(q.value.trim()); if (!t) { cur = []; render(); return; } const a = [], b = []; for (const h of IDX) { const n = fold(h[0]); if (n.startsWith(t)) a.push(h); else if (n.includes(t)) b.push(h); if (a.length > 40) break; } const rank = (h) => (h[1] === "region" ? -3 : h[1] === "sector" ? -2 : h[1] === "lane" ? -1 : h[3]); a.sort((x, y) => rank(x) - rank(y) || x[0].length - y[0].length); cur = [...a, ...b].slice(0, 14); on = 0; render(); });
  q.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { on = Math.min(cur.length - 1, on + 1); render(); e.preventDefault(); } else if (e.key === "ArrowUp") { on = Math.max(0, on - 1); render(); e.preventDefault(); } else if (e.key === "Enter" && cur[on]) go(cur[on]); else if (e.key === "Escape") { hits.hidden = true; q.blur(); } });
  q.addEventListener("blur", () => setTimeout(() => (hits.hidden = true), 120));

  // ------------------------------------------------------------------ the layers panel and the legend
  plabelsG = L.layerGroup();
  for (const l of D.labels || []) {
    const x = D.holders[l.h], col = x && x.rc && relOn(relOfHolder(x)) ? x.rc : x ? x.colour : "#e2e8f0";
    // the emblem, then the name (in its own box, so the declutter can set the name above, below or beside the emblem without moving the emblem off its seat)
    const html = '<div class="gm-plabel at-b" data-h="' + l.h + '"><svg width="30" height="30" viewBox="-12 -12 24 24" style="color:' + (x && x.her ? "#ffd0da" : "#f1f5f9") + '">' + (D.emblems[l.emblem] || "") + '</svg><div class="gm-pl-t"><span>' + esc(String(l.n).toUpperCase()) + "</span>" + (!l.seat && l.at ? "<small>(" + esc(l.at) + ")</small>" : "") + "</div></div>";
    // a power on its seat: its emblem stands for the seat, so the seat's own star under it is put away while the name shows (one symbol a place) and the
    // name opens the seat world's panel as the star would (the world of the seat: the one drawn at the label's own point)
    const seatW = l.seat ? D.worlds.findIndex((w) => Math.abs(w[1] - l.x) < 1e-3 && Math.abs(w[2] - l.y) < 1e-3) : -1;
    const mm = mk(l.x, l.y, L.divIcon({ html, className: "gm-plabel-wrap", iconSize: [0, 0], iconAnchor: [0, 0] }), "<b>" + esc(l.full || l.n) + "</b>" + (l.at ? "<br>" + esc(l.at) : "") + (x && x.rel && D.rel.all.find((g) => g.key === x.rel) ? "<br>" + esc(D.rel.all.find((g) => g.key === x.rel).name) : ""), seatW >= 0 ? () => showWorld(seatW) : null, plabelsG, -300); mm._lsize = l.size; mm._seatKey = seatW >= 0 ? `${D.worlds[seatW][1]},${D.worlds[seatW][2]}` : null;
  }
  const ZMAX = { plabels: 2.25 };
  // THE POWER NAMES PLACED (point-feature label placement: the name takes the first of its candidate places that is clear - below its emblem, above it,
  // right of it, left of it - Imhof 1975, "Positioning names on maps"; Christensen, Marks and Shieber 1995): clear of the names placed before it (the
  // largest power first), of the markers (a fleet, a garrison, a site, a front: 2026-12-09, "BENATHY KINGDOM" had a site's diamond in the middle of its
  // words) and of the open panels. The emblem never moves (it stands on its seat: P9). No clear place clear of markers: the first clear of the names and the
  // panels; none of those either: the name is hidden at this zoom (it shows nearer in).
  const POS = ["at-b", "at-t", "at-r", "at-l", "at-br", "at-bl", "at-tr", "at-tl"];
  const hitBox = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const declutter = () => {
    if (!map.hasLayer(plabelsG)) return; const placed = [], pan = panelBoxes(), cr = map.getContainer().getBoundingClientRect();
    const rel = (r) => [r.left - cr.left, r.top - cr.top, r.right - cr.left, r.bottom - cr.top];
    const ms = []; plabelsG.eachLayer((m) => ms.push(m)); ms.sort((a, b) => (b.options.zIndexOffset || 0) - (a.options.zIndexOffset || 0) || (b._lsize || 0) - (a._lsize || 0));
    // the seat stars come back first (a name hidden this time no longer stands for its seat), then the markers are read
    const seatOf = new Map(); iconsG.seats.eachLayer((s) => { const p = s.getLatLng(); seatOf.set(`${p.lng},${p.lat}`, s); const e = s.getElement && s.getElement(); if (e) e.style.visibility = ""; });
    const marks = []; document.querySelectorAll(".leaflet-marker-icon.gm-ico").forEach((e) => { if (e.style.visibility === "hidden") return; const k = e.firstElementChild || e; const r = k.getBoundingClientRect(); if (r.width) marks.push({ e, b: rel(r) }); });
    const view = map.getSize();
    for (const m of ms) {
      const el = m.getElement && m.getElement(); const inner = el && el.querySelector(".gm-plabel"); if (!inner) continue; inner.style.visibility = "visible";
      const own = m._seatKey ? seatOf.get(m._seatKey) : null, ownEl = own && own.getElement ? own.getElement() : null;
      const others = marks.filter((x) => x.e !== ownEl).map((x) => x.b);
      const at = (p) => { POS.forEach((c) => inner.classList.toggle(c, c === p)); const t = inner.querySelector(".gm-pl-t").getBoundingClientRect(), s = inner.querySelector("svg").getBoundingClientRect(); return { t: rel(t), s: rel(s) }; };
      const inView = (b) => b[0] >= EDGE.l && b[1] >= EDGE.t && b[2] <= view.x - EDGE.r && b[3] <= view.y - EDGE.b;
      let pick = null, cost = Infinity;
      for (const p of POS) { const g = at(p); if (!inView(g.t) || placed.some((o) => hitBox(g.t, o) || hitBox(g.s, o)) || pan.some((o) => hitBox(g.t, o))) continue; const n = others.filter((o) => hitBox(g.t, o)).length; if (n < cost) { cost = n; pick = { p, g }; } if (!n) break; }
      if (!pick || cost > 0) { at("at-b"); inner.style.visibility = "hidden"; continue; }   // never a name under a marker: it shows nearer in (2026-12-09)
      at(pick.p); placed.push(pick.g.t, pick.g.s);
      if (ownEl) ownEl.style.visibility = "hidden";   // the emblem is the seat's symbol now
    }
    window.GM.plabelPlaced = placed.length / 2;
  };
  map.on("zoomend moveend", () => setTimeout(() => { declutter(); worldsLayer.redraw(); }, 0));
  const LAYERS = {
    art: art, terr: null, sectors: null, regions: regionsG, grid: gridG, worlds: null, approx: null, wlabels: null, slabels: null, rlabels: null,
    lsuper: lanesG.lsuper, lminor: lanesG.lminor, lsecret: lanesG.lsecret, lur: lanesG.lur, ground: groundG, fleets: iconsG.fleets, garrisons: iconsG.garrisons, fronts: iconsG.fronts,
    pborders: pbordersG, plabels: plabelsG, seats: iconsG.seats, yards: iconsG.yards, stations: iconsG.stations, features: iconsG.features, tangle: tangleG, urareas: iconsG.urareas, charted: chartedG, findables: iconsG.findables, urpowers: null,
  };
  // the icon kinds come in at a zoom where they do not crowd (the seats always)
  const ZMIN = { yards: 0.25, stations: 2, garrisons: FAR, fleets: -1.5, fronts: -1.5, features: 0.5, urareas: 0.5, findables: FAR, seats: -1.5 };   // garrisons and sites past FAR (2026-12-09)
  const apply = () => {
    sizeFronts();
    for (const [k, lay] of Object.entries(LAYERS)) { if (!lay) continue; const want = ON[k] && (ZMIN[k] == null || z() >= ZMIN[k]) && (ZMAX[k] == null || z() <= ZMAX[k]); if (want && !map.hasLayer(lay)) lay.addTo(map); else if (!want && map.hasLayer(lay)) map.removeLayer(lay); }
    if (art) art.setOpacity(ST.art);
    renderFleets();
    restyleSectors(); worldsLayer.redraw(); save();
  };
  const farClass = () => map.getContainer().classList.toggle("gm-far", z() < FAR);
  map.on("zoomend", farClass); farClass();
  map.on("zoomend", apply); map.on("zoom", () => { if (art && map.hasLayer(art)) art.setOpacity(ST.art); });
  const lp = document.getElementById("gm-layers"), lb = document.getElementById("gm-layers-btn");
  const setLayersOpen = (open) => { lp.hidden = !open; lb.setAttribute("aria-expanded", String(open)); document.body.classList.toggle("gm-layers-open", open); ST.layersOpen = open; };
  lb.onclick = () => { setLayersOpen(lp.hidden); save(); setTimeout(() => { declutter(); worldsLayer.redraw(); }, 0); };
  setLayersOpen(ST.layersOpen && window.innerWidth >= 760);   // folded at the start unless it was left open (never open at the start on a phone)
  const cb = (k, label, sw = "") => `<label><input type="checkbox" data-k="${k}"${ON[k] ? " checked" : ""}> ${label}${sw}</label>`;
  const lineSw = (c, dash) => `<svg width="26" height="10"><line x1="1" y1="5" x2="25" y2="5" stroke="${c}" stroke-width="6" opacity=".2"/><line x1="1" y1="5" x2="25" y2="5" stroke="${c}" stroke-width="2"${dash ? ` stroke-dasharray="${dash}"` : ""}/></svg>`;
  const nLanes = (g) => D.lanes.filter((l) => laneGroup(l) === g).length;
  lp.innerHTML = `<h3>The galaxy art</h3>${ARTS.own || ARTS.dk ? cb("art", "Galaxy art") + (ARTS.own && ARTS.dk ? `<div class="gm-artpick"><label><input type="radio" name="gm-art" value="own"${ST.which === "own" ? " checked" : ""}> the map's own</label><label><input type="radio" name="gm-art" value="dk"${ST.which === "dk" ? " checked" : ""}> the DK poster</label></div>` : "") + `<div class="slider">opacity <input id="gm-art-op" type="range" min="0" max="1" step="0.05" value="${ST.art}" aria-label="Galaxy art opacity"><output id="gm-art-v">${Math.round(ST.art * 100)}%</output></div>` : `<p class="gm-note">${D.public ? esc(D.public.art) : "No galaxy art could be read."}</p>`}
    ${cb("terr", "Territory colours")}<div class="slider">opacity <input id="gm-terr-op" type="range" min="0" max="0.9" step="0.05" value="${ST.terr}" aria-label="Territory opacity"><output id="gm-terr-v">${Math.round(ST.terr * 100)}%</output></div>
    ${D.rel.groups.length ? '<h3>Show her relations</h3><p class="gm-note">The map is the galaxy, each power in its own colour. Switch a group on to draw its powers in the group\'s colour.</p>' + D.rel.groups.filter((g) => g.key !== "unknown").map((g) => '<label><input type="checkbox" data-rel="' + g.key + '"' + (ST.rel.has(g.key) ? " checked" : "") + '> <i class="sw" style="display:inline-block;width:12px;height:12px;background:' + g.colour + ';vertical-align:-1px;margin:0 4px"></i> ' + esc(g.name) + "</label>").join("") + '<label><input type="checkbox" data-rel="*"' + (D.rel.groups.every((g) => g.key === "unknown" || ST.rel.has(g.key)) ? " checked" : "") + '> all of them (the Galactic Index)</label>' : ""}
    <h3>The map</h3>${cb("pborders", "Power borders")}${cb("plabels", "Power names and emblems")}${cb("regions", "Regions")}${cb("sectors", "Sector outlines")}${cb("grid", "Grid squares")}${cb("rlabels", "Region names")}${cb("slabels", "Sector names")}
    <h3>Systems</h3>${cb("worlds", `Worlds <span class="dim">(${D.worlds.length.toLocaleString()})</span>`)}${cb("approx", "Worlds set in their square")}${cb("wlabels", "World names")}
    <h3>Hyperspace lanes</h3>${cb("lsuper", `Trade routes (super, major) <span class="dim">${nLanes("lsuper")}</span>`, `<i style="margin-left:auto">${lineSw("#fde68a")}</i>`)}${cb("lminor", `Minor lanes <span class="dim">${nLanes("lminor")}</span>`, `<i style="margin-left:auto">${lineSw("#22d3ee")}</i>`)}${cb("lsecret", `Restricted and secret <span class="dim">${nLanes("lsecret")}</span>`, `<i style="margin-left:auto">${lineSw("#a855f7", "3 4")}</i>`)}${cb("lur", `Unknown Regions lanes <span class="dim">${nLanes("lur")}</span>`, `<i style="margin-left:auto">${lineSw("#7dd3fc", "7 5")}</i>`)}
    <h3>${!D.side ? "Forces" : her ? "Her side" : "The powers' forces"}</h3>${D.side || !her ? cb("ground", her ? "Her ground and borders" : "Her ground and borders") : ""}${cb("fleets", `Her fleets and task forces <span class="dim">${D.fleets.filter((f) => f.side === "her").length}</span>`)}${cb("rfleets", `${her ? "Fleets her agents see" : "Other powers' fleets"} <span class="dim">${D.fleets.filter((f) => f.side !== "her").length}</span>`)}${cb("garrisons", `Garrisons <span class="dim">${D.garrisons.length}</span>`)}${cb("fronts", `Fronts <span class="dim">${D.fronts.length}</span>`)}
    <h3>Places</h3>${cb("seats", "Capitals and seats")}${cb("yards", "Shipyards")}${cb("stations", "Stations and outposts")}${cb("features", "Nebulae and features")}
    <h3>The Unknown Regions</h3>${cb("tangle", "The tangle (anomaly line)")}${her ? cb("charted", `Charted by her survey <span class="dim">${(D.charted || []).length}</span>`) : cb("urareas", "Areas and ranges") + cb("charted", `Charted by her survey <span class="dim">${(D.charted || []).length}</span>`)}
    ${!her ? `<h3>Out of game</h3>${cb("findables", `Findable sites <span class="dim">${(D.findables || []).length}</span>`)}` : ""}
    <h3>Who holds what</h3><div class="gm-legend">${D.holders.map((x, i) => [x, i]).sort((a, b) => (b[0].her ? 1 : 0) - (a[0].her ? 1 : 0) || b[0].n - a[0].n).map(([x, i]) => `<i class="sw" style="${swatchCss(i)}"></i><span>${esc(x.name)}${x.her ? ' <span style="color:#f9a8d4">(her side)</span>' : ""}</span><span class="n">${x.n}</span>`).join("")}<i class="sw" style="background:${UNHELD}"></i><span>${her ? "open ground, or no holder she knows of" : "no holder readable"}</span><span class="n"></span>${her ? `<i class="sw" style="background:#05070d"></i><span>uncharted (the Unknown Regions beyond her survey)</span><span class="n"></span>` : ""}</div>
    ${!her && D.urPowers.length ? `<h3>Unknown Regions powers</h3><div class="gm-legend">${D.urPowers.map((p) => `<i class="sw" style="background:${p.colour}"></i><span>${esc(p.n)}</span><span class="n">${p.seat ? esc(p.seat) : ""}</span>`).join("")}</div>` : ""}
    <h3>Places</h3><div class="gm-keys">${ICO.seat()}<span>a capital, a power's seat (a power's emblem stands in its place where its name is shown)</span>${ICO.yard()}<span>shipyards</span>${ICO.station()}<span>a station or outpost</span>${D.side ? `${ICO.inst("crest")}<span>her installation</span>` : ""}${!her ? `${ICO.find()}<span>a findable site</span>` : ""}${ICO.feature()}<span>a nebula or anomaly</span></div>
    <h3>Forces</h3><p class="gm-note" style="margin:0 0 4px">The frame says whose, as on a military map (NATO APP-6): its shape and colour, so it reads without colour too.</p><div class="gm-keys">${ICO.fleet("friend")}<span>a fleet of her side or her allies (the number: its ships)</span>${ICO.fleet("hostile")}<span>a fleet at war with her</span>${ICO.fleet("neutral")}<span>another power's fleet (not at war with her)</span>${ICO.fleet("unknown")}<span>a fleet of a power not known</span>${ICO.garrison(false)}<span>her garrison</span>${ICO.garrison(true)}<span>her garrison short of men (the red bar)</span>${ICO.frontKey()}<span>a front: a strike or raid under way</span></div>
    <h3>Worlds and lines</h3><div class="gm-keys"><svg width="22" height="14"><circle cx="11" cy="7" r="4" fill="#fbbf24" stroke="#000"/></svg><span>a world (coloured by its region's ring)</span><svg width="22" height="14"><circle cx="11" cy="7" r="3.5" fill="none" stroke="#cbd5e1"/></svg><span>a world set in its square (no fine position)</span><svg width="22" height="14"><circle cx="11" cy="7" r="3.5" fill="#fff"/><circle cx="11" cy="7" r="6" fill="none" stroke="#ff4f9a"/></svg><span>a world on her record</span>
      ${D.side || !her ? `<svg width="22" height="12"><line x1="1" y1="6" x2="21" y2="6" stroke="#fcd34d" stroke-width="2"/></svg><span>her ground</span><svg width="22" height="12"><line x1="1" y1="6" x2="21" y2="6" stroke="#fcd34d" stroke-width="1.5" stroke-dasharray="4 3"/></svg><span>sworn to her</span><svg width="22" height="12"><line x1="1" y1="6" x2="21" y2="6" stroke="#f87171" stroke-width="1.6" stroke-dasharray="6 4"/></svg><span>a sector on her border</span>` : ""}</div>
    <p class="gm-note">${esc(D.notes.names)} ${esc(D.notes.approx)} ${esc(D.notes.shapes)}${ST.which === "own" && ARTS.own ? ` The art: ${esc(ARTS.own.name)}, ${esc(ARTS.own.credit)}.` : ST.which === "dk" && D.base ? ` The art: ${esc(D.base.name)} (${esc(D.base.credit)}), laid on the grid by an affine fit on ${D.base.residuals.filter((r) => r.used).length} worlds read off it (mean miss ${D.base.rms_squares} of a square: the art and the table's positions disagree by that much).` : ""} The holders as the record stands at ${esc(D.when)}.${D.public ? ` <b>${esc(D.public.note)}</b>` : ""}</p>`;
  // a relation toggle (the Layers panel or the faction key): its group's powers in the group's colour; "*" all of them
  const setRel = (k, on) => { const keys = k === "*" ? D.rel.groups.map((g) => g.key).filter((x) => x !== "unknown") : [k]; for (const x of keys) on ? ST.rel.add(x) : ST.rel.delete(x); lp.querySelectorAll("input[data-rel]").forEach((c) => { c.checked = c.dataset.rel === "*" ? D.rel.groups.every((g) => g.key === "unknown" || ST.rel.has(g.key)) : ST.rel.has(c.dataset.rel); }); restyleSectors(); drawIndex(); if (typeof restyleLabels === "function") restyleLabels(); save(); };
  window.GM_setRel = setRel;
  lp.querySelectorAll("input[data-rel]").forEach((c) => c.addEventListener("change", () => setRel(c.dataset.rel, c.checked)));
  lp.querySelectorAll("input[type=checkbox][data-k]").forEach((c) => c.addEventListener("change", () => { ON[c.dataset.k] = c.checked; apply(); }));
  lp.querySelectorAll("input[name=gm-art]").forEach((r) => r.addEventListener("change", () => { if (!r.checked || !ARTS[r.value]) return; if (art && map.hasLayer(art)) map.removeLayer(art); ST.which = r.value; art = new ArtLayer(ARTS[ST.which]); LAYERS.art = art; window.GM.art = art; apply(); }));
  const ao = document.getElementById("gm-art-op"); if (ao) ao.addEventListener("input", () => { ST.art = +ao.value; document.getElementById("gm-art-v").textContent = `${Math.round(ST.art * 100)}%`; if (art) art.setOpacity(ST.art); save(); });
  const to = document.getElementById("gm-terr-op"); to.addEventListener("input", () => { ST.terr = +to.value; document.getElementById("gm-terr-v").textContent = `${Math.round(ST.terr * 100)}%`; restyleSectors(); save(); });

  // ------------------------------------------------------------------ THE INDEX (his reference picture): the title cartouche and the faction key top left, her
  // strategic assets and her key objectives bottom left, a compass rose and a scale bar bottom right; each panel folds away (a <details>)
  const ix = document.getElementById("gm-index"), ixb = document.getElementById("gm-index-low");
  const emb = (k, c, w = 46) => '<svg width="' + w + '" height="' + w + '" viewBox="-12 -12 24 24" style="color:' + c + '">' + (D.emblems[k] || "") + "</svg>";
  const boxOpen = (k) => (ST.boxes[k] ? " open" : "");   // folded at the start; as he left it after
  function drawIndex() {
    if (!ix) return; const C = D.cartouche || {};
    const groups = D.rel.groups || [];
    // the faction key: every relation group, each a toggle (a click on its row switches it); then the powers in their own colours
    const relHtml = groups.map((g) => '<i class="sw" style="background:' + g.colour + ';' + (g.key !== "unknown" && !ST.rel.has(g.key) ? "opacity:.35;outline:1px dashed #94a3b8" : "") + '"></i><span class="gm-relrow" data-rel="' + g.key + '" style="cursor:' + (g.key === "unknown" ? "default" : "pointer") + '" title="' + esc((g.key === "unknown" ? "" : (ST.rel.has(g.key) ? "Shown: click to hide. " : "Click to show on the map. ")) + (g.powers || []).join("; ")) + '">' + esc(g.name) + '</span><span class="n">' + (g.n || "") + "</span>").join("");
    const keyHtml = D.holders.map((x, i) => [x, i]).sort((a, b) => b[0].n - a[0].n).slice(0, 14).map(([x, i]) => '<i class="sw" style="' + swatchCss(i) + '"></i><span>' + esc(x.name) + '</span><span class="n">' + x.n + "</span>").join("") + (D.holders.length > 14 ? '<span></span><span class="dim">and ' + (D.holders.length - 14) + " more (Layers)</span><span></span>" : "");
    ix.innerHTML = '<div class="gm-cart">' + emb(C.emblem || "crest", "#e5e7eb") + '<div><div class="t">' + esc(C.title || "GALACTIC INDEX") + '</div><div class="s">' + esc(C.subtitle || "") + '</div><div class="d">' + esc(C.date || "") + (C.after_endor != null ? " &bull; " + C.after_endor.toLocaleString() + " Days After Endor" : "") + "</div></div></div>"
      + (groups.length ? '<details class="gm-box" data-box="key"' + boxOpen("key") + '><summary>Faction key (click to show)</summary><div class="gm-legend">' + relHtml + "</div></details>" : "")
      + '<details class="gm-box" data-box="powers"' + boxOpen("powers") + '><summary>The powers</summary><div class="gm-legend">' + keyHtml + "</div></details>";
    ix.querySelectorAll(".gm-relrow").forEach((el) => { if (el.dataset.rel !== "unknown") el.addEventListener("click", () => setRel(el.dataset.rel, !ST.rel.has(el.dataset.rel))); });
    if (!ixb) return; const A = D.assets || {};
    const cls = (A.classes || []).slice(0, 8);
    ixb.innerHTML = (D.side ? '<details class="gm-box" data-box="assets"' + boxOpen("assets") + '><summary>' + (C.subtitle && /^IMPERIAL/.test(C.subtitle) ? "Imperial strategic assets" : "Her strategic assets") + "</summary><ul>"
      + (A.installations || []).map((x, i) => '<li class="go" data-ia="' + i + '">' + ICO.inst(x.kind) + " <b>" + esc(x.n) + '</b> <span class="dim">' + esc(x.sq) + "</span></li>").join("")
      + cls.map((c) => "<li>" + ICO.fleet("friend", 16) + " " + esc(c.cls) + ' <span class="dim">' + c.n.toLocaleString() + "</span></li>").join("")
      + "<li>" + ICO.fleet("friend", 16) + " " + (A.formations || 0) + " fleets, " + (A.task_forces || 0) + " task forces</li></ul></details>" : "")
      + ((D.objectives || []).length ? '<details class="gm-box" data-box="objectives"' + boxOpen("objectives") + '><summary>Key objectives</summary><ol>' + D.objectives.map((o) => "<li>" + esc(o.n) + "</li>").join("") + "</ol></details>" : "");
    for (const el of [ix, ixb]) el.querySelectorAll("details[data-box]").forEach((d) => d.addEventListener("toggle", () => { ST.boxes[d.dataset.box] = d.open; save(); setTimeout(() => { declutter(); worldsLayer.redraw(); }, 0); }));
    ixb.querySelectorAll("[data-ia]").forEach((li) => (li.onclick = () => { const x = A.installations[+li.dataset.ia]; map.flyTo(ll(x.x, x.y), Math.max(z(), 4), { duration: 0.8 }); }));
  }
  // the compass rose and the scale bar in light years, from the grid's own scale (one square is 5,000 light-years, as printed on the DK and Legends maps)
  const comp = document.getElementById("gm-compass");
  function drawScale() {
    if (!comp) return; const k = map.getZoomScale(z(), 0) * S, ly = k / 5000;
    const steps = [100, 250, 500, 1000, 2500, 5000, 10000]; let st = steps[0]; for (const x of steps) if (x * ly <= 75) st = x;
    const w = st * ly;
    comp.querySelector(".gm-scale").innerHTML = '<svg width="' + Math.round(w * 3 + 44) + '" height="30"><g transform="translate(14 6)">' + [0, 1, 2].map((i) => '<rect x="' + (i * w).toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="6" fill="' + (i % 2 ? "#0b1020" : "#e5e7eb") + '" stroke="#e5e7eb" stroke-width=".8"/>').join("") + [0, 1, 2, 3].map((i) => '<text x="' + (i * w).toFixed(1) + '" y="19" font-size="10" text-anchor="middle" fill="#cbd5e1">' + (i * st).toLocaleString() + (i === 3 ? " LY" : "") + "</text>").join("") + "</g></svg>";
  }
  if (comp) comp.innerHTML = '<svg class="rose" width="74" height="74" viewBox="-37 -37 74 74"><circle r="30" fill="rgba(9,13,24,.7)" stroke="#94a3b8" stroke-width=".8"/><circle r="24" fill="none" stroke="#475569" stroke-width=".6" stroke-dasharray="2 2"/><path d="M0-31L4.5 0 0 31-4.5 0Z" fill="#e5e7eb"/><path d="M-31 0L0-3.5 31 0 0 3.5Z" fill="#94a3b8"/><path d="M0-31L4.5 0H-4.5Z" fill="#ff4f9a"/><text y="-32.5" text-anchor="middle" font-size="9" fill="#e5e7eb" font-family="Palatino Linotype, Georgia, serif">N</text></svg><div class="gm-scale"></div>';
  map.on("zoomend", drawScale);
  // ------------------------------------------------------------------ the view: from the address (#zoom/x/y), else the whole galaxy
  const foot = () => { document.getElementById("gm-zoom").textContent = `zoom ${z().toFixed(2)}`; const k = map.getZoomScale(z(), 0) * S; document.getElementById("gm-scale").textContent = `1 square = 5,000 light-years = ${Math.round(k)} px`; };
  map.on("zoomend moveend", () => { foot(); const c = map.getCenter(); try { history.replaceState(null, "", `#${z().toFixed(2)}/${c.lng.toFixed(3)}/${c.lat.toFixed(3)}`); } catch (e) { /* file: */ } });
  const h = /^#(-?[\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)/.exec(location.hash);
  if (h) map.setView(ll(+h[2], +h[3]), +h[1]); else map.fitBounds(L.latLngBounds(ll(-0.5, 0), ll(W + 0.5, H)), { padding: [10, 50] });
  if (art && ON.art) art.addTo(map);
  renderFleets(); apply(); foot(); drawIndex(); drawScale(); setTimeout(() => { declutter(); worldsLayer.redraw(); }, 0);   // redrawn after the declutter: a power name it hides no longer keeps a region name off the map
  window.GM.layerOn = (k) => (LAYERS[k] ? map.hasLayer(LAYERS[k]) : null); window.GM.LAYER_KEYS = Object.keys(LAYERS); window.GM.ZMIN = ZMIN; window.GM.ZMAX = ZMAX; window.GM.ST = ST; window.GM.restyle = restyleSectors;
  window.GM.open = open; window.GM.esc = esc; window.GM.ll = ll; window.GM.R = R; window.GM.sqName = sqName;   // ROW LIB-WAR: warmodes.js draws the war's map modes on this map
  window.GM.ready = true; window.GM.showSector = showSector; window.GM.showWorld = showWorld; window.GM.showLane = showLane; window.GM.goWorld = goWorld; window.GM.goSector = goSector; window.GM.apply = apply; window.GM.art = art; window.GM.hitWorld = hitWorld; window.GM.sectorAt = sectorAt;
})();
