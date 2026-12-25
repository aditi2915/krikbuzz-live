# Walkthrough preparation
Say these in your own words. Open each file while you read about it.

## Read in this order
1. `src/sim.js` - `nextBall(previous)` returns the next ball. No hidden state, so restarts and tests are easy.
2. `src/game.js` - `produce()`: build ball, lock predictions, insert, broadcast, score.
3. `src/hub.js` - WebSocket rooms, replay, Redis.
4. `src/app.js` - routes and permissions.
5. `src/answer.js`, `src/ai.js` - AI and guardrails.
6. `public/app.js` - reconnect and rendering.

## The three announced questions
**How does a reconnecting fan get missed balls?**
Every ball has an increasing `seq`, stored in Postgres. The client remembers the last one and reconnects with
`since`. The server first adds the socket to the room but queues live messages, then loads `seq > since` and
sends them in order, then sends queued messages newer than the last one sent. So there is no gap and no
duplicate ball. Without the queue, a ball bowled during the database query could be lost or arrive too early.
(The browser deliberately asks for 20 extra balls to pick up late commentary, and merges them by `seq`.)

**How do you stop the AI inventing stats?**
For "Ask", the model only chooses an intent such as `top_scorer`. The server calculates the number from stored
balls and writes the sentence. A player is used only if their name is in the question. Anything else is refused.
For commentary, the model gets only that ball's data, and `isGrounded()` rejects lines with other numbers,
players, or words like "fifty". Rejected lines keep the template. The summary is checked the same way.
Be honest: commentary checks are filters and can't catch every false claim.

**What breaks first at 100,000 fans?**
One Node process sending every ball to every socket (CPU, memory, bandwidth). Also, every client fetches the
scorecard and leaderboard at the same moment after an over, which hits the database together, and a mass
reconnect runs one replay query per client. Chat is worse than balls: many senders times many receivers.
Fixes: many WebSocket instances behind a load balancer with Redis pub/sub; cache scorecard, leaderboard and
recent balls in memory; add random delay before refetching (reconnect already has backoff and jitter);
sample or slow down chat; run the simulator as its own service.

## Likely follow-ups
- *Double predictions?* The database primary key (match, game, innings, over, user) with `ON CONFLICT DO NOTHING`.
- *Why can't someone predict after the over starts?* `head` is set before the database insert, and only `openOver(head)` is accepted.
- *Scoring twice?* Only rows with `points IS NULL` are updated.
- *Roles?* Signup ignores `role`. It comes from the database, inside a signed token; `require('admin')` checks it.
- *Passwords?* bcrypt hashes. Login gives the same error for a wrong email or password.
- *XSS in chat?* The client uses `textContent`, never `innerHTML`.
- *Slow client?* If over 1 MB is waiting, it is disconnected and replays on reconnect.
- *Why batch commentary?* Free AI limits; one call covers several balls and never delays the feed.
- *What would you improve?* Login rate limiting, failover for the simulator, token revocation, push notifications.

## Practise by changing something (then commit)
1. Change points for a near miss from 3 to 4 (SQL in `game.js`), see a test fail, change it back.
2. Add an "Ask" intent for dot balls: `INTENTS`, `keywordIntent`, `answer`, and one test.
3. Add random delay before `loadLeaders()` in `public/app.js`.
