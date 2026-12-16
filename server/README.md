# Servidor de sessões do modo guerra

Serve o site (estático) e o **WebSocket das salas**, pra que vários jogadores pintem o
mesmo mapa ao vivo. Estado autoritativo por sala: `{ era, rev, sectors, powers, notes, trip, title, factions, contours, icons }`.

## Rodar local

```bash
cd server
npm install
PORT=3000 npm start
```

Abra http://localhost:3000/clone-wars/ (ou `/4aby/`), clique em **Sessão** na barra do topo,
clique em **Criar** e compartilhe o código (ou o botão **Copiar link**).

Sem variáveis de ambiente, a persistência é um arquivo local `server/.data/rooms.json`.

## Deploy no Render

1. **Banco grátis (Upstash Redis):** crie um banco em https://upstash.com e copie
   `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`.
2. **Render:** New → **Blueprint**, aponte para este repositório (usa o `render.yaml`).
   Ou New → **Web Service** com:
   - Build Command: `npm --prefix server install`
   - Start Command: `npm --prefix server start`
   - Plan: **Free**
3. Em **Environment**, defina as duas variáveis do Upstash.
4. Deploy. A URL fica tipo `https://galaxy-map-modo-guerra.onrender.com`.

Jogue em:

- `https://<servico>.onrender.com/clone-wars/`
- `https://<servico>.onrender.com/4aby/`

O servidor publica **só** `clone-wars/`, `4aby/` e `assets/`; a raiz `/` redireciona para
`/clone-wars/`. O restante do repositório (o mapa principal, `data.js` da raiz, `server/`)
não é servido.

## Usar o GitHub Pages com o servidor do Render

O Pages é só estático; pra abrir pelo Pages e conectar no servidor, passe a URL:

```
https://ccarvalho-jp.github.io/galaxy-map-modo-guerra/clone-wars/?server=https://<servico>.onrender.com
```

Ou defina `window.GBWAR_SERVER = "https://<servico>.onrender.com"` antes de carregar o `war.js`.

## Limites do plano Free do Render

- O serviço **dorme após 15 min sem tráfego** (inclui mensagens de WebSocket). O primeiro
  acesso depois disso leva ~1 min pra acordar. Se incomodar, use plano pago ou Fly.io.

## Limites

- **30 mensagens/s por conexão** — o excesso é ignorado (a conexão não cai).
- **600 setores pintados por sala** (novos setores além disso são ignorados; cores de setores já pintados ainda podem mudar).
- **400 notas por sala**; cada nota guarda até 2000 caracteres e o autor (até 120).
- **20 salas por hora por IP** (`ROOMS_PER_HOUR` para ajustar).
- **200 facções**, **200 contornos** e **500 ícones** por sala; cada contorno guarda até 4000 coordenadas.
- Salas duram **180 dias** sem uso (renovado a cada gravação).
- `/` redireciona para `/clone-wars/`; só `clone-wars/`, `4aby/` e `assets/` são publicados.

## Protocolo (resumo)

- `POST /api/rooms {era}` → `{code}`
- `GET /api/rooms/:code` → `{era, rev, updated}`
- `GET /api/health`
- `WS /ws?room=CODE&era=4aby|clone-wars&name=...`
  - servidor → cliente: `init` / `op` / `state` / `presence` / `error`
  - cliente → servidor: `paint` / `power` / `note` / `trip` / `title` / `factions` / `contourAdd` / `contourDel` / `iconAdd` / `iconDel` / `clear` / `replace`
- Notas: `{t:"note", world, text, by}` → o servidor grava `{text, by, at}` e transmite `op:{t:"note", ...}`. Texto vazio apaga a nota. `clear` **não** apaga notas, viagem, título, facções, contornos nem ícones.
- Viagem: `{t:"trip", o, d}` (vazio limpa) → o servidor guarda a origem/destino da sala, inclui `trip` no `init`/`state` e transmite `op:{t:"trip", ...}`; cada cliente calcula e desenha a mesma rota. `clear` **não** apaga a viagem.
- Título: `{t:"title", title, sub}` (vazio restaura o padrão) → o servidor guarda `{t,s}` e transmite `op:{t:"title", ...}`.
- Facções: `{t:"factions", list:[{id,n,colour,custom,removed}]}` → lista completa (as que não vierem são removidas); o servidor guarda e transmite `op:{t:"factions", list}`.
- Contornos: `{t:"contourAdd", contour:{id,factionId,ring:[x,y,...],name}}` e `{t:"contourDel", id}`; `ring` em coordenadas de quadrado da grade; `name` é o planeta de referência do território desenhado.
- Ícones: `{t:"iconAdd", icon:{id,k,x,y}}` e `{t:"iconDel", id}`; `k` é `power` (Centro de Poder) ou `conflict` (ponto de conflito), `x,y` em coordenadas de quadrado.
- Exportar/Importar inclui `factions`, `contours` e `icons`; `clear` mantém os três.