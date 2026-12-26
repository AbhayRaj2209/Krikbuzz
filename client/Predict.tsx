import { useState, useEffect } from 'react'
import { ArrowRight, CheckCircle2, CircleHelp, LockKeyhole, Target, Trophy } from 'lucide-react'
import { buckets, nextPick, type Ball, type Bucket, type Entry, type Pick, type User } from '../shared/cricket'
import { api, root } from './live'

type Props = { ball: Ball; user?: User; login: () => void }
export function Predict({ ball, user, login }: Props) {
  const next = nextPick(ball)
  const [choices, setChoices] = useState<Pick[]>([])
  const [pick, setPick] = useState<Bucket>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rules, setRules] = useState(false)
  const key = JSON.stringify(next)
  useEffect(() => {
    setPick(undefined)
    setError('')
  }, [key])
  useEffect(() => {
    let cancelled = false
    if (user)
      api(root + '/predictions')
        .then((r) => {
          if (!cancelled) setChoices(r.predictions)
        })
        .catch((e) => setError(e.message))
    else setChoices([])
    return () => {
      cancelled = true
    }
  }, [key, user?.id, ball.legal && ball.ball === 6, ball.finished])
  const locked = choices.find((p) => p.round === next.round && p.innings === next.innings && p.over === next.over)
  const previous = choices.findLast((p) => p.points !== null)
  async function submit() {
    if (!user) return login()
    if (!pick) return setError('Select a run range first.')
    setBusy(true)
    try {
      const saved = await api<Pick>(root + '/predictions', { ...next, bucket: pick })
      setChoices((old) => [...old, saved])
      setError('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel predict">
      <div className="cardHead row">
        <Target />
        <h2>Predict the over</h2>
        <button aria-label="Scoring rules" aria-expanded={rules} onClick={() => setRules(!rules)}>
          <CircleHelp size={18} />
        </button>
      </div>
      {rules && (
        <p className="rules">
          Pick once before the next over starts. An exact pick earns 10 points, a neighbouring range earns 3. The
          leaderboard resets each match.
        </p>
      )}
      <p>
        How many runs in{' '}
        <b>
          {next.round !== ball.round ? 'the next match, ' : next.innings !== ball.innings ? 'innings 2, ' : ''}over{' '}
          {next.over}
        </b>
        ?
      </p>
      <div className="ranges">
        {buckets.map((bucket) => (
          <button
            key={bucket}
            disabled={!!locked}
            aria-pressed={bucket === (locked?.bucket ?? pick)}
            onClick={() => {
              setPick(bucket)
              setError('')
            }}
          >
            {bucket.replace('-', '–')}
          </button>
        ))}
      </div>
      <button className="primary" disabled={busy || !!locked} onClick={submit}>
        {locked ? <CheckCircle2 size={17} /> : <LockKeyhole size={16} />}
        {locked ? 'Prediction locked' : busy ? 'Saving…' : 'Lock prediction'}
      </button>
      {error && <p role="alert">{error}</p>}
      {previous && (
        <small>
          Over {previous.over} · {previous.bucket} runs · +{previous.points} pts
        </small>
      )}
    </section>
  )
}
export function Leaders({ entries, open, user }: { entries: Entry[]; open?: () => void; user?: User }) {
  return (
    <section className="panel leaders">
      <div className="cardHead row">
        <Trophy />
        <h2>Leaderboard</h2>
        {open && (
          <button onClick={open}>
            View all <ArrowRight size={15} />
          </button>
        )}
      </div>
      {!entries.length ? (
        <div className="empty">
          <Trophy />
          No predictions yet. Be the first to play!
        </div>
      ) : (
        <ol>
          {entries.slice(0, open ? 5 : 100).map((entry, i) => (
            <li className="row" key={entry.id}>
              <b>{i + 1}</b>
              <span className={'avatar c' + (entry.id % 5)}>{entry.name[0].toUpperCase()}</span>
              <span>
                {entry.name}
                {entry.id === user?.id ? ' (you)' : ''}
              </span>
              <strong>
                {entry.points} <small>pts</small>
              </strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
