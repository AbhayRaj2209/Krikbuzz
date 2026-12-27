import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, ExternalLink, MessagesSquare, RefreshCw, Share2, Star } from 'lucide-react'
import { api } from './live'
import { FanChat } from './Feed'
import { Ask } from './Ask'
import { Modal } from './Dialogs'
import type { Chat } from '../shared/cricket'
import type { ScoreFeed, Fixture } from '../shared/scores'
import './scores.css'
import { TeamBadge } from './TeamBadge'

const nations = new Set([
  'India',
  'Australia',
  'England',
  'South Africa',
  'New Zealand',
  'Pakistan',
  'Sri Lanka',
  'West Indies',
  'Bangladesh',
  'Afghanistan',
  'Ireland',
  'Zimbabwe',
])

function saved<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function useScores() {
  const [feed, setFeed] = useState<ScoreFeed | undefined>(() => saved('fixtures', undefined))
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [route, setRoute] = useState(location.hash)
  useEffect(() => {
    const navigate = () => {
      setRoute(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    let done = false,
      timer: number
    async function load() {
      let delay = 60000
      try {
        const response = await api<ScoreFeed>('/api/scores')
        if (done) return
        setFeed(response)
        setError('')
        delay = Math.min(900000, Math.max(15000, (response.refreshIn ?? response.nextCheck - Date.now()) + 1000))
        try {
          localStorage.setItem('fixtures', JSON.stringify(response))
        } catch {}
      } catch (e) {
        if (!done) setError((e as Error).message)
      }
      if (!done) timer = window.setTimeout(load, delay)
    }
    load()
    const restart = () => setRetry((n) => n + 1)
    window.addEventListener('online', restart)
    return () => {
      done = true
      clearTimeout(timer)
      window.removeEventListener('online', restart)
    }
  }, [retry])
  const selected = route.startsWith('#game/') ? route.slice(6) : ''
  const full = route === '#scores' || !!selected
  return { feed, full, selected, error, refresh: () => setRetry((n) => n + 1) }
}

type ScoresProps = ReturnType<typeof useScores> & { login: () => void; signedIn: boolean }
export function Scores({ feed, full, selected, error, refresh, login, signedIn }: ScoresProps) {
  const [stars, setStars] = useState<string[]>(() => saved('favourites', []))
  const [search, setSearch] = useState('')
  const [onlyStars, setOnlyStars] = useState(false)
  function pin(id: string) {
    const next = stars.includes(id) ? stars.filter((s) => s !== id) : [id, ...stars].slice(0, 40)
    setStars(next)
    localStorage.setItem('favourites', JSON.stringify(next))
  }
  const stale = feed?.stale || !!error
  // Favourites first, then by stage, with full-member international games ahead of domestic ones.
  const priority = (m: Fixture) =>
    (stars.includes(m.id) ? 0 : 8) +
    ['Live', 'Scores', 'Fixture', 'Result'].indexOf(m.stage) * 2 +
    Number(!m.teams.every((t) => nations.has(t.name.replace(/ Women$/, ''))))
  const matches = [...(feed?.matches ?? [])].sort((a, b) => priority(a) - priority(b))
  const current = matches.find((m) => m.id === selected)
  const show = full
    ? matches.filter(
        (m) =>
          (!onlyStars || stars.includes(m.id)) &&
          m.teams.some((t) => t.name.toLowerCase().includes(search.trim().toLowerCase())),
      )
    : matches
  const time = feed ? new Date(feed.updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <section className={'scores ' + (full ? 'expanded' : '')} aria-label="Real cricket scores">
      {full && (
        <div className="scoreLinks row">
          <a href={selected ? '#scores' : '#match'} className="row">
            <ArrowLeft size={16} />
            {selected ? 'All scores' : 'Back to demo'}
          </a>
          {selected && <a href="#match">Play demo</a>}
        </div>
      )}
      <div className="scoreTitle row">
        <h2>{stale ? 'Saved scores' : 'Live scores'}</h2>
        {feed && (
          <span>
            {feed.source} · {time}
          </span>
        )}
        {error && (
          <button aria-label="Retry scores" onClick={refresh}>
            <RefreshCw size={15} />
          </button>
        )}
        {!full && (
          <a href="#scores" className="row">
            View all <ChevronRight size={15} />
          </a>
        )}
      </div>
      {stale && (
        <p role="status">
          {feed ? 'Updates delayed. Showing the last available scores.' : 'Scores unavailable. Retrying shortly.'}
        </p>
      )}
      {!feed && !error && <p role="status">Fetching scores…</p>}
      {feed &&
        (current ? (
          <Game
            key={current.id}
            game={current}
            stale={!!stale}
            starred={stars.includes(current.id)}
            pin={() => pin(current.id)}
            updated={feed.updated}
            source={feed.source}
            login={login}
            signedIn={signedIn}
          />
        ) : (
          <>
            {selected && <p>This fixture has left the feed. You can follow another match below.</p>}
            {full && (
              <div className="scoreFilters row">
                <input
                  type="search"
                  placeholder="Find a team"
                  aria-label="Find a team"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <button aria-pressed={onlyStars} onClick={() => setOnlyStars(!onlyStars)}>
                  <Star size={17} />
                  Favourites
                </button>
              </div>
            )}
            <div className="fixtures">
              {show.map((m) => (
                <article key={m.id} className="panel fixture">
                  <a href={'#game/' + m.id}>
                    <div className="row">
                      <small className={stale ? '' : m.stage}>{stale ? 'Saved' : m.stage}</small>
                      {m.format}
                    </div>
                    {m.teams.map((t) => (
                      <div className="row" key={t.name}>
                        <span title={t.name}>{t.name}</span>
                        <b>
                          {t.score || '–'}
                          {t.batting ? ' *' : ''}
                        </b>
                      </div>
                    ))}
                    {full && <p>{m.status}</p>}
                  </a>
                  <button
                    aria-pressed={stars.includes(m.id)}
                    aria-label={'Favourite ' + m.teams.map((t) => t.name).join(' vs ')}
                    onClick={() => pin(m.id)}
                  >
                    <Star size={16} />
                  </button>
                </article>
              ))}
            </div>
            {!show.length && (
              <p>
                {!matches.length
                  ? 'No matches reported right now.'
                  : onlyStars
                    ? 'No matching favourites. Star a fixture to follow it.'
                    : 'No matching teams.'}
              </p>
            )}
          </>
        ))}
      {full && (
        <p className="scoreCredit">
          Scores from {feed?.source ?? 'the provider'} may be delayed. * indicates the batting side. Ball-by-ball
          predictions are available in the <a href="#match">simulated match</a>.
        </p>
      )}
    </section>
  )
}

function Game({
  game,
  login,
  signedIn,
  pin,
  starred,
  stale,
  updated,
  source,
}: {
  game: Fixture
  updated: number
  source: string
  login: () => void
  signedIn: boolean
  pin: () => void
  starred: boolean
  stale: boolean
}) {
  const endpoint = '/api/matches/' + game.id
  const [chat, setChat] = useState<Chat[]>([])
  const [online, setOnline] = useState(false)
  const [notice, setNotice] = useState('')
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    let done = false,
      ws: WebSocket,
      timer: number
    function connect() {
      const url = new URL('/ws', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      url.searchParams.set('matchId', game.id)
      ws = new WebSocket(url)
      ws.onopen = async () => {
        try {
          const data = await api<{ chat: Chat[] }>(endpoint + '/chat')
          if (done || ws.readyState !== WebSocket.OPEN) return
          setOnline(true)
          setChat((prev) => [...data.chat, ...prev.filter((m) => m.id > (data.chat.at(-1)?.id ?? 0))].slice(-50))
        } catch {
          ws.close()
        }
      }
      ws.onmessage = ({ data }) => {
        const e = JSON.parse(data)
        if (e.type === 'chat' && e.matchId === game.id)
          setChat((prev) => (prev.some((m) => m.id === e.message.id) ? prev : [...prev, e.message].slice(-50)))
      }
      ws.onclose = () => {
        if (!done) {
          setOnline(false)
          timer = window.setTimeout(connect, 4000)
        }
      }
    }
    connect()
    return () => {
      done = true
      clearTimeout(timer)
      ws.close()
    }
  }, [game.id])
  async function share() {
    const text = game.teams.map((t) => t.name + ' ' + t.score).join(' vs ') + ' · ' + game.status
    try {
      if (navigator.share) await navigator.share({ text, url: game.link })
      else {
        await navigator.clipboard.writeText(text + (game.link ? ' ' + game.link : ''))
        setNotice('Score copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNotice('Sharing unavailable')
    }
    setTimeout(() => setNotice(''), 3000)
  }
  return (
    <>
      <section className="hero realGame" aria-label="Real match scoreboard">
        <div className="matchInfo row">
          <span className={'live ' + (stale ? '' : game.stage)}>{stale ? 'Saved' : game.stage}</span>
          {game.format} {game.venue}
        </div>
        <div className="teams">
          {game.teams.map((t) => (
            <div className="team" key={t.name}>
              <TeamBadge name={t.name} />
              <div>
                <h2>{t.name}</h2>
                <strong>
                  {t.score || '–'}
                  {t.batting ? ' *' : ''}
                </strong>
              </div>
            </div>
          ))}
          <span className="versus">VS</span>
        </div>
        <p className="equation">{game.status}</p>
        <p className="feedNote">
          {source} score · updated{' '}
          {new Date(updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          {source === 'ESPNcricinfo' && ' · Batters, bowlers and overs are on the full scorecard'}
        </p>
        <div className="strip row">
          <button aria-pressed={starred} onClick={pin}>
            <Star size={16} />
            {starred ? 'Following' : 'Follow'}
          </button>
          <button onClick={share}>
            <Share2 size={16} />
            {notice || 'Share'}
          </button>
          {game.link && (
            <a href={game.link} target="_blank" rel="noopener noreferrer" className="row">
              Full scorecard <ExternalLink size={15} />
            </a>
          )}
        </div>
      </section>
      <button
        className="panel studioLink row"
        style={{ marginTop: 14, width: '100%' }}
        onClick={() => setAsking(true)}
      >
        <MessagesSquare size={18} /> Ask the match
      </button>
      {asking && (
        <Modal title="Ask the match" close={() => setAsking(false)}>
          <Ask
            id={game.id}
            label={game.teams.map((t) => t.name).join(' vs ')}
            detail={stale ? 'Saved score · Updates delayed' : 'Latest reported score · Updates may be delayed'}
          />
        </Modal>
      )}
      <section className="panel gameChat">
        <h2 className="row">
          <MessagesSquare size={20} />
          Fan chat <small>{online ? 'Connected' : 'Connecting…'}</small>
        </h2>
        {online ? (
          <FanChat chat={chat} signedIn={signedIn} login={login} endpoint={endpoint} />
        ) : (
          <p>Waiting for the match room…</p>
        )}
      </section>
    </>
  )
}
