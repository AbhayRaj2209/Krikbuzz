import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import type { Ball } from '../shared/cricket.ts'

const url = process.env.TEST_URL || 'http://127.0.0.1:3000'
const root = url + '/api/matches/demo'
const { balls } = (await (await fetch(root)).json()) as { balls: Ball[] }
const since = balls.at(-1)!.seq
const sockets: WebSocket[] = []
function collect(cursor: number, n: number) {
  return new Promise<{ seq: number; delay: number }[]>((resolve, reject) => {
    const ws = new WebSocket(url.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor)
    sockets.push(ws)
    const received: { seq: number; delay: number }[] = []
    const timeout = setTimeout(() => reject(Error('Timed out after ' + received.length + ' deliveries')), 20000)
    ws.on('error', reject)
    ws.on('message', (data) => {
      const b = JSON.parse(data.toString())
      if (b.type !== 'ball') return
      if (b.seq !== cursor + received.length + 1) return reject(Error('Out-of-order delivery ' + b.seq))
      received.push({ seq: b.seq, delay: Date.now() - b.time })
      if (received.length === n) {
        clearTimeout(timeout)
        ws.close()
        resolve(received)
      }
    })
  })
}
try {
  const fans = await Promise.all(Array.from({ length: 50 }, () => collect(since, 4)))
  const times = fans.flat().map((e) => e.delay)
  console.log('50 fans × 4 consecutive deliveries. Worst delay:', Math.max(...times), 'ms')
  assert.ok(
    times.every((delay) => delay >= 0 && delay < 1000),
    'Run the test on the server host for clock alignment',
  )
  const cursor = since + 1
  const replay = await collect(cursor, 4)
  assert.deepEqual(
    replay.map((b) => b.seq),
    [cursor + 1, cursor + 2, cursor + 3, cursor + 4],
  )
  console.log('Reconnected: three missed balls, then the next live ball in order.')
} finally {
  sockets.forEach((ws) => ws.terminate())
}
