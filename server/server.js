/* Servidor de sessoes do "modo guerra": serve o site (estatico) e o WebSocket das salas.
   Estado autoritativo por sala: { era, rev, sectors:{nome:{c,o}}, powers:{id:cor} }.
   Persistencia: Upstash Redis (env) ou arquivo local. Ver server/README.md. */
"use strict";
const path = require("path");
const http = require("http");
const express = require("express");
const { WebSocketServer } = require("ws");
const store = require("./store");

const PORT = process.env.PORT || 3000;
const ROOT = path.resolve(__dirname, "..");
const MAX_MSG = 256 * 1024;
const MAX_SECTORS = 600;       // teto de setores pintados por sala
const MAX_NOTES = 400;         // teto de notas por sala
const ROOMS_PER_HOUR = Number(process.env.ROOMS_PER_HOUR) || 20;     // salas que um mesmo IP cria por hora

const app = express();
app.set("trust proxy", 1);  // um proxy (Render): req.ip vem do X-Forwarded-For
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  return next();
});

const rooms = new Map(); // code -> live
const createHits = new Map(); // ip -> { count, reset }

app.get("/api/health", (req, res) => res.json({ ok: true, rooms: rooms.size, redis: store.useRedis }));
app.post("/api/rooms", async (req, res) => {
  const now = Date.now();
  const ip = req.ip || "?";
  let e = createHits.get(ip);
  if (!e || now > e.reset) { e = { count: 0, reset: now + 60 * 60 * 1000 }; createHits.set(ip, e); }
  if (++e.count > ROOMS_PER_HOUR) return res.status(429).json({ error: "Limite de salas por hora atingido." });
  if (createHits.size > 5000) for (const [k, v] of createHits) if (now > v.reset) createHits.delete(k);
  try {
    const era = String((req.body && req.body.era) || "4aby").slice(0, 40);
    const code = await store.newCode();
    const room = { era, rev: 0, sectors: {}, powers: {}, created: Date.now() };
    await store.set(code, room);
    res.json({ code });
  } catch (e2) {
    res.status(500).json({ error: String(e2 && e2.message || e2) });
  }
});
app.get("/api/rooms/:code", async (req, res) => {
  const room = await store.get(String(req.params.code || "").toUpperCase());
  if (!room) return res.status(404).json({ error: "sala nao encontrada" });
  res.json({ era: room.era, rev: room.rev, updated: room.updated || null });
});

// so o modo guerra: assets/, clone-wars/, 4aby/ (o resto do repositorio nao e servido)
app.use("/assets", express.static(path.join(ROOT, "assets"), { dotfiles: "ignore" }));
app.use("/clone-wars", express.static(path.join(ROOT, "clone-wars"), { dotfiles: "ignore" }));
app.use("/4aby", express.static(path.join(ROOT, "4aby"), { dotfiles: "ignore" }));
app.get("/", (req, res) => res.redirect("/clone-wars/"));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  let pathname = "/";
  try { pathname = new URL(req.url, "http://localhost").pathname; } catch (e) { /* */ }
  if (pathname !== "/ws") { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

const pickState = (room) => ({ sectors: room.sectors || {}, powers: room.powers || {}, notes: room.notes || {}, trip: room.trip || null, title: room.title || null, factions: room.factions || null, contours: room.contours || [], icons: room.icons || [] });
const namesOf = (live) => [...new Set([...live.sockets].map((s) => s.meta && s.meta.name).filter(Boolean))];

function broadcast(live, msg, except) {
  const data = JSON.stringify(msg);
  for (const s of live.sockets) {
    if (s === except) continue;
    if (s.readyState === s.OPEN) { try { s.send(data); } catch (e) { /* */ } }
  }
}
function persistSoon(live) {
  clearTimeout(live.timer);
  live.timer = setTimeout(() => { store.set(live.code, live.room).catch(() => {}); }, 350);
}

const HEX = /^#[0-9a-fA-F]{3,8}$/;
const clean = (v, n) => String(v == null ? "" : v).slice(0, n);
function sanitizeFactions(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const f of list.slice(0, 200)) {
    if (!f || !f.id) continue;
    const colour = clean(f.colour, 9);
    if (!HEX.test(colour)) continue;
    out.push({ id: clean(f.id, 120), n: clean(f.n, 120) || "Facção", colour, custom: !!f.custom, removed: !!f.removed });
  }
  return out;
}
function sanitizeContours(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const c of list.slice(0, 200)) {
    if (!c || !c.id || !c.factionId) continue;
    const ring = Array.isArray(c.ring) ? c.ring.filter((n) => Number.isFinite(n)).slice(0, 4000) : [];
    if (ring.length < 6 || ring.length % 2) continue;
    out.push({ id: clean(c.id, 80), factionId: clean(c.factionId, 120), ring, name: clean(c.name, 120) });
  }
  return out;
}
function sanitizeIcons(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const it of list.slice(0, 500)) {
    if (!it || !it.id) continue;
    const k = it.k === "power" ? "power" : (it.k === "conflict" ? "conflict" : null);
    if (!k) continue;
    const x = Number(it.x), y = Number(it.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push(Object.assign({ id: clean(it.id, 80), k, x, y }, clean(it.world, 120) ? { world: clean(it.world, 120) } : {}, clean(it.name, 120).trim() ? { name: clean(it.name, 120).trim() } : {}));
  }
  return out;
}

