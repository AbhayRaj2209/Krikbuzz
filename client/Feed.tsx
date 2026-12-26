import { useEffect, useRef, useState } from 'react'
import { Activity, BarChart3, TableProperties, MessagesSquare, Send, Target } from 'lucide-react'
import { overs, rate, scorecard, teams, type Ball, type Chat, type Summary } from '../shared/cricket'
import { api, root } from './live'
import type { ReactNode } from 'react'
import { Dot } from './Scoreboard'
import { Charts } from './Charts'

type Props = {
  balls: Ball[]
  chat: Chat[]
  summaries: Summary[]
  signedIn: boolean
  login: () => void
  prediction: ReactNode
}
export function Feed(props: Props) {
  const [active, setActive] = useState('Commentary')
  const tabs = {
    Commentary: Activity,
    Scorecard: TableProperties,
    Charts: BarChart3,
    'Fan chat': MessagesSquare,
    Predict: Target,
  }
  return (
    <section className="panel feed">
      <div className="tabs row">
        {Object.entries(tabs).map(([name, Icon]) => (
          <button
            className={name === 'Predict' ? 'mobile' : ''}
            key={name}
            aria-pressed={active === name}
            onClick={() => setActive(name)}
          >
            <Icon size={18} />
            {name}
            {name === 'Fan chat' && !!props.chat.length && <small>{props.chat.length}</small>}
          </button>
        ))}
      </div>
      {active === 'Commentary' ? (
        <Commentary {...props} />
      ) : active === 'Scorecard' ? (
        <Scorecard {...props} />
      ) : active === 'Charts' ? (
        <Charts balls={props.balls} />
      ) : active === 'Fan chat' ? (
        <FanChat {...props} />
      ) : (
        props.prediction
      )}
    </section>
  )
}
function Commentary({ balls, summaries }: Props) {
  const [limit, setLimit] = useState(24)
  const latest = balls.at(-1)!
  return (
    <div className="timeline" aria-label="Ball by ball">
      {balls
        .slice(-limit)
        .reverse()
        .map((b) => {
          const summary = b.finished && summaries.find((s) => s.innings === b.innings)
          return (
            <div key={b.seq}>
              {summary && (
                <section className="highlights">
                  <b>Innings highlights</b>
                  {summary.highlights.map((h) => (
                    <p key={h}>{h}</p>
                  ))}
                </section>
              )}
              {b.legal && b.ball === 6 && (
                <div className="endOver row">
                  <b>End of over {b.over}</b>
                  <span>{b.overRuns} runs</span>
                  <strong>
                    {teams[b.innings - 1].code} {b.total}/{b.wickets}
                  </strong>
                </div>
              )}
              <article className={'delivery ' + (latest === b ? 'latest' : '')}>
                <time>
                  {b.over - 1}.{b.ball}
                </time>
                <Dot ball={b} />
                <div>
                  <h3>
                    {b.bowler} <span>to</span> {b.batter}
                  </h3>
                  <p>{b.commentary}</p>
                </div>
                {(b.wicket || b.runs >= 4) && (
                  <small className={'d' + b.outcome}>{b.wicket ? 'Wicket' : b.runs === 6 ? 'Six' : 'Four'}</small>
                )}
              </article>
            </div>
          )
        })}
      {balls.length > limit && (
        <button className="more" onClick={() => setLimit(limit + 30)}>
          Show earlier balls
        </button>
      )}
    </div>
  )
}
function Scorecard({ balls }: Props) {
  return (
    <div className="scorecard">
      {[2, 1].map((i) => {
        const innings = balls.filter((b) => b.innings === i)
        const last = innings.at(-1)
        if (!last) return null
        const { batters, bowlers, extras } = scorecard(innings)
        return (
          <section key={i}>
            <h3>
              {teams[i - 1].name} · {last.total}/{last.wickets} ({overs(last.legalBalls)} ov)
            </h3>
            <table>
              <thead>
                <tr>
                  <th>Batting</th>
                  <th>R</th>
                  <th>B</th>
                  <th>4s</th>
                  <th>6s</th>
                  <th>SR</th>
                </tr>
              </thead>
              <tbody>
                {batters.map((p) => (
                  <tr key={p.name}>
                    <td>
                      {p.name}
                      {!p.out && ' *'}
                    </td>
                    <td>{p.runs}</td>
                    <td>{p.balls}</td>
                    <td>{p.fours}</td>
                    <td>{p.sixes}</td>
                    <td>{((p.runs * 100) / (p.balls || 1)).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Extras {extras} · * Not out</p>
            <table>
              <thead>
                <tr>
                  <th>Bowling</th>
                  <th>O</th>
                  <th>R</th>
                  <th>W</th>
                  <th>Econ</th>
                </tr>
              </thead>
              <tbody>
                {bowlers.map((p) => (
                  <tr key={p.name}>
                    <td>{p.name}</td>
                    <td>{overs(p.balls)}</td>
                    <td>{p.runs}</td>
                    <td>{p.wickets}</td>
                    <td>{rate(p.runs, p.balls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
    </div>
  )
}
export function FanChat({
  chat,
  login,
  signedIn,
  endpoint = root,
}: Pick<Props, 'chat' | 'login' | 'signedIn'> & { endpoint?: string }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [chat.at(-1)?.id])
  return (
    <div className="chat">
      <div ref={list} role="log">
        {!chat.length && (
          <div className="empty">
            <MessagesSquare />
            Start the match conversation.
          </div>
        )}
        {chat.map((m) => (
          <article key={m.id}>
            <b>{m.name}</b>{' '}
            <time>{new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            <p>{m.text}</p>
          </article>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!signedIn) return login()
          setBusy(true)
          setError('')
          try {
            await api(endpoint + '/chat', { text })
            setText('')
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <input
          placeholder="Add a message…"
          aria-label="Chat message"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
        />
        <button
          className="primary"
          disabled={busy}
          formNoValidate={!signedIn}
          aria-label={signedIn ? 'Send message' : 'Log in to chat'}
        >
          {signedIn ? <Send size={18} /> : 'Log in'}
        </button>
      </form>
    </div>
  )
}
