import type { Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { Redis } from 'ioredis'
import type { Store } from './store.ts'

export function createHub(
  server: Server,
  store: Store,
  redisUrl?: string,
  validRoom = (id: string): boolean => id === 'demo',
) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const cursors = new Map<WebSocket, number>()
  const rooms = new Map<WebSocket, string>()
  const alive = new Set<WebSocket>()
  const channel = 'krikbuzz:demo'
  const origin = randomUUID()
  const publisher = redisUrl ? new Redis(redisUrl, { maxRetriesPerRequest: 1 }) : undefined
  const subscriber = publisher?.duplicate()
  function send(ws: WebSocket, data: string) {
    if (ws.bufferedAmount > 4 * 1024 * 1024) return ws.terminate()
    if (ws.readyState === WebSocket.OPEN) ws.send(data)
  }
  // Replay in batches. A client joins the live set only once it has caught up.
  function replay(ws: WebSocket, since: number) {
    if (ws.readyState !== WebSocket.OPEN) return
    if (ws.bufferedAmount > 512 * 1024) return void setTimeout(() => replay(ws, since), 20)
    const batch = store.balls(since, 250)
    for (const ball of batch) send(ws, JSON.stringify(ball))
    const cursor = batch.at(-1)?.seq ?? since
    if (batch.length === 250) setImmediate(() => replay(ws, cursor))
    else cursors.set(ws, cursor)
  }
  function broadcast(event: { type: string; seq?: number; matchId?: unknown }) {
    const data = JSON.stringify(event)
    for (const [ws, cursor] of cursors) {
      if (rooms.get(ws) !== (event.matchId ?? 'demo')) continue
      if (event.type === 'ball' && event.seq) {
        if (event.seq <= cursor) continue
        if (event.seq > cursor + 1) {
          cursors.delete(ws)
          setImmediate(() => replay(ws, cursor))
          continue
        }
        cursors.set(ws, event.seq)
      }
      send(ws, data)
    }
  }
  if (subscriber) {
    subscriber.subscribe(channel).catch(console.error)
    subscriber.on('message', (_, message) => {
      const packet = JSON.parse(message)
      if (packet.origin !== origin) broadcast(packet.event)
    })
  }
  function publish(event: { type: string; [key: string]: unknown } | import('../shared/cricket.ts').Ball) {
    broadcast(event)
    publisher?.publish(channel, JSON.stringify({ origin, event })).catch(console.error)
  }
  server.on('upgrade', (req, socket, head) => {
    const url = URL.parse(req.url!, 'http://localhost')
    if (!url) return socket.destroy()
    const { pathname, searchParams } = url
    if (pathname !== '/ws') return socket.destroy()
    const since = Number(searchParams.get('since') || 0)
    const matchId = searchParams.get('matchId')
    if (!matchId || !validRoom(matchId) || !Number.isSafeInteger(since) || since < 0) return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws)
      rooms.set(ws, matchId)
      ws.on('pong', () => alive.add(ws))
      ws.on('error', () => ws.terminate())
      ws.on('close', () => {
        cursors.delete(ws)
        rooms.delete(ws)
        alive.delete(ws)
      })
      if (matchId === 'demo') replay(ws, since)
      else cursors.set(ws, 0)
    })
  })
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.delete(ws)) ws.terminate()
      else ws.ping()
    }
  }, 20000)
  server.on('close', () => {
    clearInterval(heartbeat)
    publisher?.disconnect()
    subscriber?.disconnect()
  })
  return { publish, close: () => wss.clients.forEach((ws) => ws.terminate()) }
}
