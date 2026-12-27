import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import type { Store } from './store.ts'
import type { User } from '../shared/cricket.ts'

const derive = promisify(scrypt)
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const login = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(6).max(128),
})
const signup = login.extend({ name: z.string().trim().min(1).max(40) })

async function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  const key = (await derive(password, salt, 64)) as Buffer
  return salt + ':' + key.toString('hex')
}

export async function ensureAdmin(store: Store, email?: string, password?: string) {
  if (!email || !password) return
  const admin = login.parse({ email, password })
  const existing = store.one<User>('SELECT role FROM users WHERE email=?', admin.email)
  if (existing?.role === 'fan') throw Error('Admin email is already registered as a fan')
  if (!existing)
    store.run(
      "INSERT OR IGNORE INTO users(email,name,password,role) VALUES(?,'Admin',?,'admin')",
      admin.email,
      await passwordHash(password),
    )
}

// Failed logins per IP and email. In memory, so each process enforces its own window.
const attempts = new Map<string, { count: number; reset: number }>()
const maxFailures = 8
const failureWindow = 15 * 60000

// Optional shared test account for evaluators, recreated on hosts with temporary disks.
export async function ensureFan(store: Store, email?: string, password?: string) {
  if (!email || !password) return
  const fan = login.parse({ email, password })
  if (!store.one('SELECT 1 FROM users WHERE email=?', fan.email))
    store.run(
      "INSERT INTO users(email,name,password,role) VALUES(?,'Demo Fan',?,'fan')",
      fan.email,
      await passwordHash(password),
    )
}

export function auth(store: Store) {
  const router = Router()
  const blocked = (key: string) => {
    const entry = attempts.get(key)
    if (entry && entry.reset <= Date.now()) attempts.delete(key)
    return (attempts.get(key)?.count ?? 0) >= maxFailures
  }
  const failed = (key: string) => {
    if (attempts.size > 10000) for (const [k, v] of attempts) if (v.reset <= Date.now()) attempts.delete(k)
    const entry = attempts.get(key) ?? { count: 0, reset: Date.now() + failureWindow }
    entry.count++
    attempts.set(key, entry)
  }
  const requireUser: RequestHandler = (req, res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1]
    const user =
      token &&
      store.one<User>(
        `SELECT id,email,name,role FROM users JOIN sessions ON user=id
      WHERE hash=? AND expires>?`,
        digest(token),
        Date.now(),
      )
    if (!user) return void res.status(401).json({ error: 'Please sign in to continue.' })
    res.locals.user = user
    res.locals.hash = digest(token!)
    next()
  }
  for (const action of ['signup', 'login'])
    router.post('/' + action, async (req, res) => {
      const data = (action === 'signup' ? signup : login).parse(req.body)
      const { email, password } = data
      if ('name' in data) {
        const saved = store.run(
          'INSERT OR IGNORE INTO users(email,name,password) VALUES(?,?,?)',
          email,
          data.name as string,
          await passwordHash(password),
        )
        if (!saved.changes) return res.status(409).json({ error: 'Email already registered. Try logging in.' })
      }
      const row = store.one<User & { password: string }>('SELECT * FROM users WHERE email=?', email)
      if (action === 'login') {
        const key = req.ip + ' ' + email
        if (blocked(key))
          return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' })
        const hash = await passwordHash(password, row?.password.split(':')[0])
        if (!row || !timingSafeEqual(Buffer.from(hash), Buffer.from(row.password))) {
          failed(key)
          return res.status(401).json({ error: 'Incorrect email or password.' })
        }
        attempts.delete(key)
      }
      const { id, name, role } = row!
      const token = randomBytes(32).toString('hex')
      store.run('INSERT INTO sessions VALUES(?,?,?)', digest(token), id, Date.now() + 7 * 86400000)
      res.json({ token, user: { id, name, email, role } })
    })
  router.get('/me', requireUser, (_req, res) => res.json({ user: res.locals.user }))
  router.post('/logout', requireUser, (_req, res) => {
    store.run('DELETE FROM sessions WHERE hash=?', res.locals.hash)
    res.sendStatus(204)
  })
  return { router, requireUser }
}
