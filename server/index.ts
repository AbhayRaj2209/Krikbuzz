import { existsSync, mkdirSync } from 'node:fs'
import express from 'express'
import { Store } from './store.ts'
import { loadAI, matchAI } from './ai.ts'
import { createApp } from './app.ts'
import { ensureAdmin, ensureFan } from './auth.ts'

if (existsSync('.env')) process.loadEnvFile()
mkdirSync('data', { recursive: true })
const store = new Store(process.env.DB_PATH || 'data/krikbuzz.sqlite')
await ensureAdmin(store, process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)
await ensureFan(store, process.env.DEMO_EMAIL, process.env.DEMO_PASSWORD)
const ai = matchAI(await loadAI())
const { server, app, tick, hub } = createApp(store, ai, { redis: process.env.REDIS_URL, vapid: 'data/vapid.json' })
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: false,
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,sqlite,sqlite-shm,sqlite-wal}',
          '**/.git/**',
          '**/data/**',
          '**/tmp/**',
        ],
      },
    },
  })
  app.use(vite.middlewares)
} else app.use(express.static('dist'))
const port = Number(process.env.PORT || 3000)
let timer: NodeJS.Timeout | undefined
server.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`Krikbuzz Live: http://localhost:${port} (AI: ${ai.mode})`)
  // A busy database or failed broadcast skips one delivery instead of stopping the server.
  timer = setInterval(() => {
    try {
      tick(undefined, 2450)
    } catch (error) {
      console.error('Delivery skipped:', error)
    }
  }, 2700)
})
function shutdown() {
  clearInterval(timer)
  hub.close()
  server.close(() => {
    store.db.close()
    process.exit(0)
  })
  setTimeout(() => process.exit(0), 3000).unref()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
