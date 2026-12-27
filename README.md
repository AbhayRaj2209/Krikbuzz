# Krikbuzz Live

A cricket match centre you can run on your own computer. Follow a live India vs Australia T20 ball by ball, predict overs, chat with other fans, ask questions about the match, and check real scores from around the world. There is also a **Broadcast Studio** that reads a scoreboard from a camera and sends the score to a live TV graphic.

![Desktop preview](docs/desktop.png)

[Mobile](docs/mobile.png) · [Live scores](docs/scores.png) · [Fan chat](docs/match-chat.png) · [Studio](docs/studio.png)

## Features

- **Live simulated match.** A new ball every 2.7 seconds. When the chase ends, a fresh match starts.
- **Commentary, scorecard and charts.** Ball-by-ball commentary, a full scorecard, and Manhattan and worm charts.
- **Predict the over.** Sign up, then guess how many runs the next over will go for. Earn points and climb the leaderboard.
- **Fan chat.** Real-time chat for every match, with abuse filtering and rate limits.
- **Ask the match.** Ask things like "Who is the top scorer?" followed by "What is his strike rate?" The numbers are calculated from the recorded balls, so the AI can't make them up.
- **Real scores.** Live fixtures from ESPNcricinfo, with search, favourites and sharing.
- **Works offline.** Installable as an app. If your connection drops, you still see the last score, and missed balls replay when you reconnect.
- **Wicket alerts.** Optional push notifications.
- **Broadcast Studio.** Reads a scoreboard from video, spots umpire signals, records clips and publishes a score overlay for OBS.

## Quick start

You need **Node.js 22.14 or newer**.

```sh
npm ci              # install packages
npm run setup:ai    # optional: download the local AI model (491 MB)
npm run build       # build the app
npm start           # start the server
```

Open **http://localhost:3000**.

For development with auto-reload, run `npm run dev` instead of `build` and `start`. Offline mode and push alerts only work with the production build.

### Settings (optional)

The app works with no setup. To change something, copy `.env.example` to `.env` and fill in what you need:

