/* Persistencia das salas. Usa Upstash Redis (REST) quando as variaveis de ambiente existem;
   senao, guarda num arquivo JSON local (server/.data/rooms.json) - util para rodar/testar sem conta. */
"use strict";
const fs = require("fs");
const path = require("path");

const URL_ = process.env.UPSTASH_REDIS_REST_URL || "";
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || "";
const useRedis = !!(URL_ && TOKEN);

const DIR = path.join(__dirname, ".data");
const FILE = path.join(DIR, "rooms.json");
const TTL_S = 60 * 60 * 24 * 180; // salas vivem 180 dias sem uso (renovado a cada gravação)
const key = (code) => `gbwar:room:${code}`;

fs.mkdirSync(DIR, { recursive: true });

function readAll() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8") || "{}"); } catch (e) { return {}; }
}
function writeAll(all) {
  try { fs.writeFileSync(FILE, JSON.stringify(all)); } catch (e) { /* disco efemero */ }
}

async function redisCmd(cmd) {
  const res = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  const txt = await res.text();
  let j; try { j = JSON.parse(txt); } catch (e) { j = txt; }
  if (j && typeof j === "object" && "result" in j) return j.result;
  return j;
}

async function get(code) {
  if (!code) return null;
  if (useRedis) {
    const v = await redisCmd(["GET", key(code)]);
    if (!v) return null;
    try { return JSON.parse(v); } catch (e) { return null; }
  }
  return readAll()[code] || null;
}

async function set(code, room) {
  room.updated = Date.now();
  if (useRedis) {
    await redisCmd(["SET", key(code), JSON.stringify(room), "EX", TTL_S]);
    return;
  }
  const all = readAll();
  all[code] = room;
  writeAll(all);
}

// codigo sem caracteres ambiguos (sem O/0/I/1)
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomCode() {
  let c = "";
  for (let i = 0; i < 6; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return c;
}
async function newCode() {
  for (let k = 0; k < 25; k++) {
    const c = randomCode();
    // eslint-disable-next-line no-await-in-loop
    if (!(await get(c))) return c;
  }
  throw new Error("nao foi possivel gerar um codigo livre");
}

module.exports = { get, set, newCode, useRedis };