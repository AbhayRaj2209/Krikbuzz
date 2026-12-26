import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Radio, Trophy, Sparkles, Bell, BellRing, LogOut, Video } from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import './style.css'
import { useMatch, useUser, api } from './live'
import { Scoreboard } from './Scoreboard'
import { Modal, Auth } from './Dialogs'
import { DemoAsk, Reader } from './Ask'
import { Feed } from './Feed'
import { Predict, Leaders } from './Predict'
import { Scores, useScores } from './Scores'

function Alerts() {
  const [enabled, setEnabled] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => {
    navigator.serviceWorker
      ?.getRegistration()
      .then(async (r) => setEnabled(!!(await r?.pushManager?.getSubscription())))
  }, [])
  async function toggle() {
    try {
      if (
        !('PushManager' in window) ||
        !('serviceWorker' in navigator) ||
        !(await navigator.serviceWorker.getRegistration())
      )
        throw Error()
      if ((await Notification.requestPermission()) !== 'granted') throw Error()
      const reg = await navigator.serviceWorker.ready
      const current = await reg.pushManager.getSubscription()
      if (current) {
        await api('/api/push', { endpoint: current.endpoint }, 'DELETE')
        await current.unsubscribe()
      } else {
        const { key } = await api('/api/push')
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
        try {
          await api('/api/push', sub)
        } catch (e) {
          await sub.unsubscribe()
          throw e
        }
      }
      setEnabled(!current)
      setNote(current ? 'Wicket alerts off' : 'Wicket alerts on')
    } catch {
      setNote('Wicket alerts need notification permission and a supported browser on HTTPS or localhost.')
    }
    setTimeout(() => setNote(''), 5000)
  }
  return (
    <>
      <button
        className="bell"
        title="Wicket alerts"
        aria-label="Wicket alerts"
        aria-pressed={enabled}
        onClick={toggle}
      >
        {enabled ? <BellRing /> : <Bell />}
      </button>
      {note && (
        <div className="toast" role="status">
          {note}
        </div>
      )}
    </>
  )
}

function App() {
  const { user, setUser } = useUser()
  const { data, status, retry } = useMatch()
  const scores = useScores()
  useEffect(() => {
    document.title = scores.full ? 'Live cricket scores · Krikbuzz' : 'India vs Australia · Krikbuzz Demo'
  }, [scores.full])
  const [modal, setModal] = useState('')
  const close = () => setModal('')
  const login = () => setModal('Log in')
  const leaders = () => setModal('Leaderboard')
  const ball = data?.balls.at(-1)
  const prediction = ball && <Predict ball={ball} user={user} login={login} />
  return (
    <Reader.Provider value={user?.id}>
      <header>
        <div className="container row">
          <a className="logo row" href="/" aria-label="Krikbuzz home">
            <img src="/mark.svg" width="40" height="40" alt="" />
            Krikbuzz
          </a>
          <nav className="row">
            <a href="#match" className="row" aria-current={!scores.full ? 'page' : undefined}>
              <Radio />
              Demo match
            </a>
            <a href="#scores" className="row scoresLink" aria-current={scores.full ? 'page' : undefined}>
              Live scores
            </a>
            <a className="studioNav" aria-label="Broadcast studio" href="/?studio">
              <Video size={18} />
              <span>Studio</span>
            </a>
            {!scores.full && (
              <>
                <button onClick={leaders} aria-label="Leaderboard">
                  <Trophy />
                  <span>Leaderboard</span>
                </button>
                <button disabled={!ball} onClick={() => setModal('Ask the match')} aria-label="Ask the match">
                  <Sparkles />
                  <span>Ask the match</span>
                </button>
              </>
            )}
          </nav>
          <div className="account row">
            {!scores.full && <Alerts />}
            {user ? (
              <>
                <b>{user.name}</b>
                <button
                  aria-label="Log out"
                  title="Log out"
                  onClick={async () => {
                    await api('/api/auth/logout', {}).catch(() => {})
                    localStorage.removeItem('token')
                    setUser(undefined)
                  }}
                >
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <>
                <button className="login" onClick={login}>
                  Log in
                </button>
                <button className="primary" onClick={() => setModal('Sign up')}>
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="container" id="match">
        <h1 className="sr">
          {scores.full ? 'Live cricket scores' : 'India vs Australia simulated cricket match centre'}
        </h1>
        <Scores {...scores} login={login} signedIn={!!user} />
        {!scores.full && (
          <>
            {status === 'Offline' && (
              <div className="disconnected row" role="alert">
                Connection lost. {data ? 'Showing saved score. ' : ''}Reconnecting…
                <button onClick={retry}>Retry</button>
              </div>
            )}
            {data && ball ? (
              <>
                <Scoreboard balls={data.balls} status={status} />
                <div className="layout">
                  <Feed {...data} signedIn={!!user} login={login} prediction={prediction} />
                  <aside>
                    {prediction}
                    <a href="/?studio" className="panel studioLink row">
                      <Video size={18} />
                      Open broadcast studio
                    </a>
                    <Leaders entries={data.leaderboard} open={leaders} user={user} />
                  </aside>
                </div>
                <footer>Krikbuzz Live · Simulated T20 match</footer>
              </>
            ) : (
              <div className="empty" role="status">
                {status === 'Offline' ? 'Match unavailable' : 'Connecting to the match…'}
              </div>
            )}
          </>
        )}
      </main>
      {modal && (
        <Modal close={close} title={modal}>
          {modal === 'Leaderboard' ? (
            <Leaders entries={data?.leaderboard ?? []} user={user} />
          ) : modal === 'Ask the match' ? (
            <DemoAsk current={ball?.round ?? 1} mode={data?.match.ai || 'rules'} />
          ) : (
            <Auth
              signup={modal === 'Sign up'}
              done={(user) => {
                setUser(user)
                close()
              }}
            />
          )}
        </Modal>
      )}
    </Reader.Provider>
  )
}
const Studio = lazy(() => import('./studio/Studio'))
const query = new URLSearchParams(location.search)
createRoot(document.getElementById('root')!).render(
  query.has('studio') || query.has('overlay') ? (
    <Suspense fallback={null}>
      <Studio />
    </Suspense>
  ) : (
    <App />
  ),
)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
