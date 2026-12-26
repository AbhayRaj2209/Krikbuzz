import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { nextPick, points, type Ball, type Bucket, type Entry, type Outcome } from '../shared/cricket.ts'
import { deliver } from './simulator.ts'

const schema = `
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, password TEXT, role TEXT DEFAULT 'fan'
);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user INTEGER REFERENCES users, expires INTEGER);
CREATE TABLE IF NOT EXISTS balls (seq INTEGER PRIMARY KEY, round INTEGER, body TEXT);
CREATE INDEX IF NOT EXISTS rounds ON balls(round,seq);
CREATE TABLE IF NOT EXISTS predictions (
  user INTEGER REFERENCES users, round INTEGER, innings INTEGER, over INTEGER, bucket TEXT, points INTEGER,
  PRIMARY KEY(round,innings,over,user)
);
CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, text TEXT, time INTEGER);
CREATE INDEX IF NOT EXISTS chat_time ON chat(user,time);
CREATE TABLE IF NOT EXISTS summaries (round INTEGER, innings INTEGER, highlights TEXT, PRIMARY KEY(round,innings));
CREATE TABLE IF NOT EXISTS subscriptions (endpoint TEXT PRIMARY KEY, body TEXT);
CREATE TABLE IF NOT EXISTS overlays (id TEXT PRIMARY KEY, owner INTEGER REFERENCES users, body TEXT, revision INTEGER);
`
export class Store {
  db: DatabaseSync
  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(schema)
    this.transaction(() => {
      if (!this.one("SELECT name FROM pragma_table_info('chat') WHERE name='matchId'"))
        this.db.exec("ALTER TABLE chat ADD COLUMN matchId TEXT NOT NULL DEFAULT 'demo'")
      this.db.exec('CREATE INDEX IF NOT EXISTS chat_match ON chat(matchId,id)')
    })
    this.run('DELETE FROM sessions WHERE expires<=?', Date.now())
  }
  one<T>(query: string, ...args: SQLInputValue[]) {
    return this.db.prepare(query).get(...args) as T | undefined
  }
  all<T>(query: string, ...args: SQLInputValue[]) {
    return this.db.prepare(query).all(...args) as T[]
  }
  run(query: string, ...args: SQLInputValue[]) {
    return this.db.prepare(query).run(...args)
  }
  transaction<T>(task: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = task()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  roundBalls(round = this.last()?.round ?? 0) {
    const rows = this.all<{ body: string }>('SELECT body FROM balls WHERE round=? ORDER BY seq', round)
    return rows.map(({ body }) => JSON.parse(body) as Ball)
  }
  balls(since?: number, limit = -1) {
    if (since === undefined) return this.roundBalls()
    const rows = this.all<{ body: string }>('SELECT body FROM balls WHERE seq>? ORDER BY seq LIMIT ?', since, limit)
    return rows.map(({ body }) => JSON.parse(body) as Ball)
  }
  last(): Ball | undefined {
    const row = this.one<{ body: string }>('SELECT body FROM balls ORDER BY seq DESC LIMIT 1')
    if (row) return JSON.parse(row.body)
  }
  advance(outcome?: Outcome, minInterval = 0) {
    return this.transaction(() => {
      const history = this.balls()
      const last = history.at(-1)
      if (last && Date.now() - last.time < minInterval) return
      const ball = deliver(history, outcome)
      this.save(ball)
      if (ball.finished || (ball.legal && ball.ball === 6)) {
        const key = [ball.round, ball.innings, ball.over]
        for (const bucket of ['0-5', '6-10', '11+'] as const) {
          this.run(
            'UPDATE predictions SET points=? WHERE round=? AND innings=? AND over=? AND bucket=?',
            points(bucket, ball.overRuns),
            ...key,
            bucket,
          )
        }
        if (ball.finished)
          this.run(
            'DELETE FROM predictions WHERE round=? AND innings=? AND over>?',
            ball.round,
            ball.innings,
            ball.over,
          )
      }
      return ball
    })
  }
  save(ball: Ball) {
    this.run('INSERT OR REPLACE INTO balls VALUES(?,?,?)', ball.seq, ball.round, JSON.stringify(ball))
  }
  seed() {
    this.transaction(() => {
      if (this.last()) return
      const history: Ball[] = []
      const opening = [
        [1, 0, 4, 0, 1, 2],
        [0, 6, 1, 0, 1, 0],
        [4, 1, 'Wd', 2, 0, 'W', 0],
        [1, 0, 4, 1, 1, 2],
        [0, 0, 1, 6, 2, 1],
        [4, 1, 2, 0, 1, 0],
        [1, 'W', 0, 2, 1, 4],
        [0, 1, 4, 1],
      ] satisfies Outcome[][]
      const deliveries = opening.flat()
      deliveries.forEach((value, i) => {
        const ball = deliver(history, value)
        ball.time -= (deliveries.length - i) * 2700
        history.push(ball)
        this.save(ball)
      })
    })
  }
  predict(user: number, innings: number, over: number, bucket: Bucket, round?: number) {
    return this.transaction(() => {
      const next = nextPick(this.last())
      if (next.innings !== innings || next.over !== over || (round !== undefined && round !== next.round))
        return { error: 'Only the next over is open. Refresh your pick.' }
      const result = this.run(
        'INSERT OR IGNORE INTO predictions VALUES(?,?,?,?,?,NULL)',
        user,
        next.round,
        innings,
        over,
        bucket,
      )
      return result.changes ? { ...next, bucket, points: null } : { error: 'You already predicted this over.' }
    })
  }
  leaders() {
    return this.all<Entry>(`SELECT id,name,COALESCE(SUM(points),0) points,
      COALESCE(SUM(points=10),0) correct,COUNT(points) played
      FROM predictions JOIN users ON user=id WHERE round=(SELECT MAX(round) FROM balls)
      GROUP BY id ORDER BY points DESC, correct DESC,id LIMIT 100`)
  }
  chat(matchId = 'demo') {
    return this.all(
      `SELECT chat.id,users.name,text,time FROM chat JOIN users ON user=users.id WHERE matchId=? ORDER BY chat.id DESC LIMIT 50`,
      matchId,
    ).reverse()
  }
}
