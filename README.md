# Vimet

Video calls that open from a link, for up to 50 people. Includes screen sharing, chat, background blur and guest joining.

Hosts can remove people and lock the room, so nobody new can join.

## Run it locally

You need Node 22.18 or later and Docker.

```sh
docker compose up -d --wait          # database and media server

cd backend
npm install
cp .env.example .development.env
npm run migrate
npm run dev                          # http://localhost:4000

cd ../client                         # in a second terminal
npm install
npm run dev                          # http://localhost:5173
```

To try a call alone, open the room link in a private window and join as a guest.

## How it fits together

| Part | Job |
| --- | --- |
| `client/` | React app |
| `backend/` | Accounts, rooms, and the short-lived tokens that let people into a call |
| [LiveKit](https://docs.livekit.io) | Open-source media server that carries video, audio and chat |
| PostgreSQL | Accounts and rooms. Calls and chat are never stored |

Each person sends their video once, to the media server, which passes it on. Without it, everyone in a 50-person call would have to upload 49 copies.

### What keeps calls quick

- The browser starts connecting to the media server in the lobby, before "Join call" is clicked.
- Each person receives a video only at the size it is shown. Videos that are off screen are paused, and sizes nobody is watching aren't sent.
- On a weak connection, movement stays live and sharpness drops.
- Audio packets are sent twice, so a lost one isn't a gap.
- Call code loads only on the room page, and blur only when it is turned on.

The settings are in `client/src/lib/media.ts`.

**Distance matters most.** Host LiveKit in the region closest to your users.

## Tests

| Command | Checks |
| --- | --- |
| `cd backend && npm test` | API against a real database. Needs one named `vimet_test`, which is wiped on every run |
| `cd client && npm test` | Everything on screen, with simulated participants |
| `cd e2e && npm test` | Real browsers in a real call, including join time and delay |

Create the test database once with `docker compose exec db createdb -U vimet vimet_test`. For the last one, first run `npm install && npx playwright install chromium` in `e2e/`.

The first two fail if coverage drops below 100%.

## Going live

- Set every value in `backend/.env.example`, with your own long random `JWT_SECRET` and LiveKit keys. Set `CLIENT_ORIGIN` to the address of your site.
- Set `TRUST_PROXY` to the number of proxies in front of the API. Otherwise, everyone shares one rate limit.
- Serve the site over HTTPS and LiveKit over `wss://`. Browsers block cameras without HTTPS.
- Build the client with `VITE_API_BASE_URL` set, and send unknown addresses to `index.html`.
- Run `npm run build`, then `npm run migrate:prod`, before starting the API.
- LiveKit needs its UDP ports open. Its [deployment guide](https://docs.livekit.io/home/self-hosting/deployment/) covers this, or use LiveKit Cloud.
- Background blur downloads its model from Google and jsDelivr when someone turns it on. Allow both if you set a content security policy.
