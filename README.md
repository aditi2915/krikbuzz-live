# Krikbuzz Live
A real-time cricket match centre with AI.

- Live: https://krikbuzz-live-h2vy.onrender.com
- Design notes: [ARCHITECTURE.md](ARCHITECTURE.md). Deployment: [DEPLOY.md](DEPLOY.md).

## Setup
Needs Node 20 or newer.

    npm install
    npm start          # http://localhost:3000, works without a database or AI key
    npm test           # contract and unit tests
    npm run loadtest -- https://krikbuzz-live-h2vy.onrender.com

Configuration is through environment variables: see [.env.example](.env.example).

## Test logins
| Role | Email | Password |
|---|---|---|
| Fan | demo@krikbuzz.test | krikbuzz-demo |

Anyone can also sign up. The admin account is set through `ADMIN_EMAIL` and `ADMIN_PASSWORD`
and its password is deliberately not stored in this repository.

## Feature status
| Item | Status |
|---|---|
| M1 Auth and roles | Done |
| M2 Live feed, sequenced balls | Done |
| M3 WebSocket fan-out and replay | Done. 50 clients on the live link: 6 of 6 balls to all, 65 ms spread |
| M4 Predictions and leaderboard | Done |
| M5 Chat, rate limit, moderation | Done |
| M6 AI commentary and Ask | Done |
| M7 Responsive UI and accessibility basics | Done |
| G1 Redis pub/sub | Done, tested with two local instances; the live link runs one |
| G2 Innings summary | Done |
| Offline scorecard (PWA), voice Ask | Done (voice needs a browser with speech recognition) |
| Push notifications | Not built |

## API
| Method | Path | Auth |
|---|---|---|
| GET | /api/health | - |
| POST | /api/auth/signup, /api/auth/login | - |
| GET | /api/matches, /api/matches/demo/balls?since=N, /scorecard, /leaderboard, /chat | - |
| POST | /api/matches/demo/predictions, /chat, /ask | Bearer token |
| POST | /api/matches/demo/simulate `{balls}` | admin |
| WS | /ws?matchId=demo&since=N | - |

## AI usage log
| When | Tool | What it did |
|---|---|---|
| 24 Dec | Claude (Sonnet 5.6) | Wrote the application code, tests and first docs from the problem statement |
| 25 Dec | Claude | Guided deployment; fixed commentary that referred to earlier balls, a simulator stall during redeploys, and database usage when idle |
| Running app | Gemini | Commentary, question classification, chat moderation, innings summary |

I deployed the app, ran the tests and checked the live site.
