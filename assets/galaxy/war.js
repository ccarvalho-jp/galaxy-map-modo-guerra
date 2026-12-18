/* Modo Guerra: pinta setores, troca dono e cor dos poderes. Roda por cima do base.js (usa window.GB), nao altera o mapa original.
   Estado local no localStorage (chave gb-war-v1); em sessao, o estado vive no servidor (WebSocket) e sincroniza entre os jogadores.
   Servidor: server/ (Render). URL por window.GBWAR_SERVER, ?server=URL ou a propria origem. */
(function () {
  "use strict";
  const KEY = "gb-war-v1";
  const NAME_KEY = "gb-war-name";
  const LAST_ROOM_KEY = "gb-war-last-room";
  const AUTO_ROOM_KEY = "gb-war-auto";
  // ---- calculadora de viagem (constantes fáceis de editar)
  const PC_POR_QUADRADO = 1533;   // 1 quadrado = 5.000 anos-luz
  const H_POR_PC = 0.048;         // 500 pc = 24 h
  const FORA_DE_ROTA = 2;         // multiplicador dos trechos fora de rota
  const MULT = { super: 1, major: 1, minor: 1.25, secret: 1.5, restricted: 1.5 };  // por D.routes[i].c
  const K_VIZINHOS = 5;           // candidatos de entrada/saída por planeta
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let ST = { sectors: {}, powers: {}, notes: {}, factions: null, contours: [], icons: [] };
  try { const j = JSON.parse(localStorage.getItem(KEY) || "null"); if (j) ST = { sectors: j.sectors || {}, powers: j.powers || {}, notes: j.notes || {}, factions: Array.isArray(j.factions) ? j.factions : null, contours: Array.isArray(j.contours) ? j.contours : [], icons: Array.isArray(j.icons) ? j.icons : [] }; } catch (e) { /* */ }
  // preferencias de visualizacao (por jogador, NAO vao para a sessao): faccoes/territorios ocultos e faccoes abertas na lista
  const VIEW_KEY = "gb-war-view";
  let VIEW = { hidF: {}, hidSec: {}, hidCt: {}, hidIcon: {}, exp: {} };
  try { const j = JSON.parse(localStorage.getItem(VIEW_KEY) || "null"); if (j && typeof j === "object") VIEW = { hidF: j.hidF || {}, hidSec: j.hidSec || {}, hidCt: j.hidCt || {}, hidIcon: j.hidIcon || {}, exp: j.exp || {} }; } catch (e) { /* */ }
  const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(VIEW)); } catch (e) { /* */ } };
  // glifos da legenda (mesmos simbolos que o mapa desenha: a estrela = Centro de Poder, o anel = ponto de conflito)
  const STAR_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 2.5l2.6 6.2 6.7.5-5.1 4.4 1.6 6.5L12 16.7 6.2 20l1.6-6.5-5.1-4.4 6.7-.5z" fill="#fbbf24"/></svg>';
  const CONFLICT_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><circle cx="12" cy="12" r="7.4" fill="none" stroke="#f87171" stroke-width="1.6" stroke-dasharray="3 2"/><path d="M12 3.4v3M12 17.6v3M3.4 12h3M17.6 12h3" stroke="#fca5a5" stroke-width="1.6" fill="none"/></svg>';
  let SESSION = false;
  const save = () => { if (SESSION) return; try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) { /* */ } };
  const css = document.createElement("style");
  css.textContent = `.gb-war h3{margin:10px 0 4px}.gb-war select,.gb-war button{background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:4px 8px;font:inherit;cursor:pointer;margin:2px 4px 2px 0}.gb-war button:hover{border-color:#93c5fd;color:#fff}.gb-war button:disabled{opacity:.45;cursor:not-allowed}.gb-war input[type=color]{width:32px;height:24px;padding:0;border:1px solid rgba(148,163,184,.35);background:none;vertical-align:middle;cursor:pointer}.gb-war .row{display:flex;align-items:center;gap:8px;padding:2px 0;color:#cbd5e1;font-size:14px}.gb-war .dim{color:#94a3b8;font-size:12px}.gb-war .srow{display:flex;gap:4px;margin:3px 0}.gb-war .srow input{flex:1;min-width:0;background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:4px 6px;font:inherit}.gb-war .srow input.s-code{text-transform:uppercase;letter-spacing:.12em;max-width:110px;flex:none}.gb-war .srow input:disabled{opacity:.6}.gb-war textarea{width:100%;box-sizing:border-box;min-height:74px;max-height:200px;resize:vertical;background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:6px;font-size:13px;line-height:1.35;font-family:inherit}.gb-war .meta{font-size:11px;color:#94a3b8}.gb-war .trip-field{position:relative;margin:3px 0}.gb-war .trip-field input{width:100%;box-sizing:border-box;background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:5px 7px;font:inherit}.gb-war .trip-sug{position:absolute;z-index:6;left:0;right:0;top:100%;margin:2px 0 0;padding:0;list-style:none;background:#0b1020;border:1px solid rgba(148,163,184,.4);border-radius:5px;max-height:180px;overflow:auto}.gb-war .trip-sug li{padding:4px 7px;cursor:pointer;color:#e2e8f0;font-size:13px}.gb-war .trip-sug li:hover{background:rgba(147,197,253,.18)}.gb-war .trip-out{margin-top:6px;font-size:13px;color:#e2e8f0}.gb-war .trip-total{margin-bottom:4px}.gb-war .trip-legs{margin:0;padding-left:18px;color:#cbd5e1;font-size:12.5px}.gb-war .trip-legs li{margin:2px 0}.gb-war .s-room{margin:4px 0 2px;font-size:14px;color:#cbd5e1}.gb-war .s-room b{font-size:20px;letter-spacing:.18em;color:#fbbf24}.gb-war .s-hint{font-size:11.5px;color:#94a3b8;margin:0 0 4px}.gb-war .s-durable{font-size:12px;line-height:1.35;margin:4px 0}.gb-war .s-durable.s-warn{color:#fbbf24}.gb-war .s-durable.s-ok{color:#94a3b8}.gb-war .s-autoroom{display:flex;gap:6px;align-items:flex-start;font-size:11.5px;color:#94a3b8;margin:2px 0 4px;line-height:1.3}.gb-win{position:fixed;top:62px;right:10px;width:300px;max-height:calc(100vh - 120px);background:rgba(5,8,18,.92);border:1px solid rgba(148,163,184,.3);border-radius:6px;z-index:9;backdrop-filter:blur(6px);display:flex;flex-direction:column;overflow:hidden}.gb-win[hidden]{display:none}.gb-win-h{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-bottom:1px solid rgba(148,163,184,.25);cursor:move;font:600 11px/1 "Cinzel SemiBold",serif;letter-spacing:.16em;text-transform:uppercase;color:#cbd5e1;background:rgba(5,8,18,.6)}.gb-win-x{background:none;border:0;color:#94a3b8;font-size:20px;line-height:1;cursor:pointer;padding:0 2px}.gb-win-x:hover{color:#fff}.gb-win-b{overflow:auto;padding:8px 12px 10px}#gb-warbtns{display:flex;gap:6px;flex-wrap:wrap}#gb-top{flex-wrap:wrap}.gb-wbtn{background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:6px;padding:7px 12px;font:inherit;cursor:pointer}.gb-wbtn:hover{border-color:#93c5fd;color:#fff}.gb-wbtn[aria-pressed="true"]{border-color:#93c5fd;color:#fff;background:rgba(30,58,95,.65)}@media (max-width:760px){.gb-win{left:10px;right:10px;width:auto;top:56px}}@media (max-width:1100px){#gb-warbtns{order:3;flex-basis:100%}}`;
  document.head.appendChild(css);
  const css2 = document.createElement("style");
  css2.textContent = `.gb-war .fx-row{border-bottom:1px solid rgba(148,163,184,.16);padding:5px 0}.gb-war .fx-top{display:flex;gap:6px;align-items:center}.gb-war .fx-n{flex:1;min-width:0;background:rgba(5,8,18,.8);color:#e2e8f0;border:1px solid rgba(148,163,184,.35);border-radius:5px;padding:3px 6px;font:inherit}.gb-war .fx-del{color:#fca5a5}.gb-war .fx-meta,.gb-war .fx-ct{display:flex;gap:8px;align-items:center;font-size:12px;color:#94a3b8;margin-top:3px}.gb-war .fx-ct button{font-size:11px;padding:2px 6px}.gb-war .fx-ctdel{color:#fca5a5}#gb-draw-hint,#gb-icon-hint{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:30;display:flex;gap:10px;align-items:center;background:rgba(5,8,18,.94);border:1px solid rgba(251,191,36,.6);border-radius:6px;padding:8px 12px;color:#e2e8f0;font-size:13px;max-width:92vw}#gb-draw-hint button,#gb-icon-hint button{background:rgba(5,8,18,.85);color:#e2e8f0;border:1px solid rgba(148,163,184,.4);border-radius:5px;padding:4px 9px;font:inherit;cursor:pointer}#gb-draw-hint button:hover,#gb-icon-hint button:hover{border-color:#fca5a5;color:#fff}.gb-war .ic-list{margin-top:4px}.gb-war .ic-row{display:flex;align-items:center;gap:6px;font-size:12px;color:#94a3b8;padding:2px 0}.gb-war .ic-row button{font-size:11px;padding:1px 6px}.gb-fac{padding:2px 0;border-bottom:1px solid rgba(148,163,184,.12)}.gb-fac-h{display:flex;align-items:center;gap:6px;cursor:pointer;font-size:14px;color:#cbd5e1}.gb-fac-h .gb-fac-n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gb-fac-x{background:none;border:0;color:#94a3b8;cursor:pointer;padding:0 2px;font-size:11px}.gb-terr{margin:2px 0 4px 20px}.gb-terr-row{display:flex;align-items:center;gap:6px;font-size:12.5px;padding:1px 0;color:#94a3b8}.gb-terr-go{background:none;border:0;color:#cbd5e1;cursor:pointer;padding:0;font:inherit;text-align:left}.gb-terr-go:hover{color:#93c5fd}.gb-terr-cb{accent-color:#93c5fd}.gb-key .gb-ic{display:inline-flex;align-items:center}.gb-key input{accent-color:#93c5fd}#gb-namer{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:31;max-width:92vw;display:flex;flex-direction:column;gap:6px;background:rgba(5,8,18,.96);border:1px solid rgba(251,191,36,.65);border-radius:6px;padding:10px 12px;color:#e2e8f0;font-size:13px}#gb-namer .gb-namer-list{display:flex;flex-wrap:wrap;gap:6px;max-height:33vh;overflow:auto}#gb-namer .gb-namer-list button{background:rgba(5,8,18,.85);color:#e2e8f0;border:1px solid rgba(148,163,184,.4);border-radius:5px;padding:3px 8px;font:inherit;cursor:pointer}#gb-namer .gb-namer-list button:hover{border-color:#93c5fd;color:#fff}#gb-namer .gb-namer-none{border-color:rgba(251,191,36,.5)}`;
  document.head.appendChild(css2);
  const css3 = document.createElement("style");
  css3.textContent = `.gb-war .ic-row .ic-n{flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:none;border:0;color:#cbd5e1;padding:0;cursor:pointer;font:inherit}.gb-war .ic-row .ic-n:hover{color:#93c5fd}.gb-war .ic-row .ic-del,.gb-war .ic-row .fx-icdel{flex:none}`;
  document.head.appendChild(css3);

  function start() {
    const GB = window.GB, map = GB && GB.map, D = window.GBASE;
    if (!map || !D || !D.era || !document.querySelector("#gb-layers h3") || !map.isStyleLoaded()) return setTimeout(start, 300);
    const powers = D.era.powers, idx = new Map(D.sectors.map((s, i) => [s.n, i])), regionIdx = new Map(D.regions.map((g, i) => [g.n, i]));
    powers.forEach((p) => { p._orig = p.colour; p._origN = p.n; p.custom = false; p.removed = false; });
    for (const p of powers) { const c = ST.powers && ST.powers[p.id]; if (c && /^#[0-9a-f]{3,8}$/i.test(c)) p.colour = c; }
    const POWER_PT = {
      "Galactic Empire": "Império Galáctico",
      "Hutt Space": "Espaço Hutt",
      "Corporate Sector Authority": "Autoridade do Setor Corporativo",
      "Hapes Consortium": "Consórcio Hapes",
      "Chiss Ascendancy": "Ascendência Chiss",
      "The Centrality": "A Centralidade",
      "Bothan Space": "Espaço Bothan",
      "The Senex-Juvex Houses": "As Casas Senex-Juvex",
      "Alliance to Restore the Republic": "Aliança para Restaurar a República",
      "Galactic Republic": "República Galáctica",
      "Confederacy of Independent Systems": "Confederação de Sistemas Independentes",
      "Contested space": "Espaço contestado"
    };
    powers.forEach((p) => { const pt = POWER_PT[p.n]; if (pt) p.n = pt; });
    let CONTOURS = Array.isArray(ST.contours) ? ST.contours.slice() : [];
    const powerByName = (n) => powers.find((p) => !p.removed && p.n === n);
    const worldByName = new Map((D.worlds || []).map((w) => [w[0], w]));
    const era = D.era.id;
    // "Mostrar cores de domínio" (janela Domínios): junto com "Os poderes" (janela Camadas, seção Era) decide se a
    // pintura de guerra e os territórios desenhados aparecem. As duas caixas são ligadas por applyWarVis().
    let showDomains = true;

    // ---- a sessao: servidor, socket e estado
    const qs = new URLSearchParams(location.search);
    const SRV = (window.GBWAR_SERVER || qs.get("server") || location.origin).replace(/\/+$/, "");
    const net = { on: false, ws: null, room: null, name: "", players: [], want: false, retry: 0, status: "", durable: null, auto: false };
    try { net.name = localStorage.getItem(NAME_KEY) || ""; } catch (e) { /* */ }
    let autoRoom = true;
    try { const v = localStorage.getItem(AUTO_ROOM_KEY); if (v !== null) autoRoom = v === "1"; } catch (e) { /* */ }
    const readLastRoom = () => { try { const j = JSON.parse(localStorage.getItem(LAST_ROOM_KEY) || "null"); return j && j.code ? j : null; } catch (e) { return null; } };
    const saveLastRoom = (code, name, eraId) => { try { localStorage.setItem(LAST_ROOM_KEY, JSON.stringify({ code, name, era: eraId })); } catch (e) { /* */ } };
    const clearLastRoom = () => { try { localStorage.removeItem(LAST_ROOM_KEY); } catch (e) { /* */ } };
    // ---- titulo do mapa (compartilhado na sessao; local sem sessao)
    const ORIG_TITLE = (() => { const b = document.querySelector(".gb-title b"), s = document.querySelector(".gb-title span"); return { t: b ? b.textContent : "", s: s ? s.textContent : "" }; })();
    const TITLE_KEY = "gb-war-title-" + era;
    let titleState = null;
    try { const j = JSON.parse(localStorage.getItem(TITLE_KEY) || "null"); if (j) titleState = j; } catch (e) { /* */ }
    function applyTitle(t) {
      titleState = (t && (t.t || t.s)) ? { t: t.t || "", s: t.s || "" } : null;
      const ti = titleState ? titleState.t : ORIG_TITLE.t, su = titleState ? titleState.s : ORIG_TITLE.s;
      const b = document.querySelector(".gb-title b"), s = document.querySelector(".gb-title span");
      if (b) b.textContent = ti || ORIG_TITLE.t;
      if (s) s.textContent = su || ORIG_TITLE.s;
      try { document.title = (ti || ORIG_TITLE.t) + " - " + dateLabel(); } catch (e) { /* */ }
      const wi = document.getElementById("gb-win-title");
      if (wi) { const it = wi.querySelector(".ti-t"), is = wi.querySelector(".ti-s"); if (it) it.value = titleState ? titleState.t : ORIG_TITLE.t; if (is) is.value = titleState ? titleState.s : ORIG_TITLE.s; }
      refreshWarTexts();
    }
    function setTitle(t) {
      applyTitle(t);
      if (SESSION) emit({ t: "title", title: titleState ? titleState.t : "", sub: titleState ? titleState.s : "" });
      else { try { if (titleState) localStorage.setItem(TITLE_KEY, JSON.stringify(titleState)); else localStorage.removeItem(TITLE_KEY); } catch (e) { /* */ } }
    }
    // ---- textos que seguem o titulo (a data) e a pintura de guerra (quem controla)
    const normColour = (c) => {
      let s = String(c == null ? "" : c).trim().toLowerCase();
      if (/^#[0-9a-f]{3}$/.test(s)) s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return s;
    };
    function dateLabel() {
      const clean = (x) => String(x || "").replace(/\s*[·|]\s*mapa-base\s*$/i, "").trim();
      const t = clean(titleState ? titleState.t : ORIG_TITLE.t), s = clean(titleState ? titleState.s : ORIG_TITLE.s);
      const oS = clean(ORIG_TITLE.s), oT = clean(ORIG_TITLE.t);
      if (s && s !== oS) return s;                       // o jogador editou o subtitulo (a data normal)
      if (t && /\d/.test(t) && t !== oT) return t;        // ou escreveu o ano no proprio titulo
      return s || t || (D.era && D.era.date) || "";
    }
    function inferOwner(colour) {
      const c = normColour(colour); if (!c) return null;
      const hits = powers.filter((p) => !p.removed && normColour(p.colour) === c);
      return hits.length === 1 ? hits[0] : null;
    }
    function warController(sectorName) {
      const v = sectorName != null ? ST.sectors[sectorName] : null;
      if (!v) return null;
      if (v.o) { const p = powerByName(v.o); if (p) return p.n; }
      const byColour = inferOwner(v.c);
      return byColour ? byColour.n : "Cor livre";
    }
    function baseControllers(sectorName) {
      return powers.filter((p) => !p.removed && p.sectors.includes(sectorName)).map((p) => p.n).join(", ") || "-";
    }
    function panelSectorName() {
      if (!GB.sel) return null;
      if (GB.sel.kind === "sector") { const s = D.sectors[GB.sel.i]; return s ? s.n : null; }
      if (GB.sel.kind === "world") { const w = D.worlds[GB.sel.i]; return w ? w[6] : null; }
      return null;
    }
    function refreshWarTexts() {
      if (!D || !D.era) return;
      const date = dateLabel();
      document.querySelectorAll("#gb-layers h3").forEach((h) => {
        const t = h.textContent || "";
        if (/^era\s*:/i.test(t)) h.textContent = "Era: " + date;
        else if (/poderes|powers/i.test(t)) h.textContent = "Os poderes, " + date;
      });
      const body = document.getElementById("gb-panel-body");
      if (!body || !GB.sel) return;
      const sector = panelSectorName();
      for (const tr of body.querySelectorAll("table tr")) {
        const th = tr.querySelector("th"), td = tr.querySelector("td");
        if (!th || !td) continue;
        const label = th.textContent || "";
        if (!/^(Dominado em|Em)\b/.test(label)) continue;
        const prefix = label.indexOf("Dominado em") === 0 ? "Dominado em " : "Em ";
        th.textContent = prefix + date;
        let text = null;
        if (GB.sel.kind === "world") {
          // um dominio DESENHADO sobre o planeta vence a pintura geral do setor (o desenho manda)
          const w = D.worlds[GB.sel.i];
          const d = w ? factionAtPoint(w[1], w[2]) : null;
          if (d) text = d.p.n + (d.c && d.c.name ? " · " + d.c.name : "");
          else if (sector != null) text = warController(sector) || baseControllers(sector);
        } else if (sector != null) {
          text = warController(sector) || baseControllers(sector);
        }
        if (text != null) td.textContent = text;
        break;
      }
      const sec = body.querySelector(".gb-war");
      if (sec && GB.sel.kind === "sector") {
        const s = D.sectors[GB.sel.i], v = s ? ST.sectors[s.n] : null;
        const inferred = v ? (v.o || (inferOwner(v.c) || {}).n || "") : "";
        const sel = sec.querySelector(".o");
        if (sel) sel.value = inferred;
        const ctl = sec.querySelector(".ctl");
        if (ctl) ctl.textContent = v && v.c ? "Dono atual na guerra: " + (inferred || "cor livre") : "Sem cor de guerra neste setor.";
        const ci = sec.querySelector(".c");
        if (ci && v && v.c) ci.value = v.c;
      }
    }
    applyTitle(titleState);
    const wsURL = (code, name) => SRV.replace(/^http/i, "ws") + "/ws?room=" + encodeURIComponent(code) + "&era=" + encodeURIComponent(era) + "&name=" + encodeURIComponent(name || "Jogador");

    // ---- camada de guerra (por cima do preenchimento dos setores, abaixo das linhas)
    if (!map.getLayer("war-fill")) map.addLayer({ id: "war-fill", type: "fill", source: "sectors", paint: {
      "fill-color": ["to-color", ["coalesce", ["feature-state", "wc"], "#000000"]],
      "fill-opacity": ["case", ["==", ["typeof", ["feature-state", "wc"]], "string"], 0.5, 0] } }, "sector-line");
    // ---- camada de guerra das REGIOES: pinta a FAIXA inteira onde nao ha setor (Espaco Hutt, Wild Space, vazios).
    // Fica logo abaixo de war-fill, entao um setor pintado aparece sempre por cima do fundo da regiao; o "hover" so acende no pincel.
    if (!map.getLayer("war-region-fill")) map.addLayer({ id: "war-region-fill", type: "fill", source: "regions", paint: {
      "fill-color": ["to-color", ["coalesce", ["feature-state", "wc"], "#000000"]],
      "fill-opacity": ["case", ["==", ["typeof", ["feature-state", "wc"]], "string"], 0.5, ["boolean", ["feature-state", "hover"], false], 0.07, 0] } }, map.getLayer("war-fill") ? "war-fill" : "sector-line");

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

    // ---- territorios desenhados a mao (contornos por faccao)
    const TERR_EMPTY = { type: "FeatureCollection", features: [] };
    if (!map.getSource("warterr")) map.addSource("warterr", { type: "geojson", data: TERR_EMPTY });
    if (!map.getSource("warterr-draft")) map.addSource("warterr-draft", { type: "geojson", data: TERR_EMPTY });
    const terrBefore = map.getLayer("world-label") ? "world-label" : undefined;
    if (!map.getLayer("warterr-fill")) map.addLayer({ id: "warterr-fill", type: "fill", source: "warterr", paint: { "fill-color": ["get", "colour"], "fill-opacity": 0.24 } }, terrBefore);
    if (!map.getLayer("warterr-line")) map.addLayer({ id: "warterr-line", type: "line", source: "warterr", paint: { "line-color": ["get", "colour"], "line-width": 1.8, "line-opacity": 0.95 } }, terrBefore);
    if (!map.getLayer("warterr-draft")) map.addLayer({ id: "warterr-draft", type: "line", source: "warterr-draft", paint: { "line-color": "#fbbf24", "line-width": 1.6, "line-dasharray": [2, 1.5], "line-opacity": 0.95 } }, terrBefore);
    function drawTerritories() {
      const s = map.getSource("warterr"); if (!s) return;
      const feats = [];
      for (const c of CONTOURS) {
        const f = powers.find((p) => p.id === c.factionId);
        if (!f || f.removed || !Array.isArray(c.ring) || c.ring.length < 6) continue;
        const ring = [];
        for (let i = 0; i + 1 < c.ring.length; i += 2) ring.push(GB.toLL(c.ring[i], c.ring[i + 1]));
        if (!ring.length) continue;
        ring.push(ring[0]);
        feats.push({ type: "Feature", properties: { id: c.id, factionId: c.factionId, colour: f.colour }, geometry: { type: "Polygon", coordinates: [ring] } });
      }
      s.setData({ type: "FeatureCollection", features: feats });
    }

    // ---- icones cartograficos inseridos pelo jogador: ponto de conflito (anel) e Centro de Poder (estrela)
    if (!map.getSource("waricons")) map.addSource("waricons", { type: "geojson", data: TERR_EMPTY });
    if (!map.getLayer("war-icon")) map.addLayer({ id: "war-icon", type: "symbol", source: "waricons", layout: {
      visibility: "visible", "icon-image": ["match", ["get", "k"], "power", "gx-seat", "gx-front"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 0, 0.7, 5, 1], "icon-allow-overlap": true, "icon-ignore-placement": true } }, terrBefore);
    function drawIcons() {
      const s = map.getSource("waricons"); if (!s) return;
      const feats = [];
      for (const it of (ST.icons || [])) {
        if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
        if (VIEW.hidIcon[it.k]) continue;
        feats.push({ type: "Feature", properties: { id: it.id, k: it.k }, geometry: { type: "Point", coordinates: GB.toLL(it.x, it.y) } });
      }
      s.setData({ type: "FeatureCollection", features: feats });
    }
    // realce dos planetas candidatos enquanto se escolhe o nome de um territorio desenhado
    if (!map.getSource("warcand")) map.addSource("warcand", { type: "geojson", data: TERR_EMPTY });
    if (!map.getLayer("war-cand")) map.addLayer({ id: "war-cand", type: "circle", source: "warcand", paint: { "circle-radius": 12, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#fbbf24", "circle-stroke-width": 2.2 } }, terrBefore);
    // ponto dentro de um anel achatado (mesma regra do base.js); usado p/ saber quem domina um planeta
    function inRing(x, y, r) { let ins = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; return ins; }
    function factionAtPoint(x, y) {
      for (let k = CONTOURS.length - 1; k >= 0; k--) {
        const c = CONTOURS[k];
        if (!Array.isArray(c.ring) || c.ring.length < 6) continue;
        if (!inRing(x, y, c.ring)) continue;
        const p = powers.find((q) => q.id === c.factionId && !q.removed);
        if (p) return { p, c };
      }
      return null;
    }

    // ---- calculadora de viagem (so no cliente): sempre pelas rotas, so as pontas saem da rota
    const TRIP_EMPTY = { type: "FeatureCollection", features: [] };
    if (!map.getSource("trip")) map.addSource("trip", { type: "geojson", data: TRIP_EMPTY });
    if (!map.getSource("trip-ends")) map.addSource("trip-ends", { type: "geojson", data: TRIP_EMPTY });
    const tripBefore = map.getLayer("world-label") ? "world-label" : undefined;
    if (!map.getLayer("trip-route")) map.addLayer({ id: "trip-route", type: "line", source: "trip", filter: ["==", ["get", "off"], 0], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fbbf24", "line-width": 2.2, "line-opacity": 0.95 } }, tripBefore);
    if (!map.getLayer("trip-off")) map.addLayer({ id: "trip-off", type: "line", source: "trip", filter: ["==", ["get", "off"], 1], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fbbf24", "line-width": 2, "line-opacity": 0.9, "line-dasharray": [2, 1.6] } }, tripBefore);
    if (!map.getLayer("trip-end")) map.addLayer({ id: "trip-end", type: "circle", source: "trip-ends", paint: { "circle-radius": 6, "circle-color": ["match", ["get", "k"], "o", "#34d399", "d", "#f87171", "#ffffff"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } }, tripBefore);

    const tripState = { o: "", d: "", result: null };
    const pcBetween = (a, b) => { const A = worldByName.get(a), B = worldByName.get(b); return A && B ? Math.hypot(A[1] - B[1], A[2] - B[2]) * PC_POR_QUADRADO : 0; };
    let tripGraph = null;
    function buildTripGraph() {
      if (tripGraph) return tripGraph;
      const adj = new Map(), nodes = new Set();
      for (const r of D.routes || []) for (const s of r.stops) if (worldByName.has(s)) nodes.add(s);
      const add = (a, b, e) => { if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []); adj.get(a).push({ ...e, from: a, to: b }); adj.get(b).push({ ...e, from: b, to: a }); };
      for (const r of D.routes || []) { const m = MULT[r.c] || 1, st = r.stops.filter((s) => worldByName.has(s)); for (let i = 0; i < st.length - 1; i++) { const a = st[i], b = st[i + 1], pc = pcBetween(a, b); add(a, b, { route: r.n, pc, hours: pc * H_POR_PC * m, off: false }); } }
      tripGraph = { adj, nodes };
      return tripGraph;
    }
    function nearestNodes(world) {
      const w = worldByName.get(world); if (!w) return [];
      return [...buildTripGraph().nodes].map((n) => { const x = worldByName.get(n); return { n, pc: Math.hypot(w[1] - x[1], w[2] - x[2]) * PC_POR_QUADRADO }; }).sort((a, b) => a.pc - b.pc).slice(0, K_VIZINHOS);
    }
    function planTrip(origin, dest) {
      origin = String(origin || "").trim(); dest = String(dest || "").trim();
      if (!origin || !dest) return { err: "Informe origem e destino." };
      if (!worldByName.has(origin) || !worldByName.has(dest)) return { err: "Mundo não encontrado." };
      const straight = pcBetween(origin, dest);
      if (origin === dest) return { ok: true, hours: 0, pc: 0, straight: 0, legs: [], origin, dest, path: [origin] };
      const { adj, nodes } = buildTripGraph();
      const S = "\u0000S", T = "\u0000T", g = new Map();
      for (const [k, arr] of adj) g.set(k, arr.map((e) => ({ ...e })));
      const push = (a, b, e) => { if (!g.has(a)) g.set(a, []); g.get(a).push({ ...e, from: a, to: b }); };
      if (nodes.has(origin)) push(S, origin, { artificial: true, pc: 0, hours: 0, off: false }); else nearestNodes(origin).forEach((c) => push(S, c.n, { pc: c.pc, hours: c.pc * H_POR_PC * FORA_DE_ROTA, off: true }));
      if (nodes.has(dest)) push(dest, T, { artificial: true, pc: 0, hours: 0, off: false }); else nearestNodes(dest).forEach((c) => push(c.n, T, { pc: c.pc, hours: c.pc * H_POR_PC * FORA_DE_ROTA, off: true }));
      const dist = new Map([[S, 0]]), prev = new Map(), pq = [[0, S]];
      const popMin = () => { let bi = 0; for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[bi][0]) bi = i; const x = pq[bi]; pq[bi] = pq[pq.length - 1]; pq.pop(); return x; };
      while (pq.length) {
        const [du, u] = popMin();
        if (du > (dist.has(u) ? dist.get(u) : Infinity)) continue;
        if (u === T) break;
        for (const e of g.get(u) || []) { const nd = du + e.hours; if (!dist.has(e.to) || nd < dist.get(e.to)) { dist.set(e.to, nd); prev.set(e.to, e); pq.push([nd, e.to]); } }
      }
      if (!dist.has(T)) return { none: true, straight, origin, dest };
      const legs = []; let cur = T;
      while (cur !== S) { const e = prev.get(cur); if (!e) return { none: true, straight, origin, dest }; if (!e.artificial) legs.unshift(e); cur = e.from; }
      if (legs.length) { if (legs[0].from === S) legs[0].from = origin; if (legs[legs.length - 1].to === T) legs[legs.length - 1].to = dest; }
      const hours = legs.reduce((s, e) => s + e.hours, 0), pc = legs.reduce((s, e) => s + e.pc, 0);
      return { ok: true, hours, pc, straight, legs, origin, dest, path: legs.length ? [legs[0].from, ...legs.map((e) => e.to)] : [origin] };
    }
    const fmtDur = (h) => { let d = Math.floor(h / 24), r = Math.round(h - d * 24); if (r >= 24) { d++; r -= 24; } return d + "d " + r + "h"; };
    const fmtHrs = (h) => Math.round(h) + "h";
    const fmtPc = (pc) => Math.round(pc).toLocaleString("en-US");
    function tripResultHTML(res) {
      if (!res) return "";
      if (res.err) return `<p class="dim">${esc(res.err)}</p>`;
      if (res.none) return `<p class="dim">Sem rota conectada entre esses mundos.</p>`;
      const lines = []; let i = 0;
      while (i < res.legs.length) {
        const e = res.legs[i];
        if (e.off) { lines.push(`${esc(e.from)} -> ${esc(e.to)} (fora de rota, ${fmtPc(e.pc)} pc, ${fmtHrs(e.hours)})`); i++; continue; }
        let j = i, pc = 0, hrs = 0;
        while (j < res.legs.length && !res.legs[j].off && res.legs[j].route === e.route) { pc += res.legs[j].pc; hrs += res.legs[j].hours; j++; }
        const n = j - i;
        if (n === 1) lines.push(`${esc(e.from)} -> ${esc(e.to)} (${esc(e.route)}, ${fmtPc(pc)} pc, ${fmtHrs(hrs)})`);
        else lines.push(`${esc(e.route)}: ${esc(e.from)} -> ${esc(res.legs[j - 1].to)}, ${n} paradas, ${fmtHrs(hrs)}`);
        i = j;
      }
      return `<div class="trip-total"><b>${fmtDur(res.hours)}</b> · ${fmtPc(res.pc)} pc · linha reta: ${fmtPc(res.straight)} pc</div>` +
        (lines.length ? `<ul class="trip-legs">${lines.map((l) => `<li>${l}</li>`).join("")}</ul>` : "");
    }
    function drawTrip(res) {
      const lines = [], ends = [];
      if (res && res.ok) {
        for (const e of res.legs) { const a = worldByName.get(e.from), b = worldByName.get(e.to); if (!a || !b) continue; lines.push({ type: "Feature", properties: { off: e.off ? 1 : 0 }, geometry: { type: "LineString", coordinates: [GB.toLL(a[1], a[2]), GB.toLL(b[1], b[2])] } }); }
        const o = worldByName.get(res.origin), d = worldByName.get(res.dest);
        if (o) ends.push({ type: "Feature", properties: { k: "o" }, geometry: { type: "Point", coordinates: GB.toLL(o[1], o[2]) } });
        if (d && res.dest !== res.origin) ends.push({ type: "Feature", properties: { k: "d" }, geometry: { type: "Point", coordinates: GB.toLL(d[1], d[2]) } });
      }
      const s1 = map.getSource("trip"); if (s1) s1.setData({ type: "FeatureCollection", features: lines });
      const s2 = map.getSource("trip-ends"); if (s2) s2.setData({ type: "FeatureCollection", features: ends });
    }
    function clearTripPath() { drawTrip(null); }
    function renderTripOut() { const out = document.querySelector("#gb-win-trip .trip-out"); if (out) out.innerHTML = tripState.result ? tripResultHTML(tripState.result) : ""; }
    function runTrip() {
      const oEl = document.querySelector("#gb-win-trip .t-origin"), dEl = document.querySelector("#gb-win-trip .t-dest");
      tripState.o = oEl ? oEl.value.trim() : tripState.o; tripState.d = dEl ? dEl.value.trim() : tripState.d;
      const res = planTrip(tripState.o, tripState.d);
      tripState.result = res; drawTrip(res); renderTripOut();
      if (SESSION) emit({ t: "trip", o: tripState.o, d: tripState.d });
    }
    function applySharedTrip(t) {
      const o = t && t.o ? t.o : "", d = t && t.d ? t.d : "";
      tripState.o = o; tripState.d = d;
      const oEl = document.querySelector("#gb-win-trip .t-origin"), dEl = document.querySelector("#gb-win-trip .t-dest");
      if (oEl) oEl.value = o;
      if (dEl) dEl.value = d;
      if (o && d) { const res = planTrip(o, d); tripState.result = res; drawTrip(res); renderTripOut(); }
      else { tripState.result = null; clearTripPath(); renderTripOut(); }
    }
    function wireTripInput(input, ul, which) {
      const show = () => {
        const v = input.value.trim().toLowerCase(); if (!v) { ul.hidden = true; return; }
        const hits = (D.worlds || []).map((w) => w[0]).filter((n) => n.toLowerCase().includes(v));
        hits.sort((a, b) => (a.toLowerCase().startsWith(v) ? 0 : 1) - (b.toLowerCase().startsWith(v) ? 0 : 1) || a.length - b.length);
        const top = hits.slice(0, 8);
        if (!top.length) { ul.hidden = true; return; }
        ul.innerHTML = top.map((n) => `<li>${esc(n)}</li>`).join(""); ul.hidden = false;
        ul.querySelectorAll("li").forEach((li) => { li.onclick = () => { input.value = li.textContent; ul.hidden = true; tripState[which] = input.value; tripState.result = null; clearTripPath(); renderTripOut(); }; });
      };
      input.oninput = () => { tripState[which] = input.value; tripState.result = null; clearTripPath(); renderTripOut(); show(); };
      input.onfocus = show;
      input.onblur = () => setTimeout(() => { ul.hidden = true; }, 150);
      input.onkeydown = (e) => { if (e.key === "Enter") { const li = ul.querySelector("li"); if (li) li.click(); else runTrip(); } };
    }
    function setTripEnd(which, world) {
      if (which === "o") tripState.o = world; else tripState.d = world;
      const inp = document.querySelector(`#gb-win-trip .${which === "o" ? "t-origin" : "t-dest"}`); if (inp) inp.value = world;
      tripState.result = null; clearTripPath(); renderTripOut();
    }

    const sectorFaction = (name) => { const v = ST.sectors[name]; if (!v) return null; if (v.o) { const p = powerByName(v.o); if (p) return p; } return inferOwner(v.c); };
    // uma area pintavel e um SETOR ou, onde nao ha setor (ex.: todo o Espaco Hutt), a propria FAIXA da REGIAO
    const areaRef = (name) => (idx.has(name) ? { src: "sectors", i: idx.get(name) } : (regionIdx.has(name) ? { src: "regions", i: regionIdx.get(name) } : null));
    const applySectorVis = (name) => {
      const a = areaRef(name); if (!a) return;
      const v = ST.sectors[name]; if (!v) { map.removeFeatureState({ source: a.src, id: a.i }, "wc"); return; }
      const f = sectorFaction(name);
      if ((f && VIEW.hidF[f.id]) || VIEW.hidSec[name]) map.removeFeatureState({ source: a.src, id: a.i }, "wc");
      else map.setFeatureState({ source: a.src, id: a.i }, { wc: v.c });
    };
    const applySector = (name, c, o) => { if (!areaRef(name)) return; if (c) ST.sectors[name] = { c, o: o || "" }; else delete ST.sectors[name]; applySectorVis(name); };
    const applyAll = () => { for (const n of Object.keys(ST.sectors)) applySectorVis(n); };
    function applyFull(state) {
      Object.keys(ST.sectors).forEach((n) => applySector(n, null));
      ST = { sectors: (state && state.sectors) || {}, powers: (state && state.powers) || {}, notes: (state && state.notes) || {}, factions: Array.isArray(state && state.factions) ? state.factions : null, contours: Array.isArray(state && state.contours) ? state.contours : [], icons: Array.isArray(state && state.icons) ? state.icons : [] };
      for (const p of powers) { const c = ST.powers && ST.powers[p.id]; if (c && /^#[0-9a-f]{3,8}$/i.test(c)) p.colour = c; }
      if (Array.isArray(state && state.factions)) applyFactionList(state.factions);
      CONTOURS = Array.isArray(state && state.contours) ? state.contours.slice() : [];
      applyAll(); applyPowers(); drawNotes(); drawTerritories(); drawIcons(); applySharedTrip(state && state.trip); applyTitle(state && state.title);
    }

    // ---- faccoes: lista editavel + contornos
    function serializeFactions() { return powers.map((p) => ({ id: p.id, n: p.n, colour: p.colour, custom: !!p.custom, removed: !!p.removed })); }
    function syncFactions() { ST.factions = serializeFactions(); if (SESSION) emit({ t: "factions", list: ST.factions }); else save(); }
    function applyFactionList(list) {
      if (!Array.isArray(list)) return;
      const oldNames = new Map(powers.map((p) => [p.id, p.n]));
      const byId = new Map(list.map((f) => [f.id, f]));
      powers.forEach((p) => {
        const f = byId.get(p.id);
        if (f) { if (f.n) p.n = String(f.n).slice(0, 120); if (f.colour && /^#[0-9a-f]{3,8}$/i.test(f.colour)) p.colour = f.colour; p.removed = !!f.removed; p.custom = !!f.custom; }
        else p.removed = true;
      });
      for (const f of list) {
        if (!f || !f.id || powers.find((p) => p.id === f.id)) continue;
        const n = String(f.n || "Facção").slice(0, 120);
        const c = /^#[0-9a-f]{3,8}$/i.test(f.colour || "") ? f.colour : "#8899aa";
        powers.push({ id: String(f.id).slice(0, 120), n, colour: c, custom: true, removed: !!f.removed, _orig: c, _origN: n, rings: [], marks: [], seat: null, sectors: [] });
      }
      for (const p of powers) {
        const old = oldNames.get(p.id);
        if (old && (old !== p.n || p.removed)) { for (const v of Object.values(ST.sectors)) { if (v.o === old) v.o = p.removed ? "" : p.n; } }
      }
    }
    function rebuildOwnerSelects() {
      document.querySelectorAll("#gb-win-war .bo").forEach((s) => { s.innerHTML = ownerOpts(brush.o); });
      const so = document.querySelector("#gb-panel-body .gb-war .o");
      if (so) {
        if (GB.sel && GB.sel.kind === "sector") { const sec = D.sectors[GB.sel.i]; const cur = sec ? ST.sectors[sec.n] : null; so.innerHTML = ownerOpts(cur ? cur.o : ""); }
        else so.innerHTML = ownerOpts(so.value);
      }
    }
    // ---- legenda dos poderes: cada faccao com liga/desliga e a lista dos seus territorios (pintados + desenhados)
    function clearLegendAfter(h) {
      let n = h.nextElementSibling;
      while (n && n.tagName !== "H3") {
        const next = n.nextElementSibling;
        if (n.id === "gb-war-powers" || n.id === "gb-war-icons" || n.classList.contains("gb-key") || n.classList.contains("gb-fac") || n.tagName === "P") n.remove();
        n = next;
      }
    }
    function sectorsWithOwner(p) { return Object.keys(ST.sectors).filter((n) => { const f = sectorFaction(n); return !!f && f.id === p.id; }); }
    function ringCentroid(ring) { let x = 0, y = 0, k = 0; for (let i = 0; i + 1 < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; k++; } return k ? [x / k, y / k] : [0, 0]; }
    function zoomToRing(ring) {
      const c = ringCentroid(ring); let max = 0; for (let i = 0; i + 1 < ring.length; i += 2) max = Math.max(max, Math.abs(ring[i] - c[0]), Math.abs(ring[i + 1] - c[1]));
      const z = Math.max(2.5, Math.min(6.5, 4.6 - Math.log2(Math.max(0.6, max))));
      try { map.flyTo({ center: GB.toLL(c[0], c[1]), zoom: z, duration: 600 }); } catch (e) { /* */ }
    }
    function zoomToSector(name) {
      const i = idx.get(name);
      if (i != null) { const s = D.sectors[i]; try { map.flyTo({ center: GB.toLL(s.c[0], s.c[1]), zoom: Math.max(map.getZoom(), 4.2), duration: 600 }); } catch (e) { /* */ } return; }
      const ri = regionIdx.get(name);
      if (ri != null) { const g = D.regions[ri]; try { map.flyTo({ center: GB.toLL(g.c[0], g.c[1]), zoom: Math.max(map.getZoom(), 2.4), duration: 600 }); } catch (e) { /* */ } }
    }
    function rebuildPowersLegend() {
      const box = document.getElementById("gb-layers"); if (!box) return;
      const h = [...box.querySelectorAll("h3")].find((x) => /poderes|powers/i.test(x.textContent)); if (!h) return;
      h.textContent = "Os poderes, " + dateLabel();
      clearLegendAfter(h);
      const wrap = document.createElement("div"); wrap.id = "gb-war-powers";
      powers.filter((p) => !p.removed).forEach((p) => {
        const cts = CONTOURS.filter((c) => c.factionId === p.id);
        const sects = sectorsWithOwner(p);
        const total = cts.length + sects.length;
        const row = document.createElement("div"); row.className = "gb-fac";
        const head = document.createElement("div"); head.className = "gb-fac-h";
        head.innerHTML = `<input type="checkbox" class="gb-fac-cb" data-fid="${esc(p.id)}"${VIEW.hidF[p.id] ? "" : " checked"} title="Mostrar/esconder esta facção">` +
          `<button type="button" class="gb-fac-x" data-fid="${esc(p.id)}" aria-label="Abrir territórios">${VIEW.exp[p.id] ? "▾" : "▸"}</button>` +
          `<i style="background:${p.colour}"></i><span class="gb-fac-n">${esc(p.n)}</span><span class="dim">${total}</span>`;
        row.appendChild(head);
        if (VIEW.exp[p.id]) {
          const tl = document.createElement("div"); tl.className = "gb-terr";
          sects.forEach((sn) => {
            const tr = document.createElement("div"); tr.className = "gb-terr-row";
            tr.innerHTML = `<input type="checkbox" class="gb-terr-cb" data-sec="${esc(sn)}"${VIEW.hidSec[sn] ? "" : " checked"}>` +
              `<button type="button" class="gb-terr-go" data-sec="${esc(sn)}">${esc(sn)}</button><span class="dim">setor</span>`;
            tl.appendChild(tr);
          });
          cts.forEach((c, i) => {
            const tr = document.createElement("div"); tr.className = "gb-terr-row";
            tr.innerHTML = `<input type="checkbox" class="gb-terr-cb" data-ct="${esc(c.id)}"${VIEW.hidCt[c.id] ? "" : " checked"}>` +
              `<button type="button" class="gb-terr-go" data-ct="${esc(c.id)}">${esc(c.name || ("Território " + (i + 1)))}</button><span class="dim">desenhado</span>`;
            tl.appendChild(tr);
          });
          if (!total) tl.innerHTML = `<p class="dim">Sem territórios ainda.</p>`;
          row.appendChild(tl);
        }
        wrap.appendChild(row);
      });
      if (!wrap.childElementCount) { const p = document.createElement("p"); p.className = "dim"; p.textContent = "Nenhuma facção."; wrap.appendChild(p); }
      h.after(wrap);
      const iw = document.createElement("div"); iw.id = "gb-war-icons";
      iw.innerHTML = `<h3>Ícones inseridos</h3>` +
        `<label class="gb-key"><input type="checkbox" data-ik="power"${VIEW.hidIcon.power ? "" : " checked"}> <i class="gb-ic">${STAR_SVG}</i> Centro de Poder</label>` +
        `<label class="gb-key"><input type="checkbox" data-ik="conflict"${VIEW.hidIcon.conflict ? "" : " checked"}> <i class="gb-ic">${CONFLICT_SVG}</i> Pontos de conflito</label>`;
      wrap.after(iw);
      // a legenda e reconstruida: liga os eventos
      wrap.querySelectorAll(".gb-fac-x").forEach((b) => { b.onclick = () => { VIEW.exp[b.dataset.fid] = !VIEW.exp[b.dataset.fid]; saveView(); rebuildPowersLegend(); }; });
      wrap.querySelectorAll(".gb-fac-cb").forEach((cb) => { cb.onchange = () => { VIEW.hidF[cb.dataset.fid] = !cb.checked; saveView(); applyFactionVis(); }; });
      wrap.querySelectorAll(".gb-terr-cb").forEach((cb) => { cb.onchange = () => { if (cb.dataset.sec) VIEW.hidSec[cb.dataset.sec] = !cb.checked; else VIEW.hidCt[cb.dataset.ct] = !cb.checked; saveView(); applyFactionVis(); }; });
      wrap.querySelectorAll(".gb-terr-go").forEach((b) => { b.onclick = () => { if (b.dataset.sec) zoomToSector(b.dataset.sec); else { const c = CONTOURS.find((x) => x.id === b.dataset.ct); if (c) zoomToRing(c.ring); } }; });
      iw.querySelectorAll("input[data-ik]").forEach((cb) => { cb.onchange = () => { VIEW.hidIcon[cb.dataset.ik] = !cb.checked; saveView(); applyFactionVis(); }; });
    }
    function updateLegendState() {
      document.querySelectorAll("#gb-war-powers .gb-fac-cb").forEach((cb) => { cb.checked = !VIEW.hidF[cb.dataset.fid]; });
      document.querySelectorAll("#gb-war-powers .gb-terr-cb").forEach((cb) => { cb.checked = !(cb.dataset.sec ? VIEW.hidSec[cb.dataset.sec] : VIEW.hidCt[cb.dataset.ct]); });
      document.querySelectorAll("#gb-war-icons input[data-ik]").forEach((cb) => { cb.checked = !VIEW.hidIcon[cb.dataset.ik]; });
    }
    // visibilidade por faccao/territorio: filtra as camadas do mapa que pertencem a cada um
    function applyFactionVis() {
      const vis = powers.filter((p) => !p.removed && !VIEW.hidF[p.id]);
      const idxs = vis.map((p) => powers.indexOf(p)), names = vis.map((p) => p.n), fids = vis.map((p) => p.id);
      const hidCt = Object.keys(VIEW.hidCt).filter((k) => VIEW.hidCt[k]);
      const set = (id, f) => { if (map.getLayer(id)) map.setFilter(id, f); };
      set("power-fill", ["all", ["==", ["get", "big"], 0], ["in", ["get", "i"], ["literal", idxs]]]);
      set("power-line", ["in", ["get", "i"], ["literal", idxs]]);
      set("power-label", ["in", ["get", "i"], ["literal", idxs]]);
      set("mark-ring", ["in", ["get", "pw"], ["literal", names]]);
      set("seat-icon", ["in", ["get", "pw"], ["literal", names]]);
      const terr = ["all", ["in", ["get", "factionId"], ["literal", fids]]];
      if (hidCt.length) terr.push(["!", ["in", ["get", "id"], ["literal", hidCt]]]);
      set("warterr-fill", terr); set("warterr-line", terr);
      for (const n of Object.keys(ST.sectors)) applySectorVis(n);
      drawIcons(); updateLegendState();
    }
    // ---- liga "Os poderes" (Camadas, seção Era) à pintura de guerra e aos territórios desenhados.
    // É a chave-mestra dos poderes: sem ela, some também a pintura dos setores e os contornos desenhados,
    // para a seção "Os poderes" da Camadas e a lista de facções não ficarem soltas uma da outra.
    function eraPowersOn() {
      const cb = document.querySelector('#gb-layers input[data-k="era"]');
      if (cb) return cb.checked;
      return !(window.GB && window.GB.ON && window.GB.ON.era === false);
    }
    function applyWarVis() {
      const v = showDomains && eraPowersOn() ? "visible" : "none";
      for (const id of ["war-fill", "war-region-fill", "warterr-fill", "warterr-line"]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v);
      markPowersOff();
    }
    // avisa, na própria lista, quando a chave-mestra está desligada (para o jogador saber por que sumiu)
    function markPowersOff() {
      const w = document.getElementById("gb-war-powers"); if (!w) return;
      const off = !eraPowersOn();
      w.style.opacity = off ? ".5" : "";
      w.title = off ? 'Desligado: marque "Os poderes" em Era (Camadas) para ver e editar os domínios.' : "";
    }

    // ---- cor dos poderes (preenchimento, rotulos, marcas e legenda)
    function applyPowers() {
      const upd = (src, keep, set) => { const s = map.getSource(src); if (!s) return; const d = JSON.parse(JSON.stringify(s.serialize().data)); if (Array.isArray(d.features)) d.features = d.features.filter(keep).map(set); s.setData(d); };
      const pAt = (i) => powers[i];
      const byOrig = (name) => powers.find((p) => p._origN === name || p.n === name);
      upd("powers", (f) => { const p = pAt(f.properties.i); return !!p && !p.removed; }, (f) => { f.properties.c = pAt(f.properties.i).colour; return f; });
      upd("powerLabels", (f) => { const p = pAt(f.properties.i); return !!p && !p.removed; }, (f) => { const p = pAt(f.properties.i); f.properties.c = p.colour; f.properties.n = p.n.toUpperCase(); return f; });
      upd("marks", (f) => { const p = byOrig(f.properties.pw); return !!p && !p.removed; }, (f) => { const p = byOrig(f.properties.pw); if (p) f.properties.c = p.colour; return f; });
      upd("seats", (f) => { const p = byOrig(f.properties.pw); return !!p && !p.removed; }, (f) => f);
      for (const n of Object.keys(ST.sectors)) { const v = ST.sectors[n]; if (!v || !v.o) continue; const p = powerByName(v.o); if (p) v.c = p.colour; }
      rebuildPowersLegend(); renderFactions(); rebuildOwnerSelects(); drawTerritories(); applyFactionVis(); refreshWarTexts();
    }

    // ---- acoes do jogo: aplicam localmente e, em sessao, enviam ao servidor
    const emit = (op) => { if (net.ws && net.ws.readyState === 1) { try { net.ws.send(JSON.stringify(op)); } catch (e) { /* */ } } };
    const setSector = (name, c, o) => {
      if (c && !o) { const p = inferOwner(c); if (p) o = p.n; }   // pintou com a cor de uma faccao -> o setor passa a ser dela
      applySector(name, c, o);
      if (SESSION) emit({ t: "paint", sector: name, c: c || null, o: o || "" }); else save();
      refreshWarTexts(); renderFactions();
    };
    const setPower = (id, c) => { const p = powers.find((q) => q.id === id); if (!p) return; p.colour = c || p._orig || p.colour; if (c) ST.powers[id] = p.colour; else delete ST.powers[id]; applyPowers(); syncFactions(); };
    const setNote = (world, text, by) => {
      const t = String(text == null ? "" : text).slice(0, 2000).trim(), who = String(by || "Jogador").slice(0, 120) || "Jogador";
      if (t) ST.notes[world] = { text: t, by: who, at: Date.now() }; else delete ST.notes[world];
      drawNotes();
      if (SESSION) emit({ t: "note", world, text: t, by: who }); else save();
    };
    const clearWar = () => { Object.keys(ST.sectors).forEach((n) => applySector(n, null)); ST.powers = {}; powers.forEach((p) => { if (!p.custom) p.colour = p._orig; }); applyPowers(); drawNotes(); if (SESSION) { emit({ t: "clear" }); syncFactions(); } else save(); };
    const replaceWar = (state) => {
      Object.keys(ST.sectors).forEach((n) => applySector(n, null));
      ST = { sectors: (state && state.sectors) || {}, powers: (state && state.powers) || {}, notes: (state && state.notes) || {}, factions: Array.isArray(state && state.factions) ? state.factions : null, contours: Array.isArray(state && state.contours) ? state.contours : [], icons: Array.isArray(state && state.icons) ? state.icons : [] };
      for (const p of powers) { const c = ST.powers && ST.powers[p.id]; if (c && /^#[0-9a-f]{3,8}$/i.test(c)) p.colour = c; }
      if (Array.isArray(state && state.factions)) applyFactionList(state.factions);
      CONTOURS = Array.isArray(state && state.contours) ? state.contours.slice() : [];
      applyAll(); applyPowers(); drawNotes(); drawTerritories(); drawIcons();
      if (SESSION) emit({ t: "replace", state: { ...ST, factions: serializeFactions(), contours: CONTOURS } }); else save();
    };
    function applyOp(op) {
      if (!op) return;
      if (op.t === "paint") { applySector(op.sector, op.c, op.o); renderFactions(); }
      else if (op.t === "power") { const p = powers.find((q) => q.id === op.id); if (p) p.colour = op.c || p._orig || p.colour; if (op.c) ST.powers[op.id] = op.c; else delete ST.powers[op.id]; applyPowers(); }
      else if (op.t === "note") {
        const t = String(op.text == null ? "" : op.text).slice(0, 2000).trim();
        if (t) ST.notes[op.world] = { text: t, by: op.by || "Jogador", at: Number(op.at) || Date.now() }; else delete ST.notes[op.world];
        drawNotes();
      }
      else if (op.t === "trip") applySharedTrip(op);
      else if (op.t === "title") applyTitle(op.title || op.sub ? { t: op.title, s: op.sub } : null);
      else if (op.t === "clear") { Object.keys(ST.sectors).forEach((n) => applySector(n, null)); ST.powers = {}; powers.forEach((p) => { if (!p.custom) p.colour = p._orig; }); applyPowers(); }
      else if (op.t === "factions") { applyFactionList(op.list); applyPowers(); }
      else if (op.t === "contourAdd") { if (op.contour) { const ci = CONTOURS.findIndex((c) => c.id === op.contour.id); if (ci >= 0) CONTOURS[ci] = op.contour; else CONTOURS.push(op.contour); } ST.contours = CONTOURS; drawTerritories(); renderFactions(); rebuildPowersLegend(); }
      else if (op.t === "contourDel") { CONTOURS = CONTOURS.filter((c) => c.id !== op.id); ST.contours = CONTOURS; drawTerritories(); renderFactions(); rebuildPowersLegend(); }
      else if (op.t === "iconAdd") { ST.icons = ST.icons || []; if (op.icon) { const i = ST.icons.findIndex((x) => x.id === op.icon.id); if (i >= 0) ST.icons[i] = op.icon; else ST.icons.push(op.icon); } drawIcons(); renderIcons(); }
      else if (op.t === "iconDel") { ST.icons = (ST.icons || []).filter((x) => x.id !== op.id); drawIcons(); renderIcons(); }
      else if (op.t === "replace") applyFull(op.state);
      refreshWarTexts();
    }

    // ---- sessao: status, presenca, conecta/reconecta
    function status(t) { net.status = t; const el = document.querySelector("#gb-win-session .s-status"); if (el) el.textContent = t; }
    function renderPlayers() { const el = document.querySelector("#gb-win-session .s-players"); if (el) el.textContent = net.players.length ? "Na sessão: " + net.players.join(", ") : ""; }
    function renderDurable() {
      const el = document.querySelector("#gb-win-session .s-durable"); if (!el) return;
      const d = SESSION ? net.durable : null;
      el.textContent = d ? d.text : "";
      el.className = "s-durable" + (d ? " " + d.cls : "");
    }
    async function checkDurable() {
      try {
        const r = await fetch(SRV + "/api/health");
        const j = await r.json();
        net.durable = j && j.redis
          ? { text: "Sala salva no servidor", cls: "s-ok" }
          : { text: "Atenção: servidor sem banco; a sala pode ser perdida se o servidor reiniciar. Use Exportar para backup.", cls: "s-warn" };
      } catch (e) {
        net.durable = { text: "Não foi possível verificar a durabilidade da sala.", cls: "s-ok" };
      }
      renderDurable();
    }
    function refreshSessionBox() {
      const box = document.querySelector("#gb-win-session"); if (!box) return;
      const locked = SESSION || net.want;
      const codeEl = box.querySelector(".s-code"); if (codeEl) { codeEl.value = net.room || ""; codeEl.disabled = locked; }
      const nameEl = box.querySelector(".s-name"); if (nameEl) nameEl.disabled = locked;
      const bj = box.querySelector(".s-join"), bc = box.querySelector(".s-create"); if (bj) bj.disabled = locked; if (bc) bc.disabled = locked;
      const lv = box.querySelector(".s-leave"); if (lv) lv.hidden = !locked;
      const lk = box.querySelector(".s-link"); if (lk) lk.hidden = !SESSION;
      const rm = box.querySelector(".s-room"); if (rm) rm.hidden = !SESSION;
      const rc = box.querySelector(".s-room-code"); if (rc) rc.textContent = SESSION ? (net.room || "") : "";
      const ht = box.querySelector(".s-hint"); if (ht) ht.hidden = !SESSION;
      renderPlayers();
      renderDurable();
    }
    function connectRoom(code, name, auto) {
      code = String(code || "").trim().toUpperCase();
      if (!code) return status("Informe o código da sala.");
      net.name = String(name || "Jogador").trim().slice(0, 24) || "Jogador";
      try { localStorage.setItem(NAME_KEY, net.name); } catch (e) { /* */ }
      net.room = code; net.want = true; net.retry = 0; net.err = ""; net.auto = !!auto; refreshSessionBox(); openSocket();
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
          saveLastRoom(net.room, net.name, m.era || era);
          applyFull(m.state);
          status(net.auto ? "Reconectado na sala " + net.room : "Na sessão " + net.room);
          net.auto = false;
          refreshSessionBox();
          checkDurable();
        } else if (m.t === "op") applyOp(m.op);
        else if (m.t === "state") applyFull(m.state);
        else if (m.t === "presence") { net.players = m.players || []; renderPlayers(); }
        else if (m.t === "error") { net.err = m.m || "Erro na sessão."; if (/nao encontrada|não encontrada/i.test(net.err)) { clearLastRoom(); net.auto = false; } status(net.err); net.want = false; }
      };
      ws.onclose = () => {
        net.on = false; net.ws = null;
        if (net.want) { const d = Math.min(8000, 800 * Math.pow(2, net.retry++)); status("Reconectando…"); setTimeout(openSocket, d); }
        else { SESSION = false; status(net.err || (net.room ? "Fora da sessão." : "")); net.err = ""; refreshSessionBox(); }
      };
      ws.onerror = () => { /* onclose cuida */ };
    }
    function leaveRoom() {
      net.want = false; SESSION = false; net.on = false; clearLastRoom();
      if (net.ws) { try { net.ws.close(); } catch (e) { /* */ } }
      net.ws = null; net.room = null; net.players = []; net.durable = null; status(""); refreshSessionBox();
    }
    async function createRoom(name) {
      status("Criando sessão…");
      try {
        const r = await fetch(SRV + "/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ era }) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        if (!j || !j.code) throw new Error("sem código");
        const codeEl = document.querySelector("#gb-win-session .s-code"); if (codeEl) codeEl.value = j.code;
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
    const ownerOpts = (sel) => `<option value="">(sem dono / cor livre)</option>` + powers.filter((p) => !p.removed).map((p) => `<option value="${esc(p.n)}"${sel === p.n ? " selected" : ""}>${esc(p.n)}</option>`).join("");
    function injectSector() {
      const body = document.getElementById("gb-panel-body"); if (!body || !GB.sel || GB.sel.kind !== "sector" || body.querySelector(".gb-war")) return;
      const s = D.sectors[GB.sel.i], cur = ST.sectors[s.n] || {}, div = document.createElement("div"); div.className = "gb-war";
      const shown = cur.o || (inferOwner(cur.c) || {}).n || "";
      div.innerHTML = `<h3>Domínio: dono do setor</h3><div class="row"><select class="o">${ownerOpts(shown)}</select><input type="color" class="c" value="${cur.c || "#3b82f6"}"></div>
        <button class="ok">Aplicar</button><button class="rm">Remover cor</button><p class="dim ctl">${cur.c ? "Dono atual na guerra: " + esc(shown || "cor livre") : "Sem cor de guerra neste setor."}</p>`;
      body.appendChild(div);
      const o = div.querySelector(".o"), c = div.querySelector(".c");
      o.onchange = () => { const p = powerByName(o.value); if (p) c.value = p.colour; };
      div.querySelector(".ok").onclick = () => { setSector(s.n, c.value, o.value); };
      div.querySelector(".rm").onclick = () => { setSector(s.n, null); };
    }
    function fmtDate(at) { const d = new Date(Number(at) || 0); if (!Number.isFinite(d.getTime())) return "-"; return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0"); }
    function injectWorld() {
      const body = document.getElementById("gb-panel-body"); if (!body || !GB.sel || GB.sel.kind !== "world" || body.querySelector(".gb-war")) return;
      const w = D.worlds[GB.sel.i]; if (!w) return;
      const world = w[0], cur = ST.notes[world] || {}, div = document.createElement("div"); div.className = "gb-war";
      const meta = cur.at ? "editado por " + esc(cur.by || "?") + " em " + fmtDate(cur.at) : "Sem nota.";
      div.innerHTML = `<h3>Notas da campanha</h3><textarea class="nt" maxlength="2000" placeholder="Nota sobre ${esc(world)}…"></textarea><div class="row"><button class="ok">Salvar</button><span class="dim meta">${meta}</span></div>
        <div class="row"><button class="to">Definir como origem</button><button class="td">Definir como destino</button></div>
        <h3>Marcadores</h3><div class="row"><button class="ic-c">＋ Ponto de conflito</button><button class="ic-p">＋ Centro de Poder</button></div>
        <div class="ic-here"></div>`;
      body.appendChild(div);
      const ta = div.querySelector(".nt"); ta.value = cur.text || "";
      div.querySelector(".to").onclick = () => setTripEnd("o", world);
      div.querySelector(".td").onclick = () => setTripEnd("d", world);
      // marcadores colocados na posicao exata deste planeta (1 clique), compartilhados na sessao
      const hasIconAt = (k) => (ST.icons || []).some((it) => it.k === k && iconAtPlanet(it, w));
      const icC = div.querySelector(".ic-c"), icP = div.querySelector(".ic-p");
      const refreshIc = () => { icC.disabled = hasIconAt("conflict"); icP.disabled = hasIconAt("power"); };
      icC.onclick = () => { addIcon("conflict", w[1], w[2], w[0]); refreshIc(); };
      icP.onclick = () => { addIcon("power", w[1], w[2], w[0]); refreshIc(); };
      refreshIc();
      refreshPlanetIcons();
      div.querySelector(".ok").onclick = () => {
        setNote(world, ta.value, net.name || "Jogador");
        const now = ST.notes[world];
        div.querySelector(".meta").textContent = now ? "editado por " + (net.name || "Jogador") + " em " + fmtDate(now.at) : "Sem nota.";
      };
    }
    // marcadores deste planeta listados no proprio painel do planeta (renomear / remover sem ir em Dominios)
    function refreshPlanetIcons() {
      const body = document.getElementById("gb-panel-body"); if (!body) return;
      const box = body.querySelector(".ic-here"); if (!box) return;
      if (!GB.sel || GB.sel.kind !== "world") { box.innerHTML = ""; return; }
      const w = D.worlds[GB.sel.i]; if (!w) { box.innerHTML = ""; return; }
      const here = (ST.icons || []).filter((it) => iconAtPlanet(it, w));
      box.innerHTML = here.length ? here.map((it) => `<div class="ic-row"><span>${it.k === "power" ? STAR_SVG : CONFLICT_SVG}</span><button type="button" class="ic-n" data-id="${esc(it.id)}" title="Renomear">${esc(iconTitle(it))}</button><button type="button" class="ic-del" data-id="${esc(it.id)}">remover</button></div>`).join("") : "";
      box.querySelectorAll("button.ic-n").forEach((b) => { b.onclick = () => { const it = (ST.icons || []).find((x) => x.id === b.dataset.id); const name = prompt("Nome do marcador:", it && it.name ? it.name : ""); if (name != null) renameIcon(b.dataset.id, name); }; });
      box.querySelectorAll("button.ic-del").forEach((b) => { b.onclick = () => removeIcon(b.dataset.id); });
      const c = body.querySelector(".ic-c"), p = body.querySelector(".ic-p");
      const has = (k) => (ST.icons || []).some((it) => it.k === k && iconAtPlanet(it, w));
      if (c) c.disabled = has("conflict"); if (p) p.disabled = has("power");
    }
    const pb = document.getElementById("gb-panel-body"); if (pb) new MutationObserver(() => { injectSector(); injectWorld(); refreshWarTexts(); }).observe(pb, { childList: true });

// ---- janelas flutuantes: uma por assunto (Camadas continua sendo o painel do mapa)
    const brush = { on: false, o: "", c: "#3b82f6" };
    let ZTOP = 20;
    function makeWin(id, label) {
      let el = document.getElementById("gb-win-" + id);
      if (!el) {
        el = document.createElement("aside"); el.id = "gb-win-" + id; el.className = "gb-win"; el.hidden = true;
        el.innerHTML = `<div class="gb-win-h"><b>${esc(label)}</b><button class="gb-win-x" aria-label="Fechar">&times;</button></div><div class="gb-win-b gb-war"></div>`;
        document.body.appendChild(el);
        el.querySelector(".gb-win-x").onclick = () => { el.hidden = true; syncWinBtns(); };
        const h = el.querySelector(".gb-win-h"); let drag = null;
        h.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) return; const r = el.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; try { h.setPointerCapture(e.pointerId); } catch (err) { /* */ } el.style.zIndex = ++ZTOP; });
        h.addEventListener("pointermove", (e) => { if (!drag) return; el.style.left = Math.max(0, e.clientX - drag.dx) + "px"; el.style.top = Math.max(0, e.clientY - drag.dy) + "px"; el.style.right = "auto"; });
        const end = () => { drag = null; };
        h.addEventListener("pointerup", end); h.addEventListener("pointercancel", end);
      }
      return el.querySelector(".gb-win-b");
    }
    function showWin(id) {
      const el = document.getElementById("gb-win-" + id); if (!el) return;
      el.hidden = false; el.style.zIndex = ++ZTOP;
      if (!el.dataset.pos) { const n = document.querySelectorAll(".gb-win:not([hidden])").length - 1; el.style.top = (62 + n * 26) + "px"; el.style.right = (10 + n * 26) + "px"; el.dataset.pos = "1"; }
      syncWinBtns();
    }
    function toggleWin(id) { const el = document.getElementById("gb-win-" + id); if (!el) return; if (el.hidden) showWin(id); else { el.hidden = true; syncWinBtns(); } }
    function syncWinBtns() { document.querySelectorAll("#gb-warbtns .gb-wbtn").forEach((b) => { const el = document.getElementById("gb-win-" + b.dataset.win); b.setAttribute("aria-pressed", String(!!el && !el.hidden)); }); }
    function buildWinButtons() {
      if (document.getElementById("gb-warbtns")) return;
      const box = document.createElement("div"); box.id = "gb-warbtns";
      [["factions", "Facções"], ["war", "Domínios"], ["trip", "Viagem"], ["session", "Sessão"], ["title", "Título e Ano"]].forEach(([id, label]) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "gb-wbtn"; b.dataset.win = id; b.textContent = label; b.onclick = () => toggleWin(id); box.appendChild(b);
      });
      const btn = document.getElementById("gb-layers-btn"); if (btn && btn.parentNode) btn.parentNode.insertBefore(box, btn.nextSibling); else document.body.appendChild(box);
      syncWinBtns();
    }
    // ---- faccoes: CRUD + desenho livre de contornos
    let drawFaction = null, drawing = false, drawPts = [], drawLast = null;
    function renameFaction(p, name) {
      const n = String(name || "").trim().slice(0, 120) || p.n;
      if (n === p.n) return;
      const old = p.n; p.n = n; p._origN = p._origN || old;
      if (brush.o === old) brush.o = n;
      for (const v of Object.values(ST.sectors)) if (v.o === old) v.o = n;
      applyPowers(); syncFactions();
    }
    function removeFaction(p) {
      if (!confirm("Remover a facção " + p.n + "? O território dela some do mapa.")) return;
      p.removed = true;
      if (brush.o === p.n) brush.o = "";
      for (const v of Object.values(ST.sectors)) if (v.o === p.n) v.o = "";
      if (drawFaction === p.id) stopDraw();
      applyPowers(); syncFactions();
    }
    function addFaction() {
      const n = String(prompt("Nome da nova facção:") || "").trim();
      if (!n) return;
      const id = "f-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5);
      const palette = ["#e11d48", "#2563eb", "#16a34a", "#9333ea", "#f59e0b", "#0d9488", "#db2777", "#65a30d"];
      const c = palette[Math.floor(Math.random() * palette.length)];
      powers.push({ id, n: n.slice(0, 120), colour: c, custom: true, removed: false, _orig: c, _origN: n.slice(0, 120), rings: [], marks: [], seat: null, sectors: [] });
      applyPowers(); syncFactions();
    }
    function removeContour(id) {
      if (!confirm("Remover este território?")) return;
      CONTOURS = CONTOURS.filter((c) => c.id !== id); ST.contours = CONTOURS; drawTerritories();
      if (SESSION) emit({ t: "contourDel", id }); else save();
      renderFactions(); rebuildPowersLegend();
    }
    function showDrawHint(fid) {
      hideDrawHint();
      const p = powers.find((x) => x.id === fid);
      const d = document.createElement("div"); d.id = "gb-draw-hint";
      d.innerHTML = `<span>Desenhando território de <b>${esc(p ? p.n : "?")}</b> — arraste no mapa; solte para fechar.</span><button type="button">Cancelar</button>`;
      d.querySelector("button").onclick = () => stopDraw();
      document.body.appendChild(d);
    }
    function hideDrawHint() { const d = document.getElementById("gb-draw-hint"); if (d) d.remove(); }
    function startDraw(fid) {
      if (drawFaction === fid) return stopDraw();
      if (iconMode) setIconMode(null);
      if (brush.on) { brush.on = false; const cb = document.querySelector("#gb-win-war .brush"); if (cb) cb.checked = false; }
      drawFaction = fid; drawing = false; drawPts = []; drawLast = null;
      try { map.dragPan.disable(); } catch (e) { /* */ }
      map.getCanvas().style.cursor = "crosshair";
      showDrawHint(fid); renderFactions();
    }
    function stopDraw() {
      drawFaction = null; drawing = false; drawPts = []; drawLast = null;
      try { map.dragPan.enable(); } catch (e) { /* */ }
      map.getCanvas().style.cursor = "";
      const s = map.getSource("warterr-draft"); if (s) s.setData(TERR_EMPTY);
      hideDrawHint(); renderFactions();
    }
    function simplifyRing(flat) {
      const pts = []; for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
      if (pts.length < 3) return flat.slice();
      const d2 = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; if (!L) return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L; t = Math.max(0, Math.min(1, t)); const x = a[0] + t * dx, y = a[1] + t * dy; return (p[0] - x) ** 2 + (p[1] - y) ** 2; };
      const rdp = (arr, eps) => { if (arr.length < 3) return arr; const a = arr[0], b = arr[arr.length - 1]; let k = -1, mx = 0; for (let i = 1; i < arr.length - 1; i++) { const d = d2(arr[i], a, b); if (d > mx) { mx = d; k = i; } } if (mx > eps * eps) { const l = rdp(arr.slice(0, k + 1), eps), r = rdp(arr.slice(k), eps); return l.slice(0, -1).concat(r); } return [a, b]; };
      const out = rdp(pts, 0.015);
      const flatOut = []; for (const [x, y] of out) flatOut.push(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
      return flatOut;
    }
    function worldsInRing(ring) {
      const cs = ringCentroid(ring), out = [];
      for (let i = 0; i < D.worlds.length; i++) { const w = D.worlds[i]; if (!inRing(w[1], w[2], ring)) continue; out.push({ i, n: w[0], rank: w[4], d: Math.hypot(w[1] - cs[0], w[2] - cs[1]) }); }
      out.sort((a, b) => a.rank - b.rank || a.d - b.d || a.n.localeCompare(b.n));
      return out.slice(0, 16);
    }
    let namerEl = null;
    function openNamer(fid, ring) {
      closeNamer();
      const p = powers.find((x) => x.id === fid), cands = worldsInRing(ring);
      const s = map.getSource("warcand");
      if (s) s.setData({ type: "FeatureCollection", features: cands.map((c) => ({ type: "Feature", properties: { n: c.n }, geometry: { type: "Point", coordinates: GB.toLL(D.worlds[c.i][1], D.worlds[c.i][2]) } })) });
      const d = document.createElement("div"); d.id = "gb-namer";
      d.innerHTML = `<span>Território de <b>${esc(p ? p.n : "?")}</b> — escolha o planeta de referência:</span>`
        + `<div class="gb-namer-list">${cands.map((c) => `<button type="button" data-n="${esc(c.n)}">${esc(c.n)}</button>`).join("") || `<span class="dim">Nenhum planeta dentro da área.</span>`}</div>`
        + `<div class="row"><button type="button" class="gb-namer-none">Sem nome</button><button type="button" class="gb-namer-cancel">Cancelar</button></div>`;
      document.body.appendChild(d); namerEl = d;
      d.querySelectorAll("[data-n]").forEach((b) => { b.onclick = () => { commitContour(fid, ring, b.dataset.n); closeNamer(); }; });
      d.querySelector(".gb-namer-none").onclick = () => { commitContour(fid, ring, ""); closeNamer(); };
      d.querySelector(".gb-namer-cancel").onclick = () => closeNamer();
    }
    function closeNamer() { const s = map.getSource("warcand"); if (s) s.setData(TERR_EMPTY); if (namerEl) { namerEl.remove(); namerEl = null; } }
    function commitContour(fid, ring, name) {
      const c = { id: "ct-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6), factionId: fid, ring, name: name || "" };
      CONTOURS.push(c); ST.contours = CONTOURS; drawTerritories(); renderFactions(); rebuildPowersLegend();
      if (SESSION) emit({ t: "contourAdd", contour: c }); else save();
    }
    function renameContour(id, name) {
      const c = CONTOURS.find((x) => x.id === id); if (!c) return;
      c.name = String(name || "").trim().slice(0, 120); ST.contours = CONTOURS;
      renderFactions(); rebuildPowersLegend();
      if (SESSION) emit({ t: "contourAdd", contour: c }); else save();
    }
    function finishDraw() {
      const fid = drawFaction;
      if (!fid || drawPts.length < 6) { stopDraw(); return; }
      const ring = simplifyRing(drawPts.slice());
      if (ring.length < 6) { stopDraw(); return; }
      stopDraw();
      openNamer(fid, ring);
    }
    // ---- icones: ponto de conflito (anel) e Centro de Poder (estrela)
    let iconMode = null;
    function iconLabel(k) { return k === "power" ? "Centro de Poder" : "Ponto de conflito"; }
    // cada marcador e de um PLANETA (nome guardado; nos antigos, achado pelas coordenadas) e a FACCAO
    // e o dono do dominio daquele planeta (setor pintado, senao a regiao, senao o dono original da era)
    const worldOfIcon = (it) => { if (!it) return null; if (it.world && worldByName.has(it.world)) return worldByName.get(it.world); for (const w of D.worlds) if (Math.abs(w[1] - it.x) < 0.001 && Math.abs(w[2] - it.y) < 0.001) return w; return null; };
    const iconPlanet = (it) => { const w = worldOfIcon(it); return w ? w[0] : ""; };
    const regionName = (r) => String(r || "").replace(/\s*Territories$/, "");
    // faccao de um marcador = mesma prioridade que o painel do planeta mostra:
    // 1) territorio DESENHADO sobre o planeta (o desenho manda)  2) setor pintado  3) regiao pintada  4) dono original da era
    const paintOwner = (name) => { if (!name) return null; const v = ST.sectors[name]; if (!v) return null; if (v.o) { const p = powerByName(v.o); if (p && !p.removed) return p; } return inferOwner(v.c) || null; };
    const baseOwner = (name) => { if (!name) return null; return powers.find((p) => !p.removed && Array.isArray(p.sectors) && p.sectors.includes(name)) || null; };
    const iconFaction = (it) => {
      const w = worldOfIcon(it); if (!w) return null;
      const drawn = factionAtPoint(w[1], w[2]); if (drawn && drawn.p) return drawn.p;
      const reg = regionName(w[7]);
      return paintOwner(w[6]) || paintOwner(reg) || baseOwner(w[6]) || baseOwner(reg) || null;
    };
    const iconTitle = (it) => { const pl = iconPlanet(it); return iconLabel(it.k) + (pl ? " · " + pl : "") + (it.name ? " — " + it.name : ""); };
    const iconAtPlanet = (it, w) => (it.world ? it.world === w[0] : (Math.abs(it.x - w[1]) < 0.001 && Math.abs(it.y - w[2]) < 0.001));
    function showIconHint(k) {
      hideIconHint();
      if (!k) return;
      const d = document.createElement("div"); d.id = "gb-icon-hint";
      d.innerHTML = `<span>Clique no mapa para inserir: <b>${esc(iconLabel(k))}</b>.</span><button type="button">Cancelar</button>`;
      d.querySelector("button").onclick = () => setIconMode(null);
      document.body.appendChild(d);
    }
    function hideIconHint() { const d = document.getElementById("gb-icon-hint"); if (d) d.remove(); }
    function setIconMode(k) {
      if (k) { if (drawFaction) stopDraw(); closeNamer(); if (brush.on) { brush.on = false; const cb = document.querySelector("#gb-win-war .brush"); if (cb) cb.checked = false; } }
      iconMode = k || null;
      try { map.getCanvas().style.cursor = iconMode ? "crosshair" : ""; } catch (e) { /* */ }
      const x = document.querySelector("#gb-win-war .ic-x"); if (x) x.hidden = !iconMode;
      showIconHint(iconMode);
    }
    function addIcon(k, x, y, world) {
      const it = { id: "ic-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5), k, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
      const w = world ? (worldByName.get(world) || null) : worldOfIcon(it);
      if (w) it.world = w[0];
      ST.icons = ST.icons || []; ST.icons.push(it); drawIcons(); renderIcons();
      if (SESSION) emit({ t: "iconAdd", icon: it }); else save();
    }
    function removeIcon(id) { ST.icons = (ST.icons || []).filter((x) => x.id !== id); drawIcons(); renderIcons(); if (SESSION) emit({ t: "iconDel", id }); else save(); }
    function renameIcon(id, name) {
      const it = (ST.icons || []).find((x) => x.id === id); if (!it) return;
      it.name = String(name == null ? "" : name).trim().slice(0, 120); drawIcons(); renderIcons();
      if (SESSION) emit({ t: "iconAdd", icon: it }); else save();
    }
    function renderIcons() {
      const list = document.querySelector("#gb-win-war .ic-list"); if (!list) return;
      const items = ST.icons || [];
      list.innerHTML = items.length ? items.map((it) => `<div class="ic-row"><span>${it.k === "power" ? STAR_SVG : CONFLICT_SVG}</span><button type="button" class="ic-n" data-id="${esc(it.id)}" title="Renomear">${esc(iconTitle(it))}</button><button type="button" class="ic-del" data-id="${esc(it.id)}">remover</button></div>`).join("") : `<p class="dim">Nenhum ícone inserido.</p>`;
      list.querySelectorAll("button.ic-n").forEach((b) => { b.onclick = () => { const it = (ST.icons || []).find((x) => x.id === b.dataset.id); const name = prompt("Nome do marcador:", it && it.name ? it.name : ""); if (name != null) renameIcon(b.dataset.id, name); }; });
      list.querySelectorAll("button.ic-del").forEach((b) => { b.onclick = () => removeIcon(b.dataset.id); });
      refreshPlanetIcons();
      renderFactions();
    }
    map.on("mousedown", (e) => {
      if (!drawFaction) return;
      drawing = true; drawPts = [];
      const g = GB.fromLL([e.lngLat.lng, e.lngLat.lat]);
      drawPts.push(g[0], g[1]); drawLast = e.point;
    });
    map.on("mousemove", (e) => {
      if (!drawFaction || !drawing) return;
      if (drawLast && Math.hypot(e.point.x - drawLast.x, e.point.y - drawLast.y) < 5) return;
      const g = GB.fromLL([e.lngLat.lng, e.lngLat.lat]);
      drawPts.push(g[0], g[1]); drawLast = e.point;
      const s = map.getSource("warterr-draft"); if (!s) return;
      const coords = [];
      for (let i = 0; i + 1 < drawPts.length; i += 2) coords.push(GB.toLL(drawPts[i], drawPts[i + 1]));
      if (coords.length > 1) { coords.push(coords[0]); s.setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }] }); }
    });
    map.on("mouseup", () => { if (!drawFaction || !drawing) return; drawing = false; finishDraw(); });
    window.addEventListener("mouseup", () => { if (drawFaction && drawing) { drawing = false; finishDraw(); } });

    function renderFactions() {
      const body = document.getElementById("gb-win-factions"); if (!body) return;
      const list = body.querySelector(".fx-list"); if (!list) return;
      list.innerHTML = "";
      const iconsWithF = (ST.icons || []).map((it) => ({ it, f: iconFaction(it) }));
      powers.filter((p) => !p.removed).forEach((p) => {
        const cts = CONTOURS.filter((c) => c.factionId === p.id);
        const ics = iconsWithF.filter((x) => x.f && x.f.id === p.id).map((x) => x.it);
        const row = document.createElement("div"); row.className = "fx-row";
        row.innerHTML = `<div class="fx-top"><input type="color" class="fx-c" value="${p.colour}"><input type="text" class="fx-n" maxlength="120" value="${esc(p.n)}">${p.custom ? "" : `<button class="fx-reset" title="Voltar à cor original">↺</button>`}<button class="fx-del" title="Remover facção">✕</button></div>` +
          `<div class="fx-meta"><span>${cts.length} território(s)</span>${ics.length ? `<span> · ${ics.length} marcador(es)</span>` : ""}<button class="fx-draw" data-f="${esc(p.id)}">${drawFaction === p.id ? "Parar" : "Desenhar"}</button>${p.custom ? `<span>nova</span>` : ""}</div>` +
          cts.map((c, i) => `<div class="fx-ct"><button class="fx-ctn" data-c="${esc(c.id)}" title="Renomear território">${esc(c.name || ("Território " + (i + 1)))}</button><button class="fx-ctdel" data-c="${esc(c.id)}">remover</button></div>`).join("") +
          ics.map((it) => `<div class="fx-ct"><button class="fx-icn" data-id="${esc(it.id)}" title="Renomear marcador">${esc(iconTitle(it))}</button><button class="fx-icdel" data-id="${esc(it.id)}">remover</button></div>`).join("");
        const ci = row.querySelector(".fx-c"); ci.onchange = () => setPower(p.id, ci.value);
        const ni = row.querySelector(".fx-n"); ni.onchange = () => renameFaction(p, ni.value);
        const rb = row.querySelector(".fx-reset"); if (rb) rb.onclick = () => setPower(p.id, null);
        row.querySelector(".fx-del").onclick = () => removeFaction(p);
        row.querySelector(".fx-draw").onclick = () => { if (drawFaction === p.id) stopDraw(); else startDraw(p.id); };
        row.querySelectorAll(".fx-ctn").forEach((b) => { b.onclick = () => { const c = CONTOURS.find((x) => x.id === b.dataset.c); const name = prompt("Nome do território:", c && c.name ? c.name : ""); if (name != null) renameContour(b.dataset.c, name); }; });
        row.querySelectorAll(".fx-ctdel").forEach((b) => { b.onclick = () => removeContour(b.dataset.c); });
        row.querySelectorAll(".fx-icn").forEach((b) => { b.onclick = () => { const it = (ST.icons || []).find((x) => x.id === b.dataset.id); const name = prompt("Nome do marcador:", it && it.name ? it.name : ""); if (name != null) renameIcon(b.dataset.id, name); }; });
        row.querySelectorAll(".fx-icdel").forEach((b) => { b.onclick = () => removeIcon(b.dataset.id); });
        list.appendChild(row);
      });
    }
    // pincel: realce da FAIXA da regiao pintavel (onde nao ha setor) para o clique nao cair no vazio
    let hoverR = -1;
    const clearRegionHover = () => { if (hoverR >= 0) { try { map.removeFeatureState({ source: "regions", id: hoverR }, "hover"); } catch (e) { /* */ } hoverR = -1; } };
    map.on("mousemove", "region-fill", (e) => {
      if (!brush.on) { clearRegionHover(); return; }
      if (map.queryRenderedFeatures(e.point, { layers: ["sector-fill"] }).length) { clearRegionHover(); return; }   // ha setor aqui: o setor e que vai pintar
      const f = e.features[0]; if (!f) return;
      if (hoverR >= 0 && hoverR !== f.id) map.removeFeatureState({ source: "regions", id: hoverR }, "hover");
      hoverR = f.id; map.setFeatureState({ source: "regions", id: hoverR }, { hover: true });
    });
    map.on("mouseleave", "region-fill", clearRegionHover);

    function buildWarUI() {
      buildWinButtons();
      const sBody = makeWin("session", "Sessão");
      if (!sBody.dataset.ready) {
        sBody.innerHTML = `<div class="srow"><input class="s-name" placeholder="Seu nome" maxlength="24" value="${esc(net.name)}"></div>
          <div class="srow"><input class="s-code" placeholder="CÓDIGO" maxlength="12"><button class="s-join">Entrar</button><button class="s-create">Criar</button></div>
          <button class="s-leave" hidden>Sair da sessão</button><button class="s-link" hidden>Copiar link</button>
          <div class="s-room" hidden><span>Sala</span> <b class="s-room-code"></b></div>
          <p class="s-hint" hidden>Use sempre o mesmo link: a sala é a campanha.</p>
          <label class="s-autoroom"><input type="checkbox" class="s-auto"${autoRoom ? " checked" : ""}> Entrar automaticamente nesta sala ao abrir o mapa</label>
          <p class="s-durable"></p><p class="dim s-status"></p><p class="dim s-players"></p>`;
        sBody.querySelector(".s-name").oninput = (e) => { net.name = e.target.value; };
        sBody.querySelector(".s-join").onclick = () => connectRoom(sBody.querySelector(".s-code").value, sBody.querySelector(".s-name").value);
        sBody.querySelector(".s-create").onclick = () => createRoom(sBody.querySelector(".s-name").value);
        sBody.querySelector(".s-leave").onclick = () => leaveRoom();
        sBody.querySelector(".s-link").onclick = () => copyLink();
        const autoEl = sBody.querySelector(".s-auto");
        if (autoEl) autoEl.onchange = () => { autoRoom = autoEl.checked; try { localStorage.setItem(AUTO_ROOM_KEY, autoRoom ? "1" : "0"); } catch (e) { /* */ } };
        sBody.dataset.ready = "1";
      }
      const tBody = makeWin("trip", "Viagem");
      if (!tBody.dataset.ready) {
        tBody.innerHTML = `<div class="trip-field"><input class="t-origin" placeholder="Origem" autocomplete="off" value="${esc(tripState.o)}"><ul class="trip-sug" hidden></ul></div>
          <div class="trip-field"><input class="t-dest" placeholder="Destino" autocomplete="off" value="${esc(tripState.d)}"><ul class="trip-sug" hidden></ul></div>
          <div class="row"><button class="t-go">Calcular</button><button class="t-swap">Trocar</button><button class="t-clear">Limpar viagem</button></div>
          <div class="trip-out"></div>`;
        const sug = tBody.querySelectorAll(".trip-sug");
        wireTripInput(tBody.querySelector(".t-origin"), sug[0], "o");
        wireTripInput(tBody.querySelector(".t-dest"), sug[1], "d");
        tBody.querySelector(".t-go").onclick = () => runTrip();
        tBody.querySelector(".t-swap").onclick = () => {
          const o = tBody.querySelector(".t-origin"), d = tBody.querySelector(".t-dest"), tmp = o.value;
          o.value = d.value; d.value = tmp; tripState.o = o.value; tripState.d = d.value; tripState.result = null; clearTripPath();
          if (o.value.trim() && d.value.trim()) runTrip(); else renderTripOut();
        };
        tBody.querySelector(".t-clear").onclick = () => {
          tBody.querySelector(".t-origin").value = ""; tBody.querySelector(".t-dest").value = "";
          tripState.o = ""; tripState.d = ""; tripState.result = null; clearTripPath(); renderTripOut();
          if (SESSION) emit({ t: "trip", o: "", d: "" });
        };
        tBody.dataset.ready = "1";
      }
      const wBody = makeWin("war", "Domínios");
      if (!wBody.dataset.ready) {
        wBody.innerHTML = `<label><input type="checkbox" class="show" checked> Mostrar cores de domínio</label>
          <label><input type="checkbox" class="brush"> Pincel: pintar setor ao clicar</label>
          <div class="row"><button class="lm">Modo leve</button><button class="nm">Modo normal</button></div>
          <div class="row"><select class="bo">${ownerOpts("")}</select><input type="color" class="bc" value="${brush.c}"></div>
          <h3>Ícones inseridos</h3>
          <div class="ic-list"></div>
          <button class="ex">Exportar</button><button class="im">Importar</button><button class="rs">Limpar domínios</button>
          <p class="dim">Sem sessão, salvo neste navegador. Em sessão, todos veem as mudanças.</p>`;
        wBody.querySelector(".show").onchange = (e) => { showDomains = e.target.checked; applyWarVis(); };
        wBody.querySelector(".brush").onchange = (e) => { brush.on = e.target.checked; if (brush.on) setIconMode(null); else clearRegionHover(); map.getCanvas().style.cursor = brush.on ? "crosshair" : ""; };
        const bo = wBody.querySelector(".bo"), bc = wBody.querySelector(".bc");
        bo.onchange = () => { brush.o = bo.value; const p = powerByName(bo.value); if (p) bc.value = p.colour; brush.c = bc.value; };
        bc.oninput = () => { brush.c = bc.value; };
        const HEAVY = ["art", "regions", "grid", "features", "routes_minor", "approx"];
        const setHeavy = (v) => HEAVY.forEach((k) => { const c = document.querySelector(`#gb-layers input[data-k="${k}"]`); if (c) { c.checked = v; c.dispatchEvent(new Event("change")); } });
        wBody.querySelector(".lm").onclick = () => setHeavy(false);
        wBody.querySelector(".nm").onclick = () => setHeavy(true);
        wBody.querySelector(".ex").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, era, ...ST, factions: serializeFactions(), contours: CONTOURS }, null, 1)], { type: "application/json" })); a.download = "dominios-galaxia.json"; a.click(); URL.revokeObjectURL(a.href); };
        wBody.querySelector(".im").onclick = () => { const f = document.createElement("input"); f.type = "file"; f.accept = ".json,application/json"; f.onchange = () => f.files[0].text().then((t) => { const j = JSON.parse(t); replaceWar({ sectors: j.sectors || {}, powers: j.powers || {}, notes: j.notes || {}, factions: Array.isArray(j.factions) ? j.factions : null, contours: Array.isArray(j.contours) ? j.contours : [], icons: Array.isArray(j.icons) ? j.icons : [] }); renderFactions(); renderIcons(); }).catch(() => alert("Arquivo inválido.")); f.click(); };
        wBody.querySelector(".rs").onclick = () => { if (!confirm("Remover todas as cores de domínio e restaurar as cores dos poderes?")) return; clearWar(); renderFactions(); };
        wBody.dataset.ready = "1";
      }
      const fBody = makeWin("factions", "Facções");
      if (!fBody.dataset.ready) {
        fBody.innerHTML = `<div class="fx-list"></div><div class="row"><button class="fx-add">Adicionar facção</button></div><p class="dim">Para territórios fora dos setores, clique em <b>Desenhar</b> e arraste no mapa. Solte para fechar.<br>Os marcadores (Ponto de conflito / Centro de Poder) aparecem aqui na facção dona do domínio do planeta — clique no nome para renomear.</p>`;
        fBody.querySelector(".fx-add").onclick = () => addFaction();
        fBody.dataset.ready = "1";
      }
      const tiBody = makeWin("title", "Título e Ano");
      if (!tiBody.dataset.ready) {
        tiBody.innerHTML = `<div class="trip-field"><input class="ti-t" maxlength="80" placeholder="Título"></div>
          <div class="trip-field"><input class="ti-s" maxlength="120" placeholder="Subtítulo"></div>
          <div class="row"><button class="ti-save">Salvar</button><button class="ti-reset">Restaurar</button></div>
          <p class="dim">Em sessão, o título vale para todos.</p>`;
        tiBody.querySelector(".ti-save").onclick = () => setTitle({ t: tiBody.querySelector(".ti-t").value.trim(), s: tiBody.querySelector(".ti-s").value.trim() });
        tiBody.querySelector(".ti-reset").onclick = () => setTitle(null);
        tiBody.dataset.ready = "1";
      }
      renderFactions(); renderTripOut(); refreshSessionBox(); status(net.status || ""); applyTitle(titleState);
    }
    function closeBasePanel() {
      const pnl = document.getElementById("gb-panel"); if (pnl) pnl.hidden = true;
      try { map.setFilter("world-sel", ["==", ["get", "i"], -1]); map.setFilter("sector-sel", ["==", ["get", "i"], -1]); } catch (e) { /* */ }
      if (window.GB) window.GB.sel = null;
    }
    map.on("click", (e) => {
      if (iconMode) { const g = GB.fromLL([e.lngLat.lng, e.lngLat.lat]); addIcon(iconMode, g[0], g[1]); setIconMode(null); closeBasePanel(); return; }
      if (!brush.on) return;
      const f = map.queryRenderedFeatures(e.point, { layers: ["sector-fill"] })[0];
      if (f) { setSector(D.sectors[f.properties.i].n, brush.c, brush.o); return; }   // um setor sempre ganha
      const rg = map.queryRenderedFeatures(e.point, { layers: ["region-fill"] })[0];
      if (rg) setSector(D.regions[rg.properties.i].n, brush.c, brush.o);            // onde nao ha setor (Espaco Hutt...), pinta a faixa da regiao
    });

    if (Array.isArray(ST.factions)) applyFactionList(ST.factions);
    CONTOURS = Array.isArray(ST.contours) ? ST.contours.slice() : [];
    buildWarUI(); applyAll(); applyPowers(); drawNotes(); drawTerritories(); drawIcons(); renderIcons();
    // a chave-mestra "Os poderes" (Camadas, seção Era) também manda na pintura e nos territórios desenhados
    const eraCb = document.querySelector('#gb-layers input[data-k="era"]');
    if (eraCb) eraCb.addEventListener("change", applyWarVis);
    applyWarVis();
    if (location.hostname.endsWith("github.io") && !window.GBWAR_SERVER && !qs.get("server")) status("Sessões: use a versão no Render ou ?server=URL.");
    const joinCode = qs.get("sala") || qs.get("room");
    if (joinCode) connectRoom(joinCode, net.name || "Jogador");
    else if (autoRoom) { const last = readLastRoom(); if (last && last.era === era) connectRoom(last.code, last.name || net.name || "Jogador", true); }
    window.GBWAR = { state: () => ST, setSector, setNote, applyPowers, addFaction, removeFaction, renameFaction, startDraw, stopDraw, finishDraw, drawTerritories, contours: () => CONTOURS, factions: () => powers, session: () => net, leave: leaveRoom, checkDurable, icons: () => ST.icons, addIcon, removeIcon, setIconMode, commitContour, factionAtPoint, applyFactionVis, view: () => VIEW, trip: { plan: planTrip, state: () => tripState, clear: clearTripPath } };
  }
  start();
})();