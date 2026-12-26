import { MapPin } from 'lucide-react'
import { TeamBadge } from './TeamBadge'
import { teams, overs, rate, type Ball } from '../shared/cricket'

export function Dot({ ball }: { ball?: Ball }) {
  const value = ball?.outcome
  return (
    <span
      className={'dot d' + value}
      aria-label={value === 'W' ? 'Wicket' : value === undefined ? 'Ball to come' : String(value)}
    >
      {value}
    </span>
  )
}
export function Scoreboard({ balls, status }: { balls: Ball[]; status: string }) {
  const b = balls.at(-1)!
  const over = balls.filter((v) => v.innings === b.innings && v.over === b.over)
  const remaining = 120 - b.legalBalls
  const need = (b.target ?? 0) - b.total
  const result =
    need <= 0
      ? 'Australia win by ' + (10 - b.wickets) + ' wickets'
      : need === 1
        ? 'Match tied'
        : 'India win by ' + (need - 1) + ' runs'
  return (
    <section className="hero" aria-label="Live scoreboard">
      <span className="sr" role="status">
        {teams[b.innings - 1].name} {b.total} for {b.wickets} after {overs(b.legalBalls)} overs. {b.commentary}
      </span>
      <div className="matchInfo row">
        <span className={'live ' + status}>
          <i />
          {status}
        </span>
        <b>Simulated T20</b>
        <span className="break">•</span>
        <span>{b.innings === 1 ? '1st' : '2nd'} Innings</span>
        <span className="venue row">
          <MapPin size={15} /> Wankhede Stadium, Mumbai
        </span>
      </div>
      <div className="teams">
        {teams.map((team, i) => {
          const score = balls.findLast((v) => v.innings === i + 1)
          const batting = b.innings === i + 1
          return (
            <div className="team" key={team.code}>
              <TeamBadge name={team.name} />
              <div>
                <h2>
                  {team.name}
                  {batting && (
                    <svg aria-label="Batting" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                      <path d="m2 15 11-11 3 1 5-5 2 2-5 5 1 3L8 21Q4 21 2 15" />
                    </svg>
                  )}
                </h2>
                {score ? (
                  <div className="figures">
                    <strong>
                      {score.total}/{score.wickets}
                    </strong>{' '}
                    <span>({overs(score.legalBalls)})</span>
                  </div>
                ) : (
                  <div className="waiting">Yet to bat</div>
                )}
              </div>
            </div>
          )
        })}
        <span className="versus">VS</span>
      </div>
      <p className="equation" aria-live="polite">
        {b.target
          ? b.finished
            ? result
            : `Australia need ${need} runs from ${remaining} balls`
          : b.finished
            ? `Australia need ${b.total + 1} runs to win`
            : 'India won the toss and chose to bat'}
      </p>
      <div className="strip row">
        <div className="thisOver row">
          <span>This over</span>
          {over.map((v) => (
            <Dot key={v.seq} ball={v} />
          ))}
          {Array.from({ length: 6 - over.filter((v) => v.legal).length }, (_, i) => (
            <Dot key={'empty' + i} />
          ))}
        </div>
        <div className="rates row">
          <span>
            CRR <b>{rate(b.total, b.legalBalls)}</b>
          </span>
          {b.target ? (
            <span>
              RRR <b>{rate(Math.max(need, 0), remaining)}</b>
            </span>
          ) : (
            <span>
              Projected <b>{Math.round((b.total * 120) / (b.legalBalls || 120))}</b>
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
