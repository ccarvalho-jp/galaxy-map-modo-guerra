# The galaxy map

An interactive, zoomable map of the whole galaxy as it stands in Jordan's solo tabletop campaign: every sector and who holds it, each power's border, name and emblem on its seat, every world and hyperspace lane, the fleets, garrisons and fronts, the Unknown Regions, and the Galactic Index key (each power coloured by its relation to the campaign's Imperium).

**Open it:** https://hearnoevil343.github.io/galaxy-map/

- It is rebuilt from the campaign's record and re-published after a sitting.
- The built page lives on the `gh-pages` branch.
- Search worlds, sectors, regions and lanes; click a sector, world, lane or fleet; switch layers on and off.

## What it leaves out

- The galaxy art: a published picture with no licence to share it. The sectors are drawn from the campaign's own sector shapes.

## War mode and shared sessions

- **War mode** (`assets/galaxy/war.js`) runs on the two base maps (`4aby/`, `clone-wars/`): paint sectors, set each sector's holder and colour, recolour the powers, write **campaign notes on worlds**, plan **hyperspace trips** along the registered routes (the planned trip is shared in a session), and export/import the painting (and the notes) as JSON.
- **Sessions** (multiplayer): a small Node + WebSocket server in `server/` keeps one shared room state, so several players paint the same map live (sectors, powers, notes and the planned trip). Create a room (get a code/link) or join one; everyone sees the changes. The map remembers the last room and can rejoin it automatically on open (toggle in the Session panel). See `server/README.md` for running and deploying (Render blueprint in `render.yaml`, free Redis via Upstash).
- Local-only play still works with no server: the painting is saved in the browser (`localStorage`).

## Licences

- Leaflet 1.9.4, BSD-2-Clause: see `THIRD-PARTY.md` and `assets/vendor/leaflet/LICENSE` on the `gh-pages` branch.
- A fan work. Star Wars and its names belong to their owners; this map is not affiliated with or endorsed by them.
