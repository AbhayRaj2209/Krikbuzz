import { useEffect, useState } from 'react'
import { Pencil, Undo2, Radio, ArrowLeft } from 'lucide-react'
import { Modal, Auth } from '../Dialogs'
import { Ask, Reader } from '../Ask'
import { snapshotAnswer } from '../../shared/assistant'
import { useUser } from '../live'
import { overs } from '../../shared/cricket'
import { ScoreStrip, Publish, Overlay } from './Overlay'
import { VideoPanel } from './VideoPanel'
import { initial, advance, actions, type Score } from './scoring'
import type { Candidate } from './vision'
import './studio.css'

type Entry = { score: Score; label: string }
function editLabel(s: Score) {
  return s.runs + '/' + s.wickets + (s.balls === null ? '' : ' · ' + overs(s.balls) + ' ov')
}
function saved(): Entry[] {
  try {
    return JSON.parse(sessionStorage.getItem('desk') || 'null') ?? [{ score: initial, label: 'Start' }]
  } catch {
    return [{ score: initial, label: 'Start' }]
  }
}
function Editor({ score, save }: { score: Score; save: (s: Score) => void }) {
  return (
    <form
      className="scoreEdit"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const n = (key: string) => Number(data.get(key))
        const [o, b = 0] = String(data.get('overs')).split('.').map(Number)
        save({
          batting: String(data.get('batting')).trim(),
          bowling: String(data.get('bowling')).trim(),
          runs: n('runs'),
          wickets: n('wickets'),
          balls: data.get('overs') ? o * 6 + b : null,
          target: n('target') || null,
        })
      }}
    >
      <h2>Match settings</h2>
      <label>
        Batting team
        <input name="batting" defaultValue={score.batting} required pattern=".*\S.*" maxLength={32} />
      </label>
      <label>
        Bowling team
        <input name="bowling" defaultValue={score.bowling} required pattern=".*\S.*" maxLength={32} />
      </label>
      <div className="row">
        <label>
          Runs
          <input type="number" name="runs" min="0" max="9999" defaultValue={score.runs} required />
        </label>
        <label>
          Wickets
          <input type="number" name="wickets" min="0" max="10" defaultValue={score.wickets} required />
        </label>
      </div>
      <div className="row">
        <label>
          Overs
          <input
            name="overs"
            inputMode="decimal"
            pattern="[0-9]{1,3}([.][0-5])?"
            title="Overs and balls, e.g. 10.4"
            defaultValue={score.balls === null ? '' : overs(score.balls)}
          />
        </label>
        <label>
          Target (optional)
          <input type="number" name="target" min="1" max="9999" defaultValue={score.target ?? ''} />
        </label>
      </div>
      <button className="primary">Save score</button>
    </form>
  )
}
function Desk() {
  const { user, setUser } = useUser()
  const [dialog, setDialog] = useState('')
  const [asking, setAsking] = useState(false)
  const [log, setLog] = useState<Entry[]>(saved)
  const [suggestion, suggest] = useState<Candidate>()
  const [automatic, setAutomatic] = useState(false)
  const score = log[0].score
  const complete = score.wickets >= 10 || (!!score.target && score.runs >= score.target)
  useEffect(() => {
    document.title = 'Broadcast studio · Krikbuzz'
  }, [])
  useEffect(() => {
    sessionStorage.setItem('desk', JSON.stringify(log))
  }, [log])
  function apply(next: Score, label: string) {
    suggest(undefined)
    if (next.wickets > 10 || next.runs > 9999 || (next.balls ?? 0) > 5999) return
    setLog((old) => [{ score: next, label }, ...old].slice(0, 300))
  }
  function review(c: Candidate) {
    if (dialog) return
    if (automatic && c.safe && !complete && !suggestion) apply(c.score, c.label + ' · auto')
    else suggest(c)
  }
  function pause() {
    setAutomatic(false)
    suggest(undefined)
  }
  function open(name: string) {
    pause()
    setDialog(name)
  }
  const close = () => setDialog('')
  return (
    <div className="studio">
      <header>
        <div className="container row">
          <a className="logo row" href="/">
            <img src="/mark.svg" width={38} height={38} alt="" />
            Krikbuzz
          </a>
          <span className="deskTitle row">
            <Radio size={18} /> Broadcast studio
          </span>
          <a href="/" className="row home">
            <ArrowLeft size={16} />
            Matches
          </a>
        </div>
      </header>
      <main className="container">
        <div className="deskHeading row">
          <h1>Match control</h1>
          <button className="outline" onClick={() => open('edit')}>
            <Pencil size={16} />
            Match settings
          </button>
        </div>
        <div className="deskGrid">
          <VideoPanel
            score={score}
            offer={review}
            clear={() => suggest(undefined)}
            automatic={automatic}
            setAutomatic={setAutomatic}
          />
          <div className="studioStack">
            <section className="panel studioCard">
              <div className="row scoreHeading">
                <h2>Live score</h2>
                <button
                  disabled={log.length === 1}
                  onClick={() => {
                    pause()
                    setLog(log.slice(1))
                  }}
                >
                  <Undo2 size={16} />
                  Undo
                </button>
              </div>
              <ScoreStrip score={score} />
              {suggestion && (
                <div className="proposal" role="status">
                  <b>
                    {suggestion.label} · {editLabel(suggestion.score)}
                  </b>
                  <div className="row">
                    <button className="primary" onClick={() => apply(suggestion.score, suggestion.label)}>
                      Apply score
                    </button>
                    <button onClick={() => suggest(undefined)}>Dismiss</button>
                  </div>
                </div>
              )}
              <div className="scoreKeys">
                {actions.map((a) => (
                  <button
                    key={a}
                    className={'key' + a}
                    disabled={complete}
                    onClick={() => {
                      pause()
                      apply(advance(score, a), 'Manual · ' + a)
                    }}
                  >
                    {a === 0
                      ? 'Dot'
                      : a === 'Wd'
                        ? 'Wide'
                        : a === 'Nb'
                          ? 'No ball'
                          : a === 'W'
                            ? 'Wicket'
                            : '+' + a}
                  </button>
                ))}
              </div>
              <p>{complete ? 'Innings complete.' : 'Manual scoring or undo pauses automatic updates.'}</p>
              <div className="row innings">
                {!score.target && (
                  <button
                    onClick={() => {
                      if (confirm('Swap teams and set a target of ' + (score.runs + 1) + '?')) {
                        pause()
                        apply(
                          { ...initial, batting: score.bowling, bowling: score.batting, target: score.runs + 1 },
                          'Chase started',
                        )
                      }
                    }}
                  >
                    Next innings
                  </button>
                )}
                <button
                  onClick={() => {
                    if (confirm('Reset the score for a new match?')) {
                      pause()
                      sessionStorage.setItem('deskMatch', crypto.randomUUID())
                      apply(initial, 'New match')
                    }
                  }}
                >
                  Reset match
                </button>
              </div>
            </section>
            <button className="panel studioLink" onClick={() => setAsking(true)}>
              Ask the match
            </button>
            <Publish score={score} userId={user?.id} login={() => open('login')} />
            <section className="panel studioCard updates">
              <h2>Recent changes</h2>
              {log.slice(0, 6).map((e, i) => (
                <div className="row" key={i}>
                  <span>{e.label}</span>
                  <b>{editLabel(e.score)}</b>
                </div>
              ))}
            </section>
          </div>
        </div>
      </main>
      {asking && (
        <Modal title="Ask the match" close={() => setAsking(false)}>
          <Reader.Provider value={user?.id}>
            <Ask
              id={'desk-' + (sessionStorage.getItem('deskMatch') || 'initial')}
              label={score.batting + ' vs ' + score.bowling}
              detail="Studio · Approved score only"
              local={(question) => {
                const chase = score.target
                  ? 'Target ' +
                    score.target +
                    '. ' +
                    (score.runs >= score.target
                      ? 'Target reached.'
                      : score.batting + ' need ' + (score.target - score.runs) + ' more runs.')
                  : undefined
                const result = snapshotAnswer(
                  question,
                  {
                    id: 'desk',
                    stage: 'Scores',
                    status: complete ? 'Innings complete.' : score.batting + ' batting.',
                    teams: [
                      {
                        name: score.batting,
                        batting: true,
                        score:
                          score.runs +
                          '/' +
                          score.wickets +
                          (score.balls === null ? '' : ' (' + overs(score.balls) + ')'),
                      },
                      { name: score.bowling, score: '' },
                    ],
                  },
                  chase,
                )
                return { ...result, source: 'Studio · ' + editLabel(score) }
              }}
            />
          </Reader.Provider>
        </Modal>
      )}
      {dialog && (
        <Modal title={dialog} close={close}>
          {dialog === 'edit' ? (
            <Editor
              score={score}
              save={(s) => {
                apply(s, 'Correction')
                close()
              }}
            />
          ) : (
            <Auth
              signup={false}
              done={(u) => {
                setUser(u)
                close()
              }}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
export default function Studio() {
  const id = new URLSearchParams(location.search).get('overlay')
  return id ? <Overlay id={id} /> : <Desk />
}
