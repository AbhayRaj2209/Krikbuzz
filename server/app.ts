import express, { type ErrorRequestHandler } from 'express'
import { createServer } from 'node:http'
import { z } from 'zod'
import { buckets, nextPick, overs, rate, teams, type Outcome } from '../shared/cricket.ts'
import { Store } from './store.ts'
import { auth } from './auth.ts'
import { matchAI } from './ai.ts'
import { createHub } from './hub.ts'
import { notifications } from './notifications.ts'
import { createScores } from './scores.ts'
import { studio, visionAssets } from './studio.ts'
import { snapshotAnswer } from '../shared/assistant.ts'

export function createApp(
  store: Store,
  ai = matchAI(),
  options: { redis?: string; vapid?: string; scores?: ReturnType<typeof createScores> } = {},
) {
  store.seed()
  const app = express()
  const server = createServer(app)
  const scores = options.scores ?? createScores(process.env.CRICKET_API_KEY)
  const validRoom = (id: string) => id === 'demo' || scores.has(id)
  const hub = createHub(
    server,
    store,
    options.redis,
    (id) => validRoom(id) || (id.startsWith('studio-') && !!store.one('SELECT 1 FROM overlays WHERE id=?', id)),
  )
  const push = notifications(store, options.vapid)
  const { router, requireUser } = auth(store)
  const root = '/api/matches/:id'
  app.disable('x-powered-by')
  // Behind a host's proxy (Render, Fly), read the real client address for login limits.
  app.set('trust proxy', 'loopback, uniquelocal')
  app.use((_req, res, next) => {
    // No X-Frame-Options: producers may embed the overlay page in other tools.
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'geolocation=(), payment=()',
    })
    next()
  })
  app.use(express.json({ limit: '8kb' }))
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/health', (_, res) => res.json({ status: 'ok' }))
  app.get('/api/scores', async (_, res) => {
    try {
      res.json(await scores.get())
    } catch {
      res.status(503).json({ error: 'The score provider is unavailable. Retrying shortly.' })
    }
  })
  app.use('/api/auth', router)
  app.use('/api/push', push.router)
  app.use('/api/studio', studio(store, requireUser, hub))
  app.use('/vision', visionAssets())
  function match() {
    const b = store.last()!
    return {
      id: 'demo',
      name: 'India vs Australia',
      teams: teams.map((t) => t.name),
      status: 'live',
      seq: b.seq,
      innings: b.innings,
      round: b.round,
      runs: b.total,
      wickets: b.wickets,
      overs: overs(b.legalBalls),
      runRate: Number(rate(b.total, b.legalBalls)),
      nextOver: nextPick(b),
      ai: ai.mode,
    }
  }
  app.get('/api/matches', (_, res) => res.json({ matches: [match()] }))
  app.use(root, (req, res, next) => {
    if (req.params.id !== 'demo' && !(['/chat', '/ask'].includes(req.path) && validRoom(req.params.id)))
      return res.status(404).json({ error: 'Match not found.' })
    next()
  })
  app.get(root, (_, res) => {
    const summaries = store.all<{ round: number; innings: number; highlights: string }>(
      'SELECT * FROM summaries WHERE round=?',
      store.last()!.round,
    )
    res.json({
      match: match(),
      balls: store.balls(),
      chat: store.chat(),
      leaderboard: store.leaders(),
      summaries: summaries.map((s) => ({ ...s, highlights: JSON.parse(s.highlights) })),
    })
  })
  app.get(root + '/balls', (req, res) => {
    const since = z.coerce
      .number()
      .int()
      .nonnegative()
      .parse(req.query.since ?? 0)
    res.json({ balls: store.balls(since) })
  })
  app.get(root + '/leaderboard', (_, res) => res.json({ leaderboard: store.leaders() }))
  app.get(root + '/predictions', requireUser, (_, res) => {
    const predictions = store.all(
      'SELECT round,innings,over,bucket,points FROM predictions WHERE user=? AND round>=? ORDER BY round,innings,over',
      res.locals.user.id,
      store.last()!.round,
    )
    res.json({ predictions })
  })
  app.post(root + '/predictions', requireUser, (req, res) => {
    const { round, innings, over, bucket } = z
      .object({
        round: z.number().int().optional(),
        innings: z.number().int().min(1).max(2),
        over: z.number().int().min(1).max(20),
        bucket: z.enum(buckets),
      })
      .parse(req.body)
    const result = store.predict(res.locals.user.id, innings, over, bucket, round)
    if ('error' in result) return res.status(409).json(result)
    res.json(result)
    hub.publish({ type: 'leaderboard', leaderboard: store.leaders() })
  })
  app.get(root + '/chat', (req, res) => res.json({ chat: store.chat(String(req.params.id)) }))
  app.post(root + '/chat', requireUser, async (req, res) => {
    const matchId = String(req.params.id)
    const text = z.string().trim().min(1).max(300).parse(req.body?.text)
    const user = res.locals.user
    const limited = () =>
      store.one<{ n: number }>('SELECT COUNT(*) n FROM chat WHERE user=? AND time>?', user.id, Date.now() - 10000)!
        .n >= 5
    const tooFast = () => res.status(429).json({ error: 'Five messages per 10 seconds. Take a short break.' })
    if (limited()) return tooFast()
    if (!(await ai.moderate(text)))
      return res.status(422).json({ error: 'Keep it friendly. Please rephrase your message.' })
    const message = store.transaction(() => {
      if (limited()) return
      const time = Date.now()
      const { lastInsertRowid: id } = store.run(
        'INSERT INTO chat(user,text,time,matchId) VALUES(?,?,?,?)',
        user.id,
        text,
        time,
        matchId,
      )
      return { id, name: user.name, text, time }
    })
    if (!message) return tooFast()
    hub.publish({ type: 'chat', message, matchId })
    res.json(message)
  })
  app.post(root + '/ask', async (req, res) => {
    const { question, round, context } = z
      .object({
        question: z.string().trim().min(1).max(250),
        round: z.number().int().positive().optional(),
        context: z
          .object({
            player: z.string().max(60).optional(),
            innings: z.number().int().min(1).max(2).optional(),
            over: z.number().int().min(1).max(20).optional(),
            topic: z.string().max(24).optional(),
          })
          .optional(),
      })
      .parse(req.body)
    if (req.params.id !== 'demo') {
      const feed = await scores.get().catch(() => null)
      const game = feed?.matches.find((m) => m.id === req.params.id)
      if (!feed || !game) return res.status(404).json({ error: 'This match is no longer in the score feed.' })
      return res.json({
        ...snapshotAnswer(question, game),
        source: (feed.stale ? 'Saved · ' : '') + feed.source,
        updated: feed.updated,
      })
    }
    const balls = store.roundBalls(round)
    const b = balls.at(-1)
    if (!b) return res.status(404).json({ error: 'No deliveries for this match.' })
    res.json({
      ...(await ai.chat(question, balls, context)),
      seq: b.seq,
      round: b.round,
      source: teams[b.innings - 1].code + ' ' + b.total + '/' + b.wickets + ' · ' + overs(b.legalBalls) + ' ov',
    })
  })
  function tick(outcome?: Outcome, minInterval = 0) {
    const ball = store.advance(outcome, minInterval)
    if (!ball) return
    hub.publish(ball)
    if (
      ball.finished ||
      (ball.legal && ball.ball === 6) ||
      (ball.innings === 1 && ball.over === 1 && ball.ball === 1)
    )
      hub.publish({ type: 'leaderboard', leaderboard: store.leaders() })
    void ai.commentary(ball).then((commentary) => {
      if (commentary === ball.commentary) return
      store.save({ ...ball, commentary })
      hub.publish({ type: 'commentary', seq: ball.seq, commentary })
    })
    if (ball.wicket) push.wicket(ball.commentary)
    if (ball.finished) {
      const { round, innings } = ball
      void ai.summary(store.balls().filter((b) => b.innings === innings)).then((highlights) => {
        store.run('INSERT OR REPLACE INTO summaries VALUES(?,?,?)', round, innings, JSON.stringify(highlights))
        hub.publish({ type: 'summary', round, innings, highlights })
      })
    }
    return ball
  }
  app.post(root + '/simulate', requireUser, (_, res) => {
    if (res.locals.user.role !== 'admin') return res.status(403).json({ error: 'Admin only.' })
    res.json(tick())
  })
  app.use('/api', (_, res) => res.status(404).json({ error: 'Unknown endpoint.' }))
  const errors: ErrorRequestHandler = (error, _, res, _next) => {
    if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues[0].message })
    if (error.status === 400 || error.status === 413)
      return res.status(error.status).json({ error: 'Invalid request body.' })
    console.error(error)
    res.status(500).json({ error: 'Something went wrong. Please try again.' })
  }
  app.use(errors)
  return { server, app, tick, hub }
}
