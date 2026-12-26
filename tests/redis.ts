import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { Redis } from 'ioredis'
import { Store } from '../server/store.ts'
import { createApp } from '../server/app.ts'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const redis = process.env.TEST_REDIS_URL
assert.ok(redis, 'Set TEST_REDIS_URL to a dedicated test Redis server')
const file = join(mkdtempSync(join(tmpdir(), 'krikbuzz-')), 'match.sqlite')
const stores = [new Store(file), new Store(file)]
const instances = stores.map((store) => createApp(store, undefined, { redis }))
const broker = new Redis(redis)
const timeout = AbortSignal.timeout(8000)
try {
  const clients = await Promise.all(
    instances.map(async ({ server }) => {
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      assert.ok(address && typeof address === 'object')
      const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=demo&since=${stores[0].last()!.seq}`)
      await once(ws, 'open')
      return ws
    }),
  )
  while (Number((await broker.pubsub('NUMSUB', 'krikbuzz:demo'))[1]) !== 2) {
    timeout.throwIfAborted()
    await new Promise((r) => setTimeout(r, 50))
  }
  for (const instance of instances) {
    const messages = clients.map((ws) => once(ws, 'message', { signal: timeout }))
    const b = instance.tick(4)!
    for (const [msg] of await Promise.all(messages)) assert.deepEqual(JSON.parse(msg.toString()), b)
  }
  assert.equal(instances[0].tick(1, 2400), undefined)
  console.log('Two server instances: bidirectional fan-out and shared simulator lock passed.')
} finally {
  broker.disconnect()
  for (const { hub, server } of instances) {
    hub.close()
    server.close()
  }
  stores.forEach((store) => store.db.close())
}
