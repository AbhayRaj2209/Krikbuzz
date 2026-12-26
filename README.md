# Krikbuzz Live

A mobile cricket match centre with real-world scores and an interactive India vs Australia T20 simulator. The demo starts mid-innings, delivers a ball every 2.7 seconds and loops after the chase. Each new match gets a new round number and carries on the same sequence.

[Desktop preview](docs/desktop.png) · [Mobile preview](docs/mobile.png) · [Real match preview](docs/scores.png)

## Run locally

Use Node 22.14+ and npm. The project uses Node’s built-in SQLite and TypeScript support. Node 22 may print experimental warnings.

```sh
npm ci
npm run setup:ai
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). For development, use `npm run dev` instead of the build and start commands. Use the production build for offline caching and push alerts. The server binds to loopback by default.

- **Local AI** uses the optional `local-ai/` package and [Qwen2.5 0.5B Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF). Setup downloads the CPU runtime and verifies the 491 MB model under `data/`. The local model requires no account or API key.
- **Hosted AI** can replace local inference. Skip setup and set `LLM_KEY`, `LLM_URL` and `LLM_MODEL` in a copy of `.env.example` named `.env`. The endpoint must accept OpenAI-compatible chat completions. This sends prompts, including chat content and questions, to that provider.
- **Rules mode** keeps the match usable if no model loads. Check `matches[0].ai` at [the matches endpoint](http://localhost:3000/api/matches) for the configured mode. Use local or hosted AI for the evaluation.
- **Admin** is optional. Set a new `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` before starting. They create one admin on first boot. Changing the environment later does not reset passwords or promote an existing fan. All public signups are fans.
- **Storage** defaults to `data/krikbuzz.sqlite`. Keep the directory on persistent local disk. It contains private data, VAPID keys, and the downloaded model. It is ignored by Git along with environment files.

## Ask the match

Open **Ask the match** from the demo header, a live fixture or the Studio desk. The latest 24 exchanges for each match and viewer stay in this tab’s session storage. Reopen the panel to continue or use **Clear conversation**. Voice input depends on the browser.

In the demo, try “Who is the top scorer?” followed by “What is his strike rate?” You can ask for a recap, a batter against a bowler, the powerplay, the last 12 deliveries, over 7, ball 3.2, a partnership, the target or the result. The score below each reply identifies the point in play used to answer it. **Previous match** opens a completed round from SQLite. An open conversation stays on its original round when the simulator loops.

The demo resolves player and over references against recorded deliveries. The model selects a statistic, and code calculates the answer. Questions can be misunderstood. A real fixture uses the provider’s latest snapshot, which may be delayed. Studio answers locally from the approved scoreboard. Neither has the demo’s delivery history.

## Broadcast Studio

Open [Studio](http://localhost:3000/?studio) in a current desktop Edge or Chrome browser. No additional API key is needed. [Operator preview](docs/studio.png) · [One-match pilot proposal](docs/Krikbuzz-Broadcast-Pilot.pdf) · [Outreach draft](docs/broadcaster-outreach.md)

1. Select **Test feed**, enable **Auto-apply**, then choose **Start reading**. The synthetic scoreboard changes every seven seconds. The text recognizer reads the same video pixels you see. Use **Reset match** before testing a new source.
2. For a ground camera or capture card, select **Camera** on localhost or HTTPS and grant browser access. Audio is off by default. When multiple cameras are available, choose the input after opening the first one. Alternatively select **Video file** for a permitted recording.
3. In **Scoreboard reader**, drag **Select area** over a single line such as `86/2 10.4` or `86-2`. Three matching readings are required. Automatic mode also checks the model confidence and the change in runs, wickets and balls. Large jumps and corrections require review. Overs stay unknown if absent. A stable but incorrect read is still possible. Keep a scorer monitoring the output.
4. For field footage, switch to **Umpire signals** and frame one front-facing umpire. Start with arms down and then hold the signal. Both arms up suggests a six. Both arms extended sideways suggests a wide. Confirm or dismiss each suggestion. The wide shortcut adds one extra. Use **Match settings** to correct additional runs. Singles, other boundaries, wickets and uncertain calls need operator input. This prototype does not track the ball or infer every delivery.
5. **Start recording** saves the raw camera feed in chunks in this browser's IndexedDB. Stop the recording, download it and verify playback. Storage capacity, encoding support and battery life vary. Use short clips during the pilot and keep a separate production recorder. Removing a clip deletes the browser copy. Exported files are independent.
6. Sign in and **Publish score**. Paste the resulting read-only URL into an OBS browser source on the same machine, e.g. a 1920 × 1080 transparent layer. Only score data goes to the server. To keep the overlay current leave the desk open. Anyone with that link can view the score until **Stop overlay** revokes access. Closing the desk alone leaves the last stored score available. After reopening choose **Resume** to sync changes. Use an off-air preview first.

**Storage and models.** The desk keeps recent changes in the current tab. SQLite holds the published scoreboard, account and revision number. Recordings remain on the operator's device. The server serves [Tesseract.js](https://github.com/naptha/tesseract.js) recognition assets and the [Google MediaPipe Pose Landmarker Lite model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) from local files. The scoring logic uses only body landmarks in the selected region. There is no face recognition or external video analysis.

## Live scores

Go to [Live scores](http://localhost:3000/#scores) to search by team, favourite a match, open its chat or share its score. Favourites stay in the current browser. Every fixture has its own chat room with the demo's authentication, moderation and throttling.

The default local reader uses [ESPNcricinfo RSS](https://www.cricinfo.com/ci/content/rss/feeds_rss_cricket.html) without a key. It checks for new snapshots every two minutes while open. The timestamp is the feed publication time. A star next to a score marks the batting team. Open **Scorecard** for provider details. If a fetch fails, cached results are labelled as saved. For a public deployment, use a provider with suitable publishing rights.

For [CricketData current matches](https://cricketdata.org/live-cricket-score-api/), get a [provider key](https://cricketdata.org/signup.aspx) and add `CRICKET_API_KEY` to the server's `.env`. Restart the server. This switches providers and includes overs, venue, format and results where available. The time shown is the retrieval time. `CRICKET_REFRESH_SECONDS` defaults to 900 for this provider. Set it to fit your request allowance. Each server instance shares one cached request between all clients.

Both integrations supply snapshots. They cannot reliably identify every delivery, lock an over before the first ball, or reconstruct a missed wicket. Ball-by-ball analysis, predictions, commentary and push alerts stay on the labelled demo.

## Try the match

1. Open two browser windows. Compare the ball numbers as the match progresses. Open **Charts** for a Manhattan of runs per over and a worm of both innings against the target, with wickets marked. Go offline in one window, wait a few balls, and reconnect.
2. Sign up, choose a run range, and lock it. On phones, use **Predict**. Watch the leaderboard after the predicted over finishes. The mobile trophy opens the rankings.
3. Post a message from **Fan chat**. Check the other window, then try an insult to see a moderation rejection.
4. Use the sparkle button to ask “Who is the top scorer?” or “How many sixes so far?” Try a weather question to see the refusal.
5. Reload offline after visiting online to view the saved scorecard. Voice requires a browser with speech recognition and microphone access. The bell subscribes to Web Push on supported browsers over localhost or HTTPS. Configure `VAPID_SUBJECT` with a real contact before deployment.

## Tests

| Command | Coverage |
| --- | --- |
| `npm test` | Rules, innings rollover, AI guardrails, login lockout and an isolated HTTP/WebSocket contract suite. CI runs it with the format check and build on every push. |
| `npm run test:studio` | Built studio with a synthetic Edge camera, recording, playback, OCR on a changing test pattern, pose model loading, operator controls and a second browser as the overlay viewer |
| `npm run test:ui` | Built client in headless Edge at five widths, account flows, predictions, chat, questions, offline reload and reconnect. Run the build first. Set `BROWSER=chrome` for installed Chrome. |
| `npm run test:live` | Against a running app, opens 50 clients, checks 200 ordered deliveries under one second and reconnects for replay. Use the server host to avoid clock skew. Override `TEST_URL` to change the base URL. |
| `npm run test:redis` | Two independent app instances using a shared SQLite file. Set `TEST_REDIS_URL` to a dedicated Redis instance before running. |

## API

The demo match ID is `demo`. Authenticated requests use `Authorization: Bearer <token>`. Overs and innings in requests are one-based. The 8th over is displayed as 7.1 through 7.6 in commentary.

| Request | Body or result |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/studio` | Publish a score using a signed-in account. Returns a new overlay ID and revision. |
| `GET /api/studio/:id` | Read the overlay score. Subscribe with `/ws?matchId=<id>` for subsequent changes. |
| `PUT /api/studio/:id`, `DELETE /api/studio/:id` | Owner-only update with `{score,revision}`, or stop and revoke the link. |
| `GET /api/scores` | Real fixtures, provider, timestamp, cache freshness and next check |
| `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat` | Chat for a fixture returned by the scores endpoint. Use `/ws?matchId=<id>` for updates. |
| `POST /api/auth/signup` | `{email,password,name}` returns a token and public user |
| `POST /api/auth/login` | `{email,password}` returns a token and public user. Eight failures for one email from one address return HTTP 429 for 15 minutes. |
| `GET /api/auth/me`, `POST /api/auth/logout` | Read or revoke the current session |
| `GET /api/matches` | List with live totals, sequence, AI mode and `nextOver` |
| `GET /api/matches/demo` | Current round, recent chat, rankings and summaries |
| `GET /api/matches/demo/balls?since=42` | Ordered `balls` after sequence 42 across rounds |
| `WS /ws?matchId=demo&since=42` | Replay, followed by live events. Filter on `type === "ball"` for deliveries. |
| `POST /api/matches/demo/predictions` | Fan token and `{innings,over,bucket}`. Optional round protects stale screens. Buckets are `0-5`, `6-10`, `11+`. |
| `GET /api/matches/demo/predictions` | Your predictions and points |
| `GET /api/matches/demo/leaderboard` | Top 100 fans this round |
| `GET /api/matches/demo/chat`, `POST /api/matches/demo/chat` | Latest 50 messages. Posting requires a token and `{text}`. |
| `POST /api/matches/:id/ask` | Send `{question}`. For demo follow-ups, include the previous response’s `round` and `context`. The reply includes `answer`, `source` and either demo `seq` or provider `updated` time. |
| `POST /api/matches/demo/simulate` | Admin token advances one delivery |

