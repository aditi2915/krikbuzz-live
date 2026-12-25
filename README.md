# Krikbuzz Live
Real-time cricket match centre with AI. Node, Express, ws, Postgres, optional Redis, plain HTML/JS PWA.
Built with AI assistance (Claude), as the challenge rules allow.

    npm install
    npm start     # http://localhost:3000, no database or AI key needed to try it
    npm test      # contract and unit tests

Deployment: DEPLOY.md. Configuration: .env.example.

## Architecture
    simulator -> Postgres (stored with seq) -> hub -> WebSocket -> every fan
                                                 \-> Redis pub/sub -> second instance
                 commentary worker (every 15s, batched) -> LLM -> "commentary" update

## API
| Method | Path | Auth |
|---|---|---|
| GET | /api/health | - |
| POST | /api/auth/signup, /api/auth/login | - |
| GET | /api/matches, /api/matches/demo/balls?since=N, /scorecard, /leaderboard, /chat | - |
| POST | /api/matches/demo/predictions, /chat, /ask | Bearer token |
| POST | /api/matches/demo/simulate `{balls}` | admin |
| WS | /ws?matchId=demo&since=N | - |

WebSocket message types: `ball`, `commentary`, `chat`, `leaderboard`, `summary`.

## Decisions
- `over` is 1-based (first over is 1). The screen shows cricket notation (0.1 is the first ball).
- Predictions are open only for the next over that has not started. 10 points exact, 3 for an adjacent range.
- The match loops: `seq` never resets, `game` counts matches. The last 10 games are kept.
- Ball, scoreboard and prediction rules are all server-side.

## Known limits
- One instance runs the simulator; if it stops, balls stop until it restarts (it resumes from the database).
- With no AI key, or when the free quota runs out, commentary uses templates, "Ask" uses keyword
  matching and moderation uses a word list.
- AI commentary is only generated while someone is watching, to save quota.
- The word list and number checks are guardrails, not a guarantee.
