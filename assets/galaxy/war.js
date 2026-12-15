/* Modo Guerra: pinta setores, troca dono e cor dos poderes. Roda por cima do base.js (usa window.GB), nao altera o mapa original.
   Estado local no localStorage (chave gb-war-v1); em sessao, o estado vive no servidor (WebSocket) e sincroniza entre os jogadores.
   Servidor: server/ (Render). URL por window.GBWAR_SERVER, ?server=URL ou a propria origem. */
(function () {
  "use strict";
  const KEY = "gb-war-v1";
  const NAME_KEY = "gb-war-name";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let ST = { sectors: {}, powers: {}, notes: {} };
  try { const j = JSON.parse(localStorage.getItem(KEY) || "null"); if (j) ST = { sectors: j.sectors || {}, powers: j.powers || {}, notes: j.notes || {} }; } catch (e) { /* */ }
  let SESSION = false;
  const save = () => { if (SESSION) return; try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { /* */ } };
  const css = document.createElement("style");
  css.textContent = `.gb-war h3{margin:10px 0 4px}.gb-war select,.gb-war button{background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:4px 8px;font:inherit;cursor:pointer;margin:2px 4px 2px 0}.gb-war button:hover{border-color:#93c5fd;color:#fff}.gb-war button:disabled{opacity:.45;cursor:not-allowed}.gb-war input[type=color]{width:32px;height:24px;padding:0;border:1px solid rgba(148,163,184,.35);background:none;vertical-align:middle;cursor:pointer}.gb-war .row{display:flex;align-items:center;gap:8px;padding:2px 0;color:#cbd5e1;font-size:14px}.gb-war .dim{color:#94a3b8;font-size:12px}.gb-war .srow{display:flex;gap:4px;margin:3px 0}.gb-war .srow input{flex:1;min-width:0;background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:4px 6px;font:inherit}.gb-war .srow input.s-code{text-transform:uppercase;letter-spacing:.12em;max-width:110px;flex:none}.gb-war .srow input:disabled{opacity:.6}.gb-war textarea{width:100%;box-sizing:border-box;min-height:74px;max-height:200px;resize:vertical;background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:6px;font-size:13px;line-height:1.35;font-family:inherit}.gb-war .meta{font-size:11px;color:#94a3b8}`;
  document.head.appendChild(css);

  function start() {
    const GB = window.GB, map = GB && GB.map, D = window.GBASE;
    if (!map || !D || !D.era || !document.querySelector("#gb-layers h3") || !map.isStyleLoaded()) return setTimeout(start, 300);
    const powers = D.era.powers, idx = new Map(D.sectors.map((s, i) => [s.n, i]));
    const powerByName = (n) => powers.find((p) => p.n === n);
    const worldByName = new Map(D.worlds.map((w) => [w[0], w]));
    const era = D.era.id;

    // ---- a sessao: servidor, socket e estado
    const qs = new URLSearchParams(location.search);
    const SRV = (window.GBWAR_SERVER || qs.get("server") || location.origin).replace(/\/+$/, "");
    const net = { on: false, ws: null, room: null, name: "", players: [], want: false, retry: 0, status: "" };
    try { net.name = localStorage.getItem(NAME_KEY) || ""; } catch (e) { /* */ }
    const wsURL = (code, name) => SRV.replace(/^http/i, "ws") + "/ws?room=" + encodeURIComponent(code) + "&era=" + encodeURIComponent(era) + "&name=" + encodeURIComponent(name || "Jogador");

    // ---- camada de guerra (por cima do preenchimento dos setores, abaixo das linhas)
    if (!map.getLayer("war-fill")) map.addLayer({ id: "war-fill", type: "fill", source: "sectors", paint: {
      "fill-color": ["to-color", ["coalesce", ["feature-state", "wc"], "#000000"]],
      "fill-opacity": ["case", ["==", ["typeof", ["feature-state", "wc"]], "string"], 0.5, 0] } }, "sector-line");

    // ---- marcador: anel dourado nos mundos que tem nota
    if (!map.getSource("warnotes")) map.addSource("warnotes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    if (!map.getLayer("war-note")) map.addLayer({ id: "war-note", type: "circle", source: "warnotes", paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, 5, 6, 9],
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": "#fbbf24",
      "circle-stroke-width": 1.6,
      "circle-stroke-opacity": 0.95 } }, map.getLayer("world-label") ? "world-label" : undefined);
    const drawNotes = () => {
      const s = map.getSource("warnotes"); if (!s) return;
      const feats = [];
      for (const n of Object.keys(ST.notes)) { const w = worldByName.get(n); if (w) feats.push({ type: "Feature", properties: { n }, geometry: { type: "Point", coordinates: GB.toLL(w[1], w[2]) } }); }
      s.setData({ type: "FeatureCollection", features: feats });
    };

    const applySector = (name, c, o) => { const i = idx.get(name); if (i == null) return; if (c) { ST.sectors[name] = { c, o: o || "" }; map.setFeatureState({ source: "sectors", id: i }, { wc: c }); } else { delete ST.sectors[name]; map.removeFeatureState({ source: "sectors", id: i }, "wc"); } };
    const applyAll = () => { for (const n of Object.keys(ST.sectors)) { const i = idx.get(n); if (i != null) map.setFeatureState({ source: "sectors", id: i }, { wc: ST.sectors[n].c }); } };
    function applyFull(state) { Object.keys(ST.sectors).forEach((n) => applySector(n, null)); ST = { sectors: (state && state.sectors) || {}, powers: (state && state.powers) || {}, notes: (state && state.notes) || {} }; applyAll(); applyPowers(); drawNotes(); }

    // ---- cor dos poderes (preenchimento, rotulos, marcas e legenda)
    function applyPowers() {
      powers.forEach((p) => { if (!p._orig) p._orig = p.colour; p.colour = ST.powers[p.id] || p._orig; });
      const upd = (src, fn) => { const s = map.getSource(src); if (!s) return; const d = JSON.parse(JSON.stringify(s.serialize().data)); d.features.forEach(fn); s.setData(d); };
      upd("powers", (f) => { const p = powers[f.properties.i]; if (p) f.properties.c = p.colour; });
      upd("powerLabels", (f) => { const p = powers[f.properties.i]; if (p) f.properties.c = p.colour; });
      upd("marks", (f) => { const p = powerByName(f.properties.pw); if (p) f.properties.c = p.colour; });
      document.querySelectorAll("#gb-layers .gb-key").forEach((k) => { const p = powers.find((q) => k.textContent.trim() === q.n); if (p && k.querySelector("i")) k.querySelector("i").style.background = p.colour; });
    }

    // ---- acoes do jogo: aplicam localmente e, em sessao, enviam ao servidor
    const emit = (op) => { if (net.ws && net.ws.readyState === 1) { try { net.ws.send(JSON.stringify(op)); } catch (e) { /* */ } } };
    const setSector = (name, c, o) => { applySector(name, c, o); if (SESSION) emit({ t: "paint", sector: name, c: c || null, o: o || "" }); else save(); };
    const setPower = (id, c) => { if (c) ST.powers[id] = c; else delete ST.powers[id]; applyPowers(); if (SESSION) emit({ t: "power", id, c: c || null }); else save(); };
    const setNote = (world, text, by) => {
      const t = String(text == null ? "" : text).slice(0, 2000).trim(), who = String(by || "Jogador").slice(0, 120) || "Jogador";
      if (t) ST.notes[world] = { text: t, by: who, at: Date.now() }; else delete ST.notes[world];
      drawNotes();
      if (SESSION) emit({ t: "note", world, text: t, by: who }); else save();
    };
    const clearWar = () => { Object.keys(ST.sectors).forEach((n) => applySector(n, null)); ST.powers = {}; applyPowers(); drawNotes(); if (SESSION) emit({ t: "clear" }); else save(); };
    const replaceWar = (state) => { Object.keys(ST.sectors).forEach((n) => applySector(n, null)); ST = { sectors: (state && state.sectors) || {}, powers: (state && state.powers) || {}, notes: (state && state.notes) || {} }; applyAll(); applyPowers(); drawNotes(); if (SESSION) emit({ t: "replace", state: ST }); else save(); };
    function applyOp(op) {
      if (!op) return;
      if (op.t === "paint") applySector(op.sector, op.c, op.o);
      else if (op.t === "power") { if (op.c) ST.powers[op.id] = op.c; else delete ST.powers[op.id]; applyPowers(); }
      else if (op.t === "note") {
        const t = String(op.text == null ? "" : op.text).slice(0, 2000).trim();
        if (t) ST.notes[op.world] = { text: t, by: op.by || "Jogador", at: Number(op.at) || Date.now() }; else delete ST.notes[op.world];
        drawNotes();
      }
      else if (op.t === "clear") { Object.keys(ST.sectors).forEach((n) => applySector(n, null)); ST.powers = {}; applyPowers(); }
      else if (op.t === "replace") applyFull(op.state);
    }

    // ---- sessao: status, presenca, conecta/reconecta
    function status(t) { net.status = t; const el = document.querySelector("#gb-layers .gb-war .s-status"); if (el) el.textContent = t; }
    function renderPlayers() { const el = document.querySelector("#gb-layers .gb-war .s-players"); if (el) el.textContent = net.players.length ? "Na sessão: " + net.players.join(", ") : ""; }
    function refreshSessionBox() {
      const box = document.querySelector("#gb-layers .gb-war"); if (!box) return;
      const locked = SESSION || net.want;
      const codeEl = box.querySelector(".s-code"); if (codeEl) { codeEl.value = net.room || ""; codeEl.disabled = locked; }
      const nameEl = box.querySelector(".s-name"); if (nameEl) nameEl.disabled = locked;
      const bj = box.querySelector(".s-join"), bc = box.querySelector(".s-create"); if (bj) bj.disabled = locked; if (bc) bc.disabled = locked;
      const lv = box.querySelector(".s-leave"); if (lv) lv.hidden = !locked;
      const lk = box.querySelector(".s-link"); if (lk) lk.hidden = !SESSION;
      renderPlayers();
    }
    function connectRoom(code, name) {
      code = String(code || "").trim().toUpperCase();
      if (!code) return status("Informe o código da sala.");
      net.name = String(name || "Jogador").trim().slice(0, 24) || "Jogador";
      try { localStorage.setItem(NAME_KEY, net.name); } catch (e) { /* */ }
      net.room = code; net.want = true; net.retry = 0; net.err = ""; refreshSessionBox(); openSocket();
    }
    function openSocket() {
      if (!net.want) return;
      status("Conectando em " + net.room + "…");
      let ws;
      try { ws = new WebSocket(wsURL(net.room, net.name)); } catch (e) { status("Não foi possível conectar."); return; }
      net.ws = ws;
      ws.onopen = () => { net.retry = 0; };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === "init") {
          if (m.era && m.era !== era) { net.err = "Esta sala é da era " + m.era + "; abra o mapa dessa era."; status(net.err); net.want = false; try { ws.close(); } catch (e) { /* */ } return; }
          SESSION = true; net.on = true; net.room = m.room || net.room; net.players = m.players || [];
          applyFull(m.state);
          status("Na sessão " + net.room);
          refreshSessionBox();
        } else if (m.t === "op") applyOp(m.op);
        else if (m.t === "state") applyFull(m.state);
        else if (m.t === "presence") { net.players = m.players || []; renderPlayers(); }
        else if (m.t === "error") { net.err = m.m || "Erro na sessão."; status(net.err); net.want = false; }
      };
      ws.onclose = () => {
        net.on = false; net.ws = null;
        if (net.want) { const d = Math.min(8000, 800 * Math.pow(2, net.retry++)); status("Reconectando…"); setTimeout(openSocket, d); }
        else { SESSION = false; status(net.err || (net.room ? "Fora da sessão." : "")); net.err = ""; refreshSessionBox(); }
      };
      ws.onerror = () => { /* onclose cuida */ };
    }
    function leaveRoom() {
      net.want = false; SESSION = false; net.on = false;
      if (net.ws) { try { net.ws.close(); } catch (e) { /* */ } }
      net.ws = null; net.room = null; net.players = []; status(""); refreshSessionBox();
    }
    async function createRoom(name) {
      status("Criando sessão…");
      try {
        const r = await fetch(SRV + "/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ era }) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        if (!j || !j.code) throw new Error("sem código");
        const codeEl = document.querySelector("#gb-layers .gb-war .s-code"); if (codeEl) codeEl.value = j.code;
        connectRoom(j.code, name);
      } catch (e) { status("Falha ao criar a sessão (o servidor está ativo?): " + (e && e.message || e)); }
    }
    function copyLink() {
      const base = location.href.split("?")[0].split("#")[0];
      let url = base + "?sala=" + encodeURIComponent(net.room || "");
      const srv = qs.get("server");
      if (srv && !window.GBWAR_SERVER) url += "&server=" + encodeURIComponent(srv);
      const done = () => status("Link copiado: " + url);
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done).catch(done);
      else { const ta = document.createElement("textarea"); ta.value = url; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) { /* */ } ta.remove(); done(); }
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
      div.querySelector(".ok").onclick = () => { setSector(s.n, c.value, o.value); div.querySelector(".dim").textContent = "Dono atual na guerra: " + (o.value || "cor livre"); };
      div.querySelector(".rm").onclick = () => { setSector(s.n, null); div.querySelector(".dim").textContent = "Sem cor de guerra neste setor."; };
    }
    function fmtDate(at) { const d = new Date(Number(at) || 0); if (!Number.isFinite(d.getTime())) return "-"; return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0"); }
    function injectWorld() {
      const body = document.getElementById("gb-panel-body"); if (!body || !GB.sel || GB.sel.kind !== "world" || body.querySelector(".gb-war")) return;
      const w = D.worlds[GB.sel.i]; if (!w) return;
      const world = w[0], cur = ST.notes[world] || {}, div = document.createElement("div"); div.className = "gb-war";
      const meta = cur.at ? "editado por " + esc(cur.by || "?") + " em " + fmtDate(cur.at) : "Sem nota.";
      div.innerHTML = `<h3>Notas da campanha</h3><textarea class="nt" maxlength="2000" placeholder="Nota sobre ${esc(world)}…"></textarea><div class="row"><button class="ok">Salvar</button><span class="dim meta">${meta}</span></div>`;
      body.appendChild(div);
      const ta = div.querySelector(".nt"); ta.value = cur.text || "";
      div.querySelector(".ok").onclick = () => {
        setNote(world, ta.value, net.name || "Jogador");
        const now = ST.notes[world];
        div.querySelector(".meta").textContent = now ? "editado por " + (net.name || "Jogador") + " em " + fmtDate(now.at) : "Sem nota.";
      };
    }
    const pb = document.getElementById("gb-panel-body"); if (pb) new MutationObserver(() => { injectSector(); injectWorld(); }).observe(pb, { childList: true });

    // ---- painel de camadas: sessao, pincel, cores dos poderes, exportar/importar
    const brush = { on: false, o: "", c: "#3b82f6" };
    function injectLayers() {
      const box = document.getElementById("gb-layers"); if (!box || box.querySelector(".gb-war")) return;
      const div = document.createElement("div"); div.className = "gb-war";
      div.innerHTML = `<h3>Sessão</h3>
        <div class="srow"><input class="s-name" placeholder="Seu nome" maxlength="24" value="${esc(net.name)}"></div>
        <div class="srow"><input class="s-code" placeholder="CÓDIGO" maxlength="12"><button class="s-join">Entrar</button><button class="s-create">Criar</button></div>
        <button class="s-leave" hidden>Sair da sessão</button><button class="s-link" hidden>Copiar link</button>
        <p class="dim s-status"></p><p class="dim s-players"></p>
        <h3>Guerra</h3>
        <label><input type="checkbox" class="show" checked> Mostrar cores de guerra</label>
        <label><input type="checkbox" class="brush"> Pincel: pintar setor ao clicar</label>
        <div class="row"><button class="lm">Modo leve</button><button class="nm">Modo normal</button></div>
        <div class="row"><select class="bo">${ownerOpts("")}</select><input type="color" class="bc" value="${brush.c}"></div>
        <h3>Cores dos poderes</h3><div class="pw"></div>
        <button class="ex">Exportar</button><button class="im">Importar</button><button class="rs">Limpar guerra</button>
        <p class="dim">Sem sessão, salvo neste navegador. Em sessão, todos veem as mudanças.</p>`;
      box.appendChild(div);
      div.querySelector(".s-name").oninput = (e) => { net.name = e.target.value; };
      div.querySelector(".s-join").onclick = () => connectRoom(div.querySelector(".s-code").value, div.querySelector(".s-name").value);
      div.querySelector(".s-create").onclick = () => createRoom(div.querySelector(".s-name").value);
      div.querySelector(".s-leave").onclick = () => leaveRoom();
      div.querySelector(".s-link").onclick = () => copyLink();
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
        const inp = r.querySelector("input"); inp.onchange = () => setPower(p.id, inp.value);
        r.querySelector("button").onclick = () => { setPower(p.id, null); inp.value = p._orig || p.colour; }; pw.appendChild(r); });
      div.querySelector(".ex").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, era, ...ST }, null, 1)], { type: "application/json" })); a.download = "guerra-galaxia.json"; a.click(); URL.revokeObjectURL(a.href); };
      div.querySelector(".im").onclick = () => { const f = document.createElement("input"); f.type = "file"; f.accept = ".json,application/json"; f.onchange = () => f.files[0].text().then((t) => { const j = JSON.parse(t); replaceWar({ sectors: j.sectors || {}, powers: j.powers || {}, notes: j.notes || {} }); box.querySelector(".gb-war").remove(); injectLayers(); }).catch(() => alert("Arquivo invalido.")); f.click(); };
      div.querySelector(".rs").onclick = () => { if (!confirm("Remover todas as cores de guerra e restaurar as cores dos poderes?")) return; clearWar(); box.querySelector(".gb-war").remove(); injectLayers(); };
      refreshSessionBox();
      status(net.status || "");
    }
    new MutationObserver(injectLayers).observe(document.getElementById("gb-layers"), { childList: true });
    map.on("click", (e) => { if (!brush.on) return; const f = map.queryRenderedFeatures(e.point, { layers: ["sector-fill"] })[0]; if (!f) return; setSector(D.sectors[f.properties.i].n, brush.c, brush.o); });

    injectLayers(); applyAll(); applyPowers(); drawNotes();
    if (location.hostname.endsWith("github.io") && !window.GBWAR_SERVER && !qs.get("server")) status("Sessões: use a versão no Render ou ?server=URL.");
    const joinCode = qs.get("sala") || qs.get("room");
    if (joinCode) connectRoom(joinCode, net.name || "Jogador");
    window.GBWAR = { state: () => ST, setSector, setNote, applyPowers, session: () => net, leave: leaveRoom };
  }
  start();
})();