| Setting | What it does |
| --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates one admin account the first time the server starts |
| `LLM_URL`, `LLM_MODEL`, `LLM_KEY` | Uses a hosted AI (any OpenAI-compatible API) instead of the local model. Chat messages and questions are sent to that provider. |
| `CRICKET_API_KEY` | Uses [CricketData](https://cricketdata.org/live-cricket-score-api/) for real scores instead of ESPNcricinfo |
| `REDIS_URL` | Runs more than one server process together |
| `PORT`, `HOST`, `DB_PATH` | Server port, address and database location |

Never commit `.env`. Git already ignores it.

**AI modes:** the app uses the local model if it's installed, a hosted AI if you configure one, and otherwise simple built-in rules so it keeps working.

**Your data** is stored in `data/`: the database, push notification keys and the AI model. Git ignores this folder.

## How to try it

1. **Watch the match.** Open two browser windows and see the same balls arrive in both.
2. **Predict.** Sign up, pick a run range for the next over and lock it in. The leaderboard updates when the over ends.
3. **Chat.** Send a message in one window and see it appear in the other. Try something rude to see moderation block it.
4. **Ask.** Click **Ask the match** and try "Who is the top scorer?", "How many sixes so far?" or "Give me a recap". Ask about the weather and it politely declines.
5. **Go offline.** In DevTools, set the tab to offline and reload. The saved score still shows. Turn the network back on and the missed balls catch up.
6. **Real scores.** Open **Live scores** to search, favourite and share real fixtures.

## Broadcast Studio

Open **http://localhost:3000/?studio** in desktop Chrome or Edge.

1. **Test it:** pick **Test feed**, turn on **Auto-apply**, then click **Start reading**. The reader picks up score changes from the video.
2. **Real camera:** pick **Camera** or **Video file**, then drag **Select area** over the score, for example `86/2 10.4`.
3. **Umpire signals:** frame one umpire facing the camera. Both arms up suggests a six, and arms out sideways suggests a wide. You confirm each suggestion.
4. **Record:** **Start recording** saves clips in your browser. Download them when you're done.
5. **Go on air:** sign in and click **Publish score**. Paste the link into an OBS browser source. **Stop overlay** turns the link off.

Large or unusual score changes always wait for a person to approve them. Video never leaves your computer; only the score is sent to the server. See the [pilot proposal](docs/broadcast-pilot.html) for how this could be trialled with a real production.

## Tests

| Command | What it checks |
| --- | --- |
| `npm test` | Cricket rules, predictions, AI safety, login and the full API |
| `npm run test:ui` | The app in a headless browser at 5 screen sizes (run `npm run build` first) |
| `npm run test:studio` | The Broadcast Studio end to end: camera, recording, OCR, pose model and overlay |
| `npm run test:live` | 50 fans connected at once to a running server, with balls arriving in order |
| `npm run test:redis` | Two servers sharing one match (needs `TEST_REDIS_URL`) |

GitHub Actions checks formatting, builds the app and runs `npm test` on every push.

## Project structure

```
client/      React app: scoreboard, commentary, chat, predictions, charts
  studio/    Broadcast Studio: video, OCR, pose detection, recording, overlay
server/      Express API, WebSockets, SQLite database, simulator, AI, login
shared/      Cricket rules and types used by both client and server
public/      Icons, artwork, app manifest and offline service worker
local-ai/    Optional local AI model runner
tests/       API, browser, Studio, load and Redis tests
docs/        Screenshots and broadcast pilot material
```

## API

The demo match ID is `demo`. Send your login token as `Authorization: Bearer <token>`.

| Request | What it does |
| --- | --- |
| `POST /api/auth/signup` | Create an account with `{email, password, name}` |
| `POST /api/auth/login` | Log in with `{email, password}`. 8 wrong passwords from one address lock that email for 15 minutes. |
| `GET /api/auth/me`, `POST /api/auth/logout` | Current user, or log out |
| `GET /api/matches` | List matches with the live score |
| `GET /api/matches/demo` | Full match: balls, chat, leaderboard and summaries |
| `GET /api/matches/demo/balls?since=42` | Balls after number 42 |
| `WS /ws?matchId=demo&since=42` | Live updates, replaying anything you missed first |
| `POST /api/matches/demo/predictions` | Predict an over with `{innings, over, bucket}`. Buckets are `0-5`, `6-10` and `11+`. |
| `GET /api/matches/demo/predictions` | Your predictions and points |
| `GET /api/matches/demo/leaderboard` | Top 100 fans |
| `GET`, `POST /api/matches/:id/chat` | Read or send chat messages |
| `POST /api/matches/:id/ask` | Ask a question with `{question}` |
| `GET /api/scores` | Real fixtures |
| `POST /api/studio`, `GET`, `PUT`, `DELETE /api/studio/:id` | Publish, read, update or stop a Studio overlay |
| `POST /api/matches/demo/simulate` | Admin only: bowl one ball now |
| `GET /api/health` | Health check |

## How it works

- **No missed balls.** Every ball gets an increasing number and is saved to SQLite before it's sent. A reconnecting browser says the last number it saw, and the server replays everything after it.
- **Fair predictions.** Picks close as soon as the over's first ball is bowled, even if it's a wide. The database allows only one pick per fan per over. An exact range scores 10 points, the next range 3, and the far range 0.
- **AI that can't invent stats.** The AI only works out what you're asking for. The server calculates every number from the stored balls. Commentary appears instantly, and the AI can improve the wording afterwards.
- **Safe chat.** A word filter plus an AI check blocks abuse, and each fan can send at most 5 messages per 10 seconds.
- **Scaling.** Redis can share live updates between several server processes. For 100,000 fans you would move to Postgres, split the simulator from the socket servers and add worker queues for AI and push notifications.
