/* tools/library/assets/galaxy/base.js - THE 4 ABY BASE MAP on MapLibre GL JS (rows R5-R6 of plans/MAP-DESIGN-4ABY.md, #4333).
   His words (2026-12-07): "look very good like the offical interactive map. Show lanes show everything be able to zoom Select sectors toggle icons
   everything an offical map with high production would have"; "the map and the library are to help us find issues".
   Methods, each named where used: a non-geographic MapLibre map (the galaxy laid on the Web Mercator world square, grid (x + 2.5) / 27); the art as a raster
   tile pyramid served through addProtocol from script files (a page opened from a FILE cannot fetch); ONE COLLISION ENGINE for every label (MapLibre's
   symbol placement: a later label that would overlap an earlier one is not drawn), priority by rank (symbol-sort-key; Imhof 1975: the more important
   name is placed first), point names at the best of eight positions round their dot (variable anchors: Imhof's preferred positions), area names set ALONG
   their band (symbol-placement line), the scale ladder of an atlas (minzoom by rank: generalization), DK-poster styling (translucent region bands with a
   soft glowing edge, white hairline routes, dots coloured by region, one condensed face). Reads window.GBASE (tools/library/galaxybase.mjs). */
(function () {
  "use strict";
  const D = window.GBASE;
  const fail = (m) => document.body.insertAdjacentHTML("beforeend", `<p style="position:fixed;top:80px;left:20px;color:#fca5a5">${m}</p>`);
  if (!D || !window.maplibregl) return fail("Não foi possível ler os dados do mapa ou a biblioteca do mapa.");
  const WIN = D.window;
  const toLL = (x, y) => { const c = new maplibregl.MercatorCoordinate((x - WIN.x0) / WIN.span, (y - WIN.y0) / WIN.span); const p = c.toLngLat(); return [p.lng, p.lat]; };
  const fromLL = (ll) => { const c = maplibregl.MercatorCoordinate.fromLngLat(ll); return [c.x * WIN.span + WIN.x0, c.y * WIN.span + WIN.y0]; };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sqName = (x, y) => `${String.fromCharCode(67 + Math.floor(x))}-${Math.floor(y)}`;
  const KEY = "gb-state-" + (D.era || "base") + (D.public ? "-pub" : "");
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } })();
  const ON = Object.assign({ art: true, regions: true, sectors: true, grid: true, routes_super: true, routes_major: true, routes_minor: true, routes_secret: true, worlds: true, approx: true, labels: true, era: true, flash: true, features: true, faults: false }, saved && saved.on);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ on: ON })); } catch (e) { /* private */ } };

  // ------------------------------------------------------------------ the region colours: one quiet analogous family (design 4.5), the Core warm
  const RC = { "Deep Core": "#fff4d6", "Core Worlds": "#ffd98a", "Colonies": "#f6b26b", "Inner Rim": "#e0a3ff", "Expansion Region": "#b49bff", "Mid Rim": "#8aa2ff",
    "Outer Rim": "#6b8cff", "Hutt Space": "#7ee0b0", "Wild Space": "#9fb0c8", "Unknown Regions": "#6b7891" };
  const rc = (n) => RC[n] || "#8aa2ff";

  // ------------------------------------------------------------------ GeoJSON from the package (grid units -> the map's lng/lat)
  const ring = (r) => { const out = []; for (let i = 0; i < r.length; i += 2) out.push(toLL(r[i], r[i + 1])); if (out.length) out.push(out[0]); return out; };
  const inRing = (x, y, r) => { let ins = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; return ins; };
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += (r[j] + r[i]) * (r[j + 1] - r[i + 1]); return Math.abs(a / 2); };
  // a traced item's rings -> polygons (an outer ring and the rings directly inside it as its holes)
  function polys(rings) {
    const R = rings.filter((r) => r.length >= 6).sort((a, b) => area(b) - area(a)); const depth = R.map((r, i) => R.slice(0, i).filter((o) => inRing(r[0], r[1], o)).length);
    const out = []; R.forEach((r, i) => { if (depth[i] % 2) return; const holes = R.filter((h, j) => j > i && depth[j] === depth[i] + 1 && inRing(h[0], h[1], r)); out.push([ring(r), ...holes.map(ring)]); });
    return out;
  }
  const fc = (features) => ({ type: "FeatureCollection", features });
  const regionF = [], regionLineF = [];
  // CHAIKIN'S corner cutting (Chaikin 1974), the smoothing of a traced raster edge: each pass replaces a corner by two points a quarter of the way along
  const chaikin = (r, n) => { let p = r; for (let k = 0; k < n; k++) { const q = []; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; q.push(0.75 * p[i] + 0.25 * p[j], 0.75 * p[i + 1] + 0.25 * p[j + 1], 0.25 * p[i] + 0.75 * p[j], 0.25 * p[i + 1] + 0.75 * p[j + 1]); } p = q; } return p; };
  const regionLabF = [];
  D.regions.forEach((g, i) => {
    // a region's outline: its pieces of half a square or more (a lone world the appendix files under a region far from its body is not a band)
    const big = g.rings.filter((r) => area(r) >= 0.5).map((r) => chaikin(r, 3)); const P = polys(big); if (!P.length) return;
    regionF.push({ type: "Feature", id: i, properties: { i, n: g.n, c: rc(g.n) }, geometry: { type: "MultiPolygon", coordinates: P } });
    regionLineF.push({ type: "Feature", properties: { n: g.n.toUpperCase(), c: rc(g.n) }, geometry: { type: "MultiLineString", coordinates: P.flat() } });
    // the NAME's own line: the band's largest outer ring smoothed hard (an area name runs along a calm curve, Imhof), set a little inside the band
    const outer = [...g.rings].sort((a, b) => area(b) - area(a))[0]; if (outer) regionLabF.push({ type: "Feature", properties: { n: g.n.toUpperCase(), c: rc(g.n) }, geometry: { type: "LineString", coordinates: ring(chaikin(outer, 6)) } });
  });
  const sectorF = [], sectorLabF = [];
  // #4367: where the official records disagree, the strip that ties a world to the sector the appendix files it in, drawn as a ghost (faint, dashed)
  const ghostF = (D.ghosts || []).map((g, i) => { const P = polys(g.rings); return P.length ? { type: "Feature", id: i, properties: { i, w: g.w, s: g.s }, geometry: { type: "MultiPolygon", coordinates: P } } : null; }).filter(Boolean);
  D.sectors.forEach((s, i) => { const P = polys(s.rings); if (!P.length) return; sectorF.push({ type: "Feature", id: i, properties: { i, n: s.n, r: D.regions[s.r] ? D.regions[s.r].n : "", a: s.a, d: s.derived === false ? 0 : 1 }, geometry: { type: "MultiPolygon", coordinates: P } }); sectorLabF.push({ type: "Feature", properties: { i, n: s.n.replace(/\*$/, "").toUpperCase(), a: s.a }, geometry: { type: "Point", coordinates: toLL(s.c[0], s.c[1]) } }); });
  const worldF = D.worlds.map((w, i) => ({ type: "Feature", id: i, properties: { i, n: w[0], k: w[3], rank: w[4], c: rc(w[7] === "Outer Rim Territories" ? "Outer Rim" : w[7]) }, geometry: { type: "Point", coordinates: toLL(w[1], w[2]) } }));
  const routeF = D.routes.map((r, i) => { const c = []; for (let k = 0; k < r.line.length; k += 2) c.push(toLL(r.line[k], r.line[k + 1])); return { type: "Feature", id: i, properties: { i, n: r.n, cls: r.c, approx: r.approx ? 1 : 0 }, geometry: { type: "LineString", coordinates: c } }; });
  const gridF = []; for (let c = 0; c <= D.grid.cols; c++) gridF.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [toLL(c, 0), toLL(c, D.grid.rows)] } }); for (let r = 0; r <= D.grid.rows; r++) gridF.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [toLL(0, r), toLL(D.grid.cols, r)] } });
  const gridLabF = []; for (let c = 0; c < D.grid.cols; c++) for (const y of [0.45, D.grid.rows - 0.45]) gridLabF.push({ type: "Feature", properties: { t: String.fromCharCode(67 + c) }, geometry: { type: "Point", coordinates: toLL(c + 0.5, y) } }); for (let r = 1; r < D.grid.rows; r++) for (const x of [0.3, D.grid.cols - 0.3]) gridLabF.push({ type: "Feature", properties: { t: String(r) }, geometry: { type: "Point", coordinates: toLL(x, r + 0.5) } });
  const E = D.era; const powerF = [], powerLabF = [], markF = [];
  if (E) E.powers.forEach((p, i) => { const P = polys(p.rings); if (P.length) powerF.push({ type: "Feature", id: i, properties: { i, n: p.n, c: p.colour, big: p.id === "empire" ? 1 : 0 }, geometry: { type: "MultiPolygon", coordinates: P } }); const at = p.seat || p.marks[0]; if (at) powerLabF.push({ type: "Feature", properties: { i, n: p.n.toUpperCase(), c: p.colour, big: p.id === "empire" ? 1 : 0 }, geometry: { type: "Point", coordinates: toLL(at[1], at[2] - (p.id === "empire" ? 0.55 : 0.32)) } }); for (const m of p.marks) markF.push({ type: "Feature", properties: { n: m[0], c: p.colour, pw: p.n }, geometry: { type: "Point", coordinates: toLL(m[1], m[2]) } }); });
  const flashF = E ? E.flashpoints.map((f, i) => ({ type: "Feature", properties: { i, n: f.n, what: f.what }, geometry: { type: "Point", coordinates: toLL(f.x, f.y) } })) : [];
  const beyondF = E ? E.beyond.map((b) => ({ type: "Feature", properties: { n: b.n, note: b.note }, geometry: { type: "Point", coordinates: toLL(b.x, b.y) } })) : [];
  const featF = D.features.map((f) => ({ type: "Feature", properties: { n: f.n }, geometry: { type: "Point", coordinates: toLL(f.x, f.y) } }));
  // a era's seats: each power's capital (its seat world's position), drawn with the main map's capital medallion (2026-12-09, his words: "do the base
  // pages icons too")
  const seatF = E ? E.powers.filter((p) => p.seat).map((p) => ({ type: "Feature", properties: { n: p.seat[0], pw: p.n }, geometry: { type: "Point", coordinates: toLL(p.seat[1], p.seat[2]) } })) : [];
  const faultF = D.faults.filter((f) => f.x != null).map((f, i) => ({ type: "Feature", properties: { i: D.faults.indexOf(f), k: f.k, n: f.n }, geometry: { type: "Point", coordinates: toLL(f.x, f.y) } }));

  // ------------------------------------------------------------------ the art tiles through a protocol: each tile is a script that hands its bytes over
  const tileWait = new Map(), tileGot = new Map();
  window.GBT = (key, b64) => { const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); tileGot.set(key, a.buffer); const w = tileWait.get(key); if (w) { tileWait.delete(key); w(a.buffer); } };
  const artBase = (document.querySelector('script[src$="assets/galaxy/base.js"]').getAttribute("src") || "").replace(/base\.js$/, "art/");
  maplibregl.addProtocol("gbart", (params) => {
    const key = params.url.replace(/^gbart:\/\//, "");
    if (tileGot.has(key)) return Promise.resolve({ data: tileGot.get(key).slice(0) });
    return new Promise((res, rej) => { tileWait.set(key, (buf) => res({ data: buf.slice(0) })); const s = document.createElement("script"); s.src = artBase + key + ".js"; s.onerror = () => { tileWait.delete(key); rej(new Error("no tile " + key)); }; document.head.appendChild(s); });
  });

  // ------------------------------------------------------------------ the style
  const FONT = { serif: ["Cinzel Regular"], serifB: ["Cinzel SemiBold"], sans: ["Barlow Condensed Medium"], sansR: ["Barlow Condensed Regular"], sansB: ["Barlow Condensed SemiBold"], ital: ["Barlow Condensed Italic"] };
  const vis = (k) => (ON[k] ? "visible" : "none");
  const BAND = ["match", ["get", "n"], "Deep Core", 0.34, "Core Worlds", 0.3, "Colonies", 0.25, "Inner Rim", 0.2, "Expansion Region", 0.16, "Mid Rim", 0.13, "Outer Rim", 0.09, "Hutt Space", 0.22, "Wild Space", 0.06, 0.05];
  const HALO = "#03050c";
  const style = { version: 8, sources: {
      art: { type: "raster", tiles: ["gbart://{z}/{x}/{y}"], tileSize: 256, minzoom: 0, maxzoom: D.art.max_zoom },
      regions: { type: "geojson", data: fc(regionF) }, regionLines: { type: "geojson", data: fc(regionLineF) }, regionLabels: { type: "geojson", data: fc(regionLabF) },
      sectors: { type: "geojson", data: fc(sectorF), promoteId: "i" }, sectorLabels: { type: "geojson", data: fc(sectorLabF) }, ghosts: { type: "geojson", data: fc(ghostF) },
      worlds: { type: "geojson", data: fc(worldF), promoteId: "i" }, routes: { type: "geojson", data: fc(routeF), promoteId: "i" },
      grid: { type: "geojson", data: fc(gridF) }, gridLabels: { type: "geojson", data: fc(gridLabF) },
      powers: { type: "geojson", data: fc(powerF) }, powerLabels: { type: "geojson", data: fc(powerLabF) }, marks: { type: "geojson", data: fc(markF) },
      flash: { type: "geojson", data: fc(flashF) }, seats: { type: "geojson", data: fc(seatF) }, beyond: { type: "geojson", data: fc(beyondF) }, features: { type: "geojson", data: fc(featF) }, faults: { type: "geojson", data: fc(faultF) } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#02040a" } },
      { id: "art", type: "raster", source: "art", layout: { visibility: vis("art") }, paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 0, 1, 4, 0.92, 6, 0.7], "raster-fade-duration": 0, "raster-resampling": "linear" } },
      // the region bands: a translucent fill, a soft glow at the edge (a wide blurred line), a fine crisp edge (the DK poster's bands)
      // a band's fill strongest at the Core, quieter outward (the DK poster's bands: bold within, calm at the Rim), fading as one zooms in to the worlds
      { id: "region-fill", type: "fill", source: "regions", layout: { visibility: vis("regions") }, paint: { "fill-color": ["get", "c"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 0, BAND, 4, ["*", 0.7, BAND], 6, ["*", 0.35, BAND]] } },   // "zoom" only at the top of an interpolate (the style spec)
      { id: "region-glow", type: "line", source: "regionLines", layout: { visibility: vis("regions"), "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 0, 8, 4, 16], "line-blur": ["interpolate", ["linear"], ["zoom"], 0, 7, 4, 14], "line-opacity": 0.4 } },
      { id: "region-line", type: "line", source: "regionLines", layout: { visibility: vis("regions"), "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": 1, "line-opacity": 0.75 } },
      { id: "grid", type: "line", source: "grid", layout: { visibility: vis("grid") }, paint: { "line-color": "#93c5fd", "line-width": 0.6, "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, 0.07, 4, 0.16] } },
      { id: "power-fill", type: "fill", source: "powers", filter: ["==", ["get", "big"], 0], layout: { visibility: vis("era") }, paint: { "fill-color": ["get", "c"], "fill-opacity": 0.16 } },
      { id: "power-line", type: "line", source: "powers", layout: { visibility: vis("era"), "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": ["case", ["==", ["get", "big"], 1], 1.1, 1.6], "line-opacity": ["case", ["==", ["get", "big"], 1], 0.45, 0.85], "line-dasharray": [3, 2] } },
      { id: "sector-fill", type: "fill", source: "sectors", layout: { visibility: vis("sectors") }, paint: { "fill-color": "#ffffff", "fill-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 0.16, ["boolean", ["feature-state", "hover"], false], 0.07, 0] } },
      // a sector TRACED off the official sector maps (the Outer Rim, Mid Rim, Expansion Region: tools/galaxy-base/trace_sectors.py, #4367) is drawn SOLID;
      // a DERIVED edge (tools/galaxy-base/partition.py: the Core, Colonies, Inner Rim, Deep Core and the rest) DASHED, the convention for an approximate boundary (design 3.4)
      { id: "sector-line", type: "line", source: "sectors", minzoom: 2.6, filter: ["==", ["get", "d"], 0], layout: { visibility: vis("sectors"), "line-join": "round" }, paint: { "line-color": "#dbe4ff", "line-width": ["interpolate", ["linear"], ["zoom"], 2.6, 0.4, 6, 1], "line-opacity": ["interpolate", ["linear"], ["zoom"], 2.6, 0, 3.4, 0.36] } },
      { id: "sector-line-derived", type: "line", source: "sectors", minzoom: 2.6, filter: ["==", ["get", "d"], 1], layout: { visibility: vis("sectors"), "line-join": "round" }, paint: { "line-color": "#dbe4ff", "line-width": ["interpolate", ["linear"], ["zoom"], 2.6, 0.4, 6, 1], "line-opacity": ["interpolate", ["linear"], ["zoom"], 2.6, 0, 3.4, 0.32], "line-dasharray": [2.2, 1.6] } },
      { id: "ghost-fill", type: "fill", source: "ghosts", minzoom: 3.6, layout: { visibility: vis("sectors") }, paint: { "fill-color": "#dbe4ff", "fill-opacity": 0.06 } },
      { id: "ghost-line", type: "line", source: "ghosts", minzoom: 3.6, layout: { visibility: vis("sectors"), "line-join": "round" }, paint: { "line-color": "#dbe4ff", "line-width": 0.8, "line-opacity": 0.45, "line-dasharray": [1.5, 2] } },
      { id: "sector-sel", type: "line", source: "sectors", filter: ["==", ["get", "i"], -1], layout: { "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 2.2, "line-opacity": 0.95 } },
      // routes: a glow under a bright hairline (the DK poster's routes), by class
      { id: "route-glow", type: "line", source: "routes", filter: ["in", ["get", "cls"], ["literal", ["super", "major"]]], layout: { "line-cap": "round", "line-join": "round", visibility: ON.routes_super || ON.routes_major ? "visible" : "none" }, paint: { "line-color": ["match", ["get", "cls"], "super", "#ffe7a8", "#bfe3ff"], "line-width": ["interpolate", ["linear"], ["zoom"], 0, ["match", ["get", "cls"], "super", 4, 2.5], 5, ["match", ["get", "cls"], "super", 9, 6]], "line-blur": 4, "line-opacity": 0.32 } },
      { id: "route-super", type: "line", source: "routes", filter: ["==", ["get", "cls"], "super"], layout: { "line-cap": "round", "line-join": "round", visibility: vis("routes_super") }, paint: { "line-color": "#fffaf0", "line-width": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 2.2], "line-opacity": 0.95 } },
      { id: "route-major", type: "line", source: "routes", filter: ["==", ["get", "cls"], "major"], layout: { "line-cap": "round", "line-join": "round", visibility: vis("routes_major") }, paint: { "line-color": "#e6f3ff", "line-width": ["interpolate", ["linear"], ["zoom"], 0, 0.7, 5, 1.6], "line-opacity": 0.85 } },
      { id: "route-minor", type: "line", source: "routes", filter: ["==", ["get", "cls"], "minor"], minzoom: 2.2, layout: { "line-cap": "round", "line-join": "round", visibility: vis("routes_minor") }, paint: { "line-color": "#bdeefe", "line-width": ["interpolate", ["linear"], ["zoom"], 2.2, 0.5, 6, 1.2], "line-opacity": ["interpolate", ["linear"], ["zoom"], 2.2, 0, 3, 0.7] } },
      { id: "route-secret", type: "line", source: "routes", filter: ["in", ["get", "cls"], ["literal", ["secret", "restricted"]]], minzoom: 2.6, layout: { "line-cap": "round", visibility: vis("routes_secret") }, paint: { "line-color": ["match", ["get", "cls"], "secret", "#d8b4fe", "#fca5a5"], "line-width": 1, "line-opacity": 0.75, "line-dasharray": [2, 2] } },
      { id: "route-hit", type: "line", source: "routes", paint: { "line-color": "#000", "line-width": 10, "line-opacity": 0 } },
      { id: "fault-dot", type: "circle", source: "faults", layout: { visibility: vis("faults") }, paint: { "circle-radius": 6, "circle-color": "rgba(239,68,68,.15)", "circle-stroke-color": "#f87171", "circle-stroke-width": 1.6 } },
      // the worlds: dots coloured by region (the DK poster), by rank; a world known only by its square drawn HOLLOW and only at deep zoom (design 3.3)
      { id: "world-approx", type: "circle", source: "worlds", filter: ["==", ["get", "k"], 2], minzoom: 4.2, layout: { visibility: ON.worlds && ON.approx ? "visible" : "none" }, paint: { "circle-radius": 2.4, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 1, "circle-stroke-opacity": 0.8 } },
      { id: "world-dot", type: "circle", source: "worlds", filter: ["all", ["<", ["get", "k"], 2], ["any", ["==", ["get", "rank"], 0], [">=", ["zoom"], ["match", ["get", "rank"], 1, 0.9, 2.3]]]], layout: { visibility: vis("worlds") }, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, ["match", ["get", "rank"], 0, 2.4, 1.6], 6, ["match", ["get", "rank"], 0, 5, 1, 4, 3]], "circle-color": ["get", "c"], "circle-stroke-color": "#ffffff", "circle-stroke-width": ["match", ["get", "rank"], 0, 1, 0.5], "circle-stroke-opacity": 0.85 } },
      { id: "world-sel", type: "circle", source: "worlds", filter: ["==", ["get", "i"], -1], paint: { "circle-radius": 9, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } },
      { id: "flash-icon", type: "symbol", source: "flash", layout: { visibility: vis("flash"), "icon-image": "gx-front", "icon-size": ["interpolate", ["linear"], ["zoom"], 0, 0.55, 5, 1], "icon-allow-overlap": true, "icon-ignore-placement": true } },
      { id: "feature-icon", type: "symbol", source: "features", minzoom: 2.2, layout: { visibility: vis("features"), "icon-image": "gx-nebula", "icon-size": 0.85, "icon-allow-overlap": false } },
      { id: "mark-ring", type: "circle", source: "marks", layout: { visibility: vis("era") }, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 4, 5, 9], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": ["get", "c"], "circle-stroke-width": 1.6 } },
      // ---------- LABELS: ONE collision engine; priority by symbol-sort-key and layer order (later layers are placed first in MapLibre: so the most important last)
      { id: "grid-label", type: "symbol", source: "gridLabels", layout: { visibility: vis("grid"), "text-field": ["get", "t"], "text-font": FONT.sansB, "text-size": 11, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": "#9fb8e8", "text-opacity": 0.55, "text-halo-color": HALO, "text-halo-width": 1 } },
      { id: "feature-label", type: "symbol", source: "features", minzoom: 2.2, layout: { visibility: vis("features"), "text-field": ["get", "n"], "text-font": FONT.ital, "text-size": ["interpolate", ["linear"], ["zoom"], 2.2, 11, 6, 14], "text-letter-spacing": 0.06, "text-offset": [0, 1.1], "text-anchor": "top" }, paint: { "text-color": "#d8c7ff", "text-opacity": 0.8, "text-halo-color": HALO, "text-halo-width": 1.2 } },
      { id: "world-label-3", type: "symbol", source: "worlds", filter: ["==", ["get", "k"], 2], minzoom: 4.6, layout: { visibility: ON.labels && ON.approx ? "visible" : "none", "text-field": ["get", "n"], "text-font": FONT.ital, "text-size": 10, "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.6, "text-justify": "auto", "symbol-sort-key": 3 }, paint: { "text-color": "#aab4c8", "text-halo-color": HALO, "text-halo-width": 1.2 } },
      { id: "sector-label", type: "symbol", source: "sectorLabels", minzoom: 3.6, layout: { visibility: ON.sectors && ON.labels ? "visible" : "none", "text-field": ["get", "n"], "text-font": FONT.sansB, "text-size": ["interpolate", ["linear"], ["zoom"], 3.6, 10, 7, 14], "text-letter-spacing": 0.14, "text-max-width": 7, "symbol-sort-key": ["-", 100, ["get", "a"]] }, paint: { "text-color": "#c7d2fe", "text-opacity": 0.62, "text-halo-color": HALO, "text-halo-width": 1.2 } },
      { id: "route-label", type: "symbol", source: "routes", filter: ["in", ["get", "cls"], ["literal", ["super", "major"]]], minzoom: 1.6, layout: { "symbol-placement": "line", "text-field": ["get", "n"], "text-font": FONT.ital, "text-size": ["interpolate", ["linear"], ["zoom"], 1.6, 10.5, 6, 13], "text-letter-spacing": 0.08, "symbol-spacing": 420, "text-max-angle": 28, "text-keep-upright": true, visibility: ON.labels && (ON.routes_super || ON.routes_major) ? "visible" : "none" }, paint: { "text-color": "#fff3cf", "text-opacity": 0.9, "text-halo-color": HALO, "text-halo-width": 1.3 } },
      { id: "world-label", type: "symbol", source: "worlds", filter: ["all", ["<", ["get", "k"], 2], ["any", ["==", ["get", "rank"], 0], [">=", ["zoom"], ["match", ["get", "rank"], 1, 1.1, 2.6]]]], layout: { visibility: ON.labels && ON.worlds ? "visible" : "none", "text-field": ["get", "n"], "text-font": ["match", ["get", "rank"], 0, ["literal", FONT.sansB], ["literal", FONT.sans]], "text-size": ["interpolate", ["linear"], ["zoom"], 0, ["match", ["get", "rank"], 0, 12, 10.5], 6, ["match", ["get", "rank"], 0, 17, 1, 14, 12]], "text-variable-anchor": ["right", "left", "top", "bottom", "top-right", "bottom-right", "top-left", "bottom-left"], "text-radial-offset": 0.55, "text-justify": "auto", "symbol-sort-key": ["get", "rank"] }, paint: { "text-color": ["match", ["get", "rank"], 0, "#ffffff", 1, "#eef2ff", "#d5dcf0"], "text-halo-color": HALO, "text-halo-width": 1.4, "text-halo-blur": 0.4 } },
      { id: "flash-label", type: "symbol", source: "flash", minzoom: 1, layout: { visibility: vis("flash"), "text-field": ["get", "n"], "text-font": FONT.sansB, "text-size": 11, "text-offset": [0, 1.6], "text-anchor": "top" }, paint: { "text-color": "#fca5a5", "text-halo-color": HALO, "text-halo-width": 1.3 } },
      { id: "beyond-label", type: "symbol", source: "beyond", layout: { visibility: vis("era"), "text-field": ["get", "n"], "text-font": FONT.ital, "text-size": 12, "text-letter-spacing": 0.08 }, paint: { "text-color": "#fecaca", "text-opacity": 0.85, "text-halo-color": HALO, "text-halo-width": 1.2 } },
      // the region names set ALONG their band (Imhof: an area's name follows the area's shape), spaced capitals in the serif
      { id: "region-label", type: "symbol", source: "regionLabels", maxzoom: 5.2, layout: { visibility: ON.regions && ON.labels ? "visible" : "none", "symbol-placement": "line", "text-field": ["get", "n"], "text-font": FONT.serif, "text-size": ["interpolate", ["linear"], ["zoom"], 0, 12, 4, 17], "text-letter-spacing": 0.32, "symbol-spacing": 700, "text-max-angle": 38, "text-keep-upright": true, "text-offset": [0, 1.1] }, paint: { "text-color": ["get", "c"], "text-opacity": 0.92, "text-halo-color": HALO, "text-halo-width": 1.6, "text-halo-blur": 0.6 } },
      { id: "power-label", type: "symbol", source: "powerLabels", maxzoom: 4.6, layout: { visibility: vis("era"), "text-field": ["get", "n"], "text-font": FONT.serifB, "text-size": ["interpolate", ["linear"], ["zoom"], 0, ["case", ["==", ["get", "big"], 1], 14, 11], 4, ["case", ["==", ["get", "big"], 1], 22, 15]], "text-letter-spacing": 0.2, "text-max-width": 9, "text-variable-anchor": ["bottom", "top", "right", "left"], "text-radial-offset": 1.15, "symbol-sort-key": ["case", ["==", ["get", "big"], 1], -2, -1] }, paint: { "text-color": ["get", "c"], "text-halo-color": HALO, "text-halo-width": 1.8, "text-halo-blur": 0.6 } },
      { id: "seat-icon", type: "symbol", source: "seats", layout: { visibility: vis("era"), "icon-image": "gx-seat", "icon-size": ["interpolate", ["linear"], ["zoom"], 0, 0.75, 5, 1], "icon-allow-overlap": true } },   // above the power names in the stack, so it is placed first and a power's name steps off it (text-variable-anchor)
    ] };

  // ------------------------------------------------------------------ the map
  // THE LINK TO THE EXACT VIEW (design 5, tools): #v=x,y,zoom (grid units); "clean" hides the frame (the side-by-side shots, row R7)
  const H_ = new URLSearchParams(location.hash.replace(/^#/, "")); const hv = (H_.get("v") || "").split(",").map(Number);
  const CLEAN = H_.has("clean"); if (CLEAN) document.body.classList.add("gb-clean");
  const sv = hv.length === 3 && hv.every(Number.isFinite) ? hv : saved && saved.view;
  const fontsReady = Promise.all(["12px 'Cinzel Regular'", "12px 'Cinzel SemiBold'", "12px 'Barlow Condensed Medium'", "12px 'Barlow Condensed Regular'", "12px 'Barlow Condensed SemiBold'", "italic 12px 'Barlow Condensed Italic'"].map((f) => document.fonts.load(f))).catch(() => null);
  const GB = (window.GB = { D, ON, style, toLL, fromLL, ready: false, t0: performance.now() });
  fontsReady.then(() => {
    const map = new maplibregl.Map({ container: "gb-map", style, attributionControl: false, renderWorldCopies: false, fadeDuration: 120, minZoom: -0.4, maxZoom: 8, dragRotate: false, pitchWithRotate: false, touchPitch: false, canvasContextAttributes: { preserveDrawingBuffer: true },
      center: toLL(sv ? sv[0] : 10.2, sv ? sv[1] : 11.2), zoom: sv ? sv[2] : 0.9, maxBounds: [toLL(-2.45, 24.45), toLL(24.45, -2.45)] });
    // THE SYMBOL FAMILY (the main map's: tools/library/assets/galaxy/atlas.js ICO - a medallion on a 24-unit grid, one ring, one glyph; the front's red
    // ring): drawn here to a canvas at twice the size (Path2D reads the same SVG path strings) and handed to MapLibre when its style first asks for it
    const GX = (() => {
      const make = (px, draw) => { const s = px * 2, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d"); g.setTransform(s / 24, 0, 0, s / 24, s / 2, s / 2); draw(g); return { width: s, height: s, data: new Uint8Array(g.getImageData(0, 0, s, s).data.buffer) }; };
      const medal = (ring, glyph) => (g) => { g.beginPath(); g.arc(0, 0, 10.6, 0, 2 * Math.PI); g.fillStyle = "rgba(7,10,19,.92)"; g.fill(); g.lineWidth = 1.6; g.strokeStyle = ring; g.stroke(); g.beginPath(); g.arc(0, 0, 8.4, 0, 2 * Math.PI); g.globalAlpha = 0.28; g.lineWidth = 0.8; g.stroke(); g.globalAlpha = 1; glyph(g); };
      return {
        "gx-seat": make(24, medal("#fbbf24", (g) => { g.fillStyle = "#fbbf24"; g.fill(new Path2D("M0-6.6L1.9-2.1 6.6-1.9 2.9 1.1 4.2 5.8 0 3.1-4.2 5.8-2.9 1.1-6.6-1.9-1.9-2.1Z")); })),
        "gx-nebula": make(18, medal("#c4b5fd", (g) => { g.strokeStyle = "#ede9fe"; g.lineWidth = 1.5; g.lineCap = "round"; g.stroke(new Path2D("M0 0C2.6-.8 3.4 2.6.8 4.2-2.6 5.8-6 1.6-4.3-1.6-2.6-5.8 3.4-6.6 5.9-3.3")); })),
        "gx-front": make(30, (g) => { g.beginPath(); g.arc(0, 0, 10, 0, 2 * Math.PI); g.fillStyle = "rgba(239,68,68,.14)"; g.fill(); g.setLineDash([2.6, 1.6]); g.lineWidth = 1.1; g.strokeStyle = "#f87171"; g.stroke(); g.setLineDash([]); g.strokeStyle = "#fca5a5"; g.lineWidth = 1.1; g.stroke(new Path2D("M-11.5 0h3.4M8.1 0h3.4M0-11.5v3.4M0 8.1v3.4")); }),
      };
    })();
    map.on("styleimagemissing", (e) => { if (GX[e.id] && !map.hasImage(e.id)) map.addImage(e.id, GX[e.id], { pixelRatio: 2 }); });
    window.GB_ICONS = Object.keys(GX);   // for the proof   // inside the world square: a bound past it wraps round the antimeridian (first run: the view jumped west)
    GB.map = map; GB.errors = [];
    map.on("error", (e) => { GB.errors.push(String(e && e.error && e.error.message || e)); });
    map.touchZoomRotate.disableRotation();
    if (!CLEAN) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.once("load", () => { GB.load = performance.now() - GB.t0; });
    map.once("idle", () => { GB.ready = true; GB.idle = performance.now() - GB.t0; });
    const foot = () => { const c = map.getCenter(), g = fromLL([c.lng, c.lat]); document.getElementById("gb-scale").textContent = `zoom ${map.getZoom().toFixed(1)} · 1 quadrado = 5.000 anos-luz`; try { localStorage.setItem(KEY, JSON.stringify({ on: ON, view: [g[0], g[1], map.getZoom()] })); } catch (e) { /* */ } };
    map.on("moveend", foot);
    map.on("moveend", () => { const c = map.getCenter(), g = fromLL([c.lng, c.lat]); const h = `v=${g[0].toFixed(3)},${g[1].toFixed(3)},${map.getZoom().toFixed(2)}${CLEAN ? "&clean" : ""}`; history.replaceState(null, "", "#" + h); GB.link = location.href; });
    map.on("mousemove", (e) => { const g = fromLL([e.lngLat.lng, e.lngLat.lat]); document.getElementById("gb-at").textContent = g[0] >= 0 && g[0] < D.grid.cols && g[1] >= 1 && g[1] < D.grid.rows ? `${sqName(g[0], g[1])}  (${g[0].toFixed(2)}, ${g[1].toFixed(2)})` : ""; });
    // hover and selection
    let hoverS = -1;
    map.on("mousemove", "sector-fill", (e) => { const f = e.features[0]; if (hoverS >= 0) map.setFeatureState({ source: "sectors", id: hoverS }, { hover: false }); hoverS = f.id; map.setFeatureState({ source: "sectors", id: hoverS }, { hover: true }); map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "sector-fill", () => { if (hoverS >= 0) map.setFeatureState({ source: "sectors", id: hoverS }, { hover: false }); hoverS = -1; map.getCanvas().style.cursor = ""; });
    map.on("click", (e) => {
      const pick = (layers, r = 6) => map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: layers.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, "visibility") !== "none") });
      const w = pick(["world-dot", "world-approx", "world-label", "world-label-3"]); if (w.length) return showWorld(w[0].properties.i);
      const f = pick(["fault-dot"]); if (f.length) return showFault(f[0].properties.i);
      const r = pick(["route-hit"], 4); if (r.length) return showRoute(r[0].properties.i);
      const s = pick(["sector-fill"], 0); if (s.length) return showSector(s[0].properties.i);
      closePanel();
    });
    buildLayers(); buildSearch();
    { const cv = document.getElementById("gb-copy-view"); if (cv) cv.onclick = () => copyText(viewText()); }   // the public copy has no copy-view button
  });

  // ------------------------------------------------------------------ panels, each with a COPY button (for the assistant) (design 5: what it is, its ids, the files and keys
  // that hold it, the values shown and their sources, the view's link, the build)
  const panel = document.getElementById("gb-panel"), body = document.getElementById("gb-panel-body");
  document.getElementById("gb-panel-x").onclick = () => closePanel();
  function closePanel() { panel.hidden = true; GB.sel = null; if (GB.map) { GB.map.setFilter("world-sel", ["==", ["get", "i"], -1]); GB.map.setFilter("sector-sel", ["==", ["get", "i"], -1]); } }
  function open(html, copy) { body.innerHTML = html + `<p><button class="gb-copy">${D.public ? "Copiar" : "Copiar para o assistente"}</button> <span class="gb-copied" hidden>copiado</span></p>`; panel.hidden = false; GB.panelCopy = copy; body.querySelector(".gb-copy").onclick = () => copyText(copy).then(() => { const s = body.querySelector(".gb-copied"); s.hidden = false; setTimeout(() => { s.hidden = true; }, 1500); }); }
  const kindWord = ["placa: lido do ponto da placa da galáxia do Essential Atlas (registrado pela grade impressa)", "manual: a linha colocada à mão pela tabela de fãs (só na cópia privada)", "quadrado: só o quadrado é conhecido; desenhado dentro da parte do quadrado do seu setor"];
  const where = () => { const m = GB.map, c = m.getCenter(), g = fromLL([c.lng, c.lat]); return `visão: centro ${g[0].toFixed(2)}, ${g[1].toFixed(2)} (${sqName(g[0], g[1])}), zoom ${m.getZoom().toFixed(2)}; link: ${location.href.split("#")[0]}#v=${g[0].toFixed(3)},${g[1].toFixed(3)},${m.getZoom().toFixed(2)}`; };
  const buildLine = () => `mapa: o mapa-base (tools/library/galaxybase.mjs, tools/library/assets/galaxy/base.js), gerado em ${D.built}${D.public ? ", cópia pública" : ""}; era ${D.era ? D.era.id : "none"}`;
  function showWorld(i) {
    const w = D.worlds[i]; GB.sel = { kind: "world", i }; GB.map.setFilter("world-sel", ["==", ["get", "i"], i]);
    const routes = D.routes.filter((r) => r.stops.includes(w[0])).map((r) => r.n);
    const powers = D.era ? D.era.powers.filter((p) => !p.removed && p.sectors.includes(w[6])).map((p) => p.n) : [];
    const lines = [["Quadrado", w[5]], ["Setor", w[6] || "-"], ["Região", w[7] || "-"], ["Posição", `${w[1]}, ${w[2]}`], ["Tipo", kindWord[w[3]]], ["Nas rotas", routes.join(", ") || "-"], ["Em " + (D.era ? D.era.date : "a era"), powers.join(", ") || "-"]];
    open(`<h2>${esc(w[0])}</h2><table>${lines.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>${w[10] ? `<p class="gb-disagree">${esc(w[10])}</p>` : ""}`,
      [`MUNDO ${w[0]}`, `linha da tabela da galáxia ${w[8]} (data/galaxy/systems.json rows[id=${w[8]}]; tipo de posição ${["plate", "hand", "square"][w[3]]})`, ...lines.map(([k, v]) => `${k}: ${v}`), w[3] === 0 ? "fonte da posição: data/galaxy/base/positions.json (the Atlas galaxy plate, tools/galaxy-base/*)" : "", where(), buildLine()].filter(Boolean).join("\n"));
  }
  function showSector(i) {
    const s = D.sectors[i]; GB.sel = { kind: "sector", i }; GB.map.setFilter("sector-sel", ["==", ["get", "i"], i]);
    const ws = D.worlds.filter((w) => w[6] === s.n); const powers = D.era ? D.era.powers.filter((p) => !p.removed && p.sectors.includes(s.n)).map((p) => p.n) : [];
    const lines = [["Região", D.regions[s.r] ? D.regions[s.r].n : "-"], ["Área", `${s.a} quadrados`], ["Mundos", `${ws.length} (${ws.filter((w) => w[3] < 2).length} posicionados)`], ["Dominado em " + (D.era ? D.era.date : "a era"), powers.join(", ") || "-"], ["Forma", s.derived === false ? `TRAÇADO do mapa oficial de setores de ${({ "outer-rim": "Outer Rim", "mid-rim": "Mid Rim", "expansion-region": "Expansion Region" })[s.traced] || s.traced} (borda sólida)` : "DERIVADO da lista do apêndice oficial (borda tracejada)"]];
    open(`<h2>Setor ${esc(s.n.replace(/\*$/, ""))}</h2><table>${lines.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table><p class="dim">${ws.slice(0, 40).map((w) => esc(w[0])).join(", ")}${ws.length > 40 ? " ..." : ""}</p>`,
      [`SETOR ${s.n}`, `data/galaxy/sector-shapes.json sectors["${s.n}"] (tools/galaxy-base/partition.py)`, ...lines.map(([k, v]) => `${k}: ${v}`), `mundos: ${ws.map((w) => w[0]).join(", ")}`, where(), buildLine()].join("\n"));
  }
  function showRoute(i) {
    const r = D.routes[i];
    const lines = [["Classe", r.c], ["Paradas", r.stops.join(" → ")], ["Linha", r.approx ? "aproximada: menos de duas paradas estão posicionadas" : "Catmull-Rom centrípeta pelas paradas posicionadas na placa"]];
    open(`<h2>${esc(r.n)}</h2><table>${lines.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`, [`ROTA ${r.n}`, `data/galaxy/base/routes.json routes[id=${r.id}] (tools/galaxy-base/routes.mjs; stops from data/lanes/star-wars.json and data/galaxy/base/routes-atlas.json)`, ...lines.map(([k, v]) => `${k}: ${v}`), where(), buildLine()].join("\n"));
  }
  function showFault(i) {
    const f = D.faults[i];
    open(`<h2 class="gb-fault">Uma falha</h2><table><tr><th>Tipo</th><td>${esc(f.k)}</td></tr><tr><th>O quê</th><td>${esc(f.n)}</td></tr><tr><th>Evidência</th><td>${esc(f.why)}</td></tr><tr><th>Arquivo</th><td>${esc(f.file)}${f.row ? " linha " + esc(f.row) : ""}</td></tr></table>`,
      [`FALHA ${f.k}: ${f.n}`, `evidência: ${f.why}`, `arquivo: ${f.file}${f.row ? " linha " + f.row : ""}`, f.x != null ? `at ${f.x}, ${f.y} (${sqName(f.x, f.y)})` : "", where(), buildLine()].filter(Boolean).join("\n"));
  }
  const viewText = () => { const m = GB.map, b = m.getBounds(), a = fromLL([b.getWest(), b.getNorth()]), z = fromLL([b.getEast(), b.getSouth()]); return [`VISÃO do mapa-base`, where(), `mostra os quadrados ${sqName(Math.max(0, a[0]), Math.max(1, a[1]))} a ${sqName(Math.min(20.9, z[0]), Math.min(21.9, z[1]))}`, `camadas ativas: ${Object.keys(ON).filter((k) => ON[k]).join(", ")}`, GB.sel ? `selecionado: ${GB.sel.kind} ${GB.sel.i}` : "", buildLine()].filter(Boolean).join("\n"); };
  // the Clipboard API, with the execCommand fallback for a page opened as a file (design 5)
  function copyText(t) { GB.lastCopy = t; const fb = () => { const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) { /* */ } ta.remove(); }; try { return navigator.clipboard ? navigator.clipboard.writeText(t).catch(fb) : Promise.resolve(fb()); } catch (e) { fb(); return Promise.resolve(); } }
  GB.copyText = copyText; GB.viewText = () => viewText();
  GB.show = { world: (i) => showWorld(i), sector: (i) => showSector(i), route: (i) => showRoute(i), fault: (i) => showFault(i) };

  // ------------------------------------------------------------------ the layers panel (toggles) and the legend
  const LAYERS = [["Base", [["art", "Arte da galáxia"], ["regions", "Regiões"], ["sectors", "Setores (bordas traçadas sólidas, DERIVADAS tracejadas; um fantasma tracejado fraco onde os registros oficiais divergem)"], ["grid", "Grade"], ["features", "Nebulosas e acidentes"]]],
    ["Rotas", [["routes_super", "As grandes rotas"], ["routes_major", "Rotas principais"], ["routes_minor", "Rotas menores"], ["routes_secret", "Secretas e restritas"]]],
    ["Mundos", [["worlds", "Mundos posicionados"], ["approx", "Mundos conhecidos só pelo quadrado (zoom profundo, vazios)"], ["labels", "Nomes"]]],
    ...(D.era ? [["Era: " + D.era.date, [["era", "Os poderes"], ["flash", "Pontos de conflito"]]]] : []),
    ...(D.public ? [] : [["Falhas (fora do jogo)", [["faults", `Problemas dos próprios dados (${D.faults.length})`]]]])];
  const LAYER_IDS = { art: ["art"], regions: ["region-fill", "region-glow", "region-line", "region-label"], sectors: ["sector-fill", "sector-line", "sector-line-derived", "sector-label", "ghost-fill", "ghost-line"], grid: ["grid", "grid-label"], features: ["feature-label", "feature-icon"],
    routes_super: ["route-super", "route-glow", "route-label"], routes_major: ["route-major", "route-glow", "route-label"], routes_minor: ["route-minor"], routes_secret: ["route-secret"],
    worlds: ["world-dot", "world-label"], approx: ["world-approx", "world-label-3"], labels: ["world-label", "world-label-3", "sector-label", "region-label", "route-label"], era: ["power-fill", "power-line", "power-label", "mark-ring", "beyond-label", "seat-icon"], flash: ["flash-icon", "flash-label"], faults: ["fault-dot"] };
  function applyVis() {
    const m = GB.map; if (!m) return;
    const on = (id) => { for (const [k, ids] of Object.entries(LAYER_IDS)) if (ids.includes(id) && !ON[k]) return false; if (id === "route-glow") return ON.routes_super || ON.routes_major; if (id === "route-label") return ON.labels && (ON.routes_super || ON.routes_major); return true; };
    for (const ids of Object.values(LAYER_IDS)) for (const id of ids) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", on(id) ? "visible" : "none");
  }
  function buildLayers() {
    const box = document.getElementById("gb-layers");
    const counts = `<p class="dim">${D.counts.plate} mundos posicionados fora da placa do Atlas${D.public ? "" : `, ${D.counts.hand} pela tabela de fãs`}, ${D.counts.square} só pelo quadrado; ${D.counts.sectors} setores, ${D.counts.routes} rotas.</p>`;
    box.innerHTML = LAYERS.map(([h, items]) => `<h3>${esc(h)}</h3>` + items.map(([k, l]) => `<label><input type="checkbox" data-k="${k}"${ON[k] ? " checked" : ""}> ${esc(l)}</label>`).join("")).join("") +
      (D.era ? `<h3>Os poderes, ${esc(D.era.date)}</h3>` + D.era.powers.map((p) => `<div class="gb-key"><i style="background:${p.colour}"></i>${esc(p.n)}</div>`).join("") + `<p class="dim">${esc("DERIVADO das placas de era do Atlas e do apêndice; as placas decidem.")}</p>` : "") +
      `<h3>Regions</h3>` + D.regions.map((g) => `<div class="gb-key"><i style="background:${rc(g.n)}"></i>${esc(g.n)}</div>`).join("") + counts;
    box.querySelectorAll("input[data-k]").forEach((c) => c.addEventListener("change", () => { ON[c.dataset.k] = c.checked; applyVis(); save(); }));
    const btn = document.getElementById("gb-layers-btn"); btn.onclick = () => { box.hidden = !box.hidden; btn.setAttribute("aria-expanded", String(!box.hidden)); };
    if (window.innerWidth < 760) { box.hidden = true; btn.setAttribute("aria-expanded", "false"); }
    applyVis();
  }
  GB.setLayer = (k, v) => { ON[k] = !!v; const c = document.querySelector(`#gb-layers input[data-k="${k}"]`); if (c) c.checked = !!v; applyVis(); };

  // ------------------------------------------------------------------ search: worlds first on a tie (the old map's ranking fault), then setores, regions, routes
  function buildSearch() {
    const q = document.getElementById("gb-q"), ul = document.getElementById("gb-hits");
    const items = [...D.worlds.map((w, i) => ({ t: w[0], k: "world", i, s: w[4] })), ...D.sectors.map((s, i) => ({ t: s.n.replace(/\*$/, ""), k: "sector", i, s: 5 })), ...D.regions.map((g, i) => ({ t: g.n, k: "region", i, s: 6 })), ...D.routes.map((r, i) => ({ t: r.n, k: "route", i, s: 7 }))];
    const KIND_PT = { world: "mundo", sector: "setor", region: "região", route: "rota" };
    const go = (it) => { const m = GB.map; ul.hidden = true; q.value = it.t;
      if (it.k === "world") { const w = D.worlds[it.i]; m.flyTo({ center: toLL(w[1], w[2]), zoom: Math.max(m.getZoom(), w[3] === 2 ? 5.8 : 4.4), duration: 700 }); showWorld(it.i); }
      else if (it.k === "sector") { const s = D.sectors[it.i]; m.flyTo({ center: toLL(s.c[0], s.c[1]), zoom: Math.max(m.getZoom(), 4.2), duration: 700 }); showSector(it.i); }
      else if (it.k === "region") { const g = D.regions[it.i]; m.flyTo({ center: toLL(g.c[0], g.c[1]), zoom: 2, duration: 700 }); }
      else { const r = D.routes[it.i]; const k = Math.floor(r.line.length / 4) * 2; m.flyTo({ center: toLL(r.line[k], r.line[k + 1]), zoom: Math.max(m.getZoom(), 2.4), duration: 700 }); showRoute(it.i); } };
    q.addEventListener("input", () => {
      const v = q.value.trim().toLowerCase(); if (v.length < 2) { ul.hidden = true; return; }
      const hits = items.filter((it) => it.t.toLowerCase().includes(v)).sort((a, b) => (a.t.toLowerCase().startsWith(v) ? 0 : 1) - (b.t.toLowerCase().startsWith(v) ? 0 : 1) || a.s - b.s || a.t.length - b.t.length).slice(0, 12);
      ul.innerHTML = hits.map((it, k) => `<li data-k="${k}"><b>${esc(it.t)}</b> <span>${KIND_PT[it.k]}${it.k === "world" ? " · " + esc(D.worlds[it.i][5]) : ""}</span></li>`).join(""); ul.hidden = !hits.length;
      ul.querySelectorAll("li").forEach((li) => li.addEventListener("click", () => go(hits[+li.dataset.k])));
      GB.hits = hits.map((h) => h.t);
    });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { const li = ul.querySelector("li"); if (li) li.click(); } });
  }
})();
