import webPush from 'web-push'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { Router } from 'express'
import { z } from 'zod'
import type { Store } from './store.ts'

export function notifications(store: Store, path?: string) {
  if (path && !existsSync(path)) writeFileSync(path, JSON.stringify(webPush.generateVAPIDKeys()), { mode: 0o600 })
  const keys = path ? JSON.parse(readFileSync(path, 'utf8')) : webPush.generateVAPIDKeys()
  const router = Router()
  router.get('/', (_, res) => res.json({ key: keys.publicKey }))
  const endpoint = z
    .string()
    .url()
    .refine((value) => {
      const url = new URL(value)
      return (
        url.protocol === 'https:' &&
        !url.port &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/.test(
          url.hostname,
        )
      )
    })
  router.post('/', (req, res) => {
    const sub = z.object({ endpoint, keys: z.object({ p256dh: z.string(), auth: z.string() }) }).parse(req.body)
    store.run('INSERT OR REPLACE INTO subscriptions VALUES(?,?)', sub.endpoint, JSON.stringify(sub))
    res.sendStatus(204)
  })
  router.delete('/', (req, res) => {
    store.run('DELETE FROM subscriptions WHERE endpoint=?', endpoint.parse(req.body?.endpoint))
    res.sendStatus(204)
  })
  function wicket(message: string) {
    for (const { body } of store.all<{ body: string }>('SELECT body FROM subscriptions')) {
      const sub = JSON.parse(body)
      webPush
        .sendNotification(sub, message, {
          TTL: 60,
          vapidDetails: { ...keys, subject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.example' },
        })
        .catch((e) => {
          if ([404, 410].includes(e.statusCode))
            store.run('DELETE FROM subscriptions WHERE endpoint=?', sub.endpoint)
        })
    }
  }
  return { router, wicket }
}