## Walkthrough notes

**Replay.** The simulator writes a ball and settles the over in one SQLite transaction before broadcasting. Every socket carries a cursor. The hub replays rows strictly after it in batches of 250, then joins the live set synchronously. The browser ignores duplicates and reconnects from its last accepted sequence if there is a gap. Slow clients are disconnected before their buffers grow without bound. The scorecard counts legal deliveries separately from wides and no-balls.

**Predictions.** A write transaction checks the next open over. The first delivery locks the over even if it is a wide. A primary key on round, innings, over and user prevents two accepted picks. An exact bucket earns 10 points, an adjacent bucket 3, and the other bucket 0. A shortened final over settles when the innings ends. Picks for unplayed overs are void.

**AI.** The server sends a factual caption immediately. Inference runs asynchronously and may update that sequence’s commentary. The local model decodes within an allowed set of lines built from that ball. Hosted output must match an allowed line. Questions select a supported intent and the server formats numbers from stored deliveries. Unrecognised questions receive a refusal. The innings summary ranks three computed facts. Chat uses a word filter plus a classifier, with HTTP 422 for blocked content and HTTP 429 after five accepted messages in ten seconds. The filter remains active during model failures or saturation. Small models can miss nuanced abuse.

**Scaling.** `server/hub.ts` optionally relays events through Redis pub/sub. Run two processes on different ports with the same `REDIS_URL`, local database path and VAPID keys. An interval check under the SQLite write lock prevents both processes from advancing the match together. Redis handles fan-out while SQLite handles replay. This configuration is for processes on one host.

At 100,000 fans, socket buffers, outbound bandwidth, reconnect bursts and database contention need separate capacity planning. Split the simulator from horizontally scaled socket servers, move storage to shared Postgres, cache score snapshots and rankings, batch replay, and monitor delivery latency and backpressure. Move inference and push delivery to bounded worker queues. Load-test the deployed link separately.

## Code map

- `client/` contains React panels, browser session state, and WebSocket recovery.
- `shared/cricket.ts` holds shared types, scorecard calculations and prediction rules.
- `server/` separates the HTTP contract, auth middleware, database, simulator, hub, notifications and AI.
- `public/` contains the original stadium artwork, icon, manifest and service worker.
- `tests/` contains contract, browser, load and Redis checks.
