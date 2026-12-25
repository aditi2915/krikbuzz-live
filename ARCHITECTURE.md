# Architecture

## Diagram
```mermaid
flowchart LR
  S[Simulator] --> G[Game: lock, store, score]
  G --> DB[(Postgres)]
  G --> H[WebSocket hub]
  H --> F[Fans]
  F -->|REST: auth, predictions, chat, ask| API[Express API]
  API --> DB
  API --> L[LLM]
  G -->|batched commentary| L
  H <-.->|optional| R[(Redis pub/sub)]
```

## Data model
| Table | Key | Holds |
|---|---|---|
| users | id; email unique | name, password hash, role |
| balls | (match_id, seq) | game, innings, over, the ball as JSON |
| predictions | (match_id, game, innings, over_no, user_id) | bucket, points |
| chat | id | user, name, message, time |

## How the important parts work
- **Replay:** a new socket queues live messages, receives stored balls after `since`, then the queue.
- **Predictions:** only the next unstarted over is open. The over locks before the database write. The primary key stops duplicates.
- **Grounded answers:** the model picks a question type; the server computes every number from stored balls.
- **Commentary:** a template line goes out with the ball. AI lines follow in batches and are filtered; rejected lines keep the template.

## Trade-offs
| Choice | Gain | Cost |
|---|---|---|
| One simulator instance | Simple ordering of `seq` | Balls stop if it stops; it resumes from the database |
| Pause after 5 minutes with no viewers or API calls | Stays inside free database hours | The match does not advance while nobody is using it |
| Batched commentary | Stays inside free AI limits | AI text arrives some seconds after the ball |
| Keep the last 10 games | Bounded storage | Older balls cannot be replayed |
| Plain HTML and JavaScript | No build step, small download | More manual UI code than a framework |
| `over` is 1-based in the API | Simple to read | Screen uses cricket notation (0.1 is the first ball) |

Commentary filters reduce invented claims but cannot catch all of them.

## Scaling to 100,000 fans
The first limits are one Node process sending to every socket, and every client refetching the scorecard and
leaderboard at the same moment. Next steps: more WebSocket instances behind Redis, cached reads, jittered
refetches, and a separate simulator service.
