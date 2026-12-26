import { useState, useEffect, useRef } from 'react'
import { Copy, ExternalLink, Radio } from 'lucide-react'
import { api } from '../live'
import { overs } from '../../shared/cricket'
import type { Score } from './scoring'

export function ScoreStrip({ score: s }: { score: Score }) {
  return (
    <div className="bug" aria-live="polite">
      <strong>{s.batting}</strong>
      <b>
        {s.runs}/{s.wickets}
      </b>
      {s.balls !== null && <span>{overs(s.balls)} ov</span>}
      <span>{s.target ? 'Target ' + s.target : 'v ' + s.bowling}</span>
    </div>
  )
}
export function Overlay({ id }: { id: string }) {
  const [score, setScore] = useState<Score | null>(null)
  useEffect(() => {
    document.documentElement.classList.add('overlayBody')
    document.title = 'Krikbuzz • Score overlay'
    let ws: WebSocket,
      timer: number,
      closed = false,
      revision = 0
    function accept(data: { score: Score | null; revision: number }) {
      if (closed) return
      if (!data.score) {
        closed = true
        ws.close()
        setScore(null)
      } else if (data.revision >= revision) {
        revision = data.revision
        setScore(data.score)
      }
    }
    async function connect() {
      if (closed) return
      const url = new URL('/ws', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      url.searchParams.set('matchId', id)
      ws = new WebSocket(url)
      ws.onmessage = (e) => accept(JSON.parse(e.data))
      ws.onopen = () =>
        api('/api/studio/' + id)
          .then(accept)
          .catch(() => ws.close())
      ws.onclose = () => {
        if (!closed) {
          setScore(null)
          timer = window.setTimeout(connect, 2000)
        }
      }
    }
    connect()
    return () => {
      closed = true
      clearTimeout(timer)
      ws?.close()
    }
  }, [id])
  return score ? (
    <div className="overlayOutput">
      <ScoreStrip score={score} />
    </div>
  ) : null
}

type Link = { id: string; revision: number; score: Score }
export function Publish({ score, userId, login }: { score: Score; userId?: number; login: () => void }) {
  const [link, setLink] = useState<Link>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [paused, setPaused] = useState(false)
  const saving = useRef(false)
  const address = location.origin + '/?overlay=' + link?.id
  const storage = 'studio-overlay-' + userId
  useEffect(() => {
    setLink(undefined)
    const id = userId && localStorage.getItem(storage)
    if (!id) return
    setPaused(true)
    api('/api/studio/' + id)
      .then(setLink)
      .catch(() => localStorage.removeItem(storage))
  }, [userId])
  useEffect(() => {
    if (!link || !userId || paused || saving.current || JSON.stringify(link.score) === JSON.stringify(score)) return
    saving.current = true
    setBusy(true)
    api('/api/studio/' + link.id, { score, revision: link.revision }, 'PUT')
      .then((data) => setLink({ ...link, score, revision: data.revision }))
      .catch((e) => {
        setPaused(true)
        setError(e.message)
      })
      .finally(() => {
        saving.current = false
        setBusy(false)
      })
  }, [score, link, paused, userId])
  async function toggle() {
    if (!userId) return login()
    setBusy(true)
    setError('')
    try {
      if (link) {
        await api('/api/studio/' + link.id, undefined, 'DELETE')
        localStorage.removeItem(storage)
        setLink(undefined)
      } else {
        const created = await api('/api/studio', score)
        localStorage.setItem(storage, created.id)
        setLink(created)
        setPaused(false)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Overlay unavailable')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel studioCard publish">
      <h2 className="row">
        <Radio size={19} />
        Broadcast overlay
      </h2>
      <p>
        Add the link as an OBS browser source. Anyone with the link can see the score. Stop the overlay before
        leaving.
      </p>
      {link && (
        <>
          <div className="row">
            <input aria-label="Overlay link" readOnly value={address} onFocus={(e) => e.target.select()} />
            <button
              aria-label="Copy overlay link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(address)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                } catch {
                  setError('Select the link to copy it manually.')
                }
              }}
            >
              {copied ? 'Copied' : <Copy size={17} />}
            </button>
            <a href={address} aria-label="Preview overlay" target="_blank" rel="noreferrer">
              <ExternalLink size={17} />
            </a>
          </div>
          <p role="status">
            {paused
              ? 'Paused. Resume to replace the published score.'
              : busy
                ? 'Syncing…'
                : 'Live · stop the overlay to revoke access.'}
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row">
        {paused && link && (
          <button
            disabled={busy}
            onClick={() => {
              setPaused(false)
              setError('')
            }}
          >
            Resume
          </button>
        )}
        <button className="outline" disabled={busy} onClick={toggle}>
          {link ? 'Stop overlay' : userId ? 'Publish score' : 'Log in to publish'}
        </button>
      </div>
    </section>
  )
}