wss.on("connection", async (ws, req) => {
  let u; try { u = new URL(req.url, "http://localhost"); } catch (e) { ws.close(); return; }
  const code = clean(u.searchParams.get("room"), 12).toUpperCase();
  const era = clean(u.searchParams.get("era"), 40);
  const name = clean(u.searchParams.get("name"), 24) || "Jogador";

  if (!code) { ws.send(JSON.stringify({ t: "error", m: "Informe o codigo da sala." })); ws.close(); return; }
  let live = rooms.get(code);
  if (!live) {
    const stored = await store.get(code);
    if (!stored) { ws.send(JSON.stringify({ t: "error", m: "Sala nao encontrada." })); ws.close(); return; }
    stored.sectors = stored.sectors || {}; stored.powers = stored.powers || {}; stored.notes = stored.notes || {}; stored.trip = stored.trip || null; stored.title = stored.title || null; stored.factions = stored.factions || null; stored.contours = stored.contours || []; stored.icons = stored.icons || [];
    live = { code, room: stored, sockets: new Set(), timer: null };
    rooms.set(code, live);
  }
  const room = live.room;
  if (era && room.era && era !== room.era) {
    ws.send(JSON.stringify({ t: "error", m: "Esta sala e de outra era (" + room.era + ")." }));
    ws.close(); return;
  }
  ws.meta = { name, code };
  live.sockets.add(ws);

  ws.send(JSON.stringify({ t: "init", room: code, era: room.era, rev: room.rev, state: pickState(room), players: namesOf(live) }));
  broadcast(live, { t: "presence", players: namesOf(live) }, ws);

  let hits = 0;
  const rl = setInterval(() => { hits = 0; }, 1000);   // janela de 1 s: 30 mensagens por segundo por conexao
  ws.on("message", (buf) => {
    if (buf.length > MAX_MSG) return;
    hits++;
    if (hits > 30) return;   // ignora o excesso em vez de derrubar o jogador
    let m; try { m = JSON.parse(buf.toString()); } catch (e) { return; }
    const r = live.room;

    if (m.t === "paint") {
      const sector = clean(m.sector, 120);
      if (!sector) return;
      const c = m.c ? clean(m.c, 9) : null;
      const o = clean(m.o, 120);
      if (c && !HEX.test(c)) return;
      if (c && !r.sectors[sector] && Object.keys(r.sectors).length >= MAX_SECTORS) return;
      if (c) r.sectors[sector] = { c, o }; else delete r.sectors[sector];
      r.rev++;
      broadcast(live, { t: "op", op: { t: "paint", sector, c, o }, rev: r.rev }, ws);
      persistSoon(live);
    } else if (m.t === "power") {
      const id = clean(m.id, 120);
      if (!id) return;
      const c = m.c ? clean(m.c, 9) : null;
      if (c && !HEX.test(c)) return;
      if (c) r.powers[id] = c; else delete r.powers[id];
      r.rev++;
      broadcast(live, { t: "op", op: { t: "power", id, c }, rev: r.rev }, ws);
      persistSoon(live);
    } else if (m.t === "note") {
      const world = clean(m.world, 120);
      if (!world) return;
      const text = clean(m.text, 2000).trim();
      const by = clean(m.by, 120) || "Jogador";
      r.notes = r.notes || {};
      if (text) {
        if (!r.notes[world] && Object.keys(r.notes).length >= MAX_NOTES) return;
        r.notes[world] = { text, by, at: Date.now() };
      } else {
        delete r.notes[world];
      }
      r.rev++;
      const at = r.notes[world] ? r.notes[world].at : Date.now();
      broadcast(live, { t: "op", op: { t: "note", world, text, by, at }, rev: r.rev }, ws);
      persistSoon(live);
    } else if (m.t === "title") {
      const ti = clean(m.title, 80), su = clean(m.sub, 120);
      r.title = (ti || su) ? { t: ti, s: su } : null;
      r.rev++;
      broadcast(live, { t: "op", op: { t: "title", title: r.title ? ti : "", sub: r.title ? su : "" }, rev: r.rev }, ws);
      persistSoon(live);
    } else if (m.t === "trip") {
      const o = clean(m.o, 120), d = clean(m.d, 120);
      r.trip = (o && d) ? { o, d } : null;
      r.rev++;
      broadcast(live, { t: "op", op: { t: "trip", o: r.trip ? o : "", d: r.trip ? d : "" }, rev: r.rev }, ws);
      persistSoon(live);
    } else if (m.t === "factions") {
      const list = sanitizeFactions(m.list);
      if (list) {
        r.factions = list; r.rev++;
        broadcast(live, { t: "op", op: { t: "factions", list }, rev: r.rev }, ws);
        persistSoon(live);
      }
    } else if (m.t === "contourAdd") {
      const c = sanitizeContours([m.contour])[0];
      if (c) {
        r.contours = r.contours || [];
        const ci = r.contours.findIndex((x) => x.id === c.id);
        if (ci >= 0) {
          r.contours[ci] = c; r.rev++;
          broadcast(live, { t: "op", op: { t: "contourAdd", contour: c }, rev: r.rev }, ws);
          persistSoon(live);
        } else if (r.contours.length < 200) {
          r.contours.push(c); r.rev++;
          broadcast(live, { t: "op", op: { t: "contourAdd", contour: c }, rev: r.rev }, ws);
          persistSoon(live);
        }
      }
    } else if (m.t === "contourDel") {
      const id = clean(m.id, 80);
      if (id) {
        r.contours = (r.contours || []).filter((x) => x.id !== id); r.rev++;
        broadcast(live, { t: "op", op: { t: "contourDel", id }, rev: r.rev }, ws);
        persistSoon(live);
      }
    } else if (m.t === "iconAdd") {
      const it = sanitizeIcons([m.icon])[0];
      if (it) {
        r.icons = r.icons || [];
        const ii = r.icons.findIndex((x) => x.id === it.id);
        if (ii >= 0) {
          r.icons[ii] = it; r.rev++;
          broadcast(live, { t: "op", op: { t: "iconAdd", icon: it }, rev: r.rev }, ws);
          persistSoon(live);
        } else if (r.icons.length < 500) {
          r.icons.push(it); r.rev++;
          broadcast(live, { t: "op", op: { t: "iconAdd", icon: it }, rev: r.rev }, ws);
          persistSoon(live);
        }
      }
    } else if (m.t === "iconDel") {
      const id = clean(m.id, 80);
      if (id) {
        r.icons = (r.icons || []).filter((x) => x.id !== id); r.rev++;
        broadcast(live, { t: "op", op: { t: "iconDel", id }, rev: r.rev }, ws);
        persistSoon(live);
      }
    } else if (m.t === "clear") {
      r.sectors = {}; r.powers = {}; r.rev++;   // as notas e a viagem NAO sao apagadas no clear
      broadcast(live, { t: "state", state: pickState(r), rev: r.rev });
      persistSoon(live);
    } else if (m.t === "replace") {
      const s = m.state && typeof m.state === "object" ? m.state : {};
      const sectors = {}, powers = {}, notes = {};
      for (const [k, v] of Object.entries(s.sectors || {}).slice(0, MAX_SECTORS)) {
        if (v && HEX.test(clean(v.c, 9))) sectors[clean(k, 120)] = { c: clean(v.c, 9), o: clean(v.o, 120) };
      }
      for (const [k, v] of Object.entries(s.powers || {}).slice(0, 500)) {
        if (HEX.test(clean(v, 9))) powers[clean(k, 120)] = clean(v, 9);
      }
      for (const [k, v] of Object.entries(s.notes || {}).slice(0, MAX_NOTES)) {
        if (v && typeof v.text === "string" && v.text.trim()) notes[clean(k, 120)] = { text: clean(v.text, 2000), by: clean(v.by, 120) || "Jogador", at: Number(v.at) || Date.now() };
      }
      const facts = Array.isArray(s.factions) ? sanitizeFactions(s.factions) : (r.factions || null);
      const cts = Array.isArray(s.contours) ? sanitizeContours(s.contours) : (r.contours || []);
      const ics = Array.isArray(s.icons) ? sanitizeIcons(s.icons) : (r.icons || []);
      r.sectors = sectors; r.powers = powers; r.notes = notes; r.factions = facts; r.contours = cts; r.icons = ics; r.rev++;
      broadcast(live, { t: "state", state: pickState(r), rev: r.rev });
      persistSoon(live);
    }
  });

  ws.on("close", () => {
    clearInterval(rl);
    live.sockets.delete(ws);
    broadcast(live, { t: "presence", players: namesOf(live) });
    if (!live.sockets.size) {
      clearTimeout(live.timer);
      store.set(live.code, live.room).catch(() => {});
      setTimeout(() => { const cur = rooms.get(live.code); if (cur && !cur.sockets.size) rooms.delete(live.code); }, 5 * 60 * 1000);
    }
  });
});

server.listen(PORT, () => {
  console.log(`galaxy-map war server on :${PORT} | persistence: ${store.useRedis ? "upstash redis" : "local file"}`);
});