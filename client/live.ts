import { useEffect, useRef, useState } from 'react'
import type { Ball, Chat, Entry, Summary, User } from '../shared/cricket'

export const root = '/api/matches/demo'
export const token = () => localStorage.getItem('token')
export async function api<T = any>(url: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token() ? { Authorization: 'Bearer ' + token() } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  })
  if (response.status === 204) return undefined as T
  const data = await response.json()
  if (!response.ok) {
    if (response.status === 401 && token()) {
      localStorage.removeItem('token')
      window.dispatchEvent(new Event('signed-out'))
    }
    throw Error(data.error || 'Request failed. Please try again.')
  }
  return data
}
export function useUser() {
  const [user, setUser] = useState<User>()
  useEffect(() => {
    const sync = () =>
      token()
        ? api('/api/auth/me')
            .then((r) => setUser(r.user))
            .catch(() => setUser(undefined))
        : setUser(undefined)
    sync()
    window.addEventListener('signed-out', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('signed-out', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return { user, setUser }
}

type Snapshot = { balls: Ball[]; chat: Chat[]; leaderboard: Entry[]; summaries: Summary[]; match: { ai: string } }
function cached(): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem('score') || 'null')
  } catch {
    return null
  }
}
export function useMatch() {
  const [data, setData] = useState<Snapshot | null>(cached)
  const lastSeen = useRef(0)
  const [status, setStatus] = useState<'Connecting' | 'Live' | 'Offline'>('Connecting')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let done = false,
      socket: WebSocket | undefined,
      timeout: number,
      cursor = lastSeen.current,
      failures = 0
    function retryLater() {
      if (done) return
      setStatus('Offline')
      timeout = window.setTimeout(connect, Math.min(10000, 800 * 2 ** failures++))
    }
    async function connect() {
      try {
        if (!cursor) {
          const snapshot = await api<Snapshot>(root)
          if (done) return
          cursor = snapshot.balls.at(-1)!.seq
          lastSeen.current = cursor
          setData(snapshot)
        }
        const url = new URL('/ws', location.href)
        url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
        url.search = 'matchId=demo&since=' + cursor
        socket = new WebSocket(url)
        socket.onclose = retryLater
        socket.onopen = async () => {
          if (done) return
          failures = 0
          setStatus('Live')
          // Refresh non-ball events that may have happened while disconnected.
          const current = await api<Snapshot>(root).catch(() => null)
          if (current && !done)
            setData((d) => (d && d.balls.at(-1)!.seq === current.balls.at(-1)!.seq ? current : d))
        }
        socket.onmessage = ({ data }) => {
          if (done) return
          const msg = JSON.parse(data)
          if (msg.type === 'ball') {
            if (msg.seq <= cursor) return
            if (msg.seq !== cursor + 1) return socket?.close()
            cursor = msg.seq
            lastSeen.current = cursor
          }
          setData((d) => {
            if (!d) return d
            switch (msg.type) {
              case 'ball':
                return d.balls.at(-1)?.round === msg.round
                  ? { ...d, balls: [...d.balls, msg] }
                  : { ...d, balls: [msg], leaderboard: [], summaries: [] }
              case 'commentary':
                return {
                  ...d,
                  balls: d.balls.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b)),
                }
              case 'chat':
                return d.chat.some((c) => c.id === msg.message.id)
                  ? d
                  : { ...d, chat: [...d.chat, msg.message].slice(-50) }
              case 'leaderboard':
                return { ...d, leaderboard: msg.leaderboard }
              case 'summary':
                if (msg.round !== d.balls.at(-1)?.round) return d
                return { ...d, summaries: [...d.summaries.filter((s) => s.innings !== msg.innings), msg] }
              default:
                return d
            }
          })
        }
      } catch {
        retryLater()
      }
    }
    connect()
    const restart = () => setRetry((n) => n + 1)
    window.addEventListener('online', restart)
    return () => {
      done = true
      clearTimeout(timeout)
      socket?.close()
      window.removeEventListener('online', restart)
    }
  }, [retry])
  useEffect(() => {
    if (data && status === 'Live') {
      try {
        localStorage.setItem('score', JSON.stringify({ ...data, chat: [] }))
      } catch {
        /* private browsing */
      }
    }
  }, [data, status])
  return { data, status, retry: () => setRetry((n) => n + 1) }
}
