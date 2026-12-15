/* Modo Guerra: pinta setores, troca dono e cor dos poderes. Roda por cima do base.js (usa window.GB), nao altera o mapa original.
   Estado salvo no localStorage (chave gb-war-v1) e exportavel em JSON. */
(function () {
  "use strict";
  const KEY = "gb-war-v1";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let ST = { sectors: {}, powers: {} };
  try { const j = JSON.parse(localStorage.getItem(KEY) || "null"); if (j) ST = { sectors: j.sectors || {}, powers: j.powers || {} }; } catch (e) { /* */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { /* */ } };
  const css = document.createElement("style");
  css.textContent = `.gb-war h3{margin:10px 0 4px}.gb-war select,.gb-war button{background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:4px 8px;font:inherit;cursor:pointer;margin:2px 4px 2px 0}.gb-war button:hover{border-color:#93c5fd;color:#fff}.gb-war input[type=color]{width:32px;height:24px;padding:0;border:1px solid rgba(148,163,184,.35);background:none;vertical-align:middle;cursor:pointer}.gb-war .row{display:flex;align-items:center;gap:8px;padding:2px 0;color:#cbd5e1;font-size:14px}.gb-war .dim{color:#94a3b8;font-size:12px}`;
  document.head.appendChild(css);

  function start() {
    const GB = window.GB, map = GB && GB.map, D = window.GBASE;
    if (!map || !D || !D.era || !document.querySelector("#gb-layers h3") || !map.isStyleLoaded()) return setTimeout(start, 300);
    const powers = D.era.powers, idx = new Map(D.sectors.map((s, i) => [s.n, i]));
    const powerByName = (n) => powers.find((p) => p.n === n);

    // ---- camada de guerra (por cima do preenchimento dos setores, abaixo das linhas)
    if (!map.getLayer("war-fill")) map.addLayer({ id: "war-fill", type: "fill", source: "sectors", paint: {
      "fill-color": ["to-color", ["coalesce", ["feature-state", "wc"], "#000000"]],
      "fill-opacity": ["case", ["==", ["typeof", ["feature-state", "wc"]], "string"], 0.5, 0] } }, "sector-line");

    const setSector = (name, c, o) => { const i = idx.get(name); if (i == null) return; if (c) { ST.sectors[name] = { c, o: o || "" }; map.setFeatureState({ source: "sectors", id: i }, { wc: c }); } else { delete ST.sectors[name]; map.removeFeatureState({ source: "sectors", id: i }, "wc"); } };
    const applyAll = () => { for (const n of Object.keys(ST.sectors)) { const i = idx.get(n); if (i != null) map.setFeatureState({ source: "sectors", id: i }, { wc: ST.sectors[n].c }); } };

    // ---- cor dos poderes (preenchimento, rotulos, marcas e legenda)
    function applyPowers() {
      powers.forEach((p) => { if (!p._orig) p._orig = p.colour; p.colour = ST.powers[p.id] || p._orig; });
      const upd = (src, fn) => { const s = map.getSource(src); if (!s) return; const d = JSON.parse(JSON.stringify(s.serialize().data)); d.features.forEach(fn); s.setData(d); };
      upd("powers", (f) => { const p = powers[f.properties.i]; if (p) f.properties.c = p.colour; });
      upd("powerLabels", (f) => { const p = powers[f.properties.i]; if (p) f.properties.c = p.colour; });
      upd("marks", (f) => { const p = powerByName(f.properties.pw); if (p) f.properties.c = p.colour; });
      document.querySelectorAll("#gb-layers .gb-key").forEach((k) => { const p = powers.find((q) => k.textContent.trim() === q.n); if (p && k.querySelector("i")) k.querySelector("i").style.background = p.colour; });
    }

    // ---- painel de um setor: dono e cor
    const ownerOpts = (sel) => `<option value="">(sem dono / cor livre)</option>` + powers.map((p) => `<option value="${esc(p.n)}"${sel === p.n ? " selected" : ""}>${esc(p.n)}</option>`).join("");
    function injectSector() {
      const body = document.getElementById("gb-panel-body"); if (!body || !GB.sel || GB.sel.kind !== "sector" || body.querySelector(".gb-war")) return;
      const s = D.sectors[GB.sel.i], cur = ST.sectors[s.n] || {}, div = document.createElement("div"); div.className = "gb-war";
      div.innerHTML = `<h3>Guerra: dono do setor</h3><div class="row"><select class="o">${ownerOpts(cur.o)}</select><input type="color" class="c" value="${cur.c || "#3b82f6"}"></div>
        <button class="ok">Aplicar</button><button class="rm">Remover cor</button><p class="dim">${cur.c ? "Dono atual na guerra: " + esc(cur.o || "cor livre") : "Sem cor de guerra neste setor."}</p>`;
      body.appendChild(div);
      const o = div.querySelector(".o"), c = div.querySelector(".c");
      o.onchange = () => { const p = powerByName(o.value); if (p) c.value = p.colour; };
      div.querySelector(".ok").onclick = () => { setSector(s.n, c.value, o.value); save(); div.querySelector(".dim").textContent = "Dono atual na guerra: " + (o.value || "cor livre"); };
      div.querySelector(".rm").onclick = () => { setSector(s.n, null); save(); div.querySelector(".dim").textContent = "Sem cor de guerra neste setor."; };
    }
    const pb = document.getElementById("gb-panel-body"); if (pb) new MutationObserver(injectSector).observe(pb, { childList: true });

    // ---- painel de camadas: pincel, cores dos poderes, exportar/importar
    const brush = { on: false, o: "", c: "#3b82f6" };
    function injectLayers() {
      const box = document.getElementById("gb-layers"); if (!box || box.querySelector(".gb-war")) return;
      const div = document.createElement("div"); div.className = "gb-war";
      div.innerHTML = `<h3>Guerra</h3>
        <label><input type="checkbox" class="show" checked> Mostrar cores de guerra</label>
        <label><input type="checkbox" class="brush"> Pincel: pintar setor ao clicar</label>
        <div class="row"><button class="lm">Modo leve</button><button class="nm">Modo normal</button></div>
        <div class="row"><select class="bo">${ownerOpts("")}</select><input type="color" class="bc" value="${brush.c}"></div>
        <h3>Cores dos poderes</h3><div class="pw"></div>
        <button class="ex">Exportar</button><button class="im">Importar</button><button class="rs">Limpar guerra</button>
        <p class="dim">Salvo neste navegador. Exporte o JSON para compartilhar com a mesa.</p>`;
      box.appendChild(div);
      div.querySelector(".show").onchange = (e) => map.setLayoutProperty("war-fill", "visibility", e.target.checked ? "visible" : "none");
      div.querySelector(".brush").onchange = (e) => { brush.on = e.target.checked; map.getCanvas().style.cursor = brush.on ? "crosshair" : ""; };
      const bo = div.querySelector(".bo"), bc = div.querySelector(".bc");
      bo.onchange = () => { brush.o = bo.value; const p = powerByName(bo.value); if (p) bc.value = p.colour; brush.c = bc.value; };
      bc.oninput = () => { brush.c = bc.value; };
      const HEAVY = ["art", "regions", "grid", "features", "routes_minor", "approx"];
      const setHeavy = (v) => HEAVY.forEach((k) => { const c = document.querySelector(`#gb-layers input[data-k="${k}"]`); if (c) { c.checked = v; c.dispatchEvent(new Event("change")); } });
      div.querySelector(".lm").onclick = () => setHeavy(false);
      div.querySelector(".nm").onclick = () => setHeavy(true);
      const pw = div.querySelector(".pw");
      powers.forEach((p) => { const r = document.createElement("div"); r.className = "row"; r.innerHTML = `<input type="color" value="${p.colour}"><span>${esc(p.n)}</span><button title="Voltar a cor original">↺</button>`;
        const inp = r.querySelector("input"); inp.onchange = () => { ST.powers[p.id] = inp.value; save(); applyPowers(); };
        r.querySelector("button").onclick = () => { delete ST.powers[p.id]; save(); applyPowers(); inp.value = p._orig || p.colour; }; pw.appendChild(r); });
      div.querySelector(".ex").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, era: D.era.id, ...ST }, null, 1)], { type: "application/json" })); a.download = "guerra-galaxia.json"; a.click(); URL.revokeObjectURL(a.href); };
      div.querySelector(".im").onclick = () => { const f = document.createElement("input"); f.type = "file"; f.accept = ".json,application/json"; f.onchange = () => f.files[0].text().then((t) => { const j = JSON.parse(t); Object.keys(ST.sectors).forEach((n) => setSector(n, null)); ST = { sectors: j.sectors || {}, powers: j.powers || {} }; save(); applyAll(); applyPowers(); box.querySelector(".gb-war").remove(); injectLayers(); }).catch(() => alert("Arquivo invalido.")); f.click(); };
      div.querySelector(".rs").onclick = () => { if (!confirm("Remover todas as cores de guerra e restaurar as cores dos poderes?")) return; Object.keys(ST.sectors).forEach((n) => setSector(n, null)); ST.powers = {}; save(); applyPowers(); box.querySelector(".gb-war").remove(); injectLayers(); };
    }
    new MutationObserver(injectLayers).observe(document.getElementById("gb-layers"), { childList: true });
    map.on("click", (e) => { if (!brush.on) return; const f = map.queryRenderedFeatures(e.point, { layers: ["sector-fill"] })[0]; if (!f) return; setSector(D.sectors[f.properties.i].n, brush.c, brush.o); save(); });

    injectLayers(); applyAll(); applyPowers();
    window.GBWAR = { state: () => ST, setSector, applyPowers };
  }
  start();
})();
