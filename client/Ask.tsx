import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ArrowUp, Mic, RotateCcw, ChevronRight } from 'lucide-react'
import { api } from './live'
import type { Reply } from '../shared/assistant'
import './ask.css'

type Turn = Reply & { question: string }
export const Reader = createContext<number | undefined>(undefined)
type Props = {
  id: string
  label: string
  detail: string
  round?: number
  local?: (question: string) => Reply
}
function read(key: string): Turn[] {
  try {
    return JSON.parse(sessionStorage.getItem(key) || '[]')
  } catch {
    return []
  }
}
export function DemoAsk({ current, mode }: { current: number; mode: string }) {
  const [round, select] = useState(current)
  const live = round === current
  return (
    <>
      <Ask
        key={round}
        id="demo"
        round={round}
        label="India vs Australia"
        detail={(live ? 'Live demo' : 'Finished') + ' · Match ' + round + (mode === 'local' ? ' · Local AI' : '')}
      />
      {current > 1 && (
        <div className="matchSwitch row">
          {round > 1 && <button onClick={() => select(round - 1)}>← Previous match</button>}
          {!live && <button onClick={() => select(current)}>Back to live →</button>}
        </div>
      )}
    </>
  )
}

export function Ask({ id, label, detail, round, local }: Props) {
  const key = 'ask:' + id + ':' + (round ?? '') + ':' + (useContext(Reader) ?? 'guest')
  const [turns, setTurns] = useState(() => read(key))
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [listening, setListening] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const mic = useRef<any>(null)
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  const context = turns.at(-1)?.context
  const prompts = round
    ? ['Who is the top scorer?', 'Give me a recap', 'What happened last over?', 'Who took the most wickets?']
    : ['What’s the score?', 'Who is batting?', local ? 'What is the run rate?' : 'What’s the match status?']
  useEffect(() => {
    input.current?.focus()
    return () => {
      if (mic.current) {
        mic.current.onresult = null
        mic.current.abort()
      }
    }
  }, [])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [turns, pending, error, listening])
  function save(next: Turn[]) {
    setTurns(next)
    try {
      sessionStorage.setItem(key, JSON.stringify(next))
    } catch {}
  }
  async function send(text: string) {
    const question = text.trim()
    if (!question || pending) return
    setPending(question)
    setError('')
    setDraft('')
    try {
      const result = local
        ? local(question)
        : await api<Reply>('/api/matches/' + id + '/ask', { question, round, context })
      save([...turns, { ...result, question }].slice(-24))
    } catch (e) {
      setError((e as Error).message || 'Please try again.')
      setDraft(question)
    } finally {
      setPending('')
      input.current?.focus()
    }
  }
  function voice() {
    const fail = () => {
      setListening(false)
      setError('Voice input unavailable. Type your question below.')
    }
    try {
      const speech = (mic.current = new Speech())
      speech.lang = 'en-IN'
      speech.onresult = (e: any) => send(e.results[0][0].transcript.slice(0, 250))
      speech.onerror = fail
      speech.onend = () => setListening(false)
      setListening(true)
      speech.start()
    } catch {
      fail()
    }
  }
  const disabled = !!pending || listening
  return (
    <section className="ask">
      <div className="askHead row">
        <img src="/mark.svg" width="38" height="38" alt="" />
        <div>
          <h2>Ask the match</h2>
          <p>{label}</p>
        </div>
        {!!turns.length && (
          <button
            title="Clear conversation"
            aria-label="Clear conversation"
            disabled={disabled}
            onClick={() => {
              save([])
              setError('')
              input.current?.focus()
            }}
          >
            <RotateCcw size={18} />
          </button>
        )}
      </div>
      <div className="askInfo">{detail}</div>
      <div className="askLog" ref={log} role="log" aria-label="Match conversation" aria-relevant="additions">
        {!turns.length && !pending && (
          <div className="askStart">
            <h3>{round ? 'What did you miss?' : 'Ask about this scoreboard'}</h3>
            <p>
              {round
                ? 'I can check each delivery, compare players or break down the chase.'
                : 'I can use the team scores and status shown here. Player and delivery details aren’t available.'}
            </p>
            {prompts.map((q) => (
              <button key={q} disabled={disabled} onClick={() => send(q)}>
                {q}
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <article key={i}>
            <div className="question">{t.question}</div>
            <div className="answer">{t.answer}</div>
            <small>
              {t.source}
              {t.updated ? ' · ' + new Date(t.updated).toLocaleTimeString() : ''}
            </small>
          </article>
        ))}
        {pending && (
          <>
            <div className="question">{pending}</div>
            <p>Checking the scorecard…</p>
          </>
        )}
        {listening && <p>Listening…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
      >
        <input
          aria-label="Match question"
          ref={input}
          placeholder={turns.length ? 'Ask a follow-up…' : 'Ask a question…'}
          maxLength={250}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          readOnly={disabled}
          required
        />
        {Speech && (
          <button type="button" aria-label="Ask by voice" onClick={voice} disabled={disabled}>
            <Mic size={19} />
          </button>
        )}
        <button className="primary" aria-label="Ask" disabled={disabled || !draft.trim()}>
          <ArrowUp size={21} />
        </button>
      </form>
    </section>
  )
}
