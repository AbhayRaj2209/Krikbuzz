# Architecture

Krikbuzz Live is one Node.js server that serves a React app, a JSON API and a WebSocket feed, with SQLite for storage. The same TypeScript cricket rules run in the browser and on the server.

## Diagram

```mermaid
flowchart LR
  subgraph Browser
    UI[React app<br/>scoreboard, chat, predictions, charts]
    SW[Service worker<br/>offline cache]
    Studio[Broadcast Studio<br/>OCR + pose detection, local only]
  end

  subgraph Server[Node.js server]
    API[Express API<br/>auth, chat, predictions, ask, studio]
    Hub[WebSocket hub<br/>replay + live fan-out]
    Sim[Simulator<br/>one ball every 2.7 s]
    AI[AI layer<br/>local model, hosted API or rules]
    Scores[Score feed reader]
  end

  DB[(SQLite)]
  Redis[(Redis<br/>optional)]
  Feed[ESPNcricinfo RSS<br/>or CricketData]
  Push[Web Push services]

  UI -- HTTP --> API
  UI <-- WebSocket --> Hub
  SW -. caches .- UI
  Studio -- score only --> API
  Sim --> DB
  Sim --> Hub
  Sim --> AI
  API --> DB
  API --> AI
  Hub -- replay since seq --> DB
  Hub <-. multi-process .-> Redis
  Scores --> Feed
  API --> Scores
  Sim -- wicket alerts --> Push
```

## Life of one ball

1. A timer calls `tick()` in `server/app.ts`.
2. `store.advance()` in `server/store.ts` opens a write transaction, asks `server/simulator.ts` for the next delivery, saves it with the next sequence number and settles predictions if the over ended.
3. Only after the commit does the hub broadcast the ball to every connected browser.
4. The AI may rewrite the commentary line afterwards. That update is sent as a separate `commentary` event, so the score never waits for the model.
5. In the browser, `client/live.ts` checks the sequence number. A gap closes the socket and reconnects with `since=<last seq>`, and the server replays the missing balls in order.

## Data model (SQLite)

| Table | Columns | Purpose |
| --- | --- | --- |
| `users` | `id`, `email` (unique), `name`, `password` (scrypt salt:hash), `role` (`fan` or `admin`) | Accounts |
| `sessions` | `hash` (SHA-256 of token), `user`, `expires` | Login sessions. Only the hash is stored. |
| `balls` | `seq` (primary key), `round`, `body` (JSON `Ball`) | Every delivery, in order. Index on `(round, seq)`. |
| `predictions` | `user`, `round`, `innings`, `over`, `bucket`, `points` | Primary key `(round, innings, over, user)` allows one pick per fan per over |
| `chat` | `id`, `user`, `text`, `time`, `matchId` | Chat for the demo and every real fixture. Indexes for rate limits and room history. |
| `summaries` | `round`, `innings`, `highlights` (JSON) | AI-ranked innings highlights |
| `subscriptions` | `endpoint`, `body` | Web Push subscriptions for wicket alerts |
| `overlays` | `id`, `owner`, `body` (JSON score), `revision` | Published Studio scores. The revision blocks stale overwrites. |

The `Ball` type in `shared/cricket.ts` holds the innings state after that delivery: total, wickets, legal balls, runs in the over, target and whether the innings finished. Any ball can draw the scoreboard without re-reading history.

## Key decisions and trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| **SQLite** (built into Node) | No database server to run. Transactions make "save ball + settle over" atomic. | One machine only. Many fans writing at once would need Postgres. |
| **Sequence numbers + replay** instead of "send latest score" | A fan who drops out sees every missed ball, in order, including wickets | Each reconnect reads from the database. At very large scale, replay needs caching. |
| **Ball stored as JSON with running totals** | Fast reads, and the scoreboard needs no recalculation | Harder to query single fields with SQL. Fine for a feed that is only appended to. |
| **AI picks, code calculates** | The model only chooses the question type or a commentary line from allowed options. Numbers always come from stored balls, so it can't invent stats. | Less flexible than free-form answers. Unusual questions get a polite refusal. |
| **Three AI modes** (local, hosted, rules) | Works offline with no API key, and still works when no model loads | The small local model can misread questions or miss subtle abuse |
| **Predictions lock on the first ball of the over** | Even a wide reveals how the over is going | Fans must pick before the over starts |
| **Studio video stays in the browser** | Privacy, and no video upload costs | Recognition quality depends on the operator's computer and camera |
| **Redis optional** | Single process by default. Redis pub/sub lets several processes share live events. | Multi-process mode still shares one SQLite file, so it only works on one host |
| **One server for app, API and sockets** | Simple to run and deploy | Can't be hosted on serverless platforms like Vercel, which don't keep WebSockets or a timer running |

## Scaling to 100,000 fans

- Run the simulator as its own process and many stateless WebSocket servers behind a load balancer, connected through Redis or a message broker.
- Move storage to Postgres, and cache the latest score, recent balls and the leaderboard.
- Replay from the cache, and use a database only for older gaps.
- Move AI and push notifications to worker queues with limits, so traffic spikes never slow the live feed.
- Monitor delivery delay, socket buffers and reconnect bursts.
